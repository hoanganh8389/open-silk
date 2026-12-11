// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 07:50 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2 — bước 2 của chuyển chủ (mockup c3, chủ duyệt 2026-12-01) trên hợp đồng #174:
//   bên GIAO: mã ghép 4 số (core.authority.pairing / reissue), trạng thái lời mời, huỷ chuyển; bên NHẬN: gõ mã ⇒ core.authority.accept, hoặc từ chối kèm lý do
//   ⇒ core.authority.decline. "Như ghép đôi hai thiết bị": trục chỉ gắn khi bên nhận đồng ý bằng mã. Màn tự đọc lại khi đang chờ bên kia.
import { useEffect, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { Btn, PinDisplay, PinInput, PIN_LENGTH, Sheet, type UiError } from './ui-kit.js';
import { authorityError, deliveryView, giverView, receiverView, type AxisDef, type OfferDelivery, type GiverOffer, type ProposeMapping, type ReceiverOffer, type ScreenError, type Tone } from './authority-model.js';
import { MappingStep, RecordsDownload } from './authority-mapping.js';

const uiErr = (e: unknown): UiError => { const x = authorityError((e ?? {}) as ScreenError); return { message: x.message, ...(x.hint ? { hint: x.hint } : {}), code: x.code, ...(x.requestId ? { requestId: x.requestId } : {}) }; };
const ErrLine = ({ err }: { err: UiError | null }) => err ? <p className="bz-auth-cerr" role="alert"><b>{err.message}</b>{err.hint ? ` Cách sửa: ${err.hint}` : ''} <code>{[err.code, err.requestId].filter(Boolean).join(' · ')}</code></p> : null;
const Status = ({ tone, title, detail }: { tone: Tone; title: string; detail: string }) => <div className={`bz-auth-st bz-auth-st-${tone}`} role="status"><b>{title}</b>{detail && <span>{detail}</span>}</div>;

// [2026-12-02 11:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 — dòng "lời mời đã tới bên kia chưa" (+ nút tới Kết nối / Hộp thư khi app truyền)
/**
 * Props shared by handover sheets for showing message delivery status, with callbacks to open the Connections screen or a mailbox event.
 * @bizcity-role CTR UIX EVT
 */
export interface DeliveryLinks { delivery?: OfferDelivery | null; onOpenConnections?: () => void; onOpenMailbox?: (eventId: string) => void }
function DeliveryLine({ role, peer, delivery, onOpenConnections, onOpenMailbox }: DeliveryLinks & { role: 'giver' | 'receiver'; peer: string }) {
  const v = deliveryView(delivery, role, peer);
  if (!v || !delivery) return null;
  const btn = v.go === 'connect' && onOpenConnections ? <Btn size="sm" onClick={onOpenConnections}>Mở Kết nối</Btn>
    : v.go === 'mailbox' && onOpenMailbox ? <Btn size="sm" onClick={() => onOpenMailbox(delivery.eventId)}>Mở trong Hộp thư</Btn> : null;
  return <div className={`bz-auth-st bz-auth-st-${v.tone} bz-auth-dlv`} role="status" data-delivery={delivery.state}><b>{v.title}</b>{v.detail && <span>{v.detail}</span>}{btn}</div>;
}

/** Đọc lại trục mỗi `ms` khi đang chờ bên kia (tắt khi đóng sheet). */
function usePoll(on: boolean, fn: () => void, ms = 5000) {
  useEffect(() => { if (!on) return; const t = setInterval(fn, ms); return () => clearInterval(t); }, [on, fn, ms]);
}

/**
 * Giver-side ownership handover sheet: shows the pairing code, offer status and delivery line, and lets the user reissue the code, map records, activate or cancel the transfer.
 * @bizcity-role UIX EVT
 */
export function GiverHandover({ def, offer, call, onChanged, onCancel, onClose, initialCode, now, propose, delivery, onOpenConnections, onOpenMailbox }: DeliveryLinks & {
  def: AxisDef; offer: GiverOffer; call: Call; onChanged: () => void; onCancel: () => void; onClose: () => void;
  // [2026-12-01 08:14 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3 — hàm ghép mã của @bizcity/contracts (app truyền vào) */
  propose?: ProposeMapping;
  /** Mã vừa nhận từ freeze / reissue — khỏi gọi lại pairing. */
  initialCode?: string | null; now?: number;
}): ReactElement {
  const v = giverView(offer);
  const [code, setCode] = useState<string | null>(initialCode ?? null);
  const [expiresAt, setExpiresAt] = useState(offer.expiresAt);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<UiError | null>(null);
  useEffect(() => {
    if (!v.showCode || code) return;
    call('core.authority.pairing', { axis: def.axis }).then((r: { offer: GiverOffer; pairingToken: string | null }) => { setCode(r.pairingToken); setExpiresAt(r.offer.expiresAt); }, (e: unknown) => setErr(uiErr(e)));
  }, [v.showCode, code, def.axis, call]);
  usePoll(offer.status === 'open' || (offer.status === 'confirmed' && offer.peerEpoch == null), onChanged);
  const reissue = async () => {
    setBusy(true); setErr(null);
    try { const r = await call('core.authority.reissue', { axis: def.axis }) as { offer: GiverOffer; pairingToken: string }; setCode(r.pairingToken); setExpiresAt(r.offer.expiresAt); onChanged(); }
    catch (e) { setErr(uiErr(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet open title={`Chuyển chủ ${def.label} → ${offer.to}`} onClose={onClose}
      footer={<>{v.canCancel && <Btn onClick={onCancel}>Huỷ chuyển…</Btn>}<Btn onClick={onClose}>Đóng</Btn></>}>
      <div className="bz-auth-form" data-step={v.step ?? 'x'}>
        <ol className="bz-auth-steps" aria-label="Bốn bước">
          {['Đóng băng ở đây', 'Bên kia đồng ý · mã 4 số', 'Duyệt ánh xạ', 'Kích hoạt'].map((t, i) => (
            <li key={t} className={v.step != null && i + 1 < v.step ? 'bz-done' : v.step === i + 1 ? 'bz-cur' : undefined}>{i + 1}. {t}</li>))}
        </ol>
        <Status tone={v.tone} title={v.title} detail={v.detail} />
        <DeliveryLine role="giver" peer={offer.to} delivery={delivery} {...(onOpenConnections ? { onOpenConnections } : {})} {...(onOpenMailbox ? { onOpenMailbox } : {})} />
        {v.showCode && (code
          ? <PinDisplay code={code} expiresAt={expiresAt} {...(now != null ? { now } : {})} {...(v.canReissue ? { onRenew: () => void reissue(), renewBusy: busy } : {})} />
          : <p className="bz-hint">{err ? 'Không đọc được mã ghép.' : 'Đang đọc mã ghép…'}</p>)}
        {!v.showCode && v.canReissue && <Btn tone="primary" busy={busy} onClick={() => void reissue()}>Cấp mã mới</Btn>}
        {v.step === 3 && <MappingStep def={def} offer={offer} call={call} propose={propose} onDone={() => { onChanged(); onClose(); }} />}
        <ErrLine err={err} />
        <p className="bz-hint">Lời mời gửi lúc {offer.at.slice(0, 16).replace('T', ' ')} · từ epoch {offer.fromEpoch} · lần mời {offer.seq}.</p>
      </div>
    </Sheet>
  );
}

/**
 * Receiver-side ownership handover sheet: enter the 4-digit pairing code to accept or decline with a reason, polling while waiting for the giver.
 * @bizcity-role UIX EVT
 */
export function ReceiverHandover({ def, offer, call, onChanged, onClose, delivery, onOpenConnections, onOpenMailbox }: DeliveryLinks & {
  def: AxisDef; offer: ReceiverOffer; call: Call; onChanged: () => void; onClose: () => void;
}): ReactElement {
  const v = receiverView(offer);
  const [pin, setPin] = useState('');
  const [mode, setMode] = useState<'accept' | 'decline'>('accept');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<UiError | null>(null);
  usePoll(offer.status === 'consent_sent' || offer.status === 'accepted', onChanged);
  useEffect(() => { setPin(''); }, [offer.attemptsLeft]);
  const go = async (action: 'core.authority.accept' | 'core.authority.decline', input: Record<string, unknown>) => {
    setBusy(true); setErr(null);
    try { await call(action, { axis: def.axis, ...input }); setMode('accept'); setReason(''); onChanged(); }
    catch (e) { setErr(uiErr(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet open title={`Lời mời nhận chủ ${def.label}`} onClose={onClose} busy={busy}
      footer={mode === 'decline'
        ? <><Btn disabled={busy} onClick={() => { setMode('accept'); setErr(null); }}>Quay lại</Btn><Btn tone="danger" busy={busy} disabled={!reason.trim()} onClick={() => void go('core.authority.decline', { reason: reason.trim() })}>Từ chối</Btn></>
        : <>{v.canDecline && <Btn disabled={busy} onClick={() => { setMode('decline'); setErr(null); }}>Từ chối…</Btn>}
            {v.canAccept && <Btn tone="primary" busy={busy} disabled={pin.length !== PIN_LENGTH} onClick={() => void go('core.authority.accept', { pairingToken: pin })}>Nhận chủ</Btn>}
            <Btn disabled={busy} onClick={onClose}>Đóng</Btn></>}>
      <div className="bz-auth-form">
        <Status tone={v.tone} title={v.title} detail={v.detail} />
        {offer.status !== 'offered' && <DeliveryLine role="receiver" peer={offer.from} delivery={delivery} {...(onOpenConnections ? { onOpenConnections } : {})} {...(onOpenMailbox ? { onOpenMailbox } : {})} />}
        <dl className="bz-auth-dl"><dt>Từ</dt><dd className="bz-mono">{offer.from} · epoch {offer.fromEpoch}</dd><dt>Gửi lúc</dt><dd>{offer.at.slice(0, 16).replace('T', ' ')}</dd>
          <dt>Sau khi nhận</dt><dd>bạn là chủ {def.label}; sửa được sau khi bên giao kích hoạt</dd></dl>
        {(offer.status === 'consent_sent' || offer.status === 'accepted') && <RecordsDownload def={def} call={call} />}
        {mode === 'accept' && v.canAccept && <PinInput value={pin} onChange={setPin} error={v.codeError} idPrefix={`bz-pin-${def.axis}`} />}
        {mode === 'decline' && <label>Lý do từ chối <small>bắt buộc — bên giao đọc được, ≤ 500 ký tự</small>
          <textarea maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>}
        <ErrLine err={err} />
      </div>
    </Sheet>
  );
}
