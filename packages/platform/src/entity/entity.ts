// @bizcity-layer P entity
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 01:17 AM Johnny Chu - Chu Hoàng Anh] S005-F1 — Entity Registry (PHASE-005 · 20): một khai báo defineEntity ⇒ schema kiểm dữ liệu, danh sách / xuất
// (defineListAction), đọc theo ID, metadata giao diện; lớp config / record sinh thêm thêm / sửa / lưu trữ / nhập chạy thử — đều là defineAction (idempotency,
// quyền, audit, sự kiện <key>.changed). Lớp master / replica / document / ledger KHÔNG sinh ghi (Q-P5-4, SC-ENT-1).
/**
 * Entity Registry — bản đầu (S005-F1-1, F1-4, một phần F2-1…F2-3).
 *   field.*       kiểu trường: mang sẵn cách kiểm (zod), kiểu cột danh sách, cách nhập (chuỗi ⇒ giá trị), nhãn.
 *   defineEntity  khai thực thể trên BẢNG CỦA APP (storage: { table }). Bảng phải có cột id (identity), tenant_id, created_by, updated_at,
 *                 và archived_at khi lifecycle = 'archive'. Lõi không tạo bảng (ADR-0001 D2): migration là của app.
 *   Chưa có ở bản này: extendEntity / registerField / registerRelation / registerValidator (F1-2), storage 'meta' / 'extension' (F1-3),
 *                      che 'sensitive' ở API chi tiết (đã có: S005-F4-1). field.ref: có (S005-F1-2, 2026-11-30).
 */
import { z } from 'zod';
import { AXIS_KEY_RE, checkDecimal, decimalFromDb, MONEY_SCALE } from '@bizcity/contracts';
import { sql, type Kysely } from 'kysely';
import { defineAction, type AnyActionDef } from '../core/actions.js';
import { isKnownPermission, type Permission } from '../core/auth.js';
import { Errors } from '../core/errors.js';
import { isMessageId } from '../core/i18n.js';
import { defineListAction, maskValue, type ColType, type ListColumn, type ListDef } from '../core/list.js';
import { registerSearchSource } from '../core/search.js';
import { disabledGatedModules } from '../core/module-registry.js';
import { readSheet, SheetReadError, SHEET_BG_MAX_BYTES, SHEET_BG_MAX_ROWS, SHEET_MAX_BYTES, SHEET_MAX_ROWS } from '../core/sheet-read.js';
import { rememberImportMapping } from '../core/user-meta.js';
import { xlsxWorkbook } from '../core/xlsx.js';
// [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — vòng import có chủ ý: import-jobs.ts dùng getEntity lúc CHẠY việc, entity.ts dùng startImportJob lúc gọi action; không mô-đun nào dùng mô-đun kia ở cấp nạp
import { ImportJobSchema, sheetError, startImportJob } from './import-jobs.js';
import { notifyMentions } from './mentions.js';
// [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — bảng của module ở schema mod_<khoá>; SQL trên bảng đó chạy bằng vai mod_<khoá>_rw (ADR-0011 D4)
import { asModuleRole, moduleRoles } from '../db/module-db.js';
import type { Db } from '../db/client.js';
import { refreshTableStats } from '../db/refresh-stats.js'; // [2026-12-19 03:21 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01-R

// [2026-11-30 07:00 PM Johnny Chu - Chu Hoàng Anh] S005-F1-2 — 'ref': trường tham chiếu tới bản ghi của một thực thể khác (lưu id); ô chọn ở giao diện gọi đúng <to>.list (tải lười, phân trang, theo quyền)
/**
 * Entity field kind: text, code, number, money, bool, enum, date or ref.
 * @bizcity-role CTR DAT
 */
export type FieldKind = 'text' | 'code' | 'number' | 'money' | 'bool' | 'enum' | 'date' | 'ref';
/**
 * Entity field declaration: kind, label, optional / default, min / max, pattern, enum values and labels, uniqueness, search / sort / list flags, reference target and sensitivity.
 * @bizcity-role CTR DAT
 */
export interface FieldDef {
  kind: FieldKind;
  label: string;
  // [2026-12-19 12:20 AM Võ Hoàng] PHASE-008 VFER-014 (đóng góp)
  /** Khoá dịch `<vùng tên>:<khoá>` của nhãn (khai bằng defineMessages); thiếu bản dịch ⇒ dùng `label`. */
  labelKey?: string;
  optional?: boolean;
  default?: unknown;
  min?: number;
  max?: number;
  /** code: chuẩn hoá chữ hoa. */
  upper?: boolean;
  pattern?: RegExp;
  patternMessage?: string;
  values?: readonly string[];
  // [2026-11-30 08:08 PM Johnny Chu - Chu Hoàng Anh] S005-F1-2c — nhãn hiện cho giá trị enum (lane I đo: web-shell hiện mã thô 'may-tinh'); khoá phải là giá trị đã khai; nhập từ tệp nhận cả nhãn
  /** enum: nhãn cho từng giá trị, vd { 'may-tinh': 'Máy tính' }. Thiếu nhãn ⇒ giao diện hiện mã. */
  valueLabels?: Readonly<Record<string, string>>;
  /** Duy nhất trong tenant (chống trùng, TP-22): báo CONFLICT có trường + cách sửa; nhập báo theo dòng. */
  unique?: boolean;
  search?: boolean;
  sort?: boolean;
  /** false ⇒ không có cột trong danh sách / xuất. */
  list?: boolean;
  // [2026-12-03 07:38 PM Johnny Chu - Chu Hoàng Anh] DX-P0 — tổng cột của danh sách (core/list.ts đã có `sums=1`, numeric chính xác) mở cho trường number / money; trước đây defineEntity không truyền cờ sum
  /** number / money: danh sách trả tổng cột ở `meta.sums` khi gọi với `sums=1` (cộng ở CSDL theo đúng bộ lọc, không cộng ở trình duyệt). */
  sum?: boolean;
  /** Tên cột khác được nhận khi nhập (so không phân biệt hoa thường), thêm vào nhãn. */
  aliases?: readonly string[];
  // [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] R-MONEY — số chữ số lẻ tối đa của number / money (money mặc định 2 = numeric(18,2)); quá ⇒ báo lỗi, không để CSDL làm tròn âm thầm
  scale?: number;
  // [2026-11-29 06:53 PM Johnny Chu - Chu Hoàng Anh] S005-F4-1 — che trường nhạy cảm (TP-17)
  /**
   * Trường nhạy cảm (SĐT, MST cá nhân). `true` ⇒ chỉ người có quyền GHI của thực thể thấy nguyên giá trị; hoặc nêu tên quyền xem.
   * Người thiếu quyền thấy giá trị đã che (`09…567`) ở danh sách, xuất, xem chi tiết, kết quả thêm / sửa và nhật ký sửa; không ghi được trường này.
   */
  sensitive?: boolean | Permission;
  // [2026-11-30 07:00 PM Johnny Chu - Chu Hoàng Anh] S005-F1-2 — đích của trường 'ref'
  /** ref: khoá thực thể đích `<module>.<thực-thể>`. */
  to?: string;
  /** ref: trường của thực thể đích để hiện trong ô chọn; mặc định trường mã đầu tiên, rồi trường chữ đầu tiên. */
  display?: string;
}
type Opts = Omit<FieldDef, 'kind' | 'label' | 'values' | 'to'>;
/**
 * Builders for `FieldDef` values by kind: `text`, `code` (sortable, searchable), `number`, `money`, `bool`, `enum`, `date` and `ref`.
 * @bizcity-role CTR DAT
 */
export const field = {
  text: (label: string, o: Opts = {}): FieldDef => ({ kind: 'text', label, ...o }),
  code: (label: string, o: Opts = {}): FieldDef => ({ kind: 'code', label, sort: true, search: true, ...o }),
  number: (label: string, o: Opts = {}): FieldDef => ({ kind: 'number', label, ...o }),
  money: (label: string, o: Opts = {}): FieldDef => ({ kind: 'money', label, ...o }),
  bool: (label: string, o: Opts = {}): FieldDef => ({ kind: 'bool', label, ...o }),
  enum: (label: string, values: readonly string[], o: Opts = {}): FieldDef => ({ kind: 'enum', label, values, ...o }),
  date: (label: string, o: Opts = {}): FieldDef => ({ kind: 'date', label, ...o }),
  /** Tham chiếu tới bản ghi của thực thể `to` (lưu id). Ghi ⇒ máy chủ kiểm bản ghi có thật, cùng đơn vị, chưa lưu trữ, người ghi có quyền xem. */
  ref: (label: string, to: string, o: Opts = {}): FieldDef => ({ kind: 'ref', label, to, ...o }),
};

/**
 * Sáu lớp thực thể (PHASE-005 · 20 §4). Ghi sinh tự động chỉ cho config / record (Q-P5-4).
 * @bizcity-role CTR DAT
 */
export const ENTITY_CLASSES = ['config', 'record', 'master', 'replica', 'document', 'ledger'] as const;
/**
 * Entity class from `ENTITY_CLASSES`: config, record, master, replica, document or ledger; generated writes exist only for config and record.
 * @bizcity-role CTR DAT
 */
export type EntityClass = (typeof ENTITY_CLASSES)[number];
const WRITABLE: readonly EntityClass[] = ['config', 'record'];

/**
 * Input for `defineEntity`: `<module>.<entity>` key, label, class, storage table (optionally in a module schema), fields, read / write permissions, lifecycle, REST path and replica axis.
 * @bizcity-role CTR DAT
 */
export interface EntityInput {
  /** `<module>.<thực thể>` (gạch nối, như mã action). */
  key: string;
  label: string;
  /** [2026-12-19 12:20 AM Võ Hoàng] PHASE-008 VFER-014 — khoá dịch của nhãn thực thể (mặc định cho nhãn màn / menu). (đóng góp) */
  labelKey?: string;
  class: EntityClass;
  // [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — module: bảng ở schema mod_<module> (migration của module, runModuleMigrations), đọc / ghi bằng vai mod_<module>_rw
  storage: { table: string; module?: string };
  fields: Record<string, FieldDef>;
  permissions: { read: Permission; write?: Permission };
  lifecycle?: 'archive';
  /** Đường REST gốc; mặc định /api/v1/<module>/<thực thể>. */
  path?: string;
  defaultSort?: string;
  /** [2026-12-01 08:56 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4b — bảng bản sao: trục dữ liệu chủ mà bảng này chiếu (bắt buộc với class 'replica', cấm ở lớp khác). Bảng sinh bằng replicaDdl, đổ dữ liệu bằng replicaProjector. */
  replica?: { axis: string };
}

// [2026-12-01 08:56 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4b — cột đồng bộ của bảng bản sao (cùng tên với sync_inbox); trường của thực thể bản sao không được trùng
/**
 * Sync system columns every replica-class entity table carries (peer, remote id, version, deleted, owner epoch…); entity fields may not reuse these names.
 * @bizcity-role CTR EVT
 */
export const REPLICA_SYSTEM_COLUMNS = ['peer_instance', 'remote_id', 'version', 'deleted', 'ref_code', 'ref_as_of', 'owner_epoch', 'owner_unverified', 'remote_updated_at', 'applied_at'] as const;

/**
 * Registered entity returned by `defineEntity`: the input plus generated zod schemas, `ListDef`, generated actions (list, get, create, update, import…) and optional importer.
 * @bizcity-role CTR DAT
 */
export interface EntityDef extends EntityInput {
  schemas: { create: z.ZodObject; patch: z.ZodObject; output: z.ZodObject };
  listDef: ListDef;
  actions: Record<'list' | 'export' | 'exportStart' | 'get' | 'activities' | 'note', AnyActionDef> & Partial<Record<'create' | 'update' | 'archive' | 'import' | 'importStart' | 'importTemplate', AnyActionDef>>;
  /** [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — bộ kiểm + ghi dùng chung của nhập chạy ngay và nhập nền (chỉ lớp config / record). */
  importer?: EntityImporter;
}

// [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — một bộ kiểm cho hai đường nhập (không chép luật)
/**
 * One import validation error: 1-based file row, field and message.
 * @bizcity-role CTR GRD
 */
export interface ImportError { row: number; field: string; message: string }
/**
 * Mapping of one entity field in an import plan: field, label, matched file header, how it was matched (mapping, auto, none) and whether it is required.
 * @bizcity-role CTR DAT
 */
export interface ImportColumn { field: string; label: string; header: string | null; source: 'mapping' | 'auto' | 'none'; required: boolean }
/**
 * Import column plan: field-to-column index map, per-field `ImportColumn` details and file headers that matched no field.
 * @bizcity-role CTR DAT
 */
export interface ImportPlan { col: Record<string, number>; columns: ImportColumn[]; unmatched: string[] }
/**
 * Số dòng mỗi lô khi kiểm (một câu hỏi trùng / trường / lô; báo tiến độ sau mỗi lô).
 * @bizcity-role DAT
 */
export const IMPORT_CHUNK = 1000;
/**
 * Shared import pipeline of an entity: `plan` header-to-field mapping, list needed permissions, `check` rows without writing, and `insert` validated rows in batches.
 * @bizcity-role CTR DAT GRD
 */
export interface EntityImporter {
  /** Ghép cột theo dòng tiêu đề. Thiếu cột bắt buộc / ghép sai ⇒ VALIDATION (details.headers = tiêu đề của tệp); cột nhạy cảm thiếu quyền ⇒ FORBIDDEN. */
  plan(header: readonly string[], mapping: Record<string, string> | undefined, can: (p: Permission) => boolean): ImportPlan;
  /** Các quyền bộ kiểm có hỏi cho cách ghép này (quyền ghi, quyền xem cột nhạy cảm, quyền xem thực thể được tham chiếu). */
  neededPermissions(plan: ImportPlan): Permission[];
  /** Kiểm mọi dòng (từ dòng 2) — như "thêm": khuôn, trùng trong tệp, trùng trong CSDL, tham chiếu, validator. Không ghi gì. `onChunk(dòng cuối đã kiểm)` sau mỗi lô. */
  check(tx: unknown, tenantId: string, rows: readonly (readonly string[])[], plan: ImportPlan, can: (p: Permission) => boolean, onChunk?: (lastRow: number) => Promise<void>):
    Promise<{ good: Record<string, unknown>[]; errors: ImportError[]; total: number }>;
  /** Ghi các dòng đã kiểm (theo lô, trong giao dịch `tx` của người gọi) + dòng hoạt động "create" (nguồn import). Sự kiện <key>.imported do người gọi phát. */
  insert(tx: unknown, tenantId: string, actor: string, good: readonly Record<string, unknown>[], onBatch?: (written: number) => Promise<void>): Promise<void>;
}

// [2026-12-07 06:47 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 — khoá module có "-" (bizcity_module@1, moduleRoles đổi "-" ⇒ "_" cho schema / vai) nay định nghĩa được thực thể / màn; trước đây đoạn trước dấu chấm chỉ [a-z0-9] ⇒ `bizcity module new stock-count` phải từ chối. Cùng khuôn với id action, loại sự kiện, quyền (đều cho "-").
const KEY_RE = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/;
const COL_RE = /^[a-z][a-z0-9_]{0,62}$/;
const registry = new Map<string, EntityDef>();
// [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — tên bảng SQL + cách chạy SQL trên bảng của một thực thể (mọi chỗ đọc / ghi bảng thực thể đi qua đây)
/**
 * Tên bảng dùng trong SQL: `mod_<khoá>.<bảng>` cho thực thể của module, không thì tên bảng như khai.
 * @bizcity-role DAT
 */
export const tableOf = (e: { storage: { table: string; module?: string } }): string =>
  (e.storage.module ? `${moduleRoles(e.storage.module).schema}.${e.storage.table}` : e.storage.table);
/**
 * Chạy `fn` trên bảng của thực thể: bảng module ⇒ trong vai mod_<khoá>_rw rồi trả vai cũ (nhật ký, sự kiện vẫn chạy bằng vai app); không thì chạy thẳng.
 * @bizcity-role DAT GRD
 */
export const onTable = <T>(e: { storage: { module?: string } }, tx: unknown, fn: (tx: unknown) => Promise<T>): Promise<T> =>
  (e.storage.module ? asModuleRole(tx as Db, e.storage.module, fn as (tx: Db) => Promise<T>) : fn(tx));

function zodOf(f: FieldDef, coerce: boolean): z.ZodTypeAny {
  let s: z.ZodTypeAny;
  switch (f.kind) {
    case 'text':
    case 'code': {
      let t = z.string().trim();
      if (f.min !== undefined) t = t.min(f.min); else if (!f.optional && f.default === undefined) t = t.min(1);
      if (f.max !== undefined) t = t.max(f.max);
      if (f.pattern) t = t.regex(f.pattern, f.patternMessage);
      s = f.upper ? z.preprocess((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v), t) : t;
      break;
    }
    case 'number':
    case 'money': {
      // [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] R-MONEY — trước: z.coerce.number() nhận âm thầm "" / null ⇒ 0, true ⇒ 1, "0x10" ⇒ 16, "1e3", "Infinity", quá số lẻ (CSDL tự làm tròn), quá 15 chữ số (mất chính xác).
      // Nay: number hữu hạn hoặc chuỗi thập phân thuần; JSON vẫn là number (hợp đồng money.ts), chỉ từ chối thay vì làm sai.
      const scale = f.scale ?? (f.kind === 'money' ? MONEY_SCALE : undefined);
      let n = z.number();
      if (f.min !== undefined) n = n.min(f.min);
      if (f.max !== undefined) n = n.max(f.max);
      s = z.unknown().transform((v, ctx) => {
        const c = checkDecimal(v, scale === undefined ? {} : { scale });
        if (!c.ok) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${f.label}: ${c.message}` }); return z.NEVER; }
        return c.value;
      }).pipe(n);
      break;
    }
    case 'bool': s = coerce ? z.preprocess((v) => (typeof v === 'string' ? ['1', 'true', 'có', 'x'].includes(v.trim().toLowerCase()) : v), z.boolean()) : z.boolean(); break;
    case 'enum': {
      const e = z.enum(f.values as [string, ...string[]]);
      // [2026-11-30 08:08 PM Johnny Chu - Chu Hoàng Anh] S005-F1-2c — nhập từ tệp (coerce): nhận nhãn, không phân biệt hoa thường, đổi về mã; API vẫn chỉ nhận mã
      const byLabel = new Map(Object.entries(f.valueLabels ?? {}).map(([v, l]) => [l.trim().toLowerCase(), v]));
      s = coerce && byLabel.size ? z.preprocess((v) => (typeof v === 'string' && !f.values!.includes(v) ? byLabel.get(v.trim().toLowerCase()) ?? v : v), e) : e;
      break;
    }
    case 'date': s = z.string().date(); break;
    case 'ref': s = z.string().trim().min(1).max(64); break;
  }
  // [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] R-MONEY — số tuỳ chọn / có mặc định: ô trống ("" / khoảng trắng / null) = không nhập (lấy mặc định), không phải số 0
  const blank = (v: unknown) => (v === null || (typeof v === 'string' && v.trim() === '') ? undefined : v);
  // ref tuỳ chọn: ô chọn để trống = không gắn (như số)
  const numeric = f.kind === 'number' || f.kind === 'money' || f.kind === 'ref';
  if (f.default !== undefined) return numeric ? z.preprocess(blank, s.default(f.default)) : s.default(f.default);
  if (f.optional) return numeric ? z.preprocess(blank, s.optional()) : s.optional();
  return s;
}
// [2026-11-30 10:36 PM Johnny Chu - Chu Hoàng Anh] L-36 — trường hiển thị của một ref: `display` đã khai, không thì trường mã đầu tiên, rồi trường chữ đầu tiên, cuối cùng là id (dùng chung với screen.ts)
/**
 * Return the column used to display a ref field: its `display`, else the target entity's first code field, then first text field, else `id`.
 * @bizcity-role DAT UIX
 */
export function refDisplayOf(f: FieldDef): string {
  const t = f.to ? registry.get(f.to) : undefined;
  return f.display ?? (t ? Object.entries(t.fields).find(([, x]) => x.kind === 'code')?.[0] ?? Object.entries(t.fields).find(([, x]) => x.kind === 'text')?.[0] : undefined) ?? 'id';
}
const colType = (f: FieldDef): ColType => (f.kind === 'code' || f.kind === 'ref' ? 'text' : f.kind);
const any = (tx: unknown) => tx as Kysely<any>; // bảng của app: tên khai lúc chạy, kiểu không biết trước

// [2026-11-29 02:48 PM Johnny Chu - Chu Hoàng Anh] S005-F7-1 — hoạt động trên bản ghi (entity_activities, lõi 0009): ghi sinh ra tự ghi; sửa ghi trường đổi (trước → sau)
/**
 * Kind of entity activity entry: create, update, archive, restore, note or system.
 * @bizcity-role CTR DAT
 */
export type ActivityKind = 'create' | 'update' | 'archive' | 'restore' | 'note' | 'system';
/**
 * Insert one `entity_activities` row (kind, optional body and data, actor) for a record of the given entity in the transaction.
 * @bizcity-role DAT TRS
 */
export async function logActivity(tx: unknown, tenantId: string, key: string, entityId: string, kind: ActivityKind, actor: string, extra: { body?: string; data?: Record<string, unknown> } = {}): Promise<void> {
  await any(tx).insertInto('entity_activities').values({ tenant_id: tenantId, entity_type: key, entity_id: entityId, kind, body: extra.body ?? '', data: JSON.stringify(extra.data ?? {}), actor }).execute();
}
// [2026-12-04 06:09 PM Johnny Chu - Chu Hoàng Anh] DX-UI-DETAIL — Hoạt động hiện TÊN người làm (users.full_name cùng đơn vị, RLS lọc), không hiện mã thô "user:1".
//   Mã "user:<số>" không có trong bảng (đã xoá / khác đơn vị) hoặc tác nhân không phải người (khoá API, hệ thống) ⇒ actorName null, giao diện tự hiện nhãn thay.
/**
 * Tên hiển thị của các tác nhân dạng `user:<id>` (cùng đơn vị). Trả map actor → tên; tác nhân khác không có trong map.
 * @bizcity-role DAT
 */
export async function actorNames(tx: unknown, tenantId: string, actors: readonly string[]): Promise<Map<string, string>> {
  const ids = [...new Set(actors.filter((a) => /^user:\d+$/.test(a)).map((a) => a.slice(5)))];
  if (ids.length === 0) return new Map();
  const rows = await any(tx).selectFrom('users').select(['id', 'full_name']).where('tenant_id', '=', tenantId).where('id', 'in', ids).execute();
  return new Map((rows as { id: unknown; full_name: string }[]).map((u) => [`user:${String(u.id)}`, u.full_name]));
}
/**
 * Return a record's activity entries in order (kind, body, data, actor, actor display name, ISO time) for the given tenant and entity.
 * @bizcity-role DAT TRS
 */
export async function listActivities(tx: unknown, tenantId: string, key: string, entityId: string) {
  const rows = await any(tx).selectFrom('entity_activities').select(['kind', 'body', 'data', 'actor', 'created_at'])
    .where('tenant_id', '=', tenantId).where('entity_type', '=', key).where('entity_id', '=', entityId).orderBy('id').execute();
  const list = rows as { kind: ActivityKind; body: string; data: Record<string, unknown>; actor: string; created_at: unknown }[];
  const names = await actorNames(tx, tenantId, list.map((a) => a.actor));
  return list.map((a) => ({ kind: a.kind, body: a.body, data: a.data, actor: a.actor, actorName: names.get(a.actor) ?? null, at: new Date(a.created_at as string).toISOString() }));
}
/** Trường đổi giữa hai bản (đã qua toOut): { trường: [trước, sau] }. */
const diff = (before: Record<string, unknown>, after: Record<string, unknown>, names: string[]) =>
  Object.fromEntries(names.filter((n) => JSON.stringify(before[n] ?? null) !== JSON.stringify(after[n] ?? null)).map((n) => [n, [before[n] ?? null, after[n] ?? null]]));

/**
 * Khai một thực thể. Lỗi khai báo ném ngay lúc nạp (Conformance Gate SC-ENT-1 cho phần sinh ghi).
 * @bizcity-role DAT RNT
 */
// [2026-12-19 12:20 AM Võ Hoàng] PHASE-008 VFER-014 — kiểm khuôn labelKey của thực thể và từng trường (đóng góp)
function labelKeyProblems(input: EntityInput): string[] {
  const all: [string, unknown][] = [['', input.labelKey], ...Object.entries(input.fields).map(([n, f]): [string, unknown] => [`trường ${n}: `, f.labelKey])];
  return all.filter(([, k]) => k !== undefined && !isMessageId(k)).map(([n, k]) => `${n}labelKey "${String(k)}" phải dạng <vùng tên>:<khoá>`);
}

export function defineEntity(input: EntityInput): EntityDef {
  const bad: string[] = [];
  if (!KEY_RE.test(input.key)) bad.push(`key "${input.key}" phải dạng <module>.<thực-thể>`);
  if (!ENTITY_CLASSES.includes(input.class)) bad.push(`class "${input.class}" lạ`);
  // [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — thực thể của module: khoá dạng <module>.<thực thể>; chưa nhận trường ref (nhãn / kiểm ref đọc bảng của app khác, vai module không có quyền)
  if (input.storage.module !== undefined) {
    if (!/^[a-z][a-z0-9-]{1,31}$/.test(input.storage.module)) bad.push(`storage.module "${input.storage.module}" sai khuôn khoá module`);
    else if (!input.key.startsWith(`${input.storage.module}.`)) bad.push(`thực thể ${input.key} không thuộc module ${input.storage.module} (khoá phải dạng "${input.storage.module}.<thực thể>")`);
    for (const [n, f] of Object.entries(input.fields)) if (f.kind === 'ref') bad.push(`trường ${n}: ref chưa dùng được với storage.module (bản này)`);
  }
  if (!COL_RE.test(input.storage.table)) bad.push(`bảng "${input.storage.table}" không phải định danh SQL`); bad.push(...labelKeyProblems(input)); // [2026-12-19 12:20 AM Võ Hoàng] PHASE-008 VFER-014 — labelKey sai khuôn ⇒ báo lúc khai (đóng góp)
  const names = Object.keys(input.fields);
  if (!names.length) bad.push('cần ít nhất một trường');
  for (const n of names) {
    if (!COL_RE.test(n) || ['id', 'tenant_id', 'archived_at', 'created_by', 'created_at', 'updated_at'].includes(n)) bad.push(`trường "${n}" không hợp lệ hoặc trùng cột hệ thống`);
    const f = input.fields[n]!;
    if (f.kind === 'enum' && !f.values?.length) bad.push(`trường ${n}: enum cần values`);
    // [2026-11-30 08:08 PM Johnny Chu - Chu Hoàng Anh] S005-F1-2c — nhãn chỉ cho enum, khoá phải là giá trị đã khai, nhãn không rỗng / không trùng
    if (f.valueLabels) {
      if (f.kind !== 'enum') bad.push(`trường ${n}: valueLabels chỉ dùng cho enum`);
      else {
        const lost = Object.keys(f.valueLabels).filter((v) => !f.values!.includes(v));
        if (lost.length) bad.push(`trường ${n}: valueLabels có giá trị chưa khai: ${lost.join(', ')}`);
        const ls = Object.values(f.valueLabels).map((l) => l.trim().toLowerCase());
        if (ls.some((l) => !l || l.length > 80)) bad.push(`trường ${n}: nhãn enum 1…80 ký tự`);
        if (new Set(ls).size !== ls.length) bad.push(`trường ${n}: hai giá trị enum trùng nhãn`);
      }
    }
    // [2026-11-30 07:00 PM Johnny Chu - Chu Hoàng Anh] S005-F1-2 — ref phải nêu thực thể đích đúng khuôn; đích có thể khai sau (kiểm lúc ghi / lúc dựng màn)
    if (f.kind === 'ref' && (!f.to || !KEY_RE.test(f.to))) bad.push(`trường ${n}: ref cần to dạng <module>.<thực-thể>`);
    if (f.kind !== 'ref' && (f.to !== undefined || f.display !== undefined)) bad.push(`trường ${n}: to / display chỉ dùng cho ref`);
    // [2026-11-29 06:53 PM Johnny Chu - Chu Hoàng Anh] S005-F4-1 — che trường sensitive (TP-17)
    if (f.sensitive === true && !input.permissions.write) bad.push(`trường ${n}: sensitive: true cần permissions.write — thực thể chỉ đọc phải nêu tên quyền xem`);
    if (typeof f.sensitive === 'string' && !isKnownPermission(f.sensitive)) bad.push(`trường ${n}: quyền sensitive "${f.sensitive}" chưa đăng ký`);
    // [2026-12-03 07:38 PM Johnny Chu - Chu Hoàng Anh] DX-P0 — sum sai chỗ báo lúc khai, không lặng lẽ bỏ qua
    if (f.sum && f.kind !== 'number' && f.kind !== 'money') bad.push(`trường ${n}: sum chỉ dùng cho number / money`);
    if (f.sum && f.sensitive) bad.push(`trường ${n}: sum không dùng cho trường sensitive (tổng sẽ lộ giá trị đã che)`);
    if (f.sum && f.list === false) bad.push(`trường ${n}: sum cần cột trong danh sách (bỏ list: false)`);
  }
  if (WRITABLE.includes(input.class) && !input.permissions.write) bad.push(`lớp ${input.class} cần permissions.write`);
  // SC-ENT-1: lớp master / replica / document / ledger không có ghi sinh tự động — khai quyền ghi ở đây là nhầm chỗ.
  if (!WRITABLE.includes(input.class) && input.permissions.write) {
    bad.push(`SC-ENT-1: lớp ${input.class} không sinh ghi tự động — bỏ permissions.write, viết action của chủ (master) / dùng documentSpine (document) / cổng sổ (ledger)`);
  }
  // [2026-12-01 08:56 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4b — lớp replica cần trục; trường không trùng cột đồng bộ
  if (input.class === 'replica') {
    if (!input.replica || !AXIS_KEY_RE.test(input.replica.axis)) bad.push('lớp replica cần replica: { axis } (mã trục chữ thường, số, _)');
    for (const n of names) if ((REPLICA_SYSTEM_COLUMNS as readonly string[]).includes(n)) bad.push(`trường "${n}" trùng cột đồng bộ của bảng bản sao`);
  } else if (input.replica) bad.push(`replica chỉ dùng cho class 'replica' (đang là ${input.class})`);
  if (registry.has(input.key)) bad.push(`thực thể ${input.key} đã khai`);
  if (bad.length) throw new Error(`defineEntity ${input.key}: ${bad.join('; ')}`);

  const [mod, ent] = input.key.split('.') as [string, string];
  const owner = mod; // app chủ của thực thể: validator của app này chạy trong ghi sinh ra (S005-F1-2)
  const path = input.path ?? `/api/v1/${mod}/${ent}`;
  const table = tableOf(input); // DX-P1: bảng module ⇒ mod_<khoá>.<bảng>
  const run = <T>(tx: unknown, fn: (tx: unknown) => Promise<T>) => onTable(input, tx, fn);
  const archive = input.lifecycle === 'archive';
  const F = input.fields;
  const shape = (coerce: boolean) => Object.fromEntries(names.map((n) => [n, zodOf(F[n]!, coerce)]));
  const create = z.object(shape(false));
  const createFromText = z.object(shape(true));
  // [2026-12-04 05:48 PM Johnny Chu - Chu Hoàng Anh] ZOD4-BETA2 — zod 4: .partial() của khuôn có .default() VẪN áp mặc định khi trường vắng ⇒ sửa một trường sẽ ghi đè các trường có mặc định.
  //   Khuôn sửa dựng lại từ khai báo, bỏ mặc định, mọi trường tuỳ chọn — đúng nghĩa zod 3.
  const patch = z.object(Object.fromEntries(names.map((n) => [n, zodOf({ ...F[n]!, default: undefined, optional: true }, false)]))).extend({ id: z.string() });
  const outShape: Record<string, z.ZodTypeAny> = { id: z.string() };
  for (const n of names) outShape[n] = z.unknown();
  if (archive) outShape.archived = z.boolean();
  const output = z.object(outShape);
  const COLS = ['id', ...names, ...(archive ? ['archived_at'] : [])];
  // [2026-11-29 06:53 PM Johnny Chu - Chu Hoàng Anh] S005-F4-1 — che trường sensitive (TP-17)
  const seeing = (n: string): Permission | null => { const x = F[n]!.sensitive; return x === true ? input.permissions.write! : x || null; };
  const sensitiveNames = names.filter((n) => seeing(n));
  const maskFor = (o: Record<string, unknown>, can: (p: Permission) => boolean) => { for (const n of sensitiveNames) if (!can(seeing(n)!)) o[n] = maskValue(o[n]); return o; };
  const assertMayWrite = (v: Record<string, unknown>, can: (p: Permission) => boolean) => {
    for (const n of sensitiveNames) if (v[n] !== undefined && !can(seeing(n)!)) throw Errors.forbidden(`Chưa có quyền ghi ${F[n]!.label.toLowerCase()} (trường nhạy cảm)`);
  };
  const toOut = (r: Record<string, unknown>) => {
    const o: Record<string, unknown> = { id: String(r.id) };
    // [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] R-MONEY — đọc numeric từ CSDL: đổi sang number chỉ khi không mất chính xác; mất ⇒ lỗi, không trả số sai
    for (const n of names) o[n] = ['number', 'money'].includes(F[n]!.kind) ? decimalFromDb(r[n]) : r[n];
    if (archive) o.archived = r.archived_at != null;
    return o;
  };

  // ── danh sách + xuất (TP-03, TP-05): cột lấy từ trường, phép lọc mặc định theo kiểu ──
  const columns: ListColumn[] = names.filter((n) => F[n]!.list !== false).map((n) => ({
    field: n, type: colType(F[n]!), label: F[n]!.label, sql: n,
    ...(seeing(n) ? { permission: seeing(n)! } : {}), ...(F[n]!.search ? { search: true } : {}), ...(F[n]!.sort !== false ? { sort: true } : {}),
    // [2026-12-03 07:38 PM Johnny Chu - Chu Hoàng Anh] DX-P0 — cờ sum (đã kiểm lúc khai: chỉ số / tiền, không nhạy cảm — core/list.ts tính meta.sums trước bước che)
    ...(F[n]!.sum ? { sum: true } : {}),
  }));
  if (archive) columns.push({ field: 'archived_at', type: 'datetime', label: 'Lưu trữ lúc', sql: 'archived_at', ops: ['null'] });
  const sortField = input.defaultSort ?? names.find((n) => F[n]!.kind === 'code') ?? names[0]!;
  // [2026-11-30 10:36 PM Johnny Chu - Chu Hoàng Anh] L-36 — nhãn cột tham chiếu trong dòng danh sách: `<trường>__display`, một truy vấn / cột ref / trang. Người xem không đọc được thực thể đích, hoặc trường
  // hiển thị là trường nhạy cảm của đích ⇒ null (không lộ). Đích khai sau thực thể này vẫn được (tra registry lúc chạy).
  const refCols = names.filter((n) => F[n]!.kind === 'ref' && F[n]!.list !== false);
  const decorate = refCols.length ? async (tx: unknown, tenantId: string, rows: Record<string, unknown>[], viewer: { can(p: Permission): boolean } | undefined) => {
    for (const n of refCols) {
      const key = `${n}__display`;
      const t = registry.get(F[n]!.to!);
      const disp = refDisplayOf(F[n]!);
      const blocked = !t || (viewer && !viewer.can(t.permissions.read)) || (disp !== 'id' && (!t.fields[disp] || t.fields[disp]!.sensitive));
      const ids = [...new Set(rows.map((r) => r[n]).filter((v) => v !== null && v !== undefined && v !== '').map(String))];
      const label = new Map<string, unknown>();
      if (!blocked && ids.length) {
        const got = await onTable(t!, tx, (tx) => any(tx).selectFrom(tableOf(t!)).select(['id', disp === 'id' ? 'id as __d' : `${disp} as __d`]).where('tenant_id', '=', tenantId).where('id', 'in', ids).execute());
        for (const g of got as { id: unknown; __d: unknown }[]) label.set(String(g.id), g.__d);
      }
      for (const r of rows) r[key] = blocked || r[n] === null || r[n] === undefined ? null : label.get(String(r[n])) ?? null;
    }
  } : undefined;
  const listed = defineListAction({
    id: `${input.key}.list`, label: input.label, permission: input.permissions.read, exportPermission: input.permissions.read, from: table, columns, ...(input.storage.module ? { runAs: run as NonNullable<ListDef['runAs']> } : {}),
    defaultSort: [{ field: sortField, dir: 'asc' }], ...(archive ? { defaultWhere: [{ unlessField: 'archived_at', sql: 'archived_at IS NULL' }] } : {}), http: { path },
    ...(decorate ? { decorate } : {}),
  });

  // [2026-12-02 10:35 PM Johnny Chu - Chu Hoàng Anh] KHUNG-SEARCH-1 — thực thể có cột search ⇒ tự là một nguồn tìm (core.search.query): dòng chính = cột "name" nếu tìm được, không thì cột search đầu
  {
    const sc = listed.def.columns.filter((c) => c.search).map((c) => c.field);
    if (sc.length) {
      const title = sc.includes('name') ? 'name' : sc[0]!;
      const sub = sc.find((f) => f !== title);
      registerSearchSource({ list: listed.def, title, ...(sub ? { subtitle: sub } : {}) });
    }
  }

  async function findById(tx: unknown, tenantId: string, id: string) {
    const r = await run(tx, (tx) => any(tx).selectFrom(table).select(COLS).where('tenant_id', '=', tenantId).where('id', '=', id).executeTakeFirst());
    if (!r) throw Errors.notFound(`${input.label.toLowerCase()} ${id}`);
    return r as Record<string, unknown>;
  }
  // TP-22: trường unique — trùng ⇒ CONFLICT nêu trường + cách sửa
  async function assertUnique(tx: unknown, tenantId: string, values: Record<string, unknown>, exceptId?: string) {
    for (const n of names.filter((k) => F[k]!.unique && values[k] !== undefined)) {
      let q = any(tx).selectFrom(table).select('id').where('tenant_id', '=', tenantId).where(n, '=', values[n]);
      if (exceptId) q = q.where('id', '<>', exceptId);
      if (await run(tx, () => q.executeTakeFirst())) throw Errors.conflict(`${F[n]!.label} ${String(values[n])} đã có — chọn giá trị khác`, { field: n });
    }
  }

  // [2026-11-30 07:00 PM Johnny Chu - Chu Hoàng Anh] S005-F1-2 — tham chiếu phải trỏ tới bản ghi có thật, cùng đơn vị, chưa lưu trữ; người ghi phải có quyền xem thực thể đích (không dò được bản ghi mình không được thấy)
  const refNames = names.filter((n) => F[n]!.kind === 'ref');
  async function assertRefs(tx: unknown, tenantId: string, values: Record<string, unknown>, can: (p: Permission) => boolean) {
    for (const n of refNames) if (values[n] !== undefined && values[n] !== null) await assertRef(tx, tenantId, n, values[n], can);
  }
  // [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — kiểm MỘT trường ref (tách khỏi assertRefs để bộ kiểm nhập nhớ kết quả theo (trường, id))
  async function assertRef(tx: unknown, tenantId: string, n: string, id: unknown, can: (p: Permission) => boolean) {
    {
      const f = F[n]!;
      const t = registry.get(f.to!);
      if (!t) throw Errors.validation(`${f.label}: thực thể ${f.to} chưa khai — app chủ của ${f.to} phải nạp trước`, { field: n });
      if (!can(t.permissions.read)) throw Errors.forbidden(`Chưa có quyền xem ${t.label.toLowerCase()} — không gắn được vào ${f.label.toLowerCase()}`);
      const r = await onTable(t, tx, (tx) => any(tx).selectFrom(tableOf(t)).select(t.lifecycle === 'archive' ? ['id', 'archived_at'] : ['id'])
        .where('tenant_id', '=', tenantId).where('id', '=', String(id)).executeTakeFirst()) as { archived_at?: unknown } | undefined;
      if (!r) throw Errors.validation(`${f.label}: không có ${t.label.toLowerCase()} ${String(id)} — chọn lại trong danh sách`, { field: n });
      if (r.archived_at) throw Errors.validation(`${f.label}: ${t.label.toLowerCase()} ${String(id)} đã lưu trữ — khôi phục hoặc chọn bản ghi khác`, { field: n });
    }
  }

  const get = defineAction({
    id: `${input.key}.get`, title: `Xem ${input.label.toLowerCase()}`, permission: input.permissions.read, effect: 'read', idempotency: 'natural',
    input: z.object({ id: z.string() }), output, expose: { http: { method: 'GET', path: `${path}/:id` }, mcp: true, ai: 'read' },
    async handler(ctx, { id }) { return maskFor(toOut(await findById(ctx.data.tx, ctx.tenant.id, id)), ctx.can); },
  });
  // [2026-11-29 02:48 PM Johnny Chu - Chu Hoàng Anh] S005-F7-1 — <key>.activities (đọc) + <key>.note (ghi chú; chỉ thêm dòng hoạt động, không đổi dữ liệu thực thể ⇒ có cả ở lớp master)
  const Activity = z.object({ kind: z.string(), body: z.string(), data: z.record(z.string(), z.unknown()), actor: z.string(), actorName: z.string().nullable(), at: z.string() }); // DX-UI-DETAIL: actorName
  const activities = defineAction({
    id: `${input.key}.activities`, title: `Hoạt động của ${input.label.toLowerCase()}`, permission: input.permissions.read, effect: 'read', idempotency: 'natural',
    input: z.object({ id: z.string() }), output: z.object({ activities: z.array(Activity) }), expose: { http: { method: 'GET', path: `${path}/:id/activities` }, mcp: true, ai: 'read' },
    async handler(ctx, { id }) { await findById(ctx.data.tx, ctx.tenant.id, id); return { activities: await listActivities(ctx.data.tx, ctx.tenant.id, input.key, id) }; },
  });
  const note = defineAction({
    id: `${input.key}.note`, title: `Ghi chú ${input.label.toLowerCase()}`, permission: input.permissions.write ?? input.permissions.read, effect: 'write', idempotency: 'required',
    sideEffects: ['documents'], input: z.object({ id: z.string(), body: z.string().trim().min(1).max(2000) }), output: z.object({ ok: z.boolean() }),
    expose: { http: { method: 'POST', path: `${path}/:id/notes` }, mcp: true },
    async handler(ctx, { id, body }) { await findById(ctx.data.tx, ctx.tenant.id, id); await logActivity(ctx.data.tx, ctx.tenant.id, input.key, id, 'note', ctx.actor.id, { body }); await notifyMentions(ctx.data.tx, ctx.tenant.id, `${input.key}:${id}`, body, ctx.actor.id, `${input.label} ${id}`); return { ok: true }; }, // [2026-11-29 03:06 PM Johnny Chu - Chu Hoàng Anh] S005-F7-2 — @nhắc ⇒ thông báo
  });
  // [2026-12-05 12:24 PM Johnny Chu - Chu Hoàng Anh] LIST-EXPORT-NEN — exportStart: xuất nền danh sách thực thể (core/list-export.ts)
  const actions: EntityDef['actions'] = { list: listed.list, export: listed.export!, exportStart: listed.exportStart!, get, activities, note };
  let importer: EntityImporter | undefined; // [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — chỉ lớp có ghi sinh ra (config / record)

  if (WRITABLE.includes(input.class)) {
    const write = input.permissions.write!;
    const changed = (ctx: { events: { emit: (t: string, d: Record<string, unknown>, o: { subject: string }) => Promise<unknown> } }, id: string, op: string) =>
      ctx.events.emit(`${input.key}.changed`, { id, op }, { subject: `${input.key}:${id}` });
    const insert = async (tx: unknown, tenantId: string, actor: string, v: Record<string, unknown>) =>
      (await run(tx, (tx) => any(tx).insertInto(table).values({ tenant_id: tenantId, ...v, created_by: actor }).returning(COLS).executeTakeFirstOrThrow())) as Record<string, unknown>;

    actions.create = defineAction({
      id: `${input.key}.create`, title: `Thêm ${input.label.toLowerCase()}`, permission: write, effect: 'write', idempotency: 'required', sideEffects: ['documents'], dryRun: true,
      input: create, output, expose: { http: { method: 'POST', path }, mcp: true },
      async handler(ctx, v) {
        assertMayWrite(v, ctx.can);
        await assertUnique(ctx.data.tx, ctx.tenant.id, v);
        await assertRefs(ctx.data.tx, ctx.tenant.id, v, ctx.can);
        await runValidators(input.key, owner, v, { tenantId: ctx.tenant.id, op: 'create', tx: ctx.data.tx });
        const r = await insert(ctx.data.tx, ctx.tenant.id, ctx.actor.id, v);
        await changed(ctx, String(r.id), 'create');
        await logActivity(ctx.data.tx, ctx.tenant.id, input.key, String(r.id), 'create', ctx.actor.id);
        return maskFor(toOut(r), ctx.can);
      },
    });
    actions.update = defineAction({
      id: `${input.key}.update`, title: `Sửa ${input.label.toLowerCase()}`, permission: write, effect: 'write', idempotency: 'required', sideEffects: ['documents'], dryRun: true,
      input: patch, output, expose: { http: { method: 'PATCH', path: `${path}/:id` }, mcp: true },
      // [2026-11-29 01:30 AM Johnny Chu - Chu Hoàng Anh] S005-F1-2 — sửa: tham số tên `body` (trước là `input`, đè biến khai báo ⇒ câu báo in "undefined")
      async handler(ctx, body) {
        const { id: rawId, ...v } = body as Record<string, unknown>;
        const id = String(rawId);
        assertMayWrite(v, ctx.can);
        const cur = await findById(ctx.data.tx, ctx.tenant.id, id);
        if (archive && cur.archived_at) throw Errors.conflict(`${input.label} đã lưu trữ: khôi phục trước khi sửa`);
        await assertUnique(ctx.data.tx, ctx.tenant.id, v, id);
        await assertRefs(ctx.data.tx, ctx.tenant.id, v, ctx.can);
        await runValidators(input.key, owner, { ...toOut(cur), ...v }, { tenantId: ctx.tenant.id, op: 'update', tx: ctx.data.tx });
        const r = await run(ctx.data.tx, (tx) => any(tx).updateTable(table).set({ ...v, updated_at: sql`now()` }).where('tenant_id', '=', ctx.tenant.id).where('id', '=', id)
          .returning(COLS).executeTakeFirstOrThrow());
        await changed(ctx, id, 'update');
        const changedFields = diff(toOut(cur), toOut(r as Record<string, unknown>), names);
        for (const n of sensitiveNames) if (changedFields[n]) changedFields[n] = ['•••', '•••']; // nhật ký ai cũng đọc được: chỉ ghi "đã đổi", không ghi giá trị
        if (Object.keys(changedFields).length) await logActivity(ctx.data.tx, ctx.tenant.id, input.key, id, 'update', ctx.actor.id, { data: { changed: changedFields } });
        return maskFor(toOut(r as Record<string, unknown>), ctx.can);
      },
    });
    if (archive) {
      actions.archive = defineAction({
        id: `${input.key}.archive`, title: `Lưu trữ / khôi phục ${input.label.toLowerCase()}`, permission: write, effect: 'write', idempotency: 'natural', sideEffects: ['documents'],
        input: z.object({ id: z.string(), restore: z.boolean().default(false) }), output, expose: { http: { method: 'POST', path: `${path}/:id/archive` }, mcp: true },
        async handler(ctx, { id, restore }) {
          await findById(ctx.data.tx, ctx.tenant.id, id);
          const r = await run(ctx.data.tx, (tx) => any(tx).updateTable(table).set({ archived_at: restore ? null : sql`now()`, updated_at: sql`now()` })
            .where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).returning(COLS).executeTakeFirstOrThrow());
          await changed(ctx, id, restore ? 'restore' : 'archive');
          await logActivity(ctx.data.tx, ctx.tenant.id, input.key, id, restore ? 'restore' : 'archive', ctx.actor.id);
          return toOut(r as Record<string, unknown>);
        },
      });
    }
    // TP-06: nhập = cùng kiểm của "thêm" cho từng dòng; chạy thử mặc định; lỗi theo dòng + trường; có lỗi ⇒ không ghi dòng nào
    const ImportErr = z.object({ row: z.number(), field: z.string(), message: z.string() });
    // [2026-12-03 08:51 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập — nhận tệp CSV / XLSX (core/sheet-read.ts) ngoài mảng chuỗi; ghép cột tay (mapping: trường ⇒ tiêu đề trong tệp,
    //   "" = bỏ trường); trả cách đã ghép + tiêu đề không dùng + 20 dòng đầu đã đọc (xem trước) để màn hiện trước khi ghi. Lỗi đọc tệp ⇒ VALIDATION có lý do.
    const ImportCol = z.object({ field: z.string(), label: z.string(), header: z.string().nullable(), source: z.enum(['mapping', 'auto', 'none']), required: z.boolean() });
    // [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — MỘT bộ kiểm cho cả nhập chạy ngay (<entity>.import) và nhập nền (entity/import-jobs.ts):
    //   plan (ghép cột, thiếu cột ⇒ lỗi kèm tiêu đề của tệp), check (từng dòng: khuôn, trùng trong tệp, trùng trong CSDL, tham chiếu, validator), insert (theo lô).
    //   Trùng trong CSDL hỏi theo lô 1 000 dòng cho trường chữ (một câu / trường / lô thay vì một câu / dòng); tham chiếu nhớ theo (trường, id) trong một lần kiểm.
    const required = (n: string) => !F[n]!.optional && F[n]!.default === undefined;
    const batchUnique = names.filter((n) => F[n]!.unique && ['text', 'code', 'enum', 'ref'].includes(F[n]!.kind));
    const rowUnique = names.filter((n) => F[n]!.unique && !batchUnique.includes(n));
    importer = {
      plan(headerRow, mapping, can) {
        const headers = headerRow.map((h) => h.trim());
        // [2026-12-03 08:54 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập — bỏ dấu "*" (cột bắt buộc trong tệp mẫu) khi ghép, để tệp mẫu điền xong nhập lại ngay được
        const header = headers.map((h) => h.replace(/\s*\*$/, '').toLowerCase());
        const col: Record<string, number> = {};
        const how: Record<string, 'mapping' | 'auto'> = {};
        // [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — lỗi ghép cột trả kèm tiêu đề của tệp (details.headers) để màn dựng ô chọn mà không tự đọc tệp ở trình duyệt
        for (const n of Object.keys(mapping ?? {})) if (!names.includes(n)) throw Errors.validation(`Ghép cột: "${n}" không phải trường của ${input.label.toLowerCase()}`, { field: 'mapping', headers });
        for (const n of names) {
          const want = mapping?.[n];
          if (want !== undefined) {
            if (want.trim() === '') continue;
            const i = header.indexOf(want.trim().toLowerCase());
            if (i < 0) throw Errors.validation(`Ghép cột: tệp không có cột "${want}" (cho ${F[n]!.label})`, { field: 'mapping', headers });
            col[n] = i; how[n] = 'mapping';
            continue;
          }
          const i = header.findIndex((h) => [F[n]!.label, n, ...(F[n]!.aliases ?? [])].some((a) => a.toLowerCase() === h));
          if (i >= 0) { col[n] = i; how[n] = 'auto'; }
        }
        const used = new Set(Object.values(col));
        const columns = names.map((n) => ({ field: n, label: F[n]!.label, header: col[n] !== undefined ? headers[col[n]!]! : null, source: how[n] ?? 'none' as const, required: required(n) }));
        const unmatched = headers.filter((h, i) => h !== '' && !used.has(i));
        for (const n of sensitiveNames) if (col[n] !== undefined && !can(seeing(n)!)) throw Errors.forbidden(`Chưa có quyền nhập cột ${F[n]!.label.toLowerCase()} (trường nhạy cảm)`);
        const missing = names.filter((n) => col[n] === undefined && required(n));
        if (missing.length) throw Errors.validation(`Tệp thiếu cột: ${missing.map((n) => F[n]!.label).join(', ')} — đổi tiêu đề cột trong tệp hoặc ghép cột tay`, { field: 'mapping', missing, headers });
        return { col, columns, unmatched };
      },
      neededPermissions(plan) {
        const out = new Set<Permission>([write]);
        for (const n of Object.keys(plan.col)) {
          if (seeing(n)) out.add(seeing(n)!);
          const t = F[n]!.kind === 'ref' ? registry.get(F[n]!.to!) : undefined;
          if (t) out.add(t.permissions.read);
        }
        return [...out];
      },
      async check(tx, tenantId, rows, plan, can, onChunk) {
        const errors: ImportError[] = [];
        const good: Record<string, unknown>[] = [];
        const seen: Record<string, Set<unknown>> = {};
        const refSeen = new Map<string, Error | null>();
        let dataRows = 0;
        for (let start = 1; start < rows.length; start += IMPORT_CHUNK) {
          const end = Math.min(rows.length, start + IMPORT_CHUNK);
          const from = errors.length;
          const parsed: { r: number; v: Record<string, unknown> }[] = [];
          for (let r = start; r < end; r++) {
            const raw = Object.fromEntries(Object.entries(plan.col).map(([n, i]) => [n, rows[r]![i] ?? '']));
            // [2026-12-03 08:52 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập — dòng trống giữa tệp (Excel hay có) bỏ qua, không báo lỗi
            if (Object.values(raw).every((v) => String(v).trim() === '')) continue;
            dataRows += 1;
            const p = createFromText.safeParse(raw);
            if (!p.success) { for (const e of p.error.issues) errors.push({ row: r + 1, field: String(e.path[0] ?? ''), message: e.message }); continue; }
            const dup = names.find((n) => F[n]!.unique && (seen[n] ??= new Set()).has(p.data[n]));
            if (dup) { errors.push({ row: r + 1, field: dup, message: `${F[dup]!.label} ${String(p.data[dup])} lặp trong tệp` }); continue; }
            for (const n of names) if (F[n]!.unique) seen[n]!.add(p.data[n]);
            parsed.push({ r, v: p.data });
          }
          // trùng trong CSDL (TP-22): cùng câu báo với assertUnique; trường chữ hỏi một lần cho cả lô
          const taken: Record<string, Set<string>> = {};
          for (const n of batchUnique) {
            taken[n] = new Set();
            const vals = [...new Set(parsed.map((x) => x.v[n]).filter((v) => v !== undefined && v !== null).map(String))];
            if (!vals.length) continue;
            // [2026-12-04 10:20 AM Johnny Chu - Chu Hoàng Anh] DX-P1 — nhập theo lô (S005-F8-3, gộp từ main) cũng đi onTable: bảng module ⇒ vai mod_<khoá>_rw
            const got = await run(tx, (tx) => any(tx).selectFrom(table).select(n).where('tenant_id', '=', tenantId).where(n, 'in', vals).execute());
            for (const g of got as Record<string, unknown>[]) taken[n]!.add(String(g[n]));
          }
          for (const { r, v } of parsed) {
            try {
              for (const n of batchUnique) if (v[n] !== undefined && v[n] !== null && taken[n]!.has(String(v[n]))) throw Errors.conflict(`${F[n]!.label} ${String(v[n])} đã có — chọn giá trị khác`, { field: n });
              if (rowUnique.length) await assertUnique(tx, tenantId, Object.fromEntries(rowUnique.map((n) => [n, v[n]])));
              for (const n of refNames) {
                if (v[n] === undefined || v[n] === null) continue;
                const k = `${n}\u0000${String(v[n])}`;
                if (!refSeen.has(k)) refSeen.set(k, await assertRef(tx, tenantId, n, v[n], can).then(() => null, (e: Error) => e));
                const bad = refSeen.get(k);
                if (bad) throw bad;
              }
              await runValidators(input.key, owner, v, { tenantId, op: 'import', tx });
              good.push(v);
            } catch (e) {
              errors.push({ row: r + 1, field: String((e as { details?: { field?: string } }).details?.field ?? ''), message: (e as Error).message });
            }
          }
          // lỗi khuôn / trùng trong tệp ghi trước lỗi CSDL của cùng lô ⇒ sắp lại theo dòng (như kiểm từng dòng trước đây; sort ổn định giữ thứ tự trong một dòng)
          errors.push(...errors.splice(from).sort((a, b) => a.row - b.row));
          if (onChunk) await onChunk(end - 1);
        }
        return { good, errors, total: dataRows };
      },
      async insert(tx, tenantId, actor, good, onBatch) {
        // tham số một câu ≤ 65 535: lô nhỏ lại khi thực thể nhiều trường
        for (let i = 0, per = names.length <= 20 ? 1000 : names.length <= 60 ? 300 : 150; i < good.length; i += per) { // [2026-12-19 03:40 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01-R — gộp khai báo lô vào vòng lặp (giữ độ dài hàm, R-STD-LCQ-2)
          const part = good.slice(i, i + per);
          const ids = await run(tx, (tx) => any(tx).insertInto(table).values(part.map((v) => ({ tenant_id: tenantId, ...v, created_by: actor }))).returning('id').execute()) as { id: unknown }[]; // DX-P1: bảng module ⇒ vai module
          await any(tx).insertInto('entity_activities').values(ids.map((x) => ({ tenant_id: tenantId, entity_type: input.key, entity_id: String(x.id), kind: 'create', body: '', data: JSON.stringify({ source: 'import' }), actor }))).execute();
          if (onBatch) await onBatch(i + part.length);
        }
        // [2026-12-19 03:21 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01-R (ADR-0020) — ghi ≥ 1 000 dòng ⇒ làm mới thống kê bảng trong cùng giao dịch (SAVEPOINT; không bao giờ làm hỏng lần nhập).
        //   Cả nhập ngay và nhập nền đều đi qua đây; ANALYZE trong giao dịch vẫn đếm các dòng vừa ghi, nên danh sách sau khi nhập không còn đọc + sắp cả đơn vị.
        await refreshTableStats(tx as Db, table, good.length, { inTransaction: true });
      },
    };
    const imp = importer;
    actions.import = defineAction({
      id: `${input.key}.import`, title: `Nhập ${input.label.toLowerCase()}`, permission: write, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
      input: z.object({
        rows: z.array(z.array(z.string())).min(2).max(SHEET_MAX_ROWS).optional(),
        file: z.object({ format: z.enum(['csv', 'xlsx']), content: z.string().min(1).max(Math.ceil(SHEET_MAX_BYTES * 4 / 3) + 4) }).optional(),
        mapping: z.record(z.string(), z.string().max(200)).optional(),
        dryRun: z.boolean().default(true),
      }),
      output: z.object({ ok: z.number(), errors: z.array(ImportErr), written: z.boolean(), columns: z.array(ImportCol), unmatched: z.array(z.string()), preview: z.array(z.record(z.string(), z.unknown())) }),
      expose: { http: { method: 'POST', path: `${path}/import` } },
      async handler(ctx, { rows: given, file, mapping, dryRun }) {
        // [2026-12-03 09:23 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập — kiểm "rows HOẶC file" trong handler: .refine() trên input làm actions.ts (.omit khi gắn HTTP) ném lỗi ⇒ mọi app gắn thực thể qua HTTP hỏng
        if ((given === undefined) === (file === undefined)) throw Errors.validation('Gửi rows HOẶC file (một trong hai)', { field: 'file' });
        let rows: string[][];
        // [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — đọc tới trần nhập nền để báo đúng: quá 5 000 dòng (hoặc quá 8 MB) mà còn dưới trần nền ⇒
        //   lỗi có details.background = true + tên action nhập nền; quá cả trần nền ⇒ lỗi "tách tệp". Đường chạy ngay vẫn chỉ ghi ≤ 5 000 dòng.
        try { rows = given ?? readSheet(file!, { maxRows: SHEET_BG_MAX_ROWS }); }
        catch (e) { if (e instanceof SheetReadError) throw sheetError(e, `${input.key}.import-start`, { tooLargeForSync: true }); throw e; }
        if (rows.length > SHEET_MAX_ROWS) {
          throw Errors.validation(`Tệp có ${rows.length - 1} dòng, quá ${SHEET_MAX_ROWS - 1} dòng chạy ngay — nhập ở nền (${input.key}.import-start)`,
            { field: 'file', reason: 'too_many_rows', rows: rows.length - 1, background: true, action: `${input.key}.import-start` });
        }
        if (rows.length < 2) throw Errors.validation('Tệp không có dòng dữ liệu nào dưới dòng tiêu đề', { field: 'file' });
        const { col, columns, unmatched } = imp.plan(rows[0]!, mapping, ctx.can);
        const { good, errors } = await imp.check(ctx.data.tx, ctx.tenant.id, rows, { col, columns, unmatched }, ctx.can);
        const preview = JSON.parse(JSON.stringify(good.slice(0, 20))) as Record<string, unknown>[];
        if (dryRun || errors.length) return { ok: good.length, errors, written: false, columns, unmatched, preview };
        await imp.insert(ctx.data.tx, ctx.tenant.id, ctx.actor.id, good);
        await ctx.events.emit(`${input.key}.imported`, { count: good.length }, { subject: `${input.key}:*` });
        // [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — Q-N-1: ghi xong ⇒ nhớ cách ghép cột của người này cho thực thể này
        //   trong SAVEPOINT (ctx.data.item): nhớ không được (người không có dòng users…) thì bỏ qua, không làm hỏng lần nhập đã ghi
        if (ctx.actor.kind === 'user') await ctx.data.item(() => rememberImportMapping(ctx.userMeta, input.key, mapping));
        return { ok: good.length, errors, written: true, columns, unmatched, preview };
      },
    });
    // [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — <entity>.import-start: tệp tới 200 000 dòng · 50 MB chạy thử + ghi ở nền (entity/import-jobs.ts).
    //   Kiểm ngay trong lời gọi: đọc được tệp, ghép cột, đủ cột bắt buộc, quyền cột nhạy cảm (lỗi trả về liền, kèm tiêu đề của tệp); kiểm từng dòng ở nền.
    //   Không mở cho trợ lý / MCP (tệp của người dùng, ghi hàng loạt).
    actions.importStart = defineAction({
      id: `${input.key}.import-start`, title: `Nhập ${input.label.toLowerCase()} ở nền`, permission: write, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
      input: z.object({
        file: z.object({ format: z.enum(['csv', 'xlsx']), content: z.string().min(1).max(Math.ceil(SHEET_BG_MAX_BYTES * 4 / 3) + 4) }),
        fileName: z.string().trim().min(1).max(200).optional(),
        mapping: z.record(z.string(), z.string().max(200)).optional(),
        autoWrite: z.boolean().default(true),
      }),
      output: ImportJobSchema,
      expose: { http: { method: 'POST', path: `${path}/import-jobs`, bodyLimit: Math.ceil(SHEET_BG_MAX_BYTES * 4 / 3) + 64 * 1024 }, mcp: false, ai: 'deny' },
      handler: (ctx, i) => startImportJob(ctx, { key: input.key, label: input.label, importer: imp }, i),
    });
    // [2026-12-03 08:52 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập — tệp mẫu .xlsx: dòng tiêu đề = nhãn các trường người gọi được nhập (trường nhạy cảm chỉ khi có quyền xem)
    actions.importTemplate = defineAction({
      id: `${input.key}.import-template`, title: `Tệp mẫu nhập ${input.label.toLowerCase()}`, permission: write, effect: 'read', idempotency: 'natural',
      input: z.object({}),
      output: z.object({ filename: z.string(), contentType: z.string(), content: z.string(), encoding: z.literal('base64'), columns: z.array(z.object({ field: z.string(), label: z.string(), required: z.boolean() })) }),
      expose: { http: { method: 'GET', path: `${path}/import-template` }, mcp: false, ai: 'deny' },
      async handler(ctx) {
        const cols = names.filter((n) => !seeing(n) || ctx.can(seeing(n)!)).map((n) => ({ field: n, label: F[n]!.label, required: !F[n]!.optional && F[n]!.default === undefined }));
        const book = xlsxWorkbook({ sheet: input.label, columns: cols.map((c) => ({ label: c.required ? `${c.label} *` : c.label, kind: 'text' as const })), rows: [] });
        return { filename: `${input.key.split('.').join('-')}-mau-nhap.xlsx`, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', content: book.toString('base64'), encoding: 'base64' as const, columns: cols };
      },
    });
  }

  const def: EntityDef = { ...input, schemas: { create, patch, output }, listDef: listed.def, actions, ...(importer ? { importer } : {}) };
  registry.set(input.key, def);
  return def;
}

/**
 * Mọi thực thể đã khai (thứ tự khai).
 * @bizcity-role DAT
 */
export const listEntities = (): EntityDef[] => [...registry.values()];
/**
 * Return the registered `EntityDef` for a key, or undefined.
 * @bizcity-role DAT
 */
export const getEntity = (key: string): EntityDef | undefined => registry.get(key);
/**
 * Chỉ cho test: xoá registry.
 * @bizcity-role TST
 */
export const resetEntities = (): void => { registry.clear(); extensions.clear(); validators.clear(); };

// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// [2026-11-29 01:30 AM Johnny Chu - Chu Hoàng Anh] S005-F1-2 — mở rộng thực thể của người khác (PHASE-005 · 30, ADR-0002 Domain Extensions):
//   extendEntity / registerField / registerRelation / registerValidator. App B KHÔNG đổi được trường của chủ (SC-ENT-3); khoá có tiền tố app
//   (`cake.trade_name`); tiền / số lượng không đặt ở meta (SC-ENT-5). Validator của app chỉ chạy cho ghi của app đó: ghi sinh ra của chủ
//   chỉ chạy validator của chủ. Lưu / đọc GIÁ TRỊ trường mở rộng (`meta` = entity_meta, `extension` = bảng 1-1 của app) là S005-F1-3.
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Storage of an extension field: `meta` (shared scoped values table) or `extension` (the extending app's own 1-1 table).
 * @bizcity-role CTR DAT
 */
export type ExtStorage = 'meta' | 'extension';
/**
 * Field another app adds to an entity: a `FieldDef` plus its storage, `meta` (scoped key-value table) or `extension` (the app's 1-1 table).
 * @bizcity-role CTR DAT
 */
export interface ExtField extends FieldDef { storage: ExtStorage }
/**
 * Relation an app adds to an entity: target `<module>.<entity>`, cardinality `one` or `many`, the linking column and an optional label.
 * @bizcity-role CTR DAT
 */
export interface Relation { to: string; kind: 'one' | 'many'; via: string; label?: string }
/**
 * Context passed to an entity validator: tenant id, operation (`create`, `update` or `import`) and the transaction.
 * @bizcity-role CTR GRD
 */
export interface ValidatorCtx { tenantId: string; op: 'create' | 'update' | 'import'; tx: unknown }
/**
 * Trả câu lỗi (hoặc { field, message }) khi không đạt; không trả gì khi đạt.
 * @bizcity-role CTR GRD
 */
export type ValidatorFn = (values: Record<string, unknown>, ctx: ValidatorCtx) => void | string | { field?: string; message: string } | Promise<void | string | { field?: string; message: string }>;
/**
 * Registered entity validator: owning app, `<app>.`-prefixed id, operations it runs on and its `check` function.
 * @bizcity-role CTR GRD
 */
export interface ValidatorDef { app: string; id: string; on?: readonly ValidatorCtx['op'][]; check: ValidatorFn }
/**
 * One app's extension of an entity: the app id, added fields, relations and optional 1-1 table for `extension` storage.
 * @bizcity-role CTR DAT
 */
export interface Extension { app: string; fields: Record<string, ExtField>; relations: Record<string, Relation>; /** bảng 1-1 của app cho storage 'extension' (S005-F1-3) */ table?: string }

const extensions = new Map<string, Map<string, Extension>>(); // entity key → app → phần mở rộng
const validators = new Map<string, ValidatorDef[]>();
const APP_RE = /^[a-z][a-z0-9-]{0,30}$/;
const NO_META_KINDS: readonly FieldKind[] = ['money'];

function mustEntity(key: string, who: string): EntityDef {
  const e = registry.get(key);
  if (!e) throw new Error(`${who}: thực thể ${key} chưa khai — module chủ phải nạp trước (defineEntity)`);
  return e;
}
function extOf(key: string, app: string): Extension {
  const byApp = extensions.get(key) ?? new Map<string, Extension>();
  extensions.set(key, byApp);
  let x = byApp.get(app);
  if (!x) { x = { app, fields: {}, relations: {} }; byApp.set(app, x); }
  return x;
}
/** Tên mở rộng phải là `<app>.<cột>`; trả phần cột. */
function extName(key: string, app: string, name: string, who: string): string {
  const [pre, col, ...rest] = name.split('.');
  if (pre !== app || !col || rest.length || !COL_RE.test(col)) throw new Error(`${who} ${key}: SC-ENT-3 — tên "${name}" phải dạng ${app}.<cột>`);
  return col;
}

/**
 * Thêm trường / quan hệ / validator của app `app` vào thực thể `key` của chủ khác. Gói ba thao tác dưới đây.
 * @bizcity-role DAT
 */
export function extendEntity(key: string, x: { app: string; table?: string; fields?: Record<string, ExtField>; relations?: Record<string, Relation>; validators?: Omit<ValidatorDef, 'app'>[] }): Extension {
  const e = mustEntity(key, 'extendEntity');
  const owner = key.split('.')[0]!;
  if (!APP_RE.test(x.app)) throw new Error(`extendEntity ${key}: app "${x.app}" không hợp lệ`);
  if (x.app === owner) throw new Error(`extendEntity ${key}: ${owner} là chủ — khai trường trong defineEntity, không mở rộng chính mình`);
  for (const n of [...Object.keys(x.fields ?? {}), ...Object.keys(x.relations ?? {})]) extName(key, x.app, n, 'extendEntity');
  if (x.table !== undefined) {
    if (!COL_RE.test(x.table)) throw new Error(`extendEntity ${key}: bảng "${x.table}" không phải định danh SQL`);
    extOf(key, x.app).table = x.table;
  }
  for (const [n, f] of Object.entries(x.fields ?? {})) registerField(key, n, f);
  for (const [n, r] of Object.entries(x.relations ?? {})) registerRelation(key, n, r);
  for (const v of x.validators ?? []) registerValidator(key, { ...v, app: x.app });
  void e;
  return extOf(key, x.app);
}

/**
 * Add an app's extension field to entity `key`; throws if it is a ref, belongs to the owner, collides with an owner field, lacks a table for `extension`, or puts money in `meta`.
 * @bizcity-role DAT GRD
 */
export function registerField(key: string, name: string, f: ExtField): void {
  // [2026-11-30 07:00 PM Johnny Chu - Chu Hoàng Anh] S005-F1-2 — ref chỉ cho trường của chủ ở bản này (phần mở rộng tham chiếu: dùng registerRelation)
  if (f.kind === 'ref') throw new Error(`registerField ${key}.${name}: kind 'ref' chưa hỗ trợ ở phần mở rộng — khai quan hệ bằng registerRelation`);
  const e = mustEntity(key, 'registerField');
  const app = name.split('.')[0]!;
  if (app === key.split('.')[0]) throw new Error(`registerField ${key}: chủ khai trường trong defineEntity`);
  extName(key, app, name, 'registerField');
  if (name in e.fields) throw new Error(`registerField ${key}: SC-ENT-3 — "${name}" trùng trường của chủ`);
  if (f.storage !== 'meta' && f.storage !== 'extension') throw new Error(`registerField ${key}.${name}: storage phải là 'meta' hoặc 'extension'`);
  if (f.storage === 'extension' && !extOf(key, app).table) throw new Error(`registerField ${key}.${name}: storage 'extension' cần bảng của app — khai extendEntity(${key}, { app: '${app}', table })`);
  if (f.storage === 'meta' && NO_META_KINDS.includes(f.kind)) throw new Error(`registerField ${key}.${name}: SC-ENT-5 — kiểu ${f.kind} không đặt ở meta; dùng storage 'extension' (bảng 1-1 của app)`);
  if (f.kind === 'enum' && !f.values?.length) throw new Error(`registerField ${key}.${name}: enum cần values`);
  // [2026-11-29 07:59 PM Johnny Chu - Chu Hoàng Anh] S005-F4-2 — che trường sensitive của phần mở rộng (TP-17)
  if (typeof f.sensitive === 'string' && !isKnownPermission(f.sensitive)) throw new Error(`registerField ${key}.${name}: quyền sensitive "${f.sensitive}" chưa đăng ký`);
  const x = extOf(key, app);
  if (name in x.fields) throw new Error(`registerField ${key}: "${name}" đã khai`);
  x.fields[name] = f;
}

/**
 * Add an app's named relation to entity `key`; throws on a bad target key, invalid kind or a duplicate name.
 * @bizcity-role DAT
 */
export function registerRelation(key: string, name: string, r: Relation): void {
  mustEntity(key, 'registerRelation');
  const app = name.split('.')[0]!;
  extName(key, app, name, 'registerRelation');
  if (!KEY_RE.test(r.to)) throw new Error(`registerRelation ${key}.${name}: to "${r.to}" phải dạng <module>.<thực-thể>`);
  if (r.kind !== 'one' && r.kind !== 'many') throw new Error(`registerRelation ${key}.${name}: kind 'one' | 'many'`);
  const x = extOf(key, app);
  if (name in x.relations) throw new Error(`registerRelation ${key}: "${name}" đã khai`);
  x.relations[name] = r;
}

/**
 * Register an app validator on entity `key`; throws if the id is not prefixed with `<app>.` or is already registered.
 * @bizcity-role GRD DAT
 */
export function registerValidator(key: string, v: ValidatorDef): void {
  mustEntity(key, 'registerValidator');
  if (!APP_RE.test(v.app) || !v.id.startsWith(`${v.app}.`)) throw new Error(`registerValidator ${key}: id "${v.id}" phải bắt đầu "${v.app}."`);
  const list = validators.get(key) ?? [];
  if (list.some((x) => x.id === v.id)) throw new Error(`registerValidator ${key}: "${v.id}" đã khai`);
  validators.set(key, [...list, v]);
}

/**
 * Chạy validator của app `app` cho thực thể `key` ở thao tác `ctx.op`; không đạt ⇒ VALIDATION_ERROR có `field`.
 * @bizcity-role GRD
 */
export async function runValidators(key: string, app: string, values: Record<string, unknown>, ctx: ValidatorCtx): Promise<void> {
  for (const v of validators.get(key) ?? []) {
    if (v.app !== app || (v.on && !v.on.includes(ctx.op))) continue;
    const r = await v.check(values, ctx);
    if (!r) continue;
    const { field, message } = typeof r === 'string' ? { field: undefined, message: r } : r;
    throw Errors.validation(message, { field: field ?? '', validator: v.id });
  }
}

/**
 * Return every app `Extension` registered on the entity `key` (empty if none).
 * @bizcity-role DAT
 */
export const entityExtensions = (key: string): Extension[] => [...(extensions.get(key)?.values() ?? [])];

// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// [2026-11-29 10:14 AM Johnny Chu - Chu Hoàng Anh] S005-F1-3 — lưu / đọc GIÁ TRỊ trường mở rộng của một app trên một bản ghi:
//   storage 'meta'      ⇒ entity_field_values (lõi 0008), có phạm vi tenant / org / branch (trường phụ thuộc tổ chức, PHASE-005 · 70 §3);
//   storage 'extension' ⇒ bảng 1-1 của app (tenant_id, entity_id, <cột>…, updated_at), chỉ phạm vi tenant.
//   Ghi: kiểm kiểu theo khai báo trường, bản ghi chủ phải tồn tại, validator CỦA APP ĐÓ chạy (op 'update'), không đụng trường của chủ.
//   Đọc theo phạm vi: chi nhánh > nút tổ chức > tenant (hẹp thắng, như getSetting); trả kèm nguồn của từng giá trị.
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Scope an extension `meta` value is written at: the whole tenant, or a specific org unit or branch id.
 * @bizcity-role CTR DAT
 */
export type ValueScope = { type: 'tenant' } | { type: 'org' | 'branch'; id: string };
/**
 * Resolved extension field value and where it came from: tenant, org, branch or extension table (null when unset).
 * @bizcity-role CTR DAT
 */
export interface ValueRead { value: unknown; source: 'tenant' | 'org' | 'branch' | 'extension' | null }

function extFor(key: string, app: string, who: string): { e: EntityDef; x: Extension } {
  const e = mustEntity(key, who);
  const x = extensions.get(key)?.get(app);
  if (!x || !Object.keys(x.fields).length) throw Errors.validation(`${app} chưa mở rộng ${key} — khai extendEntity trước`);
  return { e, x };
}
async function assertRecord(tx: unknown, tenantId: string, e: EntityDef, entityId: string): Promise<void> {
  const r = await onTable(e, tx, (tx) => any(tx).selectFrom(tableOf(e)).select('id').where('tenant_id', '=', tenantId).where('id', '=', entityId).executeTakeFirst()); // DX-P1
  if (!r) throw Errors.notFound(`${e.label.toLowerCase()} ${entityId}`);
}

/**
 * Read / write an app's extension field values on one record: `get` resolves branch > org > tenant scoped values; `set` type-checks, requires the record and runs the app's validators.
 * @bizcity-role DAT GRD
 */
export const entityValues = {
  /** Giá trị mọi trường mở rộng của `app` trên bản ghi; `at` = { orgId?, branchId? } để giải trường phụ thuộc tổ chức. */
  async get(tx: unknown, tenantId: string, key: string, app: string, entityId: string, at: { orgId?: string; branchId?: string } = {}): Promise<Record<string, ValueRead>> {
    const { e, x } = extFor(key, app, 'entityValues.get');
    await assertRecord(tx, tenantId, e, entityId); // bản ghi không có / của đơn vị khác ⇒ NOT_FOUND, không trả giá trị rỗng
    const out: Record<string, ValueRead> = Object.fromEntries(Object.keys(x.fields).map((n) => [n, { value: x.fields[n]!.default ?? null, source: null }]));
    const metaFields = Object.keys(x.fields).filter((n) => x.fields[n]!.storage === 'meta');
    if (metaFields.length) {
      const rows = await any(tx).selectFrom('entity_field_values').select(['field', 'scope_type', 'scope_id', 'value'])
        .where('tenant_id', '=', tenantId).where('entity_type', '=', key).where('entity_id', '=', entityId).where('field', 'in', metaFields).execute();
      const rank = (r: { scope_type: string; scope_id: string }) =>
        (r.scope_type === 'branch' && r.scope_id === at.branchId ? 3 : r.scope_type === 'org' && r.scope_id === at.orgId ? 2 : r.scope_type === 'tenant' ? 1 : 0);
      for (const n of metaFields) {
        const best = rows.filter((r) => r.field === n && rank(r) > 0).sort((a, b) => rank(b) - rank(a))[0];
        if (best) out[n] = { value: best.value, source: best.scope_type as ValueRead['source'] };
      }
    }
    const extFields = Object.keys(x.fields).filter((n) => x.fields[n]!.storage === 'extension');
    if (extFields.length) {
      const cols = extFields.map((n) => n.split('.')[1]!);
      const r = await any(tx).selectFrom(x.table!).select(cols).where('tenant_id', '=', tenantId).where('entity_id', '=', entityId).executeTakeFirst() as Record<string, unknown> | undefined;
      if (r) for (const n of extFields) out[n] = { value: ['number', 'money'].includes(x.fields[n]!.kind) && r[n.split('.')[1]!] != null ? decimalFromDb(r[n.split('.')[1]!]) : r[n.split('.')[1]!], source: 'extension' };
    }
    return out;
  },

  /** Ghi một phần giá trị mở rộng của `app`. `null` ở trường meta = xoá giá trị ở phạm vi đó (rơi về phạm vi rộng hơn). */
  async set(tx: unknown, tenantId: string, key: string, app: string, entityId: string, values: Record<string, unknown>, actor: string, scope: ValueScope = { type: 'tenant' }): Promise<void> {
    const { e, x } = extFor(key, app, 'entityValues.set');
    const unknownField = Object.keys(values).find((n) => !(n in x.fields));
    if (unknownField) throw Errors.validation(`${unknownField} không phải trường mở rộng của ${app} trên ${key}`, { field: unknownField });
    if (scope.type !== 'tenant' && Object.keys(values).some((n) => x.fields[n]!.storage === 'extension')) {
      throw Errors.validation(`Trường lưu ở bảng của ${app} chỉ có phạm vi tenant — trường theo chi nhánh / tổ chức dùng storage 'meta'`);
    }
    const clean: Record<string, unknown> = {};
    for (const [n, v] of Object.entries(values)) {
      if (v === null) { clean[n] = null; continue; }
      const p = zodOf({ ...x.fields[n]!, default: undefined, optional: false }, true).safeParse(v);
      if (!p.success) throw Errors.validation(`${x.fields[n]!.label}: ${p.error.issues[0]?.message ?? 'không hợp lệ'}`, { field: n });
      clean[n] = p.data;
    }
    await assertRecord(tx, tenantId, e, entityId);
    const cur = await entityValues.get(tx, tenantId, key, app, entityId);
    await runValidators(key, app, { ...Object.fromEntries(Object.entries(cur).map(([n, r]) => [n, r.value])), ...clean }, { tenantId, op: 'update', tx });
    const scopeId = scope.type === 'tenant' ? '' : scope.id;
    for (const [n, v] of Object.entries(clean).filter(([n]) => x.fields[n]!.storage === 'meta')) {
      const where = (q: any) => q.where('tenant_id', '=', tenantId).where('entity_type', '=', key).where('entity_id', '=', entityId).where('field', '=', n)
        .where('scope_type', '=', scope.type).where('scope_id', '=', scopeId);
      if (v === null) { await where(any(tx).deleteFrom('entity_field_values')).execute(); continue; }
      await any(tx).insertInto('entity_field_values')
        .values({ tenant_id: tenantId, entity_type: key, entity_id: entityId, field: n, scope_type: scope.type, scope_id: scopeId, value: JSON.stringify(v), updated_by: actor })
        .onConflict((oc: any) => oc.columns(['tenant_id', 'entity_type', 'entity_id', 'field', 'scope_type', 'scope_id']).doUpdateSet({ value: JSON.stringify(v), updated_by: actor, updated_at: sql`now()` }))
        .execute();
    }
    const ext = Object.entries(clean).filter(([n]) => x.fields[n]!.storage === 'extension');
    if (ext.length) {
      const row = Object.fromEntries(ext.map(([n, v]) => [n.split('.')[1]!, v]));
      await any(tx).insertInto(x.table!).values({ tenant_id: tenantId, entity_id: entityId, ...row })
        .onConflict((oc: any) => oc.columns(['tenant_id', 'entity_id']).doUpdateSet({ ...row, updated_at: sql`now()` })).execute();
    }
  },
};

/**
 * Hai action đọc / ghi phần mở rộng của `app` trên thực thể `key` (vd Cake: `cake.item-ext.get` / `.set`, GET / PUT /api/v1/cake/item/:id/ext).
 * Quyền do app khai; ghi đi qua defineAction (idempotency, quyền, audit) + sự kiện `<app>.<thực-thể>-ext.changed`.
 * @bizcity-role DAT RNT
 */
export function extensionActions(key: string, app: string, permissions: { read: Permission; write: Permission }): { get: AnyActionDef; set: AnyActionDef } {
  extFor(key, app, 'extensionActions');
  const ent = key.split('.')[1]!;
  const base = `${app}.${ent}-ext`;
  const path = `/api/v1/${app}/${ent}/:id/ext`;
  const Scope = z.object({ orgId: z.string().optional(), branchId: z.string().optional() });
  // [2026-11-29 07:59 PM Johnny Chu - Chu Hoàng Anh] S005-F4-2 — che trường sensitive của phần mở rộng (TP-17)
  /** Trường nhạy cảm của phần mở rộng (đọc lúc gọi: trường có thể đăng ký sau) ⇒ quyền xem. */
  const sensitiveOf = (): [string, Permission][] => Object.entries(extFor(key, app, 'extensionActions').x.fields)
    .filter(([, f]) => f.sensitive).map(([n, f]) => [n, f.sensitive === true ? permissions.write : f.sensitive as Permission]);
  const get = defineAction({
    id: `${base}.get`, title: `Xem phần ${app} của ${key}`, permission: permissions.read, effect: 'read', idempotency: 'natural',
    input: z.object({ id: z.string() }).merge(Scope), output: z.object({ values: z.record(z.string(), z.object({ value: z.unknown(), source: z.string().nullable() })) }),
    expose: { http: { method: 'GET', path }, mcp: true, ai: 'read' },
    // [2026-11-29 07:59 PM Johnny Chu - Chu Hoàng Anh] S005-F4-2 — che trường sensitive của phần mở rộng (TP-17) — sensitive: true ⇒ quyền ghi phần mở rộng (permissions.write của extensionActions)
    async handler(ctx, { id, ...at }) {
      const values = await entityValues.get(ctx.data.tx, ctx.tenant.id, key, app, id, at);
      for (const [n, p] of sensitiveOf()) if (values[n] && !ctx.can(p)) values[n] = { ...values[n]!, value: maskValue(values[n]!.value) };
      return { values };
    },
  });
  const set = defineAction({
    id: `${base}.set`, title: `Sửa phần ${app} của ${key}`, permission: permissions.write, effect: 'write', idempotency: 'required', sideEffects: ['documents'], dryRun: true,
    input: z.object({ id: z.string(), values: z.record(z.string(), z.unknown()), scope: z.object({ type: z.enum(['tenant', 'org', 'branch']), id: z.string().optional() }).default({ type: 'tenant' }) }),
    output: z.object({ ok: z.boolean() }), expose: { http: { method: 'PUT', path }, mcp: true },
    async handler(ctx, { id, values, scope }) {
      if (scope.type !== 'tenant' && !scope.id) throw Errors.validation('Phạm vi org / branch cần id', { field: 'scope.id' });
      // [2026-11-29 07:59 PM Johnny Chu - Chu Hoàng Anh] S005-F4-2 — che trường sensitive của phần mở rộng (TP-17)
      for (const [n, p] of sensitiveOf()) if (values[n] !== undefined && !ctx.can(p)) throw Errors.forbidden(`Chưa có quyền ghi ${extFor(key, app, 'extensionActions').x.fields[n]!.label.toLowerCase()} (trường nhạy cảm)`);
      const s: ValueScope = scope.type === 'tenant' ? { type: 'tenant' } : { type: scope.type, id: scope.id! };
      await entityValues.set(ctx.data.tx, ctx.tenant.id, key, app, id, values, ctx.actor.id, s);
      await ctx.events.emit(`${base}.changed`, { id, fields: Object.keys(values), scope: s.type }, { subject: `${key}:${id}` });
      return { ok: true };
    },
  });
  return { get, set };
}

/**
 * Metadata một thực thể cho web-shell / MCP / agent (không có SQL, không có bảng). `app` ⇒ chỉ phần mở rộng của app đó.
 * @bizcity-role CTR DAT
 */
export function entityMeta(def: EntityDef, app?: string) {
  const fieldMeta = (name: string, f: FieldDef) => ({
    name, kind: f.kind, label: f.label, required: !f.optional && f.default === undefined, ...(f.values ? { values: f.values } : {}),
    ...(f.unique ? { unique: true } : {}), ...(f.sensitive ? { sensitive: true } : {}), search: !!f.search, list: f.list !== false, ...(f.max !== undefined ? { max: f.max } : {}),
  });
  const exts = entityExtensions(def.key).filter((x) => app === undefined || x.app === app);
  return {
    key: def.key, label: def.label, class: def.class, lifecycle: def.lifecycle ?? null,
    fields: Object.entries(def.fields).map(([name, f]) => fieldMeta(name, f)),
    extensions: exts.map((x) => ({
      app: x.app,
      fields: Object.entries(x.fields).map(([name, f]) => ({ ...fieldMeta(name, f), storage: f.storage })),
      relations: Object.entries(x.relations).map(([name, r]) => ({ name, ...r })),
    })),
    actions: Object.fromEntries(Object.entries(def.actions).map(([verb, a]) => [verb, a!.id])),
    permissions: def.permissions,
  };
}

/**
 * `core.meta.entities` — GET /api/v1/meta/entities: thực thể người gọi được đọc (lọc theo quyền read).
 * @bizcity-role CTR DAT
 */
export const entitiesMetaAction = defineAction({
  id: 'core.meta.entities', title: 'Danh mục thực thể', permission: 'public', effect: 'read', idempotency: 'natural',
  input: z.object({}), output: z.object({ entities: z.array(z.record(z.string(), z.unknown())) }), expose: { http: { method: 'GET', path: '/api/v1/meta/entities' }, mcp: true, ai: 'read' },
  // [2026-12-07 12:50 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-09 L-179 — thực thể của module đã tắt ở đơn vị / không nạp ⇒ không nêu (như màn, menu, tìm). Trước đây vẫn nêu: giao diện dựng form cho API 404 / bị chặn.
  async handler(ctx) {
    const off = await disabledGatedModules(ctx.tenant?.id || undefined);
    return { entities: listEntities().filter((e) => ctx.can(e.permissions.read) && !off.has(e.key.split('.')[0]!)).map((e) => entityMeta(e)) };
  },
});
