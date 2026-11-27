import { execFile } from "node:child_process";
import { existsSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, test } from "bun:test";
import {
	buildAssSubtitles,
	buildAudioDspFilterChain,
	buildFfmpegRenderArgs,
	renderLocalVideoToMp4,
	resolveRenderOutputPath,
	sanitizeRenderFilename,
} from "@/lib/render/ffmpeg-renderer";

const execFileAsync = promisify(execFile);

describe("ffmpeg-renderer (FilmCraft Audio DSP + LightCraft + Burned ASS Export)", () => {
	test("builds Hormozi yellow and CleanWhite ASS subtitle scripts cleanly", () => {
		const ass = buildAssSubtitles({
			cues: [
				{ text: "Hook cuc manh!", start: 0, end: 1.5 },
				{ text: "OpenCut Pro Studio", start: 1.5, end: 3.25 },
			],
			resolution: { width: 1080, height: 1920 },
			captionStyle: "HormoziYellow",
		});

		expect(ass).toContain("[Script Info]");
		expect(ass).toContain("PlayResX: 1080");
		expect(ass).toContain("PlayResY: 1920");
		expect(ass).toContain("HOOK CUC MANH!");
		expect(ass).toContain("Dialogue: 0,0:00:00.00,0:00:01.50");
		expect(ass).toContain("Dialogue: 0,0:00:01.50,0:00:03.25");
	});

	test("builds FilmCraft FFmpeg audio DSP filter chains for broadcast, podcast, and clean-silence", () => {
		const broadcast = buildAudioDspFilterChain({ audioPreset: "broadcast" });
		expect(broadcast.join(",")).toContain("afftdn");
		expect(broadcast.join(",")).toContain("acompressor");
		expect(broadcast.join(",")).toContain("loudnorm");

		const podcast = buildAudioDspFilterChain({ audioPreset: "podcast" });
		expect(podcast.join(",")).toContain("highpass=f=80");
		expect(podcast.join(",")).toContain("loudnorm");

		const trimmed = buildAudioDspFilterChain({ audioPreset: "clean-silence" });
		expect(trimmed.join(",")).toContain("silenceremove");

		expect(buildAudioDspFilterChain({ audioPreset: "raw" })).toEqual([]);
	});

	test("sanitizes render filenames and constructs safe FFmpeg argv array", () => {
		expect(sanitizeRenderFilename({ filename: "muse_123_abc.mp4" })).toBe(
			"muse_123_abc.mp4",
		);
		expect(() =>
			sanitizeRenderFilename({ filename: "../outside.mp4" }),
		).toThrow();
		expect(() =>
			sanitizeRenderFilename({ filename: "bad.exe" }),
		).toThrow();

		const outputPath = resolveRenderOutputPath({
			filename: "muse_test_render.mp4",
		});
		expect(outputPath.toLowerCase()).toContain("rendered_videos");

		const args = buildFfmpegRenderArgs({
			sourcePath: "C:\\temp\\input.mp4",
			outputPath,
			ratio: "9:16",
			grade: {
				temperature: 30,
				exposure: 0.1,
				contrast: 110,
				saturation: 115,
			},
			audioPreset: "broadcast",
			subtitleAssPath: "C:\\temp\\subs.ass",
			voiceoverPath: "C:\\temp\\voice.mp3",
			hasSourceAudio: true,
		});

		expect(args).toContain("-filter_complex");
		expect(args).toContain("libx264");
		expect(args).toContain(outputPath);
	});

	test("renders real playable 9:16 MP4 with LightCraft + FilmCraft DSP + Burned ASS via FFmpeg", async () => {
		const srcPath = join(tmpdir(), `opencut_test_src_${Date.now()}.mp4`);
		const outFilename = `muse_e2e_test_${Date.now()}.mp4`;
		const outPath = resolveRenderOutputPath({ filename: outFilename });

		try {
			await execFileAsync("ffmpeg", [
				"-y",
				"-f",
				"lavfi",
				"-i",
				"testsrc=duration=2:size=640x360:rate=30",
				"-f",
				"lavfi",
				"-i",
				"sine=frequency=440:duration=2",
				"-c:v",
				"libx264",
				"-pix_fmt",
				"yuv420p",
				"-c:a",
				"aac",
				"-shortest",
				srcPath,
			]);

			const result = await renderLocalVideoToMp4({
				sourcePath: srcPath,
				outputFilename: outFilename,
				ratio: "9:16",
				grade: {
					temperature: 25,
					exposure: 0.05,
					contrast: 108,
					saturation: 112,
				},
				audioPreset: "broadcast",
				cues: [{ text: "Test Render OK", start: 0, end: 2 }],
				captionStyle: "HormoziYellow",
			});

			expect(result.success).toBe(true);
			expect(result.downloadUrl).toBe(`/api/muse/renders/${outFilename}`);
			expect(result.sizeBytes).toBeGreaterThan(10_000);
			expect(existsSync(result.outputPath)).toBe(true);
		} finally {
			if (existsSync(srcPath)) unlinkSync(srcPath);
			if (existsSync(outPath)) unlinkSync(outPath);
		}
	}, 30_000);
});
