import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { resolveLocalCharacterAssetFromUrl } from "@/lib/cartoon/character-store";
import { resolveWorkspaceRoot } from "@/lib/muse/workspace-root";
import {
	downloadRemoteMediaSafe,
	renderLocalClipsToMp4,
	type RenderMp4Result,
} from "@/lib/render/ffmpeg-renderer";
import { resolveHeadlessBrowserExecutablePath } from "@/lib/render/headless-browser";
import { renderRemotionFullSceneSegment } from "@/lib/render/remotion-bridge";
import { synthesizeVoice } from "@/lib/voice/voice-service";

const execFileAsync = promisify(execFile);

export interface HybridEditorialMetric {
	value: string;
	label: string;
}

export interface HybridEditorialMediaSpec {
	/** Hero opening image (e.g. storefront, studio, hero product) — full-bleed cinematic prologue. */
	openingHero: string;
	/** CSS object-position for openingHero, e.g. "66% 42%" to focus on lightbox/subject. */
	openingFocus?: string;
	/** Primary large Bento card image (e.g. artisan 3D CAD or hero craft shot). */
	bentoPrimary: string;
	/** Secondary bottom-left Bento image (e.g. close-up craft / microscope). */
	bentoSecondaryLeft: string;
	/** Secondary bottom-right Bento image (e.g. finishing detail). */
	bentoSecondaryRight: string;
	/** Main website / product homepage screenshot shown inside 3D macOS browser. */
	webHome: string;
	/** Optional FFmpeg crop expression for webHome, e.g. "crop=722:397:302:126". */
	webHomeCrop?: string;
	/** Top photo for FFmpeg Split-Screen comparison (real craft / workshop). */
	splitTopPhoto: string;
	/** Bottom webpage / catalog screenshot for FFmpeg Split-Screen comparison. */
	splitBottomWeb: string;
	/** Optional FFmpeg crop expression for splitBottomWeb. */
	splitBottomCrop?: string;
	/** Dark-mode signature showcase screenshot (e.g. Custom Grillz / Hero Line). */
	darkShowcaseWeb: string;
	/** Optional FFmpeg crop expression for darkShowcaseWeb. */
	darkShowcaseCrop?: string;
	/** Bespoke / Contact / Order CTA webpage screenshot. */
	ctaWeb: string;
	/** Optional FFmpeg crop expression for ctaWeb. */
	ctaWebCrop?: string;
}

export interface HybridEditorialLaunchSpec {
	brandName: string;
	locationTag?: string;
	prologueTag?: string;
	openingEyebrow?: string;
	openingSubtitle?: string;
	bentoEyebrow?: string;
	bentoTitle?: string;
	bentoTopTag?: string;
	bentoPrimaryLabel?: string;
	browserEyebrow?: string;
	tagline?: string;
	taglineItalic?: string;
	websiteUrl?: string;
	contactText?: string;
	splitLabel?: string;
	darkSectionEyebrow?: string;
	darkSectionTitle?: string;
	darkSectionSub?: string;
	darkSectionUrl?: string;
	darkTags?: string[];
	ctaEyebrow?: string;
	ctaHeadline?: string;
	ctaWebUrl?: string;
	ctaButtonText?: string;
	endEyebrow?: string;
	metrics?: HybridEditorialMetric[];
	media: HybridEditorialMediaSpec;
	voiceover?: {
		text?: string;
		voice?: string;
		rate?: string;
		audioUrl?: string;
	};
	bgmUrl?: string;
	bgmPath?: string;
	bgmVolume?: number;
	bgmDucking?: boolean;
	outputFilename?: string;
	hardwareAccel?: string;
	width?: number;
	height?: number;
	fps?: number;
}

export interface HybridEditorialLaunchResult {
	success: boolean;
	render: RenderMp4Result;
	voiceoverAudioUrl?: string;
	voiceoverDurationSeconds?: number;
	tiersUsed: {
		hyperframesSegments: number;
		remotionSegments: number;
		ffmpegSplitSegments: number;
		glTransitions: number;
	};
}

const SAFE_CROP_RE = /^crop=[0-9:]+$/;

function escapeHtml(raw: string): string {
	return raw
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

function escapeDrawtext(raw: string): string {
	return raw
		.replaceAll("\\", "\\\\")
		.replaceAll(":", "\\:")
		.replaceAll("'", "\\'");
}

function sanitizeFocusPosition(raw?: string): string {
	if (!raw) return "50% 45%";
	const cleaned = raw.trim();
	if (/^[0-9]{1,3}%\s+[0-9]{1,3}%$/.test(cleaned)) {
		return cleaned;
	}
	return "50% 45%";
}

async function resolveImageToLocalJpg({
	source,
	cropExpr,
	workDir,
	name,
	tempDownloads,
}: {
	source: string;
	cropExpr?: string;
	workDir: string;
	name: string;
	tempDownloads: string[];
}): Promise<string> {
	const trimmed = source.trim();
	if (!trimmed) {
		throw new Error(`Missing image source for ${name}`);
	}

	let rawLocalPath: string | null = resolveLocalCharacterAssetFromUrl({
		url: trimmed,
	});
	if (!rawLocalPath && /^https?:\/\//i.test(trimmed)) {
		const downloaded = await downloadRemoteMediaSafe({
			mediaUrl: trimmed,
			prefix: `ed_${name}`,
			ext: "img",
		});
		tempDownloads.push(downloaded);
		rawLocalPath = downloaded;
	} else if (!rawLocalPath && existsSync(trimmed)) {
		rawLocalPath = trimmed;
	}

	if (!rawLocalPath || !existsSync(rawLocalPath)) {
		throw new Error(`Unable to resolve media asset for ${name}: ${trimmed}`);
	}

	const cleanJpg = path.join(workDir, `clean_${name}.jpg`);
	const vf =
		cropExpr && SAFE_CROP_RE.test(cropExpr.trim()) ? cropExpr.trim() : "null";

	await execFileAsync(
		"ffmpeg",
		["-y", "-v", "error", "-i", rawLocalPath, "-vf", vf, "-q:v", "2", cleanJpg],
		{ timeout: 30_000 },
	);
	return cleanJpg;
}

async function fileToDataUri(filePath: string): Promise<string> {
	const buf = await readFile(filePath);
	return `data:image/jpeg;base64,${buf.toString("base64")}`;
}

export function buildFullBleedCinemaOpeningHtml({
	storefrontUri,
	openingFocus = "50% 45%",
	locationTag = "SAIGON ATELIER",
	prologueTag = "00 / PROLOGUE",
	openingEyebrow = "BESPOKE JEWELLERY WORKSHOP",
	brandName,
	openingSubtitle = "THIẾT KẾ · GIA CÔNG RIÊNG",
	contactText = "",
	durationSec = 3.9,
	width = 720,
	height = 1280,
}: {
	storefrontUri: string;
	openingFocus?: string;
	locationTag?: string;
	prologueTag?: string;
	openingEyebrow?: string;
	brandName: string;
	openingSubtitle?: string;
	contactText?: string;
	durationSec?: number;
	width?: number;
	height?: number;
}): string {
	const focus = sanitizeFocusPosition(openingFocus);
	return `<!doctype html><html><head><meta charset="utf-8"/><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${width}px;height:${height}px;overflow:hidden;background:#080706;font-family:"Segoe UI",sans-serif;position:relative}
.serif{font-family:"Times New Roman",Cambria,serif}
</style></head><body>
  <div style="position:absolute;inset:0;overflow:hidden;">
    <img id="img" src="${storefrontUri}" style="width:100%;height:100%;object-fit:cover;object-position:${focus};display:block;filter:contrast(1.06) brightness(0.92);" />
  </div>
  <div style="position:absolute;inset:0;background:
    linear-gradient(180deg, rgba(8,7,6,0.88) 0%, rgba(8,7,6,0.36) 24%, rgba(8,7,6,0.06) 46%, rgba(8,7,6,0.38) 68%, rgba(8,7,6,0.95) 88%, #080706 100%),
    radial-gradient(circle at 56% 44%, transparent 24%, rgba(8,7,6,0.58) 85%);">
  </div>
  <div id="barTop" style="position:absolute;left:0;right:0;top:0;height:240px;background:#080706;"></div>
  <div id="barBot" style="position:absolute;left:0;right:0;bottom:0;height:240px;background:#080706;"></div>
  <div id="meta" style="position:absolute;top:64px;left:44px;right:44px;display:flex;justify-content:space-between;align-items:center;">
    <div style="display:flex;align-items:center;gap:10px;">
      <span style="width:24px;height:1px;background:#C2A578;display:inline-block;"></span>
      <span style="font-size:11px;font-weight:600;letter-spacing:0.32em;color:#D8C39E;">${escapeHtml(locationTag)}</span>
    </div>
    <span style="font-size:11px;font-weight:600;letter-spacing:0.26em;color:rgba(246,242,234,0.55);">${escapeHtml(prologueTag)}</span>
  </div>
  <div id="titleWrap" style="position:absolute;left:44px;right:44px;bottom:108px;">
    <div style="font-size:11px;font-weight:600;letter-spacing:0.38em;color:#C2A578;margin-bottom:14px;">${escapeHtml(openingEyebrow)}</div>
    <div id="brand" class="serif" style="color:#F6F2EA;font-size:52px;line-height:1.06;letter-spacing:0.12em;">${escapeHtml(brandName)}</div>
    <div id="rule" style="height:1px;background:linear-gradient(90deg,#C2A578,rgba(194,165,120,0.08));margin:20px 0 16px;width:240px;"></div>
    <div style="display:flex;justify-content:space-between;align-items:center;color:rgba(246,242,234,0.72);font-size:13px;letter-spacing:0.16em;">
      <span>${escapeHtml(openingSubtitle)}</span>
      <span style="color:#D8C39E;">${escapeHtml(contactText)}</span>
    </div>
  </div>
<script>
const c=(v)=>Math.max(0,Math.min(1,v));
const eo=(x)=>1-Math.pow(1-c(x),3);
const lr=(a,b,p)=>a+(b-a)*p;
window.__render=(t)=>{
  const open=eo(t/1.15);
  const textIn=eo((t-0.25)/1.1);
  const d=c(t/${durationSec.toFixed(2)});
  document.getElementById("img").style.transform=\`scale(\${lr(1.52,1.36,d)})\`;
  document.getElementById("barTop").style.height=\`\${lr(240,0,open)}px\`;
  document.getElementById("barBot").style.height=\`\${lr(240,0,open)}px\`;
  document.getElementById("meta").style.opacity=textIn;
  document.getElementById("meta").style.transform=\`translateY(\${lr(-12,0,textIn)}px)\`;
  document.getElementById("titleWrap").style.opacity=textIn;
  document.getElementById("titleWrap").style.transform=\`translateY(\${lr(28,0,textIn)}px)\`;
  document.getElementById("brand").style.letterSpacing=\`\${lr(0.08,0.16,d)}em\`;
  document.getElementById("rule").style.width=\`\${lr(40,360,eo((t-0.35)/1.2))}px\`;
};
window.__render(0);
</script></body></html>`;
}

export function buildSilkBrowser3DHtml({
	homeUri,
	browserEyebrow = "THE NEW DIGITAL ATELIER",
	tagline = "Chế Tác Thiết Kế Riêng",
	taglineItalic = "Chuẩn Mực Kim Hoàn",
	websiteUrl = "bespoke-studio.app",
	metrics,
	durationSec = 5.2,
	width = 720,
	height = 1280,
}: {
	homeUri: string;
	browserEyebrow?: string;
	tagline?: string;
	taglineItalic?: string;
	websiteUrl?: string;
	metrics: HybridEditorialMetric[];
	durationSec?: number;
	width?: number;
	height?: number;
}): string {
	const m =
		metrics.length >= 3
			? metrics.slice(0, 3)
			: [
					{ value: "3D CAD", label: "DỰNG MẪU" },
					{ value: "0.02mm", label: "ĐỘ CHUẨN" },
					{ value: "18K / 24K", label: "VÀNG NGUYÊN CHẤT" },
				];
	return `<!doctype html><html><head><meta charset="utf-8"/><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${width}px;height:${height}px;overflow:hidden;background:#F5F1E8;font-family:"Segoe UI",sans-serif;padding:84px 32px 70px;display:flex;flex-direction:column;justify-content:space-between}
.serif{font-family:"Times New Roman",Cambria,serif}
</style></head><body>
  <div id="head" style="text-align:center;">
    <div style="display:inline-flex;align-items:center;gap:8px;padding:6px 16px;border-radius:99px;background:rgba(140,115,80,0.1);border:1px solid rgba(140,115,80,0.28);color:#7A6242;font-size:11px;font-weight:700;letter-spacing:0.22em;margin-bottom:18px;">
      <span style="width:7px;height:7px;border-radius:99px;background:#10B981;"></span>
      ${escapeHtml(browserEyebrow)}
    </div>
    <div class="serif" style="color:#1A1815;font-size:44px;line-height:1.16;">${escapeHtml(tagline)}<br/><span style="font-style:italic;color:#7A6242;">${escapeHtml(taglineItalic)}</span></div>
  </div>
  <div style="perspective:1200px;display:flex;justify-content:center;align-items:center;">
    <div id="browser" style="width:${Math.round(width - 64)}px;background:#FFF;border-radius:16px;overflow:hidden;border:1px solid rgba(26,24,21,0.1);box-shadow:0 40px 88px rgba(24,19,12,0.18),0 10px 24px rgba(24,19,12,0.08);position:relative;">
      <div style="height:30px;background:#FAF8F5;border-bottom:1px solid rgba(0,0,0,0.06);display:flex;align-items:center;padding:0 14px;gap:6px;">
        <span style="width:8px;height:8px;border-radius:99px;background:#D6D1C7;"></span>
        <span style="width:8px;height:8px;border-radius:99px;background:#D6D1C7;"></span>
        <span style="width:8px;height:8px;border-radius:99px;background:#D6D1C7;"></span>
        <span style="margin:0 auto;font-size:11px;color:#6B655D;background:rgba(0,0,0,0.045);padding:2px 16px;border-radius:99px;letter-spacing:0.05em;">${escapeHtml(websiteUrl)}</span>
      </div>
      <img src="${homeUri}" style="width:100%;display:block;" />
      <div id="sheen" style="position:absolute;top:0;bottom:0;width:150px;background:linear-gradient(100deg,transparent,rgba(255,255,255,0.42),transparent);transform:skewX(-18deg);pointer-events:none;left:-260px;"></div>
    </div>
  </div>
  <div id="foot" style="display:flex;justify-content:space-between;align-items:center;padding-top:24px;border-top:1px solid rgba(26,24,21,0.12);">
    <div style="text-align:center;flex:1;"><div class="serif" style="font-size:24px;color:#1A1815;">${escapeHtml(m[0].value)}</div><div style="font-size:10px;letter-spacing:0.2em;color:#7A7268;margin-top:4px;">${escapeHtml(m[0].label.toUpperCase())}</div></div>
    <div style="width:1px;height:32px;background:rgba(26,24,21,0.12);"></div>
    <div style="text-align:center;flex:1;"><div class="serif" style="font-size:24px;color:#1A1815;">${escapeHtml(m[1].value)}</div><div style="font-size:10px;letter-spacing:0.2em;color:#7A7268;margin-top:4px;">${escapeHtml(m[1].label.toUpperCase())}</div></div>
    <div style="width:1px;height:32px;background:rgba(26,24,21,0.12);"></div>
    <div style="text-align:center;flex:1;"><div class="serif" style="font-size:24px;color:#1A1815;">${escapeHtml(m[2].value)}</div><div style="font-size:10px;letter-spacing:0.2em;color:#7A7268;margin-top:4px;">${escapeHtml(m[2].label.toUpperCase())}</div></div>
  </div>
<script>
const c=(v)=>Math.max(0,Math.min(1,v));
const eo=(x)=>1-Math.pow(1-c(x),3);
const eio=(x)=>{const k=c(x);return k<0.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2;};
const lr=(a,b,p)=>a+(b-a)*p;
window.__render=(t)=>{
  const pIn=eo(t/1.8);
  const pDrift=c(t/${durationSec.toFixed(2)});
  document.getElementById("head").style.transform=\`translateY(\${lr(24,0,eo(t/1.0))}px)\`;
  document.getElementById("head").style.opacity=eo(t/0.9);
  const rx=lr(13,0,pIn);
  const ry=lr(-10,1.5,eio(pDrift));
  const sc=lr(0.92,1.02,pDrift);
  document.getElementById("browser").style.transform=\`rotateX(\${rx}deg) rotateY(\${ry}deg) scale(\${sc})\`;
  const sp=c((t-1.1)/1.7);
  document.getElementById("sheen").style.left=\`\${lr(-240,860,eio(sp))}px\`;
  document.getElementById("foot").style.opacity=eo((t-0.45)/1.0);
};
window.__render(0);
</script></body></html>`;
}

export function buildObsidianShowcaseHtml({
	darkWebUri,
	darkSectionEyebrow = "03 / SIGNATURE STUDIO",
	darkSectionTitle = "Signature Collection",
	darkSectionSub = "Chế tác tinh xảo theo yêu cầu",
	darkSectionUrl = "bespoke-studio.app/signature",
	darkTags = ["SOLID 18K GOLD", "VVS DIAMONDS", "CUSTOM FIT"],
	durationSec = 4.2,
	width = 720,
	height = 1280,
}: {
	darkWebUri: string;
	darkSectionEyebrow?: string;
	darkSectionTitle?: string;
	darkSectionSub?: string;
	darkSectionUrl?: string;
	darkTags?: string[];
	durationSec?: number;
	width?: number;
	height?: number;
}): string {
	const pills = darkTags
		.slice(0, 3)
		.map(
			(tag) =>
				`<span style="padding:10px 18px;border-radius:99px;background:rgba(255,255,255,0.05);border:1px solid rgba(194,165,120,0.3);color:#F6F2EA;font-size:12px;letter-spacing:0.14em;">${escapeHtml(tag)}</span>`,
		)
		.join("");
	return `<!doctype html><html><head><meta charset="utf-8"/><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${width}px;height:${height}px;overflow:hidden;background:#09090B;background-image:radial-gradient(circle at 50% 42%,rgba(194,165,120,0.16),transparent 58%);font-family:"Segoe UI",sans-serif;padding:90px 32px 84px;display:flex;flex-direction:column;justify-content:space-between}
.serif{font-family:"Times New Roman",Cambria,serif}
</style></head><body>
  <div id="head" style="text-align:center;">
    <div style="font-size:12px;font-weight:600;letter-spacing:0.34em;color:#C2A578;margin-bottom:14px;">${escapeHtml(darkSectionEyebrow)}</div>
    <div class="serif" style="color:#F6F2EA;font-size:48px;">${escapeHtml(darkSectionTitle)}</div>
    <div style="color:rgba(246,242,234,0.66);font-size:15px;margin-top:10px;letter-spacing:0.04em;">${escapeHtml(darkSectionSub)}</div>
  </div>
  <div style="perspective:1100px;display:flex;justify-content:center;">
    <div id="browser" style="width:${Math.round(width - 64)}px;background:#141417;border-radius:16px;overflow:hidden;border:1px solid rgba(194,165,120,0.32);box-shadow:0 40px 92px rgba(0,0,0,0.78);">
      <div style="height:30px;background:#1B1B1F;border-bottom:1px solid rgba(255,255,255,0.08);display:flex;align-items:center;padding:0 14px;gap:6px;">
        <span style="width:8px;height:8px;border-radius:99px;background:rgba(255,255,255,0.22);"></span>
        <span style="width:8px;height:8px;border-radius:99px;background:rgba(255,255,255,0.22);"></span>
        <span style="width:8px;height:8px;border-radius:99px;background:rgba(255,255,255,0.22);"></span>
        <span style="margin:0 auto;font-size:11px;color:rgba(255,255,255,0.65);background:rgba(255,255,255,0.06);padding:2px 16px;border-radius:99px;">${escapeHtml(darkSectionUrl)}</span>
      </div>
      <img src="${darkWebUri}" style="width:100%;display:block;" />
    </div>
  </div>
  <div id="tags" style="display:flex;justify-content:center;gap:12px;">${pills}</div>
<script>
const c=(v)=>Math.max(0,Math.min(1,v));
const eo=(x)=>1-Math.pow(1-c(x),3);
const lr=(a,b,p)=>a+(b-a)*p;
window.__render=(t)=>{
  const pIn=eo(t/1.5);
  const pDrift=c(t/${durationSec.toFixed(2)});
  document.getElementById("head").style.transform=\`translateY(\${lr(22,0,pIn)}px)\`;
  document.getElementById("head").style.opacity=pIn;
  document.getElementById("browser").style.transform=\`rotateX(\${lr(9,0,pIn)}deg) scale(\${lr(0.95,1.03,pDrift)})\`;
  document.getElementById("tags").style.opacity=eo((t-0.35)/1.0);
};
window.__render(0);
</script></body></html>`;
}

async function renderHyperFramesHtmlToMp4({
	html,
	durationSec,
	outputPath,
	width,
	height,
	fps,
	browser,
}: {
	html: string;
	durationSec: number;
	outputPath: string;
	width: number;
	height: number;
	fps: number;
	browser: import("playwright-core").Browser;
}): Promise<void> {
	const totalFrames = Math.max(12, Math.round(durationSec * fps));
	const context = await browser.newContext({
		viewport: { width, height },
		deviceScaleFactor: 1,
	});
	const page = await context.newPage();
	await page.setContent(html, { waitUntil: "load" });

	const ff = spawn(
		"ffmpeg",
		[
			"-y",
			"-f",
			"image2pipe",
			"-vcodec",
			"mjpeg",
			"-r",
			String(fps),
			"-i",
			"pipe:0",
			"-c:v",
			"libx264",
			"-preset",
			"veryfast",
			"-crf",
			"16",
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
			"-an",
			outputPath,
		],
		{ stdio: ["pipe", "ignore", "pipe"] },
	);

	let ffErr = "";
	ff.stderr.on("data", (d) => {
		ffErr += d.toString();
	});
	const ffExit = new Promise<void>((resolve, reject) => {
		ff.on("close", (code) => {
			if (code === 0) resolve();
			else reject(new Error(`HyperFrames pipe failed (${code}): ${ffErr.slice(-400)}`));
		});
	});

	try {
		for (let f = 0; f < totalFrames; f++) {
			const t = f / fps;
			await page.evaluate((sec) => {
				(window as unknown as { __render?: (s: number) => void }).__render?.(sec);
			}, t);
			const jpeg = await page.screenshot({ type: "jpeg", quality: 93 });
			if (!ff.stdin.write(jpeg)) {
				await new Promise<void>((r) => ff.stdin.once("drain", r));
			}
		}
		ff.stdin.end();
		await ffExit;
	} finally {
		await context.close();
	}
}

async function buildFfmpegSplitComparisonSegment({
	topPhotoPath,
	bottomWebPath,
	label,
	outputPath,
	durationSec,
	width,
	height,
	fps,
}: {
	topPhotoPath: string;
	bottomWebPath: string;
	label: string;
	outputPath: string;
	durationSec: number;
	width: number;
	height: number;
	fps: number;
}): Promise<void> {
	const barH = 44;
	const topH = Math.floor((height - barH) * 0.488);
	const botH = height - topH - barH;
	const safeLabel = escapeDrawtext(label || "02 / HAUTE JOAILLERIE   •   BESPOKE COLLECTION");

	const filterComplex = [
		`[0:v]scale=${width}:${topH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${topH}[top]`,
		`color=c=0x161412:s=${width}x${barH}:d=${durationSec.toFixed(3)}:r=${fps},drawbox=x=0:y=0:w=iw:h=1:color=0xC2A578@0.5:t=fill,drawbox=x=0:y=ih-1:w=iw:h=1:color=0xC2A578@0.5:t=fill,drawtext=fontfile='C\\:/Windows/Fonts/segoeui.ttf':text='${safeLabel}':fontcolor=0xE5D3B3:fontsize=15:x=(w-text_w)/2:y=(h-text_h)/2[mid]`,
		`[1:v]scale=${width - 32}:${botH - 36}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${width}:${botH}:(ow-iw)/2:(oh-ih)/2:color=0xF5F1E8[bot]`,
		`[top][mid][bot]vstack=inputs=3,fps=${fps},format=yuv420p[vout]`,
	].join(";");

	await execFileAsync(
		"ffmpeg",
		[
			"-y",
			"-loop",
			"1",
			"-i",
			topPhotoPath,
			"-loop",
			"1",
			"-i",
			bottomWebPath,
			"-t",
			durationSec.toFixed(3),
			"-filter_complex",
			filterComplex,
			"-map",
			"[vout]",
			"-c:v",
			"libx264",
			"-preset",
			"veryfast",
			"-crf",
			"16",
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
			"-an",
			outputPath,
		],
		{ timeout: 60_000 },
	);
}

/**
 * Produces a 3-Tier Hybrid Luxury Launch Film combining:
 * - Tier 1 (HyperFrames): Full-bleed Cinema Opening + Warm Silk 3D Browser + Obsidian Dark Showcase
 * - Tier 2 (Remotion 4): Spring-Physics Bento Grid & Animated Metrics + Interactive CTA & Cartier End Card
 * - Tier 3 (FFmpeg Deep Core + WebGL GLSL): Split-Screen Workshop<->Catalog + 5 GLSL transitions + Halation + AutoSFX + BGM Ducking
 */
export async function produceHybridEditorialLaunch(
	spec: HybridEditorialLaunchSpec,
): Promise<HybridEditorialLaunchResult> {
	const width = spec.width ?? 720;
	const height = spec.height ?? 1280;
	const fps = spec.fps ?? 30;
	const workDir = await mkdtemp(path.join(tmpdir(), "opencut_editorial_"));
	const tempDownloads: string[] = [];

	try {
		// 1) Optional VoiceStudio synthesis
		let voiceoverAudioUrl = spec.voiceover?.audioUrl;
		let voiceoverDurationSeconds: number | undefined;
		if (!voiceoverAudioUrl && spec.voiceover?.text?.trim()) {
			const vo = await synthesizeVoice({
				text: spec.voiceover.text,
				voice: spec.voiceover.voice ?? "vi-male",
				rate: spec.voiceover.rate ?? "+6%",
			});
			voiceoverAudioUrl = vo.audioUrl;
			voiceoverDurationSeconds = vo.durationSeconds;
		}

		// Scale 6 segment durations cleanly to match voiceover duration when present
		const transDur = 0.45;
		const baseWeights = [3.9, 5.0, 5.2, 4.8, 4.2, 4.6];
		const baseRawSum = baseWeights.reduce((a, b) => a + b, 0); // 27.7s -> ~25.45s after 5x0.45 transitions
		const targetTotal = voiceoverDurationSeconds
			? Math.max(16, voiceoverDurationSeconds + 0.65)
			: 25.2;
		const scaleFactor = (targetTotal + 5 * transDur) / baseRawSum;
		const durs = baseWeights.map((d) =>
			Math.max(2.4, Number((d * scaleFactor).toFixed(2))),
		);

		// 2) Prepare & optionally crop all media assets
		const [
			openingImg,
			bentoPrimaryImg,
			bentoLeftImg,
			bentoRightImg,
			webHomeImg,
			splitTopImg,
			splitBotImg,
			darkWebImg,
			ctaWebImg,
		] = await Promise.all([
			resolveImageToLocalJpg({
				source: spec.media.openingHero,
				workDir,
				name: "opening",
				tempDownloads,
			}),
			resolveImageToLocalJpg({
				source: spec.media.bentoPrimary,
				workDir,
				name: "bento_primary",
				tempDownloads,
			}),
			resolveImageToLocalJpg({
				source: spec.media.bentoSecondaryLeft,
				workDir,
				name: "bento_left",
				tempDownloads,
			}),
			resolveImageToLocalJpg({
				source: spec.media.bentoSecondaryRight,
				workDir,
				name: "bento_right",
				tempDownloads,
			}),
			resolveImageToLocalJpg({
				source: spec.media.webHome,
				cropExpr: spec.media.webHomeCrop,
				workDir,
				name: "web_home",
				tempDownloads,
			}),
			resolveImageToLocalJpg({
				source: spec.media.splitTopPhoto,
				workDir,
				name: "split_top",
				tempDownloads,
			}),
			resolveImageToLocalJpg({
				source: spec.media.splitBottomWeb,
				cropExpr: spec.media.splitBottomCrop,
				workDir,
				name: "split_bot",
				tempDownloads,
			}),
			resolveImageToLocalJpg({
				source: spec.media.darkShowcaseWeb,
				cropExpr: spec.media.darkShowcaseCrop,
				workDir,
				name: "dark_web",
				tempDownloads,
			}),
			resolveImageToLocalJpg({
				source: spec.media.ctaWeb,
				cropExpr: spec.media.ctaWebCrop,
				workDir,
				name: "cta_web",
				tempDownloads,
			}),
		]);

		const [
			openingUri,
			bentoPrimaryUri,
			bentoLeftUri,
			bentoRightUri,
			webHomeUri,
			darkWebUri,
			ctaWebUri,
		] = await Promise.all([
			fileToDataUri(openingImg),
			fileToDataUri(bentoPrimaryImg),
			fileToDataUri(bentoLeftImg),
			fileToDataUri(bentoRightImg),
			fileToDataUri(webHomeImg),
			fileToDataUri(darkWebImg),
			fileToDataUri(ctaWebImg),
		]);

		const seg1 = path.join(workDir, "seg_01_hyper_opening.mp4");
		const seg2 = path.join(workDir, "seg_02_remotion_bento.mp4");
		const seg3 = path.join(workDir, "seg_03_hyper_browser3d.mp4");
		const seg4 = path.join(workDir, "seg_04_ffmpeg_split.mp4");
		const seg5 = path.join(workDir, "seg_05_hyper_obsidian.mp4");
		const seg6 = path.join(workDir, "seg_06_remotion_cta_end.mp4");

		const metrics: HybridEditorialMetric[] =
			spec.metrics && spec.metrics.length >= 3
				? spec.metrics.slice(0, 3)
				: [
						{ value: "0.02mm", label: "Độ chính xác" },
						{ value: "18K / 24K", label: "Vàng nguyên chất" },
						{ value: "100%", label: "Hoàn thiện thủ công" },
					];

		// 3) Tier 1 — HyperFrames Virtual Clock HTML/CSS 3D segments
		const executablePath = resolveHeadlessBrowserExecutablePath();
		if (!executablePath) {
			throw new Error("Headless browser unavailable for Hybrid Editorial Launch");
		}
		const { chromium } = await import("playwright-core");
		const browser = await chromium.launch({
			executablePath,
			headless: true,
			args: ["--no-sandbox", "--disable-dev-shm-usage"],
		});

		try {
			await renderHyperFramesHtmlToMp4({
				html: buildFullBleedCinemaOpeningHtml({
					storefrontUri: openingUri,
					openingFocus: spec.media.openingFocus,
					locationTag: spec.locationTag,
					prologueTag: spec.prologueTag,
					openingEyebrow: spec.openingEyebrow,
					brandName: spec.brandName,
					openingSubtitle: spec.openingSubtitle,
					contactText: spec.contactText,
					durationSec: durs[0],
					width,
					height,
				}),
				durationSec: durs[0],
				outputPath: seg1,
				width,
				height,
				fps,
				browser,
			});

			await renderHyperFramesHtmlToMp4({
				html: buildSilkBrowser3DHtml({
					homeUri: webHomeUri,
					browserEyebrow: spec.browserEyebrow,
					tagline: spec.tagline,
					taglineItalic: spec.taglineItalic,
					websiteUrl: spec.websiteUrl,
					metrics: [
						{ value: "3D CAD", label: "DỰNG MẪU" },
						metrics[0],
						metrics[1],
					],
					durationSec: durs[2],
					width,
					height,
				}),
				durationSec: durs[2],
				outputPath: seg3,
				width,
				height,
				fps,
				browser,
			});

			await renderHyperFramesHtmlToMp4({
				html: buildObsidianShowcaseHtml({
					darkWebUri,
					darkSectionEyebrow: spec.darkSectionEyebrow,
					darkSectionTitle: spec.darkSectionTitle,
					darkSectionSub: spec.darkSectionSub,
					darkSectionUrl:
						spec.darkSectionUrl ??
						(spec.websiteUrl ? `${spec.websiteUrl}/signature` : undefined),
					darkTags: spec.darkTags,
					durationSec: durs[4],
					width,
					height,
				}),
				durationSec: durs[4],
				outputPath: seg5,
				width,
				height,
				fps,
				browser,
			});
		} finally {
			await browser.close();
		}

		// 4) Tier 2 — Remotion 4 Full-Scene Spring Physics segments
		const [bentoRes, ctaRes] = await Promise.all([
			renderRemotionFullSceneSegment({
				compositionId: "EditorialBentoScene",
				inputProps: {
					eyebrow: spec.bentoEyebrow ?? "01 / THE ATELIER CRAFT",
					title: spec.bentoTitle ?? "Chế Tác Chuẩn Xác",
					topRightTag: spec.bentoTopTag ?? "3D CAD · MICROSCOPE",
					primaryLabel: spec.bentoPrimaryLabel ?? "3D CAD · BESPOKE STUDIO",
					primaryImage: bentoPrimaryUri,
					secondaryLeftImage: bentoLeftUri,
					secondaryRightImage: bentoRightUri,
					metrics,
				},
				width,
				height,
				durationSeconds: durs[1],
				fps,
				outputPath: seg2,
			}),
			renderRemotionFullSceneSegment({
				compositionId: "EditorialCtaEndScene",
				inputProps: {
					ctaEyebrow: spec.ctaEyebrow ?? "04 / BESPOKE ORDER",
					ctaHeadline: spec.ctaHeadline ?? "Từ ý tưởng đến tuyệt tác.",
					ctaWebImage: ctaWebUri,
					ctaWebUrl:
						spec.ctaWebUrl ??
						(spec.websiteUrl ? `${spec.websiteUrl}/bespoke` : ""),
					ctaButtonText: spec.ctaButtonText ?? "GỬI YÊU CẦU CHẾ TÁC →",
					endEyebrow: spec.endEyebrow ?? "NOW LIVE ONLINE",
					brandName: spec.brandName,
					websiteUrl: spec.websiteUrl ?? "",
					contactText: spec.contactText
						? `HOTLINE · ZALO ${spec.contactText}`
						: "",
				},
				width,
				height,
				durationSeconds: durs[5],
				fps,
				outputPath: seg6,
			}),
		]);

		if (!bentoRes.rendered || !ctaRes.rendered) {
			throw new Error("Remotion 4 full-scene renderer failed to produce editorial segments");
		}

		// 5) Tier 3 — FFmpeg Deep Core Split-Screen segment
		await buildFfmpegSplitComparisonSegment({
			topPhotoPath: splitTopImg,
			bottomWebPath: splitBotImg,
			label:
				spec.splitLabel ?? "02 / HAUTE JOAILLERIE   •   23+ BESPOKE CREATIONS",
			outputPath: seg4,
			durationSec: durs[3],
			width,
			height,
			fps,
		});

		// Resolve BGM (explicit path > local uploaded asset > remote url > bundled luxury track)
		let resolvedBgmPath = spec.bgmPath;
		if (!resolvedBgmPath && spec.bgmUrl) {
			const localBgmHit = resolveLocalCharacterAssetFromUrl({
				url: spec.bgmUrl,
			});
			if (localBgmHit) {
				resolvedBgmPath = localBgmHit;
			} else if (/^https?:\/\//i.test(spec.bgmUrl)) {
				const bgmDest = await downloadRemoteMediaSafe({
					mediaUrl: spec.bgmUrl,
					prefix: "ed_bgm",
					ext: "mp3",
				});
				tempDownloads.push(bgmDest);
				resolvedBgmPath = bgmDest;
			}
		}
		if (!resolvedBgmPath) {
			const defaultLuxuryBgm = path.join(
				resolveWorkspaceRoot(),
				"custom_modules",
				"character_assets",
				"luxury_poradovskyi.mp3",
			);
			if (existsSync(defaultLuxuryBgm)) {
				resolvedBgmPath = defaultLuxuryBgm;
			}
		}

		// 6) Final Master Assembly via OpenCut renderLocalClipsToMp4 + WebGL GLSL + Halation + AutoSFX + Ducking
		const outputFilename =
			spec.outputFilename ?? `editorial_${Date.now()}.mp4`;
		const render = await renderLocalClipsToMp4({
			sourcePaths: [seg1, seg2, seg3, seg4, seg5, seg6],
			outputFilename,
			ratio: "original",
			fitMode: "crop",
			grade: {
				temperature: 0,
				exposure: 0,
				contrast: 100,
				saturation: 100,
			},
			artStyle: "film-halation",
			artOverlay: "none",
			remotionTemplate: "none",
			cinemaBars: false,
			transitionType: "gl:BloomDissolve",
			transitionDuration: transDur,
			clipSpecs: [
				{ transition: "gl:BloomDissolve", transitionDuration: transDur },
				{ transition: "gl:DirectionalWarp", transitionDuration: transDur },
				{ transition: "gl:CrossZoom", transitionDuration: transDur },
				{
					zoom: "zoom-in-smooth",
					transition: "gl:LightRays",
					transitionDuration: transDur,
				},
				{ transition: "gl:Dreamy", transitionDuration: transDur },
				{},
			],
			voiceoverAudioUrl,
			bgmPath: resolvedBgmPath,
			bgmVolume: spec.bgmVolume ?? 0.22,
			bgmDucking: spec.bgmDucking !== false,
			autoSfx: "auto",
			sfxVolume: 0.34,
			audioPreset: "broadcast",
			hardwareAccel: spec.hardwareAccel ?? "auto",
		});

		return {
			success: true,
			render,
			voiceoverAudioUrl,
			voiceoverDurationSeconds,
			tiersUsed: {
				hyperframesSegments: 3,
				remotionSegments: 2,
				ffmpegSplitSegments: 1,
				glTransitions: render.glTransitionsCount ?? 5,
			},
		};
	} finally {
		await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
		for (const tmpPath of tempDownloads) {
			await rm(tmpPath, { force: true }).catch(() => undefined);
		}
	}
}
