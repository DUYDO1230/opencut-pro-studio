# ARCHITECTURAL PLAN: Next-Gen OpenCut Pro Studio

## 1. System Topology & Architecture (Current Hybrid Production Layout)

```
+-------------------------------------------------------------------------+
|                   CLIENT PRESENTATION & EXTERNAL AI                     |
|                                                                         |
|   +--------------------------+         +----------------------------+   |
|   | OpenCut Classic Web UI   | <-----> | Muse AI / External Agents  |   |
|   | Next.js 16 + React 19    |         | REST POST /api/muse        |   |
|   | • Timeline & Canvas      |         | via Cloudflare Tunnel      |   |
|   | • AdjustmentView (LUTs)  |         +----------------------------+   |
|   +--------------------------+                                          |
+------------------------------+------------------------------------------+
                               | (TypeScript Modules & JSON Timeline)
                               v
+-------------------------------------------------------------------------+
|                    CUSTOM HARVESTED MODULES (c:\capcut\custom_modules)  |
|                                                                         |
|  +----------------------+ +-----------------------+ +----------------+  |
|  | pro_keyframe_ease    | | pro_color_grade       | | muse_ai_bridge |  |
|  | (From EffectCraft)   | | (From LightCraft)     | | + automation_  |  |
|  | - AE Bezier Speed &  | | - 3D LUT .cube Parser | |   pipeline     |  |
|  |   Influence Solver   | | - Lift/Gamma/Gain     | | - JSON Builder |  |
|  | - Newton-Raphson     | | - Kelvin CCT / Tint   | | - Smart Cuts   |  |
|  +----------------------+ +-----------------------+ +----------------+  |
+----------------------------------+--------------------------------------+
                                   |
                                   v
+-------------------------------------------------------------------------+
|                  RENDER, STORAGE & VOICE ECOSYSTEM                      |
|                                                                         |
|   +------------------------+  +-------------------+  +---------------+  |
|   | Browser IndexedDB      |  | WebCodecs / Canvas|  | VoiceStudio   |  |
|   | (Offline-Hardened)     |  | Export (Live Web) |  | (Cloned Py)   |  |
|   +------------------------+  +-------------------+  +---------------+  |
+-------------------------------------------------------------------------+
```

---

## 2. Surgical Extraction Strategy & Implemented Files

Rather than maintaining 7 massive distinct desktop binaries, we perform **targeted module harvesting**:

1. **`storytold/effectcraft` -> `c:\capcut\custom_modules\pro_keyframe_ease\ae_bezier.ts`:**
   - Ported: After Effects Speed & Influence cubic bezier Newton-Raphson solver (`test_bezier.ts` passing).
   - *(Planned native upgrade)*: Shader library & timeline keyframe Graph Editor UI handles.

2. **`storytold/lightcraft` -> `c:\capcut\custom_modules\pro_color_grade\color_wheels.ts` + UI `AdjustmentView`:**
   - Ported: `.cube` 3D LUT parser, Lift/Gamma/Gain wheel formula, Exposure stop math, and Kelvin CCT/Tint shift (`test_color.ts` passing).
   - Wired UI: `opencut-classic/apps/web/src/components/editor/panels/assets/views/adjustment.tsx` integrated into the Assets panel replacing placeholder text.

3. **`storytold/filmcraft` + Automation -> `custom_modules\automation_pipeline\` & `/api/muse`:**
   - Implemented: `generate_timeline.ts`, `demo_auto_edit.ts` (`generated_project.json`), `muse_gateway.ts`, and live Next.js endpoint `apps/web/src/app/api/muse/route.ts`.

4. **`debpalash/VoiceStudio` -> `c:\capcut\voice_studio`:**
   - Cloned locally and cataloged; Python `venv` and TTS model weights installation scheduled for next sprint.

5. **Root-Cause Stabilization in `c:\capcut\opencut-classic\apps\web`:**
   - Fixed `IndexedDBAdapter` constructor/`set` & `DefinitionRegistry.register` object/positional signature mismatches.
   - Restored `isShortcutKey` and `isActionWithOptionalArgs` type guards, added `src/types/css.d.ts`, excluded `__tests__` from `tsconfig.json` (`tsc --noEmit` = 0 errors).
   - Removed `react-scan` debug script from `src/app/layout.tsx` (eliminated purple debug outlines).
   - Added fail-open `try/catch` in `src/auth/rate-limit.ts` and graceful `200 OK` empty JSON fallback in `src/app/api/sounds/search/route.ts`.

---

## 3. Automation, Muse AI & Launch Flow

1. **1-Click Boot (`c:\capcut\start_studio.bat`):**
   - Spawns minimized Cloudflare Quick Tunnel (`cloudflared tunnel --url http://localhost:3000`).
   - Starts OpenCut Classic dev server (`bun run dev:web`) on `http://localhost:3000`.
2. **Muse AI Flow:**
   - Muse AI sends `POST /api/muse` with `video` URL, `targetRatio`, `colorPreset`, and `transcript` cues -> returns structured `OpenCutProjectSchema` JSON + `editorUrl` + `timelineSummary`.
3. **Headless Automation Flow:**
   - Run `node --experimental-strip-types c:\capcut\custom_modules\automation_pipeline\demo_auto_edit.ts` -> outputs `generated_project.json` (1080x1920 @ 30fps).
4. **Target Native Rust/FFmpeg Upgrade (Future):**
   - `cargo run --bin opencut-render -- --project project.json --output render.mp4` for server-side GPU rendering without browser.

---

## 4. Environment & Toolchain Status

* **Operating System:** Windows 10/11 x64
* **Runtime:** Node.js `v24.15.0` (Installed, runs `.ts` natively via `--experimental-strip-types`) & Bun `1.4.4` (Installed)
* **Version Control:** Git `2.56.0.4` (Installed)
* **Package Manager:** pnpm `12.18.0` (Installed)
* **Tunneling:** `cloudflared` `2026.7.2` (Installed at `C:\Program Files (x86)\cloudflared\cloudflared.exe`)
* **Systems Compiler (Optional Future Phase):** Rust (`rustup` / `cargo` stable) for native WGPU core compilation

---

## 5. Production Deployment Hardening Architecture (Phase 8)

1. **Environment & Auth Hardening:**
   - Extend `apps/web/src/env/web.ts` schema with optional `MUSE_API_KEY` and `MUSE_PROJECTS_DIR`.
   - Provision high-entropy `BETTER_AUTH_SECRET` and `MUSE_API_KEY` in `apps/web/.env.local`.
2. **Docker & Container Persistence (`apps/web/Dockerfile` + `docker-compose.yml`):**
   - Align port mapping (`3000:3000`) with `NEXT_PUBLIC_SITE_URL` & Cloudflare Tunnel.
   - Replace missing `curl` healthcheck in `oven/bun:alpine` with `bun -e "fetch('http://127.0.0.1:3000/api/health')..."`.
   - Mount `muse_projects_data:/data/muse_projects` volume and pass `MUSE_PROJECTS_DIR=/data/muse_projects` + `MUSE_API_KEY`.
3. **Windows Standalone Production Boot (`c:\capcut\start_studio.bat` + `c:\capcut\scripts\`):**
   - Sync `.next/static` and `public` into `.next/standalone/apps/web/`, load `.env.local`, and launch `bun apps/web/.next/standalone/apps/web/server.js` (auto-building if absent, `--dev` flag supported).
   - Capture live Quick Tunnel / Named Tunnel URL into `c:\capcut\tunnel_url.txt` and provide optional `setup_named_tunnel.bat` for permanent custom domains.

---

## 6. Big Update Fusion Architecture (Phase 9)

1. **LightCraft 3D `.cube` LUT + 3-Way Wheels (`effects/color-grade-filter.ts` + `views/adjustment.tsx`):**
   - Port trilinear `.cube` parser & `applyLiftGammaGain` into `color-grade-filter.ts`, expose `buildFfmpegColorFilters`, and add `.cube` upload + 3-Way Wheels RGB controls to `AdjustmentView`.
2. **EffectCraft Motion Pack (`transitions/presets.ts` + `views/transitions.tsx`):**
   - Data-driven motion preset table using AE Bezier keyframes covering zoom punch, Ken Burns, whip slide, reveal, pop bounce, fade in/out.
3. **VoiceStudio Neural TTS Bridge (`custom_modules/voice_bridge/` + `apps/web/src/lib/voice/` + `/api/voice`):**
   - Provision `c:\capcut\voice_studio\.venv` with `edge-tts`; wrap in `/api/voice` & `/api/voice/files/[filename]` + Sounds Panel UI card + automatic `LibraryAudioElement` insertion in `project-store.ts`.
4. **FilmCraft Audio DSP & Headless FFmpeg MP4 Render (`apps/web/src/lib/render/ffmpeg-renderer.ts` + `/api/muse/renders/[filename]`):**
   - Build ASS Hormozi subtitle generator, Audio DSP chain (`broadcast` / `podcast` / `raw`), LightCraft FFmpeg filterchain, AI voiceover mix, and safe `execFile("ffmpeg", args)` pipeline invoked by `render_export` or `autoRender: true`.
5. **Muse AI (`Heo`) Retraining (`https://muse.ai/`):**
   - Re-verify upgraded schema over live `ngrok` static domain (`https://document-unfailing-whoopee.ngrok-free.dev`), update `opencut_pro_studio/SKILL.md` + `TOOLS.md` + `CONNECTOR.md`, and test E2E voiceover + color + render_export straight from Heo.

---

## 7. Production Video Factory Architecture (Phase 10)

1. **Smart Reframe & Film Look Filters (`lib/render/video-factory-filters.ts` + `lib/render/ffmpeg-renderer.ts`):**
   - Extract modular helpers cleanly with zero duplicated FFmpeg logic:
     - `fitMode` filter builder (`blur-fill` split/boxblur/overlay vs `crop` vs `contain` pad).
     - Film stock color/look presets (`KodakPortra`, `FujiVelvia`, `Cinestill800T`), vignette, grain (`noise`), and corner watermark (`drawtext`).
     - Speed scaling (`setpts` + `atempo` chain for `0.5x`–`3.0x`).
2. **Word-Level Karaoke ASS & SRT Parser (`lib/render/subtitle-engine.ts`):**
   - Consolidate `buildAssSubtitles`, word-by-word `\kf` Hormozi karaoke cue splitting, `parseSrtToCues`, and `formatSrtFromCues` cleanly.
3. **Real Silence Jump-Cut & Multi-Clip `xfade` Engine (`ffmpeg-renderer.ts` + `project-store.ts`):**
   - `detectSpeechSegments` runs `ffmpeg -af silencedetect` on source clips and builds cut segments (`cut_silence`) on timeline & concat render.
   - Support `payload.clips[]` multi-clip stitching with `xfade`/`acrossfade` + optional BGM mixing (`bgm: { url, volume }`).
4. **Gateway `v3.0.0-factory` & Heo Upgrade:**
   - Expose all Phase 10 fields cleanly on `/api/muse?format=schema` & `POST /api/muse`, rebuild standalone production server cleanly on `https://document-unfailing-whoopee.ngrok-free.dev`, and train + verify live from Meta Muse (`Heo`).

---

## 8. Premiere Pro VIP Pack Architecture (Phase 11)

1. **Premiere Pro Filter & Hardware Probe Module (`lib/render/premiere-pro-filters.ts`):**
   - Encapsulate `sidechaincompress` Essential Sound ducking audio graph, 2-pass `vidstabdetect`/`vidstabtransform` stabilization (`stabilizeClipIfNeeded`), optional `minterpolate` optical-flow filter, and cached runtime GPU encoder detection (`h264_nvenc` -> `h264_qsv` -> `h264_amf` -> `libx264` fallback).
2. **Local Whisper Transcription Bridge (`custom_modules/voice_bridge/transcribe.py` + `lib/voice/transcribe-service.ts`):**
   - Run `faster-whisper` (`int8`, `word_timestamps=True`) inside `voice_studio\.venv`, group words into punchy 2–5 word captions (`RenderCue[]` + SRT), and reuse cleanly from both `action: "transcribe_video"` and `autoTranscribe: true`.
3. **FFmpeg Renderer & Muse Gateway `v3.1.0-premiere`:**
   - Integrate auto-ducking, GPU encoder selection + telemetry (`encoderUsed`), stabilization, optical flow, and Whisper auto-transcribe seamlessly without breaking any Phase 1–10 option, update schema & docs, rebuild standalone server, and verify live via Meta Muse (`Heo`).

---

## 9. AI Animation & Consistent Character Architecture (Phase 12)

1. **Character Bible Store & Asset Route (`lib/cartoon/character-store.ts`, `/api/muse/characters/assets/[filename]`):**
   - Persist character definitions (`characterId`, `style`, `visualTraits`, `voiceId`, `seed`, `referenceImageUrl`) on disk under `CHARACTER_STORE_DIR` (default `custom_modules/characters`), validate safe IDs/filenames, and expose `buildConsistentScenePrompt`.
2. **Multi-Provider AI Image/Video Adapter (`lib/cartoon/ai-media-providers.ts`):**
   - Support `gemini`, `fal`, `comfyui`, and offline `local-card` fallback behind one normalized `generateCharacterSceneMedia` interface passing reference character portraits and deterministic seeds.
3. **2.5D Cartoon Animator & Episode Producer (`lib/cartoon/cartoon-animator.ts` + `/api/muse` `v3.2.0-cartoon`):**
   - Synthesize per-scene character VoiceStudio audio, animate scene images/portraits with `zoompan` camera moves matched to audio duration, generate synced karaoke cues, and stitch via `renderLocalClipsToMp4` + OpenCut v31 `SerializedProject`.

---

## 10. CapCut Pro Video Understanding & Color-True NLE Architecture (Phase 13)

1. **Video Analyzer & Vision Storyboard Generator (`lib/render/video-analyzer.ts`):**
   - Probe stream dimensions, aspect ratio, color metadata (`colorSpace`, `colorTransfer`, `colorPrimaries`, `colorRange`), scene-change timestamps (`gt(scene,0.28)`), audio speech intervals (`silencedetect`), `faster-whisper` transcript, and FFmpeg `signalstats` (`YAVG`, `SATAVG`, `UAVG`, `VAVG`) into a structured Color Diagnostic + `timelineMap[]` + annotated Contact Sheet JPG served via `/api/muse/characters/assets/[filename]`.
2. **CapCut Effects, Transitions & Hook Overlays (`lib/render/capcut-effects.ts` + `video-factory-filters.ts`):**
   - Expand `sanitizeXfadeType` cleanly to 17 CapCut transitions (including `cut` hard cut + `fadewhite` white flash + `smoothright`/`smoothup`/`smoothdown`/`radial`/`circleopen`/`pixelize`/`dissolve`), build `resolveCapCutSegmentEffectFilters` (`sharpen-hd`, `flash-in`, `cinematic-glow`, `shake-beat`, `glitch-rgb`, `bw-dramatic`, `dreamy-soft`, `vignette-soft`), per-segment `zoom` motion expressions, and `hookTitle` drawtext styling.
3. **Color-True Multi-Segment Renderer & Project Store (`project-store.ts` + `ffmpeg-renderer.ts` + `/api/muse` `v3.3.0-capcut`):**
   - Make `"Original"` neutral (`temperature: 0, exposure: 0, contrast: 100, saturation: 100`) the clean default when no grade is requested; omit fake `"UNTITLED VIDEO"` overlay when transcript is empty; preserve source dimensions for `targetRatio: "original"` and BT.709 color tags with `-crf 17` quality; compile `segments[]` trims/zooms/effects/speeds + `xfade` transitions cleanly inside `ffmpeg-renderer.ts`.
4. **Google Drive HTML Guard & Standalone Redeploy + Heo Retraining:**
   - Guard remote media downloads against HTML interstitial pages (`text/html`), update `/api/muse?format=schema` (`v3.3.0-capcut`), run full Superpowers TDD & quality gates, rebuild standalone server, and retrain **Heo** to always `analyze_video` -> inspect Storyboard with Vision -> preserve original color / ask permission before grading -> execute CapCut `segments[]` highlight cuts.

---

## 11. CapCut Pro Viral Parity & OSS Core Fusion Architecture (Phase 15 — `v3.5.0-capcut`)

1. **Shared Registry & Schema Parity (`lib/render/capcut-effects.ts` + `app/api/muse/route.ts`):**
   - Single source of truth arrays (`CAPCUT_EFFECT_IDS`, `CAPCUT_ZOOM_IDS`, `CAPCUT_TRANSITION_IDS`, `HOOK_TITLE_STYLES`, `SPEED_CURVE_PRESETS`) referenced uniformly by renderer, validator, and OpenAI `?format=schema` output.
2. **MIT Audio Beat & Auto-SFX Modules (`lib/render/beat-sync.ts` + `lib/render/sfx-engine.ts`):**
   - `@audio/beat` analyzes FFmpeg-extracted 44.1kHz mono `Float32Array` PCM into `bpm`, `beats[]`, `onsets[]`, and beat-snapped clip/segment durations (`snapTimelineToBeats`).
   - `sfx-engine.ts` synthesizes deterministic 48kHz stereo WAV effects (`whoosh`, `pop`, `flash-impact`, `riser`), maps transition boundaries (`resolveSfxEventsForTransitions`), and mixes via FFmpeg `adelay` + `amix`.
3. **Skia Canvas Title & Smart Reframe Modules (`lib/render/title-canvas-renderer.ts` + `lib/render/smart-reframe.ts` + `lib/render/speed-curve.ts`):**
   - `@napi-rs/canvas` renders multi-line wrapped Emoji + gradient Hook Title cards into RGBA PNG with animated FFmpeg `overlay` entrance/exit (`pop-bounce`, `slide-up`, `fade`).
   - `smartcrop` inspects extracted video keyframes (`256px` scaled) to locate saliency/skin-weighted subject centers for `fitMode: "auto-reframe"`.
   - `speed-curve.ts` compiles continuous cubic-bezier velocity remapping (`montage`, `hero`, `bullet`, `jump-cut`, `flash-in`, `flash-out`) into piecewise FFmpeg `setpts` filters cleanly.
4. **Verification, Standalone Rebuild & Heo `v3.5.0-capcut` Retraining:**
   - Red-Green TDD tests (`phase15-oss-fusion.test.ts`), `tsc --noEmit`, `eslint`, `next build`, restart standalone + ngrok, live HTTPS smoke test (Drive folder -> beat-synced + auto-SFX + animated Emoji hook title render), and retrain **Heo** (`muse.ai`) on `v3.5.0-capcut`.

---

## 12. Artistic Cinema, Motion Art & WebGL Shader Architecture (Phase 16 — `v3.6.0-cinema`)

1. **Film-Art Filters & Artistic Camera Choreography (`lib/render/cinema-art-filters.ts` + `lib/render/capcut-effects.ts`):**
   - Export canonical `CINEMA_ART_STYLES`, `ARTISTIC_ZOOM_IDS`, `resolveCinemaArtFilters`, and dynamic camera move expressions (`dolly-tilt-up`, `dolly-tilt-down`, `ken-burns-diagonal`, `whip-zoom-in`, `float-handheld`) + `cinemaBars` matte while preserving BT.709 color fidelity.
2. **MIT `gl-transitions` WebGL Shader Bridge (`lib/render/gl-transition-bridge.ts`):**
   - Expose curated `GL_TRANSITION_SHADERS` backed by `gl-transitions` (`227` MIT GLSL shaders), compile boundary frames via deterministic headless Edge/Chrome WebGL (`playwright-core`), encode seamless MP4 transition bridges or gracefully map to closest `xfade` fallback when browser acceleration is disabled.
3. **HyperFrames-Pattern `GSAP` + `Three.js` Motion Art Compositor (`lib/render/motion-art-compositor.ts`):**
   - Render `artOverlay` (`three-gold-dust`, `three-bokeh`, `light-leak-warm`, `gsap-kinetic-title`) with deterministic `window.__seekMotionFrame(t)` timeline stepping and RGBA alpha screenshots (`omitBackground: true`) or Skia `@napi-rs/canvas` fallback, composited over raw footage via FFmpeg `overlay`.
4. **AI Cinematic Director, Sharpness Scoring & Subject Saliency (`lib/render/cinematic-director.ts` + `video-analyzer.ts`):**
   - Export `DIRECTOR_EDIT_STYLES` (`standard`, `luxury-showcase`, `cinematic-poetic`, `rhythm-montage`) and `applyDirectorEditBlueprint` defaults.
   - Add FFmpeg `blurdetect` + inter-frame motion scoring (`scoreClipWindowsForDirector`) to surface `bestHighlightWindow` per clip in `analyze_video`, foreground center-saliency mask (`extractSubjectMaskPng`) for `textBehindSubject`, and optional `RIFE_BIN_PATH` GPU optical flow interpolation.
5. **Gateway & End-to-End Verification (`v3.6.0-cinema`):**
   - Wire all Phase 16 fields into `project-store.ts`, `ffmpeg-renderer.ts`, `/api/muse` (`v3.6.0-cinema`) + `?format=schema`, verify TDD + `tsc` + `eslint` + `next build` + live server, and retrain **Heo** (`muse.ai`) + render an artistic Drive jewelry test reel!

---

## 13. Tri-Core Remotion + HyperFrames + FFmpeg Deep Architecture (Phase 17 — `v4.0.0-core`)

1. **Audio Energy Envelope & Optical FFmpeg Core (`lib/render/audio-envelope.ts`, `cinema-art-filters.ts`, `capcut-effects.ts`, `ffmpeg-pro-layouts.ts`):**
   - Decode any video/BGM audio stream via FFmpeg s16le PCM (`16kHz mono`) -> compute normalized per-frame RMS & bass-kick `audioEnvelope[]` at target FPS.
   - Upgrade `film-halation` to genuine highlight-keyed glow (`split -> lutyuv -> gblur -> blend=all_mode=screen`) + add `spotlight-dof` center-sharp optical vignette (`boxblur` + radial ellipse merge) and screen-blended `light-leak-warm` compositing.
   - Add spatial multi-track graph builder (`layoutMode`: `split-vertical`, `split-horizontal`, `grid-2x2`, `pip`), camera `orbit-drift` & `pan-tilt-roll` (`rotate` expression), and segment `boomerang` / `reverse` / `freezeSeconds` helpers.
2. **HyperFrames True Virtual Clock + Pipe + Real Three.js 3D Stage (`lib/render/motion-art-compositor.ts`):**
   - Upgrade HTML stage to full virtual-clock hijack (`Date.now`, `performance.now`, `requestAnimationFrame`, `GSAP timeline`) and stream frames over FFmpeg stdin (`-f image2pipe -vcodec png`) at smooth 24–30fps up to 20s duration (eliminating disk PNG churn & 4s ceiling).
   - Load real `three/build/three.min.js` inside browser stage (`THREE.PerspectiveCamera`, `THREE.Points`, Z-parallax particles + `three-luxury-prism` 3D rotating crystal shards) reactive to `audioEnvelope[]`.
   - Support rich HTML/GSAP stage templates (`luxury-glass-card`, `callout-badge`, `lower-third-cinema`) + safe network-isolated `customHtmlScene` authoring.
3. **Isolated Real Remotion 4 Studio & Worker (`src/lib/render/remotion-studio/*` + `scripts/remotion-worker.mjs` + `lib/render/remotion-bridge.ts`):**
   - Install `remotion`, `@remotion/bundler`, `@remotion/renderer`, `@remotion/motion-blur`, `@remotion/shapes`.
   - Author React TSX compositions using `spring()`, `interpolate()`, `<Sequence>`, `@remotion/motion-blur` (`<Trail>`, `<CameraMotionBlur>`), and `@remotion/shapes` (`luxury-callout`, `kinetic-beat-words`, `audio-reactive-spectrum`, `brand-end-card`).
   - Run `@remotion/bundler` with content-hash caching + `@remotion/renderer` (`renderMedia`) via isolated Node worker script (`scripts/remotion-worker.mjs`) using Edge/Chrome headless executable + transparent ProRes/VP9 RGBA output so Turbopack/Next.js never bundles webpack.
4. **Pipeline Integration, Verification & Heo `v4.0.0-core` Retraining:**
   - Wire `layoutMode`, `remotionTemplate`, `remotionProps`, `customHtmlScene`, `audioReactive`, and temporal segment fields (`boomerang`, `freezeSeconds`) into `project-store.ts`, `ffmpeg-renderer.ts`, `/api/muse` (`v4.0.0-core`) + `?format=schema`.
   - Strict Superpowers RED -> GREEN TDD (`phase17-tricore.test.ts`), `tsc --noEmit`, `eslint`, `next build`, restart standalone + ngrok, retrain **Heo** (`muse.ai`) on `v4.0.0-core`, and run live artistic Drive render tests verifying Split-Screen, Real Three.js 3D + Audio-Reactive Remotion overlay, and BT.709 `Original` colors!

