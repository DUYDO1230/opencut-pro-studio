import type { EffectPass } from "@/effects/types";

export const COLOR_GRADE_SHADER = "color-grade";

export interface RgbTriplet {
	r: number;
	g: number;
	b: number;
}

export interface CubeLutData {
	title: string;
	size: number;
	values: number[];
}

export interface ColorGradeParams {
	temperature: number;
	exposure: number;
	contrast: number;
	saturation: number;
	tint?: number;
	lift?: RgbTriplet;
	gamma?: RgbTriplet;
	gain?: RgbTriplet;
	lut3d?: CubeLutData;
}

export interface LutPreset {
	id: string;
	name: string;
	desc: string;
	gradient: string;
	temperature: number;
	exposure: number;
	contrast: number;
	saturation: number;
}

export const LUT_PRESETS: LutPreset[] = [
	{
		id: "cinematic-warm",
		name: "Cinematic Warm",
		desc: "Golden hour tone, rich skin tones (LightCraft)",
		gradient: "from-amber-600 via-orange-500 to-yellow-400",
		temperature: 30,
		exposure: 0.1,
		contrast: 110,
		saturation: 115,
	},
	{
		id: "teal-orange",
		name: "Teal & Orange",
		desc: "Blockbuster Hollywood cinematic look",
		gradient: "from-cyan-600 via-teal-500 to-amber-500",
		temperature: -10,
		exposure: 0,
		contrast: 125,
		saturation: 120,
	},
	{
		id: "vintage-film",
		name: "Vintage 35mm",
		desc: "Faded blacks, retro filmic grain vibe",
		gradient: "from-stone-700 via-amber-800 to-yellow-600",
		temperature: 15,
		exposure: -0.1,
		contrast: 95,
		saturation: 85,
	},
	{
		id: "moody-noir",
		name: "Moody Drama",
		desc: "High contrast, deep shadows, desaturated",
		gradient: "from-zinc-900 via-blue-950 to-slate-700",
		temperature: -25,
		exposure: -0.2,
		contrast: 135,
		saturation: 70,
	},
	{
		id: "cyber-neon",
		name: "Cyber Neon",
		desc: "Vibrant blues and magenta night style",
		gradient: "from-indigo-600 via-purple-600 to-pink-500",
		temperature: -20,
		exposure: 0.15,
		contrast: 120,
		saturation: 140,
	},
];

export const DEFAULT_COLOR_GRADE: ColorGradeParams = {
	temperature: 0,
	exposure: 0,
	contrast: 100,
	saturation: 100,
};

export function isNeutralTriplet({
	triplet,
	expected,
}: {
	triplet: RgbTriplet | undefined;
	expected: number;
}): boolean {
	if (!triplet) return true;
	return (
		Math.abs(triplet.r - expected) < 0.005 &&
		Math.abs(triplet.g - expected) < 0.005 &&
		Math.abs(triplet.b - expected) < 0.005
	);
}

export function isNeutralColorGrade(grade: ColorGradeParams): boolean {
	return (
		Math.abs(grade.temperature) < 0.01 &&
		Math.abs(grade.exposure) < 0.01 &&
		Math.abs(grade.contrast - 100) < 0.01 &&
		Math.abs(grade.saturation - 100) < 0.01 &&
		Math.abs(grade.tint ?? 0) < 0.01 &&
		isNeutralTriplet({ triplet: grade.lift, expected: 0 }) &&
		isNeutralTriplet({ triplet: grade.gamma, expected: 1 }) &&
		isNeutralTriplet({ triplet: grade.gain, expected: 1 }) &&
		!grade.lut3d
	);
}

function clamp01({ value }: { value: number }): number {
	return Math.max(0, Math.min(1, value));
}

export function applyLiftGammaGainRgb({
	r,
	g,
	b,
	lift = { r: 0, g: 0, b: 0 },
	gamma = { r: 1, g: 1, b: 1 },
	gain = { r: 1, g: 1, b: 1 },
}: {
	r: number;
	g: number;
	b: number;
	lift?: RgbTriplet;
	gamma?: RgbTriplet;
	gain?: RgbTriplet;
}): RgbTriplet {
	const processChannel = ({
		val,
		l,
		gm,
		gn,
	}: {
		val: number;
		l: number;
		gm: number;
		gn: number;
	}): number => {
		const scaled = Math.max(0, val * (gn - l) + l);
		const safeGamma = Math.max(0.05, gm);
		return clamp01({ value: scaled ** (1.0 / safeGamma) });
	};

	return {
		r: processChannel({ val: r, l: lift.r, gm: gamma.r, gn: gain.r }),
		g: processChannel({ val: g, l: lift.g, gm: gamma.g, gn: gain.g }),
		b: processChannel({ val: b, l: lift.b, gm: gamma.b, gn: gain.b }),
	};
}

export function parseCubeLut({
	cubeContent,
}: {
	cubeContent: string;
}): CubeLutData {
	const lines = cubeContent.split(/\r?\n/);
	let title = "Custom LUT";
	let size = 0;
	const values: number[] = [];

	for (const rawLine of lines) {
		const line = rawLine.trim();
		if (!line || line.startsWith("#")) continue;

		if (line.startsWith("TITLE")) {
			title = line
				.replace(/^TITLE\s+["']?/, "")
				.replace(/["']?$/, "")
				.trim();
			continue;
		}
		if (
			line.startsWith("DOMAIN_MIN") ||
			line.startsWith("DOMAIN_MAX") ||
			line.startsWith("LUT_1D_SIZE")
		) {
			continue;
		}
		if (line.startsWith("LUT_3D_SIZE")) {
			const parts = line.split(/\s+/);
			const parsedSize = Number.parseInt(parts[1] ?? "", 10);
			if (Number.isFinite(parsedSize) && parsedSize >= 2 && parsedSize <= 65) {
				size = parsedSize;
			}
			continue;
		}

		const parts = line.split(/\s+/).map((token) => Number.parseFloat(token));
		if (
			parts.length === 3 &&
			Number.isFinite(parts[0]) &&
			Number.isFinite(parts[1]) &&
			Number.isFinite(parts[2])
		) {
			values.push(parts[0], parts[1], parts[2]);
		}
	}

	const expected = size * size * size * 3;
	if (size < 2 || values.length !== expected) {
		throw new Error(
			`Invalid CUBE LUT: expected ${expected} RGB values for size ${size}, got ${values.length}`,
		);
	}

	return { title, size, values };
}

export function sampleCubeLut({
	lut,
	r,
	g,
	b,
}: {
	lut: CubeLutData;
	r: number;
	g: number;
	b: number;
}): RgbTriplet {
	const maxIdx = lut.size - 1;
	const rf = clamp01({ value: r }) * maxIdx;
	const gf = clamp01({ value: g }) * maxIdx;
	const bf = clamp01({ value: b }) * maxIdx;

	const r0 = Math.floor(rf);
	const g0 = Math.floor(gf);
	const b0 = Math.floor(bf);
	const r1 = Math.min(maxIdx, r0 + 1);
	const g1 = Math.min(maxIdx, g0 + 1);
	const b1 = Math.min(maxIdx, b0 + 1);

	const dr = rf - r0;
	const dg = gf - g0;
	const db = bf - b0;

	const readIdx = ({
		ri,
		gi,
		bi,
	}: {
		ri: number;
		gi: number;
		bi: number;
	}): RgbTriplet => {
		const offset = ((bi * lut.size + gi) * lut.size + ri) * 3;
		return {
			r: lut.values[offset] ?? 0,
			g: lut.values[offset + 1] ?? 0,
			b: lut.values[offset + 2] ?? 0,
		};
	};

	const lerpTriplet = ({
		a,
		b: target,
		t,
	}: {
		a: RgbTriplet;
		b: RgbTriplet;
		t: number;
	}): RgbTriplet => ({
		r: a.r + (target.r - a.r) * t,
		g: a.g + (target.g - a.g) * t,
		b: a.b + (target.b - a.b) * t,
	});

	const c00 = lerpTriplet({
		a: readIdx({ ri: r0, gi: g0, bi: b0 }),
		b: readIdx({ ri: r1, gi: g0, bi: b0 }),
		t: dr,
	});
	const c10 = lerpTriplet({
		a: readIdx({ ri: r0, gi: g1, bi: b0 }),
		b: readIdx({ ri: r1, gi: g1, bi: b0 }),
		t: dr,
	});
	const c01 = lerpTriplet({
		a: readIdx({ ri: r0, gi: g0, bi: b1 }),
		b: readIdx({ ri: r1, gi: g0, bi: b1 }),
		t: dr,
	});
	const c11 = lerpTriplet({
		a: readIdx({ ri: r0, gi: g1, bi: b1 }),
		b: readIdx({ ri: r1, gi: g1, bi: b1 }),
		t: dr,
	});

	const c0 = lerpTriplet({ a: c00, b: c10, t: dg });
	const c1 = lerpTriplet({ a: c01, b: c11, t: dg });
	return lerpTriplet({ a: c0, b: c1, t: db });
}

export function buildFfmpegColorFilters({
	grade,
	lutFilePath,
}: {
	grade: ColorGradeParams;
	lutFilePath?: string;
}): string[] {
	const filters: string[] = [];

	if (lutFilePath) {
		const normalizedLut = lutFilePath.replaceAll("\\", "/").replaceAll(":", "\\:");
		filters.push(`lut3d=file='${normalizedLut}'`);
	}

	const brightnessOffset = Math.max(
		-0.8,
		Math.min(0.8, (2 ** grade.exposure - 1) * 0.25),
	);
	const contrastFactor = Math.max(0.2, Math.min(2.5, grade.contrast / 100));
	const saturationFactor = Math.max(0, Math.min(3, grade.saturation / 100));

	if (
		Math.abs(brightnessOffset) > 0.005 ||
		Math.abs(contrastFactor - 1) > 0.005 ||
		Math.abs(saturationFactor - 1) > 0.005
	) {
		filters.push(
			`eq=brightness=${brightnessOffset.toFixed(3)}:contrast=${contrastFactor.toFixed(3)}:saturation=${saturationFactor.toFixed(3)}`,
		);
	}

	const tempShift = Math.max(-0.5, Math.min(0.5, grade.temperature / 250));
	const tintShift = Math.max(-0.5, Math.min(0.5, (grade.tint ?? 0) / 250));
	const lift = grade.lift ?? { r: 0, g: 0, b: 0 };
	const gamma = grade.gamma ?? { r: 1, g: 1, b: 1 };
	const gain = grade.gain ?? { r: 1, g: 1, b: 1 };

	const rs = Math.max(-0.8, Math.min(0.8, lift.r));
	const gs = Math.max(-0.8, Math.min(0.8, lift.g));
	const bs = Math.max(-0.8, Math.min(0.8, lift.b));
	const rm = Math.max(-0.8, Math.min(0.8, gamma.r - 1 + tempShift * 0.6));
	const gm = Math.max(-0.8, Math.min(0.8, gamma.g - 1 - tintShift));
	const bm = Math.max(-0.8, Math.min(0.8, gamma.b - 1 - tempShift * 0.6));
	const rh = Math.max(-0.8, Math.min(0.8, gain.r - 1 + tempShift * 0.4));
	const gh = Math.max(-0.8, Math.min(0.8, gain.g - 1));
	const bh = Math.max(-0.8, Math.min(0.8, gain.b - 1 - tempShift * 0.4));

	if (
		[rs, gs, bs, rm, gm, bm, rh, gh, bh].some((val) => Math.abs(val) > 0.005)
	) {
		filters.push(
			`colorbalance=rs=${rs.toFixed(3)}:gs=${gs.toFixed(3)}:bs=${bs.toFixed(3)}:rm=${rm.toFixed(3)}:gm=${gm.toFixed(3)}:bm=${bm.toFixed(3)}:rh=${rh.toFixed(3)}:gh=${gh.toFixed(3)}:bh=${bh.toFixed(3)}`,
		);
	}

	return filters;
}

export function buildColorGradeCssFilter({
	temperature,
	exposure,
	contrast,
	saturation,
}: ColorGradeParams): string {
	const brightness = Math.max(0.05, 2 ** exposure);
	const clampedContrast = Math.max(10, contrast);
	const clampedSaturation = Math.max(0, saturation);
	const warmSepia =
		temperature > 0 ? Math.min(0.25, (temperature / 100) * 0.2) : 0;

	const filters = [
		`brightness(${brightness.toFixed(3)})`,
		`contrast(${Math.round(clampedContrast)}%)`,
		`saturate(${Math.round(clampedSaturation)}%)`,
	];

	if (warmSepia > 0.005) {
		filters.push(`sepia(${warmSepia.toFixed(3)})`);
	}

	return filters.join(" ");
}

export function buildColorGradeTemperatureTint({
	temperature,
}: {
	temperature: number;
}): { color: string; alpha: number } | null {
	if (Math.abs(temperature) < 1) {
		return null;
	}
	const strength = Math.min(1, Math.abs(temperature) / 100);
	const alpha = Number((strength * 0.28).toFixed(4));
	return {
		color: temperature > 0 ? "#ff9e2c" : "#38bdf8",
		alpha,
	};
}

export function getColorGradeHashKey(grade: ColorGradeParams): string {
	const wheels = [
		grade.tint ?? 0,
		grade.lift?.r ?? 0,
		grade.lift?.g ?? 0,
		grade.lift?.b ?? 0,
		grade.gamma?.r ?? 1,
		grade.gamma?.g ?? 1,
		grade.gamma?.b ?? 1,
		grade.gain?.r ?? 1,
		grade.gain?.g ?? 1,
		grade.gain?.b ?? 1,
		grade.lut3d?.title ?? "",
		grade.lut3d?.size ?? 0,
	].join(",");
	return `${grade.temperature}:${grade.exposure}:${grade.contrast}:${grade.saturation}:${wheels}`;
}

export function splitColorGradeFromEffectPasses({
	effectPassGroups,
}: {
	effectPassGroups: EffectPass[][];
}): {
	wasmEffectPassGroups: EffectPass[][];
	colorGrade: ColorGradeParams | null;
} {
	const wasmEffectPassGroups: EffectPass[][] = [];
	let mergedGrade: ColorGradeParams | null = null;

	for (const group of effectPassGroups) {
		const wasmPasses: EffectPass[] = [];
		for (const pass of group) {
			if (pass.shader !== COLOR_GRADE_SHADER) {
				wasmPasses.push(pass);
				continue;
			}
			const temp = toNumber({
				value: pass.uniforms.u_temperature,
				fallback: 0,
			});
			const exp = toNumber({
				value: pass.uniforms.u_exposure,
				fallback: 0,
			});
			const cont = toNumber({
				value: pass.uniforms.u_contrast,
				fallback: 100,
			});
			const sat = toNumber({
				value: pass.uniforms.u_saturation,
				fallback: 100,
			});
			const tint = toNumber({
				value: pass.uniforms.u_tint,
				fallback: 0,
			});
			const liftVec = Array.isArray(pass.uniforms.u_lift)
				? pass.uniforms.u_lift
				: null;
			const gammaVec = Array.isArray(pass.uniforms.u_gamma)
				? pass.uniforms.u_gamma
				: null;
			const gainVec = Array.isArray(pass.uniforms.u_gain)
				? pass.uniforms.u_gain
				: null;

			if (!mergedGrade) {
				mergedGrade = {
					temperature: temp,
					exposure: exp,
					contrast: cont,
					saturation: sat,
				};
			} else {
				mergedGrade = {
					temperature: mergedGrade.temperature + temp,
					exposure: mergedGrade.exposure + exp,
					contrast: (mergedGrade.contrast * cont) / 100,
					saturation: (mergedGrade.saturation * sat) / 100,
				};
			}

			if (Math.abs(tint) > 0.01) {
				mergedGrade.tint = (mergedGrade.tint ?? 0) + tint;
			}
			if (liftVec && liftVec.length === 3) {
				mergedGrade.lift = {
					r: liftVec[0] ?? 0,
					g: liftVec[1] ?? 0,
					b: liftVec[2] ?? 0,
				};
			}
			if (gammaVec && gammaVec.length === 3) {
				mergedGrade.gamma = {
					r: gammaVec[0] ?? 1,
					g: gammaVec[1] ?? 1,
					b: gammaVec[2] ?? 1,
				};
			}
			if (gainVec && gainVec.length === 3) {
				mergedGrade.gain = {
					r: gainVec[0] ?? 1,
					g: gainVec[1] ?? 1,
					b: gainVec[2] ?? 1,
				};
			}
			const lutSize = toNumber({
				value: pass.uniforms.u_lut_size,
				fallback: 0,
			});
			const lutValues = Array.isArray(pass.uniforms.u_lut_values)
				? pass.uniforms.u_lut_values
				: null;
			if (
				lutSize >= 2 &&
				lutValues &&
				lutValues.length === lutSize * lutSize * lutSize * 3
			) {
				mergedGrade.lut3d = {
					title: "Custom .cube LUT",
					size: lutSize,
					values: lutValues,
				};
			}
		}

		if (wasmPasses.length > 0) {
			wasmEffectPassGroups.push(wasmPasses);
		}
	}

	if (mergedGrade && isNeutralColorGrade(mergedGrade)) {
		mergedGrade = null;
	}

	return {
		wasmEffectPassGroups,
		colorGrade: mergedGrade,
	};
}

export function drawSourceWithColorGrade({
	ctx,
	source,
	width,
	height,
	grade,
}: {
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
	source: CanvasImageSource;
	width: number;
	height: number;
	grade: ColorGradeParams;
}): void {
	ctx.save();
	ctx.filter = buildColorGradeCssFilter(grade);
	ctx.drawImage(source, 0, 0, width, height);
	ctx.filter = "none";

	const tint = buildColorGradeTemperatureTint({
		temperature: grade.temperature,
	});
	if (tint) {
		ctx.globalCompositeOperation = "soft-light";
		ctx.globalAlpha = tint.alpha;
		ctx.fillStyle = tint.color;
		ctx.fillRect(0, 0, width, height);
	}

	const needsPixelPass =
		!isNeutralTriplet({ triplet: grade.lift, expected: 0 }) ||
		!isNeutralTriplet({ triplet: grade.gamma, expected: 1 }) ||
		!isNeutralTriplet({ triplet: grade.gain, expected: 1 }) ||
		Boolean(grade.lut3d);

	if (needsPixelPass && width > 0 && height > 0) {
		try {
			const imageData = ctx.getImageData(0, 0, width, height);
			const pixels = imageData.data;
			const lift = grade.lift ?? { r: 0, g: 0, b: 0 };
			const gamma = grade.gamma ?? { r: 1, g: 1, b: 1 };
			const gain = grade.gain ?? { r: 1, g: 1, b: 1 };
			const lut = grade.lut3d;

			for (let i = 0; i < pixels.length; i += 4) {
				let r = (pixels[i] ?? 0) / 255;
				let g = (pixels[i + 1] ?? 0) / 255;
				let b = (pixels[i + 2] ?? 0) / 255;

				const wheeled = applyLiftGammaGainRgb({ r, g, b, lift, gamma, gain });
				r = wheeled.r;
				g = wheeled.g;
				b = wheeled.b;

				if (lut) {
					const sampled = sampleCubeLut({ lut, r, g, b });
					r = sampled.r;
					g = sampled.g;
					b = sampled.b;
				}

				pixels[i] = Math.round(clamp01({ value: r }) * 255);
				pixels[i + 1] = Math.round(clamp01({ value: g }) * 255);
				pixels[i + 2] = Math.round(clamp01({ value: b }) * 255);
			}
			ctx.putImageData(imageData, 0, 0);
		} catch {
			// Guard against tainted cross-origin canvases
		}
	}

	ctx.restore();
}

function toNumber({
	value,
	fallback,
}: {
	value: number | number[] | undefined;
	fallback: number;
}): number {
	return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
