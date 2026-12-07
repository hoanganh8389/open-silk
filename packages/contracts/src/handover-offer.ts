// [2026-12-01 05:52 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2 — chuyển chủ như ghép đôi hai thiết bị (chủ 2026-12-01: "tư duy giống pair 2 thiết bị với nhau, bên đối tượng
//   kết nối đồng ý thì mới gắn"; "mã ghép 4 số digi cho nhanh. Áp dụng cho cả bước ghép cặp 2 ứng dụng") — docs/ui/CHU-DU-LIEU.md §3 mục 4–6.
//   Hàm THUẦN, vector chung vectors/handover-offer.vectors.json, mô hình docs/models/bat-tay-chuyen-chu.model.mjs gọi đúng các hàm này.
//
//   decidePairingAttempt  một lần thử mã ghép 4 chữ số (dùng chung cho chuyển chủ và ghép cặp hai ứng dụng). Người gọi tự so mã (băm, thời gian hằng) và chỉ
//                         đưa vào `matches` — mã không bao giờ đi vào hàm này, không vào nhật ký.
//   decideGiverOffer      bản cài GIAO (bên mời): lời đề nghị open → confirmed (mã đúng) → activated; hoặc declined / locked / withdrawn. Trả thông điệp gửi bên nhận.
//   decideReceiverOffer   bản cài NHẬN: offered → consent_sent (đã gửi lời đồng ý kèm mã) → accepted (bên mời xác nhận mã đúng); hoặc declined / code_dead / withdrawn.
//
//   Bất biến chính (mô hình kiểm): bên nhận chỉ nhận chủ (nâng epoch) sau khi bên mời xác nhận mã đúng; bên mời chỉ kích hoạt khi đã xác nhận VÀ đã biết epoch bên nhận
//   công bố; thông điệp cũ (lời đề nghị khác) bị bỏ qua; mã sai tối đa 5 lần.

/** Mã ghép: 4 chữ số, hạn 10 phút, sai 5 lần ⇒ mã bỏ (phải cấp mã mới). Với 10 000 mã, giới hạn lần thử + hạn + kênh đã ký là phần an toàn chính. */
export const PAIRING = { digits: 4, ttlMs: 10 * 60_000, maxAttempts: 5 } as const;
export const PAIRING_CODE_RE = /^\d{4}$/;

export interface PairingCodeState { /** hết hạn lúc (ms từ epoch) */ expiresAt: number; /** số lần đã sai */ attempts: number }
export type PairingReason = 'PAIRING_CODE_WRONG' | 'PAIRING_CODE_EXPIRED' | 'PAIRING_CODE_LOCKED';
export type PairingDecision = { ok: true } | { ok: false; reason: PairingReason; attemptsLeft: number; next: PairingCodeState };

export function decidePairingAttempt(s: PairingCodeState, x: { now: number; matches: boolean }): PairingDecision {
  if (s.attempts >= PAIRING.maxAttempts) return { ok: false, reason: 'PAIRING_CODE_LOCKED', attemptsLeft: 0, next: s };
  if (x.now >= s.expiresAt) return { ok: false, reason: 'PAIRING_CODE_EXPIRED', attemptsLeft: PAIRING.maxAttempts - s.attempts, next: s };
  if (x.matches) return { ok: true };
  const next = { ...s, attempts: s.attempts + 1 };
  const left = PAIRING.maxAttempts - next.attempts;
  return { ok: false, reason: left === 0 ? 'PAIRING_CODE_LOCKED' : 'PAIRING_CODE_WRONG', attemptsLeft: left, next };
}

/** Thông điệp bên giao gửi bên nhận (qua kết nối, sự kiện core.authority.*). Không bao giờ mang mã. */
export type ToReceiver =
  // [2026-12-01 05:52 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2 — seq tăng dần theo mỗi lần mời: mô hình bắt lời mời CŨ tới trễ ghi đè lời mời mới ở bên nhận
  // [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — salt công khai: bên nhận gửi proof = sha256(offerId|salt|mã), MÃ KHÔNG BAO GIỜ đi qua kết nối
  | { kind: 'offered'; offerId: string; seq: number; axis: string; from: string; fromEpoch: number; reason: string | null; salt: string }
  | { kind: 'reissued'; offerId: string; salt: string }
  | { kind: 'wrong'; offerId: string; attemptsLeft: number }
  | { kind: 'code_dead'; offerId: string; reason: 'PAIRING_CODE_LOCKED' | 'PAIRING_CODE_EXPIRED' }
  | { kind: 'confirmed'; offerId: string }
  | { kind: 'withdrawn'; offerId: string };
/** Thông điệp bên nhận gửi bên giao. `consent` là thông điệp DUY NHẤT mang mã (bên giao kiểm, rồi bỏ). */
export type ToGiver =
  | { kind: 'consent'; offerId: string; from: string }
  | { kind: 'declined'; offerId: string; from: string; reason: string }
  | { kind: 'accepted'; offerId: string; from: string; epoch: number };

export type GiverStatus = 'open' | 'confirmed' | 'declined' | 'locked' | 'withdrawn' | 'activated';
export interface GiverOffer {
  id: string; /** thứ tự lời mời của trục ở bên giao, tăng dần */ seq: number; to: string; fromEpoch: number; status: GiverStatus;
  code: PairingCodeState;
  /** epoch bên nhận công bố sau khi nhận chủ (accepted) — kích hoạt dùng đúng số này (L-96) */
  peerEpoch: number | null;
  declineReason: string | null;
}
export type GiverEvent =
  | { kind: 'consent'; offerId: string; from: string; matches: boolean; now: number }
  | { kind: 'declined'; offerId: string; from: string; reason: string }
  | { kind: 'accepted'; offerId: string; from: string; epoch: number }
  | { kind: 'reissue'; now: number; salt: string }
  | { kind: 'withdraw' }
  | { kind: 'activate' };
export type GiverReason = 'NO_OFFER' | 'OFFER_MISMATCH' | 'NOT_TARGET' | 'OFFER_CLOSED' | 'NOT_CONFIRMED' | 'PEER_EPOCH_UNKNOWN' | 'EPOCH_NOT_AHEAD' | PairingReason;
export type GiverDecision =
  | { ok: true; next: GiverOffer; reply: ToReceiver | null }
  /** `next` có mặt khi lần thử mã sai vẫn phải lưu (đếm lần sai / khoá mã); `reply` báo bên nhận */
  | { ok: false; reason: GiverReason; attemptsLeft?: number; next?: GiverOffer; reply: ToReceiver | null };

const closed = (s: GiverStatus) => s === 'declined' || s === 'withdrawn' || s === 'activated';

export function decideGiverOffer(o: GiverOffer | undefined, e: GiverEvent): GiverDecision {
  if (!o) return { ok: false, reason: 'NO_OFFER', reply: null };
  if ('offerId' in e && e.offerId !== o.id) return { ok: false, reason: 'OFFER_MISMATCH', reply: null }; // thông điệp của lời đề nghị cũ ⇒ bỏ qua
  if ('from' in e && e.from !== o.to) return { ok: false, reason: 'NOT_TARGET', reply: null };
  switch (e.kind) {
    case 'consent': {
      if (o.status === 'confirmed' || o.status === 'activated') return { ok: true, next: o, reply: { kind: 'confirmed', offerId: o.id } }; // giao lặp ⇒ trả lại xác nhận
      if (o.status === 'withdrawn') return { ok: false, reason: 'OFFER_CLOSED', reply: { kind: 'withdrawn', offerId: o.id } };
      if (o.status === 'declined') return { ok: false, reason: 'OFFER_CLOSED', reply: null };
      if (o.status === 'locked') return { ok: false, reason: 'PAIRING_CODE_LOCKED', attemptsLeft: 0, reply: { kind: 'code_dead', offerId: o.id, reason: 'PAIRING_CODE_LOCKED' } };
      const d = decidePairingAttempt(o.code, { now: e.now, matches: e.matches });
      if (d.ok) return { ok: true, next: { ...o, status: 'confirmed' }, reply: { kind: 'confirmed', offerId: o.id } };
      const next: GiverOffer = { ...o, code: d.next, status: d.reason === 'PAIRING_CODE_LOCKED' ? 'locked' : o.status };
      const reply: ToReceiver = d.reason === 'PAIRING_CODE_WRONG' ? { kind: 'wrong', offerId: o.id, attemptsLeft: d.attemptsLeft } : { kind: 'code_dead', offerId: o.id, reason: d.reason };
      return { ok: false, reason: d.reason, attemptsLeft: d.attemptsLeft, next, reply };
    }
    case 'declined':
      if (o.status === 'confirmed' || closed(o.status)) return { ok: false, reason: 'OFFER_CLOSED', reply: null };
      return { ok: true, next: { ...o, status: 'declined', declineReason: e.reason }, reply: null };
    case 'accepted':
      if (o.status !== 'confirmed' && o.status !== 'activated') return { ok: false, reason: 'NOT_CONFIRMED', reply: null }; // bên nhận không tự nhận chủ khi chưa xác nhận mã
      if (!Number.isInteger(e.epoch) || e.epoch <= o.fromEpoch) return { ok: false, reason: 'EPOCH_NOT_AHEAD', reply: null };
      if (o.peerEpoch !== null) return { ok: true, next: o, reply: null }; // giao lặp: giữ số đầu tiên
      return { ok: true, next: { ...o, peerEpoch: e.epoch }, reply: null };
    case 'reissue':
      if (o.status !== 'open' && o.status !== 'locked') return { ok: false, reason: 'OFFER_CLOSED', reply: null };
      return { ok: true, next: { ...o, status: 'open', code: { expiresAt: e.now + PAIRING.ttlMs, attempts: 0 } }, reply: { kind: 'reissued', offerId: o.id, salt: e.salt } };
    case 'withdraw':
      if (o.status === 'activated') return { ok: false, reason: 'OFFER_CLOSED', reply: null };
      return { ok: true, next: { ...o, status: 'withdrawn' }, reply: { kind: 'withdrawn', offerId: o.id } };
    case 'activate':
      if (o.status !== 'confirmed') return { ok: false, reason: o.status === 'activated' ? 'OFFER_CLOSED' : 'NOT_CONFIRMED', reply: null };
      if (o.peerEpoch === null) return { ok: false, reason: 'PEER_EPOCH_UNKNOWN', reply: null };
      return { ok: true, next: { ...o, status: 'activated' }, reply: null };
  }
}

/** Lời đề nghị mới ở bên giao lúc đóng băng (mã sinh và băm ở lõi — hàm thuần chỉ giữ hạn và số lần sai). */
export function newGiverOffer(x: { id: string; seq: number; to: string; fromEpoch: number; now: number }): GiverOffer {
  return { id: x.id, seq: x.seq, to: x.to, fromEpoch: x.fromEpoch, status: 'open', code: { expiresAt: x.now + PAIRING.ttlMs, attempts: 0 }, peerEpoch: null, declineReason: null };
}

export type ReceiverStatus = 'offered' | 'consent_sent' | 'declined' | 'code_dead' | 'accepted' | 'withdrawn';
export interface ReceiverOffer {
  id: string; seq: number; axis: string; from: string; fromEpoch: number; status: ReceiverStatus;
  /** salt hiện hành của mã (công khai, đổi khi bên mời cấp mã mới) */
  salt: string;
  /** số lần thử còn lại bên giao báo (null = chưa sai lần nào) */
  attemptsLeft: number | null;
  /** lý do bên giao ghi lúc mời, hoặc lý do mã chết */
  note: string | null;
}
export type ReceiverEvent =
  | ToReceiver
  | { kind: 'consent' }
  | { kind: 'decline'; reason: string };
export type ReceiverReason = 'NO_OFFER' | 'OFFER_MISMATCH' | 'WAITING_CONFIRMATION' | 'OFFER_CLOSED' | 'ALREADY_ACCEPTED' | 'PAIRING_CODE_DEAD';
type WithoutFrom<T> = T extends unknown ? Omit<T, 'from'> : never;
export type ReceiverDecision = { ok: true; next: ReceiverOffer; send: WithoutFrom<ToGiver> | null } | { ok: false; reason: ReceiverReason };

export function decideReceiverOffer(o: ReceiverOffer | undefined, e: ReceiverEvent): ReceiverDecision {
  if (e.kind === 'offered') {
    if (o && o.id === e.offerId) return { ok: true, next: o, send: null }; // giao lặp
    if (o && e.seq <= o.seq) return { ok: false, reason: 'OFFER_MISMATCH' }; // lời mời cũ tới trễ (sai thứ tự) ⇒ không ghi đè lời mời mới hơn
    return { ok: true, next: { id: e.offerId, seq: e.seq, axis: e.axis, from: e.from, fromEpoch: e.fromEpoch, status: 'offered', salt: e.salt, attemptsLeft: null, note: e.reason }, send: null };
  }
  if (!o) return { ok: false, reason: 'NO_OFFER' };
  if ('offerId' in e && e.offerId !== o.id) return { ok: false, reason: 'OFFER_MISMATCH' };
  const final = o.status === 'declined' || o.status === 'withdrawn' || o.status === 'accepted';
  switch (e.kind) {
    case 'consent':
      if (o.status === 'consent_sent') return { ok: false, reason: 'WAITING_CONFIRMATION' };
      if (o.status === 'code_dead') return { ok: false, reason: 'PAIRING_CODE_DEAD' };
      if (o.status === 'accepted') return { ok: false, reason: 'ALREADY_ACCEPTED' };
      if (final) return { ok: false, reason: 'OFFER_CLOSED' };
      return { ok: true, next: { ...o, status: 'consent_sent' }, send: { kind: 'consent', offerId: o.id } };
    case 'decline':
      if (o.status === 'accepted') return { ok: false, reason: 'ALREADY_ACCEPTED' };
      if (final) return { ok: false, reason: 'OFFER_CLOSED' };
      return { ok: true, next: { ...o, status: 'declined', note: e.reason }, send: { kind: 'declined', offerId: o.id, reason: e.reason } };
    case 'wrong':
      if (o.status !== 'consent_sent') return { ok: true, next: o, send: null };
      return { ok: true, next: { ...o, status: 'offered', attemptsLeft: e.attemptsLeft }, send: null };
    case 'code_dead':
      if (final) return { ok: true, next: o, send: null };
      return { ok: true, next: { ...o, status: 'code_dead', attemptsLeft: 0, note: e.reason }, send: null };
    case 'reissued':
      if (final) return { ok: true, next: o, send: null };
      return { ok: true, next: { ...o, status: 'offered', salt: e.salt, attemptsLeft: null }, send: null };
    case 'confirmed':
      // chỉ khi ĐANG chờ xác nhận; đã rút / đã từ chối ⇒ bỏ qua. Người gọi nâng epoch (acceptOwnership) rồi gửi accepted { epoch }.
      if (o.status === 'accepted') return { ok: true, next: o, send: null };
      if (o.status !== 'consent_sent') return { ok: true, next: o, send: null };
      return { ok: true, next: { ...o, status: 'accepted' }, send: null };
    case 'withdrawn':
      if (o.status === 'declined') return { ok: true, next: o, send: null };
      return { ok: true, next: { ...o, status: 'withdrawn' }, send: null };
  }
}
