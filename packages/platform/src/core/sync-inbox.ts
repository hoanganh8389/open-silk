// @bizcity-layer P events
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-30 09:42 PM Johnny Chu - Chu Hoàng Anh] S002-4e — xử lý nghiệp vụ từ sổ nhận (ADR-0003 §2.4 bước 4–5, §2.5; bizcity_sync@1 0.1 §7; migration 0015).
/**
 * XỬ LÝ SỔ NHẬN — cùng mẫu với subscriber nội bộ: khoá dòng sổ nhận → (kiểm chủ dữ liệu) → handler với `ctx.tx` → trạng thái + biên nhận nghiệp vụ,
 * MỘT giao dịch. Handler lỗi ⇒ huỷ cả giao dịch (không hiệu ứng nửa vời), ghi lần thử ở giao dịch riêng, hẹn lại; quá số lần ⇒ `failed`
 * (vận hành — khác `quarantined` là nghiệp vụ).
 *
 *   registerInboxHandler({ type, module, axis?, versions?, handle })   versions mặc định [1]; phiên bản khác ⇒ SYNC_SCHEMA_UNSUPPORTED (BC-02-GAP)
 *       một handler / loại sự kiện. `axis` khai ⇒ trước handler kiểm `decideIncomingChange` (bản cài gửi phải là chủ trục, đúng epoch);
 *       sai ⇒ cách ly, handler KHÔNG chạy. Handler trả kết quả nghiệp vụ:
 *         processed · pending_approval · posted · rejected (+ reason)  ⇒ state `processed`
 *         buffered (+ reason, retryInMs)                               ⇒ state `buffered`, kiểm lại sau (thiếu danh mục, hổng phiên bản, chờ…)
 *         quarantined (+ reason)                                      ⇒ state `quarantined`, chờ người (mở lại có quyền — S002-4e phần 2)
 *   processInboxOnce()   một lượt: gói đến hạn, theo thứ tự trong (đơn vị, nguồn, subject) — gói trước chưa xong (received / buffered) ⇒ gói sau chờ.
 *
 * BIÊN NHẬN NGHIỆP VỤ: mỗi lần kết quả đổi, cùng giao dịch: lưu `business_receipt` + phát `bizcity.sync.receipt.issued` (data = BusinessReceipt,
 * subject `sync.receipt:<mã gói>`). Kênh gửi tới bản cài khác chỉ đưa sự kiện này về ĐÚNG bản cài nguồn của gói (peer-delivery). Bên gửi nhận
 * bằng handler có sẵn của lõi ⇒ ghi vào `event_deliveries.business_receipt` của việc giao gốc. 2xx / biên nhận giao nhận ≠ đã ghi sổ (R-STD-SYNC-7).
 */
import { sql } from 'kysely';
import { decideIncomingChange } from '@bizcity/contracts';
import { db, type Db } from '../db/client.js';
import { dbAfterMs, emitEvent, registerEventLoop, eachSite } from './events.js';
import { selfInstance } from './instance.js';
import { dataAuthority } from './master-data.js';
import { logError } from './logger.js';
import { currentRequest, withRequestContext } from './request-context.js';
import { RECEIPT_EVENT_TYPE, SYNC_CONTRACT, type BusinessReceipt, type SyncEvent } from './sync-wire.js';

export { RECEIPT_EVENT_TYPE };

/**
 * Result of handling an inbox event: processed / pending approval / posted, rejected with reason, buffered for retry, or quarantined.
 * @bizcity-role CTR EVT
 */
export type InboxOutcome =
  | { outcome: 'processed' | 'pending_approval' | 'posted'; produced?: string[] }
  | { outcome: 'rejected'; reason: string; produced?: string[] }
  | { outcome: 'buffered'; reason: string; retryInMs?: number }
  | { outcome: 'quarantined'; reason: string };

/**
 * Context given to a sync inbox handler: processing transaction, tenant, verified source installation and `emit()` to publish follow-up events in the same transaction.
 * @bizcity-role CTR EVT
 */
export interface InboxHandlerContext {
  /** Giao dịch của lần xử lý: mọi ghi của handler đi qua đây để cùng commit với trạng thái sổ nhận. */
  tx: Db;
  tenantId: string;
  /** Bản cài đã gửi gói (đã kiểm chữ ký ở điểm nhận). */
  source: string;
  /** Phát tiếp, cùng giao dịch; causationId = mã gói. */
  emit(type: string, data: Record<string, unknown>, opts: { subject: string; version?: number; dedupeKey?: string }): Promise<string | null>;
}

/**
 * Handler for one incoming sync event type: owning module, optional master-data axis (owner and epoch checked first), max attempts and `handle()`.
 * @bizcity-role CTR EVT
 */
export interface InboxHandlerDef {
  type: string;
  /** Module sở hữu (nguồn khi phát tiếp, nhãn log). */
  module: string;
  /** Trục danh mục mà loại sự kiện này đổi: khai ⇒ kiểm chủ dữ liệu + epoch trước handler. */
  axis?: string;
  /**
   * [2026-12-26 03:24 PM Johnny Chu - Chu Hoàng Anh] BC-02-GAP (LANES §6 I → R, STAB BC-02) — phiên bản sự kiện handler đọc được (số nguyên dương). Bỏ trống = [1].
   * Gói có `version` ngoài danh sách bị cách ly SYNC_SCHEMA_UNSUPPORTED như loại chưa có handler — handler viết cho v1 không nhận gói v2.
   */
  versions?: readonly number[];
  maxAttempts?: number;
  handle(ctx: InboxHandlerContext, event: SyncEvent): Promise<InboxOutcome>;
}

const TYPE_RE = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+){2,}$/;
const REASON_RE = /^[A-Z][A-Z0-9_]{2,63}$/;
const handlers = new Map<string, InboxHandlerDef>();
const DEFAULT_MAX = 8;
const BUFFER_RETRY_MS = 60_000;

/**
 * Register the inbox handler for an event type; throws if the type name is malformed or a different handler is already registered for it.
 * @bizcity-role EVT RNT
 */
export function registerInboxHandler(def: InboxHandlerDef): void {
  if (!TYPE_RE.test(def.type)) throw new Error(`Handler sổ nhận: loại "${def.type}" sai khuôn`);
  const cur = handlers.get(def.type);
  if (cur && cur !== def) throw new Error(`Handler sổ nhận cho ${def.type} khai hai lần`);
  // [2026-12-26 03:24 PM Johnny Chu - Chu Hoàng Anh] BC-02-GAP — danh sách phiên bản phải có ít nhất một số nguyên dương
  if (def.versions !== undefined && (!def.versions.length || !def.versions.every((v) => Number.isInteger(v) && v > 0))) throw new Error(`Handler sổ nhận cho ${def.type}: versions phải là danh sách số nguyên dương`);
  handlers.set(def.type, def);
}

/**
 * Counts from one inbox processing pass: processed, buffered, quarantined, failed and scheduled for retry.
 * @bizcity-role CTR EVT
 */
export interface InboxResult { processed: number; buffered: number; quarantined: number; failed: number; retry: number }

type Row = { id: string; tenant_id: string; source_instance: string; event: SyncEvent; state: 'received' | 'buffered'; attempts: number; business_receipt: BusinessReceipt | null };

/** Thời gian chờ lần thử lại sau lỗi xử lý: 5 s · 2^(n−1), trần 1 giờ, có jitter. */
const retryMs = (n: number) => { const d = Math.min(3_600_000, 5_000 * 2 ** Math.max(0, n - 1)); return Math.round(d / 2 + Math.random() * (d / 2)); };

function receiptOf(row: Row, o: InboxOutcome): BusinessReceipt {
  return {
    contract: SYNC_CONTRACT, kind: 'business', eventId: row.event.id, source: row.source_instance,
    target: { instance: selfInstance(), tenant: row.event.tenant }, outcome: o.outcome,
    ...('reason' in o ? { reason: o.reason } : {}),
    ...('produced' in o && o.produced?.length ? { produced: o.produced } : {}),
    at: new Date().toISOString(),
  };
}

/** Một gói, một giao dịch. Trả kết quả cho thống kê; lỗi handler không ném ra ngoài. */
async function processOne(id: string, tenantId: string, out: InboxResult): Promise<void> {
  let attempts = 0;
  let def: InboxHandlerDef | undefined;
  try {
    const r = await withRequestContext({ requestId: `inbox-${id}`, correlationId: `inbox-${id}`, tenantId, ...(currentRequest()?.siteId ? { siteId: currentRequest()!.siteId } : {}) }, () => db.transaction().execute(async (trx) => {
      const row = (await sql<Row>`
        SELECT id::text, tenant_id::text, source_instance, event, state, attempts, business_receipt FROM event_inbox
         WHERE id = ${id}::bigint AND state IN ('received', 'buffered') FOR UPDATE SKIP LOCKED`.execute(trx)).rows[0];
      if (!row) return null; // tiến trình khác đang / đã xử lý
      attempts = row.attempts;
      def = handlers.get(row.event.type);
      let o: InboxOutcome;
      // [2026-12-26 03:24 PM Johnny Chu - Chu Hoàng Anh] BC-02-GAP — chọn handler theo (loại, phiên bản): phiên bản ngoài danh sách khai ⇒ cách ly như loại chưa có handler
      if (!def || !(def.versions ?? [1]).includes(row.event.version)) o = { outcome: 'quarantined', reason: 'SYNC_SCHEMA_UNSUPPORTED' };
      else {
        let gate: InboxOutcome | null = null;
        if (def.axis) {
          const a = await dataAuthority.get(trx, tenantId, def.axis);
          const epoch = row.event.authorityEpoch;
          if (epoch === undefined) gate = { outcome: 'quarantined', reason: 'AUTHORITY_EPOCH_MISSING' };
          else {
            const d = decideIncomingChange(a ? { ownerInstance: a.ownerInstance, epoch: a.epoch, state: a.state } : undefined, { fromInstance: row.source_instance, epoch });
            if (!d.accept) gate = { outcome: 'quarantined', reason: d.reason };
          }
        }
        if (gate) o = gate;
        else {
          const h = def;
          const ctx: InboxHandlerContext = {
            tx: trx, tenantId, source: row.source_instance,
            emit: (type, data, opts) => emitEvent(trx, { tenantId, type, data, subject: opts.subject, version: opts.version, dedupeKey: opts.dedupeKey, source: h.module,
              actor: { kind: 'system', id: `inbox:${row.source_instance}` }, correlationId: row.event.correlationId ?? row.event.id, causationId: row.event.id }),
          };
          o = await h.handle(ctx, row.event);
          if ('reason' in o && !REASON_RE.test(o.reason)) throw new Error(`Handler ${h.type}: reason "${o.reason}" phải dạng UPPER_SNAKE`);
        }
      }
      const state = o.outcome === 'buffered' ? 'buffered' : o.outcome === 'quarantined' ? 'quarantined' : 'processed';
      // [2026-12-01 05:45 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-CLOCK — hạn kiểm lại theo đồng hồ CSDL (dbAfterMs)
      const next = o.outcome === 'buffered' ? dbAfterMs(o.retryInMs ?? BUFFER_RETRY_MS) : null;
      const reason = 'reason' in o ? o.reason : null;
      // Biên nhận nghiệp vụ chỉ phát khi kết quả đổi (đệm kiểm lại nhiều lần không gửi lặp).
      const prev = row.business_receipt;
      const changed = !prev || prev.outcome !== o.outcome || (prev.reason ?? null) !== reason;
      const receipt = changed ? receiptOf(row, o) : prev!;
      await sql`UPDATE event_inbox SET state = ${state}, reason = ${reason}, next_check_at = ${next}, last_error = NULL,
                 processed_at = ${state === 'processed' ? new Date() : null}, business_receipt = ${JSON.stringify(receipt)}::jsonb,
                 business_receipt_at = ${changed ? new Date() : sql`business_receipt_at`}
               WHERE id = ${id}::bigint`.execute(trx);
      if (changed && row.event.type !== RECEIPT_EVENT_TYPE) {
        await emitEvent(trx, { tenantId, type: RECEIPT_EVENT_TYPE, subject: `sync.receipt:${row.event.id}`, data: receipt as unknown as Record<string, unknown>,
          source: 'bizcity.platform', actor: { kind: 'system', id: 'inbox' }, correlationId: row.event.correlationId ?? row.event.id, causationId: row.event.id,
          dedupeKey: `${RECEIPT_EVENT_TYPE}:${row.source_instance}:${row.event.id}:${o.outcome}:${reason ?? ''}` });
      }
      return state;
    }));
    if (r === 'processed') out.processed += 1; else if (r === 'buffered') out.buffered += 1; else if (r === 'quarantined') out.quarantined += 1;
  } catch (err) {
    // Handler / gate lỗi: giao dịch đã huỷ (không hiệu ứng). Ghi lần thử ở giao dịch riêng; quá số lần ⇒ failed (vận hành, cần người).
    const n = attempts + 1;
    const max = def?.maxAttempts ?? DEFAULT_MAX;
    const failed = n >= max;
    await withRequestContext({ requestId: `inbox-${id}`, correlationId: `inbox-${id}`, tenantId }, () => sql`
      UPDATE event_inbox SET attempts = ${n}, last_error = ${String((err as Error)?.message ?? err).slice(0, 500)},
             state = ${failed ? 'failed' : sql`state`}, next_check_at = ${failed ? null : dbAfterMs(retryMs(n))}
       WHERE id = ${id}::bigint AND state IN ('received', 'buffered')`.execute(db));
    if (failed) out.failed += 1; else out.retry += 1;
    if (inboxLog) logError(inboxLog, err, { level: failed ? 'error' : 'warn', evt: 'bizcity.sync.inbox_failed', job: 'sync-inbox', fn: def?.type ?? 'unknown', attempt: n, maxAttempts: max }, `Xử lý gói ${id} lỗi (${n}/${max})`);
  }
}

/**
 * Một lượt xử lý sổ nhận: gói đến hạn, việc đầu của mỗi (đơn vị, nguồn, subject).
 * @bizcity-role EVT
 */
export async function processInboxOnce(opts: { limit?: number; tenantId?: string } = {}): Promise<InboxResult> {
  const out: InboxResult = { processed: 0, buffered: 0, quarantined: 0, failed: 0, retry: 0 };
  const due = await sql<{ id: string; tenant_id: string }>`
    SELECT i.id::text, i.tenant_id::text FROM event_inbox i
     WHERE i.state IN ('received', 'buffered') AND i.conflict_of IS NULL AND (i.next_check_at IS NULL OR i.next_check_at <= now())
       AND (${opts.tenantId ?? null}::bigint IS NULL OR i.tenant_id = ${opts.tenantId ?? null}::bigint)
       AND NOT EXISTS (SELECT 1 FROM event_inbox j WHERE j.tenant_id = i.tenant_id AND j.source_instance = i.source_instance AND j.subject = i.subject
                        AND j.conflict_of IS NULL AND j.state IN ('received', 'buffered') AND j.id < i.id)
     ORDER BY i.id
     LIMIT ${opts.limit ?? 100}`.execute(db);
  for (const d of due.rows) await processOne(d.id, d.tenant_id, out);
  return out;
}

// Bên GỬI: biên nhận nghiệp vụ bản cài đích trả về ⇒ ghi vào việc giao gốc (consumer peer.<bản cài đích>). Không có việc giao gốc ⇒ bỏ qua (không lỗi).
registerInboxHandler({
  type: RECEIPT_EVENT_TYPE, module: 'bizcity.platform',
  async handle(ctx, event) {
    const r = event.data as unknown as BusinessReceipt;
    if (!r || r.kind !== 'business' || typeof r.eventId !== 'string' || r.target?.instance !== ctx.source) return { outcome: 'rejected', reason: 'SYNC_ENVELOPE_INVALID' };
    await sql`UPDATE event_deliveries SET business_receipt = ${JSON.stringify(r)}::jsonb, business_receipt_at = now()
               WHERE consumer = ${`peer.${ctx.source}`} AND event_id = ${r.eventId}::uuid`.execute(ctx.tx);
    return { outcome: 'processed' };
  },
});

let inboxLog: { warn: (o: object, m?: string) => void; error: (o: object, m?: string) => void } | null = null;
registerEventLoop({ name: 'xử lý sổ nhận', everyMs: 1_000, run: async (onSiteError) => {
  await eachSite(async () => { await processInboxOnce(); }, onSiteError);
}, setLogger: (log) => { inboxLog = log; } });
