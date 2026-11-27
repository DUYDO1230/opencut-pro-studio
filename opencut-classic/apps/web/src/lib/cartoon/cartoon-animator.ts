import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
	generateCharacterSceneMedia,
	type AiMediaProvider,
} from "@/lib/cartoon/ai-media-providers";
import {
	loadCharacter,
	resolveCharacterStoreDir,
	resolveLocalCharacterAssetFromUrl,
	type CharacterProfile,
} from "@/lib/cartoon/character-store";
import {
	renderLocalClipsToMp4,
	type AudioDspPreset,
	type RenderCue,
	type RenderMp4Result,
} from "@/lib/render/ffmpeg-renderer";
import type { HardwareAccelPreference } from "@/lib/render/premiere-pro-filters";
import type { CaptionMode } from "@/lib/render/subtitle-engine";
import type {
	FilmLookPreset,
	WatermarkPosition,
	XfadeTransitionType,
} from "@/lib/render/video-factory-filters";
import { synthesizeVoice } from "@/lib/voice/voice-service";

const execFileAsync = promisify(execFile);

export type CartoonMotionType =
	| "ken-burns-in"
	| "ken-burns-out"
	| "pan-left"
	| "pan-right"
	| "static";

export interface CartoonSceneSpec {
	characterId: string;
	dialogue: string;
	action: string;
	setting?: string;
	shotType?: string;
	motion?: CartoonMotionType | string;
	imageUrl?: string;
	videoUrl?: string;
	duration?: number;
}

export interface CartoonEpisodeResult {
	render: RenderMp4Result;
	cues: RenderCue[];
	scenesCount: number;
	charactersUsed: string[];
	providersUsed: string[];
	voiceFilesCreated: string[];
	prompts: string[];
}

async function probeMediaDurationSeconds({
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
		const parsed = Number.parseFloat(stdout.trim());
		return Number.isFinite(parsed) && parsed > 0 ? parsed : 2.5;
	} catch {
		return 2.5;
	}
}

async function downloadFileToTemp({
	url,
	destPath,
}: {
	url: string;
	destPath: string;
}): Promise<string> {
	const localHit = resolveLocalCharacterAssetFromUrl({ url });
	if (localHit) {
		await copyFile(localHit, destPath);
		return destPath;
	}
	const parsed = new URL(url);
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
		throw new Error("Only http:// and https:// URLs are supported");
	}
	const res = await fetch(url, {
		headers: { "ngrok-skip-browser-warning": "true" },
		signal: AbortSignal.timeout(45_000),
	});
	if (!res.ok) {
		throw new Error(`Failed downloading asset (${res.status} ${res.statusText})`);
	}
	await writeFile(destPath, Buffer.from(await res.arrayBuffer()));
	return destPath;
}

function buildZoompanExpression({
	motion,
	framesCount,
	width,
	height,
}: {
	motion: CartoonMotionType | string;
	framesCount: number;
	width: number;
	height: number;
}): string {
	const total = Math.max(30, framesCount);
	switch (motion) {
		case "ken-burns-out":
			return `zoompan=z='max(1.0,1.18-0.18*on/${total})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${total}:fps=30:s=${width}x${height}`;
		case "pan-left":
			return `zoompan=z='1.12':x='(iw-iw/zoom)*(1-on/${total})':y='ih/2-(ih/zoom/2)':d=${total}:fps=30:s=${width}x${height}`;
		case "pan-right":
			return `zoompan=z='1.12':x='(iw-iw/zoom)*(on/${total})':y='ih/2-(ih/zoom/2)':d=${total}:fps=30:s=${width}x${height}`;
		case "static":
			return `zoompan=z='1.0':x='0':y='0':d=${total}:fps=30:s=${width}x${height}`;
		default:
			return `zoompan=z='min(1.18,1.0+0.18*on/${total})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${total}:fps=30:s=${width}x${height}`;
	}
}

export async function renderSceneImageToClip({
	imagePath,
	audioPath,
	outputPath,
	durationSeconds,
	motion = "ken-burns-in",
	width = 1080,
	height = 1920,
}: {
	imagePath: string;
	audioPath: string;
	outputPath: string;
	durationSeconds: number;
	motion?: CartoonMotionType | string;
	width?: number;
	height?: number;
}): Promise<string> {
	const framesCount = Math.max(30, Math.ceil(durationSeconds * 30));
	const overscaleW = width * 2;
	const overscaleH = height * 2;
	const zp = buildZoompanExpression({
		motion,
		framesCount,
		width,
		height,
	});

	await execFileAsync(
		"ffmpeg",
		[
			"-y",
			"-i",
			imagePath,
			"-i",
			audioPath,
			"-filter_complex",
			`[0:v]scale=${overscaleW}:${overscaleH}:force_original_aspect_ratio=increase,crop=${overscaleW}:${overscaleH},setsar=1,${zp},format=yuv420p[vout];[1:a]aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,apad=pad_dur=${durationSeconds.toFixed(2)}[aout]`,
			"-map",
			"[vout]",
			"-map",
			"[aout]",
			"-t",
			durationSeconds.toFixed(3),
			"-c:v",
			"libx264",
			"-preset",
			"veryfast",
			"-crf",
			"19",
			"-c:a",
			"aac",
			"-b:a",
			"192k",
			outputPath,
		],
		{ timeout: 120_000, maxBuffer: 4 * 1024 * 1024 },
	);
	return outputPath;
}

export async function produceCartoonEpisode({
	title,
	scenes,
	ratio = "9:16",
	provider = "auto",
	transitionType = "fade",
	transitionDuration = 0.35,
	filmLook = "KodakPortra",
	vignette = false,
	watermarkText,
	watermarkPosition = "bottom-right",
	bgmUrl,
	bgmVolume = 0.18,
	bgmDucking = true,
	audioPreset = "broadcast",
	captionStyle = "HormoziYellow",
	captionMode = "karaoke",
	hardwareAccel = "auto",
	characterStoreDir = resolveCharacterStoreDir(),
	outputFilename,
}: {
	title: string;
	scenes: CartoonSceneSpec[];
	ratio?: "9:16" | "16:9" | "1:1" | string;
	provider?: AiMediaProvider | string;
	transitionType?: XfadeTransitionType | string;
	transitionDuration?: number;
	filmLook?: FilmLookPreset | string;
	vignette?: boolean;
	watermarkText?: string;
	watermarkPosition?: WatermarkPosition | string;
	bgmUrl?: string;
	bgmVolume?: number;
	bgmDucking?: boolean;
	audioPreset?: AudioDspPreset | string;
	captionStyle?: string;
	captionMode?: CaptionMode | string;
	hardwareAccel?: HardwareAccelPreference | string;
	characterStoreDir?: string;
	outputFilename?: string;
}): Promise<CartoonEpisodeResult> {
	if (scenes.length === 0) {
		throw new Error("At least one cartoon scene is required");
	}

	const width = ratio === "16:9" ? 1920 : 1080;
	const height = ratio === "9:16" ? 1920 : 1080;
	const workDir = await mkdtemp(path.join(tmpdir(), "opencut_cartoon_"));

	const clipPaths: string[] = [];
	const cues: RenderCue[] = [];
	const charactersUsed: string[] = [];
	const providersUsed: string[] = [];
	const voiceFilesCreated: string[] = [];
	const prompts: string[] = [];

	try {
		let timelineCursor = 0;

		for (let i = 0; i < scenes.length; i++) {
			const scene = scenes[i];
			const loadedChar = await loadCharacter({
				characterId: scene.characterId,
				storageDir: characterStoreDir,
			});
			const character: CharacterProfile = loadedChar ?? {
				characterId: scene.characterId,
				name: scene.characterId,
				style: "Pixar 3D stylized cartoon",
				visualTraits: `consistent animated character ${scene.characterId}`,
				voiceId: "vi-female",
				seed: 100_000 + i,
				createdAt: new Date().toISOString(),
				updatedAt: new Date().toISOString(),
			};

			if (!charactersUsed.includes(character.characterId)) {
				charactersUsed.push(character.characterId);
			}

			const voiceRes = await synthesizeVoice({
				text: scene.dialogue,
				voice: character.voiceId,
				rate: character.voiceRate,
			});
			voiceFilesCreated.push(voiceRes.filePath);

			const spokenDuration = await probeMediaDurationSeconds({
				filePath: voiceRes.filePath,
			});
			const sceneDuration = Math.max(
				scene.duration ?? 2.0,
				spokenDuration + 0.35,
			);

			const clipOut = path.join(workDir, `scene_clip_${i}.mp4`);

			if (scene.videoUrl?.trim()) {
				const rawClip = path.join(workDir, `raw_scene_vid_${i}.mp4`);
				await downloadFileToTemp({ url: scene.videoUrl.trim(), destPath: rawClip });
				await execFileAsync(
					"ffmpeg",
					[
						"-y",
						"-stream_loop",
						"-1",
						"-i",
						rawClip,
						"-i",
						voiceRes.filePath,
						"-map",
						"0:v:0",
						"-map",
						"1:a:0",
						"-t",
						sceneDuration.toFixed(3),
						"-vf",
						`scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=30,setsar=1,format=yuv420p`,
						"-c:v",
						"libx264",
						"-preset",
						"veryfast",
						"-crf",
						"19",
						"-c:a",
						"aac",
						"-b:a",
						"192k",
						"-ar",
						"48000",
						clipOut,
					],
					{ timeout: 90_000 },
				);
				providersUsed.push("external-video");
				prompts.push(`${character.name}: ${scene.action}`);
			} else {
				let sceneImagePath: string | undefined;
				if (scene.imageUrl?.trim()) {
					sceneImagePath = path.join(workDir, `raw_scene_img_${i}.png`);
					await downloadFileToTemp({
						url: scene.imageUrl.trim(),
						destPath: sceneImagePath,
					});
					providersUsed.push("external-image");
					prompts.push(`${character.name}: ${scene.action}`);
				} else {
					const generated = await generateCharacterSceneMedia({
						character,
						actionPrompt: scene.action,
						settingPrompt: scene.setting ?? `${title} animated world`,
						shotType: scene.shotType,
						provider,
						width,
						height,
						outputDir: workDir,
					});
					sceneImagePath = generated.imagePath;
					providersUsed.push(generated.providerUsed);
					prompts.push(generated.prompt);
				}

				if (!sceneImagePath) {
					throw new Error(`No visual asset resolved for scene ${i + 1}`);
				}

				await renderSceneImageToClip({
					imagePath: sceneImagePath,
					audioPath: voiceRes.filePath,
					outputPath: clipOut,
					durationSeconds: sceneDuration,
					motion: scene.motion ?? "ken-burns-in",
					width,
					height,
				});
			}

			clipPaths.push(clipOut);

			cues.push({
				text: scene.dialogue.trim(),
				start: Math.max(0, timelineCursor),
				end: Math.max(timelineCursor + 0.5, timelineCursor + spokenDuration),
			});

			const fadeOverlap =
				scenes.length > 1
					? Math.max(0.15, Math.min(transitionDuration, sceneDuration * 0.35))
					: 0;
			timelineCursor +=
				i < scenes.length - 1 ? Math.max(0.5, sceneDuration - fadeOverlap) : sceneDuration;
		}

		let bgmPath: string | undefined;
		if (bgmUrl?.trim()) {
			bgmPath = path.join(workDir, "episode_bgm.mp3");
			await downloadFileToTemp({ url: bgmUrl.trim(), destPath: bgmPath });
		}

		const finalName =
			outputFilename ?? `cartoon_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.mp4`;
		const render = await renderLocalClipsToMp4({
			sourcePaths: clipPaths,
			outputFilename: finalName,
			ratio,
			fitMode: "crop",
			transitionType,
			transitionDuration,
			grade: {
				temperature: 8,
				exposure: 0.05,
				contrast: 105,
				saturation: 112,
			},
			filmLook,
			vignette,
			watermarkText,
			watermarkPosition,
			audioPreset,
			cues,
			captionStyle,
			captionMode,
			bgmPath,
			bgmVolume,
			bgmDucking,
			hardwareAccel,
		});

		return {
			render,
			cues,
			scenesCount: scenes.length,
			charactersUsed,
			providersUsed,
			voiceFilesCreated,
			prompts,
		};
	} finally {
		if (existsSync(workDir)) {
			await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
		}
	}
}
