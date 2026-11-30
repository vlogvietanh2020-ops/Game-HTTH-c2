'use strict';
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { HttpError } = require('./errors');

const APP = 'periodic-table-adventure';
const FORMAT = 1;
// Thứ tự chèn tôn trọng khóa ngoại.
const TABLES = [
  ['meta', 'key'], ['game_settings', 'code'], ['questions', 'id'], ['rooms', 'id'],
  ['room_questions', 'room_id, idx'], ['players', 'id'], ['answers', 'id'],
];
const IDENTITY = ['questions', 'rooms', 'players', 'answers'];
const MAX_BYTES = 150 * 1024 * 1024;
const checksum = (data) => crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');

async function collect(db) {
  const data = {};
  for (const [table, order] of TABLES) {
    const { rows } = await db.query(`SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY ${order}), '[]'::jsonb) AS v FROM ${table} t`);
    data[table] = rows[0].v;
  }
  const counts = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));
  return { app: APP, format: FORMAT, createdAt: new Date().toISOString(), counts, checksum: checksum(data), data };
}

// Ảnh chụp nhất quán: mọi bảng được đọc tại cùng một thời điểm.
const createBackup = async (pool) => zlib.gzipSync(JSON.stringify(
  await pool.tx(collect, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')));

function parseBackup(buffer) {
  let doc;
  try {
    const raw = buffer[0] === 0x1f && buffer[1] === 0x8b ? zlib.gunzipSync(buffer, { maxOutputLength: MAX_BYTES }) : buffer;
    doc = JSON.parse(raw.toString('utf8'));
  } catch {
    throw new HttpError(400, 'Tệp sao lưu bị hỏng hoặc không đúng định dạng');
  }
  if (doc?.app !== APP) throw new HttpError(400, 'Đây không phải tệp sao lưu của Periodic Table Adventure');
  if (doc.format !== FORMAT) throw new HttpError(400, `Phiên bản tệp sao lưu (${doc.format}) không được hỗ trợ`);
  for (const [table] of TABLES) {
    if (!Array.isArray(doc.data?.[table])) throw new HttpError(400, `Tệp sao lưu thiếu bảng ${table}`);
  }
  if (checksum(doc.data) !== doc.checksum) throw new HttpError(400, 'Mã kiểm tra không khớp: tệp đã bị sửa hoặc tải lên không đầy đủ');
  return doc;
}

const describe = (doc) => ({
  createdAt: doc.createdAt,
  counts: Object.fromEntries(TABLES.map(([t]) => [t, doc.data[t].length])),
});

// Thay thế toàn bộ dữ liệu trong MỘT giao dịch. Bất kỳ lỗi nào => giữ nguyên dữ liệu cũ.
async function restoreBackup(pool, doc) {
  try {
    await pool.tx(async (db) => {
      await db.query('SELECT pg_advisory_xact_lock(727002)');
      await db.query(`LOCK TABLE ${TABLES.map(([t]) => t).join(', ')} IN ACCESS EXCLUSIVE MODE`);
      const before = await collect(db);
      await db.query('INSERT INTO safety_snapshots(payload) VALUES ($1)', [JSON.stringify(before)]);
      await db.query('DELETE FROM safety_snapshots WHERE id NOT IN (SELECT id FROM safety_snapshots ORDER BY id DESC LIMIT 3)');
      await db.query(`TRUNCATE ${TABLES.map(([t]) => t).join(', ')}`);
      for (const [table] of TABLES) {
        if (!doc.data[table].length) continue;
        const { rowCount } = await db.query(`INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`,
          [JSON.stringify(doc.data[table])]);
        if (rowCount !== doc.data[table].length) throw new Error(`Số dòng bảng ${table} không khớp`);
      }
      for (const table of IDENTITY) {
        await db.query(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), coalesce(max(id), 0) + 1, false) FROM ${table}`);
      }
    });
  } catch (e) {
    if (e.name === 'PgError') throw new HttpError(400, `Khôi phục thất bại, dữ liệu hiện tại được giữ nguyên. Chi tiết: ${e.message}`);
    throw e;
  }
  return describe(doc);
}

const listSnapshots = async (pool) => (await pool.query(
  "SELECT id, created_at, payload->'counts' AS counts FROM safety_snapshots ORDER BY id DESC")).rows;

async function snapshotFile(pool, id) {
  const { rows } = await pool.query('SELECT payload FROM safety_snapshots WHERE id = $1', [id]);
  if (!rows.length) throw new HttpError(404, 'Không tìm thấy bản chụp');
  const doc = rows[0].payload;
  // jsonb sắp lại thứ tự khóa nên cần tính lại mã kiểm tra.
  doc.checksum = checksum(doc.data);
  return zlib.gzipSync(JSON.stringify(doc));
}

module.exports = { createBackup, parseBackup, restoreBackup, describe, listSnapshots, snapshotFile, checksum };
