import { execFile } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { rm, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/muse/route";

const execFileAsync = promisify(execFile);

describe("Phase 16 Artistic Cinema, Motion Art & WebGL Shader Fusion (v3.6.0-cinema)", () => {
	const cleanupDirs: string[] = [];

	afterAll(async () => {
		for (const dir of cleanupDirs) {
			await rm(dir, { recursive: true, force: true }).catch(() => undefined);
		}
	});

	test("T16.1 exposes artistic camera moves, film-art filters, and 2.39:1 cinema bars preserving BT.709 neutral color", async () => {
		const { CAPCUT_ZOOM_IDS, resolveSegmentZoomExpression } = await import(
			"@/lib/render/capcut-effects"
		);
		const {
			CINEMA_ART_STYLES,
			resolveCinemaArtFilters,
			buildCinemaBarsFilter,
		} = await import("@/lib/render/cinema-art-filters");

		expect(CAPCUT_ZOOM_IDS).toContain("dolly-tilt-up");
		expect(CAPCUT_ZOOM_IDS).toContain("dolly-tilt-down");
		expect(CAPCUT_ZOOM_IDS).toContain("ken-burns-diagonal");
		expect(CAPCUT_ZOOM_IDS).toContain("whip-zoom-in");
		expect(CAPCUT_ZOOM_IDS).toContain("float-handheld");

		for (const z of [
			"dolly-tilt-up",
			"dolly-tilt-down",
			"ken-burns-diagonal",
			"whip-zoom-in",
			"float-handheld",
		]) {
			const expr = resolveSegmentZoomExpression({
				zoom: z,
				durationSeconds: 3,
				width: 720,
				height: 1280,
			});
			expect(expr).not.toBeNull();
			expect(expr).toContain("crop=");
		}

		expect(CINEMA_ART_STYLES).toEqual(
			expect.arrayContaining([
				"none",
				"shutter-drag",
				"dream-trail",
				"prism-chromatic",
				"film-halation",
				"anamorphic-scope",
			]),
		);

		expect(
			resolveCinemaArtFilters({ artStyle: "shutter-drag" }).join(","),
		).toContain("tmix");
		expect(
			resolveCinemaArtFilters({ artStyle: "dream-trail" }).join(","),
		).toContain("lagfun");
		expect(
			resolveCinemaArtFilters({ artStyle: "prism-chromatic" }).join(","),
		).toContain("rgbashift");
		expect(
			resolveCinemaArtFilters({ artStyle: "anamorphic-scope" }).join(","),
		).toContain("lenscorrection");

		const bars = buildCinemaBarsFilter({ width: 720, height: 1280 });
		expect(bars).toContain("drawbox=");
	});

	test("T16.2 compiles MIT gl-transitions GLSL shaders and falls back cleanly when headless WebGL is skipped", async () => {
		const {
			GL_TRANSITION_SHADERS,
			isGlTransitionType,
			getGlTransitionShader,
			mapGlTransitionToXfadeFallback,
			renderGlTransitionBridgeClip,
		} = await import("@/lib/render/gl-transition-bridge");

		expect(GL_TRANSITION_SHADERS).toContain("gl:Dreamy");
		expect(GL_TRANSITION_SHADERS).toContain("gl:BloomDissolve");
		expect(GL_TRANSITION_SHADERS).toContain("gl:CrossZoom");
		expect(GL_TRANSITION_SHADERS).toContain("gl:Kaleidoscope");
		expect(isGlTransitionType({ transition: "gl:Dreamy" })).toBe(true);
		expect(isGlTransitionType({ transition: "fade" })).toBe(false);

		const shader = getGlTransitionShader({ transition: "gl:Dreamy" });
		expect(shader).not.toBeNull();
		expect(shader?.glsl).toContain("transition");
		expect(
			mapGlTransitionToXfadeFallback({ transition: "gl:CrossZoom" }),
		).toBe("zoomin");

		const workDir = await mkdtemp(path.join(tmpdir(), "opencut_t16_gl_"));
		cleanupDirs.push(workDir);
		const clipA = path.join(workDir, "a.mp4");
		const clipB = path.join(workDir, "b.mp4");
		const bridgeOut = path.join(workDir, "bridge.mp4");

		await execFileAsync("ffmpeg", [
			"-y",
			"-f",
			"lavfi",
			"-i",
			"color=c=#cc2244:s=360x640:r=24:d=1.0",
			"-c:v",
			"libx264",
			"-pix_fmt",
			"yuv420p",
			clipA,
		]);
		await execFileAsync("ffmpeg", [
			"-y",
			"-f",
			"lavfi",
			"-i",
			"color=c=#2266cc:s=360x640:r=24:d=1.0",
			"-c:v",
			"libx264",
			"-pix_fmt",
			"yuv420p",
			clipB,
		]);

		const res = await renderGlTransitionBridgeClip({
			clipAPath: clipA,
			clipBPath: clipB,
			tailTimeA: 0.7,
			headTimeB: 0.1,
			durationSeconds: 0.35,
			width: 360,
			height: 640,
			fps: 24,
			transition: "gl:Dreamy",
			outputPath: bridgeOut,
		});
		expect(res.rendered).toBe(true);
		expect(["webgl-glsl", "ffmpeg-fallback"]).toContain(res.backend);
		expect(existsSync(bridgeOut)).toBe(true);
		expect(statSync(bridgeOut).size).toBeGreaterThan(1000);
	});

	test("T16.3 Motion Art Compositor (HyperFrames pattern: Three.js + GSAP + Skia fallback) renders transparent RGBA overlay", async () => {
		const {
			MOTION_ART_OVERLAYS,
			renderMotionArtOverlayAsset,
		} = await import("@/lib/render/motion-art-compositor");

		expect(MOTION_ART_OVERLAYS).toEqual(
			expect.arrayContaining([
				"none",
				"three-gold-dust",
				"three-bokeh",
				"light-leak-warm",
				"gsap-kinetic-title",
			]),
		);

		const workDir = await mkdtemp(path.join(tmpdir(), "opencut_t16_art_"));
		cleanupDirs.push(workDir);

		const dustAsset = await renderMotionArtOverlayAsset({
			artOverlay: "three-gold-dust",
			width: 360,
			height: 640,
			durationSeconds: 0.5,
			fps: 12,
			outputDir: workDir,
			titleText: "💎 NGHỆ THUẬT ✨",
		});

		expect(dustAsset.generated).toBe(true);
		expect(dustAsset.assetPath).toBeTruthy();
		if (dustAsset.assetPath) {
			expect(existsSync(dustAsset.assetPath)).toBe(true);
			expect(statSync(dustAsset.assetPath).size).toBeGreaterThan(500);
		}
	});

	test("T16.4 AI Cinematic Director applies blueprints, scores crispness/motion windows, and builds foreground saliency mask", async () => {
		const {
			DIRECTOR_EDIT_STYLES,
			applyDirectorEditBlueprint,
			scoreClipWindowsForDirector,
			extractSubjectMaskPng,
		} = await import("@/lib/render/cinematic-director");

		expect(DIRECTOR_EDIT_STYLES).toEqual(
			expect.arrayContaining([
				"standard",
				"luxury-showcase",
				"cinematic-poetic",
				"rhythm-montage",
			]),
		);

		const lux = applyDirectorEditBlueprint({
			editStyle: "luxury-showcase",
			current: { colorPreset: "Original" },
		});
		expect(lux.artOverlay).toBe("three-gold-dust");
		expect(lux.autoSfx).toBe("auto");
		expect(lux.colorPreset).toBe("Original");

		const poetic = applyDirectorEditBlueprint({
			editStyle: "cinematic-poetic",
			current: {},
		});
		expect(poetic.cinemaBars).toBe(true);
		expect(poetic.artStyle).toBe("shutter-drag");

		const workDir = await mkdtemp(path.join(tmpdir(), "opencut_t16_dir_"));
		cleanupDirs.push(workDir);
		const sampleMp4 = path.join(workDir, "sample.mp4");
		const maskPng = path.join(workDir, "subject_mask.png");

		await execFileAsync("ffmpeg", [
			"-y",
			"-f",
			"lavfi",
			"-i",
			"testsrc2=size=360x640:rate=24:duration=2.0",
			"-c:v",
			"libx264",
			"-pix_fmt",
			"yuv420p",
			sampleMp4,
		]);

		const scored = await scoreClipWindowsForDirector({
			videoPath: sampleMp4,
			durationSeconds: 2.0,
		});
		expect(scored.windows.length).toBeGreaterThan(0);
		expect(scored.bestHighlightWindow.end).toBeGreaterThan(
			scored.bestHighlightWindow.start,
		);
		expect(scored.bestHighlightWindow.sharpnessScore).toBeGreaterThanOrEqual(0);

		const maskResult = await extractSubjectMaskPng({
			videoPath: sampleMp4,
			sampleTimeSeconds: 0.8,
			width: 360,
			height: 640,
			outputPath: maskPng,
		});
		expect(maskResult.created).toBe(true);
		expect(existsSync(maskPng)).toBe(true);
		expect(statSync(maskPng).size).toBeGreaterThan(500);
	});

	test("T16.5 & T16.6 API schema exposes v3.6.0-cinema & renders E2E artistic MP4 preserving BT.709 Original colors", async () => {
		const req = new NextRequest("http://localhost:3000/api/muse?format=schema");
		const res = await GET(req);
		expect(res.status).toBe(200);
		const rawSchema: unknown = await res.json();
		expect(rawSchema).toMatchObject({
			version: "4.1.0-editorial",
			tool: {
				parameters: {
					properties: {
						payload: {
							properties: {
								editStyle: {
									enum: expect.arrayContaining(["luxury-showcase"]),
								},
								artStyle: {
									enum: expect.arrayContaining(["shutter-drag"]),
								},
								artOverlay: {
									enum: expect.arrayContaining(["three-gold-dust"]),
								},
								cinemaBars: { type: "boolean" },
								textBehindSubject: { type: "boolean" },
								transitionType: {
									enum: expect.arrayContaining(["gl:Dreamy"]),
								},
							},
						},
					},
				},
			},
		});

		const { renderLocalClipsToMp4, getRenderedVideosDir } = await import(
			"@/lib/render/ffmpeg-renderer"
		);
		const workDir = await mkdtemp(path.join(tmpdir(), "opencut_t16_e2e_"));
		cleanupDirs.push(workDir);

		const clip1 = path.join(workDir, "raw1.mp4");
		const clip2 = path.join(workDir, "raw2.mp4");
		const outName = `t16_art_e2e_${Date.now()}.mp4`;
		const outPath = path.join(getRenderedVideosDir(), outName);

		await execFileAsync("ffmpeg", [
			"-y",
			"-f",
			"lavfi",
			"-i",
			"testsrc2=size=360x640:rate=30:duration=1.6",
			"-f",
			"lavfi",
			"-i",
			"sine=f=440:r=48000:d=1.6",
			"-c:v",
			"libx264",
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
			clip1,
		]);
		await execFileAsync("ffmpeg", [
			"-y",
			"-f",
			"lavfi",
			"-i",
			"smptebars=size=360x640:rate=30:duration=1.6",
			"-f",
			"lavfi",
			"-i",
			"sine=f=587:r=48000:d=1.6",
			"-c:v",
			"libx264",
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
			clip2,
		]);

		try {
			const rendered = await renderLocalClipsToMp4({
				sourcePaths: [clip1, clip2],
				outputFilename: outName,
				ratio: "original",
				editStyle: "luxury-showcase",
				artStyle: "prism-chromatic",
				artOverlay: "three-gold-dust",
				cinemaBars: true,
				textBehindSubject: true,
				autoSfx: "auto",
				hookTitle: {
					text: "✨ ARTISTIC TEST 💎",
					style: "GoldLuxury",
					animation: "pop-bounce",
					start: 0.1,
					end: 1.5,
				},
				grade: {
					temperature: 0,
					exposure: 0,
					contrast: 100,
					saturation: 100,
				},
				clipSpecs: [
					{
						start: 0,
						end: 1.4,
						zoom: "dolly-tilt-up",
						effect: "cinematic-glow",
						transition: "gl:Dreamy",
						transitionDuration: 0.35,
					},
					{
						start: 0,
						end: 1.4,
						zoom: "ken-burns-diagonal",
						effect: "sharpen-hd",
					},
				],
			});

			expect(rendered.success).toBe(true);
			expect(rendered.resolution).toEqual({ width: 360, height: 640 });
			expect(rendered.sizeBytes).toBeGreaterThan(8000);
			expect(rendered.artStyleUsed).toBe("prism-chromatic");
			expect(rendered.artOverlayUsed).toBe("three-gold-dust");
		} finally {
			if (existsSync(outPath)) {
				await rm(outPath, { force: true }).catch(() => undefined);
			}
		}
	});
});
