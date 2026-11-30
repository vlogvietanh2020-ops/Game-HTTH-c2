'use strict';
(async () => {
  const code = (new URLSearchParams(location.search).get('room') || '').trim();
  let info;
  let games;
  const fail = (message) => mount(h('main', { class: 'phone' }, h('div', { class: 'card' }, h('h2', {}, 'Không vào được phòng'), h('p', {}, message), h('a', { class: 'btn', href: '/' }, 'Về trang chủ'))));
  if (!/^\d{6}$/.test(code)) return fail('Mã phòng gồm 6 chữ số.');
  try {
    info = await api(`/api/rooms/${code}`);
    games = Object.fromEntries((await api('/api/games')).games.map((g) => [g.code, g]));
  } catch (e) { return fail(e.message); }

  const key = `pta:room:${code}`;
  let token = store.get(key);
  let state;
  let signature = '';
  let selected = null;
  let stop = () => {};

  function joinForm() {
    if (info.mode === 'solo') return fail('Đây là lượt tự luyện của người khác.');
    if (info.status === 'finished') return fail('Trò chơi đã kết thúc.');
    const name = h('input', { required: true, maxLength: 40, value: store.get('pta:name') || '', autocomplete: 'name' });
    const cls = h('input', { maxLength: 20, value: store.get('pta:class') || '', placeholder: 'Ví dụ: 10A1' });
    mount(h('main', { class: 'phone' }, h('form', { class: 'card', onsubmit: run(async () => {
      const r = await api(`/api/rooms/${code}/join`, { method: 'POST', body: { name: name.value, className: cls.value } });
      token = r.token;
      store.set(key, token); store.set('pta:name', name.value); store.set('pta:class', cls.value);
      connect();
    }) },
    h('p', { class: 'muted' }, `Phòng ${code}`), h('h2', {}, info.title),
    h('label', {}, 'Họ và tên', name), h('label', {}, 'Lớp', cls), h('button', { class: 'btn primary big' }, 'Tham gia'))));
  }

  // Phần minh họa tiến trình riêng của từng trò chơi, dựa trên số câu đúng thật của em.
  function progressArt(game, p) {
    const ratio = p.total ? p.correct / p.total : 0;
    const caption = (t) => h('p', { class: 'muted' }, `${t} · ${p.correct}/${p.total} câu đúng`);
    if (game === 'G1') {
      const secrets = [['26', 'Fe', 'Iron'], ['20', 'Ca', 'Calcium'], ['29', 'Cu', 'Copper'], ['15', 'P', 'Phosphorus'], ['19', 'K', 'Potassium']];
      const s = secrets[Number(code) % secrets.length];
      const show = (need, v) => (ratio >= need ? v : '?');
      return h('div', { class: 'art' }, h('div', { class: 'secret' }, h('small', {}, show(0.25, s[0])), h('strong', {}, show(0.5, s[1])), h('span', {}, show(0.75, s[2]))), caption('Ô nguyên tố bí mật'));
    }
    if (game === 'G2') {
      const cells = [['H', 1, 1], ['He', 1, 8], ...['Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne'].map((x, i) => [x, 2, i + 1]), ...['Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar'].map((x, i) => [x, 3, i + 1])];
      const n = Math.round(ratio * cells.length);
      return h('div', { class: 'art' }, h('div', { class: 'mini-table' }, cells.map(([s, r, c], i) => h('span', { class: i < n ? 'on' : '', style: { gridRow: r, gridColumn: c } }, i < n ? s : ''))), caption('Công trình bảng tuần hoàn'));
    }
    if (game === 'G3') {
      return h('div', { class: 'art' }, h('div', { class: 'track' }, h('span', { class: 'car', style: { left: `calc(${ratio * 100}% - ${ratio * 2.2}em)` } }, '🏎️'), h('span', { class: 'flag' }, '🏁')), caption('Đường đua của em'));
    }
    if (game === 'G4') {
      return h('div', { class: 'art' }, h('div', { class: 'flask' }, h('i', { style: { height: `${ratio * 100}%` } })), caption('Bình thí nghiệm'));
    }
    const ranks = ['Tập sự', 'Cộng tác viên', 'Nghiên cứu viên', 'Chuyên gia', 'Nhà khoa học trẻ'];
    const level = Math.min(4, Math.floor(ratio * 4 + 1e-9));
    return h('div', { class: 'art' }, h('ol', { class: 'steps' }, ranks.map((r, i) => h('li', { class: i <= level ? 'on' : '' }, r))), caption(`Danh hiệu: ${ranks[level]}`));
  }

  const solo = (action) => run(() => api(`/api/rooms/${code}/solo`, { method: 'POST', body: { token, action, idx: state.idx } }));

  function render() {
    const s = state;
    const game = games[s.question?.game];
    const head = h('header', { class: 'phone-head' },
      h('div', {}, h('b', {}, s.me.name), h('small', {}, s.mode === 'solo' ? 'Tự luyện' : `Phòng ${code}`)),
      h('div', { class: 'score' }, h('b', {}, s.me.score), h('small', {}, s.mode === 'solo' ? 'điểm' : `điểm · hạng ${s.me.rank}`)));
    const body = [];
    if (s.status === 'lobby') {
      body.push(h('div', { class: 'card center' }, h('h2', {}, 'Em đã vào phòng!'), h('p', {}, 'Chờ thầy/cô bắt đầu trò chơi.'), h('p', { class: 'muted' }, `${s.playerCount} người đã tham gia`)));
    } else if (s.status === 'finished') {
      body.push(h('div', { class: 'card center' }, h('h2', {}, 'Hoàn thành hành trình 🎉'),
        h('p', { class: 'final' }, `${s.me.score} điểm`),
        h('p', {}, `${s.me.correct}/${s.review.length} câu đúng · thời gian trả lời đúng ${fmtSeconds(s.me.timeMs)}`),
        s.mode === 'live' ? h('p', {}, h('b', {}, `Xếp hạng ${s.me.rank}/${s.playerCount}`)) : null));
      body.push(h('div', { class: 'arts' }, s.games.map((g) => h('section', { class: 'card', 'data-game': g }, h('h3', {}, `${games[g].icon} ${games[g].name}`), progressArt(g, s.progress[g])))));
      if (s.mode === 'live') body.push(h('div', { class: 'card' }, h('h3', {}, 'Bảng xếp hạng (10 hạng đầu)'), boardTable(s.leaderboard)));
      body.push(h('div', { class: 'card' }, h('h3', {}, 'Lời giải chi tiết'), reviewList(s.review, true)), h('a', { class: 'btn', href: '/' }, 'Về trang chủ'));
    } else {
      const q = s.question;
      const open = s.status === 'question';
      const reveal = s.status === 'reveal';
      body.push(h('div', { class: 'qmeta' }, h('span', { class: 'chip' }, `${game.icon} ${game.name}`), h('span', {}, `Câu ${s.idx + 1}/${s.total} · ${q.level} · ${q.points} điểm`)));
      if (!reveal) body.push(timerNode());
      if (s.status === 'paused') body.push(h('div', { class: 'banner' }, 'Đang tạm dừng'));
      if (reveal) {
        body.push(h('div', { class: `banner ${s.result.isCorrect ? 'ok' : 'no'}` },
          s.result.isCorrect ? `Chính xác! +${s.result.points} điểm` : s.result.answered ? 'Chưa đúng. Không bị trừ điểm.' : 'Hết giờ, em chưa trả lời.'));
      }
      body.push(h('h2', { class: 'question' }, q.content));
      const locked = !open || s.myChoice !== null;
      const chosen = s.myChoice ?? selected;
      const send = h('button', { class: 'btn primary big', disabled: selected === null, onclick: run(async () => {
        await api(`/api/rooms/${code}/answer`, { method: 'POST', body: { token, idx: s.idx, choice: selected } });
      }) }, 'Gửi đáp án');
      const buttons = q.options.map((o, i) => h('button', {
        class: `option o${i}${chosen === i ? ' selected' : ''}${reveal && q.correct === i ? ' correct' : ''}${reveal && q.correct !== i ? ' dim' : ''}`,
        disabled: locked, 'aria-pressed': String(chosen === i),
        onclick: (e) => {
          selected = i; send.disabled = false;
          e.currentTarget.parentNode.querySelectorAll('.option').forEach((b, j) => { b.classList.toggle('selected', i === j); b.setAttribute('aria-pressed', String(i === j)); });
        },
      }, h('b', {}, `${SHAPES[i]} ${LETTERS[i]}`), h('span', {}, o)));
      body.push(h('div', { class: 'options' }, buttons));
      if (open && s.myChoice === null) body.push(h('div', { class: 'send' }, send));
      if (s.myChoice !== null && !reveal) body.push(h('div', { class: 'banner' }, 'Đã gửi đáp án. Chờ công bố kết quả…'));
      if (reveal) body.push(h('div', { class: 'card why' }, h('b', {}, 'Lời giải: '), q.explanation));
      if (reveal && s.mode === 'solo') body.push(h('button', { class: 'btn primary big', onclick: solo('next') }, s.idx + 1 < s.total ? 'Câu tiếp theo' : 'Xem kết quả'));
      if (reveal && s.mode === 'live') body.push(h('p', { class: 'muted center' }, 'Chờ thầy/cô chuyển câu.'));
      body.push(progressArt(q.game, s.progress[q.game]));
      if (s.mode === 'solo') {
        body.push(h('div', { class: 'row' },
          open ? h('button', { class: 'btn', onclick: solo('pause') }, 'Tạm dừng') : null,
          s.status === 'paused' ? h('button', { class: 'btn primary', onclick: solo('resume') }, 'Tiếp tục') : null,
          h('button', { class: 'btn', onclick: (e) => confirm('Kết thúc lượt chơi này?') && solo('end')(e) }, 'Kết thúc')));
      }
    }
    document.body.dataset.game = s.question?.game || '';
    mount(head, h('main', { class: 'phone' }, body));
    tickClock();
  }

  function connect() {
    stop();
    stop = liveStream(`/api/rooms/${code}/stream?token=${encodeURIComponent(token)}`, (s) => {
      if (state && s.idx !== state.idx) { selected = null; window.scrollTo(0, 0); }
      state = s;
      syncClock(s);
      // Chỉ vẽ lại khi có thay đổi liên quan đến em, tránh nháy màn hình.
      const next = [s.status, s.idx, s.myChoice, s.me.score, s.me.rank, s.status === 'lobby' || s.status === 'finished' ? s.playerCount : ''].join('|');
      if (next !== signature) { signature = next; render(); }
    }, async () => {
      try { await api(`/api/rooms/${code}/state`, { headers: { 'X-Player-Token': token } }); }
      catch (e) { if (e.status === 401 || e.status === 404) { stop(); store.del(key); signature = ''; e.status === 404 ? fail(e.message) : joinForm(); } }
    });
  }

  if (token) connect(); else joinForm();
})();
