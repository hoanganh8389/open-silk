// @bizcity-layer P events
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-10-30 07:46 PM Johnny Chu - Chu Hoàng Anh] PHASE-006 — transactional outbox, subscriber, đồng hồ, correlation_id.
// [2026-11-01 12:04 AM Johnny Chu - Chu Hoàng Anh] PHASE-018 — số đo outbox: lượt giao theo subscriber (dispatchOnce), việc chờ / chết, tuổi chờ lâu nhất (collectOutboxMetrics)
// [2026-11-01 04:13 PM Johnny Chu - Chu Hoàng Anh] ADR-0010 — OpenTelemetry từ lõi (PHASE-018 W5): span ở khớp nối Platform + cổng Kernel, lọc thuộc tính, traceparent qua outbox
// [2026-11-01 04:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-010 — dời từ apps/api/src/core/events.ts sang packages/platform (@bizcity/platform, D010-7 chặng 2); import tương đối viết lại theo chỗ mới
// [2026-11-02 10:43 AM Johnny Chu - Chu Hoàng Anh] PHASE-011 — 3.14 (ADR-0011 mức 2): SubscriberDef.accepts — lọc theo đơn vị lúc phát (webhook app chỉ cho đơn vị đã kết nối)
/**
 * SỰ KIỆN MIỀN (bizcity_event@1, R-OUTBOX-1..7; PHASE-006, PHASES 3.4) — transactional outbox, chạy chỉ với PostgreSQL.
 *
 *   emitEvent(trx, …)     ghi event_outbox + một event_deliveries cho mỗi subscriber đang đăng ký loại đó — CÙNG giao dịch
 *                          với dữ liệu: giao dịch huỷ thì không có sự kiện (R-OUTBOX-1). Phản hồi trả sau commit (R-OUTBOX-2).
 *   dispatchOnce()        đọc việc giao đến hạn; mỗi việc một giao dịch: khoá dòng giao (SKIP LOCKED) → chèn (consumer, event_id)
 *                          dấu consumed_at trên dòng giao (0161, trước là event_consumptions) → handler (cùng giao dịch) → đánh dấu done. Lỗi: huỷ cả giao dịch, ghi lần thử
 *                          ở giao dịch riêng, hẹn lại giãn nhịp luỹ thừa; quá số lần → dead (R-OUTBOX-3).
 *                          Giao lại một sự kiện đã xử lý → consumed_at đã có → bỏ qua (R-OUTBOX-4, AP-6).
 *                          Thứ tự: trong cùng (đơn vị, subject), consumer nhận theo seq; khác subject có thể song song (R-OUTBOX-5).
 *   tickClock()           bizcity.clock.hourly / bizcity.clock.daily (01:00 giờ VN) cho từng đơn vị, chỉ khi có subscriber; khoá
 *                          chống trùng theo giờ / ngày nên nhiều tiến trình cùng chạy vẫn phát một lần (STD-EVT-6).
 *   replayEvents()        đặt lại việc giao của một consumer trong khoảng thời gian / loại / subject (R-OUTBOX-7); người gọi
 *                          (action core.events.replay) ghi bằng chứng ai phát lại.
 *   startEventRuntime()   vòng dispatcher + đồng hồ trong tiến trình API (main.ts). Đây là chỗ hẹn giờ DUY NHẤT được phép
 *                          (SC-EVT-1 miễn tệp này); module dùng sự kiện đồng hồ, không setInterval riêng.
 *
 * Subscriber mới chỉ nhận sự kiện phát SAU khi nó được đăng ký (việc giao tạo lúc phát); sự kiện cũ thì replay.
 * Gửi ra ngoài (webhook, Cell) là subscriber: hiệu ứng ngoài CSDL phải kèm Idempotency-Key = event.id (STD-EVT-2, SC-EVT-2).
 */
import { randomBytes } from 'node:crypto';
import { sql } from 'kysely';
import { db, readWithTimeout, type Db } from '../db/client.js';
import { currentRequest, withRequestContext } from './request-context.js';
// [2026-11-22 11:04 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B2c (D039-8): việc nền chạy từng site (forEachSite); ngữ cảnh giao sự kiện giữ mã site
import { forEachSite, siteMode } from '../db/site.js';
import { disabledModules } from './module-registry.js';
import { asModuleRole } from '../db/module-db.js';
import { readSetting } from './settings.js';
import { sendNotification, type NotifyInput } from './notify.js';
import { COLLECTOR_TIMEOUT_MS, metrics } from './metrics.js';
import { currentTraceparent, linksFrom, markError, SpanKind, withSpan, type Span } from './tracing.js';
import { logError } from './logger.js';

/**
 * Kind of actor that caused an event: `user`, `apikey`, `ai` or `system`.
 * @bizcity-role CTR EVT
 */
export type EventActorKind = 'user' | 'apikey' | 'ai' | 'system';

/**
 * Phong bì sự kiện (bizcity_event@1 §3).
 * @bizcity-role CTR EVT
 */
export interface EventEnvelope<D = Record<string, unknown>> {
  id: string;
  type: string;
  version: number;
  tenantId: string;
  occurredAt: string;
  source: { module: string };
  subject: string;
  actor: { kind: EventActorKind; id: string };
  correlationId: string | null;
  causationId: string | null;
  data: D;
}

/**
 * Input to `emitEvent`: tenant, event type and version, ordering subject, payload, actor and optional dedupe / correlation identifiers.
 * @bizcity-role CTR EVT
 */
export interface EmitInput {
  tenantId: string;
  /** `<module>.<thực thể>.<việc ở quá khứ>`; sự kiện Core bắt đầu bằng `bizcity.`. */
  type: string;
  version?: number;
  /** Khoá thứ tự giao: docKey, `period:<yyyy-mm>`, `clock`… */
  subject: string;
  /** Chỉ mã và số; không dữ liệu cá nhân thô, không tài khoản kế toán. */
  data?: Record<string, unknown>;
  /** Module phát: `bizcity.kernel`, `bizcity.platform`, hoặc khoá module. */
  source: string;
  actor: { kind: EventActorKind; id: string };
  correlationId?: string | null;
  causationId?: string | null;
  /** Chống phát trùng trong một đơn vị (vd `bizcity.clock.daily:2026-10-30`): đã có thì không phát, trả null. */
  dedupeKey?: string;
  // [2026-12-02 11:41 PM Johnny Chu - Chu Hoàng Anh] KHUNG-JOB-2 — hẹn giờ: việc giao của sự kiện này chưa chạy trước mốc (tuyệt đối) hoặc trước "bây giờ + delayMs" theo ĐỒNG HỒ CSDL (HOTFIX-CLOCK)
  notBefore?: Date;
  delayMs?: number;
}

/**
 * Context passed to an event subscriber handler: the delivery transaction, tenant id and an `emit` function that publishes follow-up events in the same transaction.
 * @bizcity-role CTR EVT
 */
export interface SubscriberContext {
  /** Giao dịch của lần giao này: mọi ghi CSDL của subscriber đi qua đây để cùng commit với dấu đã xử lý. */
  tx: Db;
  tenantId: string;
  /** Phát tiếp (cùng giao dịch); causationId = sự kiện đang xử lý, giữ correlationId của chuỗi. */
  emit(type: string, data: Record<string, unknown>, opts: { subject: string; version?: number; dedupeKey?: string }): Promise<string | null>;
  // [2026-11-02 10:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W4 (G6): subscriber của module đọc ghi bảng của chính module + đọc cấu hình của module
  /** Bảng của module sở hữu subscriber (mod_<key>.*) bằng vai trò mod_<key>_rw — như ctx.data.module của action. */
  module<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
  /** Cấu hình của đơn vị theo registry, chỉ khoá module sở hữu (như ctx.settings.get của action). */
  settings: { get<T = unknown>(key: string): Promise<T> };
  // [2026-11-02 10:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W4 (G4)
  /** Thông báo trong ứng dụng; nguồn = module của subscriber. Dùng dedupeKey theo sự kiện để giao lại không gửi lần hai. */
  notify: { send(n: NotifyInput): Promise<string | null> };
}

/**
 * Definition of an outbox event subscriber: stable consumer id, owning module, subscribed event types, retry policy and handler.
 * @bizcity-role CTR EVT
 */
export interface SubscriberDef {
  /** = consumer, ổn định (`<module>.<việc>`); đổi id = mất lịch sử đã xử lý. */
  id: string;
  /** Module sở hữu (khoá module, hoặc `bizcity.platform`). */
  module: string;
  on: string[];
  retry?: { maxAttempts?: number; baseDelayMs?: number; maxDelayMs?: number };
  /**
   * Lọc theo đơn vị lúc phát (cùng giao dịch phát): false → không tạo việc giao cho đơn vị này. Bỏ trống = nhận mọi đơn vị.
   * Dùng cho subscriber chỉ có nghĩa ở một số đơn vị (webhook app ngoài tiến trình: đơn vị đã kết nối app). Handler vẫn
   * phải tự kiểm lại lúc giao (trạng thái có thể đổi giữa lúc phát và lúc giao).
   */
  accepts?(trx: Db, tenantId: string, type: string): Promise<boolean>;
  // [2026-11-30 07:32 PM Johnny Chu - Chu Hoàng Anh] S002-4b — việc giao tới bản cài khác (core/peer-delivery.ts) không chạy trong dispatcher nội bộ
  /** Việc giao do bộ giao khác xử lý (giao tới bản cài khác — ADR-0003): emitEvent vẫn tạo việc giao, dispatchOnce bỏ qua. */
  external?: boolean;
  handle(ctx: SubscriberContext, event: EventEnvelope): Promise<void>;
}

const TYPE_RE = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+){2,}$/;
const ID_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const DEFAULT_RETRY = { maxAttempts: 8, baseDelayMs: 5_000, maxDelayMs: 3_600_000 };
/**
 * Giữ outbox 90 ngày sau khi mọi việc giao xong (bizcity_event@1 §5).
 * @bizcity-role EVT DAT
 */
export const EVENT_RETENTION_DAYS = 90;
/**
 * Time zone (`Asia/Ho_Chi_Minh`) used to compute local date and hour for clock events.
 * @bizcity-role FND EVT
 */
export const CLOCK_TZ = 'Asia/Ho_Chi_Minh';

const registry = new Map<string, SubscriberDef>();

/**
 * Validate and return a subscriber definition; throws if the id is not `<module>.<task>` or an event type has an invalid format.
 * @bizcity-role EVT GRD
 */
export function defineSubscriber(def: SubscriberDef): SubscriberDef {
  if (!ID_RE.test(def.id)) throw new Error(`Subscriber id "${def.id}" phải dạng <module>.<việc>`);
  for (const t of def.on) if (!TYPE_RE.test(t)) throw new Error(`Subscriber ${def.id}: loại sự kiện "${t}" sai khuôn`);
  return def;
}

/**
 * Đăng ký subscriber (buildApp gọi nhiều lần trong test: cùng đối tượng thì bỏ qua; khác đối tượng cùng id → lỗi).
 * @bizcity-role EVT RNT
 */
export function registerSubscribers(defs: SubscriberDef[]): void {
  for (const d of defs) {
    const cur = registry.get(d.id);
    if (cur && cur !== d) throw new Error(`Subscriber ${d.id} đăng ký hai lần`);
    registry.set(d.id, d);
  }
}

/**
 * Return all registered event subscriber definitions.
 * @bizcity-role EVT RNT
 */
export function listSubscribers(): SubscriberDef[] {
  return [...registry.values()];
}

const subscribersOf = (type: string) => [...registry.values()].filter((s) => s.on.includes(type));

/**
 * UUID v7: 48 bit mili giây + ngẫu nhiên — sắp theo thời gian (bizcity_event@1 §3).
 * @bizcity-role FND
 */
export function uuidv7(now = Date.now()): string {
  const b = randomBytes(16);
  let ts = BigInt(now);
  for (let i = 5; i >= 0; i -= 1) { b[i] = Number(ts & 0xffn); ts >>= 8n; }
  b[6] = (b[6]! & 0x0f) | 0x70;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Ghi sự kiện vào outbox trong giao dịch của người gọi. Trả id, hoặc null nếu dedupeKey đã có.
 * Span `event publish <type>` (S6, ADR-0010); traceparent của span này lưu cùng dòng để span giao nối (link) về.
 * @bizcity-role EVT
 */
export async function emitEvent(trx: Db, e: EmitInput): Promise<string | null> {
  if (!TYPE_RE.test(e.type)) throw new Error(`Loại sự kiện "${e.type}" sai khuôn <module>.<thực thể>.<việc>`);
  return withSpan(`event publish ${e.type}`, { kind: SpanKind.PRODUCER, requireParent: true, attributes: { 'bizcity.event.type': e.type, 'bizcity.module': e.source } }, async () => {
    const req = currentRequest();
    const id = uuidv7();
    const row = await trx
      .insertInto('event_outbox')
      .values({
        id, tenant_id: e.tenantId, type: e.type, version: e.version ?? 1, subject: e.subject, source_module: e.source,
        actor_kind: e.actor.kind, actor_id: e.actor.id, correlation_id: e.correlationId ?? req?.correlationId ?? null,
        causation_id: e.causationId ?? null, dedupe_key: e.dedupeKey ?? null, data: JSON.stringify(e.data ?? {}),
        trace_parent: currentTraceparent(),
      })
      .onConflict((oc) => oc.columns(['tenant_id', 'dedupe_key']).where('dedupe_key', 'is not', null).doNothing())
      .returning('id')
      .executeTakeFirst();
    if (!row) return null;
    const subs: SubscriberDef[] = [];
    for (const s of subscribersOf(e.type)) if (!s.accepts || await s.accepts(trx, e.tenantId, e.type)) subs.push(s);
    // [2026-12-02 11:41 PM Johnny Chu - Chu Hoàng Anh] KHUNG-JOB-2 — hẹn giờ ⇒ next_at của việc giao (dispatcher vốn chỉ nhận việc next_at <= now())
    const due = e.notBefore ? sql<Date>`greatest(${e.notBefore.toISOString()}::timestamptz, clock_timestamp())` : e.delayMs ? dbAfterMs(e.delayMs) : undefined;
    if (subs.length) await trx.insertInto('event_deliveries').values(subs.map((s) => ({ tenant_id: e.tenantId, consumer: s.id, event_id: id, ...(due ? { next_at: due } : {}) }))).execute();
    return id;
  });
}

type OutboxRow = { id: string; seq: string; tenant_id: string; type: string; version: number; subject: string; source_module: string; actor_kind: EventActorKind; actor_id: string; correlation_id: string | null; causation_id: string | null; data: unknown; occurred_at: Date };

const envelope = (r: OutboxRow): EventEnvelope => ({
  id: r.id, type: r.type, version: r.version, tenantId: String(r.tenant_id), occurredAt: new Date(r.occurred_at).toISOString(),
  source: { module: r.source_module }, subject: r.subject, actor: { kind: r.actor_kind, id: r.actor_id },
  correlationId: r.correlation_id, causationId: r.causation_id, data: (r.data ?? {}) as Record<string, unknown>,
});

// [2026-12-01 05:45 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-CLOCK — hạn (next_at / next_check_at) tính bằng ĐỒNG HỒ CSDL, không bằng giờ máy app: bước chọn việc đến hạn
//   so với now() của CSDL; ghi hạn bằng giờ Node ⇒ máy app nhanh hơn máy CSDL bao nhiêu thì việc "đến hạn ngay" trễ bấy nhiêu (gặp: T06 đỏ chập chờn khi
//   đồng hồ VM Docker trôi). clock_timestamp() (không phải now() = lúc bắt đầu giao dịch) ⇒ mốc không sớm hơn lúc ghi.
/**
 * Mốc "sau `ms` mili giây" theo đồng hồ CSDL, dùng trong SET / VALUES.
 * @bizcity-role FND DAT
 */
export const dbAfterMs = (ms: number) => sql<Date>`clock_timestamp() + make_interval(secs => ${Math.max(0, ms) / 1000})`;

/**
 * Return the exponential back-off delay in ms for a subscriber's next attempt, using its retry settings (or defaults) and capped at `maxDelayMs`.
 * @bizcity-role EVT
 */
export function retryDelayMs(def: SubscriberDef, attempts: number): number {
  const r = { ...DEFAULT_RETRY, ...def.retry };
  return Math.min(r.maxDelayMs, r.baseDelayMs * 2 ** Math.max(0, attempts - 1));
}

// [2026-11-02 04:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-011 — 3.13 (ADR-0011 D1): module của subscriber tắt ở đơn vị → việc giao 'skipped' (không xử lý, không dead)
/**
 * Counts from one dispatch pass: deliveries done, duplicate, failed (will retry), dead (out of attempts) and skipped.
 * @bizcity-role CTR EVT
 */
export interface DispatchResult { done: number; duplicate: number; failed: number; dead: number; skipped: number }

/**
 * Một lượt giao: tối đa `limit` việc đến hạn của các subscriber đăng ký trong tiến trình này (lọc thêm theo consumer / đơn vị).
 * @bizcity-role EVT RNT
 */
export async function dispatchOnce(opts: { limit?: number; consumers?: string[]; tenantId?: string } = {}): Promise<DispatchResult> {
  const out: DispatchResult = { done: 0, duplicate: 0, failed: 0, dead: 0, skipped: 0 };
  // S002-4b: consumer `external` (giao tới bản cài khác) do core/peer-delivery.ts giao theo nhận – gửi – chốt, không trong giao dịch ở đây.
  const consumers = (opts.consumers ?? [...registry.keys()]).filter((c) => registry.has(c) && !registry.get(c)!.external);
  if (!consumers.length) return out;
  // Việc đến hạn, bỏ việc còn việc cũ hơn (cùng consumer, đơn vị, subject) chưa xong — giữ thứ tự trong một subject.
  const due = await sql<{ consumer: string; event_id: string; tenant_id: string; type: string; trace_parent: string | null }>`
    SELECT d.consumer, d.event_id::text, d.tenant_id::text, o.type, o.trace_parent
      FROM event_deliveries d JOIN event_outbox o ON o.id = d.event_id
     WHERE d.status = 'pending' AND d.next_at <= now() AND d.consumer = ANY(${consumers}::text[])
       AND (${opts.tenantId ?? null}::bigint IS NULL OR d.tenant_id = ${opts.tenantId ?? null}::bigint)
       AND NOT EXISTS (SELECT 1 FROM event_deliveries d2 JOIN event_outbox o2 ON o2.id = d2.event_id
                        WHERE d2.consumer = d.consumer AND d2.status = 'pending' AND o2.tenant_id = o.tenant_id
                          AND o2.subject = o.subject AND o2.seq < o.seq)
     ORDER BY o.seq
     LIMIT ${opts.limit ?? 100}`.execute(db);
  for (const d of due.rows) {
    const def = registry.get(d.consumer)!;
    // Span giao (S7, ADR-0010): trace MỚI (việc giao chạy sau, có thể thử lại nhiều lần), NỐI (link) về span phát đã lưu ở outbox.
    // bizcity.module = module của subscriber → lỗi của một module (vd crm) khoanh được mà không lẫn với yêu cầu gốc đã commit.
    await withSpan(`event deliver ${d.type} → ${d.consumer}`, {
      root: true, kind: SpanKind.CONSUMER, links: linksFrom(d.trace_parent),
      attributes: { 'bizcity.event.type': d.type, 'bizcity.consumer': d.consumer, 'bizcity.module': def.module, 'bizcity.tenant': d.tenant_id },
    }, (span) => deliverOne(d, def, out, span));
  }
  return out;
}

// [2026-11-01 10:24 PM Johnny Chu - Chu Hoàng Anh] PHASE-006 — P0-2 (AUDIT-2026-11-01): giao sự kiện trong ngữ cảnh đơn vị của sự kiện → pool đặt bizcity.tenant_id, RLS đóng cho subscriber
/**
 * Giao một việc (một giao dịch). Lỗi không ném ra ngoài: ghi lần thử, hẹn lại hoặc dead.
 * Chạy trong ngữ cảnh đơn vị của sự kiện: pool (db/client.ts) đặt bizcity.tenant_id khi mượn kết nối, nên RLS chỉ cho
 * subscriber thấy dữ liệu của đơn vị đó. Không có bước này GUC rỗng = RLS mở (0041) — subscriber (sẽ là mã module) đọc
 * được đơn vị khác nếu quên lọc.
 */
type DueDelivery = { consumer: string; event_id: string; tenant_id: string; type?: string; trace_parent?: string | null };

/** `evt` của dòng log lỗi giao sự kiện (R-LOG-11) — tên sự kiện log, không phải thuộc tính span. */
const DELIVERY_EVT = { retry: 'bizcity.event.delivery_retry', dead: 'bizcity.event.delivery_dead' } as const;

function deliverOne(d: DueDelivery, def: SubscriberDef, out: DispatchResult, span: Span): Promise<void> {
  return withRequestContext({ requestId: `evt-${d.event_id}`, correlationId: d.event_id, tenantId: d.tenant_id, ...siteOfContext() }, () => deliverInTenant(d, def, out, span));
}

async function deliverInTenant(d: DueDelivery, def: SubscriberDef, out: DispatchResult, span: Span): Promise<void> {
  {
    let attempts = 0;
    try {
      const r = await db.transaction().execute(async (trx) => {
        const locked = await sql<{ attempts: number; consumed: boolean }>`
          SELECT attempts, consumed_at IS NOT NULL AS consumed FROM event_deliveries WHERE consumer = ${d.consumer} AND event_id = ${d.event_id}::uuid AND status = 'pending'
             FOR UPDATE SKIP LOCKED`.execute(trx);
        if (!locked.rows[0]) return 'skip' as const; // tiến trình khác đang giao / đã giao
        attempts = locked.rows[0].attempts;
        // Module của subscriber đang tắt ở đơn vị (tenant_modules): không xử lý, ghi skipped. Không đặt consumed_at nên
        // bật lại rồi phát lại (core.events.replay) vẫn xử lý được.
        if ((await disabledModules(d.tenant_id, trx)).has(def.module)) {
          await trx.updateTable('event_deliveries').set({ status: 'skipped', attempts: attempts + 1, done_at: new Date(), last_error: null })
            .where('consumer', '=', d.consumer).where('event_id', '=', d.event_id).execute();
          return 'skipped' as const;
        }
        // [2026-11-18 Nguyễn Văn Thủy] dấu đã xử lý = consumed_at trên chính dòng giao đang khoá (0161, bỏ event_consumptions) (đóng góp)
        const fresh = !locked.rows[0].consumed;
        if (fresh) {
          const row = await trx.selectFrom('event_outbox').selectAll().where('id', '=', d.event_id).executeTakeFirstOrThrow();
          const evt = envelope(row as unknown as OutboxRow);
          const ctx: SubscriberContext = {
            tx: trx,
            tenantId: evt.tenantId,
            emit: (type, data, o) => emitEvent(trx, {
              tenantId: evt.tenantId, type, data, subject: o.subject, version: o.version, dedupeKey: o.dedupeKey, source: def.module,
              actor: { kind: 'system', id: `subscriber:${def.id}` }, correlationId: evt.correlationId ?? evt.id, causationId: evt.id,
            }),
            module: (fn) => asModuleRole(trx, def.module, fn),
            settings: { get: (key) => readSetting(trx, evt.tenantId, def.module, key) },
            notify: { send: (n) => sendNotification(trx, evt.tenantId, def.module, n) },
          };
          await withRequestContext({ requestId: `evt-${evt.id}`, tenantId: evt.tenantId, correlationId: evt.correlationId ?? evt.id, ...siteOfContext() }, () => def.handle(ctx, evt));
        }
        await trx.updateTable('event_deliveries').set({ status: 'done', attempts: attempts + 1, done_at: new Date(), last_error: null, ...(fresh ? { consumed_at: new Date() } : {}) })
          .where('consumer', '=', d.consumer).where('event_id', '=', d.event_id).execute();
        return fresh ? 'done' as const : 'duplicate' as const;
      });
      if (r === 'done') out.done += 1;
      else if (r === 'duplicate') out.duplicate += 1;
      else if (r === 'skipped') out.skipped += 1;
      if (r !== 'skip') metrics.outboxAttempts.inc({ consumer: d.consumer, result: r });
      span.setAttributes({ 'bizcity.delivery.result': r, 'bizcity.delivery.attempt': attempts + 1 });
    } catch (err) {
      const n = attempts + 1;
      const max = def.retry?.maxAttempts ?? DEFAULT_RETRY.maxAttempts;
      const dead = n >= max;
      // Lỗi của subscriber lên span TRƯỚC khi ghi lần thử: ghi lần thử có hỏng thì trace vẫn chỉ đúng module / mã lỗi.
      markError(span, err);
      span.setAttributes({ 'bizcity.delivery.result': dead ? 'dead' : 'retry', 'bizcity.delivery.attempt': n });
      // [2026-11-22 12:55 AM Johnny Chu - Chu Hoàng Anh] PHASE-038 — B1b (S038-12, R-LOG-6): lỗi subscriber vào log có stack, job, attempt, eventId, traceId của sự kiện gốc — trước đây chỉ có cột last_error (mất stack) và span
      // Cũng TRƯỚC khi ghi lần thử, như span. Còn lượt thử = warn (tự thử lại, R-LOG-7); hết lượt (dead) = error, cần người xem.
      if (deliveryLog) {
        const deliveryTrace = span.spanContext().traceId;
        logError(deliveryLog, err, {
          level: dead ? 'error' : 'warn',
          evt: DELIVERY_EVT[dead ? 'dead' : 'retry'],
          job: 'outbox', fn: d.consumer, module: def.module, attempt: n, maxAttempts: max,
          eventId: d.event_id, eventType: d.type, tenant: d.tenant_id,
          traceId: traceIdOf(d.trace_parent),
          ...(/^0+$/.test(deliveryTrace) ? {} : { deliveryTraceId: deliveryTrace }),
        }, dead ? `Subscriber ${d.consumer} lỗi, hết ${n}/${max} lượt thử (dead): xem /api/v1/system/events` : `Subscriber ${d.consumer} lỗi, lần ${n}/${max} — sẽ thử lại`);
      }
      await db.updateTable('event_deliveries')
        .set({ attempts: n, status: dead ? 'dead' : 'pending', last_error: String((err as Error)?.message ?? err).slice(0, 500), next_at: dbAfterMs(retryDelayMs(def, n)) })
        .where('consumer', '=', d.consumer).where('event_id', '=', d.event_id).where('status', '=', 'pending').execute();
      if (dead) out.dead += 1; else out.failed += 1;
      metrics.outboxAttempts.inc({ consumer: d.consumer, result: dead ? 'dead' : 'retry' });
    }
  }
}

/** Ngày giờ theo giờ Việt Nam: { date: YYYY-MM-DD, hour: 0..23 }. */
/**
 * Số đo outbox mọi đơn vị (R-OBS-4: không nhãn đơn vị). `dead` phải có người xem (R-OUTBOX-3) → cảnh báo OutboxDeadLetter.
 * @bizcity-role TRS EVT
 */
export async function collectOutboxMetrics(): Promise<void> {
  const r = await readWithTimeout(COLLECTOR_TIMEOUT_MS, (tx) => sql<{ pending: number; dead: number; oldest: number | null }>`
    SELECT count(*) FILTER (WHERE d.status = 'pending')::int AS pending,
           count(*) FILTER (WHERE d.status = 'dead')::int AS dead,
           extract(epoch FROM now() - min(o.occurred_at) FILTER (WHERE d.status = 'pending'))::float AS oldest
      FROM event_deliveries d JOIN event_outbox o ON o.id = d.event_id
     WHERE d.status IN ('pending', 'dead')`.execute(tx));
  const row = r.rows[0];
  metrics.outboxDeliveries.set({ status: 'pending' }, row?.pending ?? 0);
  metrics.outboxDeliveries.set({ status: 'dead' }, row?.dead ?? 0);
  metrics.outboxOldestPending.set({}, Number(row?.oldest ?? 0));
}

/**
 * Return the local date (`YYYY-MM-DD`) and hour of `now` in the `CLOCK_TZ` time zone.
 * @bizcity-role FND
 */
export function localClock(now: Date): { date: string; hour: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: CLOCK_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

/**
 * Phát sự kiện đồng hồ đến hạn (chỉ loại có subscriber) cho mọi đơn vị đang dùng, hoặc chỉ các đơn vị chỉ định. Trả số sự kiện mới phát.
 * @bizcity-role EVT
 */
export async function tickClock(now = new Date(), opts: { tenantIds?: string[] } = {}): Promise<number> {
  const { date, hour } = localClock(now);
  const due: { type: string; key: string }[] = [];
  if (subscribersOf('bizcity.clock.hourly').length) due.push({ type: 'bizcity.clock.hourly', key: `${date}T${String(hour).padStart(2, '0')}` });
  if (hour >= 1 && subscribersOf('bizcity.clock.daily').length) due.push({ type: 'bizcity.clock.daily', key: date });
  if (!due.length) return 0;
  return db.transaction().execute(async (trx) => {
    let q = trx.selectFrom('tenants').select('id').where('is_active', '=', true);
    if (opts.tenantIds) q = q.where('id', 'in', opts.tenantIds.length ? opts.tenantIds : ['0']);
    const tenants = await q.execute();
    let n = 0;
    for (const t of tenants) {
      for (const c of due) {
        const id = await emitEvent(trx, {
          tenantId: t.id, type: c.type, subject: 'clock', source: 'bizcity.platform', actor: { kind: 'system', id: 'clock' },
          dedupeKey: `${c.type}:${c.key}`, data: { at: now.toISOString(), date, hour },
        });
        if (id) n += 1;
      }
    }
    return n;
  });
}

/**
 * Phát lại cho một consumer: đặt lại việc giao, xoá dấu đã xử lý consumed_at (tạo nếu chưa có). Trả số sự kiện được giao lại.
 * @bizcity-role EVT TRS
 */
export async function replayEvents(trx: Db, a: { tenantId: string; consumer: string; from: string; to?: string; type?: string; subject?: string }): Promise<number> {
  const def = registry.get(a.consumer);
  if (!def) throw new Error(`Không có subscriber ${a.consumer}`);
  let q = trx.selectFrom('event_outbox').select('id').where('tenant_id', '=', a.tenantId).where('type', 'in', def.on).where('occurred_at', '>=', new Date(a.from));
  if (a.to) q = q.where('occurred_at', '<=', new Date(a.to));
  if (a.type) q = q.where('type', '=', a.type);
  if (a.subject) q = q.where('subject', '=', a.subject);
  const ids = (await q.execute()).map((r) => r.id);
  if (!ids.length) return 0;
  await trx.insertInto('event_deliveries').values(ids.map((id) => ({ tenant_id: a.tenantId, consumer: a.consumer, event_id: id })))
    .onConflict((oc) => oc.columns(['consumer', 'event_id']).doUpdateSet({ status: 'pending', attempts: 0, next_at: dbAfterMs(0), last_error: null, done_at: null, consumed_at: null }))
    .execute();
  return ids.length;
}

/**
 * Tình trạng giao của một đơn vị theo consumer (màn hệ thống, tự chẩn đoán).
 * @bizcity-role TRS EVT
 */
export async function eventStatus(trx: Db, tenantId: string) {
  const rows = await sql<{ consumer: string; pending: number; dead: number; done: number; oldest_pending: Date | null }>`
    SELECT d.consumer,
           count(*) FILTER (WHERE d.status = 'pending')::int AS pending,
           count(*) FILTER (WHERE d.status = 'dead')::int AS dead,
           count(*) FILTER (WHERE d.status = 'done')::int AS done,
           min(o.occurred_at) FILTER (WHERE d.status = 'pending') AS oldest_pending
      FROM event_deliveries d JOIN event_outbox o ON o.id = d.event_id
     WHERE o.tenant_id = ${tenantId}
     GROUP BY d.consumer ORDER BY d.consumer`.execute(trx);
  return rows.rows.map((r) => ({ consumer: r.consumer, pending: r.pending, dead: r.dead, done: r.done, oldestPendingAt: r.oldest_pending ? new Date(r.oldest_pending).toISOString() : null }));
}

/**
 * Dọn outbox quá hạn giữ của đơn vị (mọi việc giao đã xong / dead). Subscriber core.events.retention gọi mỗi ngày.
 * @bizcity-role EVT DAT
 */
export const retentionSubscriber = defineSubscriber({
  id: 'core.events-retention',
  module: 'bizcity.platform',
  on: ['bizcity.clock.daily'],
  async handle(ctx) {
    await sql`
      DELETE FROM event_outbox o
       WHERE o.tenant_id = ${ctx.tenantId} AND o.occurred_at < now() - make_interval(days => ${EVENT_RETENTION_DAYS})
         AND NOT EXISTS (SELECT 1 FROM event_deliveries d WHERE d.event_id = o.id AND d.status = 'pending')`.execute(ctx.tx);
  },
});

type RuntimeLog = { warn: (o: object, m?: string) => void; error: (o: object, m?: string) => void };

// [2026-11-22 12:55 AM Johnny Chu - Chu Hoàng Anh] PHASE-038 — B1b: logger cho lỗi giao sự kiện (R-LOG-6). startEventRuntime đặt; job / test gọi setEventLogger.
let deliveryLog: RuntimeLog | null = null;
/**
 * Logger nhận dòng lỗi giao sự kiện (subscriber lỗi). null = chỉ ghi last_error + span như trước.
 * @bizcity-role TRS EVT
 */
export function setEventLogger(log: RuntimeLog | null): void { deliveryLog = log; }

/** traceId (32 hex) từ traceparent W3C "00-<traceId>-<spanId>-<flags>" lưu ở outbox; không hợp lệ → undefined. */
function traceIdOf(tp: string | null | undefined): string | undefined {
  const m = /^[0-9a-f]{2}-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/.exec(tp ?? '');
  return m && !/^0+$/.test(m[1]!) ? m[1] : undefined;
}

/** Mã site của ngữ cảnh đang chạy (nếu có) — ngữ cảnh mới của lần giao sự kiện phải giữ site, không thì `db` mất site. */
const siteOfContext = (): { siteId?: string } => { const s = currentRequest()?.siteId; return s ? { siteId: s } : {}; };

/**
 * Chạy `fn` một lượt trên từng site (PHASE-039 B2c). Chế độ multi: trước đó mở pool cho mọi site đang chạy (registry), để site
 * chưa có yêu cầu nào vẫn được giao sự kiện. Lỗi của một site được báo qua `onError`, các site sau vẫn chạy.
 * @bizcity-role RNT
 */
export async function eachSite(fn: () => Promise<void>, onError: (siteId: string, err: unknown) => void): Promise<void> {
  let gated: Set<string> | undefined;
  if (siteMode() === 'multi') {
    const { registerActiveSitePools, gatedSiteIds } = await import('../db/site-registry.js');
    await registerActiveSitePools();
    // [2026-11-22 11:19 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B3 (R-SITE-9): site đang nâng / nâng lỗi / lệch lược đồ: việc nền không chạy
    gated = await gatedSiteIds();
  }
  await forEachSite(async (siteId) => { if (gated?.has(siteId)) return; await fn(); }, onError);
}

/**
 * Dispatcher trên mọi site; cộng số sự kiện hết lượt thử (dead).
 * @bizcity-role EVT RNT
 */
export async function dispatchAllSites(onError: (siteId: string, err: unknown) => void): Promise<{ dead: number }> {
  let dead = 0;
  await eachSite(async () => { dead += (await dispatchOnce()).dead ?? 0; }, onError);
  return { dead };
}

/**
 * Vòng dispatcher (1 giây) + đồng hồ (1 phút) trong tiến trình API, chạy từng site (PHASE-039 B2c). Trả hàm dừng.
 * @bizcity-role RNT EVT
 */
export function startEventRuntime(log: RuntimeLog): () => Promise<void> {
  setEventLogger(log);
  let busy = false;
  let stopped = false;
  let running: Promise<unknown> = Promise.resolve();
  const guard = (name: string, fn: () => Promise<unknown>) => () => {
    if (busy || stopped) return;
    busy = true;
    running = fn()
      .then((r) => { const x = r as Partial<DispatchResult> | undefined; if (x?.dead) log.warn({ dead: x.dead }, 'Sự kiện hết lượt thử (dead): xem /api/v1/system/events'); })
      // B1b (G4): đối tượng lỗi, không String(err) — giữ stack, cause, mã PG (R-LOG-1)
      .catch((err: unknown) => logError(log, err, { evt: 'bizcity.event.runtime_failed', job: name }, `${name}: lỗi`))
      .finally(() => { busy = false; });
  };
  // Lỗi của một site: ghi log kèm site, các site khác vẫn chạy (R-SITE-10).
  const siteFail = (job: string) => (site: string, err: unknown) => logError(log, err, { evt: 'bizcity.event.runtime_failed', job, site }, `${job}: lỗi ở site ${site}`);
  const dispatch = setInterval(guard('dispatcher sự kiện', () => dispatchAllSites(siteFail('dispatcher sự kiện'))), 1_000);
  const clock = setInterval(guard('đồng hồ sự kiện', () => eachSite(async () => { await tickClock(); }, siteFail('đồng hồ sự kiện'))), 60_000);
  dispatch.unref();
  clock.unref();
  // S002-4b: vòng đăng ký thêm (giao tới bản cài khác) — mỗi vòng một cờ bận riêng, để gọi mạng chậm không chặn dispatcher nội bộ.
  const extra = [...loops].map((l) => {
    l.setLogger?.(log);
    let lbusy = false;
    let lrun: Promise<unknown> = Promise.resolve();
    const t = setInterval(() => {
      if (lbusy || stopped) return;
      lbusy = true;
      lrun = l.run(siteFail(l.name))
        .catch((err: unknown) => logError(log, err, { evt: 'bizcity.event.runtime_failed', job: l.name }, `${l.name}: lỗi`))
        .finally(() => { lbusy = false; });
    }, l.everyMs);
    t.unref();
    return { t, wait: () => lrun, l };
  });
  return async () => {
    stopped = true;
    clearInterval(dispatch);
    clearInterval(clock);
    for (const x of extra) clearInterval(x.t);
    await running;
    await Promise.all(extra.map((x) => x.wait()));
    for (const x of extra) x.l.setLogger?.(null);
    if (deliveryLog === log) setEventLogger(null);
  };
}

// [2026-11-30 07:32 PM Johnny Chu - Chu Hoàng Anh] S002-4b — vòng thêm của runtime sự kiện (vd giao tới bản cài khác); vẫn là chỗ hẹn giờ duy nhất (SC-EVT-1)
/**
 * Background loop registered to run with the event runtime: name, interval, per-site `run` function and optional logger setter.
 * @bizcity-role CTR RNT
 */
export interface EventLoop {
  name: string;
  everyMs: number;
  run(onSiteError: (siteId: string, err: unknown) => void): Promise<void>;
  setLogger?(log: RuntimeLog | null): void;
}
const loops = new Set<EventLoop>();
/**
 * Thêm một vòng chạy cùng startEventRuntime (gọi lúc nạp mô-đun, trước khi runtime khởi động).
 * @bizcity-role RNT
 */
export function registerEventLoop(l: EventLoop): void { loops.add(l); }
