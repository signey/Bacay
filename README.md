# Ba Cây

Game 3 cây online cho nhóm bạn: mỗi người một máy, có nhà cái. Chạy trên GitHub Pages và dùng Firebase Realtime Database gói Spark (miễn phí), chung project `tlmb-a1a4a` với Tiến Lên.

## File

| File | Việc |
|---|---|
| `index.html` | Toàn bộ giao diện + kết nối Firebase + chế độ mô phỏng |
| `engine.mjs` | Luật chơi và máy trạng thái phòng (không phụ thuộc trình duyệt) |
| `room-core.mjs` | Transaction, nén dữ liệu, online/offline (cùng cách làm với Tiến Lên) |
| `firebase-config.js` | Cấu hình web app Firebase (giống Tiến Lên) |
| `test/engine.test.mjs` | Test luật: `node test/engine.test.mjs` |
| `test/shots.py` | Chụp màn hình cả luồng chơi bằng Playwright (khung 390×844) |
| `test/chat.py` | Kiểm tra chat: bong bóng, tin dài, chưa đọc, khung chat không mất chữ đang gõ |
| `test/smooth.py` | Đo độ mượt: bấm nút / người khác thao tác không được thay khối lớn hay chạy lại hiệu ứng |

## Đưa lên

1. Tạo repo `signey/bacay`, đẩy toàn bộ thư mục này lên nhánh `main`.
2. Settings → Pages → Deploy from branch → `main` / `(root)`.
3. Firebase Console → Realtime Database → Rules: xoá hết nội dung cũ, dán toàn bộ `firebase-rules.json` rồi bấm **Publish**.
   File này đã gồm Rules của Tiến Lên (`rooms`, `presence`, `chats`, giữ nguyên) và thêm nhánh `bacay` cho 3 cây (`rooms`, `presence`, `chats`).
   Quên bước này thì ván vẫn chơi được, nhưng gửi chat sẽ báo "Chat chưa được bật trong Firebase Rules".

4. Authentication → Settings → Authorized domains: `signey.github.io` đã có từ Tiến Lên, không cần thêm.

## Dùng

- Mở `https://signey.github.io/bacay/` → nhập tên → Sẵn sàng.
- Phòng khác: `?room=ten-phong`. Thử nhiều người trên một máy: mỗi tab thêm `?p=1`, `?p=2`…
- Chơi thử không cần mạng: `?sim` (người khác là máy tự chơi; thanh trên cùng để đổi góc nhìn, thêm người).

## Chat

Giống Tiến Lên: nút chat trên thanh đầu (có số tin chưa đọc), 6 câu nói nhanh, gõ tin tối đa 120 ký tự, bong bóng hiện trên ô người gửi
khoảng 3 giây, tin chỉ có một emoji thì hiện to. Trong khung chat có dòng trạng thái ván: tới lúc mình phải cược / lật bài / chốt mức
thì sáng đỏ kèm nút "Về bàn". Lưu ở `bacay/chats/{phòng}`, tải 50 tin gần nhất khi vào phòng. Đổi câu nói nhanh: sửa `PHRASES` trong `index.html`.

## Luật (chế độ có cái)

- Bộ 36 lá A–9, A = 1. Điểm = hàng đơn vị của tổng, 0 tính là 10.
- Sáp x4 > Liêng x3 (A23…789, không vòng) > 10 đỏ x2 (10 điểm có lá Rô/Cơ) > thường x1. Bài đặc biệt luôn thắng bài điểm.
- Cùng loại: so điểm, rồi so lá chất cao nhất (Rô > Cơ > Tép > Bích, cùng chất thì số lớn hơn). Không có hoà.
- Hệ số tính cả hai chiều theo bài người thắng.
- Cái chốt mức cược tối thiểu/tối đa đầu mỗi đợt (30 giây, quá giờ giữ mức cũ).
- Mỗi ván 15 giây chuẩn bị: đặt cược (chưa chọn = mức tối thiểu) và gạ kèo riêng (chỉ so điểm thuần, hoà điểm so chất).
- Chia úp cả làng; tự lật từng lá hoặc lật hết; kéo lá lên chiếu cho cả làng xem; hết 10 giây hạ cả làng.
- Ai được 10 đỏ thì ván sau cướp cái (nhiều người → bài cao hơn); cái tự được 10 đỏ thì giữ cái.
- Ván đầu mỗi phiên bốc ngẫu nhiên cái. Cái rời bàn → bốc người khác. Còn dưới 2 người → về phòng chờ, giữ bảng tiền.

## Mỗi lần sửa

Tăng `APP_V` trong `engine.mjs` và chuỗi `?v=` trong `index.html` + `room-core.mjs` cùng một giá trị. Máy chạy bản cũ sẽ không ghi được vào phòng và tự tải lại.
