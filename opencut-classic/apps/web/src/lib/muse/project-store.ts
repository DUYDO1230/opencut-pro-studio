import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { resolveWorkspaceRoot } from "@/lib/muse/workspace-root";
import type { SerializedProject, SerializedScene } from "@/services/storage/types";
import type {
	AudioTrack,
	EffectElement,
	EffectTrack,
	LibraryAudioElement,
	TextElement,
	TextTrack,
} from "@/timeline/types";
import type { MediaTime } from "@/wasm";
import {
	TICKS_PER_SECOND_CONST,
	TRANSITION_PRESETS,
	asMediaTime,
	buildTransitionAnimations,
	type TransitionPresetId,
} from "@/transitions/presets";
import { LUT_PRESETS, type ColorGradeParams } from "@/effects/color-grade-filter";
import type {
	CapCutEffectId,
	CapCutSegmentSpec,
	HookTitleSpec,
} from "@/lib/render/capcut-effects";
import type { HardwareAccelPreference } from "@/lib/render/premiere-pro-filters";
import { parseSrtToCues, type CaptionMode } from "@/lib/render/subtitle-engine";
import type {
	FilmLookPreset,
	VideoFitMode,
	WatermarkPosition,
	XfadeTransitionType,
} from "@/lib/render/video-factory-filters";
export { hydrateSerializedProject } from "./hydrate";

const CURRENT_PROJECT_VERSION_NUMBER = 31;

export function resolveMuseProjectsDir(): string {
	const envDir = process.env.MUSE_PROJECTS_DIR?.trim();
	if (envDir) {
		return resolve(envDir);
	}
	return join(resolveWorkspaceRoot(), "custom_modules", "muse_projects");
}

const SAFE_PROJECT_ID_RE = /^muse_[a-zA-Z0-9_-]{4,80}$/;

export interface MuseTranscriptCue {
	text: string;
	start: number;
	end: number;
}

export interface MuseVoiceoverRequest {
	text: string;
	voice?: string;
	rate?: string;
}

export interface MuseClipInput {
	videoUrl: string;
	title?: string;
	duration?: number;
	start?: number;
	end?: number;
	speed?: number;
	speedCurve?: string;
	zoom?: CapCutSegmentSpec["zoom"];
	effect?: CapCutEffectId | string;
	transition?: XfadeTransitionType | string;
	transitionDuration?: number;
	volume?: number;
	label?: string;
	reverse?: boolean;
	boomerang?: boolean;
	freezeSeconds?: number;
}

export interface MuseWatermarkInput {
	text: string;
	position?: WatermarkPosition | string;
}

export interface MuseBgmInput {
	url: string;
	volume?: number;
	ducking?: boolean;
}

export interface MuseCommandPayload {
	targetRatio?: "9:16" | "16:9" | "1:1" | "original" | string;
	fitMode?: VideoFitMode | string;
	colorPreset?:
		| "Original"
		| "NaturalEnhance"
		| "CinematicWarm"
		| "TealAndOrange"
		| "VintageClean"
		| "MoodyNoir"
		| "CyberNeon"
		| string;
	filmLook?: FilmLookPreset | string;
	vignette?: boolean;
	filmGrain?: boolean;
	capcutEffect?: CapCutEffectId | string;
	hookTitle?: HookTitleSpec;
	segments?: CapCutSegmentSpec[];
	captionStyle?: "HormoziYellow" | "CleanWhite" | string;
	captionMode?: CaptionMode | string;
	motionPreset?: TransitionPresetId | string;
	transitionType?: XfadeTransitionType | string;
	transitionDuration?: number;
	speed?: number;
	speedCurve?: string;
	beatSync?: boolean;
	autoSfx?: string;
	sfxVolume?: number;
	audioPreset?: "broadcast" | "podcast" | "clean-silence" | "raw" | string;
	editStyle?: string;
	artStyle?: string;
	artOverlay?: string;
	cinemaBars?: boolean;
	textBehindSubject?: boolean;
	layoutMode?: string;
	remotionTemplate?: string;
	remotionProps?: {
		titleText?: string;
		subtitleText?: string;
		badgeText?: string;
		accentColor?: string;
	};
	htmlTemplate?: string;
	customHtmlScene?: string;
	audioReactive?: boolean;
	voiceover?: MuseVoiceoverRequest;
	watermark?: MuseWatermarkInput;
	bgm?: MuseBgmInput;
	clips?: MuseClipInput[];
	autoRender?: boolean;
	autoTranscribe?: boolean;
	transcribeLanguage?: string;
	stabilize?: boolean;
	opticalFlow?: boolean;
	hardwareAccel?: HardwareAccelPreference | string;
	video: {
		videoId?: string;
		title?: string;
		videoUrl: string;
		duration?: number;
		transcript?: MuseTranscriptCue[];
		srt?: string;
	};
}

function secondsToTicks({ seconds }: { seconds: number }): MediaTime {
	return asMediaTime({ ticks: seconds * TICKS_PER_SECOND_CONST });
}

export function resolveColorPresetParams({
	colorPreset,
}: {
	colorPreset?: string;
}): ColorGradeParams {
	if (
		!colorPreset ||
		colorPreset.toLowerCase() === "original" ||
		colorPreset.toLowerCase() === "none"
	) {
		return {
			temperature: 0,
			exposure: 0,
			contrast: 100,
			saturation: 100,
		};
	}

	if (colorPreset === "NaturalEnhance") {
		return {
			temperature: 0,
			exposure: 0.03,
			contrast: 105,
			saturation: 106,
		};
	}

	const mapByPresetName: Record<string, string> = {
		CinematicWarm: "cinematic-warm",
		TealAndOrange: "teal-orange",
		VintageClean: "vintage-film",
		MoodyNoir: "moody-noir",
		CyberNeon: "cyber-neon",
	};
	const targetId = mapByPresetName[colorPreset] ?? colorPreset;
	const preset =
		LUT_PRESETS.find((item) => item.id === targetId) ?? LUT_PRESETS[0];

	return {
		temperature: preset.temperature,
		exposure: preset.exposure,
		contrast: preset.contrast,
		saturation: preset.saturation,
	};
}

function resolveMotionPresetId({
	motionPreset,
}: {
	motionPreset?: string;
}): TransitionPresetId {
	const matched = TRANSITION_PRESETS.find((item) => item.id === motionPreset);
	return matched ? matched.id : "overshoot-pop";
}

export function buildMuseSerializedProject({
	action = "create_auto_edit",
	payload,
	voiceoverAudioUrl,
	voiceoverDurationSeconds,
	sourceDimensions,
}: {
	action?: string;
	payload: MuseCommandPayload;
	voiceoverAudioUrl?: string;
	voiceoverDurationSeconds?: number;
	sourceDimensions?: { width: number; height: number };
}): {
	project: SerializedProject;
	timelineSummary: {
		totalDuration: number;
		totalDurationSeconds: number;
		cutsCount: number;
		captionsCount: number;
		resolution: { width: number; height: number };
		sourceVideoUrl: string;
		audioTracksCount: number;
		motionPreset: TransitionPresetId;
		audioPreset: string;
		fitMode: string;
		captionMode: string;
		filmLook: string;
		clipsCount: number;
		speed: number;
		stabilize: boolean;
		bgmDucking: boolean;
		editStyle: string;
		artStyle: string;
		artOverlay: string;
		cinemaBars: boolean;
		textBehindSubject: boolean;
		layoutMode: string;
		remotionTemplate: string;
		htmlTemplate: string;
		audioReactive: boolean;
	};
} {
	const video = payload.video;
	const segmentsCount =
		payload.segments && payload.segments.length > 0 ? payload.segments.length : 0;
	const clipsCount =
		segmentsCount > 0
			? segmentsCount
			: payload.clips && payload.clips.length > 0
				? payload.clips.length
				: 1;
	const fitMode = payload.fitMode ?? "contain";
	const captionMode = payload.captionMode ?? "block";
	const filmLook = payload.filmLook ?? "none";
	const speed =
		typeof payload.speed === "number" && Number.isFinite(payload.speed)
			? Math.max(0.5, Math.min(3.0, payload.speed))
			: 1;
	const ratio = payload.targetRatio ?? "original";
	const resolution =
		ratio === "original" && sourceDimensions && sourceDimensions.width > 0 && sourceDimensions.height > 0
			? {
					width: Math.max(2, Math.floor(sourceDimensions.width / 2) * 2),
					height: Math.max(2, Math.floor(sourceDimensions.height / 2) * 2),
				}
			: ratio === "16:9"
				? { width: 1920, height: 1080 }
				: ratio === "1:1"
					? { width: 1080, height: 1080 }
					: { width: 1080, height: 1920 };

	const projectId = `muse_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
	const sceneId = `scene_${projectId}`;
	const nowIso = new Date().toISOString();

	const parsedSrtCues =
		video.srt && video.srt.trim().length > 0
			? parseSrtToCues({ srtContent: video.srt })
			: [];

	const cues: MuseTranscriptCue[] =
		video.transcript && video.transcript.length > 0
			? video.transcript
			: parsedSrtCues;

	let currentSeconds = 0;
	const textElements: TextElement[] = [];

	const isHormozi = payload.captionStyle !== "CleanWhite";
	const captionColor = isHormozi ? "#FFFF00" : "#FFFFFF";
	const captionY =
		resolution.width === resolution.height
			? 260
			: resolution.width > resolution.height
				? 230
				: 360;
	const fontSize = resolution.width > resolution.height ? 14 : 18;
	const motionPresetId = resolveMotionPresetId({
		motionPreset: payload.motionPreset,
	});

	for (let i = 0; i < cues.length; i++) {
		const cue = cues[i];
		const cueDurationSeconds = Math.max(1.0, cue.end - cue.start);
		const startTicks = secondsToTicks({ seconds: currentSeconds });
		const durTicks = secondsToTicks({ seconds: cueDurationSeconds });

		const popAnimations = buildTransitionAnimations({
			presetId: motionPresetId,
			clipDuration: durTicks,
			transitionDurationSeconds: Math.min(0.45, cueDurationSeconds * 0.4),
			baseOpacity: 1,
			baseScaleX: 1,
			baseScaleY: 1,
			basePositionX: 0,
			basePositionY: captionY,
		});

		const zeroTime = secondsToTicks({ seconds: 0 });
		textElements.push({
			id: `muse_sub_${i + 1}`,
			type: "text",
			name: `Caption ${i + 1}`,
			duration: durTicks,
			startTime: startTicks,
			trimStart: zeroTime,
			trimEnd: zeroTime,
			animations: popAnimations,
			params: {
				content: (cue.text || "").trim().toUpperCase(),
				fontSize,
				fontFamily: "Inter",
				color: captionColor,
				textAlign: "center",
				fontWeight: "bold",
				fontStyle: "normal",
				textDecoration: "none",
				letterSpacing: 0,
				lineHeight: 1.2,
				"background.enabled": true,
				"background.color": "#000000",
				"background.cornerRadius": 12,
				"background.paddingX": 24,
				"background.paddingY": 16,
				"background.offsetX": 0,
				"background.offsetY": 0,
				"transform.positionX": 0,
				"transform.positionY": captionY,
				"transform.scaleX": 1,
				"transform.scaleY": 1,
				"transform.rotate": 0,
				opacity: 1,
				blendMode: "normal",
			},
		});

		currentSeconds += cueDurationSeconds;
	}

	const segmentsDurationSeconds =
		payload.segments && payload.segments.length > 0
			? payload.segments.reduce((acc, seg) => {
					const raw = Math.max(0.2, seg.end - seg.start);
					const segSpeed =
						typeof seg.speed === "number" && seg.speed > 0.2 ? seg.speed : 1;
					return acc + raw / segSpeed;
				}, 0)
			: 0;
	const clipsDurationSeconds =
		payload.clips && payload.clips.length > 0
			? payload.clips.reduce((acc, clip) => {
					const hasRange =
						typeof clip.start === "number" &&
						typeof clip.end === "number" &&
						clip.end > clip.start;
					const raw = hasRange
						? Math.max(0.2, (clip.end ?? 0) - (clip.start ?? 0))
						: typeof clip.duration === "number" && clip.duration > 0
							? clip.duration
							: 0;
					const clipSpeed =
						typeof clip.speed === "number" && clip.speed > 0.2 ? clip.speed : 1;
					return acc + (raw > 0 ? raw / clipSpeed : 0);
				}, 0)
			: 0;
	const fallbackDuration =
		segmentsDurationSeconds > 0
			? segmentsDurationSeconds
			: clipsDurationSeconds > 0
				? clipsDurationSeconds
				: Math.max(1, video.duration || 5);
	const totalDurationSeconds =
		currentSeconds > 0 ? currentSeconds : fallbackDuration;
	const totalDurationTicks = secondsToTicks({ seconds: totalDurationSeconds });

	const textTrack: TextTrack = {
		id: `track_text_${projectId}`,
		name: "Muse AI Captions",
		type: "text",
		hidden: false,
		elements: textElements,
	};

	const colorParams = resolveColorPresetParams({
		colorPreset: payload.colorPreset,
	});
	const zeroTime = secondsToTicks({ seconds: 0 });
	const colorEffectElement: EffectElement = {
		id: `muse_color_${projectId}`,
		type: "effect",
		name: `LightCraft (${payload.colorPreset ?? "Original"})`,
		effectType: "color-grade",
		duration: totalDurationTicks,
		startTime: zeroTime,
		trimStart: zeroTime,
		trimEnd: zeroTime,
		params: {
			temperature: colorParams.temperature,
			exposure: colorParams.exposure,
			contrast: colorParams.contrast,
			saturation: colorParams.saturation,
		},
	};

	const effectTrack: EffectTrack = {
		id: `track_effect_${projectId}`,
		name: "LightCraft Color Grade",
		type: "effect",
		hidden: false,
		elements: [colorEffectElement],
	};

	const audioTracks: AudioTrack[] = [];
	if (voiceoverAudioUrl) {
		const voDuration = secondsToTicks({
			seconds: Math.max(1, voiceoverDurationSeconds ?? totalDurationSeconds),
		});
		const voElement: LibraryAudioElement = {
			id: `muse_vo_${projectId}`,
			type: "audio",
			name: "VoiceStudio AI Voiceover",
			sourceType: "library",
			sourceUrl: voiceoverAudioUrl,
			duration: voDuration,
			startTime: zeroTime,
			trimStart: zeroTime,
			trimEnd: zeroTime,
			params: {
				volume: 1,
				muted: false,
			},
		};
		audioTracks.push({
			id: `track_audio_${projectId}`,
			name: "VoiceStudio Track",
			type: "audio",
			muted: false,
			elements: [voElement],
		});
	}

	if (payload.bgm?.url?.trim()) {
		const bgmDuration = secondsToTicks({
			seconds: Math.max(1, currentSeconds),
		});
		const bgmVolume =
			typeof payload.bgm.volume === "number" &&
			Number.isFinite(payload.bgm.volume)
				? Math.max(0.02, Math.min(1, payload.bgm.volume))
				: 0.18;
		const bgmElement: LibraryAudioElement = {
			id: `muse_bgm_${projectId}`,
			type: "audio",
			name: "Background Music",
			sourceType: "library",
			sourceUrl: payload.bgm.url.trim(),
			duration: bgmDuration,
			startTime: zeroTime,
			trimStart: zeroTime,
			trimEnd: zeroTime,
			params: {
				volume: bgmVolume,
				muted: false,
			},
		};
		audioTracks.push({
			id: `track_bgm_${projectId}`,
			name: "BGM Track",
			type: "audio",
			muted: false,
			elements: [bgmElement],
		});
	}

	const audioPreset = payload.audioPreset ?? "broadcast";

	const mainScene: SerializedScene = {
		id: sceneId,
		name: "Main scene",
		isMain: true,
		createdAt: nowIso,
		updatedAt: nowIso,
		bookmarks: [
			{
				time: zeroTime,
				note: `Muse AI (${action}) | Source: ${video.videoUrl} | AudioDSP: ${audioPreset} | Fit: ${fitMode} | Caption: ${captionMode} | Look: ${filmLook}`,
			},
		],
		tracks: {
			overlay: [textTrack, effectTrack],
			main: {
				id: `track_main_${projectId}`,
				name: "Main track",
				type: "video",
				elements: [],
				muted: false,
				hidden: false,
			},
			audio: audioTracks,
		},
	};

	const project: SerializedProject = {
		metadata: {
			id: projectId,
			name: `Muse AI: ${video.title || "Video"}`,
			duration: totalDurationTicks,
			createdAt: nowIso,
			updatedAt: nowIso,
		},
		scenes: [mainScene],
		currentSceneId: sceneId,
		settings: {
			fps: { numerator: 30, denominator: 1 },
			canvasSize: resolution,
			canvasSizeMode: "preset",
			lastCustomCanvasSize: null,
			originalCanvasSize: null,
			background: {
				type: "color",
				color: "#000000",
			},
		},
		version: CURRENT_PROJECT_VERSION_NUMBER,
	};

	return {
		project,
		timelineSummary: {
			totalDuration: totalDurationSeconds,
			totalDurationSeconds,
			cutsCount: segmentsCount > 0 ? segmentsCount : cues.length,
			captionsCount: textElements.length,
			resolution,
			sourceVideoUrl: video.videoUrl,
			audioTracksCount: audioTracks.length,
			motionPreset: motionPresetId,
			audioPreset,
			fitMode,
			captionMode,
			filmLook,
			clipsCount,
			speed,
			stabilize: Boolean(payload.stabilize),
			bgmDucking: payload.bgm ? payload.bgm.ducking !== false : false,
			editStyle: payload.editStyle ?? "none",
			artStyle: payload.artStyle ?? "none",
			artOverlay: payload.artOverlay ?? "none",
			cinemaBars: Boolean(payload.cinemaBars),
			textBehindSubject: Boolean(payload.textBehindSubject),
			layoutMode: payload.layoutMode ?? "single",
			remotionTemplate: payload.remotionTemplate ?? "none",
			htmlTemplate: payload.htmlTemplate ?? "none",
			audioReactive: Boolean(payload.audioReactive),
		},
	};
}

export async function saveMuseProject({
	project,
	storageDir = resolveMuseProjectsDir(),
}: {
	project: SerializedProject;
	storageDir?: string;
}): Promise<string> {
	if (!SAFE_PROJECT_ID_RE.test(project.metadata.id)) {
		throw new Error(`Unsafe Muse project ID: ${project.metadata.id}`);
	}
	await mkdir(storageDir, { recursive: true });
	const filePath = join(storageDir, `${project.metadata.id}.json`);
	await writeFile(filePath, JSON.stringify(project, null, 2), "utf8");
	return filePath;
}

function isSerializedProjectValue(value: unknown): value is SerializedProject {
	if (typeof value !== "object" || value === null) return false;
	return (
		"metadata" in value &&
		typeof value.metadata === "object" &&
		value.metadata !== null &&
		"scenes" in value &&
		Array.isArray(value.scenes)
	);
}

export async function loadMuseProject({
	projectId,
	storageDir = resolveMuseProjectsDir(),
}: {
	projectId: string;
	storageDir?: string;
}): Promise<SerializedProject | null> {
	if (!SAFE_PROJECT_ID_RE.test(projectId)) {
		return null;
	}
	const filePath = join(storageDir, `${projectId}.json`);
	try {
		const raw = await readFile(filePath, "utf8");
		const parsed: unknown = JSON.parse(raw);
		return isSerializedProjectValue(parsed) ? parsed : null;
	} catch {
		return null;
	}
}
