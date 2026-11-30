# 3. Hướng dẫn giáo viên

## Đăng nhập
Mở `/teacher`, nhập mật khẩu quản trị (`ADMIN_PASSWORD`). Phiên có hiệu lực 12 giờ.
- Sai 8 lần: địa chỉ mạng đó bị khóa đăng nhập 10 phút (các máy chung Wi‑Fi trường có thể chung địa chỉ).
- Quên mật khẩu: đổi `ADMIN_PASSWORD` trên Render và triển khai lại.
- Dùng máy chung ở lớp: bấm **Đăng xuất** sau tiết dạy.

## Chuẩn bị trước tiết dạy
1. Mở website trước 5 phút (gói miễn phí cần thời gian thức dậy).
2. Thử quét QR bằng một điện thoại trên đúng mạng học sinh sẽ dùng.

## Tạo phòng và trình chiếu
1. Thẻ **Tổ chức chơi**: đặt tên phòng, tích trò chơi (một, vài trò, hoặc **Chọn Hành trình liên hoàn**).
2. Chỉnh **Số câu**, **Giây/câu**, mức độ; riêng trò 5 chọn Bài 8, Bài 9.
3. Tùy chọn **Tự hiện đáp án khi tất cả học sinh đã trả lời**. Bỏ chọn nếu muốn tự đóng câu.
4. **Tạo phòng và mở màn hình trình chiếu**. Kéo cửa sổ sang máy chiếu, bấm **Toàn màn hình**.
5. Học sinh quét QR (hoặc vào trang chủ, nhập mã 6 số), nhập họ tên, lớp.
6. Đủ người → **Bắt đầu**.

Máy chiếu hiển thị chính màn hình điều khiển: câu hỏi, đồng hồ, bảng xếp hạng (nhóm dẫn đầu), nút điều khiển.

| Nút | Tác dụng |
|---|---|
| Tạm dừng / Tiếp tục | Dừng và chạy lại đồng hồ; khi dừng học sinh không gửi được đáp án |
| Đóng câu, hiện đáp án | Kết thúc câu ngay |
| Câu tiếp theo | Chuyển câu (sau khi đã hiện đáp án) |
| Hiện QR | Cho học sinh vào muộn |
| Kết thúc | Dừng trò chơi, không mở lại được phòng |

- Mỗi phòng có một thứ tự câu và phương án đã xáo trộn, giống nhau trên mọi máy.
- Phương án có chữ như "Cả A và B", "Tất cả" được giữ nguyên thứ tự.
- Học sinh phải chọn phương án rồi bấm **Gửi đáp án**; không đổi được sau khi gửi.
- Điện thoại mất mạng: mở lại đúng trình duyệt cũ để vào lại, điểm được giữ. Chế độ ẩn danh hoặc đổi máy sẽ không nhận ra học sinh cũ; khi đó phải dùng tên khác.
- Vào muộn vẫn tham gia được; câu đã qua không có điểm.
- Lỡ đóng màn hình giáo viên: mở **Phòng & kết quả → Trình chiếu** để tiếp tục.
- Nhắc học sinh dùng họ tên thật; chương trình không có nút loại người chơi.

## Sau khi chơi
- Màn hình hiện xếp hạng và lời giải từng câu đã chơi; điện thoại hiện kết quả riêng và lời giải.
- **Xuất kết quả Excel** gồm: bảng xếp hạng, chi tiết từng học sinh, câu hỏi và lời giải, thông tin phòng.
- Thẻ **Phòng & kết quả**: xem lại, xuất Excel, xóa phòng; chọn **Lượt tự luyện** để theo dõi học sinh tự học.

## Học sinh tự luyện
Ở trang chủ chọn một trò chơi hoặc **Bắt đầu hành trình**. Đáp án hiện ngay sau mỗi câu, vì vậy không dùng tự luyện để lấy điểm kiểm tra.

## Quản lý trò chơi
Thẻ **Trò chơi**: bật/tắt từng trò, đặt số câu và thời gian mặc định.

## Ngân hàng câu hỏi
- **Thêm / Sửa / Xóa** trực tiếp. Xóa câu không làm mất kết quả phòng đã tạo.
- **Nhập Excel:** Tải file Excel mẫu → nhập ở trang `CauHoi` → chọn tệp → **Kiểm tra tệp** → **Xác nhận nhập**.
  Chỉ một dòng lỗi thì cả tệp không được nhập; bảng lỗi ghi rõ dòng và cột.
- **Cập nhật hàng loạt:** Xuất ngân hàng ra Excel → sửa, giữ cột ID → nhập lại. Dòng để trống ID là câu mới.
- Tệp `samples/Ngan-hang-cau-hoi-mau-120.xlsx` chỉ để tham khảo hoặc dùng cho hệ thống rỗng; website mới đã có sẵn các câu này nên nhập lại sẽ báo trùng.
- Công thức: gõ chỉ số bằng ký tự Unicode (H₂SO₄, 3p⁵, Na⁺). Định dạng chỉ số dưới của Excel sẽ mất.
- Chỉ nhận `.xlsx`, tối đa 5000 dòng.
