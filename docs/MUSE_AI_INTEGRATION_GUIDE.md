# 🤖 CỔNG KẾT NỐI MUSE AI (https://muse.ai/) & OPENCUT PRO STUDIO

Tài liệu hướng dẫn kết nối để Muse AI (hoặc bất kỳ AI Agent nào) có thể trực tiếp điều khiển OpenCut để dựng video, tự động cắt ghép, thêm phụ đề và xuất bản video.

---

## 1. CƠ CHẾ HOẠT ĐỘNG GIỮA 2 BÊN

```mermaid
sequenceDiagram
    autonumber
    participant Muse as Muse AI (https://muse.ai/)
    participant Bridge as OpenCut Muse Gateway (/api/muse)
    participant Editor as OpenCut Pro Web Studio (localhost:3000)

    Muse->>Bridge: POST /api/muse (Video URL, Speech Timestamps, Highlights)
    Note over Bridge: Phân tích cảnh quan trọng, cắt bỏ đoạn im lặng, chèn phụ đề vàng Alex Hormozi
    Bridge->>Editor: Tạo cấu trúc Timeline JSON (Video, B-Roll, Captions, Ken Burns Zoom)
    Bridge-->>Muse: Phản hồi 200 OK + Editor URL (http://localhost:3000/editor/{project_id})
    Note over Editor: Người dùng hoặc AI mở link xem ngay video đã dựng sẵn 100%!
```

---

## 2. THÔNG TIN CỔNG KẾT NỐI (API SPECIFICATION)

* **Trạng thái:** Đã tích hợp sẵn route Next.js tại `apps/web/src/app/api/muse/route.ts` và khởi động cùng Cloudflare Tunnel qua `c:\capcut\start_studio.bat`.
* **Địa chỉ kiểm tra (Health check Local):**
  * `GET http://localhost:3000/api/muse`
* **Địa chỉ nhận lệnh điều khiển Local:**
  * `POST http://localhost:3000/api/muse`
* **Địa chỉ Public HTTPS cho Muse AI từ Internet:**
  * Dùng link `https://<random-subdomain>.trycloudflare.com/api/muse` hiển thị trong cửa sổ **Cloudflare Public Tunnel** khi bật `start_studio.bat` (ví dụ phiên hiện tại: `https://defence-secondary-exclusive-donald.trycloudflare.com/api/muse`).
* **Header:** `Content-Type: application/json`

---

## 3. CÁC HÀNH ĐỘNG HỖ TRỢ (ACTIONS)

| Action | Mô tả |
| :--- | :--- |
| `create_auto_edit` | Nhận video gốc và timestamps giọng nói, tự động cắt thành các đoạn highlight, căn chỉnh theo tỉ lệ 9:16 Shorts hoặc 16:9, thêm phụ đề và hiệu ứng zoom mượt. |
| `add_captions` | Tự động sinh phụ đề karaoke chữ vàng nổi bật phong cách Alex Hormozi từ transcript của Muse AI. |
| `cut_silence` | Loại bỏ các khoảng lặng trong video dựa trên mốc thời gian của Muse AI. |
| `apply_color_grade` | Áp dụng preset màu điện ảnh (CinematicWarm, TealAndOrange). |
| `produce_editorial_launch` | **(v4.1.0-editorial — Khuyến nghị)** Dựng trọn bộ video giới thiệu website / thương hiệu 3 tầng kết hợp: HyperFrames Full-Bleed Cinema Opening & 3D macOS Browser + Remotion 4 Spring Bento Grid & Interactive CTA/End Card + FFmpeg Split-Screen & 5 chuyển cảnh WebGL GLSL + VoiceStudio + BGM Ducking. |

---

## 4. VÍ DỤ GỌI API ĐIỀU KHIỂN

### 4.1. Gọi bằng cURL / Webhook:
```bash
curl -X POST http://localhost:3000/api/muse \
  -H "Content-Type: application/json" \
  -d '{
    "action": "create_auto_edit",
    "payload": {
      "targetRatio": "9:16",
      "colorPreset": "CinematicWarm",
      "video": {
        "videoId": "muse_001",
        "title": "Hố sụt tại Trà Leng",
        "videoUrl": "https://example.com/tralang.mp4",
        "duration": 60,
        "transcript": [
          { "text": "Hố sụt sâu khoảng 3m sau trường học", "start": 0, "end": 4 },
          { "text": "Chính quyền địa phương đang khẩn trương xử lý", "start": 10, "end": 15 }
        ]
      }
    }
  }'
```

### 4.2. Gọi bằng Python Script:
```python
import requests

payload = {
    "action": "create_auto_edit",
    "payload": {
        "targetRatio": "9:16",
        "video": {
            "videoId": "muse_123",
            "title": "Tin Tức Nóng Trong Ngày",
            "videoUrl": "https://cdn.muse.ai/raw_news.mp4",
            "duration": 90,
            "transcript": [
                {"text": "Đoạn mở đầu cực sốc", "start": 1.5, "end": 4.5},
                {"text": "Chi tiết diễn biến sự việc", "start": 12.0, "end": 18.0}
            ]
        }
    }
}

res = requests.post("http://localhost:3000/api/muse", json=payload)
data = res.json()

print("Dự án đã được tạo thành công!")
print("Mở ngay tại trình duyệt:", data["editorUrl"])
print(f"Tổng thời lượng: {data['timelineSummary']['totalDuration']}s")
```

---

## 5. KẾT QUẢ TRẢ VỀ TỪ CỔNG KẾT NỐI

Khi Muse AI gửi lệnh qua cổng kết nối, hệ thống sẽ trả về:
```json
{
  "success": true,
  "actionExecuted": "create_auto_edit",
  "projectId": "muse_1794648002870_1f1cn",
  "editorUrl": "http://localhost:3000/editor/muse_1794648002870_1f1cn",
  "timelineSummary": {
    "totalDuration": 9,
    "cutsCount": 2,
    "captionsCount": 2,
    "resolution": { "width": 1080, "height": 1920 }
  }
}
```

Người dùng (hoặc con bot Muse AI) chỉ cần click vào link `editorUrl` là toàn bộ video đã được cắt gọt chuẩn xác, phụ đề căn giữa và hiệu ứng zoom Ken Burns đã nằm ngay ngắn trên Timeline sẵn sàng để xem thử hoặc bấm xuất video!

