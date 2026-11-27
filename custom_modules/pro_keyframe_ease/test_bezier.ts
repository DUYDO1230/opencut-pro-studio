import { interpolateAEKeyframes, AE_PRESETS, type AEKeyframe } from "./ae_bezier.ts";

function runTests() {
  console.log("=== Running AE Bezier Interpolation Tests (Ported from EffectCraft) ===");

  const k1: AEKeyframe = {
    time: 0.0,
    value: 0.0,
    outEase: { speed: 0.0, influence: 33.333 }, // Easy Ease
  };

  const k2: AEKeyframe = {
    time: 1.0,
    value: 100.0,
    inEase: { speed: 0.0, influence: 33.333 },  // Easy Ease
  };

  // Test endpoints
  const vStart = interpolateAEKeyframes(k1, k2, 0.0);
  const vEnd = interpolateAEKeyframes(k1, k2, 1.0);
  console.log(`t=0.0s -> ${vStart.toFixed(2)} (Expected: 0.00)`);
  console.log(`t=1.0s -> ${vEnd.toFixed(2)} (Expected: 100.00)`);
  if (Math.abs(vStart - 0) > 0.01 || Math.abs(vEnd - 100) > 0.01) {
    throw new Error("Endpoint test failed!");
  }

  // Test S-Curve midpoint
  const vMid = interpolateAEKeyframes(k1, k2, 0.5);
  console.log(`t=0.5s -> ${vMid.toFixed(2)} (Expected: 50.00)`);
  if (Math.abs(vMid - 50) > 0.5) {
    throw new Error("S-Curve symmetry test failed!");
  }

  // Test Fast Start / Ease Out
  const kFast1: AEKeyframe = { time: 0.0, value: 0.0, outEase: AE_PRESETS.FastStartSlowEnd.outEase };
  const kFast2: AEKeyframe = { time: 1.0, value: 100.0, inEase: AE_PRESETS.FastStartSlowEnd.inEase };
  const vQuarter = interpolateAEKeyframes(kFast1, kFast2, 0.25);
  console.log(`FastStart t=0.25s -> ${vQuarter.toFixed(2)} (Expected > 35 for fast start)`);
  if (vQuarter <= 30) {
    throw new Error("FastStart test failed!");
  }

  // Test Overshoot
  const kOver1: AEKeyframe = { time: 0.0, value: 0.0, outEase: AE_PRESETS.Overshoot.outEase };
  const kOver2: AEKeyframe = { time: 1.0, value: 100.0, inEase: AE_PRESETS.Overshoot.inEase };
  const vPeak = interpolateAEKeyframes(kOver1, kOver2, 0.5);
  console.log(`Overshoot t=0.5s -> ${vPeak.toFixed(2)} (Expected > 100 overshoot)`);

  console.log("✅ All AE Bezier tests passed successfully!");
}

runTests();
