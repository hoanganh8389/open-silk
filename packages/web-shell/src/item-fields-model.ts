// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 — màn danh sách trường tuỳ biến theo loại (đọc `catalog.item.fields.table`, xuất `.fields.export`, nhập `.fields.import`): phần THUẦN.
/**
 * Luật: cột = trường của MỘT loại (bản mới nhất đã nạp); ô chưa nhập = trống (không đoán); không tiền (UIF-R07).
 * Nhập từ tệp: màn đọc CSV (hoặc dán từ Excel) → dòng `{ code, values }` → gọi `fields.import` CHẠY THỬ → hiện lỗi THEO DÒNG → người dùng bấm ghi.
 * Tất cả hoặc không gì ở máy chủ; ô trống = bỏ qua (xoá phải làm có chủ ý ở màn một mặt hàng). Màn không tự sửa giá trị người dùng.
 * @bizcity-role CTR UIX
 */
export interface FieldColumn { name: string; label: string; kind: string; required: boolean }
/**
 * Row of the item fields table: item id, code, name, status, item type version and field values by name (`null` when not entered).
 * @bizcity-role CTR DAT
 */
export interface FieldsTableRow { item_id: string; code: string; name: string; status: string; type_version: number; values: Record<string, string | boolean | null> }
/**
 * Page of the item fields table for one item type: type key and version, field columns, rows and `next_cursor`.
 * @bizcity-role CTR DAT
 */
export interface FieldsTable { type_key: string; type_version: number; columns: FieldColumn[]; rows: FieldsTableRow[]; next_cursor: string | null }
/**
 * One row to import into item fields: item `code` and field values by name.
 * @bizcity-role CTR DAT
 */
export interface ImportRow { code: string; values: Record<string, string> }
/**
 * Per-row error from a field import dry run: row number, item code, field, reason code and message.
 * @bizcity-role CTR GRD
 */
export interface ImportError { row: number; code: string | null; field: string | null; reason: string; message: string }
/**
 * Maximum number of rows (500) read from one item fields import file.
 * @bizcity-role CTR GRD
 */
export const IMPORT_MAX_ROWS = 500;

/**
 * Hiển thị một ô: bool ⇒ Có / Không, chưa nhập ⇒ rỗng (KHÔNG "0" hay "false" giả).
 * @bizcity-role UIX
 */
export function cellText(v: string | boolean | null | undefined, kind: string): string {
  if (v === null || v === undefined) return '';
  if (kind === 'bool' || typeof v === 'boolean') return v === true || v === 'true' ? 'Có' : 'Không';
  return String(v);
}
/**
 * Số trường bắt buộc còn trống của một dòng (để màn đánh dấu "thiếu").
 * @bizcity-role GRD UIX
 */
export function missingRequired(row: FieldsTableRow, cols: readonly FieldColumn[]): string[] {
  return cols.filter((c) => c.required && (row.values[c.name] === null || row.values[c.name] === undefined)).map((c) => c.name);
}
/**
 * Tóm tắt đầu bảng: số mặt hàng đã tải, số dòng thiếu bắt buộc. `more` ⇒ chỉ là "đã tải".
 * @bizcity-role UIX
 */
export function tableSummary(t: Pick<FieldsTable, 'columns' | 'rows' | 'next_cursor'>): { rows: number; incomplete: number; more: boolean } {
  return { rows: t.rows.length, incomplete: t.rows.filter((r) => missingRequired(r, t.columns).length > 0).length, more: t.next_cursor !== null };
}

/**
 * Tách CSV (dấu , hoặc ; hoặc TAB — dán từ Excel là TAB), có ngoặc kép "..." và "" thoát. Không dùng thư viện; dòng trống bị bỏ.
 * @bizcity-role FND
 */
export function parseDelimited(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const first = src.split(/\r?\n/, 1)[0] ?? '';
  const sep = first.includes('\t') ? '\t' : (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = []; let row: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (q) { if (c === '"') { if (src[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; continue; }
    if (c === '"' && cur === '') q = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((x) => x.trim() !== '')) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some((x) => x.trim() !== '')) rows.push(row);
  return rows;
}
const clean = (s: string) => s.replace(/\s*\*\s*$/, '').trim().toLowerCase();

/**
 * Result of `parseImportText`: parsed `rows` and human-readable `problems` with the file.
 * @bizcity-role CTR UIX
 */
export interface ParsedImport { rows: ImportRow[]; problems: string[] }
/**
 * Đọc tệp nhập theo tiêu đề cột: cột đầu "Mã" (bắt buộc), "Tên" (bỏ qua), còn lại khớp NHÃN hoặc TÊN trường của loại (bỏ dấu `*` đuôi, không phân biệt hoa thường).
 * Tiêu đề lạ ⇒ báo (không đoán, không bỏ im); thiếu cột Mã ⇒ không đọc; quá 500 dòng ⇒ báo, chỉ giữ 500 đầu.
 * @bizcity-role FND GRD
 */
export function parseImportText(text: string, columns: readonly FieldColumn[]): ParsedImport {
  const grid = parseDelimited(text);
  if (grid.length === 0) return { rows: [], problems: ['Tệp trống.'] };
  const head = grid[0]!.map(clean);
  const codeAt = head.findIndex((h) => h === 'mã' || h === 'ma' || h === 'code');
  if (codeAt < 0) return { rows: [], problems: ['Thiếu cột "Mã" ở dòng đầu — dùng tệp xuất từ màn này làm mẫu.'] };
  const problems: string[] = []; const byCol = new Map<number, string>();
  head.forEach((h, i) => {
    if (i === codeAt || h === 'tên' || h === 'ten' || h === 'name' || h === '') return;
    const c = columns.find((x) => clean(x.label) === h || x.name === h);
    if (c) byCol.set(i, c.name); else problems.push(`Cột "${grid[0]![i]!.trim()}" không phải trường của loại này — bỏ qua.`);
  });
  if (byCol.size === 0) problems.push('Không có cột trường nào khớp loại này.');
  const rows: ImportRow[] = [];
  for (const r of grid.slice(1)) {
    const code = (r[codeAt] ?? '').trim(); if (!code) continue;
    const values: Record<string, string> = {};
    for (const [i, name] of byCol) { const v = (r[i] ?? '').trim(); if (v !== '') values[name] = v; }
    rows.push({ code, values });
  }
  if (rows.length > IMPORT_MAX_ROWS) { problems.push(`Tệp có ${rows.length} dòng — mỗi lần nhập tối đa ${IMPORT_MAX_ROWS}; chỉ lấy ${IMPORT_MAX_ROWS} dòng đầu.`); rows.length = IMPORT_MAX_ROWS; }
  return { rows, problems };
}

const REASON: Record<string, string> = {
  ITEM_NOT_FOUND: 'Không có mặt hàng mang mã này', TYPE_MISMATCH: 'Mặt hàng thuộc loại khác', ITEM_RETIRED: 'Mặt hàng đã ngừng — không sửa', DUPLICATE_CODE: 'Mã xuất hiện hai lần trong tệp',
  EMPTY_ROW: 'Dòng không có giá trị nào', FIELD_UNKNOWN: 'Trường không thuộc loại này', FIELD_INVALID: 'Giá trị không hợp lệ', FIELD_REQUIRED: 'Trường bắt buộc',
};
/**
 * Một lỗi nhập thành câu cho người đọc: "Dòng 3 · SP-9 · Hãng: …". Mã lạ ⇒ giữ nguyên thông điệp của máy chủ.
 * @bizcity-role UIX
 */
export function importErrorLine(e: ImportError, columns: readonly FieldColumn[]): string {
  const f = e.field ? columns.find((c) => c.name === e.field)?.label ?? e.field : null;
  return [`Dòng dữ liệu ${e.row}`, e.code, f, REASON[e.reason] ? `${REASON[e.reason]}${e.message && e.message !== REASON[e.reason] ? ` — ${e.message}` : ''}` : e.message].filter(Boolean).join(' · ');
}
/**
 * Kết quả chạy thử → câu tóm tắt + có được bấm "Ghi" không (chỉ khi KHÔNG lỗi và có ít nhất một dòng).
 * @bizcity-role UIX GRD
 */
export function importOutcome(r: { ok: number; errors: ImportError[]; written: boolean }): { canWrite: boolean; line: string } {
  if (r.written) return { canWrite: false, line: `Đã ghi ${r.ok} mặt hàng.` };
  if (r.errors.length) return { canWrite: false, line: `${r.errors.length} dòng lỗi — chưa ghi dòng nào (tất cả hoặc không gì). Sửa tệp rồi nạp lại.` };
  return { canWrite: r.ok > 0, line: `Chạy thử đạt: ${r.ok} mặt hàng sẽ được cập nhật.` };
}
