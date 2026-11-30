'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { initDatabase } = require('./db');
const { createAuth } = require('./auth');
const { HttpError } = require('./errors');
const { RoomService, rankPlayers } = require('./rooms');
const { Hub } = require('./hub');
const { GAMES, LEVELS, COMMON_RULES, gameByCode } = require('./games');
const questions = require('./questions');
const backup = require('./backup');
const { resultsXlsx } = require('./results');
const { qrSvg } = require('./qr');

const PUBLIC = path.join(__dirname, '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const PAGES = { '/': 'index.html', '/play': 'play.html', '/teacher': 'teacher.html', '/host': 'host.html' };
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
};

function send(res, status, body, type = 'application/json; charset=utf-8', headers = {}) {
  const data = Buffer.isBuffer(body) ? body : typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, { ...SECURITY, 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(data), ...headers });
  res.end(data);
}
const download = (res, buffer, name, type) => send(res, 200, buffer, type, { 'Content-Disposition': `attachment; filename="${name}"` });

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooBig = false;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { tooBig = true; chunks.length = 0; } else if (!tooBig) chunks.push(c);
    });
    req.on('end', () => (tooBig ? reject(new HttpError(413, 'Dữ liệu gửi lên quá lớn')) : resolve(Buffer.concat(chunks))));
    req.on('error', reject);
  });
}
async function readJson(req) {
  const raw = await readBody(req, 64 * 1024);
  if (!raw.length) return {};
  let value;
  try { value = JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'Dữ liệu JSON không hợp lệ'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'Dữ liệu không hợp lệ');
  return value;
}

const stamp = () => new Date(Date.now() + 7 * 3600e3).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13);

async function createApp({ databaseUrl, adminPassword, sessionSecret, publicUrl, behindRender = false }) {
  if (!databaseUrl) throw new Error('Thiếu biến môi trường DATABASE_URL');
  if (!adminPassword || adminPassword.length < 8) throw new Error('ADMIN_PASSWORD phải có ít nhất 8 ký tự');
  const pool = await initDatabase(databaseUrl);
  const auth = createAuth({ password: adminPassword, secret: sessionSecret });
  const rooms = new RoomService(pool);
  const hub = new Hub(rooms);
  rooms.onChange = (code) => hub.publish(code);
  await rooms.restoreTimers();
  let restoring = false;
  const soloLog = new Map();

  // Địa chỉ người dùng để giới hạn số lần thử. Chỉ tin tiêu đề của CDN khi chạy sau Render;
  // không dùng X-Forwarded-For vì người gửi có thể giả mạo.
  const clientIp = (req) => (behindRender && (req.headers['cf-connecting-ip'] || req.headers['true-client-ip'])) || req.socket.remoteAddress;
  const baseUrl = (req) => {
    if (publicUrl) return publicUrl.replace(/\/+$/, '');
    const proto = req.headers['x-forwarded-proto']?.split(',')[0] || 'http';
    const host = String(req.headers.host || 'localhost');
    if (!/^[\w.\-:[\]]+$/.test(host)) throw new HttpError(400, 'Tên máy chủ không hợp lệ');
    return `${proto}://${host}`;
  };

  const routes = [];
  const route = (method, pattern, handler) => {
    const re = new RegExp(`^${pattern.replace(/:code/g, '(\\d{6})').replace(/:id/g, '(\\d{1,9})').replace(/:game/g, '(G[1-5])')}$`);
    routes.push({ method, re, admin: pattern.startsWith('/api/admin/') && pattern !== '/api/admin/login', handler });
  };

  const gameList = async () => {
    const config = new Map((await pool.query('SELECT * FROM game_settings')).rows.map((r) => [r.code, r]));
    const counts = new Map((await pool.query('SELECT game_code, count(*) AS n FROM questions GROUP BY game_code')).rows.map((r) => [r.game_code, r.n]));
    return GAMES.map((g) => ({ ...g, enabled: config.get(g.code).enabled, questionCount: config.get(g.code).question_count,
      timeLimit: config.get(g.code).time_limit, bankSize: counts.get(g.code) || 0 }));
  };

  // ---------- Công khai / học sinh ----------
  route('GET', '/healthz', async ({ res }) => {
    try { await pool.query('SELECT 1'); send(res, 200, { ok: true }); } catch { send(res, 503, { ok: false }); }
  });
  route('GET', '/api/games', async ({ res }) => send(res, 200, { games: await gameList(), rules: COMMON_RULES, levels: LEVELS }));
  route('POST', '/api/solo', async ({ req, res }) => {
    const body = await readJson(req);
    const ip = clientIp(req);
    const now = Date.now();
    const recent = (soloLog.get(ip) || []).filter((t) => now - t < 600000);
    if (recent.length >= 150) throw new HttpError(429, 'Tạo quá nhiều lượt tự luyện, hãy thử lại sau');
    if (soloLog.size > 5000) soloLog.clear();
    soloLog.set(ip, [...recent, now]);
    if (!String(body.name || '').trim()) throw new HttpError(400, 'Hãy nhập họ tên');
    const games = Array.isArray(body.games) ? body.games : [];
    const title = games.length > 1 ? 'Tự luyện: Hành trình liên hoàn' : `Tự luyện: ${gameByCode[games[0]]?.name || ''}`;
    const room = await rooms.create({ mode: 'solo', games, lessons: body.lessons, title });
    const joined = await rooms.join(room.code, body.name, body.className, { solo: true });
    await rooms.action(room.code, 'start');
    send(res, 201, { code: room.code, token: joined.token });
  });
  route('GET', '/api/rooms/:code', async ({ res, params }) => {
    const r = await rooms.getRoom(params[0]);
    send(res, 200, { code: r.code, title: r.title, status: r.status, mode: r.mode });
  });
  route('POST', '/api/rooms/:code/join', async ({ req, res, params }) => {
    const body = await readJson(req);
    const joined = await rooms.join(params[0], body.name, body.className);
    send(res, 201, { token: joined.token });
  });
  route('GET', '/api/rooms/:code/state', async ({ req, res, params }) => {
    const room = await rooms.getRoom(params[0]);
    const player = await rooms.player(room, req.headers['x-player-token']);
    send(res, 200, rooms.playerView(await rooms.load(params[0]), player.id));
  });
  route('GET', '/api/rooms/:code/stream', async ({ req, res, params, url }) => {
    const room = await rooms.getRoom(params[0]);
    const player = await rooms.player(room, url.searchParams.get('token'));
    await hub.subscribe(req, res, params[0], { playerId: player.id }, SECURITY);
  });
  route('POST', '/api/rooms/:code/answer', async ({ req, res, params }) => {
    const b = await readJson(req);
    await rooms.answer(params[0], b.token, b.idx, b.choice);
    send(res, 200, { ok: true });
  });
  route('POST', '/api/rooms/:code/solo', async ({ req, res, params }) => {
    const b = await readJson(req);
    await rooms.soloAction(params[0], b.token, b.action, b.idx);
    send(res, 200, { ok: true });
  });

  // ---------- Giáo viên ----------
  route('POST', '/api/admin/login', async ({ req, res }) => {
    const { password } = await readJson(req);
    send(res, 200, { ok: true }, undefined, { 'Set-Cookie': auth.login(req, clientIp(req), password) });
  });
  route('POST', '/api/admin/logout', async ({ req, res }) => send(res, 200, { ok: true }, undefined, { 'Set-Cookie': auth.logout(req) }));
  route('GET', '/api/admin/me', async ({ res }) => send(res, 200, { ok: true }));

  route('GET', '/api/admin/rooms', async ({ res, url }) => {
    const mode = url.searchParams.get('mode') === 'solo' ? 'solo' : 'live';
    const { rows } = await pool.query(
      `SELECT r.code, r.title, r.mode, r.status, r.current_idx, r.games, r.created_at, r.finished_at,
              (SELECT count(*) FROM players p WHERE p.room_id = r.id) AS players,
              (SELECT string_agg(p.name, ', ') FROM players p WHERE p.room_id = r.id AND r.mode = 'solo') AS solo_name,
              (SELECT count(*) FROM room_questions q WHERE q.room_id = r.id) AS total
       FROM rooms r WHERE r.mode = $1 ORDER BY r.id DESC LIMIT 300`, [mode]);
    send(res, 200, { rooms: rows });
  });
  route('POST', '/api/admin/rooms', async ({ req, res }) => send(res, 201, await rooms.create({ ...(await readJson(req)), mode: 'live' })));
  route('GET', '/api/admin/rooms/:code', async ({ req, res, params }) => {
    const data = await rooms.load(params[0]);
    send(res, 200, { ...rooms.hostView(data), joinUrl: `${baseUrl(req)}/play?room=${params[0]}` });
  });
  route('GET', '/api/admin/rooms/:code/stream', async ({ req, res, params }) => {
    await rooms.getRoom(params[0]);
    await hub.subscribe(req, res, params[0], { host: true, joinUrl: `${baseUrl(req)}/play?room=${params[0]}` }, SECURITY);
  });
  route('GET', '/api/admin/rooms/:code/qr.svg', async ({ req, res, params }) => {
    await rooms.getRoom(params[0]);
    send(res, 200, qrSvg(`${baseUrl(req)}/play?room=${params[0]}`), 'image/svg+xml');
  });
  route('POST', '/api/admin/rooms/:code/action', async ({ req, res, params }) => {
    const b = await readJson(req);
    await rooms.action(params[0], b.action, { idx: b.idx });
    send(res, 200, { ok: true });
  });
  route('GET', '/api/admin/rooms/:code/results.xlsx', async ({ res, params }) =>
    download(res, resultsXlsx(await rooms.load(params[0])), `ket-qua-phong-${params[0]}.xlsx`, XLSX));
  route('DELETE', '/api/admin/rooms/:code', async ({ res, params }) => {
    await rooms.lock(params[0], async () => {
      await rooms.getRoom(params[0]);
      rooms.unschedule(params[0]);
      await pool.query('DELETE FROM rooms WHERE code = $1', [params[0]]);
    });
    hub.close(params[0]);
    send(res, 200, { ok: true });
  });

  route('GET', '/api/admin/questions', async ({ res }) => send(res, 200, { questions: await questions.allQuestions(pool) }));
  route('POST', '/api/admin/questions', async ({ req, res }) => send(res, 201, await questions.saveOne(pool, null, await readJson(req))));
  route('PUT', '/api/admin/questions/:id', async ({ req, res, params }) => send(res, 200, await questions.saveOne(pool, Number(params[0]), await readJson(req))));
  route('DELETE', '/api/admin/questions/:id', async ({ res, params }) => {
    const r = await pool.query('DELETE FROM questions WHERE id = $1', [Number(params[0])]);
    if (!r.rowCount) throw new HttpError(404, 'Không tìm thấy câu hỏi');
    send(res, 200, { ok: true });
  });
  route('GET', '/api/admin/questions/template.xlsx', async ({ res }) => download(res, questions.templateXlsx(), 'Mau-nhap-cau-hoi.xlsx', XLSX));
  route('GET', '/api/admin/questions/export.xlsx', async ({ res }) =>
    download(res, questions.exportXlsx(await questions.allQuestions(pool)), `ngan-hang-cau-hoi-${stamp()}.xlsx`, XLSX));
  route('POST', '/api/admin/questions/import', async ({ req, res, url }) => {
    const file = await readBody(req, 8 * 1024 * 1024);
    send(res, 200, await questions.importXlsx(pool, file, url.searchParams.get('dryRun') === '1'));
  });

  route('PUT', '/api/admin/games/:game', async ({ req, res, params }) => {
    const b = await readJson(req);
    const ok = (n, a, z) => Number.isInteger(n) && n >= a && n <= z;
    if (typeof b.enabled !== 'boolean' || !ok(b.questionCount, 1, 100) || !ok(b.timeLimit, 5, 300)) {
      throw new HttpError(400, 'Số câu từ 1 đến 100, thời gian từ 5 đến 300 giây');
    }
    await pool.query('UPDATE game_settings SET enabled = $2, question_count = $3, time_limit = $4 WHERE code = $1',
      [params[0], b.enabled, b.questionCount, b.timeLimit]);
    send(res, 200, { ok: true });
  });

  route('GET', '/api/admin/backup', async ({ res }) =>
    download(res, await backup.createBackup(pool), `sao-luu-pta-${stamp()}.json.gz`, 'application/gzip'));
  route('POST', '/api/admin/backup/preview', async ({ req, res }) => {
    const doc = backup.parseBackup(await readBody(req, 60 * 1024 * 1024));
    const current = (await pool.query('SELECT (SELECT count(*) FROM questions) AS questions, (SELECT count(*) FROM rooms) AS rooms, (SELECT count(*) FROM players) AS players, (SELECT count(*) FROM answers) AS answers')).rows[0];
    send(res, 200, { ...backup.describe(doc), checksum: doc.checksum, current });
  });
  route('POST', '/api/admin/backup/restore', async ({ req, res }) => {
    const raw = await readBody(req, 60 * 1024 * 1024);
    if (req.headers['x-confirm'] !== 'KHOI PHUC') throw new HttpError(400, 'Chưa xác nhận. Hãy gõ KHOI PHUC để đồng ý thay thế dữ liệu.');
    const doc = backup.parseBackup(raw);
    if (restoring) throw new HttpError(409, 'Đang có một lần khôi phục khác');
    restoring = true;
    try {
      rooms.clearTimers();
      const result = await backup.restoreBackup(pool, doc);
      hub.closeAll();
      send(res, 200, { ok: true, ...result });
    } finally {
      restoring = false;
      await rooms.restoreTimers();
    }
  });
  route('GET', '/api/admin/backup/snapshots', async ({ res }) => send(res, 200, { snapshots: await backup.listSnapshots(pool) }));
  route('GET', '/api/admin/backup/snapshots/:id', async ({ res, params }) =>
    download(res, await backup.snapshotFile(pool, Number(params[0])), `truoc-khoi-phuc-${params[0]}.json.gz`, 'application/gzip'));

  function serveStatic(res, pathname) {
    const rel = PAGES[pathname] || (/^\/(css|js)\/[\w-]+\.(css|js)$/.test(pathname) ? pathname.slice(1) : null);
    if (!rel) throw new HttpError(404, 'Không tìm thấy trang');
    const file = path.join(PUBLIC, rel);
    if (!fs.existsSync(file)) throw new HttpError(404, 'Không tìm thấy trang');
    send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)], { 'Cache-Control': 'no-cache' });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://local');
      const method = req.method === 'HEAD' ? 'GET' : req.method;
      for (const r of routes) {
        const m = r.method === method && url.pathname.match(r.re);
        if (!m) continue;
        if (r.admin && !auth.isAdmin(req)) throw new HttpError(401, 'Cần đăng nhập giáo viên');
        // Chống giả mạo yêu cầu chéo trang: thao tác ghi của giáo viên phải do chính website gửi.
        if (url.pathname.startsWith('/api/admin/') && method !== 'GET' && req.headers['x-requested-with'] !== 'pta') {
          throw new HttpError(403, 'Yêu cầu không hợp lệ');
        }
        if (restoring && url.pathname.startsWith('/api/')) throw new HttpError(503, 'Hệ thống đang khôi phục dữ liệu, vui lòng đợi');
        await r.handler({ req, res, url, params: m.slice(1) });
        return;
      }
      if (method === 'GET') return serveStatic(res, url.pathname);
      throw new HttpError(404, 'Không tìm thấy');
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      if (res.headersSent) return res.end();
      send(res, status, { error: status === 500 ? 'Máy chủ gặp lỗi, vui lòng thử lại' : e.message });
    }
  });

  return {
    server, pool, rooms,
    async close() {
      rooms.clearTimers();
      hub.stop();
      await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
      await pool.end();
    },
  };
}

module.exports = { createApp, rankPlayers };
