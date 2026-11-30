# 5. Phạm vi đã kiểm thử (30/11/2026)

## Đã kiểm thử trong môi trường lập trình (Linux, Node 22, PostgreSQL 16)
- `npm test` (20 mục): xếp hạng và đồng hạng; xáo trộn giữ đúng đáp án; nhập Excel có lỗi không ghi dữ liệu;
  phòng 45 học sinh giả lập; không lộ đáp án khi câu đang mở; tạm dừng; chống bấm đúp; đóng câu khi hết giờ sau khi khởi động lại;
  tự luyện 5 trò; sao lưu, khôi phục, hoàn tác khi lỗi giữa chừng, khôi phục vào CSDL mới; khởi động lại không nạp đè; giới hạn đăng nhập.
- Kết nối PostgreSQL có và không có SSL, xác thực SCRAM.
- Mô phỏng biến môi trường Render trên máy cục bộ: `npm install`, `npm start`, `/healthz`, cookie `Secure` sau HTTPS, địa chỉ trong QR, luồng thời gian thực, tắt bằng SIGTERM.
- `render.yaml` đúng cú pháp YAML; đối chiếu các giá trị gói và khu vực với tài liệu Blueprint của Render.
- Excel: đọc tệp tạo bằng openpyxl và tệp lưu lại bằng LibreOffice.
- QR: bộ giải mã OpenCV đọc đúng 213/213 chuỗi thử (độ dài 1–213).
- Trình duyệt Chromium: kịch bản giáo viên và điện thoại giả lập (tạo phòng, chơi, tạm dừng, tải lại, nhập Excel, sao lưu, khôi phục, tự luyện);
  xem ảnh chụp ở 1280×720, 1920×1080, điện thoại và máy tính bảng giả lập.

## CHƯA kiểm thử
- Triển khai thật trên GitHub và Render (gồm việc đọc `render.yaml`, phiên bản PostgreSQL Render dùng, cập nhật thời gian thực qua mạng Render).
- Microsoft Excel và Google Sheets thật.
- Điện thoại thật, Safari/iOS thật, Firefox; quét QR bằng camera.
- Mạng lớp học thật, tải đông trên gói miễn phí.
- Node.js trên Windows/macOS.

## Nghiệm thu đề nghị sau khi triển khai
1. `/healthz` trả `{"ok":true}`; đăng nhập được.
2. Tạo phòng, 3 điện thoại thật quét QR, chơi hết, thử tạm dừng và tải lại điện thoại.
3. Xuất kết quả, mở bằng Excel.
4. Tải mẫu, nhập 2 câu bằng Excel; thử một tệp sai.
5. Tải sao lưu, xóa 1 câu thử, khôi phục, thấy câu trở lại.
6. Chạy thử với một lớp trước khi dùng chính thức.
