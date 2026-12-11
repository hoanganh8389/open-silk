// @bizcity-layer P events
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-30 07:32 PM Johnny Chu - Chu Hoàng Anh] S002-4b — hình trên dây bizcity_sync@1 0.1 (bizcity-platform #48): JSON chuẩn hoá, băm nội dung,
//   phân lớp phản hồi của điểm nhận. Hàm thuần; test bằng vector chung (test/fixtures/sync-delivery.vectors.json, chép nguyên từ bizcity-platform d559874).
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

// [2026-11-30 07:58 PM Johnny Chu - Chu Hoàng Anh] S002-4b phần 2 — chữ ký dời về đây (apps.signWebhook gọi lại hàm này): một khuôn cho webhook app ngoài
//   và giao tới bản cài khác (BIZCITY-SYNC §4); peer-delivery không phải import apps.ts.
/**
 * `t=<giây>,v1=<hex HMAC-SHA256(bí mật, "<t>.<thân>")>`. Bên nhận so trong thời gian hằng, từ chối t lệch quá 5 phút.
 * @bizcity-role GRD EVT
 */
export function signHmac(secret: string, body: string, at = Math.floor(Date.now() / 1000)): string {
  return `t=${at},v1=${createHmac('sha256', secret).update(`${at}.${body}`).digest('hex')}`;
}

/**
 * Contract identifier `'bizcity_sync@1'` stamped on sync envelopes and receipts.
 * @bizcity-role CTR EVT
 */
export const SYNC_CONTRACT = 'bizcity_sync@1' as const;

/**
 * `SyncEvent` (BIZCITY-SYNC §3): phong bì sự kiện trên dây giữa các bản cài.
 * @bizcity-role CTR EVT
 */
export interface SyncEvent {
  id: string;
  type: string;
  version: number;
  /** slug đơn vị (spine) — không dùng mã số nội bộ. */
  tenant: string;
  occurredAt: string;
  source: { module: string; instance: string };
  subject: string;
  actor: { kind: 'user' | 'apikey' | 'ai' | 'system'; id: string };
  correlationId?: string | null;
  causationId?: string | null;
  entity?: { ref: string; version: number };
  authorityEpoch?: number;
  docRef?: string;
  data: Record<string, unknown>;
}

/**
 * Destination of a sync delivery: target installation id and tenant slug.
 * @bizcity-role CTR EVT
 */
export interface SyncTarget { instance: string; tenant: string }
/**
 * Wire envelope `bizcity_sync@1` posted to a peer: the `SyncEvent` plus its target installation and tenant.
 * @bizcity-role CTR EVT
 */
export interface DeliveryEnvelope { contract: typeof SYNC_CONTRACT; event: SyncEvent; target: SyncTarget }

/**
 * `DeliveryReceipt` (BIZCITY-SYNC §5): điểm nhận trả sau khi sổ nhận đã commit.
 * @bizcity-role CTR EVT
 */
export interface DeliveryReceipt {
  contract: typeof SYNC_CONTRACT;
  kind: 'delivery';
  eventId: string;
  source: string;
  target: SyncTarget;
  bodyHash: string;
  receivedAt: string;
  duplicate?: boolean;
  inbox: 'received' | 'processed' | 'buffered' | 'quarantined' | 'failed';
}

/**
 * JSON chuẩn hoá: khoá sắp theo điểm mã ở mọi cấp, không khoảng trắng, chuỗi / số như JSON.stringify, bỏ undefined.
 * @bizcity-role FND
 */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error('số không hữu hạn'); return JSON.stringify(v); }
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const keys = Object.keys(o).filter((k) => o[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
  }
  throw new Error(`kiểu không hỗ trợ: ${typeof v}`);
}

/**
 * `bodyHash` = sha256 trên JSON chuẩn hoá của `event` (không gồm `target`).
 * @bizcity-role EVT FND
 */
export const bodyHash = (event: unknown): string => `sha256:${createHash('sha256').update(canonicalJson(event), 'utf8').digest('hex')}`;

/**
 * Raw outcome of one delivery attempt: HTTP status with optional receipt and Retry-After, or a network failure kind.
 * @bizcity-role CTR EVT
 */
export type SendResponse =
  | { status: number; receipt?: unknown; retryAfter?: number }
  | { network: 'timeout' | 'refused' | 'reset' | 'error' };

/**
 * Sender-side classification of a delivery response: `done`, `retry` (with reason and optional delay) or `permanent` failure.
 * @bizcity-role CTR EVT
 */
export type SendClass =
  | { class: 'done' }
  | { class: 'retry'; reason: string; retryAfterSec?: number }
  | { class: 'permanent'; reason: string };

/**
 * Phân lớp phản hồi ở bên gửi (BIZCITY-SYNC §6, R-STD-SYNC-6 / 8): 2xx chỉ xong khi biên nhận khớp (eventId, target).
 * @bizcity-role EVT
 */
export function classifyResponse(response: SendResponse, expect: { eventId: string; target: SyncTarget }, opts: { maxRetryAfterSec?: number } = {}): SendClass {
  const maxRetryAfterSec = opts.maxRetryAfterSec ?? 3600;
  if ('network' in response) return { class: 'retry', reason: `network:${response.network}` };
  const s = response.status;
  if (s >= 200 && s < 300) {
    const r = response.receipt as Partial<DeliveryReceipt> | undefined;
    if (!r || r.eventId !== expect.eventId || r.target?.instance !== expect.target.instance || r.target?.tenant !== expect.target.tenant) {
      return { class: 'retry', reason: 'receipt-mismatch' };
    }
    return { class: 'done' };
  }
  if (s === 429 || s === 503) {
    const ra = typeof response.retryAfter === 'number' && Number.isFinite(response.retryAfter) ? Math.min(Math.max(0, response.retryAfter), maxRetryAfterSec) : undefined;
    return ra === undefined ? { class: 'retry', reason: `http:${s}` } : { class: 'retry', reason: `http:${s}`, retryAfterSec: ra };
  }
  if (s >= 500) return { class: 'retry', reason: `http:${s}` };
  return { class: 'permanent', reason: `http:${s}` };
}

// [2026-11-30 08:58 PM Johnny Chu - Chu Hoàng Anh] S002-4c — phía NHẬN: kiểm chữ ký, kiểm phong bì, quyết định của sổ nhận (bizcity_sync@1 §4, §5)
/**
 * Reason a sync signature check failed: invalid, expired or revoked key.
 * @bizcity-role CTR GRD EVT
 */
export type SignatureReason = 'SYNC_SIGNATURE_INVALID' | 'SYNC_SIGNATURE_EXPIRED' | 'SYNC_KEY_REVOKED';

/**
 * Kiểm `Bizcity-Signature` trên thân THÔ. `keys` = khoá đang hiệu lực của bản cài gửi theo Key-Id (hai khoá song song khi xoay).
 * Trả null nếu đạt, hoặc lý do. So trong thời gian hằng; cửa sổ thời gian mặc định 300 giây hai phía.
 * @bizcity-role GRD EVT
 */
export function verifySignature(a: { header: string | undefined; keyId: string | undefined; rawBody: string; now: number; keys: Record<string, string>; revoked?: readonly string[]; windowSec?: number }): SignatureReason | null {
  if (a.keyId && a.revoked?.includes(a.keyId)) return 'SYNC_KEY_REVOKED';
  const key = a.keyId ? a.keys[a.keyId] : undefined;
  if (!key) return 'SYNC_SIGNATURE_INVALID';
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(a.header ?? '');
  if (!m) return 'SYNC_SIGNATURE_INVALID';
  const t = Number(m[1]);
  if (Math.abs(a.now - t) > (a.windowSec ?? 300)) return 'SYNC_SIGNATURE_EXPIRED';
  const want = Buffer.from(signHmac(key, a.rawBody, t).slice(-64), 'hex');
  const got = Buffer.from(m[2]!, 'hex');
  return want.length === got.length && timingSafeEqual(want, got) ? null : 'SYNC_SIGNATURE_INVALID';
}

const INSTANCE = z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/);
const TENANT = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/);
const UUID = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
/**
 * `DeliveryEnvelope` (schema/sync/delivery.schema.json của bizcity-platform) — kiểm ở điểm nhận; trường lạ ⇒ sai.
 * @bizcity-role CTR GRD EVT
 */
export const deliveryEnvelopeSchema = z.object({
  contract: z.literal(SYNC_CONTRACT),
  event: z.object({
    id: UUID,
    type: z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+){2,}$/),
    version: z.number().int().min(1),
    tenant: TENANT,
    occurredAt: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?Z$/),
    source: z.object({ module: z.string().min(1).max(80), instance: INSTANCE }).strict(),
    subject: z.string().min(1).max(200),
    actor: z.object({ kind: z.enum(['user', 'apikey', 'ai', 'system']), id: z.string().min(1).max(120) }).strict(),
    correlationId: z.string().max(120).nullable().optional(),
    causationId: UUID.nullable().optional(),
    entity: z.object({ ref: z.string().min(1).max(200), version: z.number().int().min(1) }).strict().optional(),
    authorityEpoch: z.number().int().min(1).optional(),
    docRef: z.string().max(200).regex(/^[a-z][a-z0-9_-]*\.[a-z][a-z0-9_-]*:[A-Za-z0-9._/-]{1,160}$/).optional(),
    data: z.record(z.string(), z.unknown()),
  }).strict(),
  target: z.object({ instance: INSTANCE, tenant: TENANT }).strict(),
}).strict();

/**
 * Inbox decision for an incoming event key: `accepted` (202), `duplicate` (200, same hash) or `conflict` (409, different hash).
 * @bizcity-role CTR EVT
 */
export type InboxDecision = { outcome: 'accepted'; http: 202 } | { outcome: 'duplicate'; http: 200 } | { outcome: 'conflict'; http: 409 };
/**
 * Quyết định của sổ nhận cho một khoá (nguồn, mã, đơn vị đích): chưa có ⇒ nhận; cùng băm ⇒ trùng; khác băm ⇒ xung đột (cách ly, không ghi đè).
 * @bizcity-role EVT
 */
export function inboxDecision(existingHash: string | undefined, incomingHash: string): InboxDecision {
  if (existingHash === undefined) return { outcome: 'accepted', http: 202 };
  return existingHash === incomingHash ? { outcome: 'duplicate', http: 200 } : { outcome: 'conflict', http: 409 };
}

// [2026-11-30 09:42 PM Johnny Chu - Chu Hoàng Anh] S002-4e — biên nhận nghiệp vụ (bizcity_sync@1 §7) + loại sự kiện mang nó về bản cài nguồn
/**
 * Loại sự kiện mang biên nhận nghiệp vụ về bản cài nguồn; kênh gửi chỉ đưa tới bản cài có mã = `data.source`.
 * @bizcity-role EVT CTR
 */
export const RECEIPT_EVENT_TYPE = 'bizcity.sync.receipt.issued';
// [2026-12-02 06:47 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k2 thử kết nối — gói THỬ KẾT NỐI (chủ duyệt 2026-12-02): kiểm đường truyền + khoá + đích. Gửi thẳng (không qua hàng đợi), bên nhận
//   kiểm như mọi gói tới bước đích rồi trả biên nhận ngay — KHÔNG ghi sổ nhận, KHÔNG xử lý nghiệp vụ, không cần khai trong `on`.
/**
 * Event type of a connection-test packet: sent directly, verified like any delivery up to the target check and acknowledged without inbox storage or processing.
 * @bizcity-role EVT INT
 */
export const PING_EVENT_TYPE = 'bizcity.sync.ping.sent';
/**
 * Biên nhận của gói thử: gói tới đúng bản cài, chữ ký và đơn vị đích hợp lệ. Bên nhận không lưu gì.
 * @bizcity-role CTR EVT
 */
export interface PingReceipt { contract: typeof SYNC_CONTRACT; kind: 'ping'; eventId: string; source: string; target: SyncTarget; bodyHash: string; receivedAt: string }
/**
 * `BusinessReceipt`: kết quả nghiệp vụ ở bản cài nhận — khác `DeliveryReceipt` (chỉ là đã nhận). `posted` chỉ sau khi Accounting Kernel ghi sổ.
 * @bizcity-role CTR EVT
 */
export interface BusinessReceipt {
  contract: typeof SYNC_CONTRACT;
  kind: 'business';
  eventId: string;
  /** Bản cài đã gửi gói gốc (= nơi biên nhận phải về). */
  source: string;
  target: SyncTarget;
  outcome: 'processed' | 'pending_approval' | 'posted' | 'rejected' | 'buffered' | 'quarantined';
  reason?: string;
  produced?: string[];
  at: string;
}
