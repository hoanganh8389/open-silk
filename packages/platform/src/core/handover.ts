// @bizcity-layer P master-data
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — chuyển chủ như ghép đôi hai thiết bị (chủ 2026-12-01: "bên đối tượng kết nối đồng ý thì mới gắn";
//   "mã ghép 4 số digi cho nhanh"). Nối luật thuần decideGiverOffer / decideReceiverOffer / decidePairingAttempt (@bizcity/contracts, vector chung, mô hình
//   docs/models/bat-tay-chuyen-chu) vào CSDL (data_authority.offer, migration 0016) và kết nối giữa hai bản cài (sự kiện bizcity.authority.*, peer-delivery + sổ nhận).
//
//   Bên GIAO (bên mời):  offer (đóng băng + lời mời + mã 4 số) · reissue (mã mới) · withdraw (huỷ chuyển) · activate (chỉ khi bên kia đã xác nhận mã và công bố epoch)
//   Bên NHẬN:            consent (gõ mã ⇒ gửi proof) · decline (lý do)
//   Mã: sinh bằng crypto.randomInt, chỉ nằm ở offer.pin của bên giao (người có settings:write xem lại trong 10 phút). Qua kết nối chỉ có
//   proof = sha256(offerId|salt|mã); bên giao so bằng timingSafeEqual. Mã không vào history, sự kiện, sổ nhận, nhật ký.
//   Mọi bước: khoá dòng trục (FOR UPDATE) → hàm luật → ghi offer + một mục history → phát sự kiện, cùng MỘT giao dịch.
//   App gắn kết nối: thêm HANDOVER_EVENTS.toReceiver vào `on` của registerPeer (bên giao gửi) và registerPeerSource (bên nhận nhận), HANDOVER_EVENTS.toGiver ngược lại.
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { sql } from 'kysely';
import {
  decideGiverOffer, decideReceiverOffer, decideTransition, newGiverOffer, PAIRING_CODE_RE, type DataAuthority,
  type GiverEvent, type GiverOffer, type ReceiverEvent, type ReceiverOffer, type ToGiver, type ToReceiver,
} from '@bizcity/contracts';
import type { Db } from '../db/client.js';
import { Errors } from './errors.js';
import { emitEvent } from './events.js';
import { instanceOrUndefined } from './instance.js';
import { dataAuthority } from './master-data.js';
import { registerInboxHandler, type InboxHandlerContext, type InboxOutcome } from './sync-inbox.js';
import type { SyncEvent } from './sync-wire.js';

const T = (k: string) => `bizcity.authority.${k.replace('_', '-')}`;
/**
 * Loại sự kiện của bắt tay chuyển chủ — app đưa vào `on` của peer / peer source (lõi không tự mở kết nối).
 * @bizcity-role EVT
 */
export const HANDOVER_EVENTS = {
  /** bên giao ⇒ bên nhận */
  toReceiver: ['offered', 'reissued', 'wrong', 'code_dead', 'confirmed', 'withdrawn'].map(T),
  /** bên nhận ⇒ bên giao */
  toGiver: ['consent', 'declined', 'accepted'].map(T),
} as const;
const MODULE = 'bizcity.platform';
const SYSTEM = { kind: 'system' as const, id: 'bizcity.handover' };

/**
 * Stored giver-side handover offer: the contract `GiverOffer` plus role `'giver'`, proof salt, the 4-digit pairing PIN and timestamp.
 * @bizcity-role CTR EVT
 */
export type GiverRecord = GiverOffer & { role: 'giver'; salt: string; pin: string; at: string };
/**
 * Stored receiver-side handover offer: the contract `ReceiverOffer` plus role `'receiver'` and timestamp.
 * @bizcity-role CTR EVT
 */
export type ReceiverRecord = ReceiverOffer & { role: 'receiver'; at: string };
type OfferRecord = GiverRecord | ReceiverRecord;

/**
 * Khuôn màn đọc: không bao giờ có mã, không có salt.
 * @bizcity-role CTR EVT
 */
export type OfferView =
  | { role: 'giver'; id: string; seq: number; to: string; fromEpoch: number; status: GiverOffer['status']; attemptsLeft: number; expiresAt: string; peerEpoch: number | null; declineReason: string | null; at: string }
  | { role: 'receiver'; id: string; seq: number; from: string; fromEpoch: number; status: ReceiverOffer['status']; attemptsLeft: number | null; note: string | null; at: string };
/**
 * Convert a stored offer record into its safe read view (never includes PIN or salt); `null` for anything that is not a giver or receiver record.
 * @bizcity-role EVT
 */
export function offerView(o: unknown): OfferView | null {
  const r = o as OfferRecord | null | undefined;
  if (!r || typeof r !== 'object') return null;
  if (r.role === 'giver') return { role: 'giver', id: r.id, seq: r.seq, to: r.to, fromEpoch: r.fromEpoch, status: r.status, attemptsLeft: Math.max(0, 5 - r.code.attempts), expiresAt: new Date(r.code.expiresAt).toISOString(), peerEpoch: r.peerEpoch, declineReason: r.declineReason, at: r.at };
  if (r.role === 'receiver') return { role: 'receiver', id: r.id, seq: r.seq, from: r.from, fromEpoch: r.fromEpoch, status: r.status, attemptsLeft: r.attemptsLeft, note: r.note, at: r.at };
  return null;
}

// [2026-12-02 10:48 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 — "lời mời chưa tới bên kia": trạng thái giao thông điệp mới nhất CỦA MÌNH trong lời mời hiện hành,
//   đọc thẳng sổ giao (event_deliveries, consumer peer.<bên kia>) — không lưu thêm gì. Bên giao: offered / reissued / wrong / … tới `to`;
//   bên nhận: consent / declined tới `from`. Hàng đợi giữ thứ tự theo subject ⇒ thông điệp mới nhất đã giao thì mọi thông điệp trước đã giao.
//   no_route = không có việc giao tới bên kia (chưa khai registerPeer cho bản cài đó, hoặc kênh không nghe bizcity.authority.*) — lời mời KHÔNG BAO GIỜ tới.
/**
 * Delivery status of this side's latest handover message to the peer (`no_route`, `sending`, `retrying`, `delivered`, `failed`) with attempts and error.
 * @bizcity-role CTR EVT
 */
export type OfferDelivery = {
  kind: string; eventId: string; at: string;
  state: 'no_route' | 'sending' | 'retrying' | 'delivered' | 'failed';
  attempts: number; lastError: string | null; nextAt: string | null; deliveredAt: string | null;
};
const iso = (d: unknown) => (d == null ? null : new Date(d as string).toISOString());
/**
 * Read the outbox and delivery log for the latest handover message sent to the peer for this offer; `null` if there is no offer or no such message.
 * @bizcity-role EVT TRS
 */
export async function offerDelivery(tx: Db, tenantId: string, axis: string, offer: unknown): Promise<OfferDelivery | null> {
  const r = offer as OfferRecord | null | undefined;
  if (!r || typeof r !== 'object' || (r.role !== 'giver' && r.role !== 'receiver')) return null;
  const peer = r.role === 'giver' ? r.to : r.from;
  const types = r.role === 'giver' ? HANDOVER_EVENTS.toReceiver : HANDOVER_EVENTS.toGiver;
  const row = (await sql<{ id: string; type: string; occurred_at: Date; status: string | null; attempts: number | null; last_error: string | null; next_at: Date | null; done_at: Date | null }>`
    SELECT o.id::text, o.type, o.occurred_at, d.status, d.attempts, d.last_error, d.next_at, d.done_at
      FROM event_outbox o LEFT JOIN event_deliveries d ON d.event_id = o.id AND d.consumer = ${`peer.${peer}`}
     WHERE o.tenant_id = ${tenantId} AND o.subject = ${`authority:${axis}`} AND o.type IN (${sql.join([...types])}) AND o.data->>'offerId' = ${r.id}
     ORDER BY o.seq DESC LIMIT 1`.execute(tx)).rows[0];
  if (!row) return null;
  const state: OfferDelivery['state'] = row.status === 'done' ? 'delivered' : row.status === 'dead' ? 'failed'
    : row.status === 'pending' ? ((row.attempts ?? 0) > 0 ? 'retrying' : 'sending') : 'no_route';
  return {
    kind: row.type.slice('bizcity.authority.'.length), eventId: row.id, at: iso(row.occurred_at)!, state, attempts: row.attempts ?? 0,
    lastError: state === 'retrying' || state === 'failed' ? (row.last_error ?? '').slice(0, 200) || null : null,
    nextAt: state === 'retrying' || state === 'sending' ? iso(row.next_at) : null, deliveredAt: state === 'delivered' ? iso(row.done_at) : null,
  };
}

/**
 * Compute the pairing proof `sha256(offerId|salt|pin)` as hex, sent instead of the PIN between installations.
 * @bizcity-role GRD
 */
export const proofOf = (offerId: string, salt: string, pin: string) => createHash('sha256').update(`${offerId}|${salt}|${pin}`).digest('hex');
const newPin = () => String(randomInt(0, 10_000)).padStart(4, '0');
const newSalt = () => randomBytes(12).toString('base64url');
const nowIso = () => new Date().toISOString();

async function lockRow(tx: Db, tenantId: string, axis: string): Promise<{ authority: DataAuthority | undefined; offer: OfferRecord | null }> {
  const row = await tx.selectFrom('data_authority').select(['offer']).where('tenant_id', '=', tenantId).where('axis', '=', axis).forUpdate().executeTakeFirst();
  return { authority: await dataAuthority.get(tx, tenantId, axis), offer: (row?.offer ?? null) as OfferRecord | null };
}
async function save(tx: Db, tenantId: string, axis: string, offer: OfferRecord, entry: Record<string, unknown> | null) {
  await tx.updateTable('data_authority').set({
    offer: JSON.stringify(offer),
    ...(entry ? { history: sql`history || ${JSON.stringify([{ ...entry, at: nowIso() }])}::jsonb` as never } : {}),
  }).where('tenant_id', '=', tenantId).where('axis', '=', axis).execute();
}
const emit = (tx: Db, tenantId: string, axis: string, m: ToReceiver | (ToGiver & { proof?: string }), extra: Record<string, unknown> = {}) => {
  const { kind, ...data } = m;
  return emitEvent(tx, { tenantId, type: T(kind), subject: `authority:${axis}`, source: MODULE, actor: SYSTEM, data: { axis, ...data, ...extra } });
};
const conflict = (msg: string, reason: string, more: Record<string, unknown> = {}) => Errors.conflict(msg, { reason, ...more });

// ─────────────────────────── bên GIAO ───────────────────────────
/**
 * Data-authority ownership handover between installations: giver offer / pinOf / reissue / withdraw / activate and receiver consent / decline, each in one locked transaction.
 * @bizcity-role EVT DAT
 */
export const handover = {
  /** Đóng băng trục và mời `to` nhận chủ. Trả mã 4 số MỘT lần cho người bấm (còn xem lại được qua pinOf trong hạn). */
  async offer(tx: Db, tenantId: string, axis: string, x: { instance: string; to: string; actor: string; reason?: string }): Promise<{ authority: DataAuthority; offer: OfferView; pin: string }> {
    const { offer: prev } = await lockRow(tx, tenantId, axis);
    if (prev?.role === 'receiver' && ['offered', 'consent_sent'].includes(prev.status)) throw conflict(`Trục ${axis} đang có lời mời nhận chủ từ ${prev.from} — trả lời lời mời đó trước`, 'OFFER_PENDING');
    const a = await dataAuthority.freeze(tx, tenantId, axis, { instance: x.instance, to: x.to, actor: x.actor, ...(x.reason ? { reason: x.reason } : {}) });
    const seq = (prev?.seq ?? 0) + 1;
    const rec: GiverRecord = { role: 'giver', ...newGiverOffer({ id: randomUUID(), seq, to: x.to, fromEpoch: a.epoch, now: Date.now() }), salt: newSalt(), pin: newPin(), at: nowIso() };
    await save(tx, tenantId, axis, rec, null); // freeze đã ghi mục history
    await emit(tx, tenantId, axis, { kind: 'offered', offerId: rec.id, seq, axis, from: x.instance, fromEpoch: a.epoch, reason: x.reason ?? null, salt: rec.salt }, { to: x.to });
    return { authority: a, offer: offerView(rec)!, pin: rec.pin };
  },

  /** Mã hiện hành cho người có quyền ở bên giao (màn c3 hiện lại mã sau khi tải lại trang). */
  async pinOf(tx: Db, tenantId: string, axis: string): Promise<{ offer: OfferView; pin: string | null }> {
    const row = await tx.selectFrom('data_authority').select(['offer']).where('tenant_id', '=', tenantId).where('axis', '=', axis).executeTakeFirst();
    const o = (row?.offer ?? null) as OfferRecord | null;
    if (!o || o.role !== 'giver') throw Errors.notFound(`Trục ${axis} không có lời mời chuyển chủ`);
    const live = o.status === 'open' && Date.now() < o.code.expiresAt;
    return { offer: offerView(o)!, pin: live ? o.pin : null };
  },

  /** Cấp mã mới (mã hết hạn hoặc đã khoá sau năm lần sai). */
  async reissue(tx: Db, tenantId: string, axis: string, x: { actor: string }): Promise<{ offer: OfferView; pin: string }> {
    const { offer } = await lockRow(tx, tenantId, axis);
    if (offer?.role !== 'giver') throw conflict(`Trục ${axis} không có lời mời chuyển chủ`, 'NO_OFFER');
    const salt = newSalt();
    const d = decideGiverOffer(offer, { kind: 'reissue', now: Date.now(), salt });
    if (!d.ok) throw conflict(`Không cấp mã mới cho trục ${axis} được: ${d.reason}`, d.reason);
    const rec: GiverRecord = { ...offer, ...d.next, salt, pin: newPin() };
    await save(tx, tenantId, axis, rec, { op: 'reissue', actor: x.actor, offerId: rec.id });
    await emit(tx, tenantId, axis, d.reply!);
    return { offer: offerView(rec)!, pin: rec.pin };
  },

  /** Huỷ chuyển: trục về local, lời mời rút, báo bên nhận. */
  async withdraw(tx: Db, tenantId: string, axis: string, x: { instance: string; actor: string; reason?: string }): Promise<DataAuthority> {
    const { offer } = await lockRow(tx, tenantId, axis);
    const a = await dataAuthority.cancel(tx, tenantId, axis, { instance: x.instance, actor: x.actor, ...(x.reason ? { reason: x.reason } : {}) });
    if (offer?.role === 'giver') {
      const d = decideGiverOffer(offer, { kind: 'withdraw' });
      if (d.ok) { await save(tx, tenantId, axis, { ...offer, ...d.next }, null); await emit(tx, tenantId, axis, d.reply!); }
    }
    return a;
  },

  /** Kích hoạt: CHỈ khi bên nhận đã gõ đúng mã (bên giao xác nhận) và đã công bố epoch; epoch lấy từ bên nhận, không gõ tay (L-96). */
  async activate(tx: Db, tenantId: string, axis: string, x: { instance: string; actor: string; eventPrefix: string | null; ownerEpoch?: number;
    mapping: { entityType: string; pairs: readonly { localId: string; remoteId?: string; remoteCode?: string }[] } }): Promise<DataAuthority> {
    const { offer } = await lockRow(tx, tenantId, axis);
    if (offer?.role !== 'giver') throw conflict(`Trục ${axis} chưa có lời mời chuyển chủ — bên kia phải đồng ý trước khi gắn`, 'NO_OFFER');
    const d = decideGiverOffer(offer, { kind: 'activate' });
    if (!d.ok) throw conflict(d.reason === 'PEER_EPOCH_UNKNOWN' ? `Bên ${offer.to} đã đồng ý nhưng chưa báo nhận chủ xong — chờ rồi thử lại` : `Không kích hoạt trục ${axis} được: ${d.reason}`, d.reason);
    const epoch = offer.peerEpoch!;
    if (x.ownerEpoch !== undefined && x.ownerEpoch !== epoch) throw conflict(`Epoch gửi (${x.ownerEpoch}) khác epoch bên ${offer.to} đã công bố (${epoch})`, 'EPOCH_MISMATCH', { peerEpoch: epoch });
    const a = await dataAuthority.activate(tx, tenantId, axis, { instance: x.instance, to: offer.to, actor: x.actor, ownerEpoch: epoch, eventPrefix: x.eventPrefix, mapping: x.mapping });
    await save(tx, tenantId, axis, { ...offer, ...d.next }, null);
    return a;
  },

  // ─────────────────────────── bên NHẬN ───────────────────────────
  /** Người ở bên nhận gõ mã ⇒ gửi lời đồng ý kèm proof. Trục bên nhận KHÔNG đổi cho tới khi bên giao xác nhận mã đúng. */
  async consent(tx: Db, tenantId: string, axis: string, x: { instance: string; pin: string; actor: string }): Promise<OfferView> {
    if (!PAIRING_CODE_RE.test(x.pin)) throw Errors.validation('Mã ghép gồm đúng 4 chữ số', { field: 'code' });
    const { authority, offer } = await lockRow(tx, tenantId, axis);
    if (offer?.role !== 'receiver') throw conflict(`Trục ${axis} không có lời mời nhận chủ — bên kia phải mời trước`, 'NO_OFFER');
    // nhận chủ phải làm được (bên nhận đang là chủ local của trục ở đây, hoặc chưa có dòng) — báo ngay thay vì để bên giao chờ mãi
    const can = decideTransition(authority ?? { ownerInstance: x.instance, epoch: 1, state: 'local' }, { op: 'accept', instance: x.instance, fromEpoch: offer.fromEpoch });
    if (!can.ok) throw conflict(`Trục ${axis} ở bản cài này không nhận chủ được: ${can.reason}`, can.reason);
    const d = decideReceiverOffer(offer, { kind: 'consent' });
    if (!d.ok) throw conflict(`Chưa gửi được lời đồng ý: ${d.reason}`, d.reason);
    await save(tx, tenantId, axis, { ...offer, ...d.next }, { op: 'consent', actor: x.actor, offerId: offer.id, from: offer.from });
    await emit(tx, tenantId, axis, { kind: 'consent', offerId: offer.id, from: x.instance, proof: proofOf(offer.id, offer.salt, x.pin) });
    return offerView({ ...offer, ...d.next })!;
  },

  /** Từ chối nhận chủ (không cần mã). Bên giao thấy lý do và tự bấm Huỷ chuyển. */
  async decline(tx: Db, tenantId: string, axis: string, x: { instance: string; reason: string; actor: string }): Promise<OfferView> {
    const { offer } = await lockRow(tx, tenantId, axis);
    if (offer?.role !== 'receiver') throw conflict(`Trục ${axis} không có lời mời nhận chủ`, 'NO_OFFER');
    const d = decideReceiverOffer(offer, { kind: 'decline', reason: x.reason });
    if (!d.ok) throw conflict(`Không từ chối được: ${d.reason}`, d.reason);
    await save(tx, tenantId, axis, { ...offer, ...d.next }, { op: 'decline', actor: x.actor, offerId: offer.id, from: offer.from, reason: x.reason });
    await emit(tx, tenantId, axis, { kind: 'declined', offerId: offer.id, from: x.instance, reason: x.reason });
    return offerView({ ...offer, ...d.next })!;
  },
};

// ─────────────────────────── sổ nhận: thông điệp từ bản cài kia ───────────────────────────
const self = () => instanceOrUndefined() ?? '';
const done = (): InboxOutcome => ({ outcome: 'processed' });
const reject = (reason: string): InboxOutcome => ({ outcome: 'rejected', reason });
const dataOf = (e: SyncEvent) => (e.data ?? {}) as Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const AXIS_RE = /^[a-z][a-z0-9_]{0,39}$/;

/** Bên GIAO nhận consent / declined / accepted. Nguồn đã kiểm chữ ký (ctx.source) phải đúng bên được mời. */
async function onToGiver(ctx: InboxHandlerContext, e: SyncEvent): Promise<InboxOutcome> {
  const d0 = dataOf(e); const axis = str(d0.axis);
  if (!AXIS_RE.test(axis)) return reject('BAD_AXIS');
  const { offer } = await lockRow(ctx.tx, ctx.tenantId, axis);
  if (offer?.role !== 'giver') return reject('NO_OFFER');
  if (str(d0.from) !== ctx.source) return reject('SOURCE_MISMATCH'); // bản cài ghi trong gói phải là bản cài đã ký
  const kind = e.type.slice('bizcity.authority.'.length);
  let ev: GiverEvent;
  if (kind === 'consent') {
    const got = Buffer.from(str(d0.proof), 'hex'); const want = Buffer.from(proofOf(offer.id, offer.salt, offer.pin), 'hex');
    ev = { kind: 'consent', offerId: str(d0.offerId), from: ctx.source, matches: got.length === want.length && timingSafeEqual(got, want), now: Date.now() };
  } else if (kind === 'declined') ev = { kind: 'declined', offerId: str(d0.offerId), from: ctx.source, reason: str(d0.reason).slice(0, 500) };
  else if (kind === 'accepted') ev = { kind: 'accepted', offerId: str(d0.offerId), from: ctx.source, epoch: Number(d0.epoch) };
  else return reject('UNKNOWN_KIND');
  const d = decideGiverOffer(offer, ev);
  const next = d.next as GiverRecord | undefined; // hàm luật nhận nguyên bản ghi ⇒ next mang đủ trường (role, salt, pin, at)
  if (next && (kind === 'consent' || JSON.stringify(next) !== JSON.stringify(offer))) {
    const note = kind === 'consent' ? { op: d.ok ? 'consent_ok' : 'consent_wrong', from: ctx.source, offerId: offer.id, ...(d.ok ? {} : { reason: d.reason, attemptsLeft: d.attemptsLeft }) }
      : kind === 'declined' ? { op: 'peer_declined', from: ctx.source, offerId: offer.id, reason: (ev as { reason: string }).reason }
        : { op: 'peer_accepted', from: ctx.source, offerId: offer.id, epoch: (ev as { epoch: number }).epoch };
    await save(ctx.tx, ctx.tenantId, axis, { ...offer, ...next }, { ...note, actor: `peer:${ctx.source}` });
  }
  if (d.reply) await emit(ctx.tx, ctx.tenantId, axis, d.reply);
  return d.ok || d.next ? done() : reject(d.reason);
}

/** Bên NHẬN nhận offered / reissued / wrong / code_dead / confirmed / withdrawn. */
async function onToReceiver(ctx: InboxHandlerContext, e: SyncEvent): Promise<InboxOutcome> {
  const d0 = dataOf(e); const axis = str(d0.axis);
  if (!AXIS_RE.test(axis)) return reject('BAD_AXIS');
  const kind = e.type.slice('bizcity.authority.'.length).replace('-', '_') as ToReceiver['kind'];
  const me = self();
  const { offer } = await lockRow(ctx.tx, ctx.tenantId, axis);
  if (kind === 'offered') {
    if (str(d0.to) !== me) return done(); // lời mời cho bản cài khác (peer nhận chung loại sự kiện) ⇒ bỏ qua
    if (str(d0.from) !== ctx.source) return reject('SOURCE_MISMATCH');
    if (offer?.role === 'giver' && ['open', 'confirmed'].includes(offer.status)) return reject('OFFER_PENDING'); // đang mời bên khác chính trục này
    await dataAuthority.ensureLocal(ctx.tx, ctx.tenantId, axis, me);
  } else if (offer?.role !== 'receiver' || offer.from !== ctx.source) return done(); // thông điệp không thuộc lời mời đang giữ ⇒ bỏ qua
  const msg = { kind, offerId: str(d0.offerId), ...(kind === 'offered' ? { seq: Number(d0.seq), axis, from: ctx.source, fromEpoch: Number(d0.fromEpoch), reason: d0.reason == null ? null : str(d0.reason).slice(0, 500), salt: str(d0.salt) } : {}),
    ...(kind === 'reissued' ? { salt: str(d0.salt) } : {}), ...(kind === 'wrong' ? { attemptsLeft: Number(d0.attemptsLeft) } : {}), ...(kind === 'code_dead' ? { reason: str(d0.reason) } : {}) } as ReceiverEvent;
  const cur = offer?.role === 'receiver' ? offer : undefined;
  const d = decideReceiverOffer(cur, msg);
  if (!d.ok) return kind === 'offered' ? reject(d.reason) : done();
  let rec: ReceiverRecord = { ...(cur ?? {}), ...d.next, role: 'receiver', at: kind === 'offered' && cur?.id !== d.next.id ? nowIso() : cur?.at ?? nowIso() };
  const entry = kind === 'offered' && cur?.id !== d.next.id ? { op: 'offered', from: ctx.source, offerId: rec.id, fromEpoch: rec.fromEpoch, actor: `peer:${ctx.source}` }
    : kind === 'withdrawn' && cur?.status !== d.next.status ? { op: 'peer_withdrawn', from: ctx.source, offerId: rec.id, actor: `peer:${ctx.source}` } : null;
  if (kind === 'confirmed' && cur?.status === 'consent_sent' && d.next.status === 'accepted') {
    // bên giao đã xác nhận mã đúng ⇒ BÂY GIỜ mới nhận chủ (epoch vượt bên giao, L-96) và công bố epoch cho bên giao kích hoạt
    const a = await dataAuthority.acceptOwnership(ctx.tx, ctx.tenantId, axis, { instance: me, from: ctx.source, fromEpoch: rec.fromEpoch, actor: `peer:${ctx.source}` });
    await save(ctx.tx, ctx.tenantId, axis, rec, null); // acceptOwnership đã ghi mục history 'accept'
    await emit(ctx.tx, ctx.tenantId, axis, { kind: 'accepted', offerId: rec.id, from: me, epoch: a.epoch });
    return done();
  }
  if (JSON.stringify(cur) !== JSON.stringify(rec) || entry) await save(ctx.tx, ctx.tenantId, axis, rec, entry);
  return done();
}

// Đăng ký một lần lúc nạp (cùng đối tượng ⇒ nạp lại vô hại). Gói chỉ tới đây khi app đã đưa loại sự kiện vào `on` của peer source.
for (const type of HANDOVER_EVENTS.toGiver) registerInboxHandler({ type, module: MODULE, handle: onToGiver });
for (const type of HANDOVER_EVENTS.toReceiver) registerInboxHandler({ type, module: MODULE, handle: onToReceiver });
