'use strict';
const { writeXlsx } = require('./xlsx');
const { gameByCode } = require('./games');
const { rankPlayers, LETTERS } = require('./rooms');

const secs = (ms) => Math.round(ms / 10) / 100;
const when = (iso) => (iso ? new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '');

function resultsXlsx({ room, questions, players, answers }) {
  const played = questions.slice(0, room.current_idx + 1);
  const board = rankPlayers(players, answers);
  const key = new Map(answers.map((a) => [`${a.player_id}:${a.idx}`, a]));
  const detail = [];
  for (const p of board) {
    played.forEach((q, i) => {
      const a = key.get(`${p.id}:${i}`);
      detail.push([p.rank, p.name, p.className, i + 1, gameByCode[q.game].name, q.content,
        a ? q.options[a.choice] : 'Không trả lời', q.options[q.correct],
        a?.is_correct ? 'Đúng' : 'Chưa đúng', a?.points || 0, a ? secs(a.response_ms) : '']);
    });
  }
  return writeXlsx([
    { name: 'BangXepHang', widths: [8, 28, 10, 8, 12, 24, 14],
      rows: [['Hạng', 'Họ và tên', 'Lớp', 'Điểm', 'Số câu đúng', 'Tổng thời gian trả lời đúng (giây)', `Số câu đã chơi`],
        ...board.map((r) => [r.rank, r.name, r.className, r.score, r.correct, secs(r.timeMs), played.length])] },
    { name: 'ChiTiet', widths: [7, 24, 9, 7, 26, 50, 24, 24, 11, 7, 14],
      rows: [['Hạng', 'Họ và tên', 'Lớp', 'Câu', 'Trò chơi', 'Nội dung', 'Em chọn', 'Đáp án đúng', 'Kết quả', 'Điểm', 'Thời gian (giây)'], ...detail] },
    { name: 'CauHoi_LoiGiai', widths: [7, 26, 50, 24, 24, 24, 24, 12, 60, 12, 12],
      rows: [['Câu', 'Trò chơi', 'Nội dung', ...LETTERS.map((l) => `Phương án ${l}`), 'Đáp án đúng', 'Lời giải', 'Số HS đúng', 'Số HS trả lời'],
        ...played.map((q, i) => {
          const list = answers.filter((a) => a.idx === i);
          return [i + 1, gameByCode[q.game].name, q.content, ...q.options, LETTERS[q.correct], q.explanation, list.filter((a) => a.is_correct).length, list.length];
        })] },
    { name: 'ThongTin', widths: [24, 60],
      rows: [['Mục', 'Giá trị'], ['Tên phòng', room.title], ['Mã phòng', room.code], ['Hình thức', room.mode === 'solo' ? 'Tự luyện' : 'Trình chiếu'],
        ['Trạng thái', room.status === 'finished' ? 'Đã kết thúc' : 'Chưa kết thúc'], ['Tạo lúc', when(room.created_at)], ['Kết thúc lúc', when(room.finished_at)]] },
  ]);
}

module.exports = { resultsXlsx };
