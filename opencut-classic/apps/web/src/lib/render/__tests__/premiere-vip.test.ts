import { afterEach, describe, expect, test } from "bun:test";
import { execFile } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
	buildBgmDuckingAudioGraph,
	buildOpticalFlowFilter,
	resolveHardwareEncoder,
} from "@/lib/render/premiere-pro-filters";
import {
	renderLocalClipsToMp4,
	resolveRenderOutputPath,
} from "@/lib/render/ffmpeg-renderer";
import { synthesizeVoice } from "@/lib/voice/voice-service";
import {
	groupWordsIntoCues,
	transcribeLocalMedia,
} from "@/lib/voice/transcribe-service";

const execFileAsync = promisify(execFile);

describe("Phase 11 Premiere Pro VIP Pack (Auto-Ducking, Stabilizer, GPU Probe, Whisper)", () => {
	const createdFiles: string[] = [];

	afterEach(async () => {
		while (createdFiles.length > 0) {
			const filePath = createdFiles.pop();
			if (filePath && existsSync(filePath)) {
				await unlink(filePath).catch(() => undefined);
			}
		}
	});

	test("T11.1 builds Essential Sound sidechaincompress ducking graph, optical flow filter, and safe GPU probe", async () => {
		const duckGraph = buildBgmDuckingAudioGraph({
			speechLabel: "speech_bus",
			bgmLabel: "bgm_in",
			outputLabel: "aout",
			bgmVolume: 0.25,
			ducking: true,
		});
		const joinedDuck = duckGraph.join(";");
		expect(joinedDuck).toContain("sidechaincompress=");
		expect(joinedDuck).toContain("asplit=2");
		expect(joinedDuck).toContain("volume=0.25");

		const flatGraph = buildBgmDuckingAudioGraph({
			speechLabel: "speech_bus",
			bgmLabel: "bgm_in",
			outputLabel: "aout",
			bgmVolume: 0.18,
			ducking: false,
		});
		expect(flatGraph.join(";")).not.toContain("sidechaincompress");
		expect(flatGraph.join(";")).toContain("amix=inputs=2");

		expect(buildOpticalFlowFilter({ enabled: true })).toContain("minterpolate=");
		expect(buildOpticalFlowFilter({ enabled: false })).toBeNull();

		const hwInfo = await resolveHardwareEncoder({ preferred: "auto" });
		expect(["libx264", "h264_nvenc", "h264_qsv", "h264_amf"]).toContain(
			hwInfo.encoder,
		);
		expect(Array.isArray(hwInfo.encodeArgs)).toBe(true);
	});

	test("T11.2 renders MP4 with Premiere Warp Stabilizer (2-pass vidstab) + Essential Sound Auto-Ducking BGM", async () => {
		const vidPath = path.join(tmpdir(), `prem_shaky_${Date.now()}.mp4`);
		const bgmPath = path.join(tmpdir(), `prem_bgm_${Date.now()}.mp3`);
		const speechPath = path.join(tmpdir(), `prem_speech_${Date.now()}.mp3`);
		createdFiles.push(vidPath, bgmPath, speechPath);

		await execFileAsync("ffmpeg", [
			"-y",
			"-f",
			"lavfi",
			"-i",
			"testsrc=size=640x360:rate=30:duration=2.5",
			"-f",
			"lavfi",
			"-i",
			"sine=frequency=440:duration=2.5",
			"-c:v",
			"libx264",
			"-pix_fmt",
			"yuv420p",
			"-c:a",
			"aac",
			"-shortest",
			vidPath,
		]);

		await execFileAsync("ffmpeg", [
			"-y",
			"-f",
			"lavfi",
			"-i",
			"sine=frequency=220:duration=2.5",
			"-c:a",
			"libmp3lame",
			bgmPath,
		]);

		const outName = `prem_vip_${Date.now()}.mp4`;
		const outPath = resolveRenderOutputPath({ filename: outName });
		createdFiles.push(outPath);

		const res = await renderLocalClipsToMp4({
			sourcePaths: [vidPath],
			outputFilename: outName,
			ratio: "9:16",
			fitMode: "blur-fill",
			stabilize: true,
			bgmPath,
			bgmVolume: 0.22,
			bgmDucking: true,
			hardwareAccel: "auto",
			grade: {
				temperature: 0,
				exposure: 0,
				contrast: 100,
				saturation: 100,
			},
			cues: [{ text: "Premiere VIP Pack", start: 0, end: 2.2 }],
			captionMode: "karaoke",
		});

		expect(existsSync(res.outputPath)).toBe(true);
		expect(statSync(res.outputPath).size).toBeGreaterThan(20_000);
		expect(res.stabilized).toBe(true);
		expect(res.bgmDucking).toBe(true);
		expect(res.encoderUsed).toBeTruthy();
	}, 45_000);

	test("T11.3 transcribes spoken Vietnamese audio cleanly via faster-whisper bridge and groups Hormozi cues", async () => {
		const grouped = groupWordsIntoCues({
			words: [
				{ word: "Chào", start: 0.1, end: 0.3 },
				{ word: "bạn", start: 0.35, end: 0.55 },
				{ word: "đến", start: 0.6, end: 0.8 },
				{ word: "với", start: 0.85, end: 1.0 },
				{ word: "OpenCut", start: 1.05, end: 1.45 },
				{ word: "Premiere", start: 1.5, end: 1.9 },
			],
			maxWordsPerCue: 4,
		});
		expect(grouped.length).toBe(2);
		expect(grouped[0].text).toBe("Chào bạn đến với");
		expect(grouped[1].text).toBe("OpenCut Premiere");

		const voice = await synthesizeVoice({
			text: "Xin chao day la thu nghiem tu dong nghe giong noi.",
			voice: "vi-female",
			filename: `prem_whisper_${Date.now()}.mp3`,
		});
		createdFiles.push(voice.filePath);

		const result = await transcribeLocalMedia({
			mediaPath: voice.filePath,
			language: "vi",
		});
		expect(result.cues.length).toBeGreaterThanOrEqual(1);
		expect(result.srt).toContain("-->");
	}, 90_000);
});
