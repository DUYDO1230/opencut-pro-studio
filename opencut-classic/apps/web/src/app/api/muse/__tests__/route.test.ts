import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { GET, OPTIONS, POST } from "@/app/api/muse/route";
import { resolveVoiceAudioPath } from "@/lib/voice/voice-service";

describe("/api/muse Gateway Route (CORS, Schema, Auth, Persistence)", () => {
	test("OPTIONS returns 204 with permissive CORS headers for cloud AI agents", async () => {
		const res = await OPTIONS();
		expect(res.status).toBe(204);
		expect(res.headers.get("access-control-allow-origin")).toBe("*");
		expect(res.headers.get("access-control-allow-methods")).toContain("POST");
		expect(res.headers.get("access-control-allow-headers")).toContain("Content-Type");
	});

	test("GET ?format=schema returns OpenCut Tool Calling schema with live public origin", async () => {
		const req = new NextRequest("http://localhost:3000/api/muse?format=schema", {
			headers: {
				"x-forwarded-host": "demo.trycloudflare.com",
				"x-forwarded-proto": "https",
			},
		});
		const res = await GET(req);
		expect(res.status).toBe(200);
		expect(res.headers.get("access-control-allow-origin")).toBe("*");
		const rawSchema: unknown = await res.json();
		expect(rawSchema).toMatchObject({
			endpointUrl: "https://demo.trycloudflare.com/api/muse",
			tool: { name: "opencut_auto_edit" },
		});
	});

	test("POST enforces optional MUSE_API_KEY when configured and allows open calls when unset", async () => {
		const prevKey = process.env.MUSE_API_KEY;
		try {
			process.env.MUSE_API_KEY = "super-secret-muse";

			const unauthReq = new NextRequest("http://localhost:3000/api/muse", {
				method: "POST",
				body: JSON.stringify({
					action: "create_auto_edit",
					payload: { video: { videoUrl: "https://example.com/a.mp4" } },
				}),
			});
			const unauthRes = await POST(unauthReq);
			expect(unauthRes.status).toBe(401);

			const authReq = new NextRequest("http://localhost:3000/api/muse", {
				method: "POST",
				headers: {
					authorization: "Bearer super-secret-muse",
					"x-forwarded-host": "demo.trycloudflare.com",
					"x-forwarded-proto": "https",
				},
				body: JSON.stringify({
					action: "create_auto_edit",
					payload: {
						targetRatio: "9:16",
						video: {
							title: "Live Auth Test",
							videoUrl: "https://example.com/a.mp4",
							duration: 6,
						},
					},
				}),
			});
			const authRes = await POST(authReq);
			expect(authRes.status).toBe(200);
			expect(authRes.headers.get("access-control-allow-origin")).toBe("*");
			const rawData: unknown = await authRes.json();
			expect(rawData).toMatchObject({
				success: true,
				editorUrl: expect.stringMatching(
					/^https:\/\/demo\.trycloudflare\.com\/editor\/muse_/,
				),
			});
		} finally {
			if (prevKey === undefined) {
				delete process.env.MUSE_API_KEY;
			} else {
				process.env.MUSE_API_KEY = prevKey;
			}
		}
	});

	test("exposes Phase 9 Big Update actions in schema and executes generate_voiceover + timeline audio sync", async () => {
		const prevKey = process.env.MUSE_API_KEY;
		const cleanupFiles: string[] = [];

		try {
			delete process.env.MUSE_API_KEY;

			const schemaReq = new NextRequest("http://localhost:3000/api/muse?format=schema", {
				headers: {
					"x-forwarded-host": "document-unfailing-whoopee.ngrok-free.dev",
					"x-forwarded-proto": "https",
				},
			});
			const schemaRes = await GET(schemaReq);
			const rawSchema: unknown = await schemaRes.json();
			expect(rawSchema).toMatchObject({
				version: "4.1.0-editorial",
				tool: {
					parameters: {
						properties: {
							action: {
								enum: expect.arrayContaining([
									"create_auto_edit",
									"generate_voiceover",
									"transcribe_video",
									"register_character",
									"list_characters",
									"produce_cartoon_episode",
									"upload_asset",
									"render_export",
								]),
							},
							payload: {
								properties: {
									fitMode: { type: "string" },
									captionMode: { type: "string" },
									filmLook: { type: "string" },
									clips: { type: "array" },
									autoTranscribe: { type: "boolean" },
									stabilize: { type: "boolean" },
									opticalFlow: { type: "boolean" },
									hardwareAccel: { type: "string" },
									character: { type: "object" },
									scenes: { type: "array" },
								},
							},
						},
					},
				},
			});

			const srtReq = new NextRequest("http://localhost:3000/api/muse", {
				method: "POST",
				headers: {
					"x-forwarded-host": "document-unfailing-whoopee.ngrok-free.dev",
					"x-forwarded-proto": "https",
				},
				body: JSON.stringify({
					action: "create_auto_edit",
					payload: {
						targetRatio: "9:16",
						fitMode: "blur-fill",
						captionMode: "karaoke",
						filmLook: "KodakPortra",
						stabilize: true,
						bgm: {
							url: "https://example.com/bgm.mp3",
							volume: 0.2,
							ducking: true,
						},
						clips: [
							{ videoUrl: "https://example.com/a.mp4", duration: 3 },
							{ videoUrl: "https://example.com/b.mp4", duration: 3 },
						],
						video: {
							title: "Factory SRT + MultiClip",
							videoUrl: "https://example.com/a.mp4",
							srt: "1\n00:00:00,000 --> 00:00:01,500\nHook dau\n\n2\n00:00:01,500 --> 00:00:03,000\nChot don",
						},
					},
				}),
			});
			const srtRes = await POST(srtReq);
			expect(srtRes.status).toBe(200);
			const srtJson: unknown = await srtRes.json();
			expect(srtJson).toMatchObject({
				success: true,
				timelineSummary: {
					captionsCount: 2,
					fitMode: "blur-fill",
					captionMode: "karaoke",
					filmLook: "KodakPortra",
					clipsCount: 2,
					stabilize: true,
					bgmDucking: true,
				},
			});
			if (
				typeof srtJson === "object" &&
				srtJson !== null &&
				"savedPath" in srtJson &&
				typeof srtJson.savedPath === "string"
			) {
				cleanupFiles.push(srtJson.savedPath);
			}

			const voReq = new NextRequest("http://localhost:3000/api/muse", {
				method: "POST",
				headers: {
					"x-forwarded-host": "document-unfailing-whoopee.ngrok-free.dev",
					"x-forwarded-proto": "https",
				},
				body: JSON.stringify({
					action: "generate_voiceover",
					payload: {
						voiceover: {
							text: "Big Update OpenCut Pro Studio",
							voice: "vi-female",
						},
					},
				}),
			});
			const voRes = await POST(voReq);
			expect(voRes.status).toBe(200);
			const voJson: unknown = await voRes.json();
			expect(voJson).toMatchObject({
				success: true,
				actionExecuted: "generate_voiceover",
				voiceover: {
					audioUrl: expect.stringMatching(/^\/api\/voice\/files\/voice_.*\.mp3$/),
					publicAudioUrl: expect.stringMatching(
						/^https:\/\/document-unfailing-whoopee\.ngrok-free\.dev\/api\/voice\/files\/voice_.*\.mp3$/,
					),
				},
			});

			if (
				typeof voJson === "object" &&
				voJson !== null &&
				"voiceover" in voJson &&
				typeof voJson.voiceover === "object" &&
				voJson.voiceover !== null &&
				"filename" in voJson.voiceover &&
				typeof voJson.voiceover.filename === "string"
			) {
				cleanupFiles.push(
					resolveVoiceAudioPath({ filename: voJson.voiceover.filename }),
				);
			}
		} finally {
			for (const file of cleanupFiles) {
				if (existsSync(file)) unlinkSync(file);
			}
			if (prevKey !== undefined) {
				process.env.MUSE_API_KEY = prevKey;
			}
		}
	});

	test("upload_asset persists base64 and multipart/form-data files safely and blocks path traversal", async () => {
		const prevKey = process.env.MUSE_API_KEY;
		const cleanupFiles: string[] = [];

		try {
			delete process.env.MUSE_API_KEY;
			const pngStub = Buffer.from(
				"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
				"base64",
			);

			const base64Req = new NextRequest("http://localhost:3000/api/muse", {
				method: "POST",
				headers: {
					"x-forwarded-host": "document-unfailing-whoopee.ngrok-free.dev",
					"x-forwarded-proto": "https",
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					action: "upload_asset",
					payload: {
						asset: {
							filename: "tdd_upload_test.png",
							base64: `data:image/png;base64,${pngStub.toString("base64")}`,
						},
					},
				}),
			});
			const base64Res = await POST(base64Req);
			expect(base64Res.status).toBe(200);
			const base64Json: unknown = await base64Res.json();
			expect(base64Json).toMatchObject({
				success: true,
				actionExecuted: "upload_asset",
				filename: "tdd_upload_test.png",
				assetUrl: "/api/muse/characters/assets/tdd_upload_test.png",
				publicUrl:
					"https://document-unfailing-whoopee.ngrok-free.dev/api/muse/characters/assets/tdd_upload_test.png",
				bytes: pngStub.byteLength,
			});
			if (
				typeof base64Json === "object" &&
				base64Json !== null &&
				"savedPath" in base64Json &&
				typeof base64Json.savedPath === "string"
			) {
				cleanupFiles.push(base64Json.savedPath);
			}

			const form = new FormData();
			form.append(
				"file",
				new File([pngStub], "tdd_multipart_test.webp", { type: "image/webp" }),
			);
			const mpReq = new NextRequest("http://localhost:3000/api/muse", {
				method: "POST",
				headers: {
					"x-forwarded-host": "document-unfailing-whoopee.ngrok-free.dev",
					"x-forwarded-proto": "https",
				},
				body: form,
			});
			const mpRes = await POST(mpReq);
			expect(mpRes.status).toBe(200);
			const mpJson: unknown = await mpRes.json();
			expect(mpJson).toMatchObject({
				success: true,
				actionExecuted: "upload_asset",
				filename: "tdd_multipart_test.webp",
				publicUrl:
					"https://document-unfailing-whoopee.ngrok-free.dev/api/muse/characters/assets/tdd_multipart_test.webp",
			});
			if (
				typeof mpJson === "object" &&
				mpJson !== null &&
				"savedPath" in mpJson &&
				typeof mpJson.savedPath === "string"
			) {
				cleanupFiles.push(mpJson.savedPath);
			}

			const badReq = new NextRequest("http://localhost:3000/api/muse", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "upload_asset",
					payload: {
						asset: {
							filename: "../evil.png",
							base64: pngStub.toString("base64"),
						},
					},
				}),
			});
			const badRes = await POST(badReq);
			expect(badRes.status).toBe(400);
		} finally {
			for (const file of cleanupFiles) {
				if (existsSync(file)) unlinkSync(file);
			}
			if (prevKey !== undefined) {
				process.env.MUSE_API_KEY = prevKey;
			}
		}
	});

	test("exposes v3.6.0-cinema schema defaults (Original color, original ratio, analyze_audio_beats, Beat Sync, Auto SFX, Skia hookTitle, Speed Curves, auto-reframe, multi-clip FX parity, artistic cinema tools) and executes analyze_video", async () => {
		const prevKey = process.env.MUSE_API_KEY;
		const cleanupFiles: string[] = [];

		try {
			delete process.env.MUSE_API_KEY;

			const statusReq = new NextRequest("http://localhost:3000/api/muse");
			const statusRes = await GET(statusReq);
			expect(statusRes.status).toBe(200);
			const statusJson: unknown = await statusRes.json();
			expect(statusJson).toMatchObject({
				version: "4.1.0-editorial",
				supportedActions: expect.arrayContaining([
					"analyze_video",
					"analyze_audio_beats",
					"upload_asset",
				]),
				supportedRatios: expect.arrayContaining(["original", "16:9", "9:16", "1:1"]),
			});

			const schemaReq = new NextRequest(
				"http://localhost:3000/api/muse?format=schema",
				{
					headers: {
						"x-forwarded-host": "document-unfailing-whoopee.ngrok-free.dev",
						"x-forwarded-proto": "https",
					},
				},
			);
			const schemaRes = await GET(schemaReq);
			expect(schemaRes.status).toBe(200);
			const schemaJson: unknown = await schemaRes.json();
			expect(schemaJson).toMatchObject({
				version: "4.1.0-editorial",
			});

			const schemaStr = JSON.stringify(schemaJson);
			expect(schemaStr).toContain("analyze_video");
			expect(schemaStr).toContain("analyze_audio_beats");
			expect(schemaStr).toContain("beatSync");
			expect(schemaStr).toContain("autoSfx");
			expect(schemaStr).toContain("speedCurve");
			expect(schemaStr).toContain("auto-reframe");
			expect(schemaStr).toContain("GoldLuxury");
			expect(schemaStr).toContain("pop-bounce");
			expect(schemaStr).toContain("rawClips");
			expect(schemaStr).toContain("possibleSampleMontages");
			expect(schemaStr).toContain('"Original"');
			expect(schemaStr).toContain('"NaturalEnhance"');
			expect(schemaStr).toContain('"original"');
			expect(schemaStr).toContain("fadewhite");
			expect(schemaStr).toContain("sharpen-hd");
			expect(schemaStr).toContain("shake-beat");
			expect(schemaStr).toContain("pan-left");
			expect(schemaStr).not.toContain("shake-impact");
			expect(schemaStr).toContain("hookTitle");
			expect(schemaStr).toContain("segments");
			expect(schemaStr).toContain("transitionDuration");

			const createDefaultReq = new NextRequest("http://localhost:3000/api/muse", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "create_auto_edit",
					payload: {
						video: {
							title: "Raw Clip Without Captions",
							videoUrl: "https://example.com/raw.mp4",
							duration: 12,
						},
					},
				}),
			});
			const createDefaultRes = await POST(createDefaultReq);
			expect(createDefaultRes.status).toBe(200);
			const createDefaultJson: unknown = await createDefaultRes.json();
			expect(createDefaultJson).toMatchObject({
				success: true,
				timelineSummary: {
					colorPreset: "Original",
					captionsCount: 0,
				},
			});
			if (
				typeof createDefaultJson === "object" &&
				createDefaultJson !== null &&
				"savedPath" in createDefaultJson &&
				typeof createDefaultJson.savedPath === "string"
			) {
				cleanupFiles.push(createDefaultJson.savedPath);
			}

			const tempClip = join(tmpdir(), `tdd_route_analyze_${Date.now()}.mp4`);
			cleanupFiles.push(tempClip);
			const gen = Bun.spawnSync({
				cmd: [
					"ffmpeg",
					"-y",
					"-f",
					"lavfi",
					"-i",
					"testsrc=duration=1.5:size=320x180:rate=24",
					"-f",
					"lavfi",
					"-i",
					"anullsrc=channel_layout=stereo:sample_rate=44100",
					"-t",
					"1.5",
					"-c:v",
					"libx264",
					"-pix_fmt",
					"yuv420p",
					"-c:a",
					"aac",
					tempClip,
				],
				stdout: "pipe",
				stderr: "pipe",
			});
			expect(gen.exitCode).toBe(0);

			const uploadReq = new NextRequest("http://localhost:3000/api/muse", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"x-forwarded-host": "document-unfailing-whoopee.ngrok-free.dev",
					"x-forwarded-proto": "https",
				},
				body: JSON.stringify({
					action: "upload_asset",
					payload: {
						asset: {
							filename: "tdd_route_analyze.mp4",
							mimeType: "video/mp4",
							base64: readFileSync(tempClip).toString("base64"),
						},
					},
				}),
			});
			const uploadRes = await POST(uploadReq);
			expect(uploadRes.status).toBe(200);
			const uploadJson: unknown = await uploadRes.json();
			expect(uploadJson).toMatchObject({ success: true });
			if (
				typeof uploadJson === "object" &&
				uploadJson !== null &&
				"savedPath" in uploadJson &&
				typeof uploadJson.savedPath === "string"
			) {
				cleanupFiles.push(uploadJson.savedPath);
			}
			const publicVideoUrl =
				typeof uploadJson === "object" &&
				uploadJson !== null &&
				"publicUrl" in uploadJson &&
				typeof uploadJson.publicUrl === "string"
					? uploadJson.publicUrl
					: "";
			expect(publicVideoUrl).toContain("tdd_route_analyze.mp4");

			const analyzeReq = new NextRequest("http://localhost:3000/api/muse", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"x-forwarded-host": "document-unfailing-whoopee.ngrok-free.dev",
					"x-forwarded-proto": "https",
				},
				body: JSON.stringify({
					action: "analyze_video",
					payload: {
						mediaUrl: publicVideoUrl,
						sampleCount: 4,
						includeTranscript: false,
					},
				}),
			});
			const analyzeRes = await POST(analyzeReq);
			expect(analyzeRes.status).toBe(200);
			const analyzeJson: unknown = await analyzeRes.json();
			if (
				typeof analyzeJson === "object" &&
				analyzeJson !== null &&
				"analysis" in analyzeJson &&
				typeof analyzeJson.analysis === "object" &&
				analyzeJson.analysis !== null &&
				"storyboardPath" in analyzeJson.analysis &&
				typeof analyzeJson.analysis.storyboardPath === "string"
			) {
				cleanupFiles.push(analyzeJson.analysis.storyboardPath);
			}
			expect(analyzeJson).toMatchObject({
				success: true,
				actionExecuted: "analyze_video",
				analysis: {
					metadata: {
						width: 320,
						height: 180,
					},
					colorDiagnostic: {
						status: "balanced",
						defaultColorPreset: "Original",
						shouldAskUserBeforeColorGrade: false,
					},
				},
				publicStoryboardUrl: expect.stringMatching(
					/^https:\/\/document-unfailing-whoopee\.ngrok-free\.dev\/api\/muse\/characters\/assets\/storyboard_.*\.jpg$/,
				),
			});
		} finally {
			for (const file of cleanupFiles) {
				if (existsSync(file)) unlinkSync(file);
			}
			if (prevKey !== undefined) {
				process.env.MUSE_API_KEY = prevKey;
			}
		}
	});
});
