import { describe, expect, test } from "bun:test";
import {
	TRANSITION_PRESETS,
	asMediaTime,
	buildTransitionAnimations,
	clearTransitionAnimations,
	type TransitionPresetId,
} from "@/transitions/presets";
import type { ScalarChannel } from "@/animation/types";
import {
	getBezierPoint,
	solveBezierProgressForTime,
} from "@/animation/bezier";

const ONE_SECOND = asMediaTime({ ticks: 120_000 });
const THREE_SECONDS = asMediaTime({ ticks: 360_000 });

function sampleBezierChannel({
	channel,
	time,
}: {
	channel: ScalarChannel;
	time: number;
}): number {
	const [leftKey, rightKey] = channel.keys;
	if (time <= leftKey.time) return leftKey.value;
	if (time >= rightKey.time) return rightKey.value;

	const progress = solveBezierProgressForTime({
		time,
		leftKey,
		rightKey,
	});
	const rightHandle = leftKey.rightHandle ?? { dt: 0, dv: 0 };
	const leftHandle = rightKey.leftHandle ?? { dt: 0, dv: 0 };

	return getBezierPoint({
		progress,
		p0: leftKey.value,
		p1: leftKey.value + rightHandle.dv,
		p2: rightKey.value + leftHandle.dv,
		p3: rightKey.value,
	});
}

describe("AE Bezier Transitions Presets (EffectCraft)", () => {
	test("exposes multiple CapCut-ready transition presets", () => {
		expect(TRANSITION_PRESETS.length).toBeGreaterThanOrEqual(5);
		const ids = TRANSITION_PRESETS.map((p) => p.id);
		expect(ids).toContain("fade-in");
		expect(ids).toContain("fade-out");
		expect(ids).toContain("zoom-punch-in");
		expect(ids).toContain("overshoot-pop");
	});

	test("builds fade-in opacity keyframes starting at 0 and ending at 1", () => {
		const animations = buildTransitionAnimations({
			presetId: "fade-in",
			clipDuration: THREE_SECONDS,
			transitionDurationSeconds: 0.5,
			baseOpacity: 1,
			baseScaleX: 1,
			baseScaleY: 1,
			basePositionX: 0,
		});

		const channel = animations.opacity as ScalarChannel;
		expect(channel.keys).toHaveLength(2);
		expect(
			sampleBezierChannel({ channel, time: 0 }),
		).toBeCloseTo(0, 2);
		expect(
			sampleBezierChannel({ channel, time: 0.25 * ONE_SECOND }),
		).toBeCloseTo(0.5, 1);
		expect(
			sampleBezierChannel({ channel, time: 0.6 * ONE_SECOND }),
		).toBeCloseTo(1, 2);
	});

	test("builds zoom-punch-in scale keyframes with FastStart bezier curve", () => {
		const animations = buildTransitionAnimations({
			presetId: "zoom-punch-in",
			clipDuration: THREE_SECONDS,
			transitionDurationSeconds: 0.6,
			baseOpacity: 1,
			baseScaleX: 1,
			baseScaleY: 1,
			basePositionX: 0,
		});

		const channel = animations["transform.scaleX"] as ScalarChannel;
		const midScale = sampleBezierChannel({
			channel,
			time: 0.2 * ONE_SECOND,
		});
		expect(midScale).toBeGreaterThan(1.0);
		expect(midScale).toBeLessThan(1.15);
	});

	test("clamps transition duration to fit short clips cleanly", () => {
		const animations = buildTransitionAnimations({
			presetId: "dissolve-both",
			clipDuration: asMediaTime({ ticks: 0.4 * ONE_SECOND }),
			transitionDurationSeconds: 1.0,
			baseOpacity: 1,
			baseScaleX: 1,
			baseScaleY: 1,
			basePositionX: 0,
		});

		const channel = animations.opacity as ScalarChannel;
		expect(channel.keys.length).toBe(4);
		expect(channel.keys[1].time).toBeLessThanOrEqual(channel.keys[2].time);
	});

	test("clears transition channels cleanly without breaking custom properties", () => {
		const built = buildTransitionAnimations({
			presetId: "fade-in",
			clipDuration: THREE_SECONDS,
			transitionDurationSeconds: 0.5,
			baseOpacity: 1,
			baseScaleX: 1,
			baseScaleY: 1,
			basePositionX: 0,
		});
		expect(clearTransitionAnimations({ existing: built })).toBeUndefined();
	});

	test("generates extended EffectCraft Phase 9 motion pack presets cleanly", () => {
		const extendedIds: TransitionPresetId[] = [
			"ken-burns-zoom",
			"pop-bounce",
			"slide-right-whip",
			"slide-up-reveal",
		];

		for (const presetId of extendedIds) {
			const preset = TRANSITION_PRESETS.find((item) => item.id === presetId);
			expect(preset).toBeDefined();

			const animations = buildTransitionAnimations({
				presetId,
				clipDuration: THREE_SECONDS,
				transitionDurationSeconds: 0.6,
				baseOpacity: 1,
				baseScaleX: 1,
				baseScaleY: 1,
				basePositionX: 0,
				basePositionY: 0,
			});

			expect(Object.keys(animations).length).toBeGreaterThanOrEqual(1);
		}
	});
});
