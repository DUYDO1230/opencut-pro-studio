import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import {
	buildConsistentScenePrompt,
	type CharacterProfile,
} from "@/lib/cartoon/character-store";

const execFileAsync = promisify(execFile);

export type AiMediaProvider = "auto" | "gemini" | "fal" | "comfyui" | "local-card";

export interface GeneratedSceneMedia {
	providerUsed: Exclude<AiMediaProvider, "auto">;
	prompt: string;
	imagePath?: string;
	videoUrl?: string;
}

export function resolveAvailableMediaProvider({
	preferred = "auto",
}: {
	preferred?: AiMediaProvider | string;
}): Exclude<AiMediaProvider, "auto"> {
	if (
		preferred === "gemini" &&
		process.env.GEMINI_API_KEY?.trim()
	) {
		return "gemini";
	}
	if (preferred === "fal" && process.env.FAL_KEY?.trim()) {
		return "fal";
	}
	if (preferred === "comfyui" && process.env.COMFYUI_URL?.trim()) {
		return "comfyui";
	}
	if (preferred === "local-card") {
		return "local-card";
	}

	if (process.env.FAL_KEY?.trim()) return "fal";
	if (process.env.GEMINI_API_KEY?.trim()) return "gemini";
	if (process.env.COMFYUI_URL?.trim()) return "comfyui";
	return "local-card";
}

function escapeDrawtext({ text }: { text: string }): string {
	return text
		.replaceAll("\\", "")
		.replaceAll(":", " ")
		.replaceAll("'", "")
		.replaceAll(";", "")
		.slice(0, 72);
}

function resolveFontFileArg(): string {
	const candidates = [
		"C:\\Windows\\Fonts\\arial.ttf",
		"C:\\Windows\\Fonts\\segoeui.ttf",
		"/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
	];
	for (const p of candidates) {
		if (existsSync(p)) {
			const escaped = p.replaceAll("\\", "/").replaceAll(":", "\\:");
			return `fontfile='${escaped}':`;
		}
	}
	return "";
}

async function generateLocalStoryboardCard({
	character,
	localReferenceImagePath,
	actionPrompt,
	settingPrompt,
	width,
	height,
	outputPath,
}: {
	character: CharacterProfile;
	localReferenceImagePath?: string;
	actionPrompt: string;
	settingPrompt?: string;
	width: number;
	height: number;
	outputPath: string;
}): Promise<string> {
	const paletteIndex = character.seed % 3;
	const bgColor =
		paletteIndex === 0
			? "#1e293b"
			: paletteIndex === 1
				? "#1f2448"
				: "#16302b";
	const accentColor =
		paletteIndex === 0
			? "#f59e0b"
			: paletteIndex === 1
				? "#38bdf8"
				: "#34d399";

	const fontArg = resolveFontFileArg();
	const safeName = escapeDrawtext({ text: character.name.toUpperCase() });
	const safeAction = escapeDrawtext({
		text: `${settingPrompt ? `${settingPrompt} - ` : ""}${actionPrompt}`,
	});

	const hasRef =
		localReferenceImagePath && existsSync(localReferenceImagePath);

	if (hasRef) {
		const cardSize = Math.round(Math.min(width, height) * 0.62);
		const filterGraph = [
			`[0:v]drawbox=x=0:y=${Math.round(height * 0.62)}:w=${width}:h=${Math.round(height * 0.38)}:color=${accentColor}@0.18:t=fill[bg0]`,
			`[1:v]scale=${cardSize}:${cardSize}:force_original_aspect_ratio=increase,crop=${cardSize}:${cardSize},pad=${cardSize + 16}:${cardSize + 16}:8:8:${accentColor}[char_framed]`,
			`[bg0][char_framed]overlay=(W-w)/2:H*0.18[comp]`,
			`[comp]drawtext=${fontArg}text='${safeName}':fontsize=44:fontcolor=white:borderw=3:bordercolor=black:x=(w-tw)/2:y=h*0.09,` +
				`drawtext=${fontArg}text='${safeAction}':fontsize=26:fontcolor=#e2e8f0:borderw=2:bordercolor=black:x=(w-tw)/2:y=h*0.74[vout]`,
		].join(";");

		await execFileAsync(
			"ffmpeg",
			[
				"-y",
				"-f",
				"lavfi",
				"-i",
				`color=c=${bgColor}:s=${width}x${height}:d=1`,
				"-i",
				localReferenceImagePath,
				"-filter_complex",
				filterGraph,
				"-map",
				"[vout]",
				"-frames:v",
				"1",
				outputPath,
			],
			{ timeout: 25_000 },
		);
		return outputPath;
	}

	const filterNoRef = [
		`drawbox=x=60:y=${Math.round(height * 0.22)}:w=${width - 120}:h=${Math.round(height * 0.45)}:color=${accentColor}@0.22:t=fill`,
		`drawtext=${fontArg}text='${safeName}':fontsize=54:fontcolor=white:borderw=3:bordercolor=black:x=(w-tw)/2:y=h*0.38`,
		`drawtext=${fontArg}text='${safeAction}':fontsize=28:fontcolor=#f8fafc:borderw=2:bordercolor=black:x=(w-tw)/2:y=h*0.49`,
	].join(",");

	await execFileAsync(
		"ffmpeg",
		[
			"-y",
			"-f",
			"lavfi",
			"-i",
			`color=c=${bgColor}:s=${width}x${height}:d=1`,
			"-vf",
			filterNoRef,
			"-frames:v",
			"1",
			outputPath,
		],
		{ timeout: 25_000 },
	);
	return outputPath;
}

async function generateWithFalKontext({
	prompt,
	character,
	outputPath,
}: {
	prompt: string;
	character: CharacterProfile;
	outputPath: string;
}): Promise<{ imagePath?: string }> {
	const falKey = process.env.FAL_KEY?.trim();
	if (!falKey) {
		throw new Error("FAL_KEY not configured");
	}
	const endpoint = character.referenceImageUrl
		? "https://fal.run/fal-ai/flux-pro/kontext"
		: "https://fal.run/fal-ai/flux/schnell";
	const bodyPayload = character.referenceImageUrl
		? {
				prompt,
				image_url: character.referenceImageUrl,
				seed: character.seed,
			}
		: {
				prompt,
				seed: character.seed,
				num_images: 1,
			};

	const response = await fetch(endpoint, {
		method: "POST",
		headers: {
			Authorization: `Key ${falKey}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify(bodyPayload),
		signal: AbortSignal.timeout(90_000),
	});
	if (!response.ok) {
		throw new Error(`Fal API error (${response.status})`);
	}

	const json: unknown = await response.json();
	const imageUrl =
		typeof json === "object" &&
		json !== null &&
		"images" in json &&
		Array.isArray(json.images) &&
		json.images[0] &&
		typeof json.images[0] === "object" &&
		"url" in json.images[0] &&
		typeof json.images[0].url === "string"
			? json.images[0].url
			: null;
	if (!imageUrl) {
		throw new Error("Fal API returned no image URL");
	}

	const imgRes = await fetch(imageUrl, { signal: AbortSignal.timeout(45_000) });
	if (!imgRes.ok) {
		throw new Error(`Failed downloading Fal generated image (${imgRes.status})`);
	}
	await writeFile(outputPath, Buffer.from(await imgRes.arrayBuffer()));
	return { imagePath: outputPath };
}

function findInlineBase64Image({ obj }: { obj: unknown }): string | null {
	if (typeof obj !== "object" || obj === null) return null;
	if ("candidates" in obj && Array.isArray(obj.candidates)) {
		const cand = obj.candidates[0];
		if (
			typeof cand === "object" &&
			cand !== null &&
			"content" in cand &&
			typeof cand.content === "object" &&
			cand.content !== null &&
			"parts" in cand.content &&
			Array.isArray(cand.content.parts)
		) {
			for (const part of cand.content.parts) {
				if (
					typeof part === "object" &&
					part !== null &&
					"inlineData" in part &&
					typeof part.inlineData === "object" &&
					part.inlineData !== null &&
					"data" in part.inlineData &&
					typeof part.inlineData.data === "string"
				) {
					return part.inlineData.data;
				}
			}
		}
	}
	return null;
}

async function generateWithGeminiImage({
	prompt,
	localReferenceImagePath,
	outputPath,
}: {
	prompt: string;
	localReferenceImagePath?: string;
	outputPath: string;
}): Promise<{ imagePath?: string }> {
	const apiKey = process.env.GEMINI_API_KEY?.trim();
	if (!apiKey) {
		throw new Error("GEMINI_API_KEY not configured");
	}

	const parts: Record<string, unknown>[] = [{ text: prompt }];
	if (localReferenceImagePath && existsSync(localReferenceImagePath)) {
		const imgBytes = await readFile(localReferenceImagePath);
		parts.unshift({
			inlineData: {
				mimeType: localReferenceImagePath.endsWith(".jpg")
					? "image/jpeg"
					: "image/png",
				data: imgBytes.toString("base64"),
			},
		});
	}

	const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp-image-generation:generateContent?key=${encodeURIComponent(apiKey)}`;
	const response = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			contents: [{ parts }],
			generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
		}),
		signal: AbortSignal.timeout(90_000),
	});
	if (!response.ok) {
		throw new Error(`Gemini API error (${response.status})`);
	}

	const json: unknown = await response.json();
	const b64 = findInlineBase64Image({ obj: json });
	if (!b64) {
		throw new Error("Gemini API returned no inline image");
	}
	await writeFile(outputPath, Buffer.from(b64, "base64"));
	return { imagePath: outputPath };
}

export async function generateCharacterSceneMedia({
	character,
	localReferenceImagePath,
	actionPrompt,
	settingPrompt,
	shotType,
	provider = "auto",
	width = 1080,
	height = 1920,
	outputDir,
}: {
	character: CharacterProfile;
	localReferenceImagePath?: string;
	actionPrompt: string;
	settingPrompt?: string;
	shotType?: string;
	provider?: AiMediaProvider | string;
	width?: number;
	height?: number;
	outputDir: string;
}): Promise<GeneratedSceneMedia> {
	await mkdir(outputDir, { recursive: true });
	const prompt = buildConsistentScenePrompt({
		character,
		actionPrompt,
		settingPrompt,
		shotType,
	});
	const resolvedProvider = resolveAvailableMediaProvider({ preferred: provider });
	const outputPath = path.join(
		outputDir,
		`scene_${character.characterId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.png`,
	);
	const effectiveRef = localReferenceImagePath ?? character.localAssetPath;

	if (resolvedProvider === "fal") {
		try {
			const falOut = await generateWithFalKontext({
				prompt,
				character,
				outputPath,
			});
			if (falOut.imagePath) {
				return { providerUsed: "fal", prompt, imagePath: falOut.imagePath };
			}
		} catch (error) {
			console.warn("Fal scene generation fallback to local-card:", error);
		}
	}

	if (resolvedProvider === "gemini") {
		try {
			const gemOut = await generateWithGeminiImage({
				prompt,
				localReferenceImagePath: effectiveRef,
				outputPath,
			});
			if (gemOut.imagePath) {
				return { providerUsed: "gemini", prompt, imagePath: gemOut.imagePath };
			}
		} catch (error) {
			console.warn("Gemini scene generation fallback to local-card:", error);
		}
	}

	const localImg = await generateLocalStoryboardCard({
		character,
		localReferenceImagePath: effectiveRef,
		actionPrompt,
		settingPrompt,
		width,
		height,
		outputPath,
	});
	return {
		providerUsed: "local-card",
		prompt,
		imagePath: localImg,
	};
}
