import type { EffectDefinition } from "@/effects/types";
import { COLOR_GRADE_SHADER, parseCubeLut } from "@/effects/color-grade-filter";

function readParamNumber({
	effectParams,
	key,
	fallback,
}: {
	effectParams: Record<string, unknown>;
	key: string;
	fallback: number;
}): number {
	const raw = effectParams[key];
	if (typeof raw === "number" && Number.isFinite(raw)) {
		return raw;
	}
	const parsed = Number.parseFloat(String(raw ?? ""));
	return Number.isFinite(parsed) ? parsed : fallback;
}

export const colorGradeEffectDefinition: EffectDefinition = {
	type: "color-grade",
	name: "LightCraft Color",
	keywords: ["color", "lut", "grade", "exposure", "temperature", "contrast"],
	params: [
		{
			key: "temperature",
			label: "Temperature",
			type: "number",
			default: 20,
			min: -100,
			max: 100,
			step: 1,
		},
		{
			key: "exposure",
			label: "Exposure (EV)",
			type: "number",
			default: 0,
			min: -2,
			max: 2,
			step: 0.1,
		},
		{
			key: "contrast",
			label: "Contrast (%)",
			type: "number",
			default: 105,
			min: 50,
			max: 150,
			step: 1,
		},
		{
			key: "saturation",
			label: "Saturation (%)",
			type: "number",
			default: 110,
			min: 0,
			max: 200,
			step: 1,
		},
	],
	renderer: {
		passes: [
			{
				shader: COLOR_GRADE_SHADER,
				uniforms: ({ effectParams }) => {
					let lutSize = 0;
					let lutValues: number[] = [];
					const rawCubeText = effectParams.lutCubeText;
					if (typeof rawCubeText === "string" && rawCubeText.trim().length > 0) {
						try {
							const parsed = parseCubeLut({ cubeContent: rawCubeText });
							lutSize = parsed.size;
							lutValues = parsed.values;
						} catch {
							lutSize = 0;
							lutValues = [];
						}
					}

					return {
						u_temperature: readParamNumber({
							effectParams,
							key: "temperature",
							fallback: 0,
						}),
						u_exposure: readParamNumber({
							effectParams,
							key: "exposure",
							fallback: 0,
						}),
						u_contrast: readParamNumber({
							effectParams,
							key: "contrast",
							fallback: 100,
						}),
						u_saturation: readParamNumber({
							effectParams,
							key: "saturation",
							fallback: 100,
						}),
						u_tint: readParamNumber({
							effectParams,
							key: "tint",
							fallback: 0,
						}),
						u_lift: [
							readParamNumber({ effectParams, key: "liftR", fallback: 0 }),
							readParamNumber({ effectParams, key: "liftG", fallback: 0 }),
							readParamNumber({ effectParams, key: "liftB", fallback: 0 }),
						],
						u_gamma: [
							readParamNumber({ effectParams, key: "gammaR", fallback: 1 }),
							readParamNumber({ effectParams, key: "gammaG", fallback: 1 }),
							readParamNumber({ effectParams, key: "gammaB", fallback: 1 }),
						],
						u_gain: [
							readParamNumber({ effectParams, key: "gainR", fallback: 1 }),
							readParamNumber({ effectParams, key: "gainG", fallback: 1 }),
							readParamNumber({ effectParams, key: "gainB", fallback: 1 }),
						],
						u_lut_size: lutSize,
						u_lut_values: lutValues,
					};
				},
			},
		],
	},
};
