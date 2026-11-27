import { describe, expect, test } from "bun:test";
import {
	COLOR_GRADE_SHADER,
	LUT_PRESETS,
	applyLiftGammaGainRgb,
	buildColorGradeCssFilter,
	buildColorGradeTemperatureTint,
	buildFfmpegColorFilters,
	isNeutralColorGrade,
	parseCubeLut,
	sampleCubeLut,
	splitColorGradeFromEffectPasses,
} from "@/effects/color-grade-filter";
import { colorGradeEffectDefinition } from "@/effects/definitions/color-grade";

describe("color-grade-filter (LightCraft Pro Color Studio)", () => {
	test("identifies neutral defaults correctly", () => {
		expect(
			isNeutralColorGrade({
				temperature: 0,
				exposure: 0,
				contrast: 100,
				saturation: 100,
			}),
		).toBe(true);

		expect(
			isNeutralColorGrade({
				temperature: 30,
				exposure: 0,
				contrast: 100,
				saturation: 100,
			}),
		).toBe(false);
	});

	test("computes brightness, contrast, and saturation CSS filters from LightCraft sliders", () => {
		const css = buildColorGradeCssFilter({
			temperature: 0,
			exposure: 1, // +1 EV => 2.0x brightness
			contrast: 120,
			saturation: 140,
		});

		expect(css).toContain("brightness(2.000)");
		expect(css).toContain("contrast(120%)");
		expect(css).toContain("saturate(140%)");
	});

	test("computes warm amber and cool blue temperature tint overlays", () => {
		expect(buildColorGradeTemperatureTint({ temperature: 0 })).toBeNull();

		const warm = buildColorGradeTemperatureTint({ temperature: 50 });
		expect(warm).not.toBeNull();
		expect(warm?.color).toBe("#ff9e2c");
		expect(warm?.alpha).toBeCloseTo(0.14, 2);

		const cool = buildColorGradeTemperatureTint({ temperature: -50 });
		expect(cool).not.toBeNull();
		expect(cool?.color).toBe("#38bdf8");
		expect(cool?.alpha).toBeCloseTo(0.14, 2);
	});

	test("splits color-grade passes out from WASM shader pass groups", () => {
		const blurPass = {
			shader: "gaussian-blur",
			uniforms: { u_sigma: 3, u_step: 1, u_direction: [1, 0] },
		};
		const colorPass = {
			shader: COLOR_GRADE_SHADER,
			uniforms: {
				u_temperature: 30,
				u_exposure: 0.5,
				u_contrast: 110,
				u_saturation: 115,
			},
		};

		const result = splitColorGradeFromEffectPasses({
			effectPassGroups: [[blurPass], [colorPass]],
		});

		expect(result.wasmEffectPassGroups).toEqual([[blurPass]]);
		expect(result.colorGrade).toEqual({
			temperature: 30,
			exposure: 0.5,
			contrast: 110,
			saturation: 115,
		});
	});

	test("exposes LUT presets & registered effect definition with matching param keys", () => {
		expect(LUT_PRESETS.length).toBeGreaterThanOrEqual(5);
		expect(colorGradeEffectDefinition.type).toBe("color-grade");
		const keys = colorGradeEffectDefinition.params.map((p) => p.key);
		expect(keys).toEqual([
			"temperature",
			"exposure",
			"contrast",
			"saturation",
		]);
	});

	test("parses Adobe .cube 3D LUT and evaluates trilinear interpolation cleanly", () => {
		const miniCube = [
			'TITLE "Warm Demo LUT"',
			"LUT_3D_SIZE 2",
			"0.0 0.0 0.0",
			"1.0 0.0 0.0",
			"0.0 1.0 0.0",
			"1.0 1.0 0.0",
			"0.0 0.0 0.8",
			"1.0 0.0 0.8",
			"0.0 1.0 0.8",
			"1.0 1.0 0.8",
		].join("\n");

		const lut = parseCubeLut({ cubeContent: miniCube });
		expect(lut.title).toBe("Warm Demo LUT");
		expect(lut.size).toBe(2);
		expect(lut.values.length).toBe(24);

		const mid = sampleCubeLut({ lut, r: 0.5, g: 0.5, b: 1 });
		expect(mid.r).toBeCloseTo(0.5, 3);
		expect(mid.g).toBeCloseTo(0.5, 3);
		expect(mid.b).toBeCloseTo(0.8, 3);
	});

	test("computes LightCraft 3-way Lift/Gamma/Gain and FFmpeg color filters", () => {
		const graded = applyLiftGammaGainRgb({
			r: 0.5,
			g: 0.5,
			b: 0.5,
			lift: { r: 0.1, g: 0, b: -0.05 },
			gamma: { r: 1, g: 1, b: 1 },
			gain: { r: 1.1, g: 1, b: 0.9 },
		});
		expect(graded.r).toBeCloseTo(0.6, 3);
		expect(graded.g).toBeCloseTo(0.5, 3);
		expect(graded.b).toBeCloseTo(0.425, 3);

		const filters = buildFfmpegColorFilters({
			grade: {
				temperature: 30,
				exposure: 0.2,
				contrast: 115,
				saturation: 120,
				tint: 10,
				lift: { r: 0.05, g: 0, b: -0.05 },
			},
		});
		expect(filters.join(",")).toContain("eq=");
		expect(filters.join(",")).toContain("colorbalance=");
	});
});
