// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-30 10:59 PM Johnny Chu - Chu Hoàng Anh] S007-T-11 — action chuyển chủ dữ liệu (lõi dataAuthority.freeze / cancel / activate đã merge #141):
//   core.authority.get       (đọc, documents:read)  chủ hiện tại + lịch sử chuyển của một trục — cho màn chuyển chủ và Bàn soi
//   core.authority.freeze    (ghi, settings:write)  đóng băng trục để chuyển sang bản cài khác
//   core.authority.cancel    (ghi, settings:write)  huỷ chuyển
//   core.authority.activate  (ghi, settings:write)  kích hoạt chủ mới với các cặp ánh xạ người duyệt đã chọn
// Chủ hiện tại = mã bản cài của lõi (selfInstance, S002-0). Ba action ghi KHÔNG mở cho MCP / trợ lý (ai: 'deny'): chuyển chủ là quyết định của người.
// Đề xuất ánh xạ là hàm thuần proposeMapping (@bizcity/contracts) — màn gọi với danh sách hai phía; action chỉ nhận các cặp ĐÃ duyệt.
// [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — chuyển chủ như ghép đôi hai thiết bị (core/handover.ts): freeze = MỜI (kèm mã 4 số),
//   accept = gõ mã ⇒ gửi lời đồng ý (không còn nhận chủ bằng from/fromEpoch gõ tay), activate chỉ khi bên kia đã xác nhận mã và công bố epoch; thêm decline, reissue, pairing.
//   Mã nằm trong trường `pairingToken` ⇒ redactSecrets che ở kết quả lưu cho idempotency và ở bằng chứng (đuôi "token").
import { z } from 'zod';
import { defineAction, type AnyActionDef } from '../core/actions.js';
import type { Db } from '../db/client.js';
import { Errors } from '../core/errors.js';
import { AXIS_RECORDS_MAX, axisRecords, getAxis, listAxes, type AxisDef } from '../core/axes.js';
import { handover, offerDelivery, offerView } from '../core/handover.js';
import { selfInstance } from '../core/instance.js';
import { dataAuthority } from '../core/master-data.js';

const Axis = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, 'trục dạng chữ thường, số, _ (vd item, partner, org_unit)');
const Instance = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,119}$/, 'mã bản cài dạng chữ thường, số, . _ -');
const Authority = z.object({ axis: z.string(), ownerInstance: z.string(), epoch: z.number().int(), state: z.enum(['local', 'transferring', 'replica']), since: z.string() });
const History = z.array(z.record(z.string(), z.unknown()));
const out = (a: { axis: string; ownerInstance: string; epoch: number; state: 'local' | 'transferring' | 'replica'; since: string }) => ({ axis: a.axis, ownerInstance: a.ownerInstance, epoch: a.epoch, state: a.state, since: a.since });
// [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — khuôn lời mời cho màn (không bao giờ có mã, không có salt)
const Offer = z.discriminatedUnion('role', [
  z.object({ role: z.literal('giver'), id: z.string(), seq: z.number().int(), to: z.string(), fromEpoch: z.number().int(),
    status: z.enum(['open', 'confirmed', 'declined', 'locked', 'withdrawn', 'activated']), attemptsLeft: z.number().int(), expiresAt: z.string(),
    peerEpoch: z.number().int().nullable(), declineReason: z.string().nullable(), at: z.string() }),
  z.object({ role: z.literal('receiver'), id: z.string(), seq: z.number().int(), from: z.string(), fromEpoch: z.number().int(),
    status: z.enum(['offered', 'consent_sent', 'declined', 'code_dead', 'accepted', 'withdrawn']), attemptsLeft: z.number().int().nullable(), note: z.string().nullable(), at: z.string() }),
]);
// [2026-12-02 10:48 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 — trạng thái giao thông điệp mới nhất của mình trong lời mời hiện hành ("lời mời chưa tới bên kia")
const Delivery = z.object({ kind: z.string(), eventId: z.string(), at: z.string(), state: z.enum(['no_route', 'sending', 'retrying', 'delivered', 'failed']),
  attempts: z.number().int(), lastError: z.string().nullable(), nextAt: z.string().nullable(), deliveredAt: z.string().nullable() });
const PairingToken = z.string().regex(/^\d{4}$/, 'mã ghép gồm đúng 4 chữ số');
// [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4a — thông tin trục đã khai (defineAxis) cho màn: tên gợi ý, module, entityType, tiền tố sự kiện, có đọc bản ghi không, số bản ghi
const AxisInfo = z.object({ axis: z.string(), label: z.string(), module: z.string(), entityType: z.string(), eventPrefix: z.string().nullable(), hasRecords: z.boolean(), count: z.number().int().nullable() });
const axisInfo = async (tx: Db, tenantId: string, d: AxisDef) => ({
  axis: d.axis, label: d.label, module: d.module, entityType: d.entityType, eventPrefix: d.eventPrefix, hasRecords: !!d.records, count: d.count ? await d.count(tx, tenantId) : null,
});
const offerOf = async (tx: Db, tenantId: string, axis: string) =>
  offerView(((await tx.selectFrom('data_authority').select('offer').where('tenant_id', '=', tenantId).where('axis', '=', axis).executeTakeFirst()) as { offer: unknown } | undefined)?.offer ?? null);

// [2026-12-01 05:21 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 1 — eventPrefix tuỳ chọn ⇒ pendingOutbox (c2, c5 báo trước OUTBOX_NOT_DRAINED); không gửi ⇒ null (lõi không biết tiền tố sự kiện của trục)
const EventPrefix = z.string().max(80).regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*\.$/, 'tiền tố sự kiện dạng <module>.<thực-thể>. (vd catalog.item.)');
const selfOrNull = () => { try { return selfInstance(); } catch { return null; } };
/**
 * Action `core.authority.get` (GET /api/v1/authority/:axis): read an axis's owner, axis definition, current offer and delivery state, history and pending outbox count.
 * @bizcity-role INT DAT
 */
export const authorityGetAction = defineAction({
  id: 'core.authority.get', title: 'Chủ dữ liệu của một trục', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ axis: Axis, eventPrefix: EventPrefix.optional() }),
  output: z.object({ self: z.string().nullable(), authority: Authority.nullable(), axisDef: AxisInfo.nullable(), offer: Offer.nullable(), delivery: Delivery.nullable(), history: History, pendingOutbox: z.number().int().nullable() }),
  expose: { http: { method: 'GET', path: '/api/v1/authority/:axis' }, mcp: true, ai: 'read' },
  async handler(ctx, { axis, eventPrefix }) {
    const tx = ctx.data.tx as Db;
    const a = await dataAuthority.get(tx, ctx.tenant.id, axis);
    const row = a ? ((await tx.selectFrom('data_authority').select(['history', 'offer']).where('tenant_id', '=', ctx.tenant.id).where('axis', '=', axis).executeTakeFirst()) as { history: unknown; offer: unknown } | undefined) : undefined;
    // [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4a — trục đã khai (defineAxis) ⇒ tiền tố sự kiện mặc định lấy từ khai báo, màn không phải khai lại
    const def = getAxis(axis);
    const prefix = eventPrefix ?? def?.eventPrefix ?? null;
    const pendingOutbox = prefix ? await dataAuthority.pendingOutbox(tx, ctx.tenant.id, prefix) : null;
    return { self: selfOrNull(), authority: a ? out(a) : null, axisDef: def ? await axisInfo(tx, ctx.tenant.id, def) : null, offer: offerView(row?.offer ?? null), delivery: await offerDelivery(tx, ctx.tenant.id, axis, row?.offer ?? null), history: (Array.isArray(row?.history) ? (row!.history as unknown[]).slice(-20) : []) as Record<string, unknown>[], pendingOutbox };
  },
});

// [2026-12-01 05:21 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 1 — màn Chủ dữ liệu c1: mọi trục của đơn vị (không kèm lịch sử — mở một trục thì gọi get)
// [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — kèm lời mời hiện hành (bên nhận thấy "được chuyển cho bạn" ngay ở danh sách)
/**
 * Action `core.authority.list` (GET /api/v1/authority): list the owner and current offer of every axis of the tenant plus all declared axes.
 * @bizcity-role INT DAT
 */
export const authorityListAction = defineAction({
  id: 'core.authority.list', title: 'Chủ dữ liệu của mọi trục', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({}),
  // [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4a — `axes`: mọi trục đã khai (defineAxis) kể cả trục chưa có dòng chủ dữ liệu — thay danh sách màn phải tự khai
  output: z.object({ self: z.string().nullable(), items: z.array(Authority.extend({ offer: Offer.nullable(), delivery: Delivery.nullable() })), axes: z.array(AxisInfo) }),
  expose: { http: { method: 'GET', path: '/api/v1/authority' }, mcp: true, ai: 'read' },
  async handler(ctx) {
    const tx = ctx.data.tx as Db;
    const rows = (await tx.selectFrom('data_authority').select(['axis', 'offer']).where('tenant_id', '=', ctx.tenant.id).execute()) as { axis: string; offer: unknown }[];
    // [2026-12-02 10:48 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 — kèm trạng thái giao lời mời (tuần tự: một giao dịch, một kết nối)
    const offers = new Map<string, { offer: ReturnType<typeof offerView>; delivery: Awaited<ReturnType<typeof offerDelivery>> }>();
    for (const r of rows) offers.set(r.axis, { offer: offerView(r.offer), delivery: await offerDelivery(tx, ctx.tenant.id, r.axis, r.offer) });
    const axes = await Promise.all(listAxes().map((d) => axisInfo(tx, ctx.tenant.id, d)));
    return { self: selfOrNull(), items: (await dataAuthority.list(tx, ctx.tenant.id)).map((a) => ({ ...out(a), offer: offers.get(a.axis)?.offer ?? null, delivery: offers.get(a.axis)?.delivery ?? null })), axes };
  },
});

// [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4a — bước 3 (duyệt ánh xạ, c4): bản ghi của trục ở bản cài này, theo trang ≤ 10 000. Bên NHẬN tải về tệp cho bên giao;
//   bên GIAO đọc của chính mình + nạp tệp bên kia ⇒ proposeMapping. Kèm axis + instance + thời điểm để màn từ chối tệp sai trục / sai bản cài / cũ hơn lời mời; kèm entityType cho activate.
/**
 * Action `core.authority.records`: read a page of an axis's local records (id, code, kind, name) to propose a mapping; conflict if the axis has no record reader.
 * @bizcity-role INT DAT
 */
export const authorityRecordsAction = defineAction({
  id: 'core.authority.records', title: 'Bản ghi của một trục (để đề xuất ánh xạ)', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ axis: Axis, cursor: z.string().max(500).optional(), limit: z.coerce.number().int().min(1).max(AXIS_RECORDS_MAX).optional() }),
  output: z.object({ axis: z.string(), instance: z.string().nullable(), at: z.string(), entityType: z.string(), items: z.array(z.object({ id: z.string(), code: z.string(), kind: z.string().nullable(), name: z.string() })), nextCursor: z.string().nullable() }),
  expose: { http: { method: 'GET', path: '/api/v1/authority/:axis/records' }, mcp: true, ai: 'read' },
  async handler(ctx, { axis, cursor, limit }) {
    const def = getAxis(axis);
    if (!def) throw Errors.notFound(`Trục ${axis} chưa được khai ở bản cài này (defineAxis)`);
    const page = await axisRecords(ctx.data.tx as Db, ctx.tenant.id, axis, { cursor: cursor ?? null, limit: limit ?? AXIS_RECORDS_MAX });
    if (!page) throw Errors.conflict(`Trục ${axis} không khai cách đọc bản ghi (records) — chưa đề xuất ánh xạ được`, { reason: 'AXIS_NO_RECORDS', axis });
    return { axis, instance: selfOrNull(), at: new Date().toISOString(), entityType: def.entityType, items: page.items, nextCursor: page.nextCursor };
  },
});

// [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — đóng băng = MỜI bản cài kia nhận chủ (sự kiện offered) + mã ghép 4 số hiện cho người bấm
/**
 * Action `core.authority.freeze`: offer ownership of an axis to another install, freezing it and returning the offer plus a 4-digit pairing code.
 * @bizcity-role INT EVT
 */
export const authorityFreezeAction = defineAction({
  id: 'core.authority.freeze', title: 'Mời bản cài khác nhận chủ trục', permission: 'settings:write', effect: 'write', idempotency: 'required', sideEffects: ['masterdata', 'external'],
  input: z.object({ axis: Axis, to: Instance, reason: z.string().max(500).optional() }),
  output: Authority.extend({ offer: Offer, pairingToken: PairingToken }),
  expose: { http: { method: 'POST', path: '/api/v1/authority/:axis/freeze' }, mcp: false, ai: 'deny' },
  async handler(ctx, { axis, to, reason }) {
    const r = await handover.offer(ctx.data.tx as Db, ctx.tenant.id, axis, { instance: selfInstance(), to, actor: ctx.actor.id, ...(reason ? { reason } : {}) });
    return { ...out(r.authority), offer: r.offer, pairingToken: r.pin };
  },
});

/**
 * Action `core.authority.cancel` (POST /api/v1/authority/:axis/cancel): withdraw a pending ownership handover offer for an axis.
 * @bizcity-role INT EVT
 */
export const authorityCancelAction = defineAction({
  id: 'core.authority.cancel', title: 'Huỷ chuyển chủ', permission: 'settings:write', effect: 'write', idempotency: 'required', sideEffects: ['masterdata', 'external'],
  input: z.object({ axis: Axis, reason: z.string().max(500).optional() }), output: Authority,
  expose: { http: { method: 'POST', path: '/api/v1/authority/:axis/cancel' }, mcp: false, ai: 'deny' },
  async handler(ctx, { axis, reason }) {
    return out(await handover.withdraw(ctx.data.tx as Db, ctx.tenant.id, axis, { instance: selfInstance(), actor: ctx.actor.id, ...(reason ? { reason } : {}) }));
  },
});

const Pair = z.object({ localId: z.string().min(1).max(64), remoteId: z.string().min(1).max(64).optional(), remoteCode: z.string().min(1).max(64).optional() })
  .refine((p) => p.remoteId || p.remoteCode, 'mỗi cặp cần remoteId hoặc remoteCode');
/**
 * Action `core.authority.activate`: hand an axis over to the accepted new owner, recording local-to-remote id mapping pairs; validates target, epoch, event prefix and entity type.
 * @bizcity-role INT EVT
 */
export const authorityActivateAction = defineAction({
  id: 'core.authority.activate', title: 'Kích hoạt chủ mới', permission: 'settings:write', effect: 'write', idempotency: 'required', sideEffects: ['masterdata'],
  input: z.object({
    axis: Axis,
    // [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — chủ mới + epoch lấy từ lời mời đã được bên kia đồng ý; `to` / `ownerEpoch` gửi kèm thì phải khớp
    to: Instance.optional(),
    ownerEpoch: z.number().int().positive().optional(),
    // [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4a — trục đã khai ⇒ eventPrefix / entityType lấy từ defineAxis (gửi kèm thì phải khớp); trục chưa khai ⇒ bắt buộc gửi
    eventPrefix: z.string().max(80).nullable().optional(),
    entityType: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, 'entityType dạng chữ thường, số, _ (khoá entity_links; L-102)').optional(),
    pairs: z.array(Pair).max(10_000),
  }),
  output: Authority.extend({ links: z.number().int() }),
  expose: { http: { method: 'POST', path: '/api/v1/authority/:axis/activate' }, mcp: false, ai: 'deny' },
  async handler(ctx, { axis, to, ownerEpoch, eventPrefix, entityType, pairs }) {
    const tx = ctx.data.tx as Db;
    const cur = await offerOf(tx, ctx.tenant.id, axis);
    if (to && cur?.role === 'giver' && cur.to !== to) {
      throw Errors.conflict(`Lời mời của trục ${axis} là cho ${cur.to}, không phải ${to}`, { reason: 'TARGET_MISMATCH' });
    }
    const def = getAxis(axis);
    if (def && eventPrefix !== undefined && eventPrefix !== def.eventPrefix) throw Errors.validation(`Trục ${axis} khai tiền tố sự kiện ${def.eventPrefix ?? 'null'}, không phải ${eventPrefix ?? 'null'}`, { field: 'eventPrefix' });
    if (def && entityType !== undefined && entityType !== def.entityType) throw Errors.validation(`Trục ${axis} khai entityType ${def.entityType}, không phải ${entityType}`, { field: 'entityType' });
    const prefix = eventPrefix !== undefined ? eventPrefix : def ? def.eventPrefix : undefined;
    const type = entityType ?? def?.entityType;
    if (prefix === undefined) throw Errors.validation(`Trục ${axis} chưa khai (defineAxis) — gửi eventPrefix (hoặc null nếu trục không phát sự kiện)`, { field: 'eventPrefix' });
    if (!type) throw Errors.validation(`Trục ${axis} chưa khai (defineAxis) — gửi entityType`, { field: 'entityType' });
    const a = await handover.activate(tx, ctx.tenant.id, axis, { instance: selfInstance(), actor: ctx.actor.id, eventPrefix: prefix, mapping: { entityType: type, pairs }, ...(ownerEpoch !== undefined ? { ownerEpoch } : {}) });
    return { ...out(a), links: pairs.length };
  },
});

// [2026-11-30 11:25 PM Johnny Chu - Chu Hoàng Anh] L-96 — phía chủ mới: nhận chủ trục từ bản cài đang giao; trả epoch mới để bên giao kích hoạt đúng epoch này
// [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — ĐỔI HÀNH VI (0.7.4 ⇒ tiếp): nhận chủ = gõ mã ghép của lời mời đang chờ ⇒ gửi lời đồng ý;
//   trục ở đây chỉ đổi (epoch vượt bên giao) khi bên giao xác nhận mã đúng. Không còn nhận chủ bằng from / fromEpoch gõ tay ("bên kia đồng ý thì mới gắn").
/**
 * Action `core.authority.accept`: consent to take ownership of an axis by entering the 4-digit pairing code of a pending offer; returns the updated offer.
 * @bizcity-role INT EVT
 */
export const authorityAcceptAction = defineAction({
  id: 'core.authority.accept', title: 'Đồng ý nhận chủ trục (gõ mã ghép)', permission: 'settings:write', effect: 'write', idempotency: 'required', sideEffects: ['masterdata', 'external'],
  input: z.object({ axis: Axis, pairingToken: PairingToken }), output: Offer,
  expose: { http: { method: 'POST', path: '/api/v1/authority/:axis/accept' }, mcp: false, ai: 'deny' },
  async handler(ctx, { axis, pairingToken }) {
    return handover.consent(ctx.data.tx as Db, ctx.tenant.id, axis, { instance: selfInstance(), pin: pairingToken, actor: ctx.actor.id });
  },
});

// [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — chủ 2026-12-01 "thêm action riêng": từ chối nhận chủ (không cần mã); bên giao thấy lý do, tự bấm Huỷ chuyển
/**
 * Action `core.authority.decline`: refuse an incoming ownership offer for an axis with a reason the giving install can see.
 * @bizcity-role INT EVT
 */
export const authorityDeclineAction = defineAction({
  id: 'core.authority.decline', title: 'Từ chối nhận chủ trục', permission: 'settings:write', effect: 'write', idempotency: 'required', sideEffects: ['external'],
  input: z.object({ axis: Axis, reason: z.string().trim().min(1, 'ghi lý do để bên kia biết').max(500) }), output: Offer,
  expose: { http: { method: 'POST', path: '/api/v1/authority/:axis/decline' }, mcp: false, ai: 'deny' },
  async handler(ctx, { axis, reason }) {
    return handover.decline(ctx.data.tx as Db, ctx.tenant.id, axis, { instance: selfInstance(), reason, actor: ctx.actor.id });
  },
});

// [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — cấp mã ghép mới (mã hết hạn 10 phút hoặc đã khoá sau năm lần sai)
/**
 * Action `core.authority.reissue` (POST /api/v1/authority/:axis/reissue): issue a new pairing code for a pending ownership offer.
 * @bizcity-role INT GRD
 */
export const authorityReissueAction = defineAction({
  id: 'core.authority.reissue', title: 'Cấp mã ghép mới', permission: 'settings:write', effect: 'write', idempotency: 'required', sideEffects: ['external'],
  input: z.object({ axis: Axis }), output: z.object({ offer: Offer, pairingToken: PairingToken }),
  expose: { http: { method: 'POST', path: '/api/v1/authority/:axis/reissue' }, mcp: false, ai: 'deny' },
  async handler(ctx, { axis }) {
    const r = await handover.reissue(ctx.data.tx as Db, ctx.tenant.id, axis, { actor: ctx.actor.id });
    return { offer: r.offer, pairingToken: r.pin };
  },
});

// [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — màn c3 hiện lại mã sau khi tải lại trang: CHỈ người có quyền chuyển chủ, không mở cho trợ lý; hết hạn / đã khoá ⇒ null
/**
 * Action `core.authority.pairing` (GET /api/v1/authority/:axis/pairing): show the current offer and its pairing code again, or `null` if expired or locked.
 * @bizcity-role INT GRD
 */
export const authorityPairingAction = defineAction({
  id: 'core.authority.pairing', title: 'Mã ghép của lời mời chuyển chủ', permission: 'settings:write', effect: 'read', idempotency: 'natural',
  input: z.object({ axis: Axis }), output: z.object({ offer: Offer, pairingToken: PairingToken.nullable() }),
  expose: { http: { method: 'GET', path: '/api/v1/authority/:axis/pairing' }, mcp: false, ai: 'deny' },
  async handler(ctx, { axis }) {
    const r = await handover.pinOf(ctx.data.tx as Db, ctx.tenant.id, axis);
    return { offer: r.offer, pairingToken: r.pin };
  },
});

// [2026-12-01 02:05 PM Johnny Chu - Chu Hoàng Anh] L-98 — bản chiếu thứ ba (không tham gia chuyển chủ) theo chủ mới; người quản trị đọc chủ + epoch ở bản cài chủ mới
//   (core.authority.get bên đó, hoặc meta.owner của feed) rồi xác nhận ở đây. Quyết định của người ⇒ không mở cho MCP / trợ lý.
/**
 * Action `core.authority.follow`: make this third-party replica follow an axis's new owner install and epoch after a handover it did not take part in.
 * @bizcity-role INT EVT
 */
export const authorityFollowAction = defineAction({
  id: 'core.authority.follow', title: 'Theo chủ mới của trục', permission: 'settings:write', effect: 'write', idempotency: 'required', sideEffects: ['masterdata'],
  input: z.object({ axis: Axis, to: Instance, ownerEpoch: z.number().int().positive(), reason: z.string().max(500).optional() }), output: Authority,
  expose: { http: { method: 'POST', path: '/api/v1/authority/:axis/follow' }, mcp: false, ai: 'deny' },
  async handler(ctx, { axis, to, ownerEpoch, reason }) {
    return out(await dataAuthority.follow(ctx.data.tx as Db, ctx.tenant.id, axis, { instance: selfInstance(), to, ownerEpoch, actor: ctx.actor.id, ...(reason ? { reason } : {}) }));
  },
});

// [2026-12-01 05:21 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 1 — nhóm action chuyển chủ để app gắn một lần: mountActions(app, AUTHORITY_ACTIONS) (lõi không tự mở đường)
/**
 * Data-authority (axis ownership handover) actions for apps to mount: get, list, records, freeze, cancel, activate, accept, decline, reissue, pairing and follow.
 * @bizcity-role INT EVT
 */
export const AUTHORITY_ACTIONS: readonly AnyActionDef[] = [
  authorityGetAction, authorityListAction, authorityFreezeAction, authorityCancelAction, authorityActivateAction, authorityAcceptAction,
  authorityDeclineAction, authorityReissueAction, authorityPairingAction, authorityFollowAction, authorityRecordsAction,
] as AnyActionDef[];
