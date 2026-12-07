// @bizcity-layer P module-sdk
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-11-29 03:25 PM Johnny Chu - Chu Hoàng Anh] S005-CC-1 — module con catalog-category (PHASE-005 · 35 §4): phân loại cây trung lập ngành — nhóm, nhãn, ngành,
//   thương hiệu (kind: brand; không có brand_id riêng, NC-008 ADR-P2). Lớp master: đọc do defineEntity sinh (danh sách, xuất, xem, hoạt động, ghi chú);
//   ghi viết MỘT lần ở đây, mọi app dùng chung: mã duy nhất theo loại, cha cùng loại và đang dùng, cây không vòng, không lưu trữ khi còn con đang dùng,
//   validator của Domain Extension (registerValidator) chạy trước khi ghi, mỗi ghi có sự kiện `catalog.category.changed` + dòng Hoạt động + tăng phiên bản.
import { z } from 'zod';
import { sql, type Kysely } from 'kysely';
import { defineAction } from '@bizcity/module-sdk';
import { Errors } from '@bizcity/platform/core/errors';
import { defineEntity, field, logActivity, runValidators } from '@bizcity/platform/entity/entity';
import { defineScreen } from '@bizcity/platform/entity/screen';
import { CATALOG_READ, CATALOG_WRITE, assertNotReferenced, catalogGate, partMigrations, type CatalogPart, defineCatalogAxis } from './khung.js';

const PART = 'category';
const AXIS = 'category';
const KEY = 'catalog.category';
const TABLE = 'cc_categories';
// [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4a — khai trục cho màn Chủ dữ liệu (tên gợi ý, entityType, tiền tố sự kiện, bản ghi để đề xuất ánh xạ)
defineCatalogAxis({ axis: AXIS, part: PART, label: 'Phân loại', key: KEY, table: TABLE, entityType: AXIS, idType: 'bigint', kindColumn: 'kind' });
export const CATEGORY_KINDS = ['group', 'label', 'industry', 'brand'] as const;
const KIND_LABEL: Record<(typeof CATEGORY_KINDS)[number], string> = { group: 'nhóm', label: 'nhãn', industry: 'ngành', brand: 'thương hiệu' };
// [2026-11-29 04:19 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 Q-ID-1 — mã giữ nguyên chữ người dùng nhập, khớp chính xác; mã chỉ khác hoa / thường thì BÁO (case_twins), không chặn
const CODE_RE = /^[A-Za-z0-9_.-]{1,40}$/;
const codeIn = z.string().trim().regex(CODE_RE, 'Mã 1–40 ký tự: chữ, số, . _ -');
const MAX_DEPTH = 32;

export const Category = defineEntity({
  key: KEY, label: 'Phân loại', class: 'master', storage: { table: TABLE }, lifecycle: 'archive', permissions: { read: CATALOG_READ },
  fields: {
    kind: field.enum('Loại', [...CATEGORY_KINDS]),
    code: field.code('Mã', { max: 40 }),
    name: field.text('Tên', { max: 200, search: true }),
    parent_id: field.text('Thuộc', { optional: true, list: false }),
    version: field.number('Phiên bản', { optional: true, list: false }),
  },
});

const any = (tx: unknown) => tx as Kysely<any>;
const COLS = ['id', 'kind', 'code', 'name', 'parent_id', 'version', 'archived_at'] as const;
const Out = z.object({ id: z.string(), kind: z.string(), code: z.string(), name: z.string(), parent_id: z.string().nullable(), version: z.number(), archived: z.boolean(), case_twins: z.array(z.string()).optional() });
type Row = Record<(typeof COLS)[number], unknown>;
const toOut = (r: Row) => ({ id: String(r.id), kind: String(r.kind), code: String(r.code), name: String(r.name), parent_id: r.parent_id == null ? null : String(r.parent_id), version: Number(r.version), archived: r.archived_at != null });
const idStr = z.string().regex(/^\d{1,18}$/, 'id là số');

async function load(tx: unknown, tenantId: string, id: string, lock = false): Promise<Row> {
  let q = any(tx).selectFrom(TABLE).select([...COLS]).where('tenant_id', '=', tenantId).where('id', '=', id);
  if (lock) q = q.forUpdate();
  const r = await q.executeTakeFirst();
  if (!r) throw Errors.notFound(`phân loại ${id}`);
  return r as Row;
}
/** [2026-11-29 04:19 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 Q-ID-1: mã khác chỉ ở chữ hoa / thường trong cùng loại (để báo). */
async function caseTwins(tx: unknown, tenantId: string, kind: string, code: string, exceptId?: string): Promise<string[]> {
  let q = any(tx).selectFrom(TABLE).select('code').where('tenant_id', '=', tenantId).where('kind', '=', kind).where(sql`lower(code)`, '=', code.toLowerCase()).where('code', '<>', code);
  if (exceptId) q = q.where('id', '<>', exceptId);
  return (await q.orderBy('code').execute()).map((r) => String(r.code));
}
async function assertCode(tx: unknown, tenantId: string, kind: string, code: string, exceptId?: string) {
  let q = any(tx).selectFrom(TABLE).select('id').where('tenant_id', '=', tenantId).where('kind', '=', kind).where('code', '=', code);
  if (exceptId) q = q.where('id', '<>', exceptId);
  if (await q.executeTakeFirst()) throw Errors.conflict(`Mã ${code} đã có trong ${KIND_LABEL[kind as keyof typeof KIND_LABEL]} — chọn mã khác`, { field: 'code' });
}
/** Cha phải có thật, cùng loại, đang dùng; với `selfId` (đổi cha) thì cha không được nằm dưới chính nó (cây không vòng). */
async function assertParent(tx: unknown, tenantId: string, kind: string, parentId: string, selfId?: string) {
  const p = await any(tx).selectFrom(TABLE).select(['id', 'kind', 'archived_at']).where('tenant_id', '=', tenantId).where('id', '=', parentId).executeTakeFirst();
  if (!p) throw Errors.validation(`Không có phân loại cha ${parentId}`, { field: 'parent_id' });
  if (p.kind !== kind) throw Errors.validation(`Cha phải cùng loại (${KIND_LABEL[kind as keyof typeof KIND_LABEL]})`, { field: 'parent_id' });
  if (p.archived_at != null) throw Errors.validation('Phân loại cha đã lưu trữ — khôi phục trước', { field: 'parent_id' });
  if (!selfId) return;
  let cur: string | null = parentId;
  for (let i = 0; cur && i <= MAX_DEPTH; i++) {
    if (cur === selfId) throw Errors.validation('Không đặt phân loại làm con của chính nó hoặc của nhánh con (cây không vòng)', { field: 'parent_id' });
    const r: { parent_id: unknown } | undefined = await any(tx).selectFrom(TABLE).select('parent_id').where('tenant_id', '=', tenantId).where('id', '=', cur).executeTakeFirst();
    cur = r?.parent_id == null ? null : String(r.parent_id);
  }
  if (cur) throw Errors.validation(`Cây phân loại sâu quá ${MAX_DEPTH} tầng`, { field: 'parent_id' });
}
const ctxEvents = (ctx: { events: { emit: (t: string, d: Record<string, unknown>, o: { subject: string }) => Promise<unknown> } }, id: string, op: string, version: number) =>
  ctx.events.emit(`${KEY}.changed`, { id, op, version }, { subject: `${KEY}:${id}` });
const validators = (tx: unknown, tenantId: string, op: 'create' | 'update', v: Record<string, unknown>) => runValidators(KEY, 'catalog', v, { tenantId, op, tx });

/** `catalog.category.create` — thêm một phân loại. */
export const createCategory = defineAction({
  id: `${KEY}.create`, title: 'Thêm phân loại', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({
    kind: z.enum(CATEGORY_KINDS), code: codeIn,
    name: z.string().trim().min(1).max(200), parent_id: idStr.optional(),
  }),
  output: Out, expose: { http: { method: 'POST', path: '/api/v1/catalog/category' }, mcp: true },
  async handler(ctx, v) {
    await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'write');
    await assertCode(ctx.data.tx, ctx.tenant.id, v.kind, v.code);
    if (v.parent_id) await assertParent(ctx.data.tx, ctx.tenant.id, v.kind, v.parent_id);
    await validators(ctx.data.tx, ctx.tenant.id, 'create', v);
    const r = await any(ctx.data.tx).insertInto(TABLE)
      .values({ tenant_id: ctx.tenant.id, kind: v.kind, code: v.code, name: v.name, parent_id: v.parent_id ?? null, created_by: ctx.actor.id })
      .returning([...COLS]).executeTakeFirstOrThrow() as Row;
    await ctxEvents(ctx, String(r.id), 'create', 1);
    await logActivity(ctx.data.tx, ctx.tenant.id, KEY, String(r.id), 'create', ctx.actor.id);
    const twins = await caseTwins(ctx.data.tx, ctx.tenant.id, v.kind, v.code, String(r.id));
    return { ...toOut(r), ...(twins.length ? { case_twins: twins } : {}) };
  },
});

/** `catalog.category.update` — sửa mã / tên / cha (loại không đổi được). Phiên bản tăng khi có trường đổi. */
export const updateCategory = defineAction({
  id: `${KEY}.update`, title: 'Sửa phân loại', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({
    id: idStr, code: codeIn.optional(),
    name: z.string().trim().min(1).max(200).optional(), parent_id: idStr.nullable().optional(),
  }),
  output: Out, expose: { http: { method: 'PATCH', path: '/api/v1/catalog/category/:id' }, mcp: true },
  async handler(ctx, { id, ...v }) {
    await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'write');
    const cur = await load(ctx.data.tx, ctx.tenant.id, id, true);
    if (cur.archived_at != null) throw Errors.conflict('Phân loại đã lưu trữ: khôi phục trước khi sửa');
    const kind = String(cur.kind);
    const next: Record<string, unknown> = {};
    if (v.code !== undefined && v.code !== cur.code) { await assertCode(ctx.data.tx, ctx.tenant.id, kind, v.code, id); next.code = v.code; }
    if (v.name !== undefined && v.name !== cur.name) next.name = v.name;
    const curParent = cur.parent_id == null ? null : String(cur.parent_id);
    if (v.parent_id !== undefined && v.parent_id !== curParent) {
      if (v.parent_id) await assertParent(ctx.data.tx, ctx.tenant.id, kind, v.parent_id, id);
      next.parent_id = v.parent_id;
    }
    if (!Object.keys(next).length) return toOut(cur);
    await validators(ctx.data.tx, ctx.tenant.id, 'update', { ...next, id, kind });
    const r = await any(ctx.data.tx).updateTable(TABLE).set({ ...next, version: sql`version + 1`, updated_at: sql`now()` })
      .where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).returning([...COLS]).executeTakeFirstOrThrow() as Row;
    const changed = Object.fromEntries(Object.keys(next).map((k) => [k, [cur[k as keyof Row] == null ? null : String(cur[k as keyof Row]), next[k] ?? null]]));
    await ctxEvents(ctx, id, 'update', Number(r.version));
    await logActivity(ctx.data.tx, ctx.tenant.id, KEY, id, 'update', ctx.actor.id, { data: { changed } });
    return toOut(r);
  },
});

/** `catalog.category.archive` — lưu trữ / khôi phục. Không lưu trữ khi còn phân loại con đang dùng; khôi phục cần cha đang dùng. */
export const archiveCategory = defineAction({
  id: `${KEY}.archive`, title: 'Lưu trữ phân loại', permission: CATALOG_WRITE, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ id: idStr, restore: z.boolean().default(false) }),
  output: Out, expose: { http: { method: 'POST', path: '/api/v1/catalog/category/:id/archive' }, mcp: true },
  async handler(ctx, { id, restore }) {
    await catalogGate(ctx.data.tx, ctx.tenant.id, PART, AXIS, 'write');
    const cur = await load(ctx.data.tx, ctx.tenant.id, id, true);
    if (restore === (cur.archived_at == null)) throw Errors.conflict(restore ? 'Phân loại đang dùng — không cần khôi phục' : 'Phân loại đã lưu trữ');
    if (!restore) {
      const child = await any(ctx.data.tx).selectFrom(TABLE).select('code').where('tenant_id', '=', ctx.tenant.id).where('parent_id', '=', id).where('archived_at', 'is', null).executeTakeFirst();
      if (child) throw Errors.conflict(`Còn phân loại con ${String(child.code)} đang dùng — lưu trữ hoặc chuyển con trước`, { reason: 'HAS_CHILDREN' });
      // [2026-11-29 03:39 PM Johnny Chu - Chu Hoàng Anh] S005-CC-2 — MD-5: phân loại đang được mặt hàng dùng (danh mục / thương hiệu) thì không lưu trữ
      await assertNotReferenced(ctx.data.tx, ctx.tenant.id, AXIS, id);
    } else if (cur.parent_id != null) {
      await assertParent(ctx.data.tx, ctx.tenant.id, String(cur.kind), String(cur.parent_id));
    }
    const r = await any(ctx.data.tx).updateTable(TABLE).set({ archived_at: restore ? null : sql`now()`, version: sql`version + 1`, updated_at: sql`now()` })
      .where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).returning([...COLS]).executeTakeFirstOrThrow() as Row;
    await ctxEvents(ctx, id, restore ? 'restore' : 'archive', Number(r.version));
    await logActivity(ctx.data.tx, ctx.tenant.id, KEY, id, restore ? 'restore' : 'archive', ctx.actor.id);
    return toOut(r);
  },
});

/** Màn mặc định (defineScreen): danh sách lọc theo loại, form + chi tiết + hoạt động, nút ghi là action của module con. */
export const CategoryScreen = defineScreen({
  entity: KEY, views: ['list', 'form', 'detail'], searchable: ['name'], filters: ['kind'], columns: ['kind', 'code', 'name'],
  actions: [createCategory, updateCategory, archiveCategory], export: true, activities: true, menu: { group: 'danh-muc', label: 'Phân loại', order: 20 },
});

export const categoryPart: CatalogPart = {
  part: PART, axis: AXIS, migrations: partMigrations('category'), entities: [Category], screens: [CategoryScreen],
  actions: [createCategory, updateCategory, archiveCategory, ...Object.values(Category.actions)],
};
