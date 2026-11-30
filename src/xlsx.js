'use strict';
// Đọc/ghi tệp Excel .xlsx (Office Open XML) ở mức cần thiết cho dự án.
const { zip, unzip } = require('./zip');

const esc = (s) => String(s)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function unesc(s) {
  return s.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e];
  });
}

function colName(i) {
  let s = '';
  for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}
const colIndex = (ref) => [...ref.match(/^[A-Z]+/)[0]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

// sheets: [{ name, rows: [[..]], widths: [..], validations: [{col, list: [..]}] }]
function writeXlsx(sheets) {
  const files = [];
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  files.push(['[Content_Types].xml', `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`]);
  files.push(['_rels/.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`]);
  files.push(['xl/workbook.xml', `${head}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`]);
  files.push(['xl/_rels/workbook.xml.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`]);
  files.push(['xl/styles.xml', `${head}<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F4E78"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`]);
  sheets.forEach((s, i) => {
    const data = s.rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => {
      if (v === null || v === undefined || v === '') return '';
      const ref = colName(c) + (r + 1);
      const style = r === 0 ? 1 : 2;
      if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
      return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    }).join('')}</row>`).join('');
    const cols = s.widths ? `<cols>${s.widths.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
    const dv = s.validations?.length ? `<dataValidations count="${s.validations.length}">${s.validations.map((v) => `<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${colName(v.col)}2:${colName(v.col)}2000"><formula1>"${esc(v.list.join(','))}"</formula1></dataValidation>`).join('')}</dataValidations>` : '';
    files.push([`xl/worksheets/sheet${i + 1}.xml`, `${head}<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${data}</sheetData>${dv}</worksheet>`]);
  });
  return zip(files);
}

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`));
  return m ? unesc(m[1] ?? m[2]) : null;
};
// Ghép mọi đoạn <t> (kể cả định dạng nhiều kiểu chữ), bỏ phiên âm <rPh>.
const textOf = (xml) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/t>)/g)]
  .map((m) => unesc(m[1] || '')).join('')
  .replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

// Trả về [{ name, rows }] ; rows[i] tương ứng dòng Excel i+1.
function readXlsx(buffer, maxRows = 5001) {
  const files = unzip(buffer);
  // Bỏ tiền tố không gian tên (vd. <x:row>) để xử lý thống nhất.
  const get = (n) => files.get(n)?.toString('utf8').replace(/<(\/?)[A-Za-z][\w.-]*:/g, '<$1');
  const workbook = get('xl/workbook.xml');
  const rels = get('xl/_rels/workbook.xml.rels');
  if (!workbook || !rels) throw new Error('Tệp không phải định dạng .xlsx hợp lệ');
  const targets = {};
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) targets[attr(m[0], 'Id')] = attr(m[0], 'Target');
  const shared = [...(get('xl/sharedStrings.xml') || '').matchAll(/<si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/si>)/g)]
    .map((m) => textOf(m[1] || ''));
  return [...workbook.matchAll(/<sheet\b[^>]*>/g)].map((m) => {
    const name = attr(m[0], 'name');
    const target = targets[attr(m[0], 'r:id') || attr(m[0], 'id')];
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
    const xml = get(path) || '';
    const rows = [];
    let rowNo = 0;
    for (const r of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      rowNo = Number(attr(r[1], 'r')) || rowNo + 1;
      if (!r[2]) continue;
      const row = [];
      let col = -1;
      for (const c of r[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = attr(c[1], 'r');
        col = ref ? colIndex(ref) : col + 1;
        if (col > 200 || c[2] === undefined) continue;
        const type = attr(c[1], 't');
        const v = c[2].match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/);
        let value = '';
        if (type === 'inlineStr') value = textOf(c[2]);
        else if (v) {
          if (type === 's') value = shared[Number(v[1])] ?? '';
          else if (type === 'str' || type === 'e') value = unesc(v[1]);
          else if (type === 'b') value = v[1] === '1' ? 'TRUE' : 'FALSE';
          else value = String(Number(v[1]));
        }
        row[col] = value;
      }
      if (row.some((x) => x !== undefined && x !== '')) {
        if (rowNo > maxRows) throw new Error(`Tệp có quá nhiều dòng (tối đa ${maxRows - 1} câu hỏi)`);
        rows[rowNo - 1] = row;
      }
    }
    return { name, rows };
  });
}

module.exports = { writeXlsx, readXlsx };
