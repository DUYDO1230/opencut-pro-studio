import { existsSync } from "node:fs";

export type VideoFitMode = "contain" | "crop" | "blur-fill" | "auto-reframe";

export type FilmLookPreset =
	| "none"
	| "KodakPortra"
	| "FujiVelvia"
	| "Cinestill800T";

export type XfadeTransitionType =
	| "cut"
	| "fade"
	| "fadeblack"
	| "fadewhite"
	| "wipeleft"
	| "wiperight"
	| "slideup"
	| "slidedown"
	| "smoothleft"
	| "smoothright"
	| "smoothup"
	| "smoothdown"
	| "zoomin"
	| "circleopen"
	| "radial"
	| "pixelize"
	| "dissolve";

export type WatermarkPosition =
	| "top-left"
	| "top-right"
	| "bottom-left"
	| "bottom-right";

export const CAPCUT_TRANSITION_IDS: readonly XfadeTransitionType[] = [
	"cut",
	"fade",
	"fadeblack",
	"fadewhite",
	"wipeleft",
	"wiperight",
	"slideup",
	"slidedown",
	"smoothleft",
	"smoothright",
	"smoothup",
	"smoothdown",
	"zoomin",
	"circleopen",
	"radial",
	"pixelize",
	"dissolve",
] as const;

export function sanitizeXfadeType({
	transitionType,
}: {
	transitionType?: string;
}): XfadeTransitionType {
	for (const candidate of CAPCUT_TRANSITION_IDS) {
		if (candidate === transitionType) {
			return candidate;
		}
	}
	return "fade";
}

export function buildSmartFramingFilter({
	inputLabel,
	outputLabel,
	width,
	height,
	fitMode = "contain",
	suffixFilters = [],
	smartCropRect,
}: {
	inputLabel: string;
	outputLabel: string;
	width: number;
	height: number;
	fitMode?: VideoFitMode | string;
	suffixFilters?: string[];
	smartCropRect?: { x: number; y: number; width: number; height: number };
}): string {
	const tail = suffixFilters.length > 0 ? `,${suffixFilters.join(",")}` : "";

	if (fitMode === "auto-reframe" && smartCropRect && smartCropRect.width > 8 && smartCropRect.height > 8) {
		return `[${inputLabel}]crop=${smartCropRect.width}:${smartCropRect.height}:${smartCropRect.x}:${smartCropRect.y},scale=${width}:${height}:flags=lanczos,setsar=1,format=yuv420p${tail}[${outputLabel}]`;
	}

	if (fitMode === "crop" || fitMode === "auto-reframe") {
		return `[${inputLabel}]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,format=yuv420p${tail}[${outputLabel}]`;
	}

	if (fitMode === "blur-fill") {
		const uid = outputLabel.replaceAll(/[^a-zA-Z0-9]/g, "");
		return [
			`[${inputLabel}]split[bf_bg_${uid}][bf_fg_${uid}]`,
			`[bf_bg_${uid}]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=25:3[bf_blur_${uid}]`,
			`[bf_fg_${uid}]scale=${width}:${height}:force_original_aspect_ratio=decrease[bf_main_${uid}]`,
			`[bf_blur_${uid}][bf_main_${uid}]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p${tail}[${outputLabel}]`,
		].join(";");
	}

	return `[${inputLabel}]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,format=yuv420p${tail}[${outputLabel}]`;
}

export function resolveFilmLookFilters({
	filmLook = "none",
	vignette = false,
	filmGrain = false,
}: {
	filmLook?: FilmLookPreset | string;
	vignette?: boolean;
	filmGrain?: boolean;
}): string[] {
	const filters: string[] = [];

	switch (filmLook) {
		case "KodakPortra":
			filters.push(
				"colorbalance=rs=0.05:gs=0.01:bs=-0.04:rm=0.03:bm=-0.03:rh=0.04:bh=-0.02",
				"eq=saturation=1.08:contrast=1.04",
			);
			break;
		case "FujiVelvia":
			filters.push(
				"eq=saturation=1.28:contrast=1.14",
				"colorbalance=gs=0.03:gm=0.02:bh=0.03",
			);
			break;
		case "Cinestill800T":
			filters.push(
				"colorbalance=rs=-0.05:gs=0.02:bs=0.08:rm=-0.04:bm=0.06:rh=0.06:bh=-0.03",
				"eq=contrast=1.10:saturation=1.05",
			);
			break;
		default:
			break;
	}

	if (vignette) {
		filters.push("vignette=PI/4");
	}
	if (filmGrain) {
		filters.push("noise=alls=7:allf=t+u");
	}

	return filters;
}

export function buildSpeedFilterParts({
	speed = 1,
}: {
	speed?: number;
}): {
	videoFilter: string | null;
	audioFilters: string[];
	clampedSpeed: number;
} {
	const clampedSpeed = Math.max(0.5, Math.min(3.0, Number.isFinite(speed) ? speed : 1));
	if (Math.abs(clampedSpeed - 1) < 0.02) {
		return { videoFilter: null, audioFilters: [], clampedSpeed: 1 };
	}

	const ptsFactor = (1 / clampedSpeed).toFixed(4);
	const audioFilters: string[] = [];
	let rem = clampedSpeed;
	while (rem > 2.0) {
		audioFilters.push("atempo=2.0");
		rem /= 2.0;
	}
	while (rem < 0.5) {
		audioFilters.push("atempo=0.5");
		rem /= 0.5;
	}
	audioFilters.push(`atempo=${rem.toFixed(2)}`);

	return {
		videoFilter: `setpts=${ptsFactor}*PTS`,
		audioFilters,
		clampedSpeed,
	};
}

export function resolveSystemFontFile(): string | null {
	const candidates = [
		"C:\\Windows\\Fonts\\arial.ttf",
		"C:\\Windows\\Fonts\\segoeui.ttf",
		"/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
		"/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
	];
	for (const p of candidates) {
		if (existsSync(p)) {
			return p.replaceAll("\\", "/").replaceAll(":", "\\:");
		}
	}
	return null;
}

export function buildWatermarkDrawtextFilter({
	text,
	position = "bottom-right",
}: {
	text: string;
	position?: WatermarkPosition | string;
}): string | null {
	const safe = text
		.trim()
		.replaceAll(":", " ")
		.replaceAll("'", "")
		.replaceAll("\\", "")
		.replaceAll(";", "")
		.slice(0, 60);
	if (!safe) return null;

	const coords =
		position === "top-left"
			? "x=36:y=42"
			: position === "top-right"
				? "x=w-tw-36:y=42"
				: position === "bottom-left"
					? "x=36:y=h-th-48"
					: "x=w-tw-36:y=h-th-48";

	const fontFile = resolveSystemFontFile();
	const fontArg = fontFile ? `fontfile='${fontFile}':` : "";
	return `drawtext=${fontArg}text='${safe}':fontsize=30:fontcolor=white@0.75:borderw=2:bordercolor=black@0.55:${coords}`;
}
