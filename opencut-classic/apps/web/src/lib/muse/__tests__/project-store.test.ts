import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	buildMuseSerializedProject,
	hydrateSerializedProject,
	loadMuseProject,
	saveMuseProject,
} from "@/lib/muse/project-store";

describe("Muse AI Project Store & SerializedProject v31 Builder", () => {
	test("builds a valid OpenCut v31 SerializedProject with Hormozi captions & color preset", () => {
		const built = buildMuseSerializedProject({
			action: "create_auto_edit",
			payload: {
				targetRatio: "9:16",
				colorPreset: "CinematicWarm",
				captionStyle: "HormoziYellow",
				video: {
					videoId: "vid_1",
					title: "Demo Muse Edit",
					videoUrl: "https://example.com/demo.mp4",
					duration: 12,
					transcript: [
						{ text: "Hook mở đầu", start: 0, end: 3 },
						{ text: "Nội dung chính", start: 5, end: 9 },
					],
				},
			},
		});

		expect(built.project.version).toBe(31);
		expect(built.project.metadata.id.startsWith("muse_")).toBe(true);
		expect(built.project.settings.canvasSize).toEqual({
			width: 1080,
			height: 1920,
		});
		expect(built.project.metadata.duration).toBe(7 * 120_000);
		expect(built.timelineSummary.totalDurationSeconds).toBe(7);
		expect(built.timelineSummary.captionsCount).toBe(2);

		const overlayTracks = built.project.scenes[0]?.tracks.overlay ?? [];
		const textTrack = overlayTracks.find((t) => t.type === "text");
		expect(textTrack).toBeDefined();
		expect(textTrack?.elements.length).toBe(2);
		expect(textTrack?.elements[0]?.params.color).toBe("#FFFF00");
		expect(textTrack?.elements[0]?.animations?.["transform.scaleX"]).toBeDefined();

		const effectTrack = overlayTracks.find((t) => t.type === "effect");
		expect(effectTrack).toBeDefined();
		expect(effectTrack?.elements[0]?.effectType).toBe("color-grade");
	});

	test("persists, reloads, and hydrates SerializedProject safely on disk", async () => {
		const tempDir = mkdtempSync(join(tmpdir(), "muse-store-"));
		try {
			const built = buildMuseSerializedProject({
				action: "create_auto_edit",
				payload: {
					targetRatio: "16:9",
					video: {
						videoId: "vid_2",
						title: "Test Disk Persistence",
						videoUrl: "https://example.com/v2.mp4",
						duration: 5,
					},
				},
			});

			await saveMuseProject({
				project: built.project,
				storageDir: tempDir,
			});

			const loaded = await loadMuseProject({
				projectId: built.project.metadata.id,
				storageDir: tempDir,
			});
			expect(loaded).not.toBeNull();
			expect(loaded?.metadata.id).toBe(built.project.metadata.id);

			const hydrated = hydrateSerializedProject({
				serialized: loaded!,
			});
			expect(hydrated.metadata.createdAt instanceof Date).toBe(true);
			expect(hydrated.scenes[0]?.createdAt instanceof Date).toBe(true);

			// Guards against unsafe path traversal ids
			const invalid = await loadMuseProject({
				projectId: "../secret",
				storageDir: tempDir,
			});
			expect(invalid).toBeNull();
		} finally {
			rmSync(tempDir, { recursive: true, force: true });
		}
	});

	test("uses MUSE_PROJECTS_DIR env override dynamically for container and volume persistence", async () => {
		const envTempDir = mkdtempSync(join(tmpdir(), "muse-env-dir-"));
		const prevEnvDir = process.env.MUSE_PROJECTS_DIR;
		try {
			process.env.MUSE_PROJECTS_DIR = envTempDir;
			const built = buildMuseSerializedProject({
				action: "create_auto_edit",
				payload: {
					targetRatio: "9:16",
					video: {
						title: "Docker Volume Persist",
						videoUrl: "https://example.com/docker.mp4",
						duration: 4,
					},
				},
			});

			const savedPath = await saveMuseProject({ project: built.project });
			expect(savedPath.startsWith(envTempDir)).toBe(true);

			const loaded = await loadMuseProject({
				projectId: built.project.metadata.id,
			});
			expect(loaded?.metadata.id).toBe(built.project.metadata.id);
		} finally {
			if (prevEnvDir === undefined) {
				delete process.env.MUSE_PROJECTS_DIR;
			} else {
				process.env.MUSE_PROJECTS_DIR = prevEnvDir;
			}
			rmSync(envTempDir, { recursive: true, force: true });
		}
	});
});
