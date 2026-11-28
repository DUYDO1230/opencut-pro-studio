import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import type { SegmentZoomType } from "@/lib/render/capcut-effects";
import type { CinemaArtStyle } from "@/lib/render/cinema-art-filters";
import type { MotionArtOverlayType } from "@/lib/render/motion-art-compositor";
import type { AutoSfxMode } from "@/lib/render/sfx-engine";
import type { SpeedCurvePreset } from "@/lib/render/speed-curve";

const execFileAsync = promisify(execFile);

export const DIRECTOR_EDIT_STYLES = [
	"standard",
	"editorial-launch",
	"luxury-showcase",
	"cinematic-poetic",
	"rhythm-montage",
] as const;

export type DirectorEditStyle = (typeof DIRECTOR_EDIT_STYLES)[number];

export interface DirectorBlueprintPatch {
	colorPreset: string;
	artStyle?: CinemaArtStyle | string;
	artOverlay?: MotionArtOverlayType | string;
	cinemaBars?: boolean;
	beatSync?: boolean;
	autoSfx?: AutoSfxMode | string;
	sfxVolume?: number;
	speedCurve?: SpeedCurvePreset | string;
	transitionType?: string;
}

/**
 * Applies curated artistic directing defaults for `editStyle` while strictly
 * preserving user-explicit choices and default `"Original"` color fidelity.
 */
export function applyDirectorEditBlueprint({
	editStyle = "standard",
	current,
}: {
	editStyle?: DirectorEditStyle | string;
	current: Partial<DirectorBlueprintPatch>;
}): DirectorBlueprintPatch {
	const baseColor = current.colorPreset ?? "Original";

	switch (editStyle) {
		case "editorial-launch":
			return {
				colorPreset: baseColor,
				artStyle: current.artStyle ?? "film-halation",
				artOverlay: current.artOverlay ?? "none",
				cinemaBars: current.cinemaBars ?? false,
				beatSync: current.beatSync ?? false,
				autoSfx: current.autoSfx ?? "auto",
				sfxVolume: current.sfxVolume ?? 0.34,
				speedCurve: current.speedCurve ?? "none",
				transitionType: current.transitionType ?? "gl:BloomDissolve",
			};
		case "luxury-showcase":
			return {
				colorPreset: baseColor,
				artStyle: current.artStyle ?? "film-halation",
				artOverlay: current.artOverlay ?? "three-gold-dust",
				cinemaBars: current.cinemaBars ?? false,
				beatSync: current.beatSync ?? false,
				autoSfx: current.autoSfx ?? "auto",
				sfxVolume: current.sfxVolume ?? 0.5,
				speedCurve: current.speedCurve ?? "hero",
				transitionType: current.transitionType ?? "gl:Dreamy",
			};
		case "cinematic-poetic":
			return {
				colorPreset: baseColor,
				artStyle: current.artStyle ?? "shutter-drag",
				artOverlay: current.artOverlay ?? "light-leak-warm",
				cinemaBars: current.cinemaBars ?? true,
				beatSync: current.beatSync ?? false,
				autoSfx: current.autoSfx ?? "whoosh",
				sfxVolume: current.sfxVolume ?? 0.42,
				speedCurve: current.speedCurve ?? "none",
				transitionType: current.transitionType ?? "dissolve",
			};
		case "rhythm-montage":
			return {
				colorPreset: baseColor,
				artStyle: current.artStyle ?? "film-halation",
				artOverlay: current.artOverlay ?? "none",
				cinemaBars: current.cinemaBars ?? false,
				beatSync: current.beatSync ?? true,
				autoSfx: current.autoSfx ?? "auto",
				sfxVolume: current.sfxVolume ?? 0.65,
				speedCurve: current.speedCurve ?? "montage",
				transitionType: current.transitionType ?? "gl:CrossZoom",
			};
		default:
			return {
				colorPreset: baseColor,
				artStyle: current.artStyle,
				artOverlay: current.artOverlay,
				cinemaBars: current.cinemaBars,
				beatSync: current.beatSync,
				autoSfx: current.autoSfx,
				sfxVolume: current.sfxVolume,
				speedCurve: current.speedCurve,
				transitionType: current.transitionType,
			};
	}
}

export interface ScoredClipWindow {
	start: number;
	end: number;
	sharpnessScore: number;
	motionScore: number;
	suggestedCameraMove: SegmentZoomType;
	shotTag: "macro-detail" | "dynamic-action" | "steady-hero";
}

export interface DirectorScoreReport {
	windows: ScoredClipWindow[];
	bestHighlightWindow: ScoredClipWindow;
}

/**
 * Evaluates temporal crispness & frame-to-frame energy across candidate windows
 * using FFmpeg `blurdetect` + `signalstats` so AI directors cut into the sharpest moments.
 */
export async function scoreClipWindowsForDirector({
	videoPath,
	durationSeconds,
	windowSeconds = 1.6,
}: {
	videoPath: string;
	durationSeconds: number;
	windowSeconds?: number;
}): Promise<DirectorScoreReport> {
	const safeDur = Math.max(1.2, durationSeconds);
	const winDur = Math.min(safeDur, Math.max(0.8, windowSeconds));
	const step = Math.max(0.75, winDur * 0.75);

	let blurValues: number[] = [];
	let ydifValues: number[] = [];

	try {
		const { stdout, stderr } = await execFileAsync(
			"ffmpeg",
			[
				"-i",
				videoPath,
				"-vf",
				"fps=4,scale=240:-2,signalstats,blurdetect,metadata=mode=print",
				"-f",
				"null",
				"-",
			],
			{ timeout: 15_000, maxBuffer: 4 * 1024 * 1024 },
		);
		const combined = `${stdout}\n${stderr}`;
		blurValues = Array.from(
			combined.matchAll(/lavfi\.blurdetect\.blur=([0-9.]+)/g),
			(m) => Number.parseFloat(m[1]),
		).filter(Number.isFinite);
		ydifValues = Array.from(
			combined.matchAll(/lavfi\.signalstats\.YDIF=([0-9.]+)/g),
			(m) => Number.parseFloat(m[1]),
		).filter(Number.isFinite);
	} catch {
		// Safe heuristic fallback below
	}

	const windows: ScoredClipWindow[] = [];
	for (let start = 0; start + 0.6 <= safeDur; start += step) {
		const end = Math.min(safeDur, Math.round((start + winDur) * 100) / 100);
		if (end - start < 0.6) break;

		const idxStart = Math.floor(start * 4);
		const idxEnd = Math.max(idxStart + 1, Math.ceil(end * 4));
		const blurSlice = blurValues.slice(idxStart, idxEnd);
		const ydifSlice = ydifValues.slice(idxStart, idxEnd);

		const avgBlur =
			blurSlice.length > 0
				? blurSlice.reduce((a, b) => a + b, 0) / blurSlice.length
				: 1.5;
		const avgMotion =
			ydifSlice.length > 0
				? ydifSlice.reduce((a, b) => a + b, 0) / ydifSlice.length
				: 3.5;

		const sharpnessScore = Math.max(
			10,
			Math.min(100, Math.round((100 - avgBlur * 12) * 10) / 10),
		);
		const motionScore = Math.max(
			0,
			Math.min(100, Math.round(avgMotion * 4 * 10) / 10),
		);

		const shotTag: ScoredClipWindow["shotTag"] =
			motionScore >= 24
				? "dynamic-action"
				: sharpnessScore >= 72
					? "macro-detail"
					: "steady-hero";
		const suggestedCameraMove: SegmentZoomType =
			shotTag === "dynamic-action"
				? "whip-zoom-in"
				: shotTag === "macro-detail"
					? "slow-in"
					: "ken-burns-diagonal";

		windows.push({
			start: Math.round(start * 100) / 100,
			end,
			sharpnessScore,
			motionScore,
			suggestedCameraMove,
			shotTag,
		});
	}

	if (windows.length === 0) {
		const fallback: ScoredClipWindow = {
			start: 0,
			end: safeDur,
			sharpnessScore: 75,
			motionScore: 15,
			suggestedCameraMove: "slow-in",
			shotTag: "steady-hero",
		};
		return { windows: [fallback], bestHighlightWindow: fallback };
	}

	let best = windows[0];
	let bestScore = -1;
	for (const w of windows) {
		// Sweet spot rewards high sharpness and balanced cinematic motion (not erratic shake)
		const composite = w.sharpnessScore * 0.72 + Math.min(35, w.motionScore) * 0.28;
		if (composite > bestScore) {
			bestScore = composite;
			best = w;
		}
	}

	return { windows, bestHighlightWindow: best };
}

/**
 * Generates a smooth foreground saliency alpha-mask PNG for "Text Behind Subject"
 * layering using Skia pixel luminance/edge contrast around the center focal region.
 */
export async function extractSubjectMaskPng({
	videoPath,
	sampleTimeSeconds = 0.5,
	width,
	height,
	outputPath,
}: {
	videoPath: string;
	sampleTimeSeconds?: number;
	width: number;
	height: number;
	outputPath: string;
}): Promise<{ created: boolean }> {
	const safeW = Math.max(64, Math.floor(width / 2) * 2);
	const safeH = Math.max(64, Math.floor(height / 2) * 2);
	const workDir = await mkdtemp(path.join(tmpdir(), "opencut_mask_"));

	try {
		const framePng = path.join(workDir, "frame.png");
		await execFileAsync("ffmpeg", [
			"-y",
			"-ss",
			Math.max(0, sampleTimeSeconds).toFixed(2),
			"-i",
			videoPath,
			"-vf",
			`scale=${safeW}:${safeH}:force_original_aspect_ratio=decrease,pad=${safeW}:${safeH}:(ow-iw)/2:(oh-ih)/2:black`,
			"-vframes",
			"1",
			framePng,
		]);

		const img = await loadImage(framePng);
		const srcCanvas = createCanvas(safeW, safeH);
		const srcCtx = srcCanvas.getContext("2d");
		srcCtx.drawImage(img, 0, 0, safeW, safeH);
		const imgData = srcCtx.getImageData(0, 0, safeW, safeH);
		const data = imgData.data;

		// Sample corner background color as baseline backdrop reference
		let bgR = 0;
		let bgG = 0;
		let bgB = 0;
		const corners = [
			0,
			(safeW - 1) * 4,
			(safeH - 1) * safeW * 4,
			((safeH - 1) * safeW + (safeW - 1)) * 4,
		];
		for (const idx of corners) {
			bgR += data[idx];
			bgG += data[idx + 1];
			bgB += data[idx + 2];
		}
		bgR /= corners.length;
		bgG /= corners.length;
		bgB /= corners.length;

		const maskCanvas = createCanvas(safeW, safeH);
		const maskCtx = maskCanvas.getContext("2d");
		const maskData = maskCtx.createImageData(safeW, safeH);
		const out = maskData.data;

		const cx = safeW * 0.5;
		const cy = safeH * 0.54;
		const rx = safeW * 0.34;
		const ry = safeH * 0.36;

		for (let y = 0; y < safeH; y++) {
			for (let x = 0; x < safeW; x++) {
				const off = (y * safeW + x) * 4;
				const dr = data[off] - bgR;
				const dg = data[off + 1] - bgG;
				const db = data[off + 2] - bgB;
				const colorDist = Math.sqrt(dr * dr + dg * dg + db * db);

				const normDist = Math.sqrt(
					((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2,
				);
				// Center saliency gate + background color delta keeps foreground subject intact
				const spatialWeight = Math.max(0, Math.min(1, 1.35 - normDist));
				const alphaFloat = Math.max(
					0,
					Math.min(1, spatialWeight * (0.45 + Math.min(1, colorDist / 65) * 0.75)),
				);
				const gray = Math.round(alphaFloat * 255);
				out[off] = gray;
				out[off + 1] = gray;
				out[off + 2] = gray;
				out[off + 3] = 255;
			}
		}

		maskCtx.putImageData(maskData, 0, 0);
		await writeFile(outputPath, maskCanvas.toBuffer("image/png"));
		return { created: true };
	} finally {
		await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
	}
}

/** Checks optional RIFE Vulkan binary path for GPU-accelerated AI slow-motion. */
export function resolveRifeExecutablePath(): string | null {
	const candidate = process.env.RIFE_BIN_PATH?.trim();
	if (candidate && existsSync(candidate)) {
		return candidate;
	}
	return null;
}
