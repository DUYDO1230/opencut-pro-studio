import { execFile } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
	buildFfmpegColorFilters,
	type ColorGradeParams,
} from "@/effects/color-grade-filter";
import { resolveLocalCharacterAssetFromUrl } from "@/lib/cartoon/character-store";
import { resolveWorkspaceRoot } from "@/lib/muse/workspace-root";
import {
	buildHookTitleDrawtextFilter,
	resolveCapCutSegmentEffectFilters,
	resolveSegmentZoomExpression,
	type CapCutEffectId,
	type CapCutSegmentSpec,
	type HookTitleSpec,
} from "@/lib/render/capcut-effects";
import { extractAudioEnergyEnvelope } from "@/lib/render/audio-envelope";
import {
	buildCinemaBarsFilter,
	resolveCinemaArtFilters,
	type CinemaArtStyle,
} from "@/lib/render/cinema-art-filters";
import {
	applyDirectorEditBlueprint,
	extractSubjectMaskPng,
	type DirectorEditStyle,
} from "@/lib/render/cinematic-director";
import {
	buildMultiLayoutStageFilter,
	type LayoutMode,
} from "@/lib/render/ffmpeg-pro-layouts";
import {
	isGlTransitionType,
	mapGlTransitionToXfadeFallback,
	renderGlTransitionBridgeClip,
} from "@/lib/render/gl-transition-bridge";
import {
	renderMotionArtOverlayAsset,
	type HtmlStageTemplateType,
	type MotionArtOverlayType,
} from "@/lib/render/motion-art-compositor";
import {
	renderRemotionOverlayAsset,
	type RemotionOverlayPropsInput,
	type RemotionTemplateType,
} from "@/lib/render/remotion-bridge";
import {
	analyzeAudioBeatsFromFile,
	snapTimelineDurationsToBeats,
} from "@/lib/render/beat-sync";
import {
	computeTransitionSfxEvents,
	ensureSfxWavFile,
	SFX_TYPES,
	type AutoSfxMode,
	type SfxType,
} from "@/lib/render/sfx-engine";
import {
	detectVideoSmartCropRect,
	type SmartCropRect,
} from "@/lib/render/smart-reframe";
import {
	buildSpeedCurveSetptsFilter,
	estimateSpeedCurveDurationScale,
	type SpeedCurvePreset,
} from "@/lib/render/speed-curve";
import {
	buildAnimatedTitleOverlayFilter,
	renderHookTitlePng,
} from "@/lib/render/title-canvas-renderer";
import {
	buildBgmDuckingAudioGraph,
	buildOpticalFlowFilter,
	resolveHardwareEncoder,
	stabilizeLocalVideoClip,
	type HardwareAccelPreference,
} from "@/lib/render/premiere-pro-filters";
import {
	buildAssSubtitles,
	type CaptionMode,
	type RenderCue,
} from "@/lib/render/subtitle-engine";
import {
	buildSmartFramingFilter,
	buildSpeedFilterParts,
	buildWatermarkDrawtextFilter,
	resolveFilmLookFilters,
	sanitizeXfadeType,
	type FilmLookPreset,
	type VideoFitMode,
	type WatermarkPosition,
	type XfadeTransitionType,
} from "@/lib/render/video-factory-filters";
import { resolveVoiceAudioPath } from "@/lib/voice/voice-service";

export { buildAssSubtitles, type CaptionMode, type RenderCue };

const execFileAsync = promisify(execFile);

const SAFE_MP4_FILENAME_RE = /^[a-zA-Z0-9_-]{3,90}\.mp4$/;

export type AudioDspPreset = "broadcast" | "podcast" | "clean-silence" | "raw";

export interface SpeechSegment {
	start: number;
	end: number;
}

export function getRenderedVideosDir(): string {
	return path.join(resolveWorkspaceRoot(), "custom_modules", "rendered_videos");
}

export function sanitizeRenderFilename({
	filename,
}: {
	filename: string;
}): string {
	const trimmed = filename.trim();
	if (!SAFE_MP4_FILENAME_RE.test(trimmed)) {
		throw new Error(`Invalid render filename: ${filename}`);
	}
	return trimmed;
}

export function resolveRenderOutputPath({
	filename,
}: {
	filename: string;
}): string {
	const clean = sanitizeRenderFilename({ filename });
	const dir = getRenderedVideosDir();
	const resolved = path.resolve(dir, clean);
	if (!resolved.startsWith(`${path.resolve(dir)}${path.sep}`)) {
		throw new Error("Render path escapes output directory");
	}
	return resolved;
}

export function buildAudioDspFilterChain({
	audioPreset = "broadcast",
}: {
	audioPreset?: AudioDspPreset | string;
}): string[] {
	switch (audioPreset) {
		case "broadcast":
			return [
				"afftdn=nf=-25",
				"acompressor=threshold=-20dB:ratio=4:attack=5:release=50",
				"loudnorm=I=-14:TP=-1.5:LRA=11",
			];
		case "podcast":
			return [
				"highpass=f=80",
				"afftdn=nf=-22",
				"acompressor=threshold=-18dB:ratio=3.5:attack=10:release=80",
				"loudnorm=I=-16:TP=-1.5:LRA=9",
			];
		case "clean-silence":
			return [
				"silenceremove=start_periods=1:start_silence=0.25:start_threshold=-40dB:stop_periods=-1:stop_duration=0.35:stop_threshold=-40dB",
				"loudnorm=I=-14:TP=-1.5:LRA=11",
			];
		case "raw":
		default:
			return [];
	}
}

export function resolveRatioDimensions({
	ratio = "9:16",
	sourceWidth,
	sourceHeight,
}: {
	ratio?: "9:16" | "16:9" | "1:1" | "original" | string;
	sourceWidth?: number;
	sourceHeight?: number;
}): { width: number; height: number } {
	if (
		ratio === "original" &&
		sourceWidth &&
		sourceHeight &&
		sourceWidth > 0 &&
		sourceHeight > 0
	) {
		return {
			width: Math.max(2, Math.floor(sourceWidth / 2) * 2),
			height: Math.max(2, Math.floor(sourceHeight / 2) * 2),
		};
	}
	if (ratio === "16:9") return { width: 1920, height: 1080 };
	if (ratio === "1:1") return { width: 1080, height: 1080 };
	return { width: 1080, height: 1920 };
}

export interface VideoStreamInfo {
	width: number;
	height: number;
	durationSeconds: number;
	fps: number;
	hasAudio: boolean;
	codec: string;
	bitrateKbps: number;
	colorSpace?: string;
	colorTransfer?: string;
	colorPrimaries?: string;
	colorRange?: string;
}

export async function probeVideoStreamInfo({
	filePath,
}: {
	filePath: string;
}): Promise<VideoStreamInfo> {
	const fallback: VideoStreamInfo = {
		width: 1080,
		height: 1920,
		durationSeconds: 0,
		fps: 30,
		hasAudio: false,
		codec: "h264",
		bitrateKbps: 0,
	};
	try {
		const { stdout } = await execFileAsync(
			"ffprobe",
			[
				"-v",
				"error",
				"-show_entries",
				"stream=codec_type,codec_name,width,height,r_frame_rate,bit_rate,color_space,color_transfer,color_primaries,color_range",
				"-show_entries",
				"format=duration,bit_rate",
				"-of",
				"json",
				filePath,
			],
			{ timeout: 12_000 },
		);
		const parsed: unknown = JSON.parse(stdout);
		if (typeof parsed !== "object" || parsed === null) return fallback;
		const streams =
			"streams" in parsed && Array.isArray(parsed.streams)
				? parsed.streams
				: [];
		let vStream: object | null = null;
		let hasAudio = false;
		for (const item of streams) {
			if (typeof item === "object" && item !== null && "codec_type" in item) {
				if (item.codec_type === "video" && !vStream) vStream = item;
				if (item.codec_type === "audio") hasAudio = true;
			}
		}
		const readStr = ({ obj, key }: { obj: object | null; key: string }): string | undefined => {
			if (!obj) return undefined;
			for (const [k, v] of Object.entries(obj)) {
				if (k === key && typeof v === "string") return v;
			}
			return undefined;
		};
		const readNum = ({ obj, key }: { obj: object | null; key: string }): number | undefined => {
			if (!obj) return undefined;
			for (const [k, v] of Object.entries(obj)) {
				if (k === key && typeof v === "number" && Number.isFinite(v)) return v;
				if (k === key && typeof v === "string") {
					const n = Number.parseFloat(v);
					if (Number.isFinite(n)) return n;
				}
			}
			return undefined;
		};

		const fpsRaw = readStr({ obj: vStream, key: "r_frame_rate" }) ?? "30/1";
		const [fpsNumStr, fpsDenStr] = fpsRaw.split("/");
		const fpsNum = Number.parseFloat(fpsNumStr || "30");
		const fpsDen = Number.parseFloat(fpsDenStr || "1");
		const fps =
			Number.isFinite(fpsNum) && Number.isFinite(fpsDen) && fpsDen > 0
				? Math.round((fpsNum / fpsDen) * 100) / 100
				: 30;

		const fmtObj =
			"format" in parsed && typeof parsed.format === "object" && parsed.format !== null
				? parsed.format
				: null;
		const duration = readNum({ obj: fmtObj, key: "duration" }) ?? 0;
		const totalBitrate =
			readNum({ obj: fmtObj, key: "bit_rate" }) ??
			readNum({ obj: vStream, key: "bit_rate" }) ??
			0;

		return {
			width: readNum({ obj: vStream, key: "width" }) ?? 1080,
			height: readNum({ obj: vStream, key: "height" }) ?? 1920,
			durationSeconds: duration,
			fps,
			hasAudio,
			codec: readStr({ obj: vStream, key: "codec_name" }) ?? "h264",
			bitrateKbps: totalBitrate > 0 ? Math.round(totalBitrate / 1000) : 0,
			colorSpace: readStr({ obj: vStream, key: "color_space" }),
			colorTransfer: readStr({ obj: vStream, key: "color_transfer" }),
			colorPrimaries: readStr({ obj: vStream, key: "color_primaries" }),
			colorRange: readStr({ obj: vStream, key: "color_range" }),
		};
	} catch {
		return fallback;
	}
}

function escapeFfmpegFilterPath({ filePath }: { filePath: string }): string {
	return filePath.replaceAll("\\", "/").replaceAll(":", "\\:");
}

export function buildFfmpegRenderArgs({
	sourcePath,
	outputPath,
	ratio = "9:16",
	fitMode = "contain",
	grade,
	audioPreset = "broadcast",
	subtitleAssPath,
	voiceoverPath,
	hasSourceAudio = true,
	speed = 1,
	filmLook = "none",
	vignette = false,
	filmGrain = false,
	watermarkText,
	watermarkPosition = "bottom-right",
}: {
	sourcePath: string;
	outputPath: string;
	ratio?: "9:16" | "16:9" | "1:1" | string;
	fitMode?: VideoFitMode | string;
	grade: ColorGradeParams;
	audioPreset?: AudioDspPreset | string;
	subtitleAssPath?: string;
	voiceoverPath?: string;
	hasSourceAudio?: boolean;
	speed?: number;
	filmLook?: FilmLookPreset | string;
	vignette?: boolean;
	filmGrain?: boolean;
	watermarkText?: string;
	watermarkPosition?: WatermarkPosition | string;
}): string[] {
	const { width, height } = resolveRatioDimensions({ ratio });
	const filterParts: string[] = [];

	filterParts.push(
		buildSmartFramingFilter({
			inputLabel: "0:v",
			outputLabel: "v_framed",
			width,
			height,
			fitMode,
		}),
	);

	const postFilters: string[] = [];
	const speedParts = buildSpeedFilterParts({ speed });
	if (speedParts.videoFilter) {
		postFilters.push(speedParts.videoFilter);
	}
	postFilters.push(...buildFfmpegColorFilters({ grade }));
	postFilters.push(...resolveFilmLookFilters({ filmLook, vignette, filmGrain }));

	if (watermarkText) {
		const wmFilter = buildWatermarkDrawtextFilter({
			text: watermarkText,
			position: watermarkPosition,
		});
		if (wmFilter) postFilters.push(wmFilter);
	}
	if (subtitleAssPath) {
		const escapedAss = escapeFfmpegFilterPath({ filePath: subtitleAssPath });
		postFilters.push(`ass=filename='${escapedAss}'`);
	}

	if (postFilters.length > 0) {
		filterParts.push(`[v_framed]${postFilters.join(",")}[vout]`);
	} else {
		filterParts.push("[v_framed]null[vout]");
	}

	const inputs: string[] = ["-y", "-i", sourcePath];
	if (voiceoverPath) {
		inputs.push("-i", voiceoverPath);
	}

	const dspFilters = buildAudioDspFilterChain({ audioPreset });
	const dspSuffix = dspFilters.length > 0 ? `,${dspFilters.join(",")}` : "";
	const srcAudioChain = [
		...(speedParts.audioFilters.length > 0 ? speedParts.audioFilters : []),
	];
	const srcTempoPrefix =
		srcAudioChain.length > 0 ? `${srcAudioChain.join(",")},` : "";

	let hasAudioOutput = true;
	if (voiceoverPath && hasSourceAudio) {
		filterParts.push(`[0:a]${srcTempoPrefix}volume=0.35[bg_a]`);
		filterParts.push(`[1:a]volume=1.35${dspSuffix}[vo_a]`);
		filterParts.push(
			"[bg_a][vo_a]amix=inputs=2:duration=longest:normalize=0[aout]",
		);
	} else if (voiceoverPath) {
		filterParts.push(`[1:a]volume=1.35${dspSuffix}[aout]`);
	} else if (hasSourceAudio) {
		const combinedSrc = [...srcAudioChain, ...dspFilters];
		filterParts.push(
			combinedSrc.length > 0
				? `[0:a]${combinedSrc.join(",")}[aout]`
				: "[0:a]anull[aout]",
		);
	} else {
		hasAudioOutput = false;
	}

	const mapArgs = hasAudioOutput
		? ["-map", "[vout]", "-map", "[aout]"]
		: ["-map", "[vout]", "-an"];

	const audioCodecArgs = hasAudioOutput
		? ["-c:a", "aac", "-b:a", "192k", "-ar", "48000"]
		: [];

	return [
		...inputs,
		"-filter_complex",
		filterParts.join(";"),
		...mapArgs,
		"-c:v",
		"libx264",
		"-preset",
		"fast",
		"-crf",
		"20",
		"-pix_fmt",
		"yuv420p",
		...audioCodecArgs,
		"-movflags",
		"+faststart",
		outputPath,
	];
}

async function probeHasAudioStream({
	filePath,
}: {
	filePath: string;
}): Promise<boolean> {
	try {
		const { stdout } = await execFileAsync(
			"ffprobe",
			[
				"-v",
				"error",
				"-select_streams",
				"a",
				"-show_entries",
				"stream=codec_type",
				"-of",
				"default=noprint_wrappers=1:nokey=1",
				filePath,
			],
			{ timeout: 10_000 },
		);
		return stdout.trim().length > 0;
	} catch {
		return false;
	}
}

async function probeVideoDuration({
	filePath,
}: {
	filePath: string;
}): Promise<number> {
	try {
		const { stdout } = await execFileAsync(
			"ffprobe",
			[
				"-v",
				"error",
				"-show_entries",
				"format=duration",
				"-of",
				"default=noprint_wrappers=1:nokey=1",
				filePath,
			],
			{ timeout: 10_000 },
		);
		const val = Number.parseFloat(stdout.trim());
		return Number.isFinite(val) && val > 0 ? val : 0;
	} catch {
		return 0;
	}
}

export async function detectSpeechSegments({
	filePath,
	minSilenceDuration = 0.45,
	noiseThresholdDb = -35,
}: {
	filePath: string;
	minSilenceDuration?: number;
	noiseThresholdDb?: number;
}): Promise<SpeechSegment[]> {
	const totalDuration = await probeVideoDuration({ filePath });
	if (totalDuration <= 0) {
		return [];
	}
	const hasAudio = await probeHasAudioStream({ filePath });
	if (!hasAudio) {
		return [{ start: 0, end: totalDuration }];
	}

	const { stderr } = await execFileAsync(
		"ffmpeg",
		[
			"-i",
			filePath,
			"-af",
			`silencedetect=noise=${noiseThresholdDb}dB:d=${minSilenceDuration}`,
			"-f",
			"null",
			"-",
		],
		{ timeout: 30_000, maxBuffer: 4 * 1024 * 1024 },
	);

	const silenceStarts: number[] = [];
	const silenceEnds: number[] = [];

	for (const line of stderr.split(/\r?\n/)) {
		const startMatch = /silence_start:\s*([0-9.]+)/.exec(line);
		if (startMatch?.[1]) {
			silenceStarts.push(Number.parseFloat(startMatch[1]));
		}
		const endMatch = /silence_end:\s*([0-9.]+)/.exec(line);
		if (endMatch?.[1]) {
			silenceEnds.push(Number.parseFloat(endMatch[1]));
		}
	}

	if (silenceStarts.length === 0) {
		return [{ start: 0, end: totalDuration }];
	}

	const segments: SpeechSegment[] = [];
	let cursor = 0;

	for (let i = 0; i < silenceStarts.length; i++) {
		const silStart = Math.max(cursor, silenceStarts[i]);
		if (silStart - cursor >= 0.25) {
			segments.push({ start: cursor, end: silStart });
		}
		const silEnd = silenceEnds[i];
		cursor = silEnd !== undefined ? Math.max(silStart, silEnd) : totalDuration;
	}

	if (totalDuration - cursor >= 0.25) {
		segments.push({ start: cursor, end: totalDuration });
	}

	return segments.length > 0 ? segments : [{ start: 0, end: totalDuration }];
}

export interface RenderMp4Result {
	success: boolean;
	filename: string;
	outputPath: string;
	downloadUrl: string;
	sizeBytes: number;
	durationSeconds: number;
	resolution: { width: number; height: number };
	speechSegmentsCount?: number;
	encoderUsed?: string;
	hardwareAccelerated?: boolean;
	hardwareFallbackReason?: string;
	stabilized?: boolean;
	bgmDucking?: boolean;
	bpm?: number;
	beatSnapped?: boolean;
	sfxEventsCount?: number;
	titleRenderer?: "canvas-skia" | "drawtext";
	editStyleUsed?: string;
	artStyleUsed?: string;
	artOverlayUsed?: string;
	glTransitionsCount?: number;
	layoutModeUsed?: string;
	remotionTemplateUsed?: string;
	htmlTemplateUsed?: string;
	audioReactiveUsed?: boolean;
	usedThreeJsWebGL?: boolean;
}

/** Per-clip timeline trim, zoom, effect, speed curve, and transition configuration for multi-clip assemblies. */
export interface ClipRenderSpec extends Omit<CapCutSegmentSpec, "start" | "end"> {
	start?: number;
	end?: number;
}

export interface FactoryClipRenderOptions {
	sourcePaths: string[];
	outputFilename: string;
	ratio?: "9:16" | "16:9" | "1:1" | "original" | string;
	fitMode?: VideoFitMode | string;
	layoutMode?: LayoutMode | string;
	transitionType?: XfadeTransitionType | string;
	transitionDuration?: number;
	speed?: number;
	speedCurve?: SpeedCurvePreset | string;
	grade: ColorGradeParams;
	filmLook?: FilmLookPreset | string;
	vignette?: boolean;
	filmGrain?: boolean;
	capcutEffect?: CapCutEffectId | string;
	editStyle?: DirectorEditStyle | string;
	artStyle?: CinemaArtStyle | string;
	artOverlay?: MotionArtOverlayType | string;
	htmlTemplate?: HtmlStageTemplateType | string;
	customHtmlScene?: string;
	remotionTemplate?: RemotionTemplateType | string;
	remotionProps?: RemotionOverlayPropsInput;
	audioReactive?: boolean;
	cinemaBars?: boolean;
	textBehindSubject?: boolean;
	hookTitle?: HookTitleSpec;
	segments?: CapCutSegmentSpec[];
	clipSpecs?: ClipRenderSpec[];
	watermarkText?: string;
	watermarkPosition?: WatermarkPosition | string;
	audioPreset?: AudioDspPreset | string;
	cues?: RenderCue[];
	captionStyle?: string;
	captionMode?: CaptionMode | string;
	voiceoverAudioUrl?: string;
	bgmPath?: string;
	bgmVolume?: number;
	bgmDucking?: boolean;
	beatSync?: boolean;
	autoSfx?: AutoSfxMode | string;
	sfxVolume?: number;
	autoCutSilence?: boolean;
	stabilize?: boolean;
	opticalFlow?: boolean;
	hardwareAccel?: HardwareAccelPreference | string;
}

interface TimelineGlBridgeSpec {
	clipAPath: string;
	clipBPath: string;
	tailTimeA: number;
	headTimeB: number;
	offsetSeconds: number;
	durationSeconds: number;
	transition: string;
}

interface RenderedGlBridgeClip {
	offsetSeconds: number;
	durationSeconds: number;
	clipPath: string;
}

function estimateEffectiveSegmentDuration({
	rawDuration,
	start,
	end,
	speed,
	speedCurve,
}: {
	rawDuration: number;
	start: number;
	end: number;
	speed?: number;
	speedCurve?: SpeedCurvePreset | string;
}): number {
	const safeDur = rawDuration > 0 ? rawDuration : 120;
	const segStart = Math.max(0, Math.min(start, Math.max(0, safeDur - 0.3)));
	const segEnd = Math.max(segStart + 0.2, Math.min(end, safeDur));
	const trimmedDur = segEnd - segStart;
	const segSpeedParts = buildSpeedFilterParts({ speed: speed ?? 1 });
	const curveFilter = buildSpeedCurveSetptsFilter({
		curve: speedCurve,
		durationSeconds: trimmedDur / segSpeedParts.clampedSpeed,
	});
	const curveScale = curveFilter
		? estimateSpeedCurveDurationScale({ curve: speedCurve })
		: 1;
	return (trimmedDur / segSpeedParts.clampedSpeed) * curveScale;
}

function computeTimelineGlBridgeSpecs({
	workingPaths,
	clipDurations,
	segments,
	clipSpecs,
	transitionType,
	transitionDuration,
}: {
	workingPaths: string[];
	clipDurations: number[];
	segments?: CapCutSegmentSpec[];
	clipSpecs?: ClipRenderSpec[];
	transitionType: string;
	transitionDuration: number;
}): TimelineGlBridgeSpec[] {
	interface StepPlan {
		clipPath: string;
		tailTime: number;
		headTime: number;
		effDur: number;
		trans: string;
		transDur: number;
	}
	const plans: StepPlan[] = [];
	if (workingPaths.length === 1 && segments && segments.length > 1) {
		const maxDur = clipDurations[0] > 0 ? clipDurations[0] : 120;
		for (const seg of segments.slice(0, 24)) {
			const segStart = Math.max(0, Math.min(seg.start, Math.max(0, maxDur - 0.3)));
			const segEnd = Math.max(segStart + 0.2, Math.min(seg.end, maxDur));
			plans.push({
				clipPath: workingPaths[0],
				tailTime: Math.max(segStart, segEnd - 0.35),
				headTime: segStart,
				effDur: estimateEffectiveSegmentDuration({
					rawDuration: maxDur,
					start: seg.start,
					end: seg.end,
					speed: seg.speed,
					speedCurve: seg.speedCurve,
				}),
				trans: String(seg.transition ?? transitionType ?? "fade"),
				transDur: seg.transitionDuration ?? transitionDuration,
			});
		}
	} else if (
		clipSpecs &&
		clipSpecs.length === workingPaths.length &&
		workingPaths.length > 1
	) {
		for (let i = 0; i < workingPaths.length; i++) {
			const spec = clipSpecs[i];
			const clipDur = clipDurations[i] > 0 ? clipDurations[i] : 120;
			const start = spec.start ?? 0;
			const end = spec.end ?? clipDur;
			const segStart = Math.max(0, Math.min(start, Math.max(0, clipDur - 0.3)));
			const segEnd = Math.max(segStart + 0.2, Math.min(end, clipDur));
			plans.push({
				clipPath: workingPaths[i],
				tailTime: Math.max(segStart, segEnd - 0.35),
				headTime: segStart,
				effDur: estimateEffectiveSegmentDuration({
					rawDuration: clipDur,
					start,
					end,
					speed: spec.speed,
					speedCurve: spec.speedCurve,
				}),
				trans: String(spec.transition ?? transitionType ?? "fade"),
				transDur: spec.transitionDuration ?? transitionDuration,
			});
		}
	} else if (workingPaths.length > 1) {
		for (let i = 0; i < workingPaths.length; i++) {
			const clipDur = clipDurations[i] > 0 ? clipDurations[i] : 2.0;
			plans.push({
				clipPath: workingPaths[i],
				tailTime: Math.max(0, clipDur - 0.35),
				headTime: 0,
				effDur: clipDur,
				trans: String(transitionType ?? "fade"),
				transDur: transitionDuration,
			});
		}
	}

	if (plans.length < 2) return [];

	const specs: TimelineGlBridgeSpec[] = [];
	let timelineEnd = plans[0].effDur || 2.0;
	for (let i = 1; i < plans.length; i++) {
		const prev = plans[i - 1];
		const cur = plans[i];
		if (prev.trans === "cut") {
			timelineEnd += cur.effDur || 2.0;
			continue;
		}
		const maxAllowedFade = Math.min((prev.effDur || 2.0) * 0.4, (cur.effDur || 2.0) * 0.4);
		const fadeDur = Math.max(0.12, Math.min(prev.transDur, maxAllowedFade));
		const offset = Math.max(0.08, timelineEnd - fadeDur);
		if (isGlTransitionType({ transition: prev.trans })) {
			specs.push({
				clipAPath: prev.clipPath,
				clipBPath: cur.clipPath,
				tailTimeA: prev.tailTime,
				headTimeB: cur.headTime,
				offsetSeconds: offset,
				durationSeconds: fadeDur,
				transition: prev.trans,
			});
		}
		timelineEnd = offset + (cur.effDur || 2.0);
	}
	return specs;
}

function appendNormalizedTimelineSegment({
	index,
	inputVideoLabel,
	inputAudioLabel,
	hasSourceAudio,
	rawDuration,
	start,
	end,
	speed,
	speedCurve,
	zoom,
	effect,
	transition,
	transitionDuration,
	volume,
	reverse = false,
	boomerang = false,
	freezeSeconds = 0,
	width,
	height,
	defaultTransitionType,
	defaultTransitionDuration,
	filterParts,
	normalizedVideoLabels,
	normalizedAudioLabels,
	effectiveSegmentDurations,
	segmentTransitions,
	forceIncludeSilentAudio = false,
}: {
	index: number;
	inputVideoLabel: string;
	inputAudioLabel: string;
	hasSourceAudio: boolean;
	rawDuration: number;
	start: number;
	end: number;
	speed?: number;
	speedCurve?: SpeedCurvePreset | string;
	zoom?: CapCutSegmentSpec["zoom"];
	effect?: CapCutEffectId | string;
	transition?: XfadeTransitionType | string;
	transitionDuration?: number;
	volume?: number;
	reverse?: boolean;
	boomerang?: boolean;
	freezeSeconds?: number;
	width: number;
	height: number;
	defaultTransitionType: XfadeTransitionType | string;
	defaultTransitionDuration: number;
	filterParts: string[];
	normalizedVideoLabels: string[];
	normalizedAudioLabels: string[];
	effectiveSegmentDurations: number[];
	segmentTransitions: { type: XfadeTransitionType; requestedType: string; duration: number }[];
	forceIncludeSilentAudio?: boolean;
}): void {
	const safeDur = rawDuration > 0 ? rawDuration : 120;
	const segStart = Math.max(0, Math.min(start, Math.max(0, safeDur - 0.3)));
	const segEnd = Math.max(segStart + 0.2, Math.min(end, safeDur));
	const trimmedDur = segEnd - segStart;
	const segSpeedParts = buildSpeedFilterParts({ speed: speed ?? 1 });
	const curveFilter = buildSpeedCurveSetptsFilter({
		curve: speedCurve,
		durationSeconds: trimmedDur / segSpeedParts.clampedSpeed,
	});
	const curveScale = curveFilter
		? estimateSpeedCurveDurationScale({ curve: speedCurve })
		: 1;
	const freezeClamp =
		typeof freezeSeconds === "number" && Number.isFinite(freezeSeconds) && freezeSeconds > 0
			? Math.min(4, freezeSeconds)
			: 0;
	const scaledDur =
		((trimmedDur / segSpeedParts.clampedSpeed) * curveScale) *
			(boomerang ? 2 : 1) +
		freezeClamp;
	effectiveSegmentDurations.push(scaledDur);

	const segFx = resolveCapCutSegmentEffectFilters({
		effect,
		durationSeconds: scaledDur,
		width,
		height,
	});
	const segZoom = resolveSegmentZoomExpression({
		zoom,
		durationSeconds: scaledDur,
		width,
		height,
	});

	const vChain: string[] = [
		`trim=start=${segStart.toFixed(3)}:end=${segEnd.toFixed(3)}`,
		"setpts=PTS-STARTPTS",
	];
	if (segSpeedParts.videoFilter) vChain.push(segSpeedParts.videoFilter);
	if (curveFilter) vChain.push(curveFilter);
	if (segZoom) vChain.push(segZoom);
	if (segFx.length > 0) vChain.push(...segFx);
	if (boomerang) {
		vChain.push(
			`split=2[bm_f_${index}][bm_r_${index}];[bm_r_${index}]reverse[bm_rv_${index}];[bm_f_${index}][bm_rv_${index}]concat=n=2:v=1:a=0`,
		);
	} else if (reverse) {
		vChain.push("reverse");
	}
	if (freezeClamp > 0) {
		vChain.push(`tpad=stop_mode=clone:stop_duration=${freezeClamp.toFixed(2)}`);
	}
	vChain.push("fps=30", "settb=AVTB", "setpts=PTS-STARTPTS");

	filterParts.push(`[${inputVideoLabel}]${vChain.join(",")}[seg_v${index}]`);
	normalizedVideoLabels.push(`seg_v${index}`);

	if (hasSourceAudio) {
		const aChain: string[] = [
			`atrim=start=${segStart.toFixed(3)}:end=${segEnd.toFixed(3)}`,
			"asetpts=PTS-STARTPTS",
			"aformat=sample_rates=48000:channel_layouts=stereo",
		];
		if (segSpeedParts.audioFilters.length > 0) {
			aChain.push(...segSpeedParts.audioFilters);
		}
		if (curveFilter && curveScale !== 1) {
			const tempoMatch = Math.max(0.5, Math.min(2.0, 1 / curveScale));
			aChain.push(`atempo=${tempoMatch.toFixed(3)}`);
		}
		if (boomerang) {
			aChain.push(
				`asplit=2[abm_f_${index}][abm_r_${index}];[abm_r_${index}]areverse[abm_rv_${index}];[abm_f_${index}][abm_rv_${index}]concat=n=2:v=0:a=1`,
			);
		} else if (reverse) {
			aChain.push("areverse");
		}
		if (freezeClamp > 0) {
			aChain.push(`apad=pad_dur=${freezeClamp.toFixed(2)}`);
		}
		if (typeof volume === "number" && Number.isFinite(volume)) {
			const vol = Math.max(0, Math.min(2, volume));
			aChain.push(`volume=${vol.toFixed(2)}`);
		}
		filterParts.push(`[${inputAudioLabel}]${aChain.join(",")}[seg_a${index}]`);
		normalizedAudioLabels.push(`seg_a${index}`);
	} else if (forceIncludeSilentAudio) {
		filterParts.push(
			`anullsrc=r=48000:cl=stereo:d=${scaledDur.toFixed(3)}[seg_a${index}]`,
		);
		normalizedAudioLabels.push(`seg_a${index}`);
	}

	const rawRequestedTransition = String(transition ?? defaultTransitionType ?? "fade");
	const resolvedType = isGlTransitionType({ transition: rawRequestedTransition })
		? mapGlTransitionToXfadeFallback({ transition: rawRequestedTransition })
		: sanitizeXfadeType({ transitionType: rawRequestedTransition });
	segmentTransitions.push({
		type: resolvedType,
		requestedType: rawRequestedTransition,
		duration: transitionDuration ?? defaultTransitionDuration,
	});
}

function buildMultiClipGraphArgs({
	sourcePaths,
	clipDurations,
	clipHasAudio,
	outputPath,
	width,
	height,
	fitMode,
	layoutMode = "single",
	smartCropRects,
	transitionType,
	transitionDuration,
	speed,
	speedCurve,
	grade,
	filmLook,
	vignette,
	filmGrain,
	capcutEffect,
	artStyle,
	artOverlayAsset,
	remotionAssetPath,
	cinemaBars = false,
	textBehindSubject = false,
	subjectMaskPath,
	glBridges,
	hookTitle,
	titlePngPath,
	segments,
	clipSpecs,
	watermarkText,
	watermarkPosition,
	audioPreset,
	subtitleAssPath,
	voiceoverPath,
	bgmPath,
	bgmVolume,
	bgmDucking,
	autoSfx,
	sfxVolume = 0.55,
	sfxWavByType,
	opticalFlow,
	encodeArgs,
	colorTags,
	speechSegments,
}: {
	sourcePaths: string[];
	clipDurations: number[];
	clipHasAudio: boolean[];
	outputPath: string;
	width: number;
	height: number;
	fitMode: VideoFitMode | string;
	layoutMode?: LayoutMode | string;
	smartCropRects?: (SmartCropRect | undefined)[];
	transitionType: XfadeTransitionType | string;
	transitionDuration: number;
	speed: number;
	speedCurve?: SpeedCurvePreset | string;
	grade: ColorGradeParams;
	filmLook: FilmLookPreset | string;
	vignette: boolean;
	filmGrain: boolean;
	capcutEffect?: CapCutEffectId | string;
	artStyle?: CinemaArtStyle | string;
	artOverlayAsset?: { assetPath: string; isAnimatedVideo: boolean };
	remotionAssetPath?: string;
	cinemaBars?: boolean;
	textBehindSubject?: boolean;
	subjectMaskPath?: string;
	glBridges?: RenderedGlBridgeClip[];
	hookTitle?: HookTitleSpec;
	titlePngPath?: string;
	segments?: CapCutSegmentSpec[];
	clipSpecs?: ClipRenderSpec[];
	watermarkText?: string;
	watermarkPosition?: WatermarkPosition | string;
	audioPreset: AudioDspPreset | string;
	subtitleAssPath?: string;
	voiceoverPath?: string;
	bgmPath?: string;
	bgmVolume: number;
	bgmDucking: boolean;
	autoSfx?: AutoSfxMode | string;
	sfxVolume?: number;
	sfxWavByType?: Partial<Record<SfxType, string>>;
	opticalFlow: boolean;
	encodeArgs: string[];
	colorTags?: string[];
	speechSegments: SpeechSegment[];
}): { args: string[]; sfxEventsCount: number } {
	const inputs: string[] = ["-y"];
	for (const p of sourcePaths) {
		inputs.push("-i", p);
	}
	const voiceoverIdx = voiceoverPath ? sourcePaths.length : -1;
	if (voiceoverPath) {
		inputs.push("-i", voiceoverPath);
	}
	const bgmIdx = bgmPath
		? sourcePaths.length + (voiceoverPath ? 1 : 0)
		: -1;
	if (bgmPath) {
		inputs.push("-stream_loop", "-1", "-i", bgmPath);
	}
	const titleIdx =
		titlePngPath && hookTitle
			? sourcePaths.length + (voiceoverPath ? 1 : 0) + (bgmPath ? 1 : 0)
			: -1;
	if (titleIdx !== -1 && titlePngPath) {
		inputs.push("-loop", "1", "-i", titlePngPath);
	}
	let nextDynamicInputIdx =
		sourcePaths.length +
		(voiceoverPath ? 1 : 0) +
		(bgmPath ? 1 : 0) +
		(titleIdx !== -1 ? 1 : 0);

	const artOverlayIdx = artOverlayAsset?.assetPath ? nextDynamicInputIdx++ : -1;
	if (artOverlayIdx !== -1 && artOverlayAsset) {
		if (artOverlayAsset.isAnimatedVideo) {
			inputs.push("-stream_loop", "-1", "-i", artOverlayAsset.assetPath);
		} else {
			inputs.push("-loop", "1", "-i", artOverlayAsset.assetPath);
		}
	}

	const subjectMaskIdx =
		textBehindSubject && subjectMaskPath && titleIdx !== -1
			? nextDynamicInputIdx++
			: -1;
	if (subjectMaskIdx !== -1 && subjectMaskPath) {
		inputs.push("-loop", "1", "-i", subjectMaskPath);
	}

	const remotionOverlayIdx = remotionAssetPath ? nextDynamicInputIdx++ : -1;
	if (remotionOverlayIdx !== -1 && remotionAssetPath) {
		inputs.push("-stream_loop", "-1", "-i", remotionAssetPath);
	}

	const filterParts: string[] = [];
	const normalizedVideoLabels: string[] = [];
	const normalizedAudioLabels: string[] = [];
	const effectiveSegmentDurations: number[] = [];
	const segmentTransitions: {
		type: XfadeTransitionType;
		requestedType: string;
		duration: number;
	}[] = [];

	const activeCustomSegments =
		sourcePaths.length === 1 && segments && segments.length > 0
			? segments.slice(0, 24)
			: [];
	const activeMultiClipSpecs =
		activeCustomSegments.length === 0 &&
		clipSpecs &&
		clipSpecs.length === sourcePaths.length &&
		clipSpecs.length > 0
			? clipSpecs.slice(0, 24)
			: [];

	const useCutSegments =
		activeCustomSegments.length === 0 &&
		activeMultiClipSpecs.length === 0 &&
		sourcePaths.length === 1 &&
		speechSegments.length > 0 &&
		speechSegments.length <= 24 &&
		!(
			speechSegments.length === 1 &&
			speechSegments[0].start < 0.05 &&
			speechSegments[0].end >= (clipDurations[0] || 0) - 0.1
		);

	if (activeCustomSegments.length > 0) {
		const maxSrcDur = clipDurations[0] > 0 ? clipDurations[0] : 120;
		const framedSingle = buildSmartFramingFilter({
			inputLabel: "0:v",
			outputLabel: "seg_base_v",
			width,
			height,
			fitMode,
			smartCropRect: smartCropRects?.[0],
			suffixFilters: ["fps=30", "settb=AVTB"],
		});
		filterParts.push(framedSingle);

		if (activeCustomSegments.length > 1) {
			const splitOuts = activeCustomSegments.map((_, idx) => `[seg_bv${idx}]`).join("");
			filterParts.push(`[seg_base_v]split=${activeCustomSegments.length}${splitOuts}`);
			if (clipHasAudio[0]) {
				const asplitOuts = activeCustomSegments.map((_, idx) => `[seg_ba${idx}]`).join("");
				filterParts.push(`[0:a]asplit=${activeCustomSegments.length}${asplitOuts}`);
			}
		} else {
			filterParts.push("[seg_base_v]null[seg_bv0]");
			if (clipHasAudio[0]) {
				filterParts.push("[0:a]anull[seg_ba0]");
			}
		}

		for (let i = 0; i < activeCustomSegments.length; i++) {
			const seg = activeCustomSegments[i];
			appendNormalizedTimelineSegment({
				index: i,
				inputVideoLabel: `seg_bv${i}`,
				inputAudioLabel: `seg_ba${i}`,
				hasSourceAudio: clipHasAudio[0],
				rawDuration: maxSrcDur,
				start: seg.start,
				end: seg.end,
				speed: seg.speed,
				speedCurve: seg.speedCurve,
				zoom: seg.zoom,
				effect: seg.effect,
				transition: seg.transition,
				transitionDuration: seg.transitionDuration,
				volume: seg.volume,
				reverse: seg.reverse,
				boomerang: seg.boomerang,
				freezeSeconds: seg.freezeSeconds,
				width,
				height,
				defaultTransitionType: transitionType,
				defaultTransitionDuration: transitionDuration,
				filterParts,
				normalizedVideoLabels,
				normalizedAudioLabels,
				effectiveSegmentDurations,
				segmentTransitions,
			});
		}
	} else if (activeMultiClipSpecs.length > 0) {
		const anyAudio = clipHasAudio.some(Boolean);
		for (let i = 0; i < activeMultiClipSpecs.length; i++) {
			const spec = activeMultiClipSpecs[i];
			const clipDur = clipDurations[i] > 0 ? clipDurations[i] : 120;
			filterParts.push(
				buildSmartFramingFilter({
					inputLabel: `${i}:v`,
					outputLabel: `mc_base_v${i}`,
					width,
					height,
					fitMode,
					smartCropRect: smartCropRects?.[i],
					suffixFilters: ["fps=30", "settb=AVTB"],
				}),
			);
			appendNormalizedTimelineSegment({
				index: i,
				inputVideoLabel: `mc_base_v${i}`,
				inputAudioLabel: `${i}:a`,
				hasSourceAudio: clipHasAudio[i],
				rawDuration: clipDur,
				start: spec.start ?? 0,
				end: spec.end ?? clipDur,
				speed: spec.speed,
				speedCurve: spec.speedCurve,
				zoom: spec.zoom,
				effect: spec.effect,
				transition: spec.transition,
				transitionDuration: spec.transitionDuration,
				volume: spec.volume,
				reverse: spec.reverse,
				boomerang: spec.boomerang,
				freezeSeconds: spec.freezeSeconds,
				width,
				height,
				defaultTransitionType: transitionType,
				defaultTransitionDuration: transitionDuration,
				filterParts,
				normalizedVideoLabels,
				normalizedAudioLabels,
				effectiveSegmentDurations,
				segmentTransitions,
				forceIncludeSilentAudio: anyAudio,
			});
		}
	} else if (useCutSegments) {
		const framedSingle = buildSmartFramingFilter({
			inputLabel: "0:v",
			outputLabel: "cut_base_v",
			width,
			height,
			fitMode,
			suffixFilters: ["fps=30"],
		});
		filterParts.push(framedSingle);

		const cutVideoRefs: string[] = [];
		const cutAudioRefs: string[] = [];
		const segCount = speechSegments.length;

		if (segCount > 1) {
			const splitOuts = speechSegments
				.map((_, idx) => `[cv_s${idx}]`)
				.join("");
			filterParts.push(`[cut_base_v]split=${segCount}${splitOuts}`);
			if (clipHasAudio[0]) {
				const asplitOuts = speechSegments
					.map((_, idx) => `[ca_s${idx}]`)
					.join("");
				filterParts.push(`[0:a]asplit=${segCount}${asplitOuts}`);
			}
		} else {
			filterParts.push("[cut_base_v]null[cv_s0]");
			if (clipHasAudio[0]) {
				filterParts.push("[0:a]anull[ca_s0]");
			}
		}

		for (let i = 0; i < segCount; i++) {
			const seg = speechSegments[i];
			filterParts.push(
				`[cv_s${i}]trim=start=${seg.start.toFixed(3)}:end=${seg.end.toFixed(3)},setpts=PTS-STARTPTS[cv_t${i}]`,
			);
			cutVideoRefs.push(`[cv_t${i}]`);
			if (clipHasAudio[0]) {
				filterParts.push(
					`[ca_s${i}]atrim=start=${seg.start.toFixed(3)}:end=${seg.end.toFixed(3)},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo[ca_t${i}]`,
				);
				cutAudioRefs.push(`[ca_t${i}]`);
			}
		}

		if (clipHasAudio[0]) {
			const interleaved = cutVideoRefs
				.map((v, i) => `${v}${cutAudioRefs[i]}`)
				.join("");
			filterParts.push(
				`${interleaved}concat=n=${segCount}:v=1:a=1[v_joined][a_joined]`,
			);
			normalizedAudioLabels.push("a_joined");
		} else {
			filterParts.push(
				`${cutVideoRefs.join("")}concat=n=${segCount}:v=1:a=0[v_joined]`,
			);
		}
		normalizedVideoLabels.push("v_joined");
	} else {
		const anyAudio = clipHasAudio.some(Boolean);
		for (let i = 0; i < sourcePaths.length; i++) {
			const vLbl = `nv${i}`;
			filterParts.push(
				buildSmartFramingFilter({
					inputLabel: `${i}:v`,
					outputLabel: vLbl,
					width,
					height,
					fitMode,
					smartCropRect: smartCropRects?.[i],
					suffixFilters: ["fps=30", "settb=AVTB", "setpts=PTS-STARTPTS"],
				}),
			);
			normalizedVideoLabels.push(vLbl);

			if (anyAudio) {
				if (clipHasAudio[i]) {
					filterParts.push(
						`[${i}:a]asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo[na${i}]`,
					);
				} else {
					const dur = Math.max(0.5, clipDurations[i] || 2);
					filterParts.push(
						`anullsrc=r=48000:cl=stereo:d=${dur.toFixed(3)}[na${i}]`,
					);
				}
				normalizedAudioLabels.push(`na${i}`);
			}
		}
	}

	let joinedVideoLabel = normalizedVideoLabels[0];
	let joinedAudioLabel =
		normalizedAudioLabels.length > 0 ? normalizedAudioLabels[0] : "";
	const transitionOffsets: { offsetSeconds: number; transitionType: string }[] = [];
	let totalEstimatedDuration =
		effectiveSegmentDurations.length > 0
			? effectiveSegmentDurations[0] || 2.0
			: clipDurations[0] || 2.0;

	if (!useCutSegments && normalizedVideoLabels.length > 1 && layoutMode && layoutMode !== "single") {
		const isCustomSegs = effectiveSegmentDurations.length === normalizedVideoLabels.length;
		const durs = isCustomSegs
			? effectiveSegmentDurations
			: clipDurations.map((d) => (d > 0 ? d : 2.0));
		const minDur = Math.max(0.4, Math.min(...durs));
		filterParts.push(
			...buildMultiLayoutStageFilter({
				layoutMode,
				inputLabels: normalizedVideoLabels,
				outputLabel: "v_stitched",
				width,
				height,
				durationSeconds: minDur,
			}),
		);
		joinedVideoLabel = "v_stitched";
		if (normalizedAudioLabels.length > 0) {
			joinedAudioLabel = normalizedAudioLabels[0];
			for (let ai = 1; ai < normalizedAudioLabels.length; ai++) {
				filterParts.push(`[${normalizedAudioLabels[ai]}]anullsink`);
			}
		}
		totalEstimatedDuration = minDur;
	} else if (!useCutSegments && normalizedVideoLabels.length > 1) {
		const isCustomSegs = effectiveSegmentDurations.length === normalizedVideoLabels.length;
		const durs = isCustomSegs
			? effectiveSegmentDurations
			: clipDurations.map((d) => (d > 0 ? d : 2.0));
		const defaultRequestedTransition = String(transitionType ?? "fade");
		const defaultXfade = isGlTransitionType({
			transition: defaultRequestedTransition,
		})
			? mapGlTransitionToXfadeFallback({
					transition: defaultRequestedTransition,
				})
			: sanitizeXfadeType({ transitionType: defaultRequestedTransition });
		let timelineEnd = durs[0] || 2.0;

		for (let i = 1; i < normalizedVideoLabels.length; i++) {
			const nextV = normalizedVideoLabels[i];
			const outV = i === normalizedVideoLabels.length - 1 ? "v_stitched" : `vx${i}`;
			const curDur = durs[i] || 2.0;
			const prevDur = durs[i - 1] || 2.0;

			const stepTrans = isCustomSegs
				? segmentTransitions[i - 1]
				: {
						type: defaultXfade,
						requestedType: defaultRequestedTransition,
						duration: transitionDuration,
					};

			if (stepTrans.type === "cut") {
				transitionOffsets.push({
					offsetSeconds: timelineEnd,
					transitionType: "cut",
				});
				if (joinedAudioLabel && normalizedAudioLabels[i]) {
					const outA =
						i === normalizedVideoLabels.length - 1 ? "a_stitched" : `ax${i}`;
					filterParts.push(
						`[${joinedVideoLabel}][${joinedAudioLabel}][${nextV}][${normalizedAudioLabels[i]}]concat=n=2:v=1:a=1[${outV}][${outA}]`,
					);
					joinedAudioLabel = outA;
				} else {
					filterParts.push(
						`[${joinedVideoLabel}][${nextV}]concat=n=2:v=1:a=0[${outV}]`,
					);
				}
				joinedVideoLabel = outV;
				timelineEnd += curDur;
			} else {
				const maxAllowedFade = Math.min(prevDur * 0.4, curDur * 0.4);
				const fadeDur = Math.max(
					0.12,
					Math.min(stepTrans.duration, maxAllowedFade),
				);
				const offset = Math.max(0.08, timelineEnd - fadeDur);
				transitionOffsets.push({
					offsetSeconds: offset,
					transitionType: stepTrans.requestedType,
				});
				filterParts.push(
					`[${joinedVideoLabel}][${nextV}]xfade=transition=${stepTrans.type}:duration=${fadeDur.toFixed(3)}:offset=${offset.toFixed(3)}[${outV}]`,
				);
				joinedVideoLabel = outV;

				if (joinedAudioLabel && normalizedAudioLabels[i]) {
					const outA =
						i === normalizedVideoLabels.length - 1 ? "a_stitched" : `ax${i}`;
					filterParts.push(
						`[${joinedAudioLabel}][${normalizedAudioLabels[i]}]acrossfade=d=${fadeDur.toFixed(3)}[${outA}]`,
					);
					joinedAudioLabel = outA;
				}
				timelineEnd = offset + curDur;
			}
		}
		totalEstimatedDuration = timelineEnd;
	} else if (effectiveSegmentDurations.length > 0) {
		totalEstimatedDuration = effectiveSegmentDurations.reduce((a, b) => a + b, 0);
	} else if (clipDurations.length > 0) {
		totalEstimatedDuration = clipDurations.reduce((a, b) => a + (b || 0), 0);
	}

	let currentVideoLabel = joinedVideoLabel;
	const safeTotalDur = Math.max(0.5, totalEstimatedDuration || 5);
	if (glBridges && glBridges.length > 0) {
		for (let i = 0; i < glBridges.length; i++) {
			const br = glBridges[i];
			const brIdx = nextDynamicInputIdx++;
			inputs.push("-i", br.clipPath);
			const startSec = Math.max(0, br.offsetSeconds);
			const endSec = startSec + Math.max(0.12, br.durationSeconds);
			filterParts.push(
				`[${brIdx}:v]fps=30,scale=${width}:${height},format=yuv420p,setpts=PTS-STARTPTS+${startSec.toFixed(3)}/TB[glb_${i}]`,
			);
			filterParts.push(
				`[${currentVideoLabel}][glb_${i}]overlay=0:0:enable='between(t,${startSec.toFixed(3)},${endSec.toFixed(3)})':eof_action=pass[v_glb_${i}]`,
			);
			currentVideoLabel = `v_glb_${i}`;
		}
	}

	const speedParts = buildSpeedFilterParts({ speed });
	const postFilters: string[] = [];
	if (speedParts.videoFilter) postFilters.push(speedParts.videoFilter);
	const globalCurveFilter = buildSpeedCurveSetptsFilter({
		curve: speedCurve,
		durationSeconds: totalEstimatedDuration || 5,
	});
	if (globalCurveFilter && activeCustomSegments.length === 0 && activeMultiClipSpecs.length === 0) {
		postFilters.push(globalCurveFilter);
	}
	const opticalFilter = buildOpticalFlowFilter({ enabled: opticalFlow });
	if (opticalFilter) postFilters.push(opticalFilter);
	postFilters.push(...buildFfmpegColorFilters({ grade }));
	postFilters.push(
		...resolveFilmLookFilters({ filmLook, vignette, filmGrain }),
	);
	if (artStyle && artStyle !== "none") {
		postFilters.push(...resolveCinemaArtFilters({ artStyle }));
	}
	if (capcutEffect && capcutEffect !== "none") {
		postFilters.push(
			...resolveCapCutSegmentEffectFilters({
				effect: capcutEffect,
				durationSeconds: totalEstimatedDuration || 5,
				width,
				height,
			}),
		);
	}

	if (postFilters.length > 0) {
		filterParts.push(`[${currentVideoLabel}]${postFilters.join(",")}[v_pre_ov]`);
		currentVideoLabel = "v_pre_ov";
	}

	if (artOverlayIdx !== -1) {
		filterParts.push(
			`[${artOverlayIdx}:v]trim=duration=${safeTotalDur.toFixed(3)},setpts=PTS-STARTPTS,scale=${width}:${height},format=rgba[art_ov]`,
		);
		filterParts.push(
			`[${currentVideoLabel}][art_ov]overlay=0:0:eof_action=pass:format=auto[v_post_art]`,
		);
		currentVideoLabel = "v_post_art";
	}

	if (remotionOverlayIdx !== -1) {
		filterParts.push(
			`[${remotionOverlayIdx}:v]trim=duration=${safeTotalDur.toFixed(3)},setpts=PTS-STARTPTS,scale=${width}:${height},format=rgba[rm_ov]`,
		);
		filterParts.push(
			`[${currentVideoLabel}][rm_ov]overlay=0:0:eof_action=pass:format=auto[v_post_rm]`,
		);
		currentVideoLabel = "v_post_rm";
	}

	if (cinemaBars) {
		filterParts.push(
			`[${currentVideoLabel}]${buildCinemaBarsFilter({ width, height })}[v_post_bars]`,
		);
		currentVideoLabel = "v_post_bars";
	}

	if (hookTitle) {
		if (titleIdx !== -1 && subjectMaskIdx !== -1 && textBehindSubject) {
			filterParts.push(`[${currentVideoLabel}]split=2[v_tb_bg][v_tb_fg]`);
			filterParts.push(
				...buildAnimatedTitleOverlayFilter({
					baseVideoLabel: "v_tb_bg",
					titleInputIndex: titleIdx,
					outputVideoLabel: "v_tb_titled",
					hookTitle,
					canvasHeight: height,
				}),
			);
			filterParts.push("[v_tb_fg]format=rgba[v_tb_fg_rgba]");
			filterParts.push(
				`[${subjectMaskIdx}:v]trim=duration=${safeTotalDur.toFixed(3)},setpts=PTS-STARTPTS,scale=${width}:${height},format=gray[fg_mask]`,
			);
			filterParts.push("[v_tb_fg_rgba][fg_mask]alphamerge[fg_cutout]");
			filterParts.push(
				"[v_tb_titled][fg_cutout]overlay=0:0:eof_action=pass:format=auto[v_post_title]",
			);
			currentVideoLabel = "v_post_title";
		} else if (titleIdx !== -1) {
			filterParts.push(
				...buildAnimatedTitleOverlayFilter({
					baseVideoLabel: currentVideoLabel,
					titleInputIndex: titleIdx,
					outputVideoLabel: "v_post_title",
					hookTitle,
					canvasHeight: height,
				}),
			);
			currentVideoLabel = "v_post_title";
		} else {
			const hookFilter = buildHookTitleDrawtextFilter({ hookTitle });
			if (hookFilter) {
				filterParts.push(`[${currentVideoLabel}]${hookFilter}[v_post_title]`);
				currentVideoLabel = "v_post_title";
			}
		}
	}

	const finalOverlayFilters: string[] = [];
	if (watermarkText) {
		const wm = buildWatermarkDrawtextFilter({
			text: watermarkText,
			position: watermarkPosition,
		});
		if (wm) finalOverlayFilters.push(wm);
	}
	if (subtitleAssPath) {
		finalOverlayFilters.push(
			`ass=filename='${escapeFfmpegFilterPath({ filePath: subtitleAssPath })}'`,
		);
	}
	if (finalOverlayFilters.length > 0) {
		filterParts.push(
			`[${currentVideoLabel}]${finalOverlayFilters.join(",")}[vout]`,
		);
	} else {
		filterParts.push(`[${currentVideoLabel}]null[vout]`);
	}

	const dspFilters = buildAudioDspFilterChain({ audioPreset });
	const dspSuffix = dspFilters.length > 0 ? `,${dspFilters.join(",")}` : "";
	const tempoChain = speedParts.audioFilters;
	const tempoPrefix = tempoChain.length > 0 ? `${tempoChain.join(",")},` : "";

	const speechMixInputs: string[] = [];
	if (joinedAudioLabel) {
		const duckVol = voiceoverIdx !== -1 ? "volume=0.32" : "volume=1.0";
		filterParts.push(
			`[${joinedAudioLabel}]${tempoPrefix}${duckVol}${voiceoverIdx === -1 ? dspSuffix : ""}[src_a_final]`,
		);
		speechMixInputs.push("[src_a_final]");
	}
	if (voiceoverIdx !== -1) {
		filterParts.push(
			`[${voiceoverIdx}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=1.35${dspSuffix}[vo_a_final]`,
		);
		speechMixInputs.push("[vo_a_final]");
	}

	let hasSpeechBus = false;
	if (speechMixInputs.length === 1) {
		filterParts.push(`${speechMixInputs[0]}anull[speech_bus]`);
		hasSpeechBus = true;
	} else if (speechMixInputs.length > 1) {
		filterParts.push(
			`${speechMixInputs.join("")}amix=inputs=${speechMixInputs.length}:duration=longest:normalize=0[speech_bus]`,
		);
		hasSpeechBus = true;
	}

	let hasBaseAudio = hasSpeechBus;
	let baseAudioLabel = "";
	if (bgmIdx !== -1) {
		if (hasSpeechBus) {
			filterParts.push(
				...buildBgmDuckingAudioGraph({
					speechLabel: "speech_bus",
					bgmLabel: `${bgmIdx}:a`,
					outputLabel: "a_base_mix",
					bgmVolume,
					ducking: bgmDucking,
				}),
			);
		} else {
			const clampedVol = Math.max(0.05, Math.min(0.6, bgmVolume));
			filterParts.push(
				`[${bgmIdx}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${clampedVol.toFixed(2)}[a_base_mix]`,
			);
		}
		hasBaseAudio = true;
		baseAudioLabel = "a_base_mix";
	} else if (hasSpeechBus) {
		baseAudioLabel = "speech_bus";
	}

	const scheduledSfxEvents =
		sfxWavByType && autoSfx && autoSfx !== "none"
			? computeTransitionSfxEvents({
					transitionOffsets,
					autoSfx,
					sfxVolume,
				}).filter((ev) => Boolean(sfxWavByType[ev.type]))
			: [];

	let hasFinalAudio = hasBaseAudio;
	if (scheduledSfxEvents.length > 0 && sfxWavByType) {
		const mixLabels: string[] = [];
		if (hasBaseAudio && baseAudioLabel) {
			mixLabels.push(`[${baseAudioLabel}]`);
		} else {
			filterParts.push(
				`anullsrc=r=48000:cl=stereo:d=${Math.max(1, totalEstimatedDuration).toFixed(3)}[sfx_silent_base]`,
			);
			mixLabels.push("[sfx_silent_base]");
		}

		for (let i = 0; i < scheduledSfxEvents.length; i++) {
			const ev = scheduledSfxEvents[i];
			const wavPath = sfxWavByType[ev.type];
			if (!wavPath) continue;
			const inputIdx = nextDynamicInputIdx++;
			inputs.push("-i", wavPath);
			const delayMs = Math.max(1, Math.round(ev.timeSeconds * 1000));
			filterParts.push(
				`[${inputIdx}:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay=${delayMs}|${delayMs},volume=${ev.volume.toFixed(2)}[sfx_bus_${i}]`,
			);
			mixLabels.push(`[sfx_bus_${i}]`);
		}
		filterParts.push(
			`${mixLabels.join("")}amix=inputs=${mixLabels.length}:duration=first:normalize=0[aout]`,
		);
		hasFinalAudio = true;
	} else if (hasBaseAudio && baseAudioLabel) {
		filterParts.push(`[${baseAudioLabel}]anull[aout]`);
	}

	const mapArgs = hasFinalAudio
		? ["-map", "[vout]", "-map", "[aout]"]
		: ["-map", "[vout]", "-an"];
	const audioCodecArgs = hasFinalAudio
		? ["-c:a", "aac", "-b:a", "192k", "-ar", "48000"]
		: [];

	const resolvedColorArgs =
		colorTags && colorTags.length > 0
			? colorTags
			: [
					"-colorspace",
					"bt709",
					"-color_trc",
					"bt709",
					"-color_primaries",
					"bt709",
					"-color_range",
					"tv",
				];

	return {
		args: [
			...inputs,
			"-filter_complex",
			filterParts.join(";"),
			...mapArgs,
			...encodeArgs,
			"-pix_fmt",
			"yuv420p",
			...resolvedColorArgs,
			...audioCodecArgs,
			"-shortest",
			"-movflags",
			"+faststart",
			outputPath,
		],
		sfxEventsCount: scheduledSfxEvents.length,
	};
}

export async function renderLocalClipsToMp4(
	options: FactoryClipRenderOptions,
): Promise<RenderMp4Result> {
	const {
		sourcePaths,
		outputFilename,
		ratio = "9:16",
		fitMode = "contain",
		layoutMode = "single",
		transitionType = "fade",
		transitionDuration = 0.4,
		speed = 1,
		speedCurve,
		grade,
		filmLook = "none",
		vignette = false,
		filmGrain = false,
		capcutEffect,
		editStyle,
		artStyle,
		artOverlay,
		htmlTemplate = "none",
		customHtmlScene,
		remotionTemplate = "none",
		remotionProps,
		audioReactive = false,
		cinemaBars,
		textBehindSubject,
		hookTitle,
		segments,
		clipSpecs,
		watermarkText,
		watermarkPosition = "bottom-right",
		audioPreset = "broadcast",
		cues = [],
		captionStyle = "HormoziYellow",
		captionMode = "block",
		voiceoverAudioUrl,
		bgmPath,
		bgmVolume = 0.18,
		bgmDucking = true,
		beatSync = false,
		autoSfx = "none",
		sfxVolume = 0.55,
		autoCutSilence = false,
		stabilize = false,
		opticalFlow = false,
		hardwareAccel = "auto",
	} = options;

	if (sourcePaths.length === 0) {
		throw new Error("At least one source clip is required to render");
	}

	const outputDir = getRenderedVideosDir();
	await mkdir(outputDir, { recursive: true });
	const cleanFilename = sanitizeRenderFilename({ filename: outputFilename });
	const outputPath = resolveRenderOutputPath({ filename: cleanFilename });

	const primaryInfo = await probeVideoStreamInfo({ filePath: sourcePaths[0] });
	const resolution = resolveRatioDimensions({
		ratio,
		sourceWidth: primaryInfo.width,
		sourceHeight: primaryInfo.height,
	});

	const validColorTags: string[] = [];
	const allowedTags = new Set(["bt709", "smpte170m", "bt470bg", "bt2020nc", "bt2020c", "fcc", "bt470m"]);
	if (primaryInfo.colorSpace && allowedTags.has(primaryInfo.colorSpace)) {
		validColorTags.push("-colorspace", primaryInfo.colorSpace);
	}
	if (primaryInfo.colorTransfer && allowedTags.has(primaryInfo.colorTransfer)) {
		validColorTags.push("-color_trc", primaryInfo.colorTransfer);
	}
	if (primaryInfo.colorPrimaries && allowedTags.has(primaryInfo.colorPrimaries)) {
		validColorTags.push("-color_primaries", primaryInfo.colorPrimaries);
	}
	if (primaryInfo.colorRange === "tv" || primaryInfo.colorRange === "pc") {
		validColorTags.push("-color_range", primaryInfo.colorRange);
	}

	let assTempPath: string | undefined;
	let titlePngTempPath: string | undefined;
	let artWorkDir: string | undefined;
	const tempStabilizedPaths: string[] = [];
	try {
		const directorBlueprint = applyDirectorEditBlueprint({
			editStyle,
			current: {
				artStyle,
				artOverlay,
				cinemaBars,
				beatSync: options.beatSync,
				autoSfx: autoSfx && autoSfx !== "none" ? autoSfx : undefined,
				sfxVolume: options.sfxVolume,
				speedCurve: options.speedCurve,
				transitionType: options.transitionType,
			},
		});
		const effectiveFilmLook = filmLook;
		const effectiveVignette = vignette;
		const effectiveFilmGrain = filmGrain;
		const effectiveArtStyle = directorBlueprint.artStyle ?? artStyle ?? "none";
		const effectiveArtOverlay =
			directorBlueprint.artOverlay ?? artOverlay ?? "none";
		const effectiveCinemaBars =
			directorBlueprint.cinemaBars ?? Boolean(cinemaBars);
		const effectiveTextBehindSubject = Boolean(textBehindSubject);
		const effectiveAutoSfx =
			autoSfx && autoSfx !== "none"
				? autoSfx
				: (directorBlueprint.autoSfx ?? autoSfx);
		const effectiveTransitionType =
			options.transitionType && options.transitionType !== "fade"
				? options.transitionType
				: (directorBlueprint.transitionType ?? transitionType);

		if (cues.length > 0) {
			assTempPath = path.join(
				tmpdir(),
				`opencut_subs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.ass`,
			);
			const assText = buildAssSubtitles({
				cues,
				resolution,
				captionStyle,
				captionMode,
			});
			await writeFile(assTempPath, assText, "utf8");
		}

		let titleRenderer: "canvas-skia" | "drawtext" | undefined;
		if (hookTitle?.text?.trim()) {
			const candidatePngPath = path.join(
				tmpdir(),
				`opencut_title_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.png`,
			);
			try {
				await renderHookTitlePng({
					hookTitle,
					canvasWidth: resolution.width,
					canvasHeight: resolution.height,
					outputPath: candidatePngPath,
				});
				titlePngTempPath = candidatePngPath;
				titleRenderer = "canvas-skia";
			} catch {
				titleRenderer = "drawtext";
			}
		}

		const workingPaths: string[] = [];
		if (stabilize) {
			for (let i = 0; i < sourcePaths.length; i++) {
				const stabPath = path.join(
					tmpdir(),
					`opencut_stab_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}.mp4`,
				);
				tempStabilizedPaths.push(stabPath);
				await stabilizeLocalVideoClip({
					inputPath: sourcePaths[i],
					outputPath: stabPath,
				});
				workingPaths.push(stabPath);
			}
		} else {
			workingPaths.push(...sourcePaths);
		}

		let voiceoverPath: string | undefined;
		if (voiceoverAudioUrl?.startsWith("/api/voice/files/")) {
			const voiceFile = voiceoverAudioUrl.slice("/api/voice/files/".length);
			const candidatePath = resolveVoiceAudioPath({ filename: voiceFile });
			if (existsSync(candidatePath)) {
				voiceoverPath = candidatePath;
			}
		}

		const clipDurations = await Promise.all(
			workingPaths.map((p) => probeVideoDuration({ filePath: p })),
		);
		const clipHasAudio = await Promise.all(
			workingPaths.map((p) => probeHasAudioStream({ filePath: p })),
		);

		let workingSegments = segments ? [...segments] : undefined;
		let workingClipSpecs = clipSpecs ? [...clipSpecs] : undefined;
		let bpm: number | undefined;
		let beatSnapped = false;

		if (beatSync) {
			const beatSourcePath =
				bgmPath || (clipHasAudio[0] ? workingPaths[0] : undefined);
			if (beatSourcePath) {
				const beatAnalysis = await analyzeAudioBeatsFromFile({
					filePath: beatSourcePath,
				});
				bpm = beatAnalysis.bpm;
				if (beatAnalysis.beatTimestamps.length >= 2) {
					if (workingSegments && workingSegments.length > 0 && workingPaths.length === 1) {
						const rawDurs = workingSegments.map((s) =>
							Math.max(0.4, s.end - s.start),
						);
						const maxDurs = workingSegments.map((s) =>
							Math.max(0.4, (clipDurations[0] || s.end) - s.start),
						);
						const snappedDurs = snapTimelineDurationsToBeats({
							clipDurations: rawDurs,
							beats: beatAnalysis.beatTimestamps,
							maxDurations: maxDurs,
						});
						workingSegments = workingSegments.map((s, i) => ({
							...s,
							end: Math.round((s.start + snappedDurs[i]) * 1000) / 1000,
						}));
						beatSnapped = true;
					} else if (
						workingClipSpecs &&
						workingClipSpecs.length === workingPaths.length &&
						workingClipSpecs.length > 0
					) {
						const rawDurs = workingClipSpecs.map((spec, i) => {
							const dur = clipDurations[i] > 0 ? clipDurations[i] : 3;
							return Math.max(0.4, (spec.end ?? dur) - (spec.start ?? 0));
						});
						const maxDurs = workingClipSpecs.map((spec, i) => {
							const dur = clipDurations[i] > 0 ? clipDurations[i] : 120;
							return Math.max(0.4, dur - (spec.start ?? 0));
						});
						const snappedDurs = snapTimelineDurationsToBeats({
							clipDurations: rawDurs,
							beats: beatAnalysis.beatTimestamps,
							maxDurations: maxDurs,
						});
						workingClipSpecs = workingClipSpecs.map((spec, i) => {
							const start = spec.start ?? 0;
							return {
								...spec,
								start,
								end: Math.round((start + snappedDurs[i]) * 1000) / 1000,
							};
						});
						beatSnapped = true;
					} else if (workingPaths.length > 1) {
						const snappedDurs = snapTimelineDurationsToBeats({
							clipDurations,
							beats: beatAnalysis.beatTimestamps,
							maxDurations: clipDurations,
						});
						workingClipSpecs = snappedDurs.map((d) => ({ start: 0, end: d }));
						beatSnapped = true;
					}
				}
			}
		}

		let smartCropRects: (SmartCropRect | undefined)[] | undefined;
		if (fitMode === "auto-reframe") {
			smartCropRects = await Promise.all(
				workingPaths.map(async (p, idx) => {
					const info =
						idx === 0 ? primaryInfo : await probeVideoStreamInfo({ filePath: p });
					return detectVideoSmartCropRect({
						videoPath: p,
						sourceWidth: info.width,
						sourceHeight: info.height,
						targetWidth: resolution.width,
						targetHeight: resolution.height,
						durationSeconds: clipDurations[idx] || info.durationSeconds || 3,
					}).catch(() => undefined);
				}),
			);
		}

		const sfxWavByType: Partial<Record<SfxType, string>> = {};
		if (effectiveAutoSfx && effectiveAutoSfx !== "none") {
			await Promise.all(
				SFX_TYPES.map(async (sfxType) => {
					sfxWavByType[sfxType] = await ensureSfxWavFile({ type: sfxType });
				}),
			);
		}

		artWorkDir = await mkdtemp(path.join(tmpdir(), "opencut_art_"));

		const needEnvelope =
			Boolean(audioReactive) ||
			remotionTemplate === "audio-reactive-spectrum" ||
			(Boolean(remotionTemplate && remotionTemplate !== "none") &&
				Boolean(bgmPath || clipHasAudio[0]));
		let audioEnvelope: number[] = [];
		if (needEnvelope) {
			const envSourcePath = bgmPath || (clipHasAudio[0] ? workingPaths[0] : undefined);
			if (envSourcePath) {
				const envRes = await extractAudioEnergyEnvelope({
					filePath: envSourcePath,
					fps: 24,
					maxSeconds: 20,
				});
				audioEnvelope = envRes.envelope;
			}
		}

		let artOverlayAsset:
			| { assetPath: string; isAnimatedVideo: boolean }
			| undefined;
		let usedThreeJsWebGL = false;
		const hasCustomStage = Boolean(customHtmlScene?.trim());
		const hasHtmlTemplate = Boolean(htmlTemplate && htmlTemplate !== "none");
		const hasArtOverlay = Boolean(effectiveArtOverlay && effectiveArtOverlay !== "none");

		if (hasArtOverlay || hasHtmlTemplate || hasCustomStage) {
			const artRes = await renderMotionArtOverlayAsset({
				artOverlay: effectiveArtOverlay,
				htmlTemplate,
				customHtmlScene,
				width: resolution.width,
				height: resolution.height,
				durationSeconds: Math.min(
					12.0,
					Math.max(1.2, primaryInfo.durationSeconds || 3.0),
				),
				fps: 24,
				outputDir: artWorkDir,
				titleText: remotionProps?.titleText ?? hookTitle?.text ?? "",
				subtitleText: remotionProps?.subtitleText ?? "",
				audioEnvelope,
			}).catch(() => undefined);
			if (artRes?.generated && artRes.assetPath) {
				artOverlayAsset = {
					assetPath: artRes.assetPath,
					isAnimatedVideo: artRes.isAnimatedVideo,
				};
				usedThreeJsWebGL = Boolean(artRes.usedThreeJsWebGL);
			}
		}

		let remotionAssetPath: string | undefined;
		if (remotionTemplate && remotionTemplate !== "none") {
			const rmRes = await renderRemotionOverlayAsset({
				template: remotionTemplate,
				titleText: remotionProps?.titleText ?? hookTitle?.text ?? "OPENCUT STUDIO",
				subtitleText: remotionProps?.subtitleText ?? "",
				badgeText: remotionProps?.badgeText ?? "",
				accentColor: remotionProps?.accentColor ?? "#facc15",
				width: resolution.width,
				height: resolution.height,
				durationSeconds: Math.min(
					12.0,
					Math.max(1.2, primaryInfo.durationSeconds || 3.0),
				),
				fps: 24,
				audioEnvelope,
				outputDir: artWorkDir,
			}).catch(() => undefined);
			if (rmRes?.rendered && rmRes.assetPath) {
				remotionAssetPath = rmRes.assetPath;
			}
		}

		let subjectMaskPath: string | undefined;
		if (
			effectiveTextBehindSubject &&
			titlePngTempPath &&
			workingPaths.length > 0
		) {
			const candidateMaskPath = path.join(artWorkDir, "subject_mask.png");
			const maskRes = await extractSubjectMaskPng({
				videoPath: workingPaths[0],
				sampleTimeSeconds: Math.min(1.0, (clipDurations[0] || 2) * 0.35),
				width: resolution.width,
				height: resolution.height,
				outputPath: candidateMaskPath,
			}).catch(() => ({ created: false }));
			if (maskRes.created) {
				subjectMaskPath = candidateMaskPath;
			}
		}

		const glBridgeSpecs =
			layoutMode === "single"
				? computeTimelineGlBridgeSpecs({
						workingPaths,
						clipDurations,
						segments: workingSegments,
						clipSpecs: workingClipSpecs,
						transitionType: effectiveTransitionType,
						transitionDuration,
					})
				: [];
		const renderedGlBridges: RenderedGlBridgeClip[] = [];
		for (let i = 0; i < glBridgeSpecs.length; i++) {
			const spec = glBridgeSpecs[i];
			const bridgeOutPath = path.join(artWorkDir, `gl_bridge_${i}.mp4`);
			const glRes = await renderGlTransitionBridgeClip({
				clipAPath: spec.clipAPath,
				clipBPath: spec.clipBPath,
				tailTimeA: spec.tailTimeA,
				headTimeB: spec.headTimeB,
				durationSeconds: spec.durationSeconds,
				width: resolution.width,
				height: resolution.height,
				fps: 24,
				transition: spec.transition,
				outputPath: bridgeOutPath,
			}).catch(() => ({ rendered: false }));
			if (glRes.rendered && existsSync(bridgeOutPath)) {
				renderedGlBridges.push({
					offsetSeconds: spec.offsetSeconds,
					durationSeconds: spec.durationSeconds,
					clipPath: bridgeOutPath,
				});
			}
		}

		let speechSegments: SpeechSegment[] = [];
		if (
			autoCutSilence &&
			workingPaths.length === 1 &&
			(!workingSegments || workingSegments.length === 0)
		) {
			speechSegments = await detectSpeechSegments({ filePath: workingPaths[0] });
		}

		const encoderInfo = await resolveHardwareEncoder({
			preferred: hardwareAccel,
		});

		const { args, sfxEventsCount } = buildMultiClipGraphArgs({
			sourcePaths: workingPaths,
			clipDurations,
			clipHasAudio,
			outputPath,
			width: resolution.width,
			height: resolution.height,
			fitMode,
			layoutMode,
			smartCropRects,
			transitionType: effectiveTransitionType,
			transitionDuration,
			speed,
			speedCurve,
			grade,
			filmLook: effectiveFilmLook,
			vignette: effectiveVignette,
			filmGrain: effectiveFilmGrain,
			capcutEffect,
			artStyle: effectiveArtStyle,
			artOverlayAsset,
			remotionAssetPath,
			cinemaBars: effectiveCinemaBars,
			textBehindSubject: effectiveTextBehindSubject,
			subjectMaskPath,
			glBridges: renderedGlBridges.length > 0 ? renderedGlBridges : undefined,
			hookTitle,
			titlePngPath: titlePngTempPath,
			segments: workingSegments,
			clipSpecs: workingClipSpecs,
			watermarkText,
			watermarkPosition,
			audioPreset,
			subtitleAssPath: assTempPath,
			voiceoverPath,
			bgmPath,
			bgmVolume,
			bgmDucking,
			autoSfx: effectiveAutoSfx,
			sfxVolume,
			sfxWavByType,
			opticalFlow,
			encodeArgs: encoderInfo.encodeArgs,
			colorTags: validColorTags.length > 0 ? validColorTags : undefined,
			speechSegments,
		});

		await execFileAsync("ffmpeg", args, {
			timeout: 180_000,
			maxBuffer: 8 * 1024 * 1024,
		});

		const stats = statSync(outputPath);
		const durationSeconds = await probeVideoDuration({ filePath: outputPath });

		return {
			success: true,
			filename: cleanFilename,
			outputPath,
			downloadUrl: `/api/muse/renders/${cleanFilename}`,
			sizeBytes: stats.size,
			durationSeconds,
			resolution,
			encoderUsed: encoderInfo.encoder,
			hardwareAccelerated: encoderInfo.hardwareAccelerated,
			...(encoderInfo.fallbackReason
				? { hardwareFallbackReason: encoderInfo.fallbackReason }
				: {}),
			...(stabilize ? { stabilized: true } : {}),
			...(bgmPath ? { bgmDucking } : {}),
			...(bpm !== undefined ? { bpm } : {}),
			...(beatSnapped ? { beatSnapped: true } : {}),
			...(sfxEventsCount > 0 ? { sfxEventsCount } : {}),
			...(titleRenderer ? { titleRenderer } : {}),
			...(editStyle && editStyle !== "standard" ? { editStyleUsed: editStyle } : {}),
			...(effectiveArtStyle && effectiveArtStyle !== "none"
				? { artStyleUsed: effectiveArtStyle }
				: {}),
			...(effectiveArtOverlay && effectiveArtOverlay !== "none"
				? { artOverlayUsed: effectiveArtOverlay }
				: {}),
			...(renderedGlBridges.length > 0
				? { glTransitionsCount: renderedGlBridges.length }
				: {}),
			...(layoutMode && layoutMode !== "single" ? { layoutModeUsed: layoutMode } : {}),
			...(remotionTemplate && remotionTemplate !== "none"
				? { remotionTemplateUsed: remotionTemplate }
				: {}),
			...(htmlTemplate && htmlTemplate !== "none"
				? { htmlTemplateUsed: htmlTemplate }
				: {}),
			...(audioReactive ? { audioReactiveUsed: true } : {}),
			...(usedThreeJsWebGL ? { usedThreeJsWebGL: true } : {}),
			...(speechSegments.length > 0
				? { speechSegmentsCount: speechSegments.length }
				: {}),
		};
	} finally {
		if (assTempPath && existsSync(assTempPath)) {
			await unlink(assTempPath).catch(() => undefined);
		}
		if (titlePngTempPath && existsSync(titlePngTempPath)) {
			await unlink(titlePngTempPath).catch(() => undefined);
		}
		if (artWorkDir && existsSync(artWorkDir)) {
			await rm(artWorkDir, { recursive: true, force: true }).catch(
				() => undefined,
			);
		}
		for (const stabPath of tempStabilizedPaths) {
			if (existsSync(stabPath)) {
				await unlink(stabPath).catch(() => undefined);
			}
		}
	}
}

export async function renderLocalVideoToMp4({
	sourcePath,
	outputFilename,
	ratio = "9:16",
	grade,
	audioPreset = "broadcast",
	cues = [],
	captionStyle = "HormoziYellow",
	voiceoverAudioUrl,
}: {
	sourcePath: string;
	outputFilename: string;
	ratio?: "9:16" | "16:9" | "1:1" | string;
	grade: ColorGradeParams;
	audioPreset?: AudioDspPreset | string;
	cues?: RenderCue[];
	captionStyle?: string;
	voiceoverAudioUrl?: string;
}): Promise<RenderMp4Result> {
	return renderLocalClipsToMp4({
		sourcePaths: [sourcePath],
		outputFilename,
		ratio,
		grade,
		audioPreset,
		cues,
		captionStyle,
		voiceoverAudioUrl,
	});
}

export async function downloadRemoteMediaSafe({
	mediaUrl,
	prefix,
	ext,
	maxBytes = 250 * 1024 * 1024,
}: {
	mediaUrl: string;
	prefix: string;
	ext: string;
	maxBytes?: number;
}): Promise<string> {
	const tempPath = path.join(
		tmpdir(),
		`${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`,
	);
	const localHit = resolveLocalCharacterAssetFromUrl({ url: mediaUrl });
	if (localHit) {
		await copyFile(localHit, tempPath);
		return tempPath;
	}

	const parsed = new URL(mediaUrl);
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
		throw new Error("Only http:// and https:// source URLs are supported");
	}
	const headers = { "ngrok-skip-browser-warning": "true" };
	let response = await fetch(mediaUrl, {
		headers,
		signal: AbortSignal.timeout(90_000),
	});
	if (!response.ok) {
		throw new Error(
			`Failed to download remote media (${response.status} ${response.statusText})`,
		);
	}

	const ct = response.headers.get("content-type")?.toLowerCase() ?? "";
	if (ct.includes("text/html")) {
		const html = await response.text();
		// Attempt Google Drive virus-scan confirmation link extraction
		const confirmAction =
			/action="([^"]*drive\.usercontent\.google\.com\/download[^"]*)"/i.exec(
				html,
			);
		const uuidMatch = /name="uuid"\s+value="([^"]+)"/i.exec(html);
		const idMatch = /name="id"\s+value="([^"]+)"/i.exec(html);
		const confirmMatch = /confirm=([a-zA-Z0-9_-]+)/.exec(html);
		if (confirmAction?.[1] && idMatch?.[1]) {
			const retryUrl = new URL(confirmAction[1].replaceAll("&amp;", "&"));
			retryUrl.searchParams.set("id", idMatch[1]);
			retryUrl.searchParams.set("export", "download");
			retryUrl.searchParams.set("confirm", confirmMatch?.[1] ?? "t");
			if (uuidMatch?.[1]) retryUrl.searchParams.set("uuid", uuidMatch[1]);
			response = await fetch(retryUrl.toString(), {
				headers,
				signal: AbortSignal.timeout(90_000),
			});
			if (
				!response.ok ||
				response.headers.get("content-type")?.toLowerCase().includes("text/html")
			) {
				throw new Error(
					"Remote URL returned HTML interstitial instead of media binary (ensure public direct file link or upload via upload_asset)",
				);
			}
		} else {
			throw new Error(
				"Remote URL returned HTML page instead of video/audio binary (upload file via upload_asset or verify public download link)",
			);
		}
	}

	const arrayBuffer = await response.arrayBuffer();
	if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > maxBytes) {
		throw new Error("Remote media exceeds headless render size limit or is empty");
	}
	await writeFile(tempPath, Buffer.from(arrayBuffer));
	return tempPath;
}

export async function renderRemoteClipsToMp4({
	videoUrls,
	outputFilename,
	ratio = "9:16",
	fitMode = "contain",
	layoutMode = "single",
	transitionType = "fade",
	transitionDuration = 0.4,
	speed = 1,
	speedCurve,
	grade,
	filmLook = "none",
	vignette = false,
	filmGrain = false,
	capcutEffect,
	editStyle,
	artStyle,
	artOverlay,
	htmlTemplate = "none",
	customHtmlScene,
	remotionTemplate = "none",
	remotionProps,
	audioReactive = false,
	cinemaBars,
	textBehindSubject,
	hookTitle,
	segments,
	clipSpecs,
	watermarkText,
	watermarkPosition = "bottom-right",
	audioPreset = "broadcast",
	cues = [],
	captionStyle = "HormoziYellow",
	captionMode = "block",
	voiceoverAudioUrl,
	bgmUrl,
	bgmVolume = 0.18,
	bgmDucking = true,
	beatSync = false,
	autoSfx = "none",
	sfxVolume = 0.55,
	autoCutSilence = false,
	stabilize = false,
	opticalFlow = false,
	hardwareAccel = "auto",
}: Omit<FactoryClipRenderOptions, "sourcePaths" | "bgmPath"> & {
	videoUrls: string[];
	bgmUrl?: string;
}): Promise<RenderMp4Result> {
	const tempPaths: string[] = [];
	try {
		const downloadedByUrl = new Map<string, string>();
		const sourcePaths: string[] = [];
		for (const rawUrl of videoUrls.slice(0, 24)) {
			const cleanUrl = rawUrl.trim();
			let localPath = downloadedByUrl.get(cleanUrl);
			if (!localPath) {
				localPath = await downloadRemoteMediaSafe({
					mediaUrl: cleanUrl,
					prefix: "opencut_clip",
					ext: "mp4",
				});
				downloadedByUrl.set(cleanUrl, localPath);
				tempPaths.push(localPath);
			}
			sourcePaths.push(localPath);
		}

		let bgmPath: string | undefined;
		if (bgmUrl?.trim()) {
			bgmPath = await downloadRemoteMediaSafe({
				mediaUrl: bgmUrl.trim(),
				prefix: "opencut_bgm",
				ext: "mp3",
				maxBytes: 40 * 1024 * 1024,
			});
			tempPaths.push(bgmPath);
		}

		return await renderLocalClipsToMp4({
			sourcePaths,
			outputFilename,
			ratio,
			fitMode,
			layoutMode,
			transitionType,
			transitionDuration,
			speed,
			speedCurve,
			grade,
			filmLook,
			vignette,
			filmGrain,
			capcutEffect,
			editStyle,
			artStyle,
			artOverlay,
			htmlTemplate,
			customHtmlScene,
			remotionTemplate,
			remotionProps,
			audioReactive,
			cinemaBars,
			textBehindSubject,
			hookTitle,
			segments,
			clipSpecs,
			watermarkText,
			watermarkPosition,
			audioPreset,
			cues,
			captionStyle,
			captionMode,
			voiceoverAudioUrl,
			bgmPath,
			bgmVolume,
			bgmDucking,
			beatSync,
			autoSfx,
			sfxVolume,
			autoCutSilence,
			stabilize,
			opticalFlow,
			hardwareAccel,
		});
	} finally {
		for (const p of tempPaths) {
			if (existsSync(p)) {
				await unlink(p).catch(() => undefined);
			}
		}
	}
}

export async function renderRemoteVideoToMp4({
	videoUrl,
	outputFilename,
	ratio = "9:16",
	grade,
	audioPreset = "broadcast",
	cues = [],
	captionStyle = "HormoziYellow",
	voiceoverAudioUrl,
}: {
	videoUrl: string;
	outputFilename: string;
	ratio?: "9:16" | "16:9" | "1:1" | string;
	grade: ColorGradeParams;
	audioPreset?: AudioDspPreset | string;
	cues?: RenderCue[];
	captionStyle?: string;
	voiceoverAudioUrl?: string;
}): Promise<RenderMp4Result> {
	return renderRemoteClipsToMp4({
		videoUrls: [videoUrl],
		outputFilename,
		ratio,
		grade,
		audioPreset,
		cues,
		captionStyle,
		voiceoverAudioUrl,
	});
}
