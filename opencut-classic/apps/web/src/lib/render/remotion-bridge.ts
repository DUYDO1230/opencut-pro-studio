import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { resolveWorkspaceRoot } from "@/lib/muse/workspace-root";
import {
	canUseHeadlessBrowser,
	resolveHeadlessBrowserExecutablePath,
} from "@/lib/render/headless-browser";

const execFileAsync = promisify(execFile);

export const REMOTION_TEMPLATES = [
	"none",
	"luxury-callout",
	"kinetic-beat-words",
	"audio-reactive-spectrum",
	"brand-end-card",
] as const;

export type RemotionTemplateType = (typeof REMOTION_TEMPLATES)[number];

export interface RemotionOverlayPropsInput {
	titleText?: string;
	subtitleText?: string;
	badgeText?: string;
	accentColor?: string;
}

export interface RenderedRemotionOverlayResult {
	rendered: boolean;
	assetPath?: string;
	backend: "remotion-renderer" | "none";
}

function resolveRemotionPaths(): {
	workerPath: string | null;
	entryPoint: string | null;
	studioSourcePath: string | null;
} {
	const ws = resolveWorkspaceRoot();
	const candidateBases = [
		process.cwd(),
		path.join(ws, "opencut-classic", "apps", "web"),
	];
	for (const base of candidateBases) {
		const workerPath = path.join(base, "scripts", "remotion-worker.mjs");
		const entryPoint = path.join(
			base,
			"src",
			"lib",
			"render",
			"remotion-studio",
			"index.ts",
		);
		const studioSourcePath = path.join(
			base,
			"src",
			"lib",
			"render",
			"remotion-studio",
			"TriCoreOverlay.tsx",
		);
		if (existsSync(workerPath) && existsSync(entryPoint)) {
			return {
				workerPath,
				entryPoint,
				studioSourcePath: existsSync(studioSourcePath) ? studioSourcePath : null,
			};
		}
	}
	return { workerPath: null, entryPoint: null, studioSourcePath: null };
}

function computeStudioSourceHash({
	entryPoint,
	studioSourcePath,
}: {
	entryPoint: string;
	studioSourcePath: string | null;
}): string {
	const hash = createHash("sha1");
	hash.update("remotion-4-0-544");
	if (existsSync(entryPoint)) hash.update(readFileSync(entryPoint));
	if (studioSourcePath && existsSync(studioSourcePath)) {
		hash.update(readFileSync(studioSourcePath));
	}
	return hash.digest("hex").slice(0, 12);
}

/**
 * Renders a genuine Remotion 4 TSX motion-graphics composition (`spring`, `interpolate`,
 * `<Sequence>`, `@remotion/motion-blur`, `@remotion/shapes`) via isolated Node worker
 * into a transparent ProRes 4444 `.mov` alpha overlay ready for FFmpeg compositing.
 */
export async function renderRemotionOverlayAsset({
	template = "none",
	titleText = "",
	subtitleText = "",
	badgeText = "",
	accentColor = "#facc15",
	width,
	height,
	durationSeconds = 2.5,
	fps = 24,
	audioEnvelope = [],
	outputDir,
}: {
	template?: RemotionTemplateType | string;
	titleText?: string;
	subtitleText?: string;
	badgeText?: string;
	accentColor?: string;
	width: number;
	height: number;
	durationSeconds?: number;
	fps?: number;
	audioEnvelope?: number[];
	outputDir: string;
}): Promise<RenderedRemotionOverlayResult> {
	const validTemplate = REMOTION_TEMPLATES.find(
		(t): t is Exclude<RemotionTemplateType, "none"> =>
			t !== "none" && t === template,
	);
	if (!validTemplate || !canUseHeadlessBrowser()) {
		return { rendered: false, backend: "none" };
	}

	const { workerPath, entryPoint, studioSourcePath } = resolveRemotionPaths();
	if (!workerPath || !entryPoint) {
		return { rendered: false, backend: "none" };
	}

	const safeW = Math.max(160, Math.floor(width / 2) * 2);
	const safeH = Math.max(160, Math.floor(height / 2) * 2);
	const safeFps = Math.max(8, Math.min(30, Math.round(fps)));
	const safeDur = Math.max(0.4, Math.min(18, durationSeconds));
	const durationInFrames = Math.max(6, Math.round(safeDur * safeFps));

	const ws = resolveWorkspaceRoot();
	const cacheDir = path.join(ws, "custom_modules", "remotion_bundle_cache");
	const cacheKey = computeStudioSourceHash({ entryPoint, studioSourcePath });
	const outputLocation = path.join(
		outputDir,
		`remotion_ov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.mov`,
	);
	const jobFile = path.join(
		tmpdir(),
		`opencut_rm_job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.json`,
	);

	try {
		await writeFile(
			jobFile,
			JSON.stringify({
				entryPoint,
				cacheDir,
				cacheKey,
				browserExecutable: resolveHeadlessBrowserExecutablePath(),
				compositionId: "TriCoreOverlay",
				outputLocation,
				inputProps: {
					template: validTemplate,
					titleText: titleText.trim().slice(0, 120),
					subtitleText: subtitleText.trim().slice(0, 120),
					badgeText: badgeText.trim().slice(0, 48),
					accentColor: /^#[0-9a-f]{3,8}$/i.test(accentColor)
						? accentColor
						: "#facc15",
					audioEnvelope: audioEnvelope.slice(0, durationInFrames),
					durationInFrames,
					fps: safeFps,
					width: safeW,
					height: safeH,
				},
			}),
			"utf8",
		);

		await execFileAsync("node", [workerPath, jobFile], {
			timeout: 150_000,
			maxBuffer: 8 * 1024 * 1024,
			env: {
				...process.env,
				NODE_OPTIONS: "--max-old-space-size=4096",
			},
		});

		if (!existsSync(outputLocation)) {
			return { rendered: false, backend: "none" };
		}
		return {
			rendered: true,
			assetPath: outputLocation,
			backend: "remotion-renderer",
		};
	} catch {
		return { rendered: false, backend: "none" };
	} finally {
		if (existsSync(jobFile)) {
			await unlink(jobFile).catch(() => undefined);
		}
	}
}
