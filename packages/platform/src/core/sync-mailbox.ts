// @bizcity-layer P events
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-30 10:05 PM Johnny Chu - Chu Hoàng Anh] S002-4e phần 2 — hộp thư kết nối: đọc / mở một gói / thử lại / mở lại từ cách ly (mockup k4, k5 chủ duyệt
//   2026-11-30; ADR-0003 §2.4 bước 5). Chỉ đọc + đổi TRẠNG THÁI; không action nào sửa được nội dung gói (R-STD-SYNC-5).
/**
 * HỘP THƯ KẾT NỐI — REST + MCP qua defineAction (app gắn: `mountActions(app, SYNC_MAILBOX_ACTIONS)`, lõi không tự mở đường).
 *
 *   core.sync.mailbox.list    (sync:manage, đọc)  thư mục: inbox (mọi gói đến) · sent (mọi gói đi) · outbox (chờ gửi) · buffered · quarantined · failed
 *                                                  (gói đến lỗi xử lý + gói đi dead). Trạng thái vận chuyển TÁCH trạng thái nghiệp vụ.
 *   core.sync.mailbox.open    (sync:manage, đọc)  một gói: đầu thư, nội dung đã che trường nhạy cảm, biên nhận giao nhận + nghiệp vụ, dòng thời gian, bản cách ly.
 *   core.sync.mailbox.retry   (sync:manage, ghi)  gói đến `failed` ⇒ xử lý lại; gói đi `dead` lỗi tạm / crash ⇒ gửi lại. Lỗi vĩnh viễn: sửa ở nguồn, không thử lại.
 *   core.sync.mailbox.reopen  (sync:quarantine, ghi) gói đến `quarantined` ⇒ xử lý lại với NỘI DUNG GỐC; bắt buộc lý do; bản cách ly vì khác nội dung
 *                                                  (SYNC_CONTENT_MISMATCH) không mở lại được (bên gửi phải gửi mã mới).
 *   core.sync.peers.pause / resume (sync:manage, ghi, bằng chứng, không cho trợ lý) {peer, reason}: gói xếp hàng, không mất; ghi bizcity.sync.peers_paused
 *                                                  (setting_values, có phiên bản: ai / lúc nào / lý do là chính dòng phiên bản). ([2026-12-02 01:59 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k1 tạm dừng)
 *   core.sync.peers.test      (sync:manage, gửi ra ngoài, không cho trợ lý) {peer}: gửi thẳng một gói thử, trả biên nhận / lý do hỏng + thời gian. ([2026-12-02 06:47 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k2 thử kết nối)
 *   core.sync.peers.list      (sync:manage, đọc, không cho trợ lý)  mọi bản cài đã nối: địa chỉ (chỉ tên máy), loại gói gửi / nhận, khoá (mã khoá + vân tay, KHÔNG bí mật),
 *                                                  ngắt mạch, số gói chờ / thử lại / bỏ, biên nhận cuối, gói cuối, thông số kênh. ([2026-12-02 11:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 k1)
 * Chỉ gói đi tới bản cài OpenSilk (consumer `peer.*`); webhook app ngoài xem ở màn sự kiện của hệ thống. Ghi có bằng chứng (audit_logs) qua runtime action.
 */
import { z } from 'zod';
import { sql } from 'kysely';
import { defineAction, type AnyActionDef } from './actions.js';
import { registerModulePermissions } from './auth.js';
import { Errors } from './errors.js';
import { pairKeys } from './pair-check.js';
import { listPeers, peerCircuits, peerConsumer, peerLaneOf, pingPeer, PEERS_PAUSED_KEY } from './peer-delivery.js';
import { getSetting, registerCoreSetting, setSetting, settingHistory } from './settings.js';
import { listPeerSources } from './sync-inbound.js';

// Hai quyền của module `sync` (mockup k4 / k5 chủ duyệt 2026-11-30). Khai là quyền MODULE, không thêm vào quyền nền: app nào gắn hộp thư mới có;
//   bảng vai của app đang chạy (open-ketoan) không đổi. Chủ đơn vị (vai quản trị cao) có sẵn; vai khác được cấp ở màn quyền.
registerModulePermissions('sync', [
  { key: 'sync:manage', label: 'Quản lý hộp thư kết nối (xem gói, thử lại gói lỗi)', risk: 'high', resource: 'sync', operation: 'manage', roles: ['owner'] },
  { key: 'sync:quarantine', label: 'Mở lại gói từ cách ly (nội dung gốc, bắt buộc lý do)', risk: 'high', resource: 'sync', operation: 'approve', roles: ['owner'] },
]);

const FOLDERS = ['inbox', 'sent', 'outbox', 'buffered', 'quarantined', 'failed'] as const;
const SENSITIVE = /(phone|dien[-_]?thoai|sdt|email|mail|address|dia[-_]?chi|cccd|cmnd|passport|tax|mst|salary|luong|bank|tai[-_]?khoan|account|password|token|secret|birth|ngay[-_]?sinh|name|ten)/i;

/**
 * Che trường nhạy cảm theo tên khoá (giá trị ⇒ "•••"), mọi cấp. Số tiền / mã / số lượng giữ nguyên để đối chiếu.
 * @bizcity-role GRD TRS
 */
export function maskPayload(v: unknown, depth = 0): unknown {
  if (depth > 12) return '…';
  if (Array.isArray(v)) return v.map((x) => maskPayload(x, depth + 1));
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, SENSITIVE.test(k) && (typeof x !== 'object' || x === null) ? '•••' : maskPayload(x, depth + 1)]));
  }
  return v;
}

const row = z.object({
  dir: z.enum(['in', 'out']), ref: z.string(), eventId: z.string(), peer: z.string(), type: z.string(), subject: z.string(), docRef: z.string().nullable(),
  transport: z.string(), business: z.string().nullable(), reason: z.string().nullable(), at: z.string(), attempts: z.number(),
});
type Row = z.infer<typeof row>;
const iso = (d: unknown) => new Date(d as string).toISOString();

/**
 * Action `core.sync.mailbox.list` (GET /api/v1/sync/mailbox): list inbound or outbound sync packages of a folder (inbox, buffered, quarantined, failed, sent, outbox) with counts.
 * @bizcity-role EVT TRS
 */
export const syncMailboxListAction = defineAction({
  id: 'core.sync.mailbox.list', title: 'Hộp thư kết nối: danh sách gói', permission: 'sync:manage', effect: 'read', idempotency: 'natural',
  input: z.object({ folder: z.enum(FOLDERS).default('inbox'), peer: z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/).optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }),
  output: z.object({ folder: z.enum(FOLDERS), counts: z.record(z.string(), z.number()), rows: z.array(row) }),
// [2026-12-02 01:57 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k4 — chủ chọn "sửa khai báo cho đúng": sync:manage rủi ro cao ⇒ runAction chặn trợ lý; khai mcp false / ai deny cho khớp
  expose: { http: { method: 'GET', path: '/api/v1/sync/mailbox' }, mcp: false, ai: 'deny' },
  async handler(ctx, { folder, peer, limit }) {
    const tx = ctx.data.tx; const t = ctx.tenant.id;
    const inState: Record<string, string[] | null> = { inbox: null, buffered: ['buffered'], quarantined: ['quarantined'], failed: ['failed'], sent: [], outbox: [] };
    const outStatus: Record<string, string[] | null> = { sent: null, outbox: ['pending'], failed: ['dead'], inbox: [], buffered: [], quarantined: [] };
    const rows: Row[] = [];
    const ins = inState[folder];
    if (ins === null || ins!.length) {
      const r = await sql<{ id: string; event_id: string; source_instance: string; type: string; subject: string; doc_ref: string | null; state: string; reason: string | null; received_at: Date; attempts: number; outcome: string | null }>`
        SELECT id::text, event_id::text, source_instance, type, subject, event->>'docRef' AS doc_ref, state, reason, received_at, attempts, business_receipt->>'outcome' AS outcome
          FROM event_inbox WHERE tenant_id = ${t} AND (${ins === null}::boolean OR state = ANY(${ins ?? []}::text[])) AND (${peer ?? null}::text IS NULL OR source_instance = ${peer ?? null})
         ORDER BY id DESC LIMIT ${limit}`.execute(tx);
      for (const x of r.rows) rows.push({ dir: 'in', ref: x.id, eventId: x.event_id, peer: x.source_instance, type: x.type, subject: x.subject, docRef: x.doc_ref,
        transport: 'received', business: x.state === 'received' ? null : x.outcome ?? x.state, reason: x.reason, at: iso(x.received_at), attempts: x.attempts });
    }
    const outs = outStatus[folder];
    if (outs === null || outs!.length) {
      const r = await sql<{ consumer: string; event_id: string; type: string; subject: string; status: string; attempts: number; error_class: string | null; last_error: string | null; occurred_at: Date; outcome: string | null; reason: string | null }>`
        SELECT d.consumer, d.event_id::text, o.type, o.subject, d.status, d.attempts, d.error_class, d.last_error, o.occurred_at,
               d.business_receipt->>'outcome' AS outcome, d.business_receipt->>'reason' AS reason
          FROM event_deliveries d JOIN event_outbox o ON o.id = d.event_id
         WHERE d.tenant_id = ${t} AND d.consumer LIKE 'peer.%' AND (${outs === null}::boolean OR d.status = ANY(${outs ?? []}::text[]))
           AND (${peer ?? null}::text IS NULL OR d.consumer = ${`peer.${peer ?? ''}`})
         ORDER BY o.seq DESC LIMIT ${limit}`.execute(tx);
      for (const x of r.rows) rows.push({ dir: 'out', ref: `${x.consumer.slice(5)}/${x.event_id}`, eventId: x.event_id, peer: x.consumer.slice(5), type: x.type, subject: x.subject, docRef: null,
        transport: x.status === 'done' ? 'received' : x.status === 'pending' ? (x.attempts ? 'retrying' : 'waiting') : x.status, business: x.outcome, reason: x.reason ?? (x.status === 'dead' ? x.error_class : null), at: iso(x.occurred_at), attempts: x.attempts });
    }
    rows.sort((a, b) => (a.at < b.at ? 1 : -1));
    const c = (await sql<{ k: string; n: number }>`
      SELECT 'in:' || state AS k, count(*)::int AS n FROM event_inbox WHERE tenant_id = ${t} GROUP BY state
      UNION ALL SELECT 'out:' || status, count(*)::int FROM event_deliveries WHERE tenant_id = ${t} AND consumer LIKE 'peer.%' GROUP BY status`.execute(tx)).rows;
    return { folder, counts: Object.fromEntries(c.map((x) => [x.k, x.n])), rows: rows.slice(0, limit) };
  },
});

const REF = z.string().regex(/^(\d{1,18}|[a-z0-9][a-z0-9-]{1,62}\/[0-9a-f-]{36})$/);

/**
 * Action `core.sync.mailbox.open` (GET /api/v1/sync/mailbox/:dir/:ref): return the details of one inbound or outbound sync package.
 * @bizcity-role EVT TRS
 */
export const syncMailboxOpenAction = defineAction({
  id: 'core.sync.mailbox.open', title: 'Hộp thư kết nối: mở một gói', permission: 'sync:manage', effect: 'read', idempotency: 'natural',
  input: z.object({ dir: z.enum(['in', 'out']), ref: REF }),
  output: z.record(z.string(), z.unknown()),
// [2026-12-02 01:57 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k4 — chủ chọn "sửa khai báo cho đúng": sync:manage rủi ro cao ⇒ runAction chặn trợ lý; khai mcp false / ai deny cho khớp
  expose: { http: { method: 'GET', path: '/api/v1/sync/mailbox/:dir/:ref' }, mcp: false, ai: 'deny' },
  async handler(ctx, { dir, ref }) {
    const tx = ctx.data.tx; const t = ctx.tenant.id;
    if (dir === 'in') {
      if (!/^\d+$/.test(ref)) throw Errors.validation('Mã gói đến là số', { field: 'ref' });
      const g = (await sql<Record<string, unknown>>`
        SELECT id::text, event_id::text, source_instance, type, version, subject, body_hash, event, key_id, state, reason, conflict_of::text, receipt, received_at, processed_at,
               attempts, last_error, next_check_at, business_receipt, business_receipt_at, trace_parent
          FROM event_inbox WHERE id = ${ref}::bigint AND tenant_id = ${t}`.execute(tx)).rows[0];
      if (!g) throw Errors.notFound('gói');
      const conflicts = (await sql<{ id: string; body_hash: string; received_at: Date }>`
        SELECT id::text, body_hash, received_at FROM event_inbox WHERE conflict_of = ${g.conflict_of ?? g.id}::bigint AND tenant_id = ${t} ORDER BY id`.execute(tx)).rows;
      const ev = g.event as Record<string, unknown>;
      return {
        dir, ref, header: { from: g.source_instance, eventId: g.event_id, idempotencyKey: g.event_id, type: g.type, version: g.version, subject: g.subject, docRef: ev.docRef ?? null,
          bodyHash: g.body_hash, keyId: g.key_id, traceparent: g.trace_parent, conflictOf: g.conflict_of },
        state: g.state, reason: g.reason, content: { ...ev, data: maskPayload(ev.data) }, deliveryReceipt: g.receipt, businessReceipt: g.business_receipt,
        timeline: { receivedAt: g.received_at, processedAt: g.processed_at, attempts: g.attempts, lastError: g.last_error, nextCheckAt: g.next_check_at, businessReceiptAt: g.business_receipt_at },
        conflicts: conflicts.map((x) => ({ ref: x.id, bodyHash: x.body_hash, receivedAt: iso(x.received_at) })),
        canRetry: g.state === 'failed', canReopen: g.state === 'quarantined' && g.reason !== 'SYNC_CONTENT_MISMATCH',
      };
    }
    const [peer, eventId] = ref.split('/') as [string, string];
    const d = (await sql<Record<string, unknown>>`
      SELECT d.status, d.attempts, d.started_attempts, d.next_at, d.last_error, d.error_class, d.receipt, d.receipt_at, d.business_receipt, d.business_receipt_at, d.done_at,
             o.id::text AS event_id, o.type, o.version, o.subject, o.source_module, o.data, o.occurred_at, o.trace_parent, o.correlation_id
        FROM event_deliveries d JOIN event_outbox o ON o.id = d.event_id
       WHERE d.consumer = ${`peer.${peer}`} AND d.event_id = ${eventId}::uuid AND d.tenant_id = ${t}`.execute(tx)).rows[0];
    if (!d) throw Errors.notFound('gói');
    return {
      dir, ref, header: { to: peer, eventId: d.event_id, idempotencyKey: d.event_id, type: d.type, version: d.version, subject: d.subject, module: d.source_module, traceparent: d.trace_parent, correlationId: d.correlation_id },
      state: d.status, errorClass: d.error_class, content: { data: maskPayload(d.data) }, deliveryReceipt: d.receipt, businessReceipt: d.business_receipt,
      timeline: { occurredAt: d.occurred_at, attempts: d.attempts, startedAttempts: d.started_attempts, nextAt: d.next_at, lastError: d.last_error, receiptAt: d.receipt_at, doneAt: d.done_at, businessReceiptAt: d.business_receipt_at },
      canRetry: d.status === 'dead' && d.error_class !== 'permanent', canReopen: false,
    };
  },
});

/**
 * Action `core.sync.mailbox.retry`: reset a failed inbound package or dead outbound delivery so it is retried; conflict if it is not in a retryable state.
 * @bizcity-role EVT TRS
 */
export const syncMailboxRetryAction = defineAction({
  id: 'core.sync.mailbox.retry', title: 'Hộp thư kết nối: thử lại gói lỗi', permission: 'sync:manage', effect: 'write', idempotency: 'required', sideEffects: ['external'],
  input: z.object({ dir: z.enum(['in', 'out']), ref: REF, reason: z.string().trim().min(5).max(500) }),
  output: z.object({ ok: z.literal(true), state: z.string() }),
// [2026-12-02 01:57 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k4 — chủ chọn "sửa khai báo cho đúng": sync:manage rủi ro cao ⇒ runAction chặn trợ lý; khai mcp false / ai deny cho khớp
  expose: { http: { method: 'POST', path: '/api/v1/sync/mailbox/retry' }, mcp: false, ai: 'deny' },
  evidence: { objectType: 'sync-package', objectId: (i) => `${i.dir}:${i.ref}` },
  async handler(ctx, { dir, ref }) {
    const tx = ctx.data.tx; const t = ctx.tenant.id;
    if (dir === 'in') {
      if (!/^\d+$/.test(ref)) throw Errors.validation('Mã gói đến là số', { field: 'ref' });
      const r = await sql`UPDATE event_inbox SET state = 'received', attempts = 0, last_error = NULL, next_check_at = now() WHERE id = ${ref}::bigint AND tenant_id = ${t} AND state = 'failed'`.execute(tx);
      if (!Number(r.numAffectedRows ?? 0)) throw Errors.conflict('Chỉ thử lại được gói đến đang lỗi xử lý', { reason: 'SYNC_NOT_RETRYABLE' });
      return { ok: true as const, state: 'received' };
    }
    const [peer, eventId] = ref.split('/') as [string, string];
    const r = await sql`UPDATE event_deliveries SET status = 'pending', attempts = 0, started_attempts = 0, next_at = now(), locked_until = NULL, lease_token = NULL, error_class = NULL
       WHERE consumer = ${`peer.${peer}`} AND event_id = ${eventId}::uuid AND tenant_id = ${t} AND status = 'dead' AND error_class IS DISTINCT FROM 'permanent'`.execute(tx);
    if (!Number(r.numAffectedRows ?? 0)) throw Errors.conflict('Chỉ gửi lại được gói đi hết lượt vì lỗi tạm / tiến trình dừng; lỗi vĩnh viễn phải sửa ở nguồn', { reason: 'SYNC_NOT_RETRYABLE' });
    return { ok: true as const, state: 'pending' };
  },
});

/**
 * Action `core.sync.mailbox.reopen`: move a quarantined inbound package back to `received` for reprocessing; refuses content-mismatch quarantines. Requires `sync:quarantine`.
 * @bizcity-role EVT TRS
 */
export const syncMailboxReopenAction = defineAction({
  id: 'core.sync.mailbox.reopen', title: 'Hộp thư kết nối: mở lại gói từ cách ly', permission: 'sync:quarantine', effect: 'write', idempotency: 'required', sideEffects: ['external'],
  input: z.object({ ref: z.string().regex(/^\d{1,18}$/), reason: z.string().trim().min(5).max(500) }),
  output: z.object({ ok: z.literal(true), state: z.literal('received') }),
  // [2026-12-02 01:57 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k4 — mcp false cho khớp ai deny (chủ chọn sửa khai báo cho đúng)
  expose: { http: { method: 'POST', path: '/api/v1/sync/mailbox/reopen' }, mcp: false, ai: 'deny' },
  evidence: { objectType: 'sync-package', objectId: (i) => `in:${i.ref}` },
  async handler(ctx, { ref }) {
    const tx = ctx.data.tx; const t = ctx.tenant.id;
    const g = (await sql<{ state: string; reason: string | null; conflict_of: string | null }>`SELECT state, reason, conflict_of::text FROM event_inbox WHERE id = ${ref}::bigint AND tenant_id = ${t} FOR UPDATE`.execute(tx)).rows[0];
    if (!g) throw Errors.notFound('gói');
    if (g.state !== 'quarantined') throw Errors.conflict('Gói không ở cách ly', { reason: 'SYNC_NOT_QUARANTINED' });
    if (g.conflict_of || g.reason === 'SYNC_CONTENT_MISMATCH') throw Errors.conflict('Gói cách ly vì khác nội dung bản đã nhận: bên gửi phải gửi mã mới, không mở lại được', { reason: 'SYNC_CONTENT_MISMATCH' });
    await sql`UPDATE event_inbox SET state = 'received', reason = NULL, attempts = 0, last_error = NULL, next_check_at = now() WHERE id = ${ref}::bigint AND tenant_id = ${t}`.execute(tx);
    return { ok: true as const, state: 'received' as const };
  },
});

// [2026-12-02 11:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 k1 — màn Kết nối: một dòng mỗi bản cài đã nối (khai registerPeer để gửi và / hoặc registerPeerSource để nhận). Khuôn đã chốt với lane I 2026-12-02.
//   Đọc bộ nhớ tiến trình (khai báo, ngắt mạch) + sổ giao (event_deliveries); không bảng mới. paused luôn null tới khi chủ duyệt việc lưu tạm dừng.
//   Khoá: chỉ mã khoá + vân tay (SHA-256 16 hex) — không bao giờ bí mật, không mã đối chiếu (đó là core.sync.pair-code, settings:write, không cho trợ lý).
//   Đọc khoá ở kho bí mật lỗi ⇒ keys rỗng + keysError (một dòng, không lộ chi tiết kho) — không làm hỏng cả danh sách.
const LaneOut = z.object({ baseDelayMs: z.number(), maxDelayMs: z.number(), timeoutMs: z.number(), maxAttempts: z.number(), breakerAfter: z.number(), breakerBaseMs: z.number(), breakerMaxMs: z.number() });
const PeerOut = z.object({
  instance: z.string(), url: z.string().nullable(), sends: z.array(z.string()), receives: z.array(z.string()),
  keys: z.array(z.object({ keyId: z.string(), direction: z.enum(['gui', 'nhan']), fingerprint: z.string() })), keysError: z.string().nullable(),
  circuit: z.object({ state: z.enum(['closed', 'open', 'half_open']), fails: z.number(), openUntil: z.string().nullable() }).nullable(),
  deliveries: z.object({ pending: z.number(), retry: z.number(), dead: z.number(), oldestPendingAt: z.string().nullable() }),
  lastReceiptAt: z.string().nullable(), lastSentAt: z.string().nullable(),
  paused: z.object({ by: z.string(), at: z.string(), reason: z.string() }).nullable(),
  lane: LaneOut.nullable(),
});
// [2026-12-02 01:59 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k1 tạm dừng — khoá lõi: chủ chọn lưu ở setting_values (2026-12-02). Loại B (vận hành), chỉ người có sync:manage ghi.
registerCoreSetting({ key: PEERS_PAUSED_KEY, owner: 'core', scopes: ['tenant'], storage: 'setting_values', default: '[]', class: 'B', permission: 'sync:manage', valueType: 'string[]' });
type Paused = { by: string; at: string; reason: string };
/** Bản cài đang tạm dừng của đơn vị ⇒ ai / lúc nào / lý do: phiên bản CŨ NHẤT trong chuỗi phiên bản liên tiếp gần nhất còn chứa bản cài đó. */
async function pausedMap(tx: Parameters<typeof getSetting>[0], tenantId: string): Promise<Map<string, Paused>> {
  const cur = (await getSetting(tx, tenantId, PEERS_PAUSED_KEY)).value;
  const names = Array.isArray(cur) ? (cur as string[]) : [];
  const out = new Map<string, Paused>();
  if (!names.length) return out;
  const hist = (await settingHistory(tx, tenantId, PEERS_PAUSED_KEY)).filter((h) => h.scope === 'tenant');
  for (const p of names) {
    let from: (typeof hist)[number] | undefined;
    for (const h of hist) { if (Array.isArray(h.value) && (h.value as string[]).includes(p)) from = h; else break; }
    out.set(p, { by: from?.by ?? 'không rõ', at: from?.at ?? new Date(0).toISOString(), reason: from?.reason ?? '' });
  }
  return out;
}
const hostOf = (u: string): string | null => { try { return new URL(u).host; } catch { return null; } };
/**
 * Action `core.sync.peers.list` (GET /api/v1/sync/peers): list connected installs with send/receive roles, circuit state, pause state and delivery statistics.
 * @bizcity-role EVT TRS
 */
export const syncPeersListAction = defineAction({
  id: 'core.sync.peers.list', title: 'Kết nối: các bản cài đã nối', permission: 'sync:manage', effect: 'read', idempotency: 'natural',
  input: z.object({}),
  output: z.object({ peers: z.array(PeerOut) }),
  // sync:manage là quyền rủi ro cao ⇒ runAction không cho trợ lý gọi (BIZCITY-MODULE §3); khai đúng thực tế: không mở MCP
  expose: { http: { method: 'GET', path: '/api/v1/sync/peers' }, mcp: false, ai: 'deny' },
  async handler(ctx) {
    const tx = ctx.data.tx; const t = ctx.tenant.id;
    const sends = new Map(listPeers().map((d) => [d.instance, d]));
    const recvs = new Map(listPeerSources().map((d) => [d.instance, d]));
    const names = [...new Set([...sends.keys(), ...recvs.keys()])].sort();
    const circuits = new Map(peerCircuits().map((c) => [c.consumer, c]));
    const paused = await pausedMap(tx, t);
    const st = new Map((await sql<{ consumer: string; pending: number; retry: number; dead: number; oldest: Date | null; receipt: Date | null; sent: Date | null }>`
      SELECT d.consumer,
             count(*) FILTER (WHERE d.status = 'pending' AND d.attempts = 0)::int AS pending,
             count(*) FILTER (WHERE d.status = 'pending' AND d.attempts > 0)::int AS retry,
             count(*) FILTER (WHERE d.status = 'dead')::int AS dead,
             min(o.occurred_at) FILTER (WHERE d.status = 'pending') AS oldest,
             max(d.receipt_at) AS receipt, max(o.occurred_at) AS sent
        FROM event_deliveries d JOIN event_outbox o ON o.id = d.event_id
       WHERE d.tenant_id = ${t} AND d.consumer LIKE 'peer.%' GROUP BY d.consumer`.execute(tx)).rows.map((r) => [r.consumer, r]));
    const peers = [];
    for (const instance of names) {
      const s = sends.get(instance); const r = recvs.get(instance);
      const c = s ? circuits.get(peerConsumer(instance)) : undefined;
      const d = st.get(peerConsumer(instance));
      let keys: { keyId: string; direction: 'gui' | 'nhan'; fingerprint: string }[] = []; let keysError: string | null = null;
      try { keys = (await pairKeys(t, instance)).map(({ keyId, direction, fingerprint }) => ({ keyId, direction, fingerprint })); }
      catch { keysError = 'Không đọc được khoá kết nối ở kho bí mật'; }
      const lane = peerLaneOf(instance);
      peers.push({
        instance, url: s ? hostOf(s.url) : null, sends: s ? [...s.on] : [], receives: r ? [...r.on] : [], keys, keysError,
        circuit: c ? { state: c.state === 'half-open' ? 'half_open' as const : c.state, fails: c.failures, openUntil: c.openUntil } : null,
        deliveries: { pending: d?.pending ?? 0, retry: d?.retry ?? 0, dead: d?.dead ?? 0, oldestPendingAt: d?.oldest ? iso(d.oldest) : null },
        lastReceiptAt: d?.receipt ? iso(d.receipt) : null, lastSentAt: d?.sent ? iso(d.sent) : null, paused: paused.get(instance) ?? null,
        lane: lane ? { baseDelayMs: lane.baseDelayMs, maxDelayMs: lane.maxDelayMs, timeoutMs: lane.timeoutMs, maxAttempts: lane.maxAttempts, breakerAfter: lane.breakerAfter, breakerBaseMs: lane.breakerBaseMs, breakerMaxMs: lane.breakerMaxMs } : null,
      });
    }
    return { peers };
  },
});

// [2026-12-02 01:59 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k1 tạm dừng — tạm dừng / chạy lại gửi tới một bản cài (chủ duyệt 2026-12-02). Chỉ bản cài đã khai registerPeer (có kênh gửi). Gói mới vẫn vào hàng đợi;
//   vòng gửi bỏ qua (không tốn lần thử, không mở ngắt mạch). Gọi lại khi đã ở trạng thái đó ⇒ không ghi phiên bản mới (changed: false).
const PeerArg = z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/, 'mã bản cài dạng chữ thường, số, -');
const PauseOut = z.object({ peer: z.string(), paused: z.object({ by: z.string(), at: z.string(), reason: z.string() }).nullable(), changed: z.boolean() });
async function setPaused(ctx: { data: { tx: unknown }; tenant: { id: string }; actor: { id: string }; can(p: string): boolean }, peer: string, on: boolean, reason: string | undefined) {
  // [2026-12-02 08:31 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-NOT-FOUND — notFound tự thêm "Không tìm thấy": chỉ truyền tên thứ cần tìm
  if (!listPeers().some((d) => d.instance === peer)) throw Errors.notFound(`kết nối gửi tới bản cài ${peer}`);
  const tx = ctx.data.tx as Parameters<typeof getSetting>[0];
  await sql`SELECT pg_advisory_xact_lock(hashtext(${'sync.peers_paused:' + ctx.tenant.id}))`.execute(tx); // hai người bấm cùng lúc không làm mất tên nhau
  const cur = (await getSetting(tx, ctx.tenant.id, PEERS_PAUSED_KEY)).value;
  const names = Array.isArray(cur) ? (cur as string[]) : [];
  const has = names.includes(peer);
  if (has !== on) {
    const next = on ? [...names, peer].sort() : names.filter((x) => x !== peer);
    await setSetting(tx, { tenantId: ctx.tenant.id, actor: ctx.actor.id, can: (p) => ctx.can(p) }, PEERS_PAUSED_KEY,
      { value: next, reason: reason?.trim() || (on ? undefined : 'chạy lại') });
  }
  return { peer, paused: (await pausedMap(tx, ctx.tenant.id)).get(peer) ?? null, changed: has !== on };
}
/**
 * Action `core.sync.peers.pause` (POST /api/v1/sync/peers/:peer/pause): pause outbound delivery to a peer install, with a required reason.
 * @bizcity-role EVT
 */
export const syncPeersPauseAction = defineAction({
  id: 'core.sync.peers.pause', title: 'Kết nối: tạm dừng gửi tới một bản cài', permission: 'sync:manage', effect: 'write', idempotency: 'required', sideEffects: ['settings'],
  input: z.object({ peer: PeerArg, reason: z.string().trim().min(3, 'lý do tạm dừng ít nhất 3 ký tự').max(500) }),
  output: PauseOut,
  expose: { http: { method: 'POST', path: '/api/v1/sync/peers/:peer/pause' }, mcp: false, ai: 'deny' },
  evidence: { objectType: 'sync-peer', objectId: (i) => i.peer },
  async handler(ctx, { peer, reason }) { return setPaused(ctx as never, peer, true, reason); },
});
/**
 * Action `core.sync.peers.resume` (POST /api/v1/sync/peers/:peer/resume): resume outbound delivery to a paused peer install.
 * @bizcity-role EVT
 */
export const syncPeersResumeAction = defineAction({
  id: 'core.sync.peers.resume', title: 'Kết nối: chạy lại gửi tới một bản cài', permission: 'sync:manage', effect: 'write', idempotency: 'required', sideEffects: ['settings'],
  input: z.object({ peer: PeerArg, reason: z.string().trim().max(500).optional() }),
  output: PauseOut,
  expose: { http: { method: 'POST', path: '/api/v1/sync/peers/:peer/resume' }, mcp: false, ai: 'deny' },
  evidence: { objectType: 'sync-peer', objectId: (i) => i.peer },
  async handler(ctx, { peer, reason }) { return setPaused(ctx as never, peer, false, reason); },
});

// [2026-12-02 06:47 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k2 thử kết nối — "Thử kết nối" (chủ duyệt 2026-12-02: gói thử riêng, gửi thẳng, bên nhận trả biên nhận không xử lý). Lỗi kết nối KHÔNG phải lỗi action:
//   trả 200 với ok=false + stage + reason + message để màn hình hiện đúng chỗ hỏng. Bản cài chưa khai gửi ⇒ NOT_FOUND.
const PingOut = z.object({
  peer: z.string(), ok: z.boolean(), stage: z.enum(['ok', 'key', 'network', 'http', 'receipt']), eventId: z.string(),
  httpStatus: z.number().nullable(), reason: z.string().nullable(), message: z.string(), latencyMs: z.number(), receivedAt: z.string().nullable(),
});
const SYNC_ACTOR_KINDS = ['user', 'apikey', 'ai', 'system'] as const;
/**
 * Action `core.sync.peers.test` (POST /api/v1/sync/peers/:peer/test): send a test package via `pingPeer` and return where it failed; not-found if no outbound peer is declared.
 * @bizcity-role EVT TRS
 */
export const syncPeersTestAction = defineAction({
  id: 'core.sync.peers.test', title: 'Kết nối: thử kết nối tới một bản cài', permission: 'sync:manage', effect: 'write', idempotency: 'natural', sideEffects: ['external'],
  input: z.object({ peer: PeerArg }),
  output: PingOut,
  expose: { http: { method: 'POST', path: '/api/v1/sync/peers/:peer/test' }, mcp: false, ai: 'deny' },
  evidence: { objectType: 'sync-peer', objectId: (i) => i.peer },
  async handler(ctx, { peer }) {
    const t = await ctx.data.tx.selectFrom('tenants').select('code').where('id', '=', ctx.tenant.id as never).executeTakeFirst();
    // [2026-12-02 08:31 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-NOT-FOUND — câu lỗi: "Không tìm thấy đơn vị" / "Không tìm thấy kết nối gửi tới bản cài …" (trước lặp chữ)
    if (!t) throw Errors.notFound('đơn vị');
    const kind = (SYNC_ACTOR_KINDS as readonly string[]).includes(ctx.actor.kind) ? (ctx.actor.kind as (typeof SYNC_ACTOR_KINDS)[number]) : 'user';
    const r = await pingPeer({ instance: peer, tenantId: ctx.tenant.id, tenantCode: String(t.code), actor: { kind, id: ctx.actor.id.slice(0, 120) } });
    if (!r) throw Errors.notFound(`kết nối gửi tới bản cài ${peer}`);
    ctx.evidence.note('ping', { ok: r.ok, stage: r.stage, reason: r.reason, httpStatus: r.httpStatus, latencyMs: r.latencyMs });
    return r;
  },
});

/**
 * Sync mailbox and peer actions for apps to mount: mailbox list/open/retry/reopen and peers list/pause/resume/test.
 * @bizcity-role EVT TRS
 */
export const SYNC_MAILBOX_ACTIONS: AnyActionDef[] = [syncMailboxListAction, syncMailboxOpenAction, syncMailboxRetryAction, syncMailboxReopenAction, syncPeersListAction, syncPeersPauseAction, syncPeersResumeAction, syncPeersTestAction] as AnyActionDef[];
