export const CINEMA_ART_STYLES = [
	"none",
	"shutter-drag",
	"dream-trail",
	"prism-chromatic",
	"film-halation",
	"spotlight-dof",
	"anamorphic-scope",
] as const;

export type CinemaArtStyle = (typeof CINEMA_ART_STYLES)[number];

/**
 * Resolves FFmpeg artistic film & optical lens filters while preserving BT.709 color balance.
 * Note: `film-halation` uses real highlight isolation + Gaussian bloom + `blend=all_mode=screen`,
 * and `spotlight-dof` computes a soft perimeter depth-of-field blur around the center focal zone.
 */
export function resolveCinemaArtFilters({
	artStyle = "none",
}: {
	artStyle?: CinemaArtStyle | string;
}): string[] {
	switch (artStyle) {
		case "shutter-drag":
			// Poetic slow-shutter frame blending reminiscent of Wong Kar-wai step-printing.
			return ["tmix=frames=3:weights='1 2 4'"];
		case "dream-trail":
			// Highlight persistence trail ideal for sparks, candlelight, and bokeh movement.
			return ["lagfun=decay=0.86:planes=7"];
		case "prism-chromatic":
			// Subtle luxury optical RGB dispersion around edges.
			return ["rgbashift=rh=4:bv=-4:rv=1:gh=-1"];
		case "film-halation":
			// True analog highlight halation: isolate bright highlights -> bloom blur -> luma-only screen blend (U/V chroma 100% preserved).
			return [
				"split[fh_base][fh_hi];[fh_hi]lutyuv=y='max(val-175,0)*2.2':u=128:v=128,gblur=sigma=9:steps=2[fh_glow];[fh_base][fh_glow]blend=c0_mode=screen:c0_opacity=0.45:c1_expr=A:c2_expr=A,unsharp=3:3:0.30:3:3:0.0",
			];
		case "spotlight-dof":
			// Depth-of-field radial spotlight: sharp center hero zone smoothly transitioning into soft blurred edges.
			return [
				"split=2[dof_a][dof_b];[dof_b]boxblur=8:2[dof_blur];[dof_a][dof_blur]blend=all_expr='A*(1-min(1,max(0,(hypot((X-W/2)/(W*0.42),(Y-H/2)/(H*0.38))-0.45)*1.4)))+B*min(1,max(0,(hypot((X-W/2)/(W*0.42),(Y-H/2)/(H*0.38))-0.45)*1.4))'",
			];
		case "anamorphic-scope":
			// Optical barrel curvature + subtle lateral chroma separation.
			return ["lenscorrection=k1=-0.06:k2=0.015", "rgbashift=rh=2:bh=-2"];
		default:
			return [];
	}
}

/**
 * Builds subtle cinema letterbox bars preserving target frame dimensions cleanly.
 */
export function buildCinemaBarsFilter({
	width,
	height,
}: {
	width: number;
	height: number;
}): string {
	const safeW = Math.max(64, Math.floor(width / 2) * 2);
	const safeH = Math.max(64, Math.floor(height / 2) * 2);
	const barHeight = Math.max(8, Math.round(safeH * 0.085));
	return `drawbox=x=0:y=0:w=${safeW}:h=${barHeight}:color=black:t=fill,drawbox=x=0:y=${safeH - barHeight}:w=${safeW}:h=${barHeight}:color=black:t=fill`;
}
