# Xì Dách Sinh Tử 🍻🔫

Web game multiplayer **Xì Dách Việt Nam truyền thống** kết hợp hình phạt **cò quay Nga hoạt hình** (hư cấu, vui nhộn, không máu me, không tiền/cược hay vật phẩm quy đổi).

## Tính năng chính
- **Phòng chơi realtime 2–10 người**: tạo phòng, vào bằng mã 6 ký tự hoặc link mời (`/?room=CODE`), chủ phòng bấm bắt đầu.
- **Server quyết định toàn bộ (chống gian lận)**: xáo bài, chia bài, lượt, so bài, vị trí đạn và bộ đếm thời gian đều chạy trên server; client **không bao giờ** nhận bài úp của đối thủ, bộ bài còn lại hay vị trí viên đạn.
- **10 linh vật chibi nguyên bản**: Mèo Mướp, Cún Vàng, Vịt Bầu, Gấu Mập, Thỏ Bông, Heo Ú, Cáo Đỏ, Ếch Xanh, Gà Con, Cánh Cụt.
- **Trải nghiệm bàn nhậu Việt Nam ban đêm**: đèn lồng Hội An, bàn tròn nỉ xanh viền gỗ, lá bài 3D chạm lật ("nặn bài", ẩn điểm chống spoil đến khi lật đủ), banner báo **"ĐẾN LƯỢT BẠN!"**, sân khấu cò quay hoạt hình (**TÁCH!** / **BÙM!**), âm thanh Web Audio tự tổng hợp, biểu cảm & chat nhanh, lịch sử từng ván.
- **Kết nối lại trong 60 giây**: F5 tải lại trang tự khôi phục phiên chơi.

## Kiến trúc monorepo
- `shared/` (`@xidach/shared`): hằng số, kiểu dữ liệu, protocol Socket.IO, luật tính/so điểm, máy trạng thái ván đấu, sanitize dữ liệu, unit test.
- `server/` (`@xidach/server`): Node.js + Express + Socket.IO quản lý phòng, timer 30s/15s/5s/60s, và phục vụ luôn giao diện `client/dist` ở chế độ production (chỉ cần **1 link duy nhất**).
- `client/` (`@xidach/client`): React + Vite + TypeScript.

---

## 1. Chạy tại máy (Local)

Yêu cầu: **Node.js >= 20**.

### Cài đặt thư viện
```powershell
npm install
```

### Cách A — Chế độ phát triển (tự reload code)
Mở **2 terminal** tại thư mục gốc:

Terminal 1 (Server `:3001`):
```powershell
npm run dev:server
```

Terminal 2 (Client `:5173`, tự proxy Socket.IO sang `:3001`):
```powershell
npm run dev:client
```

Mở `http://localhost:5173` trên **2–10 tab trình duyệt** để thử trọn trận (mỗi tab lưu session riêng nên không bị đè phiên).

### Cách B — Chế độ Production (gộp 1 link duy nhất)
```powershell
npm run build
npm start
```
Mở `http://localhost:3001` — cả giao diện lẫn Socket.IO đều chạy chung trên 1 cổng!

### Kiểm tra chất lượng & Test
```powershell
npm run typecheck
npm run build
npm test
```

---

## 2. Deploy miễn phí lên Render.com (khuyên dùng)

Dự án đã có sẵn file [`render.yaml`](./render.yaml) để deploy **1 link HTTPS duy nhất** miễn phí (không cần thẻ tín dụng, hỗ trợ đầy đủ Socket.IO/WebSocket).

### Bước 1: Đẩy code lên GitHub
Tạo một repo mới trên [github.com](https://github.com) (public hoặc private đều được), sau đó chạy trong thư mục dự án:
```powershell
git init
git add .
git commit -m "Xi Dach Sinh Tu v1.0"
git branch -M main
git remote add origin https://github.com/<tai-khoan>/<ten-repo>.git
git push -u origin main
```

### Bước 2: Deploy trên Render.com
1. Đăng nhập [render.com](https://render.com) bằng tài khoản GitHub.
2. **Cách nhanh (Blueprint):** bấm **New + → Blueprint** → chọn repo của bạn → Render tự đọc `render.yaml` → bấm **Apply**.
3. *(Hoặc tạo tay Web Service)*: bấm **New + → Web Service** → chọn repo → điền:
   - **Runtime:** `Node`
   - **Build Command:** `npm install --include=dev && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
   - **Instance Type:** `Free`
   - Biến môi trường: `NODE_ENV=production`
   - Bấm **Create Web Service**.
4. Đợi khoảng 2–3 phút là bạn nhận được link HTTPS dạng `https://xi-dach-sinh-tu.onrender.com`. Tạo phòng và gửi link mời cho bạn bè vào chơi trên cả điện thoại lẫn máy tính!

> **Lưu ý gói Free của Render:** Sau 15 phút không có người truy cập, Render sẽ tạm cho server ngủ. Lần mở đầu tiên sau đó sẽ mất khoảng 30–50 giây để khởi động lại. Trong lúc đang chơi thì kết nối realtime bình thường. Do phòng chơi lưu trong RAM nên nếu server restart/ngủ thì các phòng cũ sẽ được tạo mới lại.

---

## 3. Deploy thay thế lên Railway

Dự án đã có sẵn [`railway.json`](./railway.json):
1. Đăng nhập [railway.app](https://railway.app) bằng GitHub.
2. Chọn **New Project → Deploy from GitHub repo** → chọn repo của bạn.
3. Railway tự đọc `railway.json` (`buildCommand`, `startCommand`, `healthcheckPath: /health`).
4. Vào **Settings → Networking → Generate Domain** để lấy link công khai.

---

## 4. Chơi tạm qua Internet không cần deploy (Cloudflare Quick Tunnel)

Nếu muốn rủ bạn chơi liền vài tiếng từ chính máy tính của bạn:
```powershell
npm run build
npm start
```
Mở thêm 1 terminal khác (cài `cloudflared` trước):
```powershell
cloudflared tunnel --url http://localhost:3001
```
Copy link `https://...trycloudflare.com` gửi cho bạn bè. Tắt máy hoặc tắt terminal thì link sẽ ngưng.

---

## Biến môi trường (tuỳ chọn)
- `PORT`: cổng server (mặc định `3001`, Render/Railway tự cấp).
- `CLIENT_ORIGIN`: cấu hình CORS nếu tách frontend ra domain khác (mặc định `*`; khi dùng 1 link gộp thì không cần chỉnh).
- `VITE_SERVER_URL`: URL backend khi build frontend riêng (mặc định tự kết nối về chính domain đang mở).
