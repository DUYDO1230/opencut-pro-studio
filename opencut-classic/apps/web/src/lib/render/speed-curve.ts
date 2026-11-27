export const SPEED_CURVE_PRESETS = [
	"none",
	"montage",
	"hero",
	"bullet",
	"jump-cut",
	"flash-in",
	"flash-out",
] as const;

export type SpeedCurvePreset = (typeof SPEED_CURVE_PRESETS)[number];

interface SpeedNode {
	progress: number;
	speed: number;
}

const SPEED_CURVE_MAP: Record<Exclude<SpeedCurvePreset, "none">, SpeedNode[]> = {
	montage: [
		{ progress: 0, speed: 2.2 },
		{ progress: 0.22, speed: 0.65 },
		{ progress: 0.55, speed: 0.65 },
		{ progress: 0.8, speed: 2.4 },
		{ progress: 1, speed: 1.2 },
	],
	hero: [
		{ progress: 0, speed: 1.0 },
		{ progress: 0.3, speed: 2.6 },
		{ progress: 0.55, speed: 0.45 },
		{ progress: 0.82, speed: 2.5 },
		{ progress: 1, speed: 1.0 },
	],
	bullet: [
		{ progress: 0, speed: 2.8 },
		{ progress: 0.28, speed: 0.4 },
		{ progress: 0.72, speed: 0.4 },
		{ progress: 1, speed: 2.8 },
	],
	"jump-cut": [
		{ progress: 0, speed: 1.8 },
		{ progress: 0.4, speed: 0.75 },
		{ progress: 0.65, speed: 2.3 },
		{ progress: 1, speed: 0.85 },
	],
	"flash-in": [
		{ progress: 0, speed: 3.0 },
		{ progress: 0.35, speed: 1.0 },
		{ progress: 1, speed: 1.0 },
	],
	"flash-out": [
		{ progress: 0, speed: 1.0 },
		{ progress: 0.65, speed: 1.0 },
		{ progress: 1, speed: 3.0 },
	],
};

export function sanitizeSpeedCurvePreset({
	curve,
}: {
	curve?: string;
}): SpeedCurvePreset {
	for (const preset of SPEED_CURVE_PRESETS) {
		if (preset === curve) return preset;
	}
	return "none";
}

function sampleInstantSpeed({
	nodes,
	u,
}: {
	nodes: SpeedNode[];
	u: number;
}): number {
	const clamped = Math.max(0, Math.min(1, u));
	for (let i = 0; i < nodes.length - 1; i++) {
		const a = nodes[i];
		const b = nodes[i + 1];
		if (clamped >= a.progress && clamped <= b.progress) {
			const span = Math.max(1e-4, b.progress - a.progress);
			const local = (clamped - a.progress) / span;
			// Cosine smoothstep for silky CapCut-style velocity curves
			const smooth = (1 - Math.cos(Math.PI * local)) / 2;
			return a.speed + (b.speed - a.speed) * smooth;
		}
	}
	return nodes[nodes.length - 1]?.speed ?? 1;
}

/** Numerically integrates inverse speed (1 / v(u)) to build monotonic output time map. */
function buildOutputTimeSamples({
	curve,
	durationSeconds,
	steps = 10,
}: {
	curve: Exclude<SpeedCurvePreset, "none">;
	durationSeconds: number;
	steps?: number;
}): { inTimes: number[]; outTimes: number[] } {
	const nodes = SPEED_CURVE_MAP[curve];
	const du = 1 / steps;
	const dtIn = Math.max(0.1, durationSeconds) * du;
	const inTimes = [0];
	const outTimes = [0];
	let accOut = 0;

	for (let k = 0; k < steps; k++) {
		const uMid = (k + 0.5) * du;
		const v = Math.max(0.3, sampleInstantSpeed({ nodes, u: uMid }));
		accOut += dtIn / v;
		inTimes.push((k + 1) * dtIn);
		outTimes.push(accOut);
	}

	return { inTimes, outTimes };
}

/**
 * Estimates total output duration multiplier produced by a Velocity Speed Curve.
 */
export function estimateSpeedCurveDurationScale({
	curve,
}: {
	curve?: SpeedCurvePreset | string;
}): number {
	const clean = sanitizeSpeedCurvePreset({ curve });
	if (clean === "none") return 1;
	const { outTimes } = buildOutputTimeSamples({
		curve: clean,
		durationSeconds: 1,
		steps: 12,
	});
	return Math.round((outTimes[outTimes.length - 1] ?? 1) * 1000) / 1000;
}

/**
 * Builds an FFmpeg `setpts` piecewise linear-interpolated time-remapping filter
 * matching CapCut Speed Curve presets smoothly.
 */
export function buildSpeedCurveSetptsFilter({
	curve,
	durationSeconds,
}: {
	curve?: SpeedCurvePreset | string;
	durationSeconds: number;
}): string | null {
	const clean = sanitizeSpeedCurvePreset({ curve });
	if (clean === "none") return null;

	const safeDur = Math.max(0.4, durationSeconds);
	const { inTimes, outTimes } = buildOutputTimeSamples({
		curve: clean,
		durationSeconds: safeDur,
		steps: 8,
	});

	let expr = String(outTimes[outTimes.length - 1].toFixed(4));
	for (let i = inTimes.length - 2; i >= 0; i--) {
		const x0 = inTimes[i];
		const x1 = inTimes[i + 1];
		const y0 = outTimes[i];
		const y1 = outTimes[i + 1];
		const slope = (y1 - y0) / Math.max(1e-4, x1 - x0);
		const segExpr = `${y0.toFixed(4)}+${slope.toFixed(4)}*(T-${x0.toFixed(4)})`;
		expr = `if(lt(T,${x1.toFixed(4)}),${segExpr},${expr})`;
	}

	return `setpts='(${expr})/TB'`;
}
