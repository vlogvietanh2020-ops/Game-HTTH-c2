'use strict';
// Tiện ích dùng chung. Mọi nội dung đưa vào trang đều qua textContent (chống chèn mã).
const LETTERS = ['A', 'B', 'C', 'D'];
const SHAPES = ['▲', '◆', '●', '■'];

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') Object.assign(el.style, v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const $app = () => document.getElementById('app');
const mount = (...nodes) => $app().replaceChildren(...nodes.flat().filter(Boolean));

async function api(url, { method = 'GET', body, raw, headers = {} } = {}) {
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: { 'X-Requested-With': 'pta', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(raw ? { 'Content-Type': 'application/octet-stream' } : {}), ...headers },
      body: raw || (body ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw Object.assign(new Error('Không kết nối được máy chủ. Hãy kiểm tra mạng.'), { status: 0 });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Lỗi ${res.status}`), { status: res.status });
  return data;
}

function toast(message, kind = 'info') {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: `toast ${kind}`, role: 'status' }, message);
  document.body.append(el);
  setTimeout(() => el.remove(), 4500);
}

// Chạy thao tác bất đồng bộ từ nút bấm: khóa nút, báo lỗi rõ ràng.
const run = (fn) => async (event) => {
  event?.preventDefault?.();
  const button = event?.submitter || (event?.currentTarget?.tagName === 'BUTTON' ? event.currentTarget : null);
  if (button) button.disabled = true;
  try { await fn(event); } catch (e) { toast(e.message, 'error'); } finally { if (button) button.disabled = false; }
};

const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* chế độ riêng tư */ } },
  del(key) { try { localStorage.removeItem(key); } catch { /* bỏ qua */ } },
};

// Đồng hồ đếm ngược dựa trên thời gian còn lại do máy chủ gửi (không phụ thuộc giờ của thiết bị).
const clock = { end: 0, limit: 1, paused: null };
function syncClock(s) {
  clock.limit = s.limitMs || 1;
  clock.paused = s.status === 'question' ? null : s.remainingMs;
  clock.end = performance.now() + s.remainingMs;
}
function timerNode() { return h('div', { class: 'timer' }, h('span', { class: 'timer-num' }), h('div', { class: 'timer-bar' }, h('i'))); }
function tickClock() {
  const left = clock.paused ?? Math.max(0, clock.end - performance.now());
  for (const t of document.querySelectorAll('.timer')) {
    t.querySelector('.timer-num').textContent = Math.ceil(left / 1000);
    t.querySelector('i').style.width = `${(left / clock.limit) * 100}%`;
    t.classList.toggle('low', left < 6000);
  }
}
setInterval(tickClock, 200);

// Nhận trạng thái thời gian thực; tự nối lại khi mất mạng.
function liveStream(url, onState, onProblem) {
  let source;
  let closed = false;
  const open = () => {
    source = new EventSource(url);
    source.addEventListener('state', (e) => { document.body.classList.remove('offline'); onState(JSON.parse(e.data)); });
    source.onerror = () => {
      if (closed) return;
      document.body.classList.add('offline');
      if (source.readyState === EventSource.CLOSED) { onProblem?.(); setTimeout(() => !closed && open(), 3000); }
    };
  };
  open();
  return () => { closed = true; source.close(); };
}

const fmtSeconds = (ms) => `${(ms / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} s`;
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('vi-VN') : '');

function table(headers, rows, cls = '') {
  return h('div', { class: 'table-wrap' }, h('table', { class: cls },
    h('thead', {}, h('tr', {}, headers.map((x) => h('th', {}, x)))),
    h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x) => h('td', {}, x)))))));
}

const boardTable = (list) => (list.length
  ? table(['Hạng', 'Họ và tên', 'Lớp', 'Điểm', 'Câu đúng', 'Thời gian đúng'],
    list.map((r) => [r.rank, r.name, r.className, r.score, r.correct, fmtSeconds(r.timeMs)]), 'board')
  : h('p', { class: 'muted' }, 'Chưa có người chơi.'));

function reviewList(items, mine) {
  return items.map((q, i) => h('details', { class: 'review', open: i === 0 },
    h('summary', {}, mine ? h('b', { class: q.isCorrect ? 'ok' : 'no' }, q.isCorrect ? '✔ ' : '✘ ') : null, `Câu ${i + 1}. ${q.content}`),
    h('ul', {}, q.options.map((o, c) => h('li', { class: c === q.correct ? 'ok' : (mine && c === q.choice ? 'no' : '') },
      `${LETTERS[c]}. ${o}`, c === q.correct ? ' — đáp án đúng' : '', mine && c === q.choice ? ' (em chọn)' : '',
      !mine && q.distribution ? ` · ${q.distribution[c]} lượt chọn` : ''))),
    mine ? h('p', { class: 'muted' }, q.choice === null ? 'Em không trả lời câu này.' : `Điểm: ${q.points}`) : h('p', { class: 'muted' }, `Đúng ${q.correctCount}/${q.answered} lượt trả lời`),
    h('p', { class: 'why' }, h('b', {}, 'Lời giải: '), q.explanation)));
}
