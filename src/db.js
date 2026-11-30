'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('./pg');
const { GAMES } = require('./games');
const { insertQuestion } = require('./questions');

const ROOT = path.join(__dirname, '..');

async function initDatabase(url) {
  const pool = new Pool(url);
  // Một giao dịch + khóa tư vấn: hai tiến trình khởi động cùng lúc không đụng nhau.
  await pool.tx(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(727001)');
    await db.query('SET LOCAL client_min_messages = warning');
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await db.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    const dir = path.join(ROOT, 'db');
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(file)) continue;
      await db.query(fs.readFileSync(path.join(dir, file), 'utf8'));
      await db.query('INSERT INTO schema_migrations(name) VALUES ($1)', [file]);
    }
    for (const g of GAMES) {
      await db.query('INSERT INTO game_settings(code, question_count, time_limit) VALUES ($1,$2,$3) ON CONFLICT (code) DO NOTHING',
        [g.code, g.questionCount, g.timeLimit]);
    }
    // Chỉ nạp ngân hàng mẫu MỘT lần; câu đã sửa/xóa không bị ghi đè khi cập nhật website.
    const seeded = (await db.query("SELECT 1 FROM meta WHERE key = 'seeded'")).rows.length;
    if (!seeded) {
      const bank = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'questions.json'), 'utf8'));
      for (const q of bank) await insertQuestion(db, q);
      await db.query("INSERT INTO meta(key, value) VALUES ('seeded', $1)", [String(bank.length)]);
    }
  });
  return pool;
}

module.exports = { initDatabase };
