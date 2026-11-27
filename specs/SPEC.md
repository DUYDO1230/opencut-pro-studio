# SPECIFICATION: Next-Gen OpenCut Pro Studio

## 1. Executive Summary

Commercial video editing software like CapCut and Adobe Premiere are closed-source, increasingly locked behind expensive subscriptions, and lack open programmatic APIs for modern AI automation. 

**Next-Gen OpenCut Pro Studio** is an open-source, hybrid cross-platform creative suite that combines:
1. **OpenCut's** modern, reactive Web & Desktop UI (Next.js/React + WGPU).
2. **EffectCraft's** keyframing curves, layer parenting, and motion graphics shaders.
3. **LightCraft's** non-destructive color grading engine (3D LUTs, Color Wheels, Curves).
4. **FilmCraft's** high-throughput multi-track timeline sequencer and clip cache.
5. **Headless Automation Engine & MCP Server:** Allowing AI coding agents and automated batch pipelines to programmatically construct, edit, and render videos without human intervention.

---

## 2. Target Persona & User Scenarios

* **Scenario A - The AI Content Creator:** An automated script generates news/social videos (voiceover via ElevenLabs, footage via Pexels, captions via Whisper), outputs a JSON Timeline, and renders 50 videos concurrently on a headless server.
* **Scenario B - The Hybrid Editor:** An automated pipeline creates an 80% finished video draft (cutting silence, adding subtitles, auto-zooming). The creator opens the OpenCut GUI to fine-tune transitions, color grade with LightCraft wheels, and polish with EffectCraft bezier motion before exporting.
* **Scenario C - Enterprise & Privacy-Sensitive Teams:** Organizations requiring video production without exposing sensitive corporate footage to foreign cloud providers.

---

## 3. Functional Requirements

### 3.1. Unified Timeline & Multi-Track Sequencer
* Support arbitrary tracks: Video, Audio, Motion Graphics / Overlay, Subtitles/Captions, Adjustment Layers.
* Real-time preview zoom, snapping, ripple edit, razor tool, slip & slide edits.
* Speed ramping and time remapping with bezier curve easing.

### 3.2. Motion Graphics & Visual Effects (Derived from EffectCraft)
* Cubic Bezier Graph Editor for all transform properties (Position, Scale, Rotation, Opacity, Anchor Point).
* Motion blur simulation and path interpolation.
* Reusable WGSL shader effect pipeline (Glitch, Chroma Key, Blur, Distortion, Glow).

### 3.3. Color Grading & Finishing (Derived from LightCraft)
* Non-destructive Color Adjustment panel (`AdjustmentView` — "LightCraft Pro Color Studio" in Assets sidebar) with 5 Hollywood 3D LUT presets and Temperature, Exposure, Contrast, Saturation controls.
* Core TS color engine (`custom_modules/pro_color_grade/color_wheels.ts`) supporting `.cube` 3D LUT parsing, 3-Way Color Wheels (Lift, Gamma, Gain), and CCT Kelvin shift.
* *(Upcoming)* Direct GPU shader hook binding `AdjustmentView` controls to live WebGL/WebCodecs compositor & custom `.cube` file upload.

### 3.4. Subtitle & Typography Engine
* Word-level animated / bold high-contrast karaoke captions (Alex Hormozi yellow style `#FFFF00` with `#000000` stroke).
* SRT / VTT import and export.
* Integration hook for local Whisper.cpp / OpenAI Whisper & `VoiceStudio` (`c:\capcut\voice_studio` cloned).

### 3.5. Headless Automation, Muse AI Gateway & Agentic Interface
* Automation pipeline (`custom_modules/automation_pipeline/generate_timeline.ts` & `demo_auto_edit.ts`) outputting `generated_project.json` (1080x1920 @ 30fps).
* Live REST Gateway Bridge (`apps/web/src/app/api/muse/route.ts` & `custom_modules/muse_ai_bridge/muse_gateway.ts`) supporting `GET` health check and `POST` actions (`create_auto_edit`, `add_captions`, `cut_silence`, `apply_color_grade`, `render_export`) with `targetRatio` (`9:16`, `16:9`, `1:1`).
* Public HTTPS exposure via Cloudflare Tunnel (`cloudflared tunnel --url http://localhost:3000`) launched automatically alongside the editor via `c:\capcut\start_studio.bat`.
* *(Upcoming)* MCP Server wrapper & browser IndexedDB/FFmpeg auto-persistence for projects created via `/api/muse`.

---

## 4. Non-Functional Requirements
* **Frame Rate:** 60 FPS smooth GUI timeline playback on modern hardware.
* **Memory Footprint:** Efficient buffer recycling using Rust arena allocators for cached frame bitmaps.
* **Platform Support:** Windows, macOS, Linux, and Web (WebAssembly).

### 4.1. Production Deployment & Security Requirements (Phase 8)
* **Standalone Server Readiness:** Next.js `output: "standalone"` build (`server.js` + static/public assets) must start cleanly in production mode on both Windows standalone (`start_studio.bat`) and Linux Docker (`docker-compose.yml`) with zero secret warnings.
* **Cryptographic Secrets:** `BETTER_AUTH_SECRET` (>= 32 chars high-entropy) and `MUSE_API_KEY` configured in `.env.local` and validated via `apps/web/src/env/web.ts`. `/api/muse` enforces `Authorization: Bearer <key>` or `x-api-key` whenever `MUSE_API_KEY` is present.
* **Persistent Cross-Platform Project Store:** `MUSE_PROJECTS_DIR` environment variable allows Docker volumes (`/data/muse_projects`) and Windows local folders (`c:\capcut\custom_modules\muse_projects`) to persist `muse_*.json` timelines across container or process restarts.
* **Resilient Tunnel & Healthcheck:** Docker healthcheck uses built-in `bun` HTTP fetch against `/api/health`; Windows launcher automatically captures the active `trycloudflare.com` (or Named Tunnel) URL into `c:\capcut\tunnel_url.txt`.

### 4.2. Big Update: Full Creative Suite Fusion (Phase 9)
* **LightCraft Full 3-Way Wheels & `.cube` 3D LUT Engine:** OpenCut color grading engine parses standard Adobe `.cube` 3D LUT files (`parseCubeLUT`) with trilinear interpolation, 3-Way Wheels (`lift`, `gamma`, `gain`), and `tint` directly inside both the Canvas compositor (`AdjustmentView`) and FFmpeg render pipeline (`buildFfmpegColorFilters`).
* **EffectCraft Pro Motion Pack:** Expand `TransitionsView` and Muse timeline builder with AE Cubic Bezier motion presets (`fade-in`, `fade-out`, `zoom-punch-in`, `ken-burns-zoom`, `slide-left-whip`, `slide-up-reveal`, `pop-bounce`).
* **VoiceStudio Neural Voiceover & Dubbing Bridge:** Lightweight Python TTS microservice (`c:\capcut\custom_modules\voice_bridge\synthesize.py` running inside `c:\capcut\voice_studio\.venv` with optional full `VoiceStudio` HTTP server delegation) exposing `GET/POST /api/voice` & `/api/voice/files/[filename]` to synthesize Vietnamese/English speech and attach directly onto OpenCut `tracks.audio` (`LibraryAudioElement`).
* **FilmCraft Audio DSP & Headless FFmpeg MP4 Export:** `ffmpeg-renderer.ts` executes real server-side MP4 rendering (`libx264` + `libass` burned Hormozi subtitles + FilmCraft `afftdn` / `acompressor` / `loudnorm` audio DSP + LightCraft color filters + aspect ratio framing + optional AI Voiceover mixing) via `POST /api/muse` (`render_export` or `autoRender: true`), serving finished `.mp4` downloads via `/api/muse/renders/[filename]`.

### 4.3. Production Video Factory Upgrade (Phase 10)
* **FilmCraft Smart Framing (`fitMode`: `blur-fill` | `crop` | `contain`):** Eliminates black letterbox borders on 16:9 -> 9:16 vertical exports via Gaussian background fill (`boxblur=25:3`) or full-bleed center crop.
* **Hormozi Karaoke Subtitles & SRT Parser (`captionMode`: `karaoke` | `block`):** Builds word-by-word ASS `\kf` highlighting cues plus bidirectional SRT subtitle import/export (`parseSrtToCues`, `formatSrtFromCues`).
* **Multi-Clip `xfade` Transitions & Speed Multiplier (`clips[]`, `transitionType`, `speed`):** Stitches multiple remote/local clips sequentially with FFmpeg `xfade` transitions (`fade`, `wipeleft`, `wiperight`, `slideup`, `smoothleft`, `zoomin`) + `acrossfade` + playback speed scaling (`0.5x`–`3.0x`).
* **Real Silence Jump-Cut (`cut_silence` + `silencedetect`):** Analyzes source audio waveform via FFmpeg `silencedetect` (`detectSpeechSegments`) to cut dead air into non-silent speech intervals on both timeline and MP4 render.
* **LightCraft Film Emulation & Factory Overlays (`filmLook`, `vignette`, `filmGrain`, `bgm`, `watermark`):** Adds film stock presets (`KodakPortra`, `FujiVelvia`, `Cinestill800T`), organic grain (`noise`), vignette, balanced Background Music mixing (`bgm.url`), and crisp corner watermark text (`drawtext`).

### 4.4. Premiere Pro VIP Pack Upgrade (Phase 11 — `v3.1.0-premiere`)
* **Essential Sound Auto-Ducking (`sidechaincompress` / `bgm.ducking`):** Dynamically attenuates background music during spoken dialogue / AI voiceover and smoothly restores BGM level in speech gaps using FFmpeg `sidechaincompress`, preserving backwards compatibility when disabled (`ducking: false`).
* **Auto-Transcribe Speech-to-Text (`autoTranscribe` & `transcribe_video`):** Uses local `faster-whisper` inside `c:\capcut\voice_studio\.venv` to transcribe raw video audio into word-timed cues + `.srt` automatically when no manual `transcript`/`srt` is provided, feeding both OpenCut timeline captions and `karaoke` MP4 renders.
* **Warp Stabilizer, Optical Flow & Smart GPU Encoder Probing (`stabilize`, `opticalFlow`, `hardwareAccel`):** Supports 2-pass FFmpeg `vidstabdetect` + `vidstabtransform` stabilization, optional `minterpolate` optical-flow smoothing, and dynamic runtime probing of `h264_nvenc` / `h264_qsv` / `h264_amf` with transparent CPU `libx264` fallback reporting (`encoderUsed`, `hardwareFallbackReason`).

### 4.5. AI Animation & Consistent Character Studio (Phase 12 — `v3.2.0-cartoon`)
* **Character Bible Persistence (`register_character`, `list_characters`):** Stores locked AI character profiles (`characterId`, `style`, `visualTraits`, `voiceId`, `seed`, `referenceImageUrl` / local portrait asset served via `/api/muse/characters/assets/[filename]`) and generates deterministic consistent scene prompts.
* **Pluggable AI Scene Providers (`gemini`, `fal`, `comfyui`, `local-card`):** Routes scene generation cleanly to Google Gemini/Imagen (`GEMINI_API_KEY`), Fal.ai Flux Kontext/Kling (`FAL_KEY`), local ComfyUI (`COMFYUI_URL`), or built-in offline FFmpeg 2.5D character compositing when no paid key is present.
* **Multi-Character Cartoon Episode Compiler (`produce_cartoon_episode`):** Synthesizes per-character VoiceStudio speech per scene, animates scene images/portraits into 30fps 2.5D Ken Burns/pan motion clips matched to dialogue duration, auto-generates synchronized karaoke captions, and stitches all scenes through the Phase 10/11 FFmpeg factory (`xfade`, `bgm.ducking`, color look, watermark, GPU probe).

### 4.6. CapCut Pro Video Understanding & Color-True NLE (Phase 13 — `v3.3.0-capcut`)
* **Visual & Audio Video Understanding (`analyze_video`):** Before editing raw footage, extracts exact stream metadata (resolution, aspect ratio, color space/primaries/range, audio presence), runs `faster-whisper` transcription, `silencedetect`, scene-change timestamps (`select='gt(scene,0.28)'`), per-interval RMS energy + FFmpeg `signalstats` exposure/saturation/cast metrics, and generates an annotated **Storyboard Contact Sheet JPG** (with burned `MM:SS.s` timestamps) + individual keyframe URLs so Muse AI can visually inspect scenes, spot highlights/mistakes, and understand what is in the video before cutting.
* **Color-True Original Fidelity (`colorPreset: "Original"`, BT.709 / Source Tag Preservation, `-crf 17`):** Raw footage editing MUST preserve original video colors cleanly by default (`Original` neutral LUT, zero unrequested `eq`/`colorbalance` filters, BT.709 color tags preserved, `targetRatio: "original"` matching source dimensions when not overridden). Only when `analyze_video` detects underexposure, overexposure, flat contrast, or color cast will Muse recommend an adjustment and **ask the user before grading**.
* **CapCut Multi-Segment NLE Cuts & Visual Effects Ecosystem (`segments[]` + `capcut-effects.ts`):** Supports per-segment `start`/`end` highlight trimming from raw videos, per-segment `speed` (`0.25x`–`4.0x`), `zoom` motion (`none`, `slow-in`, `slow-out`, `punch-in`, `pan-left`, `pan-right`), CapCut visual effects (`sharpen-hd`, `flash-in`, `cinematic-glow`, `shake-beat`, `glitch-rgb`, `bw-dramatic`, `dreamy-soft`, `vignette-soft`), 17 CapCut transitions (`cut` hard jump cut, `fade`, `fadeblack`, `fadewhite`, `wipeleft`, `wiperight`, `slideup`, `slidedown`, `smoothleft`, `smoothright`, `smoothup`, `smoothdown`, `zoomin`, `circleopen`, `radial`, `pixelize`, `dissolve`), and optional animated `hookTitle` overlays — with zero unwanted `"UNTITLED VIDEO"` subtitles when no transcript is present.

### 4.7. CapCut Pro Viral Parity & OSS Core Fusion (Phase 15 — `v3.5.0-capcut`)
* **Schema & Multi-Clip Effect/Zoom Parity:** Eliminate schema drift between `clips[]`, `segments[]`, and `capcut-effects.ts` via shared exported registries (`CAPCUT_EFFECT_IDS`, `CAPCUT_ZOOM_IDS`, `CAPCUT_TRANSITION_IDS`) plus backward-compatible aliases (`shake-impact` -> `shake-beat`, `film-warm` -> `cinematic-glow`, `slow-zoom-glow` -> `dreamy-soft`).
* **OSS Beat Sync & Tempo Engine (`@audio/beat` MIT core):** Decode BGM/source audio via FFmpeg PCM -> run STFT Spectral Flux onset & dynamic-programming beat tracking (`detect`, `tempo`, `beatTrack`, `onsets`), expose `analyze_audio_beats`, and optionally snap `clips[]`/`segments[]` cuts + `autoSfx` hits cleanly to musical beats (`beatSync: true`).
* **Auto Transition SFX Synthesizer (`sfx-engine.ts` + Freesound bridge):** Deterministically synthesize studio-quality stereo transition SFX (`whoosh`, `pop`, `flash-impact`, `riser`) in pure DSP, map each transition/cut event when `autoSfx` is active (`auto` | `whoosh` | `pop` | `flash-impact` | `none`), and delay-mix cleanly at exact timeline cut/xfade timestamps without distorting speech or BGM ducking.
* **Animated Emoji & Multi-Line Hook Title Canvas Renderer (`@napi-rs/canvas` Skia MIT):** Upgrade `hookTitle` (supporting `YellowImpact`, `WhiteBox`, `NeonBadge`, `GoldLuxury` + `pop-bounce`/`slide-up`/`fade`) to render wrapped multi-line Unicode + Color Emoji + gradient pill cards into transparent RGBA PNGs composited with spring pop-bounce / slide entrance via FFmpeg `overlay` (no truncated `drawtext` plain text).
* **CapCut Velocity Speed Curves & Content-Aware Auto-Reframe (`smartcrop` MIT):** Support nonlinear Velocity curves (`speedCurve`: `none`, `montage`, `hero`, `bullet`, `jump-cut`, `flash-in`, `flash-out`) using continuous cubic-bezier time-remapping (`setpts`) AND `fitMode: "auto-reframe"` powered by Jonas Wagner's `smartcrop` (MIT) Laplace edge + skin + saturation saliency engine when changing aspect ratio (preserving `targetRatio: "original"` default).

### 4.8. Artistic Cinema, Motion Art & WebGL Shader Fusion (Phase 16 — `v3.6.0-cinema`)
* **OSS Repo Evaluation & Selection Policy:**
  * **Adopted (`MIT` / `Apache-2.0` / Free):** `HyperFrames` deterministic virtual-clock HTML->Canvas architecture (`playwright-core` + pre-installed Edge/Chrome), `GSAP` (`SplitText`/timeline/easing motion choreography), `Three.js` (`three-gold-dust` / `three-bokeh` 3D particles & light overlays), `gl-transitions` (227 MIT GLSL WebGL transition shaders rendered cleanly without brittle Windows C++ FFmpeg rebuilds), FFmpeg 8.1.2 built-in Film-Art filters (`tmix`, `lagfun`, `rgbashift`, `lenscorrection`, `lut3d`), and AI Shot Quality / Saliency Scoring (`blurdetect` + `signalstats` + `@huggingface/transformers` / Skia foreground segmentation).
  * **Explicitly Deferred / Skipped:** `Remotion` (source-available commercial restrictions for `>=4` seat organizations & React bundle overhead vs `HyperFrames`/GSAP), `Manim` (specialized math/LaTeX diagrams rather than artistic live-footage cinema), and `Blender MCP` (requires interactive Blender daemon + minutes-per-shot CGI rendering; reserved only for future standalone Hero 3D Intro generation).
* **Artistic Camera Choreography & Film-Art Presets (`artStyle`, `cinemaBars`, expanded `zoom`):**
  * Expand camera angle presets (`dolly-tilt-up`, `dolly-tilt-down`, `ken-burns-diagonal`, `whip-zoom-in`, `float-handheld`) + FFmpeg Film-Art visual styles (`shutter-drag`, `dream-trail`, `prism-chromatic`, `film-halation`, `anamorphic-scope`) + optional 2.39:1 `cinemaBars` matte while strictly respecting `colorPreset: "Original"`.
* **Headless WebGL `gl-transitions` & `HyperFrames`-Style `Three.js` + `GSAP` Motion Overlay Engine:**
  * Compile real GLSL fragment shaders from `gl-transitions` (`gl:Dreamy`, `gl:BloomDissolve`, `gl:CrossZoom`, `gl:Kaleidoscope`, `gl:Swirl`, `gl:Ripple`, `gl:DirectionalWarp`, `gl:LinearBlur`, `gl:Cube`, `gl:Burn`, `gl:ZoomInCircles`, `gl:WaterDrop`, `gl:GlitchMemories`, `gl:PageCurl`) between clip boundaries cleanly with deterministic FFmpeg fallback.
  * Render `artOverlay` (`three-gold-dust`, `three-bokeh`, `light-leak-warm`, `gsap-kinetic-title`) into transparent RGBA frames/video via deterministic virtual-clock Chromium/Edge (`omitBackground: true`) or fast Skia `@napi-rs/canvas` fallback, composited seamlessly over footage via FFmpeg `overlay`.
* **AI Cinematic Director (`editStyle`, Best-Highlight Sharpness Scoring, Text-Behind-Subject & RIFE Hook):**
  * Add `editStyle` blueprints (`standard`, `luxury-showcase`, `cinematic-poetic`, `rhythm-montage`), FFmpeg `blurdetect` + `signalstats` window scoring in `analyze_video` (`bestHighlightWindow` & `shotQuality`), optional `textBehindSubject` foreground-mask layering, and optional `RIFE_BIN_PATH` Vulkan optical-flow slow-mo hook (`opticalFlow`).

### 4.9. Tri-Core Remotion + HyperFrames + FFmpeg Deep Studio (`Phase 17 — v4.0.0-core`)
* **Architectural Decision (ADR-017):** User explicitly authorized Strategy #2 (installing real `remotion`, `@remotion/renderer`, `@remotion/bundler`, `@remotion/motion-blur`, `@remotion/shapes` for personal/small-team `<=3` license tier) fused with an upgraded **HyperFrames** full-virtual-clock 30fps pipe compositor + true **Three.js 3D WebGL** particle/prism engine and **FFmpeg 8.1.2 Deep Multi-Track & Optical Core**. Next.js Turbopack stays clean by isolating Remotion bundling/rendering behind a hashed bundle cache + external worker (`scripts/remotion-worker.mjs`) and `serverExternalPackages`.
* **Core 1 — Remotion Real Motion Graphics & Physics Engine (`remotionEngine`):**
  * Install `remotion`, `@remotion/bundler`, `@remotion/renderer`, `@remotion/motion-blur`, `@remotion/shapes`.
  * Build genuine TSX compositions (`RemotionStudio`) driven by `spring()`, `interpolate()`, `<Sequence>`, `<AbsoluteFill>`, `@remotion/motion-blur` (`<Trail>` / `<CameraMotionBlur>`), and `@remotion/shapes`:
    - `remotionTemplate`: `"none"` | `"luxury-callout"` | `"kinetic-beat-words"` | `"audio-reactive-spectrum"` | `"brand-end-card"`.
  * Inject frame-accurate `audioEnvelope[]` extracted from FFmpeg PCM audio so Remotion shapes, spring glow, and typography pulse in lockstep with musical kicks/beats, outputting transparent VP9/ProRes RGBA overlays composited cleanly onto BT.709 video.
* **Core 2 — HyperFrames Full Virtual-Clock + True Three.js 3D + Custom AI HTML Stage:**
  * Upgrade `motion-art-compositor.ts` to inject a full deterministic Virtual Clock shim (`Date.now`, `performance.now`, `requestAnimationFrame`, `GSAP timeline`, `Web Animations API`) and stream raw PNG frames over FFmpeg stdin (`image2pipe`) cleanly up to full clip duration at 24–30fps (no 4s/12fps disk PNG cap).
  * Replace 2D dot gradients in `three-gold-dust` and `three-bokeh` with **real `three` WebGL 3D `PerspectiveCamera` + Z-depth particle clouds + `three-luxury-prism` 3D rotating wireframe shards** synchronized to `audioEnvelope[]`.
  * Add **`customHtmlScene` & rich HTML/GSAP stage templates (`htmlTemplate`: `"luxury-glass-card"` | `"callout-badge"` | `"lower-third-cinema"`)** with strict Playwright network-request blocking (`abort` external non-data URLs) so Muse AI (`Heo`) can author custom HTML+CSS+GSAP scenes safely.
* **Core 3 — FFmpeg 8.1.2 Deep Multi-Track & Optical Core (`layoutMode`, `boomerang`, `freezeFrame`, True Halation, `spotlight-dof`, Camera Roll):**
  * Fix `film-halation` using real highlight separation (`split`, `lutyuv` luma key, `gblur`, `blend=all_mode=screen`) instead of blurred sharpen; add `spotlight-dof` radial depth-of-field subject mask (`boxblur` outer field + sharp center focus).
  * Support Multi-Track Spatial Layouts (`layoutMode`: `"single"` | `"split-vertical"` | `"split-horizontal"` | `"grid-2x2"` | `"pip"`) for side-by-side process-vs-result, 4-angle collages, and rounded Picture-in-Picture overlays.
  * Support temporal & camera choreography enhancements: `reverse` / `boomerang` loops, `freezeAtEnd` (`tpad=stop_mode=clone`), `orbit-drift` & `pan-tilt-roll` subtle rotation (`rotate`), plus per-frame `extractAudioEnergyEnvelope` PCM analyzer.
* **Color & API Compatibility Invariant:** Keep `colorPreset: "Original"` (BT.709 neutral) and `targetRatio: "original"` strictly untouched as defaults across all new cores, upgrading `/api/muse` cleanly to **`v4.0.0-core`**.

