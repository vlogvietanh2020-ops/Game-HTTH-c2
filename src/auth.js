'use strict';
const crypto = require('node:crypto');
const { HttpError } = require('./errors');

const COOKIE = 'pta_session';
const TTL_MS = 12 * 3600 * 1000;

function createAuth({ password, secret }) {
  // Đổi mật khẩu quản trị => mọi phiên cũ hết hiệu lực.
  const key = crypto.createHash('sha256').update(`${secret || crypto.randomBytes(32).toString('hex')}\n${password}`).digest();
  const sign = (s) => crypto.createHmac('sha256', key).update(s).digest('base64url');
  const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(a).digest(), crypto.createHash('sha256').update(b).digest());
  const failures = new Map();

  const cookie = (req, value, maxAge) => {
    const secure = req.headers['x-forwarded-proto']?.split(',')[0] === 'https' ? '; Secure' : '';
    return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
  };

  return {
    login(req, ip, given) {
      const now = Date.now();
      const f = failures.get(ip);
      if (f && f.until > now && f.count >= 8) throw new HttpError(429, 'Sai mật khẩu quá nhiều lần. Hãy thử lại sau 10 phút.');
      if (!same(String(given ?? ''), password)) {
        failures.set(ip, { count: f && f.until > now ? f.count + 1 : 1, until: now + 600000 });
        if (failures.size > 5000) failures.clear();
        throw new HttpError(401, 'Mật khẩu không đúng');
      }
      failures.delete(ip);
      const exp = String(now + TTL_MS);
      return cookie(req, `${exp}.${sign(exp)}`, TTL_MS / 1000);
    },
    logout: (req) => cookie(req, '', 0),
    isAdmin(req) {
      const m = (req.headers.cookie || '').match(/(?:^|;\s*)pta_session=(\d+)\.([\w-]+)/);
      return !!m && Number(m[1]) > Date.now() && same(m[2], sign(m[1]));
    },
  };
}

module.exports = { createAuth };
