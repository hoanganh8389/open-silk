// @bizcity-layer P events
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-02 10:30 PM Johnny Chu - Chu Hoàng Anh] KHUNG-JOB-1 — việc nền theo yêu cầu + việc định kỳ cho module (đánh giá độ trưởng thành 2026-12-02, chủ duyệt làm).
/**
 * VIỆC NỀN + VIỆC ĐỊNH KỲ — lớp khai báo trên outbox + đồng hồ sẵn có (core/events.ts). Không bảng mới, không setInterval (SC-EVT-1:
 * startEventRuntime là chỗ hẹn giờ duy nhất). Mỗi việc là một subscriber ⇒ kế thừa: một giao dịch mỗi lượt, thử lại giãn nhịp, dead,
 * module tắt ở đơn vị ⇒ skipped, chống trùng giữa nhiều tiến trình, phát lại (core.events.replay), số đo outbox.
 *
 *   defineSchedule({ id, module, every, handle })   việc định kỳ cho TỪNG đơn vị theo giờ Việt Nam:
 *       every = 'hourly' | 'daily' (một lần / ngày, từ 01:00) | { dailyAt: 0–23 } | { weekly: 1–7 (thứ Hai = 1), at?: 0–23 } | { monthly: 1–28, at?: 0–23 }
 *       có `at` ⇒ nghe đồng hồ giờ và chỉ chạy đúng giờ đó; không ⇒ nghe đồng hồ ngày. "Chạy ngay" = sự kiện `<id>.run-requested`.
 *       Các lượt của một lịch trong một đơn vị đi chung subject `clock` ⇒ GIỮ THỨ TỰ: lượt lỗi đang chờ thử lại thì lượt sau của đơn vị đó chờ
 *       (không chạy vượt); thử lại xong ⇒ lượt sau chạy tiếp. Lượt dead ⇒ lượt sau bị chặn tới khi phát lại / xử lý (xem core.jobs.list: dead).
 *   defineJob({ id, module, input?, retry?, handle }) ⇒ { enqueue(trx, { tenantId, data, key?, subject? }) }
 *       việc nền theo yêu cầu, ghi CÙNG giao dịch của người gọi (giao dịch huỷ ⇒ không có việc); `key` chống xếp trùng trong đơn vị;
 *       `subject` giữ thứ tự giữa các việc cùng subject (mặc định mỗi việc một subject ⇒ chạy song song được).
 *   registerJobs([...])          đăng ký subscriber của các việc (app gọi lúc khởi động, như registerSubscribers).
 *   listJobDefs()                mọi việc đã khai (màn Việc nền: core.jobs.list).
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import type { z } from 'zod';
import type { Db } from '../db/client.js';
import { defineSubscriber, emitEvent, localClock, registerSubscribers, type EventActorKind, type EventEnvelope, type SubscriberContext, type SubscriberDef } from './events.js';

/**
 * Schedule cadence: `hourly`, `daily`, daily at an hour, weekly on a weekday or monthly on a day, optionally at an hour.
 * @bizcity-role CTR RNT
 */
export type ScheduleEvery = 'hourly' | 'daily' | { dailyAt: number } | { weekly: number; at?: number } | { monthly: number; at?: number };
/**
 * Run descriptor passed to a schedule handler: trigger kind (`clock` or `manual`), local date and hour, timestamp and who triggered it.
 * @bizcity-role CTR RNT
 */
export interface ScheduleRun { kind: 'clock' | 'manual'; date: string; hour: number; at: string; by: string }
/**
 * Definition of a recurring schedule for `defineSchedule`: `<module>.<name>` id, module, cadence `every`, label, retry policy and `handle(ctx, run)`.
 * @bizcity-role CTR RNT
 */
export interface ScheduleDef {
  /** `<module>.<tên>` — cũng là mã consumer (đổi = mất lịch sử). */
  id: string;
  module: string;
  every: ScheduleEvery;
  label?: string;
  retry?: SubscriberDef['retry'];
  handle(ctx: SubscriberContext, run: ScheduleRun): Promise<void>;
}
/**
 * Definition of a background job for `defineJob`: `<module>.<name>` id, module, label, optional zod `input`, retry policy and `handle` callback.
 * @bizcity-role CTR RNT
 */
export interface JobDef<I> {
  id: string;
  module: string;
  label?: string;
  /** Khuôn dữ liệu của việc (kiểm lúc xếp việc VÀ lúc chạy). */
  input?: z.ZodType<I>;
  retry?: SubscriberDef['retry'];
  handle(ctx: SubscriberContext, data: I, event: EventEnvelope): Promise<void>;
}
// [2026-12-02 11:41 PM Johnny Chu - Chu Hoàng Anh] KHUNG-JOB-2 — runAt (mốc tuyệt đối) / delayMs (trễ): chạy không sớm hơn mốc; tối đa 366 ngày tới; không đồng thời cả hai
/**
 * Input for `JobHandle.enqueue`: tenant, job data, optional dedupe `key`, subject, actor, and either `runAt` or `delayMs` to defer execution.
 * @bizcity-role CTR RNT
 */
export interface EnqueueInput<I> { tenantId: string; data: I; key?: string; subject?: string; actor?: { kind: EventActorKind; id: string }; runAt?: Date | string; delayMs?: number }
/**
 * Maximum deferral of an enqueued job (366 days in milliseconds); larger `runAt` / `delayMs` values throw.
 * @bizcity-role RNT GRD
 */
export const JOB_MAX_DELAY_MS = 366 * 86_400_000;
/**
 * Handle returned by `defineJob`: id, queued event type and subscriber, plus `enqueue` (inside a transaction, deduped by key) and `cancel` of a not-yet-run job.
 * @bizcity-role CTR RNT
 */
export interface JobHandle<I> {
  readonly id: string;
  readonly type: string;
  readonly subscriber: SubscriberDef;
  /** Xếp một việc trong giao dịch `trx`. Trả mã sự kiện, hoặc null khi `key` đã xếp trước đó trong đơn vị. */
  enqueue(trx: Db, input: EnqueueInput<I>): Promise<string | null>;
  /** [2026-12-02 11:41 PM Johnny Chu - Chu Hoàng Anh] KHUNG-JOB-2 — huỷ một việc CHƯA chạy (đang chờ, chưa thử lần nào): ghi skipped + lý do, không xoá. Trả true khi huỷ được. */
  cancel(trx: Db, tenantId: string, eventId: string, reason?: string): Promise<boolean>;
}
/**
 * Registry view of a job or schedule: id, module, kind, label, schedule cadence (`every`) and the event types it listens on.
 * @bizcity-role CTR TRS
 */
export interface JobInfo { id: string; module: string; kind: 'job' | 'schedule'; label: string; every: ScheduleEvery | null; on: string[] }

const ID_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const HOURLY = 'bizcity.clock.hourly';
const DAILY = 'bizcity.clock.daily';
const defs = new Map<string, { info: JobInfo; sub: SubscriberDef }>();

function checkId(kind: string, id: string, module: string): void {
  if (!ID_RE.test(id)) throw new Error(`${kind} "${id}" phải dạng <module>.<tên> (chữ thường, số, -)`);
  if (!id.startsWith(`${module}.`)) throw new Error(`${kind} ${id} phải bắt đầu "${module}."`);
}
const intIn = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

/** Lịch có nghe đồng hồ giờ (có giờ chạy cụ thể) không, và giờ đó. */
function hourOf(every: ScheduleEvery): number | null {
  if (every === 'hourly' || every === 'daily') return null;
  if ('dailyAt' in every) return every.dailyAt;
  return every.at ?? null;
}
function checkEvery(id: string, every: ScheduleEvery): void {
  const bad = (m: string) => new Error(`Lịch ${id}: ${m}`);
  if (every === 'hourly' || every === 'daily') return;
  if (typeof every !== 'object' || every === null) throw bad('every phải là hourly | daily | { dailyAt } | { weekly, at? } | { monthly, at? }');
  if ('dailyAt' in every) { if (!intIn(every.dailyAt, 0, 23)) throw bad('dailyAt phải là giờ 0–23'); return; }
  if ('weekly' in every) { if (!intIn(every.weekly, 1, 7)) throw bad('weekly phải là thứ 1–7 (thứ Hai = 1)'); }
  else if ('monthly' in every) { if (!intIn(every.monthly, 1, 28)) throw bad('monthly phải là ngày 1–28 (ngày 29–31 không có ở mọi tháng)'); }
  else throw bad('every không rõ');
  if (every.at !== undefined && !intIn(every.at, 0, 23)) throw bad('at phải là giờ 0–23');
}
/** Thứ trong tuần theo ISO (thứ Hai = 1 … Chủ nhật = 7) của một ngày YYYY-MM-DD. */
const isoDow = (date: string) => { const d = new Date(`${date}T00:00:00Z`).getUTCDay(); return d === 0 ? 7 : d; };

/**
 * Lịch có đến hạn ở (ngày, giờ) của sự kiện đồng hồ không. Hàm thuần (test trực tiếp).
 * @bizcity-role POL RNT
 */
export function scheduleDue(every: ScheduleEvery, clock: { type: string; date: string; hour: number }): boolean {
  const h = hourOf(every);
  if (every === 'hourly') return clock.type === HOURLY;
  if (every === 'daily') return clock.type === DAILY;
  if (h !== null && (clock.type !== HOURLY || clock.hour !== h)) return false;
  if (h === null && clock.type !== DAILY) return false;
  if ('dailyAt' in every) return true;
  if ('weekly' in every) return isoDow(clock.date) === every.weekly;
  return Number(clock.date.slice(8, 10)) === every.monthly;
}

/**
 * Define a recurring schedule as a subscriber on the hourly / daily clock events and `<id>.run-requested`; the handler runs only when `scheduleDue` matches.
 * @bizcity-role RNT EVT
 */
export function defineSchedule(def: ScheduleDef): SubscriberDef {
  checkId('Lịch', def.id, def.module);
  checkEvery(def.id, def.every);
  const clockType = def.every === 'hourly' || hourOf(def.every) !== null ? HOURLY : DAILY;
  const manual = `${def.id}.run-requested`;
  const sub = defineSubscriber({
    id: def.id, module: def.module, on: [clockType, manual], ...(def.retry ? { retry: def.retry } : {}),
    async handle(ctx, e) {
      const d = e.data as { at?: string; date?: string; hour?: number; by?: string };
      if (e.type === manual) {
        const { date, hour } = localClock(new Date(e.occurredAt));
        return def.handle(ctx, { kind: 'manual', date, hour, at: e.occurredAt, by: d.by ?? e.actor.id });
      }
      const date = d.date ?? localClock(new Date(e.occurredAt)).date;
      const hour = typeof d.hour === 'number' ? d.hour : localClock(new Date(e.occurredAt)).hour;
      if (!scheduleDue(def.every, { type: e.type, date, hour })) return;
      return def.handle(ctx, { kind: 'clock', date, hour, at: d.at ?? e.occurredAt, by: 'clock' });
    },
  });
  defs.set(def.id, { info: { id: def.id, module: def.module, kind: 'schedule', label: def.label ?? def.id, every: def.every, on: sub.on }, sub });
  return sub;
}

/**
 * Define a background job backed by an outbox event `<id>.queued` and subscriber; returns a `JobHandle` whose `enqueue` validates input and delay limits.
 * @bizcity-role RNT EVT
 */
export function defineJob<I = Record<string, unknown>>(def: JobDef<I>): JobHandle<I> {
  checkId('Việc', def.id, def.module);
  const type = `${def.id}.queued`;
  const parse = (v: unknown): I => {
    if (!def.input) return v as I;
    const r = def.input.safeParse(v);
    if (!r.success) throw new Error(`Việc ${def.id}: dữ liệu sai khuôn ở ${r.error.issues[0]?.path.join('.') || '(gốc)'}: ${r.error.issues[0]?.message}`);
    return r.data;
  };
  const sub = defineSubscriber({
    id: def.id, module: def.module, on: [type], ...(def.retry ? { retry: def.retry } : {}),
    handle: (ctx, e) => def.handle(ctx, parse(e.data), e),
  });
  defs.set(def.id, { info: { id: def.id, module: def.module, kind: 'job', label: def.label ?? def.id, every: null, on: [type] }, sub });
  return {
    id: def.id, type, subscriber: sub,
    enqueue(trx, input) {
      const data = parse(input.data);
      if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error(`Việc ${def.id}: dữ liệu phải là đối tượng`);
      // [2026-12-02 11:41 PM Johnny Chu - Chu Hoàng Anh] KHUNG-JOB-2 — kiểm hẹn giờ
      if (input.runAt !== undefined && input.delayMs !== undefined) throw new Error(`Việc ${def.id}: chọn runAt hoặc delayMs, không cả hai`);
      let notBefore: Date | undefined;
      if (input.runAt !== undefined) {
        notBefore = input.runAt instanceof Date ? input.runAt : new Date(input.runAt);
        if (Number.isNaN(notBefore.getTime())) throw new Error(`Việc ${def.id}: runAt không phải thời điểm hợp lệ`);
        if (notBefore.getTime() - Date.now() > JOB_MAX_DELAY_MS) throw new Error(`Việc ${def.id}: runAt quá 366 ngày tới`);
      }
      if (input.delayMs !== undefined && (!Number.isInteger(input.delayMs) || input.delayMs < 0 || input.delayMs > JOB_MAX_DELAY_MS)) {
        throw new Error(`Việc ${def.id}: delayMs phải là số nguyên 0 – 366 ngày`);
      }
      return emitEvent(trx, {
        ...(notBefore ? { notBefore } : {}), ...(input.delayMs ? { delayMs: input.delayMs } : {}),
        tenantId: input.tenantId, type, subject: input.subject ?? `job:${def.id}:${randomUUID()}`, source: def.module,
        actor: input.actor ?? { kind: 'system', id: def.module }, data: data as Record<string, unknown>,
        ...(input.key ? { dedupeKey: `${type}:${input.key}` } : {}),
      });
    },
    async cancel(trx, tenantId, eventId, reason) {
      const r = await sql`UPDATE event_deliveries SET status = 'skipped', done_at = clock_timestamp(), last_error = ${('huỷ: ' + (reason ?? 'không chạy nữa')).slice(0, 500)}
         WHERE tenant_id = ${tenantId} AND consumer = ${def.id} AND event_id = ${eventId}::uuid AND status = 'pending' AND attempts = 0 AND consumed_at IS NULL`.execute(trx);
      return Number(r.numAffectedRows ?? 0) > 0;
    },
  };
}

/**
 * Đăng ký subscriber của các việc / lịch (cùng luật registerSubscribers: cùng đối tượng thì bỏ qua, khác đối tượng cùng id ⇒ lỗi).
 * @bizcity-role RNT EVT
 */
export function registerJobs(items: readonly (SubscriberDef | JobHandle<unknown>)[]): void {
  registerSubscribers(items.map((x) => ('subscriber' in x ? x.subscriber : x)));
}

/**
 * Return every defined job and schedule as `JobInfo`, sorted by id.
 * @bizcity-role RNT TRS
 */
export const listJobDefs = (): JobInfo[] => [...defs.values()].map((d) => d.info).sort((a, b) => a.id.localeCompare(b.id));
/**
 * Return the registered `JobInfo` for a job or schedule id, or undefined.
 * @bizcity-role RNT TRS
 */
export const jobDefOf = (id: string): JobInfo | undefined => defs.get(id)?.info;

/**
 * "Chạy ngay" một lịch cho một đơn vị: phát `<id>.run-requested` trong giao dịch của người gọi.
 * @bizcity-role RNT EVT
 */
export async function requestScheduleRun(trx: Db, a: { tenantId: string; id: string; actor: { kind: EventActorKind; id: string } }): Promise<string | null> {
  const d = defs.get(a.id);
  if (!d || d.info.kind !== 'schedule') return null;
  return emitEvent(trx, { tenantId: a.tenantId, type: `${a.id}.run-requested`, subject: `job:${a.id}`, source: d.info.module, actor: a.actor, data: { by: a.actor.id } });
}
