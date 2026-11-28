import { describe, expect, test } from "bun:test";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { NextRequest } from "next/server";

const execFileAsync = promisify(execFile);

describe("Phase 15 CapCut Pro Viral Parity & OSS Core Fusion (v3.5.0-capcut)", () => {
	test("T15.1 exposes unified effect & zoom registries across schema and runtime (including legacy aliases)", async () => {
		const {
			CAPCUT_EFFECT_IDS,
			CAPCUT_ZOOM_IDS,
			resolveCapCutSegmentEffectFilters,
		} = await import("@/lib/render/capcut-effects");
		const { GET } = await import("@/app/api/muse/route");

		expect(CAPCUT_EFFECT_IDS).toContain("cinematic-glow");
		expect(CAPCUT_EFFECT_IDS).toContain("shake-beat");
		expect(CAPCUT_EFFECT_IDS).toContain("glitch-rgb");
		expect(CAPCUT_ZOOM_IDS).toContain("pan-left");
		expect(CAPCUT_ZOOM_IDS).toContain("pan-right");

		expect(
			resolveCapCutSegmentEffectFilters({ effect: "shake-impact", durationSeconds: 2 })
				.length,
		).toBeGreaterThan(0);
		expect(
			resolveCapCutSegmentEffectFilters({ effect: "film-warm", durationSeconds: 2 })
				.length,
		).toBeGreaterThan(0);
		expect(
			resolveCapCutSegmentEffectFilters({ effect: "slow-zoom-glow", durationSeconds: 2 })
				.length,
		).toBeGreaterThan(0);

		const req = new NextRequest("http://localhost:3000/api/muse?format=schema");
		const res = await GET(req);
		expect(res.status).toBe(200);
		const rawSchema: unknown = await res.json();
		expect(rawSchema).toMatchObject({
			version: "4.1.0-editorial",
			tool: {
				parameters: {
					properties: {
						action: {
							enum: expect.arrayContaining(["analyze_audio_beats"]),
						},
						payload: {
							properties: {
								fitMode: {
									enum: expect.arrayContaining(["auto-reframe"]),
								},
								autoSfx: {
									enum: expect.arrayContaining(["whoosh"]),
								},
								beatSync: { type: "boolean" },
								speedCurve: {
									enum: expect.arrayContaining(["montage"]),
								},
								clips: {
									items: {
										properties: {
											effect: { enum: [...CAPCUT_EFFECT_IDS] },
											zoom: { enum: [...CAPCUT_ZOOM_IDS] },
										},
									},
								},
							},
						},
					},
				},
			},
		});
	});

	test("T15.2 Beat Sync (@audio/beat MIT) detects 120 BPM impulses cleanly and snaps clip boundaries to beats", async () => {
		const { analyzeAudioBeatsFromPcm, snapTimelineDurationsToBeats } = await import(
			"@/lib/render/beat-sync"
		);

		const sampleRate = 44_100;
		const durationSeconds = 6;
		const samples = new Float32Array(sampleRate * durationSeconds);
		// Inject crisp 120 BPM percussive kick envelopes (every 0.500s)
		for (let beatIdx = 0; beatIdx < 12; beatIdx++) {
			const center = Math.round(beatIdx * 0.5 * sampleRate);
			for (let k = 0; k < 1400 && center + k < samples.length; k++) {
				const env = Math.exp(-k / 240);
				samples[center + k] = env * Math.sin(2 * Math.PI * 110 * (k / sampleRate));
			}
		}

		const analysis = analyzeAudioBeatsFromPcm({ samples, sampleRate });
		expect(analysis.bpm).toBeGreaterThanOrEqual(112);
		expect(analysis.bpm).toBeLessThanOrEqual(128);
		expect(analysis.beatTimestamps.length).toBeGreaterThanOrEqual(6);

		const snapped = snapTimelineDurationsToBeats({
			clipDurations: [1.82, 1.43, 2.15],
			beats: [0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 5.5, 6.0],
			maxDurations: [3.0, 2.0, 3.0],
		});
		expect(snapped.length).toBe(3);
		// 1.82 snaps near 2.0, cumulative grid stays aligned with beat timestamps
		expect(Math.abs(snapped[0] - 2.0)).toBeLessThan(0.15);
		expect(Math.abs(snapped[0] + snapped[1] - 3.5)).toBeLessThan(0.15);
	});

	test("T15.3 Procedural Stereo SFX Engine generates valid stereo WAV headers and maps transition offsets cleanly", async () => {
		const {
			synthesizeSfxWavBuffer,
			ensureSfxWavFile,
			computeTransitionSfxEvents,
		} = await import("@/lib/render/sfx-engine");

		const whooshWav = synthesizeSfxWavBuffer({ type: "whoosh" });
		expect(whooshWav.subarray(0, 4).toString("ascii")).toBe("RIFF");
		expect(whooshWav.subarray(8, 12).toString("ascii")).toBe("WAVE");
		expect(whooshWav.readUInt16LE(22)).toBe(2); // Stereo
		expect(whooshWav.readUInt32LE(24)).toBe(48_000); // 48kHz

		const wavPath = await ensureSfxWavFile({ type: "pop" });
		expect(existsSync(wavPath)).toBe(true);
		expect(statSync(wavPath).size).toBeGreaterThan(8000);

		const events = computeTransitionSfxEvents({
			transitionOffsets: [
				{ offsetSeconds: 1.8, transitionType: "smoothleft" },
				{ offsetSeconds: 3.6, transitionType: "fadewhite" },
				{ offsetSeconds: 5.2, transitionType: "cut" },
			],
			autoSfx: "auto",
			sfxVolume: 0.65,
		});
		expect(events.map((e) => e.type)).toEqual(["whoosh", "flash-impact", "pop"]);
		expect(events[0].volume).toBeCloseTo(0.65, 2);
	});

	test("T15.4 Skia Canvas Title Renderer creates wrapped multi-line + emoji transparent RGBA PNG & animated overlay filter", async () => {
		const { renderHookTitlePng, buildAnimatedTitleOverlayFilter } = await import(
			"@/lib/render/title-canvas-renderer"
		);

		const scratchDir = path.join(tmpdir(), `opencut_p15_title_${Date.now()}`);
		mkdirSync(scratchDir, { recursive: true });
		try {
			const pngPath = path.join(scratchDir, "hook_title.png");
			const result = await renderHookTitlePng({
				hookTitle: {
					text: "💎 CHẾ TÁC NHẪN RUBY THỦ CÔNG 🔥\nTừ vàng nguyên khối tại xưởng VÜM",
					start: 0.2,
					end: 3.2,
					style: "GoldLuxury",
					animation: "pop-bounce",
				},
				canvasWidth: 720,
				canvasHeight: 1280,
				outputPath: pngPath,
			});

			expect(existsSync(result.pngPath)).toBe(true);
			expect(result.width).toBe(720);
			expect(result.height).toBeGreaterThan(80);
			expect(result.linesCount).toBeGreaterThanOrEqual(2);

			const filterParts = buildAnimatedTitleOverlayFilter({
				baseVideoLabel: "v_base",
				titleInputIndex: 1,
				outputVideoLabel: "v_titled",
				hookTitle: {
					text: "Test",
					start: 0.2,
					end: 3.2,
					animation: "pop-bounce",
				},
				canvasHeight: 1280,
			});
			const joined = filterParts.join(";");
			expect(joined).toContain("overlay=");
			expect(joined).toContain("between(t,0.20,3.20)");
		} finally {
			rmSync(scratchDir, { recursive: true, force: true });
		}
	});

	test("T15.5 Speed Curves & Smartcrop Auto-Reframe compute nonlinear time maps and subject-centered 9:16 crop", async () => {
		const { buildSpeedCurveSetptsFilter, estimateSpeedCurveDurationScale } =
			await import("@/lib/render/speed-curve");
		const { computeSmartReframeCropFromRgba } = await import(
			"@/lib/render/smart-reframe"
		);

		const montageExpr = buildSpeedCurveSetptsFilter({
			curve: "montage",
			durationSeconds: 3.0,
		});
		expect(montageExpr).toContain("setpts=");
		const heroScale = estimateSpeedCurveDurationScale({ curve: "hero" });
		expect(heroScale).toBeGreaterThan(0.5);
		expect(heroScale).toBeLessThan(1.5);

		// Create 320x180 synthetic canvas with a bright colorful subject on the RIGHT side (x ~ 245)
		const { createCanvas } = await import("@napi-rs/canvas");
		const canvas = createCanvas(320, 180);
		const ctx = canvas.getContext("2d");
		ctx.fillStyle = "#18181b";
		ctx.fillRect(0, 0, 320, 180);
		ctx.fillStyle = "#e11d48";
		ctx.fillRect(220, 40, 70, 100);
		ctx.fillStyle = "#facc15";
		ctx.beginPath();
		ctx.arc(255, 90, 26, 0, Math.PI * 2);
		ctx.fill();
		const pngBuf = canvas.toBuffer("image/png");

		const crop = await computeSmartReframeCropFromRgba({
			imageBuffer: pngBuf,
			sourceWidth: 320,
			sourceHeight: 180,
			targetWidth: 1080,
			targetHeight: 1920,
		});
		// Target 9:16 crop window on 320x180 has width ~101px; hero is on right so crop.x > 120
		expect(crop.x).toBeGreaterThan(120);
		expect(crop.width).toBeGreaterThanOrEqual(90);
		expect(crop.height).toBe(180);
	});

	test("T15.6 renders end-to-end multi-clip MP4 with autoSfx + Emoji Canvas Hook Title + beat-snapped clips + BT.709 Original color", async () => {
		const { renderLocalClipsToMp4 } = await import("@/lib/render/ffmpeg-renderer");
		const { resolveColorPresetParams } = await import("@/lib/muse/project-store");

		const workDir = path.join(tmpdir(), `opencut_p15_e2e_${Date.now()}`);
		mkdirSync(workDir, { recursive: true });
		const clipA = path.join(workDir, "clipA.mp4");
		const clipB = path.join(workDir, "clipB.mp4");
		const bgmPath = path.join(workDir, "bgm.wav");
		const outName = `test_p15_e2e_${Date.now()}.mp4`;
		let outFileToClean = "";

		try {
			await execFileAsync("ffmpeg", [
				"-y",
				"-f",
				"lavfi",
				"-i",
				"color=c=#991b1b:s=720x1280:d=3.0:r=30",
				"-f",
				"lavfi",
				"-i",
				"sine=f=220:d=3.0",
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
				clipA,
			]);
			await execFileAsync("ffmpeg", [
				"-y",
				"-f",
				"lavfi",
				"-i",
				"color=c=#d97706:s=720x1280:d=3.0:r=30",
				"-f",
				"lavfi",
				"-i",
				"sine=f=330:d=3.0",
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
				clipB,
			]);
			await execFileAsync("ffmpeg", [
				"-y",
				"-f",
				"lavfi",
				"-i",
				"sine=f=110:d=6.0",
				bgmPath,
			]);

			const result = await renderLocalClipsToMp4({
				sourcePaths: [clipA, clipB],
				outputFilename: outName,
				ratio: "original",
				grade: resolveColorPresetParams({ colorPreset: "Original" }),
				bgmPath,
				bgmVolume: 0.2,
				autoSfx: "auto",
				sfxVolume: 0.6,
				beatSync: true,
				hookTitle: {
					text: "💎 VÜM Jewelry\nChế tác thủ công ✨",
					start: 0.1,
					end: 2.8,
					style: "GoldLuxury",
					animation: "pop-bounce",
				},
				clipSpecs: [
					{
						start: 0.2,
						end: 2.4,
						zoom: "slow-in",
						effect: "shake-beat",
						transition: "smoothleft",
						transitionDuration: 0.3,
					},
					{
						start: 0.3,
						end: 2.5,
						zoom: "punch-in",
						effect: "sharpen-hd",
					},
				],
			});
			outFileToClean = result.outputPath;

			expect(result.success).toBe(true);
			expect(existsSync(result.outputPath)).toBe(true);
			expect(result.resolution).toEqual({ width: 720, height: 1280 });
			expect(result.sfxEventsCount).toBeGreaterThanOrEqual(1);
			expect(result.sizeBytes).toBeGreaterThan(20_000);
		} finally {
			rmSync(workDir, { recursive: true, force: true });
			if (outFileToClean && existsSync(outFileToClean)) {
				rmSync(outFileToClean, { force: true });
			}
		}
	});
});
