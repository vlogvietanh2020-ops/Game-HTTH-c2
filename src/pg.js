'use strict';
// Trình kết nối PostgreSQL tối giản (giao thức v3) viết bằng thư viện chuẩn của Node.js.
// Hỗ trợ: SSL, xác thực SCRAM-SHA-256 / MD5 / mật khẩu, truy vấn có tham số, giao dịch, pool.
const net = require('node:net');
const tls = require('node:tls');
const crypto = require('node:crypto');

class PgError extends Error {
  constructor(fields) {
    super(fields.M || 'Lỗi PostgreSQL');
    this.name = 'PgError';
    this.code = fields.C;
    this.detail = fields.D;
    this.constraint = fields.n;
  }
}

function parseUrl(url) {
  const u = new URL(url);
  if (!/^postgres(ql)?:$/.test(u.protocol)) throw new Error('DATABASE_URL phải bắt đầu bằng postgresql://');
  return {
    host: u.hostname.replace(/^\[|\]$/g, '') || 'localhost',
    port: Number(u.port || 5432),
    user: decodeURIComponent(u.username || 'postgres'),
    password: decodeURIComponent(u.password || ''),
    database: decodeURIComponent(u.pathname.slice(1) || 'postgres'),
    sslmode: u.searchParams.get('sslmode') || process.env.PGSSLMODE || 'prefer',
  };
}

const cstr = (s) => Buffer.concat([Buffer.from(String(s), 'utf8'), Buffer.from([0])]);
const int16 = (n) => { const b = Buffer.alloc(2); b.writeInt16BE(n); return b; };
const int32 = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
function message(type, ...parts) {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from(type), int32(body.length + 4), body]);
}

function decodeValue(text, oid) {
  switch (oid) {
    case 16: return text === 't';
    case 20: case 21: case 23: case 700: case 701: case 1700: return Number(text);
    case 114: case 3802: return JSON.parse(text);
    case 1184: return new Date(text.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')).toISOString();
    default: return text;
  }
}

function encodeParam(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean') return v ? 't' : 'f';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

class Connection {
  constructor(config) {
    this.config = config;
    this.buffer = Buffer.alloc(0);
    this.pending = null;
    this.broken = false;
  }

  async connect(timeoutMs = 15000) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Quá thời gian kết nối PostgreSQL')), timeoutMs);
    });
    try {
      await Promise.race([this._open(), timeout]);
    } catch (e) {
      this.destroy();
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  async _open() {
    const { host, port, sslmode } = this.config;
    this.socket = net.connect({ host, port });
    await new Promise((resolve, reject) => {
      this.socket.once('connect', resolve);
      this.socket.once('error', reject);
    });
    if (sslmode !== 'disable') {
      this.socket.write(Buffer.concat([int32(8), int32(80877103)]));
      const reply = await new Promise((resolve, reject) => {
        this.socket.once('data', resolve);
        this.socket.once('error', reject);
      });
      if (reply[0] === 0x53) { // 'S'
        const verify = sslmode === 'verify-full' || sslmode === 'verify-ca';
        const secure = tls.connect({
          socket: this.socket,
          servername: net.isIP(host) ? undefined : host,
          rejectUnauthorized: verify,
        });
        await new Promise((resolve, reject) => {
          secure.once('secureConnect', resolve);
          secure.once('error', reject);
        });
        this.socket = secure;
      } else if (sslmode !== 'prefer') {
        throw new Error('Máy chủ PostgreSQL không hỗ trợ SSL');
      }
    }
    this.socket.on('data', (d) => this._onData(d));
    this.socket.on('error', (e) => this._fail(e));
    this.socket.on('close', () => this._fail(new Error('Mất kết nối PostgreSQL')));
    this.socket.setKeepAlive(true, 30000);

    const params = ['user', this.config.user, 'database', this.config.database, 'client_encoding', 'UTF8'];
    const body = Buffer.concat([int32(196608), ...params.map(cstr), Buffer.from([0])]);
    await this._exchange(Buffer.concat([int32(body.length + 4), body]));
  }

  _fail(error) {
    this.broken = true;
    const p = this.pending;
    this.pending = null;
    if (p) p.reject(error);
  }

  _onData(data) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, data]) : data;
    let offset = 0;
    while (this.buffer.length - offset >= 5) {
      const length = this.buffer.readInt32BE(offset + 1);
      if (this.buffer.length - offset < length + 1) break;
      const type = String.fromCharCode(this.buffer[offset]);
      const body = this.buffer.subarray(offset + 5, offset + 1 + length);
      offset += length + 1;
      try { this._handle(type, body); } catch (e) { this._fail(e); this.destroy(); return; }
    }
    this.buffer = this.buffer.subarray(offset);
  }

  _exchange(payload) {
    if (this.broken) return Promise.reject(new Error('Kết nối PostgreSQL đã đóng'));
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject, rows: [], fields: [], rowCount: 0, error: null };
      this.socket.write(payload);
    });
  }

  _handle(type, body) {
    const p = this.pending;
    if (type === 'R') return this._auth(body);
    if (!p) return;
    if (type === 'T') {
      let o = 2;
      p.fields = [];
      for (let i = 0; i < body.readInt16BE(0); i++) {
        const end = body.indexOf(0, o);
        const name = body.toString('utf8', o, end);
        const oid = body.readInt32BE(end + 7);
        p.fields.push({ name, oid });
        o = end + 19;
      }
    } else if (type === 'D') {
      let o = 2;
      const row = {};
      for (let i = 0; i < body.readInt16BE(0); i++) {
        const len = body.readInt32BE(o);
        o += 4;
        const f = p.fields[i];
        if (len === -1) row[f.name] = null;
        else { row[f.name] = decodeValue(body.toString('utf8', o, o + len), f.oid); o += len; }
      }
      p.rows.push(row);
    } else if (type === 'C') {
      const tag = body.toString('utf8', 0, body.length - 1).split(' ');
      p.rowCount = Number(tag[tag.length - 1]) || 0;
    } else if (type === 'E') {
      const fields = {};
      let o = 0;
      while (body[o]) {
        const end = body.indexOf(0, o + 1);
        fields[String.fromCharCode(body[o])] = body.toString('utf8', o + 1, end);
        o = end + 1;
      }
      p.error = new PgError(fields);
      // Lỗi trong giai đoạn đăng nhập: máy chủ đóng kết nối, không gửi ReadyForQuery.
      if (!this.ready) { this.pending = null; p.reject(p.error); }
    } else if (type === 'Z') {
      this.ready = true;
      this.pending = null;
      if (p.error) p.reject(p.error);
      else p.resolve({ rows: p.rows, rowCount: p.rowCount });
    }
  }

  _auth(body) {
    const kind = body.readInt32BE(0);
    const { user, password } = this.config;
    if (kind === 0) return;
    if (kind === 3) return void this.socket.write(message('p', cstr(password)));
    if (kind === 5) {
      const md5 = (x) => crypto.createHash('md5').update(x).digest('hex');
      const hashed = 'md5' + md5(Buffer.concat([Buffer.from(md5(password + user)), body.subarray(4, 8)]));
      return void this.socket.write(message('p', cstr(hashed)));
    }
    if (kind === 10) {
      this.nonce = crypto.randomBytes(18).toString('base64');
      this.firstBare = `n=,r=${this.nonce}`;
      const first = Buffer.from(`n,,${this.firstBare}`);
      return void this.socket.write(message('p', cstr('SCRAM-SHA-256'), int32(first.length), first));
    }
    if (kind === 11) {
      const serverFirst = body.toString('utf8', 4);
      const attrs = Object.fromEntries(serverFirst.split(',').map((s) => [s[0], s.slice(2)]));
      if (!attrs.r || !attrs.r.startsWith(this.nonce)) throw new Error('SCRAM: nonce không hợp lệ');
      const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();
      const salted = crypto.pbkdf2Sync(password.normalize('NFKC'), Buffer.from(attrs.s, 'base64'), Number(attrs.i), 32, 'sha256');
      const clientKey = hmac(salted, 'Client Key');
      const storedKey = crypto.createHash('sha256').update(clientKey).digest();
      const withoutProof = `c=biws,r=${attrs.r}`;
      const authMessage = `${this.firstBare},${serverFirst},${withoutProof}`;
      const signature = hmac(storedKey, authMessage);
      const proof = Buffer.from(clientKey.map((b, i) => b ^ signature[i])).toString('base64');
      this.serverSignature = hmac(hmac(salted, 'Server Key'), authMessage).toString('base64');
      return void this.socket.write(message('p', Buffer.from(`${withoutProof},p=${proof}`)));
    }
    if (kind === 12) {
      if (body.toString('utf8', 4).split(',')[0] !== `v=${this.serverSignature}`) {
        throw new Error('SCRAM: chữ ký máy chủ không hợp lệ');
      }
      return;
    }
    throw new Error(`Phương thức xác thực PostgreSQL chưa hỗ trợ (${kind})`);
  }

  // Không có params: dùng "simple query" (cho phép nhiều lệnh, dùng cho migration).
  query(sql, params) {
    if (!params) return this._exchange(message('Q', cstr(sql)));
    const values = params.map(encodeParam).map((v) => {
      if (v === null) return int32(-1);
      const b = Buffer.from(v, 'utf8');
      return Buffer.concat([int32(b.length), b]);
    });
    return this._exchange(Buffer.concat([
      message('P', cstr(''), cstr(sql), int16(0)),
      message('B', cstr(''), cstr(''), int16(0), int16(values.length), ...values, int16(0)),
      message('D', Buffer.from('P'), cstr('')),
      message('E', cstr(''), int32(0)),
      message('S'),
    ]));
  }

  destroy() {
    this.broken = true;
    if (this.socket) this.socket.destroy();
  }

  async end() {
    if (!this.broken) this.socket.end(message('X'));
    this.broken = true;
  }
}

class Pool {
  constructor(url, max = 8) {
    this.config = parseUrl(url);
    this.max = max;
    this.idle = [];
    this.count = 0;
    this.waiting = [];
  }

  async acquire() {
    while (this.idle.length) {
      const c = this.idle.pop();
      if (!c.broken) return c;
      this.count--;
    }
    if (this.count < this.max) {
      this.count++;
      const c = new Connection(this.config);
      try { await c.connect(); return c; } catch (e) { this.count--; this._wake(); throw e; }
    }
    await new Promise((resolve) => this.waiting.push(resolve));
    return this.acquire();
  }

  _wake() { const w = this.waiting.shift(); if (w) w(); }

  release(c) {
    if (c.broken) this.count--;
    else if (this.ended) { this.count--; c.end(); }
    else this.idle.push(c);
    this._wake();
  }

  async query(sql, params) {
    const c = await this.acquire();
    try { return await c.query(sql, params); } finally { this.release(c); }
  }

  // Giao dịch: lỗi ở bất kỳ bước nào => ROLLBACK toàn bộ.
  async tx(fn, begin = 'BEGIN') {
    const c = await this.acquire();
    try {
      await c.query(begin);
      const result = await fn(c);
      const done = await c.query('COMMIT');
      return result === undefined ? done : result;
    } catch (e) {
      try { await c.query('ROLLBACK'); } catch { c.destroy(); }
      throw e;
    } finally {
      this.release(c);
    }
  }

  // Đóng pool: kết nối đang bận sẽ được đóng ngay khi trả về.
  async end() {
    this.ended = true;
    const idle = this.idle.splice(0);
    this.count -= idle.length;
    await Promise.all(idle.map((c) => c.end()));
  }
}

module.exports = { Pool, PgError, parseUrl };
