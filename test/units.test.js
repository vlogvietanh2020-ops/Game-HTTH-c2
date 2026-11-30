'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { writeXlsx, readXlsx } = require('../src/xlsx');
const { rankPlayers, snapshotOf } = require('../src/rooms');
const { normalizeQuestion } = require('../src/questions');
const { GAMES } = require('../src/games');
const { qrMatrix } = require('../src/qr');
const bank = require('../data/questions.json');

test('ngân hàng mẫu: đủ 100+ câu, hợp lệ, phân bổ đủ 5 trò chơi', () => {
  assert.ok(bank.length >= 100);
  for (const q of bank) assert.deepEqual(normalizeQuestion(q).errors, [], q.content);
  for (const g of GAMES) assert.ok(bank.filter((q) => q.game_code === g.code).length >= 20);
  assert.equal(new Set(bank.map((q) => q.content)).size, bank.length);
  for (const q of bank) assert.doesNotMatch(q.explanation, /đáp án [ABCD]\b|phương án [ABCD]\b/i);
});

test('Excel: ghi rồi đọc lại giữ nguyên tiếng Việt, ký tự đặc biệt, chỉ số hóa học', () => {
  const rows = [['A', 'B'], ['H₂SO₄ <mạnh> & "yếu"', 12], [null, '1s² 2s²\nDòng hai'], [], ['=1+1', '  cách  ']];
  const [s] = readXlsx(writeXlsx([{ name: 'CauHoi', rows }]));
  assert.equal(s.rows[1][0], 'H₂SO₄ <mạnh> & "yếu"');
  assert.equal(s.rows[1][1], '12');
  assert.equal(s.rows[2][1], '1s² 2s²\nDòng hai');
  assert.equal(s.rows[3], undefined);
  assert.equal(s.rows[4][0], '=1+1');
});

test('Excel: tệp mẫu trong samples/ đọc được và khớp ngân hàng', () => {
  const file = fs.readFileSync(path.join(__dirname, '..', 'samples', `Ngan-hang-cau-hoi-mau-${bank.length}.xlsx`));
  assert.equal(readXlsx(file)[0].rows.length, bank.length + 1);
});

test('Excel: tệp rác bị từ chối', () => {
  assert.throws(() => readXlsx(Buffer.from('khong phai excel')));
});

test('xếp hạng: điểm, số câu đúng, thời gian; bằng nhau thì đồng hạng', () => {
  const players = ['An', 'Bình', 'Chi', 'Dũng', 'Em', 'Giang'].map((name, i) => ({ id: i + 1, name, class_name: '' }));
  const a = (player_id, idx, points, response_ms, is_correct = true) => ({ player_id, idx, points, response_ms, is_correct });
  const board = rankPlayers(players, [
    a(1, 0, 30, 9000),
    a(2, 0, 10, 1000), a(2, 1, 20, 1000),
    a(3, 0, 10, 1500), a(3, 1, 20, 1500),
    a(4, 0, 10, 2000), a(4, 1, 20, 1000), a(4, 2, 0, 10, false),
    a(5, 0, 0, 100, false),
  ]);
  assert.deepEqual(board.map((r) => [r.name, r.rank]), [['Bình', 1], ['Chi', 2], ['Dũng', 2], ['An', 4], ['Em', 5], ['Giang', 5]]);
});

test('xáo trộn phương án giữ đúng đáp án', () => {
  for (const q of bank) {
    for (let i = 0; i < 5; i++) {
      const s = snapshotOf({ ...q, id: 1 }, 30);
      assert.equal(s.options[s.correct], q[`option_${q.correct.toLowerCase()}`]);
      assert.equal(new Set(s.options).size, 4);
    }
  }
});

test('phương án phụ thuộc thứ tự không bị xáo trộn', () => {
  const q = { ...bank[0], id: 1, option_d: 'Cả A và B' };
  assert.equal(snapshotOf(q, 30).options[3], 'Cả A và B');
});

test('QR: tạo được ma trận vuông, báo lỗi khi quá dài', () => {
  const m = qrMatrix('https://vi-du.onrender.com/play?room=123456');
  assert.equal(m.length, m[0].length);
  assert.throws(() => qrMatrix('x'.repeat(400)));
});
