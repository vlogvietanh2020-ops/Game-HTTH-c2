'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Đọc tệp .env khi chạy trên máy cá nhân (Render dùng biến môi trường).
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
}

const { createApp } = require('./src/app');

createApp({
  databaseUrl: process.env.DATABASE_URL,
  adminPassword: process.env.ADMIN_PASSWORD,
  sessionSecret: process.env.SESSION_SECRET,
  publicUrl: process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL,
  behindRender: process.env.RENDER === 'true',
}).then((app) => {
  const port = Number(process.env.PORT || 3000);
  app.server.listen(port, '0.0.0.0', () => console.log(`Periodic Table Adventure đang chạy tại cổng ${port}`));
  const stop = () => { app.close().finally(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}).catch((e) => {
  console.error('Không khởi động được:', e.message);
  process.exit(1);
});
