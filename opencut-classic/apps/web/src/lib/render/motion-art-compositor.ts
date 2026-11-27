import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { writeFile } from "node:fs/promises";
import { createCanvas } from "@napi-rs/canvas";
import { resolveWorkspaceRoot } from "@/lib/muse/workspace-root";
import {
	canUseHeadlessBrowser,
	withHeadlessBrowserPage,
} from "@/lib/render/headless-browser";

const require = createRequire(import.meta.url);

export const MOTION_ART_OVERLAYS = [
	"none",
	"three-gold-dust",
	"three-bokeh",
	"three-luxury-prism",
	"light-leak-warm",
	"gsap-kinetic-title",
] as const;

export type MotionArtOverlayType = (typeof MOTION_ART_OVERLAYS)[number];

export const HTML_STAGE_TEMPLATES = [
	"none",
	"luxury-glass-card",
	"callout-badge",
	"lower-third-cinema",
] as const;

export type HtmlStageTemplateType = (typeof HTML_STAGE_TEMPLATES)[number];

export interface RenderedMotionOverlayResult {
	generated: boolean;
	isAnimatedVideo: boolean;
	assetPath?: string;
	backend: "hyperframes-browser" | "skia-fallback" | "none";
	usedThreeJsWebGL?: boolean;
	streamingMode?: "image2pipe" | "static-png";
}

function loadOptionalGsapInlineScript(): string {
	try {
		const gsapPath = require.resolve("gsap/dist/gsap.min.js");
		if (existsSync(gsapPath)) {
			return readFileSync(gsapPath, "utf8");
		}
	} catch {
		// Fall through to workspace fallback
	}
	const ws = resolveWorkspaceRoot();
	const wsGsap = path.join(
		ws,
		"opencut-classic",
		"apps",
		"web",
		"node_modules",
		"gsap",
		"dist",
		"gsap.min.js",
	);
	if (existsSync(wsGsap)) {
		return readFileSync(wsGsap, "utf8");
	}
	return "";
}

function resolveThreeBuildPaths(): {
	modulePath: string | null;
	corePath: string | null;
} {
	try {
		const entry = require.resolve("three");
		const dir = path.dirname(entry);
		const modulePath = path.join(dir, "three.module.js");
		const corePath = path.join(dir, "three.core.js");
		if (existsSync(modulePath) && existsSync(corePath)) {
			return { modulePath, corePath };
		}
	} catch {
		// Fall through to workspace fallback
	}
	const ws = resolveWorkspaceRoot();
	const wsBuildDir = path.join(
		ws,
		"opencut-classic",
		"apps",
		"web",
		"node_modules",
		"three",
		"build",
	);
	const wsModule = path.join(wsBuildDir, "three.module.js");
	const wsCore = path.join(wsBuildDir, "three.core.js");
	return {
		modulePath: existsSync(wsModule) ? wsModule : null,
		corePath: existsSync(wsCore) ? wsCore : null,
	};
}

function escapeHtmlText(text: string): string {
	return text
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");
}

function sanitizeCustomHtmlScene({ html }: { html?: string }): string {
	if (!html?.trim()) return "";
	// Strip external http(s) src/href references; network requests are also aborted by Playwright route guard.
	return html
		.replace(/<link[^>]*href\s*=\s*["']https?:[^>]*>/gi, "")
		.slice(0, 16_000);
}

function buildHtmlTemplateMarkup({
	htmlTemplate,
	width,
	titleText,
	subtitleText,
}: {
	htmlTemplate: HtmlStageTemplateType;
	width: number;
	titleText: string;
	subtitleText: string;
}): { css: string; html: string; gsapScript: string } {
	const safeTitle = escapeHtmlText(titleText || "OPEN CUT STUDIO");
	const safeSub = escapeHtmlText(subtitleText || "Cinematic Art Direction");
	const scalePx = Math.round(Math.max(22, width * 0.045));

	if (htmlTemplate === "luxury-glass-card") {
		return {
			css: `
				.hf-glass-card {
					position: absolute; left: 7%; right: 7%; bottom: 11%;
					padding: 18px 24px; border-radius: 18px;
					background: linear-gradient(135deg, rgba(16,16,22,0.72), rgba(32,24,12,0.58));
					backdrop-filter: blur(10px);
					border: 1.5px solid rgba(250, 204, 21, 0.72);
					box-shadow: 0 18px 40px rgba(0,0,0,0.45);
					font-family: "Segoe UI Emoji", "Segoe UI", sans-serif;
					color: #fffbeb; opacity: 0; transform: translateY(28px);
				}
				.hf-glass-kicker {
					font-size: ${Math.round(scalePx * 0.52)}px; letter-spacing: 0.14em;
					text-transform: uppercase; color: #fde047; margin-bottom: 6px;
				}
				.hf-glass-title {
					font-size: ${scalePx}px; font-weight: 800; line-height: 1.2;
				}
				.hf-glass-foil {
					height: 2px; width: 0%; margin-top: 10px;
					background: linear-gradient(90deg, #f59e0b, #fef08a, transparent);
				}
			`,
			html: `<div class="hf-glass-card"><div class="hf-glass-kicker">${safeSub}</div><div class="hf-glass-title">${safeTitle}</div><div class="hf-glass-foil"></div></div>`,
			gsapScript: `
				tl.to('.hf-glass-card', { opacity: 1, y: 0, duration: 0.45, ease: 'power3.out' }, 0.08);
				tl.to('.hf-glass-foil', { width: '100%', duration: 0.5, ease: 'power2.out' }, 0.18);
				tl.to('.hf-glass-card', { opacity: 0, y: 12, duration: 0.3, ease: 'power2.in' }, Math.max(0.6, DUR - 0.35));
			`,
		};
	}

	if (htmlTemplate === "callout-badge") {
		return {
			css: `
				.hf-callout {
					position: absolute; left: 8%; top: 22%;
					display: inline-flex; align-items: center; gap: 10px;
					padding: 10px 18px; border-radius: 999px;
					background: rgba(15, 23, 42, 0.82); border: 1.5px solid #38bdf8;
					color: #f8fafc; font-family: "Segoe UI Emoji", "Segoe UI", sans-serif;
					font-size: ${Math.round(scalePx * 0.72)}px; font-weight: 700;
					opacity: 0; transform: scale(0.82);
				}
				.hf-dot { width: 10px; height: 10px; border-radius: 50%; background: #38bdf8; box-shadow: 0 0 12px #38bdf8; }
			`,
			html: `<div class="hf-callout"><span class="hf-dot"></span><span>${safeTitle}</span></div>`,
			gsapScript: `
				tl.to('.hf-callout', { opacity: 1, scale: 1, duration: 0.35, ease: 'back.out(1.7)' }, 0.1);
				tl.to('.hf-callout', { opacity: 0, scale: 0.9, duration: 0.25 }, Math.max(0.5, DUR - 0.3));
			`,
		};
	}

	if (htmlTemplate === "lower-third-cinema") {
		return {
			css: `
				.hf-l3 {
					position: absolute; left: 7%; bottom: 10%;
					display: flex; align-items: stretch; gap: 12px;
					font-family: "Segoe UI Emoji", "Segoe UI", sans-serif;
					opacity: 0; transform: translateX(-24px);
				}
				.hf-l3-bar { width: 4px; background: #facc15; border-radius: 4px; }
				.hf-l3-t { font-size: ${scalePx}px; font-weight: 800; color: #ffffff; text-shadow: 0 2px 10px rgba(0,0,0,0.8); }
				.hf-l3-s { font-size: ${Math.round(scalePx * 0.58)}px; color: #fde68a; }
			`,
			html: `<div class="hf-l3"><div class="hf-l3-bar"></div><div><div class="hf-l3-t">${safeTitle}</div><div class="hf-l3-s">${safeSub}</div></div></div>`,
			gsapScript: `
				tl.to('.hf-l3', { opacity: 1, x: 0, duration: 0.4, ease: 'power3.out' }, 0.08);
				tl.to('.hf-l3', { opacity: 0, x: -16, duration: 0.3 }, Math.max(0.5, DUR - 0.32));
			`,
		};
	}

	return { css: "", html: "", gsapScript: "" };
}

function buildHyperFramesStageHtml({
	artOverlay,
	htmlTemplate,
	customHtmlScene,
	width,
	height,
	durationSeconds,
	titleText = "",
	subtitleText = "",
	useThreeModule,
}: {
	artOverlay: MotionArtOverlayType;
	htmlTemplate: HtmlStageTemplateType;
	customHtmlScene?: string;
	width: number;
	height: number;
	durationSeconds: number;
	titleText?: string;
	subtitleText?: string;
	useThreeModule: boolean;
}): string {
	const gsapScript = loadOptionalGsapInlineScript();
	const lines = titleText
		.split(/\n|\\n/)
		.map((s) => s.trim())
		.filter(Boolean)
		.slice(0, 3);
	const kineticLinesHtml = lines
		.map(
			(line, idx) =>
				`<div class="k-line" data-idx="${idx}">${escapeHtmlText(line)}</div>`,
		)
		.join("");

	const tpl = buildHtmlTemplateMarkup({
		htmlTemplate,
		width,
		titleText,
		subtitleText,
	});
	const safeCustom = sanitizeCustomHtmlScene({ html: customHtmlScene });
	const isThreeOverlay =
		artOverlay === "three-gold-dust" ||
		artOverlay === "three-bokeh" ||
		artOverlay === "three-luxury-prism";

	return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  html, body {
    margin: 0; padding: 0; width: ${width}px; height: ${height}px;
    overflow: hidden; background: transparent !important;
  }
  canvas#three-canvas, canvas#art-2d-canvas {
    position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none;
  }
  .kinetic-wrap {
    position: absolute; left: 7%; right: 7%; top: 10%;
    display: flex; flex-direction: column; align-items: center; gap: 10px;
    font-family: "Segoe UI Emoji", "Segoe UI", Arial, sans-serif;
    text-align: center;
  }
  .k-bar {
    width: 0%; height: 3px; border-radius: 99px;
    background: linear-gradient(90deg, transparent, #facc15, #fef08a, #facc15, transparent);
    box-shadow: 0 0 18px rgba(250, 204, 21, 0.85);
  }
  .k-line {
    font-size: ${Math.round(Math.max(24, width * 0.052))}px;
    font-weight: 800; line-height: 1.25; color: #fef08a;
    text-shadow: 0 4px 18px rgba(0, 0, 0, 0.85), 0 0 20px rgba(250, 204, 21, 0.45);
    padding: 8px 18px; border-radius: 14px;
    background: rgba(12, 12, 16, 0.72);
    border: 1.5px solid rgba(250, 204, 21, 0.72);
    opacity: 0; transform: translateY(24px) scale(0.92);
  }
  ${tpl.css}
</style>
<script>
// HyperFrames Virtual Clock Hijack
window.__hfNowMs = 0;
Date.now = () => Math.round(window.__hfNowMs);
if (typeof performance !== 'undefined') {
  performance.now = () => window.__hfNowMs;
}
window.__hfTimelines = [];
window.__hfRegisterTimeline = (builder) => {
  if (!window.gsap) return;
  const tl = window.gsap.timeline({ paused: true });
  builder(tl);
  window.__hfTimelines.push(tl);
};
</script>
${gsapScript ? `<script>${gsapScript}</script>` : ""}
</head>
<body>
<canvas id="three-canvas" width="${width}" height="${height}"></canvas>
<canvas id="art-2d-canvas" width="${width}" height="${height}"></canvas>
${
	artOverlay === "gsap-kinetic-title" && kineticLinesHtml
		? `<div class="kinetic-wrap"><div class="k-bar"></div>${kineticLinesHtml}<div class="k-bar"></div></div>`
		: ""
}
${tpl.html}
${safeCustom ? `<div id="hf-custom-stage">${safeCustom}</div>` : ""}

<script>
const DUR = ${Math.max(0.2, durationSeconds).toFixed(3)};
if (window.gsap) {
  const tl = window.gsap.timeline({ paused: true });
  ${
		artOverlay === "gsap-kinetic-title"
			? `
    tl.to('.k-bar', { width: '78%', duration: 0.35, ease: 'power3.out' }, 0);
    tl.to('.k-line', { opacity: 1, y: 0, scale: 1, duration: 0.42, stagger: 0.08, ease: 'back.out(1.7)' }, 0.04);
    tl.to('.k-line, .k-bar', { opacity: 0, y: -14, duration: 0.25, ease: 'power2.in' }, Math.max(0.5, DUR - 0.3));
  `
			: ""
  }
  ${tpl.gsapScript}
  window.__hfTimelines.push(tl);
}
</script>

<script type="module">
const MODE = ${JSON.stringify(artOverlay)};
const USE_THREE = ${JSON.stringify(useThreeModule && isThreeOverlay)};
const W = ${width};
const H = ${height};
const c2d = document.getElementById('art-2d-canvas');
const ctx2d = c2d.getContext('2d');

let threeState = null;

function createGlowSpriteDataUrl(isBokeh) {
  const sc = document.createElement('canvas');
  sc.width = 64; sc.height = 64;
  const sctx = sc.getContext('2d');
  const g = sctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (isBokeh) {
    g.addColorStop(0, 'rgba(255, 248, 210, 0.9)');
    g.addColorStop(0.55, 'rgba(250, 204, 21, 0.42)');
    g.addColorStop(0.85, 'rgba(250, 204, 21, 0.15)');
    g.addColorStop(1, 'rgba(250, 204, 21, 0)');
  } else {
    g.addColorStop(0, 'rgba(255, 252, 235, 1.0)');
    g.addColorStop(0.32, 'rgba(253, 224, 71, 0.72)');
    g.addColorStop(1, 'rgba(245, 158, 11, 0)');
  }
  sctx.fillStyle = g;
  sctx.fillRect(0, 0, 64, 64);
  return sc;
}

if (USE_THREE) {
  try {
    const THREE = await import('https://local.opencut/three/three.module.js');
    const tCanvas = document.getElementById('three-canvas');
    const renderer = new THREE.WebGLRenderer({ canvas: tCanvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(W, H, false);
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, W / H, 0.1, 100);
    camera.position.set(0, 0, 12);

    const count = MODE === 'three-bokeh' ? 48 : (MODE === 'three-luxury-prism' ? 75 : 110);
    const basePositions = new Float32Array(count * 3);
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);

    let seed = 0x517cc1b7;
    const rnd = () => {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      return ((seed >>> 0) / 0xffffffff);
    };

    for (let i = 0; i < count; i++) {
      basePositions[i * 3] = (rnd() - 0.5) * 11;
      basePositions[i * 3 + 1] = (rnd() - 0.5) * 14;
      basePositions[i * 3 + 2] = (rnd() - 0.5) * 8;
      positions[i * 3] = basePositions[i * 3];
      positions[i * 3 + 1] = basePositions[i * 3 + 1];
      positions[i * 3 + 2] = basePositions[i * 3 + 2];
      phases[i] = rnd() * Math.PI * 2;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const tex = new THREE.CanvasTexture(createGlowSpriteDataUrl(MODE === 'three-bokeh'));
    const mat = new THREE.PointsMaterial({
      size: MODE === 'three-bokeh' ? 1.4 : 0.45,
      map: tex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: MODE === 'three-bokeh' ? 0.48 : 0.85,
    });
    const points = new THREE.Points(geom, mat);
    scene.add(points);

    const prisms = [];
    if (MODE === 'three-luxury-prism') {
      const amb = new THREE.AmbientLight(0xfff4d4, 0.9);
      const dir = new THREE.DirectionalLight(0xffd76b, 1.4);
      dir.position.set(5, 8, 6);
      scene.add(amb);
      scene.add(dir);

      const prismGeom = new THREE.OctahedronGeometry(0.46, 0);
      const prismMat = new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xd97706,
        emissiveIntensity: 0.45,
        metalness: 0.85,
        roughness: 0.15,
        wireframe: true,
        transparent: true,
        opacity: 0.78,
      });
      const coords = [
        [-1.95, 3.25, 0.8],
        [1.95, 2.95, -0.3],
        [-1.85, -1.55, 0.5],
        [1.90, -1.25, 1.1],
      ];
      for (const [px, py, pz] of coords) {
        const mesh = new THREE.Mesh(prismGeom, prismMat);
        mesh.position.set(px, py, pz);
        scene.add(mesh);
        prisms.push({ mesh, bx: px, by: py, bz: pz });
      }
    }

    threeState = { THREE, renderer, scene, camera, geom, basePositions, phases, count, mat, points, prisms };
    window.__usedThreeWebGL = true;
  } catch (e) {
    threeState = null;
    window.__usedThreeWebGL = false;
  }
}

window.__hfSeekFrame = (progress, timeSec, energy) => {
  window.__hfNowMs = timeSec * 1000;
  const eVal = typeof energy === 'number' && Number.isFinite(energy) ? energy : 0.4;

  // 1. Scrub all GSAP timelines
  if (Array.isArray(window.__hfTimelines)) {
    for (const tl of window.__hfTimelines) {
      if (tl && typeof tl.totalTime === 'function') {
        const tlDur = typeof tl.duration === 'function' ? tl.duration() : 0;
        if (tlDur > 0) {
          tl.totalTime(Math.min(tlDur, timeSec), false);
        } else {
          tl.progress(Math.max(0, Math.min(1, progress)));
        }
      }
    }
  }

  // 2. Scrub any Web Animations API keyframes (CSS animations)
  if (typeof document.getAnimations === 'function') {
    for (const anim of document.getAnimations()) {
      try {
        anim.pause();
        anim.currentTime = timeSec * 1000;
      } catch {}
    }
  }

  // 3. Render real Three.js 3D WebGL stage
  if (threeState) {
    const { renderer, scene, camera, geom, basePositions, phases, count, mat, points, prisms } = threeState;
    const posAttr = geom.getAttribute('position');
    const arr = posAttr.array;
    for (let i = 0; i < count; i++) {
      const ix = i * 3;
      const bx = basePositions[ix];
      const by = basePositions[ix + 1];
      const bz = basePositions[ix + 2];
      const ph = phases[i];
      arr[ix] = bx + Math.sin(timeSec * 0.9 + ph) * 0.45;
      arr[ix + 1] = (((by + timeSec * (0.85 + 0.35 * eVal) + 7) % 14) - 7);
      arr[ix + 2] = bz + Math.cos(timeSec * 0.7 + ph) * 0.55;
    }
    posAttr.needsUpdate = true;
    points.rotation.y = timeSec * 0.14;
    camera.position.z = 12 - Math.sin(timeSec * 1.1) * 0.35 - eVal * 0.45;
    mat.size = (MODE === 'three-bokeh' ? 1.4 : 0.44) * (1 + eVal * 0.42);

    for (let j = 0; j < prisms.length; j++) {
      const pr = prisms[j];
      pr.mesh.rotation.x = timeSec * 1.1 + j;
      pr.mesh.rotation.y = timeSec * 1.5 + j * 0.7;
      const s = 0.85 + eVal * 0.45;
      pr.mesh.scale.set(s, s, s);
      pr.mesh.position.y = pr.by + Math.sin(timeSec * 1.6 + j) * 0.35;
    }

    renderer.render(scene, camera);
  }

  // 4. Optional 2D Light Leak overlay
  ctx2d.clearRect(0, 0, W, H);
  if (MODE === 'light-leak-warm') {
    const sweep = (progress * 1.4 - 0.2) * W;
    const grad = ctx2d.createRadialGradient(sweep, H * 0.28, 10, sweep, H * 0.28, W * (0.62 + eVal * 0.16));
    grad.addColorStop(0, 'rgba(255, 200, 120, ' + (0.34 + eVal * 0.16).toFixed(2) + ')');
    grad.addColorStop(0.45, 'rgba(255, 110, 75, 0.18)');
    grad.addColorStop(1, 'rgba(255, 90, 60, 0)');
    ctx2d.fillStyle = grad;
    ctx2d.fillRect(0, 0, W, H);
  }
};
window.__hfModuleReady = true;
</script>
</body>
</html>`;
}

async function renderSkiaMotionFallbackPng({
	artOverlay,
	width,
	height,
	outputPath,
}: {
	artOverlay: Exclude<MotionArtOverlayType, "none">;
	width: number;
	height: number;
	outputPath: string;
}): Promise<void> {
	const safeW = Math.max(320, Math.floor(width / 2) * 2);
	const safeH = Math.max(320, Math.floor(height / 2) * 2);
	const canvas = createCanvas(safeW, safeH);
	const ctx = canvas.getContext("2d");

	if (artOverlay === "light-leak-warm") {
		const grad = ctx.createRadialGradient(
			safeW * 0.15,
			safeH * 0.22,
			8,
			safeW * 0.15,
			safeH * 0.22,
			safeW * 0.6,
		);
		grad.addColorStop(0, "rgba(255, 200, 120, 0.34)");
		grad.addColorStop(0.5, "rgba(255, 115, 80, 0.14)");
		grad.addColorStop(1, "rgba(255, 80, 50, 0)");
		ctx.fillStyle = grad;
		ctx.fillRect(0, 0, safeW, safeH);
	} else {
		const count = artOverlay === "three-bokeh" ? 18 : 34;
		for (let i = 0; i < count; i++) {
			const px = ((i * 197 + 43) % 100) * 0.01 * safeW;
			const py = ((i * 263 + 89) % 100) * 0.01 * safeH;
			const radius =
				artOverlay === "three-bokeh" ? 26 + (i % 4) * 10 : 4 + (i % 5) * 2.5;
			const g = ctx.createRadialGradient(px, py, 0, px, py, radius * 2);
			g.addColorStop(0, "rgba(255, 248, 210, 0.85)");
			g.addColorStop(0.45, "rgba(250, 204, 21, 0.30)");
			g.addColorStop(1, "rgba(250, 204, 21, 0)");
			ctx.fillStyle = g;
			ctx.beginPath();
			ctx.arc(px, py, radius * 2, 0, Math.PI * 2);
			ctx.fill();
		}
	}

	await writeFile(outputPath, canvas.toBuffer("image/png"));
}

async function encodePngStreamViaFfmpegPipe({
	fps,
	outputPath,
	onStreamReady,
}: {
	fps: number;
	outputPath: string;
	onStreamReady: ({
		writeFrame,
	}: {
		writeFrame: (pngBuf: Buffer) => Promise<void>;
	}) => Promise<void>;
}): Promise<void> {
	const ff = spawn("ffmpeg", [
		"-y",
		"-v",
		"error",
		"-f",
		"image2pipe",
		"-vcodec",
		"png",
		"-framerate",
		String(fps),
		"-i",
		"pipe:0",
		"-c:v",
		"png",
		"-pix_fmt",
		"rgba",
		outputPath,
	]);

	let stderrChunks = "";
	ff.stderr.on("data", (chunk: Buffer) => {
		stderrChunks += chunk.toString();
	});

	const writeFrame = async (pngBuf: Buffer) => {
		if (!ff.stdin.write(pngBuf)) {
			await once(ff.stdin, "drain");
		}
	};

	try {
		await onStreamReady({ writeFrame });
		ff.stdin.end();
		const [exitCode] = await once(ff, "close");
		if (exitCode !== 0) {
			throw new Error(`ffmpeg image2pipe exited with ${exitCode}: ${stderrChunks}`);
		}
	} catch (err) {
		ff.kill("SIGKILL");
		throw err;
	}
}

/**
 * Renders transparent RGBA artistic 3D Three.js + GSAP + custom HTML motion overlays
 * following the HyperFrames deterministic virtual-clock architecture with zero-disk
 * `image2pipe` FFmpeg streaming (and Skia `@napi-rs/canvas` fallback).
 */
export async function renderMotionArtOverlayAsset({
	artOverlay = "none",
	htmlTemplate = "none",
	customHtmlScene,
	width,
	height,
	durationSeconds = 3.0,
	fps = 24,
	outputDir,
	titleText = "",
	subtitleText = "",
	audioEnvelope,
}: {
	artOverlay?: MotionArtOverlayType | string;
	htmlTemplate?: HtmlStageTemplateType | string;
	customHtmlScene?: string;
	width: number;
	height: number;
	durationSeconds?: number;
	fps?: number;
	outputDir: string;
	titleText?: string;
	subtitleText?: string;
	audioEnvelope?: number[];
}): Promise<RenderedMotionOverlayResult> {
	const validOverlay = MOTION_ART_OVERLAYS.find(
		(m): m is MotionArtOverlayType => m === artOverlay,
	) ?? "none";
	const validTemplate = HTML_STAGE_TEMPLATES.find(
		(t): t is HtmlStageTemplateType => t === htmlTemplate,
	) ?? "none";
	const hasCustom = Boolean(customHtmlScene?.trim());

	if (validOverlay === "none" && validTemplate === "none" && !hasCustom) {
		return { generated: false, isAnimatedVideo: false, backend: "none" };
	}

	const safeW = Math.max(320, Math.floor(width / 2) * 2);
	const safeH = Math.max(320, Math.floor(height / 2) * 2);
	const safeDur = Math.max(0.3, Math.min(20, durationSeconds));
	const safeFps = Math.max(8, Math.min(30, Math.round(fps)));
	const threePaths = resolveThreeBuildPaths();
	const useThreeModule = Boolean(threePaths.modulePath && threePaths.corePath);

	if (canUseHeadlessBrowser()) {
		try {
			const htmlContent = buildHyperFramesStageHtml({
				artOverlay: validOverlay,
				htmlTemplate: validTemplate,
				customHtmlScene,
				width: safeW,
				height: safeH,
				durationSeconds: safeDur,
				titleText,
				subtitleText,
				useThreeModule,
			});
			const frameCount = Math.max(6, Math.round(safeDur * safeFps));
			const movOut = path.join(
				outputDir,
				`motion_art_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.mov`,
			);

			let usedThreeJsWebGL = false;

			await withHeadlessBrowserPage({
				width: safeW,
				height: safeH,
				htmlContent,
				onBeforeLoad: async ({ page }) => {
					await page.route("**/*", async (route) => {
						const reqUrl = route.request().url();
						if (
							reqUrl === "https://local.opencut/three/three.module.js" &&
							threePaths.modulePath
						) {
							await route.fulfill({
								status: 200,
								contentType: "application/javascript",
								body: readFileSync(threePaths.modulePath),
							});
							return;
						}
						if (
							reqUrl === "https://local.opencut/three/three.core.js" &&
							threePaths.corePath
						) {
							await route.fulfill({
								status: 200,
								contentType: "application/javascript",
								body: readFileSync(threePaths.corePath),
							});
							return;
						}
						if (
							reqUrl.startsWith("data:") ||
							reqUrl.startsWith("blob:") ||
							reqUrl === "about:blank"
						) {
							await route.continue();
							return;
						}
						await route.abort();
					});
				},
				fn: async ({ page }) => {
					await page.waitForFunction(
						() => Reflect.get(window, "__hfModuleReady") === true,
						undefined,
						{ timeout: 10_000 },
					);
					usedThreeJsWebGL = await page.evaluate(
						() => Reflect.get(window, "__usedThreeWebGL") === true,
					);

					await encodePngStreamViaFfmpegPipe({
						fps: safeFps,
						outputPath: movOut,
						onStreamReady: async ({ writeFrame }) => {
							for (let i = 0; i < frameCount; i++) {
								const progress = frameCount > 1 ? i / (frameCount - 1) : 1;
								const tSec = i / safeFps;
								const envIdx =
									audioEnvelope && audioEnvelope.length > 0
										? Math.min(
												audioEnvelope.length - 1,
												Math.floor(progress * audioEnvelope.length),
											)
										: -1;
								const energy =
									envIdx >= 0 && audioEnvelope ? audioEnvelope[envIdx] : 0.45;

								await page.evaluate(
									({ p, t, e }: { p: number; t: number; e: number }) => {
										const fn: unknown = Reflect.get(window, "__hfSeekFrame");
										if (typeof fn === "function") {
											Reflect.apply(fn, window, [p, t, e]);
										}
									},
									{ p: progress, t: tSec, e: energy },
								);
								const pngBuf = await page.screenshot({
									type: "png",
									omitBackground: true,
								});
								await writeFrame(pngBuf);
							}
						},
					});
				},
			});

			return {
				generated: true,
				isAnimatedVideo: true,
				assetPath: movOut,
				backend: "hyperframes-browser",
				usedThreeJsWebGL,
				streamingMode: "image2pipe",
			};
		} catch {
			// Fall back cleanly if browser execution fails
		}
	}

	if (validOverlay === "none") {
		return { generated: false, isAnimatedVideo: false, backend: "none" };
	}

	const pngOut = path.join(
		outputDir,
		`motion_art_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.png`,
	);
	await renderSkiaMotionFallbackPng({
		artOverlay: validOverlay,
		width: safeW,
		height: safeH,
		outputPath: pngOut,
	});
	return {
		generated: true,
		isAnimatedVideo: false,
		assetPath: pngOut,
		backend: "skia-fallback",
		usedThreeJsWebGL: false,
		streamingMode: "static-png",
	};
}
