import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

async function main() {
	const jobPath = process.argv[2];
	if (!jobPath || !existsSync(jobPath)) {
		throw new Error("Missing Remotion worker job JSON path");
	}
	const job = JSON.parse(readFileSync(jobPath, "utf8"));
	const {
		entryPoint,
		cacheDir,
		cacheKey,
		browserExecutable,
		compositionId = "TriCoreOverlay",
		outputLocation,
		inputProps,
		renderMode = "alpha-prores",
	} = job;

	await mkdir(cacheDir, { recursive: true });
	const cacheKeyFile = path.join(cacheDir, ".cache_key");
	const bundleIndex = path.join(cacheDir, "index.html");
	let serveUrl = cacheDir;

	const currentKey = existsSync(cacheKeyFile)
		? readFileSync(cacheKeyFile, "utf8").trim()
		: "";

	if (currentKey !== cacheKey || !existsSync(bundleIndex)) {
		serveUrl = await bundle({
			entryPoint,
			outDir: cacheDir,
		});
		await writeFile(cacheKeyFile, cacheKey, "utf8");
	}

	const composition = await selectComposition({
		serveUrl,
		id: compositionId,
		inputProps,
		browserExecutable: browserExecutable || undefined,
		logLevel: "error",
	});

	if (renderMode === "h264-scene") {
		await renderMedia({
			composition,
			serveUrl,
			codec: "h264",
			crf: 16,
			pixelFormat: "yuv420p",
			imageFormat: "jpeg",
			jpegQuality: 94,
			inputProps,
			outputLocation,
			browserExecutable: browserExecutable || undefined,
			overwrite: true,
			muted: true,
			logLevel: "error",
		});
	} else {
		await renderMedia({
			composition,
			serveUrl,
			codec: "prores",
			proResProfile: "4444",
			pixelFormat: "yuva444p10le",
			imageFormat: "png",
			inputProps,
			outputLocation,
			browserExecutable: browserExecutable || undefined,
			overwrite: true,
			muted: true,
			logLevel: "error",
		});
	}

	process.stdout.write(
		JSON.stringify({
			ok: true,
			outputLocation,
			durationInFrames: composition.durationInFrames,
			width: composition.width,
			height: composition.height,
		}),
	);
}

main().catch((err) => {
	process.stderr.write(String(err?.stack || err));
	process.exit(1);
});
