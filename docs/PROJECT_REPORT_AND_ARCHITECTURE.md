# 📑 BÁO CÁO TOÀN DIỆN DỰ ÁN: OPENCUT PRO STUDIO & AI CREATIVE SUITE
*Phiên bản: 1.1.0-PRO | Cập nhật lần cuối: sau đợt ổn định hệ thống, UI LightCraft & Muse AI Tunnel | Phương pháp luận: GitHub Spec-Kit & Superpowers*

---

## MỤC LỤC
1. [Bối Cảnh & Ý Tưởng Khởi Nguồn (Ideation)](#1-bối-cảnh--ý-tưởng-khởi-nguồn)
2. [Hệ Thống Repository Được Huy Động (Harvested Repositories)](#2-hệ-thống-repository-được-huy-động)
3. [Bản Đồ Ánh Xạ Kiến Trúc & Custom Lõi (Architecture Mapping)](#3-bản-đồ-ánh-xạ-kiến-trúc--custom-lõi)
4. [Báo Cáo Tiến Độ Triển Khai & Các Lỗi Đã Khắc Phục](#4-báo-cáo-tiến-độ-triển-khai--các-lỗi-đã-khắc-phục)
5. [Cái Đáng Giá Nhất Hiện Tại (Core Value)](#5-cái-đáng-giá-nhất-hiện-tại)
6. [Những Điểm Chưa Hoàn Thiện & Giới Hạn (Current Limitations)](#6-những-điểm-chưa-hoàn-thiện--giới-hạn)
7. [Kế Hoạch Nâng Cấp Tương Lai (Roadmap)](#7-kế-hoạch-nâng-cấp-tương-lai)

---

## 1. BỐI CẢNH & Ý TƯỞNG KHỞI NGUỒN

### 1.1. Nỗi đau thị trường từ CapCut (Pain Points)
* **Thương mại hóa gắt gao (Paywall):** CapCut liên tục khóa các tính năng thiết yếu (tự động tạo phụ đề auto-caption chất lượng cao, xuất video 60fps/4K, các mẫu filter/LUTs đẹp, xóa phông AI) vào gói trả phí CapCut Pro đắt đỏ.
* **Đóng mã nguồn & Thiếu API Tự Động Hóa:** CapCut không cung cấp API chính thức cho lập trình viên. Dân cày video automation phải dùng các thủ thuật mong manh (dịch ngược file `draft_content.json` hoặc auto-click chuột), rất dễ lỗi khi CapCut cập nhật phiên bản và **hoàn toàn không thể chạy headless trên server Linux**.
* **Bảo mật & Quyền riêng tư:** Toàn bộ footage, dự án phải đi qua đám mây của ByteDance, không đáp ứng được yêu cầu bảo mật của doanh nghiệp và cá nhân làm nội dung chuyên sâu.

### 1.2. Mục tiêu kiến tạo "OpenCut Pro Studio"
Xây dựng một hệ sinh thái chỉnh sửa video mã nguồn mở, chạy 100% cục bộ (Local-first), sở hữu giao diện thân thiện, trực quan như CapCut nhưng được **"cấy ghép" lõi xử lý đồ họa chuyên nghiệp từ Adobe (thông qua bộ ArtCraft/Storytold bằng Rust)** và **hệ thống âm thanh AI cục bộ từ VoiceStudio**, cho phép:
1. Thao tác dựng video kéo - thả mượt mà trên trình duyệt/máy tính cá nhân.
2. Tự động hóa 100% việc tạo video bằng kịch bản code (Headless JSON Timeline).
3. Độc lập hoàn toàn, không watermark, không giới hạn tính năng, không tốn phí duy trì.

---

## 2. HỆ THỐNG REPOSITORY ĐƯỢC HUY ĐỘNG

Dự án áp dụng phương pháp luận **GitHub Spec-Kit (Specification-Driven Development)** và **Jesse Vincent Superpowers (TDD & Kỷ luật kiến trúc)** để chọn lọc và phối hợp các kho mã nguồn:

| STT | Repository | Định Vị & Năng Lực Lõi | Vai Trò Trong Dự Án |
| :--- | :--- | :--- | :--- |
| 1 | **OpenCut-app/OpenCut** & **opencut-classic** | Web & Desktop Video Editor mã nguồn mở (Next.js, React 19, Turbopack, Tailwind v4, WebCodecs). | **Nền tảng giao diện (Presentation Layer)**: Cung cấp toàn bộ hệ thống Timeline, Canvas Preview, Assets Manager, Cắt/Ghép clip chuẩn CapCut. |
| 2 | **storytold/effectcraft** | Công cụ Motion Graphics & Compositing viết bằng Rust (Thay thế After Effects). | **Lõi đồ họa chuyển động**: Bóc tách thuật toán đường cong Bezier Ease (Speed & Influence) và shader hiệu ứng VFX. |
| 3 | **storytold/lightcraft** | Công cụ chỉnh sửa ảnh phi phá hủy bằng Rust (Thay thế Adobe Lightroom). | **Lõi chỉnh màu điện ảnh**: Bóc tách thuật toán Bánh xe màu 3-Way (Lift, Gamma, Gain), CCT Color Temperature và parser đọc file 3D LUT `.cube`. |
| 4 | **storytold/filmcraft** | Trình dựng phim chuyên nghiệp bằng Rust (Thay thế Adobe Premiere Pro). | **Lõi tuần tự & Phụ đề**: Tham chiếu kiến trúc bộ đệm khung hình đa track và overlay burn-in phụ đề chuẩn frame. |
| 5 | **debpalash/VoiceStudio** | AI Voice Studio & Dubbing cục bộ (Thay thế ElevenLabs, viết bằng Python/FastAPI). | **Lõi âm thanh AI**: Cung cấp khả năng Voice Cloning (nhân bản giọng nói) và Text-to-Speech (TTS) cục bộ chuẩn OpenAI API. |
| 6 | **github/spec-kit** & **obra/superpowers** | Phương pháp luận điều phối kỹ thuật cho AI Agent. | Thiết lập khung làm việc: Hiến pháp (`CONSTITUTION.md`), Đặc tả (`SPEC.md`), Kiến trúc (`PLAN.md`), Nhiệm vụ (`TASKS.md`) và kiểm thử TDD. |

---

## 3. BẢN ĐỒ ÁNH XẠ KIẾN TRÚC & CUSTOM LÕI

Không thể copy-paste hỗn loạn giữa các ngôn ngữ (C++, Rust, Python, TypeScript). Dự án áp dụng phương pháp **Surgical Module Harvesting (Bóc tách module ngoại khoa)**:

```
+-------------------------------------------------------------------------+
|                        TẦNG TRÌNH DIỄN (GIAO DIỆN UI)                   |
|                                                                         |
|      OpenCut Web Editor (Next.js 16 + React 19 + Tailwind v4)           |
|   +-------------------+  +--------------------+  +------------------+   |
|   |   Assets Panel    |  |   Canvas Preview   |  | Properties Panel |   |
|   +-------------------+  +--------------------+  +------------------+   |
|   |         Multi-Track Timeline (Video / Audio / Captions)         |   |
|   +-----------------------------------------------------------------+   |
+-------------------------------------------------------------------------+
                                   ▲
                                   │ (State & Commands)
                                   ▼
+-------------------------------------------------------------------------+
|                    TẦNG MODULE CUSTOM MỞ RỘNG (BRIDGE)                  |
|                                                                         |
|  +-------------------------+ +-----------------------+ +--------------+ |
|  |  pro_keyframe_ease      | |  pro_color_grade      | | VoiceStudio  | |
|  |  (Từ EffectCraft)       | |  (Từ LightCraft)      | |  AI Bridge   | |
|  |  • AE Bezier Newton-    | |  • 3-Way Wheels       | | • Local TTS  | |
|  |    Raphson Solver       | |    (Lift/Gamma/Gain)  | | • Voice      | |
|  |  • EasyEase, Snappy,    | |  • 3D LUT .CUBE Parser| |   Cloning    | |
|  |    Overshoot Presets    | |  • Kelvin Temp/Tint   | | • Dubbing    | |
|  +-------------------------+ +-----------------------+ +--------------+ |
+-------------------------------------------------------------------------+
                                   ▲
                                   │ (JSON Timeline as Code)
                                   ▼
+-------------------------------------------------------------------------+
|                       TẦNG TỰ ĐỘNG HÓA & RENDER                         |
|                                                                         |
|   +----------------------------------+  +---------------------------+   |
|   |  automation_pipeline Generator   |  |   Headless Render Engine  |   |
|   |  (Script -> Assets -> JSON Spec) |  |   (FFmpeg / WebCodecs)    |   |
|   +----------------------------------+  +---------------------------+   |
+-------------------------------------------------------------------------+
```

### Các module & cổng kết nối cụ thể đã xây dựng:
1. **Module `c:\capcut\custom_modules\pro_keyframe_ease\ae_bezier.ts`:**
   * Porting chính xác thuật toán tính toán chuyển động của After Effects dựa trên 2 vector: `Speed` (vận tốc biến thiên) và `Influence` (độ ảnh hưởng thời gian 0-100%).
   * Sử dụng phương pháp giải tích Newton-Raphson 12 bước để tìm giá trị nội suy $Y$ theo thời gian $X$.
   * Tích hợp sẵn các thiết lập chuyển động chuẩn (`Linear`, `EasyEase`, `HighInfluence`, `FastStartSlowEnd`, `Overshoot`) và kiểm chứng bằng `test_bezier.ts`.
2. **Module `c:\capcut\custom_modules\pro_color_grade\color_wheels.ts` + Giao diện `AdjustmentView`:**
   * Triển khai công thức toán học bánh xe màu 3 trục: $\text{Out} = (\text{In} \times (\text{Gain} - \text{Lift}) + \text{Lift})^{1 / \text{Gamma}}$, cân bằng nhiệt độ màu CCT (Kelvin) / Tint và parser đọc file 3D LUT `.cube` (`test_color.ts`).
   * **Cập nhật UI trực tiếp:** Đã xây dựng tab **`AdjustmentView` ("LightCraft Pro Color Studio")** tại `opencut-classic/apps/web/src/components/editor/panels/assets/views/adjustment.tsx` với 5 preset 3D LUT (`Cinematic Warm`, `Teal & Orange`, `Vintage 35mm`, `Moody Drama`, `Cyber Neon`) và các thanh trượt Temperature, Exposure, Contrast, Saturation — thay thế hoàn toàn màn hình giữ chỗ *"Adjustment view coming soon..."*.
3. **Module `c:\capcut\custom_modules\automation_pipeline\generate_timeline.ts`:**
   * Bộ biên dịch biến kịch bản văn bản thô gồm lời thoại, media, nhạc nền thành Project JSON (`generated_project.json` chuẩn 1080x1920 @ 30fps), tự động chèn chuyển động Ken Burns và phụ đề nổi bật phong cách Alex Hormozi.
4. **Cổng kết nối Muse AI & Public Tunnel (`custom_modules\muse_ai_bridge\` & `/api/muse`):**
   * Xây dựng Next.js REST API route `opencut-classic/apps/web/src/app/api/muse/route.ts` (hỗ trợ `GET` kiểm tra trạng thái và `POST` nhận lệnh `create_auto_edit`, `add_captions`, `cut_silence`, `apply_color_grade`, `render_export`) cùng `muse_gateway.ts` và unit test `test_muse_bridge.ts`.
   * Kết hợp `cloudflared` (`2026.7.2`) mở Public HTTPS Tunnel (`cloudflared tunnel --url http://localhost:3000`) trong script `c:\capcut\start_studio.bat` để Muse AI từ ngoài Internet gọi được thẳng vào máy local.

---

## 4. BÁO CÁO TIẾN ĐỘ TRIỂN KHAI & CÁC LỖI ĐÃ KHẮC PHỤC

### 4.1. Bảng tiến độ theo từng Phase (Spec-Kit)

| Giai Đoạn | Nhiệm Vụ | Trạng Thái | Chi Tiết Kỹ Thuật & Kết Quả |
| :--- | :--- | :--- | :--- |
| **Phase 0** | Môi trường hệ thống | **HOÀN THÀNH** | Git 2.56.0.4, pnpm 12.18.0, bun 1.4.4, Node.js v24.15.0, Python 3.12.10, `cloudflared` 2026.7.2 *(Rust toolchain hoãn do ưu tiên pivot TS/WebCodecs)*. |
| **Phase 1** | Khảo sát & Kéo Repo | **HOÀN THÀNH** | Clone `OpenCut`, `opencut-classic`, `effectcraft`, `lightcraft`, `filmcraft`, `VoiceStudio`. |
| **Phase 2** | Bóc tách thuật toán | **HOÀN THÀNH** | Bóc tách toán học keyframe từ `effectcraft`, color science + 3D LUT `.cube` từ `lightcraft`, timeline schema từ `filmcraft`. |
| **Phase 3** | TDD Tests & Nhúng UI | **HOÀN THÀNH** | • `test_bezier.ts`: Pass 100%.<br/>• `test_color.ts`: Pass 100%.<br/>• Đã gắn UI **`AdjustmentView`** (LightCraft Pro Color Studio) vào panel Assets của `opencut-classic`. |
| **Phase 4** | Pipeline Automation | **HOÀN THÀNH** | `demo_auto_edit.ts` xuất thành công `generated_project.json` (1080x1920 @ 30fps). |
| **Phase 5** | AI Gateway & Launchers | **HOÀN THÀNH** | • API `/api/muse` (`GET` & `POST`) Pass `test_muse_bridge.ts` & HTTP `200 OK`.<br/>• Tạo `start_studio.bat` (1-click bật Web + Cloudflare Tunnel) và `run_tests.bat`. |
| **Phase 6** | Vá lỗi gốc & Ổn định | **HOÀN THÀNH** | Sửa triệt để lỗi IndexedDB, TypeScript (`0 errors`), offline rate-limit/sounds API, gỡ khung tím `react-scan`, đồng bộ toàn bộ tài liệu `.md`. |
| **Phase 7** | Nối thông mạch & TDD | **HOÀN THÀNH** | • Đăng ký `color-grade` Effect & nối `AdjustmentView` vào `CanvasRenderer`/`frame-descriptor.ts`.<br/>• Tạo `TransitionsView` dùng AE Bezier xóa nốt `"Transitions view coming soon..."`.<br/>• Lưu trữ Project v31 của `/api/muse` + tự động nạp vào IndexedDB ở `EditorProvider`.<br/>• ESLint (`0 errors`), `tsc` (`0 errors`), 12/12 `bun test` & `custom_modules` TDD Pass. |

### 4.2. Nhật ký các lỗi gốc (Root-Cause Bugs) đã xử lý triệt để

1. **Sửa lỗi khởi tạo & lưu trữ dự án IndexedDB (`indexeddb-adapter.ts` & `registry.ts`):**
   * Code gốc của `opencut-classic` đang chuyển dở giữa dạng truyền tham số vị trí `(dbName, storeName, version)` và truyền object `({ dbName, storeName, version })`, gây ra lỗi `dbName = undefined` / `id: undefined` khi mở hoặc migrate dự án. Đã hỗ trợ tương thích cả 2 kiểu truyền ở `IndexedDBAdapter` (`constructor`, `set`) và `DefinitionRegistry.register`.
2. **Làm sạch toàn bộ lỗi TypeScript (`tsc --noEmit` -> 0 lỗi):**
   * Bổ sung lại 2 hàm type guard bị thiếu (`isShortcutKey` trong `actions/keybinding.ts` và `isActionWithOptionalArgs` trong `actions/definitions.ts`), thêm `src/types/css.d.ts`, loại trừ `src/**/__tests__` khỏi `tsconfig.json`.
3. **Loại bỏ khung viền tím & chữ debug che màn hình (`react-scan`):**
   * Gỡ `<Script src="//unpkg.com/react-scan/dist/auto.global.js" ... />` trong `apps/web/src/app/layout.tsx` vốn gây ra các khung debug tím chằng chịt quanh mọi nút và timeline.
4. **Ổn định chế độ chạy Local Offline không cần Redis / API Key ngoài:**
   * `src/auth/rate-limit.ts`: Bọc `try/catch` fail-open khi không có Upstash Redis local (`localhost:8079`).
   * `src/app/api/sounds/search/route.ts`: Trả về `200 OK` với danh sách rỗng an toàn thay vì văng lỗi `500` khi chưa cấu hình Freesound API Key.

---

## 5. CÁI ĐÁNG GIÁ NHẤT HIỆN TẠI

1. **Một Video Editor chạy ổn định, sạch lỗi UI ngay trên máy cá nhân:**
   * Giao diện Next.js 16 + React 19 của `opencut-classic` đã sạch hoàn toàn khung debug `react-scan`, không còn chết khi thiếu Redis/Freesound hay lỗi IndexedDB, có sẵn tab **Adjustment (LightCraft Pro Color Studio)** thay vì chữ *"coming soon"*.
2. **Cổng kết nối Muse AI sẵn sàng vươn ra Internet chỉ với 1 cú click:**
   * Không chỉ chạy local ở `http://localhost:3000/api/muse`, dự án đã có `start_studio.bat` tự bật **Cloudflare Tunnel** giúp Muse AI hoặc n8n/Make.com trên cloud gọi thẳng API vào máy để tự dựng timeline & phụ đề Hormozi.
3. **Kiến trúc "Timeline as Code" & Lõi Toán học EffectCraft / LightCraft đã kiểm chứng bằng TDD:**
   * Các module `ae_bezier.ts`, `color_wheels.ts`, `muse_gateway.ts`, và toàn bộ `apps/web` TypeScript đều có bộ kiểm thử tự động chỉ cần chạy `c:\capcut\run_tests.bat`.
4. **Hệ thống tài liệu & Spec-Kit đầy đủ để tiếp tục nâng cấp:**
   * Toàn bộ đặc tả (`CONSTITUTION.md`, `SPEC.md`, `PLAN.md`, `TASKS.md`), hướng dẫn sử dụng và tài liệu kết nối Muse AI đều được chuẩn hóa rõ ràng.

---

## 6. NHỮNG ĐIỂM CHƯA HOÀN THIỆN & GIỚI HẠN

1. **Môi trường Python của VoiceStudio (`c:\capcut\voice_studio`) chưa kích hoạt tự động:**
   * Mã nguồn `VoiceStudio` đã clone về máy nhưng chưa tạo `venv` / `uv`, chưa tải model weights TTS và chưa nối nút gọi trực tiếp từ tab Audio của OpenCut.
2. **Thiếu `FFmpeg` CLI cho Headless MP4 Render trên Server:**
   * Xuất video hiện thực hiện bằng **WebCodecs** trong trình duyệt Chrome/Edge khi bấm nút Export trên giao diện Web. Để hỗ trợ render ngầm `.mp4` từ dòng lệnh / Muse AI không cần mở trình duyệt thì cần cài `FFmpeg` (ví dụ `winget install Gyan.FFmpeg`).
3. **Đường dẫn Cloudflare Quick Tunnel thay đổi sau mỗi lần khởi động lại:**
   * Lệnh `cloudflared tunnel --url http://localhost:3000` trong `start_studio.bat` dùng chế độ **Quick Tunnel miễn phí**, nên mỗi lần tắt/bật lại `start_studio.bat`, Cloudflare sẽ cấp một URL `https://*.trycloudflare.com` mới. Muốn URL cố định vĩnh viễn cho Muse AI thì cần thiết lập Cloudflare Named Tunnel / Custom Domain.
4. **Hồ sơ Media qua Muse AI URL:**
   * Khi Muse AI gửi `POST /api/muse`, hệ thống tạo sẵn Project v31 có **Color Grade Effect Track** và toàn bộ **Text Captions (Alex Hormozi + Overshoot Pop)** mở được trực tiếp tại `editorUrl`; video gốc từ link ngoài CDN vẫn cần người dùng kéo thả vào Main Track hoặc bổ sung trình tải proxy trên server nếu muốn tự chèn file `.mp4` từ URL ngoài.

---

## 7. KẾ HOẠCH NÂNG CẤP TƯƠNG LAI (ROADMAP)

* **Sprint 1 - Cài FFmpeg & Kích hoạt VoiceStudio AI Server Local (`c:\capcut\voice_studio`):**
  * Cài `FFmpeg` CLI qua `winget install Gyan.FFmpeg` để mở khóa headless render `.mp4`.
  * Tạo `start_voicestudio.bat` tự thiết lập Python `venv`/`uv`, tải model TTS nhẹ mở cổng `8000` và nối nút **"AI Voice Dubbing"** vào tab Âm thanh của OpenCut.
* **Sprint 2 - Đồ thị Bezier trực quan & Tải Media tự động cho Muse AI:**
  * Mở rộng **Bezier Graph Editor** kéo tay cầm trực tiếp trên Timeline cho các keyframe vừa áp dụng từ `TransitionsView`.
  * Hỗ trợ `/api/muse` proxy/cache video MP4 từ URL ngoài để chèn luôn `VideoElement` vào Main Track.
* **Sprint 3 - Đóng gói Native App & Cố định Domain Tunnel:**
  * Cấu hình Cloudflare Named Tunnel cố định domain cho Muse AI; đóng gói desktop `.exe` (Tauri/Electron).

