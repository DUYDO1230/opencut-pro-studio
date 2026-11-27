/**
 * Adobe After Effects Keyframe Bezier Interpolation Engine
 * 
 * Ported and adapted from storytold/effectcraft (crates/keyframe)
 * Implements AE Speed & Influence cubic bezier easing.
 */

export interface AEEase {
  speed: number;       // Change in value per second
  influence: number;   // 0.0 to 100.0 (percentage of time interval)
}

export interface AEKeyframe {
  time: number;        // in seconds
  value: number;       // scalar value
  inEase?: AEEase;
  outEase?: AEEase;
}

export const AE_PRESETS = {
  Linear: {
    outEase: { speed: 0, influence: 0.1 },
    inEase: { speed: 0, influence: 0.1 },
  },
  EasyEase: {
    outEase: { speed: 0, influence: 33.333 },
    inEase: { speed: 0, influence: 33.333 },
  },
  HighInfluence: {
    outEase: { speed: 0, influence: 80.0 },
    inEase: { speed: 0, influence: 80.0 },
  },
  FastStartSlowEnd: {
    // High initial velocity / low resistance, high incoming influence
    outEase: { speed: 180.0, influence: 15.0 },
    inEase: { speed: 0.0, influence: 85.0 },
  },
  Overshoot: {
    outEase: { speed: 350.0, influence: 40.0 },
    inEase: { speed: -50.0, influence: 40.0 },
  },
};

/**
 * Solve cubic bezier for t given x via Newton-Raphson
 */
function solveBezierX(t: number, p1x: number, p2x: number): number {
  let u = t;
  for (let i = 0; i < 12; i++) {
    const currentX = 3 * (1 - u) * (1 - u) * u * p1x + 3 * (1 - u) * u * u * p2x + u * u * u;
    const diff = currentX - t;
    if (Math.abs(diff) < 1e-6) break;
    const derivative = 3 * (1 - u) * (1 - u) * p1x + 6 * (1 - u) * u * (p2x - p1x) + 3 * u * u * (1 - p2x);
    if (Math.abs(derivative) < 1e-6) break;
    u -= diff / derivative;
    u = Math.max(0, Math.min(1, u));
  }
  return u;
}

/**
 * Compute Y value of Cubic Bezier given parameter u
 */
function computeBezierY(u: number, p1y: number, p2y: number): number {
  return 3 * (1 - u) * (1 - u) * u * p1y + 3 * (1 - u) * u * u * p2y + u * u * u;
}

/**
 * Interpolate scalar value between two AE keyframes at given time
 */
export function interpolateAEKeyframes(
  k1: AEKeyframe,
  k2: AEKeyframe,
  currentTime: number
): number {
  if (currentTime <= k1.time) return k1.value;
  if (currentTime >= k2.time) return k2.value;

  const dt = k2.time - k1.time;
  const dv = k2.value - k1.value;
  if (dt <= 1e-6) return k1.value;

  const outEase = k1.outEase ?? AE_PRESETS.EasyEase.outEase;
  const inEase = k2.inEase ?? AE_PRESETS.EasyEase.inEase;

  // Normalized handle coordinates (0..1 time, normalized value)
  const p1x = Math.max(0.001, Math.min(0.999, outEase.influence / 100.0));
  const p2x = Math.max(0.001, Math.min(0.999, 1.0 - inEase.influence / 100.0));

  // Velocity contribution: speed * dt / dv
  const effectiveDv = Math.abs(dv) > 1e-6 ? dv : 1.0;
  const p1y = (outEase.speed * (outEase.influence / 100.0) * dt) / effectiveDv;
  const p2y = 1.0 - (inEase.speed * (inEase.influence / 100.0) * dt) / effectiveDv;

  const normalizedTime = (currentTime - k1.time) / dt;
  const u = solveBezierX(normalizedTime, p1x, p2x);
  const normalizedValue = computeBezierY(u, p1y, p2y);

  return k1.value + normalizedValue * dv;
}
