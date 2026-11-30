# 4. Sao lưu, khôi phục, cập nhật và bảo trì

Dữ liệu nằm trong PostgreSQL, không nằm trong bộ nhớ RAM hay ổ đĩa tạm của web service.

## Sao lưu
**Sao lưu & khôi phục → Tải bản sao lưu** → tệp `sao-luu-pta-....json.gz`.
- Gồm câu hỏi, cài đặt, phòng, học sinh, kết quả, lịch sử trả lời. Không chứa mật khẩu quản trị.
- Chứa họ tên học sinh: cất nơi an toàn, không đưa lên GitHub.
- Nên sao lưu: sau buổi dạy, sau khi sửa nhiều câu hỏi, **trước mỗi lần nâng cấp**, trước khi CSDL miễn phí hết hạn.

## Khôi phục (thay thế toàn bộ dữ liệu)
1. Không làm khi đang có lớp chơi. Tải bản sao lưu hiện tại trước.
2. Chọn tệp → **Kiểm tra tệp** → đối chiếu số lượng "trong tệp" và "hiện tại".
3. Gõ `KHOI PHUC` → **Thay thế dữ liệu** → xác nhận lần cuối.
4. Kiểm tra ngân hàng câu hỏi và kết quả.

Toàn vẹn: tệp được kiểm tra mã SHA‑256; việc thay thế nằm trong một giao dịch, lỗi ở bất kì bước nào thì dữ liệu cũ giữ nguyên.
Trước khi thay, hệ thống tự giữ **bản chụp an toàn** (3 bản gần nhất) để tải về và khôi phục ngược. Bản này nằm cùng CSDL nên mất CSDL là mất luôn.
Giới hạn tệp tải lên: 60 MB. Khi dữ liệu lớn dần, hãy xuất kết quả rồi xóa các phòng và lượt tự luyện cũ.

## Cập nhật website không mất dữ liệu
1. Chọn lúc không có lớp học.
2. **Tải bản sao lưu.**
3. Chỉ cập nhật mã trên GitHub (Render triển khai lại nếu bật Auto-Deploy). **Không** xóa hoặc tạo lại CSDL, không đổi `DATABASE_URL`.
4. Xem Logs, mở `/healthz`, đăng nhập và kiểm tra số câu, kết quả cũ.
5. Lỗi: dùng chức năng rollback của Render hoặc hoàn tác commit; chỉ khôi phục dữ liệu khi dữ liệu thật sự sai.

Cập nhật mã không nạp đè ngân hàng câu hỏi. Sửa `data/questions.json` chỉ tác dụng với CSDL mới.

### Nếu đã triển khai bản "đang làm"
Bản đó chứa 14 câu trước khi rà soát. Nếu CSDL được tạo từ bản đó và thầy/cô **chưa sửa** các câu này:
**Ngân hàng câu hỏi → chọn `samples/Cap-nhat-14-cau-da-sua.xlsx` → Kiểm tra tệp** (phải báo thêm 0, cập nhật 14) → **Xác nhận**.
Tệp ghi đè theo ID. Không dùng tệp này nếu đã tự thay đổi các câu có ID đó.

## Thay đổi cấu trúc CSDL (người lập trình)
- Không sửa `db/001_init.sql` đã chạy. Thêm tệp `db/002_ten.sql`, chỉ thêm bảng/cột, không xóa dữ liệu.
- Nếu thêm cột hoặc bảng, phải cập nhật `src/backup.js` (danh sách bảng, phiên bản định dạng, giá trị cho tệp sao lưu cũ).
- Chạy `npm test` với CSDL thử trước khi đưa lên.

## Bảo trì định kì
| Khi nào | Việc |
|---|---|
| Trước mỗi tiết | Mở web, thử vào phòng |
| Sau mỗi tiết | Xuất kết quả, đăng xuất |
| Hằng tuần | Tải sao lưu, kiểm tra hạn CSDL |
| Mỗi học kì | Đổi mật khẩu, xóa dữ liệu không còn cần, xem lại câu hỏi |
