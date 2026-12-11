// @bizcity-layer P module-sdk
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 06:36 PM Johnny Chu - Chu Hoàng Anh] S005-F7-3 — quy tắc thông báo khai báo (PHASE-005 · 75, TP-27): defineNotificationRule ⇒ một subscriber
// outbox cho MỖI kênh (thử lại / dead riêng từng kênh); sổ kênh ngoài (email / zalo / webhook); kênh chưa cấu hình ⇒ ghi skipped; khoá chống trùng cho
// lần gửi ra ngoài; tuỳ chọn nhận của người dùng; action chuông (core.notify.mine / read) + tuỳ chọn (core.notify.prefs / prefs-set).
/**
 * QUY TẮC THÔNG BÁO. Module khai báo, không viết mã gửi:
 *
 *   subscribers: [...defineNotificationRule({
 *     id: 'ban-hang.don-cho-duyet', module: 'ban-hang', on: 'ban-hang.don.submitted',
 *     to: { permission: 'payments:approve' }, title: (e) => `Đơn ${e.data.docNo} chờ duyệt`, link: (e) => `/app/ban-hang/don/${e.data.id}`,
 *     channels: ['in_app', 'email'],
 *   })]
 *
 * - in_app: một dòng `notifications` (chuông). Gửi theo quyền ⇒ một dòng theo quyền (ai có quyền thì thấy); gửi theo người ⇒ một dòng mỗi người.
 *   Chống trùng bằng dedupeKey `rule:<quy tắc>:<sự kiện>[:<người>]` — giao lại sự kiện không thêm. Chuông luôn bật (không tắt bằng tuỳ chọn).
 * - email / zalo / webhook: người nhận là NGƯỜI DÙNG đang hoạt động (quyền ⇒ giải ra người đang có quyền, tối đa MAX_RECIPIENTS).
 *   Mỗi (quy tắc, sự kiện, người, kênh) một dòng `notification_deliveries`: sent, hoặc skipped (kênh chưa cấu hình ở đơn vị / người tắt nhận).
 *   Lỗi gửi ⇒ ném lỗi ⇒ outbox thử lại cả lần giao của kênh đó; dòng đã ghi trong lần hỏng bị huỷ cùng giao dịch, nên bộ gửi PHẢI chống trùng
 *   theo `idempotencyKey` (gửi kèm nhà cung cấp / tiêu đề webhook) — đó là hợp đồng của bộ gửi.
 * - Nội dung là câu chữ + đường dẫn mở màn, không dữ liệu nhạy cảm (75 §4). Người nhận mở đường dẫn thì quyền đọc được kiểm lại.
 */
import { z } from 'zod';
import { sql, type Kysely } from 'kysely';
import type { Db } from '../db/client.js';
import { defineAction } from './actions.js';
import { effectivePermissionsWithTenantRoles, isKnownPermission, type Role } from './auth.js';
import { Errors } from './errors.js';
import { defineSubscriber, type EventEnvelope, type SubscriberDef } from './events.js';
import { audiencesOf, markNotificationsRead, myNotifications, sendNotification } from './notify.js';
import { extraAuthz } from './security/role-assignments.js';
import { egressPermit } from './egress.js';

/**
 * Supported notification channels: `in_app`, `email`, `zalo` and `webhook`.
 * @bizcity-role EVT CTR
 */
export const NOTIFY_CHANNELS = ['in_app', 'email', 'zalo', 'webhook'] as const;
/**
 * Notification channel name, one of `NOTIFY_CHANNELS`.
 * @bizcity-role CTR EVT
 */
export type NotifyChannel = (typeof NOTIFY_CHANNELS)[number];
/**
 * Notification channel delivered outside the app (`email`, `zalo` or `webhook`), i.e. any channel except `in_app`.
 * @bizcity-role CTR INT
 */
export type ExternalChannel = Exclude<NotifyChannel, 'in_app'>;
const EXTERNAL: readonly ExternalChannel[] = ['email', 'zalo', 'webhook'];
/**
 * Trần người nhận của một lần gửi theo quyền qua kênh ngoài (đơn vị lớn: dùng in_app theo quyền).
 * @bizcity-role GRD EVT
 */
export const MAX_RECIPIENTS = 200;
const ID_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const TYPE_RE = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+){2,}$/;
const any = (tx: unknown) => tx as Kysely<any>;

/**
 * Một tin gửi qua kênh ngoài tới một người.
 * @bizcity-role CTR INT
 */
export interface ChannelMessage {
  tenantId: string; userId: string; ruleId: string; eventId: string;
  title: string; body: string | null; link: string | null;
  /** `<quy tắc>:<sự kiện>:<người>:<kênh>` — bộ gửi chuyển cho nhà cung cấp để chống gửi trùng khi thử lại. */
  idempotencyKey: string;
}
/**
 * Bộ gửi của một kênh ngoài (app / add-on đăng ký; lõi không giữ khoá nhà cung cấp).
 * @bizcity-role CTR INT
 */
export interface ChannelSender {
  channel: ExternalChannel;
  /** Kênh đã cấu hình ở đơn vị này chưa (khoá, địa chỉ webhook…). false ⇒ ghi skipped, không thử lại. */
  configured(trx: Db, tenantId: string): Promise<boolean>;
  /** Gửi; tự tìm địa chỉ của người nhận (email, Zalo…). Ném lỗi ⇒ outbox thử lại. PHẢI chống trùng theo msg.idempotencyKey. */
  send(trx: Db, msg: ChannelMessage): Promise<void>;
}
const senders = new Map<ExternalChannel, ChannelSender>();
/**
 * Đăng ký bộ gửi một kênh. Đăng ký lại cùng đối tượng thì bỏ qua; đối tượng khác cho cùng kênh ⇒ lỗi (một kênh một bộ gửi).
 * @bizcity-role INT RNT
 */
export function registerNotificationChannel(s: ChannelSender): void {
  if (!EXTERNAL.includes(s.channel)) throw new Error(`Kênh "${s.channel}" không phải kênh ngoài (${EXTERNAL.join(', ')})`);
  const cur = senders.get(s.channel);
  if (cur && cur !== s) throw new Error(`Kênh ${s.channel} đã có bộ gửi`);
  senders.set(s.channel, s);
}
/**
 * Return the external notification channels that currently have a registered sender.
 * @bizcity-role INT
 */
export const notificationChannels = (): ExternalChannel[] => [...senders.keys()];
// [2026-12-05 03:06 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 — cổng thư giao dịch (core/mailer.ts) dùng lại bộ gửi kênh email đã đăng ký (Q-U-13)
/**
 * Bộ gửi đã đăng ký của một kênh ngoài (hoặc undefined).
 * @bizcity-role INT
 */
export const notificationChannelSender = (channel: ExternalChannel): ChannelSender | undefined => senders.get(channel);
/**
 * Remove all registered notification channel senders (tests only).
 * @bizcity-role TST
 */
export function resetNotificationChannelsForTest(): void { senders.clear(); }

type Text = string | ((e: EventEnvelope) => string);
type OptText = string | ((e: EventEnvelope) => string | null | undefined);
/**
 * Declarative notification rule: stable id, module, triggering event types, recipients (user, permission holders or function), title/body/link text, channels and optional filter.
 * @bizcity-role CTR EVT
 */
export interface NotificationRuleDef {
  /** `<module>.<quy-tắc>`, ổn định (là tiền tố id subscriber; đổi = mất lịch sử đã gửi). */
  id: string;
  module: string;
  on: string | string[];
  /** Người nhận: một người, mọi người có một quyền, hoặc hàm trả danh sách users.id từ sự kiện. */
  to: { userId: string } | { permission: string } | ((e: EventEnvelope) => string[]);
  title: Text;
  body?: OptText;
  /** Đường dẫn màn, bắt đầu bằng /. */
  link?: OptText;
  channels: NotifyChannel[];
  /** Lọc sự kiện: false ⇒ không gửi. */
  when?: (e: EventEnvelope) => boolean;
}

const text = (t: OptText | undefined, e: EventEnvelope): string | null => (t === undefined ? null : typeof t === 'function' ? t(e) ?? null : t);
const slug = (c: NotifyChannel) => c.replace('_', '-');

/** Người dùng đang hoạt động của đơn vị trong danh sách id. */
async function active(trx: Db, tenantId: string, ids: string[]): Promise<string[]> {
  const clean = [...new Set(ids.filter((x) => /^\d{1,18}$/.test(x)))];
  if (!clean.length) return [];
  const rows = await any(trx).selectFrom('users').select('id').where('tenant_id', '=', tenantId).where('is_active', '=', true).where('id', 'in', clean).orderBy('id').execute();
  return rows.map((r) => String(r.id));
}

/**
 * Người dùng đang hoạt động của đơn vị hiện có một quyền (vai trò chính ∪ vai trò bổ sung còn hiệu lực, như lúc đăng nhập).
 * @bizcity-role GRD DAT
 */
export async function holdersOf(trx: Db, tenantId: string, permission: string): Promise<string[]> {
  const rows = await any(trx).selectFrom('users').select(['id', 'role']).where('tenant_id', '=', tenantId).where('is_active', '=', true).orderBy('id').execute();
  const out: string[] = [];
  for (const r of rows) {
    const extra = await extraAuthz(String(r.id), trx);
    const perms = effectivePermissionsWithTenantRoles([...new Set<Role>([r.role as Role, ...extra.roles])], extra);
    if (perms.has(permission as never)) out.push(String(r.id));
    if (out.length >= MAX_RECIPIENTS) break;
  }
  return out;
}

/** Người tắt nhận kênh này cho quy tắc này (dòng của quy tắc thắng dòng '*'). */
async function optedOut(trx: Db, tenantId: string, userId: string, channel: ExternalChannel, ruleId: string): Promise<boolean> {
  const rows = await any(trx).selectFrom('notification_prefs').select(['rule_id', 'enabled'])
    .where('tenant_id', '=', tenantId).where('user_id', '=', userId).where('channel', '=', channel).where('rule_id', 'in', [ruleId, '*']).execute();
  const own = rows.find((r) => r.rule_id === ruleId) ?? rows.find((r) => r.rule_id === '*');
  return own ? !own.enabled : false;
}

/**
 * Biên dịch một quy tắc thành các subscriber (một mỗi kênh, id `<quy tắc>.<kênh>`). Kiểm khai báo ngay lúc nạp.
 * Trả mảng để rải vào `defineModule({ subscribers: [...] })`.
 * @bizcity-role EVT
 */
export function defineNotificationRule(rule: NotificationRuleDef): SubscriberDef[] {
  const bad: string[] = [];
  if (!ID_RE.test(rule.id)) bad.push(`id "${rule.id}" phải dạng <module>.<quy-tắc> (chữ thường, số, gạch nối)`);
  else if (!rule.id.startsWith(`${rule.module}.`)) bad.push(`id "${rule.id}" phải bắt đầu bằng module "${rule.module}."`);
  const on = Array.isArray(rule.on) ? rule.on : [rule.on];
  if (!on.length) bad.push('on trống');
  for (const t of on) if (!TYPE_RE.test(t)) bad.push(`loại sự kiện "${t}" sai khuôn <module>.<thực thể>.<việc>`);
  if (!rule.channels.length) bad.push('channels trống');
  if (new Set(rule.channels).size !== rule.channels.length) bad.push('channels lặp');
  for (const c of rule.channels) if (!(NOTIFY_CHANNELS as readonly string[]).includes(c)) bad.push(`kênh "${c}" không có (${NOTIFY_CHANNELS.join(', ')})`);
  if (typeof rule.to === 'object' && 'permission' in rule.to && !isKnownPermission(rule.to.permission)) bad.push(`quyền "${rule.to.permission}" chưa đăng ký`);
  if (typeof rule.title === 'string' && !rule.title.trim()) bad.push('title trống');
  if (bad.length) throw new Error(`defineNotificationRule ${rule.id}: ${bad.join('; ')}`);

  const render = (e: EventEnvelope) => {
    const title = (typeof rule.title === 'function' ? rule.title(e) : rule.title).trim().slice(0, 200);
    const link = text(rule.link, e);
    if (link && !link.startsWith('/')) throw new Error(`Quy tắc ${rule.id}: đường dẫn phải bắt đầu bằng /`);
    return { title, body: text(rule.body, e), link };
  };
  const users = async (trx: Db, e: EventEnvelope): Promise<string[]> => {
    if (typeof rule.to === 'function') return (await active(trx, e.tenantId, rule.to(e))).slice(0, MAX_RECIPIENTS);
    if ('userId' in rule.to) return active(trx, e.tenantId, [rule.to.userId]);
    return holdersOf(trx, e.tenantId, rule.to.permission);
  };

  return rule.channels.map((channel) => defineSubscriber({
    id: `${rule.id}.${slug(channel)}`, module: rule.module, on,
    async handle(ctx, e) {
      if (rule.when && !rule.when(e)) return;
      const msg = render(e);
      if (!msg.title) return;
      if (channel === 'in_app') {
        const base = { title: msg.title, ...(msg.body ? { body: msg.body } : {}), ...(msg.link ? { link: msg.link } : {}) };
        if (typeof rule.to === 'object' && 'permission' in rule.to) {
          await sendNotification(ctx.tx, ctx.tenantId, rule.module, { to: { permission: rule.to.permission }, ...base, dedupeKey: `rule:${rule.id}:${e.id}` });
          return;
        }
        for (const u of await users(ctx.tx, e)) await sendNotification(ctx.tx, ctx.tenantId, rule.module, { to: { userId: u }, ...base, dedupeKey: `rule:${rule.id}:${e.id}:${u}` });
        return;
      }
      // [2026-12-07 06:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-21 — staging trung hoà: không gửi ra kênh ngoài, không ghi dòng gửi (bảng chỉ nhận sent | skipped có lý do cũ);
      //   việc giao của outbox vẫn chốt xong ⇒ không thử lại, không gửi bù khi bật lại. Đếm ở egressStats().
      if (!egressPermit('notify', channel)) return;
      const sender = senders.get(channel);
      const ready = !!sender && await sender.configured(ctx.tx, ctx.tenantId);
      for (const userId of await users(ctx.tx, e)) {
        const idempotencyKey = `${rule.id}:${e.id}:${userId}:${channel}`;
        const done = await any(ctx.tx).selectFrom('notification_deliveries').select('id').where('tenant_id', '=', ctx.tenantId).where('idempotency_key', '=', idempotencyKey).executeTakeFirst();
        if (done) continue;
        let status: 'sent' | 'skipped' = 'sent';
        let reason: string | null = null;
        if (!ready) { status = 'skipped'; reason = 'channel_unconfigured'; }
        else if (await optedOut(ctx.tx, ctx.tenantId, userId, channel, rule.id)) { status = 'skipped'; reason = 'opted_out'; }
        else await sender!.send(ctx.tx, { tenantId: ctx.tenantId, userId, ruleId: rule.id, eventId: e.id, ...msg, idempotencyKey });
        await any(ctx.tx).insertInto('notification_deliveries')
          .values({ tenant_id: ctx.tenantId, rule_id: rule.id, event_id: e.id, user_id: userId, channel, status, reason, idempotency_key: idempotencyKey }).execute();
      }
    },
  }));
}

// ── Chuông + tuỳ chọn nhận (người gọi phải là người dùng) ─────────────────────────────────────────────────────────────
const userOf = (actor: string): string => {
  const m = /^user:(\d{1,18})$/.exec(actor);
  if (!m) throw Errors.forbidden('Chỉ người dùng mới có chuông thông báo');
  return m[1]!;
};
const Item = z.object({ id: z.string(), source: z.string(), title: z.string(), body: z.string().nullable(), link: z.string().nullable(), createdAt: z.string(), read: z.boolean() });

/**
 * `core.notify.mine` — chuông: 50 thông báo mới nhất của người gọi (gửi riêng + theo quyền đang có) và số chưa đọc.
 * @bizcity-role UIX EVT
 */
export const notifyMineAction = defineAction({
  id: 'core.notify.mine', title: 'Thông báo của tôi', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({}), output: z.object({ items: z.array(Item), unread: z.number().int() }), expose: { http: { method: 'GET', path: '/api/v1/notifications' }, mcp: true },
  async handler(ctx) {
    const userId = userOf(ctx.actor.id);
    const tx = ctx.data.tx as Db;
    return myNotifications(tx, ctx.tenant.id, userId, await audiencesOf(tx, ctx.tenant.id, ctx.can as never));
  },
});

/**
 * `core.notify.read` — đánh dấu đã đọc (chỉ thông báo người gọi thấy được).
 * @bizcity-role UIX
 */
export const notifyReadAction = defineAction({
  id: 'core.notify.read', title: 'Đánh dấu đã đọc', permission: 'documents:read', effect: 'write', idempotency: 'natural', sideEffects: ['settings'],
  input: z.object({ ids: z.array(z.string().regex(/^\d{1,18}$/)).min(1).max(100) }), output: z.object({ marked: z.number().int() }),
  expose: { http: { method: 'POST', path: '/api/v1/notifications/read' }, mcp: true },
  async handler(ctx, { ids }) {
    const userId = userOf(ctx.actor.id);
    const tx = ctx.data.tx as Db;
    return { marked: await markNotificationsRead(tx, ctx.tenant.id, userId, await audiencesOf(tx, ctx.tenant.id, ctx.can as never), ids) };
  },
});

const Pref = z.object({ channel: z.enum(['email', 'zalo', 'webhook']), rule: z.string(), enabled: z.boolean() });
/**
 * `core.notify.prefs` — tuỳ chọn nhận qua kênh ngoài của người gọi + các kênh đơn vị đang có bộ gửi.
 * @bizcity-role UIX
 */
export const notifyPrefsAction = defineAction({
  id: 'core.notify.prefs', title: 'Tuỳ chọn nhận thông báo', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({}), output: z.object({ channels: z.array(z.string()), prefs: z.array(Pref) }), expose: { http: { method: 'GET', path: '/api/v1/notifications/prefs' }, mcp: true },
  async handler(ctx) {
    const userId = userOf(ctx.actor.id);
    const rows = await any(ctx.data.tx).selectFrom('notification_prefs').select(['channel', 'rule_id', 'enabled'])
      .where('tenant_id', '=', ctx.tenant.id).where('user_id', '=', userId).orderBy('channel').orderBy('rule_id').execute();
    return { channels: notificationChannels().sort(), prefs: rows.map((r) => ({ channel: r.channel, rule: r.rule_id, enabled: r.enabled })) };
  },
});

/**
 * `core.notify.prefs-set` — bật / tắt nhận một kênh ngoài (mọi quy tắc, hoặc một quy tắc).
 * @bizcity-role UIX
 */
export const notifyPrefsSetAction = defineAction({
  id: 'core.notify.prefs-set', title: 'Đổi tuỳ chọn nhận thông báo', permission: 'documents:read', effect: 'write', idempotency: 'natural', sideEffects: ['settings'],
  input: z.object({ channel: z.enum(['email', 'zalo', 'webhook']), rule: z.string().regex(/^(\*|[a-z0-9-]+(\.[a-z0-9-]+)+)$/).default('*'), enabled: z.boolean() }),
  output: Pref, expose: { http: { method: 'POST', path: '/api/v1/notifications/prefs' }, mcp: true },
  async handler(ctx, { channel, rule, enabled }) {
    const userId = userOf(ctx.actor.id);
    await sql`INSERT INTO notification_prefs (tenant_id, user_id, channel, rule_id, enabled) VALUES (${ctx.tenant.id}, ${userId}, ${channel}, ${rule}, ${enabled})
      ON CONFLICT (tenant_id, user_id, channel, rule_id) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()`.execute(ctx.data.tx as Db);
    return { channel, rule, enabled };
  },
});
