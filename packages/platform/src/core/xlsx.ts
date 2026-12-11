// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-03 12:20 AM Johnny Chu - Chu Hoàng Anh] KHUNG-REPORT-2 — tệp Excel (.xlsx) một trang tính, không thư viện ngoài (S005-F8-3 dùng lại được).
/**
 * xlsxWorkbook({ sheet, columns, rows, footer? }) ⇒ Buffer .xlsx (Office Open XML, zip nén deflate — Excel / LibreOffice / Google Sheets đều mở).
 *   R-MONEY-13: cột số ghi ô kiểu SỐ THẬT từ chuỗi thập phân (không qua Number của JS). Excel chỉ giữ 15 chữ số có nghĩa ⇒ số dài hơn ghi dạng chữ
 *   (không âm thầm làm tròn). Ô chữ ghi `inlineStr` ⇒ không bao giờ là công thức (chặn chèn công thức). Ký tự điều khiển bị bỏ (XML 1.0 không nhận).
 */
import { deflateRawSync } from 'node:zlib';

/**
 * Column of an exported sheet: header label, `text` or `number` kind and optional width.
 * @bizcity-role CTR INT
 */
export interface XlsxColumn { label: string; kind: 'text' | 'number'; width?: number }
/**
 * Single-sheet workbook input for `xlsxWorkbook`: sheet name, columns, rows and optional footer row.
 * @bizcity-role CTR INT
 */
export interface XlsxSheet { sheet: string; columns: readonly XlsxColumn[]; rows: readonly (readonly unknown[])[]; footer?: readonly unknown[] }

const DEC = /^-?(\d+)(?:\.(\d+))?$/;
/**
 * Chuỗi thập phân Excel giữ đúng được (≤ 15 chữ số có nghĩa) — dài hơn ⇒ ghi chữ.
 * @bizcity-role FND
 */
export function excelExactNumber(s: string): boolean {
  const m = DEC.exec(s);
  if (!m) return false;
  const digits = (m[1]!.replace(/^0+/, '') + (m[2] ?? '').replace(/0+$/, '')).replace(/^0+/, '');
  return digits.length <= 15;
}

const xml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/**
 * Convert a zero-based column index to its Excel column letters (0 to `A`, 26 to `AA`).
 * @bizcity-role FND
 */
export function colName(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = (n - 1 - ((n - 1) % 26)) / 26) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const text = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'bigint' || typeof v === 'boolean' ? String(v) : JSON.stringify(v));
const isNum = (v: unknown, kind: XlsxColumn['kind']) =>
  kind === 'number' && (typeof v === 'string' || typeof v === 'bigint' || (typeof v === 'number' && Number.isFinite(v))) && excelExactNumber(text(v));
// [2026-12-03 12:28 AM Johnny Chu - Chu Hoàng Anh] KHUNG-REPORT-2 — kiểu ô: 0 thường · 1 đậm · 2+d số d chữ số lẻ · 18+d số đậm (dấu phân cách nghìn, không hiện 1E+12)
const NUM_STYLE = 2;
const NUM_BOLD = 18;
const MAX_DEC = 15;
const DECS = Array.from({ length: MAX_DEC + 1 }, (_, d) => d);
function cell(ref: string, v: unknown, kind: XlsxColumn['kind'], bold: boolean, dec: number): string {
  if (v === null || v === undefined || v === '') return '';
  const s = text(v);
  if (isNum(v, kind)) return `<c r="${ref}" s="${(bold ? NUM_BOLD : NUM_STYLE) + dec}"><v>${s}</v></c>`;
  return `<c r="${ref}" t="inlineStr"${bold ? ' s="1"' : ''}><is><t xml:space="preserve">${xml(s)}</t></is></c>`;
}

// [2026-12-05 12:24 PM Johnny Chu - Chu Hoàng Anh] LIST-EXPORT-NEN — lớn nhất theo vòng lặp: Math.max(...mảng) vượt trần đối số của V8 ở ~150 000 dòng ("Maximum call stack size exceeded", đo 200 000 dòng)
/** Giá trị lớn nhất của f(ô cột i) trên mọi dòng + dòng chân, bắt đầu từ `start`. */
function maxOver(x: XlsxSheet, i: number, start: number, f: (v: unknown) => number): number {
  let m = start;
  for (const r of x.rows) { const n = f(r[i]); if (n > m) m = n; }
  if (x.footer) { const n = f(x.footer[i]); if (n > m) m = n; }
  return m;
}

function sheetXml(x: XlsxSheet): string {
  // số chữ số lẻ của cột = nhiều nhất trong các ô số của cột (hiện đúng như số đã có, không cắt)
  const dec = x.columns.map((c, i) => Math.min(MAX_DEC, maxOver(x, i, 0, (v) => (isNum(v, c.kind) ? (text(v).split('.')[1] ?? '').length : 0))));
  const row = (r: number, vals: readonly unknown[], bold: boolean) =>
    `<row r="${r}">${x.columns.map((c, i) => cell(`${colName(i)}${r}`, vals[i], c.kind, bold, dec[i]!)).join('')}</row>`;
  const out = [row(1, x.columns.map((c) => c.label), true), ...x.rows.map((v, i) => row(i + 2, v, false))];
  if (x.footer) out.push(row(x.rows.length + 2, x.footer, true));
  // [2026-12-03 12:32 AM Johnny Chu - Chu Hoàng Anh] KHUNG-REPORT-2 — độ rộng cột theo nội dung (số tính cả dấu phân cách nghìn) — không hiện ####
  const shown = (v: unknown, c: XlsxColumn) => {
    if (v === null || v === undefined || v === '') return 0;
    const s = text(v);
    if (!isNum(v, c.kind)) return [...s].length;
    const intLen = s.replace(/^-/, '').split('.')[0]!.length;
    return s.length + (intLen - 1 - ((intLen - 1) % 3)) / 3; // số dấu phân cách nghìn (chia nguyên, không làm tròn)
  };
  const width = (c: XlsxColumn, i: number) => c.width ?? Math.min(60, Math.max(8, 2 + maxOver(x, i, shown(c.label, { label: '', kind: 'text' }), (v) => shown(v, c))));
  const cols = x.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${width(c, i)}" customWidth="1"/>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    + `<cols>${cols}</cols><sheetData>${out.join('')}</sheetData></worksheet>`;
}

// ── zip ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
/**
 * Compute the CRC-32 checksum of a buffer as an unsigned 32-bit number (used for zip entries).
 * @bizcity-role FND
 */
export function crc32(b: Buffer): number { let c = -1; for (const x of b) c = CRC[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ -1) >>> 0; }

/**
 * Zip tối thiểu (deflate, không mã hoá, không zip64) — đủ cho tệp Office vài MB.
 * @bizcity-role FND
 */
export function zip(files: readonly { name: string; data: Buffer }[]): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8');
    const body = deflateRawSync(f.data);
    const crc = crc32(f.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(0, 10); local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(f.data.length, 22);
    local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(8, 10);
    cen.writeUInt32LE(0, 12); cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(body.length, 20); cen.writeUInt32LE(f.data.length, 24);
    cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(off, 42);
    parts.push(local, name, body);
    central.push(cen, name);
    off += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

/**
 * Một trang tính ⇒ tệp .xlsx. Tên trang ≤ 31 ký tự, bỏ ký tự Excel cấm.
 * @bizcity-role INT
 */
export function xlsxWorkbook(x: XlsxSheet): Buffer {
  const name = xml((x.sheet.replace(/[\\/?*[\]:]/g, ' ').trim() || 'Sheet1').slice(0, 31));
  const t = (s: string) => Buffer.from(s, 'utf8');
  return zip([
    { name: '[Content_Types].xml', data: t('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>') },
    { name: '_rels/.rels', data: t('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') },
    { name: 'xl/workbook.xml', data: t('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + `<sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
    { name: 'xl/_rels/workbook.xml.rels', data: t('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
      + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>') },
    { name: 'xl/styles.xml', data: t('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + `<numFmts count="${MAX_DEC + 1}">${DECS.map((d) => `<numFmt numFmtId="${164 + d}" formatCode="${d ? `#,##0.${'0'.repeat(d)}` : '#,##0'}"/>`).join('')}</numFmts>`
      + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
      + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
      + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
      + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      + `<cellXfs count="${NUM_BOLD + MAX_DEC + 1}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>`
      + DECS.map((d) => `<xf numFmtId="${164 + d}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join('')
      + DECS.map((d) => `<xf numFmtId="${164 + d}" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>`).join('') + '</cellXfs>'
      + '</styleSheet>') },
    { name: 'xl/worksheets/sheet1.xml', data: t(sheetXml(x)) },
  ]);
}
