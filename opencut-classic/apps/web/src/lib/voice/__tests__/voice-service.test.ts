import { describe, expect, test } from "bun:test";
import { existsSync, unlinkSync } from "node:fs";
import {
	SUPPORTED_VOICES,
	buildSynthesizeArgs,
	resolveVoiceAudioPath,
	sanitizeVoiceFilename,
	synthesizeVoice,
} from "@/lib/voice/voice-service";

describe("voice-service (VoiceStudio Python Bridge)", () => {
	test("exposes Vietnamese and English neural voice presets", () => {
		const ids = SUPPORTED_VOICES.map((voice) => voice.id);
		expect(ids).toContain("vi-female");
		expect(ids).toContain("vi-male");
		expect(ids).toContain("en-female");
		expect(ids).toContain("en-male");
	});

	test("sanitizes voice output filenames and prevents directory traversal", () => {
		expect(
			sanitizeVoiceFilename({ filename: "voice_1794000000_abcd.mp3" }),
		).toBe("voice_1794000000_abcd.mp3");

		expect(() =>
			sanitizeVoiceFilename({ filename: "../secrets.mp3" }),
		).toThrow();
		expect(() =>
			sanitizeVoiceFilename({ filename: "bad name.wav" }),
		).toThrow();
		expect(() =>
			sanitizeVoiceFilename({ filename: "sub/dir.mp3" }),
		).toThrow();
	});

	test("resolves safe absolute paths inside voice_outputs and builds safe Python argv", () => {
		const resolved = resolveVoiceAudioPath({ filename: "demo_voice.mp3" });
		expect(resolved.toLowerCase()).toContain("voice_outputs");
		expect(resolved.endsWith("demo_voice.mp3")).toBe(true);

		const args = buildSynthesizeArgs({
			scriptPath: "C:\\capcut\\custom_modules\\voice_bridge\\synthesize.py",
			text: "Hello world!",
			voice: "vi-female",
			rate: "+10%",
			outputPath: resolved,
		});
		expect(args).toEqual([
			"C:\\capcut\\custom_modules\\voice_bridge\\synthesize.py",
			"--text",
			"Hello world!",
			"--voice",
			"vi-female",
			"--rate",
			"+10%",
			"--output",
			resolved,
		]);
	});

	test("synthesizes real Vietnamese MP3 voiceover via VoiceStudio Python bridge", async () => {
		const result = await synthesizeVoice({
			text: "Xin chao OpenCut Pro Studio",
			voice: "vi-female",
			rate: "+0%",
		});

		expect(result.success).toBe(true);
		expect(result.audioUrl).toStartWith("/api/voice/files/");
		expect(result.sizeBytes).toBeGreaterThan(1000);
		expect(result.durationSeconds).toBeGreaterThan(0.3);
		expect(existsSync(result.filePath)).toBe(true);

		if (existsSync(result.filePath)) {
			unlinkSync(result.filePath);
		}
	});
});
