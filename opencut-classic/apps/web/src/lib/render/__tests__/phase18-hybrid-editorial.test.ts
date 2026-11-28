import { execFile } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/muse/route";

const execFileAsync = promisify(execFile);

describe("Phase 18 Hybrid 3-Tier Editorial Launch Engine (v4.1.0-editorial)", () => {
	const cleanupDirs: string[] = [];

	afterAll(async () => {
		for (const dir of cleanupDirs) {
			await rm(dir, { recursive: true, force: true }).catch(() => undefined);
		}
	});

	test("T18.1 exposes editorial-launch director blueprint and v4.1.0-editorial API schema", async () => {
		const { DIRECTOR_EDIT_STYLES, applyDirectorEditBlueprint } = await import(
			"@/lib/render/cinematic-director"
		);
		expect(DIRECTOR_EDIT_STYLES).toContain("editorial-launch");

		const patch = applyDirectorEditBlueprint({
			editStyle: "editorial-launch",
			current: {},
		});
		expect(patch.colorPreset).toBe("Original");
		expect(patch.artStyle).toBe("film-halation");
		expect(patch.artOverlay).toBe("none");
		expect(patch.cinemaBars).toBe(false);
		expect(patch.autoSfx).toBe("auto");
		expect(patch.transitionType).toBe("gl:BloomDissolve");

		const res = await GET(
			new NextRequest("http://localhost:3000/api/muse?format=schema"),
		);
		expect(res.status).toBe(200);
		const schema: unknown = await res.json();
		expect(schema).toMatchObject({
			version: "4.1.0-editorial",
			tool: {
				parameters: {
					properties: {
						action: {
							enum: expect.arrayContaining(["produce_editorial_launch"]),
						},
						payload: {
							properties: {
								editStyle: {
									enum: expect.arrayContaining(["editorial-launch"]),
								},
								launchSpec: { type: "object" },
							},
						},
					},
				},
			},
		});
	});

	test("T18.2 HTML builders generate full-bleed cinema opening (no arch), Vietnamese-safe serif, and XSS escaping", async () => {
		const {
			buildFullBleedCinemaOpeningHtml,
			buildSilkBrowser3DHtml,
			buildObsidianShowcaseHtml,
		} = await import("@/lib/render/hybrid-editorial-engine");

		const openHtml = buildFullBleedCinemaOpeningHtml({
			storefrontUri: "data:image/jpeg;base64,AA==",
			openingFocus: "66% 42%",
			brandName: "VŨM <JEWELLERY>",
			contactText: "078 222 0607",
		});
		expect(openHtml).toContain("object-position:66% 42%");
		expect(openHtml).toContain("barTop");
		expect(openHtml).toContain("barBot");
		expect(openHtml).toContain('"Times New Roman",Cambria,serif');
		expect(openHtml).toContain("VŨM &lt;JEWELLERY&gt;");
		expect(openHtml).not.toContain("border-radius:264px");

		const browserHtml = buildSilkBrowser3DHtml({
			homeUri: "data:image/jpeg;base64,AA==",
			websiteUrl: "web-v-m-ten.vercel.app",
			metrics: [
				{ value: "3D CAD", label: "Dựng mẫu" },
				{ value: "0.02mm", label: "Độ chuẩn" },
				{ value: "18K / 24K", label: "Vàng nguyên chất" },
			],
		});
		expect(browserHtml).toContain("#F5F1E8");
		expect(browserHtml).toContain("sheen");
		expect(browserHtml).toContain("web-v-m-ten.vercel.app");

		const darkHtml = buildObsidianShowcaseHtml({
			darkWebUri: "data:image/jpeg;base64,AA==",
			darkSectionTitle: "Custom Grillz",
		});
		expect(darkHtml).toContain("#09090B");
		expect(darkHtml).toContain("Custom Grillz");
	});

	test("T18.3 POST /api/muse validates required fields for produce_editorial_launch", async () => {
		const prevKey = process.env.MUSE_API_KEY;
		delete process.env.MUSE_API_KEY;
		try {
			const res = await POST(
				new NextRequest("http://localhost:3000/api/muse", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						action: "produce_editorial_launch",
						payload: { brandName: "VUM" },
					}),
				}),
			);
			expect(res.status).toBe(400);
		} finally {
			if (prevKey !== undefined) {
				process.env.MUSE_API_KEY = prevKey;
			}
		}
	});

	test("T18.4 E2E 3-Tier Hybrid Editorial Launch renders real MP4 combining HyperFrames + Remotion 4 + FFmpeg Split + GLSL", async () => {
		const { produceHybridEditorialLaunch } = await import(
			"@/lib/render/hybrid-editorial-engine"
		);
		const { getRenderedVideosDir } = await import(
			"@/lib/render/ffmpeg-renderer"
		);

		const workDir = await mkdtemp(path.join(tmpdir(), "opencut_t18_e2e_"));
		cleanupDirs.push(workDir);

		const imgA = path.join(workDir, "a.jpg");
		const imgB = path.join(workDir, "b.jpg");
		await execFileAsync("ffmpeg", [
			"-y",
			"-f",
			"lavfi",
			"-i",
			"color=c=#221d18:s=360x640:d=0.1",
			"-frames:v",
			"1",
			imgA,
		]);
		await execFileAsync("ffmpeg", [
			"-y",
			"-f",
			"lavfi",
			"-i",
			"color=c=#f5f1e8:s=640x360:d=0.1",
			"-frames:v",
			"1",
			imgB,
		]);

		const outName = `t18_hybrid_e2e_${Date.now()}.mp4`;
		const outPath = path.join(getRenderedVideosDir(), outName);

		try {
			const result = await produceHybridEditorialLaunch({
				brandName: "VŨM JEWELLERY",
				websiteUrl: "web-v-m-ten.vercel.app",
				contactText: "078 222 0607",
				width: 360,
				height: 640,
				fps: 15,
				media: {
					openingHero: imgA,
					openingFocus: "60% 42%",
					bentoPrimary: imgA,
					bentoSecondaryLeft: imgA,
					bentoSecondaryRight: imgA,
					webHome: imgB,
					splitTopPhoto: imgA,
					splitBottomWeb: imgB,
					darkShowcaseWeb: imgB,
					ctaWeb: imgB,
				},
				outputFilename: outName,
			});

			expect(result.success).toBe(true);
			expect(result.tiersUsed.hyperframesSegments).toBe(3);
			expect(result.tiersUsed.remotionSegments).toBe(2);
			expect(result.tiersUsed.ffmpegSplitSegments).toBe(1);
			expect(result.tiersUsed.glTransitions).toBe(5);
			expect(existsSync(outPath)).toBe(true);
			expect(statSync(outPath).size).toBeGreaterThan(20_000);
		} finally {
			if (existsSync(outPath)) {
				await rm(outPath, { force: true }).catch(() => undefined);
			}
		}
	}, 240_000);
});
