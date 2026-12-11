// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 05:21 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 1 — action đọc của sổ nhận đồng bộ cho màn Chủ dữ liệu (c1, c6; docs/ui/CHU-DU-LIEU.md §4):
//   core.sync.quarantine (đọc, documents:read) dòng đang cách ly của một trục, kèm lý do và chủ ghi trên trang (pageOwner) — màn dùng pageOwner để đề xuất
//   "theo chủ mới" (core.authority.follow) khi lý do là NOT_OWNER. App gắn: mountActions(app, SYNC_RECEIVER_ACTIONS) — lõi không tự mở đường.
import { z } from 'zod';
import { defineAction, type AnyActionDef } from '../actions.js';
import type { Db } from '../../db/client.js';
import { syncReceiver } from './receiver.js';

const Axis = z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/, 'trục dạng chữ thường, số, _ - (vd item, partner)');
const Peer = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,119}$/, 'mã bản cài dạng chữ thường, số, . _ -');
const Row = z.object({
  id: z.string(), peer: z.string(), remoteId: z.string(), version: z.number().int(),
  reason: z.enum(['NOT_REPLICA', 'NOT_OWNER', 'STALE_EPOCH', 'EPOCH_AHEAD']),
  pageOwner: z.object({ instance: z.string(), epoch: z.number().int() }).nullable(), at: z.string(),
});

/**
 * Action `core.sync.quarantine` (GET /api/v1/sync/quarantine/:axis): list quarantined replicated rows of an axis, optionally per peer.
 * @bizcity-role EVT TRS
 */
export const syncQuarantineAction = defineAction({
  id: 'core.sync.quarantine', title: 'Dòng đồng bộ đang cách ly', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ axis: Axis, peer: Peer.optional(), limit: z.coerce.number().int().min(1).max(1000).optional() }),
  output: z.object({ items: z.array(Row) }),
  expose: { http: { method: 'GET', path: '/api/v1/sync/quarantine/:axis' }, mcp: true, ai: 'read' },
  async handler(ctx, { axis, peer, limit }) {
    const items = await syncReceiver.quarantine(ctx.data.tx as Db, ctx.tenant.id, { axis, ...(peer ? { peer } : {}) }, limit ? { limit } : {});
    return { items: items as z.infer<typeof Row>[] };
  },
});

/**
 * Sync receiver actions for apps to mount; currently only `syncQuarantineAction`.
 * @bizcity-role EVT
 */
export const SYNC_RECEIVER_ACTIONS: readonly AnyActionDef[] = [syncQuarantineAction] as AnyActionDef[];
