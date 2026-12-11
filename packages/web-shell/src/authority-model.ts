// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 05:29 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — logic thuần của màn Chủ dữ liệu (mockup c1…c8, chủ duyệt 2026-12-01; docs/ui/CHU-DU-LIEU.md):
//   loại dòng (chủ · đang chuyển · bản chiếu), nút được phép, lịch sử đọc được, câu lỗi cho từng lý do CONFLICT, xác nhận bằng MÃ TRỤC (tên chỉ gợi ý).
//   Không gọi mạng, không React — test được bằng node:test.

/**
 * Khuôn đầu ra `core.authority.get` (packages/platform/src/entity/authority.ts).
 * @bizcity-role CTR EVT
 */
export interface AuthorityView { axis: string; ownerInstance: string; epoch: number; state: 'local' | 'transferring' | 'replica'; since: string }
// [2026-12-01 05:51 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 1b — pendingOutbox (#164): số gói của trục chờ gửi; null khi app không đưa eventPrefix
/**
 * Output of `core.authority.get` for one axis: this instance id, current authority, history, pending outbox count, active offer and its delivery status.
 * @bizcity-role CTR EVT
 */
export interface AuthorityGet { self: string | null; authority: AuthorityView | null; history: Record<string, unknown>[]; pendingOutbox?: number | null; offer?: Offer | null; delivery?: OfferDelivery | null }

/**
 * Trục app khai cho màn: mã (xuyên suốt) + tên gợi ý; `eventPrefix` (vd `catalog.item.`) để lõi đếm gói chờ gửi.
 * @bizcity-role CTR UIX EVT
 */
// [2026-12-01 08:14 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3 — entityType (vd catalog.item) — activate ghi ánh xạ theo loại thực thể này
export interface AxisDef { axis: string; label: string; count?: number | null; eventPrefix?: string | null; entityType?: string; module?: string; hasRecords?: boolean }
// [2026-12-01 09:47 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3b — nối #189 (defineAxis + core.authority.records): trục lõi khai (core.authority.list → axes) — nguồn chính cho tên, entityType, tiền tố sự kiện, đếm */
/**
 * Axis as declared by the core (`core.authority.list`): axis code, label, module, entity type, event prefix, record support and count.
 * @bizcity-role CTR EVT
 */
export interface AxisInfo { axis: string; label: string; module: string; entityType: string; eventPrefix: string | null; hasRecords: boolean; count: number | null }

/**
 * Kind of an authority list row from this instance's view: `own`, `transferring`, `replica`, `other-owner` or `none`.
 * @bizcity-role CTR UIX
 */
export type RowKind = 'own' | 'transferring' | 'replica' | 'other-owner' | 'none';

/**
 * Loại dòng nhìn từ bản cài NÀY.
 *   local + chủ là mình ⇒ own · transferring ⇒ transferring · replica ⇒ replica
 *   local nhưng chủ là bản cài khác (bản ghi cũ chưa theo kịp) ⇒ other-owner · chưa có bản ghi ⇒ none
 * @bizcity-role UIX EVT
 */
export function rowKind(g: AuthorityGet | undefined): RowKind {
  const a = g?.authority;
  if (!a) return 'none';
  if (a.state === 'replica') return 'replica';
  if (a.state === 'transferring') return 'transferring';
  return g!.self && a.ownerInstance !== g!.self ? 'other-owner' : 'own';
}

/**
 * Vietnamese display labels for each `RowKind` in the authority list.
 * @bizcity-role UIX
 */
export const KIND_LABEL: Record<RowKind, string> = { own: 'Chủ', transferring: 'Đang chuyển', replica: 'Bản chiếu', 'other-owner': 'Chủ khác', none: 'Chưa khai' };

/**
 * Đích đang chuyển tới (bước freeze gần nhất trong lịch sử).
 * @bizcity-role EVT UIX
 */
export function transferTarget(history: Record<string, unknown>[]): string | null {
  for (let i = history.length - 1; i >= 0; i--) { const h = history[i]!; if (h.op === 'freeze') return typeof h.to === 'string' ? h.to : null; if (h.op === 'cancel' || h.op === 'activate') return null; }
  return null;
}

/**
 * Nút được phép trên một dòng. `canWrite` = người xem có settings:write (app biết từ phiên).
 * @bizcity-role UIX GRD
 */
export function rowActions(kind: RowKind, canWrite: boolean): { freeze: boolean; cancel: boolean; locked?: string } {
  if (kind === 'own') return canWrite ? { freeze: true, cancel: false } : { freeze: false, cancel: false, locked: 'Cần quyền settings:write. Nhờ chủ cửa hàng cấp ở Cài đặt › Vai & quyền.' };
  if (kind === 'transferring') return canWrite ? { freeze: false, cancel: true } : { freeze: false, cancel: false, locked: 'Cần quyền settings:write để huỷ chuyển.' };
  return { freeze: false, cancel: false };
}

// [2026-12-01 07:50 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2 — các bước bắt tay của #174 (reissue, consent…, peer_*) đọc được; test HTTP bắt được màn hiện nguyên mã 'reissue'
const OP: Record<string, string> = { freeze: 'Đóng băng', cancel: 'Huỷ chuyển', activate: 'Kích hoạt chủ mới', accept: 'Nhận chủ', follow: 'Theo chủ mới', decline: 'Từ chối nhận chủ', init: 'Bắt đầu làm chủ',
  reissue: 'Cấp mã ghép mới', offered: 'Nhận lời mời chuyển chủ', consent: 'Gửi lời đồng ý (mã ghép)', consent_ok: 'Bên nhận gõ đúng mã', consent_wrong: 'Bên nhận gõ sai mã',
  peer_accepted: 'Bên nhận đã nhận chủ', peer_declined: 'Bên nhận từ chối', peer_withdrawn: 'Bên giao rút lời mời' };
const STATE: Record<string, string> = { local: 'chủ', transferring: 'đang chuyển', replica: 'bản chiếu' };

/**
 * Lịch sử trục ⇒ dòng đọc được, mới nhất trước.
 * @bizcity-role UIX EVT
 */
export function historyLines(history: Record<string, unknown>[]): { title: string; detail: string; from?: string }[] {
  return [...history].reverse().map((h) => {
    const op = String(h.op ?? '');
    const target = typeof h.to === 'string' ? ` → ${h.to}` : typeof h.from === 'string' ? ` ← ${h.from}` : '';
    const at = typeof h.at === 'string' ? h.at.slice(0, 16).replace('T', ' ') : '';
    const bits = [at, typeof h.actor === 'string' ? h.actor : '', typeof h.reason === 'string' && op !== 'consent_wrong' ? `"${h.reason}"` : '', typeof h.epoch === 'number' && op === 'peer_accepted' ? `epoch ${h.epoch}` : '', typeof h.attemptsLeft === 'number' ? `còn ${h.attemptsLeft} lần` : ''].filter(Boolean);
    const f = h.from && typeof h.from === 'object' ? (h.from as { state?: string; epoch?: number }) : null;
    return { title: `${OP[op] ?? op}${target}`, detail: bits.join(' · '), ...(f ? { from: `từ: ${STATE[f.state ?? ''] ?? f.state} · epoch ${f.epoch}` } : {}) };
  });
}

/** Câu cho người dùng + cách sửa theo lý do CONFLICT (mockup c7). Lý do lạ ⇒ dùng câu của máy chủ. */
const REASON: Record<string, { message: string; hint: string }> = {
  AXIS_TRANSFERRING: { message: 'Danh mục đang chuyển chủ: tạm dừng sửa.', hint: 'Chờ kích hoạt chủ mới, hoặc nhờ quản trị huỷ chuyển.' },
  AXIS_READ_ONLY: { message: 'Danh mục do bản cài khác quản lý.', hint: 'Gửi đề xuất cho chủ, hoặc sửa ở bản cài chủ.' },
  NOT_LOCAL: { message: 'Bản cài này không đang là chủ của trục.', hint: 'Đọc lại màn — có thể vừa có người đóng băng hoặc chuyển.' },
  SAME_OWNER: { message: 'Bản cài nhận đã là chủ của trục.', hint: 'Chọn bản cài khác.' },
  NOT_OWNER: { message: 'Bản cài này không phải chủ của trục.', hint: 'Làm ở bản cài đang là chủ.' },
  REPLICA_FINAL: { message: 'Bản chiếu không chuyển chủ được.', hint: 'Làm ở bản cài đang là chủ.' },
  NOT_TRANSFERRING: { message: 'Trục không còn đang chuyển (có người vừa huỷ?).', hint: 'Đọc lại lịch sử trục.' },
  TARGET_MISMATCH: { message: 'Bản cài nhận khác bản cài đã chọn lúc đóng băng.', hint: 'Huỷ chuyển rồi đóng băng lại với đúng bản cài.' },
  EPOCH_NOT_AHEAD: { message: 'Epoch của bên nhận không mới hơn epoch ở đây.', hint: 'Nhờ bên nhận đồng ý lại; màn tự đọc epoch mới.' },
  OUTBOX_NOT_DRAINED: { message: 'Còn sự kiện của trục chưa giao xong.', hint: 'Mở Hộp thư kết nối, chờ gửi hết hoặc xử lý gói lỗi, rồi thử lại.' },
  NOT_REPLICA: { message: 'Chỉ bản chiếu mới theo chủ mới.', hint: 'Đọc lại màn.' },
  NO_AUTHORITY: { message: 'Trục chưa có chủ ở bản cài này.', hint: 'Khai trục trong ứng dụng trước.' },
};
/**
 * Loose error shape accepted by `authorityError`: code, message, request id and details with reason and remedy hint.
 * @bizcity-role CTR UIX
 */
export type ScreenError = { code?: string; message?: string; requestId?: string; details?: { reason?: string; remedy?: { hint?: string } } & Record<string, unknown> };
/**
 * Map an authority action error to a user-facing `{ message, hint, code, requestId }`, using known reason texts and joining code and reason.
 * @bizcity-role UIX TRS
 */
export function authorityError(e: ScreenError): { message: string; hint?: string; code: string; requestId?: string } {
  const reason = typeof e.details?.reason === 'string' ? e.details.reason : undefined;
  const known = reason ? REASON[reason] : undefined;
  const code = [e.code ?? 'INTERNAL_ERROR', reason].filter(Boolean).join(' · ');
  const hint = known?.hint ?? e.details?.remedy?.hint;
  return { message: known?.message ?? e.message ?? 'Không làm được', ...(hint ? { hint } : {}), code, ...(e.requestId ? { requestId: e.requestId } : {}) };
}

/**
 * Chủ chốt 2026-12-01: xác nhận bằng MÃ TRỤC (xuyên suốt) — đúng từng ký tự, bỏ khoảng trắng hai đầu.
 * @bizcity-role GRD UIX
 */
export const confirmMatches = (typed: string, axis: string) => typed.trim() === axis;

// [2026-12-01 05:51 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 1b — đề xuất "Theo chủ mới" (c6, L-98) từ dòng cách ly của core.sync.quarantine (#164).
/**
 * Quarantined sync package row from `core.sync.quarantine`: peer, remote id, version, rejection reason and the owner claimed on the page.
 * @bizcity-role CTR EVT TRS
 */
export interface QuarantineRow { id: string; peer: string; remoteId: string; version: number; reason: 'NOT_REPLICA' | 'NOT_OWNER' | 'STALE_EPOCH' | 'EPOCH_AHEAD'; pageOwner: { instance: string; epoch: number } | null; at: string }

/**
 * Bản chiếu nhận gói mang chủ KHÁC chủ nó đang tin ⇒ đề xuất theo chủ mới.
 * Chỉ dòng NOT_OWNER có pageOwner, chủ khác chủ hiện tại, epoch LỚN HƠN epoch đang tin (không thì lõi trả EPOCH_NOT_AHEAD).
 * Nhiều chủ trên trang ⇒ lấy epoch cao nhất. Không đề xuất ⇒ null (trang không mang meta.owner thì không đoán).
 * @bizcity-role EVT UIX
 */
export function followSuggestion(g: AuthorityGet | undefined, rows: QuarantineRow[] | undefined): { to: string; ownerEpoch: number; count: number; since: string } | null {
  const a = g?.authority;
  if (!a || a.state !== 'replica' || !rows?.length) return null;
  const ok = rows.filter((r) => r.reason === 'NOT_OWNER' && r.pageOwner && r.pageOwner.instance !== a.ownerInstance && r.pageOwner.epoch > a.epoch);
  if (!ok.length) return null;
  const best = ok.reduce((x, r) => (r.pageOwner!.epoch > x.pageOwner!.epoch ? r : x));
  const same = ok.filter((r) => r.pageOwner!.instance === best.pageOwner!.instance && r.pageOwner!.epoch === best.pageOwner!.epoch);
  return { to: best.pageOwner!.instance, ownerEpoch: best.pageOwner!.epoch, count: same.length, since: same.map((r) => r.at).sort()[0]! };
}

/**
 * Dòng màn = trục app khai (có tên) ∪ trục lõi biết (core.authority.list) — trục lõi biết mà app chưa khai vẫn hiện, tên = mã.
 * @bizcity-role UIX EVT
 */
export function mergeAxes(declared: AxisDef[], listed: { axis: string }[] | undefined, defined: AxisInfo[] = []): AxisDef[] {
  // [2026-12-01 09:47 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3b — nối #189 (defineAxis + core.authority.records): trục lõi khai (defineAxis) đứng trước; app khai chỉ đè tên / thêm trục lõi chưa biết */
  const out: AxisDef[] = defined.map((a) => ({ axis: a.axis, label: a.label, module: a.module, entityType: a.entityType, eventPrefix: a.eventPrefix, hasRecords: a.hasRecords, count: a.count }));
  for (const d of declared) { const i = out.findIndex((x) => x.axis === d.axis); if (i >= 0) out[i] = { ...out[i]!, ...d }; else out.push(d); }
  for (const it of listed ?? []) if (!out.some((d) => d.axis === it.axis)) out.push({ axis: it.axis, label: it.axis });
  return out;
}

// [2026-12-01 07:50 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2 — bắt tay chuyển chủ (#174): lời mời hai phía, câu cho người theo trạng thái, lý do lỗi mới.
/**
 * Ownership transfer offer seen from the giving instance: target, epochs, status (`open` to `activated`), attempts left and decline reason.
 * @bizcity-role CTR EVT
 */
export interface GiverOffer { role: 'giver'; id: string; seq: number; to: string; fromEpoch: number; status: 'open' | 'confirmed' | 'declined' | 'locked' | 'withdrawn' | 'activated'; attemptsLeft: number; expiresAt: string; peerEpoch: number | null; declineReason: string | null; at: string }
/**
 * Ownership transfer offer seen from the receiving instance: sender, epoch, status (`offered` to `accepted`) and attempts left.
 * @bizcity-role CTR EVT
 */
export interface ReceiverOffer { role: 'receiver'; id: string; seq: number; from: string; fromEpoch: number; status: 'offered' | 'consent_sent' | 'declined' | 'code_dead' | 'accepted' | 'withdrawn'; attemptsLeft: number | null; note: string | null; at: string }
/**
 * Ownership transfer offer, either the giver or the receiver view (`GiverOffer` or `ReceiverOffer`).
 * @bizcity-role CTR EVT
 */
export type Offer = GiverOffer | ReceiverOffer;
/**
 * Status tone used by authority views: `ok`, `warn`, `bad` or `mute`.
 * @bizcity-role CTR UIX
 */
export type Tone = 'ok' | 'warn' | 'bad' | 'mute';

/**
 * Bên giao: đang ở bước nào (2 chờ đồng ý · 3 duyệt ánh xạ · 4 kích hoạt) và câu cho người.
 * @bizcity-role UIX EVT
 */
export function giverView(o: GiverOffer): { step: 2 | 3 | 4 | null; tone: Tone; title: string; detail: string; showCode: boolean; canReissue: boolean; canCancel: boolean } {
  switch (o.status) {
    case 'open': return { step: 2, tone: 'warn', title: `Chờ ${o.to} đồng ý`, detail: o.attemptsLeft < 5 ? `Bên kia đã gõ sai mã — còn ${o.attemptsLeft} lần.` : 'Đọc mã ghép cho người quản trị bên kia; họ gõ mã để đồng ý.', showCode: true, canReissue: true, canCancel: true };
    case 'confirmed': return o.peerEpoch == null
      ? { step: 2, tone: 'warn', title: `${o.to} đã đồng ý — chờ bên kia báo nhận xong`, detail: 'Bên kia đang nhận chủ; màn tự đọc lại.', showCode: false, canReissue: false, canCancel: true }
      : { step: 3, tone: 'ok', title: `${o.to} đã nhận chủ · epoch ${o.peerEpoch}`, detail: 'Bước tiếp: duyệt ánh xạ rồi kích hoạt.', showCode: false, canReissue: false, canCancel: true };
    case 'declined': return { step: null, tone: 'bad', title: `${o.to} từ chối nhận chủ`, detail: o.declineReason ? `Lý do: "${o.declineReason}". Trục vẫn đóng băng tới khi bạn bấm Huỷ chuyển.` : 'Trục vẫn đóng băng tới khi bạn bấm Huỷ chuyển.', showCode: false, canReissue: false, canCancel: true };
    case 'locked': return { step: 2, tone: 'bad', title: 'Mã ghép đã khoá (sai 5 lần)', detail: 'Cấp mã mới rồi đọc lại cho bên kia.', showCode: false, canReissue: true, canCancel: true };
    case 'withdrawn': return { step: null, tone: 'mute', title: 'Đã rút lời mời', detail: 'Trục đã huỷ chuyển.', showCode: false, canReissue: false, canCancel: false };
    default: return { step: 4, tone: 'ok', title: `Đã kích hoạt — ${o.to} là chủ`, detail: 'Bản cài này giờ là bản chiếu của trục.', showCode: false, canReissue: false, canCancel: false };
  }
}

/**
 * Bên nhận: câu cho người + được làm gì.
 * @bizcity-role UIX EVT
 */
export function receiverView(o: ReceiverOffer): { tone: Tone; title: string; detail: string; canAccept: boolean; canDecline: boolean; codeError: string | null } {
  switch (o.status) {
    case 'offered': return { tone: 'warn', title: `${o.from} đang chuyển chủ trục cho bạn`, detail: 'Gõ mã ghép 4 số đang hiện ở màn bên giao để đồng ý, hoặc từ chối kèm lý do.', canAccept: true, canDecline: true, codeError: o.attemptsLeft != null && o.attemptsLeft < 5 ? `Sai mã — còn ${o.attemptsLeft} lần.` : null };
    case 'consent_sent': return { tone: 'warn', title: 'Đã gửi lời đồng ý — chờ bên giao xác nhận mã', detail: 'Màn tự đọc lại; trục chưa đổi cho tới khi bên giao xác nhận.', canAccept: false, canDecline: false, codeError: null };
    case 'code_dead': return { tone: 'bad', title: 'Mã ghép đã chết (hết hạn hoặc sai quá 5 lần)', detail: `Nhờ người quản trị ${o.from} cấp mã mới rồi gõ lại.`, canAccept: false, canDecline: true, codeError: null };
    case 'accepted': return { tone: 'ok', title: 'Bạn đã nhận chủ trục', detail: `Chờ ${o.from} kích hoạt; sau đó bạn sửa được trục này.`, canAccept: false, canDecline: false, codeError: null };
    case 'declined': return { tone: 'mute', title: 'Bạn đã từ chối lời mời', detail: o.note ?? '', canAccept: false, canDecline: false, codeError: null };
    default: return { tone: 'mute', title: `${o.from} đã rút lời mời`, detail: '', canAccept: false, canDecline: false, codeError: null };
  }
}

/**
 * Lời mời bên nhận còn cần người làm gì (để hiện băng ở danh sách).
 * @bizcity-role UIX EVT
 */
export const receiverNeedsAction = (o: Offer | null | undefined): o is ReceiverOffer => !!o && o.role === 'receiver' && (o.status === 'offered' || o.status === 'code_dead');

Object.assign(REASON, {
  PAIRING_CODE_WRONG: { message: 'Mã ghép không đúng.', hint: 'Đọc lại mã ở màn bên giao rồi gõ lại.' },
  PAIRING_CODE_EXPIRED: { message: 'Mã ghép đã hết hạn.', hint: 'Nhờ bên giao bấm Cấp mã mới.' },
  PAIRING_CODE_LOCKED: { message: 'Mã ghép đã khoá vì sai quá 5 lần.', hint: 'Nhờ bên giao bấm Cấp mã mới.' },
  PAIRING_CODE_DEAD: { message: 'Mã ghép đã chết.', hint: 'Nhờ bên giao bấm Cấp mã mới.' },
  WAITING_CONFIRMATION: { message: 'Đã gửi lời đồng ý, đang chờ bên giao xác nhận.', hint: 'Chờ một lát rồi đọc lại.' },
  OFFER_CLOSED: { message: 'Lời mời đã đóng (đã nhận, từ chối hoặc rút).', hint: 'Đọc lại màn.' },
  ALREADY_ACCEPTED: { message: 'Bạn đã nhận chủ trục này.', hint: 'Chờ bên giao kích hoạt.' },
  NO_OFFER: { message: 'Không có lời mời chuyển chủ nào cho trục này.', hint: 'Đọc lại màn; nhờ bên giao gửi lại lời mời.' },
  OFFER_PENDING: { message: 'Trục đang có lời mời chưa xong.', hint: 'Huỷ chuyển lời mời cũ trước.' },
  OFFER_MISMATCH: { message: 'Lời mời không khớp với trục / bản cài.', hint: 'Đọc lại màn; nhờ bên giao mời lại.' },
  NOT_TARGET: { message: 'Lời mời không gửi cho bản cài này.', hint: 'Kiểm tên bản cài bên giao đã chọn.' },
  EPOCH_MISMATCH: { message: 'Epoch của lời mời không khớp trục hiện tại.', hint: 'Nhờ bên giao huỷ rồi mời lại.' },
  NOT_CONFIRMED: { message: 'Bên nhận chưa đồng ý nhận chủ.', hint: 'Chờ bên kia gõ mã ghép.' },
  PEER_EPOCH_UNKNOWN: { message: 'Bên nhận đã đồng ý nhưng chưa báo nhận xong.', hint: 'Chờ một lát rồi đọc lại; kiểm kết nối hai bên.' },
});

// [2026-12-01 08:14 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3 — bước 3 duyệt ánh xạ (mockup c4): tệp danh sách bản ghi bên kia, bốn nhóm của proposeMapping,
//   người chọn chỗ trùng, cặp đã duyệt ⇒ core.authority.activate. proposeMapping do app truyền vào (web-shell không phụ thuộc @bizcity/contracts).
/**
 * One record in an axis records file: id, code, kind and name.
 * @bizcity-role CTR EVT
 */
export interface RecordItem { id: string; code: string; kind: string | null; name: string }
/**
 * Records list file of an axis exchanged between instances for mapping: axis, instance, timestamp, entity type and items.
 * @bizcity-role CTR EVT
 */
export interface RecordsFile { axis: string; instance: string | null; at: string; entityType?: string; items: RecordItem[] }
/**
 * Proposed record mapping between local and remote records: exact matches, ambiguous codes and records present on only one side.
 * @bizcity-role CTR EVT
 */
export interface MappingProposalLike { exact: { localId: string; remoteId: string; code: string; kind: string }[]; ambiguous: { code: string; kind: string; localIds: string[]; remoteIds: string[] }[]; localOnly: string[]; remoteOnly: string[] }
/**
 * Function type that proposes a `MappingProposalLike` from local and remote `{ id, code, kind }` record lists, supplied by the app.
 * @bizcity-role CTR EVT
 */
export type ProposeMapping = (local: readonly { id: string; code: string; kind?: string }[], remote: readonly { id: string; code: string; kind?: string }[]) => MappingProposalLike;

/**
 * Kiểm tệp bên kia trước khi ghép: đúng trục, đúng bản cài nhận, không cũ hơn lời mời, đúng khuôn.
 * @bizcity-role GRD EVT
 */
export function checkRecordsFile(raw: unknown, want: { axis: string; instance: string; notBefore?: string }): { ok: true; file: RecordsFile } | { ok: false; message: string; hint: string } {
  const f = raw as Partial<RecordsFile> | null;
  const bad = (message: string, hint: string) => ({ ok: false as const, message, hint });
  if (!f || typeof f !== 'object' || !Array.isArray(f.items) || typeof f.axis !== 'string' || typeof f.at !== 'string') return bad('Tệp không đúng khuôn danh sách bản ghi.', 'Tải lại tệp bằng nút "Tải danh sách cho bên giao" ở bản cài bên kia.');
  if (f.axis !== want.axis) return bad(`Tệp là của trục ${f.axis}, không phải ${want.axis}.`, 'Chọn đúng tệp của trục này.');
  if (f.instance !== want.instance) return bad(`Tệp từ bản cài ${f.instance}, không phải bản cài nhận ${want.instance}.`, 'Nhờ người quản trị bản cài nhận tải lại tệp.');
  if (want.notBefore && f.at < want.notBefore) return bad('Tệp cũ hơn lời mời hiện tại.', 'Nhờ bên kia tải lại danh sách mới.');
  for (const it of f.items) if (!it || typeof it.id !== 'string' || typeof it.code !== 'string') return bad('Tệp có dòng thiếu mã hoặc id.', 'Tải lại tệp từ bản cài bên kia.');
  return { ok: true, file: f as RecordsFile };
}

const kOf = (a: { code: string; kind: string }) => `${a.kind}\u0000${a.code}`;
/**
 * User's choice for one ambiguous code during record mapping: a chosen `{ localId, remoteId }` pair, or null to keep them unmapped.
 * @bizcity-role CTR UIX
 */
export type AmbiguousChoice = { localId: string; remoteId: string } | null;

/**
 * Cặp sẽ ghi khi kích hoạt + số đếm; sẵn sàng khi mọi chỗ trùng đã được người chọn (ghép một cặp hoặc "không ghép").
 * @bizcity-role EVT UIX
 */
export function mappingResult(p: MappingProposalLike, choices: Record<string, AmbiguousChoice | undefined>, skipped: ReadonlySet<string> = new Set()): {
  pairs: { localId: string; remoteId: string }[]; pending: number; keptApart: number; ready: boolean;
} {
  const pairs = p.exact.filter((x) => !skipped.has(x.localId)).map((x) => ({ localId: x.localId, remoteId: x.remoteId }));
  let pending = 0, keptApart = p.localOnly.length + (p.exact.length - pairs.length);
  for (const a of p.ambiguous) {
    const k = kOf(a);
    if (!(k in choices)) { pending++; continue; }
    const c = choices[k];
    if (c) { pairs.push(c); keptApart += a.localIds.length - 1; } else keptApart += a.localIds.length;
  }
  return { pairs, pending, keptApart, ready: pending === 0 };
}
/**
 * Alias of the internal key function that identifies an ambiguous mapping entry in the `choices` record passed to `mappingResult`.
 * @bizcity-role UIX ADP
 */
export const ambiguousKey = kOf;

// [2026-12-02 11:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 — lời mời đã tới bên kia chưa: `delivery` của core.authority.get / list (lane T, #214) — thông điệp mới nhất CỦA MÌNH trong lời mời hiện hành
/**
 * Delivery status of the latest handover message sent to the peer: state, attempts, last error and next or delivered time.
 * @bizcity-role CTR EVT
 */
export interface OfferDelivery { kind: string; eventId: string; at: string; state: 'no_route' | 'sending' | 'retrying' | 'delivered' | 'failed'; attempts: number; lastError: string | null; nextAt: string | null; deliveredAt: string | null }
const hhmm = (iso: string | null) => { if (!iso) return ''; const d = new Date(iso); if (Number.isNaN(d.getTime())) return iso; const p = (x: number) => String(x).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())}`; };
/**
 * Câu cho người: thông điệp (lời mời / đồng ý / từ chối) đã tới `peer` chưa, và làm gì nếu không. go: 'connect' ⇒ mở Kết nối · 'mailbox' ⇒ mở gói ở Hộp thư kết nối.
 * @bizcity-role UIX EVT
 */
export function deliveryView(d: OfferDelivery | null | undefined, role: 'giver' | 'receiver', peer: string): { tone: Tone; title: string; detail: string; go: 'connect' | 'mailbox' | null } | null {
  if (!d) return null;
  const what = role === 'giver' ? 'Lời mời' : d.kind === 'declined' ? 'Lời từ chối' : 'Lời đồng ý';
  switch (d.state) {
    case 'delivered': return { tone: 'ok', title: `${what} đã tới ${peer}`, detail: d.deliveredAt ? `lúc ${hhmm(d.deliveredAt)}` : '', go: null };
    case 'sending': return { tone: 'mute', title: `Đang gửi ${what.toLowerCase()} tới ${peer}…`, detail: d.nextAt ? `lượt gửi kế tiếp ${hhmm(d.nextAt)}` : '', go: null };
    case 'retrying': return { tone: 'warn', title: `${what} chưa tới ${peer} — đang thử lại`, detail: [`đã thử ${d.attempts} lần`, d.lastError ? `lỗi: ${d.lastError}` : '', d.nextAt ? `thử lại lúc ${hhmm(d.nextAt)}` : ''].filter(Boolean).join(' · '), go: null };
    case 'failed': return { tone: 'bad', title: `${what} không gửi được tới ${peer}`, detail: `hết lượt thử${d.lastError ? ` · lỗi: ${d.lastError}` : ''}. Mở gói ở Hộp thư kết nối để gửi lại.`, go: 'mailbox' };
    case 'no_route': return { tone: 'bad', title: `${what} sẽ không tới ${peer}`, detail: `Bản cài này chưa có kết nối gửi tới ${peer} (hoặc kết nối không mang sự kiện chuyển chủ). Nối ${peer} ở Kết nối rồi cấp mã mới.`, go: 'connect' };
    default: return null;
  }
}
