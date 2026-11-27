import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { detect } from "@audio/beat";

const execFileAsync = promisify(execFile);

export interface BeatAnalysisResult {
	bpm: number;
	confidence: number;
	durationSeconds: number;
	beatTimestamps: number[];
	onsetTimestamps: number[];
	strongBeats: number[];
}

function round3(value: number): number {
	return Math.round(value * 1000) / 1000;
}

/**
 * Analyzes mono PCM float samples using the MIT @audio/beat STFT Spectral Flux
 * and dynamic-programming beat tracking engine.
 */
export function analyzeAudioBeatsFromPcm({
	samples,
	sampleRate = 44_100,
	maxDurationSeconds,
}: {
	samples: Float32Array;
	sampleRate?: number;
	maxDurationSeconds?: number;
}): BeatAnalysisResult {
	const durationSeconds = round3(
		maxDurationSeconds ?? (samples.length > 0 ? samples.length / sampleRate : 0),
	);
	if (samples.length < sampleRate * 0.75) {
		return {
			bpm: 120,
			confidence: 0,
			durationSeconds,
			beatTimestamps: [],
			onsetTimestamps: [],
			strongBeats: [],
		};
	}

	const raw = detect(samples, {
		fs: sampleRate,
		minBpm: 65,
		maxBpm: 185,
	});

	const bpm =
		Number.isFinite(raw.bpm) && raw.bpm >= 50 && raw.bpm <= 210
			? Math.round(raw.bpm * 10) / 10
			: 120;
	const confidence = Number.isFinite(raw.confidence)
		? Math.round(raw.confidence * 1000) / 1000
		: 0;

	const beatTimestamps: number[] = [];
	for (const b of raw.beats) {
		if (Number.isFinite(b) && b >= 0 && b <= durationSeconds + 0.05) {
			beatTimestamps.push(round3(b));
		}
	}

	if (beatTimestamps.length === 0 && bpm > 0 && durationSeconds > 0.5) {
		const step = 60 / bpm;
		for (let t = 0; t < durationSeconds; t += step) {
			beatTimestamps.push(round3(t));
		}
	}

	const onsetTimestamps: number[] = [];
	for (const o of raw.onsets) {
		if (Number.isFinite(o) && o >= 0 && o <= durationSeconds + 0.05) {
			onsetTimestamps.push(round3(o));
		}
	}

	// Highlight every 4th beat (bar downbeat) as strong drop marker.
	const strongBeats = beatTimestamps.filter((_, idx) => idx % 4 === 0);

	return {
		bpm,
		confidence,
		durationSeconds,
		beatTimestamps,
		onsetTimestamps,
		strongBeats,
	};
}

/**
 * Decodes up to 90 seconds of any local audio or video file to mono 44.1kHz PCM
 * via FFmpeg and computes BPM, beats, and transient onset markers.
 */
export async function analyzeAudioBeatsFromFile({
	filePath,
	maxAnalyzeSeconds = 90,
}: {
	filePath: string;
	maxAnalyzeSeconds?: number;
}): Promise<BeatAnalysisResult> {
	const sampleRate = 44_100;
	try {
		const { stdout } = await execFileAsync(
			"ffmpeg",
			[
				"-hide_banner",
				"-loglevel",
				"error",
				"-t",
				String(Math.max(2, Math.min(180, maxAnalyzeSeconds))),
				"-i",
				filePath,
				"-vn",
				"-ac",
				"1",
				"-ar",
				String(sampleRate),
				"-f",
				"f32le",
				"pipe:1",
			],
			{
				encoding: "buffer",
				maxBuffer: 32 * 1024 * 1024,
				timeout: 30_000,
			},
		);

		const buf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout);
		if (buf.byteLength < 4096) {
			return analyzeAudioBeatsFromPcm({
				samples: new Float32Array(0),
				sampleRate,
			});
		}

		const floatCount = Math.floor(buf.byteLength / 4);
		const samples = new Float32Array(
			buf.buffer,
			buf.byteOffset,
			floatCount,
		);
		return analyzeAudioBeatsFromPcm({
			samples,
			sampleRate,
			maxDurationSeconds: floatCount / sampleRate,
		});
	} catch {
		return analyzeAudioBeatsFromPcm({
			samples: new Float32Array(0),
			sampleRate,
		});
	}
}

/**
 * Snaps clip or segment durations cumulatively to the nearest beat timestamp
 * while enforcing safe bounds against source clip durations.
 */
export function snapTimelineDurationsToBeats({
	clipDurations,
	beats,
	maxDurations,
	minDurationSeconds = 0.65,
}: {
	clipDurations: number[];
	beats: number[];
	maxDurations?: number[];
	minDurationSeconds?: number;
}): number[] {
	if (clipDurations.length === 0 || beats.length < 2) {
		return clipDurations;
	}

	const sortedBeats = [...beats].sort((a, b) => a - b);
	const snapped: number[] = [];
	let cursor = 0;

	for (let i = 0; i < clipDurations.length; i++) {
		const orig = Math.max(minDurationSeconds, clipDurations[i]);
		const maxDur =
			maxDurations && Number.isFinite(maxDurations[i])
				? Math.max(minDurationSeconds, maxDurations[i])
				: orig * 1.45;
		const targetEnd = cursor + orig;

		let bestBeat = targetEnd;
		let bestDist = Infinity;
		for (const beat of sortedBeats) {
			const candidateDur = beat - cursor;
			if (candidateDur < minDurationSeconds || candidateDur > maxDur) {
				continue;
			}
			const dist = Math.abs(beat - targetEnd);
			if (dist < bestDist) {
				bestDist = dist;
				bestBeat = beat;
			}
		}

		const finalDur =
			bestDist <= 0.55
				? round3(Math.max(minDurationSeconds, Math.min(maxDur, bestBeat - cursor)))
				: round3(orig);
		snapped.push(finalDur);
		cursor += finalDur;
	}

	return snapped;
}
