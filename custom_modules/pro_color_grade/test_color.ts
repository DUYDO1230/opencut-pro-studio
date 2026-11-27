import { gradePixel, parseCubeLUT, DEFAULT_GRADE_SETTINGS, type RGB, type ColorGradeSettings } from "./color_wheels.ts";

function runColorTests() {
  console.log("=== Running Pro Color Grading Tests (Ported from LightCraft) ===");

  // 1. Identity grade test
  const original: RGB = { r: 0.5, g: 0.4, b: 0.3 };
  const identity = gradePixel(original, DEFAULT_GRADE_SETTINGS);
  console.log(`Identity test: [${identity.r.toFixed(3)}, ${identity.g.toFixed(3)}, ${identity.b.toFixed(3)}]`);
  if (Math.abs(identity.r - 0.5) > 0.001 || Math.abs(identity.g - 0.4) > 0.001) {
    throw new Error("Identity test failed!");
  }

  // 2. Exposure test (+1 stop doubles brightness)
  const expSettings: ColorGradeSettings = { ...DEFAULT_GRADE_SETTINGS, exposure: 1.0 };
  const brighter = gradePixel({ r: 0.25, g: 0.25, b: 0.25 }, expSettings);
  console.log(`Exposure +1 stop (0.25 -> ${brighter.r.toFixed(3)}) Expected: 0.500`);
  if (Math.abs(brighter.r - 0.5) > 0.01) {
    throw new Error("Exposure test failed!");
  }

  // 3. Warm temperature test
  const warmSettings: ColorGradeSettings = { ...DEFAULT_GRADE_SETTINGS, temperature: 50.0 };
  const warm = gradePixel({ r: 0.5, g: 0.5, b: 0.5 }, warmSettings);
  console.log(`Warm temperature (Red: ${warm.r.toFixed(3)}, Blue: ${warm.b.toFixed(3)}) Expected Red > Blue`);
  if (warm.r <= warm.b) {
    throw new Error("Warm temperature test failed!");
  }

  // 4. Test 3D CUBE LUT Parser
  const sampleCube = `
TITLE "Sample 2x2x2 LUT"
LUT_3D_SIZE 2
0.0 0.0 0.0
1.0 0.0 0.0
0.0 1.0 0.0
1.0 1.0 0.0
0.0 0.0 1.0
1.0 0.0 1.0
0.0 1.0 1.0
1.0 1.0 1.0
`;
  const lut = parseCubeLUT(sampleCube);
  console.log(`Parsed LUT: ${lut.title}, size: ${lut.size}x${lut.size}x${lut.size}, entries: ${lut.data.length / 3}`);
  if (lut.size !== 2 || lut.data.length !== 24) {
    throw new Error("LUT parser test failed!");
  }

  console.log("✅ All Pro Color Grading tests passed successfully!");
}

runColorTests();

