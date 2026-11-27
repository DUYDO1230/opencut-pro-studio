import { afterEach, describe, expect, test } from "bun:test";
import { execFile } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { mkdtemp, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
	buildConsistentScenePrompt,
	listCharacters,
	loadCharacter,
	saveCharacter,
} from "@/lib/cartoon/character-store";
import {
	generateCharacterSceneMedia,
	resolveAvailableMediaProvider,
} from "@/lib/cartoon/ai-media-providers";
import { produceCartoonEpisode } from "@/lib/cartoon/cartoon-animator";

const execFileAsync = promisify(execFile);

describe("Phase 12 AI Animation & Consistent Character Studio", () => {
	const cleanupDirs: string[] = [];
	const cleanupFiles: string[] = [];

	afterEach(async () => {
		while (cleanupFiles.length > 0) {
			const f = cleanupFiles.pop();
			if (f && existsSync(f)) {
				await unlink(f).catch(() => undefined);
			}
		}
		while (cleanupDirs.length > 0) {
			const d = cleanupDirs.pop();
			if (d && existsSync(d)) {
				await rm(d, { recursive: true, force: true }).catch(() => undefined);
			}
		}
	});

	test("T12.1 persists Character Bible profiles safely and builds locked consistency prompts", async () => {
		const storeDir = await mkdtemp(path.join(tmpdir(), "opencut_chars_"));
		cleanupDirs.push(storeDir);

		const saved = await saveCharacter({
			profile: {
				characterId: "be_na",
				name: "Bé Na",
				style: "Pixar 3D stylized cartoon",
				visualTraits:
					"7-year-old Vietnamese girl, round cheerful face, twin pigtails with red hairpins, yellow hoodie, blue denim overalls",
				negativeTraits: "realistic photo, extra limbs, different clothes",
				voiceId: "vi-female",
				voiceRate: "+5%",
				seed: 77421,
				referenceImageUrl: "https://example.com/be_na_ref.png",
			},
			storageDir: storeDir,
		});

		expect(saved.characterId).toBe("be_na");
		const loaded = await loadCharacter({
			characterId: "be_na",
			storageDir: storeDir,
		});
		expect(loaded?.name).toBe("Bé Na");
		expect(loaded?.seed).toBe(77421);

		const all = await listCharacters({ storageDir: storeDir });
		expect(all.length).toBe(1);

		const prompt = buildConsistentScenePrompt({
			character: loaded ?? saved,
			actionPrompt: "running happily across a sunlit park bridge",
			settingPrompt: "vibrant cartoon city morning",
			shotType: "medium wide shot",
		});
		expect(prompt).toContain("CHARACTER LOCK [Bé Na]");
		expect(prompt).toContain("yellow hoodie, blue denim overalls");
		expect(prompt).toContain("Pixar 3D stylized cartoon");
		expect(prompt).toContain("running happily across a sunlit park bridge");

		await expect(
			saveCharacter({
				profile: {
					characterId: "../evil_traversal",
					name: "Bad",
					style: "2D",
					visualTraits: "none",
				},
				storageDir: storeDir,
			}),
		).rejects.toThrow();
	});

	test("T12.2 resolves AI scene providers cleanly and renders offline local-card composite image", async () => {
		const prevGemini = process.env.GEMINI_API_KEY;
		const prevFal = process.env.FAL_KEY;
		const prevComfy = process.env.COMFYUI_URL;

		try {
			delete process.env.GEMINI_API_KEY;
			delete process.env.FAL_KEY;
			delete process.env.COMFYUI_URL;

			expect(resolveAvailableMediaProvider({ preferred: "auto" })).toBe(
				"local-card",
			);

			process.env.FAL_KEY = "test_fal_key";
			expect(resolveAvailableMediaProvider({ preferred: "auto" })).toBe("fal");

			delete process.env.FAL_KEY;
			const portraitPath = path.join(tmpdir(), `char_ref_${Date.now()}.png`);
			cleanupFiles.push(portraitPath);
			await execFileAsync("ffmpeg", [
				"-y",
				"-f",
				"lavfi",
				"-i",
				"color=c=gold:s=512x512",
				"-frames:v",
				"1",
				portraitPath,
			]);

			const outDir = await mkdtemp(path.join(tmpdir(), "opencut_scene_img_"));
			cleanupDirs.push(outDir);

			const generated = await generateCharacterSceneMedia({
				character: {
					characterId: "be_na",
					name: "Bé Na",
					style: "Pixar 3D stylized",
					visualTraits: "yellow hoodie, twin pigtails",
					voiceId: "vi-female",
					seed: 101,
					createdAt: new Date().toISOString(),
					updatedAt: new Date().toISOString(),
				},
				localReferenceImagePath: portraitPath,
				actionPrompt: "waving hello",
				settingPrompt: "magical green forest",
				provider: "local-card",
				width: 1080,
				height: 1920,
				outputDir: outDir,
			});

			expect(generated.providerUsed).toBe("local-card");
			expect(generated.imagePath).toBeTruthy();
			expect(existsSync(generated.imagePath ?? "")).toBe(true);
			expect(statSync(generated.imagePath ?? "").size).toBeGreaterThan(5_000);
		} finally {
			if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
			else delete process.env.GEMINI_API_KEY;
			if (prevFal !== undefined) process.env.FAL_KEY = prevFal;
			else delete process.env.FAL_KEY;
			if (prevComfy !== undefined) process.env.COMFYUI_URL = prevComfy;
			else delete process.env.COMFYUI_URL;
		}
	}, 30_000);

	test("T12.3 compiles multi-character cartoon episode with locked voices, 2.5D motion, and karaoke MP4", async () => {
		const storeDir = await mkdtemp(path.join(tmpdir(), "opencut_ep_chars_"));
		cleanupDirs.push(storeDir);

		const refNa = path.join(tmpdir(), `ref_na_${Date.now()}.png`);
		const refHung = path.join(tmpdir(), `ref_hung_${Date.now()}.png`);
		cleanupFiles.push(refNa, refHung);

		await execFileAsync("ffmpeg", [
			"-y",
			"-f",
			"lavfi",
			"-i",
			"color=c=orange:s=400x400",
			"-frames:v",
			"1",
			refNa,
		]);
		await execFileAsync("ffmpeg", [
			"-y",
			"-f",
			"lavfi",
			"-i",
			"color=c=dodgerblue:s=400x400",
			"-frames:v",
			"1",
			refHung,
		]);

		await saveCharacter({
			profile: {
				characterId: "be_na",
				name: "Bé Na",
				style: "3D Cartoon",
				visualTraits: "yellow hoodie, cute pigtails",
				voiceId: "vi-female",
				localAssetPath: refNa,
				seed: 111,
			},
			storageDir: storeDir,
		});
		await saveCharacter({
			profile: {
				characterId: "anh_hung",
				name: "Anh Hùng",
				style: "3D Cartoon",
				visualTraits: "blue jacket, glasses",
				voiceId: "vi-male",
				localAssetPath: refHung,
				seed: 222,
			},
			storageDir: storeDir,
		});

		const episode = await produceCartoonEpisode({
			title: "Cuộc phiêu lưu rừng xanh",
			ratio: "9:16",
			provider: "local-card",
			transitionType: "wipeleft",
			filmLook: "KodakPortra",
			watermarkText: "@HoatHinhAI",
			characterStoreDir: storeDir,
			scenes: [
				{
					characterId: "be_na",
					dialogue: "Chào anh Hùng, hôm nay đi đâu thế?",
					action: "smiling at forest path",
					motion: "ken-burns-in",
				},
				{
					characterId: "anh_hung",
					dialogue: "Chúng ta đi tìm kho báu bí mật nhé!",
					action: "pointing toward glowing cave",
					motion: "pan-right",
				},
			],
		});

		cleanupFiles.push(episode.render.outputPath);
		for (const voPath of episode.voiceFilesCreated) {
			cleanupFiles.push(voPath);
		}

		expect(episode.render.success).toBe(true);
		expect(existsSync(episode.render.outputPath)).toBe(true);
		expect(statSync(episode.render.outputPath).size).toBeGreaterThan(30_000);
		expect(episode.render.resolution).toEqual({ width: 1080, height: 1920 });
		expect(episode.cues.length).toBe(2);
		expect(episode.scenesCount).toBe(2);
		expect(episode.charactersUsed).toEqual(["be_na", "anh_hung"]);
	}, 90_000);
});
