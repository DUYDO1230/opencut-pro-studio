import { describe, expect, test } from "bun:test";
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
	buildMuseSerializedProject,
	resolveColorPresetParams,
} from "@/lib/muse/project-store";
import {
	classifyDriveFolderVideos,
	extractGoogleDriveFolderId,
	parseGoogleDriveFolderHtml,
} from "@/lib/render/drive-folder";
import {
	getRenderedVideosDir,
	probeVideoStreamInfo,
	renderLocalClipsToMp4,
} from "@/lib/render/ffmpeg-renderer";

const execFileAsync = promisify(execFile);

describe("Phase 14 Drive Folder Raw-vs-Sample Classifier & Multi-Clip CapCut Trim/Color-True Pipeline", () => {
	test("T14.1 parses Google Drive folder HTML and separates vibrant raw clips from washed-out sample montages", () => {
		const folderId = extractGoogleDriveFolderId({
			url: "https://drive.google.com/drive/folders/1PcGvJEac6DfCutPHzxM2KxLWkHDnZ-CB?usp=drive_link",
		});
		expect(folderId).toBe("1PcGvJEac6DfCutPHzxM2KxLWkHDnZ-CB");

		const sampleHtml = `
			<div data-id="1gZELKRwhvFvGhAqM-iNXFcBCIWh6xrt-" data-tooltip="1794679364446_sample.mp4 Video"></div>
			<div data-id="1zz3TPORMuILPA02EzZsEXPl4jvUzhXYl" data-tooltip="1794679364453_thumb.jpg Image"></div>
			<div data-id="1u7fVUMoD9ksr99HzTjxtAJ-6HUO-pco7" data-tooltip="1794679364477_raw1.mp4 Video"></div>
			<div data-id="124EsvM4gl7q6rNlXe93ql77vs7gd1uXk" data-tooltip="1794679364495_raw3.mp4 Video"></div>
		`;
		const parsed = parseGoogleDriveFolderHtml({ html: sampleHtml });
		expect(parsed.videos.length).toBe(3);
		expect(parsed.images.length).toBe(1);
		expect(parsed.videos[1]?.downloadUrl).toBe(
			"https://drive.google.com/uc?id=1u7fVUMoD9ksr99HzTjxtAJ-6HUO-pco7&export=download",
		);

		const classified = classifyDriveFolderVideos({
			clips: [
				{
					fileId: "sample",
					name: "446_sample.mp4",
					downloadUrl: "https://example.com/sample.mp4",
					durationSeconds: 24.55,
					width: 720,
					height: 1280,
					fps: 30,
					hasAudio: true,
					avgLuma: 105,
					avgSaturation: 6.3,
					sceneChangeCount: 8,
				},
				{
					fileId: "raw1",
					name: "477_raw1.mp4",
					downloadUrl: "https://example.com/raw1.mp4",
					durationSeconds: 2.67,
					width: 720,
					height: 1280,
					fps: 30,
					hasAudio: true,
					avgLuma: 96,
					avgSaturation: 16.2,
					sceneChangeCount: 0,
				},
				{
					fileId: "raw2",
					name: "486_raw2.mp4",
					downloadUrl: "https://example.com/raw2.mp4",
					durationSeconds: 2.3,
					width: 720,
					height: 1280,
					fps: 30,
					hasAudio: true,
					avgLuma: 108,
					avgSaturation: 11.8,
					sceneChangeCount: 0,
				},
				{
					fileId: "raw3",
					name: "495_raw3.mp4",
					downloadUrl: "https://example.com/raw3.mp4",
					durationSeconds: 4.77,
					width: 720,
					height: 1280,
					fps: 30,
					hasAudio: true,
					avgLuma: 110,
					avgSaturation: 9.8,
					sceneChangeCount: 0,
				},
			],
		});

		expect(classified.possibleSampleMontages.map((c) => c.fileId)).toEqual(["sample"]);
		expect(classified.rawClips.map((c) => c.fileId)).toEqual(["raw1", "raw2", "raw3"]);
	});

	test("T14.2 computes trimmed multi-clip duration and original sourceDimensions in project store", () => {
		const built = buildMuseSerializedProject({
			action: "create_auto_edit",
			sourceDimensions: { width: 720, height: 1280 },
			payload: {
				targetRatio: "original",
				colorPreset: "Original",
				clips: [
					{
						videoUrl: "https://example.com/r1.mp4",
						start: 0.2,
						end: 2.2,
						speed: 1,
						zoom: "slow-in",
						effect: "sharpen-hd",
						transition: "cut",
					},
					{
						videoUrl: "https://example.com/r2.mp4",
						start: 1.0,
						end: 4.0,
						speed: 1.5,
						effect: "flash-in",
						transition: "fadewhite",
					},
				],
				video: {
					title: "Multi-clip Trimmed Test",
					videoUrl: "https://example.com/r1.mp4",
				},
			},
		});

		expect(built.timelineSummary.resolution).toEqual({ width: 720, height: 1280 });
		expect(built.timelineSummary.clipsCount).toBe(2);
		expect(built.timelineSummary.totalDurationSeconds).toBeCloseTo(4.0, 2);
		expect(built.project.settings.canvasSize).toEqual({ width: 720, height: 1280 });
	});

	test(
		"T14.3 renders trimmed multi-clip CapCut sequence preserving BT.709 color & original 720x1280 dimensions",
		async () => {
			const dir = mkdtempSync(path.join(tmpdir(), "capcut_multiclip_t14_"));
			const clipA = path.join(dir, "clipA.mp4");
			const clipB = path.join(dir, "clipB.mp4");
			const outName = `capcut_t14_${Date.now()}.mp4`;
			const expectedOut = path.join(getRenderedVideosDir(), outName);

			try {
				await execFileAsync(
					"ffmpeg",
					[
						"-y",
						"-f",
						"lavfi",
						"-i",
						"color=c=#b83b28:s=720x1280:r=30:d=2.5",
						"-f",
						"lavfi",
						"-i",
						"sine=frequency=440:duration=2.5",
						"-c:v",
						"libx264",
						"-preset",
						"ultrafast",
						"-pix_fmt",
						"yuv420p",
						"-colorspace",
						"bt709",
						"-color_trc",
						"bt709",
						"-color_primaries",
						"bt709",
						"-color_range",
						"tv",
						"-c:a",
						"aac",
						clipA,
					],
					{ timeout: 30_000 },
				);

				await execFileAsync(
					"ffmpeg",
					[
						"-y",
						"-f",
						"lavfi",
						"-i",
						"color=c=#1d6fb8:s=720x1280:r=30:d=2.5",
						"-f",
						"lavfi",
						"-i",
						"sine=frequency=550:duration=2.5",
						"-c:v",
						"libx264",
						"-preset",
						"ultrafast",
						"-pix_fmt",
						"yuv420p",
						"-colorspace",
						"bt709",
						"-color_trc",
						"bt709",
						"-color_primaries",
						"bt709",
						"-color_range",
						"tv",
						"-c:a",
						"aac",
						clipB,
					],
					{ timeout: 30_000 },
				);

				const result = await renderLocalClipsToMp4({
					sourcePaths: [clipA, clipB],
					outputFilename: outName,
					ratio: "original",
					fitMode: "contain",
					grade: resolveColorPresetParams({ colorPreset: "Original" }),
					clipSpecs: [
						{
							start: 0.3,
							end: 1.5,
							zoom: "slow-in",
							effect: "sharpen-hd",
							transition: "fadewhite",
							transitionDuration: 0.2,
						},
						{
							start: 0.5,
							end: 1.7,
							effect: "flash-in",
						},
					],
				});

				expect(result.success).toBe(true);
				expect(result.resolution).toEqual({ width: 720, height: 1280 });
				expect(result.durationSeconds).toBeGreaterThan(1.9);
				expect(result.durationSeconds).toBeLessThan(2.5);
				expect(existsSync(expectedOut)).toBe(true);

				const probed = await probeVideoStreamInfo({ filePath: expectedOut });
				expect(probed.colorSpace).toBe("bt709");
				expect(probed.colorRange).toBe("tv");
				expect(probed.width).toBe(720);
				expect(probed.height).toBe(1280);
			} finally {
				rmSync(dir, { recursive: true, force: true });
				if (existsSync(expectedOut)) rmSync(expectedOut, { force: true });
			}
		},
		{ timeout: 60_000 },
	);
});
