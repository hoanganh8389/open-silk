// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 02:12 PM Johnny Chu - Chu Hoàng Anh] S005-F3-2 — web-shell lớp model (thuần, không React; ADR-0005): URL ↔ trạng thái danh sách theo bizcity_list@1,
// chip lọc, kiểm form theo metadata (cùng luật máy chủ, câu báo có "Cách sửa"), ánh xạ lỗi máy chủ về ô. Chỉ nhận trường / phép có trong metadata màn.
/**
 * Kiểu metadata khớp đầu ra `screenMeta` của `@bizcity/platform/entity/screen` (core.meta.screens). Web-shell không import platform (PHASE-005 · 10 §3):
 * kiểu chép ở đây; đổi khuôn metadata ⇒ đổi cả hai nơi (test so khuôn ở platform/test/web-shell.test.mjs).
 * @bizcity-role CTR UIX
 */
// [2026-11-30 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — kiểu ref (S005-F1-2, PHASE-005 · 40 §2b)
export type FieldKind = 'text' | 'code' | 'number' | 'money' | 'bool' | 'enum' | 'date' | 'ref';
// [2026-11-30 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — tham chiếu: ô chọn gọi list với q + cursor, hiện nhãn qua get
/**
 * Reference field metadata: target `entity`, `list` and `get` action ids, and the `value` / `display` columns used by the picker.
 * @bizcity-role CTR DAT
 */
export interface RefMeta { entity: string; list: string; get: string; value: string; display: string }
// [2026-11-30 06:58 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — scale: số chữ số lẻ của number / money (lõi gửi khi có)
import { fieldKind } from './field-kinds.js';
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — câu báo của model qua khoá `shell` (tham số `t` tuỳ chọn, mặc định tiếng Việt ⇒ lời gọi cũ ra đúng câu cũ)
import { shellT, type ShellT } from './i18n-core.js';
// [2026-12-09 08:58 PM Johnny Chu - Chu Hoàng Anh] S003-15e — ô "Kỳ" của sheet lọc dùng bộ kỳ của lõi (date-model, #497 — cùng bộ open-ketoan), bỏ bộ viết lại ở period-model
import { PERIOD_KEYS, periodRange, presetOf, type PeriodKey } from './date-model.js';
/**
 * Form / list field metadata from `core.meta.screens`: name, kind, label, required flag, enum values and labels, limits, scale, default, `ref`, and per-viewer `masked` / `readOnly` flags.
 * @bizcity-role CTR UIX
 */
export interface FieldMeta { name: string; kind: FieldKind; label: string; required: boolean; values?: string[]; max?: number; min?: number; scale?: number; default?: unknown; storage?: string;
  /** enum: nhãn hiển thị của từng mã (gửi lên vẫn là mã). */ valueLabels?: Record<string, string>;
  /** kind = ref. */ ref?: RefMeta;
  /** Cờ theo người xem (máy chủ tính): giá trị đã che · không ghi được. */ masked?: boolean; readOnly?: boolean }
/**
 * Action available on a screen: verb, action id, label, `read` / `write` effect and required permission.
 * @bizcity-role CTR GRD
 */
export interface ActionMeta { verb: string; id: string; label: string; effect: 'read' | 'write'; permission: string }
// [2026-11-29 02:28 PM Johnny Chu - Chu Hoàng Anh] S005-F3-3 — màn chứng từ: kind, list.fixed (lọc sẵn loại), detail.document (workflow, ghi chú, nhãn trạng thái)
/**
 * Screen metadata from `core.meta.screens` that drives the generic renderer: key, entity, label, views, list / form / detail definitions and allowed actions.
 * @bizcity-role CTR UIX
 */
export interface ScreenMeta {
  kind?: 'entity' | 'document';
  key: string; entity: string; class: string; label: string; views: ('list' | 'form' | 'detail')[];
  list: null | {
    action: string;
    /** Bộ lọc cố định của màn (vd f.doc_type.eq) — luôn gửi kèm, không hiện chip. */
    fixed?: Record<string, string>;
    // [2026-11-30 09:12 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-13 — nhãn giá trị enum (lõi #133); thiếu nhãn ⇒ hiện mã
    // [2026-11-30 10:35 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-36 — cột tham chiếu: lõi trả nhãn trong dòng (<trường>__display, hợp đồng lane T)
    // [2026-11-30 11:03 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-36 — theo #144: ref.field là khoá nhãn trong dòng (null ⇒ hiện id)
    // [2026-12-04 02:46 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-4 — sum: cột có tổng (lõi cộng theo bộ lọc khi gọi sums=1)
    columns: { name: string; label: string; type: string; sort?: boolean; sum?: boolean; valueLabels?: Record<string, string>; ref?: { entity: string; display: string; field?: string } }[];
    search: string[];
    filters: { name: string; label: string; type: string; ops: string[]; values?: string[]; valueLabels?: Record<string, string> }[];
    defaultSort: { field: string; dir: 'asc' | 'desc' }[];
    archived: boolean;
  };
  form: null | { fields: FieldMeta[]; extension?: { app: string; fields: FieldMeta[] } };
  detail: null | { action: string; activities: boolean; activityList?: string; note?: string | null; document?: { transition: string; note: string; states: Record<string, { label: string; group: string }> } };
  actions: ActionMeta[];
  bulk: ActionMeta[];
  import: ActionMeta | null;
  export: null | { action: string; formats: string[] };
  menu?: { group: string; label: string; order: number };
}

/**
 * One list filter as kept in the URL: `field`, operator `op` and string `value`.
 * @bizcity-role CTR UIX
 */
export interface ListFilter { field: string; op: string; value: string }
// [2026-12-08 09:51 PM Johnny Chu - Chu Hoàng Anh] S003-15a — `archived`: phạm vi "Đã lưu trữ" (URL f.archived_at.null=false) tách khỏi filters ⇒ không thành chip; sheet lọc / ô lọc cột giữ nguyên nó
// [2026-12-09 09:17 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-1 — cỡ trang trên URL (limit), chỉ 25 / 50 / 100 / 200; 50 là mặc định của lõi ⇒ không ghi
/**
 * List screen state kept in the URL: search `q`, filters, sort fields, cursor, optional archived scope and page size `limit`.
 * @bizcity-role CTR UIX
 */
export interface ListState { q: string; filters: ListFilter[]; sort: { field: string; dir: 'asc' | 'desc' }[]; cursor: string; archived?: true; limit?: number }
/**
 * Allowed list page sizes: 25, 50, 100 and 200.
 * @bizcity-role CTR UIX
 */
export const PAGE_SIZES = [25, 50, 100, 200] as const;
/**
 * Default list page size (50), the core default, not written to the URL.
 * @bizcity-role CTR UIX
 */
export const DEFAULT_PAGE_SIZE = 50;
/**
 * Cỡ trang đang dùng (mặc định của lõi khi URL không ghi).
 * @bizcity-role UIX
 */
export const pageSizeOf = (st: Pick<ListState, 'limit'>): number => st.limit ?? DEFAULT_PAGE_SIZE;

/**
 * Đọc trạng thái danh sách từ chuỗi query (`?q=&f.<trường>.<phép>=&sort=-a,b&cursor=`). Trường / phép lạ bị bỏ, trả trong `dropped`.
 * @bizcity-role UIX GRD
 */
export function parseListUrl(search: string, meta: ScreenMeta): ListState & { dropped: string[] } {
  const p = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const list = meta.list;
  const dropped: string[] = [];
  const st: ListState = { q: p.get('q') ?? '', filters: [], sort: [], cursor: p.get('cursor') ?? '' };
  for (const [k, v] of p) {
    // [2026-12-08 09:51 PM Johnny Chu - Chu Hoàng Anh] S003-15a — phạm vi Đã lưu trữ chỉ nhận khi thực thể lưu trữ được (list.archived), đúng giá trị false, và app không tự khai archived_at làm bộ lọc
    if (k === 'f.archived_at.null' && list?.archived && v === 'false' && !list.filters.some((x) => x.name === 'archived_at')) { st.archived = true; continue; }
    const m = /^f\.([a-z][a-z0-9_]*)\.([a-z]+)$/.exec(k);
    // [2026-12-09 09:17 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-1 — limit nhận đúng một trong PAGE_SIZES; 50 = mặc định (không giữ); số lạ ⇒ bỏ, trả trong dropped
    if (k === 'limit') { const n = Number(v); if ((PAGE_SIZES as readonly number[]).includes(n) && String(n) === v) { if (n !== DEFAULT_PAGE_SIZE) st.limit = n; } else dropped.push(k); continue; }
    if (!m) { if (!['q', 'sort', 'cursor'].includes(k)) dropped.push(k); continue; }
    const f = list?.filters.find((x) => x.name === m[1]);
    if (!f || !f.ops.includes(m[2]!)) { dropped.push(k); continue; }
    st.filters.push({ field: m[1]!, op: m[2]!, value: v });
  }
  for (const s of (p.get('sort') ?? '').split(',').filter(Boolean)) {
    const field = s.replace(/^-/, '');
    if (list?.columns.find((c) => c.name === field)?.sort) st.sort.push({ field, dir: s.startsWith('-') ? 'desc' : 'asc' });
    else dropped.push(`sort:${s}`);
  }
  return { ...st, dropped };
}

/**
 * Chuỗi query chuẩn (thứ tự cố định) — dùng làm URL (F5 về đúng chỗ, gửi link được) và làm khoá đệm.
 * @bizcity-role UIX
 */
export function listUrl(st: ListState): string {
  const p = new URLSearchParams();
  if (st.q) p.set('q', st.q);
  // [2026-12-08 09:51 PM Johnny Chu - Chu Hoàng Anh] S003-15a — phạm vi Đã lưu trữ đi cùng bộ lọc (cùng thứ tự cố định) ⇒ action danh sách nhận đúng tham số lõi
  for (const f of [...st.filters, ...(st.archived ? [{ field: 'archived_at', op: 'null', value: 'false' }] : [])].sort((a, b) => `${a.field}.${a.op}`.localeCompare(`${b.field}.${b.op}`))) p.set(`f.${f.field}.${f.op}`, f.value);
  if (st.sort.length) p.set('sort', st.sort.map((s) => (s.dir === 'desc' ? '-' : '') + s.field).join(','));
  // [2026-12-09 09:17 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-1 — cỡ trang trước con trỏ, bỏ khi là mặc định
  if (st.limit && st.limit !== DEFAULT_PAGE_SIZE) p.set('limit', String(st.limit));
  if (st.cursor) p.set('cursor', st.cursor);
  const s = p.toString();
  return s ? `?${s}` : '';
}

/**
 * Input cho action danh sách (`<key>.list`): cùng khoá với URL.
 * @bizcity-role UIX DAT
 */
export function listInput(st: ListState): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(listUrl(st).slice(1)));
}

/**
 * Vietnamese symbol / word for each filter operator shown on filter chips (`eq` as `=`, `gte` as `≥`, `in`, `like`, …).
 * @bizcity-role UIX
 */
export const OP_TEXT: Record<string, string> = { eq: '=', ne: '≠', gt: '>', gte: '≥', lt: '<', lte: '≤', in: 'là', nin: 'không là', prefix: 'bắt đầu', like: 'chứa', between: 'từ', null: 'trống' };
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — phép so bằng chữ trên chip đi qua khoá (ký hiệu giữ nguyên); OP_TEXT giữ làm bản tiếng Việt cho lời gọi cũ
/**
 * i18n keys for the worded filter operators on chips (`in`, `nin`, `prefix`, `like`, …); symbol operators are not translated.
 * @bizcity-role UIX
 */
export const OP_TEXT_KEYS: Record<string, string> = { in: 'filter.op_text.in', nin: 'filter.op_text.nin', prefix: 'filter.op_text.prefix', like: 'filter.op_text.like', between: 'filter.op_text.between', null: 'filter.op_text.null' };
const opText = (op: string, t: ShellT): string => (OP_TEXT_KEYS[op] ? t(OP_TEXT_KEYS[op]!) : OP_TEXT[op] ?? op);
/** Chip lọc hiện trên thanh lọc: "Chiết khấu % ≥ 10", bấm ✕ ⇒ `without`. */
/**
 * Nhãn của một mã enum; không có nhãn ⇒ chính mã.
 * @bizcity-role UIX
 */
export const labelOf = (v: unknown, labels?: Record<string, string>): string => (v == null ? '' : labels?.[String(v)] ?? String(v));

/**
 * Build one chip per active filter with display text (field label, operator, value labels) and the `without` list state that removes it.
 * @bizcity-role UIX
 */
export function filterChips(meta: ScreenMeta, st: ListState, t: ShellT = shellT) {
  return st.filters.map((f) => {
    const def = meta.list?.filters.find((x) => x.name === f.field);
    const label = def?.label ?? f.field;
    // [2026-11-30 09:12 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-13 — chip lọc hiện nhãn giá trị
    const value = f.op === 'null' ? (f.value === 'true' ? '' : t('filter.null_has')) : f.op === 'between' ? f.value.replace('..', ' – ') : f.value.split(',').map((x) => labelOf(x, def?.valueLabels)).join(', ');
    return { ...f, text: `${label} ${opText(f.op, t)} ${value}`.trim(), without: { ...st, filters: st.filters.filter((x) => x !== f), cursor: '' } };
  });
}

/**
 * Kiểm form phía trình duyệt theo metadata — cùng luật máy chủ (bắt buộc, độ dài, khoảng số, enum, ngày); câu báo kèm cách sửa.
 * @bizcity-role GRD UIX
 */
export function validateForm(fields: FieldMeta[], values: Record<string, unknown>, t: ShellT = shellT): Record<string, string> {
  const err: Record<string, string> = {};
  for (const f of fields) {
    const v = values[f.name];
    const empty = v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
    // [2026-11-30 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — ô chỉ đọc (thiếu quyền ghi / bị che) không kiểm và không gửi — máy chủ giữ giá trị
    if (f.readOnly) continue;
    if (empty) { if (f.required) err[f.name] = t('form.required', { label: f.label, label_lower: f.label.toLowerCase() }); continue; }
    // [2026-11-30 06:58 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — mỗi kiểu tự kiểm qua sổ kiểu trường (số / tiền là chuỗi thập phân, không Number())
    const bad = fieldKind(f.kind).check?.(v, f, t);
    if (bad) err[f.name] = bad;
  }
  return err;
}

/**
 * Đầu vào gửi lên từ form: bỏ ô rỗng và ô CHỈ ĐỌC (gửi lại giá trị đã che ⇒ máy chủ từ chối cả lệnh FORBIDDEN, lane T xác nhận 2026-11-30).
 * @bizcity-role UIX GRD
 */
// [2026-11-30 07:18 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — sửa lý do: máy chủ chặn (assertMayWrite), không ghi đè
// [2026-11-30 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — không gửi ô readOnly / masked
export function formInput(fields: FieldMeta[], values: Record<string, unknown>): Record<string, unknown> {
  const ro = new Set(fields.filter((f) => f.readOnly || f.masked).map((f) => f.name));
  return Object.fromEntries(Object.entries(values).filter(([k, v]) => !ro.has(k) && v !== '' && v !== undefined));
}

// [2026-11-30 08:33 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-28 — thao tác hàng loạt: chạy LẦN LƯỢT từng dòng, ghi kết quả từng dòng (không Promise.all — một dòng lỗi không che dòng khác)
/**
 * Outcome of a bulk action for one row: `id`, `ok` and the error `code` / `message` when it failed.
 * @bizcity-role CTR UIX
 */
export interface BulkResult { id: string; ok: boolean; code?: string; message?: string }
// [2026-12-09 07:47 PM Johnny Chu - Chu Hoàng Anh] S003-15b — `common`: phần input chung gộp vào từng dòng (vd { restore: true }); `id` của dòng luôn thắng
/**
 * Run an action sequentially for each id (merging optional `common` input) and return one `BulkResult` per row; failures do not stop the loop.
 * @bizcity-role RNT UIX
 */
export async function runBulk(call: (actionId: string, input: Record<string, unknown>) => Promise<unknown>, actionId: string, ids: string[], common?: Record<string, unknown>): Promise<BulkResult[]> {
  const out: BulkResult[] = [];
  for (const id of ids) {
    try { await call(actionId, { ...common, id }); out.push({ id, ok: true }); }
    catch (e) { const x = (e ?? {}) as { code?: string; message?: string }; out.push({ id, ok: false, code: x.code, message: x.message }); }
  }
  return out;
}
/**
 * "3 xong · 1 lỗi (CONFLICT: …)" — câu báo sau thao tác hàng loạt.
 * @bizcity-role UIX
 */
export function bulkSummary(results: BulkResult[], t: ShellT = shellT): { done: number; failed: BulkResult[]; text: string } {
  const failed = results.filter((r) => !r.ok);
  const done = results.length - failed.length;
  const codes = [...new Set(failed.map((f) => f.code ?? 'INTERNAL_ERROR'))];
  const first = failed[0]?.message;
  return { done, failed, text: failed.length ? t('bulk.summary_failed', { done, failed: failed.length, codes: codes.join(', '), first: first ? `: ${first}` : '' }) : t('bulk.summary_ok', { done }) };
}

/**
 * Lỗi máy chủ (`{ code, message, details: { field } }`) ⇒ lỗi theo ô; không gắn được ô thì vào `_form`.
 * @bizcity-role UIX
 */
export function serverErrors(e: { code?: string; message?: string; details?: { field?: string; issues?: { path?: (string | number)[]; message: string }[] } }, t: ShellT = shellT): Record<string, string> {
  if (e.details?.issues?.length) return Object.fromEntries(e.details.issues.map((i) => [String(i.path?.[0] ?? '_form'), i.message]));
  return { [e.details?.field || '_form']: e.message ?? t('state.error_retry') };
}

/**
 * Trạng thái hiển thị của một màn (bốn trạng thái + có dữ liệu, `bizcity_ux@1`).
 * @bizcity-role CTR UIX
 */
export type ViewState = 'loading' | 'empty' | 'error' | 'forbidden' | 'ready';
/**
 * Return the view state: `forbidden` or `error` for an error, `loading` without rows, else `ready` or `empty` by row count.
 * @bizcity-role UIX
 */
export function viewState(o: { loading?: boolean; error?: { code?: string } | null; rows?: unknown[] | null }): ViewState {
  if (o.error) return o.error.code === 'FORBIDDEN' || o.error.code === 'UNAUTHORIZED' ? 'forbidden' : 'error';
  if (o.loading || !o.rows) return 'loading';
  return o.rows.length ? 'ready' : 'empty';
}

// [2026-12-02 04:13 PM Johnny Chu - Chu Hoàng Anh] S007-V2-4 — "＋ Thêm lọc" / "Tất cả bộ lọc" (mockup f1, f16 chủ duyệt 2026-11-28): phần thuần.
//   Mỗi bộ lọc lõi khai (list.filters: tên, kiểu, ops, giá trị enum) thành một dòng nháp { op, value }; áp ⇒ ListState mới (cursor về đầu).
//   Khuôn giá trị theo lõi (core/list.ts): in / nin ⇒ "a,b" · between ⇒ "từ..đến" · null ⇒ "true" (trống) / "false" (có giá trị).
/**
 * Editable row of the filter sheet for one core-declared filter: name, label, type, allowed ops, enum values and labels, and the chosen `op` / `value`.
 * @bizcity-role CTR UIX
 */
export interface FilterDraftRow { name: string; label: string; type: string; ops: string[]; values?: string[]; valueLabels?: Record<string, string>; op: string; value: string }
/**
 * Phép so mặc định theo kiểu (chỉ chọn phép lõi cho phép).
 * @bizcity-role UIX
 */
export function defaultOp(type: string, ops: string[]): string {
  const pref: Record<string, string[]> = { enum: ['in', 'eq'], status: ['in', 'eq'], bool: ['eq'], date: ['between', 'gte', 'eq'], datetime: ['between', 'gte'], number: ['gte', 'eq', 'between'], money: ['gte', 'eq', 'between'], qty: ['gte', 'eq'] };
  return (pref[type] ?? ['like', 'prefix', 'eq']).find((o) => ops.includes(o)) ?? ops[0] ?? 'eq';
}
/**
 * Nháp từ trạng thái URL: bộ lọc đang có giữ phép + giá trị; còn lại phép mặc định, giá trị rỗng.
 * @bizcity-role UIX
 */
export function filterDraft(meta: ScreenMeta, st: ListState): FilterDraftRow[] {
  return (meta.list?.filters ?? []).map((f) => {
    const mine = st.filters.filter((x) => x.field === f.name);
    const lo = mine.find((x) => x.op === 'gte')?.value, hi = mine.find((x) => x.op === 'lte')?.value;
    // gte / lte (URL tay hoặc khoảng một đầu) ⇒ nháp khoảng khi lõi cho between
    const cur = f.ops.includes('between') && (lo || hi) ? { op: 'between', value: `${lo ?? ''}..${hi ?? ''}` } : mine[0];
    return { name: f.name, label: f.label, type: f.type, ops: f.ops, ...(f.values ? { values: f.values } : {}), ...(f.valueLabels ? { valueLabels: f.valueLabels } : {}),
      op: cur?.op ?? defaultOp(f.type, f.ops), value: cur?.value ?? '' };
  });
}
/**
 * Áp nháp: dòng có giá trị ⇒ một bộ lọc; dòng rỗng ⇒ bỏ. Khoảng một đầu ("a.." / "..b") ⇒ gte / lte (lõi đòi between đủ hai đầu). Giữ tìm + sắp, về trang đầu.
 * @bizcity-role UIX
 */
export function applyFilterDraft(st: ListState, rows: FilterDraftRow[]): ListState {
  const out: ListFilter[] = [];
  for (const r of rows) {
    if (r.op !== 'between') { const v = r.value.trim(); if (v) out.push({ field: r.name, op: r.op, value: v }); continue; }
    const [a = '', b = ''] = r.value.split('..').map((x) => x.trim());
    if (a && b) out.push({ field: r.name, op: 'between', value: `${a}..${b}` });
    else if (a && r.ops.includes('gte')) out.push({ field: r.name, op: 'gte', value: a });
    else if (b && r.ops.includes('lte')) out.push({ field: r.name, op: 'lte', value: b });
  }
  return { ...st, filters: out, cursor: '' };
}
// [2026-12-09 10:20 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-2 — áp nháp của MỘT cột (ô nổi ở tiêu đề): thay bộ lọc của đúng cột đó, giữ nguyên bộ lọc các cột khác (kể cả bộ lọc URL tay), về trang đầu.
// [2026-12-09 10:23 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-2 — "Bỏ lọc cột này": bỏ mọi bộ lọc của đúng cột, giữ phần còn lại, về trang đầu.
/**
 * Return list state without any filter on the given field, reset to the first page.
 * @bizcity-role UIX
 */
export function clearColumnFilter(st: ListState, field: string): ListState {
  return { ...st, filters: st.filters.filter((x) => x.field !== field), cursor: '' };
}
/**
 * Replace the filters of one column with those from its draft row, keeping other columns' filters, and reset to the first page.
 * @bizcity-role UIX
 */
export function applyColumnDraft(st: ListState, row: FilterDraftRow): ListState {
  const mine = applyFilterDraft({ ...st, filters: [] }, [row]).filters;
  return { ...st, filters: [...st.filters.filter((x) => x.field !== row.name), ...mine], cursor: '' };
}
// [2026-12-02 04:13 PM Johnny Chu - Chu Hoàng Anh] S007-V2-4 — nhãn phép so trong sheet "Tất cả bộ lọc" (câu đọc được, không ký hiệu)
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — nhãn phép so qua khoá `filter.op_label.*`; OP_LABEL (tiếng Việt) dựng từ cùng khoá cho lời gọi cũ
/**
 * i18n keys (`filter.op_label.*`) for the readable operator labels in the filter sheet.
 * @bizcity-role UIX
 */
export const OP_LABEL_KEYS: Record<string, string> = Object.fromEntries(['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'in', 'nin', 'prefix', 'like', 'between', 'null'].map((o) => [o, `filter.op_label.${o}`]));
/**
 * Vietnamese readable labels of filter operators, built from `OP_LABEL_KEYS` for legacy callers.
 * @bizcity-role UIX
 */
export const OP_LABEL: Record<string, string> = Object.fromEntries(Object.entries(OP_LABEL_KEYS).map(([o, k]) => [o, shellT(k)]));
/**
 * Nhãn phép so theo ngôn ngữ; phép lạ ⇒ chính mã phép.
 * @bizcity-role UIX
 */
export const opLabel = (op: string, t: ShellT = shellT): string => (OP_LABEL_KEYS[op] ? t(OP_LABEL_KEYS[op]!) : op);

// [2026-12-09 08:58 PM Johnny Chu - Chu Hoàng Anh] S003-15e — ô "Kỳ" trong sheet "Tất cả bộ lọc" (mockup f16). Nháp ngày dạng "từ..đến"; kỳ theo date-model (12 kỳ, tuần từ thứ Hai).
/**
 * Ô "Kỳ" chỉ có ở bộ lọc kiểu ngày (`date`) đang so "trong khoảng". `datetime`: "đến ngày" cắt mất ngày cuối ⇒ không có.
 * @bizcity-role UIX
 */
export const hasPeriod = (r: { type: string; op: string }): boolean => r.type === 'date' && r.op === 'between';
/**
 * Kỳ khớp đúng nháp "từ..đến" (đủ hai đầu); không khớp / thiếu đầu ⇒ '' (= "Tuỳ chọn", như DateRange).
 * @bizcity-role UIX FND
 */
export function draftPreset(value: string, now: Date = new Date()): PeriodKey | '' {
  const [a = '', b = ''] = value.split('..').map((x) => x.trim());
  return presetOf(a, b, now); // một đầu rỗng không khớp kỳ nào ⇒ ''
}
/**
 * Người dùng chọn một kỳ ⇒ nháp "từ..đến"; "Tuỳ chọn" hoặc mã lạ ⇒ null (giữ ngày đang gõ).
 * @bizcity-role UIX FND
 */
export function draftOfPreset(choice: string, now: Date = new Date()): string | null {
  const k = PERIOD_KEYS.find((x) => x === choice);
  return k ? periodRange(k, now).join('..') : null;
}

// [2026-12-09 09:17 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-1 — "Đang xem X / Y": đếm tổng chỉ khi người dùng bấm (count=exact tốn một câu COUNT) — cùng bộ lọc, một dòng, không con trỏ.
/**
 * Result of `countTotal`: `{ ok: true, total }` or `{ ok: false, error }`.
 * @bizcity-role CTR UIX
 */
export type CountResult = { ok: true; total: number } | { ok: false; error: { code?: string; message?: string } };
/**
 * Ask the list action for the exact total row count under the current filters (`count: 'exact'`, `limit: '1'`), returning a `CountResult` instead of throwing.
 * @bizcity-role DAT UIX
 */
export async function countTotal(call: (action: string, input: Record<string, unknown>) => Promise<any>, action: string, fixed: Record<string, unknown> | undefined, st: ListState): Promise<CountResult> {
  try {
    const r = await call(action, { ...fixed, ...listInput({ ...st, cursor: '', limit: undefined }), count: 'exact', limit: '1' });
    const n = Number(r?.meta?.total); // kiem-tien: bỏ qua — meta.total là số bản ghi của trang danh sách, không phải tiền
    return Number.isFinite(n) && n >= 0 ? { ok: true, total: n } : { ok: false, error: { code: 'INTERNAL_ERROR', message: 'Máy chủ không trả tổng số dòng' } };
  } catch (e: any) { return { ok: false, error: { code: e?.code, message: e?.message } }; }
}
