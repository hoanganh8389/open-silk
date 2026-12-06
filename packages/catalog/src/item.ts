// @bizcity-layer P module-sdk
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-11-29 03:39 PM Johnny Chu - Chu Hoàng Anh] S005-CC-2 — module con catalog-item (PHASE-005 · 30 §1): bảy trường lõi item_id · code · name · category · uom · brand · status.
//   MD-1 item_id = newId('item') (ULID), không xoá: draft → active → retired (ngừng; retired không quay lại). Biến thể: item_id riêng, parent_item_id một tầng.
//   MD-2 đổi mã (`catalog.item.recode`) đóng khoảng hiệu lực cũ, mở khoảng mới; mã từng thuộc mặt hàng khác không cấp lại.
//   MD-3 `uom` = ĐVT gốc tỷ lệ 1; ĐVT quy đổi ở module con uom; đổi ĐVT gốc bị chặn khi đã có ĐVT quy đổi.
//   MD-5 phân loại / thương hiệu đang được mặt hàng dùng thì không lưu trữ (registerCatalogReference). Mỗi ghi: validator Domain Extension, sự kiện, Hoạt động, phiên bản.
import { z } from 'zod';
import { sql, type Kysely } from 'kysely';
import { newId, resolveCodeAt } from '@bizcity/contracts';
import { defineAction } from '@bizcity/module-sdk';
import { Errors } from '@bizcity/platform/core/errors';
import { defineEntity, field, logActivity, runValidators } from '@bizcity/platform/entity/entity';
import { defineScreen } from '@bizcity/platform/entity/screen';
import { xlsxWorkbook } from '@bizcity/platform/core/xlsx';
import { dataAuthority } from '@bizcity/platform/core/master-data';
// [2026-12-05 08:05 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-2b — con trỏ loại vật phẩm (bizcity_item_lifecycle@1): loại sống ở registry trong tiến trình, CSDL chỉ giữ (type_key, type_version)
import { getItemType } from '@bizcity/platform/core/item-types';
import { itemTypeKeySchema, itemFieldNameSchema, itemFieldValueSchema } from '@bizcity/contracts';
import { CATALOG_READ, CATALOG_WRITE, catalogGate, partMigrations, registerCatalogReference, type CatalogPart, defineCatalogAxis } from './khung.js';

const PART = 'item';
const AXIS = 'item';
const KEY = 'catalog.item';
const TABLE = 'cc_items';
// [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4a — khai trục cho màn Chủ dữ liệu (tên gợi ý, entityType, tiền tố sự kiện, bản ghi để đề xuất ánh xạ)
defineCatalogAxis({ axis: AXIS, part: PART, label: 'Mặt hàng', key: KEY, table: TABLE, entityType: AXIS, idType: 'text' });
export const ITEM_STATUSES = ['draft', 'active', 'retired'] as const;
/** Chuyển trạng thái được phép (MD-1: ngừng là cuối, không xoá). */
const NEXT: Record<string, readonly string[]> = { draft: ['active', 'retired'], active: ['retired'], retired: [] };
// [2026-11-29 04:19 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 — khuôn spine 1.2: mã mặt hàng giữ nguyên chữ, có "/" (Q-ID-1); ULID ký tự đầu 0–7 (D1); ĐVT không khoảng trắng ≤ 20
const CODE_RE = /^[A-Za-z0-9_./-]{1,64}$/;
const ULID_RE = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const UOM_RE = /^\S{1,20}$/u;
export const CODE_KIND_RE = /^(sku|barcode|alias|external:[a-z0-9_.-]{1,32})$/;

export const Item = defineEntity({
  key: KEY, label: 'Mặt hàng', class: 'master', storage: { table: TABLE }, permissions: { read: CATALOG_READ },
  fields: {
    code: field.code('Mã', { max: 64 }),
    name: field.text('Tên', { max: 300, search: true }),
    category_id: field.text('Phân loại', { optional: true }),
    brand_id: field.text('Thương hiệu', { optional: true }),
    uom: field.text('ĐVT gốc', { max: 40 }),
    status: field.enum('Trạng thái', [...ITEM_STATUSES]),
    parent_item_id: field.text('Biến thể của', { optional: true, list: false }),
    version: field.number('Phiên bản', { optional: true, list: false }),
    // [2026-12-05 08:05 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-2b — loại vật phẩm + phiên bản loại đã gán (R-STD-UIF-8)
    type_key: field.text('Loại vật phẩm', { optional: true }),
    type_version: field.number('Phiên bản loại', { optional: true, list: false }),
  },
});

const any = (tx: unknown) => tx as Kysely<any>;
const COLS = ['id', 'code', 'name', 'category_id', 'brand_id', 'uom', 'status', 'parent_item_id', 'version', 'type_key', 'type_version'] as const;
type Row = Record<(typeof COLS)[number], unknown>;
const s = (v: unknown) => (v == null ? null : String(v));
const Out = z.object({ id: z.string(), code: z.string(), name: z.string(), category_id: z.string().nullable(), brand_id: z.string().nullable(), uom: z.string(), status: z.string(), parent_item_id: z.string().nullable(), version: z.number(), type_key: z.string().nullable(), type_version: z.number().nullable() });
const toOut = (r: Row) => ({ id: String(r.id), code: String(r.code), name: String(r.name), category_id: s(r.category_id), brand_id: s(r.brand_id), uom: String(r.uom), status: String(r.status), parent_item_id: s(r.parent_item_id), version: Number(r.version), type_key: s(r.type_key), type_version: r.type_version == null ? null : Number(r.type_version) });
const code = z.string().trim().regex(CODE_RE, 'Mã 1–64 ký tự: chữ, số, . _ - /');
const uomIn = z.string().trim().regex(UOM_RE, 'ĐVT 1–20 ký tự, không khoảng trắng');
const kindIn = z.string().regex(CODE_KIND_RE, 'Loại mã: sku, barcode, alias hoặc external:<nguồn>');
const today = () => sql`current_date`;
const catId = z.string().regex(/^\d{1,18}$/, 'id phân loại là số');
const itemId = z.string().regex(ULID_RE, 'item_id là ULID');

export async function loadItem(tx: unknown, tenantId: string, id: string, lock = false): Promise<Row> {
  let q = any(tx).selectFrom(TABLE).select([...COLS]).where('tenant_id', '=', tenantId).where('id', '=', id);
  if (lock) q = q.forUpdate();
  const r = await q.executeTakeFirst();
  if (!r) throw Errors.notFound(`mặt hàng ${id}`);
  return r as Row;
}
/** Phân loại tham chiếu: có thật, đang dùng, đúng loại (category: không phải brand; brand: kind brand). */
async function assertCategory(tx: unknown, tenantId: string, id: string, brand: boolean) {
  const field = brand ? 'brand_id' : 'category_id';
  const c = await any(tx).selectFrom('cc_categories').select(['kind', 'archived_at']).where('tenant_id', '=', tenantId).where('id', '=', id).executeTakeFirst();
  if (!c) throw Errors.validation(`Không có phân loại ${id}`, { field });
  if (c.archived_at != null) throw Errors.validation('Phân loại đã lưu trữ', { field });
  if (brand !== (c.kind === 'brand')) throw Errors.validation(brand ? 'Thương hiệu phải là phân loại loại "brand"' : 'Phân loại của mặt hàng không được là thương hiệu', { field });
}
/** MD-2 / ADR-0008 D4: (kind, mã) chưa từng thuộc mặt hàng khác trong đơn vị — kiểm cả lịch sử. */
async function assertCodeFree(tx: unknown, tenantId: string, c: string, itemIdSelf?: string, kind = 'sku') {
  let q = any(tx).selectFrom('cc_item_codes').select('item_id').where('tenant_id', '=', tenantId).where('kind', '=', kind).where('code', '=', c);
  if (itemIdSelf) q = q.where('item_id', '<>', itemIdSelf);
  const used = await q.executeTakeFirst();
  if (used) throw Errors.conflict(`Mã ${kind} ${c} đã cấp cho mặt hàng khác — mã không cấp lại (MD-2, ADR-0008 D4)`, { field: 'code', reason: 'CODE_TAKEN' });
}
/** UIF-OS-2b: loại phải đã đăng ký ở registry (không có ⇒ VALIDATION, không trỏ vào loại không tồn tại); trả phiên bản mới nhất lúc gán. */
function resolveType(typeKey: string): { type_key: string; type_version: number } {
  const t = getItemType(typeKey);
  if (!t) throw Errors.validation(`Loại vật phẩm ${typeKey} chưa đăng ký ở bản cài này`, { field: 'type_key', reason: 'TYPE_UNKNOWN' });
  return { type_key: typeKey, type_version: t.def.version };
}
async function assertParent(tx: unknown, tenantId: string, parentId: string) {
  const p = await any(tx).selectFrom(TABLE).select(['status', 'parent_item_id']).where('tenant_id', '=', tenantId).where('id', '=', parentId).executeTakeFirst();
  if (!p) throw Errors.validation(`Không có mặt hàng ${parentId}`, { field: 'parent_item_id' });
  if (p.status === 'retired') throw Errors.validation('Mặt hàng gốc đã ngừng', { field: 'parent_item_id' });
  if (p.parent_item_id != null) throw Errors.validation('Biến thể chỉ một tầng: chọn mặt hàng gốc, không chọn một biến thể', { field: 'parent_item_id' });
}
type Ctx = { events: { emit: (t: string, d: Record<string, unknown>, o: { subject: string }) => Promise<unknown> }; data: { tx: unknown }; tenant: { id: string }; actor: { id: string } };
async function after(ctx: Ctx, id: string, op: string, version: number, kind: 'create' | 'update', data?: Record<string, unknown>) {
  await ctx.events.emit(`${KEY}.changed`, { id, op, version }, { subject: `${KEY}:${id}` });
  await logActivity(ctx.data.tx, ctx.tenant.id, KEY, id, kind, ctx.actor.id, data ? { data } : {});
}

/** `catalog.item.create` — thêm mặt hàng (trạng thái draft hoặc active). */
export const createItem = defineAction({
  id: `${KEY}.create`, title: 'Thêm mặt hàng', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({
    code, name: z.string().trim().min(1).max(300), uom: uomIn, category_id: catId.optional(), brand_id: catId.optional(),
    status: z.enum(['draft', 'active']).default('draft'), parent_item_id: itemId.optional(), type_key: itemTypeKeySchema.optional(),
  }),
  output: Out, expose: { http: { method: 'POST', path: '/api/v1/catalog/item' }, mcp: true },
  async handler(ctx, v) {
    await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'write');
    await assertCodeFree(ctx.data.tx, ctx.tenant.id, v.code);
    if (v.category_id) await assertCategory(ctx.data.tx, ctx.tenant.id, v.category_id, false);
    if (v.brand_id) await assertCategory(ctx.data.tx, ctx.tenant.id, v.brand_id, true);
    if (v.parent_item_id) await assertParent(ctx.data.tx, ctx.tenant.id, v.parent_item_id);
    const typed = v.type_key ? resolveType(v.type_key) : { type_key: null, type_version: null };
    await runValidators(KEY, 'catalog', v, { tenantId: ctx.tenant.id, op: 'create', tx: ctx.data.tx });
    const id = newId('item');
    const r = await any(ctx.data.tx).insertInto(TABLE).values({
      id, tenant_id: ctx.tenant.id, code: v.code, name: v.name, uom: v.uom, category_id: v.category_id ?? null, brand_id: v.brand_id ?? null,
      status: v.status, parent_item_id: v.parent_item_id ?? null, ...typed, created_by: ctx.actor.id,
    }).returning([...COLS]).executeTakeFirstOrThrow() as Row;
    await any(ctx.data.tx).insertInto('cc_item_codes').values({ tenant_id: ctx.tenant.id, item_id: id, code: v.code, created_by: ctx.actor.id }).execute();
    await after(ctx, id, 'create', 1, 'create');
    return toOut(r);
  },
});

/** `catalog.item.update` — sửa tên, phân loại, thương hiệu, ĐVT gốc. Mã đổi bằng `recode`, trạng thái bằng `status`. */
export const updateItem = defineAction({
  id: `${KEY}.update`, title: 'Sửa mặt hàng', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ id: itemId, name: z.string().trim().min(1).max(300).optional(), uom: uomIn.optional(), category_id: catId.nullable().optional(), brand_id: catId.nullable().optional(), type_key: itemTypeKeySchema.nullable().optional() }),
  output: Out, expose: { http: { method: 'PATCH', path: '/api/v1/catalog/item/:id' }, mcp: true },
  async handler(ctx, { id, ...v }) {
    await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'write');
    const cur = await loadItem(ctx.data.tx, ctx.tenant.id, id, true);
    if (cur.status === 'retired') throw Errors.conflict('Mặt hàng đã ngừng — không sửa (MD-1)');
    const next: Record<string, unknown> = {};
    if (v.name !== undefined && v.name !== cur.name) next.name = v.name;
    if (v.category_id !== undefined && v.category_id !== s(cur.category_id)) { if (v.category_id) await assertCategory(ctx.data.tx, ctx.tenant.id, v.category_id, false); next.category_id = v.category_id; }
    if (v.brand_id !== undefined && v.brand_id !== s(cur.brand_id)) { if (v.brand_id) await assertCategory(ctx.data.tx, ctx.tenant.id, v.brand_id, true); next.brand_id = v.brand_id; }
    // UIF-OS-2b: gán / đổi / bỏ loại chỉ khi còn nháp — mặt hàng đã dùng (active) giữ loại + phiên bản đã ghim để chứng từ cũ đọc được (R-STD-UIF-8)
    if (v.type_key !== undefined && v.type_key !== s(cur.type_key)) {
      if (cur.status !== 'draft') throw Errors.conflict('Mặt hàng đã dùng — không đổi loại vật phẩm; tạo mặt hàng mới (R-STD-UIF-8)', { field: 'type_key', reason: 'TYPE_LOCKED' });
      Object.assign(next, v.type_key === null ? { type_key: null, type_version: null } : resolveType(v.type_key));
    }
    if (v.uom !== undefined && v.uom !== cur.uom) {
      const conv = await hasUnits(ctx.data.tx, ctx.tenant.id, id);
      if (conv) throw Errors.conflict(`Đã có ĐVT quy đổi (${conv}) tính theo ĐVT gốc ${String(cur.uom)} — không đổi ĐVT gốc (MD-3)`, { field: 'uom', reason: 'HAS_UNITS' });
      next.uom = v.uom;
    }
    if (!Object.keys(next).length) return toOut(cur);
    await runValidators(KEY, 'catalog', { ...next, id }, { tenantId: ctx.tenant.id, op: 'update', tx: ctx.data.tx });
    const r = await any(ctx.data.tx).updateTable(TABLE).set({ ...next, version: sql`version + 1`, updated_at: sql`now()` })
      .where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).returning([...COLS]).executeTakeFirstOrThrow() as Row;
    const changed = Object.fromEntries(Object.keys(next).map((k) => [k, [s(cur[k as keyof Row]), next[k] ?? null]]));
    await after(ctx, id, 'update', Number(r.version), 'update', { changed });
    return toOut(r);
  },
});

/** `catalog.item.recode` — đổi mã (MD-2): đóng khoảng hiệu lực của mã cũ, mở mã mới. */
export const recodeItem = defineAction({
  id: `${KEY}.recode`, title: 'Đổi mã mặt hàng', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ id: itemId, code }), output: Out, expose: { http: { method: 'POST', path: '/api/v1/catalog/item/:id/recode' }, mcp: true },
  async handler(ctx, { id, code: c }) {
    await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'write');
    const cur = await loadItem(ctx.data.tx, ctx.tenant.id, id, true);
    if (cur.status === 'retired') throw Errors.conflict('Mặt hàng đã ngừng — không đổi mã (MD-1)');
    if (c === cur.code) return toOut(cur);
    await assertCodeFree(ctx.data.tx, ctx.tenant.id, c, id);
    // [2026-11-29 04:19 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 — đóng mã sku cũ theo ngày (khoảng [from, to) — đổi trong ngày cấp thì khoảng rỗng, vẫn giữ để truy nguồn gốc)
    await any(ctx.data.tx).updateTable('cc_item_codes').set({ valid_to: today() }).where('tenant_id', '=', ctx.tenant.id).where('item_id', '=', id).where('kind', '=', 'sku').where('valid_to', 'is', null).execute();
    await any(ctx.data.tx).insertInto('cc_item_codes').values({ tenant_id: ctx.tenant.id, item_id: id, code: c, created_by: ctx.actor.id }).execute();
    const r = await any(ctx.data.tx).updateTable(TABLE).set({ code: c, version: sql`version + 1`, updated_at: sql`now()` })
      .where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).returning([...COLS]).executeTakeFirstOrThrow() as Row;
    await after(ctx, id, 'recode', Number(r.version), 'update', { changed: { code: [String(cur.code), c] } });
    return toOut(r);
  },
});

/** `catalog.item.status` — draft → active → retired (ngừng là cuối; MD-1 không xoá). Ngừng mặt hàng gốc khi còn biến thể đang dùng bị chặn. */
export const setItemStatus = defineAction({
  id: `${KEY}.status`, title: 'Đổi trạng thái mặt hàng', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ id: itemId, status: z.enum(ITEM_STATUSES) }), output: Out, expose: { http: { method: 'POST', path: '/api/v1/catalog/item/:id/status' }, mcp: true },
  async handler(ctx, { id, status }) {
    await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'write');
    const cur = await loadItem(ctx.data.tx, ctx.tenant.id, id, true);
    if (!NEXT[String(cur.status)]!.includes(status)) throw Errors.conflict(`Không chuyển ${String(cur.status)} → ${status} (được: ${NEXT[String(cur.status)]!.join(', ') || 'không có — đã ngừng'})`, { reason: 'BAD_TRANSITION' });
    if (status === 'retired') {
      const v = await any(ctx.data.tx).selectFrom(TABLE).select('code').where('tenant_id', '=', ctx.tenant.id).where('parent_item_id', '=', id).where('status', '<>', 'retired').executeTakeFirst();
      if (v) throw Errors.conflict(`Còn biến thể ${String(v.code)} đang dùng — ngừng biến thể trước`, { reason: 'IN_USE' });
    }
    const r = await any(ctx.data.tx).updateTable(TABLE).set({ status, retired_at: status === 'retired' ? sql`now()` : null, version: sql`version + 1`, updated_at: sql`now()` })
      .where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).returning([...COLS]).executeTakeFirstOrThrow() as Row;
    await after(ctx, id, status, Number(r.version), 'update', { changed: { status: [String(cur.status), status] } });
    return toOut(r);
  },
});

/** `catalog.item.codes` — lịch sử mã (MD-2). */
export const itemCodes = defineAction({
  id: `${KEY}.codes`, title: 'Lịch sử mã mặt hàng', permission: CATALOG_READ, effect: 'read', idempotency: 'natural',
  input: z.object({ id: itemId }), output: z.object({ codes: z.array(z.object({ kind: z.string(), code: z.string(), validFrom: z.string(), validTo: z.string().nullable() })) }),
  expose: { http: { method: 'GET', path: '/api/v1/catalog/item/:id/codes' }, mcp: true, ai: 'read' },
  async handler(ctx, { id }) {
    await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'read');
    await loadItem(ctx.data.tx, ctx.tenant.id, id);
    const rows = await any(ctx.data.tx).selectFrom('cc_item_codes').select(['kind', 'code', sql<string>`valid_from::text`.as('vf'), sql<string | null>`valid_to::text`.as('vt')])
      .where('tenant_id', '=', ctx.tenant.id).where('item_id', '=', id).orderBy('id').execute();
    return { codes: rows.map((r) => ({ kind: String(r.kind), code: String(r.code), validFrom: String(r.vf), validTo: r.vt == null ? null : String(r.vt) })) };
  },
});

// [2026-11-29 04:19 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 D2 — mã phụ (barcode / alias / external:*) mở và đóng theo ngày; sku đổi bằng recode
/** `catalog.item.code-add` — thêm mã phụ cho mặt hàng (sku đổi bằng recode). */
export const addItemCode = defineAction({
  id: `${KEY}.code-add`, title: 'Thêm mã phụ mặt hàng', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ id: itemId, kind: kindIn.refine((k) => k !== 'sku', 'Mã sku đổi bằng recode'), code }),
  output: z.object({ ok: z.boolean() }), expose: { http: { method: 'POST', path: '/api/v1/catalog/item/:id/codes' }, mcp: true },
  async handler(ctx, { id, kind, code: c }) {
    await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'write');
    const cur = await loadItem(ctx.data.tx, ctx.tenant.id, id, true);
    if (cur.status === 'retired') throw Errors.conflict('Mặt hàng đã ngừng — không thêm mã (MD-1)');
    const open = await any(ctx.data.tx).selectFrom('cc_item_codes').select('item_id').where('tenant_id', '=', ctx.tenant.id).where('kind', '=', kind).where('code', '=', c).where('valid_to', 'is', null).executeTakeFirst();
    if (open && String(open.item_id) === id) return { ok: true };
    await assertCodeFree(ctx.data.tx, ctx.tenant.id, c, id, kind);
    await any(ctx.data.tx).insertInto('cc_item_codes').values({ tenant_id: ctx.tenant.id, item_id: id, kind, code: c, created_by: ctx.actor.id }).execute();
    await after(ctx, id, 'code-add', Number(cur.version), 'update', { code: { kind, code: c, op: 'add' } });
    return { ok: true };
  },
});

/** `catalog.item.code-close` — thôi dùng một mã phụ (đóng khoảng hiệu lực; mã vẫn thuộc mặt hàng này mãi — D4). */
export const closeItemCode = defineAction({
  id: `${KEY}.code-close`, title: 'Thôi dùng mã phụ mặt hàng', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ id: itemId, kind: kindIn.refine((k) => k !== 'sku', 'Mặt hàng luôn có một sku — đổi bằng recode'), code }),
  output: z.object({ ok: z.boolean() }), expose: { http: { method: 'POST', path: '/api/v1/catalog/item/:id/codes/close' }, mcp: true },
  async handler(ctx, { id, kind, code: c }) {
    await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'write');
    const cur = await loadItem(ctx.data.tx, ctx.tenant.id, id, true);
    const r = await any(ctx.data.tx).updateTable('cc_item_codes').set({ valid_to: today() })
      .where('tenant_id', '=', ctx.tenant.id).where('item_id', '=', id).where('kind', '=', kind).where('code', '=', c).where('valid_to', 'is', null).executeTakeFirst();
    if (!Number(r.numUpdatedRows ?? 0)) throw Errors.notFound(`mã ${kind} ${c} đang dùng của mặt hàng`);
    await after(ctx, id, 'code-close', Number(cur.version), 'update', { code: { kind, code: c, op: 'close' } });
    return { ok: true };
  },
});

/**
 * `catalog.item.resolve` — truy nguồn gốc (ADR-0008 D5): (kind, mã, ngày) ⇒ đúng một mặt hàng (D4 bảo đảm), mã sku hôm nay, khoảng hiệu lực của mã được hỏi,
 * mã có đang dùng tại ngày đó không, chủ dữ liệu (instance + epoch). Trả cả `ref` dạng ItemRef của spine ({id, code}) để gửi app khác.
 */
export const resolveItem = defineAction({
  id: `${KEY}.resolve`, title: 'Tra mặt hàng theo mã và ngày', permission: CATALOG_READ, effect: 'read', idempotency: 'natural',
  input: z.object({ code, kind: kindIn.default('sku'), as_of: z.string().date().optional() }),
  output: z.object({
    status: z.enum(['current', 'superseded', 'not_yet', 'not_found']), item: Out.nullable(), ref: z.object({ id: z.string(), code: z.string() }).nullable(),
    asked: z.object({ kind: z.string(), code: z.string(), validFrom: z.string(), validTo: z.string().nullable() }).nullable(),
    owner: z.object({ instance: z.string(), epoch: z.number(), state: z.string() }).nullable(),
  }),
  expose: { http: { method: 'GET', path: '/api/v1/catalog/item/resolve' }, mcp: true, ai: 'read' },
  async handler(ctx, { code: c, kind, as_of }) {
    await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'read');
    const rows = await any(ctx.data.tx).selectFrom('cc_item_codes').select(['item_id', sql<string>`valid_from::text`.as('vf'), sql<string | null>`valid_to::text`.as('vt')])
      .where('tenant_id', '=', ctx.tenant.id).where('kind', '=', kind).where('code', '=', c).orderBy('id').execute();
    if (!rows.length) return { status: 'not_found' as const, item: null, ref: null, asked: null, owner: null };
    const day = as_of ?? String((await sql<{ d: string }>`SELECT current_date::text AS d`.execute(ctx.data.tx as never)).rows[0]!.d);
    // [2026-11-30 05:56 PM Johnny Chu - Chu Hoàng Anh] S007-T-6 — một bản luật tra mã (resolveCodeAt + vector chung); trước đây ngày rơi vào khoảng mã tạm ngừng thì lấy dòng cuối (có thể là khoảng tương lai)
    const at = resolveCodeAt(rows.map((r) => ({ ref: r, validFrom: String(r.vf), validTo: r.vt == null ? null : String(r.vt) })), day);
    if (at.status === 'conflict') throw Errors.conflict(`Mã ${c} trỏ tới hơn một mặt hàng tại ${day} — mã bị cấp lại (ADR-0008 D4), cần gộp có duyệt`, { code: c, as_of: day });
    const pick = at.range!.ref;
    const status = at.status as 'current' | 'superseded' | 'not_yet';
    const item = toOut(await loadItem(ctx.data.tx, ctx.tenant.id, String(pick.item_id)));
    const a = await dataAuthority.get(ctx.data.tx as never, ctx.tenant.id, AXIS);
    return {
      status, item, ref: { id: item.id, code: item.code }, asked: { kind, code: c, validFrom: String(pick.vf), validTo: pick.vt == null ? null : String(pick.vt) },
      owner: a ? { instance: a.ownerInstance, epoch: a.epoch, state: a.state } : null,
    };
  },
});

// ĐVT quy đổi thuộc module con uom; mặt hàng chỉ hỏi "có chưa" để chặn đổi ĐVT gốc — bảng chỉ có khi instance chọn uom.
let unitsProbe: ((tx: unknown, tenantId: string, id: string) => Promise<string | null>) | null = null;
export const setUnitsProbe = (f: typeof unitsProbe) => { unitsProbe = f; };
const hasUnits = (tx: unknown, tenantId: string, id: string) => (unitsProbe ? unitsProbe(tx, tenantId, id) : Promise.resolve(null));

// MD-5: phân loại / thương hiệu đang được mặt hàng (chưa ngừng) dùng thì không lưu trữ.
registerCatalogReference('category', PART, async (tx, tenantId, id) => {
  const r = await any(tx).selectFrom(TABLE).select('code').where('tenant_id', '=', tenantId).where('status', '<>', 'retired')
    .where((eb) => eb.or([eb('category_id', '=', id), eb('brand_id', '=', id)])).executeTakeFirst();
  return r ? `mặt hàng ${String(r.code)}` : null;
});

// [2026-12-06 01:37 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-5 — trường tuỳ biến THEO LOẠI của mặt hàng: khai trong loại (`fields`), giá trị ở entity_field_values (đã có, không bảng mới), đọc theo loại + phiên bản ĐÃ GHIM của mặt hàng.
//   Không tiền / quan hệ (UIF-R07). Trường bắt buộc không xoá được; thiếu thì `missing_required` nói rõ (màn hiện, không đoán). Mặt hàng đã ngừng không sửa (MD-1).
const FIELD_PREFIX = 'type.';
const FieldOut = z.object({ name: z.string(), label: z.string(), kind: z.string(), required: z.boolean(), max: z.number().optional(), values: z.array(z.string()).optional(), value: z.union([z.string(), z.boolean(), z.null()]) });
const FieldsOut = z.object({ item_id: z.string(), type_key: z.string().nullable(), type_version: z.number().nullable(), fields: z.array(FieldOut), missing_required: z.array(z.string()) });
async function fieldsOf(tx: unknown, tenantId: string, cur: Row): Promise<z.infer<typeof FieldsOut>> {
  const typeKey = s(cur.type_key); const ver = cur.type_version == null ? null : Number(cur.type_version);
  if (!typeKey || ver == null) return { item_id: String(cur.id), type_key: null, type_version: null, fields: [], missing_required: [] };
  const t = getItemType(typeKey, ver);
  if (!t) throw Errors.conflict(`Loại ${typeKey} v${ver} của mặt hàng chưa nạp ở bản cài này — không đọc được trường tuỳ biến (nạp lại loại đúng phiên bản)`, { reason: 'TYPE_NOT_LOADED', type_key: typeKey, type_version: ver });
  const names = Object.keys(t.fields);
  const rows = names.length ? await any(tx).selectFrom('entity_field_values').select(['field', 'value']).where('tenant_id', '=', tenantId).where('entity_type', '=', KEY).where('entity_id', '=', String(cur.id)).where('scope_type', '=', 'tenant').where('field', 'in', names.map((n) => FIELD_PREFIX + n)).execute() as { field: string; value: unknown }[] : [];
  const byName = new Map(rows.map((x) => [x.field.slice(FIELD_PREFIX.length), x.value]));
  const fields = names.map((n) => { const f = t.fields[n]!; const v = byName.get(n); return { name: n, label: f.label, kind: f.kind, required: f.required === true, ...(f.max ? { max: f.max } : {}), ...(f.values ? { values: f.values } : {}), value: (v === undefined || v === null ? null : v) as string | boolean | null }; });
  return { item_id: String(cur.id), type_key: typeKey, type_version: ver, fields, missing_required: fields.filter((f) => f.required && f.value === null).map((f) => f.name) };
}
// [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-5b — một bản luật kiểm + ghi trường tuỳ biến cho cả ghi từng mặt hàng lẫn nhập hàng loạt (không hai bản luật).
type FieldClean = Record<string, string | boolean | null>;
function cleanFieldValues(t: NonNullable<ReturnType<typeof getItemType>>, typeKey: string, values: Record<string, string | boolean | null>): FieldClean {
  const clean: FieldClean = {};
  for (const [n, v] of Object.entries(values)) {
    const f = t.fields[n];
    if (!f) throw Errors.validation(`${n} không phải trường của loại ${typeKey} v${t.def.version}`, { field: n, reason: 'FIELD_UNKNOWN' });
    if (v === null) { if (f.required) throw Errors.validation(`${f.label} là trường bắt buộc — không xoá`, { field: n, reason: 'FIELD_REQUIRED' }); clean[n] = null; continue; }
    const p = itemFieldValueSchema(f).safeParse(v);
    if (!p.success) throw Errors.validation(`${f.label}: ${p.error.issues[0]?.message ?? 'không hợp lệ'}`, { field: n, reason: 'FIELD_INVALID' });
    clean[n] = p.data as string | boolean;
  }
  return clean;
}
async function writeFieldValues(ctx: { tenant: { id: string }; actor: { id: string }; data: { tx: unknown } }, id: string, clean: FieldClean): Promise<void> {
  for (const [n, v] of Object.entries(clean)) {
    const where = (q: any) => q.where('tenant_id', '=', ctx.tenant.id).where('entity_type', '=', KEY).where('entity_id', '=', id).where('field', '=', FIELD_PREFIX + n).where('scope_type', '=', 'tenant').where('scope_id', '=', '');
    if (v === null) { await where(any(ctx.data.tx).deleteFrom('entity_field_values')).execute(); continue; }
    await any(ctx.data.tx).insertInto('entity_field_values')
      .values({ tenant_id: ctx.tenant.id, entity_type: KEY, entity_id: id, field: FIELD_PREFIX + n, scope_type: 'tenant', scope_id: '', value: JSON.stringify(v), updated_by: ctx.actor.id })
      .onConflict((oc: any) => oc.columns(['tenant_id', 'entity_type', 'entity_id', 'field', 'scope_type', 'scope_id']).doUpdateSet({ value: JSON.stringify(v), updated_by: ctx.actor.id, updated_at: sql`now()` })).execute();
  }
}
export const itemFields = defineAction({
  id: `${KEY}.fields`, title: 'Trường tuỳ biến của mặt hàng', permission: CATALOG_READ, effect: 'read', idempotency: 'natural',
  description: 'Trường tuỳ biến theo loại (đã ghim phiên bản) của một mặt hàng: nhãn, kiểu, bắt buộc, giá trị hiện có, và danh sách trường bắt buộc còn thiếu. Không loại ⇒ rỗng.',
  input: z.object({ id: itemId }), output: FieldsOut, expose: { http: { method: 'GET', path: '/api/v1/catalog/item/:id/fields' }, mcp: true, ai: 'read' },
  async handler(ctx, { id }) { await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'read'); return fieldsOf(ctx.data.tx, ctx.tenant.id, await loadItem(ctx.data.tx, ctx.tenant.id, id)); },
});
export const setItemFields = defineAction({
  id: `${KEY}.fields.set`, title: 'Ghi trường tuỳ biến của mặt hàng', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  description: 'Ghi một phần trường tuỳ biến theo loại của mặt hàng; null = xoá (trừ trường bắt buộc). Trường không thuộc loại đã ghim bị từ chối.',
  input: z.object({ id: itemId, values: z.record(itemFieldNameSchema, z.union([z.string(), z.boolean(), z.null()])).refine((o) => Object.keys(o).length > 0, 'cần ít nhất một trường') }),
  output: FieldsOut, expose: { http: { method: 'PUT', path: '/api/v1/catalog/item/:id/fields' }, mcp: true, ai: 'propose' },
  async handler(ctx, { id, values }) {
    await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'write');
    const cur = await loadItem(ctx.data.tx, ctx.tenant.id, id, true);
    if (cur.status === 'retired') throw Errors.conflict('Mặt hàng đã ngừng — không sửa (MD-1)');
    const typeKey = s(cur.type_key);
    if (!typeKey) throw Errors.conflict('Mặt hàng chưa có loại vật phẩm — gán loại trước khi ghi trường tuỳ biến', { reason: 'NO_TYPE' });
    const t = getItemType(typeKey, Number(cur.type_version));
    if (!t) throw Errors.conflict(`Loại ${typeKey} v${String(cur.type_version)} chưa nạp ở bản cài này`, { reason: 'TYPE_NOT_LOADED' });
    const clean = cleanFieldValues(t, typeKey, values);
    await writeFieldValues(ctx, id, clean);
    await after(ctx, id, 'fields', Number(cur.version), 'update', { fields: Object.keys(clean) });
    return fieldsOf(ctx.data.tx, ctx.tenant.id, cur);
  },
});

// [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-5b — cột danh sách + xuất + nhập hàng loạt từ trường tuỳ biến THEO LOẠI.
//   Cột của một loại = trường của phiên bản MỚI NHẤT đã nạp; mặt hàng ghim bản cũ hơn chỉ có ô trống ở trường thêm sau (bản mới chỉ được THÊM trường). Không tiền (UIF-R07).
//   Nhập: tất cả hoặc không gì (một dòng sai ⇒ không ghi dòng nào), chạy thử mặc định; ô trống = bỏ qua (xoá phải ghi rõ null qua catalog.item.fields.set).
const FIELDS_PAGE_MAX = 200; const FIELDS_EXPORT_MAX = 2000; const FIELDS_IMPORT_MAX = 500;
const typeKeyIn = itemTypeKeySchema;
const ColOut = z.object({ name: z.string(), label: z.string(), kind: z.string(), required: z.boolean() });
const RowOut = z.object({ item_id: z.string(), code: z.string(), name: z.string(), status: z.string(), type_version: z.number(), values: z.record(z.string(), z.union([z.string(), z.boolean(), z.null()])) });
async function fieldsTable(ctx: { tenant: { id: string }; data: { tx: unknown } }, typeKey: string, after: string | null, limit: number) {
  const t = getItemType(typeKey);
  if (!t) throw Errors.notFound(`loại ${typeKey} (chưa nạp ở bản cài này)`);
  const names = Object.keys(t.fields);
  const columns = names.map((n) => ({ name: n, label: t.fields[n]!.label, kind: t.fields[n]!.kind, required: t.fields[n]!.required === true }));
  let q = any(ctx.data.tx).selectFrom(TABLE).select(['id', 'code', 'name', 'status', 'type_version']).where('tenant_id', '=', ctx.tenant.id).where('type_key', '=', typeKey).orderBy('id').limit(limit + 1);
  if (after) q = q.where('id', '>', after);
  const items = (await q.execute()) as Row[];
  const page = items.slice(0, limit);
  const ids = page.map((r) => String(r.id));
  const vals = ids.length && names.length ? await any(ctx.data.tx).selectFrom('entity_field_values').select(['entity_id', 'field', 'value']).where('tenant_id', '=', ctx.tenant.id).where('entity_type', '=', KEY).where('entity_id', 'in', ids).where('scope_type', '=', 'tenant').where('scope_id', '=', '').where('field', 'in', names.map((n) => FIELD_PREFIX + n)).execute() : [];
  const by = new Map<string, Map<string, string | boolean>>();
  for (const v of vals as any[]) { const m = by.get(String(v.entity_id)) ?? new Map(); m.set(String(v.field).slice(FIELD_PREFIX.length), typeof v.value === 'string' || typeof v.value === 'boolean' ? v.value : JSON.parse(String(v.value))); by.set(String(v.entity_id), m); }
  const rows = page.map((r) => ({ item_id: String(r.id), code: String(r.code), name: String(r.name), status: String(r.status), type_version: Number(r.type_version), values: Object.fromEntries(names.map((n) => [n, by.get(String(r.id))?.get(n) ?? null])) }));
  return { type_key: typeKey, type_version: t.def.version, columns, rows, next_cursor: items.length > limit ? ids[ids.length - 1]! : null };
}
export const itemFieldsTable = defineAction({
  id: `${KEY}.fields.table`, title: 'Bảng trường tuỳ biến theo loại', permission: CATALOG_READ, effect: 'read', idempotency: 'natural',
  description: 'Mặt hàng của MỘT loại kèm cột trường tuỳ biến (bản mới nhất của loại đã nạp). Phân trang keyset theo item_id; trường chưa có giá trị = null.',
  input: z.object({ type_key: typeKeyIn, cursor: z.string().regex(ULID_RE).optional(), limit: z.coerce.number().int().min(1).max(FIELDS_PAGE_MAX).default(50) }),
  output: z.object({ type_key: z.string(), type_version: z.number(), columns: z.array(ColOut), rows: z.array(RowOut), next_cursor: z.string().nullable() }),
  expose: { http: { method: 'GET', path: '/api/v1/catalog/item/fields-table' }, mcp: true, ai: 'read' },
  async handler(ctx, i) { await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'read'); return fieldsTable(ctx, i.type_key, i.cursor ?? null, i.limit); },
});
export const exportItemFields = defineAction({
  id: `${KEY}.fields.export`, title: 'Xuất trường tuỳ biến (.xlsx)', permission: CATALOG_READ, effect: 'read', idempotency: 'natural',
  description: `Xuất mặt hàng của một loại + trường tuỳ biến ra .xlsx (tối đa ${FIELDS_EXPORT_MAX} dòng; nhiều hơn ⇒ lỗi, dùng fields.table phân trang). Cột đầu: Mã, Tên; tệp dùng lại để nhập (fields.import khớp theo Mã).`,
  input: z.object({ type_key: typeKeyIn }),
  output: z.object({ filename: z.string(), contentType: z.string(), content: z.string(), encoding: z.literal('base64'), rows: z.number(), columns: z.array(ColOut) }),
  expose: { http: { method: 'GET', path: '/api/v1/catalog/item/fields-export' }, mcp: false, ai: 'deny' },
  async handler(ctx, { type_key }) {
    await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'read');
    const all: z.infer<typeof RowOut>[] = []; let cur: string | null = null; let cols: z.infer<typeof ColOut>[] = [];
    do {
      const p: Awaited<ReturnType<typeof fieldsTable>> = await fieldsTable(ctx, type_key, cur, FIELDS_PAGE_MAX); cols = p.columns; all.push(...p.rows); cur = p.next_cursor;
      if (all.length > FIELDS_EXPORT_MAX) throw Errors.validation(`Quá ${FIELDS_EXPORT_MAX} mặt hàng — dùng catalog.item.fields.table phân trang`, { reason: 'EXPORT_TOO_BIG' });
    } while (cur);
    const book = xlsxWorkbook({ sheet: type_key, columns: [{ label: 'Mã *', kind: 'text' as const }, { label: 'Tên', kind: 'text' as const }, ...cols.map((c) => ({ label: c.required ? `${c.label} *` : c.label, kind: 'text' as const }))],
      rows: all.map((r) => [r.code, r.name, ...cols.map((c) => { const v = r.values[c.name]; return v === null ? '' : typeof v === 'boolean' ? (v ? 'true' : 'false') : v; })]) });
    return { filename: `${type_key.split('.').join('-')}-truong-tuy-bien.xlsx`, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', content: book.toString('base64'), encoding: 'base64' as const, rows: all.length, columns: cols };
  },
});
const ImportErr = z.object({ row: z.number(), code: z.string().nullable(), field: z.string().nullable(), reason: z.string(), message: z.string() });
export const importItemFields = defineAction({
  id: `${KEY}.fields.import`, title: 'Nhập trường tuỳ biến hàng loạt', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  description: `Nhập giá trị trường tuỳ biến cho nhiều mặt hàng CÙNG MỘT loại, khớp theo Mã (sku hiện tại), tối đa ${FIELDS_IMPORT_MAX} dòng. Chạy thử mặc định (dry_run). Tất cả hoặc không gì: một dòng sai ⇒ không ghi dòng nào, trả lỗi theo dòng. Ô trống = bỏ qua.`,
  input: z.object({ type_key: typeKeyIn, dry_run: z.boolean().default(true), rows: z.array(z.object({ code, values: z.record(itemFieldNameSchema, z.union([z.string(), z.boolean(), z.null()])) })).min(1).max(FIELDS_IMPORT_MAX) }),
  output: z.object({ ok: z.number(), errors: z.array(ImportErr), written: z.boolean() }),
  expose: { http: { method: 'POST', path: '/api/v1/catalog/item/fields-import' }, mcp: true, ai: 'propose' },
  async handler(ctx, { type_key, dry_run, rows }) {
    await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'write');
    const t = getItemType(type_key);
    if (!t) throw Errors.notFound(`loại ${type_key} (chưa nạp ở bản cài này)`);
    const errors: z.infer<typeof ImportErr>[] = []; const todo: { id: string; clean: FieldClean }[] = []; const seen = new Set<string>();
    const codes = [...new Set(rows.map((r) => r.code))];
    const found = (await any(ctx.data.tx).selectFrom(TABLE).select(['id', 'code', 'status', 'type_key', 'type_version']).where('tenant_id', '=', ctx.tenant.id).where('code', 'in', codes).execute()) as Row[];
    const byCode = new Map(found.map((r) => [String(r.code), r]));
    rows.forEach((r, i) => {
      const at = i + 1; const bad = (reason: string, message: string, field: string | null = null) => errors.push({ row: at, code: r.code, field, reason, message });
      const it = byCode.get(r.code);
      if (!it) return bad('ITEM_NOT_FOUND', `Không có mặt hàng mã ${r.code}`);
      if (seen.has(r.code)) return bad('DUPLICATE_CODE', `Mã ${r.code} xuất hiện hai lần trong tệp`);
      seen.add(r.code);
      if (s(it.type_key) !== type_key) return bad('TYPE_MISMATCH', `Mặt hàng ${r.code} thuộc loại ${s(it.type_key) ?? '(chưa có loại)'}, không phải ${type_key}`);
      if (it.status === 'retired') return bad('ITEM_RETIRED', `Mặt hàng ${r.code} đã ngừng — không sửa (MD-1)`);
      const pinned = getItemType(type_key, Number(it.type_version)) ?? t;
      const vals: Record<string, string | boolean | null> = {};
      for (const [n, v] of Object.entries(r.values)) { if (v === '') continue; const f = pinned.fields[n]; vals[n] = f?.kind === 'bool' && typeof v === 'string' ? (v === 'true' ? true : v === 'false' ? false : v) : v; }
      if (!Object.keys(vals).length) return bad('EMPTY_ROW', `Dòng của ${r.code} không có giá trị nào`);
      try { todo.push({ id: String(it.id), clean: cleanFieldValues(pinned, type_key, vals) }); }
      catch (e: any) { bad(String(e?.details?.reason ?? 'FIELD_INVALID'), String(e?.message ?? e), e?.details?.field ?? null); }
    });
    if (errors.length || dry_run) return { ok: todo.length, errors, written: false };
    for (const x of todo) { await any(ctx.data.tx).selectFrom(TABLE).select('id').where('tenant_id', '=', ctx.tenant.id).where('id', '=', x.id).forUpdate().execute(); await writeFieldValues(ctx, x.id, x.clean); }
    for (const x of todo) { const cur = await loadItem(ctx.data.tx, ctx.tenant.id, x.id); await after(ctx, x.id, 'fields', Number(cur.version), 'update', { fields: Object.keys(x.clean), via: 'import' }); }
    return { ok: todo.length, errors, written: true };
  },
});

export const ItemScreen = defineScreen({
  entity: KEY, views: ['list', 'form', 'detail'], searchable: ['name'], filters: ['status', 'category_id', 'brand_id', 'type_key'], columns: ['code', 'name', 'uom', 'status'],
  actions: [createItem, updateItem, recodeItem, setItemStatus], export: true, activities: true, menu: { group: 'danh-muc', label: 'Mặt hàng', order: 10 },
});

export const itemPart: CatalogPart = {
  part: PART, axis: AXIS, migrations: partMigrations('item'), entities: [Item], screens: [ItemScreen],
  actions: [createItem, updateItem, recodeItem, setItemStatus, itemCodes, addItemCode, closeItemCode, resolveItem, itemFields, setItemFields, itemFieldsTable, exportItemFields, importItemFields, ...Object.values(Item.actions)],
};
