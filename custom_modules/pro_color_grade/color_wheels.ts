/**
 * Pro Color Grading Engine
 * 
 * Ported & adapted from storytold/lightcraft (crates/color)
 * Implements 3-Way Color Wheels (Lift, Gamma, Gain), Exposure, Temperature (CCT), and 3D LUT parsing.
 */

export interface RGB {
  r: number; // 0..1
  g: number; // 0..1
  b: number; // 0..1
}

export interface ColorGradeSettings {
  exposure: number;     // in EV (-3.0 to +3.0, default 0)
  contrast: number;     // 0.0 to 2.0, default 1.0
  saturation: number;   // 0.0 to 2.0, default 1.0
  temperature: number;  // -100 to +100 (Cool to Warm)
  tint: number;         // -100 to +100 (Green to Magenta)
  
  // 3-Way Wheels
  lift: RGB;            // Shadows adjustment (-1..1, default 0)
  gamma: RGB;           // Midtones adjustment (0.2..2.0, default 1)
  gain: RGB;            // Highlights adjustment (0..3.0, default 1)
}

export const DEFAULT_GRADE_SETTINGS: ColorGradeSettings = {
  exposure: 0.0,
  contrast: 1.0,
  saturation: 1.0,
  temperature: 0.0,
  tint: 0.0,
  lift: { r: 0, g: 0, b: 0 },
  gamma: { r: 1, g: 1, b: 1 },
  gain: { r: 1, g: 1, b: 1 },
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Apply 3-Way Wheels (Lift, Gamma, Gain) formula
 * Out = (In * (Gain - Lift) + Lift) ^ (1 / Gamma)
 */
export function applyLiftGammaGain(color: RGB, lift: RGB, gamma: RGB, gain: RGB): RGB {
  const processChannel = (val: number, l: number, g: number, gn: number): number => {
    // Lift lifts the darks, Gain scales the highlights
    const scaled = val * (gn - l) + l;
    const clamped = Math.max(0, scaled);
    const safeGamma = Math.max(0.01, g);
    return Math.pow(clamped, 1.0 / safeGamma);
  };

  return {
    r: clamp01(processChannel(color.r, lift.r, gamma.r, gain.r)),
    g: clamp01(processChannel(color.g, lift.g, gamma.g, gain.g)),
    b: clamp01(processChannel(color.b, lift.b, gamma.b, gain.b)),
  };
}

/**
 * Apply full color grading pipeline to an RGB pixel
 */
export function gradePixel(pixel: RGB, settings: ColorGradeSettings): RGB {
  let { r, g, b } = pixel;

  // 1. Exposure (in stops): 2^exposure
  if (settings.exposure !== 0) {
    const scale = Math.pow(2.0, settings.exposure);
    r *= scale;
    g *= scale;
    b *= scale;
  }

  // 2. Temperature & Tint
  if (settings.temperature !== 0) {
    const tempFactor = settings.temperature / 100.0;
    r += tempFactor * 0.15;
    b -= tempFactor * 0.15;
  }
  if (settings.tint !== 0) {
    const tintFactor = settings.tint / 100.0;
    g -= tintFactor * 0.15;
  }

  // Clamp before curves
  r = clamp01(r);
  g = clamp01(g);
  b = clamp01(b);

  // 3. Lift / Gamma / Gain
  const lgg = applyLiftGammaGain({ r, g, b }, settings.lift, settings.gamma, settings.gain);
  r = lgg.r;
  g = lgg.g;
  b = lgg.b;

  // 4. Contrast around midpoint 0.5
  if (settings.contrast !== 1.0) {
    r = clamp01((r - 0.5) * settings.contrast + 0.5);
    g = clamp01((g - 0.5) * settings.contrast + 0.5);
    b = clamp01((b - 0.5) * settings.contrast + 0.5);
  }

  // 5. Saturation (Rec.709 Luma: 0.2126 R + 0.7152 G + 0.0722 B)
  if (settings.saturation !== 1.0) {
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = clamp01(luma + (r - luma) * settings.saturation);
    g = clamp01(luma + (g - luma) * settings.saturation);
    b = clamp01(luma + (b - luma) * settings.saturation);
  }

  return { r, g, b };
}

/**
 * Simple .CUBE 3D LUT Parser
 */
export interface LUT3D {
  title: string;
  size: number;
  data: Float32Array; // size^3 * 3
}

export function parseCubeLUT(cubeContent: string): LUT3D {
  const lines = cubeContent.split(/\r?\n/);
  let title = "Custom LUT";
  let size = 0;
  const values: number[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    if (line.startsWith("TITLE")) {
      title = line.replace(/^TITLE\s+["']?/, "").replace(/["']?$/, "");
    } else if (line.startsWith("LUT_3D_SIZE")) {
      size = parseInt(line.split(/\s+/)[1], 10);
    } else {
      const parts = line.split(/\s+/).map(Number);
      if (parts.length === 3 && !isNaN(parts[0])) {
        values.push(parts[0], parts[1], parts[2]);
      }
    }
  }

  if (size === 0 || values.length !== size * size * size * 3) {
    throw new Error(`Invalid CUBE format: expected ${size * size * size * 3} values, got ${values.length}`);
  }

  return {
    title,
    size,
    data: new Float32Array(values),
  };
}

