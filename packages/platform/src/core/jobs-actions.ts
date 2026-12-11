// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-02 10:30 PM Johnny Chu - Chu Hoàng Anh] KHUNG-JOB-1 — màn Việc nền: liệt kê việc / lịch đã khai + tình trạng giao theo đơn vị; "Chạy ngay" một lịch.
//   core.jobs.list  GET  /api/v1/jobs              (documents:read) mỗi việc / lịch: loại, nhịp, số việc chờ / đang thử lại / dead, lần xong cuối, lỗi cuối (≤ 200)
//   core.jobs.run   POST /api/v1/jobs/:id/run      (settings:write, bằng chứng, không cho trợ lý / MCP) chạy một LỊCH ngay cho đơn vị này (sự kiện <id>.run-requested)
// App gắn: mountActions(app, JOBS_ACTIONS) — lõi không tự mở đường.
import { sql } from 'kysely';
import { z } from 'zod';
import { defineAction, type AnyActionDef } from './actions.js';
import type { Db } from '../db/client.js';
import { Errors } from './errors.js';
import { jobDefOf, listJobDefs, requestScheduleRun } from './jobs.js';

const Every = z.union([z.literal('hourly'), z.literal('daily'), z.object({ dailyAt: z.number() }), z.object({ weekly: z.number(), at: z.number().optional() }), z.object({ monthly: z.number(), at: z.number().optional() })]);
const Item = z.object({
  id: z.string(), module: z.string(), kind: z.enum(['job', 'schedule']), label: z.string(), every: Every.nullable(),
  pending: z.number(), retry: z.number(), dead: z.number(), lastDoneAt: z.string().nullable(), lastError: z.string().nullable(),
});

/**
 * Action `core.jobs.list` (`GET /api/v1/jobs`) listing registered jobs and schedules with their pending, retry, dead counts, last completion and last error.
 * @bizcity-role RNT TRS
 */
export const jobsListAction = defineAction({
  id: 'core.jobs.list', title: 'Việc nền: các việc / lịch và tình trạng', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({}),
  output: z.object({ items: z.array(Item) }),
  expose: { http: { method: 'GET', path: '/api/v1/jobs' }, mcp: true, ai: 'read' },
  async handler(ctx) {
    const all = listJobDefs();
    if (!all.length) return { items: [] };
    const rows = (await sql<{ consumer: string; pending: number; retry: number; dead: number; done: Date | null; err: string | null }>`
      SELECT consumer,
             count(*) FILTER (WHERE status = 'pending' AND attempts = 0)::int AS pending,
             count(*) FILTER (WHERE status = 'pending' AND attempts > 0)::int AS retry,
             count(*) FILTER (WHERE status = 'dead')::int AS dead,
             max(done_at) FILTER (WHERE status = 'done') AS done,
             (array_agg(last_error ORDER BY next_at DESC) FILTER (WHERE last_error IS NOT NULL))[1] AS err
        FROM event_deliveries WHERE tenant_id = ${ctx.tenant.id} AND consumer IN (${sql.join(all.map((j) => j.id))}) GROUP BY consumer`.execute(ctx.data.tx as Db)).rows;
    const by = new Map(rows.map((r) => [r.consumer, r]));
    return {
      items: all.map((j) => {
        const r = by.get(j.id);
        return { id: j.id, module: j.module, kind: j.kind, label: j.label, every: j.every, pending: r?.pending ?? 0, retry: r?.retry ?? 0, dead: r?.dead ?? 0,
          lastDoneAt: r?.done ? new Date(r.done).toISOString() : null, lastError: r?.err ? r.err.slice(0, 200) : null };
      }),
    };
  },
});

/**
 * Action `core.jobs.run` (`POST /api/v1/jobs/:id/run`) requesting an immediate run of a schedule; throws if the id is unknown or not a schedule.
 * @bizcity-role RNT
 */
export const jobsRunAction = defineAction({
  id: 'core.jobs.run', title: 'Việc nền: chạy ngay một lịch', permission: 'settings:write', effect: 'write', idempotency: 'required', sideEffects: ['settings'],
  input: z.object({ id: z.string().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'mã lịch dạng <module>.<tên>') }),
  output: z.object({ id: z.string(), eventId: z.string() }),
  expose: { http: { method: 'POST', path: '/api/v1/jobs/:id/run' }, mcp: false, ai: 'deny' },
  evidence: { objectType: 'job', objectId: (i) => i.id },
  async handler(ctx, { id }) {
    const d = jobDefOf(id);
    if (!d) throw Errors.notFound(`lịch "${id}"`);
    if (d.kind !== 'schedule') throw Errors.validation(`"${id}" là việc theo yêu cầu, không phải lịch — app xếp việc bằng enqueue`);
    const eventId = await requestScheduleRun(ctx.data.tx as Db, { tenantId: ctx.tenant.id, id, actor: { kind: ctx.actor.kind === 'apikey' ? 'apikey' : 'user', id: ctx.actor.id } });
    return { id, eventId: eventId! };
  },
});

/**
 * List of background-job actions to register: `core.jobs.list` and `core.jobs.run`.
 * @bizcity-role RNT
 */
export const JOBS_ACTIONS: readonly AnyActionDef[] = [jobsListAction, jobsRunAction] as AnyActionDef[];
