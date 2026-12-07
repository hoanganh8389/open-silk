// @bizcity-layer P module-sdk
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-11-29 03:49 PM Johnny Chu - Chu Hoàng Anh] S005-CC-3 — module con catalog-organization (MD-4): cây đơn vị pháp nhân → chi nhánh → phòng ban.
//   Khoá = uid (ADR-P2 §1), mã có phiên bản (recode + cc_code_history). Luật: pháp nhân là gốc (không có cha), đơn vị khác phải có cha; cha không "nhỏ" hơn con
//   (pháp nhân ≤ chi nhánh ≤ phòng ban); cây không vòng; loại không đổi; không lưu trữ khi còn đơn vị con hoặc chỗ khác đang dùng (kho — MD-5).
import { z } from 'zod';
import { sql, type Kysely } from 'kysely';
import { defineAction } from '@bizcity/module-sdk';
import { Errors } from '@bizcity/platform/core/errors';
import { defineEntity, field, logActivity, runValidators } from '@bizcity/platform/entity/entity';
import { defineScreen } from '@bizcity/platform/entity/screen';
import { CATALOG_READ, CATALOG_WRITE, assertNotReferenced, catalogGate, partMigrations, type CatalogPart, defineCatalogAxis } from './khung.js';
import { assertCodeFree, caseTwins, codeHistoryAction, codeInput, codeResolveAction, moveCode, newUid, openCode, uidInput, BRANCH_CODE_RE } from './ma.js';

const PART = 'organization';
const AXIS = 'org_unit';
const KEY = 'catalog.org-unit';
const TABLE = 'cc_org_units';
// [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4a — khai trục cho màn Chủ dữ liệu (tên gợi ý, entityType, tiền tố sự kiện, bản ghi để đề xuất ánh xạ)
defineCatalogAxis({ axis: AXIS, part: PART, label: 'Đơn vị', key: KEY, table: TABLE, entityType: AXIS, idType: 'text', kindColumn: 'kind' });
const PATH = '/api/v1/catalog/org-unit';
export const ORG_KINDS = ['legal_entity', 'branch', 'department'] as const;
const RANK: Record<string, number> = { legal_entity: 0, branch: 1, department: 2 };
const KIND_LABEL: Record<string, string> = { legal_entity: 'pháp nhân', branch: 'chi nhánh', department: 'phòng ban' };
const MAX_DEPTH = 16;

export const OrgUnit = defineEntity({
  key: KEY, label: 'Đơn vị', class: 'master', storage: { table: TABLE }, lifecycle: 'archive', permissions: { read: CATALOG_READ }, path: PATH,
  fields: {
    kind: field.enum('Loại', [...ORG_KINDS]),
    code: field.code('Mã', { max: 40 }),
    name: field.text('Tên', { max: 200, search: true }),
    parent_id: field.text('Thuộc', { optional: true, list: false }),
    version: field.number('Phiên bản', { optional: true, list: false }),
  },
});

const any = (tx: unknown) => tx as Kysely<any>;
const COLS = ['id', 'kind', 'code', 'name', 'parent_id', 'version', 'archived_at'] as const;
type Row = Record<(typeof COLS)[number], unknown>;
const Out = z.object({ id: z.string(), kind: z.string(), code: z.string(), name: z.string(), parent_id: z.string().nullable(), version: z.number(), archived: z.boolean(), case_twins: z.array(z.string()).optional() });
const toOut = (r: Row) => ({ id: String(r.id), kind: String(r.kind), code: String(r.code), name: String(r.name), parent_id: r.parent_id == null ? null : String(r.parent_id), version: Number(r.version), archived: r.archived_at != null });

export async function loadOrgUnit(tx: unknown, tenantId: string, id: string, lock = false): Promise<Row> {
  let q = any(tx).selectFrom(TABLE).select([...COLS]).where('tenant_id', '=', tenantId).where('id', '=', id);
  if (lock) q = q.forUpdate();
  const r = await q.executeTakeFirst();
  if (!r) throw Errors.notFound(`đơn vị ${id}`);
  return r as Row;
}
async function assertParent(tx: unknown, tenantId: string, kind: string, parentId: string | null | undefined, selfId?: string) {
  if (kind === 'legal_entity') { if (parentId) throw Errors.validation('Pháp nhân là gốc — không có đơn vị cha', { field: 'parent_id' }); return; }
  if (!parentId) throw Errors.validation(`${KIND_LABEL[kind]} cần đơn vị cha`, { field: 'parent_id' });
  const p = await any(tx).selectFrom(TABLE).select(['kind', 'archived_at']).where('tenant_id', '=', tenantId).where('id', '=', parentId).executeTakeFirst();
  if (!p) throw Errors.validation(`Không có đơn vị cha ${parentId}`, { field: 'parent_id' });
  if (p.archived_at != null) throw Errors.validation('Đơn vị cha đã lưu trữ', { field: 'parent_id' });
  if (RANK[String(p.kind)]! > RANK[kind]!) throw Errors.validation(`${KIND_LABEL[kind]} không đặt dưới ${KIND_LABEL[String(p.kind)]}`, { field: 'parent_id' });
  if (!selfId) return;
  let cur: string | null = parentId;
  for (let i = 0; cur && i <= MAX_DEPTH; i++) {
    if (cur === selfId) throw Errors.validation('Không đặt đơn vị dưới chính nó hoặc nhánh con (cây không vòng)', { field: 'parent_id' });
    const r: { parent_id: unknown } | undefined = await any(tx).selectFrom(TABLE).select('parent_id').where('tenant_id', '=', tenantId).where('id', '=', cur).executeTakeFirst();
    cur = r?.parent_id == null ? null : String(r.parent_id);
  }
  if (cur) throw Errors.validation(`Cây đơn vị sâu quá ${MAX_DEPTH} tầng`, { field: 'parent_id' });
}
// [2026-11-29 04:19 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 — mã chi nhánh theo spine branch_code
function assertBranchCode(kind: string, code: string) {
  if (kind === 'branch' && !BRANCH_CODE_RE.test(code)) throw Errors.validation('Mã chi nhánh 1–20 ký tự: chữ HOA, số, . _ - (spine branch_code)', { field: 'code' });
}
type Ctx = { events: { emit: (t: string, d: Record<string, unknown>, o: { subject: string }) => Promise<unknown> }; data: { tx: unknown }; tenant: { id: string }; actor: { id: string } };
async function after(ctx: Ctx, id: string, op: string, version: number, kind: 'create' | 'update' | 'archive' | 'restore', data?: Record<string, unknown>) {
  await ctx.events.emit(`${KEY}.changed`, { id, op, version }, { subject: `${KEY}:${id}` });
  await logActivity(ctx.data.tx, ctx.tenant.id, KEY, id, kind, ctx.actor.id, data ? { data } : {});
}
const gate = (ctx: Ctx) => catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'write');
const bump = { version: sql`version + 1`, updated_at: sql`now()` };

export const createOrgUnit = defineAction({
  id: `${KEY}.create`, title: 'Thêm đơn vị', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ kind: z.enum(ORG_KINDS), code: codeInput, name: z.string().trim().min(1).max(200), parent_id: uidInput.optional() }),
  output: Out, expose: { http: { method: 'POST', path: PATH }, mcp: true },
  async handler(ctx, v) {
    await gate(ctx);
    await assertCodeFree(ctx.data.tx, ctx.tenant.id, AXIS, v.code);
    // [2026-11-29 04:19 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 — chi nhánh lên dây bằng branch_code của spine (chữ HOA, ≤ 20)
    assertBranchCode(v.kind, v.code);
    await assertParent(ctx.data.tx, ctx.tenant.id, v.kind, v.parent_id);
    await runValidators(KEY, 'catalog', v, { tenantId: ctx.tenant.id, op: 'create', tx: ctx.data.tx });
    const id = newUid();
    const r = await any(ctx.data.tx).insertInto(TABLE).values({ id, tenant_id: ctx.tenant.id, kind: v.kind, code: v.code, name: v.name, parent_id: v.parent_id ?? null, created_by: ctx.actor.id })
      .returning([...COLS]).executeTakeFirstOrThrow() as Row;
    await openCode(ctx.data.tx, ctx.tenant.id, AXIS, id, v.code, ctx.actor.id);
    await after(ctx, id, 'create', 1, 'create');
    const twins = await caseTwins(ctx.data.tx, ctx.tenant.id, AXIS, v.code, id);
    return { ...toOut(r), ...(twins.length ? { case_twins: twins } : {}) };
  },
});

export const updateOrgUnit = defineAction({
  id: `${KEY}.update`, title: 'Sửa đơn vị', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ id: uidInput, name: z.string().trim().min(1).max(200).optional(), parent_id: uidInput.nullable().optional() }),
  output: Out, expose: { http: { method: 'PATCH', path: `${PATH}/:id` }, mcp: true },
  async handler(ctx, { id, ...v }) {
    await gate(ctx);
    const cur = await loadOrgUnit(ctx.data.tx, ctx.tenant.id, id, true);
    if (cur.archived_at != null) throw Errors.conflict('Đơn vị đã lưu trữ: khôi phục trước khi sửa');
    const next: Record<string, unknown> = {};
    if (v.name !== undefined && v.name !== cur.name) next.name = v.name;
    const curParent = cur.parent_id == null ? null : String(cur.parent_id);
    if (v.parent_id !== undefined && v.parent_id !== curParent) { await assertParent(ctx.data.tx, ctx.tenant.id, String(cur.kind), v.parent_id, id); next.parent_id = v.parent_id; }
    if (!Object.keys(next).length) return toOut(cur);
    await runValidators(KEY, 'catalog', { ...next, id }, { tenantId: ctx.tenant.id, op: 'update', tx: ctx.data.tx });
    const r = await any(ctx.data.tx).updateTable(TABLE).set({ ...next, ...bump }).where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).returning([...COLS]).executeTakeFirstOrThrow() as Row;
    await after(ctx, id, 'update', Number(r.version), 'update', { changed: Object.fromEntries(Object.keys(next).map((k) => [k, [cur[k as keyof Row] ?? null, next[k] ?? null]])) });
    return toOut(r);
  },
});

export const recodeOrgUnit = defineAction({
  id: `${KEY}.recode`, title: 'Đổi mã đơn vị', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ id: uidInput, code: codeInput }), output: Out, expose: { http: { method: 'POST', path: `${PATH}/:id/recode` }, mcp: true },
  async handler(ctx, { id, code }) {
    await gate(ctx);
    const cur = await loadOrgUnit(ctx.data.tx, ctx.tenant.id, id, true);
    if (code === cur.code) return toOut(cur);
    assertBranchCode(String(cur.kind), code);
    await moveCode(ctx.data.tx, ctx.tenant.id, AXIS, id, code, ctx.actor.id);
    const r = await any(ctx.data.tx).updateTable(TABLE).set({ code, ...bump }).where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).returning([...COLS]).executeTakeFirstOrThrow() as Row;
    await after(ctx, id, 'recode', Number(r.version), 'update', { changed: { code: [String(cur.code), code] } });
    return toOut(r);
  },
});

export const archiveOrgUnit = defineAction({
  id: `${KEY}.archive`, title: 'Lưu trữ đơn vị', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ id: uidInput, restore: z.boolean().default(false) }), output: Out, expose: { http: { method: 'POST', path: `${PATH}/:id/archive` }, mcp: true },
  async handler(ctx, { id, restore }) {
    await gate(ctx);
    const cur = await loadOrgUnit(ctx.data.tx, ctx.tenant.id, id, true);
    if (restore === (cur.archived_at == null)) throw Errors.conflict(restore ? 'Đơn vị đang dùng — không cần khôi phục' : 'Đơn vị đã lưu trữ');
    if (!restore) {
      const child = await any(ctx.data.tx).selectFrom(TABLE).select('code').where('tenant_id', '=', ctx.tenant.id).where('parent_id', '=', id).where('archived_at', 'is', null).executeTakeFirst();
      if (child) throw Errors.conflict(`Còn đơn vị con ${String(child.code)} đang dùng — lưu trữ hoặc chuyển con trước`, { reason: 'HAS_CHILDREN' });
      await assertNotReferenced(ctx.data.tx, ctx.tenant.id, AXIS, id);
    } else if (cur.parent_id != null) await assertParent(ctx.data.tx, ctx.tenant.id, String(cur.kind), String(cur.parent_id));
    const r = await any(ctx.data.tx).updateTable(TABLE).set({ archived_at: restore ? null : sql`now()`, ...bump }).where('tenant_id', '=', ctx.tenant.id).where('id', '=', id)
      .returning([...COLS]).executeTakeFirstOrThrow() as Row;
    await after(ctx, id, restore ? 'restore' : 'archive', Number(r.version), restore ? 'restore' : 'archive');
    return toOut(r);
  },
});

export const orgUnitCodes = codeHistoryAction(KEY, 'đơn vị', PART, AXIS, TABLE, PATH);
// [2026-11-29 04:19 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 D5 — tra đơn vị theo {code, as_of}
export const resolveOrgUnit = codeResolveAction(KEY, 'đơn vị', PART, AXIS, TABLE, PATH);

export const OrgUnitScreen = defineScreen({
  entity: KEY, views: ['list', 'form', 'detail'], searchable: ['name'], filters: ['kind'], columns: ['kind', 'code', 'name'],
  actions: [createOrgUnit, updateOrgUnit, recodeOrgUnit, archiveOrgUnit], export: true, activities: true, menu: { group: 'danh-muc', label: 'Cây đơn vị', order: 30 },
});

export const organizationPart: CatalogPart = {
  part: PART, axis: AXIS, migrations: partMigrations('organization'), entities: [OrgUnit], screens: [OrgUnitScreen],
  actions: [createOrgUnit, updateOrgUnit, recodeOrgUnit, archiveOrgUnit, orgUnitCodes, resolveOrgUnit, ...Object.values(OrgUnit.actions)],
};
