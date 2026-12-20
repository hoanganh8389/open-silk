// @bizcity-layer P list
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-28 09:05 PM Johnny Chu - Chu Hoàng Anh] S003-4 — defineListAction (bizcity_list@1): khai một danh sách (nguồn + cột + quyền) ⇒ lõi sinh action danh sách (q · f.<cột>.<phép> · sort ·
// con trỏ keyset · count · sums · phạm vi vai · che cột theo quyền) và action xuất (csv · json · ndjson; quyền xuất riêng; ghi bằng chứng; ≤ 10 000 dòng, lớn hơn chờ việc nền S003-11).
// Cột chỉ là ĐỊNH DANH SQL do mã app khai (không bao giờ lấy từ người dùng); mọi giá trị đi qua tham số.
import { z } from 'zod';
import { decimalFromDb } from '@bizcity/contracts';
import { createHash } from 'node:crypto';
import { sql, type RawBuilder } from 'kysely';
import type { Db } from '../db/client.js';
import type { Permission } from './auth.js';
import { Errors } from './errors.js';
import { disabledGatedModules } from './module-registry.js';
import { xlsxWorkbook } from './xlsx.js';
// [2026-12-03 08:30 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 xuất — dạng xuất của danh sách
/**
 * Supported list export formats: `csv`, `json`, `ndjson` and `xlsx`.
 * @bizcity-role CTR DAT
 */
export const LIST_EXPORT_FORMATS = ['csv', 'json', 'ndjson', 'xlsx'] as const;
/**
 * One of the export formats in `LIST_EXPORT_FORMATS`.
 * @bizcity-role CTR DAT
 */
export type ListExportFormat = (typeof LIST_EXPORT_FORMATS)[number];
import { defineAction, type ActionContext, type AnyActionDef } from './actions.js';
import { formatListQuery, parseListQuery, type ListFilter, type ListOp, type ListQuery } from './list-query.js';
// [2026-12-05 12:24 PM Johnny Chu - Chu Hoàng Anh] LIST-EXPORT-NEN — xuất nền (R-STD-LIST-8): <module>.<thực thể>.export-start xếp việc ở core/list-export.ts (chỉ dùng trong handler ⇒ vòng import an toàn)
import { startListExport } from './list-export.js';

/**
 * Column type of a declarative list (text, number, money, qty, date, enum, status, bool, or catalog references such as item, partner, branch, user).
 * @bizcity-role CTR UIX
 */
export type ColType = 'text' | 'number' | 'money' | 'qty' | 'date' | 'datetime' | 'enum' | 'status' | 'bool' | 'item' | 'partner' | 'contact' | 'branch' | 'user';
/**
 * Column of a `ListDef`: field name, type, label, SQL expression, allowed filter ops, sort / search / sum flags and optional view permission for masking.
 * @bizcity-role CTR DAT
 */
export interface ListColumn {
  field: string; type: ColType; label: string;
  /** Biểu thức SQL của cột (định danh hoặc biểu thức cố định do mã khai). */
  sql: string;
  ops?: ListOp[];
  sort?: boolean; search?: boolean; sum?: boolean;
  /** Tổng chỉ tính khi bộ lọc có `eq` ở cột này (vd tổng nguyên tệ chỉ khi lọc một tiền tệ). */
  sumOnlyWith?: string;
  /** Quyền xem cột (R-STD-LIST-11): thiếu quyền ⇒ che giá trị, không bỏ cột. */
  permission?: Permission;
}
/**
 * Declarative list definition: `<module>.<entity>.list` id, view / export permissions, source table, columns, default sort and filters, scope columns, export formats and hooks.
 * @bizcity-role CTR DAT
 */
export interface ListDef {
  /** `<module>.<thực thể>.list` */
  id: string;
  label: string;
  permission: Permission;
  /** Khác quyền xem; không khai = không xuất. */
  exportPermission?: Permission;
  /** Bảng / khung nhìn nguồn (định danh do mã khai). */
  from: string;
  // [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — nguồn là bảng của module (mod_<khoá>): truy vấn danh sách / xuất chạy trong vai của module (defineEntity truyền onTable)
  /** Chạy truy vấn của danh sách / xuất trong `runAs` (vd vai mod_<khoá>_rw). Không khai ⇒ chạy thẳng trên giao dịch của action. */
  runAs?: <T>(tx: Db, fn: (tx: Db) => Promise<T>) => Promise<T>;
  idSql?: string;
  tenantSql?: string;
  columns: ListColumn[];
  defaultSort: { field: string; dir: 'asc' | 'desc' }[];
  /** Điều kiện ngầm trừ khi bộ lọc đã nhắc tới cột `unlessField` (vd ẩn lưu trữ mặc định). */
  defaultWhere?: { unlessField: string; sql: string }[];
  /** Tên phạm vi của vai → cột SQL: `{ orgUnits: 'org_unit_code' }`. Phạm vi `null` / không có = không giới hạn; `[]` = không thấy gì. */
  scope?: Record<string, string>;
  // [2026-12-03 08:30 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 xuất — xlsx (ô số thật, core/xlsx.ts)
  exportFormats?: ListExportFormat[];
  http?: { path: string };
  // [2026-11-30 10:36 PM Johnny Chu - Chu Hoàng Anh] L-36 — móc chạy SAU truy vấn trang: gắn thêm trường suy ra theo lô (vd nhãn của cột tham chiếu, một truy vấn / cột / trang — không N+1).
  /** Chỉ thêm khoá mới vào dòng (không sửa cột đã khai); xuất (export) chỉ ghi cột đã khai nên không mang các khoá này. */
  decorate?: (tx: Db, tenantId: string, rows: ListRow[], viewer: Viewer | undefined) => Promise<void>;
}
/**
 * Row scope for a list query: scope name to allowed values; null or missing means unrestricted, an empty array means no rows.
 * @bizcity-role CTR GRD
 */
export type ListScope = Record<string, readonly string[] | null | undefined>;
/**
 * Permission probe for the list caller (`can(permission)`), used to mask columns the viewer may not see.
 * @bizcity-role CTR GRD
 */
export interface Viewer { can(p: Permission): boolean }
/**
 * One list result row, keyed by column field.
 * @bizcity-role CTR DAT
 */
export type ListRow = Record<string, unknown>;
/**
 * One page of list results: rows plus meta with next cursor, optional total and column sums, the normalized query and masked columns.
 * @bizcity-role CTR DAT
 */
export interface ListPageResult { data: ListRow[]; meta: { nextCursor: string | null; total?: number; sums?: Record<string, number>; query: ListQuery; masked?: string[] } }

/**
 * Row cap (10 000) for an immediate list export; larger exports must use the background export.
 * @bizcity-role DAT GRD
 */
export const EXPORT_MAX_ROWS = 10_000;
// [2026-12-05 12:24 PM Johnny Chu - Chu Hoàng Anh] LIST-EXPORT-NEN — trần xuất nền (đo trên máy dev, 8 cột: 200 000 dòng csv / json / ndjson; xlsx dựng cả trang tính trong bộ nhớ ⇒ trần riêng)
/**
 * Trần dòng của xuất nền (csv · json · ndjson).
 * @bizcity-role DAT GRD
 */
export const EXPORT_BG_MAX_ROWS = 200_000;
/**
 * Trần dòng của xuất nền dạng xlsx (trang tính dựng trọn trong bộ nhớ trước khi nén).
 * @bizcity-role DAT GRD
 */
export const EXPORT_BG_MAX_ROWS_XLSX = 100_000;
/**
 * Return the background export row cap for a format: `EXPORT_BG_MAX_ROWS_XLSX` for xlsx, otherwise `EXPORT_BG_MAX_ROWS`.
 * @bizcity-role DAT GRD
 */
export const exportBgMaxRows = (format: ListExportFormat): number => (format === 'xlsx' ? EXPORT_BG_MAX_ROWS_XLSX : EXPORT_BG_MAX_ROWS);
/**
 * Tuỳ chọn của bước dựng tệp xuất: trần dòng, cỡ trang đọc, lỗi khi vượt trần.
 * @bizcity-role CTR DAT
 */
export interface ExportOpts { maxRows?: number; pageSize?: number; tooLarge?: (max: number) => Error }
/**
 * Tệp xuất dạng byte (xuất nền lưu thẳng vào kho tệp, không qua base64).
 * @bizcity-role CTR DAT
 */
export interface ExportFile { format: ListExportFormat; filename: string; contentType: string; data: Buffer; rowCount: number; masked?: string[]; filterHash: string }
// Danh sách có xuất (theo id) — việc xuất nền tìm lại ListDef theo id lúc chạy.
const exportable = new Map<string, ListDef>();
/**
 * ListDef có xuất theo id (đã khai qua defineListAction).
 * @bizcity-role DAT
 */
export const exportableList = (id: string): ListDef | undefined => exportable.get(id);
/**
 * Bộ lọc đã chuẩn hoá (bỏ con trỏ, cỡ trang, tổng) — đầu vào của filterHash.
 * @bizcity-role DAT
 */
export const cleanExportQuery = (query: ListQuery): ListQuery => parseListQuery(formatListQuery({ ...query, cursor: undefined, limit: undefined, sums: undefined }));
/**
 * Return a 16-hex-char SHA-256 hash of the normalized export filter (cursor, limit and sums removed), used to identify an export's query.
 * @bizcity-role DAT TRS
 */
export const exportFilterHash = (query: ListQuery): string => createHash('sha256').update(JSON.stringify(cleanExportQuery(query))).digest('hex').slice(0, 16);
const ORD: ListOp[] = ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between'];
const TEXTOPS: ListOp[] = ['eq', 'ne', 'in', 'nin', 'prefix', 'like'];
const defaultOps = (t: ColType): ListOp[] => (['number', 'money', 'qty', 'date', 'datetime'].includes(t) ? [...ORD, 'null'] : t === 'bool' ? ['eq'] : t === 'enum' || t === 'status' ? ['eq', 'ne', 'in', 'nin'] : TEXTOPS);
const opsOf = (c: ListColumn) => c.ops ?? defaultOps(c.type);
const IDENT = /^[a-z_][a-z0-9_.]*$/i;

const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
// [2026-11-29 10:08 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-12 — số đọc ra dạng chuỗi numeric CHÍNH XÁC (trước: ::float8 làm mất chữ số ở số lớn, con trỏ phân trang so trên số đã mất chính xác).
const NUM_TYPES: readonly ColType[] = ['money', 'number', 'qty'];
const sel = (c: ListColumn): string => (NUM_TYPES.includes(c.type) ? `(${c.sql})::numeric::text` : c.type === 'date' ? `(${c.sql})::text` : c.sql);
/** Chuỗi numeric từ CSDL ⇒ số JSON; vượt độ chính xác ⇒ lỗi có tên cột (R-MONEY-12, ADR-0009), không trả số sai. */
function numOut(v: unknown, c: Pick<ListColumn, 'field' | 'label'>): number | null | undefined {
  try { return decimalFromDb(v); } catch (e) {
    throw Errors.conflict(`${c.label}: giá trị vượt độ chính xác của số JSON (15 chữ số có nghĩa) — cần hợp đồng số dạng chuỗi (ADR-0009)`, { field: c.field, reason: (e as Error).message });
  }
}

/**
 * Validate a `ListDef` and throw on a bad id, non-identifier source / id / tenant SQL, invalid or duplicate column fields, bad default sort or scope columns.
 * @bizcity-role GRD CTR
 */
export function validateListDef(def: ListDef): void {
  if (!/^[a-z][a-z0-9-]*\.[a-z][a-z0-9_-]*\.list$/.test(def.id)) throw new Error(`Mã danh sách dạng <module>.<thực thể>.list: ${def.id}`);
  if (!IDENT.test(def.from) || !IDENT.test(def.idSql ?? 'id') || !IDENT.test(def.tenantSql ?? 'tenant_id')) throw new Error(`${def.id}: from / idSql / tenantSql phải là định danh SQL`);
  const seen = new Set<string>();
  for (const c of def.columns) {
    if (!/^[a-z][a-z0-9_]{0,62}$/.test(c.field) || seen.has(c.field)) throw new Error(`${def.id}: cột "${c.field}" sai hoặc trùng`);
    seen.add(c.field);
  }
  if (!def.defaultSort.length || def.defaultSort.length > 3) throw new Error(`${def.id}: defaultSort 1–3 khoá`);
  for (const s of def.defaultSort) if (!def.columns.find((c) => c.field === s.field)?.sort) throw new Error(`${def.id}: defaultSort "${s.field}" phải là cột sort`);
  for (const col of Object.values(def.scope ?? {})) if (!IDENT.test(col)) throw new Error(`${def.id}: scope trỏ tới "${col}" không phải định danh`);
}

/**
 * ListDef dạng JSON chuẩn (`GET /api/v1/lists/<id>`) — web-shell dựng bảng + thanh lọc từ đây; agent biết lọc được gì.
 * @bizcity-role CTR UIX
 */
export function listDefJson(def: ListDef) {
  return {
    contract: 'bizcity_list@1', id: def.id, label: def.label, permission: def.permission, ...(def.exportPermission ? { exportPermission: def.exportPermission } : {}),
    columns: def.columns.map((c) => ({ field: c.field, type: c.type, label: c.label, filter: opsOf(c), ...(c.sort ? { sort: true } : {}), ...(c.search ? { search: true } : {}), ...(c.sum ? { sum: true } : {}), ...(c.permission ? { permission: c.permission } : {}) })),
    defaultSort: def.defaultSort, ...(def.exportPermission ? { exportFormats: def.exportFormats ?? [...LIST_EXPORT_FORMATS] } : {}),
  };
}

function val(c: ListColumn, v: unknown): string | number | boolean {
  if (typeof v === 'boolean') return v;
  const s = String(v);
  if (['money', 'number', 'qty'].includes(c.type) && !/^-?\d+(\.\d+)?$/.test(s)) throw Errors.validation(`${c.label}: "${s}" không phải số`, { field: c.field });
  if (c.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw Errors.validation(`${c.label}: ngày dạng YYYY-MM-DD`, { field: c.field });
  if (c.type === 'datetime' && Number.isNaN(Date.parse(s))) throw Errors.validation(`${c.label}: thời điểm không hợp lệ`, { field: c.field });
  return s;
}

function cond(def: ListDef, f: ListFilter): RawBuilder<boolean> {
  const c = def.columns.find((x) => x.field === f.field);
  if (!c) throw Errors.validation(`Cột "${f.field}" không có trong danh sách ${def.label}`, { field: f.field });
  const ops = opsOf(c);
  if (!ops.includes(f.op)) throw Errors.validation(`Cột ${c.field} không lọc theo phép ${f.op} (được: ${ops.join(', ')})`, { field: f.field });
  const col = sql.raw(`(${c.sql})`);
  const v = f.value;
  switch (f.op) {
    case 'eq': return sql<boolean>`${col} = ${val(c, v)}`;
    case 'ne': return sql<boolean>`${col} IS DISTINCT FROM ${val(c, v)}`;
    case 'gt': return sql<boolean>`${col} > ${val(c, v)}`;
    case 'gte': return sql<boolean>`${col} >= ${val(c, v)}`;
    case 'lt': return sql<boolean>`${col} < ${val(c, v)}`;
    case 'lte': return sql<boolean>`${col} <= ${val(c, v)}`;
    case 'between': { const [a, b] = v as string[]; return sql<boolean>`${col} BETWEEN ${val(c, a)} AND ${val(c, b)}`; }
    case 'in': case 'nin': {
      const list = (v as unknown[]).map((x) => val(c, x));
      if (!list.length || list.length > 100) throw Errors.validation('in / nin cần 1–100 giá trị', { field: f.field });
      const inn = sql<boolean>`${col} IN (${sql.join(list)})`;
      return f.op === 'in' ? inn : sql<boolean>`NOT (${inn})`;
    }
    case 'prefix': return sql<boolean>`${col} ILIKE ${likeEscape(String(v)) + '%'}`;
    case 'like': return sql<boolean>`${col} ILIKE ${'%' + likeEscape(String(v)) + '%'}`;
    case 'null': return v === true || v === 'true' ? sql<boolean>`${col} IS NULL` : sql<boolean>`${col} IS NOT NULL`;
  }
}

const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
// Con trỏ = chữ ký cách sắp xếp + giá trị các khoá: đổi cách sắp xếp mà giữ con trỏ cũ ⇒ báo rõ, không để CSDL báo lỗi kiểu.
function dec(cur: string, sig: string): unknown[] {
  try {
    const o = JSON.parse(Buffer.from(cur, 'base64url').toString());
    if (o && o.s === sig && Array.isArray(o.v)) return o.v;
    if (o && Array.isArray(o.v)) throw Errors.validation('Con trỏ thuộc cách sắp xếp khác — tải lại từ trang đầu', { field: 'cursor' });
  } catch (e) { if ((e as { code?: string }).code === 'VALIDATION_ERROR') throw e; /* con trỏ hỏng — báo bên dưới */ }
  throw Errors.validation('Con trỏ (cursor) không hợp lệ — tải lại từ trang đầu', { field: 'cursor' });
}

/**
 * Che giá trị cột thiếu quyền xem (R-STD-LIST-11): chữ giữ 2 đầu + 3 cuối (`09…567`), số bỏ trống.
 * @bizcity-role GRD
 */
export function maskValue(v: unknown): unknown {
  if (v === null || v === undefined) return v;
  if (typeof v === 'number' || typeof v === 'boolean') return null;
  const s = String(v);
  return s.length <= 6 ? '***' : `${s.slice(0, 2)}…${s.slice(-3)}`;
}

// [2026-11-29 09:18 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-SEC — chặn CSV injection (OWASP): ô VĂN BẢN bắt đầu bằng = + - @ tab CR được thêm dấu ' để Excel / LibreOffice / Google Sheets không chạy như công thức.
/**
 * Một ô CSV (RFC 4180) đã chặn chèn công thức. Chỉ áp cho chuỗi: số / boolean giữ nguyên (số -5 vẫn là số âm).
 * Chuỗi có dấu phẩy / nháy kép / xuống dòng được bọc nháy kép như trước.
 * @bizcity-role FND GRD
 */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.split('"').join('""') + '"' : s;
}

/**
 * Tenant-scoped engine that runs a `ListDef` query (`run`: filter, sort, cursor page, sums, masking) and builds exports (`export`, `exportFile`).
 * @bizcity-role DAT GRD
 */
export const listEngine = {
  async run(tx: Db, tenantId: string, def: ListDef, query: ListQuery, scope: ListScope = {}, viewer?: Viewer, opts: { maxLimit?: number } = {}): Promise<ListPageResult> {
    const limit = Math.min(query.limit ?? 50, opts.maxLimit ?? 200);
    const tenantCol = sql.raw(def.tenantSql ?? 'tenant_id');
    const wheres: RawBuilder<boolean>[] = [sql<boolean>`${tenantCol} = ${tenantId}`];
    for (const [name, col] of Object.entries(def.scope ?? {})) {
      const allowed = scope[name];
      if (allowed) wheres.push(allowed.length ? sql<boolean>`${sql.raw(col)} IN (${sql.join([...allowed])})` : sql<boolean>`false`);
    }
    // [2026-12-06 10:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-14 L-177 — danh sách chung nhiều module (vd core.document.list: cột `module`) ẩn dòng của module ĐÃ TẮT
    //   ở đơn vị — cùng luật với runAction; dữ liệu còn nguyên, bật lại là thấy. Áp cho danh sách, xuất và tìm (core.search chạy qua đây).
    if (def.scope?.modules) {
      const off = await disabledGatedModules(tenantId, tx);
      if (off.size) wheres.push(sql<boolean>`${sql.ref(def.scope.modules)} NOT IN (${sql.join([...off])})`);
    }
    const filters = query.filters ?? [];
    // [2026-12-20 09:19 PM Johnny Chu - Chu Hoàng Anh] L1-06 — cột che không được dùng để suy ra giá trị: không lọc, không sắp xếp (con trỏ mang giá trị khoá), không tìm, không cộng
    const masked = viewer ? def.columns.filter((c) => c.permission && !viewer.can(c.permission)).map((c) => c.field) : [];
    for (const f of [...filters, ...(query.sort ?? [])]) if (masked.includes(f.field)) throw Errors.forbidden(`Chưa có quyền xem cột "${f.field}" nên không lọc / sắp xếp theo cột này được`);
    for (const d of def.defaultWhere ?? []) if (!filters.some((f) => f.field === d.unlessField)) wheres.push(sql<boolean>`${sql.raw(d.sql)}`);
    for (const f of filters) wheres.push(cond(def, f));
    const searchCols = def.columns.filter((c) => c.search && !masked.includes(c.field));
    if (query.q?.trim() && searchCols.length) {
      const like = '%' + likeEscape(query.q.trim()) + '%';
      wheres.push(sql<boolean>`(${sql.join(searchCols.map((c) => sql<boolean>`(${sql.raw(c.sql)}) ILIKE ${like}`), sql` OR `)})`);
    }
    const base = sql.join(wheres, sql` AND `);

    const sorts = (query.sort?.length ? query.sort : def.defaultSort.filter((s) => !masked.includes(s.field))).map((s) => {
      const c = def.columns.find((x) => x.field === s.field);
      if (!c?.sort) throw Errors.validation(`Không sắp xếp theo cột "${s.field}"`, { field: 'sort' });
      return { c, dir: s.dir };
    });
    const idSql = def.idSql ?? 'id';
    // Khoá phụ cố định (id) để thứ tự toàn phần; hướng theo khoá đầu.
    const keys = [...sorts.map((s) => ({ field: s.c.field, expr: s.c.sql, dir: s.dir })), { field: '__id', expr: idSql, dir: sorts[0]?.dir ?? 'desc' }];
    const sig = keys.map((k) => `${k.field}:${k.dir}`).join(',');
    let keyset: RawBuilder<boolean> | null = null;
    if (query.cursor) {
      const vals = dec(query.cursor, sig);
      if (vals.length !== keys.length) throw Errors.validation('Con trỏ không khớp cách sắp xếp hiện tại — tải lại từ trang đầu', { field: 'cursor' });
      // Keyset theo (k1, k2, …, id), NULL xếp cuối (NULLS LAST): sau giá trị v không rỗng là "lớn hơn / nhỏ hơn v" HOẶC rỗng; sau giá trị rỗng chỉ còn các dòng rỗng có khoá kế tiếp sau.
      const term = (i: number): RawBuilder<boolean> => {
        const k = keys[i]!; const col = sql.raw(`(${k.expr})`); const v = vals[i];
        const after = v === null ? sql<boolean>`false`
          : k.dir === 'asc' ? sql<boolean>`(${col} > ${v as never} OR ${col} IS NULL)` : sql<boolean>`(${col} < ${v as never} OR ${col} IS NULL)`;
        if (i === keys.length - 1) return after;
        const same = v === null ? sql<boolean>`${col} IS NULL` : sql<boolean>`${col} = ${v as never}`;
        return sql<boolean>`(${after} OR (${same} AND ${term(i + 1)}))`;
      };
      keyset = term(0);
    }
    const order = sql.join(keys.map((k) => sql`${sql.raw(`(${k.expr})`)} ${sql.raw(k.dir === 'asc' ? 'ASC NULLS LAST' : 'DESC NULLS LAST')}`));
    const where = keyset ? sql`${base} AND ${keyset}` : base;
    // [2026-11-29 10:13 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-12 — tên cột đầu ra KHÁC tên cột bảng (`__c_<field>`): ORDER BY (total) của PostgreSQL khớp tên đầu ra trước,
    // nên đầu ra cùng tên mà đổi kiểu (numeric::text, date::text) sẽ làm ORDER BY sắp theo chữ trong khi WHERE của con trỏ so theo số ⇒ sót dòng. Trước đây đúng nhờ đầu ra float8.
    const alias = (field: string) => (field === '__id' ? '__id' : `__c_${field}`);
    const select = sql.join([sql.raw(`(${idSql})::text AS "__id"`), ...def.columns.map((c) => sql.raw(`${sel(c)} AS "${alias(c.field)}"`))]);
    const rows = (await sql<Record<string, unknown>>`SELECT ${select} FROM ${sql.raw(def.from)} WHERE ${where} ORDER BY ${order} LIMIT ${limit + 1}`.execute(tx)).rows;
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    // Giá trị khoá lấy lại ĐÚNG như CSDL so sánh: cột đã ép kiểu để hiển thị (numeric::text / text) vẫn so sánh được với tham số.
    // [2026-11-29 10:08 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-12 — khoá số trong con trỏ là chuỗi numeric chính xác (dòng thô, chưa đổi sang number).
    const nextCursor = rows.length > limit && last
      ? enc({ s: sig, v: keys.map((k) => { const v = last[alias(k.field)]; return v instanceof Date ? v.toISOString() : v ?? null; }) })
      : null;
    // [2026-12-05 02:03 PM Johnny Chu - Chu Hoàng Anh] LIST-EXPORT-NEN — trang > 200 dòng (chỉ xuất nền, maxLimit) không ghi vào meta.query (khuôn truy vấn công khai: limit 1–200)
    const meta: ListPageResult['meta'] = { nextCursor, query: parseListQuery(formatListQuery({ ...query, cursor: undefined, ...(limit > 200 ? { limit: undefined } : {}) })) };
    if (query.count === 'exact') meta.total = Number((await sql<{ n: string }>`SELECT count(*) AS n FROM ${sql.raw(def.from)} WHERE ${base}`.execute(tx)).rows[0]!.n);
    if (query.sums) {
      const sumCols = def.columns.filter((c) => c.sum && !masked.includes(c.field) && (!c.sumOnlyWith || filters.some((f) => f.field === c.sumOnlyWith && f.op === 'eq')));
      if (sumCols.length) {
        // [2026-11-29 10:08 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-12 — tổng vẫn cộng bằng numeric; bỏ bước đổi cuối sang ::float8 (làm tròn âm thầm khi tổng vượt ~15 chữ số có nghĩa), đổi sang số JSON có kiểm: vượt ⇒ báo
        const r = (await sql<Record<string, string | null>>`SELECT ${sql.join(sumCols.map((c) => sql.raw(`(sum(${c.sql}))::numeric::text AS "${c.field}"`)))} FROM ${sql.raw(def.from)} WHERE ${base}`.execute(tx)).rows[0]!;
        meta.sums = Object.fromEntries(sumCols.map((c) => [c.field, numOut(r[c.field], c) ?? 0]));
      }
    }
    if (masked.length) meta.masked = masked;
    // [2026-11-30 07:59 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-LIST-ID — mỗi dòng mang `id` (chuỗi, cùng khoá dùng cho con trỏ) để màn mở được chi tiết (lane I đo ở app mẫu: bấm dòng không mở được, mọi thực thể).
    // Danh sách tự khai cột `id` thì giữ cột đó. Xuất (export) chỉ ghi cột đã khai — hợp đồng bizcity_list_export@1 không đổi.
    const hasIdCol = def.columns.some((c) => c.field === 'id');
    const data = page.map((r) => {
      const out: ListRow = hasIdCol ? {} : { id: String(r.__id) };
      for (const c of def.columns) {
        // [2026-11-29 10:08 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-12 — đổi số TRƯỚC khi che: chuỗi số mà che sẽ lộ chữ số đầu / cuối của số tiền; số bị che thành rỗng như trước
        const raw = r[alias(c.field)];
        const v = NUM_TYPES.includes(c.type) ? numOut(raw, c) : raw;
        out[c.field] = masked.includes(c.field) ? maskValue(v) : v instanceof Date ? v.toISOString() : v;
      }
      return out;
    });
    // [2026-11-30 10:36 PM Johnny Chu - Chu Hoàng Anh] L-36 — gắn trường suy ra (nhãn tham chiếu …) sau khi dòng đã đủ id
    if (def.decorate && data.length) await def.decorate(tx, tenantId, data, viewer);
    return { data, meta };
  },

  /** Xuất theo đúng bộ lọc (R-STD-LIST-7): tới 10 000 dòng; lớn hơn ⇒ xuất nền `<module>.<thực thể>.export-start` (R-STD-LIST-8). */
  // [2026-12-05 12:24 PM Johnny Chu - Chu Hoàng Anh] LIST-EXPORT-NEN — dạng trả về giữ nguyên (bizcity_list_export@1 · content utf8 / base64); dựng tệp ở exportFile
  async export(tx: Db, tenantId: string, def: ListDef, query: ListQuery, scope: ListScope, viewer: Viewer | undefined, format: ListExportFormat, who: { tenant: string; actor: string }, opts: ExportOpts = {}) {
    const { data, ...f } = await listEngine.exportFile(tx, tenantId, def, query, scope, viewer, format, who, opts);
    const encoding: 'utf8' | 'base64' = format === 'xlsx' ? 'base64' : 'utf8';
    return { format: f.format, filename: f.filename, contentType: f.contentType, content: data.toString(encoding), encoding, rowCount: f.rowCount, ...(f.masked?.length ? { masked: f.masked } : {}), filterHash: f.filterHash };
  },

  /**
   * Dựng tệp xuất (byte) theo đúng bộ lọc + phạm vi + che cột của người xem. Mặc định trần EXPORT_MAX_ROWS (xuất chạy ngay); xuất nền truyền
   * maxRows = exportBgMaxRows(format) + pageSize lớn hơn. Vượt trần ⇒ opts.tooLarge(max) hoặc NOT_READY EXPORT_TOO_LARGE.
   */
  async exportFile(tx: Db, tenantId: string, def: ListDef, query: ListQuery, scope: ListScope, viewer: Viewer | undefined, format: ListExportFormat, who: { tenant: string; actor: string }, opts: ExportOpts = {}): Promise<ExportFile> {
    const max = opts.maxRows ?? EXPORT_MAX_ROWS;
    const pageSize = opts.pageSize ?? 200;
    const rows: ListRow[] = []; let masked: string[] | undefined; let cursor: string | undefined;
    const q: ListQuery = { ...query, cursor: undefined, limit: pageSize, sums: false, count: 'none' };
    for (;;) {
      const p = await listEngine.run(tx, tenantId, def, { ...q, ...(cursor ? { cursor } : {}) }, scope, viewer, { maxLimit: pageSize });
      // [2026-11-30 07:59 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-LIST-ID — xuất chỉ ghi cột đã khai (dòng danh sách có thêm `id` cho màn)
      for (const r of p.data) rows.push(Object.fromEntries(def.columns.map((c) => [c.field, r[c.field]])) as ListRow);
      masked = p.meta.masked;
      if (rows.length > max) throw opts.tooLarge?.(max) ?? Errors.notReady(`Danh sách có hơn ${max} dòng — thu hẹp bộ lọc`, { reason: 'EXPORT_TOO_LARGE', max });
      if (!p.meta.nextCursor) break;
      cursor = p.meta.nextCursor;
    }
    const cols = def.columns.map((c) => ({ field: c.field, type: c.type, label: c.label }));
    const generatedAt = new Date().toISOString();
    const stem = `${def.id.replace(/\.list$/, '')}-${generatedAt.slice(0, 10)}`;
    const cleanQuery = cleanExportQuery(query);
    let data: Buffer; let contentType: string;
    // [2026-12-03 08:30 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 xuất — xlsx: một trang tính, cột số ⇒ ô số thật; ô bị che giữ dạng chữ
    if (format === 'xlsx') {
      data = xlsxWorkbook({ sheet: def.label, columns: def.columns.map((c) => ({ label: c.label, kind: NUM_TYPES.includes(c.type) ? 'number' as const : 'text' as const })), rows: rows.map((r) => def.columns.map((c) => r[c.field])) });
      contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    } else if (format === 'json') {
      data = Buffer.from(JSON.stringify({ contract: 'bizcity_list_export@1', list: def.id, tenant: who.tenant, generatedAt, generatedBy: who.actor, query: cleanQuery, columns: cols, total: rows.length, ...(masked?.length ? { masked } : {}), rows }), 'utf8');
      contentType = 'application/json';
    } else if (format === 'ndjson') {
      data = Buffer.from([JSON.stringify({ contract: 'bizcity_list_export@1', list: def.id, tenant: who.tenant, generatedAt, generatedBy: who.actor, query: cleanQuery, columns: cols }), ...rows.map((r) => JSON.stringify(r))].join('\n') + '\n', 'utf8');
      contentType = 'application/x-ndjson';
    } else {
      const cell = csvCell;
      data = Buffer.from('﻿' + [cols.map((c) => cell(c.label)).join(','), ...rows.map((r) => cols.map((c) => cell(r[c.field])).join(','))].join('\r\n') + '\r\n', 'utf8');
      contentType = 'text/csv; charset=utf-8';
    }
    return { format, filename: `${stem}.${format}`, contentType, data, rowCount: rows.length, ...(masked?.length ? { masked } : {}), filterHash: exportFilterHash(query) };
  },
};

const scopeOf = (def: ListDef, ctx: ActionContext): ListScope => {
  // Phạm vi chi nhánh của vai (NT-HT-003 GĐ4) áp cho phạm vi "orgUnits" nếu danh sách khai.
  const s: ListScope = {};
  if (def.scope?.orgUnits) s.orgUnits = ctx.branchScope ?? null;
  return s;
};
const viewerOf = (ctx: ActionContext): Viewer => ({ can: (p) => ctx.can(p) });
// [2026-12-02 10:35 PM Johnny Chu - Chu Hoàng Anh] KHUNG-SEARCH-1 — tìm đa thực thể (core/search.ts) chạy danh sách với đúng phạm vi + người xem như action danh sách
/**
 * Alias of the internal `scopeOf`: derive a `ListScope` from an action context, mapping the caller's branch scope to the list's `orgUnits` scope.
 * @bizcity-role GRD
 */
export const listScopeOf = scopeOf;
/**
 * Alias of the internal `viewerOf`: build a `Viewer` whose `can` delegates to the action context's permission check.
 * @bizcity-role GRD
 */
export const listViewerOf = viewerOf;

/**
 * Khai danh sách ⇒ action: `<id>` (danh sách, đọc), `<module>.<thực thể>.export` (xuất ngay ≤ 10 000 dòng, ghi bằng chứng, quyền xuất riêng) và
 * `<module>.<thực thể>.export-start` (xuất nền, core/list-export.ts). App đưa cả ba vào `mountActions`.
 * Danh sách đọc được qua MCP (chỉ đọc); xuất không mở cho AI (ai: 'deny').
 * @bizcity-role DAT RNT
 */
export function defineListAction(def: ListDef): { list: AnyActionDef; export?: AnyActionDef; exportStart?: AnyActionDef; def: ListDef } {
  validateListDef(def);
  const [mod, entity] = def.id.split('.') as [string, string];
  const path = def.http?.path ?? `/api/v1/${entity.replace(/_/g, '-')}`;
  const list = defineAction({
    id: def.id, title: def.label, permission: def.permission, effect: 'read', idempotency: 'natural',
    description: `Danh sách ${def.label} theo bizcity_list@1.`,
    input: z.object({}).passthrough(), output: z.object({ data: z.array(z.record(z.string(), z.unknown())), meta: z.record(z.string(), z.unknown()) }),
    expose: { http: { method: 'GET', path, query: z.object({}).passthrough() }, mcp: true, ai: 'read' },
    async handler(ctx, input) {
      const go = (tx: Db) => listEngine.run(tx, ctx.tenant.id, def, parseListQuery(input as Record<string, string>), scopeOf(def, ctx), viewerOf(ctx));
      const page = def.runAs ? await def.runAs(ctx.data.tx, go) : await go(ctx.data.tx); // DX-P1
      return page as unknown as { data: ListRow[]; meta: Record<string, unknown> };
    },
  });
  if (!def.exportPermission) return { list, def };
  const formats = def.exportFormats ?? [...LIST_EXPORT_FORMATS];
  exportable.set(def.id, def); // [2026-12-05 12:24 PM Johnny Chu - Chu Hoàng Anh] LIST-EXPORT-NEN — việc xuất nền tìm lại ListDef theo id
  const startId = `${mod}.${entity}.export-start`;
  const exp = defineAction({
    id: `${mod}.${entity}.export`, title: `Xuất ${def.label}`, permission: def.exportPermission, effect: 'write', idempotency: 'natural', sideEffects: ['analysis'],
    description: `Xuất ${def.label} theo đúng bộ lọc (${formats.join(' · ')}), tối đa ${EXPORT_MAX_ROWS} dòng.`,
    input: z.object({ format: z.enum(LIST_EXPORT_FORMATS) }).passthrough(),
    output: z.object({ format: z.string(), filename: z.string(), contentType: z.string(), content: z.string(), encoding: z.enum(['utf8', 'base64']), rowCount: z.number(), masked: z.array(z.string()).optional(), filterHash: z.string() }),
    expose: { http: { method: 'GET', path: `${path}/export`, query: z.object({ format: z.enum(LIST_EXPORT_FORMATS) }).passthrough() }, mcp: false, ai: 'deny' },
    evidence: { objectType: 'list', objectId: () => def.id },
    async handler(ctx, input) {
      const { format, ...rest } = input as { format: ListExportFormat } & Record<string, string>;
      if (!formats.includes(format)) throw Errors.validation(`Danh sách ${def.label} không xuất ${format} (được: ${formats.join(', ')})`, { field: 'format' });
      const t = await ctx.data.tx.selectFrom('tenants').select('code').where('id', '=', ctx.tenant.id).executeTakeFirstOrThrow();
      // [2026-12-05 12:24 PM Johnny Chu - Chu Hoàng Anh] LIST-EXPORT-NEN — quá 10 000 dòng ⇒ vẫn từ chối, kèm details.background + tên action xuất nền (như nhập nền)
      const tooLarge = (max: number) => Errors.notReady(`Danh sách có hơn ${max} dòng — xuất ở nền (${startId}) hoặc thu hẹp bộ lọc`, { reason: 'EXPORT_TOO_LARGE', max, background: true, action: startId });
      const go = (tx: Db) => listEngine.export(tx, ctx.tenant.id, def, parseListQuery(rest), scopeOf(def, ctx), viewerOf(ctx), format, { tenant: t.code, actor: ctx.actor.id }, { tooLarge });
      const r = def.runAs ? await def.runAs(ctx.data.tx, go) : await go(ctx.data.tx); // DX-P1
      ctx.evidence.note('list', def.id); ctx.evidence.note('format', format); ctx.evidence.note('rows', r.rowCount); ctx.evidence.note('filterHash', r.filterHash);
      return r;
    },
  });
  // [2026-12-05 12:24 PM Johnny Chu - Chu Hoàng Anh] LIST-EXPORT-NEN — xuất nền: cùng quyền + đầu vào với export; kiểm ngay (dạng, bộ lọc, ước số dòng ≤ trần nền) rồi xếp việc
  //   bizcity.platform.list-export (subject export:<người> ⇒ mỗi người một việc chạy, việc sau xếp hàng). Không mở cho trợ lý / MCP.
  const exportStart = defineAction({
    id: startId, title: `Xuất ${def.label} ở nền`, permission: def.exportPermission, effect: 'write', idempotency: 'required', sideEffects: ['analysis'],
    description: `Xuất ${def.label} ở nền theo đúng bộ lọc (${formats.join(' · ')}), tới ${EXPORT_BG_MAX_ROWS} dòng (xlsx ${EXPORT_BG_MAX_ROWS_XLSX}); xong có chuông + tệp tải bằng đường dẫn ký.`,
    input: z.object({ format: z.enum(LIST_EXPORT_FORMATS) }).passthrough(),
    output: z.object({ jobEventId: z.string(), format: z.string(), estimatedRows: z.number() }),
    expose: { http: { method: 'POST', path: `${path}/export-jobs` }, mcp: false, ai: 'deny' },
    evidence: { objectType: 'list', objectId: () => def.id },
    async handler(ctx, input) {
      const { format, ...rest } = input as { format: ListExportFormat } & Record<string, string>;
      if (!formats.includes(format)) throw Errors.validation(`Danh sách ${def.label} không xuất ${format} (được: ${formats.join(', ')})`, { field: 'format' });
      return startListExport(ctx, def, format, parseListQuery(rest), scopeOf(def, ctx), viewerOf(ctx));
    },
  });
  return { list, export: exp, exportStart, def };
}
