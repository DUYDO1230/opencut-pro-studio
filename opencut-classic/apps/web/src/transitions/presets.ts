import type {
	ElementAnimations,
	NormalizedCubicBezier,
	ScalarAnimationKey,
	ScalarChannel,
} from "@/animation/types";
import type { MediaTime } from "@/wasm";

export const TICKS_PER_SECOND_CONST = 120_000;

export type TransitionPresetId =
	| "fade-in"
	| "fade-out"
	| "dissolve-both"
	| "zoom-punch-in"
	| "overshoot-pop"
	| "slide-in-left"
	| "ken-burns-zoom"
	| "pop-bounce"
	| "slide-right-whip"
	| "slide-up-reveal";

export interface TransitionPreset {
	id: TransitionPresetId;
	name: string;
	category: "In" | "Out" | "Combo";
	desc: string;
	bezierName: string;
	gradient: string;
	curve: NormalizedCubicBezier;
}

export const AE_BEZIER_CURVES: Record<string, NormalizedCubicBezier> = {
	EasyEase: [0.33, 0, 0.67, 1],
	FastStartSlowEnd: [0.12, 0.85, 0.35, 1],
	Overshoot: [0.34, 1.56, 0.64, 1],
	SmoothEaseOut: [0.22, 1, 0.36, 1],
};

export const TRANSITION_PRESETS: TransitionPreset[] = [
	{
		id: "fade-in",
		name: "Fade In (EasyEase)",
		category: "In",
		desc: "Smooth opacity reveal using After Effects F9 EasyEase curve",
		bezierName: "EasyEase",
		gradient: "from-slate-800 via-sky-600 to-cyan-400",
		curve: AE_BEZIER_CURVES.EasyEase,
	},
	{
		id: "fade-out",
		name: "Fade Out (EasyEase)",
		category: "Out",
		desc: "Silky opacity fade to black at clip end",
		bezierName: "EasyEase",
		gradient: "from-cyan-500 via-slate-700 to-zinc-950",
		curve: AE_BEZIER_CURVES.EasyEase,
	},
	{
		id: "dissolve-both",
		name: "Cross Dissolve (In + Out)",
		category: "Combo",
		desc: "Balanced fade in and fade out for seamless B-Roll cuts",
		bezierName: "EasyEase",
		gradient: "from-zinc-900 via-indigo-500 to-zinc-900",
		curve: AE_BEZIER_CURVES.EasyEase,
	},
	{
		id: "zoom-punch-in",
		name: "Zoom Punch (FastStart)",
		category: "In",
		desc: "Snappy TikTok scale punch from 1.28x down to 1.0x",
		bezierName: "FastStartSlowEnd",
		gradient: "from-amber-500 via-orange-600 to-rose-600",
		curve: AE_BEZIER_CURVES.FastStartSlowEnd,
	},
	{
		id: "overshoot-pop",
		name: "Overshoot Pop (Elastic)",
		category: "In",
		desc: "Scales up from 0.7x past target with EffectCraft bounce",
		bezierName: "Overshoot",
		gradient: "from-fuchsia-600 via-pink-500 to-amber-400",
		curve: AE_BEZIER_CURVES.Overshoot,
	},
	{
		id: "slide-in-left",
		name: "Slide In Left (Smooth)",
		category: "In",
		desc: "Glides cleanly from left off-center with damped deceleration",
		bezierName: "SmoothEaseOut",
		gradient: "from-emerald-600 via-teal-500 to-sky-500",
		curve: AE_BEZIER_CURVES.SmoothEaseOut,
	},
	{
		id: "ken-burns-zoom",
		name: "Ken Burns Slow Push (AI)",
		category: "Combo",
		desc: "Documentary cinematic push from 1.0x to 1.12x across entire clip",
		bezierName: "SmoothEaseOut",
		gradient: "from-indigo-700 via-blue-600 to-cyan-500",
		curve: AE_BEZIER_CURVES.SmoothEaseOut,
	},
	{
		id: "pop-bounce",
		name: "Pop Bounce (Hormozi)",
		category: "In",
		desc: "Ultra-punchy 0.6x -> 1.0x elastic snap ideal for hooks & graphics",
		bezierName: "Overshoot",
		gradient: "from-rose-600 via-fuchsia-500 to-violet-500",
		curve: AE_BEZIER_CURVES.Overshoot,
	},
	{
		id: "slide-right-whip",
		name: "Whip Right (FastStart)",
		category: "In",
		desc: "High-velocity right-to-center whip pan entrance",
		bezierName: "FastStartSlowEnd",
		gradient: "from-orange-600 via-amber-500 to-yellow-400",
		curve: AE_BEZIER_CURVES.FastStartSlowEnd,
	},
	{
		id: "slide-up-reveal",
		name: "Slide Up Reveal",
		category: "In",
		desc: "Lower-third vertical slide + opacity reveal with SmoothEaseOut",
		bezierName: "SmoothEaseOut",
		gradient: "from-teal-600 via-emerald-500 to-lime-400",
		curve: AE_BEZIER_CURVES.SmoothEaseOut,
	},
];

function isMediaTimeTick(value: number): value is MediaTime {
	return Number.isInteger(value);
}

export function asMediaTime({ ticks }: { ticks: number }): MediaTime {
	const rounded = Math.max(0, Math.round(ticks));
	if (!isMediaTimeTick(rounded)) {
		throw new Error(`Invalid MediaTime ticks: ${ticks}`);
	}
	return rounded;
}

function toTicks({ seconds }: { seconds: number }): MediaTime {
	return asMediaTime({ ticks: seconds * TICKS_PER_SECOND_CONST });
}

function makeKeyId({ tag }: { tag: string }): string {
	return `trans_${tag}_${Math.random().toString(36).slice(2, 8)}`;
}

function buildBezierScalarChannel({
	segments,
}: {
	segments: Array<{
		startTime: MediaTime;
		endTime: MediaTime;
		startValue: number;
		endValue: number;
		curve: NormalizedCubicBezier;
	}>;
}): ScalarChannel {
	const keys: ScalarAnimationKey[] = [];

	for (let i = 0; i < segments.length; i++) {
		const seg = segments[i];
		const spanTime = Math.max(1, seg.endTime - seg.startTime);
		const spanValue = seg.endValue - seg.startValue;
		const [x1, y1, x2, y2] = seg.curve;

		const rightHandle = {
			dt: asMediaTime({ ticks: Math.round(spanTime * x1) }),
			dv: spanValue * y1,
		};
		const leftHandle = {
			dt: (() => {
				const rawDt = Math.round(spanTime * (x2 - 1));
				if (!isMediaTimeTick(rawDt)) throw new Error("Invalid dt");
				return rawDt;
			})(),
			dv: spanValue * (y2 - 1),
		};

		const existingStart = keys[keys.length - 1];
		if (existingStart && existingStart.time === seg.startTime) {
			existingStart.rightHandle = rightHandle;
			existingStart.segmentToNext = "bezier";
			existingStart.tangentMode = "broken";
		} else {
			keys.push({
				id: makeKeyId({ tag: `k${i}a` }),
				time: seg.startTime,
				value: seg.startValue,
				rightHandle,
				segmentToNext: "bezier",
				tangentMode: "broken",
			});
		}

		keys.push({
			id: makeKeyId({ tag: `k${i}b` }),
			time: seg.endTime,
			value: seg.endValue,
			leftHandle,
			segmentToNext: "linear",
			tangentMode: "broken",
		});
	}

	return { keys };
}

export function buildTransitionAnimations({
	presetId,
	clipDuration,
	transitionDurationSeconds,
	existing,
	baseOpacity = 1,
	baseScaleX = 1,
	baseScaleY = 1,
	basePositionX = 0,
	basePositionY = 0,
}: {
	presetId: TransitionPresetId;
	clipDuration: MediaTime;
	transitionDurationSeconds: number;
	existing?: ElementAnimations;
	baseOpacity?: number;
	baseScaleX?: number;
	baseScaleY?: number;
	basePositionX?: number;
	basePositionY?: number;
}): ElementAnimations {
	const next: ElementAnimations = { ...(existing ?? {}) };
	const maxTransitionTicks = asMediaTime({
		ticks: Math.max(1, Math.floor(clipDuration * 0.45)),
	});
	const reqTicks = toTicks({ seconds: transitionDurationSeconds });
	const dur = asMediaTime({ ticks: Math.min(reqTicks, maxTransitionTicks) });
	const endStart = asMediaTime({ ticks: Math.max(0, clipDuration - dur) });
	const zeroTime = asMediaTime({ ticks: 0 });

	switch (presetId) {
		case "fade-in": {
			next.opacity = buildBezierScalarChannel({
				segments: [
					{
						startTime: zeroTime,
						endTime: dur,
						startValue: 0,
						endValue: baseOpacity,
						curve: AE_BEZIER_CURVES.EasyEase,
					},
				],
			});
			break;
		}
		case "fade-out": {
			next.opacity = buildBezierScalarChannel({
				segments: [
					{
						startTime: endStart,
						endTime: clipDuration,
						startValue: baseOpacity,
						endValue: 0,
						curve: AE_BEZIER_CURVES.EasyEase,
					},
				],
			});
			break;
		}
		case "dissolve-both": {
			next.opacity = buildBezierScalarChannel({
				segments: [
					{
						startTime: zeroTime,
						endTime: dur,
						startValue: 0,
						endValue: baseOpacity,
						curve: AE_BEZIER_CURVES.EasyEase,
					},
					{
						startTime: endStart,
						endTime: clipDuration,
						startValue: baseOpacity,
						endValue: 0,
						curve: AE_BEZIER_CURVES.EasyEase,
					},
				],
			});
			break;
		}
		case "zoom-punch-in": {
			next["transform.scaleX"] = buildBezierScalarChannel({
				segments: [
					{
						startTime: zeroTime,
						endTime: dur,
						startValue: baseScaleX * 1.28,
						endValue: baseScaleX,
						curve: AE_BEZIER_CURVES.FastStartSlowEnd,
					},
				],
			});
			next["transform.scaleY"] = buildBezierScalarChannel({
				segments: [
					{
						startTime: zeroTime,
						endTime: dur,
						startValue: baseScaleY * 1.28,
						endValue: baseScaleY,
						curve: AE_BEZIER_CURVES.FastStartSlowEnd,
					},
				],
			});
			break;
		}
		case "overshoot-pop": {
			next["transform.scaleX"] = buildBezierScalarChannel({
				segments: [
					{
						startTime: zeroTime,
						endTime: dur,
						startValue: baseScaleX * 0.72,
						endValue: baseScaleX,
						curve: AE_BEZIER_CURVES.Overshoot,
					},
				],
			});
			next["transform.scaleY"] = buildBezierScalarChannel({
				segments: [
					{
						startTime: zeroTime,
						endTime: dur,
						startValue: baseScaleY * 0.72,
						endValue: baseScaleY,
						curve: AE_BEZIER_CURVES.Overshoot,
					},
				],
			});
			next.opacity = buildBezierScalarChannel({
				segments: [
					{
						startTime: zeroTime,
						endTime: asMediaTime({ ticks: Math.max(1, Math.round(dur * 0.5)) }),
						startValue: 0,
						endValue: baseOpacity,
						curve: AE_BEZIER_CURVES.FastStartSlowEnd,
					},
				],
			});
			break;
		}
		case "slide-in-left": {
			next["transform.positionX"] = buildBezierScalarChannel({
				segments: [
					{
						startTime: zeroTime,
						endTime: dur,
						startValue: basePositionX - 420,
						endValue: basePositionX,
						curve: AE_BEZIER_CURVES.SmoothEaseOut,
					},
				],
			});
			break;
		}
		case "ken-burns-zoom": {
			next["transform.scaleX"] = buildBezierScalarChannel({
				segments: [
					{
						startTime: zeroTime,
						endTime: clipDuration,
						startValue: baseScaleX,
						endValue: baseScaleX * 1.12,
						curve: AE_BEZIER_CURVES.SmoothEaseOut,
					},
				],
			});
			next["transform.scaleY"] = buildBezierScalarChannel({
				segments: [
					{
						startTime: zeroTime,
						endTime: clipDuration,
						startValue: baseScaleY,
						endValue: baseScaleY * 1.12,
						curve: AE_BEZIER_CURVES.SmoothEaseOut,
					},
				],
			});
			break;
		}
		case "pop-bounce": {
			next["transform.scaleX"] = buildBezierScalarChannel({
				segments: [
					{
						startTime: zeroTime,
						endTime: dur,
						startValue: baseScaleX * 0.6,
						endValue: baseScaleX,
						curve: AE_BEZIER_CURVES.Overshoot,
					},
				],
			});
			next["transform.scaleY"] = buildBezierScalarChannel({
				segments: [
					{
						startTime: zeroTime,
						endTime: dur,
						startValue: baseScaleY * 0.6,
						endValue: baseScaleY,
						curve: AE_BEZIER_CURVES.Overshoot,
					},
				],
			});
			next.opacity = buildBezierScalarChannel({
				segments: [
					{
						startTime: zeroTime,
						endTime: asMediaTime({ ticks: Math.max(1, Math.round(dur * 0.35)) }),
						startValue: 0,
						endValue: baseOpacity,
						curve: AE_BEZIER_CURVES.FastStartSlowEnd,
					},
				],
			});
			break;
		}
		case "slide-right-whip": {
			next["transform.positionX"] = buildBezierScalarChannel({
				segments: [
					{
						startTime: zeroTime,
						endTime: dur,
						startValue: basePositionX + 420,
						endValue: basePositionX,
						curve: AE_BEZIER_CURVES.FastStartSlowEnd,
					},
				],
			});
			break;
		}
		case "slide-up-reveal": {
			next["transform.positionY"] = buildBezierScalarChannel({
				segments: [
					{
						startTime: zeroTime,
						endTime: dur,
						startValue: basePositionY + 260,
						endValue: basePositionY,
						curve: AE_BEZIER_CURVES.SmoothEaseOut,
					},
				],
			});
			next.opacity = buildBezierScalarChannel({
				segments: [
					{
						startTime: zeroTime,
						endTime: asMediaTime({ ticks: Math.max(1, Math.round(dur * 0.65)) }),
						startValue: 0,
						endValue: baseOpacity,
						curve: AE_BEZIER_CURVES.SmoothEaseOut,
					},
				],
			});
			break;
		}
	}

	return next;
}

const TRANSITION_MANAGED_PATHS = [
	"opacity",
	"transform.scaleX",
	"transform.scaleY",
	"transform.positionX",
	"transform.positionY",
] as const;

export function clearTransitionAnimations({
	existing,
}: {
	existing: ElementAnimations | undefined;
}): ElementAnimations | undefined {
	if (!existing) return undefined;
	const next: ElementAnimations = { ...existing };
	for (const path of TRANSITION_MANAGED_PATHS) {
		delete next[path];
	}
	return Object.keys(next).length > 0 ? next : undefined;
}
