# Periodic Table Adventure – Hành trình chinh phục bảng tuần hoàn

Website 5 trò chơi học tập, Hóa học 10 (Kết nối tri thức với cuộc sống), Bài 5–9.

| Mã | Trò chơi | Bài | Mặc định | Minh họa tiến trình |
|----|----------|-----|----------|---------------------|
| G1 | Giải mã ô nguyên tố – Truy tìm danh tính nguyên tố | 5 | 10 câu, 25 giây | Mở dần ô nguyên tố bí mật |
| G2 | Kiến trúc sư bảng tuần hoàn – Xây dựng trật tự nguyên tố | 5 | 10 câu, 30 giây | Xếp dần ba chu kì đầu |
| G3 | Đường đua xu hướng – Chinh phục quy luật tuần hoàn | 6 | 10 câu, 25 giây | Đường đua |
| G4 | Phòng thí nghiệm hợp chất – Khám phá oxide và hydroxide | 7 | 10 câu, 35 giây | Bình thí nghiệm đầy dần |
| G5 | Chinh phục bảng tuần hoàn – Hành trình nhà khoa học trẻ | 8, 9 | 10 câu, 45 giây | Năm bậc danh hiệu |

Cả năm trò chơi dùng câu hỏi 4 phương án; khác nhau ở nội dung, thời gian và phần minh họa tiến trình.
Chơi riêng từng trò hoặc liên hoàn; giáo viên trình chiếu hoặc học sinh tự luyện.

**Luật:** Nhận biết 10, Thông hiểu 20, Vận dụng 30 điểm. Không trừ điểm, không loại người chơi.
Xếp hạng: điểm → số câu đúng → tổng thời gian trả lời đúng (ít hơn đứng trước) → đồng hạng.

## Hướng dẫn
1. [Cài đặt, chạy thử, cơ sở dữ liệu](docs/01-CAI-DAT-VA-CSDL.md)
2. [Đưa lên GitHub và triển khai Render](docs/02-GITHUB-VA-RENDER.md)
3. [Đăng nhập, tạo phòng, trình chiếu, quản lý câu hỏi](docs/03-TO-CHUC-CHOI.md)
4. [Sao lưu, khôi phục, cập nhật, bảo trì](docs/04-SAO-LUU-CAP-NHAT-BAO-TRI.md)
5. [Phạm vi đã kiểm thử](docs/05-KIEM-THU.md)
6. [Rà soát ngân hàng câu hỏi](docs/06-RA-SOAT-CAU-HOI.md)

> ⚠️ PostgreSQL **gói miễn phí của Render hết hạn sau 30 ngày**. Đọc hướng dẫn 2 trước khi dùng thật.

> Repository nên để **Private**: mã nguồn chứa đáp án của ngân hàng câu hỏi mẫu.

## Công nghệ
Node.js (từ bản 20), PostgreSQL, HTML/CSS/JavaScript. **Không dùng thư viện ngoài.**

| Đề xuất ban đầu | Trong dự án này |
|---|---|
| Express | `node:http` (`src/app.js`) |
| Socket.IO | Server-Sent Events (`src/hub.js`); học sinh gửi đáp án bằng HTTP |
| pg | `src/pg.js` |
| ExcelJS | `src/xlsx.js`, `src/zip.js` (chỉ đọc/ghi `.xlsx`) |
| Thư viện QR | `src/qr.js` |

Lý do: môi trường lập trình không tải được gói npm; cách này cho phép chạy thử chính mã sẽ triển khai.
Đổi lại, các mô-đun tự viết ít được kiểm chứng rộng rãi như thư viện phổ biến và người bảo trì phải tự sửa.

## Cấu trúc thư mục
```
server.js            điểm khởi chạy
src/                 máy chủ: API, phòng chơi, CSDL, Excel, QR, sao lưu
public/              giao diện: trang chủ, học sinh, giáo viên, trình chiếu
db/001_init.sql      cấu trúc cơ sở dữ liệu
data/questions.json  120 câu mẫu (nạp một lần khi CSDL còn mới)
samples/             Excel mẫu, ngân hàng 120 câu, tệp cập nhật 14 câu
test/                kiểm thử tự động
docs/                hướng dẫn
render.yaml          cấu hình triển khai Render
```

## Giới hạn
- Chạy **một** máy chủ (không bật nhiều bản sao).
- Tối đa 200 người mỗi phòng theo cấu hình; mới thử giả lập 45.
- Cần mạng liên tục; không có chế độ ngoại tuyến.
- Học sinh tự nhập họ tên, không có tài khoản riêng; giáo viên dùng chung một mật khẩu quản trị.
