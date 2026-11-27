import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import { writeFile } from "node:fs/promises";
import type { HookTitleSpec } from "@/lib/render/capcut-effects";

export interface RenderedTitlePngResult {
	pngPath: string;
	width: number;
	height: number;
	linesCount: number;
}

function wrapParagraphLines({
	ctx,
	text,
	maxWidth,
	maxLines = 3,
}: {
	ctx: SKRSContext2D;
	text: string;
	maxWidth: number;
	maxLines?: number;
}): string[] {
	const rawParagraphs = text
		.replaceAll("\r\n", "\n")
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean);

	const lines: string[] = [];
	for (const para of rawParagraphs) {
		const words = para.split(/\s+/).filter(Boolean);
		let current = "";
		for (const word of words) {
			const candidate = current ? `${current} ${word}` : word;
			if (ctx.measureText(candidate).width <= maxWidth || !current) {
				current = candidate;
			} else {
				lines.push(current);
				current = word;
				if (lines.length >= maxLines) break;
			}
		}
		if (current && lines.length < maxLines) {
			lines.push(current);
		}
		if (lines.length >= maxLines) break;
	}

	return lines.slice(0, maxLines);
}

function drawRoundedRectPath({
	ctx,
	x,
	y,
	w,
	h,
	radius,
}: {
	ctx: SKRSContext2D;
	x: number;
	y: number;
	w: number;
	h: number;
	radius: number;
}): void {
	const r = Math.min(radius, w / 2, h / 2);
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.lineTo(x + w - r, y);
	ctx.quadraticCurveTo(x + w, y, x + w, y + r);
	ctx.lineTo(x + w, y + h - r);
	ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
	ctx.lineTo(x + r, y + h);
	ctx.quadraticCurveTo(x, y + h, x, y + h - r);
	ctx.lineTo(x, y + r);
	ctx.quadraticCurveTo(x, y, x + r, y);
	ctx.closePath();
}

/**
 * Renders a crisp multi-line CapCut Hook Title card with Unicode & Color Emoji
 * support into a transparent RGBA PNG using MIT Skia (@napi-rs/canvas).
 */
export async function renderHookTitlePng({
	hookTitle,
	canvasWidth,
	canvasHeight,
	outputPath,
}: {
	hookTitle: HookTitleSpec;
	canvasWidth: number;
	canvasHeight: number;
	outputPath: string;
}): Promise<RenderedTitlePngResult> {
	const safeW = Math.max(320, Math.floor(canvasWidth / 2) * 2);
	const fontSize = Math.round(Math.max(26, Math.min(54, safeW * 0.056)));
	const lineHeight = Math.round(fontSize * 1.28);
	const padX = Math.round(fontSize * 0.85);
	const padY = Math.round(fontSize * 0.55);
	const marginX = Math.round(safeW * 0.08);
	const maxTextWidth = safeW - marginX * 2 - padX * 2;

	const measureCanvas = createCanvas(safeW, 120);
	const mCtx = measureCanvas.getContext("2d");
	const fontSpec = `800 ${fontSize}px "Segoe UI Emoji", "Segoe UI", "Arial", "DejaVu Sans", sans-serif`;
	mCtx.font = fontSpec;

	const lines = wrapParagraphLines({
		ctx: mCtx,
		text: hookTitle.text.trim().slice(0, 140),
		maxWidth: maxTextWidth,
		maxLines: 3,
	});
	const safeLines = lines.length > 0 ? lines : [hookTitle.text.trim().slice(0, 60)];

	let widestLine = 0;
	for (const line of safeLines) {
		widestLine = Math.max(widestLine, mCtx.measureText(line).width);
	}

	const boxW = Math.min(safeW - Math.round(safeW * 0.08), Math.ceil(widestLine + padX * 2));
	const boxH = safeLines.length * lineHeight + padY * 2;
	const shadowPad = 24;
	const cardHeight = Math.max(84, Math.ceil((boxH + shadowPad * 2) / 2) * 2);
	void canvasHeight;

	const canvas = createCanvas(safeW, cardHeight);
	const ctx = canvas.getContext("2d");
	ctx.font = fontSpec;
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";

	const boxX = Math.round((safeW - boxW) / 2);
	const boxY = Math.round((cardHeight - boxH) / 2);
	const style = hookTitle.style ?? "YellowImpact";

	ctx.save();
	ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
	ctx.shadowBlur = 16;
	ctx.shadowOffsetY = 5;
	drawRoundedRectPath({
		ctx,
		x: boxX,
		y: boxY,
		w: boxW,
		h: boxH,
		radius: 20,
	});

	if (style === "WhiteBox") {
		ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
		ctx.fill();
	} else if (style === "NeonBadge") {
		const grad = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
		grad.addColorStop(0, "rgba(15, 23, 42, 0.92)");
		grad.addColorStop(1, "rgba(30, 41, 59, 0.92)");
		ctx.fillStyle = grad;
		ctx.fill();
		ctx.lineWidth = 3;
		ctx.strokeStyle = "#22d3ee";
		ctx.stroke();
	} else if (style === "GoldLuxury") {
		const grad = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
		grad.addColorStop(0, "rgba(24, 18, 12, 0.88)");
		grad.addColorStop(1, "rgba(45, 30, 14, 0.88)");
		ctx.fillStyle = grad;
		ctx.fill();
		ctx.lineWidth = 3;
		ctx.strokeStyle = "#fbbf24";
		ctx.stroke();
	} else {
		ctx.fillStyle = "rgba(9, 9, 11, 0.78)";
		ctx.fill();
	}
	ctx.restore();

	const textFill =
		style === "WhiteBox"
			? "#111827"
			: style === "NeonBadge"
				? "#67e8f9"
				: style === "GoldLuxury"
					? "#fde68a"
					: "#facc15";
	const strokeColor = style === "WhiteBox" ? "rgba(255,255,255,0)" : "#09090b";

	const startY = boxY + padY + lineHeight / 2;
	for (let i = 0; i < safeLines.length; i++) {
		const cy = startY + i * lineHeight;
		if (style !== "WhiteBox") {
			ctx.lineWidth = Math.max(4, Math.round(fontSize * 0.14));
			ctx.lineJoin = "round";
			ctx.strokeStyle = strokeColor;
			ctx.strokeText(safeLines[i], safeW / 2, cy);
		}
		ctx.fillStyle = textFill;
		ctx.fillText(safeLines[i], safeW / 2, cy);
	}

	const pngBuf = canvas.toBuffer("image/png");
	await writeFile(outputPath, pngBuf);

	return {
		pngPath: outputPath,
		width: safeW,
		height: cardHeight,
		linesCount: safeLines.length,
	};
}

/**
 * Generates an FFmpeg overlay filter chain animating the rendered Hook Title PNG
 * with smooth spring entrance (`pop-bounce`, `slide-up`, or `fade`).
 */
export function buildAnimatedTitleOverlayFilter({
	baseVideoLabel,
	titleInputIndex,
	outputVideoLabel,
	hookTitle,
	canvasHeight,
}: {
	baseVideoLabel: string;
	titleInputIndex: number;
	outputVideoLabel: string;
	hookTitle: HookTitleSpec;
	canvasHeight: number;
}): string[] {
	const start = Math.max(0, hookTitle.start ?? 0);
	const end = Math.max(start + 0.6, hookTitle.end ?? start + 3.0);
	const s = start.toFixed(2);
	const e = end.toFixed(2);
	const outStart = Math.max(start + 0.15, end - 0.18).toFixed(2);
	const anim = hookTitle.animation ?? "pop-bounce";
	const anchorY = Math.round(canvasHeight * 0.08);
	const trimEnd = (end + 0.25).toFixed(2);

	const yExpr =
		anim === "slide-up"
			? `'round(${anchorY}+max(0,1-(t-${s})/0.28)*46)'`
			: anim === "pop-bounce"
				? `'round(${anchorY}-if(lt(t-${s},0.32),22*sin((t-${s})/0.32*PI)*exp(-(t-${s})*4.5),0))'`
				: String(anchorY);

	const fadeExpr =
		anim === "none"
			? ""
			: `,fade=t=in:st=${s}:d=0.14:alpha=1,fade=t=out:st=${outStart}:d=0.18:alpha=1`;

	return [
		`[${titleInputIndex}:v]format=rgba,trim=start=0:end=${trimEnd},setpts=PTS-STARTPTS${fadeExpr}[title_ov]`,
		`[${baseVideoLabel}][title_ov]overlay=x='(W-w)/2':y=${yExpr}:eof_action=pass:enable='between(t,${s},${e})'[${outputVideoLabel}]`,
	];
}
