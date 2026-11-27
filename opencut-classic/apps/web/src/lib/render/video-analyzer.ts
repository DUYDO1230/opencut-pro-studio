import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { saveUploadedCharacterAsset } from "@/lib/cartoon/character-store";
import {
	scoreClipWindowsForDirector,
	type DirectorScoreReport,
} from "@/lib/render/cinematic-director";
import {
	detectSpeechSegments,
	downloadRemoteMediaSafe,
	probeVideoStreamInfo,
	type SpeechSegment,
	type VideoStreamInfo,
} from "@/lib/render/ffmpeg-renderer";
import type { RenderCue } from "@/lib/render/subtitle-engine";
import { resolveSystemFontFile } from "@/lib/render/video-factory-filters";
import { transcribeLocalMedia } from "@/lib/voice/transcribe-service";

const execFileAsync = promisify(execFile);

export type ColorHealthStatus =
	| "balanced"
	| "underexposed"
	| "overexposed"
	| "flat_desaturated"
	| "warm_cast"
	| "cool_cast";

export interface VideoColorDiagnostic {
	status: ColorHealthStatus;
	avgLuma: number;
	avgSaturation: number;
	uAvg: number;
	vAvg: number;
	defaultColorPreset: "Original";
	suggestedColorPreset: string;
	shouldAskUserBeforeColorGrade: boolean;
	summary: string;
	askUserPrompt?: string;
}

export interface TimelineSegmentSummary {
	index: number;
	start: number;
	end: number;
	duration: number;
	hasSpeech: boolean;
	sceneCutsInside: number;
	speechText: string;
}

export interface VideoAnalysisResult {
	metadata: VideoStreamInfo & {
		aspectRatio: string;
		recommendedRatio: "9:16" | "16:9" | "1:1";
	};
	colorDiagnostic: VideoColorDiagnostic;
	sceneChangeTimestamps: number[];
	speechSegments: SpeechSegment[];
	transcript: {
		language: string;
		text: string;
		cues: RenderCue[];
		srt: string;
	} | null;
	timelineMap: TimelineSegmentSummary[];
	storyboardPath: string;
	storyboardFilename: string;
	storyboardAssetUrl: string;
	sampledTimestamps: number[];
	directorScoring?: DirectorScoreReport;
}

function classifyAspectRatio({
	width,
	height,
}: {
	width: number;
	height: number;
}): {
	aspectRatio: string;
	recommendedRatio: "9:16" | "16:9" | "1:1";
} {
	if (width <= 0 || height <= 0) {
		return { aspectRatio: "9:16", recommendedRatio: "9:16" };
	}
	const ratioVal = width / height;
	if (ratioVal >= 0.9 && ratioVal <= 1.12) {
		return { aspectRatio: "1:1", recommendedRatio: "1:1" };
	}
	if (ratioVal < 0.9) {
		return { aspectRatio: `${width}:${height}`, recommendedRatio: "9:16" };
	}
	return { aspectRatio: `${width}:${height}`, recommendedRatio: "16:9" };
}

/** Detect scene-cut timestamps inside a video file using FFmpeg scene threshold. */
export async function detectSceneChanges({
	filePath,
}: {
	filePath: string;
}): Promise<number[]> {
	try {
		const { stderr } = await execFileAsync(
			"ffmpeg",
			[
				"-hide_banner",
				"-i",
				filePath,
				"-vf",
				"select='gt(scene,0.28)',showinfo",
				"-f",
				"null",
				"-",
			],
			{ timeout: 35_000, maxBuffer: 6 * 1024 * 1024 },
		);
		const timestamps: number[] = [];
		for (const line of stderr.split(/\r?\n/)) {
			if (!line.includes("Parsed_showinfo")) continue;
			const match = /pts_time:\s*([0-9.]+)/.exec(line);
			if (match?.[1]) {
				const t = Number.parseFloat(match[1]);
				if (Number.isFinite(t)) {
					timestamps.push(Math.round(t * 100) / 100);
				}
			}
		}
		return timestamps.slice(0, 60);
	} catch {
		return [];
	}
}

/** Measure average luminance, chroma balance, and saturation for color diagnostics. */
export async function measureColorDiagnostic({
	filePath,
}: {
	filePath: string;
}): Promise<VideoColorDiagnostic> {
	const parseStatValues = ({
		stdout,
		key,
	}: {
		stdout: string;
		key: string;
	}): number[] => {
		const vals: number[] = [];
		const re = new RegExp(`lavfi\\.signalstats\\.${key}=([0-9.]+)`, "g");
		let match: RegExpExecArray | null = re.exec(stdout);
		while (match !== null) {
			const parsed = Number.parseFloat(match[1]);
			if (Number.isFinite(parsed)) vals.push(parsed);
			match = re.exec(stdout);
		}
		return vals;
	};

	const avg = ({ nums, fallback }: { nums: number[]; fallback: number }): number => {
		if (nums.length === 0) return fallback;
		const sum = nums.reduce((acc, v) => acc + v, 0);
		return Math.round((sum / nums.length) * 10) / 10;
	};

	let avgLuma = 128;
	let avgSaturation = 55;
	let uAvg = 128;
	let vAvg = 128;

	try {
		const { stdout } = await execFileAsync(
			"ffmpeg",
			[
				"-hide_banner",
				"-loglevel",
				"error",
				"-i",
				filePath,
				"-vf",
				"fps=1,scale=320:-2,signalstats,metadata=mode=print:file=-",
				"-f",
				"null",
				"-",
			],
			{ timeout: 25_000, maxBuffer: 4 * 1024 * 1024 },
		);
		avgLuma = avg({
			nums: parseStatValues({ stdout, key: "YAVG" }),
			fallback: 128,
		});
		avgSaturation = avg({
			nums: parseStatValues({ stdout, key: "SATAVG" }),
			fallback: 55,
		});
		uAvg = avg({
			nums: parseStatValues({ stdout, key: "UAVG" }),
			fallback: 128,
		});
		vAvg = avg({
			nums: parseStatValues({ stdout, key: "VAVG" }),
			fallback: 128,
		});
	} catch {
		// Fall back safely to neutral reading if signalstats metadata fails
	}

	let status: ColorHealthStatus = "balanced";
	let suggestedColorPreset = "Original";
	let summary = "Video goc co do sang va mau sac can bang, nen giu nguyen mau goc (Original).";
	let askUserPrompt: string | undefined;

	if (avgLuma < 85) {
		status = "underexposed";
		suggestedColorPreset = "NaturalEnhance";
		summary = `Video goc hoi toi (YAVG=${avgLuma}). Mac dinh giu Original; co the tang nhe Exposure.`;
		askUserPrompt =
			"Video goc hoi thieu sang nhe. Ban muon giu 100% mau goc hay de minh tang nhe do sang va do net?";
	} else if (avgLuma > 205) {
		status = "overexposed";
		suggestedColorPreset = "NaturalEnhance";
		summary = `Video goc hoi gat/chay sang (YAVG=${avgLuma}). Nen giu Original hoac giam nhe sang.`;
		askUserPrompt =
			"Video goc hoi choi sang. Ban muon giu nguyen mau goc hay giam nhe exposure cho diu mat?";
	} else if (avgSaturation < 9) {
		status = "flat_desaturated";
		suggestedColorPreset = "NaturalEnhance";
		summary = `Video goc mau hoi nhat/phang (SATAVG=${avgSaturation}).`;
		askUserPrompt =
			"Video goc mau hoi nhat/log. Ban muon giu nguyen mau goc hay dung NaturalEnhance tang nhe do tuoi?";
	} else if (vAvg > 142) {
		status = "warm_cast";
		suggestedColorPreset = "Original";
		summary = `Video goc hoi am vang (VAVG=${vAvg}).`;
		askUserPrompt =
			"Video goc co tong hoi am vang. Ban muon giu nguyen tong nay hay can bang trang lai mot chut?";
	} else if (uAvg > 142) {
		status = "cool_cast";
		suggestedColorPreset = "Original";
		summary = `Video goc hoi am xanh lanh (UAVG=${uAvg}).`;
		askUserPrompt =
			"Video goc co tong hoi am xanh lanh. Ban muon giu nguyen hay can am nhe lai?";
	}

	return {
		status,
		avgLuma,
		avgSaturation,
		uAvg,
		vAvg,
		defaultColorPreset: "Original",
		suggestedColorPreset,
		shouldAskUserBeforeColorGrade: status !== "balanced",
		summary,
		...(askUserPrompt ? { askUserPrompt } : {}),
	};
}

function buildSampledTimestamps({
	durationSeconds,
	sampleCount,
}: {
	durationSeconds: number;
	sampleCount: number;
}): number[] {
	const safeDur = Math.max(0.5, durationSeconds);
	const count = Math.max(2, Math.min(12, Math.round(sampleCount)));
	const result: number[] = [];
	for (let i = 0; i < count; i++) {
		const ratio = (i + 0.5) / count;
		const ts = Math.min(Math.max(0, safeDur - 0.1), ratio * safeDur);
		result.push(Math.round(ts * 100) / 100);
	}
	return result;
}

async function generateAnnotatedStoryboard({
	filePath,
	durationSeconds,
	sampleCount,
}: {
	filePath: string;
	durationSeconds: number;
	sampleCount: number;
}): Promise<{
	storyboardPath: string;
	storyboardFilename: string;
	storyboardAssetUrl: string;
	sampledTimestamps: number[];
	directorScoring?: DirectorScoreReport;
}> {
	const timestamps = buildSampledTimestamps({ durationSeconds, sampleCount });
	const tempDir = await mkdtemp(path.join(tmpdir(), "opencut_story_"));
	const fontFile = resolveSystemFontFile();
	const fontArg = fontFile ? `fontfile='${fontFile}':` : "";

	try {
		const tilePaths: string[] = [];
		for (let i = 0; i < timestamps.length; i++) {
			const ts = timestamps[i];
			const tileOut = path.join(tempDir, `tile_${i}.jpg`);
			const mins = Math.floor(ts / 60);
			const secs = (ts % 60).toFixed(1).padStart(4, "0");
			const badgeText = `${String(mins).padStart(2, "0")} ${secs}s`;
			await execFileAsync(
				"ffmpeg",
				[
					"-y",
					"-ss",
					ts.toFixed(2),
					"-i",
					filePath,
					"-frames:v",
					"1",
					"-vf",
					`scale=360:-2,drawtext=${fontArg}text='${badgeText}':fontsize=22:fontcolor=#facc15:box=1:boxcolor=black@0.78:boxborderw=8:x=10:y=10`,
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

		if (tilePaths.length === 0) {
			throw new Error("Could not extract any storyboard keyframes from video");
		}

		const saved = await tileImagePathsToStoryboard({
			tilePaths,
			tempDir,
		});

		return {
			storyboardPath: saved.storyboardPath,
			storyboardFilename: saved.storyboardFilename,
			storyboardAssetUrl: saved.storyboardAssetUrl,
			sampledTimestamps: timestamps,
		};
	} finally {
		await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
	}
}

/** Tile extracted JPG keyframe tiles into one annotated storyboard image saved as a public character asset. */
export async function tileImagePathsToStoryboard({
	tilePaths,
	tempDir,
	prefix = "storyboard",
}: {
	tilePaths: string[];
	tempDir: string;
	prefix?: string;
}): Promise<{
	storyboardPath: string;
	storyboardFilename: string;
	storyboardAssetUrl: string;
}> {
	if (tilePaths.length === 0) {
		throw new Error("At least one tile image is required to build a storyboard");
	}
	const cols = tilePaths.length <= 4 ? 2 : tilePaths.length <= 6 ? 3 : 4;
	const rows = Math.ceil(tilePaths.length / cols);
	const gridTemp = path.join(tempDir, "storyboard_grid.jpg");

	const inputs: string[] = ["-y"];
	for (const tile of tilePaths) {
		inputs.push("-i", tile);
	}
	const stackInputs = tilePaths.map((_, idx) => `[${idx}:v]`).join("");
	await execFileAsync(
		"ffmpeg",
		[
			...inputs,
			"-filter_complex",
			`${stackInputs}concat=n=${tilePaths.length}:v=1:a=0,tile=${cols}x${rows}:padding=6:color=#0f172a[grid]`,
			"-map",
			"[grid]",
			"-q:v",
			"3",
			gridTemp,
		],
		{ timeout: 25_000 },
	);

	const bytes = await readFile(gridTemp);
	const filename = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.jpg`;
	const saved = await saveUploadedCharacterAsset({ filename, bytes });
	return {
		storyboardPath: saved.localAssetPath,
		storyboardFilename: saved.filename,
		storyboardAssetUrl: saved.assetUrl,
	};
}

function buildTimelineMap({
	durationSeconds,
	sampledTimestamps,
	speechSegments,
	sceneChangeTimestamps,
	cues,
}: {
	durationSeconds: number;
	sampledTimestamps: number[];
	speechSegments: SpeechSegment[];
	sceneChangeTimestamps: number[];
	cues: RenderCue[];
}): TimelineSegmentSummary[] {
	const safeDur = Math.max(0.5, durationSeconds);
	const bucketCount = Math.max(2, sampledTimestamps.length);
	const bucketDur = safeDur / bucketCount;
	const summary: TimelineSegmentSummary[] = [];

	for (let i = 0; i < bucketCount; i++) {
		const start = Math.round(i * bucketDur * 100) / 100;
		const end = Math.round(Math.min(safeDur, (i + 1) * bucketDur) * 100) / 100;
		const hasSpeech = speechSegments.some(
			(seg) => seg.end > start && seg.start < end,
		);
		const sceneCutsInside = sceneChangeTimestamps.filter(
			(t) => t >= start && t < end,
		).length;
		const speechText = cues
			.filter((cue) => cue.end > start && cue.start < end)
			.map((cue) => cue.text)
			.join(" ")
			.trim();

		summary.push({
			index: i + 1,
			start,
			end,
			duration: Math.round((end - start) * 100) / 100,
			hasSpeech,
			sceneCutsInside,
			speechText,
		});
	}

	return summary;
}

export async function analyzeLocalVideo({
	filePath,
	sampleCount = 8,
	includeTranscript = true,
	language,
}: {
	filePath: string;
	sampleCount?: number;
	includeTranscript?: boolean;
	language?: string;
}): Promise<VideoAnalysisResult> {
	const info = await probeVideoStreamInfo({ filePath });
	const { aspectRatio, recommendedRatio } = classifyAspectRatio({
		width: info.width,
		height: info.height,
	});

	const [
		sceneChangeTimestamps,
		speechSegments,
		colorDiagnostic,
		storyboard,
		directorScoring,
	] = await Promise.all([
		detectSceneChanges({ filePath }),
		info.hasAudio
			? detectSpeechSegments({ filePath })
			: Promise.resolve<SpeechSegment[]>([]),
		measureColorDiagnostic({ filePath }),
		generateAnnotatedStoryboard({
			filePath,
			durationSeconds: info.durationSeconds,
			sampleCount,
		}),
		scoreClipWindowsForDirector({
			videoPath: filePath,
			durationSeconds: info.durationSeconds,
		}).catch(() => undefined),
	]);

	let transcript: VideoAnalysisResult["transcript"] = null;
	if (info.hasAudio && includeTranscript) {
		try {
			const res = await transcribeLocalMedia({
				mediaPath: filePath,
				language,
			});
			transcript = {
				language: res.language,
				text: res.text,
				cues: res.cues,
				srt: res.srt,
			};
		} catch {
			transcript = null;
		}
	}

	const timelineMap = buildTimelineMap({
		durationSeconds: info.durationSeconds,
		sampledTimestamps: storyboard.sampledTimestamps,
		speechSegments,
		sceneChangeTimestamps,
		cues: transcript?.cues ?? [],
	});

	return {
		metadata: {
			...info,
			aspectRatio,
			recommendedRatio,
		},
		colorDiagnostic,
		sceneChangeTimestamps,
		speechSegments,
		transcript,
		timelineMap,
		storyboardPath: storyboard.storyboardPath,
		storyboardFilename: storyboard.storyboardFilename,
		storyboardAssetUrl: storyboard.storyboardAssetUrl,
		sampledTimestamps: storyboard.sampledTimestamps,
		...(directorScoring ? { directorScoring } : {}),
	};
}

export async function analyzeRemoteVideo({
	videoUrl,
	sampleCount = 8,
	includeTranscript = true,
	language,
}: {
	videoUrl: string;
	sampleCount?: number;
	includeTranscript?: boolean;
	language?: string;
}): Promise<VideoAnalysisResult> {
	const downloadedPath = await downloadRemoteMediaSafe({
		mediaUrl: videoUrl,
		prefix: "opencut_analyze",
		ext: "mp4",
	});
	try {
		return await analyzeLocalVideo({
			filePath: downloadedPath,
			sampleCount,
			includeTranscript,
			language,
		});
	} finally {
		if (existsSync(downloadedPath)) {
			await unlink(downloadedPath).catch(() => undefined);
		}
	}
}
