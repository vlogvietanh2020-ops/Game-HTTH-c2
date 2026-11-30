'use strict';
const { LEVELS, gameByCode } = require('./games');
const { writeXlsx, readXlsx } = require('./xlsx');
const { HttpError } = require('./errors');

const HEADERS = ['ID', 'Mã trò chơi', 'Bài học', 'Mức độ', 'Nội dung câu hỏi', 'Phương án A', 'Phương án B', 'Phương án C', 'Phương án D', 'Đáp án đúng', 'Lời giải'];
const WIDTHS = [7, 13, 9, 13, 55, 24, 24, 24, 24, 12, 60];
const COLUMNS = ['game_code', 'lesson', 'level', 'content', 'option_a', 'option_b', 'option_c', 'option_d', 'correct', 'explanation'];

const clean = (v) => String(v ?? '').normalize('NFC').replace(/\r\n?/g, '\n').trim();
const fold = (v) => clean(v).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ');
const LEVEL_ALIASES = new Map([
  ...LEVELS.map((l) => [fold(l), l]),
  ['nb', LEVELS[0]], ['th', LEVELS[1]], ['vd', LEVELS[2]], ['1', LEVELS[0]], ['2', LEVELS[1]], ['3', LEVELS[2]],
]);

// Khóa phát hiện câu trùng (cùng trò chơi, nội dung và bộ phương án). Phân biệt chữ hoa/thường vì Co khác CO.
const duplicateKey = (q) => [q.game_code, q.content, ...[q.option_a, q.option_b, q.option_c, q.option_d].map(clean).sort()]
  .map((s) => clean(s).replace(/\s+/g, ' ')).join('|');

function normalizeQuestion(raw) {
  const errors = [];
  const bad = (field, message) => errors.push({ field, message });
  const q = {};
  q.game_code = clean(raw.game_code).toUpperCase();
  const game = gameByCode[q.game_code];
  if (!game) bad('Mã trò chơi', 'phải là G1, G2, G3, G4 hoặc G5');
  const lesson = clean(raw.lesson).match(/^(?:bài|bai)?\s*(\d+)$/i);
  q.lesson = lesson ? Number(lesson[1]) : NaN;
  if (!Number.isInteger(q.lesson) || q.lesson < 5 || q.lesson > 9) bad('Bài học', 'phải là số từ 5 đến 9');
  else if (game && !game.lessons.includes(q.lesson)) bad('Bài học', `trò chơi ${game.code} chỉ nhận bài ${game.lessons.join(', ')}`);
  q.level = LEVEL_ALIASES.get(fold(raw.level));
  if (!q.level) bad('Mức độ', 'phải là Nhận biết, Thông hiểu hoặc Vận dụng');
  const text = (key, label, max) => {
    q[key] = clean(raw[key]);
    if (!q[key]) bad(label, 'không được để trống');
    else if (q[key].length > max) bad(label, `dài quá ${max} ký tự`);
  };
  text('content', 'Nội dung câu hỏi', 1000);
  ['a', 'b', 'c', 'd'].forEach((k) => text(`option_${k}`, `Phương án ${k.toUpperCase()}`, 300));
  const options = [q.option_a, q.option_b, q.option_c, q.option_d];
  if (options.every(Boolean) && new Set(options).size < 4) bad('Phương án', 'bốn phương án phải khác nhau');
  q.correct = clean(raw.correct).toUpperCase();
  if (!['A', 'B', 'C', 'D'].includes(q.correct)) bad('Đáp án đúng', 'phải là A, B, C hoặc D');
  text('explanation', 'Lời giải', 2000);
  return { q, errors };
}

async function insertQuestion(db, q) {
  const { rows } = await db.query(
    `INSERT INTO questions(${COLUMNS.join(',')}) VALUES (${COLUMNS.map((_, i) => `$${i + 1}`)}) RETURNING id`,
    COLUMNS.map((c) => q[c]));
  return rows[0].id;
}

async function updateQuestion(db, id, q) {
  const { rowCount } = await db.query(
    `UPDATE questions SET ${COLUMNS.map((c, i) => `${c} = $${i + 2}`)}, updated_at = now() WHERE id = $1`,
    [id, ...COLUMNS.map((c) => q[c])]);
  return rowCount;
}

const allQuestions = async (db) => (await db.query('SELECT * FROM questions ORDER BY game_code, lesson, id')).rows;

async function saveOne(pool, id, raw) {
  const { q, errors } = normalizeQuestion(raw);
  if (errors.length) throw new HttpError(400, errors.map((e) => `${e.field}: ${e.message}`).join('; '));
  return pool.tx(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(727002)');
    const key = duplicateKey(q);
    const existing = await allQuestions(db);
    const dup = existing.find((x) => x.id !== id && duplicateKey(x) === key);
    if (dup) throw new HttpError(409, `Câu hỏi trùng với câu ID ${dup.id}`);
    if (id === null) return { id: await insertQuestion(db, q) };
    if (!(await updateQuestion(db, id, q))) throw new HttpError(404, 'Không tìm thấy câu hỏi');
    return { id };
  });
}

const rowOf = (q, id = q.id) => [id, q.game_code, q.lesson, q.level, q.content, q.option_a, q.option_b, q.option_c, q.option_d, q.correct, q.explanation];

function questionSheet(rows) {
  return {
    name: 'CauHoi', rows: [HEADERS, ...rows], widths: WIDTHS,
    validations: [{ col: 1, list: Object.keys(gameByCode) }, { col: 3, list: LEVELS }, { col: 9, list: ['A', 'B', 'C', 'D'] }],
  };
}

function guideSheet() {
  return {
    name: 'HuongDan', widths: [22, 100],
    rows: [
      ['Cột', 'Cách nhập (chỉ nhập dữ liệu vào trang CauHoi, mỗi câu một dòng)'],
      ['ID', 'Để TRỐNG khi thêm câu mới. Giữ nguyên số ID (từ tệp xuất ra) nếu muốn cập nhật câu cũ.'],
      ['Mã trò chơi', 'G1 Giải mã ô nguyên tố (Bài 5); G2 Kiến trúc sư bảng tuần hoàn (Bài 5); G3 Đường đua xu hướng (Bài 6); G4 Phòng thí nghiệm hợp chất (Bài 7); G5 Chinh phục bảng tuần hoàn (Bài 8, 9)'],
      ['Bài học', 'Số 5, 6, 7, 8 hoặc 9, đúng với trò chơi'],
      ['Mức độ', 'Nhận biết / Thông hiểu / Vận dụng (hoặc NB, TH, VD)'],
      ['Nội dung câu hỏi', 'Tối đa 1000 ký tự. Chỉ số dưới, số mũ gõ bằng ký tự Unicode: ₂ ₃ ₄ ₅ ₇ ¹ ² ³ ⁴ ⁵ ⁶ ⁺ ⁻ (định dạng subscript của Excel sẽ bị mất).'],
      ['Phương án A–D', 'Bốn phương án khác nhau, tối đa 300 ký tự mỗi phương án. Không nhập công thức Excel.'],
      ['Đáp án đúng', 'A, B, C hoặc D'],
      ['Lời giải', 'Bắt buộc. Không nhắc đến chữ cái A/B/C/D vì thứ tự phương án được xáo trộn khi chơi.'],
      ['Quy tắc nhập', 'Chỉ cần một dòng lỗi, toàn bộ tệp KHÔNG được nhập; hệ thống liệt kê dòng và cột sai để sửa.'],
      ['Ví dụ', 'G1 | 5 | Nhận biết | Số hiệu nguyên tử của một nguyên tố bằng gì? | Số proton | Số neutron | Số khối | Nguyên tử khối | A | Số hiệu nguyên tử bằng số proton trong hạt nhân.'],
    ],
  };
}

const templateXlsx = () => writeXlsx([questionSheet([]), guideSheet()]);
const exportXlsx = (list) => writeXlsx([questionSheet(list.map((q) => rowOf(q))), guideSheet()]);

// dryRun = true: chỉ kiểm tra. Nhập thật chạy trong MỘT giao dịch: có lỗi là không thay đổi gì.
async function importXlsx(pool, buffer, dryRun) {
  let sheets;
  try { sheets = readXlsx(buffer); } catch (e) { throw new HttpError(400, `Không đọc được tệp Excel: ${e.message}`); }
  const sheet = sheets.find((s) => s.name === 'CauHoi') || sheets[0];
  const header = (sheet?.rows[0] || []);
  const index = HEADERS.map((h) => header.findIndex((x) => fold(x) === fold(h)));
  const missing = HEADERS.filter((h, i) => i > 0 && index[i] < 0);
  if (missing.length) throw new HttpError(400, `Dòng 1 thiếu cột: ${missing.join(', ')}. Hãy dùng tệp Excel mẫu.`);

  return pool.tx(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(727002)');
    const existing = await allQuestions(db);
    const byId = new Map(existing.map((q) => [q.id, q]));
    const errors = [];
    const items = [];
    const seenIds = new Map();
    sheet.rows.forEach((row, i) => {
      if (!row || i === 0) return;
      const line = i + 1;
      const cell = (n) => (index[n] >= 0 ? row[index[n]] : '');
      if (HEADERS.every((_, n) => !clean(cell(n)))) return;
      const raw = Object.fromEntries(COLUMNS.map((c, n) => [c, cell(n + 1)]));
      const result = normalizeQuestion(raw);
      let id = null;
      if (clean(cell(0))) {
        id = Number(clean(cell(0)));
        if (!byId.has(id)) result.errors.push({ field: 'ID', message: 'không tồn tại trong ngân hàng (để trống nếu là câu mới)' });
        else if (seenIds.has(id)) result.errors.push({ field: 'ID', message: `trùng ID với dòng ${seenIds.get(id)}` });
        seenIds.set(id, line);
      }
      result.errors.forEach((e) => errors.push({ row: line, ...e }));
      items.push({ line, id, q: result.q, valid: !result.errors.length });
    });
    if (!items.length) throw new HttpError(400, 'Tệp không có dòng câu hỏi nào trong trang CauHoi.');

    // Kiểm tra trùng trên trạng thái SAU khi nhập (kể cả các câu được cập nhật).
    const finalKeys = new Map(existing.filter((q) => !seenIds.has(q.id)).map((q) => [duplicateKey(q), `câu ID ${q.id} đã có`]));
    for (const it of items.filter((x) => x.valid)) {
      const key = duplicateKey(it.q);
      if (finalKeys.has(key)) errors.push({ row: it.line, field: 'Nội dung câu hỏi', message: `trùng với ${finalKeys.get(key)}` });
      else finalKeys.set(key, `dòng ${it.line}`);
    }
    const summary = { total: items.length, add: items.filter((x) => x.id === null).length, update: items.filter((x) => x.id !== null).length };
    if (errors.length) {
      errors.sort((a, b) => a.row - b.row);
      return { ok: false, imported: false, ...summary, errors };
    }
    if (!dryRun) {
      for (const it of items) {
        if (it.id === null) await insertQuestion(db, it.q);
        else await updateQuestion(db, it.id, it.q);
      }
    }
    return { ok: true, imported: !dryRun, ...summary, errors: [] };
  });
}

module.exports = { HEADERS, normalizeQuestion, insertQuestion, saveOne, allQuestions, templateXlsx, exportXlsx, importXlsx, rowOf };
