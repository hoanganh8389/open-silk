// @bizcity-layer P module-sdk
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-11-29 03:49 PM Johnny Chu - Chu Hoàng Anh] S005-CC-3 — module con catalog-partner: đối tác (khách / nhà cung cấp / cả hai) theo `code` + uid (ADR-P2 §1).
//   Không tự gộp theo tên / mã số thuế (ADR-P2 §8): mã duy nhất là luật duy nhất; trùng mã số thuế được, `catalog.partner.same-tax` chỉ BÁO để người dùng tự quyết.
//   Không có hạn mức nợ / điều khoản thanh toán / tài khoản (của kế toán). Khách đa kênh vẫn là contact của open-cake.
import { z } from 'zod';
import { sql, type Kysely } from 'kysely';
import { defineAction } from '@bizcity/module-sdk';
import { Errors } from '@bizcity/platform/core/errors';
import { defineEntity, field, logActivity, runValidators } from '@bizcity/platform/entity/entity';
import { defineScreen } from '@bizcity/platform/entity/screen';
import { CATALOG_READ, CATALOG_WRITE, assertNotReferenced, catalogGate, partMigrations, type CatalogPart, defineCatalogAxis } from './khung.js';
import { assertCodeFree, caseTwins, codeHistoryAction, codeInput, codeResolveAction, moveCode, newUid, openCode, uidInput } from './ma.js';

const PART = 'partner';
const AXIS = 'partner';
const KEY = 'catalog.partner';
const TABLE = 'cc_partners';
// [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4a — khai trục cho màn Chủ dữ liệu (tên gợi ý, entityType, tiền tố sự kiện, bản ghi để đề xuất ánh xạ)
defineCatalogAxis({ axis: AXIS, part: PART, label: 'Đối tác', key: KEY, table: TABLE, entityType: AXIS, idType: 'text', kindColumn: 'kind' });
const PATH = '/api/v1/catalog/partner';
export const PARTNER_KINDS = ['customer', 'supplier', 'both'] as const;
const TAX_RE = /^([0-9]{10}(-[0-9]{3})?)?$/;

export const Partner = defineEntity({
  key: KEY, label: 'Đối tác', class: 'master', storage: { table: TABLE }, lifecycle: 'archive', permissions: { read: CATALOG_READ }, path: PATH,
  fields: {
    code: field.code('Mã', { max: 40 }),
    name: field.text('Tên', { max: 300, search: true }),
    kind: field.enum('Loại', [...PARTNER_KINDS]),
    tax_code: field.text('Mã số thuế', { max: 14, default: '', search: true }),
    phone: field.text('Điện thoại', { max: 30, default: '', list: false }),
    email: field.text('Email', { max: 200, default: '', list: false }),
    address: field.text('Địa chỉ', { max: 500, default: '', list: false }),
    version: field.number('Phiên bản', { optional: true, list: false }),
  },
});

const any = (tx: unknown) => tx as Kysely<any>;
const COLS = ['id', 'code', 'name', 'kind', 'tax_code', 'phone', 'email', 'address', 'version', 'archived_at'] as const;
type Row = Record<(typeof COLS)[number], unknown>;
const Out = z.object({ id: z.string(), code: z.string(), name: z.string(), kind: z.string(), tax_code: z.string(), phone: z.string(), email: z.string(), address: z.string(), version: z.number(), archived: z.boolean(), case_twins: z.array(z.string()).optional() });
const toOut = (r: Row) => ({ id: String(r.id), code: String(r.code), name: String(r.name), kind: String(r.kind), tax_code: String(r.tax_code), phone: String(r.phone), email: String(r.email), address: String(r.address), version: Number(r.version), archived: r.archived_at != null });
const fields = {
  name: z.string().trim().min(1).max(300), kind: z.enum(PARTNER_KINDS), tax_code: z.string().trim().regex(TAX_RE, 'Mã số thuế 10 số, hoặc 10 số - 3 số'),
  phone: z.string().trim().max(30), email: z.union([z.literal(''), z.string().trim().email().max(200)]), address: z.string().trim().max(500),
};
const EDIT = ['name', 'kind', 'tax_code', 'phone', 'email', 'address'] as const;

async function load(tx: unknown, tenantId: string, id: string, lock = false): Promise<Row> {
  let q = any(tx).selectFrom(TABLE).select([...COLS]).where('tenant_id', '=', tenantId).where('id', '=', id);
  if (lock) q = q.forUpdate();
  const r = await q.executeTakeFirst();
  if (!r) throw Errors.notFound(`đối tác ${id}`);
  return r as Row;
}
type Ctx = { events: { emit: (t: string, d: Record<string, unknown>, o: { subject: string }) => Promise<unknown> }; data: { tx: unknown }; tenant: { id: string }; actor: { id: string } };
async function after(ctx: Ctx, id: string, op: string, version: number, kind: 'create' | 'update' | 'archive' | 'restore', data?: Record<string, unknown>) {
  await ctx.events.emit(`${KEY}.changed`, { id, op, version }, { subject: `${KEY}:${id}` });
  await logActivity(ctx.data.tx, ctx.tenant.id, KEY, id, kind, ctx.actor.id, data ? { data } : {});
}
const gate = (ctx: Ctx) => catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'write');
const bump = { version: sql`version + 1`, updated_at: sql`now()` };

export const createPartner = defineAction({
  id: `${KEY}.create`, title: 'Thêm đối tác', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ code: codeInput, name: fields.name, kind: fields.kind, tax_code: fields.tax_code.default(''), phone: fields.phone.default(''), email: fields.email.default(''), address: fields.address.default('') }),
  output: Out, expose: { http: { method: 'POST', path: PATH }, mcp: true },
  async handler(ctx, v) {
    await gate(ctx);
    await assertCodeFree(ctx.data.tx, ctx.tenant.id, AXIS, v.code);
    await runValidators(KEY, 'catalog', v, { tenantId: ctx.tenant.id, op: 'create', tx: ctx.data.tx });
    const id = newUid();
    const r = await any(ctx.data.tx).insertInto(TABLE).values({ id, tenant_id: ctx.tenant.id, ...v, created_by: ctx.actor.id }).returning([...COLS]).executeTakeFirstOrThrow() as Row;
    await openCode(ctx.data.tx, ctx.tenant.id, AXIS, id, v.code, ctx.actor.id);
    await after(ctx, id, 'create', 1, 'create');
    const twins = await caseTwins(ctx.data.tx, ctx.tenant.id, AXIS, v.code, id);
    return { ...toOut(r), ...(twins.length ? { case_twins: twins } : {}) };
  },
});

export const updatePartner = defineAction({
  id: `${KEY}.update`, title: 'Sửa đối tác', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ id: uidInput, name: fields.name.optional(), kind: fields.kind.optional(), tax_code: fields.tax_code.optional(), phone: fields.phone.optional(), email: fields.email.optional(), address: fields.address.optional() }),
  output: Out, expose: { http: { method: 'PATCH', path: `${PATH}/:id` }, mcp: true },
  async handler(ctx, { id, ...v }) {
    await gate(ctx);
    const cur = await load(ctx.data.tx, ctx.tenant.id, id, true);
    if (cur.archived_at != null) throw Errors.conflict('Đối tác đã lưu trữ: khôi phục trước khi sửa');
    const next: Record<string, unknown> = {};
    for (const k of EDIT) if (v[k] !== undefined && v[k] !== cur[k]) next[k] = v[k];
    if (!Object.keys(next).length) return toOut(cur);
    await runValidators(KEY, 'catalog', { ...next, id }, { tenantId: ctx.tenant.id, op: 'update', tx: ctx.data.tx });
    const r = await any(ctx.data.tx).updateTable(TABLE).set({ ...next, ...bump }).where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).returning([...COLS]).executeTakeFirstOrThrow() as Row;
    await after(ctx, id, 'update', Number(r.version), 'update', { changed: Object.fromEntries(Object.keys(next).map((k) => [k, [cur[k as keyof Row] ?? null, next[k] ?? null]])) });
    return toOut(r);
  },
});

export const recodePartner = defineAction({
  id: `${KEY}.recode`, title: 'Đổi mã đối tác', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ id: uidInput, code: codeInput }), output: Out, expose: { http: { method: 'POST', path: `${PATH}/:id/recode` }, mcp: true },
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

export const archivePartner = defineAction({
  id: `${KEY}.archive`, title: 'Lưu trữ đối tác', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ id: uidInput, restore: z.boolean().default(false) }), output: Out, expose: { http: { method: 'POST', path: `${PATH}/:id/archive` }, mcp: true },
  async handler(ctx, { id, restore }) {
    await gate(ctx);
    const cur = await load(ctx.data.tx, ctx.tenant.id, id, true);
    if (restore === (cur.archived_at == null)) throw Errors.conflict(restore ? 'Đối tác đang dùng — không cần khôi phục' : 'Đối tác đã lưu trữ');
    if (!restore) await assertNotReferenced(ctx.data.tx, ctx.tenant.id, AXIS, id);
    const r = await any(ctx.data.tx).updateTable(TABLE).set({ archived_at: restore ? null : sql`now()`, ...bump }).where('tenant_id', '=', ctx.tenant.id).where('id', '=', id)
      .returning([...COLS]).executeTakeFirstOrThrow() as Row;
    await after(ctx, id, restore ? 'restore' : 'archive', Number(r.version), restore ? 'restore' : 'archive');
    return toOut(r);
  },
});

/** `catalog.partner.same-tax` — đối tác khác đang dùng cùng mã số thuế. Chỉ báo (ADR-P2 §8: không tự gộp); gộp là thao tác của chủ, làm sau. */
export const sameTaxPartners = defineAction({
  id: `${KEY}.same-tax`, title: 'Đối tác cùng mã số thuế', permission: CATALOG_READ, effect: 'read', idempotency: 'natural',
  input: z.object({ tax_code: fields.tax_code.refine((t) => t !== '', 'Nhập mã số thuế'), except: uidInput.optional() }),
  output: z.object({ partners: z.array(z.object({ id: z.string(), code: z.string(), name: z.string() })) }),
  expose: { http: { method: 'GET', path: `${PATH}/same-tax` }, mcp: true, ai: 'read' },
  async handler(ctx, { tax_code, except }) {
    await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'read');
    let q = any(ctx.data.tx).selectFrom(TABLE).select(['id', 'code', 'name']).where('tenant_id', '=', ctx.tenant.id).where('tax_code', '=', tax_code).where('archived_at', 'is', null);
    if (except) q = q.where('id', '<>', except);
    return { partners: (await q.orderBy('code').limit(50).execute()).map((r) => ({ id: String(r.id), code: String(r.code), name: String(r.name) })) };
  },
});

export const partnerCodes = codeHistoryAction(KEY, 'đối tác', PART, AXIS, TABLE, PATH);
// [2026-11-29 04:19 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 D5 — tra đối tác theo {code, as_of} (PartnerRef)
export const resolvePartner = codeResolveAction(KEY, 'đối tác', PART, AXIS, TABLE, PATH);

export const PartnerScreen = defineScreen({
  entity: KEY, views: ['list', 'form', 'detail'], searchable: ['name', 'tax_code'], filters: ['kind'], columns: ['code', 'name', 'kind', 'tax_code'],
  actions: [createPartner, updatePartner, recodePartner, archivePartner], export: true, activities: true, menu: { group: 'danh-muc', label: 'Đối tác', order: 50 },
});

export const partnerPart: CatalogPart = {
  part: PART, axis: AXIS, migrations: partMigrations('partner'), entities: [Partner], screens: [PartnerScreen],
  actions: [createPartner, updatePartner, recodePartner, archivePartner, sameTaxPartners, partnerCodes, resolvePartner, ...Object.values(Partner.actions)],
};
