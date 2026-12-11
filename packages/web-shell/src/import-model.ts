// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-04 10:19 AM Johnny Chu - Chu Hoàng Anh] S005-F8-3 màn "Nhập từ tệp" (mockup n1…n7, chủ duyệt 2026-12-03; bàn giao lane T #288) — phần THUẦN của sheet nhập
/**
 * Hợp đồng với lõi (docs/ui/NHAP-TU-TEP.md, entity/entity.ts, entity/import-jobs.ts):
 *   <entity>.import          { file: { format, content }, mapping?, dryRun }   ≤ 5 000 dòng; có lỗi ⇒ không ghi dòng nào
 *   <entity>.import-start    { file, fileName?, mapping?, autoWrite }           nhập nền (tệp lớn hơn), trả việc nhập
 *   <entity>.import-template {}                                                tệp mẫu .xlsx (base64)
 *   core.imports.get / .errors / .cancel / .write                              việc nền của chính người gọi
 *   core.me.meta.list { prefix: 'bizcity.import.mappings' }                    cách ghép đã nhớ (Q-N-1) — lõi tự ghi, màn chỉ đọc
 * Mọi chữ người dùng thấy qua `t` (khoá `shell` · import.*). Không đọc xlsx ở trình duyệt: tiêu đề của tệp lấy từ lõi
 * (`columns` / `unmatched` khi chạy thử được, `details.headers` khi ghép cột sai / thiếu).
 */
import type { Call } from './components.js';
import type { FieldMeta, ScreenMeta } from './model.js';
import { shellT, type ShellT } from './i18n-core.js';

/**
 * Supported import file format: `csv` or `xlsx`.
 * @bizcity-role CTR DAT
 */
export type ImportFormat = 'csv' | 'xlsx';
/**
 * Giới hạn hiện ở bước ① (đúng trần của lõi — Q-N-5).
 * @bizcity-role CTR GRD
 */
export const IMPORT_LIMITS = { syncRows: 5000, syncMb: 8, bgRows: 200000, bgMb: 50, cols: 200 } as const;
/**
 * User meta key under which remembered import column mappings are stored per entity.
 * @bizcity-role DAT UIX
 */
export const IMPORT_MAPPINGS_KEY = 'bizcity.import.mappings';

/**
 * Mã action suy từ `meta.import.id` (`<entity>.import`).
 * @bizcity-role DAT CTR
 */
export function importActions(meta: ScreenMeta): null | { run: string; start: string; template: string } {
  const id = meta.import?.id;
  if (!id || !id.endsWith('.import')) return null;
  const base = id.slice(0, -'.import'.length);
  return { run: id, start: `${base}.import-start`, template: `${base}.import-template` };
}

/**
 * Kiểu tệp theo đuôi; không nhận ⇒ null.
 * @bizcity-role DAT FND
 */
export function formatOf(name: string): ImportFormat | null {
  const m = /\.([a-z0-9]+)$/i.exec(name.trim());
  const ext = m?.[1]?.toLowerCase();
  return ext === 'xlsx' ? 'xlsx' : ext === 'csv' ? 'csv' : null;
}

/**
 * Kiểm trước khi đọc (không tốn đọc tệp lớn): sai đuôi · quá trần nhập nền. Số dòng chỉ lõi biết.
 * @bizcity-role GRD DAT
 */
export function precheckFile(f: { name: string; size: number }): { ok: true; format: ImportFormat } | { ok: false; reason: 'bad_type' | 'too_large' } {
  const format = formatOf(f.name);
  if (!format) return { ok: false, reason: 'bad_type' };
  if (f.size > IMPORT_LIMITS.bgMb * 1024 * 1024) return { ok: false, reason: 'too_large' };
  return { ok: true, format };
}

/**
 * Byte ⇒ base64 (theo khúc, không tràn ngăn xếp với tệp lớn).
 * @bizcity-role FND
 */
export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
/**
 * Nội dung gửi lõi: xlsx = base64; csv = chữ UTF-8 (lõi tự bỏ BOM).
 * @bizcity-role DAT FND
 */
export function encodeFile(format: ImportFormat, bytes: Uint8Array): string {
  return format === 'xlsx' ? toBase64(bytes) : new TextDecoder('utf-8').decode(bytes);
}

/**
 * Tệp tải về (tệp mẫu, xuất danh sách, lỗi của việc nền): base64 hay chữ ⇒ byte + kiểu.
 * @bizcity-role DAT FND
 */
export function decodeDownload(r: { filename?: string; contentType?: string; content?: string; encoding?: string }, fallbackName = 'tep'): { filename: string; type: string; bytes: Uint8Array } {
  const content = r.content ?? '';
  const bytes = r.encoding === 'base64' ? Uint8Array.from(atob(content), (c) => c.charCodeAt(0)) : new TextEncoder().encode(content);
  return { filename: r.filename || fallbackName, type: r.contentType || 'application/octet-stream', bytes };
}

/**
 * Column mapping reported by the core import: target field, label, matched file header, how it was matched and whether it is required.
 * @bizcity-role CTR DAT
 */
export interface ImportColumn { field: string; label: string; header: string | null; source: 'mapping' | 'auto' | 'none'; required: boolean }
/**
 * One validation error from an import run: row number, field and message.
 * @bizcity-role CTR GRD
 */
export interface ImportErrorRow { row: number; field: string; message: string }
/**
 * Result of an import dry run or write: accepted row count, row errors, whether rows were written, column mapping, unmatched headers and preview rows.
 * @bizcity-role CTR DAT
 */
export interface ImportResult { ok: number; errors: ImportErrorRow[]; written: boolean; columns: ImportColumn[]; unmatched: string[]; preview: Record<string, unknown>[] }

/**
 * Một dòng của bảng ghép cột (bước ②). `how`: tự khớp · ghép tay · bỏ qua · thiếu.
 * @bizcity-role CTR UIX
 */
export interface MapRow { field: string; label: string; required: boolean; header: string | null; how: 'auto' | 'manual' | 'skip' | 'missing' }
/**
 * Người dùng đã chọn: trường ⇒ tiêu đề ('' = bỏ qua).
 * @bizcity-role CTR UIX
 */
export type MapChoice = Record<string, string>;

const norm = (h: string) => h.trim().replace(/\s*\*$/, '').toLowerCase();

/**
 * Dựng bảng ghép cột. Có `columns` của lõi (chạy thử được) ⇒ theo lõi; chỉ có lỗi thiếu cột ⇒ theo trường của form + `missing`.
 * `choice` (người dùng vừa chọn / cách ghép đã nhớ) đè lên kết quả của lõi.
 * @bizcity-role UIX DAT
 */
export function mapRows(src: { columns?: ImportColumn[]; fields?: FieldMeta[]; missing?: string[]; headers?: string[] }, choice: MapChoice = {}): MapRow[] {
  const how = (c: ImportColumn): MapRow['how'] => (c.source === 'none' ? (c.required ? 'missing' : 'skip') : c.source === 'mapping' ? 'manual' : 'auto');
  // [2026-12-04 10:33 AM Johnny Chu - Chu Hoàng Anh] S005-F8-3 — lỗi thiếu cột của lõi chỉ có `missing` + `headers`: đoán cột tự khớp theo ĐÚNG luật tên của lõi (nhãn / tên trường,
  //   bỏ "*", không phân biệt hoa thường) để bảng và "cột không dùng" khớp mockup n2. Bí danh trường (aliases) màn không biết ⇒ trường đó hiện "(tự khớp khi chạy thử)".
  //   Yêu cầu lane T: lỗi thiếu cột gửi kèm `columns` như kết quả chạy thử — có rồi thì bỏ đoán.
  const guess = (f: FieldMeta) => src.headers?.find((h) => [f.label, f.name].some((a) => norm(a) === norm(h))) ?? null;
  const base: MapRow[] = src.columns
    ? src.columns.map((c) => ({ field: c.field, label: c.label, required: c.required, header: c.header, how: how(c) }))
    : (src.fields ?? []).filter((f) => !f.readOnly).map((f) => ({ field: f.name, label: f.label, required: !!f.required, header: src.missing?.includes(f.name) ? null : guess(f), how: src.missing?.includes(f.name) ? 'missing' : 'auto' }));
  return base.map((r) => (choice[r.field] === undefined ? r : chooseColumn(r, choice[r.field]!)));
}

/**
 * Giá trị ô chọn "để lõi tự khớp" (chưa biết cột nào — vd khi lõi chỉ báo thiếu cột khác). Không trùng được tiêu đề thật.
 * @bizcity-role UIX
 */
export const AUTO_PICK = '\u0000auto';
/**
 * Người dùng chọn cột cho một trường ('' = bỏ qua; trường bắt buộc ⇒ thiếu; AUTO_PICK = để lõi tự khớp).
 * @bizcity-role UIX
 */
export function chooseColumn(r: MapRow, header: string): MapRow {
  if (header === AUTO_PICK) return { ...r, header: null, how: 'auto' };
  return header === '' ? { ...r, header: null, how: r.required ? 'missing' : 'skip' } : { ...r, header, how: 'manual' };
}

/**
 * Ánh xạ gửi lõi: chỉ phần người dùng chọn (ghép tay · bỏ qua); phần tự khớp để lõi tự khớp.
 * @bizcity-role UIX DAT
 */
export function buildMapping(rows: MapRow[]): MapChoice {
  const out: MapChoice = {};
  for (const r of rows) {
    if (r.how === 'manual' && r.header) out[r.field] = r.header;
    else if (r.how === 'skip') out[r.field] = '';
  }
  return out;
}

/**
 * Thiếu trường bắt buộc ⇒ khoá "Tiếp".
 * @bizcity-role GRD UIX
 */
export const mappingBlocked = (rows: MapRow[]): MapRow[] => rows.filter((r) => r.required && r.how === 'missing');

/**
 * Tiêu đề của tệp chưa được ghép vào trường nào ("Cột trong tệp không dùng").
 * @bizcity-role UIX DAT
 */
export function unusedHeaders(headers: string[], rows: MapRow[]): string[] {
  const used = new Set(rows.filter((r) => r.header).map((r) => norm(r.header!)));
  return headers.filter((h) => h.trim() !== '' && !used.has(norm(h)));
}

/**
 * Tiêu đề của tệp suy từ kết quả chạy thử (đã ghép + không dùng).
 * @bizcity-role UIX DAT
 */
export function headersOf(res: Pick<ImportResult, 'columns' | 'unmatched'>): string[] {
  return [...res.columns.filter((c) => c.header).map((c) => c.header!), ...res.unmatched];
}

/**
 * Cách ghép đã nhớ cho thực thể (Q-N-1: theo người + thực thể). `headers` biết ⇒ bỏ mục có tiêu đề không còn trong tệp
 * (lõi từ chối ghép tới cột không có — tiêu đề cũ phải rơi về tự khớp).
 * @bizcity-role DAT UIX
 */
export function rememberedMapping(value: unknown, entity: string, headers?: string[]): MapChoice {
  const all = value && typeof value === 'object' ? (value as Record<string, unknown>)[entity] : undefined;
  if (!all || typeof all !== 'object') return {};
  const have = headers ? new Set(headers.map(norm)) : null;
  const out: MapChoice = {};
  for (const [k, v] of Object.entries(all as Record<string, unknown>)) {
    if (typeof v !== 'string') continue;
    if (v === '' || !have || have.has(norm(v))) out[k] = v;
  }
  return out;
}

/**
 * Lỗi của lõi ⇒ loại trạng thái của sheet (n2 thiếu cột, n5 tệp hỏng / rỗng / không quyền, n7 chuyển nền).
 * @bizcity-role CTR UIX
 */
export type ImportErrorKind = 'background' | 'broken' | 'missing' | 'mapping' | 'empty' | 'forbidden' | 'other';
/**
 * User-facing view of an import error: kind, message, hint, code, and optional reason, file headers, missing fields, row count and fix suggestion.
 * @bizcity-role CTR UIX
 */
export interface ImportErrorView { kind: ImportErrorKind; message: string; hint: string | null; code: string; reason?: string; headers?: string[]; missing?: string[]; rows?: number; fix?: string }
interface CoreErr { code?: string; message?: string; status?: number; details?: Record<string, unknown> }
const REASONS = ['not_zip', 'encrypted', 'too_large', 'too_many_rows', 'too_many_cols', 'no_sheet', 'bad_xml'];
/**
 * Classify a core import error into an `ImportErrorView` (forbidden, background, broken file, missing columns, mapping, empty or other) with a translated hint.
 * @bizcity-role UIX TRS
 */
export function importErrorView(err: unknown, t: ShellT = shellT): ImportErrorView {
  const e = (err ?? {}) as CoreErr;
  const d = e.details ?? {};
  const code = e.code ?? 'INTERNAL_ERROR';
  const message = e.message ?? t('import.err.unknown');
  const headers = Array.isArray(d.headers) ? (d.headers as unknown[]).map(String) : undefined;
  const reason = typeof d.reason === 'string' ? d.reason : undefined;
  if (code === 'FORBIDDEN') return { kind: 'forbidden', message, hint: t('import.hint.forbidden'), code };
  if (d.background === true) return { kind: 'background', message, hint: null, code, ...(reason ? { reason } : {}), ...(typeof d.rows === 'number' ? { rows: d.rows } : {}) };
  if (reason && REASONS.includes(reason)) {
    return { kind: 'broken', message, hint: d.fix === 'split' ? t('import.hint.split') : t(`import.hint.${reason}`), code, reason, ...(typeof d.fix === 'string' ? { fix: d.fix } : {}) };
  }
  if (Array.isArray(d.missing)) return { kind: 'missing', message, hint: t('import.hint.missing'), code, missing: (d.missing as unknown[]).map(String), ...(headers ? { headers } : {}) };
  if (d.field === 'mapping' && headers) return { kind: 'mapping', message, hint: t('import.hint.mapping'), code, headers };
  if (code === 'VALIDATION_ERROR' && d.field === 'file') return { kind: 'empty', message, hint: t('import.hint.empty'), code };
  return { kind: 'other', message, hint: null, code };
}

/**
 * Danh sách lỗi của lần chạy thử ⇒ .csv (BOM để Excel đọc đúng tiếng Việt).
 * @bizcity-role UIX DAT
 */
export function errorsCsv(errors: ImportErrorRow[], labels: Record<string, string>, t: ShellT = shellT): string {
  const cell = (v: unknown) => { const s = String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&"); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [[t('import.csv.row'), t('import.csv.field'), t('import.csv.error')].join(','), ...errors.map((e) => [e.row, labels[e.field] ?? e.field, e.message].map(cell).join(','))];
  return '﻿' + lines.join('\r\n') + '\r\n';
}

// ── Nhập nền (n7) ────────────────────────────────────────────────────────────
/**
 * Background import job state: status, auto-write flags, total / checked / written row counts, error count, message and file name.
 * @bizcity-role CTR DAT RNT
 */
export interface ImportJob { id: string; status: 'queued' | 'checking' | 'checked' | 'writing' | 'done' | 'failed' | 'cancelled'; autoWrite: boolean; writeRequested: boolean;
  total: number; checked: number; written: number; errorCount: number; errorsTruncated: boolean; message: string; fileName: string }
/**
 * Bốn trạng thái của mockup n7 (+ chờ ghi / lỗi / huỷ). `done` cuối cùng; `poll` = còn đổi, cần đọc lại.
 * @bizcity-role CTR UIX
 */
export type JobPhase = 'queued' | 'checking' | 'errors' | 'waiting' | 'writing' | 'done' | 'failed' | 'cancelled';
/**
 * Derive the display phase, progress percent, whether to keep polling and whether the job can be cancelled from an `ImportJob`.
 * @bizcity-role UIX RNT
 */
export function jobView(j: ImportJob): { phase: JobPhase; percent: number | null; poll: boolean; canCancel: boolean } {
  const phase: JobPhase = j.status === 'checked' ? (j.errorCount > 0 ? 'errors' : j.writeRequested ? 'writing' : 'waiting') : j.status;
  const percent = j.total > 0 ? Math.min(100, Math.round(((phase === 'writing' ? j.written : j.checked) / j.total) * 100)) : null; // kiem-tien: bỏ qua — phần trăm tiến độ theo SỐ DÒNG, không phải tiền
  return { phase, percent, poll: ['queued', 'checking', 'writing'].includes(phase), canCancel: ['queued', 'checking', 'waiting'].includes(phase) };
}

// ── Các bước gọi lõi (hàm thuần theo `call`; test qua HTTP thật) ─────────────
/**
 * File chosen for import: name, format, encoded content (base64 for xlsx, text for csv) and size in bytes.
 * @bizcity-role CTR DAT
 */
export interface PickedFile { name: string; format: ImportFormat; content: string; size: number }
/**
 * Outcome of an import run: a `result` with the `ImportResult`, or an `error` with its `ImportErrorView`.
 * @bizcity-role CTR UIX
 */
export type DryRun = { kind: 'result'; result: ImportResult } | { kind: 'error'; view: ImportErrorView };

/**
 * Chạy thử (`dryRun: true`) hoặc ghi. Cách ghép gửi kèm có tiêu đề không còn trong tệp ⇒ lõi trả tiêu đề của tệp ⇒ bỏ mục cũ, chạy lại MỘT lần.
 * @bizcity-role DAT UIX
 */
export async function runImport(call: Call, action: string, file: PickedFile, choice: MapChoice, dryRun: boolean, t: ShellT = shellT): Promise<DryRun & { choice: MapChoice }> {
  const go = (m: MapChoice) => call(action, { file: { format: file.format, content: file.content }, ...(Object.keys(m).length ? { mapping: m } : {}), dryRun });
  try { return { kind: 'result', result: await go(choice), choice }; } catch (e) {
    const v = importErrorView(e, t);
    if ((v.kind === 'mapping' || v.kind === 'missing') && v.headers && Object.keys(choice).length) {
      const pruned = Object.fromEntries(Object.entries(choice).filter(([, h]) => h === '' || v.headers!.some((x) => norm(x) === norm(h))));
      if (Object.keys(pruned).length !== Object.keys(choice).length) {
        try { return { kind: 'result', result: await go(pruned), choice: pruned }; } catch (e2) { return { kind: 'error', view: importErrorView(e2, t), choice: pruned }; }
      }
    }
    return { kind: 'error', view: v, choice };
  }
}

/**
 * Bắt đầu nhập nền.
 * @bizcity-role DAT RNT
 */
export async function startBackground(call: Call, action: string, file: PickedFile, choice: MapChoice, autoWrite: boolean, t: ShellT = shellT): Promise<{ kind: 'job'; job: ImportJob } | { kind: 'error'; view: ImportErrorView }> {
  try {
    const job = await call(action, { file: { format: file.format, content: file.content }, fileName: file.name, ...(Object.keys(choice).length ? { mapping: choice } : {}), autoWrite });
    return { kind: 'job', job };
  } catch (e) { return { kind: 'error', view: importErrorView(e, t) }; }
}

/**
 * Đọc cách ghép đã nhớ; lõi chưa gắn core.me.meta ⇒ {} (không chặn nhập).
 * @bizcity-role DAT UIX
 */
export async function loadRemembered(call: Call, entity: string): Promise<MapChoice> {
  try { const r = await call('core.me.meta.list', { prefix: IMPORT_MAPPINGS_KEY }); return rememberedMapping(r?.values?.[IMPORT_MAPPINGS_KEY], entity); } catch { return {}; } // nuot-loi: không đọc được cách ghép cũ ⇒ để lõi tự khớp như lần đầu
}
