// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 03:06 PM Johnny Chu - Chu Hoàng Anh] S005-F7-2 — cộng tác trên bản ghi (PHASE-005 · 75): @nhắc trong ghi chú ⇒ thông báo; việc có hạn (entity_tasks, lõi
// 0010) giao / xong / "Việc của tôi", báo người được giao. Dùng chung cho thực thể (defineEntity) và chứng từ (doc_ref) — cùng khuôn ref `<module>.<loại>:<id>`.
// Quyền theo bản ghi đích: thực thể ⇒ quyền ghi chú của thực thể; chứng từ ⇒ documents:write. Thông báo chỉ chứa câu + đường dẫn, không dữ liệu nhạy cảm.
import { z } from 'zod';
import { sql, type Kysely } from 'kysely';
import { defineAction } from '../core/actions.js';
import type { Permission } from '../core/auth.js';
import { documentSpine } from '../core/document-spine.js';
import { Errors } from '../core/errors.js';
import { sendNotification } from '../core/notify.js';
import { getEntity, logActivity } from './entity.js';
import { activeUsers, refLink } from './mentions.js';
import { escalationsHeld, heldFilters, levelHolders, levelsOf, resolveRole, resolveSeat, seatHolders, seatOfRow, seatsHeld, type EscalationColumns, type SeatColumns } from './task-seat.js';
export { activeUsers, mentionsIn, notifyMentions, refLink } from './mentions.js';

const any = (tx: unknown) => tx as Kysely<any>;
const REF_RE = /^([a-z][a-z0-9_-]*\.[a-z][a-z0-9_-]*):(.{1,64})$/;

interface RefTarget { kind: 'entity' | 'document' | 'duty'; key: string; id: string; label: string; permission: Permission }
/** Giải ref ⇒ bản ghi có thật + quyền cần để giao việc / ghi chú. */
async function target(tx: unknown, tenantId: string, ref: string): Promise<RefTarget> {
  const m = REF_RE.exec(ref);
  if (!m) throw Errors.validation(`ref "${ref}" phải dạng <module>.<loại>:<id>`, { field: 'ref' });
  const [, key, id] = m as unknown as [string, string, string];
  // [2026-12-21 07:38 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — work of a duty: seen through the workspace, closed by signing
  if (key === 'core.duty') {
    const d = await any(tx).selectFrom('workspace_duties').select('duty_type').where('tenant_id', '=', tenantId).where('id', '=', id).executeTakeFirst();
    if (!d) throw Errors.notFound(`nghĩa vụ ${id}`);
    return { kind: 'duty', key, id, label: String(d.duty_type), permission: 'documents:write' };
  }
  const e = getEntity(key);
  if (e) {
    const r = await any(tx).selectFrom(e.storage.table).select('id').where('tenant_id', '=', tenantId).where('id', '=', id).executeTakeFirst();
    if (!r) throw Errors.notFound(`${e.label.toLowerCase()} ${id}`);
    return { kind: 'entity', key, id, label: `${e.label} ${id}`, permission: e.actions.note.permission as Permission };
  }
  const h = await documentSpine.get(tx as never, tenantId, ref); // NOT_FOUND nếu không có
  return { kind: 'document', key, id, label: h.docNo, permission: 'documents:write' };
}
async function logOn(tx: unknown, tenantId: string, t: RefTarget, actor: string, data: Record<string, unknown>) {
  if (t.kind === 'entity') return logActivity(tx, tenantId, t.key, t.id, 'system', actor, { data });
  await any(tx).insertInto('document_activities').values({ tenant_id: tenantId, doc_ref: `${t.key}:${t.id}`, kind: 'system', body: '', data: JSON.stringify(data), actor }).execute();
}

// [2026-12-20 11:20 PM Johnny Chu - Chu Hoàng Anh] L1-07 (ADR-0022) — việc giao cho một người (assignee) HOẶC một ghế (seat = vai trò @ phạm vi); hạn theo giờ (dueAt)
const Seat = z.object({ role: z.string().min(1).max(60), scope: z.object({ type: z.enum(['tenant', 'branch', 'warehouse', 'org_unit']), id: z.string().regex(/^\d{1,18}$/).optional() }) });
const Task = z.object({ id: z.string(), ref: z.string(), title: z.string(), assignee: z.string().nullable(), seat: Seat.nullable(), due: z.string().nullable(), dueAt: z.string().nullable(), status: z.string(), createdBy: z.string(), overdue: z.boolean(),
  escalation: z.object({ role: z.string(), at: z.string().nullable(), level: z.string().nullable() }).nullable() });
const toTask = (r: Record<string, unknown>) => {
  const due = r.due_date ? new Date(r.due_date as string).toISOString().slice(0, 10) : null;
  const dueAt = r.due_at ? new Date(r.due_at as string).toISOString() : null;
  return { id: String(r.id), ref: String(r.ref), title: String(r.title), assignee: r.assignee_user_id != null ? String(r.assignee_user_id) : null, seat: seatOfRow(r), due, dueAt,
    escalation: r.escalate_role || r.escalate_tenant_role_id ? { role: r.escalate_role ? String(r.escalate_role) : `tenant:${r.escalate_tenant_role_id}`, at: r.escalated_at ? new Date(r.escalated_at as string).toISOString() : null, level: r.escalated_level ? String(r.escalated_level) : null } : null,
    status: String(r.status), createdBy: String(r.created_by),
    overdue: r.status === 'open' && (dueAt ? new Date(dueAt).getTime() < Date.now() : !!due && due < new Date().toISOString().slice(0, 10)) };
};

/**
 * `core.task.create` — giao việc có hạn trên một bản ghi; báo người được giao; ghi vào hoạt động của bản ghi.
 * @bizcity-role DOC EVT
 */
export const taskCreateAction = defineAction({
  id: 'core.task.create', title: 'Giao việc', permission: 'documents:read', effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ ref: z.string(), title: z.string().trim().min(1).max(200), assignee: z.string().regex(/^\d{1,18}$/, 'assignee là users.id').optional(), seat: Seat.optional(), escalateTo: z.object({ role: z.string().min(1).max(60) }).optional(),
    due: z.string().date().optional(), dueAt: z.string().datetime({ offset: true }).optional() }),
  output: Task, expose: { http: { method: 'POST', path: '/api/v1/tasks' }, mcp: true },
  async handler(ctx, { ref, title, assignee, seat, escalateTo, due, dueAt }) {
    const t = await target(ctx.data.tx, ctx.tenant.id, ref);
    if (!ctx.can(t.permission)) throw Errors.forbidden(`Chưa có quyền giao việc trên ${t.label}`);
    if (!assignee === !seat) throw Errors.validation('Giao cho đúng một trong hai: một người (assignee) hoặc một ghế (seat)', { field: 'assignee' });
    // [2026-11-29 03:13 PM Johnny Chu - Chu Hoàng Anh] S005-F7-2 — người được giao phải là người dùng đang hoạt động của đơn vị (lỗi rõ, không văng khoá ngoại)
    if (assignee && !(await activeUsers(ctx.data.tx, ctx.tenant.id, [assignee])).has(assignee)) throw Errors.validation(`Không có người dùng ${assignee} đang hoạt động trong đơn vị`, { field: 'assignee' });
    const at = seat ? await resolveSeat(ctx.data.tx, ctx.tenant.id, seat) : null;
    // [2026-12-21 09:07 AM Johnny Chu - Chu Hoàng Anh] L1-08 (ADR-0022) — vai nhận khi quá hạn: chỉ đi với việc giao cho ghế
    if (escalateTo && !seat) throw Errors.validation('Vai leo thang chỉ dùng cho việc giao cho một ghế', { field: 'escalateTo' });
    const esc = escalateTo ? await resolveRole(ctx.data.tx, ctx.tenant.id, escalateTo.role, 'escalateTo.role') : null;
    // Hạn ngày suy từ hạn giờ (giờ Việt Nam) để xếp thứ tự và hiển thị như cũ.
    const day = due ?? (dueAt ? new Date(new Date(dueAt).getTime() + 7 * 3_600_000).toISOString().slice(0, 10) : null);
    const r = await any(ctx.data.tx).insertInto('entity_tasks')
      .values({ tenant_id: ctx.tenant.id, ref, title, assignee_user_id: assignee ?? null, ...(at?.columns ?? {}), ...(esc ? { escalate_role: esc.role, escalate_tenant_role_id: esc.tenantRole } : {}), due_date: day, due_at: dueAt ?? null, created_by: ctx.actor.id })
      .returningAll().executeTakeFirstOrThrow();
    await logOn(ctx.data.tx, ctx.tenant.id, t, ctx.actor.id, { event: 'task.created', task: String(r.id), title, assignee: at?.label ?? assignee, ...(seat ? { seat } : {}), due: day });
    for (const userId of at ? await seatHolders(ctx.data.tx, ctx.tenant.id, at.columns) : [assignee!]) {
      await sendNotification(ctx.data.tx as never, ctx.tenant.id, 'core.task', {
        to: { userId }, title: `Việc mới: ${title}`, body: `${t.label}${day ? ` · hạn ${day}` : ''}`, link: refLink(ref), dedupeKey: `task:${r.id}:assigned:${userId}`,
      });
    }
    return toTask(r);
  },
});

/**
 * `core.task.complete` — xong / huỷ; chỉ người được giao (hoặc đang giữ ghế được giao) và người giao.
 * @bizcity-role DOC
 */
export const taskCompleteAction = defineAction({
  id: 'core.task.complete', title: 'Xong việc', permission: 'documents:read', effect: 'write', idempotency: 'natural', sideEffects: ['documents'],
  input: z.object({ id: z.string(), cancel: z.boolean().default(false) }), output: Task, expose: { http: { method: 'POST', path: '/api/v1/tasks/:id/complete' }, mcp: true },
  async handler(ctx, { id, cancel }) {
    const cur = await any(ctx.data.tx).selectFrom('entity_tasks').selectAll().where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).forUpdate().executeTakeFirst();
    if (!cur) throw Errors.notFound(`việc ${id}`);
    const me = /^user:(\d+)$/.exec(ctx.actor.id)?.[1];
    const mine = cur.seat_scope_type ? !!me && ((await seatsHeld(ctx.data.tx, ctx.tenant.id, me, [cur as SeatColumns])).length > 0 || (await escalationsHeld(ctx.data.tx, ctx.tenant.id, me, [cur as EscalationColumns])).length > 0) : ctx.actor.id === `user:${cur.assignee_user_id}`;
    if (!mine && ctx.actor.id !== cur.created_by) throw Errors.forbidden('Chỉ người được giao hoặc người giao mới đóng việc');
    if (cur.status !== 'open') throw Errors.conflict('Việc đã đóng');
    if (cur.carry_duty_id) throw Errors.conflict('Việc này giữ phần còn lại của một nghĩa vụ: đóng bằng kiểm lại (core.duty.settle), không đóng hay huỷ tay'); // [2026-12-21 10:09 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024)
    if (cur.duty_id) throw Errors.conflict('Việc này đóng bằng ký chốt nghĩa vụ (core.duty.sign), không đóng tay'); // [2026-12-21 07:38 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024)
    const r = await any(ctx.data.tx).updateTable('entity_tasks').set({ status: cancel ? 'cancelled' : 'done', done_by: ctx.actor.id, done_at: sql`now()` })
      .where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).returningAll().executeTakeFirstOrThrow();
    const t = await target(ctx.data.tx, ctx.tenant.id, String(cur.ref));
    await logOn(ctx.data.tx, ctx.tenant.id, t, ctx.actor.id, { event: cancel ? 'task.cancelled' : 'task.done', task: id, title: cur.title });
    return toTask(r);
  },
});

/**
 * `core.task.mine` — "Việc của tôi": việc đang mở được giao cho người gọi, quá hạn lên đầu rồi theo hạn.
 * @bizcity-role DOC UIX
 */
export const myTasksAction = defineAction({
  id: 'core.task.mine', title: 'Việc của tôi', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ status: z.enum(['open', 'done', 'cancelled']).default('open') }), output: z.object({ tasks: z.array(Task), truncated: z.boolean() }),
  expose: { http: { method: 'GET', path: '/api/v1/tasks/mine' }, mcp: true, ai: 'read' },
  async handler(ctx, { status }) {
    const me = /^user:(\d+)$/.exec(ctx.actor.id)?.[1];
    if (!me) return { tasks: [], truncated: false };
    // Việc của người này, cộng việc của những ghế người này ĐANG giữ (tính lúc đọc: đổi người giữ ghế thì việc đi theo ghế).
    const base = () => any(ctx.data.tx).selectFrom('entity_tasks').selectAll().where('tenant_id', '=', ctx.tenant.id).where('status', '=', status)
      .orderBy(sql`due_date IS NULL`).orderBy('due_date').orderBy('id');
    // [2026-12-21 10:09 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024), L-230 — lọc theo người gọi ngay trong câu hỏi, đọc tiếp tới khi đủ; bị cắt thì nói (truncated)
    const SHOW = 200, PAGE = 500, MOST = 5000, f = await heldFilters(ctx.data.tx, ctx.tenant.id, me);
    const own = await base().where('assignee_user_id', '=', me).limit(SHOW + 1).execute();
    const escalated = await base().where('escalated_at', 'is not', null).where(f.escalated).limit(SHOW + 1).execute();
    const seated: Record<string, unknown>[] = []; let cut = false;
    for (let at = 0; seated.length <= SHOW; at += PAGE) {
      const page = await base().where('seat_scope_type', 'is not', null).where(f.role).offset(at).limit(PAGE).execute() as unknown as (SeatColumns & Record<string, unknown>)[];
      seated.push(...await seatsHeld(ctx.data.tx, ctx.tenant.id, me, page));
      if (page.length < PAGE) break;
      if (at + PAGE >= MOST) { cut = true; break; }
    }
    const rank = (r: Record<string, unknown>) => `${r.due_date ? new Date(r.due_date as string).toISOString().slice(0, 10) : '9999'}:${String(r.id).padStart(19, '0')}`;
    const all = [...new Map([...own, ...seated, ...escalated].map((r) => [String(r.id), r])).values()].sort((x, y) => rank(x).localeCompare(rank(y)));
    const tasks = all.slice(0, SHOW).map(toTask);
    return { truncated: cut || all.length > SHOW, tasks: [...tasks.filter((t) => t.overdue), ...tasks.filter((t) => !t.overdue)] };
  },
});

/**
 * Việc trên một bản ghi (khối "Việc" của màn chi tiết).
 * @bizcity-role DOC UIX
 */
export const refTasksAction = defineAction({
  id: 'core.task.of', title: 'Việc trên bản ghi', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ ref: z.string() }), output: z.object({ tasks: z.array(Task) }), expose: { http: { method: 'GET', path: '/api/v1/tasks/of' }, mcp: true, ai: 'read' },
  async handler(ctx, { ref }) {
    await target(ctx.data.tx, ctx.tenant.id, ref);
    const rows = await any(ctx.data.tx).selectFrom('entity_tasks').selectAll().where('tenant_id', '=', ctx.tenant.id).where('ref', '=', ref).orderBy('id').execute();
    return { tasks: rows.map(toTask) };
  },
});

// [2026-12-21 09:07 AM Johnny Chu - Chu Hoàng Anh] L1-08 (ADR-0022) — quét việc ghế quá hạn: chuyển cho vai leo thang ở cấp gần nhất có người, ghi lý do vào lịch sử
/**
 * `core.task.escalate` — moves each open seat task that is overdue and has an escalation role to the nearest level (the seat's own unit, then each parent,
 * then the whole tenant) where someone holds that role, once. Run it on a schedule; running it again moves nothing twice. Moves about 200 at a time;
 * tasks nobody could receive are counted and stepped over, so they never hold back the ones behind them.
 * @bizcity-role DOC EVT
 */
export const taskEscalateAction = defineAction({
  id: 'core.task.escalate', title: 'Chuyển việc quá hạn lên cấp trên', permission: 'documents:write', effect: 'write', idempotency: 'natural', sideEffects: ['documents'],
  input: z.object({}), output: z.object({ escalated: z.number().int(), unresolved: z.number().int() }), expose: { http: { method: 'POST', path: '/api/v1/tasks/escalate' } },
  async handler(ctx) {
    const page = (after: string) => any(ctx.data.tx).selectFrom('entity_tasks').selectAll().where('tenant_id', '=', ctx.tenant.id).where('status', '=', 'open').where('id', '>', after)
      .where('seat_scope_type', 'is not', null).where('escalated_at', 'is', null)
      .where(sql<boolean>`(escalate_role IS NOT NULL OR escalate_tenant_role_id IS NOT NULL)`)
      .where(sql<boolean>`((due_at IS NOT NULL AND due_at < now()) OR (due_at IS NULL AND due_date IS NOT NULL AND due_date < (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date))`)
      .orderBy('id').limit(200).forUpdate().skipLocked().execute() as Promise<Record<string, unknown>[]>;
    let escalated = 0, unresolved = 0;
    // Cùng ghế, cùng vai leo thang ⇒ cùng người nhận trong một lượt chạy.
    const known = new Map<string, { level: string | null; holders: string[] }>();
    const receiver = async (r: SeatColumns & EscalationColumns) => {
      const k = [r.seat_scope_type, r.seat_scope_id, r.escalate_role, r.escalate_tenant_role_id].join('|');
      let got = known.get(k);
      if (!got) {
        got = { level: null, holders: [] };
        for (const l of await levelsOf(ctx.data.tx, ctx.tenant.id, r) ?? []) { const holders = await levelHolders(ctx.data.tx, ctx.tenant.id, r, l); if (holders.length) { got = { level: l, holders }; break; } }
        known.set(k, got);
      }
      return got;
    };
    // [2026-12-21 10:09 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024), L-231 — trước đây chỉ đọc 200 việc đầu: đủ 200 việc không ai nhận được là mọi việc sau kẹt mãi
    for (let rows = await page('0'); rows.length; rows = rows.length < 200 || escalated >= 200 ? [] : await page(String(rows.at(-1)!.id))) for (const r of rows) {
      const { level, holders } = await receiver(r as unknown as SeatColumns & EscalationColumns);
      if (!level) { unresolved++; continue; }
      await any(ctx.data.tx).updateTable('entity_tasks').set({ escalated_at: sql`now()`, escalated_level: level }).where('tenant_id', '=', ctx.tenant.id).where('id', '=', r.id).execute();
      const t = await target(ctx.data.tx, ctx.tenant.id, String(r.ref));
      await logOn(ctx.data.tx, ctx.tenant.id, t, ctx.actor.id, { event: 'task.escalated', task: String(r.id), title: r.title, reason: 'overdue', level, due: r.due_date ? new Date(r.due_date as string).toISOString().slice(0, 10) : null });
      for (const userId of holders) {
        await sendNotification(ctx.data.tx as never, ctx.tenant.id, 'core.task', {
          to: { userId }, title: `Việc quá hạn: ${r.title}`, body: t.label, link: refLink(String(r.ref)), dedupeKey: `task:${r.id}:escalated:${userId}`,
        });
      }
      escalated++;
    }
    return { escalated, unresolved };
  },
});
