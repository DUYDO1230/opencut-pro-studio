export const LAYOUT_MODES = [
	"single",
	"split-vertical",
	"split-horizontal",
	"grid-2x2",
	"pip",
] as const;

export type LayoutMode = (typeof LAYOUT_MODES)[number];

function cropFitExpr({
	inputLabel,
	outputLabel,
	w,
	h,
}: {
	inputLabel: string;
	outputLabel: string;
	w: number;
	h: number;
}): string {
	const safeW = Math.max(16, Math.floor(w / 2) * 2);
	const safeH = Math.max(16, Math.floor(h / 2) * 2);
	return `[${inputLabel}]scale=${safeW}:${safeH}:force_original_aspect_ratio=increase,crop=${safeW}:${safeH}:(iw-ow)/2:(ih-oh)/2,fps=30,settb=AVTB,setpts=PTS-STARTPTS[${outputLabel}]`;
}

/**
 * Builds an FFmpeg spatial multi-track layout stage (`split-vertical`,
 * `split-horizontal`, `grid-2x2`, or `pip` Picture-in-Picture) over normalized
 * video stream labels.
 */
export function buildMultiLayoutStageFilter({
	layoutMode = "single",
	inputLabels,
	outputLabel,
	width,
	height,
	durationSeconds = 3.0,
}: {
	layoutMode?: LayoutMode | string;
	inputLabels: string[];
	outputLabel: string;
	width: number;
	height: number;
	durationSeconds?: number;
}): string[] {
	const safeW = Math.max(64, Math.floor(width / 2) * 2);
	const safeH = Math.max(64, Math.floor(height / 2) * 2);
	const safeDur = Math.max(0.5, durationSeconds);

	if (inputLabels.length === 0 || layoutMode === "single") {
		if (inputLabels[0]) {
			return [`[${inputLabels[0]}]null[${outputLabel}]`];
		}
		return [`color=c=black:s=${safeW}x${safeH}:d=${safeDur.toFixed(2)}[${outputLabel}]`];
	}

	const pick = (idx: number) => inputLabels[idx % inputLabels.length];
	const parts: string[] = [];

	switch (layoutMode) {
		case "split-vertical": {
			const halfW = Math.max(32, Math.floor(safeW / 2 / 2) * 2);
			parts.push(
				cropFitExpr({ inputLabel: pick(0), outputLabel: "ly_sv_0", w: halfW, h: safeH }),
			);
			parts.push(
				cropFitExpr({ inputLabel: pick(1), outputLabel: "ly_sv_1", w: safeW - halfW, h: safeH }),
			);
			parts.push(
				`[ly_sv_0][ly_sv_1]hstack=inputs=2:shortest=1,setsar=1[${outputLabel}]`,
			);
			return parts;
		}
		case "split-horizontal": {
			const halfH = Math.max(32, Math.floor(safeH / 2 / 2) * 2);
			parts.push(
				cropFitExpr({ inputLabel: pick(0), outputLabel: "ly_sh_0", w: safeW, h: halfH }),
			);
			parts.push(
				cropFitExpr({ inputLabel: pick(1), outputLabel: "ly_sh_1", w: safeW, h: safeH - halfH }),
			);
			parts.push(
				`[ly_sh_0][ly_sh_1]vstack=inputs=2:shortest=1,setsar=1[${outputLabel}]`,
			);
			return parts;
		}
		case "grid-2x2": {
			const cellW = Math.max(32, Math.floor(safeW / 2 / 2) * 2);
			const cellH = Math.max(32, Math.floor(safeH / 2 / 2) * 2);
			for (let i = 0; i < 4; i++) {
				parts.push(
					cropFitExpr({
						inputLabel: pick(i),
						outputLabel: `ly_g_${i}`,
						w: cellW,
						h: cellH,
					}),
				);
			}
			parts.push(
				`[ly_g_0][ly_g_1][ly_g_2][ly_g_3]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0:shortest=1,scale=${safeW}:${safeH},setsar=1[${outputLabel}]`,
			);
			return parts;
		}
		case "pip": {
			const pipW = Math.max(80, Math.floor((safeW * 0.34) / 2) * 2);
			const pipH = Math.max(80, Math.floor((safeH * 0.34) / 2) * 2);
			const marginX = Math.max(16, Math.round(safeW * 0.04));
			const marginY = Math.max(24, Math.round(safeH * 0.08));
			parts.push(
				cropFitExpr({ inputLabel: pick(0), outputLabel: "ly_pip_main", w: safeW, h: safeH }),
			);
			parts.push(
				`[${pick(1)}]scale=${pipW}:${pipH}:force_original_aspect_ratio=increase,crop=${pipW}:${pipH}:(iw-ow)/2:(ih-oh)/2,pad=iw+8:ih+8:4:4:color=white@0.85,fps=30,settb=AVTB,setpts=PTS-STARTPTS[ly_pip_sub]`,
			);
			parts.push(
				`[ly_pip_main][ly_pip_sub]overlay=x=${safeW - pipW - 8 - marginX}:y=${safeH - pipH - 8 - marginY}:eof_action=pass:format=auto[${outputLabel}]`,
			);
			return parts;
		}
		default:
			return [`[${pick(0)}]null[${outputLabel}]`];
	}
}
