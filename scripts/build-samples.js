'use strict';
// Sinh lại tệp Excel mẫu và ngân hàng câu hỏi mẫu từ data/questions.json.
const fs = require('node:fs');
const path = require('node:path');
const { templateXlsx, exportXlsx } = require('../src/questions');
const root = path.join(__dirname, '..');
const bank = JSON.parse(fs.readFileSync(path.join(root, 'data', 'questions.json'), 'utf8'));
fs.writeFileSync(path.join(root, 'samples', 'Mau-nhap-cau-hoi.xlsx'), templateXlsx());
// Cột ID để trống: có thể nhập vào hệ thống rỗng.
fs.writeFileSync(path.join(root, 'samples', `Ngan-hang-cau-hoi-mau-${bank.length}.xlsx`), exportXlsx(bank.map((q) => ({ ...q, id: '' }))));
console.log(`Đã tạo 2 tệp Excel trong samples/ (${bank.length} câu).`);
