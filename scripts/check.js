'use strict';
// Kiểm tra cú pháp toàn bộ mã JavaScript.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const files = ['server.js', ...['src', 'public/js', 'scripts', 'test'].flatMap((d) => fs.readdirSync(path.join(root, d)).filter((f) => f.endsWith('.js')).map((f) => `${d}/${f}`))];
for (const f of files) execFileSync(process.execPath, ['--check', path.join(root, f)], { stdio: 'inherit' });
console.log(`Cú pháp hợp lệ: ${files.length} tệp.`);
