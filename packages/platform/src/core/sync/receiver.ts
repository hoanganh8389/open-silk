// @bizcity-layer P master-data
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-30 07:30 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 phần 2 — sổ nhận đồng bộ phía bản chiếu (migration 0014, docs/DONG-BO-PHIA-NHAN.md).
/**
 * syncReceiver — áp MỘT trang feed bizcity_sync@1 trong giao dịch của người gọi:
 *   kiểm khuôn trang (changePageSchema) → đọc chủ của trục (data_authority) → khoá các dòng bản chiếu liên quan (FOR UPDATE, chống hai lượt kéo song song)
 *   → mỗi dòng: decideApply (hàm thuần, vector chung) ⇒ ghi sync_inbox (insert / update / bia mộ) · bỏ (STALE / DUPLICATE) · cách ly (sync_quarantine)
 *   → con trỏ tiến CÙNG giao dịch (nextCursor); gặp dòng cách ly thì DỪNG trước nó, con trỏ giữ nguyên (ADR-0003 §2.6). Lỗi ở bất kỳ đâu (kể cả onApply của app) ⇒ cả trang huỷ, con trỏ đứng yên, lượt sau kéo lại đúng trang đó.
 * `onApply` cho app chiếu dòng vào bảng của mình trong cùng giao dịch (tuỳ chọn). Không có luật áp dòng nào ở đây ngoài decideApply.
 */
import { changePageSchema, decideApply, nextCursor, type ChangeRow, type LocalVersion } from '@bizcity/contracts';
import type { Kysely } from 'kysely';
import type { Db } from '../../db/client.js';
import { Errors } from '../errors.js';
import { dataAuthority } from '../master-data.js';

const any = (tx: unknown) => tx as Kysely<any>;
const PEER_RE = /^[a-z0-9][a-z0-9._-]{0,119}$/;
const AXIS_RE = /^[a-z][a-z0-9_-]{0,39}$/;

/**
 * Source of pulled sync data: peer instance id and master-data axis.
 * @bizcity-role CTR EVT
 */
export interface SyncSource { peer: string; axis: string }
/**
 * Action applied to a replicated row: `insert`, `update` or `tombstone`.
 * @bizcity-role CTR EVT
 */
export type AppliedAction = 'insert' | 'update' | 'tombstone';
// [2026-12-01 08:56 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4b — tham số thứ năm: bên phát, trục, epoch chủ trên trang (bảng bản sao cần peer_instance + owner_epoch); gọi cũ vẫn chạy
/**
 * Context passed to an `OnApply` hook: peer instance, axis, owner epoch and whether ownership was unverified.
 * @bizcity-role CTR EVT
 */
export interface ApplyContext { peer: string; axis: string; ownerEpoch: number | null; ownerUnverified: boolean }
/**
 * Hook called in the transaction for each applied replicated row, with tenant, row, action and `ApplyContext`.
 * @bizcity-role CTR EVT
 */
export type OnApply = (tx: Db, tenantId: string, row: ChangeRow, action: AppliedAction, ctx: ApplyContext) => Promise<void>;
/**
 * Result of applying one sync page: row count, applied counts per action, skipped stale/duplicate counts, quarantined count, owner-unverified flag and cursor.
 * @bizcity-role CTR EVT
 */
export interface ApplyPageResult {
  rows: number;
  applied: Record<AppliedAction, number>;
  skipped: { STALE: number; DUPLICATE: number };
  quarantined: number;
  /** trang chưa mang meta.owner ⇒ các dòng áp mang owner_unverified, đối soát phải soát lại */
  ownerUnverified: boolean;
  cursor: string | null;
  done: boolean;
  // [2026-11-30 09:15 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 phần 2 — ADR-0003 §2.6: dòng lỗi vào cách ly và con trỏ DỪNG TRƯỚC nó
  /** id bên phát của dòng cách ly đầu tiên: trang dừng ở đó, con trỏ không tiến; lượt sau kéo lại trang (dòng đã áp ⇒ DUPLICATE) tới khi dòng được xử lý */
  blockedAt: string | null;
}

function checkSource(src: SyncSource): void {
  if (!PEER_RE.test(src.peer)) throw Errors.validation(`Bên phát "${src.peer}" không hợp lệ (chữ thường, số, . _ -)`, { field: 'peer' });
  if (!AXIS_RE.test(src.axis)) throw Errors.validation(`Trục "${src.axis}" không hợp lệ`, { field: 'axis' });
}

/**
 * Receiver side of pull sync: read the stored cursor per peer and axis, apply a change page idempotently (skipping stale/duplicate rows) and list quarantined rows.
 * @bizcity-role EVT DAT
 */
export const syncReceiver = {
  /** Con trỏ đã áp tới đâu (null = chưa kéo lần nào ⇒ gửi `since` rỗng, bên phát trả con trỏ bắt đầu). */
  async cursor(tx: Db, tenantId: string, src: SyncSource): Promise<string | null> {
    checkSource(src);
    const r = await any(tx).selectFrom('sync_cursors').select('cursor').where('tenant_id', '=', tenantId)
      .where('peer_instance', '=', src.peer).where('axis', '=', src.axis).executeTakeFirst();
    return r ? String(r.cursor) : null;
  },

  async applyPage(tx: Db, tenantId: string, src: SyncSource, rawPage: unknown, opts: { onApply?: OnApply } = {}): Promise<ApplyPageResult> {
    checkSource(src);
    const parsed = changePageSchema.safeParse(rawPage);
    if (!parsed.success) {
      const i = parsed.error.issues[0]!;
      throw Errors.validation(`Trang feed ${src.peer}/${src.axis} sai khuôn ở ${i.path.join('.') || '(trang)'}: ${i.message}`, { field: i.path.join('.') });
    }
    const page = parsed.data;
    const authority = await dataAuthority.get(tx, tenantId, src.axis);
    const ids = [...new Set(page.data.map((r) => r.id))];
    const local = new Map<string, LocalVersion>();
    if (ids.length) {
      const rows = await any(tx).selectFrom('sync_inbox').select(['remote_id', 'version', 'deleted']).where('tenant_id', '=', tenantId)
        .where('peer_instance', '=', src.peer).where('axis', '=', src.axis).where('remote_id', 'in', ids).forUpdate().execute();
      for (const r of rows as { remote_id: string; version: string | number; deleted: boolean }[]) local.set(r.remote_id, { version: Number(r.version), deleted: r.deleted });
    }
    const out: ApplyPageResult = { rows: page.data.length, applied: { insert: 0, update: 0, tombstone: 0 }, skipped: { STALE: 0, DUPLICATE: 0 }, quarantined: 0, ownerUnverified: !page.meta.owner, cursor: null, done: false, blockedAt: null };
    for (const row of page.data) {
      const d = decideApply(authority, page.meta.owner, local.get(row.id), row);
      if (d.action === 'skip') { out.skipped[d.reason as 'STALE' | 'DUPLICATE']++; continue; }
      if (d.action === 'quarantine') {
        await any(tx).insertInto('sync_quarantine').values({
          tenant_id: tenantId, peer_instance: src.peer, axis: src.axis, remote_id: row.id, version: row.version, reason: d.reason,
          page_owner: page.meta.owner ? JSON.stringify(page.meta.owner) : null, row_data: JSON.stringify(row),
        }).onConflict((oc) => oc.constraint('sync_quarantine_once').doNothing()).execute();
        out.quarantined++;
        // [2026-11-30 09:15 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 phần 2 — ADR-0003 §2.6: dừng trang tại dòng cách ly đầu tiên (không áp dòng sau nó, không vượt con trỏ)
        out.blockedAt = row.id;
        break;
      }
      const v = {
        version: row.version, deleted: row.deleted, data: JSON.stringify(row.data), remote_updated_at: row.updated_at,
        ref_code: row.ref?.code ?? null, ref_as_of: row.ref?.as_of ?? null,
        owner_epoch: page.meta.owner?.epoch ?? null, owner_unverified: !!d.ownerUnverified, applied_at: new Date().toISOString(),
      };
      await any(tx).insertInto('sync_inbox').values({ tenant_id: tenantId, peer_instance: src.peer, axis: src.axis, remote_id: row.id, ...v })
        .onConflict((oc) => oc.columns(['tenant_id', 'peer_instance', 'axis', 'remote_id']).doUpdateSet(v)).execute();
      local.set(row.id, { version: row.version, deleted: row.deleted });
      // [2026-12-01 02:05 PM Johnny Chu - Chu Hoàng Anh] L-98 — dòng từng bị cách ly (vd NOT_OWNER trước khi bản chiếu theo chủ mới) nay đã áp ⇒ đóng dòng cách ly, không treo ở đối soát
      await any(tx).updateTable('sync_quarantine').set({ resolved_at: new Date().toISOString(), resolved_by: 'sync', resolution: 'applied' })
        .where('tenant_id', '=', tenantId).where('peer_instance', '=', src.peer).where('axis', '=', src.axis)
        .where('remote_id', '=', row.id).where('version', '=', row.version).where('resolved_at', 'is', null).execute();
      const act = d.action as AppliedAction;
      out.applied[act]++;
      if (opts.onApply) await opts.onApply(tx, tenantId, row, act, { peer: src.peer, axis: src.axis, ownerEpoch: page.meta.owner?.epoch ?? null, ownerUnverified: !!d.ownerUnverified });
    }
    const prev = await syncReceiver.cursor(tx, tenantId, src);
    const nxt = out.blockedAt !== null ? { cursor: prev, done: false } : nextCursor(prev, page);
    if (nxt.cursor !== null && out.blockedAt === null) {
      await any(tx).insertInto('sync_cursors').values({ tenant_id: tenantId, peer_instance: src.peer, axis: src.axis, cursor: nxt.cursor, pages: 1 })
        .onConflict((oc) => oc.columns(['tenant_id', 'peer_instance', 'axis']).doUpdateSet((eb) => ({ cursor: nxt.cursor!, pages: eb('sync_cursors.pages', '+', 1), updated_at: new Date().toISOString() }))).execute();
    }
    out.cursor = nxt.cursor;
    out.done = nxt.done;
    return out;
  },

  // [2026-12-01 05:21 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 1 — peer tuỳ chọn (màn Chủ dữ liệu c1/c6 xem theo trục, không biết trước bên phát); có giới hạn dòng; trả kèm peer
  /** Dòng đang cách ly (chưa xử lý) của một trục (một bên phát nếu có `peer`) — cho màn đối soát / Chủ dữ liệu / Bàn soi. */
  async quarantine(tx: Db, tenantId: string, src: { axis: string; peer?: string }, opts: { limit?: number } = {}) {
    checkSource({ peer: src.peer ?? 'x', axis: src.axis });
    let q = any(tx).selectFrom('sync_quarantine').select(['id', 'peer_instance', 'remote_id', 'version', 'reason', 'page_owner', 'created_at'])
      .where('tenant_id', '=', tenantId).where('axis', '=', src.axis).where('resolved_at', 'is', null);
    if (src.peer !== undefined) q = q.where('peer_instance', '=', src.peer);
    const rows = await q.orderBy('id').limit(Math.min(Math.max(opts.limit ?? 200, 1), 1000)).execute();
    return (rows as { id: string | number; peer_instance: string; remote_id: string; version: string | number; reason: string; page_owner: unknown; created_at: unknown }[])
      .map((r) => ({ id: String(r.id), peer: r.peer_instance, remoteId: r.remote_id, version: Number(r.version), reason: r.reason, pageOwner: (r.page_owner ?? null) as { instance: string; epoch: number } | null, at: new Date(r.created_at as string).toISOString() }));
  },
};
