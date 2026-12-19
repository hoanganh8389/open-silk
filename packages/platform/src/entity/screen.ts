// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 02:01 PM Johnny Chu - Chu Hoàng Anh] S005-F3-1 — View Framework phía máy chủ (PHASE-005 · 40): defineScreen khai màn trên một thực thể của Entity
// Registry ⇒ metadata màn list / form / detail (cột, ô tìm, bộ lọc, ô nhập, action, hàng loạt, nhập / xuất, hoạt động, menu) cho web-shell / MCP / agent.
// Khai ở MÁY CHỦ (Q-P5-5): quyền lọc trước khi tới trình duyệt — nút không có quyền thì không có trong metadata. Conformance Gate SC-ENT-4 chặn lúc nạp:
// nút ghi phải là action có thật (động từ đã sinh của thực thể hoặc action khai riêng); cột / tìm / lọc phải là trường đã khai.
/**
 * View Framework — bản đầu (S005-F3-1). Chưa có: bộ vẽ ở @bizcity/web-shell (F3-2), khối Hoạt động / chuỗi chứng từ / nút workflow (F3-3),
 * màn cho thực thể lớp document (dùng defineDocumentType + core.document.list hiện có).
 */
import { z } from 'zod';
import { defineAction, type AnyActionDef } from '../core/actions.js';
import type { Permission } from '../core/auth.js';
import { MONEY_SCALE } from '@bizcity/contracts';
import { listDefJson } from '../core/list.js';
import { callerLocale, isMessageId, translateLabel, type Locale } from '../core/i18n.js';
// [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — màn / menu của module đã tắt ở đơn vị bị ẩn
import { disabledGatedModules, unloadedModules } from '../core/module-registry.js';
import { entityExtensions, getEntity, refDisplayOf, type EntityDef, type FieldDef } from './entity.js';

/**
 * Screen view kind: `list`, `form` or `detail`.
 * @bizcity-role CTR UIX
 */
export type ScreenView = 'list' | 'form' | 'detail';
/**
 * List export format: `csv`, `json`, `ndjson` or `xlsx`.
 * @bizcity-role CTR UIX
 */
export type ExportFormat = 'csv' | 'json' | 'ndjson' | 'xlsx';
const EXPORT_NOW: readonly ExportFormat[] = ['csv', 'json', 'ndjson', 'xlsx']; // [2026-12-03 08:30 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 xuất — xlsx có ở lõi
const ENTITY_VERBS = ['create', 'update', 'archive', 'import', 'get', 'list', 'export'] as const;

/**
 * Input to `defineScreen`: entity, optional key and label, views, searchable/filter/column fields, button and bulk actions (generated verbs or action defs), import/export and menu options.
 * @bizcity-role CTR UIX
 */
export interface ScreenInput {
  /** Khoá màn; mặc định = khoá thực thể. */
  key?: string;
  entity: string;
  label?: string;
  /** [2026-12-19 12:20 AM Võ Hoàng] PHASE-008 VFER-014 — khoá dịch của nhãn màn; bỏ trống mà không khai `label` ⇒ lấy `labelKey` của thực thể. (đóng góp) */
  labelKey?: string;
  views: readonly ScreenView[];
  searchable?: readonly string[];
  filters?: readonly string[];
  /** Cột danh sách; bỏ trống ⇒ các trường có list ≠ false. */
  columns?: readonly string[];
  /** Nút: động từ đã sinh của thực thể ('create' | 'update' | 'archive') hoặc action khai riêng (đối tượng defineAction). */
  actions?: readonly (string | AnyActionDef)[];
  bulk?: readonly (string | AnyActionDef)[];
  import?: boolean;
  export?: boolean | readonly ExportFormat[];
  activities?: boolean;
  /** Trường mở rộng của app nào hiện trên form / chi tiết (extendEntity). */
  app?: string;
  menu?: { group: string; label?: string; labelKey?: string; order?: number };
}

interface ActionRef { verb: string; id: string; label: string; effect: 'read' | 'write'; permission: Permission | 'public' }
/**
 * Resolved entity screen: entity, views, search/filter/column fields, button and bulk actions, import and export actions, activities flag and optional menu entry.
 * @bizcity-role CTR UIX
 */
export interface ScreenDef {
  kind?: 'entity';
  key: string; entity: EntityDef; label: string; views: readonly ScreenView[];
  search: string[]; filters: string[]; columns: string[]; actions: ActionRef[]; bulk: ActionRef[];
  import: ActionRef | null; export: { action: ActionRef; formats: ExportFormat[] } | null; activities: boolean; app?: string;
  menu?: { group: string; label: string; labelKey?: string; order: number };
  labelKey?: string;
}

// [2026-11-29 02:28 PM Johnny Chu - Chu Hoàng Anh] S005-F3-3 — sổ màn nhận cả màn chứng từ (document-screen.ts tự đăng ký bộ sinh metadata, tránh import vòng)
/**
 * Registered document screen: key, label, document type, views, columns, filters, activities flag, create action, read permission, state labels and optional menu entry.
 * @bizcity-role CTR UIX
 */
export interface DocumentScreenDef {
  kind: 'document'; key: string; label: string; docType: string; views: readonly ScreenView[]; columns: string[]; filters: string[]; activities: boolean;
  create: AnyActionDef | null; permission: Permission; states: Record<string, { label: string; group: string }>;
  menu?: { group: string; label: string; labelKey?: string; order: number };
  labelKey?: string;
}
/**
 * Any registered screen: an entity `ScreenDef` or a `DocumentScreenDef`.
 * @bizcity-role CTR UIX
 */
export type AnyScreenDef = ScreenDef | DocumentScreenDef;
const screens = new Map<string, AnyScreenDef>();
// [2026-12-04 07:21 PM Johnny Chu - Chu Hoàng Anh] S005-F8-2 — sổ khai báo action hàng loạt theo màn (cho entity/bulk.ts)
const bulkActionDefs = new Map<string, Map<string, AnyActionDef>>();
let documentMeta: ((s: DocumentScreenDef, can: (p: Permission) => boolean) => unknown) | null = null;
/**
 * Cho document-screen.ts: đăng ký màn chứng từ + bộ sinh metadata của nó.
 * @bizcity-role UIX
 */
export function registerScreenDef(def: Omit<DocumentScreenDef, 'kind'> & { kind: 'document' }): DocumentScreenDef {
  if (!KEY_RE.test(def.key)) throw new Error(`màn ${def.key}: khoá phải dạng <module>.<màn>`);
  if (screens.has(def.key)) throw new Error(`màn ${def.key}: đã khai`);
  if (def.menu && !GROUP_RE.test(def.menu.group)) throw new Error(`màn ${def.key}: menu.group không hợp lệ`);
  screens.set(def.key, def);
  return def;
}
/**
 * Install the metadata builder used by `anyScreenMeta` for document screens (set by the document screen module to avoid an import cycle).
 * @bizcity-role UIX RNT
 */
export function setDocumentScreenMeta(fn: (s: DocumentScreenDef, can: (p: Permission) => boolean) => unknown): void { documentMeta = fn; }
const readPermOf = (s: AnyScreenDef): Permission => (s.kind === 'document' ? s.permission : s.entity.permissions.read);
/**
 * Metadata của bất kỳ màn nào (thực thể hoặc chứng từ) theo bộ quyền.
 * @bizcity-role UIX GRD
 */
export function anyScreenMeta(s: AnyScreenDef, can: (p: Permission) => boolean): unknown {
  return s.kind === 'document' ? (documentMeta ? documentMeta(s, can) : null) : screenMeta(s, can);
}
// [2026-12-07 06:47 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 — cùng khuôn với KEY_RE của entity.ts: khoá module có "-" (bizcity_module@1, moduleRoles đổi "-" ⇒ "_" cho schema / vai) nay định nghĩa được thực thể / màn; trước đây đoạn trước dấu chấm chỉ [a-z0-9] ⇒ `bizcity module new stock-count` phải từ chối. Cùng khuôn với id action, loại sự kiện, quyền (đều cho "-").
const KEY_RE = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/;
const GROUP_RE = /^[a-z][a-z0-9-]{0,40}$/;

function refOf(e: EntityDef, a: string | AnyActionDef, who: string): ActionRef {
  if (typeof a !== 'string') return { verb: a.id.split('.').pop()!, id: a.id, label: a.title, effect: a.effect, permission: a.permission };
  if (!(ENTITY_VERBS as readonly string[]).includes(a)) throw new Error(`${who}: SC-ENT-4 — "${a}" không phải động từ của thực thể; nút nghiệp vụ riêng truyền chính action đã khai (defineAction)`);
  const def = (e.actions as Record<string, AnyActionDef | undefined>)[a];
  if (!def) throw new Error(`${who}: SC-ENT-4 — thực thể ${e.key} (lớp ${e.class}) không có action "${a}" — lớp ${e.class} không sinh ghi; viết action của chủ rồi truyền vào`);
  return { verb: a, id: def.id, label: def.title, effect: def.effect, permission: def.permission };
}

/**
 * Khai một màn. Sai ⇒ ném lỗi ngay lúc nạp (SC-ENT-4).
 * @bizcity-role UIX
 */
export function defineScreen(input: ScreenInput): ScreenDef {
  const e = getEntity(input.entity);
  const key = input.key ?? input.entity;
  const who = `defineScreen ${key}`;
  if (!e) throw new Error(`${who}: thực thể ${input.entity} chưa khai (defineEntity trước)`);
  if (!KEY_RE.test(key)) throw new Error(`${who}: khoá màn phải dạng <module>.<màn>`);
  if (screens.has(key)) throw new Error(`${who}: đã khai`);
  if (!input.views.length || input.views.some((v) => !['list', 'form', 'detail'].includes(v))) throw new Error(`${who}: views ⊆ list | form | detail, ít nhất một`);
  const own = Object.keys(e.fields);
  const extFields = input.app ? Object.keys(entityExtensions(e.key).find((x) => x.app === input.app)?.fields ?? {}) : [];
  if (input.app && !extFields.length) throw new Error(`${who}: ${input.app} chưa mở rộng ${e.key}`);
  const listed = e.listDef.columns.map((c) => c.field);
  const must = (names: readonly string[] | undefined, pool: string[], what: string) => {
    const bad = (names ?? []).filter((n) => !pool.includes(n));
    if (bad.length) throw new Error(`${who}: SC-ENT-4 — ${what} không có trong thực thể: ${bad.join(', ')}`);
    return [...(names ?? [])];
  };
  const search = must(input.searchable, own, 'trường tìm');
  for (const n of search) if (!e.listDef.columns.find((c) => c.field === n)?.search) throw new Error(`${who}: trường tìm "${n}" chưa khai search: true ở defineEntity`);
  const filters = must(input.filters, listed, 'bộ lọc');
  const columns = input.columns ? must(input.columns, listed, 'cột') : listed.filter((n) => n !== 'archived_at');
  const actions = (input.actions ?? []).map((a) => refOf(e, a, who));
  const bulk = (input.bulk ?? []).map((a) => refOf(e, a, who));
  // [2026-12-04 07:21 PM Johnny Chu - Chu Hoàng Anh] S005-F8-2 — nhớ khai báo action của từng nút hàng loạt (ActionRef đi vào metadata nên không mang def) cho core.bulk.run
  const bulkDefs = new Map((input.bulk ?? []).map((a) => {
    const d = typeof a === 'string' ? (e.actions as Record<string, AnyActionDef | undefined>)[a]! : a;
    return [d.id, d] as const;
  }));
  const writes = new Set(['create', 'update', 'archive']);
  if (actions.some((a) => writes.has(a.verb)) && !input.views.includes('form') && actions.some((a) => a.verb !== 'archive' && writes.has(a.verb))) {
    throw new Error(`${who}: nút thêm / sửa cần views có 'form'`);
  }
  const imp = input.import ? refOf(e, 'import', who) : null;
  let exp: ScreenDef['export'] = null;
  if (input.export) {
    const formats = input.export === true ? [...EXPORT_NOW] : [...input.export];
    const later = formats.filter((f) => !EXPORT_NOW.includes(f));
    if (later.length) throw new Error(`${who}: định dạng xuất chưa có ở lõi: ${later.join(', ')} (có: ${EXPORT_NOW.join(', ')})`);
    exp = { action: refOf(e, 'export', who), formats };
  }
  if (input.menu && !GROUP_RE.test(input.menu.group)) throw new Error(`${who}: menu.group không hợp lệ`);
  const lk = labelKeysOf(who, input, input.menu, e.labelKey); // [2026-12-19 12:20 AM Võ Hoàng] PHASE-008 VFER-014 — khoá dịch đi theo nhãn (đóng góp)
  const def: ScreenDef = {
    key, entity: e, label: input.label ?? e.label, views: [...input.views], search, filters, columns, actions, bulk, import: imp, export: exp,
    activities: !!input.activities, ...(input.app ? { app: input.app } : {}), ...lk.screen,
    ...(input.menu ? { menu: { group: input.menu.group, label: input.menu.label ?? input.label ?? e.label, ...lk.menu, order: input.menu.order ?? 100 } } : {}),
  };
  screens.set(key, def);
  bulkActionDefs.set(key, bulkDefs);
  return def;
}

/**
 * Khai báo action `actionId` mà màn `screenKey` khai trong `bulk`; màn không khai ⇒ undefined.
 * @bizcity-role UIX
 */
export const screenBulkAction = (screenKey: string, actionId: string): AnyActionDef | undefined => bulkActionDefs.get(screenKey)?.get(actionId);

/**
 * Bí danh tương thích S003-3 (Q-P5-7): khai nhiều màn một lần.
 * @bizcity-role UIX ADP
 */
export function registerScreens(list: readonly ScreenInput[]): ScreenDef[] { return list.map(defineScreen); }
/**
 * Return every registered screen (entity and document).
 * @bizcity-role UIX
 */
export const listScreens = (): AnyScreenDef[] => [...screens.values()];
/**
 * Clear all registered screens and their bulk action declarations (for tests).
 * @bizcity-role TST
 */
export const resetScreens = (): void => { screens.clear(); bulkActionDefs.clear(); };
/**
 * Màn theo khoá (thực thể hoặc chứng từ).
 * @bizcity-role UIX
 */
export const getScreen = (key: string): AnyScreenDef | undefined => screens.get(key);

// [2026-11-30 07:00 PM Johnny Chu - Chu Hoàng Anh] S005-F1-2 — cờ theo NGƯỜI XEM (máy chủ tính, giao diện không tự kiểm quyền): masked (thiếu quyền xem trường nhạy cảm), readOnly (thiếu quyền ghi / bị che /
// không xem được thực thể đích của ref); scale cho number / money (tiền đi dây hiện là SỐ JSON, trần 15 chữ số có nghĩa — đổi sang chuỗi chờ ADR-0009; gửi lên dạng số hoặc chuỗi thập phân, máy chủ kiểm bằng checkDecimal); ref: thực thể đích + action danh sách cho ô chọn.
interface Viewer { can: (p: Permission) => boolean; write?: Permission; seeing?: Permission | null }
// [2026-11-30 10:36 PM Johnny Chu - Chu Hoàng Anh] L-36 — chọn trường hiển thị dùng chung với dòng danh sách (refDisplayOf ở entity.ts)
const displayOf = (_t: EntityDef | undefined, f: FieldDef) => refDisplayOf(f);
const fieldUi = (name: string, f: FieldDef & { storage?: string }, v?: Viewer) => {
  const masked = !!(v && v.seeing && !v.can(v.seeing));
  const target = f.kind === 'ref' ? getEntity(f.to!) : undefined;
  const refBlocked = f.kind === 'ref' && !!v && (!target || !v.can(target.permissions.read));
  const scale = f.kind === 'money' ? f.scale ?? MONEY_SCALE : f.kind === 'number' ? f.scale : undefined;
  return {
    name, kind: f.kind, label: f.label, required: !f.optional && f.default === undefined,
    ...(f.values ? { values: f.values } : {}), ...(f.valueLabels ? { valueLabels: f.valueLabels } : {}), ...(f.max !== undefined ? { max: f.max } : {}), ...(f.min !== undefined ? { min: f.min } : {}),
    ...(f.default !== undefined ? { default: f.default } : {}), ...(f.storage ? { storage: f.storage } : {}),
    ...(scale !== undefined ? { scale } : {}),
    ...(f.kind === 'ref' ? { ref: { entity: f.to!, list: `${f.to}.list`, get: `${f.to}.get`, value: 'id', display: displayOf(target, f) } } : {}),
    ...(v ? { masked, readOnly: !v.write || !v.can(v.write) || masked || refBlocked } : {}),
  };
};

/**
 * Metadata màn cho người có bộ quyền `can`: action không có quyền bị bỏ; không đọc được thực thể ⇒ null.
 * @bizcity-role UIX GRD
 */
export function screenMeta(s: ScreenDef, can: (p: Permission) => boolean) {
  const e = s.entity;
  if (!can(e.permissions.read)) return null;
  const ok = (p: Permission | 'public') => p === 'public' || can(p);
  const allow = (a: ActionRef | null) => (a && ok(a.permission) ? a : null);
  const lj = listDefJson(e.listDef);
  const col = (n: string) => lj.columns.find((c) => c.field === n)!;
  const ext = s.app ? entityExtensions(e.key).find((x) => x.app === s.app) : undefined;
  return {
    key: s.key, entity: e.key, class: e.class, label: s.label, views: s.views,
    list: s.views.includes('list') ? {
      action: e.actions.list.id,
      // [2026-11-30 08:08 PM Johnny Chu - Chu Hoàng Anh] S005-F1-2c — cột / bộ lọc enum mang nhãn giá trị
      // [2026-12-04 02:46 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-4 — cột khai `sum` mang cờ sum ⇒ màn danh sách xin `sums=1` và vẽ dòng tổng theo bộ lọc (tổng do CSDL cộng)
      columns: s.columns.map((n) => ({ name: n, label: col(n).label, type: col(n).type, ...(col(n).sort ? { sort: true } : {}), ...(col(n).sum ? { sum: true } : {}), ...(e.fields[n]?.valueLabels ? { valueLabels: e.fields[n]!.valueLabels } : {}),
        // [2026-11-30 10:36 PM Johnny Chu - Chu Hoàng Anh] L-36 — cột tham chiếu: nhãn nằm sẵn trong dòng ở `field`
        ...(e.fields[n]?.kind === 'ref' ? { ref: { entity: e.fields[n]!.to!, display: refDisplayOf(e.fields[n]!), field: `${n}__display` } } : {}) })),
      search: s.search, filters: s.filters.map((n) => ({ name: n, label: col(n).label, type: col(n).type, ops: col(n).filter, ...(e.fields[n]?.values ? { values: e.fields[n]!.values } : {}), ...(e.fields[n]?.valueLabels ? { valueLabels: e.fields[n]!.valueLabels } : {}) })),
      defaultSort: lj.defaultSort, archived: e.lifecycle === 'archive',
    } : null,
    form: s.views.includes('form') ? {
      fields: Object.entries(e.fields).map(([n, f]) => fieldUi(n, f, { can, write: e.permissions.write, seeing: f.sensitive === true ? e.permissions.write ?? null : f.sensitive || null })),
      ...(ext ? { extension: { app: ext.app, fields: Object.entries(ext.fields).map(([n, f]) => fieldUi(n, f)) } } : {}),
    } : null,
    // [2026-11-29 02:48 PM Johnny Chu - Chu Hoàng Anh] S005-F7-1 — khối Hoạt động: action xem + ghi chú (ghi chú chỉ khi có quyền)
    detail: s.views.includes('detail') ? {
      action: e.actions.get.id, activities: s.activities,
      ...(s.activities ? { activityList: e.actions.activities.id, note: ok(e.actions.note.permission) ? e.actions.note.id : null } : {}),
    } : null,
    actions: s.actions.map(allow).filter(Boolean),
    bulk: s.bulk.map(allow).filter(Boolean),
    import: allow(s.import),
    export: s.export && ok(s.export.action.permission) ? { action: s.export.action.id, formats: s.export.formats } : null,
    ...(s.menu ? { menu: s.menu } : {}),
  };
}

// [2026-12-19 12:20 AM Võ Hoàng] PHASE-008 VFER-014 — kiểm khuôn khoá dịch của màn / menu; menu không khai nhãn riêng ⇒ dùng khoá của màn (đóng góp)
/**
 * Check a screen's `labelKey` and its menu's `labelKey`; returns `{ labelKey }` pieces to spread into the screen and menu (a screen without its own label inherits `inherited`, a menu without its own label inherits the screen key).
 * @bizcity-role GRD UIX
 */
export function labelKeysOf(who: string, own: { label?: string; labelKey?: string }, menu?: { label?: string; labelKey?: string }, inherited?: string): { screen?: { labelKey: string }; menu?: { labelKey: string } } {
  for (const k of [own.labelKey, menu?.labelKey]) if (k !== undefined && !isMessageId(k)) throw new Error(`${who}: labelKey "${k}" phải dạng <vùng tên>:<khoá>`);
  const screen = keyOf(own, inherited); // nhãn lấy từ đâu thì khoá lấy từ đó
  const m = menu && keyOf(menu, screen);
  return { ...(screen && { screen: { labelKey: screen } }), ...(m && { menu: { labelKey: m } }) };
}
const keyOf = (o: { label?: string; labelKey?: string }, inherited?: string): string | undefined => o.labelKey ?? (o.label === undefined ? inherited : undefined);
const hasKeys = (s: AnyScreenDef): boolean => !!(s.labelKey || s.menu?.labelKey || (s.kind !== 'document' && Object.values(s.entity.fields).some((f) => f.labelKey)));
type Labeled = { name: string; label: string };
/**
 * Translate the labels of a built screen metadata object for `locale` (screen, menu, and for entity screens list columns, filters and form fields); returns a new object.
 * @bizcity-role UIX
 */
export function localizeScreenMeta<M extends Record<string, unknown>>(m: M, s: AnyScreenDef, locale: Locale): M {
  if (locale === 'vi' || !hasKeys(s)) return m;
  const fields = s.kind === 'document' ? {} : s.entity.fields as Record<string, FieldDef | undefined>;
  const tr = <T extends Labeled>(xs: unknown): T[] => (xs as T[]).map((x) => ({ ...x, label: translateLabel(locale, fields[x.name]?.labelKey, x.label) }));
  const out: Record<string, unknown> = { ...m, label: translateLabel(locale, s.labelKey, String(m.label)) };
  const list = m.list as { columns: unknown; filters: unknown } | null | undefined;
  if (list && s.kind !== 'document') out.list = { ...list, columns: tr(list.columns), filters: tr(list.filters) };
  const form = m.form as { fields: unknown } | null | undefined;
  if (form) out.form = { ...form, fields: tr(form.fields) };
  if (s.menu && m.menu) out.menu = { ...(m.menu as object), label: translateLabel(locale, s.menu.labelKey, s.menu.label) };
  return out as M;
}

// [2026-12-04 10:20 AM Johnny Chu - Chu Hoàng Anh] DX-P1 — chủ chốt 2026-12-04 (mục 4): `disabled` = màn người xem ĐỌC ĐƯỢC nhưng đang ẩn vì module của nó tắt ở đơn vị ⇒ giao diện báo
//   "phân hệ đang tắt" thay vì "chưa có quyền". Màn người xem không đọc được thì không nêu (không lộ có màn đó). Trường tuỳ chọn: người gọi cũ không đổi.
const Out = z.object({ screens: z.array(z.record(z.string(), z.unknown())), disabled: z.array(z.object({ key: z.string(), module: z.string() })).optional() });
/**
 * `core.meta.screens` — GET /api/v1/meta/screens[?key=]: màn người gọi được thấy, nút đã lọc theo quyền.
 * @bizcity-role UIX GRD
 */
export const screensMetaAction = defineAction({
  id: 'core.meta.screens', title: 'Màn hình', permission: 'public', effect: 'read', idempotency: 'natural',
  input: z.object({ key: z.string().optional() }), output: Out, expose: { http: { method: 'GET', path: '/api/v1/meta/screens' }, mcp: true, ai: 'read' },
  async handler(ctx, { key }) {
    const off = await disabledGatedModules(ctx.tenant?.id || undefined); // DX-P1: màn của module đã tắt ⇒ không có (như thiếu quyền)
    const shown = listScreens().filter((s) => (!key || s.key === key) && !off.has(s.key.split('.')[0]!));
    // [2026-12-19 12:20 AM Võ Hoàng] PHASE-008 VFER-014 — chỉ hỏi ngôn ngữ người gọi khi có màn khai labelKey (app chưa dùng: không thêm truy vấn) (đóng góp)
    const locale = shown.some(hasKeys) ? (await callerLocale(ctx)).locale : 'vi';
    const list = shown.map((s) => { const m = anyScreenMeta(s, (p) => ctx.can(p)) as Record<string, unknown> | null; return m && localizeScreenMeta(m, s, locale); }).filter(Boolean);
    // [2026-12-07 12:50 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-09 L-179 — module KHÔNG NẠP (chưa cài) không phải "đang tắt": không nêu ở disabled (giao diện không mời bật một phân hệ không chạy)
    const disabled = off.size ? listScreens().filter((s) => (!key || s.key === key) && off.has(s.key.split('.')[0]!) && !unloadedModules().has(s.key.split('.')[0]!) && ctx.can(readPermOf(s))).map((s) => ({ key: s.key, module: s.key.split('.')[0]! })) : [];
    return { screens: list as Record<string, unknown>[], ...(disabled.length ? { disabled } : {}) };
  },
});

/**
 * `core.meta.menu` — GET /api/v1/meta/menu: nhóm → mục (màn có menu, người gọi đọc được), sắp theo order rồi nhãn.
 * @bizcity-role UIX GRD
 */
export const menuMetaAction = defineAction({
  id: 'core.meta.menu', title: 'Menu', permission: 'public', effect: 'read', idempotency: 'natural',
  input: z.object({}), output: z.object({ groups: z.array(z.object({ group: z.string(), items: z.array(z.object({ screen: z.string(), label: z.string(), order: z.number() })) })) }),
  expose: { http: { method: 'GET', path: '/api/v1/meta/menu' }, mcp: false },
  async handler(ctx) {
    const off = await disabledGatedModules(ctx.tenant?.id || undefined); // DX-P1: menu không còn mục của module đã tắt
    const shown = listScreens().filter((s) => s.menu && ctx.can(readPermOf(s)) && !off.has(s.key.split('.')[0]!));
    const locale = shown.some((s) => s.menu!.labelKey) ? (await callerLocale(ctx)).locale : 'vi'; // [2026-12-19 12:20 AM Võ Hoàng] PHASE-008 VFER-014 (đóng góp)
    const items = shown.map((s) => ({ group: s.menu!.group, screen: s.key, label: translateLabel(locale, s.menu!.labelKey, s.menu!.label), order: s.menu!.order }));
    const groups = [...new Set(items.map((i) => i.group))].sort().map((g) => ({
      group: g, items: items.filter((i) => i.group === g).sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, locale)).map(({ screen, label, order }) => ({ screen, label, order })),
    }));
    return { groups };
  },
});
