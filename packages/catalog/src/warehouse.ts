// @bizcity-layer P module-sdk
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-11-29 03:49 PM Johnny Chu - Chu Hoàng Anh] S005-CC-3 — module con catalog-warehouse (MD-4): kho thuộc MỘT chi nhánh có thật (đơn vị loại branch, đang dùng);
//   phân kho = kho con (ADR-P2 §5) một tầng, cùng chi nhánh với kho cha; tối đa một kho mặc định mỗi chi nhánh. Khoá = uid, mã có phiên bản.
//   Không có tài khoản kho, tồn, giá (trung lập ngành). Chi nhánh đang có kho dùng thì không lưu trữ (registerCatalogReference, MD-5).
import { z } from 'zod';
import { sql, type Kysely } from 'kysely';
import { defineAction } from '@bizcity/module-sdk';
import { Errors } from '@bizcity/platform/core/errors';
import { defineEntity, field, logActivity, runValidators } from '@bizcity/platform/entity/entity';
import { defineScreen } from '@bizcity/platform/entity/screen';
import { CATALOG_READ, CATALOG_WRITE, catalogGate, partMigrations, registerCatalogReference, type CatalogPart, defineCatalogAxis } from './khung.js';
import { assertCodeFree, caseTwins, codeHistoryAction, codeInput, codeResolveAction, moveCode, newUid, openCode, uidInput, branchCodeInput } from './ma.js';

const PART = 'warehouse';
const AXIS = 'warehouse';
const KEY = 'catalog.warehouse';
const TABLE = 'cc_warehouses';
// [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4a — khai trục cho màn Chủ dữ liệu (tên gợi ý, entityType, tiền tố sự kiện, bản ghi để đề xuất ánh xạ)
defineCatalogAxis({ axis: AXIS, part: PART, label: 'Kho', key: KEY, table: TABLE, entityType: AXIS, idType: 'text' });
const PATH = '/api/v1/catalog/warehouse';

export const Warehouse = defineEntity({
  key: KEY, label: 'Kho', class: 'master', storage: { table: TABLE }, lifecycle: 'archive', permissions: { read: CATALOG_READ }, path: PATH,
  fields: {
    code: field.code('Mã', { max: 20 }),
    name: field.text('Tên', { max: 200, search: true }),
    org_unit_id: field.text('Chi nhánh'),
    parent_id: field.text('Kho cha', { optional: true, list: false }),
    address: field.text('Địa chỉ', { max: 500, default: '', list: false }),
    is_default: field.bool('Mặc định'),
    version: field.number('Phiên bản', { optional: true, list: false }),
  },
});

const any = (tx: unknown) => tx as Kysely<any>;
const COLS = ['id', 'code', 'name', 'org_unit_id', 'parent_id', 'address', 'is_default', 'version', 'archived_at'] as const;
type Row = Record<(typeof COLS)[number], unknown>;
const Out = z.object({ id: z.string(), code: z.string(), name: z.string(), org_unit_id: z.string(), parent_id: z.string().nullable(), address: z.string(), is_default: z.boolean(), version: z.number(), archived: z.boolean(), case_twins: z.array(z.string()).optional() });
const toOut = (r: Row) => ({ id: String(r.id), code: String(r.code), name: String(r.name), org_unit_id: String(r.org_unit_id), parent_id: r.parent_id == null ? null : String(r.parent_id), address: String(r.address), is_default: !!r.is_default, version: Number(r.version), archived: r.archived_at != null });

async function load(tx: unknown, tenantId: string, id: string, lock = false): Promise<Row> {
  let q = any(tx).selectFrom(TABLE).select([...COLS]).where('tenant_id', '=', tenantId).where('id', '=', id);
  if (lock) q = q.forUpdate();
  const r = await q.executeTakeFirst();
  if (!r) throw Errors.notFound(`kho ${id}`);
  return r as Row;
}
/** MD-4: chi nhánh có thật, đang dùng, đúng loại branch. */
async function assertBranch(tx: unknown, tenantId: string, orgId: string) {
  const o = await any(tx).selectFrom('cc_org_units').select(['kind', 'archived_at']).where('tenant_id', '=', tenantId).where('id', '=', orgId).executeTakeFirst();
  if (!o) throw Errors.validation(`Không có đơn vị ${orgId}`, { field: 'org_unit_id' });
  if (o.kind !== 'branch') throw Errors.validation('Kho phải thuộc một chi nhánh (đơn vị loại chi nhánh) — MD-4', { field: 'org_unit_id' });
  if (o.archived_at != null) throw Errors.validation('Chi nhánh đã lưu trữ', { field: 'org_unit_id' });
}
/** Kho con: kho cha có thật, đang dùng, không phải kho con, cùng chi nhánh. */
async function assertParent(tx: unknown, tenantId: string, parentId: string, orgId: string) {
  const p = await any(tx).selectFrom(TABLE).select(['org_unit_id', 'parent_id', 'archived_at']).where('tenant_id', '=', tenantId).where('id', '=', parentId).executeTakeFirst();
  if (!p) throw Errors.validation(`Không có kho ${parentId}`, { field: 'parent_id' });
  if (p.archived_at != null) throw Errors.validation('Kho cha đã lưu trữ', { field: 'parent_id' });
  if (p.parent_id != null) throw Errors.validation('Kho con chỉ một tầng: chọn kho gốc', { field: 'parent_id' });
  if (String(p.org_unit_id) !== orgId) throw Errors.validation('Kho con phải cùng chi nhánh với kho cha', { field: 'org_unit_id' });
}
async function clearDefault(tx: unknown, tenantId: string, orgId: string) {
  await any(tx).updateTable(TABLE).set({ is_default: false }).where('tenant_id', '=', tenantId).where('org_unit_id', '=', orgId).where('is_default', '=', true).execute();
}
type Ctx = { events: { emit: (t: string, d: Record<string, unknown>, o: { subject: string }) => Promise<unknown> }; data: { tx: unknown }; tenant: { id: string }; actor: { id: string } };
async function after(ctx: Ctx, id: string, op: string, version: number, kind: 'create' | 'update' | 'archive' | 'restore', data?: Record<string, unknown>) {
  await ctx.events.emit(`${KEY}.changed`, { id, op, version }, { subject: `${KEY}:${id}` });
  await logActivity(ctx.data.tx, ctx.tenant.id, KEY, id, kind, ctx.actor.id, data ? { data } : {});
}
const gate = (ctx: Ctx) => catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'write');
const bump = { version: sql`version + 1`, updated_at: sql`now()` };

export const createWarehouse = defineAction({
  id: `${KEY}.create`, title: 'Thêm kho', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ code: branchCodeInput, name: z.string().trim().min(1).max(200), org_unit_id: uidInput, parent_id: uidInput.optional(), address: z.string().trim().max(500).default(''), is_default: z.boolean().default(false) }),
  output: Out, expose: { http: { method: 'POST', path: PATH }, mcp: true },
  async handler(ctx, v) {
    await gate(ctx);
    await assertCodeFree(ctx.data.tx, ctx.tenant.id, AXIS, v.code);
    await assertBranch(ctx.data.tx, ctx.tenant.id, v.org_unit_id);
    if (v.parent_id) await assertParent(ctx.data.tx, ctx.tenant.id, v.parent_id, v.org_unit_id);
    await runValidators(KEY, 'catalog', v, { tenantId: ctx.tenant.id, op: 'create', tx: ctx.data.tx });
    if (v.is_default) await clearDefault(ctx.data.tx, ctx.tenant.id, v.org_unit_id);
    const id = newUid();
    const r = await any(ctx.data.tx).insertInto(TABLE).values({
      id, tenant_id: ctx.tenant.id, code: v.code, name: v.name, org_unit_id: v.org_unit_id, parent_id: v.parent_id ?? null, address: v.address, is_default: v.is_default, created_by: ctx.actor.id,
    }).returning([...COLS]).executeTakeFirstOrThrow() as Row;
    await openCode(ctx.data.tx, ctx.tenant.id, AXIS, id, v.code, ctx.actor.id);
    await after(ctx, id, 'create', 1, 'create');
    const twins = await caseTwins(ctx.data.tx, ctx.tenant.id, AXIS, v.code, id);
    return { ...toOut(r), ...(twins.length ? { case_twins: twins } : {}) };
  },
});

/** Sửa tên, địa chỉ, mặc định; đổi chi nhánh chỉ cho kho gốc chưa có kho con (kho con đi theo kho cha). */
export const updateWarehouse = defineAction({
  id: `${KEY}.update`, title: 'Sửa kho', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ id: uidInput, name: z.string().trim().min(1).max(200).optional(), address: z.string().trim().max(500).optional(), is_default: z.boolean().optional(), org_unit_id: uidInput.optional() }),
  output: Out, expose: { http: { method: 'PATCH', path: `${PATH}/:id` }, mcp: true },
  async handler(ctx, { id, ...v }) {
    await gate(ctx);
    const cur = await load(ctx.data.tx, ctx.tenant.id, id, true);
    if (cur.archived_at != null) throw Errors.conflict('Kho đã lưu trữ: khôi phục trước khi sửa');
    const next: Record<string, unknown> = {};
    if (v.name !== undefined && v.name !== cur.name) next.name = v.name;
    if (v.address !== undefined && v.address !== cur.address) next.address = v.address;
    let org = String(cur.org_unit_id);
    if (v.org_unit_id !== undefined && v.org_unit_id !== org) {
      if (cur.parent_id != null) throw Errors.validation('Kho con đi theo chi nhánh của kho cha — đổi kho cha thay vì đổi chi nhánh', { field: 'org_unit_id' });
      const child = await any(ctx.data.tx).selectFrom(TABLE).select('code').where('tenant_id', '=', ctx.tenant.id).where('parent_id', '=', id).executeTakeFirst();
      if (child) throw Errors.conflict(`Kho có kho con ${String(child.code)} — chuyển / lưu trữ kho con trước khi đổi chi nhánh`, { reason: 'HAS_CHILDREN' });
      await assertBranch(ctx.data.tx, ctx.tenant.id, v.org_unit_id);
      next.org_unit_id = org = v.org_unit_id;
      if (cur.is_default && v.is_default === undefined) next.is_default = false;
    }
    if (v.is_default !== undefined && v.is_default !== !!cur.is_default) next.is_default = v.is_default;
    if (!Object.keys(next).length) return toOut(cur);
    await runValidators(KEY, 'catalog', { ...next, id }, { tenantId: ctx.tenant.id, op: 'update', tx: ctx.data.tx });
    if (next.is_default === true) await clearDefault(ctx.data.tx, ctx.tenant.id, org);
    const r = await any(ctx.data.tx).updateTable(TABLE).set({ ...next, ...bump }).where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).returning([...COLS]).executeTakeFirstOrThrow() as Row;
    await after(ctx, id, 'update', Number(r.version), 'update', { changed: Object.fromEntries(Object.keys(next).map((k) => [k, [cur[k as keyof Row] ?? null, next[k] ?? null]])) });
    return toOut(r);
  },
});

export const recodeWarehouse = defineAction({
  id: `${KEY}.recode`, title: 'Đổi mã kho', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ id: uidInput, code: branchCodeInput }), output: Out, expose: { http: { method: 'POST', path: `${PATH}/:id/recode` }, mcp: true },
  async handler(ctx, { id, code }) {
    await gate(ctx);
    const cur = await load(ctx.data.tx, ctx.tenant.id, id, true);
    if (code === cur.code) return toOut(cur);
    await moveCode(ctx.data.tx, ctx.tenant.id, AXIS, id, code, ctx.actor.id);
    const r = await any(ctx.data.tx).updateTable(TABLE).set({ code, ...bump }).where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).returning([...COLS]).executeTakeFirstOrThrow() as Row;
    await after(ctx, id, 'recode', Number(r.version), 'update', { changed: { code: [String(cur.code), code] } });
    return toOut(r);
  },
});

export const archiveWarehouse = defineAction({
  id: `${KEY}.archive`, title: 'Lưu trữ kho', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ id: uidInput, restore: z.boolean().default(false) }), output: Out, expose: { http: { method: 'POST', path: `${PATH}/:id/archive` }, mcp: true },
  async handler(ctx, { id, restore }) {
    await gate(ctx);
    const cur = await load(ctx.data.tx, ctx.tenant.id, id, true);
    if (restore === (cur.archived_at == null)) throw Errors.conflict(restore ? 'Kho đang dùng — không cần khôi phục' : 'Kho đã lưu trữ');
    if (!restore) {
      const child = await any(ctx.data.tx).selectFrom(TABLE).select('code').where('tenant_id', '=', ctx.tenant.id).where('parent_id', '=', id).where('archived_at', 'is', null).executeTakeFirst();
      if (child) throw Errors.conflict(`Còn kho con ${String(child.code)} đang dùng — lưu trữ kho con trước`, { reason: 'HAS_CHILDREN' });
    } else {
      await assertBranch(ctx.data.tx, ctx.tenant.id, String(cur.org_unit_id));
      if (cur.parent_id != null) await assertParent(ctx.data.tx, ctx.tenant.id, String(cur.parent_id), String(cur.org_unit_id));
    }
    const r = await any(ctx.data.tx).updateTable(TABLE).set({ archived_at: restore ? null : sql`now()`, is_default: restore ? cur.is_default : false, ...bump })
      .where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).returning([...COLS]).executeTakeFirstOrThrow() as Row;
    await after(ctx, id, restore ? 'restore' : 'archive', Number(r.version), restore ? 'restore' : 'archive');
    return toOut(r);
  },
});

export const warehouseCodes = codeHistoryAction(KEY, 'kho', PART, AXIS, TABLE, PATH);
// [2026-11-29 04:19 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 D5 — tra kho theo {code, as_of}
export const resolveWarehouse = codeResolveAction(KEY, 'kho', PART, AXIS, TABLE, PATH);

// MD-5: chi nhánh đang có kho (chưa lưu trữ) thì không lưu trữ
registerCatalogReference('org_unit', PART, async (tx, tenantId, id) => {
  const r = await any(tx).selectFrom(TABLE).select('code').where('tenant_id', '=', tenantId).where('org_unit_id', '=', id).where('archived_at', 'is', null).executeTakeFirst();
  return r ? `kho ${String(r.code)}` : null;
});

export const WarehouseScreen = defineScreen({
  entity: KEY, views: ['list', 'form', 'detail'], searchable: ['name'], filters: ['org_unit_id', 'is_default'], columns: ['code', 'name', 'org_unit_id', 'is_default'],
  actions: [createWarehouse, updateWarehouse, recodeWarehouse, archiveWarehouse], export: true, activities: true, menu: { group: 'danh-muc', label: 'Kho', order: 40 },
});

export const warehousePart: CatalogPart = {
  part: PART, axis: AXIS, migrations: partMigrations('warehouse'), entities: [Warehouse], screens: [WarehouseScreen],
  actions: [createWarehouse, updateWarehouse, recodeWarehouse, archiveWarehouse, warehouseCodes, resolveWarehouse, ...Object.values(Warehouse.actions)],
};
