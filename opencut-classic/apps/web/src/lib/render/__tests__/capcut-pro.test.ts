import { describe, expect, test } from "bun:test";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { buildFfmpegColorFilters, isNeutralColorGrade } from "@/effects/color-grade-filter";
import { resolveColorPresetParams } from "@/lib/muse/project-store";
import {
	buildHookTitleDrawtextFilter,
	resolveCapCutSegmentEffectFilters,
	resolveSegmentZoomExpression,
} from "@/lib/render/capcut-effects";
import {
	getRenderedVideosDir,
	renderLocalClipsToMp4,
} from "@/lib/render/ffmpeg-renderer";
import { analyzeLocalVideo } from "@/lib/render/video-analyzer";
import { sanitizeXfadeType } from "@/lib/render/video-factory-filters";

const execFileAsync = promisify(execFile);

describe("Phase 13 CapCut Pro Video Understanding & Color-True NLE (v3.3.0-capcut)", () => {
	test("T13.1 defaults to neutral Original color grade (zero unrequested eq/colorbalance shifts)", () => {
		const defaultGrade = resolveColorPresetParams({});
		expect(isNeutralColorGrade(defaultGrade)).toBe(true);
		expect(buildFfmpegColorFilters({ grade: defaultGrade })).toEqual([]);

		const originalGrade = resolveColorPresetParams({ colorPreset: "Original" });
		expect(isNeutralColorGrade(originalGrade)).toBe(true);

		const naturalGrade = resolveColorPresetParams({
			colorPreset: "NaturalEnhance",
		});
		expect(isNeutralColorGrade(naturalGrade)).toBe(false);
		expect(naturalGrade.contrast).toBe(105);
	});

	test("T13.2 builds CapCut transition pack, segment visual effects, zoom motion, and hook title filters", () => {
		expect(sanitizeXfadeType({ transitionType: "fadewhite" })).toBe("fadewhite");
		expect(sanitizeXfadeType({ transitionType: "smoothright" })).toBe(
			"smoothright",
		);
		expect(sanitizeXfadeType({ transitionType: "circleopen" })).toBe(
			"circleopen",
		);

		const sharpen = resolveCapCutSegmentEffectFilters({
			effect: "sharpen-hd",
			durationSeconds: 3,
		});
		expect(sharpen.some((f) => f.includes("unsharp="))).toBe(true);

		const flash = resolveCapCutSegmentEffectFilters({
			effect: "flash-in",
			durationSeconds: 3,
		});
		expect(flash.some((f) => f.includes("eq=brightness="))).toBe(true);

		const punchZoom = resolveSegmentZoomExpression({
			zoom: "punch-in",
			durationSeconds: 2,
			width: 1080,
			height: 1920,
		});
		expect(punchZoom).toContain("eval=frame");
		expect(punchZoom).toContain("crop=1080:1920");

		const hook = buildHookTitleDrawtextFilter({
			hookTitle: {
				text: "TOP 3 KHOANH KHAC",
				start: 0,
				end: 2.5,
				style: "YellowImpact",
			},
		});
		expect(hook).toContain("drawtext=");
		expect(hook).toContain("between(t,0.00,2.50)");
	});

	test(
		"T13.3 + T13.4 analyzes source footage into Color Diagnostic + Storyboard JPG and renders Original-color multi-segment CapCut cut MP4",
		async () => {
			const dir = mkdtempSync(path.join(tmpdir(), "capcut_pro_t13_"));
			const srcPath = path.join(dir, "raw_sample.mp4");
			const outName = `capcut_t13_${Date.now()}.mp4`;
			const expectedOut = path.join(getRenderedVideosDir(), outName);
			let storyboardFile: string | undefined;

			try {
				// Generate 5s 720x1280 synthetic source clip with distinct visual colors + audio tone
				await execFileAsync(
					"ffmpeg",
					[
						"-y",
						"-f",
						"lavfi",
						"-i",
						"testsrc2=size=720x1280:rate=30:duration=5",
						"-f",
						"lavfi",
						"-i",
						"sine=frequency=440:duration=5",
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
						"-c:a",
						"aac",
						srcPath,
					],
					{ timeout: 30_000 },
				);

				const analysis = await analyzeLocalVideo({
					filePath: srcPath,
					sampleCount: 4,
					includeTranscript: false,
				});
				storyboardFile = analysis.storyboardPath;

				expect(analysis.metadata.width).toBe(720);
				expect(analysis.metadata.height).toBe(1280);
				expect(analysis.metadata.recommendedRatio).toBe("9:16");
				expect(analysis.metadata.durationSeconds).toBeCloseTo(5, 0);
				expect(analysis.colorDiagnostic.defaultColorPreset).toBe("Original");
				expect(typeof analysis.colorDiagnostic.avgLuma).toBe("number");
				expect(existsSync(analysis.storyboardPath)).toBe(true);
				expect(statSync(analysis.storyboardPath).size).toBeGreaterThan(2000);
				expect(analysis.storyboardAssetUrl).toMatch(
					/^\/api\/muse\/characters\/assets\/storyboard_.*\.jpg$/,
				);
				expect(analysis.timelineMap.length).toBeGreaterThanOrEqual(2);

				// Render two curated segments (0.0..1.5 and 3.0..4.5) skipping boring middle (1.5..3.0),
				// keeping Original ratio (720x1280) and Original color, plus sharpen-hd & fadewhite transition
				const renderResult = await renderLocalClipsToMp4({
					sourcePaths: [srcPath],
					outputFilename: outName,
					ratio: "original",
					fitMode: "contain",
					grade: resolveColorPresetParams({ colorPreset: "Original" }),
					transitionType: "fadewhite",
					transitionDuration: 0.25,
					segments: [
						{
							start: 0.0,
							end: 1.6,
							zoom: "slow-in",
							effect: "sharpen-hd",
							transition: "fadewhite",
							transitionDuration: 0.25,
						},
						{
							start: 3.0,
							end: 4.5,
							speed: 1.25,
							effect: "flash-in",
						},
					],
					hookTitle: { text: "HIGHLIGHT CUT", start: 0, end: 1.4 },
				});

				expect(renderResult.success).toBe(true);
				expect(renderResult.resolution).toEqual({ width: 720, height: 1280 });
				expect(renderResult.durationSeconds).toBeGreaterThan(2.0);
				expect(renderResult.durationSeconds).toBeLessThan(3.5);
				expect(existsSync(expectedOut)).toBe(true);
			} finally {
				rmSync(dir, { recursive: true, force: true });
				if (existsSync(expectedOut)) rmSync(expectedOut, { force: true });
				if (storyboardFile && existsSync(storyboardFile)) {
					rmSync(storyboardFile, { force: true });
				}
			}
		},
		{ timeout: 60_000 },
	);
});
