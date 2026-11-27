import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
	downloadRemoteMediaSafe,
	probeVideoStreamInfo,
} from "@/lib/render/ffmpeg-renderer";
import {
	detectSceneChanges,
	measureColorDiagnostic,
	tileImagePathsToStoryboard,
	type VideoColorDiagnostic,
} from "@/lib/render/video-analyzer";
import { resolveSystemFontFile } from "@/lib/render/video-factory-filters";

const execFileAsync = promisify(execFile);

const DRIVE_FOLDER_ID_RE =
	/drive\.google\.com\/drive(?:\/u\/\d+)?\/folders\/([a-zA-Z0-9_-]{10,})/i;

export interface DriveFolderItem {
	fileId: string;
	name: string;
	mediaType: "video" | "image" | "other";
	downloadUrl: string;
}

export interface DriveFolderClipMetrics {
	fileId: string;
	name: string;
	downloadUrl: string;
	durationSeconds: number;
	width: number;
	height: number;
	fps: number;
	hasAudio: boolean;
	colorSpace?: string;
	colorRange?: string;
	avgLuma: number;
	avgSaturation: number;
	uAvg?: number;
	vAvg?: number;
	sceneChangeCount: number;
	colorDiagnostic?: VideoColorDiagnostic;
}

export interface ClassifiedDriveClip extends DriveFolderClipMetrics {
	clipNumber?: number;
	likelyRole: "raw_clip" | "possible_edited_montage";
	roleReason?: string;
}

export interface DriveFolderInspection {
	folderId: string;
	folderUrl: string;
	totalItemsCount: number;
	totalVideosCount: number;
	rawClipsCount: number;
	possibleSampleCount: number;
	totalRawDurationSeconds: number;
	rawClips: ClassifiedDriveClip[];
	possibleSampleMontages: ClassifiedDriveClip[];
	images: DriveFolderItem[];
	storyboardPath: string;
	storyboardFilename: string;
	storyboardAssetUrl: string;
	warning?: string;
	recommendedEditGuidance: string;
}

/** Extract the Google Drive folder ID from a sharing URL, or null if not a Drive folder link. */
export function extractGoogleDriveFolderId({
	url,
}: {
	url: string;
}): string | null {
	const match = DRIVE_FOLDER_ID_RE.exec(url.trim());
	return match?.[1] ?? null;
}

function decodeBasicHtmlEntities({ text }: { text: string }): string {
	return text
		.replaceAll("&amp;", "&")
		.replaceAll("&quot;", '"')
		.replaceAll("&#39;", "'")
		.replaceAll("&lt;", "<")
		.replaceAll("&gt;", ">");
}

/** Parse public Google Drive folder HTML into ordered video/image download entries. */
export function parseGoogleDriveFolderHtml({
	html,
}: {
	html: string;
}): {
	videos: DriveFolderItem[];
	images: DriveFolderItem[];
	allItems: DriveFolderItem[];
} {
	const itemRe = /data-id="([a-zA-Z0-9_-]{10,})"[\s\S]*?data-tooltip="([^"]+)"/g;
	const seen = new Set<string>();
	const allItems: DriveFolderItem[] = [];
	const videos: DriveFolderItem[] = [];
	const images: DriveFolderItem[] = [];

	let match = itemRe.exec(html);
	while (match !== null) {
		const fileId = match[1];
		const rawTooltip = decodeBasicHtmlEntities({ text: match[2].trim() });
		if (!seen.has(fileId)) {
			seen.add(fileId);
			let mediaType: DriveFolderItem["mediaType"] = "other";
			let cleanName = rawTooltip;
			if (/\sVideo$/i.test(rawTooltip) || /\.(mp4|mov|webm|m4v|mkv)$/i.test(rawTooltip)) {
				mediaType = "video";
				cleanName = rawTooltip.replace(/\s+Video$/i, "").trim();
			} else if (/\sImage$/i.test(rawTooltip) || /\.(jpg|jpeg|png|webp|gif)$/i.test(rawTooltip)) {
				mediaType = "image";
				cleanName = rawTooltip.replace(/\s+Image$/i, "").trim();
			}
			const item: DriveFolderItem = {
				fileId,
				name: cleanName,
				mediaType,
				downloadUrl: `https://drive.google.com/uc?id=${fileId}&export=download`,
			};
			allItems.push(item);
			if (mediaType === "video") videos.push(item);
			else if (mediaType === "image") images.push(item);
		}
		match = itemRe.exec(html);
	}

	return { videos, images, allItems };
}

/** Fetch and parse all public files inside a Google Drive folder URL. */
export async function listGoogleDriveFolderFiles({
	folderUrl,
}: {
	folderUrl: string;
}): Promise<{
	folderId: string;
	videos: DriveFolderItem[];
	images: DriveFolderItem[];
	allItems: DriveFolderItem[];
}> {
	const folderId = extractGoogleDriveFolderId({ url: folderUrl });
	if (!folderId) {
		throw new Error(`Invalid Google Drive folder URL: ${folderUrl}`);
	}
	const canonicalUrl = `https://drive.google.com/drive/folders/${folderId}`;
	const response = await fetch(canonicalUrl, {
		headers: {
			"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
		},
		signal: AbortSignal.timeout(20_000),
	});
	if (!response.ok) {
		throw new Error(`Failed to fetch Drive folder HTTP ${response.status}`);
	}
	const html = await response.text();
	const parsed = parseGoogleDriveFolderHtml({ html });
	if (parsed.allItems.length === 0) {
		throw new Error(
			"No accessible files found in Google Drive folder. Ensure folder sharing is 'Anyone with the link'.",
		);
	}
	return {
		folderId,
		...parsed,
	};
}

function medianNumber({ values }: { values: number[] }): number {
	if (values.length === 0) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 1
		? sorted[mid]
		: (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Separate single-shot raw footage clips from already-edited / desaturated sample montages in a folder. */
export function classifyDriveFolderVideos({
	clips,
}: {
	clips: DriveFolderClipMetrics[];
}): {
	rawClips: ClassifiedDriveClip[];
	possibleSampleMontages: ClassifiedDriveClip[];
	warning?: string;
} {
	if (clips.length < 3) {
		return {
			rawClips: clips.map((c, idx) => ({
				...c,
				clipNumber: idx + 1,
				likelyRole: "raw_clip",
			})),
			possibleSampleMontages: [],
		};
	}

	const durations = clips.map((c) => c.durationSeconds).filter((d) => d > 0);
	const sats = clips.map((c) => c.avgSaturation).filter((s) => s > 0);
	const medianDur = medianNumber({ values: durations });
	const medianSat = medianNumber({ values: sats });

	const rawClips: ClassifiedDriveClip[] = [];
	const possibleSampleMontages: ClassifiedDriveClip[] = [];

	for (const clip of clips) {
		const isMultiCutMontage = clip.sceneChangeCount >= 4;
		const isMuchLonger =
			medianDur > 0 && clip.durationSeconds >= Math.max(14, medianDur * 3);
		const isSignificantlyDesaturated =
			medianSat > 0 &&
			clip.avgSaturation < medianSat * 0.72 &&
			(clip.durationSeconds >= 10 || clip.sceneChangeCount >= 2);

		if (isMultiCutMontage || (isMuchLonger && clip.sceneChangeCount >= 2) || isSignificantlyDesaturated) {
			const reasons: string[] = [];
			if (isMultiCutMontage) reasons.push(`${clip.sceneChangeCount} scene cuts inside`);
			if (isMuchLonger) reasons.push(`duration ${clip.durationSeconds.toFixed(1)}s >> median ${medianDur.toFixed(1)}s`);
			if (isSignificantlyDesaturated) {
				reasons.push(`saturation ${clip.avgSaturation} < raw median ${medianSat.toFixed(1)}`);
			}
			possibleSampleMontages.push({
				...clip,
				likelyRole: "possible_edited_montage",
				roleReason: `Suspected pre-edited/re-encoded montage (${reasons.join("; ")})`,
			});
		} else {
			rawClips.push({
				...clip,
				likelyRole: "raw_clip",
			});
		}
	}

	// Never leave zero raw clips if heuristic triggered on everything
	if (rawClips.length === 0 && possibleSampleMontages.length > 0) {
		const fallback = possibleSampleMontages.map((c, idx) => ({
			...c,
			clipNumber: idx + 1,
			likelyRole: "raw_clip" as const,
			roleReason: undefined,
		}));
		return { rawClips: fallback, possibleSampleMontages: [] };
	}

	rawClips.forEach((c, idx) => {
		c.clipNumber = idx + 1;
	});

	const warning =
		possibleSampleMontages.length > 0
			? `Phat hien ${possibleSampleMontages.length} video co dau hieu la ban da dung san/nhat mau (${possibleSampleMontages.map((m) => m.name).join(", ")}). LUON dung ${rawClips.length} clip trong rawClips[] de giu 100% mau tho ruc ro!`
			: undefined;

	return {
		rawClips,
		possibleSampleMontages,
		warning,
	};
}

async function runWithConcurrency<T, R>({
	items,
	limit,
	worker,
}: {
	items: T[];
	limit: number;
	worker: (item: T, index: number) => Promise<R>;
}): Promise<R[]> {
	const results = new Array<R>(items.length);
	let nextIdx = 0;

	const runLane = async (): Promise<void> => {
		while (nextIdx < items.length) {
			const current = nextIdx++;
			results[current] = await worker(items[current], current);
		}
	};

	const lanes = Array.from({ length: Math.min(limit, items.length) }, () => runLane());
	await Promise.all(lanes);
	return results;
}

/**
 * Inspect an entire Google Drive footage folder: list videos, probe color/duration/cuts per clip,
 * filter pre-edited washed-out sample montages from true raw footage, and build one overview storyboard JPG.
 */
export async function inspectDriveVideoFolder({
	folderUrl,
	maxClips = 20,
}: {
	folderUrl: string;
	maxClips?: number;
}): Promise<DriveFolderInspection> {
	const listing = await listGoogleDriveFolderFiles({ folderUrl });
	const targetVideos = listing.videos.slice(0, Math.max(1, Math.min(24, maxClips)));
	if (targetVideos.length === 0) {
		throw new Error("Google Drive folder contains no video files.");
	}

	const tempDir = await mkdtemp(path.join(tmpdir(), "opencut_drive_folder_"));
	const localPaths: string[] = [];

	try {
		const probed = await runWithConcurrency({
			items: targetVideos,
			limit: 4,
			worker: async (item) => {
				const localPath = await downloadRemoteMediaSafe({
					mediaUrl: item.downloadUrl,
					prefix: `drive_${item.fileId.slice(0, 6)}`,
					ext: "mp4",
				});
				localPaths.push(localPath);
				const [info, colorDiag, scenes] = await Promise.all([
					probeVideoStreamInfo({ filePath: localPath }),
					measureColorDiagnostic({ filePath: localPath }),
					detectSceneChanges({ filePath: localPath }),
				]);
				return {
					item,
					localPath,
					metrics: {
						fileId: item.fileId,
						name: item.name,
						downloadUrl: item.downloadUrl,
						durationSeconds: Math.round(info.durationSeconds * 100) / 100,
						width: info.width,
						height: info.height,
						fps: info.fps,
						hasAudio: info.hasAudio,
						colorSpace: info.colorSpace,
						colorRange: info.colorRange,
						avgLuma: colorDiag.avgLuma,
						avgSaturation: colorDiag.avgSaturation,
						uAvg: colorDiag.uAvg,
						vAvg: colorDiag.vAvg,
						sceneChangeCount: scenes.length,
						colorDiagnostic: colorDiag,
					} satisfies DriveFolderClipMetrics,
				};
			},
		});

		const classified = classifyDriveFolderVideos({
			clips: probed.map((p) => p.metrics),
		});

		// Build labeled overview grid in order: rawClips first, then any flagged samples
		const orderedForTiles = [
			...classified.rawClips.map((c) => ({
				metrics: c,
				badge: `R${c.clipNumber ?? 0} ${c.durationSeconds.toFixed(1)}s`,
			})),
			...classified.possibleSampleMontages.map((c, idx) => ({
				metrics: c,
				badge: `SAMPLE${idx + 1} ${c.durationSeconds.toFixed(1)}s`,
			})),
		];

		const pathByFileId = new Map(probed.map((p) => [p.item.fileId, p.localPath]));
		const fontFile = resolveSystemFontFile();
		const fontArg = fontFile ? `fontfile='${fontFile}':` : "";
		const tilePaths: string[] = [];

		for (let i = 0; i < orderedForTiles.length; i++) {
			const entry = orderedForTiles[i];
			const localPath = pathByFileId.get(entry.metrics.fileId);
			if (!localPath) continue;
			const ts = Math.min(0.6, Math.max(0.05, entry.metrics.durationSeconds * 0.35));
			const tileOut = path.join(tempDir, `tile_${i}.jpg`);
			const isSample = entry.metrics.likelyRole === "possible_edited_montage";
			const color = isSample ? "#f87171" : "#facc15";
			await execFileAsync(
				"ffmpeg",
				[
					"-y",
					"-ss",
					ts.toFixed(2),
					"-i",
					localPath,
					"-frames:v",
					"1",
					"-vf",
					`scale=320:-2,drawtext=${fontArg}text='${entry.badge}':fontsize=20:fontcolor=${color}:box=1:boxcolor=black@0.8:boxborderw=8:x=8:y=8`,
					"-q:v",
					"4",
					tileOut,
				],
				{ timeout: 15_000 },
			);
			if (existsSync(tileOut)) {
				tilePaths.push(tileOut);
			}
		}

		const storyboard = await tileImagePathsToStoryboard({
			tilePaths,
			tempDir,
			prefix: "folder_storyboard",
		});

		const totalRawDurationSeconds =
			Math.round(
				classified.rawClips.reduce((acc, c) => acc + c.durationSeconds, 0) * 100,
			) / 100;

		return {
			folderId: listing.folderId,
			folderUrl,
			totalItemsCount: listing.allItems.length,
			totalVideosCount: listing.videos.length,
			rawClipsCount: classified.rawClips.length,
			possibleSampleCount: classified.possibleSampleMontages.length,
			totalRawDurationSeconds,
			rawClips: classified.rawClips,
			possibleSampleMontages: classified.possibleSampleMontages,
			images: listing.images,
			storyboardPath: storyboard.storyboardPath,
			storyboardFilename: storyboard.storyboardFilename,
			storyboardAssetUrl: storyboard.storyboardAssetUrl,
			...(classified.warning ? { warning: classified.warning } : {}),
			recommendedEditGuidance:
				"Dung create_auto_edit voi colorPreset='Original', targetRatio='original', va mang clips: [{ videoUrl, start, end, effect, zoom, transition, transitionDuration, label }] tu rawClips[] de ghep dung mau tho ruc ro.",
		};
	} finally {
		await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
		for (const p of localPaths) {
			if (existsSync(p)) {
				await unlink(p).catch(() => undefined);
			}
		}
	}
}
