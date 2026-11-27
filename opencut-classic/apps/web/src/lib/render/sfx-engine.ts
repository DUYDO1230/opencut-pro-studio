import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export const SFX_TYPES = ["whoosh", "pop", "flash-impact", "riser"] as const;
export type SfxType = (typeof SFX_TYPES)[number];

export const AUTO_SFX_MODES = ["auto", "none", ...SFX_TYPES] as const;
export type AutoSfxMode = (typeof AUTO_SFX_MODES)[number];

export interface SfxEvent {
	timeSeconds: number;
	type: SfxType;
	volume: number;
}

const SAMPLE_RATE = 48_000;

function encodeStereoWav({
	left,
	right,
	sampleRate = SAMPLE_RATE,
}: {
	left: Float32Array;
	right: Float32Array;
	sampleRate?: number;
}): Buffer {
	const frameCount = Math.min(left.length, right.length);
	const dataByteLength = frameCount * 4; // 2 channels * 16-bit PCM
	const buffer = Buffer.allocUnsafe(44 + dataByteLength);

	buffer.write("RIFF", 0, "ascii");
	buffer.writeUInt32LE(36 + dataByteLength, 4);
	buffer.write("WAVE", 8, "ascii");
	buffer.write("fmt ", 12, "ascii");
	buffer.writeUInt32LE(16, 16); // PCM fmt chunk size
	buffer.writeUInt16LE(1, 20); // PCM format
	buffer.writeUInt16LE(2, 22); // Stereo
	buffer.writeUInt32LE(sampleRate, 24);
	buffer.writeUInt32LE(sampleRate * 4, 28); // Byte rate
	buffer.writeUInt16LE(4, 32); // Block align
	buffer.writeUInt16LE(16, 34); // Bits per sample
	buffer.write("data", 36, "ascii");
	buffer.writeUInt32LE(dataByteLength, 40);

	for (let i = 0; i < frameCount; i++) {
		const l = Math.max(-0.98, Math.min(0.98, left[i]));
		const r = Math.max(-0.98, Math.min(0.98, right[i]));
		buffer.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
		buffer.writeInt16LE(Math.round(r * 32767), 44 + i * 4 + 2);
	}

	return buffer;
}

/** Deterministic PRNG for clean repeatable aerodynamic noise synthesis. */
function createSeededNoiseGenerator(seed = 0x51a7c0de): () => number {
	let state = seed >>> 0;
	return () => {
		state ^= state << 13;
		state ^= state >>> 17;
		state ^= state << 5;
		return ((state >>> 0) / 0xffffffff) * 2 - 1;
	};
}

/**
 * Generates deterministic studio-grade stereo transition SFX WAV buffers using
 * resonant swept bandpass filtering & pitch-drop envelopes.
 */
export function synthesizeSfxWavBuffer({
	type,
	sampleRate = SAMPLE_RATE,
}: {
	type: SfxType;
	sampleRate?: number;
}): Buffer {
	const durationSeconds =
		type === "pop"
			? 0.16
			: type === "riser"
				? 0.72
				: type === "flash-impact"
					? 0.44
					: 0.38;
	const n = Math.round(sampleRate * durationSeconds);
	const left = new Float32Array(n);
	const right = new Float32Array(n);
	const nextNoise = createSeededNoiseGenerator(
		type === "whoosh" ? 0x101 : type === "riser" ? 0x202 : 0x303,
	);

	// 2-pole state variable filter variables for clean bandpass sweeps
	let low = 0;
	let band = 0;
	let phase = 0;

	for (let i = 0; i < n; i++) {
		const t = i / sampleRate;
		const norm = i / Math.max(1, n - 1);
		let sample = 0;
		let pan = 0; // -1 left .. +1 right

		if (type === "whoosh" || type === "riser") {
			const noise = nextNoise();
			const fc =
				type === "whoosh"
					? 220 + Math.sin(Math.PI * norm) * 2600
					: 240 + Math.pow(norm, 1.8) * 3800;
			const q = type === "whoosh" ? 2.4 : 3.2;
			const f = Math.min(0.85, 2 * Math.sin((Math.PI * fc) / sampleRate));
			const high = noise - low - band / q;
			band += f * high;
			low += f * band;

			const env =
				type === "whoosh"
					? Math.pow(Math.sin(Math.PI * norm), 1.35) * 0.85
					: Math.pow(norm, 1.6) * (norm > 0.92 ? (1 - norm) / 0.08 : 1) * 0.78;
			sample = band * env;
			pan = type === "whoosh" ? (norm * 2 - 1) * 0.45 : Math.sin(norm * Math.PI * 2) * 0.2;
		} else if (type === "pop") {
			const freq = 135 + 560 * Math.exp(-t * 36);
			phase += (2 * Math.PI * freq) / sampleRate;
			const attack = Math.min(1, t / 0.004);
			const decay = Math.exp(-t * 28);
			sample = (Math.sin(phase) * 0.8 + nextNoise() * 0.08 * Math.exp(-t * 80)) * attack * decay;
		} else {
			// flash-impact: sub punch + crisp metallic shimmer burst
			const subFreq = 40 + 75 * Math.exp(-t * 22);
			phase += (2 * Math.PI * subFreq) / sampleRate;
			const sub = Math.sin(phase) * Math.exp(-t * 9.5) * 0.72;
			const air = nextNoise() * Math.exp(-t * 14) * 0.35;
			const attack = Math.min(1, t / 0.003);
			sample = (sub + air) * attack;
		}

		// Smooth click-free edges
		const edgeFade =
			i < 64 ? i / 64 : n - 1 - i < 128 ? (n - 1 - i) / 128 : 1;
		const mono = Math.tanh(sample * edgeFade * 1.15) * 0.88;
		left[i] = mono * (1 - Math.max(0, pan));
		right[i] = mono * (1 + Math.min(0, pan));
	}

	return encodeStereoWav({ left, right, sampleRate });
}

/** Ensures a cached stereo WAV file exists on disk for the requested SFX preset. */
export async function ensureSfxWavFile({
	type,
}: {
	type: SfxType;
}): Promise<string> {
	const cacheDir = path.join(tmpdir(), "opencut_sfx_cache_v1");
	await mkdir(cacheDir, { recursive: true });
	const outPath = path.join(cacheDir, `${type}.wav`);
	if (!existsSync(outPath)) {
		const wav = synthesizeSfxWavBuffer({ type });
		await writeFile(outPath, wav);
	}
	return outPath;
}

function mapTransitionTypeToSfx({
	transitionType,
}: {
	transitionType: string;
}): SfxType {
	switch (transitionType) {
		case "fadewhite":
		case "radial":
		case "pixelize":
		case "flash-in":
			return "flash-impact";
		case "cut":
			return "pop";
		default:
			return "whoosh";
	}
}

/**
 * Generates timed transition SFX events aligned to every xfade/cut boundary.
 */
export function computeTransitionSfxEvents({
	transitionOffsets,
	autoSfx = "auto",
	sfxVolume = 0.55,
}: {
	transitionOffsets: { offsetSeconds: number; transitionType: string }[];
	autoSfx?: AutoSfxMode | string;
	sfxVolume?: number;
}): SfxEvent[] {
	if (!autoSfx || autoSfx === "none") return [];

	const clampedVol = Math.max(0.1, Math.min(1.0, Number.isFinite(sfxVolume) ? sfxVolume : 0.55));
	const fixedType = SFX_TYPES.find((t) => t === autoSfx);

	return transitionOffsets
		.filter((item) => item.offsetSeconds >= 0.05)
		.map((item) => ({
			timeSeconds: Math.round(Math.max(0.05, item.offsetSeconds - 0.08) * 1000) / 1000,
			type:
				fixedType ??
				mapTransitionTypeToSfx({ transitionType: item.transitionType }),
			volume: clampedVol,
		}));
}
