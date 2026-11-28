import { existsSync } from "node:fs";
import { unlink } from "node:fs/promises";
import { type NextRequest, NextResponse } from "next/server";
import {
	buildMuseSerializedProject,
	loadMuseProject,
	resolveColorPresetParams,
	saveMuseProject,
	type MuseClipInput,
	type MuseCommandPayload,
} from "@/lib/muse/project-store";
import {
	TICKS_PER_SECOND_CONST,
	asMediaTime,
} from "@/transitions/presets";
import {
	produceCartoonEpisode,
	type CartoonSceneSpec,
} from "@/lib/cartoon/cartoon-animator";
import {
	listCharacters,
	saveCharacter,
	saveUploadedCharacterAsset,
	type CharacterProfileInput,
} from "@/lib/cartoon/character-store";
import { analyzeAudioBeatsFromFile } from "@/lib/render/beat-sync";
import {
	extractGoogleDriveFolderId,
	inspectDriveVideoFolder,
} from "@/lib/render/drive-folder";
import {
	downloadRemoteMediaSafe,
	renderRemoteClipsToMp4,
	type ClipRenderSpec,
	type RenderCue,
} from "@/lib/render/ffmpeg-renderer";
import {
	CAPCUT_EFFECT_IDS,
	CAPCUT_ZOOM_IDS,
	HOOK_TITLE_ANIMATIONS,
	HOOK_TITLE_STYLES,
	type CapCutSegmentSpec,
	type HookTitleSpec,
} from "@/lib/render/capcut-effects";
import { CINEMA_ART_STYLES } from "@/lib/render/cinema-art-filters";
import { DIRECTOR_EDIT_STYLES } from "@/lib/render/cinematic-director";
import { LAYOUT_MODES } from "@/lib/render/ffmpeg-pro-layouts";
import { GL_TRANSITION_SHADERS } from "@/lib/render/gl-transition-bridge";
import {
	HTML_STAGE_TEMPLATES,
	MOTION_ART_OVERLAYS,
} from "@/lib/render/motion-art-compositor";
import {
	produceHybridEditorialLaunch,
	type HybridEditorialLaunchSpec,
	type HybridEditorialMetric,
} from "@/lib/render/hybrid-editorial-engine";
import {
	REMOTION_TEMPLATES,
	type RemotionOverlayPropsInput,
} from "@/lib/render/remotion-bridge";
import { AUTO_SFX_MODES } from "@/lib/render/sfx-engine";
import { SPEED_CURVE_PRESETS } from "@/lib/render/speed-curve";
import { parseSrtToCues } from "@/lib/render/subtitle-engine";
import { analyzeRemoteVideo } from "@/lib/render/video-analyzer";
import { CAPCUT_TRANSITION_IDS } from "@/lib/render/video-factory-filters";
import { transcribeRemoteMedia } from "@/lib/voice/transcribe-service";
import { synthesizeVoice } from "@/lib/voice/voice-service";

export const runtime = "nodejs";

const MUSE_CORS_HEADERS: Record<string, string> = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
	"Access-Control-Allow-Headers": "Content-Type, Authorization, x-api-key",
};

function jsonWithCors({
	body,
	status = 200,
}: {
	body: unknown;
	status?: number;
}): NextResponse {
	return NextResponse.json(body, {
		status,
		headers: MUSE_CORS_HEADERS,
	});
}

function isAuthorized({ request }: { request: NextRequest }): boolean {
	const expectedKey = process.env.MUSE_API_KEY?.trim();
	if (!expectedKey) return true;

	const authHeader = request.headers.get("authorization");
	const bearerToken = authHeader?.startsWith("Bearer ")
		? authHeader.slice("Bearer ".length).trim()
		: null;
	const apiKeyHeader = request.headers.get("x-api-key")?.trim();

	return bearerToken === expectedKey || apiKeyHeader === expectedKey;
}

function resolvePublicOrigin({ request }: { request: NextRequest }): string {
	const forwardedHost = request.headers.get("x-forwarded-host");
	const host = forwardedHost ?? request.headers.get("host");
	const forwardedProto = request.headers.get("x-forwarded-proto");

	if (host) {
		const proto =
			forwardedProto ??
			(host.startsWith("localhost") || host.startsWith("127.0.0.1")
				? "http"
				: "https");
		return `${proto}://${host}`;
	}

	return request.nextUrl.origin;
}

export async function OPTIONS() {
	return new NextResponse(null, {
		status: 204,
		headers: MUSE_CORS_HEADERS,
	});
}

export async function GET(request: NextRequest) {
	const format = request.nextUrl.searchParams.get("format");
	if (format === "schema") {
		const origin = resolvePublicOrigin({ request });
		return jsonWithCors({
			body: {
				version: "4.1.0-editorial",
				endpointUrl: `${origin}/api/muse`,
				authMode: process.env.MUSE_API_KEY?.trim()
					? "bearer_or_x_api_key"
					: "open",
				tool: {
					name: "opencut_auto_edit",
					description:
						"OpenCut Hybrid Editorial Cinema Studio v4.1: combines 3-Tier Editorial Luxury Launch Films (produce_editorial_launch — HyperFrames Full-Bleed Cinema Opening & 3D macOS Browser + Remotion 4 Spring Bento Grid & Interactive CTA/Cartier End Card + FFmpeg Split-Screen & WebGL GLSL Transitions + Highlight Halation + VoiceStudio + BGM Ducking) alongside full Tri-Core NLE editing while preserving 100% original BT.709 colors ('Original').",
					parameters: {
						type: "object",
						required: ["action", "payload"],
						properties: {
							action: {
								type: "string",
								enum: [
									"analyze_video",
									"analyze_audio_beats",
									"create_auto_edit",
									"add_captions",
									"cut_silence",
									"apply_color_grade",
									"generate_voiceover",
									"transcribe_video",
									"register_character",
									"list_characters",
									"produce_cartoon_episode",
									"produce_editorial_launch",
									"upload_asset",
									"render_export",
								],
							},
							payload: {
								type: "object",
								properties: {
									projectId: { type: "string" },
									mediaUrl: {
										type: "string",
										description:
											"Single video/audio URL or Google Drive folder URL for analyze_video (returns folderInspection.rawClips vs possibleSampleMontages + publicStoryboardUrl + colorDiagnostic) or analyze_audio_beats.",
									},
									sampleCount: { type: "number" },
									includeTranscript: { type: "boolean" },
									targetRatio: {
										type: "string",
										enum: ["original", "16:9", "9:16", "1:1"],
									},
									fitMode: {
										type: "string",
										enum: ["contain", "crop", "blur-fill", "auto-reframe"],
									},
									layoutMode: {
										type: "string",
										enum: [...LAYOUT_MODES],
										description:
											"FFmpeg Multi-Track spatial composition ('single', 'split-vertical', 'split-horizontal', 'grid-2x2', 'pip' Picture-in-Picture).",
									},
									colorPreset: {
										type: "string",
										enum: [
											"Original",
											"NaturalEnhance",
											"CinematicWarm",
											"TealAndOrange",
											"VintageClean",
											"MoodyNoir",
											"CyberNeon",
										],
									},
									filmLook: {
										type: "string",
										enum: ["none", "KodakPortra", "FujiVelvia", "Cinestill800T"],
									},
									vignette: { type: "boolean" },
									filmGrain: { type: "boolean" },
									capcutEffect: {
										type: "string",
										enum: [...CAPCUT_EFFECT_IDS],
									},
									editStyle: {
										type: "string",
										enum: [...DIRECTOR_EDIT_STYLES],
										description:
											"AI Director artistic editing blueprint ('editorial-launch' recommended clean cinema default, plus 'luxury-showcase', 'cinematic-poetic', 'rhythm-montage', 'standard') preserving 'Original' BT.709 colors.",
									},
									launchSpec: {
										type: "object",
										description:
											"Payload for action='produce_editorial_launch': { brandName, locationTag, tagline, taglineItalic, websiteUrl, contactText, splitLabel, darkSectionTitle, darkSectionSub, darkTags[], ctaHeadline, ctaButtonText, metrics: [{value, label}], media: { openingHero, openingFocus, bentoPrimary, bentoSecondaryLeft, bentoSecondaryRight, webHome, webHomeCrop, splitTopPhoto, splitBottomWeb, splitBottomCrop, darkShowcaseWeb, darkShowcaseCrop, ctaWeb, ctaWebCrop }, voiceover: { text, voice, rate }, bgm: { url, volume } }",
									},
									artStyle: {
										type: "string",
										enum: [...CINEMA_ART_STYLES],
										description:
											"Native FFmpeg optical cinema art filter ('shutter-drag', 'dream-trail', 'prism-chromatic', 'film-halation', 'anamorphic-scope', 'none').",
									},
									artOverlay: {
										type: "string",
										enum: [...MOTION_ART_OVERLAYS],
										description:
											"HyperFrames + GSAP + real Three.js WebGL 3D transparent RGBA overlay ('three-gold-dust', 'three-bokeh', 'three-luxury-prism', 'light-leak-warm', 'gsap-kinetic-title', 'none').",
									},
									htmlTemplate: {
										type: "string",
										enum: [...HTML_STAGE_TEMPLATES],
										description:
											"HyperFrames Virtual-Clock GSAP HTML motion template ('luxury-glass-card', 'callout-badge', 'lower-third-cinema', 'none').",
									},
									customHtmlScene: {
										type: "string",
										description:
											"Custom network-isolated HTML/CSS/GSAP motion scene executed deterministically on the HyperFrames virtual clock (call window.__hfRegisterTimeline(tl => ...) for frame-accurate animations).",
									},
									remotionTemplate: {
										type: "string",
										enum: [...REMOTION_TEMPLATES],
										description:
											"Real Remotion 4 TSX composition ('luxury-callout', 'kinetic-beat-words', 'audio-reactive-spectrum', 'brand-end-card', 'none') using spring(), <Sequence>, @remotion/motion-blur, and @remotion/shapes.",
									},
									remotionProps: {
										type: "object",
										properties: {
											titleText: { type: "string" },
											subtitleText: { type: "string" },
											badgeText: { type: "string" },
											accentColor: { type: "string" },
										},
									},
									audioReactive: {
										type: "boolean",
										description:
											"Decode FFmpeg PCM per-frame RMS energy envelope to pulse Three.js 3D particles and Remotion motion graphics strictly in sync with audio beats.",
									},
									cinemaBars: {
										type: "boolean",
										description: "Overlay 2.39:1 anamorphic cinema letterbox bars.",
									},
									textBehindSubject: {
										type: "boolean",
										description:
											"Composite hookTitle behind salient foreground subject using alpha saliency masking.",
									},
									hookTitle: {
										type: "object",
										required: ["text"],
										properties: {
											text: { type: "string" },
											start: { type: "number" },
											end: { type: "number" },
											style: {
												type: "string",
												enum: [...HOOK_TITLE_STYLES],
											},
											animation: {
												type: "string",
												enum: [...HOOK_TITLE_ANIMATIONS],
											},
										},
									},
									segments: {
										type: "array",
										items: {
											type: "object",
											required: ["start", "end"],
											properties: {
												start: { type: "number" },
												end: { type: "number" },
												speed: { type: "number" },
												speedCurve: {
													type: "string",
													enum: [...SPEED_CURVE_PRESETS],
												},
												zoom: {
													type: "string",
													enum: [...CAPCUT_ZOOM_IDS],
												},
												effect: {
													type: "string",
													enum: [...CAPCUT_EFFECT_IDS],
												},
												transition: {
													type: "string",
													enum: [...CAPCUT_TRANSITION_IDS, ...GL_TRANSITION_SHADERS],
												},
												transitionDuration: { type: "number" },
												label: { type: "string" },
												volume: { type: "number" },
												reverse: { type: "boolean" },
												boomerang: { type: "boolean" },
												freezeSeconds: { type: "number" },
											},
										},
									},
									captionStyle: {
										type: "string",
										enum: ["HormoziYellow", "CleanWhite"],
									},
									captionMode: {
										type: "string",
										enum: ["block", "karaoke"],
									},
									motionPreset: {
										type: "string",
										enum: [
											"overshoot-pop",
											"pop-bounce",
											"ken-burns-zoom",
											"zoom-punch-in",
											"slide-up-reveal",
											"slide-right-whip",
											"slide-in-left",
											"fade-in",
											"fade-out",
											"dissolve-both",
										],
									},
									transitionType: {
										type: "string",
										enum: [...CAPCUT_TRANSITION_IDS, ...GL_TRANSITION_SHADERS],
									},
									transitionDuration: { type: "number" },
									speed: { type: "number" },
									speedCurve: {
										type: "string",
										enum: [...SPEED_CURVE_PRESETS],
									},
									beatSync: {
										type: "boolean",
										description:
											"Snap clip/segment boundaries automatically to detected beats of bgm.url (or primary clip audio).",
									},
									autoSfx: {
										type: "string",
										enum: [...AUTO_SFX_MODES],
										description:
											"Automatically synthesize & mix transition SFX (whoosh/pop/flash-impact/riser) at xfade boundaries.",
									},
									sfxVolume: { type: "number" },
									audioPreset: {
										type: "string",
										enum: ["broadcast", "podcast", "clean-silence", "raw"],
									},
									autoRender: {
										type: "boolean",
									},
									autoTranscribe: {
										type: "boolean",
									},
									transcribeLanguage: {
										type: "string",
									},
									stabilize: {
										type: "boolean",
									},
									opticalFlow: {
										type: "boolean",
									},
									hardwareAccel: {
										type: "string",
										enum: ["auto", "cpu", "nvenc", "qsv", "amf"],
									},
									watermark: {
										type: "object",
										required: ["text"],
										properties: {
											text: { type: "string" },
											position: {
												type: "string",
												enum: [
													"top-left",
													"top-right",
													"bottom-left",
													"bottom-right",
												],
											},
										},
									},
									bgm: {
										type: "object",
										required: ["url"],
										properties: {
											url: { type: "string" },
											volume: { type: "number" },
											ducking: { type: "boolean" },
										},
									},
									voiceover: {
										type: "object",
										required: ["text"],
										properties: {
											text: { type: "string" },
											voice: {
												type: "string",
												enum: ["vi-female", "vi-male", "en-female", "en-male"],
											},
											rate: { type: "string" },
										},
									},
									clips: {
										type: "array",
										description:
											"Up to 24 source clips in sequence; each supports optional start/end trim, speed, speedCurve, zoom, CapCut effect, transition, and label.",
										items: {
											type: "object",
											required: ["videoUrl"],
											properties: {
												videoUrl: { type: "string" },
												title: { type: "string" },
												duration: { type: "number" },
												start: { type: "number" },
												end: { type: "number" },
												speed: { type: "number" },
												speedCurve: {
													type: "string",
													enum: [...SPEED_CURVE_PRESETS],
												},
												zoom: {
													type: "string",
													enum: [...CAPCUT_ZOOM_IDS],
												},
												effect: {
													type: "string",
													enum: [...CAPCUT_EFFECT_IDS],
												},
												transition: {
													type: "string",
													enum: [...CAPCUT_TRANSITION_IDS, ...GL_TRANSITION_SHADERS],
												},
												transitionDuration: { type: "number" },
												volume: { type: "number" },
												label: { type: "string" },
												reverse: { type: "boolean" },
												boomerang: { type: "boolean" },
												freezeSeconds: { type: "number" },
											},
										},
									},
									provider: {
										type: "string",
										enum: ["auto", "gemini", "fal", "comfyui", "local-card"],
									},
									character: {
										type: "object",
										required: ["characterId", "name", "visualTraits"],
										properties: {
											characterId: { type: "string" },
											name: { type: "string" },
											style: { type: "string" },
											visualTraits: { type: "string" },
											negativeTraits: { type: "string" },
											voiceId: {
												type: "string",
												enum: ["vi-female", "vi-male", "en-female", "en-male"],
											},
											voiceRate: { type: "string" },
											seed: { type: "number" },
											referenceImageUrl: { type: "string" },
										},
									},
									scenes: {
										type: "array",
										items: {
											type: "object",
											required: ["characterId", "dialogue", "action"],
											properties: {
												characterId: { type: "string" },
												dialogue: { type: "string" },
												action: { type: "string" },
												setting: { type: "string" },
												shotType: { type: "string" },
												motion: {
													type: "string",
													enum: [
														"ken-burns-in",
														"ken-burns-out",
														"pan-left",
														"pan-right",
														"static",
													],
												},
												imageUrl: { type: "string" },
												videoUrl: { type: "string" },
												duration: { type: "number" },
											},
										},
									},
									asset: {
										type: "object",
										required: ["filename", "base64"],
										properties: {
											filename: { type: "string" },
											base64: { type: "string" },
										},
									},
									video: {
										type: "object",
										properties: {
											videoId: { type: "string" },
											title: { type: "string" },
											videoUrl: { type: "string" },
											duration: { type: "number" },
											srt: { type: "string" },
											transcript: {
												type: "array",
												items: {
													type: "object",
													required: ["text", "start", "end"],
													properties: {
														text: { type: "string" },
														start: { type: "number" },
														end: { type: "number" },
													},
												},
											},
										},
									},
								},
							},
						},
					},
				},
			},
		});
	}

	const projectId = request.nextUrl.searchParams.get("projectId");
	if (projectId) {
		const project = await loadMuseProject({ projectId });
		if (!project) {
			return jsonWithCors({
				body: { error: `Muse project "${projectId}" not found` },
				status: 404,
			});
		}
		return jsonWithCors({ body: { success: true, project } });
	}

	return jsonWithCors({
		body: {
			status: "online",
			name: "OpenCut Muse.ai Bridge Gateway",
			version: "4.1.0-editorial",
			authMode: process.env.MUSE_API_KEY?.trim()
				? "bearer_or_x_api_key"
				: "open",
			description:
				"OpenCut Hybrid Editorial Cinema Studio v4.1: 3-Tier Editorial Luxury Launch (HyperFrames Full-Bleed Cinema + Remotion 4 Spring Bento & CTA/EndCard + FFmpeg Split-Screen & WebGL GLSL) + Full Tri-Core BT.709 Pipeline",
			supportedActions: [
				"produce_editorial_launch",
				"analyze_video",
				"analyze_audio_beats",
				"create_auto_edit",
				"add_captions",
				"cut_silence",
				"apply_color_grade",
				"generate_voiceover",
				"transcribe_video",
				"register_character",
				"list_characters",
				"produce_cartoon_episode",
				"upload_asset",
				"render_export",
			],
			supportedRatios: ["original", "16:9", "9:16", "1:1"],
			renderExportMode:
				"Headless server MP4 Production Factory (action='render_export' or payload.autoRender=true) + Browser WebCodecs",
		},
	});
}

function readVoiceoverInput({
	payload,
}: {
	payload: unknown;
}): { text: string; voice: string; rate: string } | null {
	if (typeof payload !== "object" || payload === null) return null;
	const vo = "voiceover" in payload ? payload.voiceover : undefined;
	if (typeof vo === "object" && vo !== null && "text" in vo && typeof vo.text === "string") {
		return {
			text: vo.text,
			voice: "voice" in vo && typeof vo.voice === "string" ? vo.voice : "vi-female",
			rate: "rate" in vo && typeof vo.rate === "string" ? vo.rate : "+0%",
		};
	}
	if ("text" in payload && typeof payload.text === "string") {
		const voice = "voice" in payload && typeof payload.voice === "string" ? payload.voice : "vi-female";
		const rate = "rate" in payload && typeof payload.rate === "string" ? payload.rate : "+0%";
		return { text: payload.text, voice, rate };
	}
	return null;
}

function extractCuesForRender({
	payload,
}: {
	payload: MuseCommandPayload;
}): RenderCue[] {
	const raw = payload.video.transcript;
	if (raw && raw.length > 0) {
		return raw.map((cue) => ({
			text: cue.text,
			start: cue.start,
			end: cue.end,
		}));
	}
	if (payload.video.srt?.trim()) {
		const srtCues = parseSrtToCues({ srtContent: payload.video.srt });
		if (srtCues.length > 0) {
			return srtCues;
		}
	}
	return [];
}

function readOptionalString({
	obj,
	key,
}: {
	obj: object;
	key: string;
}): string | undefined {
	if (!(key in obj)) return undefined;
	const entries = Object.entries(obj);
	for (const [entryKey, entryValue] of entries) {
		if (entryKey === key && typeof entryValue === "string") {
			return entryValue;
		}
	}
	return undefined;
}

function readOptionalBoolean({
	obj,
	key,
}: {
	obj: object;
	key: string;
}): boolean | undefined {
	if (!(key in obj)) return undefined;
	const entries = Object.entries(obj);
	for (const [entryKey, entryValue] of entries) {
		if (entryKey === key && typeof entryValue === "boolean") {
			return entryValue;
		}
	}
	return undefined;
}

function readOptionalNumber({
	obj,
	key,
}: {
	obj: object;
	key: string;
}): number | undefined {
	if (!(key in obj)) return undefined;
	const entries = Object.entries(obj);
	for (const [entryKey, entryValue] of entries) {
		if (
			entryKey === key &&
			typeof entryValue === "number" &&
			Number.isFinite(entryValue)
		) {
			return entryValue;
		}
	}
	return undefined;
}

function parseClipsArray({
	rawClips,
}: {
	rawClips: unknown;
}): MuseClipInput[] {
	if (!Array.isArray(rawClips)) return [];
	const parsed: MuseClipInput[] = [];
	for (const item of rawClips) {
		if (typeof item === "object" && item !== null) {
			const videoUrl = readOptionalString({ obj: item, key: "videoUrl" });
			if (videoUrl?.trim()) {
				parsed.push({
					videoUrl: videoUrl.trim(),
					title: readOptionalString({ obj: item, key: "title" }),
					duration: readOptionalNumber({ obj: item, key: "duration" }),
					start: readOptionalNumber({ obj: item, key: "start" }),
					end: readOptionalNumber({ obj: item, key: "end" }),
					speed: readOptionalNumber({ obj: item, key: "speed" }),
					speedCurve: readOptionalString({ obj: item, key: "speedCurve" }),
					zoom: readOptionalString({ obj: item, key: "zoom" }) as MuseClipInput["zoom"],
					effect: readOptionalString({ obj: item, key: "effect" }),
					transition: readOptionalString({ obj: item, key: "transition" }),
					transitionDuration: readOptionalNumber({
						obj: item,
						key: "transitionDuration",
					}),
					volume: readOptionalNumber({ obj: item, key: "volume" }),
					label: readOptionalString({ obj: item, key: "label" }),
					reverse: readOptionalBoolean({ obj: item, key: "reverse" }),
					boomerang: readOptionalBoolean({ obj: item, key: "boomerang" }),
					freezeSeconds: readOptionalNumber({
						obj: item,
						key: "freezeSeconds",
					}),
				});
			}
		}
	}
	return parsed;
}

function parseTranscriptArray({
	rawTranscript,
}: {
	rawTranscript: unknown;
}): { text: string; start: number; end: number }[] | undefined {
	if (!Array.isArray(rawTranscript)) return undefined;
	const parsed: { text: string; start: number; end: number }[] = [];
	for (const item of rawTranscript) {
		if (typeof item === "object" && item !== null) {
			const text = readOptionalString({ obj: item, key: "text" });
			const start = readOptionalNumber({ obj: item, key: "start" });
			const end = readOptionalNumber({ obj: item, key: "end" });
			if (text !== undefined && start !== undefined && end !== undefined) {
				parsed.push({ text, start, end });
			}
		}
	}
	return parsed.length > 0 ? parsed : undefined;
}

function parseSegmentsArray({
	rawSegments,
}: {
	rawSegments: unknown;
}): CapCutSegmentSpec[] | undefined {
	if (!Array.isArray(rawSegments)) return undefined;
	const parsed: CapCutSegmentSpec[] = [];
	for (const item of rawSegments) {
		if (typeof item === "object" && item !== null) {
			const start = readOptionalNumber({ obj: item, key: "start" });
			const end = readOptionalNumber({ obj: item, key: "end" });
			if (start !== undefined && end !== undefined && end > start) {
				parsed.push({
					start,
					end,
					speed: readOptionalNumber({ obj: item, key: "speed" }),
					speedCurve: readOptionalString({ obj: item, key: "speedCurve" }),
					zoom: readOptionalString({ obj: item, key: "zoom" }),
					effect: readOptionalString({ obj: item, key: "effect" }),
					transition: readOptionalString({ obj: item, key: "transition" }),
					transitionDuration: readOptionalNumber({
						obj: item,
						key: "transitionDuration",
					}),
					label: readOptionalString({ obj: item, key: "label" }),
					volume: readOptionalNumber({ obj: item, key: "volume" }),
					reverse: readOptionalBoolean({ obj: item, key: "reverse" }),
					boomerang: readOptionalBoolean({ obj: item, key: "boomerang" }),
					freezeSeconds: readOptionalNumber({
						obj: item,
						key: "freezeSeconds",
					}),
				});
			}
		}
	}
	return parsed.length > 0 ? parsed : undefined;
}

function parseRemotionProps({
	raw,
}: {
	raw: unknown;
}): RemotionOverlayPropsInput | undefined {
	if (typeof raw !== "object" || raw === null) return undefined;
	return {
		titleText: readOptionalString({ obj: raw, key: "titleText" }),
		subtitleText: readOptionalString({ obj: raw, key: "subtitleText" }),
		badgeText: readOptionalString({ obj: raw, key: "badgeText" }),
		accentColor: readOptionalString({ obj: raw, key: "accentColor" }),
	};
}

function parseHookTitle({
	rawHook,
}: {
	rawHook: unknown;
}): HookTitleSpec | undefined {
	if (typeof rawHook === "string" && rawHook.trim()) {
		return { text: rawHook.trim() };
	}
	if (typeof rawHook !== "object" || rawHook === null) return undefined;
	const text = readOptionalString({ obj: rawHook, key: "text" });
	if (!text?.trim()) return undefined;
	return {
		text: text.trim(),
		start: readOptionalNumber({ obj: rawHook, key: "start" }),
		end: readOptionalNumber({ obj: rawHook, key: "end" }),
		style: readOptionalString({ obj: rawHook, key: "style" }),
		animation: readOptionalString({ obj: rawHook, key: "animation" }),
	};
}

function normalizeMusePayload({
	value,
}: {
	value: unknown;
}): MuseCommandPayload | null {
	if (typeof value !== "object" || value === null) return null;

	const rawClips = "clips" in value ? value.clips : undefined;
	const clips = parseClipsArray({ rawClips });

	const rawVideo = "video" in value ? value.video : undefined;
	const videoObj =
		typeof rawVideo === "object" && rawVideo !== null ? rawVideo : null;
	const explicitVideoUrl = videoObj
		? readOptionalString({ obj: videoObj, key: "videoUrl" })
		: undefined;
	const primaryUrl = explicitVideoUrl?.trim() || clips[0]?.videoUrl;
	if (!primaryUrl) return null;

	const rawRatio = readOptionalString({ obj: value, key: "targetRatio" });
	const targetRatio =
		rawRatio === "16:9" ||
		rawRatio === "1:1" ||
		rawRatio === "9:16" ||
		rawRatio === "original"
			? rawRatio
			: undefined;

	const rawWatermark = "watermark" in value ? value.watermark : undefined;
	const watermarkText =
		typeof rawWatermark === "object" && rawWatermark !== null
			? readOptionalString({ obj: rawWatermark, key: "text" })
			: undefined;
	const watermarkPosition =
		typeof rawWatermark === "object" && rawWatermark !== null
			? readOptionalString({ obj: rawWatermark, key: "position" })
			: undefined;

	const rawBgm = "bgm" in value ? value.bgm : undefined;
	const bgmUrl =
		typeof rawBgm === "object" && rawBgm !== null
			? readOptionalString({ obj: rawBgm, key: "url" })
			: undefined;
	const bgmVolume =
		typeof rawBgm === "object" && rawBgm !== null
			? readOptionalNumber({ obj: rawBgm, key: "volume" })
			: undefined;
	const bgmDucking =
		typeof rawBgm === "object" && rawBgm !== null
			? readOptionalBoolean({ obj: rawBgm, key: "ducking" })
			: undefined;

	const voReq = readVoiceoverInput({ payload: value });

	return {
		targetRatio,
		fitMode: readOptionalString({ obj: value, key: "fitMode" }),
		layoutMode: readOptionalString({ obj: value, key: "layoutMode" }),
		colorPreset: readOptionalString({ obj: value, key: "colorPreset" }),
		filmLook: readOptionalString({ obj: value, key: "filmLook" }),
		vignette: readOptionalBoolean({ obj: value, key: "vignette" }),
		filmGrain: readOptionalBoolean({ obj: value, key: "filmGrain" }),
		capcutEffect: readOptionalString({ obj: value, key: "capcutEffect" }),
		hookTitle:
			"hookTitle" in value
				? parseHookTitle({ rawHook: value.hookTitle })
				: undefined,
		segments:
			"segments" in value
				? parseSegmentsArray({ rawSegments: value.segments })
				: undefined,
		captionStyle: readOptionalString({ obj: value, key: "captionStyle" }),
		captionMode: readOptionalString({ obj: value, key: "captionMode" }),
		motionPreset: readOptionalString({ obj: value, key: "motionPreset" }),
		transitionType: readOptionalString({ obj: value, key: "transitionType" }),
		transitionDuration: readOptionalNumber({
			obj: value,
			key: "transitionDuration",
		}),
		speed: readOptionalNumber({ obj: value, key: "speed" }),
		speedCurve: readOptionalString({ obj: value, key: "speedCurve" }),
		beatSync: readOptionalBoolean({ obj: value, key: "beatSync" }),
		autoSfx: readOptionalString({ obj: value, key: "autoSfx" }),
		sfxVolume: readOptionalNumber({ obj: value, key: "sfxVolume" }),
		audioPreset: readOptionalString({ obj: value, key: "audioPreset" }),
		editStyle: readOptionalString({ obj: value, key: "editStyle" }),
		artStyle: readOptionalString({ obj: value, key: "artStyle" }),
		artOverlay: readOptionalString({ obj: value, key: "artOverlay" }),
		htmlTemplate: readOptionalString({ obj: value, key: "htmlTemplate" }),
		customHtmlScene: readOptionalString({
			obj: value,
			key: "customHtmlScene",
		}),
		remotionTemplate: readOptionalString({
			obj: value,
			key: "remotionTemplate",
		}),
		remotionProps:
			"remotionProps" in value
				? parseRemotionProps({ raw: value.remotionProps })
				: undefined,
		audioReactive: readOptionalBoolean({ obj: value, key: "audioReactive" }),
		cinemaBars: readOptionalBoolean({ obj: value, key: "cinemaBars" }),
		textBehindSubject: readOptionalBoolean({
			obj: value,
			key: "textBehindSubject",
		}),
		autoRender: readOptionalBoolean({ obj: value, key: "autoRender" }),
		autoTranscribe: readOptionalBoolean({ obj: value, key: "autoTranscribe" }),
		transcribeLanguage: readOptionalString({
			obj: value,
			key: "transcribeLanguage",
		}),
		stabilize: readOptionalBoolean({ obj: value, key: "stabilize" }),
		opticalFlow: readOptionalBoolean({ obj: value, key: "opticalFlow" }),
		hardwareAccel: readOptionalString({ obj: value, key: "hardwareAccel" }),
		voiceover: voReq ?? undefined,
		watermark: watermarkText
			? { text: watermarkText, position: watermarkPosition }
			: undefined,
		bgm: bgmUrl
			? { url: bgmUrl, volume: bgmVolume, ducking: bgmDucking }
			: undefined,
		clips: clips.length > 0 ? clips : undefined,
		video: {
			videoId: videoObj
				? readOptionalString({ obj: videoObj, key: "videoId" })
				: undefined,
			title:
				(videoObj
					? readOptionalString({ obj: videoObj, key: "title" })
					: undefined) ?? clips[0]?.title,
			videoUrl: primaryUrl,
			duration:
				(videoObj
					? readOptionalNumber({ obj: videoObj, key: "duration" })
					: undefined) ?? clips[0]?.duration,
			srt: videoObj
				? readOptionalString({ obj: videoObj, key: "srt" })
				: undefined,
			transcript:
				videoObj && "transcript" in videoObj
					? parseTranscriptArray({ rawTranscript: videoObj.transcript })
					: undefined,
		},
	};
}

function parseCharacterInput({
	payloadObj,
}: {
	payloadObj: object;
}): CharacterProfileInput | null {
	const rawChar =
		"character" in payloadObj &&
		typeof payloadObj.character === "object" &&
		payloadObj.character !== null
			? payloadObj.character
			: payloadObj;
	const characterId = readOptionalString({ obj: rawChar, key: "characterId" });
	const name = readOptionalString({ obj: rawChar, key: "name" });
	const visualTraits = readOptionalString({
		obj: rawChar,
		key: "visualTraits",
	});
	if (!characterId?.trim() || !name?.trim() || !visualTraits?.trim()) {
		return null;
	}
	return {
		characterId: characterId.trim(),
		name: name.trim(),
		style:
			readOptionalString({ obj: rawChar, key: "style" }) ??
			"Pixar 3D stylized cartoon",
		visualTraits: visualTraits.trim(),
		negativeTraits: readOptionalString({ obj: rawChar, key: "negativeTraits" }),
		voiceId: readOptionalString({ obj: rawChar, key: "voiceId" }) ?? "vi-female",
		voiceRate: readOptionalString({ obj: rawChar, key: "voiceRate" }),
		seed: readOptionalNumber({ obj: rawChar, key: "seed" }),
		referenceImageUrl: readOptionalString({
			obj: rawChar,
			key: "referenceImageUrl",
		}),
	};
}

function parseCartoonScenes({
	rawScenes,
}: {
	rawScenes: unknown;
}): CartoonSceneSpec[] {
	if (!Array.isArray(rawScenes)) return [];
	const parsed: CartoonSceneSpec[] = [];
	for (const item of rawScenes) {
		if (typeof item === "object" && item !== null) {
			const characterId = readOptionalString({
				obj: item,
				key: "characterId",
			});
			const dialogue = readOptionalString({ obj: item, key: "dialogue" });
			const actionText = readOptionalString({ obj: item, key: "action" });
			if (characterId?.trim() && dialogue?.trim()) {
				parsed.push({
					characterId: characterId.trim(),
					dialogue: dialogue.trim(),
					action: actionText?.trim() || "speaking expressively",
					setting: readOptionalString({ obj: item, key: "setting" }),
					shotType: readOptionalString({ obj: item, key: "shotType" }),
					motion: readOptionalString({ obj: item, key: "motion" }),
					imageUrl: readOptionalString({ obj: item, key: "imageUrl" }),
					videoUrl: readOptionalString({ obj: item, key: "videoUrl" }),
					duration: readOptionalNumber({ obj: item, key: "duration" }),
				});
			}
		}
	}
	return parsed;
}

const MAX_UPLOAD_ASSET_BYTES = 200 * 1024 * 1024;

function decodeBase64AssetPayload({
	rawBase64,
}: {
	rawBase64: string;
}): Buffer {
	const trimmed = rawBase64.trim();
	const commaIdx = trimmed.indexOf(",");
	const base64Body =
		trimmed.startsWith("data:") && commaIdx !== -1
			? trimmed.slice(commaIdx + 1)
			: trimmed;
	if (!base64Body) {
		throw new Error("Empty base64 asset data");
	}
	const buf = Buffer.from(base64Body, "base64");
	if (buf.byteLength === 0 || buf.byteLength > MAX_UPLOAD_ASSET_BYTES) {
		throw new Error("Uploaded asset size must be between 1 byte and 200MB");
	}
	return buf;
}

export async function POST(request: NextRequest) {
	if (!isAuthorized({ request })) {
		return jsonWithCors({
			body: { error: "Unauthorized: invalid or missing Muse API key" },
			status: 401,
		});
	}

	try {
		const origin = resolvePublicOrigin({ request });
		const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";

		if (contentType.includes("multipart/form-data")) {
			const formData = await request.formData();
			const fileEntry = formData.get("file");
			const explicitFilename = formData.get("filename");
			if (!(fileEntry instanceof Blob)) {
				return jsonWithCors({
					body: { error: "Missing multipart form-data 'file' field" },
					status: 400,
				});
			}
			const fallbackName =
				"name" in fileEntry && typeof fileEntry.name === "string"
					? fileEntry.name
					: "upload.png";
			const filename =
				typeof explicitFilename === "string" && explicitFilename.trim()
					? explicitFilename.trim()
					: fallbackName;
			const bytes = new Uint8Array(await fileEntry.arrayBuffer());
			if (bytes.byteLength === 0 || bytes.byteLength > MAX_UPLOAD_ASSET_BYTES) {
				return jsonWithCors({
					body: { error: "Uploaded file size must be between 1 byte and 200MB" },
					status: 400,
				});
			}
			try {
				const saved = await saveUploadedCharacterAsset({ filename, bytes });
				return jsonWithCors({
					body: {
						success: true,
						actionExecuted: "upload_asset",
						filename: saved.filename,
						assetUrl: saved.assetUrl,
						publicUrl: `${origin}${saved.assetUrl}`,
						savedPath: saved.localAssetPath,
						bytes: saved.bytes,
					},
				});
			} catch (uploadErr) {
				return jsonWithCors({
					body: {
						error:
							uploadErr instanceof Error
								? uploadErr.message
								: "Invalid uploaded filename or extension",
					},
					status: 400,
				});
			}
		}

		const rawBody: unknown = await request.json();
		const bodyRecord =
			typeof rawBody === "object" && rawBody !== null ? rawBody : {};
		const action =
			"action" in bodyRecord && typeof bodyRecord.action === "string"
				? bodyRecord.action
				: "create_auto_edit";
		const payload = "payload" in bodyRecord ? bodyRecord.payload : undefined;

		if (action === "upload_asset") {
			const payloadObj =
				typeof payload === "object" && payload !== null ? payload : {};
			const rawAsset =
				"asset" in payloadObj &&
				typeof payloadObj.asset === "object" &&
				payloadObj.asset !== null
					? payloadObj.asset
					: payloadObj;
			const filename = readOptionalString({ obj: rawAsset, key: "filename" });
			const base64 = readOptionalString({ obj: rawAsset, key: "base64" });
			if (!filename?.trim() || !base64?.trim()) {
				return jsonWithCors({
					body: {
						error:
							"Missing payload.asset.filename or payload.asset.base64 for upload_asset",
					},
					status: 400,
				});
			}
			try {
				const bytes = decodeBase64AssetPayload({ rawBase64: base64 });
				const saved = await saveUploadedCharacterAsset({
					filename: filename.trim(),
					bytes,
				});
				return jsonWithCors({
					body: {
						success: true,
						actionExecuted: "upload_asset",
						filename: saved.filename,
						assetUrl: saved.assetUrl,
						publicUrl: `${origin}${saved.assetUrl}`,
						savedPath: saved.localAssetPath,
						bytes: saved.bytes,
					},
				});
			} catch (uploadErr) {
				return jsonWithCors({
					body: {
						error:
							uploadErr instanceof Error
								? uploadErr.message
								: "Invalid upload_asset payload",
					},
					status: 400,
				});
			}
		}

		if (action === "list_characters") {
			const characters = await listCharacters();
			return jsonWithCors({
				body: {
					success: true,
					actionExecuted: "list_characters",
					count: characters.length,
					characters: characters.map((char) => ({
						...char,
						...(char.assetUrl ? { publicAssetUrl: `${origin}${char.assetUrl}` } : {}),
					})),
				},
			});
		}

		if (action === "register_character") {
			const payloadObj =
				typeof payload === "object" && payload !== null ? payload : {};
			const charInput = parseCharacterInput({ payloadObj });
			if (!charInput) {
				return jsonWithCors({
					body: {
						error:
							"Missing payload.character.characterId, name, or visualTraits",
					},
					status: 400,
				});
			}
			const saved = await saveCharacter({ profile: charInput });
			return jsonWithCors({
				body: {
					success: true,
					actionExecuted: "register_character",
					character: {
						...saved,
						...(saved.assetUrl ? { publicAssetUrl: `${origin}${saved.assetUrl}` } : {}),
					},
				},
			});
		}

		if (action === "produce_editorial_launch") {
			const payloadObj =
				typeof payload === "object" && payload !== null ? payload : {};
			const specObj =
				"launchSpec" in payloadObj &&
				typeof payloadObj.launchSpec === "object" &&
				payloadObj.launchSpec !== null
					? payloadObj.launchSpec
					: payloadObj;
			const brandName = readOptionalString({ obj: specObj, key: "brandName" });
			const mediaObj =
				"media" in specObj &&
				typeof specObj.media === "object" &&
				specObj.media !== null
					? specObj.media
					: null;
			const openingHero = mediaObj
				? readOptionalString({ obj: mediaObj, key: "openingHero" })
				: undefined;
			const bentoPrimary = mediaObj
				? readOptionalString({ obj: mediaObj, key: "bentoPrimary" })
				: undefined;
			const bentoSecondaryLeft = mediaObj
				? readOptionalString({ obj: mediaObj, key: "bentoSecondaryLeft" })
				: undefined;
			const bentoSecondaryRight = mediaObj
				? readOptionalString({ obj: mediaObj, key: "bentoSecondaryRight" })
				: undefined;
			const webHome = mediaObj
				? readOptionalString({ obj: mediaObj, key: "webHome" })
				: undefined;
			const splitTopPhoto = mediaObj
				? readOptionalString({ obj: mediaObj, key: "splitTopPhoto" })
				: undefined;
			const splitBottomWeb = mediaObj
				? readOptionalString({ obj: mediaObj, key: "splitBottomWeb" })
				: undefined;
			const darkShowcaseWeb = mediaObj
				? readOptionalString({ obj: mediaObj, key: "darkShowcaseWeb" })
				: undefined;
			const ctaWeb = mediaObj
				? readOptionalString({ obj: mediaObj, key: "ctaWeb" })
				: undefined;

			if (!brandName || !openingHero || !webHome) {
				return jsonWithCors({
					body: {
						error:
							"Missing required brandName, media.openingHero, or media.webHome for produce_editorial_launch",
					},
					status: 400,
				});
			}

			const rawMetrics =
				"metrics" in specObj && Array.isArray(specObj.metrics)
					? specObj.metrics
					: [];
			const metrics: HybridEditorialMetric[] = [];
			for (const item of rawMetrics) {
				if (typeof item === "object" && item !== null) {
					const val = readOptionalString({ obj: item, key: "value" });
					const lbl = readOptionalString({ obj: item, key: "label" });
					if (val && lbl) metrics.push({ value: val, label: lbl });
				}
			}

			const rawDarkTags =
				"darkTags" in specObj && Array.isArray(specObj.darkTags)
					? specObj.darkTags.filter((x): x is string => typeof x === "string")
					: undefined;

			const rawBgm =
				"bgm" in specObj &&
				typeof specObj.bgm === "object" &&
				specObj.bgm !== null
					? specObj.bgm
					: "bgm" in payloadObj &&
							typeof payloadObj.bgm === "object" &&
							payloadObj.bgm !== null
						? payloadObj.bgm
						: null;
			const voInput = readVoiceoverInput({ payload: specObj }) ?? readVoiceoverInput({ payload: payloadObj });
			const launchProjectId = `muse_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

			const launchSpec: HybridEditorialLaunchSpec = {
				brandName,
				locationTag: readOptionalString({ obj: specObj, key: "locationTag" }),
				prologueTag: readOptionalString({ obj: specObj, key: "prologueTag" }),
				openingEyebrow: readOptionalString({ obj: specObj, key: "openingEyebrow" }),
				openingSubtitle: readOptionalString({ obj: specObj, key: "openingSubtitle" }),
				bentoEyebrow: readOptionalString({ obj: specObj, key: "bentoEyebrow" }),
				bentoTitle: readOptionalString({ obj: specObj, key: "bentoTitle" }),
				bentoTopTag: readOptionalString({ obj: specObj, key: "bentoTopTag" }),
				bentoPrimaryLabel: readOptionalString({ obj: specObj, key: "bentoPrimaryLabel" }),
				browserEyebrow: readOptionalString({ obj: specObj, key: "browserEyebrow" }),
				tagline: readOptionalString({ obj: specObj, key: "tagline" }),
				taglineItalic: readOptionalString({ obj: specObj, key: "taglineItalic" }),
				websiteUrl: readOptionalString({ obj: specObj, key: "websiteUrl" }),
				contactText: readOptionalString({ obj: specObj, key: "contactText" }),
				splitLabel: readOptionalString({ obj: specObj, key: "splitLabel" }),
				darkSectionEyebrow: readOptionalString({ obj: specObj, key: "darkSectionEyebrow" }),
				darkSectionTitle: readOptionalString({ obj: specObj, key: "darkSectionTitle" }),
				darkSectionSub: readOptionalString({ obj: specObj, key: "darkSectionSub" }),
				darkSectionUrl: readOptionalString({ obj: specObj, key: "darkSectionUrl" }),
				darkTags: rawDarkTags,
				ctaEyebrow: readOptionalString({ obj: specObj, key: "ctaEyebrow" }),
				ctaHeadline: readOptionalString({ obj: specObj, key: "ctaHeadline" }),
				ctaWebUrl: readOptionalString({ obj: specObj, key: "ctaWebUrl" }),
				ctaButtonText: readOptionalString({ obj: specObj, key: "ctaButtonText" }),
				endEyebrow: readOptionalString({ obj: specObj, key: "endEyebrow" }),
				metrics: metrics.length > 0 ? metrics : undefined,
				media: {
					openingHero,
					openingFocus: mediaObj
						? readOptionalString({ obj: mediaObj, key: "openingFocus" })
						: undefined,
					bentoPrimary: bentoPrimary ?? openingHero,
					bentoSecondaryLeft: bentoSecondaryLeft ?? bentoPrimary ?? openingHero,
					bentoSecondaryRight:
						bentoSecondaryRight ?? bentoSecondaryLeft ?? openingHero,
					webHome,
					webHomeCrop: mediaObj
						? readOptionalString({ obj: mediaObj, key: "webHomeCrop" })
						: undefined,
					splitTopPhoto: splitTopPhoto ?? bentoSecondaryRight ?? openingHero,
					splitBottomWeb: splitBottomWeb ?? webHome,
					splitBottomCrop: mediaObj
						? readOptionalString({ obj: mediaObj, key: "splitBottomCrop" })
						: undefined,
					darkShowcaseWeb: darkShowcaseWeb ?? webHome,
					darkShowcaseCrop: mediaObj
						? readOptionalString({ obj: mediaObj, key: "darkShowcaseCrop" })
						: undefined,
					ctaWeb: ctaWeb ?? webHome,
					ctaWebCrop: mediaObj
						? readOptionalString({ obj: mediaObj, key: "ctaWebCrop" })
						: undefined,
				},
				voiceover: voInput
					? {
							text: voInput.text,
							voice: voInput.voice,
							rate: voInput.rate,
						}
					: undefined,
				bgmUrl: rawBgm
					? readOptionalString({ obj: rawBgm, key: "url" })
					: undefined,
				bgmVolume: rawBgm
					? readOptionalNumber({ obj: rawBgm, key: "volume" })
					: undefined,
				bgmDucking: rawBgm
					? readOptionalBoolean({ obj: rawBgm, key: "ducking" }) !== false
					: true,
				outputFilename: `${launchProjectId}.mp4`,
				hardwareAccel: readOptionalString({ obj: payloadObj, key: "hardwareAccel" }),
			};

			const launchRes = await produceHybridEditorialLaunch(launchSpec);
			const { project, timelineSummary } = buildMuseSerializedProject({
				action: "produce_editorial_launch",
				payload: {
					targetRatio: "9:16",
					editStyle: "editorial-launch",
					colorPreset: "Original",
					video: {
						title: `${brandName} — Editorial Launch`,
						videoUrl: `${origin}${launchRes.render.downloadUrl}`,
						duration: launchRes.render.durationSeconds,
					},
				},
			});
			project.metadata.id = launchProjectId;
			const savedPath = await saveMuseProject({ project });

			return jsonWithCors({
				body: {
					success: true,
					persisted: true,
					savedPath,
					actionExecuted: "produce_editorial_launch",
					projectId: launchProjectId,
					editorUrl: `${origin}/editor/${launchProjectId}`,
					downloadUrl: `${origin}${launchRes.render.downloadUrl}`,
					renderedPath: launchRes.render.outputPath,
					tiersUsed: launchRes.tiersUsed,
					render: {
						...launchRes.render,
						publicDownloadUrl: `${origin}${launchRes.render.downloadUrl}`,
					},
					timelineSummary,
				},
			});
		}

		if (action === "produce_cartoon_episode") {
			const payloadObj =
				typeof payload === "object" && payload !== null ? payload : {};
			const scenes = parseCartoonScenes({
				rawScenes: "scenes" in payloadObj ? payloadObj.scenes : undefined,
			});
			if (scenes.length === 0) {
				return jsonWithCors({
					body: {
						error:
							"Missing payload.scenes[] with characterId and dialogue for produce_cartoon_episode",
					},
					status: 400,
				});
			}

			const title =
				readOptionalString({ obj: payloadObj, key: "title" }) ??
				"OpenCut AI Cartoon Episode";
			const rawRatio = readOptionalString({ obj: payloadObj, key: "targetRatio" });
			const targetRatio =
				rawRatio === "16:9" || rawRatio === "1:1" || rawRatio === "9:16"
					? rawRatio
					: "9:16";
			const rawWatermark =
				"watermark" in payloadObj &&
				typeof payloadObj.watermark === "object" &&
				payloadObj.watermark !== null
					? payloadObj.watermark
					: null;
			const rawBgm =
				"bgm" in payloadObj &&
				typeof payloadObj.bgm === "object" &&
				payloadObj.bgm !== null
					? payloadObj.bgm
					: null;

			const epProjectId = `muse_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
			const episode = await produceCartoonEpisode({
				title,
				scenes,
				ratio: targetRatio,
				provider: readOptionalString({ obj: payloadObj, key: "provider" }),
				transitionType: readOptionalString({
					obj: payloadObj,
					key: "transitionType",
				}),
				transitionDuration: readOptionalNumber({
					obj: payloadObj,
					key: "transitionDuration",
				}),
				filmLook: readOptionalString({ obj: payloadObj, key: "filmLook" }),
				vignette: readOptionalBoolean({ obj: payloadObj, key: "vignette" }),
				watermarkText: rawWatermark
					? readOptionalString({ obj: rawWatermark, key: "text" })
					: undefined,
				watermarkPosition: rawWatermark
					? readOptionalString({ obj: rawWatermark, key: "position" })
					: undefined,
				bgmUrl: rawBgm
					? readOptionalString({ obj: rawBgm, key: "url" })
					: undefined,
				bgmVolume: rawBgm
					? readOptionalNumber({ obj: rawBgm, key: "volume" })
					: undefined,
				bgmDucking: rawBgm
					? readOptionalBoolean({ obj: rawBgm, key: "ducking" }) !== false
					: true,
				audioPreset:
					readOptionalString({ obj: payloadObj, key: "audioPreset" }) ??
					"broadcast",
				captionStyle:
					readOptionalString({ obj: payloadObj, key: "captionStyle" }) ??
					"HormoziYellow",
				captionMode:
					readOptionalString({ obj: payloadObj, key: "captionMode" }) ??
					"karaoke",
				hardwareAccel: readOptionalString({
					obj: payloadObj,
					key: "hardwareAccel",
				}),
				outputFilename: `${epProjectId}.mp4`,
			});

			const { project, timelineSummary } = buildMuseSerializedProject({
				action: "produce_cartoon_episode",
				payload: {
					targetRatio,
					captionStyle:
						readOptionalString({ obj: payloadObj, key: "captionStyle" }) ??
						"HormoziYellow",
					captionMode:
						readOptionalString({ obj: payloadObj, key: "captionMode" }) ??
						"karaoke",
					filmLook: readOptionalString({ obj: payloadObj, key: "filmLook" }),
					video: {
						title,
						videoUrl: `${origin}${episode.render.downloadUrl}`,
						duration: episode.render.durationSeconds,
						transcript: episode.cues,
					},
				},
			});
			project.metadata.id = epProjectId;
			const savedPath = await saveMuseProject({ project });

			return jsonWithCors({
				body: {
					success: true,
					persisted: true,
					savedPath,
					actionExecuted: "produce_cartoon_episode",
					projectId: epProjectId,
					editorUrl: `${origin}/editor/${epProjectId}`,
					downloadUrl: `${origin}${episode.render.downloadUrl}`,
					renderedPath: episode.render.outputPath,
					episode: {
						scenesCount: episode.scenesCount,
						charactersUsed: episode.charactersUsed,
						providersUsed: episode.providersUsed,
						cues: episode.cues,
						prompts: episode.prompts,
					},
					render: {
						...episode.render,
						publicDownloadUrl: `${origin}${episode.render.downloadUrl}`,
					},
					timelineSummary,
				},
			});
		}

		if (action === "generate_voiceover") {
			const voReq = readVoiceoverInput({ payload });
			if (!voReq || !voReq.text.trim()) {
				return jsonWithCors({
					body: { error: "Missing payload.voiceover.text for voiceover synthesis" },
					status: 400,
				});
			}
			const synth = await synthesizeVoice({
				text: voReq.text,
				voice: voReq.voice,
				rate: voReq.rate,
			});
			return jsonWithCors({
				body: {
					success: true,
					actionExecuted: "generate_voiceover",
					voiceover: {
						...synth,
						publicAudioUrl: `${origin}${synth.audioUrl}`,
					},
				},
			});
		}

		const normalizedPayload = normalizeMusePayload({ value: payload });

		if (action === "analyze_video") {
			const payloadObj =
				typeof payload === "object" && payload !== null ? payload : {};
			const mediaUrl =
				readOptionalString({ obj: payloadObj, key: "mediaUrl" })?.trim() ??
				readOptionalString({ obj: payloadObj, key: "videoUrl" })?.trim() ??
				normalizedPayload?.video.videoUrl;
			if (!mediaUrl) {
				return jsonWithCors({
					body: {
						error:
							"Missing payload.mediaUrl, payload.videoUrl, or payload.video.videoUrl for analyze_video",
					},
					status: 400,
				});
			}

			if (extractGoogleDriveFolderId({ url: mediaUrl })) {
				const maxClips =
					readOptionalNumber({ obj: payloadObj, key: "maxClips" }) ?? 20;
				const folderInspection = await inspectDriveVideoFolder({
					folderUrl: mediaUrl,
					maxClips,
				});
				return jsonWithCors({
					body: {
						success: true,
						actionExecuted: "analyze_video",
						isFolder: true,
						folderInspection,
						publicStoryboardUrl: `${origin}${folderInspection.storyboardAssetUrl}`,
					},
				});
			}

			const sampleCount = readOptionalNumber({
				obj: payloadObj,
				key: "sampleCount",
			});
			const includeTranscript = readOptionalBoolean({
				obj: payloadObj,
				key: "includeTranscript",
			});
			const lang =
				normalizedPayload?.transcribeLanguage ??
				readOptionalString({ obj: payloadObj, key: "transcribeLanguage" }) ??
				readOptionalString({ obj: payloadObj, key: "language" });
			const analysis = await analyzeRemoteVideo({
				videoUrl: mediaUrl,
				sampleCount,
				includeTranscript,
				language: lang,
			});
			return jsonWithCors({
				body: {
					success: true,
					actionExecuted: "analyze_video",
					analysis,
					publicStoryboardUrl: `${origin}${analysis.storyboardAssetUrl}`,
				},
			});
		}

		if (action === "analyze_audio_beats") {
			const payloadObj =
				typeof payload === "object" && payload !== null ? payload : {};
			const rawBgm = "bgm" in payloadObj ? payloadObj.bgm : undefined;
			const bgmUrlDirect =
				typeof rawBgm === "object" && rawBgm !== null
					? readOptionalString({ obj: rawBgm, key: "url" })
					: undefined;
			const mediaUrl =
				readOptionalString({ obj: payloadObj, key: "mediaUrl" })?.trim() ??
				readOptionalString({ obj: payloadObj, key: "audioUrl" })?.trim() ??
				bgmUrlDirect?.trim() ??
				normalizedPayload?.bgm?.url?.trim() ??
				normalizedPayload?.video.videoUrl;
			if (!mediaUrl) {
				return jsonWithCors({
					body: {
						error:
							"Missing payload.mediaUrl, payload.audioUrl, payload.bgm.url, or payload.video.videoUrl for analyze_audio_beats",
					},
					status: 400,
				});
			}
			let tempMediaPath: string | undefined;
			try {
				tempMediaPath = await downloadRemoteMediaSafe({
					mediaUrl,
					prefix: "opencut_beat",
					ext: "mp4",
					maxBytes: 80 * 1024 * 1024,
				});
				const beatAnalysis = await analyzeAudioBeatsFromFile({
					filePath: tempMediaPath,
				});
				return jsonWithCors({
					body: {
						success: true,
						actionExecuted: "analyze_audio_beats",
						beatAnalysis,
					},
				});
			} finally {
				if (tempMediaPath && existsSync(tempMediaPath)) {
					await unlink(tempMediaPath).catch(() => undefined);
				}
			}
		}

		if (action === "transcribe_video") {
			const payloadObj =
				typeof payload === "object" && payload !== null ? payload : {};
			const directUrl = readOptionalString({ obj: payloadObj, key: "videoUrl" });
			const mediaUrl = normalizedPayload?.video.videoUrl ?? directUrl?.trim();
			if (!mediaUrl) {
				return jsonWithCors({
					body: {
						error:
							"Missing payload.video.videoUrl or payload.videoUrl for transcription",
					},
					status: 400,
				});
			}
			const lang =
				normalizedPayload?.transcribeLanguage ??
				readOptionalString({ obj: payloadObj, key: "transcribeLanguage" }) ??
				readOptionalString({ obj: payloadObj, key: "language" });
			const transcription = await transcribeRemoteMedia({
				mediaUrl,
				language: lang,
			});
			return jsonWithCors({
				body: {
					success: true,
					actionExecuted: "transcribe_video",
					transcription: {
						language: transcription.language,
						durationSeconds: transcription.durationSeconds,
						text: transcription.text,
						wordsCount: transcription.words.length,
						cues: transcription.cues,
						srt: transcription.srt,
					},
				},
			});
		}

		if (action === "render_export" && !normalizedPayload) {
			const payloadObj =
				typeof payload === "object" && payload !== null ? payload : {};
			const existingId =
				("projectId" in payloadObj && typeof payloadObj.projectId === "string"
					? payloadObj.projectId
					: undefined) ??
				("projectId" in bodyRecord && typeof bodyRecord.projectId === "string"
					? bodyRecord.projectId
					: undefined);
			if (existingId) {
				const existingProj = await loadMuseProject({ projectId: existingId });
				const mainScene = existingProj?.scenes?.[0];
				const bookmarkNote = mainScene?.bookmarks?.[0]?.note ?? "";
				const sourceMatch = /Source:\s*(\S+)/.exec(bookmarkNote);
				if (existingProj && sourceMatch?.[1]) {
					const textOverlay = mainScene?.tracks.overlay.find(
						(tr) => tr.type === "text",
					);
					const cuesFromProject: RenderCue[] =
						textOverlay?.elements.map((el) => ({
							text:
								typeof el.params.content === "string"
									? el.params.content
									: el.name,
							start: el.startTime / 120_000,
							end: (el.startTime + el.duration) / 120_000,
						})) ?? [];
					const audioEl = mainScene?.tracks.audio?.[0]?.elements?.[0];
					const voUrl =
						audioEl && audioEl.sourceType === "library"
							? audioEl.sourceUrl
							: undefined;
					const canvas = existingProj.settings.canvasSize;
					const explicitRatio = readOptionalString({
						obj: payloadObj,
						key: "targetRatio",
					});
					const ratio =
						explicitRatio ??
						(canvas.width === canvas.height
							? "1:1"
							: canvas.width > canvas.height
								? "16:9"
								: "9:16");
					const wmRaw =
						"watermark" in payloadObj &&
						typeof payloadObj.watermark === "object" &&
						payloadObj.watermark !== null
							? payloadObj.watermark
							: null;
					const renderResult = await renderRemoteClipsToMp4({
						videoUrls: [sourceMatch[1]],
						outputFilename: `${existingId}.mp4`,
						ratio,
						fitMode: readOptionalString({ obj: payloadObj, key: "fitMode" }),
						layoutMode: readOptionalString({
							obj: payloadObj,
							key: "layoutMode",
						}),
						transitionType: readOptionalString({
							obj: payloadObj,
							key: "transitionType",
						}),
						transitionDuration: readOptionalNumber({
							obj: payloadObj,
							key: "transitionDuration",
						}),
						grade: resolveColorPresetParams({
							colorPreset: readOptionalString({
								obj: payloadObj,
								key: "colorPreset",
							}),
						}),
						filmLook: readOptionalString({ obj: payloadObj, key: "filmLook" }),
						vignette: readOptionalBoolean({ obj: payloadObj, key: "vignette" }),
						filmGrain: readOptionalBoolean({
							obj: payloadObj,
							key: "filmGrain",
						}),
						capcutEffect: readOptionalString({
							obj: payloadObj,
							key: "capcutEffect",
						}),
						editStyle: readOptionalString({
							obj: payloadObj,
							key: "editStyle",
						}),
						artStyle: readOptionalString({
							obj: payloadObj,
							key: "artStyle",
						}),
						artOverlay: readOptionalString({
							obj: payloadObj,
							key: "artOverlay",
						}),
						htmlTemplate: readOptionalString({
							obj: payloadObj,
							key: "htmlTemplate",
						}),
						customHtmlScene: readOptionalString({
							obj: payloadObj,
							key: "customHtmlScene",
						}),
						remotionTemplate: readOptionalString({
							obj: payloadObj,
							key: "remotionTemplate",
						}),
						remotionProps:
							"remotionProps" in payloadObj
								? parseRemotionProps({ raw: payloadObj.remotionProps })
								: undefined,
						audioReactive: readOptionalBoolean({
							obj: payloadObj,
							key: "audioReactive",
						}),
						cinemaBars: readOptionalBoolean({
							obj: payloadObj,
							key: "cinemaBars",
						}),
						textBehindSubject: readOptionalBoolean({
							obj: payloadObj,
							key: "textBehindSubject",
						}),
						hookTitle:
							"hookTitle" in payloadObj
								? parseHookTitle({ rawHook: payloadObj.hookTitle })
								: undefined,
						segments:
							"segments" in payloadObj
								? parseSegmentsArray({ rawSegments: payloadObj.segments })
								: undefined,
						speed: readOptionalNumber({ obj: payloadObj, key: "speed" }),
						speedCurve: readOptionalString({
							obj: payloadObj,
							key: "speedCurve",
						}),
						beatSync: readOptionalBoolean({ obj: payloadObj, key: "beatSync" }),
						autoSfx: readOptionalString({ obj: payloadObj, key: "autoSfx" }),
						sfxVolume: readOptionalNumber({ obj: payloadObj, key: "sfxVolume" }),
						audioPreset:
							readOptionalString({ obj: payloadObj, key: "audioPreset" }) ??
							"broadcast",
						cues: cuesFromProject,
						captionStyle:
							readOptionalString({ obj: payloadObj, key: "captionStyle" }) ??
							"HormoziYellow",
						captionMode: readOptionalString({
							obj: payloadObj,
							key: "captionMode",
						}),
						watermarkText: wmRaw
							? readOptionalString({ obj: wmRaw, key: "text" })
							: undefined,
						watermarkPosition: wmRaw
							? readOptionalString({ obj: wmRaw, key: "position" })
							: undefined,
						voiceoverAudioUrl: voUrl,
						stabilize: readOptionalBoolean({ obj: payloadObj, key: "stabilize" }),
						opticalFlow: readOptionalBoolean({
							obj: payloadObj,
							key: "opticalFlow",
						}),
						hardwareAccel: readOptionalString({
							obj: payloadObj,
							key: "hardwareAccel",
						}),
					});
					return jsonWithCors({
						body: {
							success: true,
							actionExecuted: "render_export",
							projectId: existingId,
							editorUrl: `${origin}/editor/${existingId}`,
							downloadUrl: `${origin}${renderResult.downloadUrl}`,
							renderedPath: renderResult.outputPath,
							render: {
								...renderResult,
								publicDownloadUrl: `${origin}${renderResult.downloadUrl}`,
							},
						},
					});
				}
			}
		}

		if (!normalizedPayload) {
			return jsonWithCors({
				body: {
					error:
						"Missing payload.video.videoUrl or payload.clips[0].videoUrl in request",
				},
				status: 400,
			});
		}

		let transcriptionResult: Awaited<
			ReturnType<typeof transcribeRemoteMedia>
		> | null = null;
		const hasManualSubtitles =
			(normalizedPayload.video.transcript &&
				normalizedPayload.video.transcript.length > 0) ||
			Boolean(normalizedPayload.video.srt?.trim());
		if (normalizedPayload.autoTranscribe === true && !hasManualSubtitles) {
			transcriptionResult = await transcribeRemoteMedia({
				mediaUrl: normalizedPayload.video.videoUrl,
				language: normalizedPayload.transcribeLanguage,
			});
			if (transcriptionResult.cues.length > 0) {
				normalizedPayload.video.transcript = transcriptionResult.cues;
				normalizedPayload.video.srt = transcriptionResult.srt;
			}
		}

		let voiceoverResult: Awaited<ReturnType<typeof synthesizeVoice>> | null =
			null;
		if (normalizedPayload.voiceover?.text?.trim()) {
			voiceoverResult = await synthesizeVoice({
				text: normalizedPayload.voiceover.text,
				voice: normalizedPayload.voiceover.voice,
				rate: normalizedPayload.voiceover.rate,
			});
		}

		const { project, timelineSummary } = buildMuseSerializedProject({
			action,
			payload: normalizedPayload,
			voiceoverAudioUrl: voiceoverResult?.audioUrl,
			voiceoverDurationSeconds: voiceoverResult?.durationSeconds,
		});
		const savedPath = await saveMuseProject({ project });
		const projectId = project.metadata.id;

		let renderResult: Awaited<
			ReturnType<typeof renderRemoteClipsToMp4>
		> | null = null;
		if (action === "render_export" || normalizedPayload.autoRender === true) {
			const clipsList =
				normalizedPayload.clips && normalizedPayload.clips.length > 0
					? normalizedPayload.clips.slice(0, 24)
					: null;
			const videoUrls = clipsList
				? clipsList.map((clip) => clip.videoUrl)
				: [normalizedPayload.video.videoUrl];
			const clipSpecs: ClipRenderSpec[] | undefined = clipsList
				? clipsList.map((clip) => ({
						start: clip.start,
						end: clip.end,
						speed: clip.speed,
						speedCurve: clip.speedCurve,
						zoom: clip.zoom,
						effect: clip.effect,
						transition: clip.transition,
						transitionDuration: clip.transitionDuration,
						volume: clip.volume,
						label: clip.label ?? clip.title,
						reverse: clip.reverse,
						boomerang: clip.boomerang,
						freezeSeconds: clip.freezeSeconds,
					}))
				: undefined;
			renderResult = await renderRemoteClipsToMp4({
				videoUrls,
				outputFilename: `${projectId}.mp4`,
				ratio: normalizedPayload.targetRatio ?? "original",
				fitMode: normalizedPayload.fitMode,
				layoutMode: normalizedPayload.layoutMode,
				transitionType: normalizedPayload.transitionType,
				transitionDuration: normalizedPayload.transitionDuration,
				speed: normalizedPayload.speed,
				speedCurve: normalizedPayload.speedCurve,
				grade: resolveColorPresetParams({
					colorPreset: normalizedPayload.colorPreset,
				}),
				filmLook: normalizedPayload.filmLook,
				vignette: normalizedPayload.vignette,
				filmGrain: normalizedPayload.filmGrain,
				capcutEffect: normalizedPayload.capcutEffect,
				editStyle: normalizedPayload.editStyle,
				artStyle: normalizedPayload.artStyle,
				artOverlay: normalizedPayload.artOverlay,
				htmlTemplate: normalizedPayload.htmlTemplate,
				customHtmlScene: normalizedPayload.customHtmlScene,
				remotionTemplate: normalizedPayload.remotionTemplate,
				remotionProps: normalizedPayload.remotionProps,
				audioReactive: normalizedPayload.audioReactive,
				cinemaBars: normalizedPayload.cinemaBars,
				textBehindSubject: normalizedPayload.textBehindSubject,
				hookTitle: normalizedPayload.hookTitle,
				segments: normalizedPayload.segments,
				clipSpecs,
				watermarkText: normalizedPayload.watermark?.text,
				watermarkPosition: normalizedPayload.watermark?.position,
				audioPreset: normalizedPayload.audioPreset ?? "broadcast",
				cues: extractCuesForRender({ payload: normalizedPayload }),
				captionStyle: normalizedPayload.captionStyle ?? "HormoziYellow",
				captionMode: normalizedPayload.captionMode,
				voiceoverAudioUrl: voiceoverResult?.audioUrl,
				bgmUrl: normalizedPayload.bgm?.url,
				bgmVolume: normalizedPayload.bgm?.volume,
				bgmDucking: normalizedPayload.bgm?.ducking !== false,
				beatSync: normalizedPayload.beatSync,
				autoSfx: normalizedPayload.autoSfx,
				sfxVolume: normalizedPayload.sfxVolume,
				autoCutSilence: action === "cut_silence",
				stabilize: normalizedPayload.stabilize,
				opticalFlow: normalizedPayload.opticalFlow,
				hardwareAccel: normalizedPayload.hardwareAccel,
			});

			const effectiveRatio = normalizedPayload.targetRatio ?? "original";
			if (
				effectiveRatio === "original" &&
				(project.settings.canvasSize.width !== renderResult.resolution.width ||
					project.settings.canvasSize.height !== renderResult.resolution.height)
			) {
				project.settings.canvasSize = renderResult.resolution;
				timelineSummary.resolution = renderResult.resolution;
			}
			if (renderResult.durationSeconds > 0) {
				timelineSummary.totalDurationSeconds =
					Math.round(renderResult.durationSeconds * 100) / 100;
				timelineSummary.totalDuration = timelineSummary.totalDurationSeconds;
				project.metadata.duration = asMediaTime({
					ticks: Math.round(
						renderResult.durationSeconds * TICKS_PER_SECOND_CONST,
					),
				});
			}
			await saveMuseProject({ project });
		}

		return jsonWithCors({
			body: {
				success: true,
				persisted: true,
				savedPath,
				actionExecuted: action,
				projectId,
				editorUrl: `${origin}/editor/${projectId}`,
				...(transcriptionResult
					? {
							transcription: {
								language: transcriptionResult.language,
								durationSeconds: transcriptionResult.durationSeconds,
								text: transcriptionResult.text,
								wordsCount: transcriptionResult.words.length,
								cuesCount: transcriptionResult.cues.length,
							},
						}
					: {}),
				...(voiceoverResult
					? {
							voiceover: {
								...voiceoverResult,
								publicAudioUrl: `${origin}${voiceoverResult.audioUrl}`,
							},
						}
					: {}),
				...(renderResult
					? {
							downloadUrl: `${origin}${renderResult.downloadUrl}`,
							renderedPath: renderResult.outputPath,
							render: {
								...renderResult,
								publicDownloadUrl: `${origin}${renderResult.downloadUrl}`,
							},
						}
					: {}),
				timelineSummary: {
					...timelineSummary,
					colorPreset: normalizedPayload.colorPreset ?? "Original",
				},
				project,
			},
		});
	} catch (error) {
		console.error("Muse API Bridge error:", error);
		return jsonWithCors({
			body: {
				error:
					error instanceof Error
						? error.message
						: "Internal error processing Muse AI command",
			},
			status: 500,
		});
	}
}
