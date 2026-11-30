'use strict';
// Tạo mã QR (chế độ byte, mức sửa lỗi M, phiên bản 1–10) và xuất SVG.
const BLOCKS = [null,
  [10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43],
  [16, 4, 27], [18, 4, 31], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44]];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP = new Array(512);
const LOG = new Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 256) x ^= 0x11d;
}
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function ecc(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array(gen.length + 1).fill(0);
    gen.forEach((c, j) => { next[j] ^= c; next[j + 1] ^= mul(c, EXP[i]); });
    gen = next;
  }
  const rem = new Array(n).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem.shift();
    rem.push(0);
    for (let i = 0; i < n; i++) rem[i] ^= mul(gen[i + 1], factor);
  }
  return rem;
}

function codewords(bytes, version) {
  const [ecLen, n1, d1, n2 = 0, d2 = 0] = BLOCKS[version];
  const capacity = n1 * d1 + n2 * d2;
  const bits = [];
  const push = (v, len) => { for (let i = len - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  push(4, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  push(0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0; data.length < capacity; pad++) data.push(pad % 2 ? 0x11 : 0xec);
  const blocks = [];
  let o = 0;
  for (let i = 0; i < n1 + n2; i++) {
    const len = i < n1 ? d1 : d2;
    const d = data.slice(o, o + len);
    o += len;
    blocks.push({ d, e: ecc(d, ecLen) });
  }
  const out = [];
  for (let i = 0; i < Math.max(d1, d2); i++) for (const b of blocks) if (i < b.d.length) out.push(b.d[i]);
  for (let i = 0; i < ecLen; i++) for (const b of blocks) out.push(b.e[i]);
  return out;
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function bch(value, poly, polyBits, shift) {
  let rem = value << shift;
  for (let i = 31; i >= polyBits - 1; i--) if ((rem >>> i) & 1) rem ^= poly << (i - polyBits + 1);
  return (value << shift) | rem;
}

function build(data, version, mask) {
  const size = version * 4 + 17;
  const m = Array.from({ length: size }, () => new Array(size).fill(null));
  const set = (r, c, v) => { if (r >= 0 && c >= 0 && r < size && c < size) m[r][c] = v ? 1 : 0; };
  for (const [r0, c0] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const d = Math.max(Math.abs(r - 3), Math.abs(c - 3));
        set(r0 + r, c0 + c, d !== 2 && d !== 4);
      }
    }
  }
  for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const r of ALIGN[version]) {
    for (const c of ALIGN[version]) {
      if ((r < 9 && c < 9) || (r < 9 && c > size - 10) || (r > size - 10 && c < 9)) continue;
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(r + y, c + x, Math.max(Math.abs(x), Math.abs(y)) !== 1);
    }
  }
  const format = bch(mask, 0x537, 11, 10) ^ 0x5412; // mức M = 00
  for (let i = 0; i < 15; i++) {
    const bit = (format >>> i) & 1;
    if (i < 6) set(i, 8, bit); else if (i < 8) set(i + 1, 8, bit); else set(size - 15 + i, 8, bit);
    if (i < 8) set(8, size - 1 - i, bit); else if (i < 9) set(8, 7, bit); else set(8, 14 - i, bit);
  }
  set(size - 8, 8, 1);
  if (version >= 7) {
    const info = bch(version, 0x1f25, 13, 12);
    for (let i = 0; i < 18; i++) {
      const bit = (info >>> i) & 1;
      set(Math.floor(i / 3), size - 11 + (i % 3), bit);
      set(size - 11 + (i % 3), Math.floor(i / 3), bit);
    }
  }
  let bitIndex = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const row = upward ? size - 1 - i : i;
      for (const c of [col, col - 1]) {
        if (m[row][c] !== null) continue;
        const byte = data[bitIndex >>> 3] || 0;
        const bit = (byte >>> (7 - (bitIndex & 7))) & 1;
        m[row][c] = bit ^ (MASKS[mask](row, c) ? 1 : 0);
        bitIndex++;
      }
    }
    upward = !upward;
  }
  return m;
}

function penalty(m) {
  const n = m.length;
  let score = 0;
  let dark = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const line = Array.from({ length: n }, (_, j) => (pass ? m[j][i] : m[i][j]));
      let run = 1;
      for (let j = 1; j <= n; j++) {
        if (j < n && line[j] === line[j - 1]) run++;
        else { if (run >= 5) score += run - 2; run = 1; }
      }
      const s = line.join('');
      for (let j = 0; j + 11 <= n; j++) {
        const w = s.substr(j, 11);
        if (w === '10111010000' || w === '00001011101') score += 40;
      }
    }
  }
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      dark += m[r][c];
      if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) score += 3;
    }
  }
  return score + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
}

function qrMatrix(text) {
  const bytes = Buffer.from(text, 'utf8');
  let version = 1;
  for (; version <= 10; version++) {
    const [, n1, d1, n2 = 0, d2 = 0] = BLOCKS[version];
    if (bytes.length * 8 + (version < 10 ? 12 : 20) <= (n1 * d1 + n2 * d2) * 8) break;
  }
  if (version > 10) throw new Error('Địa chỉ quá dài để tạo mã QR');
  const data = codewords(bytes, version);
  let best = null;
  for (let mask = 0; mask < 8; mask++) {
    const m = build(data, version, mask);
    const score = penalty(m);
    if (!best || score < best.score) best = { m, score };
  }
  return best.m;
}

function qrSvg(text) {
  const m = qrMatrix(text);
  const size = m.length + 8;
  let path = '';
  m.forEach((row, r) => row.forEach((v, c) => { if (v) path += `M${c + 4} ${r + 4}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size * 10}" height="${size * 10}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}

module.exports = { qrMatrix, qrSvg };
