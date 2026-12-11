// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-03 08:51 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập — đọc tệp người dùng đưa lên (CSV / XLSX) thành bảng chuỗi, không thư viện ngoài.
/**
 * readSheet({ format, content }) ⇒ string[][] (dòng 1 = tiêu đề). Chỉ đọc, không đoán định dạng số (R-MONEY-13):
 *   csv   RFC 4180 (dấu phẩy hoặc chấm phẩy — đoán theo dòng đầu), bỏ BOM, ô có ngoặc kép / xuống dòng; `content` là chữ UTF-8.
 *   xlsx  `content` base64; trang tính ĐẦU TIÊN; ô số giữ đúng chuỗi trong tệp (số mũ như 1E-3 đổi thành thập phân bằng phép dịch chuỗi, không qua Number);
 *         ô chữ (bảng chuỗi chung / inlineStr), true/false; ô công thức lấy giá trị đã tính đã lưu; ô ngày của Excel là số sê-ri (giữ nguyên số — app tự đổi nếu cần).
 * Lỗi tệp ⇒ SheetReadError có lý do đọc được (không mang nội dung tệp). Trần: 5 001 dòng, 200 cột, 8 MB.
 * [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — trần dòng / byte đổi được bằng `limits` (nhập nền: 200 001 dòng · 50 MB); 200 cột giữ nguyên.
 */
import { inflateRawSync } from 'node:zlib';

/**
 * Default maximum rows (5001, header included) for immediate spreadsheet reads.
 * @bizcity-role GRD
 */
export const SHEET_MAX_ROWS = 5001;
/**
 * Maximum number of columns (200) accepted when reading a spreadsheet.
 * @bizcity-role GRD
 */
export const SHEET_MAX_COLS = 200;
/**
 * Default maximum file size (8 MB) for immediate spreadsheet reads.
 * @bizcity-role GRD
 */
export const SHEET_MAX_BYTES = 8 * 1024 * 1024;
/**
 * Supported spreadsheet input format: `'csv'` or `'xlsx'`.
 * @bizcity-role CTR INT
 */
export type SheetFormat = 'csv' | 'xlsx';
// [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — trần đọc truyền vào được (nhập nền: 200 001 dòng · 50 MB, entity/import-jobs.ts); mặc định giữ trần chạy ngay
/**
 * Trần đọc: số dòng tối đa (kể cả dòng tiêu đề) và số byte tối đa của tệp. Thiếu ⇒ trần chạy ngay (SHEET_MAX_ROWS / SHEET_MAX_BYTES).
 * @bizcity-role CTR GRD
 */
export interface SheetLimits { maxRows?: number; maxBytes?: number }
/**
 * Trần nhập nền (Q-N-5, chủ chốt 2026-12-03): 200 000 dòng dữ liệu (+ dòng tiêu đề), 50 MB; cột vẫn SHEET_MAX_COLS.
 * @bizcity-role GRD
 */
export const SHEET_BG_MAX_ROWS = 200_001;
/**
 * Maximum file size (50 MB) for background spreadsheet imports.
 * @bizcity-role GRD
 */
export const SHEET_BG_MAX_BYTES = 50 * 1024 * 1024;
const rowsOf = (l?: SheetLimits) => l?.maxRows ?? SHEET_MAX_ROWS;
const bytesOf = (l?: SheetLimits) => l?.maxBytes ?? SHEET_MAX_BYTES;
const mb = (b: number) => `${b / 1024 / 1024} MB`;

/**
 * Error thrown when a spreadsheet cannot be read, with a `reason` such as `too_large`, `not_zip`, `no_sheet`, `bad_xml`, `too_many_rows`, `too_many_cols` or `encrypted`.
 * @bizcity-role GRD
 */
export class SheetReadError extends Error {
  constructor(readonly reason: 'too_large' | 'not_zip' | 'no_sheet' | 'bad_xml' | 'too_many_rows' | 'too_many_cols' | 'encrypted', message: string) { super(message); this.name = 'SheetReadError'; }
}

/**
 * Đọc CSV. Dấu phân cách: chấm phẩy nếu dòng đầu có nhiều `;` hơn `,` (Excel tiếng Việt hay xuất `;`).
 * @bizcity-role INT FND
 */
export function parseCsv(text: string, limits?: SheetLimits): string[][] {
  const maxRows = rowsOf(limits);
  const s = text.replace(/^﻿/, '');
  const first = s.slice(0, s.search(/\r?\n|$/));
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
      if (rows.length > maxRows) throw new SheetReadError('too_many_rows', `Tệp quá ${maxRows - 1} dòng dữ liệu`);
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return trimRows(rows, maxRows);
}

/** Bỏ dòng trống ở cuối; kiểm số cột. */
function trimRows(rows: string[][], maxRows: number): string[][] {
  while (rows.length && rows[rows.length - 1]!.every((c) => c.trim() === '')) rows.pop();
  if (rows.length > maxRows) throw new SheetReadError('too_many_rows', `Tệp quá ${maxRows - 1} dòng dữ liệu`);
  if (rows.some((r) => r.length > SHEET_MAX_COLS)) throw new SheetReadError('too_many_cols', `Tệp quá ${SHEET_MAX_COLS} cột`);
  return rows;
}

// ── zip (chỉ đọc) ───────────────────────────────────────────────────────────────────────────────────────────────────────────
function unzipEntries(buf: Buffer, maxBytes: number): Map<string, Buffer> {
  const sig = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  const eocd = buf.lastIndexOf(sig);
  if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50 || eocd < 0) {
    // tệp .xlsx có mật khẩu là tệp OLE (D0 CF 11 E0), không phải zip
    if (buf.length > 8 && buf.readUInt32LE(0) === 0xe011cfd0) throw new SheetReadError('encrypted', 'Tệp Excel có mật khẩu: bỏ mật khẩu rồi tải lại');
    throw new SheetReadError('not_zip', 'Tệp không phải .xlsx (lưu lại bằng Excel dạng "Sổ làm việc Excel")');
  }
  const n = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new SheetReadError('not_zip', 'Tệp .xlsx hỏng (thư mục zip)');
    const method = buf.readUInt16LE(p + 10); const csize = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28); const el = buf.readUInt16LE(p + 30); const cl = buf.readUInt16LE(p + 32); const off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nl).toString('utf8');
    const lnl = buf.readUInt16LE(off + 26); const lel = buf.readUInt16LE(off + 28);
    const raw = buf.subarray(off + 30 + lnl + lel, off + 30 + lnl + lel + csize);
    if (/^(xl\/(workbook\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml))$/.test(name)) {
      const data = method === 8 ? inflateRawSync(raw, { maxOutputLength: maxBytes * 4 }) : method === 0 ? raw : null;
      if (!data) throw new SheetReadError('not_zip', 'Tệp .xlsx nén kiểu lạ');
      out.set(name, data);
    }
    p += 46 + nl + el + cl;
  }
  return out;
}

const unxml = (s: string) => s.replace(/&(lt|gt|quot|apos|amp|#x[0-9a-fA-F]+|#\d+);/g, (_, e: string) =>
  e === 'lt' ? '<' : e === 'gt' ? '>' : e === 'quot' ? '"' : e === 'apos' ? "'" : e === 'amp' ? '&' : String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)));
/** Chữ trong một ô / một mục chuỗi: nối mọi <t> (kể cả chữ định dạng nhiều đoạn), bỏ chữ phiên âm <rPh>. */
const textOf = (xml: string) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t\s*\/>/g)].map((m) => unxml(m[1] ?? '')).join('');

/**
 * "1.5E-3" ⇒ "0.0015" bằng dịch dấu chấm trên chuỗi (không qua Number).
 * @bizcity-role FND
 */
export function expandExponent(s: string): string {
  const m = /^(-?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(s);
  if (!m) return s;
  const [, sign, a, b = '', e] = m;
  const digits = a! + b; let point = a!.length + Number(e);
  let out: string;
  if (point <= 0) out = '0.' + '0'.repeat(-point) + digits;
  else if (point >= digits.length) out = digits + '0'.repeat(point - digits.length);
  else out = digits.slice(0, point) + '.' + digits.slice(point);
  out = out.replace(/^0+(?=\d)/, '');
  if (out.includes('.')) out = out.replace(/\.?0+$/, '');
  return (sign && out !== '0' ? '-' : '') + out;
}

// [2026-12-03 08:57 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập — Excel lưu số dạng gần đúng 17 chữ số (0.000001 ⇒ 9.9999999999999995E-7) nhưng chỉ dùng / hiện 15 chữ số có nghĩa:
//   đọc ô số ⇒ làm tròn về 15 chữ số có nghĩa (nửa lên, trên chuỗi + BigInt, không qua Number) ⇒ đúng con số người dùng thấy trong Excel.
/**
 * Chuỗi thập phân (đã bỏ số mũ) ⇒ tối đa 15 chữ số có nghĩa.
 * @bizcity-role FND
 */
export function excel15(s: string): string {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return s;
  const sign = m[1]!; const int = m[2]!; const frac = m[3] ?? '';
  const all = int + frac;
  const lead = all.search(/[1-9]/);
  if (lead < 0 || all.length - lead <= 15) return s;
  const keep = lead + 15;                                   // số chữ số (tính từ đầu `all`) được giữ
  let head = BigInt(all.slice(0, keep));
  if (Number(all[keep]) >= 5) head += 1n;
  let digits = head.toString().padStart(keep, '0');
  const point = int.length + (digits.length - keep);       // làm tròn lên có thể thêm một chữ số (9.99… ⇒ 10.0…)
  digits = digits.padEnd(Math.max(digits.length, point), '0');
  let out = point <= 0 ? '0.' + '0'.repeat(-point) + digits : digits.slice(0, point) + (digits.length > point ? '.' + digits.slice(point) : '');
  out = out.replace(/^0+(?=\d)/, '');
  if (out.includes('.')) out = out.replace(/\.?0+$/, '');
  return (sign && /[1-9]/.test(out) ? '-' : '') + out;
}

const colIndex = (ref: string) => { let n = 0; for (const ch of /^[A-Z]+/.exec(ref)?.[0] ?? '') n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };

/**
 * Đọc trang tính đầu tiên của một tệp .xlsx (base64 hoặc Buffer).
 * @bizcity-role INT
 */
export function readXlsx(input: Buffer, limits?: SheetLimits): string[][] {
  const maxRows = rowsOf(limits); const maxBytes = bytesOf(limits);
  if (input.length > maxBytes) throw new SheetReadError('too_large', `Tệp quá ${mb(maxBytes)}`);
  const files = unzipEntries(input, maxBytes);
  const wb = files.get('xl/workbook.xml')?.toString('utf8');
  const rels = files.get('xl/_rels/workbook.xml.rels')?.toString('utf8');
  if (!wb) throw new SheetReadError('no_sheet', 'Tệp .xlsx không có sổ làm việc');
  const firstRid = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb)?.[1];
  const target = firstRid && rels ? new RegExp(`<Relationship\\b[^>]*Id="${firstRid}"[^>]*Target="([^"]+)"`).exec(rels)?.[1] ?? new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${firstRid}"`).exec(rels)?.[1] : undefined;
  const sheetPath = target ? (target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`) : 'xl/worksheets/sheet1.xml';
  const sheet = files.get(sheetPath)?.toString('utf8');
  if (!sheet) throw new SheetReadError('no_sheet', 'Tệp .xlsx không có trang tính đọc được');
  const shared = [...(files.get('xl/sharedStrings.xml')?.toString('utf8') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]!));
  const rows: string[][] = [];
  for (const rm of sheet.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g)) {
    const r = Number(/\br="(\d+)"/.exec(rm[1] ?? rm[3] ?? '')?.[1] ?? rows.length + 1) - 1;
    if (r >= maxRows) throw new SheetReadError('too_many_rows', `Tệp quá ${maxRows - 1} dòng dữ liệu`);
    const cells: string[] = [];
    let next = 0;
    for (const cm of (rm[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1]!; const body = cm[2] ?? '';
      const ref = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1];
      const c = ref ? colIndex(ref) : next;
      next = c + 1;
      if (c >= SHEET_MAX_COLS) throw new SheetReadError('too_many_cols', `Tệp quá ${SHEET_MAX_COLS} cột`);
      const t = /\bt="([^"]+)"/.exec(attrs)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let val = '';
      if (t === 's') val = shared[Number(v)] ?? '';
      else if (t === 'inlineStr') val = textOf(body);
      else if (t === 'b') val = v === '1' ? 'true' : v === '0' ? 'false' : '';
      else if (t === 'str' || t === 'e') val = unxml(v ?? '');
      else val = v === undefined ? '' : excel15(expandExponent(unxml(v).trim()));
      while (cells.length < c) cells.push('');
      cells[c] = val;
    }
    while (rows.length < r) rows.push([]);
    rows[r] = cells;
  }
  // [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — không trải 200 000 dòng làm tham số Math.max(...) (quá ngăn xếp)
  let width = 0;
  for (const r of rows) if (r.length > width) width = r.length;
  return trimRows(rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? '')), maxRows);
}

/**
 * Đọc tệp theo định dạng. `content`: csv = chữ UTF-8, xlsx = base64.
 * @bizcity-role INT
 */
export function readSheet(a: { format: SheetFormat; content: string }, limits?: SheetLimits): string[][] {
  if (a.format === 'csv') {
    if (Buffer.byteLength(a.content, 'utf8') > bytesOf(limits)) throw new SheetReadError('too_large', `Tệp quá ${mb(bytesOf(limits))}`);
    return parseCsv(a.content, limits);
  }
  return readXlsx(Buffer.from(a.content, 'base64'), limits);
}
