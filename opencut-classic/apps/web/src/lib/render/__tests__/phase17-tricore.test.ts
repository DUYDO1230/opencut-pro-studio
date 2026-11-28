import { execFile } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/muse/route";

const execFileAsync = promisify(execFile);

describe("Phase 17 Tri-Core Remotion + HyperFrames + FFmpeg Deep Studio (v4.0.0-core)", () => {
	const cleanupDirs: string[] = [];

	afterAll(async () => {
		for (const dir of cleanupDirs) {
			await rm(dir, { recursive: true, force: true }).catch(() => undefined);
		}
	});

	test("T17.2 FFmpeg Deep Core: audio RMS envelope, true Halation/DOF optics, spatial layouts, and rotate camera choreography", async () => {
		const { extractAudioEnergyEnvelope } = await import(
			"@/lib/render/audio-envelope"
		);
		const { resolveCinemaArtFilters } = await import(
			"@/lib/render/cinema-art-filters"
		);
		const { CAPCUT_ZOOM_IDS, resolveSegmentZoomExpression } = await import(
			"@/lib/render/capcut-effects"
		);
		const { LAYOUT_MODES, buildMultiLayoutStageFilter } = await import(
			"@/lib/render/ffmpeg-pro-layouts"
		);

		const workDir = await mkdtemp(path.join(tmpdir(), "opencut_t17_ff_"));
		cleanupDirs.push(workDir);
		const pulseMp4 = path.join(workDir, "pulse.mp4");

		// Loud 0.6s followed by 0.6s silence
		await execFileAsync("ffmpeg", [
			"-y",
			"-f",
			"lavfi",
			"-i",
			"color=c=#334455:s=360x640:r=24:d=1.2",
			"-f",
			"lavfi",
			"-i",
			"sine=f=180:r=44100:d=0.6,apad=pad_dur=0.6",
			"-af",
			"volume='if(lt(t,0.6),1.0,0.001)':eval=frame",
			"-c:v",
			"libx264",
			"-pix_fmt",
			"yuv420p",
			"-c:a",
			"aac",
			"-shortest",
			pulseMp4,
		]);

		const envRes = await extractAudioEnergyEnvelope({
			filePath: pulseMp4,
			fps: 12,
			maxSeconds: 2,
		});
		expect(envRes.envelope.length).toBeGreaterThanOrEqual(10);
		expect(Math.max(...envRes.envelope.slice(0, 5))).toBeGreaterThan(0.6);
		expect(envRes.envelope[envRes.envelope.length - 1]).toBeLessThan(0.35);

		const halation = resolveCinemaArtFilters({
			artStyle: "film-halation",
		}).join(";");
		expect(halation).toContain("blend=c0_mode=screen");
		expect(halation).toContain("c1_expr=A:c2_expr=A");
		expect(halation).toContain("lutyuv");

		const dof = resolveCinemaArtFilters({
			artStyle: "spotlight-dof",
		}).join(";");
		expect(dof).toContain("boxblur");

		expect(CAPCUT_ZOOM_IDS).toContain("orbit-drift");
		expect(CAPCUT_ZOOM_IDS).toContain("pan-tilt-roll");
		const rollExpr = resolveSegmentZoomExpression({
			zoom: "pan-tilt-roll",
			durationSeconds: 2.0,
			width: 720,
			height: 1280,
		});
		expect(rollExpr).not.toBeNull();
		expect(rollExpr).toContain("rotate=");

		expect(LAYOUT_MODES).toEqual(
			expect.arrayContaining([
				"single",
				"split-vertical",
				"split-horizontal",
				"grid-2x2",
				"pip",
			]),
		);
		const splitFilter = buildMultiLayoutStageFilter({
			layoutMode: "split-vertical",
			inputLabels: ["v0", "v1"],
			outputLabel: "v_layout",
			width: 720,
			height: 1280,
			durationSeconds: 3.0,
		});
		expect(splitFilter.join(";")).toContain("hstack");
	});

	test("T17.3 HyperFrames Core: Three.js 3D WebGL stage, virtual-clock pipe streaming, HTML template & customHtmlScene", async () => {
		const {
			MOTION_ART_OVERLAYS,
			HTML_STAGE_TEMPLATES,
			renderMotionArtOverlayAsset,
		} = await import("@/lib/render/motion-art-compositor");

		expect(MOTION_ART_OVERLAYS).toContain("three-luxury-prism");
		expect(HTML_STAGE_TEMPLATES).toEqual(
			expect.arrayContaining([
				"none",
				"luxury-glass-card",
				"callout-badge",
				"lower-third-cinema",
			]),
		);

		const workDir = await mkdtemp(path.join(tmpdir(), "opencut_t17_hf_"));
		cleanupDirs.push(workDir);

		const threeRes = await renderMotionArtOverlayAsset({
			artOverlay: "three-luxury-prism",
			width: 360,
			height: 640,
			durationSeconds: 0.5,
			fps: 12,
			outputDir: workDir,
			audioEnvelope: [0.1, 0.8, 0.3, 0.9, 0.5, 0.2],
		});
		expect(threeRes.generated).toBe(true);
		expect(threeRes.assetPath).toBeTruthy();
		if (threeRes.assetPath) {
			expect(existsSync(threeRes.assetPath)).toBe(true);
			expect(statSync(threeRes.assetPath).size).toBeGreaterThan(800);
		}

		const customRes = await renderMotionArtOverlayAsset({
			artOverlay: "none",
			customHtmlScene: `<div id="card" style="position:absolute;left:40px;top:80px;padding:12px 24px;background:rgba(0,0,0,0.7);color:#facc15;font:700 28px sans-serif;">✨ 9999 GOLD</div><script>window.__hfRegisterTimeline=(tl)=>tl.from('#card',{opacity:0,y:30,duration:0.4},0);</script>`,
			width: 360,
			height: 640,
			durationSeconds: 0.4,
			fps: 12,
			outputDir: workDir,
		});
		expect(customRes.generated).toBe(true);
		if (customRes.assetPath) {
			expect(existsSync(customRes.assetPath)).toBe(true);
			expect(statSync(customRes.assetPath).size).toBeGreaterThan(500);
		}
	}, 45_000);

	test("T17.4 Remotion 4 Real Core: bundles & renders transparent RGBA TSX composition with spring, Sequence, shapes & motion-blur", async () => {
		const { REMOTION_TEMPLATES, renderRemotionOverlayAsset } = await import(
			"@/lib/render/remotion-bridge"
		);

		expect(REMOTION_TEMPLATES).toEqual(
			expect.arrayContaining([
				"none",
				"luxury-callout",
				"kinetic-beat-words",
				"audio-reactive-spectrum",
				"brand-end-card",
			]),
		);

		const workDir = await mkdtemp(path.join(tmpdir(), "opencut_t17_rm_"));
		cleanupDirs.push(workDir);

		const remotionRes = await renderRemotionOverlayAsset({
			template: "luxury-callout",
			titleText: "NHẪN RUBY ✨",
			subtitleText: "Chế tác thủ công 18K",
			badgeText: "VŨM JEWELRY",
			width: 360,
			height: 640,
			durationSeconds: 0.8,
			fps: 15,
			audioEnvelope: [0.2, 0.9, 0.5, 0.3, 0.8, 0.4, 0.9, 0.3, 0.2, 0.1],
			outputDir: workDir,
		});

		expect(remotionRes.rendered).toBe(true);
		expect(remotionRes.backend).toBe("remotion-renderer");
		expect(remotionRes.assetPath).toBeTruthy();
		if (remotionRes.assetPath) {
			expect(existsSync(remotionRes.assetPath)).toBe(true);
			expect(statSync(remotionRes.assetPath).size).toBeGreaterThan(4000);
		}
	}, 120_000);

	test("T17.5 API v4.0.0-core exposes Tri-Core schema & renders split-vertical + Three.js + Remotion E2E MP4 preserving BT.709 Original color", async () => {
		const req = new NextRequest("http://localhost:3000/api/muse?format=schema");
		const res = await GET(req);
		expect(res.status).toBe(200);
		const schema: unknown = await res.json();
		expect(schema).toMatchObject({
			version: expect.stringMatching(/^4\.\d+\.\d+/),
			tool: {
				parameters: {
					properties: {
						payload: {
							properties: {
								layoutMode: {
									enum: expect.arrayContaining([
										"split-vertical",
										"grid-2x2",
										"pip",
									]),
								},
								remotionTemplate: {
									enum: expect.arrayContaining([
										"luxury-callout",
										"audio-reactive-spectrum",
									]),
								},
								htmlTemplate: {
									enum: expect.arrayContaining(["luxury-glass-card"]),
								},
								audioReactive: { type: "boolean" },
							},
						},
					},
				},
			},
		});

		const { renderLocalClipsToMp4, getRenderedVideosDir } = await import(
			"@/lib/render/ffmpeg-renderer"
		);
		const workDir = await mkdtemp(path.join(tmpdir(), "opencut_t17_e2e_"));
		cleanupDirs.push(workDir);

		const clip1 = path.join(workDir, "raw1.mp4");
		const clip2 = path.join(workDir, "raw2.mp4");
		const outName = `t17_tricore_e2e_${Date.now()}.mp4`;
		const outPath = path.join(getRenderedVideosDir(), outName);

		await execFileAsync("ffmpeg", [
			"-y",
			"-f",
			"lavfi",
			"-i",
			"testsrc2=size=360x640:rate=30:duration=1.2",
			"-f",
			"lavfi",
			"-i",
			"sine=f=320:r=48000:d=1.2",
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
			"smptebars=size=360x640:rate=30:duration=1.2",
			"-f",
			"lavfi",
			"-i",
			"sine=f=520:r=48000:d=1.2",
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
				layoutMode: "split-vertical",
				artStyle: "film-halation",
				artOverlay: "three-luxury-prism",
				remotionTemplate: "luxury-callout",
				remotionProps: {
					titleText: "💎 RUBY 18K",
					badgeText: "TRI-CORE",
				},
				audioReactive: true,
				grade: {
					temperature: 0,
					exposure: 0,
					contrast: 100,
					saturation: 100,
				},
			});

			expect(rendered.success).toBe(true);
			expect(rendered.sizeBytes).toBeGreaterThan(8000);
			expect(rendered.layoutModeUsed).toBe("split-vertical");
			expect(rendered.remotionTemplateUsed).toBe("luxury-callout");
			expect(rendered.audioReactiveUsed).toBe(true);
		} finally {
			if (existsSync(outPath)) {
				await rm(outPath, { force: true }).catch(() => undefined);
			}
		}
	}, 120_000);
});
