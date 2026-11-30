'use strict';
// Kiểm thử cần một PostgreSQL THỬ NGHIỆM: đặt TEST_DATABASE_URL.
// CẢNH BÁO: kiểm thử XÓA SẠCH lược đồ public của CSDL này.
const assert = require('node:assert/strict');
const { Pool, parseUrl } = require('../src/pg');
const { createApp } = require('../src/app');

const DB = process.env.TEST_DATABASE_URL;
const PASSWORD = 'mat-khau-kiem-thu';

async function resetDb() {
  // Chốt an toàn: chỉ xóa cơ sở dữ liệu có chữ "test" trong tên.
  if (!/test/i.test(parseUrl(DB).database)) throw new Error('TEST_DATABASE_URL phải trỏ tới CSDL thử nghiệm có tên chứa "test"');
  const p = new Pool(DB, 1);
  await p.query('SET client_min_messages = warning; DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await p.end();
}

async function start(options = {}) {
  const app = await createApp({ databaseUrl: DB, adminPassword: PASSWORD, sessionSecret: 'bi-mat-kiem-thu', ...options });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  let cookie = '';
  async function call(method, url, { body, raw, admin = true, headers = {}, expect } = {}) {
    const res = await fetch(base + url, {
      method,
      headers: { 'X-Requested-With': 'pta', ...(admin && cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: raw || (body ? JSON.stringify(body) : undefined),
    });
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    if (expect !== undefined) assert.equal(res.status, expect, `${method} ${url}: ${JSON.stringify(data).slice(0, 300)}`);
    return { status: res.status, data, headers: res.headers };
  }
  async function login() {
    const r = await call('POST', '/api/admin/login', { body: { password: PASSWORD }, expect: 200 });
    cookie = r.headers.get('set-cookie').split(';')[0];
  }
  return { app, base, call, login, cookie: () => cookie };
}

module.exports = { DB, PASSWORD, resetDb, start };
