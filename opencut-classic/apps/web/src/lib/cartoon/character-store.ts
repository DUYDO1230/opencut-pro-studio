import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { resolveWorkspaceRoot } from "@/lib/muse/workspace-root";

const SAFE_CHAR_ID_RE = /^[a-zA-Z0-9_-]{2,64}$/;
const SAFE_ASSET_FILENAME_RE =
	/^[a-zA-Z0-9_.-]{3,90}\.(png|jpg|jpeg|webp|mp4|mov|webm|mp3|wav|aac)$/i;

export interface CharacterProfileInput {
	characterId: string;
	name: string;
	style: string;
	visualTraits: string;
	negativeTraits?: string;
	voiceId?: "vi-female" | "vi-male" | "en-female" | "en-male" | string;
	voiceRate?: string;
	seed?: number;
	referenceImageUrl?: string;
	localAssetPath?: string;
}

export interface CharacterProfile {
	characterId: string;
	name: string;
	style: string;
	visualTraits: string;
	negativeTraits?: string;
	voiceId: string;
	voiceRate?: string;
	seed: number;
	referenceImageUrl?: string;
	localAssetPath?: string;
	assetUrl?: string;
	createdAt: string;
	updatedAt: string;
}

export function resolveCharacterStoreDir(): string {
	const override = process.env.CHARACTER_STORE_DIR?.trim();
	if (override) {
		return path.resolve(override);
	}
	return path.join(resolveWorkspaceRoot(), "custom_modules", "characters");
}

export function resolveCharacterAssetsDir(): string {
	return path.join(resolveWorkspaceRoot(), "custom_modules", "character_assets");
}

export function sanitizeCharacterId({
	characterId,
}: {
	characterId: string;
}): string {
	const clean = characterId.trim();
	if (!SAFE_CHAR_ID_RE.test(clean)) {
		throw new Error(`Invalid characterId: ${characterId}`);
	}
	return clean;
}

export function sanitizeCharacterAssetFilename({
	filename,
}: {
	filename: string;
}): string {
	const clean = filename.trim();
	if (!SAFE_ASSET_FILENAME_RE.test(clean)) {
		throw new Error(`Invalid character asset filename: ${filename}`);
	}
	return clean;
}

export function resolveCharacterAssetPath({
	filename,
}: {
	filename: string;
}): string {
	const clean = sanitizeCharacterAssetFilename({ filename });
	const dir = resolveCharacterAssetsDir();
	const resolved = path.resolve(dir, clean);
	if (!resolved.startsWith(`${path.resolve(dir)}${path.sep}`)) {
		throw new Error("Character asset path escapes assets directory");
	}
	return resolved;
}

export async function saveUploadedCharacterAsset({
	filename,
	bytes,
}: {
	filename: string;
	bytes: Uint8Array;
}): Promise<{ filename: string; localAssetPath: string; assetUrl: string; bytes: number }> {
	const cleanName = sanitizeCharacterAssetFilename({ filename });
	const assetsDir = resolveCharacterAssetsDir();
	await mkdir(assetsDir, { recursive: true });
	const localAssetPath = resolveCharacterAssetPath({ filename: cleanName });
	await writeFile(localAssetPath, bytes);
	return {
		filename: cleanName,
		localAssetPath,
		assetUrl: `/api/muse/characters/assets/${cleanName}`,
		bytes: bytes.byteLength,
	};
}

export function resolveLocalCharacterAssetFromUrl({
	url,
}: {
	url: string;
}): string | null {
	try {
		const parsed = new URL(url, "http://localhost");
		const marker = "/api/muse/characters/assets/";
		const idx = parsed.pathname.indexOf(marker);
		if (idx === -1) return null;
		const rawName = decodeURIComponent(
			parsed.pathname.slice(idx + marker.length),
		);
		const localPath = resolveCharacterAssetPath({ filename: rawName });
		return existsSync(localPath) ? localPath : null;
	} catch {
		return null;
	}
}

async function tryCacheRemotePortrait({
	characterId,
	imageUrl,
}: {
	characterId: string;
	imageUrl: string;
}): Promise<{ localAssetPath: string; assetUrl: string } | null> {
	try {
		const localHit = resolveLocalCharacterAssetFromUrl({ url: imageUrl });
		if (localHit) {
			const cleanName = path.basename(localHit);
			return {
				localAssetPath: localHit,
				assetUrl: `/api/muse/characters/assets/${cleanName}`,
			};
		}

		const parsed = new URL(imageUrl);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
			return null;
		}
		const response = await fetch(imageUrl, {
			headers: { "ngrok-skip-browser-warning": "true" },
			signal: AbortSignal.timeout(15_000),
		});
		if (!response.ok) return null;

		const contentType = response.headers.get("content-type") ?? "";
		const ext = contentType.includes("webp")
			? "webp"
			: contentType.includes("jpeg") || contentType.includes("jpg")
				? "jpg"
				: "png";
		const bytes = await response.arrayBuffer();
		if (bytes.byteLength === 0 || bytes.byteLength > 15 * 1024 * 1024) {
			return null;
		}

		const assetsDir = resolveCharacterAssetsDir();
		await mkdir(assetsDir, { recursive: true });
		const filename = `${characterId}_ref.${ext}`;
		const localAssetPath = resolveCharacterAssetPath({ filename });
		await writeFile(localAssetPath, Buffer.from(bytes));
		return {
			localAssetPath,
			assetUrl: `/api/muse/characters/assets/${filename}`,
		};
	} catch {
		return null;
	}
}

function deterministicSeedFromId({ characterId }: { characterId: string }): number {
	let hash = 2166136261;
	for (let i = 0; i < characterId.length; i++) {
		hash ^= characterId.charCodeAt(i);
		hash = Math.imul(hash, 16777619);
	}
	return (hash >>> 0) % 900_000 + 100_000;
}

function isCharacterProfile(value: unknown): value is CharacterProfile {
	if (typeof value !== "object" || value === null) return false;
	return (
		"characterId" in value &&
		typeof value.characterId === "string" &&
		"name" in value &&
		typeof value.name === "string" &&
		"visualTraits" in value &&
		typeof value.visualTraits === "string"
	);
}

export async function saveCharacter({
	profile,
	storageDir = resolveCharacterStoreDir(),
}: {
	profile: CharacterProfileInput;
	storageDir?: string;
}): Promise<CharacterProfile> {
	const cleanId = sanitizeCharacterId({ characterId: profile.characterId });
	await mkdir(storageDir, { recursive: true });

	const existing = await loadCharacter({
		characterId: cleanId,
		storageDir,
	});
	const nowIso = new Date().toISOString();

	let localAssetPath = profile.localAssetPath ?? existing?.localAssetPath;
	let assetUrl = existing?.assetUrl;

	if (!localAssetPath && profile.referenceImageUrl?.trim()) {
		const cached = await tryCacheRemotePortrait({
			characterId: cleanId,
			imageUrl: profile.referenceImageUrl.trim(),
		});
		if (cached) {
			localAssetPath = cached.localAssetPath;
			assetUrl = cached.assetUrl;
		}
	}

	const saved: CharacterProfile = {
		characterId: cleanId,
		name: profile.name.trim() || cleanId,
		style: profile.style.trim() || "Pixar 3D stylized cartoon",
		visualTraits: profile.visualTraits.trim(),
		negativeTraits: profile.negativeTraits?.trim() || existing?.negativeTraits,
		voiceId: profile.voiceId?.trim() || existing?.voiceId || "vi-female",
		voiceRate: profile.voiceRate?.trim() || existing?.voiceRate,
		seed:
			typeof profile.seed === "number" && Number.isFinite(profile.seed)
				? Math.round(profile.seed)
				: existing?.seed ?? deterministicSeedFromId({ characterId: cleanId }),
		referenceImageUrl:
			profile.referenceImageUrl?.trim() || existing?.referenceImageUrl,
		localAssetPath,
		assetUrl,
		createdAt: existing?.createdAt ?? nowIso,
		updatedAt: nowIso,
	};

	const targetFile = path.join(storageDir, `${cleanId}.json`);
	await writeFile(targetFile, JSON.stringify(saved, null, 2), "utf8");
	return saved;
}

export async function loadCharacter({
	characterId,
	storageDir = resolveCharacterStoreDir(),
}: {
	characterId: string;
	storageDir?: string;
}): Promise<CharacterProfile | null> {
	if (!SAFE_CHAR_ID_RE.test(characterId.trim())) {
		return null;
	}
	const filePath = path.join(storageDir, `${characterId.trim()}.json`);
	if (!existsSync(filePath)) return null;
	try {
		const raw = await readFile(filePath, "utf8");
		const parsed: unknown = JSON.parse(raw);
		return isCharacterProfile(parsed) ? parsed : null;
	} catch {
		return null;
	}
}

export async function listCharacters({
	storageDir = resolveCharacterStoreDir(),
}: {
	storageDir?: string;
} = {}): Promise<CharacterProfile[]> {
	if (!existsSync(storageDir)) {
		return [];
	}
	const entries = await readdir(storageDir);
	const profiles: CharacterProfile[] = [];
	for (const entry of entries) {
		if (!entry.endsWith(".json")) continue;
		const id = entry.slice(0, -".json".length);
		const profile = await loadCharacter({ characterId: id, storageDir });
		if (profile) {
			profiles.push(profile);
		}
	}
	return profiles.sort((a, b) => a.characterId.localeCompare(b.characterId));
}

export function buildConsistentScenePrompt({
	character,
	actionPrompt,
	settingPrompt = "colorful cinematic cartoon background",
	shotType = "medium shot",
}: {
	character: CharacterProfile;
	actionPrompt: string;
	settingPrompt?: string;
	shotType?: string;
}): string {
	const parts = [
		`STYLE: ${character.style}.`,
		`CHARACTER LOCK [${character.name}] (seed ${character.seed}): MUST keep exact identical face, hairstyle, eye shape, and outfit: ${character.visualTraits}.`,
		`SCENE ACTION (${shotType}): ${character.name} is ${actionPrompt.trim()}.`,
		`ENVIRONMENT: ${settingPrompt.trim()}.`,
	];
	if (character.negativeTraits?.trim()) {
		parts.push(`AVOID: ${character.negativeTraits.trim()}.`);
	}
	return parts.join(" ");
}
