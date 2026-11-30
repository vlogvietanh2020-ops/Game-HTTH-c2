'use strict';
(async () => {
  let info;
  try { info = await api('/api/games'); } catch (e) { return mount(h('p', { class: 'card error' }, e.message)); }
  const enabled = info.games.filter((g) => g.enabled);

  function startSolo(codes, title) {
    const name = h('input', { required: true, maxLength: 40, value: store.get('pta:name') || '', autocomplete: 'name' });
    const cls = h('input', { maxLength: 20, value: store.get('pta:class') || '', placeholder: 'Ví dụ: 10A1' });
    const dialog = h('dialog', { class: 'modal' },
      h('form', { onsubmit: run(async () => {
        store.set('pta:name', name.value); store.set('pta:class', cls.value);
        const r = await api('/api/solo', { method: 'POST', body: { games: codes, name: name.value, className: cls.value } });
        store.set(`pta:room:${r.code}`, r.token);
        location.href = `/play?room=${r.code}`;
      }) },
      h('h2', {}, title),
      h('p', { class: 'muted' }, 'Đồng hồ bắt đầu chạy ngay khi em bấm nút.'),
      h('label', {}, 'Họ và tên', name), h('label', {}, 'Lớp', cls),
      h('div', { class: 'row' }, h('button', { class: 'btn primary' }, 'Bắt đầu'),
        h('button', { type: 'button', class: 'btn', onclick: () => dialog.remove() }, 'Đóng'))));
    document.body.append(dialog);
    dialog.showModal();
  }

  const code = h('input', { inputMode: 'numeric', pattern: '\\d{6}', maxLength: 6, required: true, placeholder: '6 chữ số', 'aria-label': 'Mã phòng' });
  mount(
    h('header', { class: 'hero' },
      h('div', { class: 'tiles', 'aria-hidden': 'true' }, [['1', 'H'], ['6', 'C'], ['8', 'O'], ['11', 'Na'], ['17', 'Cl']].map(([z, s]) => h('span', {}, h('small', {}, z), s))),
      h('h1', {}, 'Periodic Table Adventure'),
      h('p', {}, 'Hành trình chinh phục bảng tuần hoàn · Hóa học 10 · Kết nối tri thức · Bài 5–9'),
      h('form', { class: 'join', onsubmit: (e) => { e.preventDefault(); location.href = `/play?room=${code.value}`; } },
        h('label', {}, 'Vào phòng của giáo viên', code), h('button', { class: 'btn primary' }, 'Vào phòng'))),
    h('main', { class: 'wrap' },
      h('section', { class: 'journey' },
        h('div', {}, h('h2', {}, 'Hành trình liên hoàn'), h('p', {}, 'Vượt lần lượt các trạm theo thứ tự bài học, cộng dồn điểm. Không ai bị loại.'),
          h('ol', {}, enabled.map((g) => h('li', { 'data-game': g.code }, `${g.icon} ${g.name}`)))),
        h('button', { class: 'btn primary', disabled: !enabled.length, onclick: () => startSolo(enabled.map((g) => g.code), 'Hành trình liên hoàn') }, 'Bắt đầu hành trình')),
      h('h2', {}, 'Tự luyện theo từng trò chơi'),
      h('div', { class: 'grid' }, enabled.map((g) => h('article', { class: 'game-card', 'data-game': g.code },
        h('div', { class: 'icon' }, g.icon),
        h('p', { class: 'muted' }, `Bài ${g.lessons.join(', ')}`),
        h('h3', {}, g.name), h('p', { class: 'sub' }, g.subtitle), h('p', {}, g.goal), h('p', { class: 'muted' }, g.mechanic),
        h('p', { class: 'muted' }, `${Math.min(g.questionCount, g.bankSize)} câu · ${g.timeLimit} giây/câu`),
        h('button', { class: 'btn', onclick: () => startSolo([g.code], g.name) }, 'Chơi')))),
      h('section', { class: 'card' }, h('h2', {}, 'Luật chơi chung'), h('ul', {}, info.rules.map((r) => h('li', {}, r))))),
    h('footer', {}, h('a', { href: '/teacher' }, 'Khu vực giáo viên')));
})();
