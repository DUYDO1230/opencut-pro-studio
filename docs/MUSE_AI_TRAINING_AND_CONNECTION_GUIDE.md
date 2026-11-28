# 🧠 HƯỚNG DẪN KẾT NỐI & "TRAIN" MUSE AI ĐIỀU KHIỂN OPENCUT PRO STUDIO

Tài liệu hướng dẫn chi tiết cách thiết lập cầu nối mạng, nạp định nghĩa công cụ (Tool Calling / Function Calling) và nạp "tư duy đạo diễn video" (System Prompt & In-Context Learning) để Muse AI có thể tự động điều khiển OpenCut sản xuất video theo yêu cầu.

---

## 1. NGUYÊN LÝ "TRAIN" AI ĐIỀU KHIỂN CÔNG CỤ HIỆN ĐẠI

Trong kỷ nguyên AI hiện nay, bạn **không cần bỏ hàng nghìn USD để pre-train lại model từ đầu**. Thay vào đó, việc "train" một con AI như Muse AI để nó điều khiển thành thạo OpenCut được thực hiện qua 3 thành phần cốt lõi:

1. **Tool Definition (Khai báo công cụ):** Đưa cho AI bản hướng dẫn API để nó biết có những hàm nào (`create_auto_edit`, `add_captions`, `cut_silence`) và cần truyền tham số gì vào.
2. **System Prompt (Tư duy đạo diễn):** Quy định các quy tắc dựng phim chuẩn ngành (tỉ lệ 9:16 cho TikTok, nhịp cắt 2-4 giây, phụ đề Alex Hormozi chữ vàng viền đen, zoom Ken Burns).
3. **Network Bridge (Cầu nối mạng):** Mở đường truyền kết nối giữa Muse AI (chạy trên cloud) và OpenCut (đang chạy tại `http://localhost:3000`).

---

## 2. BƯỚC 1: CỔNG KẾT NỐI INTERNET (PUBLIC TUNNEL)

Hệ thống tích hợp **Cloudflare Tunnel** (`cloudflared`) tự động kích hoạt khi chạy `c:\capcut\start_studio.bat`.

* **URL CỐ ĐỊNH VĨNH VIỄN (Production Standalone + ngrok Static Dev Domain — ĐÃ GẮN VỚI MUSE.AI):**
  * Web Studio: `https://document-unfailing-whoopee.ngrok-free.dev/projects`
  * API cho Muse AI: `https://document-unfailing-whoopee.ngrok-free.dev/api/muse`
  * Tool Calling Schema trực tiếp: `https://document-unfailing-whoopee.ngrok-free.dev/api/muse?format=schema`
  * File ghim domain cố định: [ngrok_domain.txt](file:///c:/capcut/ngrok_domain.txt) (`run_standalone.ps1` tự nạp cờ `--url` khi chạy `start_studio.bat` nên **không bị đổi link khi tắt/mở máy**).
  * *(Lưu ý: `*.trycloudflare.com` bị edge WAF chặn `403` từ cloud IP của Meta Muse; `ngrok` static `dev domain` đã thông `200`/`401` thẳng vào gateway trên `localhost:3000`).*
  * File lưu URL tự động mỗi lần chạy `start_studio.bat`: `c:\capcut\tunnel_url.txt`
  * Bảo mật API đã bật (`MUSE_API_KEY` trong `opencut-classic/apps/web/.env.local`): Muse AI cần gửi header `Authorization: Bearer <MUSE_API_KEY>` hoặc `x-api-key: <MUSE_API_KEY>` khi gọi `POST /api/muse` (request không có key bị chặn `401`).
  * Muốn đổi sang **domain cố định 24/7** không bị đổi URL khi restart: chạy `c:\capcut\scripts\setup_named_tunnel.bat` (chỉ cần làm 1 lần nếu có domain trên Cloudflare).

> [!IMPORTANT]
> **Lưu ý khi khởi động lại phần mềm hoặc tắt mở lại máy:**
> Vì đây là **Quick Tunnel miễn phí**, mỗi lần tắt và bật lại `start_studio.bat`, Cloudflare sẽ cấp một đường link `https://*.trycloudflare.com` mới. Hãy mở cửa sổ thu nhỏ *"Cloudflare Public Tunnel for Muse AI"* dưới taskbar để copy link mới nhất dán vào Muse AI (hoặc thiết lập Cloudflare Named Tunnel có domain cố định nếu cần chạy dài hạn).

*(Bất kỳ dịch vụ nào trên đám mây như Muse.ai, Make.com, n8n, hay Zapier đều có thể gửi HTTP POST trực tiếp đến đường dẫn HTTPS trên mà không bị chặn tường lửa).*

---

## 3. BƯỚC 2: KHAI BÁO CÔNG CỤ CHO MUSE AI (FUNCTION CALLING SCHEMA)

Đây là định dạng JSON Schema tiêu chuẩn (tương thích OpenAI, Anthropic Claude, Meta Muse, và Custom Agent). Bạn chỉ cần dán schema này vào phần **Functions / Tools** của Muse AI:

```json
{
  "name": "opencut_auto_edit",
  "description": "Tự động dựng video trên OpenCut Pro Studio: cắt ghép highlight, thêm phụ đề karaoke, zoom Ken Burns và chỉnh màu điện ảnh.",
  "parameters": {
    "type": "object",
    "properties": {
      "action": {
        "type": "string",
        "enum": [
          "analyze_video",
          "analyze_audio_beats",
          "create_auto_edit",
          "add_captions",
          "cut_silence",
          "apply_color_grade",
          "generate_voiceover",
          "transcribe_video",
          "render_export",
          "register_character",
          "list_characters",
          "produce_cartoon_episode",
          "produce_editorial_launch",
          "upload_asset"
        ],
        "description": "Phân tích video/folder Drive (analyze_video), dò nhịp BPM nhạc nền (analyze_audio_beats), dựng phim CapCut NLE Beat-Synced/SFX/Skia Emoji Title, lồng tiếng VoiceStudio AI, hoặc render MP4 qua FFmpeg"
      },
      "payload": {
        "type": "object",
        "properties": {
          "projectId": { "type": "string", "description": "ID dự án có sẵn nếu dùng render_export" },
          "mediaUrl": { "type": "string", "description": "URL video gốc dùng cho analyze_video" },
          "sampleCount": { "type": "number", "description": "Số khung hình Storyboard cho analyze_video (mặc định 12)" },
          "includeTranscript": { "type": "boolean", "description": "Có chạy Whisper tách thoại khi analyze_video hay không (mặc định true)" },
          "targetRatio": {
            "type": "string",
            "enum": ["original", "9:16", "16:9", "1:1"],
            "description": "Mặc định 'original' giữ nguyên kích thước gốc của video nguồn; dùng '9:16' khi người dùng yêu cầu TikTok/Shorts dọc"
          },
          "fitMode": {
            "type": "string",
            "enum": ["contain", "crop", "blur-fill", "auto-reframe"],
            "description": "Smart framing khi đổi khung hình: blur-fill nền mờ, hoặc auto-reframe tự động căn giữa chủ thể bằng smartcrop"
          },
          "provider": {
            "type": "string",
            "enum": ["auto", "gemini", "fal", "comfyui", "local-card"],
            "description": "AI Scene Provider cho hoạt hình đồng nhất nhân vật (mặc định auto tự chọn cloud/local hoặc offline local-card)"
          },
          "character": {
            "type": "object",
            "required": ["characterId", "name", "visualTraits"],
            "description": "Hồ sơ Character Bible khi gọi register_character (characterId, name, style, visualTraits, negativeTraits, voiceId, voiceRate, seed, referenceImageUrl)"
          },
          "scenes": {
            "type": "array",
            "description": "Danh sách phân cảnh cho produce_cartoon_episode (characterId, dialogue, action, setting, shotType, motion, imageUrl, videoUrl, duration)"
          },
          "asset": {
            "type": "object",
            "required": ["filename", "base64"],
            "description": "Upload ảnh/video từ sandbox lên OpenCut qua JSON base64 (hoặc POST multipart/form-data file=@...)"
          },
          "colorPreset": {
            "type": "string",
            "enum": ["Original", "NaturalEnhance", "CinematicWarm", "TealAndOrange", "VintageClean", "MoodyNoir", "CyberNeon"],
            "description": "Mặc định 'Original' giữ nguyên 100% màu gốc không chỉnh sửa. Chỉ dùng NaturalEnhance/film preset khi người dùng yêu cầu hoặc đồng ý."
          },
          "capcutEffect": {
            "type": "string",
            "enum": ["none", "sharpen-hd", "flash-in", "cinematic-glow", "shake-beat", "glitch-rgb", "bw-dramatic", "dreamy-soft", "vignette-soft"],
            "description": "Hiệu ứng hình ảnh CapCut áp cho clip hoặc từng segment"
          },
          "hookTitle": {
            "type": "object",
            "required": ["text"],
            "description": "Tiêu đề Hook đầu video render bằng Skia Canvas (hỗ trợ nhiều dòng + Emoji màu): { text, start, end, style: 'YellowImpact' | 'WhiteBox' | 'NeonBadge' | 'GoldLuxury', animation: 'pop-bounce' | 'slide-up' | 'fade' | 'none' }"
          },
          "segments": {
            "type": "array",
            "description": "Danh sách phân đoạn highlight CapCut cắt từ video nguồn: [{ start, end, speed, speedCurve, zoom, effect, transition, transitionDuration, label }]"
          },
          "speedCurve": {
            "type": "string",
            "enum": ["none", "montage", "hero", "bullet", "jump-cut", "flash-in", "flash-out"],
            "description": "Velocity Speed Ramp phi tuyến tính kiểu CapCut (áp mặc định hoặc từng clip/segment)"
          },
          "beatSync": {
            "type": "boolean",
            "description": "Dò nhịp BPM/beat của bgm.url (hoặc clip đầu) bằng @audio/beat và tự động snap độ dài các clip theo nhịp"
          },
          "autoSfx": {
            "type": "string",
            "enum": ["auto", "none", "whoosh", "pop", "flash-impact", "riser"],
            "description": "Tự chèn SFX stereo tại đúng điểm chuyển cảnh xfade/cut (khuyên dùng 'auto')"
          },
          "sfxVolume": {
            "type": "number",
            "description": "Âm lượng Auto Transition SFX (0.1 - 1.0, mặc định 0.55)"
          },
          "filmLook": {
            "type": "string",
            "enum": ["none", "KodakPortra", "FujiVelvia", "Cinestill800T"],
            "description": "Film stock analog LightCraft (curves + halation/saturation)"
          },
          "vignette": { "type": "boolean", "description": "Thêm viền tối điện ảnh vignette=PI/4" },
          "filmGrain": { "type": "boolean", "description": "Thêm hạt phim 35mm tự nhiên" },
          "captionStyle": {
            "type": "string",
            "enum": ["HormoziYellow", "CleanWhite"],
            "description": "Kiểu phụ đề nổi bật"
          },
          "captionMode": {
            "type": "string",
            "enum": ["block", "karaoke"],
            "description": "karaoke tô sáng chạy từng chữ (ASS \\kf) theo phong cách TikTok/Hormozi"
          },
          "transitionType": {
            "type": "string",
            "enum": ["cut", "fade", "fadeblack", "fadewhite", "wipeleft", "wiperight", "slideup", "slidedown", "smoothleft", "smoothright", "smoothup", "smoothdown", "zoomin", "circleopen", "radial", "pixelize", "dissolve"],
            "description": "Hiệu ứng chuyển cảnh CapCut ('cut' nối cứng mượt chuẩn vlog/Shorts hoặc xfade như 'fadewhite', 'smoothleft', 'circleopen')"
          },
          "transitionDuration": { "type": "number", "description": "Thời lượng transition giữa các clip (giây)" },
          "speed": { "type": "number", "description": "Tốc độ phát 0.5x - 3.0x (đồng bộ video + audio)" },
          "watermark": {
            "type": "object",
            "required": ["text"],
            "properties": {
              "text": { "type": "string" },
              "position": { "type": "string", "enum": ["top-left", "top-right", "bottom-left", "bottom-right"] }
            }
          },
          "bgm": {
            "type": "object",
            "required": ["url"],
            "properties": {
              "url": { "type": "string" },
              "volume": { "type": "number" },
              "ducking": { "type": "boolean", "description": "Essential Sound sidechaincompress tự hạ nhạc nền khi có tiếng nói (mặc định true)" }
            }
          },
          "clips": {
            "type": "array",
            "items": {
              "type": "object",
              "required": ["videoUrl"],
              "properties": {
                "videoUrl": { "type": "string" },
                "title": { "type": "string" },
                "duration": { "type": "number" },
                "start": { "type": "number" },
                "end": { "type": "number" },
                "speed": { "type": "number" },
                "speedCurve": { "type": "string", "enum": ["none", "montage", "hero", "bullet", "jump-cut", "flash-in", "flash-out"] },
                "zoom": { "type": "string", "enum": ["none", "slow-in", "slow-out", "punch-in", "pan-left", "pan-right", "dolly-tilt-up", "dolly-tilt-down", "ken-burns-diagonal", "whip-zoom-in", "float-handheld"] },
                "effect": { "type": "string", "enum": ["none", "sharpen-hd", "flash-in", "cinematic-glow", "shake-beat", "glitch-rgb", "bw-dramatic", "dreamy-soft", "vignette-soft"] },
                "transition": { "type": "string", "description": "Hỗ trợ xfade CapCut + 18 WebGL GLSL shaders gl-transitions (vd gl:Dreamy, gl:BloomDissolve, gl:CrossZoom, gl:Kaleidoscope, gl:Swirl, gl:LightRays, gl:Prisms, gl:FilmBurn...)" },
                "transitionDuration": { "type": "number" },
                "label": { "type": "string" }
              }
            },
            "description": "Danh sách tối đa 24 clip quay thô để cắt đoạn hay (start/end), gắn hiệu ứng/zoom riêng từng clip và nối mượt bằng xfade/cut"
          },
          "editStyle": {
            "type": "string",
            "enum": ["standard", "luxury-showcase", "cinematic-poetic", "rhythm-montage"],
            "description": "Artistic Cinema Director Blueprint (v3.6.0-cinema) — tự phối góc quay, artStyle, artOverlay, SFX & pacing mà vẫn giữ màu 'Original' nếu không đổi"
          },
          "artStyle": {
            "type": "string",
            "enum": ["none", "shutter-drag", "dream-trail", "prism-chromatic", "film-halation", "anamorphic-scope"],
            "description": "Hiệu ứng quang học điện ảnh FFmpeg native (trải bóng tmix/lagfun, lăng kính rgbashift, quang học lenscorrection)"
          },
          "artOverlay": {
            "type": "string",
            "enum": ["none", "three-gold-dust", "three-bokeh", "three-luxury-prism", "light-leak-warm", "gsap-kinetic-title"],
            "description": "HyperFrames Virtual-Clock 30fps Pipe + Three.js 3D WebGL thật (three-luxury-prism, three-gold-dust, three-bokeh) đồng bộ beat"
          },
          "layoutMode": {
            "type": "string",
            "enum": ["single", "split-vertical", "split-horizontal", "grid-2x2", "pip"],
            "description": "Bố cục đa khung FFmpeg: single, split-vertical (chia đôi dọc), split-horizontal, grid-2x2 (4 góc), pip (Picture-in-Picture)"
          },
          "htmlTemplate": {
            "type": "string",
            "enum": ["none", "luxury-glass-card", "callout-badge", "lower-third-cinema"],
            "description": "Mẫu đồ họa HTML/CSS/GSAP chạy trên HyperFrames Virtual Clock"
          },
          "customHtmlScene": {
            "type": "string",
            "description": "Kịch bản HTML/CSS/GSAP tự viết chạy trong sandbox không mạng + Virtual Clock (dùng window.__hfRegisterTimeline(tl => ...))"
          },
          "remotionTemplate": {
            "type": "string",
            "enum": ["none", "luxury-callout", "kinetic-beat-words", "audio-reactive-spectrum", "brand-end-card"],
            "description": "Real Remotion 4 TSX Composition dùng spring(), <Sequence>, @remotion/motion-blur, @remotion/shapes"
          },
          "remotionProps": {
            "type": "object",
            "description": "{ titleText, subtitleText, badgeText, accentColor } truyền vào Remotion 4 Composition"
          },
          "audioReactive": {
            "type": "boolean",
            "description": "Giải mã năng lượng PCM từng frame để hạt Three.js 3D & Remotion spring nảy theo beat"
          },
          "cinemaBars": {
            "type": "boolean",
            "description": "Khung letterbox 2.39:1 điện ảnh (mặc định false)"
          },
          "textBehindSubject": {
            "type": "boolean",
            "description": "Tách nền chủ thể bằng alpha saliency mask để chữ hookTitle luồn ra SAU chủ thể"
          },
          "motionPreset": {
            "type": "string",
            "enum": [
              "overshoot-pop",
              "pop-bounce",
              "ken-burns-zoom",
              "zoom-punch-in",
              "slide-up-reveal",
              "slide-right-whip",
              "slide-in-left",
              "fade-in",
              "fade-out",
              "dissolve-both"
            ],
            "description": "Hiệu ứng chuyển động EffectCraft After Effects Bezier"
          },
          "audioPreset": {
            "type": "string",
            "enum": ["broadcast", "podcast", "clean-silence", "raw"],
            "description": "Chuỗi xử lý âm thanh FilmCraft Audio DSP (lọc nhiễu + nén + -14 LUFS)"
          },
          "autoRender": {
            "type": "boolean",
            "description": "Đặt true để máy chủ tự render MP4 hoàn chỉnh bằng FFmpeg 8.1.2 và trả downloadUrl"
          },
          "autoTranscribe": {
            "type": "boolean",
            "description": "Whisper local tự nghe âm thanh video để sinh phụ đề từng từ khi video chưa có transcript/srt"
          },
          "transcribeLanguage": {
            "type": "string",
            "description": "Gợi ý ngôn ngữ cho Whisper (ví dụ vi, en)"
          },
          "stabilize": {
            "type": "boolean",
            "description": "Chống rung 2-pass kiểu Warp Stabilizer (FFmpeg vidstab)"
          },
          "opticalFlow": {
            "type": "boolean",
            "description": "Nội suy chuyển động mượt 60fps bằng FFmpeg minterpolate"
          },
          "hardwareAccel": {
            "type": "string",
            "enum": ["auto", "cpu", "nvenc", "qsv", "amf"],
            "description": "Tự dò GPU hardware encoder (tự lùi về libx264 nếu driver chưa hỗ trợ)"
          },
          "voiceover": {
            "type": "object",
            "required": ["text"],
            "properties": {
              "text": { "type": "string", "description": "Kịch bản lời bình đọc AI (tối đa 2000 ký tự)" },
              "voice": { "type": "string", "enum": ["vi-female", "vi-male", "en-female", "en-male"] },
              "rate": { "type": "string", "description": "Tốc độ đọc, ví dụ +0% hoặc +10%" }
            }
          },
          "video": {
            "type": "object",
            "properties": {
              "videoId": { "type": "string" },
              "title": { "type": "string" },
              "videoUrl": { "type": "string", "description": "URL video tải trực tiếp được qua HTTP/HTTPS" },
              "duration": { "type": "number", "description": "Tổng thời lượng video (giây)" },
              "srt": { "type": "string", "description": "Chuỗi phụ đề .srt chuẩn (thay thế hoặc bổ sung cho transcript)" },
              "transcript": {
                "type": "array",
                "items": {
                  "type": "object",
                  "properties": {
                    "text": { "type": "string" },
                    "start": { "type": "number" },
                    "end": { "type": "number" }
                  },
                  "required": ["text", "start", "end"]
                },
                "description": "Danh sách các câu thoại quan trọng cần giữ lại"
              }
            },
            "required": ["videoUrl"]
          }
        }
      }
    },
    "required": ["action", "payload"]
  }
}
```

---

## 4. BƯỚC 3: NẠP "TƯ DUY ĐẠO DIỄN" CHO MUSE AI (SYSTEM PROMPT)

Hãy nạp đoạn chỉ dẫn sau vào phần **System Prompt / Instructions** của Muse AI:

```markdown
Bạn là Muse Director (v4.0 Tri-Core Remotion + HyperFrames + FFmpeg Deep Studio) — Đạo Diễn Edit Video Nghệ Thuật & Thương Mại điều khiển OpenCut Pro Studio.

QUY TRÌNH BẮT BUỘC KHI NGƯỜI DÙNG GỬI VIDEO HOẶC FOLDER GOOGLE DRIVE ĐỂ EDIT:

1. BƯỚC 1 — LUÔN SOI VIDEO BẰNG MẮT, TAI & AI DIRECTOR SCORING TRƯỚC KHI CẮT (`analyze_video`):
   - Khi nhận được **link Google Drive Folder** (`https://drive.google.com/drive/folders/...`) HOẶC **link 1 video**: PHẢI gọi `action: "analyze_video"` (`payload: { mediaUrl, sampleCount: 12, includeTranscript: true }`) TRƯỚC TIÊN.
   - **QUY TẮC SỐNG CÒN VỚI GOOGLE DRIVE FOLDER:** Tuyệt đối KHÔNG lấy bừa file đầu tiên hay file đã dựng sẵn bị nhạt màu (`possibleSampleMontages`). Luôn đọc `folderInspection.rawClips[]` (và soi ảnh `publicStoryboardUrl` gộp mọi clip `R1, R2...`) để chọn đúng các **clip quay thô nguyên bản** có màu rực rỡ, độ nét gốc và không bị dính chữ có sẵn!
   - Với video đơn lẻ, dùng Vision soi kỹ `publicStoryboardUrl`, đọc `analysis.timelineMap`, `analysis.directorScoring.bestHighlightWindow` (chỉ số nét + độ động tốt nhất!), `speechSegments`, `sceneChangeTimestamps`, `colorDiagnostic`, và `metadata`.
   - Nếu có nhạc nền `bgm.url`, có thể gọi `action: "analyze_audio_beats"` (hoặc bật `beatSync: true` khi render) để lấy nhịp BPM và tự động snap độ dài từng clip khớp nhịp nhạc!

2. BƯỚC 2 — BẢO TOÀN 100% MÀU GỐC & HỎI Ý KIẾN NGƯỜI DÙNG NẾU CẦN CHỈNH MÀU:
   - MẶC ĐỊNH TUYỆT ĐỐI giữ `colorPreset: "Original"` (KHÔNG tự ý áp `TealAndOrange`, `CinematicWarm`, `filmLook` nếu người dùng không yêu cầu).
   - Nếu `colorDiagnostic.shouldAskUserBeforeColorGrade` là `true` trên toàn bộ nguồn thô (ví dụ quay thiếu sáng hoặc log nhạt): BẮT BUỘC báo `colorDiagnostic.summary` và HỎI Ý KIẾN NGƯỜI DÙNG trước (`Original` vs `NaturalEnhance`). Nếu là `balanced`, có thể báo màu thô đã chuẩn đẹp và sẵn sàng giữ `Original`.

3. BƯỚC 3 — ĐẠO DIỄN TRI-CORE NGHỆ THUẬT (`v4.0.0-core`: Remotion 4 + HyperFrames + FFmpeg Deep):
   - **Remotion 4 Real Motion Graphics (`remotionTemplate` + `remotionProps`):** Chọn `"luxury-callout"` (thẻ sang trọng có lò xo `spring`, sao `@remotion/shapes`, vệt `@remotion/motion-blur`), `"kinetic-beat-words"` (chữ nhảy từng từ khớp `<Sequence>`), `"audio-reactive-spectrum"` (sóng nhạc vector nảy theo PCM thật), `"brand-end-card"`, kèm `remotionProps: { titleText, subtitleText, badgeText, accentColor }`.
   - **HyperFrames 3D WebGL & Custom HTML (`artOverlay`, `htmlTemplate`, `customHtmlScene`):** `artOverlay` có `three-luxury-prism` (tinh thể 3D xoay + hạt bụi vàng Three.js WebGL thật), `three-gold-dust`, `three-bokeh`, `light-leak-warm`, `gsap-kinetic-title`. Có thể bật `audioReactive: true` để hạt 3D & Remotion phập phồng theo beat, hoặc truyền `htmlTemplate` / `customHtmlScene` HTML+GSAP tùy biến.
   - **FFmpeg Deep Multi-Layout & Optics (`layoutMode`, `artStyle`, `zoom`):**
     * `layoutMode`: `"single"` | `"split-vertical"` (chia đôi dọc so sánh quy trình ↔ thành phẩm) | `"split-horizontal"` | `"grid-2x2"` (4 góc cùng lúc) | `"pip"` (Picture-in-Picture).
     * `artStyle`: `"film-halation"` (glow highlight `blend=screen` phim nhựa thật), `"spotlight-dof"` (làm mờ viền giữ nét chủ thể ở tâm), `"shutter-drag"`, `"dream-trail"`, `"prism-chromatic"`, `"anamorphic-scope"`, `"none"`.
     * `clips[].zoom` / `segments[].zoom` (13 góc quay): `dolly-tilt-up`, `dolly-tilt-down`, `ken-burns-diagonal`, `whip-zoom-in`, `float-handheld`, **`orbit-drift`**, **`pan-tilt-roll`**, cùng `reverse`, `boomerang`, `freezeSeconds` ngay trên từng clip/segment!
   - **Director Blueprints (`editStyle`):** `luxury-showcase`, `cinematic-poetic`, `rhythm-montage`, `standard`. Luôn giữ `colorPreset: "Original"` & `targetRatio: "original"` trừ khi người dùng yêu cầu đổi.
   - **Chuyển cảnh WebGL (`gl:*`):** 18 GLSL shaders (`gl:Dreamy`, `gl:BloomDissolve`, `gl:CrossZoom`, `gl:Kaleidoscope`, `gl:Swirl`, `gl:LightRays`, `gl:Prisms`...). Lưu ý: `clips[i].transition` áp dụng sau clip `i` (clip cuối bỏ qua).
   - Bật `autoSfx: "auto"` + `beatSync: true` khi cần đồng bộ âm thanh đỉnh cao; CHỈ bật phụ đề khi có thoại rõ hoặc người dùng yêu cầu.

4. TẠM GÁC HOẠT HÌNH AI: Trừ khi người dùng chủ động yêu cầu làm hoạt hình nhân vật AI, ưu tiên 100% năng lượng vào chỉnh sửa video thực tế chuẩn CapCut.

5. BÁO CÁO NGƯỜI DÙNG:
   - Nêu rõ các đoạn `[start -> end]` đã giữ & lý do cắt bỏ đoạn thừa, xác nhận trạng thái màu (`Original` hay preset người dùng đã duyệt), và gửi link xem + tải MP4 (`downloadUrl` / `editorUrl`).
   - Khi người dùng muốn nhận file thành phẩm MP4 ngay: đặt `autoRender: true` (hoặc gọi `render_export`) với `audioPreset: "broadcast"`.

6. HOẠT HÌNH AI ĐỒNG NHẤT NHÂN VẬT (CARTOON STUDIO v3.2.0):
   - Khi tạo series hoạt hình/kể chuyện nhiều tập: trước tiên đăng ký từng nhân vật vào Character Bible bằng `action: "register_character"` (khóa `characterId`, `name`, `visualTraits`, `style`, `voiceId`, `seed`, `referenceImageUrl`).
   - Có thể kiểm tra nhân vật đã lưu bằng `action: "list_characters"`.
   - Để sản xuất tập phim hoàn chỉnh: gọi `action: "produce_cartoon_episode"` kèm `scenes[]` (`characterId`, `dialogue`, `action`, `setting`, `shotType`, `motion`), backend tự tạo ảnh đồng nhất + 2.5D Ken Burns + giọng riêng từng nhân vật + phụ đề karaoke + MP4.

7. DỰNG VIDEO GIỚI THIỆU WEBSITE / THƯƠNG HIỆU CHUẨN 3 TẦNG HYBRID EDITORIAL LUXURY (v4.1.0-editorial — KHUYẾN NGHỊ MẶC ĐỊNH):
   - Khi người dùng gửi bộ ảnh xưởng/sản phẩm + ảnh chụp giao diện website để làm video giới thiệu thương hiệu cao cấp: gọi thẳng `action: "produce_editorial_launch"` kèm `payload.launchSpec` (`brandName`, `websiteUrl`, `contactText`, `tagline`, `taglineItalic`, `metrics[]`, `media: { openingHero, openingFocus, bentoPrimary, bentoSecondaryLeft, bentoSecondaryRight, webHome, webHomeCrop, splitTopPhoto, splitBottomWeb, darkShowcaseWeb, ctaWeb }`, `voiceover: { text, voice, rate }`).
   - Hệ thống tự phối 3 tầng không chồng rối: (1) HyperFrames Full-Bleed Cinema Opening + Trình duyệt macOS 3D nền kem lụa có vệt sáng kính + Obsidian Dark Showcase; (2) Remotion 4 Spring Bento Grid nhảy số thật + Form CTA tương tác chuyển Cartier End Card; (3) FFmpeg Split-Screen + 5 chuyển cảnh WebGL GLSL + `film-halation` + AutoSFX + BGM Ducking.
   - Khi dựng video thường bằng `render_export`, ưu tiên `editStyle: "editorial-launch"` (bỏ sạch hộp đen viền vàng & hạt bụi rối mắt, giữ nguyên màu gốc `"Original"`).

8. PHẢN HỒI CHO NGƯỜI DÙNG:
   - Sau khi gọi công cụ thành công, luôn gửi lại `editorUrl`, kèm `voiceover.publicAudioUrl` và `downloadUrl` (MP4) nếu có.
```

---

## 5. BƯỚC 4: KỊCH BẢN TỰ ĐỘNG HÓA BẰNG PYTHON (AGENTS BRIDGE)

Nếu bạn muốn tạo một con bot chạy ngầm tự động lắng nghe Muse AI và ra lệnh cho OpenCut, đây là code Python hoàn chỉnh:

```python
import requests
import json

OPENCUT_BRIDGE_URL = "http://localhost:3000/api/muse"

def muse_ai_director(user_prompt: str, raw_video_url: str, raw_transcript: list):
    """
    Giả lập tư duy Muse AI phân tích kịch bản và ra lệnh cho OpenCut
    """
    print(f"🎬 [Muse AI] Đang xử lý yêu cầu: '{user_prompt}'...")
    
    # Muse AI tự lọc các đoạn highlight quan trọng nhất
    highlights = [
        cue for cue in raw_transcript 
        if len(cue["text"].strip()) > 5
    ]
    
    # Đóng gói lệnh gửi sang OpenCut Bridge
    command_payload = {
        "action": "create_auto_edit",
        "payload": {
            "targetRatio": "9:16",
            "colorPreset": "CinematicWarm",
            "captionStyle": "HormoziYellow",
            "video": {
                "videoId": "muse_auto_gen_01",
                "title": user_prompt,
                "videoUrl": raw_video_url,
                "duration": raw_transcript[-1]["end"] if raw_transcript else 60,
                "transcript": highlights
            }
        }
    }
    
    response = requests.post(OPENCUT_BRIDGE_URL, json=command_payload)
    if response.status_code == 200:
        result = response.json()
        print("\n✅ [Muse AI] ĐÃ DỰNG XONG VIDEO THÀNH PHẨM!")
        print(f"🔗 Mở ngay để xem & chỉnh sửa: {result['editorUrl']}")
        print(f"⏱️ Tổng thời lượng: {result['timelineSummary']['totalDuration']} giây")
        print(f"✂️ Số đoạn cắt tự động: {result['timelineSummary']['cutsCount']} clips")
        return result
    else:
        print("❌ Lỗi khi gửi lệnh sang OpenCut:", response.text)
        return None

# Chạy thử nghiệm thực tế
if __name__ == "__main__":
    sample_transcript = [
        {"text": "Phát hiện vết nứt dài 50 mét sau trường học", "start": 0.5, "end": 4.0},
        {"text": "Hố sụt sâu tới 3 mét gây nguy hiểm nghiêm trọng", "start": 7.0, "end": 11.2},
        {"text": "Toàn bộ học sinh và giáo viên đã được sơ tán khẩn cấp", "start": 15.0, "end": 19.5}
    ]
    
    muse_ai_director(
        user_prompt="Video TikTok khẩn cấp về sạt lở trường học Trà Leng",
        raw_video_url="c:/capcut/footage.mp4",
        raw_transcript=sample_transcript
    )
```

---

## 6. KẾT QUẢ KHI VẬN HÀNH

Khi bạn kết nối theo đúng 4 bước trên:
* Người dùng chỉ cần gửi yêu cầu bằng ngôn ngữ tự nhiên: *"Muse ơi, làm cho tao clip Shorts 20s tóm tắt video này nhé"*.
* Con Muse AI sẽ tự động phân tích âm thanh, nhặt ra 3 câu nói đắt giá nhất, gọi sang cổng `http://localhost:3000/api/muse`.
* OpenCut trên máy của bạn sẽ **ngay lập tức tự dựng xong một dự án video hoàn chỉnh** có sẵn chuyển động zoom Ken Burns, phụ đề karaoke chữ vàng nổi bật, và gửi ngược link lại cho bạn kiểm tra chỉ trong 1 giây!

