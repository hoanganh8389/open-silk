// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-02 10:52 PM Johnny Chu - Chu Hoàng Anh] KHUNG-VIEWS-1 — bộ lọc dùng chung theo đơn vị / chi nhánh (S007-V-3 phần 2, lane I nhờ; chủ duyệt làm 2026-12-02).
/**
 * BỘ LỌC DÙNG CHUNG — bộ lọc đã lưu mà mọi người trong đơn vị (hoặc trong một chi nhánh) cùng thấy, cạnh "★ Bộ lọc của tôi" (theo người,
 * khoá bizcity.list.saved_views). Không bảng mới: khoá lõi `bizcity.list.shared_views` ở setting_values (valueType `saved-views`), phạm vi
 * `tenant` hoặc `branch` (id chi nhánh) ⇒ mỗi lần sửa là một phiên bản (ai, lúc nào, lý do); mỗi bộ lọc còn ghi người tạo + lúc tạo.
 *
 *   core.views.shared.list    GET    /api/v1/views/shared/:screen          (đăng nhập) bộ lọc của đơn vị + của các chi nhánh người xem thuộc về
 *   core.views.shared.save    POST   /api/v1/views/shared/:screen          (settings:write) thêm / thay theo tên (không phân biệt hoa thường)
 *   core.views.shared.delete  POST   /api/v1/views/shared/:screen/delete   (settings:write)
 * Lưu ở chi nhánh: chi nhánh phải có thật (cổng MASTERDATA) và — khi vai bị giới hạn chi nhánh — nằm trong phạm vi của người ghi.
 * Cùng khuôn giá trị với bộ lọc theo người (web-shell saved-views-model.ts): { "<màn>": { views: [{ name, search, roles?, by?, at? }] } }.
 * [2026-12-22 08:48 AM Võ Hoàng] BL-28 — theo vai (open-ketoan UAT80): `roles` = mã vai được dùng (trống = mọi người trong phạm vi). Danh sách chỉ trả bộ lọc
 * cho người có một trong các vai đó (vai chính, vai bổ sung còn hiệu lực, vai gốc của vai riêng); người có `settings:write` thấy hết để quản lý.
 * Bộ lọc chỉ là chuỗi lọc: mỗi người mở ra số theo quyền của chính mình (đóng góp)
 */
import { sql } from 'kysely';
import { z } from 'zod';
import { defineAction, type ActionContext, type AnyActionDef } from './actions.js';
import type { Db } from '../db/client.js';
import { Errors } from './errors.js';
import { masterdataFor } from './masterdata-port.js';
import { isKnownRole, ROLE_KEY_RE } from './roles.js';
import { extraAuthz } from './security/role-assignments.js';
import { getSetting, registerCoreSetting, setSetting } from './settings.js';

/**
 * Setting key (`bizcity.list.shared_views`, tenant or branch scope) that stores shared saved list filters per screen.
 * @bizcity-role UIX DAT
 */
export const SHARED_VIEWS_KEY = 'bizcity.list.shared_views';
/**
 * Maximum number of shared saved filters per screen (20).
 * @bizcity-role UIX GRD
 */
export const SHARED_VIEW_MAX = 20;
registerCoreSetting({ key: SHARED_VIEWS_KEY, owner: 'core', scopes: ['tenant', 'branch'], storage: 'setting_values', default: '{}', class: 'C', permission: 'settings:write',
  valueType: 'saved-views', label: 'Bộ lọc dùng chung' });

interface View { name: string; search: string; roles?: string[]; by?: string; at?: string }
type Value = Record<string, { views: View[] }>;
const Screen = z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z0-9_-]+)+$/, 'mã màn dạng <module>.<màn>');
const Name = z.string().trim().min(1, 'đặt tên bộ lọc').max(60, 'tên bộ lọc ≤ 60 ký tự');
const Search = z.string().max(2000).refine((s) => !s.startsWith('?') && !/(^|&)cursor=/.test(s), 'chuỗi lọc không có "?" và không có con trỏ trang');
const Scope = z.enum(['tenant', 'branch']);
const BranchId = z.string().regex(/^\d{1,19}$/);
const Roles = z.array(z.string().regex(ROLE_KEY_RE, 'mã vai chữ thường không dấu')).max(20);
const Out = z.object({ name: z.string(), search: z.string(), scope: Scope, branchId: z.string().nullable(), branchCode: z.string().nullable(), roles: z.array(z.string()), by: z.string().nullable(), at: z.string().nullable() });
const Saved = z.object({ name: z.string(), search: z.string(), roles: z.array(z.string()).optional(), by: z.string().optional(), at: z.string().optional() });

const asValue = (v: unknown): Value => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Value) : {});
const viewsOf = (v: unknown, screen: string): View[] => { const s = asValue(v)[screen]; return Array.isArray(s?.views) ? s.views : []; };

/** Một dòng trả về của danh sách. */
const outOf = (v: View, scope: 'tenant' | 'branch', branchId: string | null, branchCode: string | null): z.infer<typeof Out> =>
  ({ name: v.name, search: v.search, scope, branchId, branchCode, roles: rolesOf(v), by: v.by ?? null, at: v.at ?? null });
const rolesOf = (v: View): string[] => (Array.isArray(v.roles) ? v.roles.filter((r): r is string => typeof r === 'string') : []);

/** Vai của người gọi: vai chính (users.role) ∪ vai bổ sung còn hiệu lực ∪ vai gốc của vai riêng. Khoá API / người ngoài đơn vị ⇒ rỗng. */
async function callerRoles(ctx: ActionContext): Promise<Set<string>> {
  const id = /^user:(\d{1,19})$/.exec(ctx.actor.id)?.[1];
  if (ctx.actor.kind !== 'user' || !id) return new Set();
  const tx = ctx.data.tx as Db;
  const own = (await sql<{ role: string }>`SELECT role FROM users WHERE tenant_id = ${ctx.tenant.id} AND id = ${id}::bigint AND is_active`.execute(tx)).rows[0];
  if (!own) return new Set();
  const extra = await extraAuthz(id, tx);
  return new Set([own.role, ...extra.roles, ...extra.baseRoles]);
}

/** Bộ lọc nào người gọi được thấy: không vai ⇒ ai cũng thấy; người quản lý thấy hết; còn lại phải có một vai trong danh sách (chỉ đọc vai khi cần). */
function roleGate(ctx: ActionContext): (v: View) => Promise<boolean> {
  const manager = ctx.can('settings:write');
  let mine: Promise<Set<string>> | undefined;
  return async (v) => {
    const want = rolesOf(v);
    if (!want.length || manager) return true;
    const have = await (mine ??= callerRoles(ctx));
    return want.some((r) => have.has(r));
  };
}

/** Mã các chi nhánh (id ⇒ mã) qua cổng MASTERDATA; không có nhà cấp ⇒ rỗng (không xác nhận được chi nhánh nào). */
async function branchCodes(tx: Db, tenantId: string, ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const info = await masterdataFor(tx, tenantId, 'core.views.shared')?.orgScopes({ branch: ids, warehouse: [], orgUnit: [] });
  return Object.fromEntries(Object.entries(info?.branch ?? {}).map(([id, b]) => [id, (b as { code: string }).code]));
}

/** Giá trị hiện hành CỦA ĐÚNG một bậc (không rơi về bậc rộng hơn): phiên bản mới nhất có hiệu lực ≤ hôm nay. */
async function ownValue(tx: Db, tenantId: string, scope: 'tenant' | 'branch', scopeId: string): Promise<Value> {
  const r = (await sql<{ value: unknown }>`
    SELECT value FROM setting_values WHERE tenant_id = ${tenantId} AND key = ${SHARED_VIEWS_KEY} AND scope_type = ${scope} AND scope_id = ${scopeId}
       AND valid_from <= (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date ORDER BY valid_from DESC, version DESC LIMIT 1`.execute(tx)).rows[0];
  return asValue(r?.value);
}

async function mutate(ctx: ActionContext, screen: string, scope: 'tenant' | 'branch', branchId: string | undefined, change: (cur: View[]) => View[], reason: string): Promise<{ views: View[]; changed: boolean }> {
  const tx = ctx.data.tx as Db;
  if (scope === 'branch') {
    if (!branchId) throw Errors.validation('Lưu theo chi nhánh cần branchId', { field: 'branchId' });
    const code = (await branchCodes(tx, ctx.tenant.id, [branchId]))[branchId];
    if (!code) throw Errors.notFound(`chi nhánh ${branchId} của đơn vị`);
    if (ctx.branchScope !== null && !ctx.branchScope.includes(code)) throw Errors.forbidden(`Chi nhánh ${code} ngoài phạm vi vai của bạn`);
  }
  const scopeId = scope === 'tenant' ? '' : branchId!;
  await sql`SELECT pg_advisory_xact_lock(hashtext(${`shared_views:${ctx.tenant.id}:${scope}:${scopeId}`}))`.execute(tx); // hai người lưu cùng lúc không mất bộ lọc của nhau
  const base = await ownValue(tx, ctx.tenant.id, scope, scopeId);
  const before = viewsOf(base, screen);
  const after = change(before);
  if (JSON.stringify(after) === JSON.stringify(before)) return { views: before, changed: false }; // không đổi ⇒ không thêm phiên bản
  await setSetting(tx, { tenantId: ctx.tenant.id, actor: ctx.actor.id, can: (p) => ctx.can(p as never) }, SHARED_VIEWS_KEY,
    { value: { ...base, [screen]: { views: after } }, scope, ...(scope === 'branch' ? { scopeId } : {}), reason });
  return { views: after, changed: true };
}

/**
 * Action `core.views.shared.list` (GET /api/v1/views/shared/:screen): return a screen's shared saved filters and whether the caller can edit them.
 * @bizcity-role UIX
 */
export const sharedViewsListAction = defineAction({
  id: 'core.views.shared.list', title: 'Bộ lọc dùng chung của một màn', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ screen: Screen }),
  output: z.object({ items: z.array(Out), canWrite: z.boolean() }),
  expose: { http: { method: 'GET', path: '/api/v1/views/shared/:screen' }, mcp: true, ai: 'read' },
  async handler(ctx, { screen }) {
    const tx = ctx.data.tx as Db;
    const items: z.infer<typeof Out>[] = [];
    const sees = roleGate(ctx);
    for (const v of viewsOf((await getSetting(tx, ctx.tenant.id, SHARED_VIEWS_KEY)).value, screen)) if (await sees(v)) items.push(outOf(v, 'tenant', null, null));
    // bản hiện hành của từng chi nhánh (phiên bản mới nhất ≤ hôm nay), rồi chỉ giữ chi nhánh trong phạm vi vai
    const rows = (await sql<{ scope_id: string; value: unknown }>`
      SELECT DISTINCT ON (scope_id) scope_id, value FROM setting_values
       WHERE tenant_id = ${ctx.tenant.id} AND key = ${SHARED_VIEWS_KEY} AND scope_type = 'branch' AND valid_from <= (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
       ORDER BY scope_id, valid_from DESC, version DESC`.execute(tx)).rows;
    const codes = await branchCodes(tx, ctx.tenant.id, rows.map((r) => r.scope_id));
    for (const r of rows) {
      const code = codes[r.scope_id];
      if (!code || (ctx.branchScope !== null && !ctx.branchScope.includes(code))) continue;
      for (const v of viewsOf(r.value, screen)) if (await sees(v)) items.push(outOf(v, 'branch', r.scope_id, code));
    }
    return { items, canWrite: ctx.can('settings:write') };
  },
});

/**
 * Action `core.views.shared.save`: create or replace a named shared filter (search string) for a screen at tenant or branch scope; returns the updated views.
 * @bizcity-role UIX
 */
export const sharedViewsSaveAction = defineAction({
  id: 'core.views.shared.save', title: 'Lưu bộ lọc dùng chung', permission: 'settings:write', effect: 'write', idempotency: 'required', sideEffects: ['settings'],
  input: z.object({ screen: Screen, name: Name, search: Search, scope: Scope.default('tenant'), branchId: BranchId.optional(), roles: Roles.optional() }),
  output: z.object({ views: z.array(Saved) }),
  expose: { http: { method: 'POST', path: '/api/v1/views/shared/:screen' }, mcp: false, ai: 'deny' },
  evidence: { objectType: 'shared-view', objectId: (i) => `${i.screen}:${i.scope}:${i.branchId ?? ''}:${i.name}` },
  async handler(ctx, { screen, name, search, scope, branchId, roles }) {
    const want = [...new Set(roles ?? [])].sort();
    const unknown = want.filter((r) => !isKnownRole(r));
    if (unknown.length) throw Errors.validation(`Vai chưa có: ${unknown.join(', ')}`, { field: 'roles' });
    const { views } = await mutate(ctx, screen, scope, branchId, (cur) => {
      const same = cur.findIndex((x) => x.name.toLowerCase() === name.toLowerCase());
      if (same < 0 && cur.length >= SHARED_VIEW_MAX) throw Errors.validation(`Màn này đã có ${SHARED_VIEW_MAX} bộ lọc dùng chung — xoá bớt rồi lưu`, { field: 'name' });
      const v: View = { name, search, ...(want.length ? { roles: want } : {}), by: ctx.actor.id, at: new Date().toISOString() };
      return same < 0 ? [...cur, v] : cur.map((x, i) => (i === same ? v : x));
    }, `lưu bộ lọc "${name}"`);
    return { views };
  },
});

/**
 * Action `core.views.shared.delete`: remove a named shared filter from a screen at tenant or branch scope; returns the remaining views and whether one was removed.
 * @bizcity-role UIX
 */
export const sharedViewsDeleteAction = defineAction({
  id: 'core.views.shared.delete', title: 'Xoá bộ lọc dùng chung', permission: 'settings:write', effect: 'write', idempotency: 'natural', sideEffects: ['settings'],
  input: z.object({ screen: Screen, name: Name, scope: Scope.default('tenant'), branchId: BranchId.optional() }),
  output: z.object({ views: z.array(Saved), removed: z.boolean() }),
  expose: { http: { method: 'POST', path: '/api/v1/views/shared/:screen/delete' }, mcp: false, ai: 'deny' },
  evidence: { objectType: 'shared-view', objectId: (i) => `${i.screen}:${i.scope}:${i.branchId ?? ''}:${i.name}` },
  async handler(ctx, { screen, name, scope, branchId }) {
    const r = await mutate(ctx, screen, scope, branchId, (cur) => cur.filter((x) => x.name.toLowerCase() !== name.toLowerCase()), `xoá bộ lọc "${name}"`);
    return { views: r.views, removed: r.changed };
  },
});

/**
 * Shared saved-filter actions an app mounts: list, save and delete (`core.views.shared.*`).
 * @bizcity-role UIX RNT
 */
export const SHARED_VIEWS_ACTIONS: readonly AnyActionDef[] = [sharedViewsListAction, sharedViewsSaveAction, sharedViewsDeleteAction] as AnyActionDef[];
