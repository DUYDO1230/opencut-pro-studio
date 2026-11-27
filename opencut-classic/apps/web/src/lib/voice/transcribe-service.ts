import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { resolveWorkspaceRoot } from "@/lib/muse/workspace-root";
import {
	formatSrtFromCues,
	type RenderCue,
} from "@/lib/render/subtitle-engine";

const execFileAsync = promisify(execFile);

export interface TranscribedWord {
	word: string;
	start: number;
	end: number;
}

export interface TranscribeResult {
	language: string;
	durationSeconds: number;
	text: string;
	words: TranscribedWord[];
	cues: RenderCue[];
	srt: string;
}

function getTranscribePythonExe(): string {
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

function getTranscribeScriptPath(): string {
	return path.join(
		resolveWorkspaceRoot(),
		"custom_modules",
		"voice_bridge",
		"transcribe.py",
	);
}

export function groupWordsIntoCues({
	words,
	maxWordsPerCue = 5,
}: {
	words: TranscribedWord[];
	maxWordsPerCue?: number;
}): RenderCue[] {
	const cleaned = words
		.map((w) => ({
			word: w.word.trim(),
			start: Math.max(0, w.start),
			end: Math.max(w.start + 0.08, w.end),
		}))
		.filter((w) => w.word.length > 0);

	if (cleaned.length === 0) return [];

	const limit = Math.max(1, Math.min(10, Math.round(maxWordsPerCue)));
	const cues: RenderCue[] = [];
	for (let i = 0; i < cleaned.length; i += limit) {
		const chunk = cleaned.slice(i, i + limit);
		const text = chunk.map((item) => item.word).join(" ").trim();
		if (text) {
			cues.push({
				text,
				start: chunk[0].start,
				end: Math.max(chunk[0].start + 0.25, chunk[chunk.length - 1].end),
			});
		}
	}
	return cues;
}

function isStringRecordField({
	obj,
	key,
}: {
	obj: object;
	key: string;
}): string | undefined {
	for (const [entryKey, entryValue] of Object.entries(obj)) {
		if (entryKey === key && typeof entryValue === "string") {
			return entryValue;
		}
	}
	return undefined;
}

function isNumberRecordField({
	obj,
	key,
}: {
	obj: object;
	key: string;
}): number | undefined {
	for (const [entryKey, entryValue] of Object.entries(obj)) {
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

function parsePythonTranscriptOutput({
	stdout,
}: {
	stdout: string;
}): {
	language: string;
	duration: number;
	text: string;
	words: TranscribedWord[];
} {
	const rawLines = stdout
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean);
	const jsonLine = rawLines[rawLines.length - 1] || "{}";
	const parsed: unknown = JSON.parse(jsonLine);

	if (typeof parsed !== "object" || parsed === null) {
		throw new Error("Unexpected Whisper transcribe output");
	}

	const language =
		isStringRecordField({ obj: parsed, key: "language" }) ?? "unknown";
	const duration =
		isNumberRecordField({ obj: parsed, key: "duration" }) ?? 0;
	const text = isStringRecordField({ obj: parsed, key: "text" }) ?? "";

	const words: TranscribedWord[] = [];
	const rawWords = "words" in parsed ? parsed.words : undefined;
	if (Array.isArray(rawWords)) {
		for (const item of rawWords) {
			if (typeof item === "object" && item !== null) {
				const word = isStringRecordField({ obj: item, key: "word" });
				const start = isNumberRecordField({ obj: item, key: "start" });
				const end = isNumberRecordField({ obj: item, key: "end" });
				if (word !== undefined && start !== undefined && end !== undefined) {
					words.push({ word, start, end });
				}
			}
		}
	}

	return { language, duration, text, words };
}

export async function transcribeLocalMedia({
	mediaPath,
	language,
	model = process.env.WHISPER_MODEL_SIZE?.trim() || "base",
	maxWordsPerCue = 5,
}: {
	mediaPath: string;
	language?: string;
	model?: string;
	maxWordsPerCue?: number;
}): Promise<TranscribeResult> {
	if (!existsSync(mediaPath)) {
		throw new Error(`Media file not found for transcription: ${mediaPath}`);
	}

	const pythonExe = getTranscribePythonExe();
	const scriptPath = getTranscribeScriptPath();
	if (!existsSync(scriptPath)) {
		throw new Error(`Transcribe bridge script missing at ${scriptPath}`);
	}

	const argv = [scriptPath, "--input", mediaPath, "--model", model];
	if (language?.trim()) {
		argv.push("--language", language.trim());
	}

	const { stdout } = await execFileAsync(pythonExe, argv, {
		timeout: 180_000,
		maxBuffer: 8 * 1024 * 1024,
	});

	const parsed = parsePythonTranscriptOutput({ stdout });
	let cues = groupWordsIntoCues({
		words: parsed.words,
		maxWordsPerCue,
	});
	if (cues.length === 0 && parsed.text) {
		cues = [
			{
				text: parsed.text,
				start: 0,
				end: Math.max(1, parsed.duration || 4),
			},
		];
	}

	const srt = cues.length > 0 ? formatSrtFromCues({ cues }) : "";
	return {
		language: parsed.language,
		durationSeconds: parsed.duration,
		text: parsed.text,
		words: parsed.words,
		cues,
		srt,
	};
}

export async function transcribeRemoteMedia({
	mediaUrl,
	language,
	model,
	maxWordsPerCue = 5,
}: {
	mediaUrl: string;
	language?: string;
	model?: string;
	maxWordsPerCue?: number;
}): Promise<TranscribeResult> {
	const parsedUrl = new URL(mediaUrl);
	if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
		throw new Error("Only http:// and https:// source URLs are supported");
	}

	const tempPath = path.join(
		tmpdir(),
		`opencut_whisper_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.mp4`,
	);

	try {
		const res = await fetch(mediaUrl, {
			signal: AbortSignal.timeout(45_000),
		});
		if (!res.ok) {
			throw new Error(
				`Failed to download remote video for Whisper (${res.status} ${res.statusText})`,
			);
		}
		const buf = await res.arrayBuffer();
		await writeFile(tempPath, Buffer.from(buf));

		return await transcribeLocalMedia({
			mediaPath: tempPath,
			language,
			model,
			maxWordsPerCue,
		});
	} finally {
		if (existsSync(tempPath)) {
			await unlink(tempPath).catch(() => undefined);
		}
	}
}
