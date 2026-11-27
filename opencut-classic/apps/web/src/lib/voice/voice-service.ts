import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { resolveWorkspaceRoot } from "@/lib/muse/workspace-root";

const execFileAsync = promisify(execFile);

export interface VoicePreset {
	id: string;
	label: string;
	language: "vi" | "en";
	gender: "female" | "male";
	neuralVoice: string;
}

export const SUPPORTED_VOICES: VoicePreset[] = [
	{
		id: "vi-female",
		label: "Hoai My (Vietnamese Female)",
		language: "vi",
		gender: "female",
		neuralVoice: "vi-VN-HoaiMyNeural",
	},
	{
		id: "vi-male",
		label: "Nam Minh (Vietnamese Male)",
		language: "vi",
		gender: "male",
		neuralVoice: "vi-VN-NamMinhNeural",
	},
	{
		id: "en-female",
		label: "Aria (English Female)",
		language: "en",
		gender: "female",
		neuralVoice: "en-US-AriaNeural",
	},
	{
		id: "en-male",
		label: "Guy (English Male)",
		language: "en",
		gender: "male",
		neuralVoice: "en-US-GuyNeural",
	},
];

const SAFE_MP3_FILENAME_RE = /^[a-zA-Z0-9_-]{3,80}\.mp3$/;
const SAFE_RATE_RE = /^[+-](?:[0-4]?[0-9]|50)%$/;

export function getVoiceOutputsDir(): string {
	return path.join(resolveWorkspaceRoot(), "custom_modules", "voice_outputs");
}

function getVoicePythonExe(): string {
	if (process.env.VOICE_STUDIO_PYTHON) {
		return process.env.VOICE_STUDIO_PYTHON;
	}
	return path.join(
		resolveWorkspaceRoot(),
		"voice_studio",
		".venv",
		"Scripts",
		"python.exe",
	);
}

function getSynthesizeScriptPath(): string {
	return path.join(
		resolveWorkspaceRoot(),
		"custom_modules",
		"voice_bridge",
		"synthesize.py",
	);
}

export function sanitizeVoiceFilename({
	filename,
}: {
	filename: string;
}): string {
	const trimmed = filename.trim();
	if (!SAFE_MP3_FILENAME_RE.test(trimmed)) {
		throw new Error(`Invalid voice filename: ${filename}`);
	}
	return trimmed;
}

export function resolveVoiceAudioPath({
	filename,
}: {
	filename: string;
}): string {
	const clean = sanitizeVoiceFilename({ filename });
	const dir = getVoiceOutputsDir();
	const resolved = path.resolve(dir, clean);
	if (!resolved.startsWith(`${path.resolve(dir)}${path.sep}`)) {
		throw new Error("Voice path escapes output directory");
	}
	return resolved;
}

export function normalizeVoiceRate({ rate }: { rate?: string }): string {
	const candidate = (rate ?? "+0%").trim();
	if (SAFE_RATE_RE.test(candidate)) {
		return candidate;
	}
	return "+0%";
}

export function buildSynthesizeArgs({
	scriptPath,
	text,
	voice,
	rate,
	outputPath,
}: {
	scriptPath: string;
	text: string;
	voice: string;
	rate: string;
	outputPath: string;
}): string[] {
	return [
		scriptPath,
		"--text",
		text,
		"--voice",
		voice,
		"--rate",
		rate,
		"--output",
		outputPath,
	];
}

export async function probeAudioDurationSeconds({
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
		return Number.isFinite(parsed) && parsed > 0 ? parsed : 3.0;
	} catch {
		return 3.0;
	}
}

export interface SynthesizeVoiceResult {
	success: boolean;
	filename: string;
	filePath: string;
	audioUrl: string;
	voice: string;
	neuralVoice: string;
	backend: string;
	sizeBytes: number;
	durationSeconds: number;
}

function parsePythonBridgePayload({
	rawStdout,
}: {
	rawStdout: string;
}): {
	success: boolean;
	backend: string;
	voice: string;
	sizeBytes: number;
} {
	const trimmed = rawStdout.trim();
	const lastLine = trimmed.split(/\r?\n/).pop() ?? trimmed;
	const parsed: unknown = JSON.parse(lastLine);
	if (typeof parsed !== "object" || parsed === null) {
		throw new Error("Unexpected VoiceStudio bridge payload");
	}
	const obj = parsed;
	const success = "success" in obj && obj.success === true;
	const backend =
		"backend" in obj && typeof obj.backend === "string"
			? obj.backend
			: "voice_studio";
	const voice =
		"voice" in obj && typeof obj.voice === "string" ? obj.voice : "";
	const sizeBytes =
		"sizeBytes" in obj && typeof obj.sizeBytes === "number"
			? obj.sizeBytes
			: 0;
	return { success, backend, voice, sizeBytes };
}

export async function synthesizeVoice({
	text,
	voice = "vi-female",
	rate = "+0%",
}: {
	text: string;
	voice?: string;
	rate?: string;
}): Promise<SynthesizeVoiceResult> {
	const cleanText = text.trim();
	if (!cleanText || cleanText.length > 2000) {
		throw new Error("Voice text must be between 1 and 2000 characters");
	}

	const preset =
		SUPPORTED_VOICES.find((item) => item.id === voice) ?? SUPPORTED_VOICES[0];
	const normalizedRate = normalizeVoiceRate({ rate });
	const outputDir = getVoiceOutputsDir();
	await mkdir(outputDir, { recursive: true });

	const filename = `voice_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.mp3`;
	const filePath = resolveVoiceAudioPath({ filename });
	const args = buildSynthesizeArgs({
		scriptPath: getSynthesizeScriptPath(),
		text: cleanText,
		voice: preset.id,
		rate: normalizedRate,
		outputPath: filePath,
	});

	const { stdout } = await execFileAsync(getVoicePythonExe(), args, {
		timeout: 45_000,
		maxBuffer: 1024 * 1024,
	});

	const bridgeResult = parsePythonBridgePayload({ rawStdout: stdout });
	if (!bridgeResult.success || bridgeResult.sizeBytes <= 0) {
		throw new Error("VoiceStudio failed to generate audio file");
	}

	const durationSeconds = await probeAudioDurationSeconds({ filePath });

	return {
		success: true,
		filename,
		filePath,
		audioUrl: `/api/voice/files/${filename}`,
		voice: preset.id,
		neuralVoice: bridgeResult.voice || preset.neuralVoice,
		backend: bridgeResult.backend,
		sizeBytes: bridgeResult.sizeBytes,
		durationSeconds,
	};
}
