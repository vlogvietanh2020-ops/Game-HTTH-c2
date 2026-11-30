'use strict';
const crypto = require('node:crypto');
const { GAMES, LEVELS, POINTS, gameByCode } = require('./games');
const { HttpError } = require('./errors');

const GRACE_MS = 700; // bù độ trễ mạng khi đáp án gửi sát giờ
const MAX_PLAYERS = 200;
const LETTERS = ['A', 'B', 'C', 'D'];

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const cleanName = (s, max) => String(s ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const intIn = (v, min, max, fallback) => {
  if (v === undefined || v === null || v === '') return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `Giá trị phải là số nguyên từ ${min} đến ${max}`);
  return n;
};

// Phương án kiểu "Cả A và B", "Tất cả đều đúng" thì giữ nguyên thứ tự.
const ORDER_BOUND = /(tất cả|cả [abcd]\b|đáp án|phương án|ý trên|câu trên)/i;

function snapshotOf(q, timeLimit) {
  const options = [q.option_a, q.option_b, q.option_c, q.option_d];
  const order = [0, 1, 2, 3];
  if (!options.some((o) => ORDER_BOUND.test(o))) shuffle(order);
  return {
    questionId: q.id, game: q.game_code, lesson: q.lesson, level: q.level, content: q.content,
    options: order.map((i) => options[i]), correct: order.indexOf(LETTERS.indexOf(q.correct)),
    explanation: q.explanation, timeLimit, points: POINTS[q.level],
  };
}

// Xếp hạng: điểm ↓, số câu đúng ↓, tổng thời gian trả lời đúng ↑; bằng nhau thì đồng hạng.
function rankPlayers(players, answers, maxIdx = Infinity) {
  const table = new Map(players.map((p) => [p.id, { id: p.id, name: p.name, className: p.class_name, score: 0, correct: 0, timeMs: 0 }]));
  for (const a of answers) {
    const row = table.get(a.player_id);
    if (!row || a.idx > maxIdx || !a.is_correct) continue;
    row.score += a.points; row.correct += 1; row.timeMs += a.response_ms;
  }
  const cmp = (x, y) => y.score - x.score || y.correct - x.correct || x.timeMs - y.timeMs;
  const list = [...table.values()].sort((x, y) => cmp(x, y) || x.name.localeCompare(y.name, 'vi'));
  list.forEach((r, i) => { r.rank = i && cmp(r, list[i - 1]) === 0 ? list[i - 1].rank : i + 1; });
  return list;
}

class RoomService {
  constructor(pool) {
    this.pool = pool;
    this.locks = new Map();
    this.timers = new Map();
    this.onChange = () => {};
  }

  // Mỗi phòng xử lý tuần tự để tránh bấm đúp / gửi đáp án đúng lúc chuyển câu.
  lock(code, fn) {
    const prev = this.locks.get(code) || Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    this.locks.set(code, next);
    next.catch(() => {}).finally(() => { if (this.locks.get(code) === next) this.locks.delete(code); });
    return next;
  }

  async getRoom(code) {
    const { rows } = await this.pool.query('SELECT * FROM rooms WHERE code = $1', [String(code)]);
    if (!rows.length) throw new HttpError(404, 'Không tìm thấy phòng chơi');
    return rows[0];
  }

  async create({ title, mode = 'live', games, settings = {}, lessons, levels, autoClose = true }) {
    const config = new Map((await this.pool.query('SELECT * FROM game_settings')).rows.map((r) => [r.code, r]));
    const selected = GAMES.map((g) => g.code).filter((c) => Array.isArray(games) && games.includes(c));
    if (!selected.length) throw new HttpError(400, 'Hãy chọn ít nhất một trò chơi');
    const lessonSet = Array.isArray(lessons) && lessons.length ? lessons.map(Number) : null;
    const levelSet = Array.isArray(levels) && levels.length ? levels.filter((l) => LEVELS.includes(l)) : null;
    const picked = [];
    const summary = [];
    for (const code of selected) {
      const c = config.get(code);
      const g = gameByCode[code];
      if (!c.enabled) throw new HttpError(400, `Trò chơi "${g.name}" đang tắt`);
      const count = intIn(settings[code]?.questionCount, 1, 100, c.question_count);
      const time = intIn(settings[code]?.timeLimit, 5, 300, c.time_limit);
      let pool = (await this.pool.query('SELECT * FROM questions WHERE game_code = $1', [code])).rows;
      // Bộ lọc bài chỉ áp dụng cho trò chơi có nhiều bài (G5).
      if (lessonSet && g.lessons.length > 1 && g.lessons.some((l) => lessonSet.includes(l))) pool = pool.filter((q) => lessonSet.includes(q.lesson));
      if (levelSet?.length) pool = pool.filter((q) => levelSet.includes(q.level));
      if (!pool.length) throw new HttpError(400, `Trò chơi "${g.name}" không có câu hỏi phù hợp bộ lọc`);
      const chosen = shuffle(pool).slice(0, count);
      picked.push(...chosen.map((q) => snapshotOf(q, time)));
      summary.push({ code, count: chosen.length, requested: count, timeLimit: time });
    }
    const name = cleanName(title, 120) || (selected.length > 1 ? 'Hành trình chinh phục bảng tuần hoàn' : gameByCode[selected[0]].name);
    for (let attempt = 0; attempt < 10; attempt++) {
      const code = String(crypto.randomInt(100000, 1000000));
      try {
        await this.pool.tx(async (db) => {
          const { rows } = await db.query(
            "INSERT INTO rooms(code,title,mode,games,status,auto_close) VALUES ($1,$2,$3,$4,'lobby',$5) RETURNING id",
            [code, name, mode, JSON.stringify(summary), autoClose !== false]);
          await db.query(
            'INSERT INTO room_questions(room_id, idx, snapshot) SELECT $1, (ord-1)::int, value FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS t(value, ord)',
            [rows[0].id, JSON.stringify(picked)]);
        });
        return { code, games: summary, total: picked.length };
      } catch (e) {
        if (!(e.code === '23505' && e.constraint === 'rooms_code_key')) throw e;
      }
    }
    throw new HttpError(503, 'Không tạo được mã phòng, hãy thử lại');
  }

  async join(code, name, className, { solo = false } = {}) {
    const n = cleanName(name, 40);
    const cls = cleanName(className, 20);
    if (!n) throw new HttpError(400, 'Hãy nhập họ tên');
    const result = await this.lock(code, async () => {
      const room = await this.getRoom(code);
      if ((room.mode === 'solo') !== solo) throw new HttpError(403, 'Phòng này không cho phép tham gia');
      if (room.status === 'finished') throw new HttpError(409, 'Trò chơi đã kết thúc');
      const count = (await this.pool.query('SELECT count(*) AS n FROM players WHERE room_id = $1', [room.id])).rows[0].n;
      if (count >= MAX_PLAYERS) throw new HttpError(409, 'Phòng đã đủ người');
      const token = crypto.randomBytes(24).toString('base64url');
      try {
        const { rows } = await this.pool.query(
          'INSERT INTO players(room_id,name,class_name,token_hash) VALUES ($1,$2,$3,$4) RETURNING id',
          [room.id, n, cls, sha(token)]);
        return { token, playerId: rows[0].id };
      } catch (e) {
        if (e.code === '23505') throw new HttpError(409, 'Tên này đã có trong phòng. Hãy thêm họ đệm hoặc số thứ tự (hoặc mở lại bằng trình duyệt đã dùng để vào phòng).');
        throw e;
      }
    });
    this.onChange(code);
    return result;
  }

  async player(room, token) {
    const { rows } = await this.pool.query('SELECT * FROM players WHERE room_id = $1 AND token_hash = $2', [room.id, sha(String(token || ''))]);
    if (!rows.length) throw new HttpError(401, 'Phiên tham gia không hợp lệ, hãy vào lại phòng');
    return rows[0];
  }

  async questionAt(roomId, idx) {
    const { rows } = await this.pool.query('SELECT snapshot FROM room_questions WHERE room_id = $1 AND idx = $2', [roomId, idx]);
    return rows[0]?.snapshot;
  }

  schedule(code, deadline) {
    clearTimeout(this.timers.get(code));
    const t = setTimeout(() => {
      this.expire(code).catch((e) => {
        console.error('Lỗi đóng câu hỏi:', e.message);
        this.schedule(code, Date.now() + 3000);
      });
    }, Math.max(0, deadline + GRACE_MS - Date.now()) + 20);
    t.unref?.();
    this.timers.set(code, t);
  }

  unschedule(code) { clearTimeout(this.timers.get(code)); this.timers.delete(code); }

  clearTimers() { for (const code of [...this.timers.keys()]) this.unschedule(code); }

  // Sau khi máy chủ khởi động lại hoặc khôi phục dữ liệu: dựng lại đồng hồ từ CSDL.
  async restoreTimers() {
    this.clearTimers();
    const { rows } = await this.pool.query("SELECT code, deadline_ms FROM rooms WHERE status = 'question'");
    rows.forEach((r) => this.schedule(r.code, r.deadline_ms));
  }

  expire(code) {
    return this.lock(code, async () => {
      const { rows } = await this.pool.query('SELECT * FROM rooms WHERE code = $1', [code]);
      const room = rows[0];
      if (!room || room.status !== 'question') return;
      if (Date.now() < room.deadline_ms + GRACE_MS) return this.schedule(code, room.deadline_ms);
      await this.pool.query("UPDATE rooms SET status = 'reveal', remaining_ms = 0, deadline_ms = NULL WHERE id = $1", [room.id]);
      this.unschedule(code);
      this.onChange(code);
    });
  }

  async openQuestion(room, idx) {
    const q = await this.questionAt(room.id, idx);
    if (!q) return this.finish(room);
    const ms = q.timeLimit * 1000;
    const deadline = Date.now() + ms;
    await this.pool.query("UPDATE rooms SET status = 'question', current_idx = $2, deadline_ms = $3, remaining_ms = NULL WHERE id = $1", [room.id, idx, deadline]);
    this.schedule(room.code, deadline);
  }

  async finish(room) {
    await this.pool.query("UPDATE rooms SET status = 'finished', deadline_ms = NULL, remaining_ms = NULL, finished_at = now() WHERE id = $1", [room.id]);
    this.unschedule(room.code);
  }

  // expect = { status, idx } mà người bấm đang nhìn thấy; lệch nghĩa là thao tác cũ => bỏ qua.
  async action(code, action, expect) {
    await this.lock(code, async () => {
      const room = await this.getRoom(code);
      if (expect && Number.isInteger(expect.idx) && expect.idx !== room.current_idx) throw new HttpError(409, 'Màn hình đã thay đổi, hãy thử lại');
      const need = (...states) => { if (!states.includes(room.status)) throw new HttpError(409, 'Thao tác không phù hợp với trạng thái hiện tại'); };
      if (action === 'start') { need('lobby'); await this.openQuestion(room, 0); }
      else if (action === 'pause') {
        need('question');
        const remaining = Math.max(0, room.deadline_ms - Date.now());
        await this.pool.query("UPDATE rooms SET status = 'paused', remaining_ms = $2, deadline_ms = NULL WHERE id = $1", [room.id, remaining]);
        this.unschedule(code);
      } else if (action === 'resume') {
        need('paused');
        const deadline = Date.now() + room.remaining_ms;
        await this.pool.query("UPDATE rooms SET status = 'question', deadline_ms = $2, remaining_ms = NULL WHERE id = $1", [room.id, deadline]);
        this.schedule(code, deadline);
      } else if (action === 'close') {
        need('question', 'paused');
        await this.pool.query("UPDATE rooms SET status = 'reveal', deadline_ms = NULL, remaining_ms = 0 WHERE id = $1", [room.id]);
        this.unschedule(code);
      } else if (action === 'next') { need('reveal'); await this.openQuestion(room, room.current_idx + 1); }
      else if (action === 'end') { need('lobby', 'question', 'paused', 'reveal'); await this.finish(room); }
      else throw new HttpError(400, 'Thao tác không hợp lệ');
    });
    this.onChange(code);
  }

  async answer(code, token, idx, choice) {
    await this.lock(code, async () => {
      const room = await this.getRoom(code);
      const player = await this.player(room, token);
      if (room.status !== 'question' || room.current_idx !== idx) throw new HttpError(409, 'Câu hỏi này đã đóng hoặc đang tạm dừng');
      const now = Date.now();
      if (now > room.deadline_ms + GRACE_MS) throw new HttpError(409, 'Đã hết thời gian trả lời');
      if (!Number.isInteger(choice) || choice < 0 || choice > 3) throw new HttpError(400, 'Phương án không hợp lệ');
      const q = await this.questionAt(room.id, idx);
      const limit = q.timeLimit * 1000;
      const elapsed = Math.min(limit, Math.max(0, limit - (room.deadline_ms - now)));
      const ok = choice === q.correct;
      const inserted = await this.pool.query(
        'INSERT INTO answers(room_id,idx,player_id,choice,is_correct,points,response_ms) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (player_id, idx) DO NOTHING',
        [room.id, idx, player.id, choice, ok, ok ? q.points : 0, Math.round(elapsed)]);
      if (!inserted.rowCount) throw new HttpError(409, 'Em đã gửi đáp án cho câu này');
      if (room.auto_close) {
        const { rows } = await this.pool.query(
          'SELECT (SELECT count(*) FROM players WHERE room_id = $1) AS players, (SELECT count(*) FROM answers WHERE room_id = $1 AND idx = $2) AS answered',
          [room.id, idx]);
        if (rows[0].answered >= rows[0].players) {
          await this.pool.query("UPDATE rooms SET status = 'reveal', deadline_ms = NULL, remaining_ms = 0 WHERE id = $1", [room.id]);
          this.unschedule(code);
        }
      }
    });
    this.onChange(code);
  }

  async soloAction(code, token, action, idx) {
    const room = await this.getRoom(code);
    if (room.mode !== 'solo') throw new HttpError(403, 'Chỉ giáo viên được điều khiển phòng này');
    await this.player(room, token);
    if (!['next', 'end', 'pause', 'resume'].includes(action)) throw new HttpError(400, 'Thao tác không hợp lệ');
    await this.action(code, action, { idx });
  }

  // Đọc toàn bộ dữ liệu một phòng trong một lần, rồi dựng góc nhìn cho từng người.
  async load(code) {
    const room = await this.getRoom(code);
    const [q, p, a] = await Promise.all([
      this.pool.query('SELECT idx, snapshot FROM room_questions WHERE room_id = $1 ORDER BY idx', [room.id]),
      this.pool.query('SELECT id, name, class_name FROM players WHERE room_id = $1 ORDER BY id', [room.id]),
      this.pool.query('SELECT * FROM answers WHERE room_id = $1', [room.id]),
    ]);
    return { room, questions: q.rows.map((r) => r.snapshot), players: p.rows, answers: a.rows };
  }

  base(data) {
    const { room, questions } = data;
    const idx = room.current_idx;
    const q = idx >= 0 ? questions[idx] : null;
    const remaining = room.status === 'question' ? Math.max(0, room.deadline_ms - Date.now())
      : room.status === 'paused' ? room.remaining_ms : 0;
    return {
      code: room.code, title: room.title, mode: room.mode, status: room.status, idx, total: questions.length,
      games: room.games.map((g) => g.code), playerCount: data.players.length,
      remainingMs: Math.round(remaining), limitMs: q ? q.timeLimit * 1000 : 0,
      question: q && room.status !== 'finished'
        ? { game: q.game, lesson: q.lesson, level: q.level, points: q.points, content: q.content, options: q.options,
          ...(room.status === 'reveal' ? { correct: q.correct, explanation: q.explanation } : {}) }
        : null,
    };
  }

  // Số câu đã công bố đáp án: không tính câu đang mở để tránh lộ đúng/sai.
  revealedIdx({ room }) {
    return ['question', 'paused'].includes(room.status) ? room.current_idx - 1 : room.current_idx;
  }

  hostView(data) {
    const view = this.base(data);
    const { room, answers, questions, players } = data;
    const current = answers.filter((a) => a.idx === room.current_idx);
    view.answeredCount = current.length;
    view.players = players.map((p) => ({ name: p.name, className: p.class_name, answered: current.some((a) => a.player_id === p.id) }));
    view.leaderboard = rankPlayers(players, answers, this.revealedIdx(data));
    if (room.status === 'reveal') view.distribution = [0, 1, 2, 3].map((c) => current.filter((a) => a.choice === c).length);
    if (room.status === 'finished') {
      view.review = questions.slice(0, room.current_idx + 1).map((q, i) => {
        const list = answers.filter((a) => a.idx === i);
        return { ...q, distribution: [0, 1, 2, 3].map((c) => list.filter((a) => a.choice === c).length), correctCount: list.filter((a) => a.is_correct).length, answered: list.length };
      });
    }
    return view;
  }

  playerView(data, playerId, board) {
    const view = this.base(data);
    const { room, answers, questions } = data;
    const revealed = this.revealedIdx(data);
    board = board || rankPlayers(data.players, answers, revealed);
    const mine = new Map(answers.filter((a) => a.player_id === playerId).map((a) => [a.idx, a]));
    view.me = board.find((r) => r.id === playerId);
    const my = mine.get(room.current_idx);
    view.myChoice = my ? my.choice : null;
    if (room.status === 'reveal') view.result = { answered: !!my, isCorrect: !!my?.is_correct, points: my?.points || 0 };
    view.progress = Object.fromEntries(room.games.map((g) => {
      const idxs = questions.map((q, i) => (q.game === g.code ? i : -1)).filter((i) => i >= 0);
      return [g.code, { total: idxs.length, correct: idxs.filter((i) => i <= revealed && mine.get(i)?.is_correct).length }];
    }));
    if (room.status === 'finished') {
      view.leaderboard = board.slice(0, 10).map(({ id, ...r }) => ({ ...r, me: id === playerId }));
      view.review = questions.slice(0, room.current_idx + 1).map((q, i) => {
        const a = mine.get(i);
        return { game: q.game, content: q.content, options: q.options, correct: q.correct, explanation: q.explanation, choice: a ? a.choice : null, isCorrect: !!a?.is_correct, points: a?.points || 0 };
      });
    }
    if (view.me) { const { id, ...me } = view.me; view.me = me; }
    return view;
  }
}

module.exports = { RoomService, rankPlayers, snapshotOf, LETTERS, GRACE_MS };
