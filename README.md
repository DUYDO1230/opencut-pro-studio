# 🎬 OpenCut Pro Studio — Tri-Core AI Video Engine (`v4.0.0-core`)

Headless + Web NLE Video Production Studio fusing **3 core video engines** under one unified Muse AI / OpenAI-compatible JSON Gateway (`/api/muse`):

1. **FFmpeg 8.1.2 Deep Multi-Track & Optical Core (`~70.6%`):**
   - Multi-clip CapCut NLE (`clips[]` & `segments[]`, up to 24 clips), `beatSync` (`@audio/beat` MIT), procedural `autoSfx` (`whoosh`, `pop`, `flash-impact`, `riser`), nonlinear `speedCurve` (`montage`, `hero`, `bullet`, `jump-cut`, `flash-in`, `flash-out`), `smartcrop` `auto-reframe`.
   - Multi-Track Spatial Layouts (`layoutMode`: `single`, `split-vertical`, `split-horizontal`, `grid-2x2`, `pip`).
   - True Luma-Only Highlight Halation (`film-halation` via `lutyuv + blend=c0_mode=screen:c1_expr=A:c2_expr=A` preserving 100% BT.709 `Original` chroma), `spotlight-dof`, `shutter-drag`, `dream-trail`, `prism-chromatic`, `anamorphic-scope`, `cinemaBars` (2.39:1), 13 camera moves (`orbit-drift`, `pan-tilt-roll`, `whip-zoom-in`, `dolly-tilt-up`, `ken-burns-diagonal`...), `reverse`, `boomerang`, `freezeSeconds`.
   - Per-frame PCM RMS energy envelope (`audioReactive`) + Broadcast Audio DSP (`afftdn` + `acompressor` + `loudnorm -14 LUFS`) + Essential Sound BGM auto-ducking (`sidechaincompress`).

2. **HyperFrames Virtual-Clock Pipe + Real Three.js 3D + WebGL GLSL Core (`~19.1%`):**
   - Deterministic Virtual Clock (`Date.now`, `performance.now`, `GSAP`, Web Animations API) streaming RGBA via FFmpeg `image2pipe` up to 24–30fps.
   - Real **Three.js WebGL 3D** overlays (`three-luxury-prism`, `three-gold-dust`, `three-bokeh`) + network-isolated `htmlTemplate` (`luxury-glass-card`, `callout-badge`, `lower-third-cinema`) & AI-authorable `customHtmlScene`.
   - 18 curated MIT **`gl-transitions`** WebGL GLSL fragment shaders (`gl:Dreamy`, `gl:BloomDissolve`, `gl:CrossZoom`, `gl:Kaleidoscope`, `gl:Swirl`, `gl:LightRays`, `gl:Prisms`...).

3. **Remotion 4 Real TSX Motion Graphics Core (`~10.3%`):**
   - Isolated Node worker (`scripts/remotion-worker.mjs`) with hashed webpack bundle cache running genuine `remotion`, `@remotion/bundler`, `@remotion/renderer`, `@remotion/motion-blur` (`<Trail>`, `<CameraMotionBlur>`), and `@remotion/shapes`.
   - Transparent ProRes 4444 alpha (`yuva444p10le`) templates (`luxury-callout`, `kinetic-beat-words`, `audio-reactive-spectrum`, `brand-end-card`) pulsed frame-by-frame by FFmpeg PCM `audioEnvelope[]`.

---

## 🚀 Quick Start (Local / Production Standalone)

### Prerequisites
- [Bun](https://bun.sh/) (`>= 1.2`) & Node.js (`>= 20`)
- [FFmpeg](https://ffmpeg.org/) (`>= 7.0`, tested with `8.1.2`) in `PATH`
- Chromium or Microsoft Edge installed (for headless WebGL `gl-transitions`, HyperFrames 3D, and Remotion 4)
- Optional: Python 3.10+ (`faster-whisper` + `edge-tts`) for local AI Voiceover & Transcription (`custom_modules/voice_bridge/`)

### 1. Configure Environment
```bash
cp opencut-classic/apps/web/.env.example opencut-classic/apps/web/.env.local
# Edit .env.local to set BETTER_AUTH_SECRET and optional MUSE_API_KEY
```

### 2. Install Dependencies & Run Tests
```bash
cd opencut-classic
bun install
cd apps/web
bun test src/app/api src/lib/render src/lib/muse src/lib/cartoon src/lib/voice src/effects src/transitions
```

### 3. Production Standalone Build & Launch
```bash
cd opencut-classic
bun run build:web
```
On Windows, launch the standalone server + tunnel with:
```bat
start_studio.bat
```
Or via Docker:
```bash
cd opencut-classic
docker compose up --build
```

---

## 🤖 Muse AI / Agent Tool Integration
- **Gateway Endpoint:** `POST /api/muse`
- **Live OpenAI Tool Schema:** `GET /api/muse?format=schema`
- **Full Training & API Guide:** [docs/MUSE_AI_TRAINING_AND_CONNECTION_GUIDE.md](docs/MUSE_AI_TRAINING_AND_CONNECTION_GUIDE.md)
- **Spec-Kit Architecture & Tasks:** [specs/SPEC.md](specs/SPEC.md), [specs/PLAN.md](specs/PLAN.md), [specs/TASKS.md](specs/TASKS.md)
