'use strict';
const LEVELS = ['Nhận biết', 'Thông hiểu', 'Vận dụng'];
const POINTS = { 'Nhận biết': 10, 'Thông hiểu': 20, 'Vận dụng': 30 };

const GAMES = [
  { code: 'G1', name: 'Giải mã ô nguyên tố', subtitle: 'Truy tìm danh tính nguyên tố', lessons: [5], icon: '🔎', questionCount: 10, timeLimit: 25,
    goal: 'Đọc thông tin ô nguyên tố, cấu hình electron để xác định danh tính và vị trí nguyên tố.',
    mechanic: 'Mỗi câu đúng mở thêm một phần của "ô nguyên tố bí mật".' },
  { code: 'G2', name: 'Kiến trúc sư bảng tuần hoàn', subtitle: 'Xây dựng trật tự nguyên tố', lessons: [5], icon: '🏗️', questionCount: 10, timeLimit: 30,
    goal: 'Vận dụng nguyên tắc sắp xếp, cấu tạo ô, chu kì, nhóm để đặt nguyên tố đúng chỗ.',
    mechanic: 'Mỗi câu đúng đặt thêm các "viên gạch nguyên tố" vào ba chu kì đầu.' },
  { code: 'G3', name: 'Đường đua xu hướng', subtitle: 'Chinh phục quy luật tuần hoàn', lessons: [6], icon: '🏎️', questionCount: 10, timeLimit: 25,
    goal: 'So sánh bán kính nguyên tử, độ âm điện, tính kim loại, tính phi kim.',
    mechanic: 'Mỗi câu đúng đưa xe tiến thêm trên đường đua. Không ai bị loại.' },
  { code: 'G4', name: 'Phòng thí nghiệm hợp chất', subtitle: 'Khám phá tính chất oxide và hydroxide', lessons: [7], icon: '🧪', questionCount: 10, timeLimit: 35,
    goal: 'Xác định công thức oxide, hydroxide và xu hướng tính acid – base trong một chu kì.',
    mechanic: 'Mỗi câu đúng làm đầy thêm bình thí nghiệm của em.' },
  { code: 'G5', name: 'Chinh phục bảng tuần hoàn', subtitle: 'Hành trình nhà khoa học trẻ', lessons: [8, 9], icon: '🎓', questionCount: 10, timeLimit: 45,
    goal: 'Vận dụng định luật tuần hoàn, ý nghĩa bảng tuần hoàn và ôn tập toàn chương.',
    mechanic: 'Mỗi câu đúng đưa em lên bậc cao hơn: từ Tập sự đến Nhà khoa học trẻ.' },
];

const COMMON_RULES = [
  'Mỗi câu có 4 phương án, chọn 1 phương án và gửi một lần trước khi hết giờ.',
  'Điểm: Nhận biết 10, Thông hiểu 20, Vận dụng 30. Sai hoặc không trả lời: 0 điểm, không bị trừ.',
  'Không loại người chơi. Xếp hạng theo điểm, rồi số câu đúng, rồi tổng thời gian trả lời đúng; bằng cả ba thì đồng hạng.',
];

const gameByCode = Object.fromEntries(GAMES.map((g) => [g.code, g]));
module.exports = { GAMES, LEVELS, POINTS, COMMON_RULES, gameByCode };
