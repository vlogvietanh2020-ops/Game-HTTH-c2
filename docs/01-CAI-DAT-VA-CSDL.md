# 1. Cài đặt, chạy thử và cơ sở dữ liệu

Mục này dành cho chạy trên máy cá nhân. Triển khai thẳng lên Render thì chuyển sang hướng dẫn 2.

## Chuẩn bị
- Node.js bản LTS (từ 20): https://nodejs.org
- PostgreSQL (từ 16): https://www.postgresql.org/download/ — ghi nhớ mật khẩu của người dùng `postgres`.

## Các bước
1. Giải nén dự án, mở cửa sổ lệnh tại thư mục chứa `package.json`.
2. Tạo cơ sở dữ liệu (dùng pgAdmin, hoặc lệnh):
   ```
   createdb -U postgres periodic
   ```
3. Chép `.env.example` thành `.env` rồi điền:
   ```
   DATABASE_URL=postgresql://postgres:MAT_KHAU@localhost:5432/periodic
   ADMIN_PASSWORD=mật khẩu giáo viên, ít nhất 8 ký tự
   SESSION_SECRET=một chuỗi ngẫu nhiên dài
   PORT=3000
   ```
   Mật khẩu CSDL có ký tự đặc biệt phải mã hóa trong URL: `@` → `%40`, `:` → `%3A`, `/` → `%2F`, `#` → `%23`, `?` → `%3F`, `%` → `%25`.
4. Chạy:
   ```
   npm start
   ```
   (Không có thư viện ngoài nên không cần cài thêm.)
5. Mở http://localhost:3000 (học sinh) và http://localhost:3000/teacher (giáo viên). Dừng bằng `Ctrl + C`.

## Cho điện thoại vào cùng mạng nội bộ
Điện thoại không mở được `localhost`. Xem địa chỉ IP của máy tính (`ipconfig`), đặt
`PUBLIC_URL=http://192.168.x.x:3000` trong `.env`, khởi động lại và cho phép Node.js qua tường lửa.
Một số mạng Wi‑Fi chặn các thiết bị kết nối với nhau.

## Khởi tạo cơ sở dữ liệu
Không phải chạy tay. Khi khởi động, chương trình:
1. Chạy các tệp `db/*.sql` chưa chạy (ghi lại trong bảng `schema_migrations`).
2. Tạo cài đặt mặc định cho 5 trò chơi.
3. Nạp 120 câu mẫu **đúng một lần**. Câu đã sửa hoặc xóa không bị nạp lại.

| Bảng | Nội dung |
|---|---|
| `questions` | Ngân hàng câu hỏi |
| `game_settings` | Bật/tắt, số câu, thời gian từng trò chơi |
| `rooms` | Phòng chơi và lượt tự luyện, trạng thái, đồng hồ |
| `room_questions` | Bản chụp câu hỏi của từng phòng (sửa ngân hàng không làm đổi lịch sử) |
| `players` | Học sinh tham gia (chỉ lưu mã băm của khóa phiên) |
| `answers` | Lịch sử trả lời, điểm, thời gian |
| `meta` | Đánh dấu đã nạp câu mẫu |
| `safety_snapshots` | 3 bản chụp tự tạo trước khi khôi phục |
| `schema_migrations` | Các bản cấu trúc đã áp dụng |

## Chạy kiểm thử (dành cho người bảo trì)
Tạo một CSDL **riêng**, tên có chữ `test`. Kiểm thử **xóa sạch** CSDL đó.
```
createdb -U postgres periodic_test
# PowerShell:
$env:TEST_DATABASE_URL="postgresql://postgres:MAT_KHAU@localhost:5432/periodic_test"
npm test
npm run check
```
Không dùng địa chỉ CSDL đang chứa dữ liệu thật.
