'use strict';
const STATUS = { lobby: 'Đang chờ', question: 'Đang chơi', paused: 'Tạm dừng', reveal: 'Đang chữa', finished: 'Đã kết thúc' };
const TABS = [['create', 'Tổ chức chơi'], ['rooms', 'Phòng & kết quả'], ['bank', 'Ngân hàng câu hỏi'], ['games', 'Trò chơi'], ['backup', 'Sao lưu & khôi phục']];
let info;

async function adminApi(url, options) {
  try { return await api(url, options); } catch (e) { if (e.status === 401 && !url.endsWith('/login')) loginView(); throw e; }
}

function loginView() {
  const password = h('input', { type: 'password', required: true, autocomplete: 'current-password' });
  mount(h('main', { class: 'phone' }, h('form', { class: 'card', onsubmit: run(async () => {
    await api('/api/admin/login', { method: 'POST', body: { password: password.value } });
    await show();
  }) }, h('h2', {}, 'Đăng nhập giáo viên'), h('label', {}, 'Mật khẩu quản trị', password), h('button', { class: 'btn primary big' }, 'Đăng nhập'), h('a', { href: '/' }, 'Về trang chủ'))));
  password.focus();
}

async function show(tab = location.hash.slice(1) || 'create') {
  if (!TABS.some(([k]) => k === tab)) tab = 'create';
  history.replaceState(null, '', `#${tab}`);
  info = await adminApi('/api/games');
  const body = h('main', { class: 'wrap' }, h('p', { class: 'loading' }, 'Đang tải…'));
  mount(h('header', { class: 'admin-head' }, h('b', {}, 'Periodic Table Adventure · Giáo viên'),
    h('nav', {}, TABS.map(([k, label]) => h('button', { class: `tab${k === tab ? ' active' : ''}`, onclick: run(() => show(k)) }, label)),
      h('button', { class: 'tab', onclick: run(async () => { await api('/api/admin/logout', { method: 'POST' }); loginView(); }) }, 'Đăng xuất'))), body);
  await VIEWS[tab](body);
}

const numberInput = (value, min, max) => h('input', { type: 'number', value, min, max, required: true });
const checkbox = (checked) => h('input', { type: 'checkbox', checked });

function modal(...content) {
  const d = h('dialog', { class: 'modal wide' }, content);
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}

const VIEWS = {
  async create(root) {
    const title = h('input', { maxLength: 120, placeholder: 'Để trống để dùng tên trò chơi, ví dụ: 10A1 – Tiết ôn tập' });
    const rows = info.games.map((g) => ({ g, on: checkbox(false), count: numberInput(g.questionCount, 1, 100), time: numberInput(g.timeLimit, 5, 300) }));
    const lessons = [8, 9].map((n) => ({ n, box: checkbox(true) }));
    const levels = info.levels.map((n) => ({ n, box: checkbox(true) }));
    const auto = checkbox(true);
    root.replaceChildren(h('form', { onsubmit: run(async () => {
      const chosen = rows.filter((r) => r.on.checked);
      const lv = levels.filter((l) => l.box.checked).map((l) => l.n);
      const ls = lessons.filter((l) => l.box.checked).map((l) => l.n);
      if (!lv.length) throw new Error('Chọn ít nhất một mức độ');
      const r = await adminApi('/api/admin/rooms', { method: 'POST', body: {
        title: title.value, games: chosen.map((x) => x.g.code), lessons: ls, levels: lv.length === levels.length ? [] : lv, autoClose: auto.checked,
        settings: Object.fromEntries(chosen.map((x) => [x.g.code, { questionCount: Number(x.count.value), timeLimit: Number(x.time.value) }])),
      } });
      const short = r.games.filter((g) => g.count < g.requested);
      if (short.length) alert(`Ngân hàng không đủ câu: ${short.map((g) => `${g.code} chỉ có ${g.count}/${g.requested} câu`).join('; ')}.`);
      location.href = `/host?room=${r.code}`;
    }) },
    h('div', { class: 'card' }, h('h2', {}, 'Tạo phòng trình chiếu'), h('label', {}, 'Tên phòng', title),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: () => rows.forEach((r) => { r.on.checked = r.g.enabled; }) }, '🧭 Chọn Hành trình liên hoàn (cả 5 trò chơi)'))),
    h('div', { class: 'grid' }, rows.map(({ g, on, count, time }) => {
      on.disabled = !g.enabled;
      return h('div', { class: 'game-card', 'data-game': g.code },
        h('label', { class: 'check' }, on, h('b', {}, `${g.icon} ${g.name}`)),
        h('p', { class: 'muted' }, `Bài ${g.lessons.join(', ')} · ngân hàng ${g.bankSize} câu${g.enabled ? '' : ' · ĐANG TẮT'}`),
        h('div', { class: 'row' }, h('label', {}, 'Số câu', count), h('label', {}, 'Giây/câu', time)));
    })),
    h('div', { class: 'card' },
      h('div', { class: 'row' }, h('b', {}, 'Mức độ:'), levels.map((l) => h('label', { class: 'check' }, l.box, l.n))),
      h('div', { class: 'row' }, h('b', {}, 'Bài cho trò chơi 5:'), lessons.map((l) => h('label', { class: 'check' }, l.box, `Bài ${l.n}`))),
      h('label', { class: 'check' }, auto, 'Tự hiện đáp án khi tất cả học sinh đã trả lời'),
      h('button', { class: 'btn primary big' }, 'Tạo phòng và mở màn hình trình chiếu'))));
  },

  async rooms(root, mode = 'live') {
    const { rooms } = await adminApi(`/api/admin/rooms?mode=${mode}`);
    const view = async (code) => {
      const r = await adminApi(`/api/admin/rooms/${code}`);
      const d = modal(h('h2', {}, `${r.title} · ${code}`), h('p', { class: 'muted' }, `${STATUS[r.status]} · ${r.playerCount} người chơi`), boardTable(r.leaderboard),
        r.review ? reviewList(r.review, false) : h('p', { class: 'muted' }, 'Lời giải tổng hợp hiển thị sau khi kết thúc.'),
        h('button', { class: 'btn', onclick: () => d.close() }, 'Đóng'));
    };
    root.replaceChildren(h('div', { class: 'card' }, h('h2', {}, 'Phòng chơi và lượt chơi'),
      h('div', { class: 'row' },
        h('button', { class: `btn${mode === 'live' ? ' primary' : ''}`, onclick: run(() => VIEWS.rooms(root, 'live')) }, 'Phòng trình chiếu'),
        h('button', { class: `btn${mode === 'solo' ? ' primary' : ''}`, onclick: run(() => VIEWS.rooms(root, 'solo')) }, 'Lượt tự luyện'),
        h('button', { class: 'btn', onclick: run(() => VIEWS.rooms(root, mode)) }, '↻ Làm mới')),
      h('p', { class: 'muted' }, 'Hiển thị tối đa 300 phòng mới nhất.'),
      rooms.length ? table(['Mã', mode === 'solo' ? 'Học sinh' : 'Tên phòng', 'Trò chơi', 'Trạng thái', 'Người chơi', 'Câu', 'Tạo lúc', 'Thao tác'], rooms.map((r) => [
        r.code, mode === 'solo' ? r.solo_name : r.title, r.games.map((g) => g.code).join(', '), STATUS[r.status], r.players, `${r.current_idx + 1}/${r.total}`, fmtDate(r.created_at),
        h('div', { class: 'actions' },
          mode === 'live' ? h('a', { class: 'btn small', href: `/host?room=${r.code}` }, 'Trình chiếu') : null,
          h('button', { class: 'btn small', onclick: run(() => view(r.code)) }, 'Xem'),
          h('a', { class: 'btn small', href: `/api/admin/rooms/${r.code}/results.xlsx` }, 'Excel'),
          h('button', { class: 'btn small danger', onclick: run(async () => {
            if (!confirm(`Xóa vĩnh viễn phòng ${r.code} cùng toàn bộ kết quả? Nên sao lưu trước.`)) return;
            await adminApi(`/api/admin/rooms/${r.code}`, { method: 'DELETE' });
            await VIEWS.rooms(root, mode);
          }) }, 'Xóa'))])) : h('p', {}, 'Chưa có dữ liệu.')));
  },

  async bank(root) {
    let list = (await adminApi('/api/admin/questions')).questions;
    const game = h('select', {}, h('option', { value: '' }, 'Tất cả trò chơi'), info.games.map((g) => h('option', { value: g.code }, `${g.code} · ${g.name}`)));
    const search = h('input', { type: 'search', placeholder: 'Tìm trong nội dung…' });
    const out = h('div');
    const reload = async () => { list = (await adminApi('/api/admin/questions')).questions; draw(); };

    function edit(q) {
      const field = (label, el) => h('label', {}, label, el);
      const select = (values, value) => h('select', {}, values.map((v) => h('option', { value: v, selected: String(v) === String(value) }, v)));
      const f = {
        game_code: select(info.games.map((g) => g.code), q?.game_code || 'G1'),
        lesson: select([5, 6, 7, 8, 9], q?.lesson || 5),
        level: select(info.levels, q?.level || info.levels[0]),
        content: h('textarea', { rows: 3, required: true, value: q?.content || '' }),
        ...Object.fromEntries(LETTERS.map((l) => [`option_${l.toLowerCase()}`, h('input', { required: true, value: q?.[`option_${l.toLowerCase()}`] || '' })])),
        correct: select(LETTERS, q?.correct || 'A'),
        explanation: h('textarea', { rows: 3, required: true, value: q?.explanation || '' }),
      };
      f.game_code.addEventListener('change', () => { f.lesson.value = info.games.find((g) => g.code === f.game_code.value).lessons[0]; });
      const d = modal(h('form', { onsubmit: run(async () => {
        const body = Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value]));
        await adminApi(q ? `/api/admin/questions/${q.id}` : '/api/admin/questions', { method: q ? 'PUT' : 'POST', body });
        d.close(); toast('Đã lưu câu hỏi'); await reload();
      }) }, h('h2', {}, q ? `Sửa câu ${q.id}` : 'Thêm câu hỏi'),
      h('div', { class: 'row' }, field('Trò chơi', f.game_code), field('Bài', f.lesson), field('Mức độ', f.level)),
      field('Nội dung', f.content), LETTERS.map((l) => field(`Phương án ${l}`, f[`option_${l.toLowerCase()}`])),
      field('Đáp án đúng', f.correct), field('Lời giải (không nhắc chữ cái phương án vì thứ tự được xáo trộn)', f.explanation),
      h('div', { class: 'row' }, h('button', { class: 'btn primary' }, 'Lưu'), h('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Hủy'))));
    }

    function draw() {
      const text = search.value.trim().toLowerCase();
      const found = list.filter((q) => (!game.value || q.game_code === game.value) && (!text || q.content.toLowerCase().includes(text)));
      out.replaceChildren(h('p', { class: 'muted' }, `${found.length}/${list.length} câu`),
        table(['ID', 'Trò', 'Bài', 'Mức độ', 'Nội dung', 'Đáp án', 'Thao tác'], found.map((q) => [q.id, q.game_code, q.lesson, q.level, q.content,
          `${q.correct}. ${q[`option_${q.correct.toLowerCase()}`]}`,
          h('div', { class: 'actions' }, h('button', { class: 'btn small', onclick: () => edit(q) }, 'Sửa'),
            h('button', { class: 'btn small danger', onclick: run(async () => {
              if (!confirm(`Xóa câu ${q.id}? Kết quả các phòng đã tạo vẫn được giữ.`)) return;
              await adminApi(`/api/admin/questions/${q.id}`, { method: 'DELETE' }); await reload();
            }) }, 'Xóa'))])));
    }

    const file = h('input', { type: 'file', accept: '.xlsx' });
    const report = h('div', { 'aria-live': 'polite' });
    const upload = (dry) => adminApi(`/api/admin/questions/import${dry ? '?dryRun=1' : ''}`, { method: 'POST', raw: file.files[0] });
    function showReport(r) {
      if (!r.ok) {
        report.replaceChildren(h('div', { class: 'banner no' }, `Tệp có ${r.errors.length} lỗi. Chưa nhập câu nào. Hãy sửa rồi tải lại.`),
          table(['Dòng', 'Cột', 'Lỗi'], r.errors.map((e) => [e.row, e.field, e.message])));
      } else if (r.imported) {
        report.replaceChildren(h('div', { class: 'banner ok' }, `Đã nhập: thêm ${r.add} câu, cập nhật ${r.update} câu.`));
      } else {
        report.replaceChildren(h('div', { class: 'banner ok' }, `Tệp hợp lệ: sẽ thêm ${r.add} câu, cập nhật ${r.update} câu.`),
          h('button', { class: 'btn primary', onclick: run(async () => { showReport(await upload(false)); await reload(); }) }, `Xác nhận nhập ${r.total} câu`));
      }
    }
    file.addEventListener('change', () => report.replaceChildren());
    game.addEventListener('change', draw);
    search.addEventListener('input', draw);
    root.replaceChildren(
      h('div', { class: 'card' }, h('h2', {}, 'Nhập và xuất Excel'),
        h('div', { class: 'row' }, h('a', { class: 'btn', href: '/api/admin/questions/template.xlsx' }, '⬇ Tải file Excel mẫu'), h('a', { class: 'btn', href: '/api/admin/questions/export.xlsx' }, '⬇ Xuất ngân hàng ra Excel')),
        h('div', { class: 'row' }, file, h('button', { class: 'btn primary', onclick: run(async () => { if (!file.files[0]) throw new Error('Hãy chọn tệp .xlsx'); showReport(await upload(true)); }) }, 'Kiểm tra tệp')),
        report),
      h('div', { class: 'card' }, h('h2', {}, 'Quản lý câu hỏi'), h('div', { class: 'row' }, game, search, h('button', { class: 'btn primary', onclick: () => edit(null) }, '+ Thêm câu')), out));
    draw();
  },

  async games(root) {
    root.replaceChildren(h('div', { class: 'grid' }, info.games.map((g) => {
      const on = checkbox(g.enabled);
      const count = numberInput(g.questionCount, 1, 100);
      const time = numberInput(g.timeLimit, 5, 300);
      return h('form', { class: 'game-card', 'data-game': g.code, onsubmit: run(async () => {
        await adminApi(`/api/admin/games/${g.code}`, { method: 'PUT', body: { enabled: on.checked, questionCount: Number(count.value), timeLimit: Number(time.value) } });
        toast(`Đã lưu: ${g.name}`);
      }) }, h('h3', {}, `${g.icon} ${g.name}`), h('p', {}, g.goal), h('p', { class: 'muted' }, g.mechanic), h('p', { class: 'muted' }, `Bài ${g.lessons.join(', ')} · ${g.bankSize} câu trong ngân hàng`),
      h('label', { class: 'check' }, on, 'Đang mở'), h('div', { class: 'row' }, h('label', {}, 'Số câu mặc định', count), h('label', {}, 'Giây/câu mặc định', time)), h('button', { class: 'btn primary' }, 'Lưu'));
    })), h('div', { class: 'card' }, h('h3', {}, 'Luật chơi chung'), h('ul', {}, info.rules.map((r) => h('li', {}, r)))));
  },

  async backup(root) {
    const { snapshots } = await adminApi('/api/admin/backup/snapshots');
    const file = h('input', { type: 'file', accept: '.gz,.json' });
    const area = h('div', { 'aria-live': 'polite' });
    file.addEventListener('change', () => area.replaceChildren());
    const names = { questions: 'Câu hỏi', rooms: 'Phòng chơi', players: 'Học sinh', answers: 'Lượt trả lời' };
    const preview = run(async () => {
      const chosen = file.files[0];
      if (!chosen) throw new Error('Hãy chọn tệp sao lưu');
      const p = await adminApi('/api/admin/backup/preview', { method: 'POST', raw: chosen });
      const confirmText = h('input', { placeholder: 'KHOI PHUC', autocomplete: 'off' });
      area.replaceChildren(
        h('p', {}, `Tệp tạo lúc ${fmtDate(p.createdAt)}.`),
        table(['Dữ liệu', 'Trong tệp sao lưu', 'Hiện tại (sẽ bị thay thế)'], Object.entries(names).map(([k, label]) => [label, p.counts[k], p.current[k]])),
        h('div', { class: 'banner no' }, 'Toàn bộ dữ liệu hiện tại sẽ bị THAY THẾ. Hãy tải bản sao lưu hiện tại trước. Không khôi phục khi đang có lớp chơi.'),
        h('label', {}, 'Gõ KHOI PHUC để xác nhận', confirmText),
        h('button', { class: 'btn danger', onclick: run(async () => {
          if (confirmText.value.trim() !== 'KHOI PHUC') throw new Error('Hãy gõ đúng: KHOI PHUC');
          if (!confirm('Xác nhận lần cuối: thay thế dữ liệu hiện tại?')) return;
          await adminApi('/api/admin/backup/restore', { method: 'POST', raw: chosen, headers: { 'X-Confirm': 'KHOI PHUC' } });
          toast('Khôi phục thành công'); await show('backup');
        }) }, 'Thay thế dữ liệu'));
    });
    root.replaceChildren(
      h('div', { class: 'card' }, h('h2', {}, 'Sao lưu'), h('p', {}, 'Tệp gồm câu hỏi, cài đặt, phòng chơi, học sinh, kết quả và lịch sử trả lời. Tệp chứa họ tên học sinh: hãy cất giữ cẩn thận.'),
        h('a', { class: 'btn primary', href: '/api/admin/backup' }, '⬇ Tải bản sao lưu')),
      h('div', { class: 'card' }, h('h2', {}, 'Khôi phục'), h('div', { class: 'row' }, file, h('button', { class: 'btn', onclick: preview }, 'Kiểm tra tệp')), area),
      h('div', { class: 'card' }, h('h2', {}, 'Bản chụp an toàn (tự tạo trước mỗi lần khôi phục, giữ 3 bản)'),
        snapshots.length ? table(['Thời điểm', 'Câu hỏi', 'Phòng', 'Tải về'], snapshots.map((s) => [fmtDate(s.created_at), s.counts.questions, s.counts.rooms,
          h('a', { class: 'btn small', href: `/api/admin/backup/snapshots/${s.id}` }, 'Tải')])) : h('p', { class: 'muted' }, 'Chưa có.'),
        h('p', { class: 'muted' }, 'Các bản này nằm trong cùng cơ sở dữ liệu nên KHÔNG thay thế cho tệp sao lưu tải về máy.')));
  },
};

(async () => {
  try { await api('/api/admin/me'); await show(); } catch (e) { if (e.status === 401) loginView(); else mount(h('p', { class: 'card' }, e.message)); }
})();
