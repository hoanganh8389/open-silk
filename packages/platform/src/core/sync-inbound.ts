// @bizcity-layer P events
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-30 08:58 PM Johnny Chu - Chu Hoàng Anh] S002-4c — điểm nhận + sổ nhận giữa các bản cài (ADR-0003 §2.4, bizcity_sync@1 0.1 §4–§6, migration 0013).
/**
 * NHẬN TỪ BẢN CÀI KHÁC — một đường cho sự kiện và chứng từ (ADR-0003 D-2).
 *
 *   registerPeerSource(def)   khai một bản cài được phép gửi tới đây: loại sự kiện nhận, khoá ghép cặp (theo Key-Id, hai khoá song song khi xoay),
 *                              khoá đã thu hồi, đơn vị đích được phép. Không khai ⇒ không nhận (không tự tin bản cài lạ).
 *   receiveDelivery(req)      thứ tự kiểm (BIZCITY-SYNC §5): trần kích thước ⇒ chữ ký + cửa sổ thời gian + khoá còn hiệu lực ⇒ phong bì ⇒ nguồn trong
 *                              phong bì = nguồn đã ký ⇒ đích là bản cài này + đơn vị có thật ⇒ loại sự kiện được phép ⇒ ghi sổ nhận ⇒ COMMIT ⇒ trả lời.
 *                              Sai ở bước nào thì từ chối ở bước đó, KHÔNG ghi sổ nhận (trừ cùng mã khác nội dung: ghi dòng cách ly rồi 409).
 *   mountSyncInbound(app)     gắn `POST /api/v1/sync/inbound` (+ bí danh `POST /api/v1/documents/inbound`): route công khai về phiên người dùng,
 *                              xác thực bằng chữ ký cặp bản cài; giữ thân THÔ để kiểm chữ ký.
 *
 *                              Gói thử kết nối (bizcity.sync.ping.sent): qua ①…⑤ rồi trả biên nhận gói thử ngay, không ghi sổ nhận. ([2026-12-02 06:47 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k2 thử kết nối)
 * Sổ nhận chỉ NHẬN (trạng thái `received`). Xử lý nghiệp vụ, đệm, biên nhận nghiệp vụ: S002-4e.
 */
import { sql } from 'kysely';
import type { FastifyInstance } from 'fastify';
import { ERROR_CATALOG, ERROR_CODES, type ErrorCode } from '@bizcity/contracts';
import { db } from '../db/client.js';
import { AppError } from './errors.js';
import { selfInstance } from './instance.js';
import { currentRequest, withRequestContext } from './request-context.js';
import { PING_EVENT_TYPE, SYNC_CONTRACT, bodyHash, deliveryEnvelopeSchema, inboxDecision, verifySignature, type DeliveryReceipt, type PingReceipt, type SyncTarget } from './sync-wire.js';

/**
 * Peer instance allowed to send events here: instance id, accepted event types, a pairing-key resolver (active and revoked key ids) and the handling options.
 * @bizcity-role CTR INT EVT
 */
export interface PeerSourceDef {
  /** Bản cài gửi (khớp `Bizcity-Source-Instance` và `event.source.instance`). */
  instance: string;
  /** Loại sự kiện nhận từ bản cài này. */
  on: string[];
  /** Khoá ghép cặp đang hiệu lực theo Key-Id (đọc từ kho bí mật mỗi lần — xoay / thu hồi có hiệu lực ngay) + Key-Id đã thu hồi. */
  keys(): Promise<{ active: Record<string, string>; revoked?: string[] }>;
  /** Slug đơn vị đích được phép nhận từ bản cài này; bỏ trống = mọi đơn vị có thật ở đây. */
  tenants?: string[];
  // [2026-12-03 12:07 AM Johnny Chu - Chu Hoàng Anh] SYNC-PULL — kéo từ chủ (BIZCITY-SYNC §5b): trục bản cài này được đọc digest / feed ở đây; bỏ trống = không đọc trục nào
  reads?: string[];
}

const INSTANCE_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;
const TYPE_RE = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+){2,}$/;
const TRACEPARENT_RE = /^[0-9a-f]{2}-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$/;
/**
 * Trần thân một gói (byte). Gói lớn hơn: gửi tham chiếu chứng từ, không nhét cả chứng từ.
 * @bizcity-role GRD INT
 */
export const SYNC_MAX_BYTES = 256 * 1024;
const sources = new Map<string, PeerSourceDef>();

/**
 * Khai một bản cài được phép gửi tới đây. Khai trùng ⇒ lỗi.
 * @bizcity-role INT RNT
 */
export function registerPeerSource(def: PeerSourceDef): void {
  if (!INSTANCE_RE.test(def.instance)) throw new Error(`Nguồn "${def.instance}": instance phải dạng [a-z0-9-]`);
  for (const t of def.on) if (!TYPE_RE.test(t)) throw new Error(`Nguồn ${def.instance}: loại sự kiện "${t}" sai khuôn`);
  // [2026-12-03 12:07 AM Johnny Chu - Chu Hoàng Anh] SYNC-PULL — trục được đọc phải đúng khuôn mã trục
  for (const ax of def.reads ?? []) if (!/^[a-z][a-z0-9_]{0,39}$/.test(ax)) throw new Error(`Nguồn ${def.instance}: trục đọc "${ax}" sai khuôn`);
  if (sources.has(def.instance)) throw new Error(`Nguồn ${def.instance} khai hai lần`);
  sources.set(def.instance, def);
}
// [2026-12-01 07:27 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2b — đọc khai báo nguồn (đối chiếu khoá đã dán, core/pair-check.ts); không lộ ra ngoài lõi qua HTTP
/**
 * Return the registered peer source for `instance`, or `undefined` if that instance may not deliver here.
 * @bizcity-role INT
 */
export const peerSourceOf = (instance: string): PeerSourceDef | undefined => sources.get(instance);
// [2026-12-02 11:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 k1 — màn Kết nối liệt kê mọi bản cài được phép gửi tới đây (core.sync.peers.list)
/**
 * Return all registered peer sources allowed to deliver events to this instance.
 * @bizcity-role INT
 */
export const listPeerSources = (): PeerSourceDef[] => [...sources.values()];

const fail = (code: ErrorCode, reason: string, message: string, extra: Record<string, unknown> = {}) =>
  new AppError(code, message, ERROR_CATALOG[code].http, { reason, ...extra });

/**
 * Incoming sync delivery as seen by `receiveDelivery`: HTTP headers, raw body, optional current time and request id.
 * @bizcity-role CTR INT
 */
export interface InboundRequest { headers: Record<string, string | string[] | undefined>; rawBody: string; now?: number; requestId?: string }
/**
 * Reply to an incoming sync delivery: status 200/202 with a delivery or ping receipt, or 409 with a conflict error.
 * @bizcity-role CTR INT
 */
export interface InboundResponse { status: 200 | 202 | 409; body: DeliveryReceipt | PingReceipt | { ok: false; error: { code: 'CONFLICT'; message: string; details: { reason: 'SYNC_CONTENT_MISMATCH' } } } }

const h = (headers: InboundRequest['headers'], k: string) => { const v = headers[k]; return Array.isArray(v) ? v[0] : v; };

/**
 * Nhận một gói. Lỗi kiểm ⇒ ném AppError (code + details.reason theo BIZCITY-SYNC §6); nhận / trùng / xung đột ⇒ trả lời.
 * @bizcity-role INT EVT GRD
 */
export async function receiveDelivery(req: InboundRequest): Promise<InboundResponse> {
  // ① trần kích thước
  if (Buffer.byteLength(req.rawBody, 'utf8') > SYNC_MAX_BYTES) throw fail(ERROR_CODES.VALIDATION, 'SYNC_TOO_LARGE', `Gói vượt ${SYNC_MAX_BYTES} byte`);
  // ② chữ ký — nguồn lạ cũng trả SYNC_SIGNATURE_INVALID (không cho biết bản cài nào có ở đây)
  const from = h(req.headers, 'bizcity-source-instance') ?? '';
  const src = sources.get(from);
  const keys = src ? await src.keys() : { active: {} };
  const why = verifySignature({ header: h(req.headers, 'bizcity-signature'), keyId: h(req.headers, 'bizcity-key-id'), rawBody: req.rawBody, now: req.now ?? Math.floor(Date.now() / 1000), keys: keys.active, revoked: keys.revoked });
  if (why || !src) throw fail(ERROR_CODES.UNAUTHORIZED, why ?? 'SYNC_SIGNATURE_INVALID', 'Chữ ký giữa hai bản cài không hợp lệ');
  // ③ phong bì
  let parsed: unknown;
  try { parsed = JSON.parse(req.rawBody); } catch { throw fail(ERROR_CODES.VALIDATION, 'SYNC_ENVELOPE_INVALID', 'Thân không phải JSON'); }
  const r = deliveryEnvelopeSchema.safeParse(parsed);
  if (!r.success) throw fail(ERROR_CODES.VALIDATION, 'SYNC_ENVELOPE_INVALID', 'Phong bì không đúng bizcity_sync@1', { field: r.error.issues[0]?.path.join('.') ?? '' });
  const env = r.data;
  // ④ nguồn trong phong bì phải là bản cài đã ký (không tin trường tự khai)
  if (env.event.source.instance !== src.instance) throw fail(ERROR_CODES.FORBIDDEN, 'SYNC_PEER_NOT_ALLOWED', 'Nguồn trong phong bì khác bản cài đã ký');
  // ⑤ đích: bản cài này + đơn vị có thật (và được phép)
  if (env.target.instance !== selfInstance()) throw fail(ERROR_CODES.NOT_FOUND, 'SYNC_TARGET_UNKNOWN', 'Đích không phải bản cài này');
  if (src.tenants && !src.tenants.includes(env.target.tenant)) throw fail(ERROR_CODES.NOT_FOUND, 'SYNC_TARGET_UNKNOWN', 'Đơn vị đích không có ở đây');
  const t = await db.selectFrom('tenants').select('id').where('code', '=', env.target.tenant).where('is_active', '=', true).executeTakeFirst();
  if (!t) throw fail(ERROR_CODES.NOT_FOUND, 'SYNC_TARGET_UNKNOWN', 'Đơn vị đích không có ở đây');
  // [2026-12-02 06:47 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k2 thử kết nối — gói thử: mọi bản cài đã ghép cặp được gửi; trả biên nhận ngay, không ghi sổ nhận, không chạy handler, không phát gì
  if (env.event.type === PING_EVENT_TYPE) {
    return { status: 200, body: { contract: SYNC_CONTRACT, kind: 'ping', eventId: env.event.id, source: src.instance, target: env.target, bodyHash: bodyHash(env.event), receivedAt: new Date().toISOString() } };
  }
  // ⑥ loại sự kiện được phép từ nguồn này
  if (!src.on.includes(env.event.type)) throw fail(ERROR_CODES.FORBIDDEN, 'SYNC_PEER_NOT_ALLOWED', 'Bản cài gửi chưa được phép gửi loại sự kiện này');
  // ⑦ sổ nhận — một giao dịch trong ngữ cảnh đơn vị đích (RLS); trả lời SAU commit
  const tenantId = String(t.id);
  const hash = bodyHash(env.event);
  const target: SyncTarget = env.target;
  const tp = h(req.headers, 'traceparent');
  const keyId = h(req.headers, 'bizcity-key-id')!;
  const fresh: DeliveryReceipt = { contract: SYNC_CONTRACT, kind: 'delivery', eventId: env.event.id, source: src.instance, target, bodyHash: hash, receivedAt: new Date().toISOString(), inbox: 'received' };
  const out = await withRequestContext({ requestId: req.requestId ?? `sync-${env.event.id}`, correlationId: env.event.correlationId ?? env.event.id, tenantId, ...(currentRequest()?.siteId ? { siteId: currentRequest()!.siteId } : {}) }, () => db.transaction().execute(async (trx) => {
    const ins = await sql<{ id: string }>`
      INSERT INTO event_inbox (tenant_id, source_instance, event_id, type, version, subject, body_hash, event, key_id, receipt, trace_parent)
      VALUES (${tenantId}, ${src.instance}, ${env.event.id}::uuid, ${env.event.type}, ${env.event.version}, ${env.event.subject}, ${hash},
              ${JSON.stringify(env.event)}::jsonb, ${keyId}, ${JSON.stringify(fresh)}::jsonb, ${tp && TRACEPARENT_RE.test(tp) ? tp : null})
      ON CONFLICT (source_instance, event_id, tenant_id) WHERE conflict_of IS NULL DO NOTHING
      RETURNING id::text`.execute(trx);
    if (ins.rows[0]) return { decision: inboxDecision(undefined, hash), receipt: fresh };
    const cur = (await sql<{ id: string; body_hash: string; state: DeliveryReceipt['inbox']; receipt: DeliveryReceipt }>`
      SELECT id::text, body_hash, state, receipt FROM event_inbox
       WHERE source_instance = ${src.instance} AND event_id = ${env.event.id}::uuid AND tenant_id = ${tenantId} AND conflict_of IS NULL`.execute(trx)).rows[0]!;
    const decision = inboxDecision(cur.body_hash, hash);
    if (decision.outcome === 'duplicate') return { decision, receipt: { ...cur.receipt, duplicate: true, inbox: cur.state } };
    // cùng mã khác nội dung: ghi MỘT dòng cách ly trỏ về dòng gốc (gửi lại đúng bản khác đó không thêm dòng), dòng gốc giữ nguyên
    await sql`
      INSERT INTO event_inbox (tenant_id, source_instance, event_id, type, version, subject, body_hash, event, key_id, receipt, trace_parent, state, reason, conflict_of)
      VALUES (${tenantId}, ${src.instance}, ${env.event.id}::uuid, ${env.event.type}, ${env.event.version}, ${env.event.subject}, ${hash},
              ${JSON.stringify(env.event)}::jsonb, ${keyId}, ${JSON.stringify({ ...fresh, inbox: 'quarantined' })}::jsonb, ${tp && TRACEPARENT_RE.test(tp) ? tp : null},
              'quarantined', 'SYNC_CONTENT_MISMATCH', ${cur.id}::bigint)
      ON CONFLICT (conflict_of, body_hash) WHERE conflict_of IS NOT NULL DO NOTHING`.execute(trx);
    return { decision, receipt: cur.receipt };
  }));
  if (out.decision.outcome === 'conflict') {
    return { status: 409, body: { ok: false, error: { code: 'CONFLICT', message: 'Cùng mã gói nhưng nội dung khác bản đã nhận — gói mới vào cách ly, bản cũ giữ nguyên', details: { reason: 'SYNC_CONTENT_MISMATCH' } } } };
  }
  return { status: out.decision.http, body: out.receipt };
}

/**
 * Gắn điểm nhận. `paths` mặc định: `/api/v1/sync/inbound` + bí danh `/api/v1/documents/inbound` (PHASE-002 G-2) — một mã, một sổ nhận.
 * @bizcity-role INT RNT
 */
export async function mountSyncInbound(app: FastifyInstance, opts: { paths?: string[] } = {}): Promise<void> {
  const paths = opts.paths ?? ['/api/v1/sync/inbound', '/api/v1/documents/inbound'];
  await app.register(async (sub) => {
    // Giữ thân THÔ (chữ ký tính trên đúng các byte đã gửi); trần thân của route cao hơn SYNC_MAX_BYTES để trả SYNC_TOO_LARGE có lý do.
    sub.addContentTypeParser('application/json', { parseAs: 'string', bodyLimit: SYNC_MAX_BYTES * 4 }, (_req, body, done) => done(null, body));
    for (const url of paths) {
      sub.post(url, { config: { public: true } }, async (req, reply) => {
        const res = await receiveDelivery({ headers: req.headers, rawBody: typeof req.body === 'string' ? req.body : '', requestId: String(req.id) });
        return reply.status(res.status).send(res.body);
      });
    }
  });
}
