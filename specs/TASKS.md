# IMPLEMENTATION TASKS: Next-Gen OpenCut Pro Studio

Track each task systematically. Mark `[x]` upon verified completion.

## Phase 0: Environment Provisioning & Toolchain
- [x] T0.1 Verify Node.js (v24.15.0 detected)
- [x] T0.2 Install Git (Git 2.56.0 installed via winget)
- [x] T0.3 Install pnpm globally (pnpm v12.18.0 installed)
- [ ] T0.4 *(Deferred / Optional)* Install Rust toolchain via rustup (`winget install --id Rustlang.Rustup`) — *Note: Core math pivoted to TypeScript (`Node 24 --experimental-strip-types` & Next.js) for immediate Web/Agent integration*
- [ ] T0.5 *(Deferred / Optional)* Verify `cargo`, `rustc`, and MSVC C++ build tools — *Required only when compiling native WGPU desktop renderer*

## Phase 1: Base OpenCut Repository Setup
- [x] T1.1 Clone `OpenCut-app/OpenCut` into `c:\capcut\opencut`
- [x] T1.2 Clone `OpenCut-app/opencut-classic` (production editor reference)
- [x] T1.3 Inspect OpenCut's core compositor, timeline structure, and project schema

## Phase 2: Harvesting Core Modules from Storytold
- [x] T2.1 Clone `storytold/effectcraft` (shallow clone for inspection)
- [x] T2.2 Clone `storytold/lightcraft` (shallow clone for inspection)
- [x] T2.3 Clone `storytold/filmcraft` (shallow clone for inspection)
- [x] T2.4 Extract Bezier interpolation math from `effectcraft` -> Create `c:\capcut\custom_modules\pro_keyframe_ease`
- [x] T2.5 Extract LUT 3D and Color Wheel algorithms from `lightcraft` -> Create `c:\capcut\custom_modules\pro_color_grade`

## Phase 3: Integration & Testing
- [x] T3.1 Verify AE Speed & Influence Bezier math with TDD (`test_bezier.ts`)
- [x] T3.2 Verify Pro Color Grading (Lift/Gamma/Gain + 3D LUT) with TDD (`test_color.ts`)
- [x] T3.3 Integrate Custom Panels into OpenCut React UI (`AdjustmentView` with 3D LUTs & Sliders)

## Phase 4: Headless Automation Engine & Agent API
- [x] T4.1 Define the OpenCut Pro Timeline JSON schema specification
- [x] T4.2 Create Timeline Generator script (`generate_timeline.ts`)
- [x] T4.3 Build end-to-end sample automation: Script -> Assets -> Timeline JSON (`demo_auto_edit.ts`)

## Phase 5: AI Gateways & 1-Click Operations
- [x] T5.1 Build Muse AI Gateway Bridge (REST API `/api/muse` + `custom_modules/muse_ai_bridge`)
- [x] T5.2 Verify Muse AI Bridge with TDD (`test_muse_bridge.ts`) and live HTTP payload test (`200 OK`)
- [x] T5.3 Remove `react-scan` debug profiler from `apps/web/src/app/layout.tsx`
- [x] T5.4 Create 1-click launcher `start_studio.bat` & test suite `run_tests.bat`

## Phase 6: Root-Cause Stabilization, Public Tunnel & Docs Sync
- [x] T6.1 Fix `IndexedDBAdapter` constructor/`set` & `DefinitionRegistry.register` positional vs object arg mismatches
- [x] T6.2 Restore `isShortcutKey` / `isActionWithOptionalArgs` type guards & exclude `__tests__` + add `css.d.ts` (`tsc --noEmit` 0 errors)
- [x] T6.3 Harden offline mode: fail-open `rate-limit.ts` (Redis offline) & safe fallback `/api/sounds/search` (`200 OK`)
- [x] T6.4 Expose local studio to Muse AI via Cloudflare Quick Tunnel (`cloudflared tunnel --url http://localhost:3000`)
- [x] T6.5 Synchronize all Spec-Kit files, User Manual, Architecture Report, and Muse AI guides
- [ ] T6.6 *(Deferred to Phase 8)* Provision `VoiceStudio` Python venv/models (`c:\capcut\voice_studio`) & install FFmpeg CLI for headless MP4 render

## Phase 7: End-to-End Pipeline Wiring (Spec-Kit + Superpowers TDD)
- [x] T7.1 TDD + Implement `color-grade` Effect (`effects/definitions/color-grade.ts` + `color-grade-filter.ts`) & wire into `frame-descriptor.ts` + `effect-preview.ts` (`color-grade-filter.test.ts` Pass)
- [x] T7.2 Wire `AdjustmentView` UI (`views/adjustment.tsx`) to live timeline `color-grade` effect updates & Reset button
- [x] T7.3 TDD + Implement `TransitionsView` (`views/transitions.tsx` + `transitions/presets.ts` using AE Bezier curves) replacing `"Transitions view coming soon..."` in `assets/index.tsx` (`presets.test.ts` Pass)
- [x] T7.4 TDD + Implement Muse AI server-side `SerializedProject` v31 persistence (`lib/muse/project-store.ts`, `hydrate.ts`, `/api/muse` dynamic origin `editorUrl`, `GET ?projectId=...`) & browser auto-hydration in `EditorProvider` (`project-store.test.ts` Pass)
- [x] T7.5 Run full verification suite (`tsc --noEmit`, `eslint`, `bun run test`, custom modules TDD) & finalize docs sync
- [x] T7.6 Upgrade `/api/muse` for cloud AI & deploy audit (`OPTIONS` CORS, `GET ?format=schema` matching `MuseCommandPayload`, optional `MUSE_API_KEY` auth) via TDD (`route.test.ts` 3/3 + `project-store.test.ts` 2/2 pass, `eslint` & `tsc` 0 errors) and verify live Cloudflare Quick Tunnel E2E (`next build` also verified prior to `route.ts` CORS upgrade)

## Phase 8: Production Deployment Hardening (Spec-Kit + Superpowers TDD)
- [x] T8.1 Harden `webEnv` (`MUSE_API_KEY`, `MUSE_PROJECTS_DIR`), `.env.example`, and generate strong `BETTER_AUTH_SECRET` (43 chars) + `MUSE_API_KEY` in `apps/web/.env.local`
- [x] T8.2 TDD + Implement `MUSE_PROJECTS_DIR` override in `apps/web/src/lib/muse/project-store.ts` (`project-store.test.ts` 3/3 pass)
- [x] T8.3 Fix `apps/web/Dockerfile` & `docker-compose.yml` (Bun-native healthcheck, port `3000` alignment, `muse_projects_data` volume, `MUSE_PROJECTS_DIR` & `MUSE_API_KEY` passthrough)
- [x] T8.4 Upgrade `start_studio.bat` + `scripts/run_standalone.ps1` + `scripts/setup_named_tunnel.bat` for standalone Next.js production serving (`server.js`), live URL capture (`c:\capcut\tunnel_url.txt`), and optional Named Tunnel setup
- [x] T8.5 Verify full TDD tests (`16/16` pass), ESLint (`0` errors), `tsc --noEmit` (`0` errors), clean `next build` (zero Better Auth secret warnings), and live standalone production server + authenticated `MUSE_API_KEY` E2E (`401` unauth / `200` auth + `_next/static` CSS `200`) over Cloudflare Tunnel
- [x] T8.6 Complete live Meta Muse (`https://muse.ai/`, agent "Heo") E2E integration via `ngrok v3.39.13` (`https://document-unfailing-whoopee.ngrok-free.dev`): verified `custom.opencut-pro-studio` Secure Vault connector + `opencut_pro_studio/SKILL.md` + `TOOLS.md` + live authenticated `POST /api/muse` from Meta Muse cloud (`muse_1794677580555_bnwer.json` persisted cleanly, `/editor/muse_1794677580555_bnwer` HTTP `200`), and updated `scripts/run_standalone.ps1` to prefer `ngrok` automatically (after Cloudflare Named Tunnel)

## Phase 9: Big Update — Full Suite Fusion & Muse AI Retraining (Spec-Kit + Superpowers TDD)
- [x] T9.1 Provision `VoiceStudio` Python `.venv` (`c:\capcut\voice_studio\.venv` + `edge-tts`) & `custom_modules/voice_bridge/synthesize.py`
- [x] T9.2 TDD + Upgrade LightCraft Color Engine (`parseCubeLUT`, 3-Way Wheels `Lift/Gamma/Gain`, `tint`, `buildFfmpegColorFilters`, Canvas pixel pass) & `AdjustmentView` `.cube` Uploader + Wheels UI
- [x] T9.3 TDD + Expand EffectCraft Motion & Transition Presets (`ken-burns-zoom`, `slide-left-whip`, `slide-up-reveal`, `pop-bounce`, `fade-out`) in `presets.ts` & `TransitionsView`
- [x] T9.4 TDD + Implement `VoiceStudio` OpenCut service (`lib/voice/voice-service.ts`, `/api/voice`, `/api/voice/files/[filename]`) & Sounds Panel AI Voiceover UI card + automatic `AudioTrack` wiring in `project-store.ts`
- [x] T9.5 TDD + Implement FilmCraft Audio DSP & FFmpeg 8.1.2 Headless MP4 Render Engine (`lib/render/ffmpeg-renderer.ts`, `/api/muse/renders/[filename]`) + wire `render_export` / `generate_voiceover` / `autoRender` into `/api/muse` & `?format=schema`
- [x] T9.6 Run full Superpowers verification (`bun test`, `eslint`, `tsc --noEmit`, `next build`, real VoiceStudio TTS + FFmpeg MP4 E2E render) & reload standalone server cleanly on static `ngrok` domain
- [x] T9.7 Retrain Meta Muse (`Heo` on `https://muse.ai/`) on all Big Update actions/presets via live schema & run live E2E production test from Heo

## Phase 10: Video Production Factory v3.0.0 (Spec-Kit + Superpowers TDD)
- [x] T10.1 TDD + Implement FilmCraft Smart Framing (`fitMode`: `blur-fill` | `crop` | `contain`) & Speed Ramp (`speed`: `0.5x`–`3.0x`) + LightCraft Film Stocks (`KodakPortra`, `FujiVelvia`, `Cinestill800T`, `vignette`, `filmGrain`, `watermark`)
- [x] T10.2 TDD + Implement Word-by-Word Karaoke ASS (`captionMode: "karaoke"`) & Bidirectional SRT Parser (`parseSrtToCues`, `formatSrtFromCues`) in modular `subtitle-engine.ts`
- [x] T10.3 TDD + Implement Real FFmpeg `silencedetect` Auto-Jump-Cut (`cut_silence` waveform trim)
- [x] T10.4 TDD + Implement Multi-Clip Stitching with `xfade` + `acrossfade` Transitions (`clips[]`) & BGM Ducking Mix (`bgm`)
- [x] T10.5 Wire all Phase 10 factory powers into `project-store.ts` & `/api/muse` (`v3.0.0-factory`) + `?format=schema`
- [x] T10.6 Run full Superpowers verification (`bun test`, `eslint`, `tsc --noEmit`, `next build`, real multi-clip `blur-fill` + `karaoke` + `silencedetect` + `xfade` + `KodakPortra` + `watermark` live HTTPS E2E test)
- [x] T10.7 Retrain Meta Muse (`Heo` on `https://muse.ai/`) on `v3.0.0-factory` schema & run live E2E production factory test from Heo (`muse_1794714760763_7yses`, `1,828,303 bytes`, `1080x1920`, `blur-fill` + `karaoke` + `@HeoFactory`)

## Phase 11: Premiere Pro VIP Pack v3.1.0 (Spec-Kit + Superpowers TDD)
- [x] T11.1 Provision `faster-whisper` in `voice_studio\.venv` + TDD `custom_modules/voice_bridge/transcribe.py` & `lib/voice/transcribe-service.ts` (`autoTranscribe`, `transcribe_video`)
- [x] T11.2 TDD + Implement `lib/render/premiere-pro-filters.ts`: Essential Sound Auto-Ducking (`sidechaincompress`), 2-pass Warp Stabilizer (`vidstabdetect`/`vidstabtransform`), `opticalFlow` (`minterpolate`), and runtime GPU Hardware Encoder probing (`h264_nvenc`/`h264_qsv`/`h264_amf` + `libx264` fallback)
- [x] T11.3 Wire Phase 11 VIP filters into `ffmpeg-renderer.ts` cleanly (preserving all Phases 1–10 defaults & behavior)
- [x] T11.4 Wire Phase 11 fields (`autoTranscribe`, `transcribeLanguage`, `stabilize`, `opticalFlow`, `hardwareAccel`, `bgm.ducking`, action `transcribe_video`) into `project-store.ts` & `/api/muse` (`v3.1.0-premiere`)
- [x] T11.5 Run full Superpowers verification (`bun test`, `eslint`, `tsc --noEmit`, `next build`, live HTTPS E2E test with Whisper Auto-Transcribe + Auto-Ducking + Stabilizer + GPU probe telemetry)
- [x] T11.6 Retrain Meta Muse (`Heo` on `https://muse.ai/`) on `v3.1.0-premiere` & run live E2E test from Heo (`muse_1794716133828_n6flj`, `1,139,442 bytes`, `1080x1920`, `stabilized: true`, `bgmDucking: true`, `encoderUsed: libx264`)

## Phase 12: AI Animation & Consistent Character Studio v3.2.0 (Spec-Kit + Superpowers TDD)
- [x] T12.1 TDD + Implement Character Bible Store (`lib/cartoon/character-store.ts`), asset download/serving (`/api/muse/characters/assets/[filename]`), & `buildConsistentScenePrompt`
- [x] T12.2 TDD + Implement Pluggable AI Scene Provider Bridge (`lib/cartoon/ai-media-providers.ts`: `gemini`, `fal`, `comfyui`, `local-card` fallback)
- [x] T12.3 TDD + Implement 2.5D Cartoon Animator & Multi-Character Episode Compiler (`lib/cartoon/cartoon-animator.ts`: per-character VoiceStudio TTS, `zoompan` motion clips, synced karaoke, `renderLocalClipsToMp4` stitching)
- [x] T12.4 Wire `register_character`, `list_characters`, `produce_cartoon_episode` into `/api/muse` (`v3.2.0-cartoon`) + `?format=schema` + `webEnv`
- [x] T12.5 Run full Superpowers verification (`bun test`, `eslint`, `tsc --noEmit`, `next build`, live HTTPS E2E multi-character cartoon episode render)
- [x] T12.6 Retrain Meta Muse (`Heo` on `https://muse.ai/`) on `v3.2.0-cartoon` & run live 2-character cartoon episode E2E test from Heo

## Phase 13: CapCut Pro Video Understanding & Color-True NLE v3.3.0 (Spec-Kit + Superpowers TDD)
- [x] T13.1 TDD + Implement Color-True Default (`Original` neutral LUT, `-crf 17`, BT.709 preservation, `targetRatio: "original"`, no fake `"UNTITLED VIDEO"` caption when empty, HTML interstitial download guard)
- [x] T13.2 TDD + Implement `lib/render/capcut-effects.ts` & expand `video-factory-filters.ts` (17 CapCut transitions incl. `cut`/`fadewhite`/`smooth*`/`circleopen`/`radial`/`pixelize`, 8 CapCut visual FX `sharpen-hd`/`flash-in`/`cinematic-glow`/`shake-beat`/`glitch-rgb`/`bw-dramatic`/`dreamy-soft`, fast per-segment `scale=eval=frame + crop` zoom/pan, `hookTitle`)
- [x] T13.3 TDD + Implement Multi-Segment `segments[]` NLE Compiler in `ffmpeg-renderer.ts` (trim/speed/zoom/effect per highlight segment + hard `cut` or `xfade`/`acrossfade` stitching)
- [x] T13.4 TDD + Implement `lib/render/video-analyzer.ts` (`analyze_video`: FFprobe + Whisper + silencedetect + scene-change detector + `signalstats` Color Diagnostic + annotated Storyboard Contact Sheet JPG)
- [x] T13.5 Wire `analyze_video`, `segments[]`, `hookTitle`, `targetRatio: "original"`, `colorPreset: "Original"` & CapCut FX into `project-store.ts` & `/api/muse` (`v3.3.0-capcut`) + `?format=schema`
- [x] T13.6 Full Superpowers verification (`bun test`, `eslint`, `tsc --noEmit`, `next build`, live HTTPS E2E test: `analyze_video` -> Color-True multi-segment CapCut cut render) + Retrain **Heo** (`muse.ai`) on raw-footage CapCut director workflow & verify with real raw video test (`muse_1794725735514_2f0vr.mp4`, `7.9s`, `1080x1920`, `8,108,793 bytes`)

## Phase 14: Google Drive Folder Classifier, Multi-Clip NLE & Color-True Root Fix v3.4.0 (Spec-Kit + Superpowers TDD)
- [x] T14.1 TDD + Implement `lib/render/drive-folder.ts`: Google Drive folder parser & concurrency-limited probe separating vibrant `rawClips[]` from washed-out `possibleSampleMontages[]` + combined numbered storyboard JPG (`tileImagePathsToStoryboard`)
- [x] T14.2 TDD + Implement per-clip multi-clip timeline schema & metadata (`clips[]: start, end, speed, zoom, effect, transition, transitionDuration, volume, label`) in `project-store.ts` & `/api/muse` (`v3.4.0-capcut`)
- [x] T14.3 TDD + Implement DRY `appendNormalizedTimelineSegment` & multi-clip `clipSpecs[]` render graph in `ffmpeg-renderer.ts` (up to 24 clips, URL deduplication, widened BT.709/BT.2020 color tags preservation, calibrated `avgSaturation < 9` threshold in `video-analyzer.ts`)
- [x] T14.4 Fix `MediaTime` duration cast + sync `project.settings.canvasSize` & `timelineSummary.resolution` on `original` ratio renders
- [x] T14.5 Full Superpowers verification (`bun test`, `eslint`, `tsc --noEmit`, `next build`, live HTTPS Drive folder `analyze_video` smoke test)
- [x] T14.6 Retrain Meta Muse (`Heo` on `https://muse.ai/`) on `v3.4.0-capcut` Drive folder `rawClips[]` workflow & verify real 14-clip jewelry raw edit MP4 against original pixels (`muse_1794743168393_50f8z.mp4`, `21.2s`, `720x1280`, `15,086,806 bytes`, `bt709 tv`, `YAVG=95.86`, `SATAVG=10.45`)

## Phase 15: CapCut Pro Viral Parity & OSS Core Fusion v3.5.0 (Spec-Kit + Superpowers TDD)
- [x] T15.1 Fix `clips[].effect` & `clips[].zoom` schema/runtime parity via shared exported registries (`CAPCUT_EFFECT_IDS`, `CAPCUT_ZOOM_IDS`, `CAPCUT_TRANSITION_IDS`) + backward-compatible effect aliases (`shake-impact` -> `shake-beat`, `film-warm` -> `cinematic-glow`, `slow-zoom-glow` -> `dreamy-soft`)
- [x] T15.2 TDD + Implement Beat Sync Engine (`lib/render/beat-sync.ts`) wrapping MIT `@audio/beat` (`detect`, `onsets`, `tempo`, `beatTrack`) on FFmpeg PCM -> `analyze_audio_beats` action + beat-snapping for `clips[]`/`segments[]`
- [x] T15.3 TDD + Implement Auto Transition SFX Engine (`lib/render/sfx-engine.ts`) synthesizing procedural stereo DSP WAVs (`whoosh`, `pop`, `flash-impact`, `riser`) + `autoSfx` delay-mixing at exact `xfade`/`cut` offsets in `ffmpeg-renderer.ts`
- [x] T15.4 TDD + Implement Multi-Line Color Emoji Animated Hook Title Engine (`lib/render/title-canvas-renderer.ts`) using `@napi-rs/canvas` Skia RGBA rendering + spring `pop-bounce`/`slide-up` FFmpeg overlay compositing (`YellowImpact`, `WhiteBox`, `NeonBadge`, `GoldLuxury`)
- [x] T15.5 TDD + Implement Velocity Speed Curves (`lib/render/speed-curve.ts`: `montage`, `hero`, `bullet`, `jump-cut`, `flash-in`, `flash-out`) & Content-Aware Auto-Reframe (`lib/render/smart-reframe.ts` wrapping MIT `smartcrop` for `fitMode: "auto-reframe"`)
- [x] T15.6 Wire Phase 15 (`beatSync`, `autoSfx`, `sfxVolume`, `speedCurve`, `fitMode: "auto-reframe"`, `hookTitle.animation/style`, `analyze_audio_beats`) into `project-store.ts`, `ffmpeg-renderer.ts`, `/api/muse` (`v3.5.0-capcut`) & `?format=schema`
- [x] T15.7 Full Superpowers verification (`bun test`, `eslint`, `tsc --noEmit`, `next build`, live HTTPS E2E test with Drive raw clips + Beat Sync + Auto SFX + Animated Emoji Hook Title preserving BT.709 `Original` colors) + Retrain **Heo** (`muse.ai`) on `v3.5.0-capcut` & verify live test MP4 (`muse_1794756356694_smrdp.mp4`, `7.77s`, `720x1280`, `4,169,227 bytes`, `bt709 tv`, `canvas-skia`, `sfxEventsCount=4`)

## Phase 16: Artistic Cinema, Motion Art & WebGL Shader Fusion v3.6.0 (Spec-Kit + Superpowers TDD)
- [x] T16.1 TDD + Implement `lib/render/cinema-art-filters.ts` & expand `CAPCUT_ZOOM_IDS` (`dolly-tilt-up`, `dolly-tilt-down`, `ken-burns-diagonal`, `whip-zoom-in`, `float-handheld`), `artStyle` (`shutter-drag`, `dream-trail`, `prism-chromatic`, `film-halation`, `anamorphic-scope`), and `cinemaBars` 2.39:1 matte preserving BT.709 color fidelity
- [x] T16.2 TDD + Implement `lib/render/gl-transition-bridge.ts` integrating MIT `gl-transitions@3.3.0` (18 WebGL GLSL shaders `gl:Dreamy`, `gl:BloomDissolve`, `gl:CrossZoom`, `gl:Kaleidoscope`, `gl:Swirl`, `gl:Ripple`, `gl:DirectionalWarp`, `gl:TangentMotionBlur`, `gl:Cube`, `gl:FilmBurn`, `gl:ZoomInCircles`, `gl:WaterDrop`, `gl:LightRays`, `gl:Prisms`, `gl:GlitchMemories`, `gl:InvertedPageCurl`, `gl:WarpSpeed`, `gl:DreamyZoom`) with Playwright/Edge headless WebGL renderer + safe `xfade` fallback
- [x] T16.3 TDD + Implement `lib/render/motion-art-compositor.ts` (`HyperFrames` virtual-clock pattern with `gsap` + `three` + `playwright-core` transparent `omitBackground: true` RGBA `.mov` + Skia `@napi-rs/canvas` fallback) supporting `artOverlay` (`three-gold-dust`, `three-bokeh`, `light-leak-warm`, `gsap-kinetic-title`)
- [x] T16.4 TDD + Implement `lib/render/cinematic-director.ts` (`DIRECTOR_EDIT_STYLES`: `standard`, `luxury-showcase`, `cinematic-poetic`, `rhythm-montage`; `blurdetect` + `signalstats` `scoreClipWindowsForDirector` in `video-analyzer.ts`; `textBehindSubject` saliency foreground masking; optional `RIFE_BIN_PATH` GPU optical flow hook)
- [x] T16.5 Wire Phase 16 (`editStyle`, `artStyle`, `artOverlay`, `cinemaBars`, `textBehindSubject`, `gl:*` transitions, artistic camera moves) into `project-store.ts`, `ffmpeg-renderer.ts`, `/api/muse` (`v3.6.0-cinema`) & `?format=schema`
- [x] T16.6 Update docs (`MUSE_AI_TRAINING_AND_CONNECTION_GUIDE.md`), verify full GREEN tests (`bun test`), `tsc --noEmit`, `eslint`, `next build`, restart standalone + ngrok, confirm live `v3.6.0-cinema`
- [x] T16.7 Retrain **Heo** (`muse.ai`) on `v3.6.0-cinema` Artistic Cinema Director workflow & run live artistic test edit on Google Drive raw jewelry folder verifying WebGL/Art overlay + artistic camera angles + BT.709 `Original` pixels (`muse_1794759930889_qs621.mp4`, `720x1280`, `bt709 tv`, `gl:Dreamy`/`gl:BloomDissolve`/`gl:CrossZoom`, `film-halation` + `three-gold-dust` + `canvas-skia`)

## Phase 17: Tri-Core Remotion + HyperFrames + FFmpeg Deep Studio v4.0.0 (Spec-Kit + Superpowers TDD)
- [x] T17.1 Install `remotion`, `@remotion/bundler`, `@remotion/renderer`, `@remotion/motion-blur`, `@remotion/shapes`, isolate Remotion cleanly in `next.config.ts`, and write RED TDD suite `phase17-tricore.test.ts` covering all 3 cores + `v4.0.0-core` API
- [x] T17.2 TDD + Implement FFmpeg Deep Optical & Multi-Track Core: `lib/render/audio-envelope.ts` (PCM RMS/kick `extractAudioEnergyEnvelope`), fix true `film-halation` highlight screen-blend + add `spotlight-dof` in `cinema-art-filters.ts`, expand `capcut-effects.ts` (`orbit-drift`, `pan-tilt-roll`, `boomerang`, `freezeSeconds`), and implement `lib/render/ffmpeg-pro-layouts.ts` (`split-vertical`, `split-horizontal`, `grid-2x2`, `pip`)
- [x] T17.3 TDD + Upgrade HyperFrames Stage (`lib/render/motion-art-compositor.ts`): full Virtual Clock (`Date.now`/`performance.now`/`rAF`/GSAP/WAAPI) + FFmpeg `image2pipe` RGBA streaming up to 20s @ 24-30fps + real `three` WebGL 3D camera/particles (`three-gold-dust`, `three-bokeh`, `three-luxury-prism`) reactive to `audioEnvelope[]` + HTML/GSAP stage templates (`luxury-glass-card`, `callout-badge`, `lower-third-cinema`) + network-isolated `customHtmlScene`
- [x] T17.4 TDD + Implement Real Remotion 4 Studio Core (`src/lib/render/remotion-studio/*`, `scripts/remotion-worker.mjs`, `lib/render/remotion-bridge.ts`): genuine TSX compositions (`luxury-callout`, `kinetic-beat-words`, `audio-reactive-spectrum`, `brand-end-card`) with `spring()`, `interpolate()`, `<Sequence>`, `@remotion/motion-blur` (`<Trail>`, `<CameraMotionBlur>`), and `@remotion/shapes` via cached webpack bundle + `renderMedia` transparent VP9/ProRes overlay
- [x] T17.5 Wire Phase 17 Tri-Core (`layoutMode`, `remotionTemplate`, `remotionProps`, `customHtmlScene`, `audioReactive`, segment `boomerang`/`reverse`/`freezeSeconds`) into `project-store.ts`, `ffmpeg-renderer.ts`, `/api/muse` (`v4.0.0-core`) & `?format=schema`
- [x] T17.6 Full Superpowers verification (`bun test`, `tsc --noEmit`, `eslint`, `next build`), update `MUSE_AI_TRAINING_AND_CONNECTION_GUIDE.md`, restart standalone + ngrok, confirm live `v4.0.0-core`
- [x] T17.7 Retrain **Heo** (`muse.ai`) on `v4.0.0-core` Tri-Core Director mastery & run live artistic Drive showcase render using FFmpeg Multi-Layout/True Halation + Real Three.js 3D HyperFrames + Real Remotion Spring Callout/Motion-Blur preserving BT.709 `Original` colors (`muse_1795017295419_k0job.mp4`, `720x1280`, `bt709 tv`, `7,074,027 bytes`, `usedThreeJsWebGL: true`, `audioReactiveUsed: true`, `remotionTemplateUsed: luxury-callout`, `artStyleUsed: film-halation`)
