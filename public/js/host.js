'use strict';
(async () => {
  const code = new URLSearchParams(location.search).get('room') || '';
  let games;
  try {
    await api('/api/admin/me');
    games = Object.fromEntries((await api('/api/games')).games.map((g) => [g.code, g]));
    await api(`/api/admin/rooms/${code}`);
  } catch (e) {
    if (e.status === 401) { location.href = '/teacher'; return; }
    return mount(h('div', { class: 'card' }, h('p', {}, e.message), h('a', { class: 'btn', href: '/teacher' }, 'Về trang giáo viên')));
  }
  let state;
  let signature = '';
  let showQr = false;

  const act = (action) => run(() => api(`/api/admin/rooms/${code}/action`, { method: 'POST', body: { action, idx: state.idx } }));
  const qrBox = () => h('div', { class: 'qr-box' },
    h('img', { src: `/api/admin/rooms/${code}/qr.svg`, alt: 'Mã QR vào phòng' }),
    h('div', {}, h('p', {}, 'Quét mã QR hoặc truy cập'), h('p', { class: 'url' }, state.joinUrl), h('p', {}, 'Mã phòng'), h('p', { class: 'code' }, code)));

  function sideBoard(s) {
    const top = s.leaderboard.slice(0, window.innerHeight < 900 ? 5 : 8);
    const race = s.question?.game === 'G3';
    const max = Math.max(1, ...top.map((r) => r.score));
    return h('aside', {}, h('h3', {}, race ? '🏁 Đường đua (theo điểm)' : '🏆 Bảng xếp hạng'),
      top.length ? h('ol', { class: race ? 'lanes' : 'ranks' }, top.map((r) => h('li', {},
        h('b', {}, r.rank), h('span', { class: 'who' }, r.name, h('small', {}, r.className)), h('strong', {}, r.score),
        race ? h('div', { class: 'lane' }, h('i', { style: { left: `calc(${(r.score / max) * 100}% - ${(r.score / max) * 1.6}em)` } }, '🏎️')) : null))) : h('p', { class: 'muted' }, 'Chưa có người chơi'));
  }

  function render() {
    const s = state;
    const game = games[s.question?.game];
    const controls = [];
    const btn = (label, action, primary) => h('button', { class: `btn${primary ? ' primary' : ''}`, 'data-primary': primary ? '1' : null, onclick: act(action) }, label);
    const body = [];
    if (s.status === 'lobby') {
      body.push(h('div', { class: 'lobby' }, qrBox(), h('div', { class: 'card' }, h('h2', {}, `${s.playerCount} học sinh đã tham gia`),
        h('div', { class: 'chips' }, s.players.map((p) => h('span', { class: 'chip' }, p.className ? `${p.name} · ${p.className}` : p.name))),
        h('p', { class: 'muted' }, `${s.total} câu hỏi · ${s.games.map((g) => games[g].name).join(' → ')}`))));
      controls.push(btn('▶ Bắt đầu', 'start', true));
    } else if (s.status === 'finished') {
      body.push(h('div', { class: 'results' },
        h('div', { class: 'podium' }, s.leaderboard.slice(0, 3).map((r) => h('div', { class: `place p${Math.min(r.rank, 3)}` }, h('span', {}, ['🥇', '🥈', '🥉'][Math.min(r.rank, 3) - 1]), h('b', {}, r.name), h('small', {}, `Hạng ${r.rank} · ${r.score} điểm`)))),
        h('div', { class: 'card' }, h('h2', {}, 'Kết quả chung cuộc'), boardTable(s.leaderboard)),
        h('div', { class: 'card' }, h('h2', {}, 'Lời giải chi tiết'), s.review.length ? reviewList(s.review, false) : h('p', { class: 'muted' }, 'Chưa chơi câu nào.'))));
      controls.push(h('a', { class: 'btn primary', href: `/api/admin/rooms/${code}/results.xlsx` }, '⬇ Xuất kết quả Excel'));
    } else {
      const q = s.question;
      const reveal = s.status === 'reveal';
      const sum = Math.max(1, s.answeredCount);
      const long = q.content.length + q.options.join('').length + (q.explanation?.length || 0) > 200;
      body.push(h('div', { class: `stage${long ? ' long' : ''}` }, h('section', {},
        h('div', { class: 'qmeta' }, h('span', { class: 'chip' }, `${game.icon} ${game.name} · Bài ${q.lesson}`), h('span', {}, `Câu ${s.idx + 1}/${s.total} · ${q.level} · ${q.points} điểm`), h('span', {}, `Đã trả lời ${s.answeredCount}/${s.playerCount}`)),
        reveal ? null : timerNode(),
        s.status === 'paused' ? h('div', { class: 'banner' }, '⏸ Đang tạm dừng') : null,
        h('h1', { class: 'question' }, q.content),
        h('div', { class: 'options' }, q.options.map((o, i) => h('div', { class: `option o${i}${reveal && q.correct === i ? ' correct' : ''}${reveal && q.correct !== i ? ' dim' : ''}` },
          h('b', {}, `${SHAPES[i]} ${LETTERS[i]}`), h('span', {}, o),
          reveal ? h('em', {}, `${s.distribution[i]}`) : null,
          reveal ? h('i', { class: 'dist', style: { width: `${(s.distribution[i] / sum) * 100}%` } }) : null))),
        reveal ? h('div', { class: 'card why' }, h('b', {}, `Đáp án ${LETTERS[q.correct]}. `), q.explanation) : null), sideBoard(s)));
      if (s.status === 'question') controls.push(btn('⏸ Tạm dừng', 'pause'), btn('Đóng câu, hiện đáp án', 'close', true));
      if (s.status === 'paused') controls.push(btn('▶ Tiếp tục', 'resume', true), btn('Đóng câu, hiện đáp án', 'close'));
      if (reveal) controls.push(btn(s.idx + 1 < s.total ? 'Câu tiếp theo ➜' : 'Xem kết quả 🏆', 'next', true));
    }
    if (s.status !== 'finished') {
      controls.push(h('button', { class: 'btn danger', onclick: (e) => confirm('Kết thúc trò chơi ngay bây giờ? Không thể mở lại phòng này.') && act('end')(e) }, 'Kết thúc'));
      if (s.status !== 'lobby') controls.push(h('button', { class: 'btn', onclick: () => { showQr = !showQr; render(); } }, showQr ? 'Ẩn QR' : 'Hiện QR'));
    }
    controls.push(h('button', { class: 'btn', onclick: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()) }, '⛶ Toàn màn hình'),
      h('a', { class: 'btn', href: '/teacher' }, 'Quản trị'));
    document.body.dataset.game = s.question?.game || '';
    const scroll = window.scrollY;
    mount(h('header', { class: 'host-head' }, h('b', {}, s.title), h('span', {}, `Mã phòng ${code}`)), h('main', {}, body),
      showQr && s.status !== 'finished' && s.status !== 'lobby' ? h('div', { class: 'overlay', onclick: () => { showQr = false; render(); } }, qrBox()) : null,
      h('nav', { class: 'controls' }, controls));
    window.scrollTo(0, scroll);
    if (s.status === 'reveal') document.querySelector('.stage .why')?.scrollIntoView({ block: 'nearest' });
    tickClock();
  }

  liveStream(`/api/admin/rooms/${code}/stream`, (s) => {
    if (state && (s.idx !== state.idx || s.status !== state.status)) window.scrollTo(0, 0);
    state = s;
    syncClock(s);
    const next = JSON.stringify([s.status, s.idx, s.answeredCount, s.playerCount]);
    if (next !== signature) { signature = next; render(); }
  }, async () => {
    try { await api('/api/admin/me'); } catch (e) { if (e.status === 401) location.href = '/teacher'; }
  });
})();
