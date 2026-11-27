import { execFile } from "node:child_process";
import { existsSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, test } from "bun:test";
import {
	buildAssSubtitles,
	formatSrtFromCues,
	parseSrtToCues,
} from "@/lib/render/subtitle-engine";
import {
	buildSmartFramingFilter,
	buildSpeedFilterParts,
	buildWatermarkDrawtextFilter,
	resolveFilmLookFilters,
} from "@/lib/render/video-factory-filters";
import {
	detectSpeechSegments,
	renderLocalClipsToMp4,
	resolveRenderOutputPath,
} from "@/lib/render/ffmpeg-renderer";

const execFileAsync = promisify(execFile);

describe("Phase 10 Video Production Factory (FilmCraft + LightCraft + EffectCraft)", () => {
	test("T10.1 builds smart framing blur-fill, crop, speed ramp, film stock looks, and safe watermark filters", () => {
		const blurFill = buildSmartFramingFilter({
			inputLabel: "0:v",
			outputLabel: "framed",
			width: 1080,
			height: 1920,
			fitMode: "blur-fill",
		});
		expect(blurFill).toContain("boxblur=25:3");
		expect(blurFill).toContain("overlay=(W-w)/2:(H-h)/2");

		const cropped = buildSmartFramingFilter({
			inputLabel: "0:v",
			outputLabel: "framed",
			width: 1080,
			height: 1920,
			fitMode: "crop",
		});
		expect(cropped).toContain("crop=1080:1920");

		const speedParts = buildSpeedFilterParts({ speed: 2.5 });
		expect(speedParts.videoFilter).toContain("setpts=");
		expect(speedParts.audioFilters).toEqual(["atempo=2.0", "atempo=1.25"]);

		const film = resolveFilmLookFilters({
			filmLook: "KodakPortra",
			vignette: true,
			filmGrain: true,
		});
		expect(film.join(",")).toContain("vignette=PI/4");
		expect(film.join(",")).toContain("noise=alls=7");

		const wm = buildWatermarkDrawtextFilter({
			text: "@duy.studio:2026",
			position: "top-right",
		});
		expect(wm).toContain("drawtext=");
		expect(wm).toContain("w-tw-36");
	});

	test("T10.2 generates Hormozi karaoke ASS word tags and roundtrips SRT captions", () => {
		const srtSample = [
			"1",
			"00:00:00,000 --> 00:00:01,800",
			"Video factory upgraded",
			"",
			"2",
			"00:00:01,800 --> 00:00:03,500",
			"Faster than ever",
		].join("\n");

		const cues = parseSrtToCues({ srtContent: srtSample });
		expect(cues.length).toBe(2);
		expect(cues[0].start).toBeCloseTo(0, 2);
		expect(cues[1].end).toBeCloseTo(3.5, 2);

		const formattedSrt = formatSrtFromCues({ cues });
		expect(formattedSrt).toContain("00:00:00,000 --> 00:00:01,800");

		const ass = buildAssSubtitles({
			cues,
			resolution: { width: 1080, height: 1920 },
			captionStyle: "HormoziYellow",
			captionMode: "karaoke",
		});
		expect(ass).toContain("{\\kf");
	});

	test("T10.3 detects silent vs speech segments accurately via FFmpeg silencedetect", async () => {
		const wavePath = join(tmpdir(), `opencut_sil_${Date.now()}.mp4`);
		try {
			// Build 4s clip: 1.5s tone -> 1.2s silence -> 1.3s tone
			await execFileAsync("ffmpeg", [
				"-y",
				"-f",
				"lavfi",
				"-i",
				"color=c=black:s=320x240:d=4",
				"-f",
				"lavfi",
				"-i",
				"sine=frequency=440:duration=1.5",
				"-f",
				"lavfi",
				"-i",
				"anullsrc=r=44100:cl=mono:d=1.2",
				"-f",
				"lavfi",
				"-i",
				"sine=frequency=523:duration=1.3",
				"-filter_complex",
				"[1:a][2:a][3:a]concat=n=3:v=0:a=1[aout]",
				"-map",
				"0:v",
				"-map",
				"[aout]",
				"-c:v",
				"libx264",
				"-c:a",
				"aac",
				wavePath,
			]);

			const segments = await detectSpeechSegments({
				filePath: wavePath,
				minSilenceDuration: 0.5,
				noiseThresholdDb: -35,
			});
			expect(segments.length).toBeGreaterThanOrEqual(2);
			expect(segments[0].start).toBeCloseTo(0, 1);
			expect(segments[0].end).toBeGreaterThan(1.0);
			expect(segments[0].end).toBeLessThan(2.0);
		} finally {
			if (existsSync(wavePath)) unlinkSync(wavePath);
		}
	}, 20_000);

	test("T10.4 renders multi-clip xfade transition + blur-fill + karaoke + KodakPortra + watermark MP4", async () => {
		const clipA = join(tmpdir(), `opencut_clipA_${Date.now()}.mp4`);
		const clipB = join(tmpdir(), `opencut_clipB_${Date.now()}.mp4`);
		const outName = `muse_factory_e2e_${Date.now()}.mp4`;
		const outPath = resolveRenderOutputPath({ filename: outName });

		try {
			await execFileAsync("ffmpeg", [
				"-y",
				"-f",
				"lavfi",
				"-i",
				"testsrc=duration=2.5:size=1280x720:rate=30",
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
				clipA,
			]);
			await execFileAsync("ffmpeg", [
				"-y",
				"-f",
				"lavfi",
				"-i",
				"smptebars=duration=2.5:size=1280x720:rate=30",
				"-f",
				"lavfi",
				"-i",
				"sine=frequency=587:duration=2.5",
				"-c:v",
				"libx264",
				"-pix_fmt",
				"yuv420p",
				"-c:a",
				"aac",
				"-shortest",
				clipB,
			]);

			const result = await renderLocalClipsToMp4({
				sourcePaths: [clipA, clipB],
				outputFilename: outName,
				ratio: "9:16",
				fitMode: "blur-fill",
				transitionType: "wipeleft",
				transitionDuration: 0.4,
				speed: 1.15,
				grade: {
					temperature: 15,
					exposure: 0,
					contrast: 105,
					saturation: 110,
				},
				filmLook: "KodakPortra",
				vignette: true,
				filmGrain: true,
				watermarkText: "@OpenCutPro",
				audioPreset: "broadcast",
				cues: [{ text: "Multi Clip Factory OK", start: 0, end: 2.5 }],
				captionStyle: "HormoziYellow",
				captionMode: "karaoke",
			});

			expect(result.success).toBe(true);
			expect(result.resolution).toEqual({ width: 1080, height: 1920 });
			expect(result.sizeBytes).toBeGreaterThan(20_000);
			expect(existsSync(result.outputPath)).toBe(true);
		} finally {
			if (existsSync(clipA)) unlinkSync(clipA);
			if (existsSync(clipB)) unlinkSync(clipB);
			if (existsSync(outPath)) unlinkSync(outPath);
		}
	}, 45_000);
});
