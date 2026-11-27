import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import glTransitions from "gl-transitions";
import {
	canUseHeadlessBrowser,
	withHeadlessBrowserPage,
} from "@/lib/render/headless-browser";
import type { XfadeTransitionType } from "@/lib/render/video-factory-filters";

const execFileAsync = promisify(execFile);

export const GL_TRANSITION_SHADERS = [
	"gl:BloomDissolve",
	"gl:Dreamy",
	"gl:DreamyZoom",
	"gl:CrossZoom",
	"gl:Kaleidoscope",
	"gl:Swirl",
	"gl:Ripple",
	"gl:DirectionalWarp",
	"gl:TangentMotionBlur",
	"gl:Cube",
	"gl:FilmBurn",
	"gl:ZoomInCircles",
	"gl:WaterDrop",
	"gl:LightRays",
	"gl:Prisms",
	"gl:GlitchMemories",
	"gl:InvertedPageCurl",
	"gl:WarpSpeed",
] as const;

export type GlTransitionType = (typeof GL_TRANSITION_SHADERS)[number];

interface GlTransitionRecord {
	name: string;
	glsl: string;
	defaultParams: Record<string, unknown>;
	paramsTypes: Record<string, string>;
}

const TRANSITION_LIST: readonly GlTransitionRecord[] = Array.isArray(glTransitions)
	? glTransitions
	: [];

/** Returns true when a transition ID targets an artistic MIT gl-transitions WebGL shader (`gl:*`). */
export function isGlTransitionType({
	transition,
}: {
	transition?: string;
}): boolean {
	return typeof transition === "string" && transition.trim().startsWith("gl:");
}

/** Finds the matching GLSL fragment shader definition from MIT gl-transitions. */
export function getGlTransitionShader({
	transition,
}: {
	transition: string;
}): GlTransitionRecord | null {
	const rawName = transition.trim().replace(/^gl:/i, "").toLowerCase();
	if (!rawName) return null;
	const match = TRANSITION_LIST.find(
		(entry) => entry.name.toLowerCase() === rawName,
	);
	return match ?? null;
}

/** Maps any `gl:*` shader name to its closest native FFmpeg `xfade` fallback transition. */
export function mapGlTransitionToXfadeFallback({
	transition,
}: {
	transition?: string;
}): XfadeTransitionType {
	const raw = (transition ?? "").toLowerCase();
	if (raw.includes("crosszoom") || raw.includes("warpspeed") || raw.includes("dreamyzoom")) {
		return "zoomin";
	}
	if (raw.includes("directionalwarp") || raw.includes("pagecurl")) {
		return "smoothleft";
	}
	if (raw.includes("cube") || raw.includes("wind")) {
		return "wipeleft";
	}
	if (raw.includes("circles") || raw.includes("swirl") || raw.includes("kaleidoscope")) {
		return "circleopen";
	}
	if (raw.includes("burn") || raw.includes("bloom") || raw.includes("light")) {
		return "fadewhite";
	}
	if (raw.includes("glitch")) {
		return "pixelize";
	}
	if (raw.includes("waterdrop") || raw.includes("ripple") || raw.includes("prism")) {
		return "radial";
	}
	return "dissolve";
}

function buildUniformDeclarations({
	paramsTypes,
	glslSource,
}: {
	paramsTypes: Record<string, string>;
	glslSource: string;
}): string {
	const lines: string[] = [];
	for (const [key, glslType] of Object.entries(paramsTypes)) {
		if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) || !/^[a-z0-9]+$/i.test(glslType)) {
			continue;
		}
		// Only inject uniform declaration when shader.glsl does not already declare it
		const alreadyDeclared = new RegExp(
			`\\buniform\\s+[a-zA-Z0-9_]+\\s+${key}\\b`,
		).test(glslSource);
		if (!alreadyDeclared) {
			lines.push(`uniform ${glslType} ${key};`);
		}
	}
	return lines.join("\n");
}

function buildGlTransitionHtml({
	shader,
	fromDataUri,
	toDataUri,
	width,
	height,
}: {
	shader: GlTransitionRecord;
	fromDataUri: string;
	toDataUri: string;
	width: number;
	height: number;
}): string {
	const extraUniforms = buildUniformDeclarations({
		paramsTypes: shader.paramsTypes ?? {},
		glslSource: shader.glsl,
	});
	const defaultParamsJson = JSON.stringify(shader.defaultParams ?? {});
	const paramsTypesJson = JSON.stringify(shader.paramsTypes ?? {});

	return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>html,body,canvas{margin:0;padding:0;overflow:hidden;background:#000;width:${width}px;height:${height}px;}</style></head>
<body>
<canvas id="glc" width="${width}" height="${height}"></canvas>
<script>
const FROM_SRC = ${JSON.stringify(fromDataUri)};
const TO_SRC = ${JSON.stringify(toDataUri)};
const DEFAULT_PARAMS = ${defaultParamsJson};
const PARAMS_TYPES = ${paramsTypesJson};

try {
  const canvas = document.getElementById('glc');
  const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, alpha: false });
  if (!gl) throw new Error('WebGL context unavailable');
  const vsSrc = \`
  attribute vec2 position;
  varying vec2 _uv;
  void main() {
    _uv = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }\`;

  const fsSrc = \`
  precision highp float;
  varying vec2 _uv;
  uniform sampler2D from, to;
  uniform float progress;
  uniform float ratio;
  ${extraUniforms}
  vec4 getFromColor(vec2 uv) { return texture2D(from, clamp(uv, 0.0, 1.0)); }
  vec4 getToColor(vec2 uv) { return texture2D(to, clamp(uv, 0.0, 1.0)); }
  ${shader.glsl}
  void main() {
    gl_FragColor = transition(_uv);
  }\`;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(s) || 'Shader compile error');
    }
    return s;
  }

  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(prog) || 'Program link error');
  }
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);
  const posLoc = gl.getAttribLocation(prog, 'position');
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

  function loadTex(unit, src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const tex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        resolve();
      };
      img.onerror = reject;
      img.src = src;
    });
  }

  window.__glReady = Promise.all([loadTex(0, FROM_SRC), loadTex(1, TO_SRC)]).then(() => {
    gl.uniform1i(gl.getUniformLocation(prog, 'from'), 0);
    gl.uniform1i(gl.getUniformLocation(prog, 'to'), 1);
    gl.uniform1f(gl.getUniformLocation(prog, 'ratio'), ${width} / ${height});
    for (const [k, t] of Object.entries(PARAMS_TYPES)) {
      const loc = gl.getUniformLocation(prog, k);
      if (!loc) continue;
      const val = DEFAULT_PARAMS[k];
      if (t === 'float' && typeof val === 'number') gl.uniform1f(loc, val);
      else if ((t === 'int' || t === 'bool') && (typeof val === 'number' || typeof val === 'boolean')) gl.uniform1i(loc, val ? Number(val) : 0);
      else if (t === 'vec2' && Array.isArray(val)) gl.uniform2f(loc, val[0] ?? 0, val[1] ?? 0);
      else if (t === 'vec3' && Array.isArray(val)) gl.uniform3f(loc, val[0] ?? 0, val[1] ?? 0, val[2] ?? 0);
      else if (t === 'vec4' && Array.isArray(val)) gl.uniform4f(loc, val[0] ?? 0, val[1] ?? 0, val[2] ?? 0, val[3] ?? 1);
    }
    return true;
  }).catch((err) => {
    window.__glError = String(err && err.message ? err.message : err);
    return false;
  });

  window.__renderGlProgress = (p) => {
    gl.viewport(0, 0, ${width}, ${height});
    gl.uniform1f(gl.getUniformLocation(prog, 'progress'), Math.max(0, Math.min(1, p)));
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  };
} catch (err) {
  window.__glError = String(err && err.message ? err.message : err);
}
</script>
</body>
</html>`;
}

/**
 * Renders an artistic transition bridge MP4 between two clips using MIT `gl-transitions`
 * GLSL fragment shaders inside headless Edge/Chromium WebGL, falling back cleanly
 * to FFmpeg `xfade` when headless WebGL is disabled or unavailable.
 */
export async function renderGlTransitionBridgeClip({
	clipAPath,
	clipBPath,
	tailTimeA = 0,
	headTimeB = 0,
	durationSeconds = 0.45,
	width,
	height,
	fps = 30,
	transition,
	outputPath,
}: {
	clipAPath: string;
	clipBPath: string;
	tailTimeA?: number;
	headTimeB?: number;
	durationSeconds?: number;
	width: number;
	height: number;
	fps?: number;
	transition: string;
	outputPath: string;
}): Promise<{ rendered: boolean; backend: "webgl-glsl" | "ffmpeg-fallback" }> {
	const safeW = Math.max(64, Math.floor(width / 2) * 2);
	const safeH = Math.max(64, Math.floor(height / 2) * 2);
	const safeDur = Math.max(0.2, Math.min(1.5, durationSeconds));
	const workDir = await mkdtemp(path.join(tmpdir(), "opencut_gl_bridge_"));

	try {
		const fromPng = path.join(workDir, "from.png");
		const toPng = path.join(workDir, "to.png");

		await execFileAsync("ffmpeg", [
			"-y",
			"-ss",
			Math.max(0, tailTimeA).toFixed(3),
			"-i",
			clipAPath,
			"-vf",
			`scale=${safeW}:${safeH}:force_original_aspect_ratio=decrease,pad=${safeW}:${safeH}:(ow-iw)/2:(oh-ih)/2:black`,
			"-vframes",
			"1",
			fromPng,
		]);
		await execFileAsync("ffmpeg", [
			"-y",
			"-ss",
			Math.max(0, headTimeB).toFixed(3),
			"-i",
			clipBPath,
			"-vf",
			`scale=${safeW}:${safeH}:force_original_aspect_ratio=decrease,pad=${safeW}:${safeH}:(ow-iw)/2:(oh-ih)/2:black`,
			"-vframes",
			"1",
			toPng,
		]);

		const shader = getGlTransitionShader({ transition });
		if (shader && canUseHeadlessBrowser() && existsSync(fromPng) && existsSync(toPng)) {
			try {
				const { readFile } = await import("node:fs/promises");
				const fromBuf = await readFile(fromPng);
				const toBuf = await readFile(toPng);
				const fromDataUri = `data:image/png;base64,${fromBuf.toString("base64")}`;
				const toDataUri = `data:image/png;base64,${toBuf.toString("base64")}`;
				const htmlContent = buildGlTransitionHtml({
					shader,
					fromDataUri,
					toDataUri,
					width: safeW,
					height: safeH,
				});

				const frameCount = Math.max(8, Math.round(safeDur * fps));
				const framePattern = path.join(workDir, "gl_%04d.png");

				await withHeadlessBrowserPage({
					width: safeW,
					height: safeH,
					htmlContent,
					fn: async ({ page }) => {
						const readyOk = await page.evaluate(async () => {
							const err: unknown = Reflect.get(window, "__glError");
							if (err) {
								throw new Error(String(err));
							}
							const ready: unknown = Reflect.get(window, "__glReady");
							if (!(ready instanceof Promise)) {
								throw new Error("WebGL ready hook missing");
							}
							const loaded: unknown = await ready;
							const errAfter: unknown = Reflect.get(window, "__glError");
							if (errAfter || loaded !== true) {
								throw new Error(String(errAfter ?? "WebGL texture load failed"));
							}
							return typeof Reflect.get(window, "__renderGlProgress") === "function";
						});
						if (!readyOk) {
							throw new Error("WebGL transition renderer unavailable");
						}
						const canvasEl = page.locator("#glc");
						for (let i = 0; i < frameCount; i++) {
							const p = frameCount > 1 ? i / (frameCount - 1) : 1;
							await page.evaluate((progVal: number) => {
								const fn: unknown = Reflect.get(window, "__renderGlProgress");
								if (typeof fn === "function") {
									Reflect.apply(fn, window, [progVal]);
								}
							}, p);
							await canvasEl.screenshot({
								path: path.join(
									workDir,
									`gl_${String(i).padStart(4, "0")}.png`,
								),
								type: "png",
							});
						}
					},
				});

				await execFileAsync("ffmpeg", [
					"-y",
					"-framerate",
					String(fps),
					"-i",
					framePattern,
					"-c:v",
					"libx264",
					"-pix_fmt",
					"yuv420p",
					"-colorspace",
					"bt709",
					"-color_trc",
					"bt709",
					"-color_primaries",
					"bt709",
					"-color_range",
					"tv",
					outputPath,
				]);
				return { rendered: true, backend: "webgl-glsl" };
			} catch {
				// Graceful fallback to FFmpeg xfade below
			}
		}

		const fallbackType = mapGlTransitionToXfadeFallback({ transition });
		const xfadeName = fallbackType === "cut" ? "dissolve" : fallbackType;
		const singleDur = (safeDur * 0.75).toFixed(3);
		const offset = (safeDur * 0.25).toFixed(3);
		await execFileAsync("ffmpeg", [
			"-y",
			"-loop",
			"1",
			"-t",
			singleDur,
			"-i",
			fromPng,
			"-loop",
			"1",
			"-t",
			singleDur,
			"-i",
			toPng,
			"-filter_complex",
			`[0:v]fps=${fps},settb=AVTB,format=yuva420p[fa];[1:v]fps=${fps},settb=AVTB,format=yuva420p[fb];[fa][fb]xfade=transition=${xfadeName}:duration=${(safeDur * 0.5).toFixed(3)}:offset=${offset},format=yuv420p[v]`,
			"-map",
			"[v]",
			"-c:v",
			"libx264",
			"-pix_fmt",
			"yuv420p",
			outputPath,
		]);
		return { rendered: true, backend: "ffmpeg-fallback" };
	} finally {
		await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
	}
}
