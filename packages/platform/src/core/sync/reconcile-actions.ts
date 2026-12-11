// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-02 07:37 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 Đối chiếu ngay — action cho sheet liên kết + ma trận trục × app (cột "đối chiếu").
//   core.sync.reconcile.run  { peer, axis }  (sync:manage, gọi ra ngoài, bằng chứng `sync-reconcile` <peer>:<axis>, không cho trợ lý / MCP)
//   core.sync.reconcile.list {}              (sync:manage, đọc) mọi cặp (bản cài chủ, trục) đã khai nguồn digest + lần đối chiếu cuối (từ bằng chứng)
// App gắn: mountActions(app, SYNC_RECONCILE_ACTIONS) — lõi không tự mở đường.
import { sql } from 'kysely';
import { z } from 'zod';
import { defineAction, type AnyActionDef } from '../actions.js';
import type { Db } from '../../db/client.js';
import { Errors } from '../errors.js';
import { listDigestSources, reconcileAxis, type ReconcileResult } from './reconcile.js';

const Axis = z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/, 'trục dạng chữ thường, số, _ - (vd item, partner)');
const Peer = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,119}$/, 'mã bản cài dạng chữ thường, số, . _ -');
const Ids = z.array(z.string());
const Diff = z.object({ missing: Ids, extra: Ids, stale: Ids, ahead: Ids, deletedMismatch: Ids });
const Counts = z.object({ local: z.number(), remote: z.number(), missing: z.number(), extra: z.number(), stale: z.number(), ahead: z.number(), deletedMismatch: z.number() });
const Result = z.object({
  peer: z.string(), axis: z.string(), check: z.string(), status: z.enum(['match', 'mismatch', 'error']), stage: z.enum(['done', 'fetch', 'shape', 'too_large']),
  reason: z.string().nullable(), message: z.string(), counts: Counts, samples: Diff, quarantinedOpen: z.number(), ownerUnverified: z.number(),
  cursor: z.string().nullable(), at: z.string(), durationMs: z.number(),
  // [2026-12-04 10:25 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — đối chiếu theo vùng (§5c); null = cả trục
  buckets: z.object({ bits: z.union([z.literal(4), z.literal(8), z.literal(12)]), total: z.number(), mismatched: z.number(), fetched: z.number() }).nullable(),
});
/** Bản tóm lưu vào bằng chứng và đọc lại ở list (không lưu mã mẫu: chạy lại để xem). */
const Last = z.object({ status: z.enum(['match', 'mismatch', 'error']), stage: z.string(), reason: z.string().nullable(), message: z.string(), counts: Counts, at: z.string(), by: z.string() });
const lastOf = (r: ReconcileResult) => ({ status: r.status, stage: r.stage, reason: r.reason, message: r.message, counts: r.counts, at: r.at });

/**
 * Action `core.sync.reconcile.run` (POST /api/v1/sync/reconcile/:peer/:axis): reconcile one axis against its master install now and record the result as evidence.
 * @bizcity-role EVT TRS
 */
export const syncReconcileRunAction = defineAction({
  id: 'core.sync.reconcile.run', title: 'Kết nối: đối chiếu ngay một trục với chủ', permission: 'sync:manage', effect: 'write', idempotency: 'natural', sideEffects: ['external'],
  input: z.object({ peer: Peer, axis: Axis }),
  output: Result,
  expose: { http: { method: 'POST', path: '/api/v1/sync/reconcile/:peer/:axis' }, mcp: false, ai: 'deny' },
  evidence: { objectType: 'sync-reconcile', objectId: (i) => `${i.peer}:${i.axis}` },
  async handler(ctx, { peer, axis }) {
    const tx = ctx.data.tx as Db;
    const t = await tx.selectFrom('tenants').select('code').where('id', '=', ctx.tenant.id as never).executeTakeFirst();
    // [2026-12-02 08:45 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-NOT-FOUND — notFound tự thêm "Không tìm thấy"
    if (!t) throw Errors.notFound('đơn vị');
    const r = await reconcileAxis(tx, { tenantId: ctx.tenant.id, tenantCode: String(t.code), peer, axis });
    if (!r) throw Errors.notFound(`nguồn digest cho ${peer} / trục ${axis} (app chưa khai registerDigestSource)`);
    ctx.evidence.note('reconcile', lastOf(r));
    return r;
  },
});

/**
 * Action `core.sync.reconcile.list` (GET /api/v1/sync/reconcile): list reconcilable peer/axis pairs with their check code and last successful run result.
 * @bizcity-role EVT TRS
 */
export const syncReconcileListAction = defineAction({
  id: 'core.sync.reconcile.list', title: 'Kết nối: các trục đối chiếu được + lần đối chiếu cuối', permission: 'sync:manage', effect: 'read', idempotency: 'natural',
  input: z.object({}),
  output: z.object({ items: z.array(z.object({ peer: z.string(), axis: z.string(), check: z.string(), last: Last.nullable() })) }),
  expose: { http: { method: 'GET', path: '/api/v1/sync/reconcile' }, mcp: false, ai: 'deny' },
  async handler(ctx) {
    const tx = ctx.data.tx as Db;
    const rows = (await sql<{ object_id: string; after_data: { notes?: { reconcile?: unknown } } | null; actor: string }>`
      SELECT DISTINCT ON (object_id) object_id, after_data, actor FROM audit_logs
       WHERE tenant_id = ${ctx.tenant.id} AND action = 'core.sync.reconcile.run' AND object_type = 'sync-reconcile' AND result_ok AND NOT dry_run
       ORDER BY object_id, id DESC`.execute(tx)).rows;
    const last = new Map(rows.map((r) => [r.object_id, r]));
    return {
      items: listDigestSources().map(({ peer, axis }) => {
        const row = last.get(`${peer}:${axis}`);
        const p = row ? Last.omit({ by: true }).safeParse(row.after_data?.notes?.reconcile) : null;
        return { peer, axis, check: `RC-SPINE-${axis}`, last: p?.success ? { ...p.data, by: row!.actor } : null };
      }),
    };
  },
});

/**
 * Reconciliation actions for apps to mount: `syncReconcileListAction` and `syncReconcileRunAction`.
 * @bizcity-role EVT TRS
 */
export const SYNC_RECONCILE_ACTIONS: readonly AnyActionDef[] = [syncReconcileListAction, syncReconcileRunAction] as AnyActionDef[];
