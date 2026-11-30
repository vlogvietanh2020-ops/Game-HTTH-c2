# 2. Đưa lên GitHub và triển khai trên Render

Quy trình dưới đây **chưa được chạy thử trên tài khoản thật**; tên nút trên GitHub/Render có thể thay đổi.

## A. GitHub
1. Giải nén tệp ZIP (GitHub không tự giải nén).
2. Đăng nhập github.com → **New repository** → đặt tên, chọn **Private** → **Create repository**.
3. Chọn liên kết **uploading an existing file** (hoặc **Add file → Upload files**).
4. Mở thư mục vừa giải nén (thấy ngay `package.json`), chọn **toàn bộ nội dung bên trong** và kéo vào trình duyệt.
5. **Commit changes**.
6. Kiểm tra `render.yaml`, `package.json`, `server.js` và các thư mục `src`, `public`, `db`, `data` nằm ở gốc repository.
   Nếu thiếu tệp ẩn `.gitignore`, `.env.example` thì website vẫn chạy.

Cách dùng Git:
```
cd THU_MUC_DA_GIAI_NEN
git init
git add .
git commit -m "Periodic Table Adventure"
git branch -M main
git remote add origin https://github.com/TEN_TAI_KHOAN/periodic-table-adventure.git
git push -u origin main
```
**Không** đưa tệp `.env`, tệp sao lưu hoặc mật khẩu lên GitHub.

## B. Đọc trước: giới hạn gói miễn phí
Theo https://render.com/docs/free (tra cứu 30/11/2026; hãy mở lại để xem bản hiện hành):
- PostgreSQL miễn phí: **hết hạn sau 30 ngày**, có 14 ngày để nâng cấp, sau đó **bị xóa cùng dữ liệu**; dung lượng 1 GB; **không có sao lưu**; mỗi workspace chỉ một CSDL miễn phí đang hoạt động.
- Web miễn phí: ngủ sau 15 phút không có truy cập, mở lại mất khoảng 1 phút; có thể bị khởi động lại; 750 giờ chạy mỗi tháng cho cả workspace.
- Băng thông và phút build có hạn mức; vượt mức khi chưa thêm phương thức thanh toán có thể bị tạm dừng đến hết tháng.

Dùng lâu dài: chọn gói CSDL trả phí (xem giá trên Render), hoặc sao lưu thường xuyên và chuyển CSDL trước hạn (mục E).

## C. Triển khai bằng Blueprint (khuyên dùng)
1. Đăng nhập render.com, kết nối tài khoản GitHub.
2. **New → Blueprint** → chọn repository.
3. Render đọc `render.yaml`: web `periodic-table-adventure` và CSDL `pta-db`, khu vực Singapore.
4. Nhập `ADMIN_PASSWORD` (ít nhất 8 ký tự, khó đoán). `DATABASE_URL` và `SESSION_SECRET` được tạo tự động.
5. Xác nhận tạo, chờ trạng thái **Live**.
6. Kiểm tra: `https://TEN-DICH-VU.onrender.com/healthz` hiện `{"ok":true}`; mở thêm `/teacher` để đăng nhập.
7. Ghi lại ngày tạo CSDL và đặt lịch nhắc trước hạn ít nhất 5 ngày.

## D. Triển khai thủ công (khi không dùng Blueprint)
1. **New → Postgres**: đặt tên, khu vực Singapore. Sao chép **Internal Database URL**.
2. **New → Web Service** → chọn repository. Runtime **Node**, cùng khu vực.
3. Build Command `npm install`; Start Command `npm start`; Health Check Path `/healthz`.
4. Environment: `DATABASE_URL` (Internal URL), `ADMIN_PASSWORD`, `SESSION_SECRET` (chuỗi ngẫu nhiên), `NODE_VERSION` = `22`.
5. **Create Web Service**.

## E. Trước khi CSDL miễn phí hết hạn
1. Chọn lúc không có lớp học; đăng nhập `/teacher` → **Sao lưu & khôi phục** → **Tải bản sao lưu**.
2. Chọn tệp vừa tải, bấm **Kiểm tra tệp** để chắc chắn đọc được và số lượng đúng. Không bấm thay thế.
3. Cách đơn giản nhất: **nâng cấp** CSDL hiện tại lên gói trả phí (giữ nguyên dữ liệu) và sửa `plan` của CSDL trong `render.yaml` cho khớp.
4. Nếu tạo CSDL mới: cất tệp sao lưu ở ít nhất 2 nơi → xóa CSDL cũ → tạo CSDL mới → đặt `DATABASE_URL` của web bằng Internal URL mới → **Manual Deploy**.
5. Đăng nhập, **khôi phục** từ tệp (hướng dẫn 4), đối chiếu số câu hỏi, phòng, học sinh.

## F. Lỗi thường gặp (xem tab Logs)
| Thông báo | Cách xử lí |
|---|---|
| `Thiếu biến môi trường DATABASE_URL` | Thêm biến, triển khai lại |
| `ADMIN_PASSWORD phải có ít nhất 8 ký tự` | Đặt lại mật khẩu trong Environment |
| `Quá thời gian kết nối PostgreSQL`, `ENOTFOUND` | Dùng Internal URL; web và CSDL cùng khu vực; CSDL còn hạn |
| `password authentication failed` | Sao chép lại URL kết nối |
| Blueprint không tạo được CSDL free | Workspace đã có một CSDL free |
| QR dẫn sai địa chỉ (tên miền riêng) | Đặt `PUBLIC_URL=https://ten-mien-cua-ban` |
