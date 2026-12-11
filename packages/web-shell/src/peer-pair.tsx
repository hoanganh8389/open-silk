// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 10:01 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 / k2b — đối chiếu khoá kết nối bằng mã 4 số (chủ 2026-12-01: "mã 4 số chỉ cho phần nhập tay"):
//   khoá kết nối VẪN dán tay ở bước 3; mã 4 số tính từ bí mật khoá để hai người so qua điện thoại kiểu Bluetooth "so số".
//   Bên ĐỌC: core.sync.pair-code ⇒ mã + vân tay mỗi khoá (gửi đi / nhận về). Bên GÕ: core.sync.pair-check ⇒ khớp / không khớp (không trả mã).
//   Không lời mời, không hạn, không giới hạn lần — mã không đi qua kết nối.
import { useEffect, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { Btn, PinDisplay, PinInput, PIN_LENGTH, State, type UiError } from './ui-kit.js';
import { styleEl } from './style-el.js';

/**
 * Connection key shown during peer pairing: key id, direction (`gui` outgoing / `nhan` incoming), fingerprint and optional check code.
 * @bizcity-role CTR INT GRD
 */
export interface PairKeyView { keyId: string; direction: 'gui' | 'nhan'; fingerprint: string; checkCode?: string }
const DIR: Record<PairKeyView['direction'], string> = { gui: 'khoá gửi đi (bản cài này ký)', nhan: 'khoá nhận về (bên kia ký)' };
const toUi = (e: unknown): UiError => { const x = (e ?? {}) as { code?: string; message?: string; requestId?: string }; return { message: x.message ?? 'Không làm được', code: x.code ?? 'INTERNAL_ERROR', ...(x.requestId ? { requestId: x.requestId } : {}) }; };

/**
 * Câu kết quả đối chiếu (thuần — test được).
 * @bizcity-role UIX INT
 */
export function pairResultLine(r: { match: boolean; keyId: string | null; keys: PairKeyView[] }): { tone: 'ok' | 'bad'; title: string; detail: string } {
  if (r.match) { const k = r.keys.find((x) => x.keyId === r.keyId); return { tone: 'ok', title: `Khớp — khoá ${r.keyId} đã dán đúng`, detail: k ? `${DIR[k.direction]} · vân tay ${k.fingerprint}` : '' }; }
  if (r.keys.length === 0) return { tone: 'bad', title: 'Chưa có khoá nào để đối chiếu', detail: 'Dán khoá kết nối ở bước 3 trước, rồi đối chiếu.' };
  return { tone: 'bad', title: 'Không khớp', detail: 'Khoá dán ở đây khác khoá bên kia: dán lại khoá (bước 3) rồi đối chiếu lại. Hỏi lại số bên kia đọc nếu nghe chưa rõ.' };
}

/**
 * Bên đọc: mã đối chiếu của từng khoá — đọc cho người quản trị bên kia. `initial` có sẵn ⇒ khỏi gọi (render máy chủ / test).
 * @bizcity-role UIX INT
 */
export function PairCodeCard({ peer, peerLabel, call, initial }: { peer: string; peerLabel?: string; call: Call; initial?: PairKeyView[] }): ReactElement {
  const [keys, setKeys] = useState<PairKeyView[] | null>(initial ?? null);
  const [err, setErr] = useState<UiError | null>(null);
  const load = () => { setErr(null); call('core.sync.pair-code', { peer }).then((r: { keys: PairKeyView[] }) => setKeys(r.keys), (e: unknown) => setErr(toUi(e))); };
  useEffect(() => { if (!initial) load(); }, [peer]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <State kind={err.code === 'FORBIDDEN' ? 'denied' : 'error'} error={err} {...(err.code === 'FORBIDDEN' ? { desc: 'Cần quyền settings:write.' } : {})} action={<Btn onClick={load}>Thử lại</Btn>} />;
  if (!keys) return <State kind="loading" title="Đang đọc mã đối chiếu…" />;
  if (keys.length === 0) return <State kind="empty" title="Chưa có khoá kết nối" desc={`Dán khoá kết nối với ${peerLabel ?? peer} ở bước 3 trước.`} />;
  return <div className="bz-pair" data-peer={peer}>
    <p className="bz-hint">Đọc mã dưới đây cho người quản trị {peerLabel ?? peer}; họ gõ ở màn của họ. Mã tính từ khoá — không gửi đi đâu.</p>
    {keys.map((k) => <div key={k.keyId + k.direction} className="bz-pair-key">
      <PinDisplay code={k.checkCode ?? ''} label={`Mã đối chiếu · ${DIR[k.direction]} · ${k.keyId}`} />
      <small className="bz-hint">Vân tay {k.fingerprint}</small></div>)}
  </div>;
}

/**
 * Bên gõ: gõ mã vừa nghe ⇒ khớp / không khớp với khoá đã dán ở đây.
 * @bizcity-role UIX INT GRD
 */
export function PairCheckCard({ peer, peerLabel, call, initialResult }: {
  peer: string; peerLabel?: string; call: Call; initialResult?: { match: boolean; keyId: string | null; keys: PairKeyView[] };
}): ReactElement {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(initialResult ?? null);
  const [err, setErr] = useState<UiError | null>(null);
  const check = async (code: string) => {
    setBusy(true); setErr(null);
    try { setRes(await call('core.sync.pair-check', { peer, code })); } catch (e) { setErr(toUi(e)); } finally { setBusy(false); }
  };
  const line = res ? pairResultLine(res) : null;
  return <div className="bz-pair" data-peer={peer}>
    <PinInput value={pin} onChange={(v) => { setPin(v); setRes(null); }} onComplete={(v) => void check(v)} label={`Mã đối chiếu ${peerLabel ?? peer} đọc cho bạn`} idPrefix={`bz-pair-${peer}`} disabled={busy} />
    <Btn tone="primary" busy={busy} disabled={pin.length !== PIN_LENGTH} onClick={() => void check(pin)}>Đối chiếu</Btn>
    {line && <div className={`bz-pair-res bz-pair-${line.tone}`} role={line.tone === 'ok' ? 'status' : 'alert'}><b>{line.title}</b>{line.detail && <span>{line.detail}</span>}</div>}
    {err && <p className="bz-pair-res bz-pair-bad" role="alert"><b>{err.message}</b> <code>{[err.code, err.requestId].filter(Boolean).join(' · ')}</code></p>}
  </div>;
}

/**
 * CSS riêng (chỉ token, không dấu nháy).
 * @bizcity-role UIX
 */
export const PEER_PAIR_CSS = `
.bz-pair{display:grid;gap:var(--space-3);justify-items:start;font-family:var(--font-sans);color:var(--foreground)}
.bz-pair-key{display:grid;gap:var(--space-1)}
.bz-pair-res{display:grid;gap:2px;padding:var(--space-3) var(--space-4);border-radius:var(--radius-sm);border:1px solid var(--border);font-size:var(--fs-sm);margin:0}
.bz-pair-ok{border-color:var(--success);background:var(--success-soft)}.bz-pair-bad{border-color:var(--destructive);background:var(--destructive-soft)}
.bz-pair-res code{font-family:var(--font-mono);font-size:var(--fs-xs);color:var(--subtle-foreground)}
`;

/**
 * Chèn PEER_PAIR_CSS một lần (cạnh UiKitStyles).
 * @bizcity-role UIX
 */
export function PeerPairStyles(): ReactElement {
  return styleEl('peer-pair', PEER_PAIR_CSS);
}
