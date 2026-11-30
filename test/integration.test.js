'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { DB, resetDb, start } = require('./helpers');
const { writeXlsx, readXlsx } = require('../src/xlsx');
const { HEADERS } = require('../src/questions');
const { checksum } = require('../src/backup');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sheet = (rows) => writeXlsx([{ name: 'CauHoi', rows: [HEADERS, ...rows] }]);
const row = (n, over = {}) => {
  const r = ['', 'G3', 6, 'Nhận biết', `Câu thử ${n}`, 'p1', 'p2', 'p3', 'p4', 'A', 'giải thích'];
  Object.entries(over).forEach(([i, v]) => { r[i] = v; });
  return r;
};

test('kiểm thử tích hợp với PostgreSQL', { skip: !DB && 'chưa đặt TEST_DATABASE_URL', timeout: 120000 }, async (t) => {
  await resetDb();
  let s = await start();
  t.after(() => s.app.close());
  const count = async (table) => (await s.app.pool.query(`SELECT count(*) AS n FROM ${table}`)).rows[0].n;
  const state = async (code) => (await s.call('GET', `/api/admin/rooms/${code}`, { expect: 200 })).data;
  const mine = async (code, token) => (await s.call('GET', `/api/rooms/${code}/state`, { admin: false, headers: { 'X-Player-Token': token }, expect: 200 })).data;
  const act = (code, action, expect = 200, idx) => s.call('POST', `/api/admin/rooms/${code}/action`, { body: { action, idx }, expect });
  const answer = (code, token, idx, choice, expect = 200) => s.call('POST', `/api/rooms/${code}/answer`, { admin: false, body: { token, idx, choice }, expect });
  const join = async (code, name) => (await s.call('POST', `/api/rooms/${code}/join`, { admin: false, body: { name, className: '10A1' }, expect: 201 })).data.token;

  await t.test('khởi tạo CSDL, nạp 120 câu một lần', async () => {
    assert.equal(await count('questions'), 120);
    await s.call('GET', '/healthz', { expect: 200 });
  });

  await t.test('trang tĩnh và chặn truy cập trái phép', async () => {
    for (const u of ['/', '/play', '/teacher', '/host', '/js/common.js', '/css/style.css']) await s.call('GET', u, { expect: 200 });
    for (const u of ['/server.js', '/js/../../server.js', '/.env', '/%2e%2e/package.json']) await s.call('GET', u, { expect: 404 });
    for (const [m, u] of [['GET', '/api/admin/questions'], ['GET', '/api/admin/backup'], ['POST', '/api/admin/rooms'], ['GET', '/api/admin/questions/export.xlsx'], ['POST', '/api/admin/backup/restore']]) {
      await s.call(m, u, { expect: 401 });
    }
    await s.call('POST', '/api/admin/login', { body: { password: 'sai' }, expect: 401 });
    await s.call('GET', '/api/admin/me', { headers: { Cookie: 'pta_session=9999999999999.gia' }, expect: 401 });
    await s.login();
    await s.call('POST', '/api/admin/rooms', { body: {}, headers: { 'X-Requested-With': 'khac' }, expect: 403 });
  });

  await t.test('Excel: mẫu, kiểm tra, từ chối toàn bộ khi có lỗi, nhập, cập nhật theo ID, xuất', async () => {
    const tpl = (await s.call('GET', '/api/admin/questions/template.xlsx', { expect: 200 })).data;
    assert.deepEqual(readXlsx(tpl)[0].rows[0], HEADERS);
    const up = (buf, dry) => s.call('POST', `/api/admin/questions/import${dry ? '?dryRun=1' : ''}`, { raw: buf, expect: 200 });
    const bad = sheet([row(1), row(2, { 1: 'G9' }), row(3, { 9: 'E' }), row(4, { 6: 'p1' }), row(1), row(5, { 0: 99999 }), row(6, { 2: 8 })]);
    const r = (await up(bad, false)).data;
    assert.equal(r.ok, false);
    assert.deepEqual([...new Set(r.errors.map((e) => e.row))], [3, 4, 5, 6, 7, 8]);
    assert.equal(await count('questions'), 120, 'không được nhập dở dang');
    const good = sheet(Array.from({ length: 150 }, (_, i) => row(i + 10)));
    assert.equal((await up(good, true)).data.imported, false);
    assert.equal(await count('questions'), 120);
    assert.equal((await up(good, false)).data.add, 150);
    assert.equal(await count('questions'), 270);
    assert.equal((await up(good, false)).data.ok, false, 'nhập lại cùng tệp bị báo trùng');
    const exported = (await s.call('GET', '/api/admin/questions/export.xlsx', { expect: 200 })).data;
    const again = (await up(exported, false)).data;
    assert.deepEqual([again.ok, again.add, again.update], [true, 0, 270]);
    await s.call('POST', '/api/admin/questions/import', { raw: Buffer.from('rac'), expect: 400 });
    await s.call('POST', '/api/admin/questions/import', { raw: writeXlsx([{ name: 'CauHoi', rows: [['Sai cột']] }]), expect: 400 });
  });

  await t.test('thêm, sửa, xóa câu hỏi', async () => {
    const q = { game_code: 'G4', lesson: 7, level: 'TH', content: 'Câu thêm tay', option_a: 'a', option_b: 'b', option_c: 'c', option_d: 'd', correct: 'b', explanation: 'x' };
    const { id } = (await s.call('POST', '/api/admin/questions', { body: q, expect: 201 })).data;
    await s.call('POST', '/api/admin/questions', { body: q, expect: 409 });
    await s.call('PUT', `/api/admin/questions/${id}`, { body: { ...q, content: 'Đã sửa' }, expect: 200 });
    await s.call('PUT', `/api/admin/questions/${id}`, { body: { ...q, lesson: 5 }, expect: 400 });
    await s.call('DELETE', `/api/admin/questions/${id}`, { expect: 200 });
    await s.call('DELETE', `/api/admin/questions/${id}`, { expect: 404 });
  });

  let liveCode;
  await t.test('phòng trình chiếu: 45 học sinh, đủ vòng đời, không lộ đáp án', async () => {
    const created = (await s.call('POST', '/api/admin/rooms', { body: { games: ['G1', 'G3'], settings: { G1: { questionCount: 2, timeLimit: 30 }, G3: { questionCount: 1, timeLimit: 30 } } }, expect: 201 })).data;
    const code = liveCode = created.code;
    assert.equal(created.total, 3);
    const qr = await s.call('GET', `/api/admin/rooms/${code}/qr.svg`, { expect: 200 });
    assert.match(String(qr.data), /^<svg/);
    const tokens = await Promise.all(Array.from({ length: 45 }, (_, i) => join(code, `Học sinh ${i + 1}`)));
    await s.call('POST', `/api/rooms/${code}/join`, { admin: false, body: { name: 'học sinh 1', className: '10a1' }, expect: 409 });

    // Luồng SSE nhận được trạng thái mới.
    const controller = new AbortController();
    const stream = await fetch(`${s.base}/api/rooms/${code}/stream?token=${tokens[0]}`, { signal: controller.signal });
    assert.match(stream.headers.get('content-type'), /event-stream/);
    let received = '';
    const reading = (async () => { try { for await (const c of stream.body) received += Buffer.from(c).toString(); } catch { /* đã hủy */ } })();

    await answer(code, tokens[0], 0, 0, 409);
    await act(code, 'start');
    await sleep(400);
    assert.match(received, /"status":"question"/);
    let host = await state(code);
    assert.equal(host.question.correct, undefined, 'đáp án không được gửi khi câu đang mở');
    assert.equal((await mine(code, tokens[0])).question.explanation, undefined);
    const key = (await s.app.pool.query('SELECT snapshot FROM room_questions q JOIN rooms r ON r.id = q.room_id WHERE r.code = $1 ORDER BY idx', [code])).rows.map((r) => r.snapshot);
    const right = key[0].correct;
    await answer(code, tokens[0], 0, right);
    await answer(code, tokens[0], 0, right, 409);
    await answer(code, tokens[1], 0, 7, 400);
    await answer(code, 'token-gia', 0, 1, 401);
    const during = await mine(code, tokens[0]);
    assert.equal(during.me.score, 0, 'điểm câu đang mở chưa công bố');
    assert.equal(during.result, undefined);

    await act(code, 'pause');
    const paused = await state(code);
    await sleep(300);
    assert.equal((await state(code)).remainingMs, paused.remainingMs, 'tạm dừng giữ nguyên thời gian');
    await answer(code, tokens[1], 0, right, 409);
    await act(code, 'resume');
    await Promise.all(tokens.slice(1).map((tk, i) => answer(code, tk, 0, i % 2 ? right : (right + 1) % 4)));
    host = await state(code);
    assert.equal(host.status, 'reveal', 'tự đóng khi tất cả đã trả lời');
    assert.equal(host.answeredCount, 45);
    assert.equal(host.distribution.reduce((a, b) => a + b), 45);
    assert.equal((await mine(code, tokens[0])).me.score, key[0].points);

    await act(code, 'next', 409, 5);
    await act(code, 'next', 200, 0);
    await act(code, 'next', 409, 0);
    assert.equal((await state(code)).idx, 1, 'bấm đúp không nhảy câu');
    await answer(code, tokens[0], 0, 1, 409);
    await act(code, 'close');
    await act(code, 'next');
    await answer(code, tokens[5], 2, key[2].correct);
    await act(code, 'end');
    const done = await state(code);
    assert.equal(done.status, 'finished');
    assert.equal(done.playerCount, 45, 'không loại người chơi');
    assert.equal(done.leaderboard.length, 45);
    assert.equal(done.review.length, 3);
    const p = await mine(code, tokens[1]);
    assert.equal(p.review.length, 3);
    assert.ok(p.review[1].explanation);
    assert.equal(p.review[1].choice, null);
    assert.ok(p.me.score >= 0);
    await s.call('POST', `/api/rooms/${code}/join`, { admin: false, body: { name: 'Muộn' }, expect: 409 });
    controller.abort();
    await reading;

    const xlsx = (await s.call('GET', `/api/admin/rooms/${code}/results.xlsx`, { expect: 200 })).data;
    const sheets = readXlsx(xlsx);
    assert.deepEqual(sheets.map((x) => x.name), ['BangXepHang', 'ChiTiet', 'CauHoi_LoiGiai', 'ThongTin']);
    assert.equal(sheets[0].rows.length, 46);
    assert.equal(sheets[1].rows.length, 1 + 45 * 3);
  });

  await t.test('hết giờ tự đóng câu, kể cả sau khi máy chủ khởi động lại', async () => {
    const { code } = (await s.call('POST', '/api/admin/rooms', { body: { games: ['G5'], settings: { G5: { questionCount: 2, timeLimit: 5 } } }, expect: 201 })).data;
    const token = await join(code, 'An');
    await join(code, 'Bình');
    await act(code, 'start');
    await answer(code, token, 0, 0);
    await s.app.close();
    s = await start();
    await s.login();
    const resumed = await state(code);
    assert.equal(resumed.status, 'question');
    assert.equal(resumed.answeredCount, 1);
    await sleep(resumed.remainingMs + 1400);
    assert.equal((await state(code)).status, 'reveal');
    await answer(code, token, 0, 1, 409);
  });

  await t.test('tự luyện: hành trình liên hoàn cả 5 trò chơi', async () => {
    const games = ['G1', 'G2', 'G3', 'G4', 'G5'];
    for (const g of games) await s.call('PUT', `/api/admin/games/${g}`, { body: { enabled: true, questionCount: 2, timeLimit: 30 }, expect: 200 });
    const { code, token } = (await s.call('POST', '/api/solo', { admin: false, body: { name: 'Tự học', games }, expect: 201 })).data;
    await s.call('POST', `/api/rooms/${code}/join`, { admin: false, body: { name: 'Người lạ' }, expect: 403 });
    const seen = [];
    for (let i = 0; i < 10; i++) {
      const v = await mine(code, token);
      assert.equal(v.status, 'question');
      seen.push(v.question.game);
      await answer(code, token, i, 0);
      assert.equal((await mine(code, token)).status, 'reveal');
      await s.call('POST', `/api/rooms/${code}/solo`, { admin: false, body: { token, action: 'next', idx: i }, expect: 200 });
    }
    assert.deepEqual(seen, games.flatMap((g) => [g, g]));
    const end = await mine(code, token);
    assert.equal(end.status, 'finished');
    assert.equal(end.review.length, 10);
    await s.call('POST', `/api/rooms/${liveCode}/solo`, { admin: false, body: { token, action: 'end', idx: 0 }, expect: 403 });
  });

  await t.test('tắt trò chơi thì không tạo được phòng', async () => {
    await s.call('PUT', '/api/admin/games/G2', { body: { enabled: false, questionCount: 5, timeLimit: 30 }, expect: 200 });
    await s.call('POST', '/api/admin/rooms', { body: { games: ['G2'] }, expect: 400 });
    await s.call('PUT', '/api/admin/games/G2', { body: { enabled: true, questionCount: 0, timeLimit: 30 }, expect: 400 });
  });

  await t.test('sao lưu, khôi phục toàn vẹn, hoàn tác khi lỗi', async () => {
    const tables = ['questions', 'rooms', 'room_questions', 'players', 'answers', 'game_settings', 'meta'];
    const counts = async () => Object.fromEntries(await Promise.all(tables.map(async (x) => [x, await count(x)])));
    const file = (await s.call('GET', '/api/admin/backup', { expect: 200 })).data;
    const before = await counts();
    const results = (await state(liveCode)).leaderboard;
    const doc = JSON.parse(zlib.gunzipSync(file));

    await s.call('DELETE', `/api/admin/rooms/${liveCode}`, { expect: 200 });
    await s.app.pool.query('DELETE FROM questions WHERE id <= 10');
    const changed = await counts();
    const preview = (await s.call('POST', '/api/admin/backup/preview', { raw: file, expect: 200 })).data;
    assert.equal(preview.counts.answers, before.answers);
    await s.call('POST', '/api/admin/backup/restore', { raw: file, expect: 400 });
    assert.deepEqual(await counts(), changed, 'chưa xác nhận thì không đổi');

    const pack = (d) => zlib.gzipSync(JSON.stringify(d));
    const restore = (buf, expect) => s.call('POST', '/api/admin/backup/restore', { raw: buf, headers: { 'X-Confirm': 'KHOI PHUC' }, expect });
    const tampered = structuredClone(doc);
    tampered.data.questions[0].content = 'bị sửa';
    await restore(pack(tampered), 400);
    await restore(file.subarray(0, file.length - 20), 400);
    // Mã kiểm tra đúng nhưng dữ liệu ở bảng CUỐI vi phạm ràng buộc: phải hoàn tác toàn bộ.
    const broken = structuredClone(doc);
    broken.data.answers[broken.data.answers.length - 1].player_id = 987654;
    broken.checksum = checksum(broken.data);
    const failed = await restore(pack(broken), 400);
    assert.match(failed.data.error, /giữ nguyên/);
    assert.deepEqual(await counts(), changed, 'lỗi giữa chừng không được thay đổi dữ liệu');

    await restore(file, 200);
    assert.deepEqual(await counts(), before);
    assert.deepEqual((await state(liveCode)).leaderboard, results);
    // Bộ đếm ID tiếp tục đúng sau khôi phục.
    const q = { game_code: 'G4', lesson: 7, level: 'TH', content: 'Sau khôi phục', option_a: 'a', option_b: 'b', option_c: 'c', option_d: 'd', correct: 'A', explanation: 'x' };
    await s.call('POST', '/api/admin/questions', { body: q, expect: 201 });
    const snaps = (await s.call('GET', '/api/admin/backup/snapshots', { expect: 200 })).data.snapshots;
    assert.equal(snaps.length, 1);
    const undo = (await s.call('GET', `/api/admin/backup/snapshots/${snaps[0].id}`, { expect: 200 })).data;
    await restore(undo, 200);
    assert.deepEqual(await counts(), changed);
    await restore(file, 200);

    // Khôi phục vào cơ sở dữ liệu hoàn toàn mới (chuyển máy chủ).
    await s.app.close();
    await resetDb();
    s = await start();
    await s.login();
    await restore(file, 200);
    assert.deepEqual(await counts(), before);
  });

  await t.test('khởi động lại (cập nhật website) không mất hay nạp đè dữ liệu', async () => {
    await s.app.pool.query("DELETE FROM questions WHERE game_code = 'G1'");
    const n = await count('questions');
    const answers = await count('answers');
    await s.app.close();
    s = await start();
    assert.equal(await count('questions'), n);
    assert.equal(await count('answers'), answers);
  });

  await t.test('giới hạn đăng nhập sai', async () => {
    for (let i = 0; i < 8; i++) await s.call('POST', '/api/admin/login', { body: { password: 'x' }, expect: 401 });
    await s.call('POST', '/api/admin/login', { body: { password: 'x' }, expect: 429 });
    // Giả mạo tiêu đề không vượt được giới hạn khi không chạy sau Render.
    await s.call('POST', '/api/admin/login', { body: { password: 'x' }, headers: { 'X-Forwarded-For': '1.2.3.4', 'CF-Connecting-IP': '1.2.3.4' }, expect: 429 });
    await s.app.close();
    s = await start({ behindRender: true });
    const wrong = (ip, expect) => s.call('POST', '/api/admin/login', { body: { password: 'x' }, headers: { 'CF-Connecting-IP': ip }, expect });
    for (let i = 0; i < 8; i++) await wrong('203.0.113.1', 401);
    await wrong('203.0.113.1', 429);
    await wrong('203.0.113.2', 401); // mỗi địa chỉ được đếm riêng
  });
});
