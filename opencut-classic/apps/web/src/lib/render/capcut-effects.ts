import {
	resolveSystemFontFile,
	type XfadeTransitionType,
} from "@/lib/render/video-factory-filters";

export const CAPCUT_EFFECT_IDS = [
	"none",
	"sharpen-hd",
	"flash-in",
	"cinematic-glow",
	"shake-beat",
	"glitch-rgb",
	"bw-dramatic",
	"dreamy-soft",
	"vignette-soft",
] as const;

export type CapCutEffectId = (typeof CAPCUT_EFFECT_IDS)[number];

export const CAPCUT_ZOOM_IDS = [
	"none",
	"slow-in",
	"slow-out",
	"punch-in",
	"pan-left",
	"pan-right",
	"dolly-tilt-up",
	"dolly-tilt-down",
	"ken-burns-diagonal",
	"whip-zoom-in",
	"float-handheld",
	"orbit-drift",
	"pan-tilt-roll",
] as const;

export type SegmentZoomType = (typeof CAPCUT_ZOOM_IDS)[number];

const LEGACY_EFFECT_ALIASES: Record<string, CapCutEffectId> = {
	"shake-impact": "shake-beat",
	"film-warm": "cinematic-glow",
	"slow-zoom-glow": "dreamy-soft",
};

/** Normalize canonical CapCut effect IDs including legacy v3.4 aliases. */
export function normalizeCapCutEffectId({
	effect = "none",
}: {
	effect?: string;
}): CapCutEffectId {
	if (effect in LEGACY_EFFECT_ALIASES) {
		return LEGACY_EFFECT_ALIASES[effect];
	}
	for (const id of CAPCUT_EFFECT_IDS) {
		if (id === effect) return id;
	}
	return "none";
}

export interface CapCutSegmentSpec {
	start: number;
	end: number;
	speed?: number;
	speedCurve?: string;
	zoom?: SegmentZoomType | string;
	effect?: CapCutEffectId | string;
	transition?: XfadeTransitionType | string;
	transitionDuration?: number;
	label?: string;
	volume?: number;
	reverse?: boolean;
	boomerang?: boolean;
	freezeSeconds?: number;
}

export const HOOK_TITLE_STYLES = [
	"YellowImpact",
	"WhiteBox",
	"NeonBadge",
	"GoldLuxury",
] as const;

export const HOOK_TITLE_ANIMATIONS = [
	"pop-bounce",
	"slide-up",
	"fade",
	"none",
] as const;

export interface HookTitleSpec {
	text: string;
	start?: number;
	end?: number;
	style?: (typeof HOOK_TITLE_STYLES)[number] | string;
	animation?: (typeof HOOK_TITLE_ANIMATIONS)[number] | string;
}

export function sanitizeDrawtextText({ text }: { text: string }): string {
	return text
		.trim()
		.replaceAll("\\", "")
		.replaceAll(":", " ")
		.replaceAll("'", "")
		.replaceAll(";", "")
		.slice(0, 72);
}

/**
 * Resolves FFmpeg visual effect filters for a segment or clip without altering
 * baseline video colors unless an artistic effect explicitly calls for it.
 */
export function resolveCapCutSegmentEffectFilters({
	effect = "none",
	durationSeconds = 3,
	width,
	height,
}: {
	effect?: CapCutEffectId | string;
	durationSeconds?: number;
	width?: number;
	height?: number;
}): string[] {
	const safeDur = Math.max(0.5, durationSeconds);
	const canonical = normalizeCapCutEffectId({ effect });

	switch (canonical) {
		case "sharpen-hd":
			return ["unsharp=5:5:0.75:5:5:0.0"];
		case "flash-in": {
			const flashWindow = Math.min(0.28, safeDur * 0.4).toFixed(2);
			return [
				`eq=brightness='if(lt(t,${flashWindow}),0.55*(1-t/${flashWindow}),0)'`,
			];
		}
		case "cinematic-glow":
			return ["unsharp=3:3:-0.35:3:3:0.0", "vignette=PI/5"];
		case "shake-beat": {
			const shakeEnd = Math.min(0.45, safeDur * 0.5).toFixed(2);
			const targetScale =
				typeof width === "number" &&
				typeof height === "number" &&
				width > 0 &&
				height > 0
					? `scale=${Math.floor(width / 2) * 2}:${Math.floor(height / 2) * 2}:flags=bilinear`
					: "scale=trunc(round(iw/0.95)/2)*2:trunc(round(ih/0.95)/2)*2:flags=bilinear";
			return [
				`crop=iw*0.95:ih*0.95:'if(lt(t,${shakeEnd}),(iw*0.025)+sin(t*55)*(iw*0.015),iw*0.025)':'if(lt(t,${shakeEnd}),(ih*0.025)+cos(t*48)*(ih*0.015),ih*0.025)'`,
				targetScale,
				"setsar=1",
			];
		}
		case "glitch-rgb":
			return ["rgbashift=rh=-4:bh=4:rv=1:bv=-1"];
		case "bw-dramatic":
			return ["hue=s=0", "eq=contrast=1.15"];
		case "dreamy-soft":
			return ["gblur=sigma=0.8", "eq=brightness=0.04"];
		case "vignette-soft":
			return ["vignette=PI/5"];
		default:
			return [];
	}
}

/**
 * Builds a fast per-frame FFmpeg zoom/pan filter for an already trimmed segment.
 * Uses `scale=eval=frame` + fixed `crop` + `setsar=1` which renders >20x faster than
 * `zoompan` on full-HD multi-segment timelines while keeping smooth motion.
 */
export function resolveSegmentZoomExpression({
	zoom = "none",
	durationSeconds,
	width,
	height,
	fps = 30,
}: {
	zoom?: SegmentZoomType | string;
	durationSeconds: number;
	width: number;
	height: number;
	fps?: number;
}): string | null {
	if (!zoom || zoom === "none") return null;

	const frames = Math.max(15, Math.round(durationSeconds * fps));
	const w = Math.max(2, Math.floor(width / 2) * 2);
	const h = Math.max(2, Math.floor(height / 2) * 2);
	const panW = Math.floor((w * 1.1) / 2) * 2;
	const panH = Math.floor((h * 1.1) / 2) * 2;

	switch (zoom) {
		case "slow-in":
			return `scale=w='trunc(${w}*min(1.12,1.0+0.12*n/${frames})/2)*2':h='trunc(${h}*min(1.12,1.0+0.12*n/${frames})/2)*2':eval=frame:flags=bilinear,crop=${w}:${h}:(iw-ow)/2:(ih-oh)/2,setsar=1`;
		case "slow-out":
			return `scale=w='trunc(${w}*max(1.0,1.12-0.12*n/${frames})/2)*2':h='trunc(${h}*max(1.0,1.12-0.12*n/${frames})/2)*2':eval=frame:flags=bilinear,crop=${w}:${h}:(iw-ow)/2:(ih-oh)/2,setsar=1`;
		case "punch-in": {
			const punchFrames = Math.max(8, Math.min(24, frames));
			return `scale=w='trunc(${w}*if(lt(n,${punchFrames}),1.0+0.20*(n/${punchFrames}),1.20)/2)*2':h='trunc(${h}*if(lt(n,${punchFrames}),1.0+0.20*(n/${punchFrames}),1.20)/2)*2':eval=frame:flags=bilinear,crop=${w}:${h}:(iw-ow)/2:(ih-oh)/2,setsar=1`;
		}
		case "pan-left":
			return `scale=${panW}:${panH}:flags=bilinear,crop=${w}:${h}:'(iw-ow)*(1-min(1,n/${frames}))':'(ih-oh)/2',setsar=1`;
		case "pan-right":
			return `scale=${panW}:${panH}:flags=bilinear,crop=${w}:${h}:'(iw-ow)*min(1,n/${frames})':'(ih-oh)/2',setsar=1`;
		case "dolly-tilt-up":
			return `scale=${panW}:${panH}:flags=bilinear,crop=${w}:${h}:'(iw-ow)/2':'(ih-oh)*(1-min(1,n/${frames}))',setsar=1`;
		case "dolly-tilt-down":
			return `scale=${panW}:${panH}:flags=bilinear,crop=${w}:${h}:'(iw-ow)/2':'(ih-oh)*min(1,n/${frames})',setsar=1`;
		case "ken-burns-diagonal": {
			const diagW = Math.floor((w * 1.14) / 2) * 2;
			const diagH = Math.floor((h * 1.14) / 2) * 2;
			return `scale=${diagW}:${diagH}:flags=bilinear,crop=${w}:${h}:'(iw-ow)*min(1,n/${frames})':'(ih-oh)*(1-min(1,n/${frames}))',setsar=1`;
		}
		case "whip-zoom-in": {
			const whipFrames = Math.max(8, Math.min(18, frames));
			return `scale=w='trunc(${w}*(1.0+0.18*(1-exp(-4.5*min(1,n/${whipFrames}))))/2)*2':h='trunc(${h}*(1.0+0.18*(1-exp(-4.5*min(1,n/${whipFrames}))))/2)*2':eval=frame:flags=bilinear,crop=${w}:${h}:(iw-ow)/2:(ih-oh)/2,setsar=1`;
		}
		case "float-handheld": {
			const floatW = Math.floor((w * 1.06) / 2) * 2;
			const floatH = Math.floor((h * 1.06) / 2) * 2;
			return `scale=${floatW}:${floatH}:flags=bilinear,crop=${w}:${h}:'(iw-ow)*(0.5+0.42*sin(n*0.08))':'(ih-oh)*(0.5+0.42*cos(n*0.06))',setsar=1`;
		}
		case "orbit-drift": {
			const orbW = Math.floor((w * 1.12) / 2) * 2;
			const orbH = Math.floor((h * 1.12) / 2) * 2;
			return `scale=${orbW}:${orbH}:flags=bilinear,crop=${w}:${h}:'(iw-ow)*(0.5+0.46*sin(2*PI*n/${frames}))':'(ih-oh)*(0.5-0.46*cos(2*PI*n/${frames}))',setsar=1`;
		}
		case "pan-tilt-roll": {
			const rollW = Math.floor((w * 1.14) / 2) * 2;
			const rollH = Math.floor((h * 1.14) / 2) * 2;
			return `scale=${rollW}:${rollH}:flags=bilinear,rotate='0.038*sin(2*PI*n/${frames})':ow=${rollW}:oh=${rollH}:fillcolor=black,crop=${w}:${h}:(iw-ow)/2:(ih-oh)/2,setsar=1`;
		}
		default:
			return null;
	}
}

/**
 * Renders an animated top hook title bar in CapCut style for opening hooks.
 */
export function buildHookTitleDrawtextFilter({
	hookTitle,
}: {
	hookTitle?: HookTitleSpec | null;
}): string | null {
	if (!hookTitle || !hookTitle.text?.trim()) return null;
	const safe = sanitizeDrawtextText({ text: hookTitle.text });
	if (!safe) return null;

	const start = Math.max(0, hookTitle.start ?? 0);
	const end = Math.max(start + 0.5, hookTitle.end ?? start + 3.0);
	const fontFile = resolveSystemFontFile();
	const fontArg = fontFile ? `fontfile='${fontFile}':` : "";

	const style = hookTitle.style ?? "YellowImpact";
	const colors =
		style === "WhiteBox"
			? "fontsize=46:fontcolor=black:box=1:boxcolor=white@0.92:boxborderw=18"
			: style === "NeonBadge"
				? "fontsize=46:fontcolor=#22d3ee:borderw=4:bordercolor=black:box=1:boxcolor=#0f172a@0.85:boxborderw=16"
				: "fontsize=48:fontcolor=#facc15:borderw=4:bordercolor=black:box=1:boxcolor=black@0.72:boxborderw=16";

	return `drawtext=${fontArg}text='${safe}':${colors}:x=(w-tw)/2:y=h*0.11:enable='between(t,${start.toFixed(2)},${end.toFixed(2)})'`;
}
