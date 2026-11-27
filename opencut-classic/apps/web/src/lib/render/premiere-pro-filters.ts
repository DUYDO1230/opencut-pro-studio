import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type HardwareAccelPreference = "auto" | "cpu" | "nvenc" | "qsv" | "amf";

export interface ResolvedEncoderInfo {
	encoder: string;
	encodeArgs: string[];
	hardwareAccelerated: boolean;
	fallbackReason?: string;
}

const CPU_ENCODER: ResolvedEncoderInfo = {
	encoder: "libx264",
	encodeArgs: ["-c:v", "libx264", "-preset", "fast", "-crf", "17"],
	hardwareAccelerated: false,
};

let cachedAutoEncoder: ResolvedEncoderInfo | null = null;

function buildHwEncodeArgs({ encoder }: { encoder: string }): string[] {
	switch (encoder) {
		case "h264_nvenc":
			return ["-c:v", "h264_nvenc", "-preset", "p4", "-cq", "21"];
		case "h264_qsv":
			return ["-c:v", "h264_qsv", "-preset", "faster", "-global_quality", "21"];
		case "h264_amf":
			return ["-c:v", "h264_amf", "-quality", "speed", "-rc", "cqp", "-qp_i", "20", "-qp_p", "22"];
		default:
			return CPU_ENCODER.encodeArgs;
	}
}

async function probeEncoderSupport({
	encoder,
}: {
	encoder: string;
}): Promise<{ ok: boolean; error?: string }> {
	try {
		await execFileAsync(
			"ffmpeg",
			[
				"-hide_banner",
				"-loglevel",
				"error",
				"-f",
				"lavfi",
				"-i",
				"color=black:s=256x256:d=0.2",
				"-c:v",
				encoder,
				"-f",
				"null",
				"-",
			],
			{ timeout: 6000 },
		);
		return { ok: true };
	} catch (error) {
		const raw =
			error instanceof Error && "stderr" in error && typeof error.stderr === "string"
				? error.stderr
				: error instanceof Error
					? error.message
					: "Encoder unavailable";
		const firstLine = raw
			.split(/\r?\n/)
			.map((l) => l.trim())
			.find(Boolean);
		return { ok: false, error: firstLine || "Encoder probe failed" };
	}
}

export async function resolveHardwareEncoder({
	preferred = "auto",
}: {
	preferred?: HardwareAccelPreference | string;
}): Promise<ResolvedEncoderInfo> {
	if (preferred === "cpu") {
		return { ...CPU_ENCODER };
	}

	if (preferred === "auto" && cachedAutoEncoder) {
		return cachedAutoEncoder;
	}

	const candidates =
		preferred === "nvenc"
			? ["h264_nvenc"]
			: preferred === "qsv"
				? ["h264_qsv"]
				: preferred === "amf"
					? ["h264_amf"]
					: ["h264_nvenc", "h264_qsv", "h264_amf"];

	const errors: string[] = [];
	for (const encoder of candidates) {
		const probe = await probeEncoderSupport({ encoder });
		if (probe.ok) {
			const info: ResolvedEncoderInfo = {
				encoder,
				encodeArgs: buildHwEncodeArgs({ encoder }),
				hardwareAccelerated: true,
			};
			if (preferred === "auto") {
				cachedAutoEncoder = info;
			}
			return info;
		}
		if (probe.error) {
			errors.push(`${encoder}: ${probe.error}`);
		}
	}

	const fallback: ResolvedEncoderInfo = {
		...CPU_ENCODER,
		fallbackReason:
			errors.length > 0
				? errors[0].slice(0, 240)
				: "No GPU hardware encoder available, using libx264",
	};
	if (preferred === "auto") {
		cachedAutoEncoder = fallback;
	}
	return fallback;
}

export function buildBgmDuckingAudioGraph({
	speechLabel,
	bgmLabel,
	outputLabel,
	bgmVolume = 0.18,
	ducking = true,
}: {
	speechLabel: string;
	bgmLabel: string;
	outputLabel: string;
	bgmVolume?: number;
	ducking?: boolean;
}): string[] {
	const clampedVol = Math.max(0.05, Math.min(0.6, bgmVolume));
	const uid = outputLabel.replaceAll(/[^a-zA-Z0-9]/g, "") || "out";

	if (!ducking) {
		return [
			`[${bgmLabel}]aformat=sample_rates=48000:channel_layouts=stereo,volume=${clampedVol.toFixed(2)}[bgm_flat_${uid}]`,
			`[${speechLabel}][bgm_flat_${uid}]amix=inputs=2:duration=first:normalize=0[${outputLabel}]`,
		];
	}

	return [
		`[${speechLabel}]asplit=2[sp_main_${uid}][sp_key_${uid}]`,
		`[${bgmLabel}]aformat=sample_rates=48000:channel_layouts=stereo,volume=${clampedVol.toFixed(2)}[bgm_pre_${uid}]`,
		`[bgm_pre_${uid}][sp_key_${uid}]sidechaincompress=threshold=0.02:ratio=6:attack=80:release=450:makeup=1[bgm_ducked_${uid}]`,
		`[sp_main_${uid}][bgm_ducked_${uid}]amix=inputs=2:duration=first:normalize=0[${outputLabel}]`,
	];
}

export function buildOpticalFlowFilter({
	enabled = false,
	targetFps = 60,
}: {
	enabled?: boolean;
	targetFps?: number;
}): string | null {
	if (!enabled) return null;
	const safeFps = Math.max(24, Math.min(120, Math.round(targetFps)));
	return `minterpolate=fps=${safeFps}:mi_mode=mci:mc_mode=aobmc:vsbmc=1`;
}

function escapeVidstabTrfPath({ filePath }: { filePath: string }): string {
	return filePath
		.replaceAll("\\", "/")
		.replaceAll(":", "\\:")
		.replaceAll("'", "\\'");
}

export async function stabilizeLocalVideoClip({
	inputPath,
	outputPath,
}: {
	inputPath: string;
	outputPath: string;
}): Promise<string> {
	const trfPath = path.join(
		tmpdir(),
		`opencut_vidstab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.trf`,
	);
	const escapedTrf = escapeVidstabTrfPath({ filePath: trfPath });

	try {
		await execFileAsync(
			"ffmpeg",
			[
				"-y",
				"-i",
				inputPath,
				"-vf",
				`vidstabdetect=shakiness=5:accuracy=12:result='${escapedTrf}'`,
				"-f",
				"null",
				"-",
			],
			{ timeout: 120_000, maxBuffer: 4 * 1024 * 1024 },
		);

		await execFileAsync(
			"ffmpeg",
			[
				"-y",
				"-i",
				inputPath,
				"-vf",
				`vidstabtransform=input='${escapedTrf}':smoothing=15:optzoom=1:interpol=bicubic,unsharp=5:5:0.4:3:3:0.2`,
				"-c:v",
				"libx264",
				"-preset",
				"veryfast",
				"-crf",
				"18",
				"-pix_fmt",
				"yuv420p",
				"-c:a",
				"copy",
				outputPath,
			],
			{ timeout: 180_000, maxBuffer: 4 * 1024 * 1024 },
		);

		return outputPath;
	} finally {
		if (existsSync(trfPath)) {
			await unlink(trfPath).catch(() => undefined);
		}
	}
}
