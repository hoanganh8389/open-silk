// @bizcity-layer P events
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 07:09 PM Johnny Chu - Chu Hoàng Anh] S046-12 — lượt A app mỏng: bề mặt vận hành sự kiện miền rút từ open-ketoan (modules/system/events.routes.ts), cùng mã action, cùng đường
//   core.events.status  GET  /api/v1/system/events          (reports:read) subscriber đang đăng ký + tình trạng giao theo nơi nhận
//   core.events.replay  POST /api/v1/system/events/replay   (settings:write, bằng chứng, ai: deny, mcp: false) phát lại cho một nơi nhận (R-OUTBOX-7)
// Dead letter: tự chẩn đoán EVENT_DEAD. App gắn: mountActions(app, [...EVENTS_ACTIONS]) — lõi không tự mở đường.
import { z } from 'zod';
import { defineAction, type AnyActionDef } from './actions.js';
import { Errors } from './errors.js';
import { eventStatus, listSubscribers, replayEvents } from './events.js';

/**
 * Action `core.events.status`: list the domain-event subscribers registered in this process and the tenant's pending / done / dead delivery counts per consumer.
 * @bizcity-role EVT TRS
 */
export const eventsStatusAction = defineAction({
  id: 'core.events.status', title: 'Tình trạng giao sự kiện miền', tags: ['Hệ thống'],
  description: 'Subscriber đang đăng ký trong tiến trình này và số việc giao chờ / xong / hết lượt (dead) theo nơi nhận của đơn vị.',
  permission: 'reports:read', effect: 'read', idempotency: 'none',
  input: z.object({}),
  output: z.object({
    subscribers: z.array(z.object({ id: z.string(), module: z.string(), on: z.array(z.string()) })),
    consumers: z.array(z.object({ consumer: z.string(), pending: z.number(), done: z.number(), dead: z.number(), oldestPendingAt: z.string().nullable() })),
  }),
  expose: { http: { method: 'GET', path: '/api/v1/system/events' }, mcp: false, ai: 'deny' },
  handler: async (ctx) => ({
    subscribers: listSubscribers().map((s) => ({ id: s.id, module: s.module, on: [...s.on] })),
    consumers: await eventStatus(ctx.data.tx, ctx.tenant.id),
  }),
});

/**
 * Action `core.events.replay`: clear processed marks and reset deliveries for one `consumer` over a `from`…`to` window (optional type / subject filter); returns the replayed count.
 * @bizcity-role EVT TRS
 */
export const eventsReplayAction = defineAction({
  id: 'core.events.replay', title: 'Phát lại sự kiện cho một nơi nhận', tags: ['Hệ thống'],
  description: 'Xoá dấu đã xử lý và đặt lại việc giao của `consumer` cho sự kiện trong khoảng `from`…`to` (lọc thêm theo loại / chủ thể). Nơi nhận phải chịu được giao lại (STD-EVT-2). Bằng chứng ghi ai phát lại.',
  permission: 'settings:write', effect: 'write', idempotency: 'required', sideEffects: ['external'],
  input: z.object({
    consumer: z.string().min(3),
    from: z.string().datetime({ offset: true }).describe('Từ thời điểm (ISO 8601)'),
    to: z.string().datetime({ offset: true }).optional(),
    type: z.string().optional(),
    subject: z.string().optional(),
  }),
  output: z.object({ replayed: z.number() }),
  expose: { http: { method: 'POST', path: '/api/v1/system/events/replay' }, mcp: false, ai: 'deny' },
  evidence: { objectType: 'event_consumer', objectId: (input) => input.consumer },
  handler: async (ctx, input) => {
    if (!listSubscribers().some((s) => s.id === input.consumer)) throw Errors.notFound(`nơi nhận sự kiện ${input.consumer}`);
    return { replayed: await replayEvents(ctx.data.tx, { tenantId: ctx.tenant.id, ...input }) };
  },
});

/**
 * Hai action vận hành sự kiện miền.
 * @bizcity-role EVT RNT
 */
export const EVENTS_ACTIONS: readonly AnyActionDef[] = [eventsStatusAction, eventsReplayAction] as AnyActionDef[];
