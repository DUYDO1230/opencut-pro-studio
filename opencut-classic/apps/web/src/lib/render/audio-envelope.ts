import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface AudioEnergyEnvelopeResult {
	sampleRate: number;
	fps: number;
	durationSeconds: number;
	peakRms: number;
	envelope: number[];
}

/**
 * Decodes an audio/video file to 16kHz mono s16le PCM via FFmpeg and computes
 * a per-frame normalized RMS energy envelope `[0..1]` for audio-reactive VFX.
 */
export async function extractAudioEnergyEnvelope({
	filePath,
	fps = 24,
	maxSeconds = 30,
}: {
	filePath: string;
	fps?: number;
	maxSeconds?: number;
}): Promise<AudioEnergyEnvelopeResult> {
	const safeFps = Math.max(8, Math.min(60, Math.round(fps)));
	const safeMax = Math.max(0.5, Math.min(90, maxSeconds));
	const sampleRate = 16000;

	try {
		const { stdout } = await execFileAsync(
			"ffmpeg",
			[
				"-v",
				"error",
				"-t",
				safeMax.toFixed(2),
				"-i",
				filePath,
				"-vn",
				"-ac",
				"1",
				"-ar",
				String(sampleRate),
				"-f",
				"s16le",
				"pipe:1",
			],
			{
				encoding: "buffer",
				maxBuffer: 32 * 1024 * 1024,
				timeout: 20_000,
			},
		);

		const totalSamples = Math.floor(stdout.byteLength / 2);
		if (totalSamples < 32) {
			return {
				sampleRate,
				fps: safeFps,
				durationSeconds: 0,
				peakRms: 0,
				envelope: [],
			};
		}

		const samplesPerFrame = Math.max(64, Math.floor(sampleRate / safeFps));
		const frameCount = Math.max(1, Math.floor(totalSamples / samplesPerFrame));
		const rawRms: number[] = [];

		for (let f = 0; f < frameCount; f++) {
			const start = f * samplesPerFrame;
			const end = Math.min(totalSamples, start + samplesPerFrame);
			let sumSq = 0;
			for (let i = start; i < end; i++) {
				const s = stdout.readInt16LE(i * 2) / 32768;
				sumSq += s * s;
			}
			const rms = Math.sqrt(sumSq / Math.max(1, end - start));
			rawRms.push(rms);
		}

		const sorted = [...rawRms].sort((a, b) => a - b);
		const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
		const peakRms = sorted[sorted.length - 1] ?? 0;
		const normalizer = Math.max(0.015, p95 > 0.01 ? p95 : peakRms);

		const envelope = rawRms.map((val) =>
			Math.round(Math.max(0, Math.min(1, val / normalizer)) * 1000) / 1000,
		);

		return {
			sampleRate,
			fps: safeFps,
			durationSeconds: Math.round((totalSamples / sampleRate) * 1000) / 1000,
			peakRms: Math.round(peakRms * 10000) / 10000,
			envelope,
		};
	} catch {
		return {
			sampleRate,
			fps: safeFps,
			durationSeconds: 0,
			peakRms: 0,
			envelope: [],
		};
	}
}
