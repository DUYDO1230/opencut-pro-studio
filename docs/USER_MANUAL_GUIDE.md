# 📖 HƯỚNG DẪN SỬ DỤNG OPENCUT PRO STUDIO & AI AUTOMATION
*Cẩm nang vận hành chi tiết từ A - Z cho người dùng sáng tạo nội dung & nhà phát triển*

---

## MỤC LỤC
1. [Khởi Động Nhanh & Truy Cập Giao Diện](#1-khởi-động-nhanh--truy-cập-giao-diện)
2. [Bản Đồ Giao Diện Người Dùng (UI Layout)](#2-bản-đồ-giao-diện-người-dùng-ui-layout)
3. [Hướng Dẫn Dựng Video Cơ Bản (Chuẩn Thao Tác CapCut)](#3-hướng-dẫn-dựng-video-cơ-bản-chuẩn-thao-tác-capcut)
4. [Hướng Dẫn Sử Dụng Luồng Tự Động Hóa (AI Video Automation)](#4-hướng-dẫn-sử-dụng-luồng-tự-động-hóa-ai-video-automation)
5. [Hướng Dẫn Dùng Các Tính Năng Cao Cấp (Bezier AE & Color Grading)](#5-hướng-dẫn-dùng-các-tính-năng-cao-cấp)
6. [Bảng Phím Tắt Tiện Lợi](#6-bảng-phím-tắt-tiện-lợi)
7. [Xử Lý Sự Cố Thường Gặp (Troubleshooting)](#7-xử-lý-sự-cố-thường-gặp)

---

## 1. KHỞI ĐỘNG NHANH & TRUY CẬP GIAO DIỆN

### 1.1. Khởi động bằng 1 cú click (Khuyên dùng sau khi tắt/mở lại máy)
Chỉ cần nhấp đúp chuột vào file:
👉 **[start_studio.bat](file:///c:/capcut/start_studio.bat)** (`c:\capcut\start_studio.bat`)

File này sẽ tự động làm cả 2 việc cùng lúc:
1. Bật cửa sổ thu nhỏ **Cloudflare Public Tunnel** mở cổng kết nối Internet cho Muse AI (`cloudflared tunnel --url http://localhost:3000`).
2. Khởi chạy **OpenCut Pro Web Studio** tại `http://localhost:3000/projects`.

*(Lưu ý: Mỗi lần chạy lại `start_studio.bat`, hãy bấm mở cửa sổ thu nhỏ tên **"Cloudflare Public Tunnel for Muse AI"** ở thanh taskbar để lấy đường link `https://*.trycloudflare.com` mới nhất nếu muốn dán cho Muse AI).*

### 1.2. Truy cập giao diện dựng video
Mở trình duyệt (ưu tiên **Google Chrome** hoặc **Microsoft Edge** để có hiệu năng xử lý WebCodecs tốt nhất) và truy cập:
👉 **[http://localhost:3000/projects](http://localhost:3000/projects)**

### 1.3. Chạy kiểm tra sức khỏe toàn bộ hệ thống (Test Suite)
Nếu vừa update code và muốn kiểm tra mọi thứ chạy sạch sẽ (TypeScript, Bezier Math, Color LUTs, Muse AI Bridge), nhấp đúp hoặc chạy:
👉 **[run_tests.bat](file:///c:/capcut/run_tests.bat)** (`c:\capcut\run_tests.bat`)

---

## 2. BẢN ĐỒ GIAO DIỆN NGƯỜI DÙNG (UI LAYOUT)

Khi bấm vào một dự án, màn hình làm việc được chia làm 4 khu vực chính giống hệt CapCut Desktop:

```
+-------------------------------------------------------------------------+
| [Logo OpenCut] [Tên Dự Án]              [Tỉ lệ: 16:9 / 9:16] [NÚT EXPORT] |
+------------------+------------------------------------+------------------+
|                  |                                    |                  |
|  BẢNG TÀI NGUYÊN |         MÀN HÌNH PREVIEW           | BẢNG THUỘC TÍNH  |
|     (ASSETS)     |             (CANVAS)               |   (PROPERTIES)   |
|                  |                                    |                  |
| • Media (Upload) |  Xem trước video thời gian thực    | Chỉnh chi tiết:  |
| • Text (Tiêu đề) |  Có các nút: Play, Pause, Tua,     | • Vị trí (X, Y)  |
| • Stickers       |  Phóng to/thu nhỏ khung hình       | • Phóng to Scale |
| • Effects/Bộ lọc |                                    | • Góc xoay Rotate|
| • Âm thanh       |                                    | • Độ mờ Opacity  |
|                  |                                    | • Tốc độ Speed   |
|                  |                                    | • Âm lượng Volume|
+------------------+------------------------------------+------------------+
| DÒNG THỜI GIAN ĐA TẦNG (MULTI-TRACK TIMELINE)                           |
| [Dao Lam Cắt] [Xóa] [Undo] [Redo] [Bắt Dính Snapping] [Thanh Zoom Time]  |
| ─────────────────────────────────────────────────────────────────────── |
| Track 3: [Phụ đề / Text Caption]                                        |
| Track 2: [Video đè / B-Roll / Ảnh Logo]                                 |
| Track 1: [Video chính / Main Footage]                                   |
| Track 0: [Âm thanh / Nhạc nền BGM / Hiệu ứng tiếng]                    |
+-------------------------------------------------------------------------+
```

---

## 3. HƯỚNG DẪN DỰNG VIDEO CƠ BẢN (CHUẨN THAO TÁC CAPCUT)

### Bước 1: Tạo dự án mới
1. Truy cập [http://localhost:3000/projects](http://localhost:3000/projects).
2. Nhấn nút **"New project"** ở góc trên bên phải.
3. Giao diện editor sẽ lập tức mở ra.

### Bước 2: Nạp video, âm thanh, hình ảnh vào dự án
1. Nhìn sang cột **Assets** bên trái, chọn tab **Media**.
2. Kéo thả trực tiếp file video (`.mp4`, `.mov`, `.webm`), ảnh (`.png`, `.jpg`), hoặc nhạc (`.mp3`, `.wav`) từ máy tính vào ô upload.
3. Kéo file từ danh sách Media xuống đặt vào các Track trên **Timeline** bên dưới.

### Bước 3: Cắt, ghép và xóa đoạn thừa
* **Di chuyển đầu đọc (Playhead):** Bấm chuột vào thước đo thời gian trên Timeline để đưa vạch đỏ đến đoạn muốn cắt.
* **Cắt làm đôi (Split):** Bấm vào biểu tượng **Dao lam** hoặc nhấn phím tắt **`Ctrl + B`** (hoặc `Cmd + B` trên Mac). Clip sẽ được chia làm hai nửa độc lập.
* **Xóa đoạn thừa:** Nhấp chọn đoạn video hỏng và nhấn phím **`Delete`** (hoặc `Backspace`).
* **Kéo dãn độ dài (Trim):** Di chuột vào mép đầu hoặc mép cuối của clip, con trỏ chuột sẽ đổi thành mũi tên 2 chiều, giữ chuột trái và kéo để thu ngắn hoặc kéo dài clip.

### Bước 4: Chèn chữ tiêu đề & Phụ đề
1. Chọn tab **Text** ở cột bên trái.
2. Bấm chọn mẫu chữ mong muốn, nó sẽ tự động rơi vào một Track Text nằm phía trên video.
3. Nhấp đúp vào chữ trên màn hình Preview để gõ nội dung tiếng Việt có dấu thoải mái.
4. Ở bảng **Properties** bên phải, bạn có thể chỉnh font chữ, cỡ chữ, màu sắc, viền đen (stroke) và bóng đổ (shadow).

### Bước 5: Chỉnh sửa chuyển động & Biến hình
1. Nhấp chọn clip cần chỉnh trên Timeline.
2. Nhìn sang bảng **Properties** bên phải:
   * **Scale:** Kéo thanh trượt để phóng to khung hình (ví dụ zoom vào mặt người nói).
   * **Position:** Đổi tọa độ X, Y để di chuyển đối tượng sang trái/phải/lên/xuống.
   * **Speed:** Tăng lên 1.5x, 2.0x để tua nhanh clip, hoặc giảm xuống 0.5x để làm slow-motion.
   * **Volume:** Kéo thanh âm lượng lên/xuống để cân bằng tiếng nói và nhạc nền.

### Bước 6: Chọn tỉ lệ khung hình & Xuất video (Export)
1. Ở thanh tiêu đề trên cùng, bấm vào nút tỉ lệ:
   * Chọn **16:9**: Dành cho video ngang YouTube, Facebook.
   * Chọn **9:16**: Dành cho video dọc TikTok, YouTube Shorts, Reels.
2. Bấm nút **"Export"** ở góc trên cùng bên phải.
3. Chọn độ phân giải (1080p hoặc 4K) và bấm xác nhận để tải video thành phẩm về máy.

---

## 4. HƯỚNG DẪN SỬ DỤNG LUỒNG TỰ ĐỘNG HÓA (AI VIDEO AUTOMATION)

Nếu bạn không muốn tự tay kéo thả từng clip mà muốn **máy tính tự động dựng video từ kịch bản**, hãy làm như sau:

### 4.1. Cấu hình kịch bản video
Mở file `c:\capcut\custom_modules\automation_pipeline\demo_auto_edit.ts`. Bạn sẽ thấy cấu trúc kịch bản bằng tiếng Việt hoặc tiếng Anh:

```typescript
const storyInput: AutomationStoryInput = {
  title: "Video TikTok Tự Động 2026",
  resolution: { width: 1080, height: 1920 }, // 9:16 Dọc
  fps: 30,
  colorGradePreset: "CinematicWarm", // Màu ấm điện ảnh
  bgMusicUrl: "https://example.com/assets/chill-beat.mp3",
  bgMusicVolume: 0.12, // Tự động giảm nhỏ nhạc nền
  scenes: [
    {
      text: "ĐÂY LÀ ĐOẠN MỞ ĐẦU THU HÚT NGƯỜI XEM",
      mediaUrl: "https://link-video-1.mp4",
      durationSeconds: 3.5,
      zoomMotion: "zoom_in", // Hiệu ứng zoom Bezier mượt mà
    },
    {
      text: "NỘI DUNG CHÍNH CỰC KỲ HẤP DẪN",
      mediaUrl: "https://link-video-2.mp4",
      durationSeconds: 4.0,
      zoomMotion: "zoom_out",
    },
  ],
};
```

### 4.2. Chạy lệnh sinh dự án tự động
Mở PowerShell và gõ lệnh:
```powershell
node --experimental-strip-types c:\capcut\custom_modules\automation_pipeline\demo_auto_edit.ts
```
Chỉ sau 1 giây, hệ thống sẽ tự động xuất ra file dự án:
👉 `c:\capcut\custom_modules\automation_pipeline\generated_project.json`

File JSON này chứa đầy đủ thông số: Vị trí từng giây cắt, hiệu ứng Ken Burns zoom mượt, phụ đề chữ vàng tự căn giữa và nhạc nền tự giảm nhỏ âm lượng khi có tiếng nói.

---

## 5. HƯỚNG DẪN DÙNG CÁC TÍNH NĂNG CAO CẤP

### 5.1. Chuyển cảnh mượt chuẩn After Effects (Tab Transitions)
* Chọn clip video/ảnh/text trên Timeline (hoặc đặt vạch đỏ ngay trên clip) -> vào cột **Assets** bên trái -> chọn tab **Transitions**.
* Chỉnh thời lượng chuyển cảnh (**Transition Duration**: `0.2s` – `2.0s`) và bấm vào một mẫu (`Fade In (EasyEase)`, `Fade Out (EasyEase)`, `Cross Dissolve (In + Out)`, `Zoom Punch (FastStart)`, `Overshoot Pop (Elastic)`, `Slide In Left (Smooth)`).
* Keyframe Bezier (`pro_keyframe_ease` / `src/transitions/presets.ts`) sẽ tự động gắn thẳng vào clip và chạy mượt ở Preview lẫn khi Export.

### 5.2. Chỉnh màu điện ảnh & 3D LUT (Tab Adjustment — LightCraft Pro Color Studio)
* **Trên giao diện Web Studio:** Vào cột **Assets** bên trái -> chọn tab **Adjustment**. Chọn một clip (hoặc giữ nguyên để áp cho toàn bộ clip trên Main Track), bấm preset 3D LUT (`Cinematic Warm`, `Teal & Orange`, `Vintage 35mm`, `Moody Drama`, `Cyber Neon`) hoặc kéo thanh trượt **Temperature (Kelvin)**, **Exposure**, **Contrast**, **Saturation** — màu sắc được áp qua effect `color-grade` trực tiếp lên Canvas Preview và giữ nguyên khi Export. Có nút **Reset** ở góc phải để trả về màu gốc.
* **Ở tầng Core Script (`c:\capcut\custom_modules\pro_color_grade\color_wheels.ts`):**
  * **Lift (Shadows):** Tăng/giảm độ sáng của vùng tối sâu (vùng đen).
  * **Gamma (Midtones):** Tinh chỉnh vùng da người và độ tương phản trung gian.
  * **Gain (Highlights):** Đẩy độ sáng của vùng trời, ánh sáng đèn mà không làm cháy da mặt.
  * **3D LUT:** Hỗ trợ nạp và nội suy file `.cube` tiêu chuẩn điện ảnh.

### 5.3. Kết nối Muse AI (Điều khiển dựng video tự động)
Xem chi tiết API, JSON Tool Calling Schema, System Prompt đạo diễn và hướng dẫn dùng Public Tunnel trong 2 tài liệu chuyên biệt:
* [MUSE_AI_INTEGRATION_GUIDE.md](file:///c:/capcut/docs/MUSE_AI_INTEGRATION_GUIDE.md)
* [MUSE_AI_TRAINING_AND_CONNECTION_GUIDE.md](file:///c:/capcut/docs/MUSE_AI_TRAINING_AND_CONNECTION_GUIDE.md)

---

## 6. BẢNG PHÍM TẮT TIỆN LỢI

| Phím Tắt | Chức Năng |
| :--- | :--- |
| **Spacebar (Phím cách)** | Phát (Play) / Dừng (Pause) video |
| **Ctrl + B** (hoặc `Cmd + B`) | Cắt đôi clip tại vị trí vạch đỏ (Split) |
| **Delete / Backspace** | Xóa clip đang được chọn |
| **Ctrl + Z** | Hoàn tác hành động vừa làm (Undo) |
| **Ctrl + Shift + Z** | Làm lại hành động vừa hoàn tác (Redo) |
| **Cuộn chuột (Scroll)** | Di chuyển dòng thời gian qua lại |
| **Alt + Cuộn chuột** | Phóng to / Thu nhỏ mức hiển thị Timeline (Zoom in/out) |

---

## 7. XỬ LÝ SỰ CỐ THƯỜNG GẶP (TROUBLESHOOTING)

* **Hỏi: Mở `http://localhost:3000` mà trang báo "Không thể kết nối" (Connection Refused)?**
  * *Trả lời:* Máy chủ chưa chạy hoặc vừa tắt sau khi update phần mềm. Chỉ cần nhấp đúp **[start_studio.bat](file:///c:/capcut/start_studio.bat)** để khởi động lại cả Web Editor và Cloudflare Tunnel (hoặc chạy `cd c:\capcut\opencut-classic; bun run dev:web` trong PowerShell).
* **Hỏi: Kéo video độ phân giải cao 4K vào xem trước có bị giật không?**
  * *Trả lời:* Trình duyệt sẽ tự động kích hoạt bộ tăng tốc phần cứng (Hardware Acceleration) của card màn hình (NVIDIA/AMD/Intel). Hãy đảm bảo bạn đã bật "Use graphics acceleration when available" trong phần cài đặt của trình duyệt Chrome/Edge.
* **Hỏi: Tôi muốn đổi tỉ lệ video từ ngang sang dọc cho TikTok thì làm ở đâu?**
  * *Trả lời:* Ở thanh công cụ trên đỉnh giao diện, bấm vào ô chọn tỉ lệ khung hình và chọn **9:16**. Khung canvas sẽ tự động chuyển sang dạng khung dọc điện thoại.

