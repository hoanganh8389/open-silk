// @bizcity-layer P documents
// [2026-12-21 11:47 AM Johnny Chu - Chu Hoàng Anh] L1-12 (ADR-0023) — phiếu làm dở trên máy chủ theo người: lưu, danh sách, mở, huỷ, bàn giao, nhận. Không phải chứng từ (FR75).
// Quyền: người dùng đã đăng nhập (documents:read) và CHỈ phiếu của chính mình; người khác cùng đơn vị nhận NOT_FOUND (không lộ có phiếu).
import { z } from 'zod';
import { sql, type Kysely } from 'kysely';
import type { AnyActionDef } from './actions.js';
import { defineAction } from './actions.js';
import { canUserDo } from './authz/scope.js';
import { Errors } from './errors.js';

const any = (tx: unknown) => tx as Kysely<any>;
const MAX_OPEN = 50;
const MAX_BYTES = 262_144;
const me = (actor: string): string => { const m = /^user:(\d+)$/.exec(actor); if (!m) throw Errors.unauthorized(); return m[1]!; };

const Head = z.object({
  id: z.string(), docType: z.string(), docRef: z.string().nullable(), title: z.string(), baseRev: z.string().nullable(),
  branchId: z.string().nullable(), warehouseId: z.string().nullable(), version: z.number().int(),
  status: z.enum(['draft', 'handover']), handoverTo: z.string().nullable(), handedFrom: z.string().nullable(), updatedAt: z.string(),
});
const Draft = Head.extend({ payload: z.record(z.string(), z.unknown()) });
const head = (r: Record<string, unknown>) => ({
  id: String(r.id), docType: String(r.doc_type), docRef: r.doc_ref == null ? null : String(r.doc_ref), title: String(r.title), baseRev: r.base_rev == null ? null : String(r.base_rev),
  branchId: r.branch_id == null ? null : String(r.branch_id), warehouseId: r.warehouse_id == null ? null : String(r.warehouse_id), version: Number(r.version),
  status: (r.handover_to == null ? 'draft' : 'handover') as 'draft' | 'handover', handoverTo: r.handover_to == null ? null : String(r.handover_to),
  handedFrom: r.handed_from == null ? null : String(r.handed_from), updatedAt: new Date(r.updated_at as string).toISOString(),
});
const full = (r: Record<string, unknown>) => ({ ...head(r), payload: r.payload as Record<string, unknown> });
const HEAD_COLS = ['id', 'doc_type', 'doc_ref', 'title', 'base_rev', 'branch_id', 'warehouse_id', 'version', 'handover_to', 'handed_from', 'updated_at'] as const;
const ID = z.string().regex(/^\d{1,18}$/);

/**
 * `core.draft.save` — save an unfinished document for the caller (new, or a new version of their own). Creates no document number and touches no stock or ledger.
 * Updating needs the version last read (`expectedVersion`); the place (`branchId`, `warehouseId`) and type never change after the first save.
 * @bizcity-role DOC DAT
 */
export const draftSaveAction = defineAction({
  id: 'core.draft.save', title: 'Lưu phiếu làm dở', permission: 'documents:read', effect: 'write', idempotency: 'natural', sideEffects: ['documents'],
  input: z.object({
    id: ID.optional(), expectedVersion: z.number().int().min(1).optional(),
    docType: z.string().regex(/^[a-z][a-z0-9_-]*\.[a-z][a-z0-9_-]*$/), docRef: z.string().min(1).max(64).optional(), title: z.string().trim().min(1).max(200),
    payload: z.record(z.string(), z.unknown()), baseRev: z.string().max(64).optional(), branchId: ID.optional(), warehouseId: ID.optional(),
  }),
  output: Draft, expose: { http: { method: 'PUT', path: '/api/v1/me/drafts' }, mcp: false, ai: 'deny' },
  async handler(ctx, i) {
    const owner = me(ctx.actor.id);
    if (Buffer.byteLength(JSON.stringify(i.payload)) > MAX_BYTES) throw Errors.validation(`Nội dung phiếu quá ${MAX_BYTES / 1024} KB`, { field: 'payload' });
    const tx = any(ctx.data.tx);
    if (i.id) {
      const cur = await tx.selectFrom('document_drafts').selectAll().where('tenant_id', '=', ctx.tenant.id).where('id', '=', i.id).where('owner_user_id', '=', owner).forUpdate().executeTakeFirst();
      if (!cur) throw Errors.notFound(`phiếu làm dở ${i.id}`);
      if (i.expectedVersion === undefined) throw Errors.validation('Sửa phiếu làm dở cần expectedVersion (phiên bản đã đọc)', { field: 'expectedVersion' });
      if (Number(cur.version) !== i.expectedVersion) throw Errors.conflict('Phiếu đã được lưu ở nơi khác: mở lại bản mới nhất rồi sửa tiếp');
      if (cur.handover_to != null) throw Errors.conflict('Phiếu đang chờ người nhận: không sửa được');
      const same = (a: unknown, b: string | undefined) => (a == null ? undefined : String(a)) === b;
      if (cur.doc_type !== i.docType || !same(cur.branch_id, i.branchId) || !same(cur.warehouse_id, i.warehouseId) || !same(cur.doc_ref, i.docRef)) {
        throw Errors.validation('Loại chứng từ, chứng từ gốc và nơi của phiếu không đổi sau khi tạo', { field: 'docType' });
      }
      const r = await tx.updateTable('document_drafts').set({ title: i.title, payload: JSON.stringify(i.payload), base_rev: i.baseRev ?? cur.base_rev ?? null, version: Number(cur.version) + 1, updated_at: sql`now()` })
        .where('tenant_id', '=', ctx.tenant.id).where('id', '=', i.id).returningAll().executeTakeFirstOrThrow();
      return full(r);
    }
    const open = Number((await tx.selectFrom('document_drafts').select(sql<number>`count(*)::int`.as('n')).where('tenant_id', '=', ctx.tenant.id).where('owner_user_id', '=', owner).executeTakeFirstOrThrow()).n);
    if (open >= MAX_OPEN) throw Errors.conflict(`Đã có ${MAX_OPEN} phiếu làm dở: huỷ bớt trước khi lưu phiếu mới`);
    const r = await tx.insertInto('document_drafts').values({
      tenant_id: ctx.tenant.id, owner_user_id: owner, doc_type: i.docType, doc_ref: i.docRef ?? null, title: i.title, payload: JSON.stringify(i.payload),
      base_rev: i.baseRev ?? null, branch_id: i.branchId ?? null, warehouse_id: i.warehouseId ?? null,
    }).returningAll().executeTakeFirstOrThrow();
    return full(r);
  },
});

/**
 * `core.draft.mine` — the caller's drafts (heads only, newest first) and the drafts handed to them that wait for acceptance.
 * @bizcity-role DOC UIX
 */
export const draftMineAction = defineAction({
  id: 'core.draft.mine', title: 'Phiếu làm dở của tôi', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({}), output: z.object({ drafts: z.array(Head), incoming: z.array(Head) }), expose: { http: { method: 'GET', path: '/api/v1/me/drafts' }, mcp: false, ai: 'deny' },
  async handler(ctx) {
    const owner = me(ctx.actor.id);
    const q = () => any(ctx.data.tx).selectFrom('document_drafts').select([...HEAD_COLS]).where('tenant_id', '=', ctx.tenant.id).orderBy('updated_at', 'desc').orderBy('id', 'desc').limit(200);
    const [own, incoming] = await Promise.all([q().where('owner_user_id', '=', owner).execute(), q().where('handover_to', '=', owner).execute()]);
    return { drafts: own.map(head), incoming: incoming.map(head) };
  },
});

/**
 * `core.draft.get` — open one draft: the owner, or the person it was handed to. Pass the source's current revision to learn whether it changed since saving.
 * @bizcity-role DOC DAT
 */
export const draftGetAction = defineAction({
  id: 'core.draft.get', title: 'Mở phiếu làm dở', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ id: ID, currentRev: z.string().max(64).optional() }), output: z.object({ draft: Draft, sourceChanged: z.boolean() }),
  expose: { http: { method: 'GET', path: '/api/v1/me/drafts/:id' }, mcp: false, ai: 'deny' },
  async handler(ctx, { id, currentRev }) {
    const owner = me(ctx.actor.id);
    const r = await any(ctx.data.tx).selectFrom('document_drafts').selectAll().where('tenant_id', '=', ctx.tenant.id).where('id', '=', id)
      .where((eb: any) => eb.or([eb('owner_user_id', '=', owner), eb('handover_to', '=', owner)])).executeTakeFirst();
    if (!r) throw Errors.notFound(`phiếu làm dở ${id}`);
    return { draft: full(r), sourceChanged: currentRev !== undefined && currentRev !== (r.base_rev ?? undefined) };
  },
});

/**
 * `core.draft.discard` — delete one of the caller's own drafts.
 * @bizcity-role DOC DAT
 */
export const draftDiscardAction = defineAction({
  id: 'core.draft.discard', title: 'Huỷ phiếu làm dở', permission: 'documents:read', effect: 'write', idempotency: 'natural', sideEffects: ['documents'],
  input: z.object({ id: ID }), output: z.object({ id: z.string(), discarded: z.boolean() }), expose: { http: { method: 'DELETE', path: '/api/v1/me/drafts/:id' }, mcp: false, ai: 'deny' },
  async handler(ctx, { id }) {
    const r = await any(ctx.data.tx).deleteFrom('document_drafts').where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).where('owner_user_id', '=', me(ctx.actor.id)).returning('id').executeTakeFirst();
    if (!r) throw Errors.notFound(`phiếu làm dở ${id}`);
    return { id, discarded: true };
  },
});

/**
 * `core.draft.handover` — hand a draft to someone who may do `permission` at the draft's place. The owner stays the owner until the person accepts.
 * @bizcity-role DOC DAT
 */
export const draftHandoverAction = defineAction({
  id: 'core.draft.handover', title: 'Bàn giao phiếu làm dở', permission: 'documents:read', effect: 'write', idempotency: 'natural', sideEffects: ['documents'],
  input: z.object({ id: ID, to: ID, permission: z.string().regex(/^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/) }), output: Head, expose: { http: { method: 'POST', path: '/api/v1/me/drafts/:id/handover' }, mcp: false, ai: 'deny' },
  async handler(ctx, { id, to, permission }) {
    const owner = me(ctx.actor.id);
    const tx = any(ctx.data.tx);
    const cur = await tx.selectFrom('document_drafts').selectAll().where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).where('owner_user_id', '=', owner).forUpdate().executeTakeFirst();
    if (!cur) throw Errors.notFound(`phiếu làm dở ${id}`);
    if (to === owner) throw Errors.validation('Không bàn giao cho chính mình', { field: 'to' });
    const target = await tx.selectFrom('users').select('id').where('tenant_id', '=', ctx.tenant.id).where('id', '=', to).where('is_active', '=', true).executeTakeFirst();
    if (!target) throw Errors.validation(`Không có người dùng ${to} đang hoạt động trong đơn vị`, { field: 'to' });
    const place = { branchId: cur.branch_id ?? null, warehouseId: cur.warehouse_id ?? null };
    // Phiếu không có nơi thì chỉ người có quyền toàn đơn vị làm được (canUserDo đóng khi người nhận chỉ có quyền theo phạm vi).
    if (!(await canUserDo(ctx.tenant.id, to, permission as never, place, 'operate', ctx.data.tx as never))) {
      throw Errors.validation(`Người ${to} không làm được "${permission}" ở nơi của phiếu này`, { field: 'to' });
    }
    const r = await tx.updateTable('document_drafts').set({ handover_to: to, handed_from: owner, handed_at: sql`now()`, version: Number(cur.version) + 1, updated_at: sql`now()` })
      .where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).returningAll().executeTakeFirstOrThrow();
    return head(r);
  },
});

// [2026-12-25 07:51 PM Johnny Chu - Chu Hoàng Anh] YC-L1-BL24-3 — danh sách người nhận bàn giao đã lọc theo quyền ở nơi của phiếu (cùng phép kiểm với core.draft.handover; UAT82)
const CANDIDATE_SCAN = 2000;
/**
 * `core.draft.candidates` — people the caller may hand their draft to: active users of the unit, other than the caller, who may do `permission`
 * at the draft's place (the same check `core.draft.handover` makes). Only the owner can ask; anyone else gets NOT_FOUND. Returns id and name only.
 * At most 2000 users are checked per call; `truncated` says some were not, so narrow with `q`.
 * @bizcity-role DOC DAT
 */
export const draftCandidatesAction = defineAction({
  id: 'core.draft.candidates', title: 'Người nhận bàn giao phiếu làm dở', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ id: ID, permission: z.string().regex(/^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/), q: z.string().trim().max(64).optional(), limit: z.coerce.number().int().min(1).max(50).default(20) }),
  output: z.object({ items: z.array(z.object({ id: z.string(), name: z.string() })), truncated: z.boolean() }),
  expose: { http: { method: 'GET', path: '/api/v1/me/drafts/:id/candidates' }, mcp: false, ai: 'deny' },
  async handler(ctx, { id, permission, q, limit }) {
    const owner = me(ctx.actor.id);
    const tx = any(ctx.data.tx);
    const cur = await tx.selectFrom('document_drafts').select(['branch_id', 'warehouse_id']).where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).where('owner_user_id', '=', owner).executeTakeFirst();
    if (!cur) throw Errors.notFound(`phiếu làm dở ${id}`);
    const place = { branchId: cur.branch_id ?? null, warehouseId: cur.warehouse_id ?? null };
    let query = tx.selectFrom('users').select(['id', 'full_name']).where('tenant_id', '=', ctx.tenant.id).where('is_active', '=', true).where('id', '<>', owner);
    if (q) { const like = `%${q.replace(/[\\%_]/g, (m) => '\\' + m)}%`; query = query.where((eb: any) => eb.or([eb('full_name', 'ilike', like), eb('email', 'ilike', like)])); }
    const rows = await query.orderBy('full_name').orderBy('id').limit(CANDIDATE_SCAN + 1).execute();
    const items: { id: string; name: string }[] = [];
    let i = 0;
    for (; i < Math.min(rows.length, CANDIDATE_SCAN) && items.length < limit; i++) {
      const u = rows[i] as Record<string, unknown>;
      if (await canUserDo(ctx.tenant.id, String(u.id), permission as never, place, 'operate', ctx.data.tx as never)) items.push({ id: String(u.id), name: String(u.full_name ?? '') });
    }
    return { items, truncated: items.length >= limit ? i < rows.length : rows.length > CANDIDATE_SCAN };
  },
});

/**
 * `core.draft.accept` — the person a draft was handed to takes it over; only then does the draft move.
 * @bizcity-role DOC DAT
 */
export const draftAcceptAction = defineAction({
  id: 'core.draft.accept', title: 'Nhận phiếu làm dở', permission: 'documents:read', effect: 'write', idempotency: 'natural', sideEffects: ['documents'],
  input: z.object({ id: ID }), output: Draft, expose: { http: { method: 'POST', path: '/api/v1/me/drafts/:id/accept' }, mcp: false, ai: 'deny' },
  async handler(ctx, { id }) {
    const who = me(ctx.actor.id);
    const tx = any(ctx.data.tx);
    const cur = await tx.selectFrom('document_drafts').selectAll().where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).where((eb: any) => eb.or([eb('owner_user_id', '=', who), eb('handover_to', '=', who)])).forUpdate().executeTakeFirst();
    if (!cur) throw Errors.notFound(`phiếu làm dở ${id}`);
    if (cur.handover_to == null || String(cur.handover_to) !== who) throw Errors.conflict('Phiếu không chờ bạn nhận');
    const open = Number((await tx.selectFrom('document_drafts').select(sql<number>`count(*)::int`.as('n')).where('tenant_id', '=', ctx.tenant.id).where('owner_user_id', '=', who).executeTakeFirstOrThrow()).n);
    if (open >= MAX_OPEN) throw Errors.conflict(`Đã có ${MAX_OPEN} phiếu làm dở: huỷ bớt trước khi nhận thêm`);
    const r = await tx.updateTable('document_drafts').set({ owner_user_id: who, handover_to: null, version: Number(cur.version) + 1, updated_at: sql`now()` })
      .where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).returningAll().executeTakeFirstOrThrow();
    return full(r);
  },
});

/**
 * Every `core.draft.*` action, to mount on an app.
 * @bizcity-role DOC INT
 */
export const DRAFT_ACTIONS: readonly AnyActionDef[] = [draftSaveAction, draftMineAction, draftGetAction, draftDiscardAction, draftHandoverAction, draftAcceptAction, draftCandidatesAction] as AnyActionDef[];
