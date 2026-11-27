import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import smartcrop from "smartcrop";

const execFileAsync = promisify(execFile);

export interface SmartCropRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** Computes content-aware subject crop coordinates from an image buffer using MIT smartcrop. */
export async function computeSmartReframeCropFromRgba({
	imageBuffer,
	sourceWidth,
	sourceHeight,
	targetWidth,
	targetHeight,
}: {
	imageBuffer: Buffer;
	sourceWidth: number;
	sourceHeight: number;
	targetWidth: number;
	targetHeight: number;
}): Promise<SmartCropRect> {
	const img = await loadImage(imageBuffer);
	const analyzeW = Math.max(32, Math.round(sourceWidth));
	const analyzeH = Math.max(32, Math.round(sourceHeight));

	const canvas = createCanvas(analyzeW, analyzeH);
	const ctx = canvas.getContext("2d");
	ctx.drawImage(img, 0, 0, analyzeW, analyzeH);

	const scaleRatio = Math.min(analyzeW / targetWidth, analyzeH / targetHeight);
	const cropW = Math.max(16, Math.round(targetWidth * scaleRatio));
	const cropH = Math.max(16, Math.round(targetHeight * scaleRatio));

	const cropOptions: Parameters<typeof smartcrop.crop>[1] & {
		canvasFactory?: typeof createCanvas;
	} = {
		width: cropW,
		height: cropH,
		ruleOfThirds: true,
		canvasFactory: createCanvas,
	};
	// @napi-rs/canvas Skia Canvas satisfies smartcrop's runtime canvas contract when canvasFactory is set
	// eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion
	const result = await smartcrop.crop(canvas as unknown as CanvasImageSource, cropOptions);

	const c = result.topCrop;
	return {
		x: Math.max(0, Math.min(analyzeW - c.width, Math.round(c.x))),
		y: Math.max(0, Math.min(analyzeH - c.height, Math.round(c.y))),
		width: Math.max(2, Math.floor(c.width / 2) * 2),
		height: Math.max(2, Math.floor(c.height / 2) * 2),
	};
}

/** Extracts a representative video frame and returns the FFmpeg crop rect centering the primary subject. */
export async function detectVideoSmartCropRect({
	videoPath,
	sourceWidth,
	sourceHeight,
	targetWidth,
	targetHeight,
	durationSeconds = 3,
}: {
	videoPath: string;
	sourceWidth: number;
	sourceHeight: number;
	targetWidth: number;
	targetHeight: number;
	durationSeconds?: number;
}): Promise<SmartCropRect> {
	const framePath = path.join(
		tmpdir(),
		`opencut_reframe_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.png`,
	);
	try {
		const sampleTime = Math.max(0, Math.min(1.5, durationSeconds * 0.38));
		await execFileAsync(
			"ffmpeg",
			[
				"-y",
				"-ss",
				sampleTime.toFixed(2),
				"-i",
				videoPath,
				"-vframes",
				"1",
				"-f",
				"image2",
				framePath,
			],
			{ timeout: 15_000 },
		);

		const { readFile } = await import("node:fs/promises");
		const imgBuf = await readFile(framePath);
		return await computeSmartReframeCropFromRgba({
			imageBuffer: imgBuf,
			sourceWidth,
			sourceHeight,
			targetWidth,
			targetHeight,
		});
	} finally {
		if (existsSync(framePath)) {
			await unlink(framePath).catch(() => undefined);
		}
	}
}
