// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 05:29 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — màn Kết nối › Chủ dữ liệu, lát 1 theo mockup c1 · c2 · c7 (chủ duyệt 2026-12-01):
//   danh sách trục (mỗi trục gọi core.authority.get RIÊNG — một trục lỗi không làm trắng trục khác), lịch sử trục, Đóng băng (sheet + xác nhận gõ MÃ TRỤC),
//   Huỷ chuyển, bốn trạng thái, nút khoá nói vì sao, lỗi CONFLICT ra câu + cách sửa. Bước 2–4 (bắt tay + mã ghép 4 số) và Theo chủ mới chờ action của lane T.
/**
 *   import { DataAuthorityScreen } from '@bizcity/web-shell/authority-screen';
 *   <UiKitStyles /><DataAuthorityScreen axes={[{ axis: 'item', label: 'Mặt hàng' }]} peers={[{ instance: 'kt-tiem-banh-a', label: 'Open Kế Toán' }]}
 *     canWrite={session.can('settings:write')} call={call} />
 *
 * `axes`: trục app khai (lõi chưa có action liệt kê mọi trục — thay bằng core.authority.list khi lane T thêm).
 * `peers`: ứng dụng đang nối (từ Liên kết ứng dụng) — chỉ các bản cài này được chọn làm bên nhận.
 */
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { Badge, Btn, Confirm, Locked, Sheet, State, UI_TEXT, type UiError } from './ui-kit.js';
import { KIND_LABEL, authorityError, followSuggestion, historyLines, mergeAxes, receiverNeedsAction, rowActions, rowKind, transferTarget, type AuthorityGet, type AxisDef, type AxisInfo, type GiverOffer, type ProposeMapping, type QuarantineRow, type RowKind, type ScreenError } from './authority-model.js';
import { GiverHandover, ReceiverHandover } from './authority-handover.js';
import { styleEl } from './style-el.js';

/**
 * Result of loading one authority axis: `{ data }` with the `AuthorityGet` payload or `{ error }` with a screen error.
 * @bizcity-role CTR EVT
 */
export type AxisResult = { data: AuthorityGet } | { error: ScreenError };
/**
 * Props of `DataAuthorityScreen`: declared `axes`, sync `peers`, `canWrite`, `call`, optional mapping proposer, navigation callbacks and preloaded results for server render / tests.
 * @bizcity-role CTR UIX EVT
 */
export interface DataAuthorityProps {
  axes: AxisDef[];
  peers: { instance: string; label: string }[];
  canWrite: boolean;
  call: Call;
  /** Kết quả đã có (render máy chủ / test); thiếu ⇒ màn tự gọi core.authority.list / get / core.sync.quarantine. */
  initial?: Record<string, AxisResult>;
  // [2026-12-01 05:51 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 1b — dòng cách ly đã có theo trục (render máy chủ / test). */
  initialQuarantine?: Record<string, QuarantineRow[]>;
  /** Trục lõi biết (core.authority.list) đã có. */
  initialListed?: { axis: string }[];
  // [2026-12-01 09:47 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3b — nối #189 (defineAxis + core.authority.records): trục lõi khai (core.authority.list → axes) đã có */
  initialDefined?: AxisInfo[];
  // [2026-12-01 08:14 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3 — proposeMapping của @bizcity/contracts — bước 3 duyệt ánh xạ (web-shell không tự phụ thuộc gói contracts) */
  proposeMapping?: ProposeMapping;
  // [2026-12-02 11:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 — lời mời không tới bên kia ⇒ nút tới màn Kết nối / mở gói ở Hộp thư kết nối (app gắn đường dẫn; thiếu ⇒ chỉ có câu) */
  onOpenConnections?: () => void;
  onOpenMailbox?: (eventId: string) => void;
  // [2026-12-02 10:48 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c8 — mở sẵn sheet Theo chủ mới cho một trục (render máy chủ / test / ảnh điện thoại); trục không có đề xuất ⇒ bỏ qua */
  initialFollow?: string;
}

const TONE: Record<RowKind, 'success' | 'warning' | 'info' | 'danger' | undefined> = { own: 'success', transferring: 'warning', replica: 'info', 'other-owner': 'danger', none: undefined };
const fmt = (iso: string) => iso.slice(0, 16).replace('T', ' ');
const uiErr = (e: unknown): UiError => { const x = authorityError((e ?? {}) as ScreenError); return { message: x.message, ...(x.hint ? { hint: x.hint } : {}), code: x.code, ...(x.requestId ? { requestId: x.requestId } : {}) }; };

/**
 * Screen listing data-authority axes (declared plus those known to the core) with their owner instance and quarantine rows, and flows to transfer or follow ownership.
 * @bizcity-role UIX EVT
 */
export function DataAuthorityScreen({ axes: declared, peers, canWrite, call, initial, initialQuarantine, initialListed, initialDefined, proposeMapping, onOpenConnections, onOpenMailbox, initialFollow }: DataAuthorityProps): ReactElement {
  // [2026-12-01 05:51 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 1b — dòng = trục app khai ∪ trục lõi biết (core.authority.list, #164); dòng cách ly để đề xuất Theo chủ mới (c6)
  const [listed, setListed] = useState<{ axis: string }[] | undefined>(initialListed);
  const [defined, setDefined] = useState<AxisInfo[]>(initialDefined ?? []);
  const axes = mergeAxes(declared, listed, defined);
  const [quar, setQuar] = useState<Record<string, QuarantineRow[]>>(initialQuarantine ?? {});
  const [follow, setFollow] = useState<{ def: AxisDef; to: string; ownerEpoch: number; from: string; fromEpoch: number; count: number } | null>(() => {
    // [2026-12-02 10:48 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c8 — cùng quy tắc openFollow, đọc từ initial / initialQuarantine
    const d = initialFollow ? axes.find((a) => a.axis === initialFollow) : undefined; const r = d ? initial?.[d.axis] : undefined;
    if (!d || !r || !('data' in r) || !r.data.authority) return null;
    const sg = followSuggestion(r.data, initialQuarantine?.[d.axis]); if (!sg) return null;
    return { def: d, to: sg.to, ownerEpoch: sg.ownerEpoch, from: r.data.authority.ownerInstance, fromEpoch: r.data.authority.epoch, count: sg.count };
  });
  const [res, setRes] = useState<Record<string, AxisResult>>(initial ?? {});
  const [pick, setPick] = useState<string>(axes[0]?.axis ?? '');
  const [freeze, setFreeze] = useState<AxisDef | null>(null);
  const [to, setTo] = useState(peers[0]?.instance ?? '');
  const [reason, setReason] = useState('');
  const [ask, setAsk] = useState<{ op: 'freeze' | 'cancel' | 'follow'; def: AxisDef } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<UiError | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // [2026-12-01 07:50 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2 — sheet bắt tay đang mở (bên giao / bên nhận) + mã vừa nhận từ freeze
  const [hand, setHand] = useState<{ axis: string; side: 'giver' | 'receiver' } | null>(null);
  const [freshCode, setFreshCode] = useState<Record<string, string>>({});

  const loadAxis = useCallback((d: AxisDef) => {
    call('core.authority.get', { axis: d.axis, ...(d.eventPrefix ? { eventPrefix: d.eventPrefix } : {}) }).then((data: AuthorityGet) => {
      setRes((r) => ({ ...r, [d.axis]: { data } }));
      // bản chiếu ⇒ đọc dòng cách ly (lỗi đọc = không đề xuất, không làm hỏng dòng)
      if (data.authority?.state === 'replica') call('core.sync.quarantine', { axis: d.axis }).then((q: { items: QuarantineRow[] }) => setQuar((x) => ({ ...x, [d.axis]: q.items })), () => undefined);
    }, (error: ScreenError) => setRes((r) => ({ ...r, [d.axis]: { error } })));
  }, [call]);
  const load = useCallback((only?: string) => {
    if (!only) call('core.authority.list', {}).then((l: { items: { axis: string }[]; axes?: AxisInfo[] }) => { setListed(l.items); if (l.axes) setDefined(l.axes); }, () => undefined);
    for (const d of axes) if (!only || d.axis === only) loadAxis(d);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [declared, listed, defined, call, loadAxis]);
  useEffect(() => { if (!initial) load(); }, [initial]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { for (const d of axes) if (!res[d.axis]) loadAxis(d); }, [listed, defined]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async () => {
    if (!ask) return;
    setBusy(true); setErr(null);
    try {
      if (ask.op === 'freeze') { const r = await call('core.authority.freeze', { axis: ask.def.axis, to, ...(reason.trim() ? { reason: reason.trim() } : {}) }) as { pairingToken?: string }; if (r?.pairingToken) setFreshCode((x) => ({ ...x, [ask.def.axis]: r.pairingToken! })); setHand({ axis: ask.def.axis, side: 'giver' }); }
      else if (ask.op === 'follow' && follow) await call('core.authority.follow', { axis: ask.def.axis, to: follow.to, ownerEpoch: follow.ownerEpoch, ...(reason.trim() ? { reason: reason.trim() } : {}) });
      else await call('core.authority.cancel', { axis: ask.def.axis });
      if (ask.op === 'cancel') setHand(null);
      setDone(ask.op === 'freeze' ? `Đã đóng băng ${ask.def.label}. Đọc mã ghép cho người quản trị ${to}.` : ask.op === 'follow' ? `${ask.def.label} đã theo ${follow?.to}. Lần kéo kế tiếp tự áp các thay đổi đã cách ly.` : `Đã huỷ chuyển ${ask.def.label}.`);
      setAsk(null); setFreeze(null); setFollow(null); setReason('');
      setQuar((x) => { const y = { ...x }; delete y[ask.def.axis]; return y; });
      loadAxis(ask.def);
    } catch (e) { setErr(uiErr(e)); } finally { setBusy(false); }
  };

  const shown = axes.map((d) => ({ d, r: res[d.axis] }));
  const allErr = shown.length > 0 && shown.every((x) => x.r && 'error' in x.r);
  const firstErr = allErr ? (shown[0]!.r as { error: ScreenError }).error : null;
  const sel = res[pick];
  const selData = sel && 'data' in sel ? sel.data : undefined;
  const peerLabel = (i: string) => peers.find((p) => p.instance === i)?.label;
  const suggest = (d: AxisDef) => { const r = res[d.axis]; return r && 'data' in r ? followSuggestion(r.data, quar[d.axis]) : null; };
  const openFollow = (d: AxisDef) => { const r = res[d.axis]; const sg = suggest(d); if (!sg || !r || !('data' in r) || !r.data.authority) return; setErr(null); setFollow({ def: d, to: sg.to, ownerEpoch: sg.ownerEpoch, from: r.data.authority.ownerInstance, fromEpoch: r.data.authority.epoch, count: sg.count }); };
  const banners = axes.map((d) => ({ d, sg: suggest(d) })).filter((x) => x.sg);
  const offerOf = (axis: string) => { const r = res[axis]; return r && 'data' in r ? r.data.offer ?? null : null; };
  const invites = axes.map((d) => ({ d, o: offerOf(d.axis) })).filter((x) => receiverNeedsAction(x.o));
  const handDef = hand ? axes.find((d) => d.axis === hand.axis) : undefined;
  const handOffer = hand ? offerOf(hand.axis) : null;
  // [2026-12-02 11:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 — trạng thái giao lời mời của trục đang mở + nút tới Kết nối / Hộp thư
  const deliveryOf = (axis: string) => { const r = res[axis]; return r && 'data' in r ? r.data.delivery ?? null : null; };
  const links = { delivery: hand ? deliveryOf(hand.axis) : null, ...(onOpenConnections ? { onOpenConnections } : {}), ...(onOpenMailbox ? { onOpenMailbox } : {}) };
  const stuck = (axis: string) => { const x = deliveryOf(axis)?.state; return x === 'no_route' || x === 'failed'; };

  let body: ReactElement;
  if (axes.length === 0) body = <State kind="empty" title="Chưa có trục danh mục nào" desc="Ứng dụng này chưa khai trục dùng chung với ứng dụng khác. Chủ dữ liệu xuất hiện khi bạn nối một ứng dụng." />;
  else if (firstErr && (firstErr.code === 'FORBIDDEN' || firstErr.code === 'UNAUTHORIZED')) body = <State kind="denied" title="Bạn chưa có quyền xem chủ dữ liệu" desc="Cần quyền documents:read. Nhờ chủ cửa hàng cấp ở Cài đặt › Vai & quyền." />;
  else if (firstErr) body = <State kind="error" title="Không đọc được chủ dữ liệu" error={uiErr(firstErr)} action={<Btn onClick={() => load()}>Thử lại</Btn>} />;
  else if (shown.every((x) => !x.r)) body = <State kind="loading" title="Đang tải chủ dữ liệu…" />;
  else body = (
    <div className="bz-auth-grid">
      <div className="bz-card bz-auth-list">
        <table className="bz-auth-table">
          <thead><tr><th>Trục danh mục</th><th>Bản cài này là</th><th>Chủ hiện tại</th><th>Epoch</th><th>Từ lúc</th><th></th></tr></thead>
          <tbody>{shown.map(({ d, r }) => {
            if (!r) return <tr key={d.axis} data-axis={d.axis}><td><b>{d.label}</b><small>{d.axis}</small></td><td colSpan={5}><span className="bz-hint">Đang tải…</span></td></tr>;
            if ('error' in r) { const x = uiErr(r.error); return <tr key={d.axis} data-axis={d.axis} data-kind="error"><td><b>{d.label}</b><small>{d.axis}</small></td><td colSpan={4} role="alert" className="bz-auth-err">{x.message}{x.hint ? ` Cách sửa: ${x.hint}` : ''} <code>{x.code}</code></td><td><Btn size="sm" onClick={() => load(d.axis)}>Thử lại</Btn></td></tr>; }
            const g = r.data; const k = rowKind(g); const a = g.authority; const act = rowActions(k, canWrite);
            const owner = !a ? '—' : k === 'transferring' ? `${a.ownerInstance} → ${transferTarget(g.history) ?? '?'}` : a.ownerInstance;
            return (
              <tr key={d.axis} data-axis={d.axis} data-kind={k} aria-selected={pick === d.axis} onClick={() => setPick(d.axis)}>
                <td><b>{d.label}</b><small>{d.axis}{d.count != null ? ` · ${d.count} bản ghi` : ''}</small></td>
                <td><Badge {...(TONE[k] ? { tone: TONE[k] } : {})}>{KIND_LABEL[k]}</Badge></td>
                <td className="bz-mono">{owner}{a && g.self === a.ownerInstance ? <small>(bản cài này)</small> : null}{suggest(d) ? <> <Badge tone="danger">đã đổi chủ?</Badge></> : null}{receiverNeedsAction(offerOf(d.axis)) ? <> <Badge tone="warning">được mời nhận chủ</Badge></> : null}{stuck(d.axis) ? <> <Badge tone="danger">{offerOf(d.axis)?.role === 'giver' ? 'lời mời chưa tới bên kia' : 'trả lời chưa tới bên kia'}</Badge></> : null}</td>
                <td className="bz-mono" data-l="Epoch:">{a?.epoch ?? '—'}</td>
                <td data-l="Từ lúc:">{a ? fmt(a.since) : '—'}</td>
                <td onClick={(e) => e.stopPropagation()}><div className="bz-auth-acts">
                  {act.freeze && <Btn size="sm" tone="primary" disabled={peers.length === 0} title={peers.length === 0 ? 'Chưa nối ứng dụng nào để nhận' : undefined} onClick={() => { setErr(null); setFreeze(d); }}>Chuyển chủ…</Btn>}
                  {act.cancel && offerOf(d.axis)?.role === 'giver' && <Btn size="sm" tone="primary" onClick={() => setHand({ axis: d.axis, side: 'giver' })}>Tiếp tục…</Btn>}
                  {act.cancel && <Btn size="sm" onClick={() => { setErr(null); setAsk({ op: 'cancel', def: d }); }}>Huỷ chuyển…</Btn>}
                  {offerOf(d.axis)?.role === 'receiver' && (canWrite ? <Btn size="sm" tone={receiverNeedsAction(offerOf(d.axis)) ? 'primary' : 'default'} onClick={() => setHand({ axis: d.axis, side: 'receiver' })}>Xem lời mời…</Btn> : <Locked label="Xem lời mời…" why="Cần quyền settings:write để nhận hoặc từ chối." how="" />)}
                  {act.locked && <Locked label={k === 'own' ? 'Chuyển chủ…' : 'Huỷ chuyển…'} why={act.locked} how="" />}
                  {suggest(d) && (canWrite ? <Btn size="sm" tone="primary" onClick={() => openFollow(d)}>Theo chủ mới…</Btn> : <Locked label="Theo chủ mới…" why="Cần quyền settings:write để theo chủ mới." how="" />)}
                </div></td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <aside className="bz-card bz-auth-hist" aria-label="Lịch sử trục">
        <h3>Lịch sử · {axes.find((d) => d.axis === pick)?.label ?? pick} <small>20 bước gần nhất</small></h3>
        {!selData ? <span className="bz-hint">Chọn một trục.</span> : selData.history.length === 0 ? <span className="bz-hint">Chưa có bước nào.</span> : (
          <ol>{historyLines(selData.history).map((l, i) => <li key={i}><b>{l.title}</b><small>{l.detail}</small>{l.from && <small className="bz-mono">{l.from}</small>}</li>)}</ol>
        )}
      </aside>
    </div>
  );

  return (
    <section className="bz-auth" aria-label="Chủ dữ liệu">
      <header className="bz-auth-head"><h1>Chủ dữ liệu</h1><span className="bz-sp" /><Btn onClick={() => load()}>⟳ Đọc lại</Btn></header>
      {done && <div className="bz-auth-done" role="status">{done}</div>}
      {invites.map(({ d, o }) => <div key={'m-' + d.axis} className="bz-auth-warn" role="alert" data-invite={d.axis}>
        <span><b>{o!.role === 'receiver' ? o!.from : ''} đang chuyển chủ {d.label} cho bạn.</b> Gõ mã ghép 4 số đang hiện ở màn bên giao để đồng ý, hoặc từ chối kèm lý do.</span>
        {canWrite && <Btn size="sm" tone="primary" onClick={() => setHand({ axis: d.axis, side: 'receiver' })}>Xem lời mời…</Btn>}</div>)}
      {banners.map(({ d, sg }) => <div key={d.axis} className="bz-auth-warn" role="alert" data-banner={d.axis}>
        <span><b>{d.label} đã đổi chủ?</b> Gói mới mang chủ <code>{sg!.to}</code> (epoch {sg!.ownerEpoch}); bản cài này vẫn tin chủ cũ ⇒ <b>{sg!.count} thay đổi đang bị cách ly</b> từ {fmt(sg!.since)}.</span>
        {canWrite && <Btn size="sm" tone="primary" onClick={() => openFollow(d)}>Theo chủ mới…</Btn>}</div>)}
      {body}
      <p className="bz-hint">Mỗi trục danh mục có đúng một chủ: chỉ chủ được sửa, bản chiếu nhận bản sao qua kết nối. Chuyển chủ như ghép đôi hai thiết bị — bên nhận đồng ý bằng mã 4 số mới gắn.</p>

      <Sheet open={!!freeze && !ask} title={`Chuyển chủ ${freeze?.label ?? ''}`} onClose={() => setFreeze(null)}
        footer={<><Btn onClick={() => setFreeze(null)}>Huỷ</Btn><Btn tone="primary" disabled={!to} onClick={() => freeze && setAsk({ op: 'freeze', def: freeze })}>Đóng băng {freeze?.label}…</Btn></>}>
        <div className="bz-auth-form">
          <label>Bản cài nhận <small>chỉ ứng dụng đang nối</small>
            <select value={to} onChange={(e) => setTo(e.target.value)}>{peers.map((p) => <option key={p.instance} value={p.instance}>{p.label} · {p.instance}</option>)}</select></label>
          <label>Lý do <small>ghi vào lịch sử trục, ≤ 500 ký tự</small><textarea maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          {(() => { const r = freeze ? res[freeze.axis] : undefined; const n = r && 'data' in r ? r.data.pendingOutbox : null; return n == null ? null
            : <p className={n > 0 ? 'bz-auth-warn' : 'bz-hint'} role="status">{n > 0 ? `Còn ${n} gói của trục chờ gửi — phải gửi hết trước khi kích hoạt chủ mới (không chặn bước này).` : 'Không còn gói nào của trục chờ gửi.'}</p>; })()}
          <ul className="bz-auth-cons">
            <li>Không ai sửa được {freeze?.label} ở cả hai bản cài cho tới khi kích hoạt chủ mới.</li>
            <li>Bên nhận phải đồng ý (mã ghép 4 số) thì trục mới gắn sang.</li>
            <li>Huỷ được bất cứ lúc nào trước khi kích hoạt — trục trở về như trước.</li>
          </ul>
        </div>
      </Sheet>

      <Sheet open={!!follow && !ask} title={`Theo chủ mới: ${follow?.def.label ?? ''}`} onClose={() => setFollow(null)}
        footer={<><Btn onClick={() => setFollow(null)}>Huỷ</Btn><Btn tone="primary" onClick={() => follow && setAsk({ op: 'follow', def: follow.def })}>Theo {follow?.to}…</Btn></>}>
        {follow && <div className="bz-auth-form">
          <div className="bz-auth-ba"><div><small>Bản cài này đang tin</small><b className="bz-mono">{follow.from}</b><span className="bz-mono">epoch {follow.fromEpoch}</span></div><span aria-hidden="true">→</span><div><small>Gói mới mang chủ</small><b className="bz-mono">{follow.to}</b><span className="bz-mono">epoch {follow.ownerEpoch}</span></div></div>
          <p className="bz-auth-warn">Từ đây gói của <code>{follow.from}</code> cho {follow.def.label} sẽ bị cách ly (chủ cũ). Chỉ theo khi bạn chắc <code>{follow.from}</code> đã giao trục này — hỏi người quản trị hai bên nếu chưa rõ.</p>
          <label>Lý do <small>ghi vào lịch sử trục, ≤ 500 ký tự</small><textarea maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          <p className="bz-hint">Sau khi theo: lần kéo kế tiếp tự áp {follow.count} thay đổi đã cách ly và đóng chúng.</p>
        </div>}
      </Sheet>

      {hand && handDef && handOffer?.role === 'giver' && !ask && <GiverHandover {...links} def={handDef} offer={handOffer as GiverOffer} call={call} initialCode={freshCode[hand.axis] ?? null} {...(proposeMapping ? { propose: proposeMapping } : {})}
        onChanged={() => loadAxis(handDef)} onClose={() => setHand(null)} onCancel={() => { setErr(null); setAsk({ op: 'cancel', def: handDef }); }} />}
      {hand && handDef && handOffer?.role === 'receiver' && <ReceiverHandover {...links} def={handDef} offer={handOffer} call={call} onChanged={() => loadAxis(handDef)} onClose={() => setHand(null)} />}

      <Confirm open={!!ask} busy={busy} danger={ask?.op === 'freeze'}
        title={ask?.op === 'freeze' ? `Đóng băng ${ask.def.label}?` : ask?.op === 'follow' ? `Theo chủ mới cho ${ask.def.label}?` : `Huỷ chuyển ${ask?.def.label ?? ''}?`}
        consequence={<>
          {ask?.op === 'freeze' ? <>Từ bây giờ <b>{ask.def.label}</b> tạm dừng sửa cho tới khi kích hoạt chủ mới hoặc huỷ chuyển. Bản cài nhận: <b>{peerLabel(to) ?? to}</b> <code>{to}</code>.</>
            : ask?.op === 'follow' ? <>Bản cài này sẽ tin chủ <b>{follow?.to}</b> (epoch {follow?.ownerEpoch}) cho <b>{ask.def.label}</b>; gói của <code>{follow?.from}</code> từ đây bị cách ly.</>
            : <><b>{ask?.def.label}</b> trở lại sửa được ở bản cài này; lời đề nghị gửi bên nhận bị rút lại.</>}
          {err && <span className="bz-auth-cerr" role="alert"><b>{err.message}</b>{err.hint ? ` Cách sửa: ${err.hint}` : ''} <code>{[err.code, err.requestId].filter(Boolean).join(' · ')}</code></span>}
        </>}
        confirmLabel={ask?.op === 'freeze' ? 'Đóng băng' : ask?.op === 'follow' ? `Theo ${follow?.to ?? ''}` : 'Huỷ chuyển'}
        typeToConfirm={ask?.def.axis}
        text={{ ...UI_TEXT, typeToConfirm: (w: string) => `Gõ mã trục "${w}" để xác nhận (${ask?.def.label ?? ''})` }}
        onConfirm={() => void run()} onCancel={() => { setAsk(null); setErr(null); }} />
    </section>
  );
}

/**
 * CSS riêng của màn (chỉ token; thành phần chung lấy từ UiKitStyles).
 * @bizcity-role UIX
 */
export const AUTHORITY_CSS = `
.bz-auth{display:grid;gap:var(--space-4);font-family:var(--font-sans);color:var(--foreground)}
.bz-auth-head{display:flex;align-items:center;gap:var(--space-3)}.bz-auth-head h1{margin:0;font-size:var(--fs-2xl)}.bz-auth .bz-sp{flex:1}
.bz-auth-grid{display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:var(--space-4);align-items:start}
.bz-auth-list{padding:0;overflow:auto}
.bz-auth-table{width:100%;border-collapse:collapse;font-size:var(--fs-sm)}
.bz-auth-table th{font-size:var(--fs-xs);color:var(--muted-foreground);background:var(--muted);text-align:left;padding:var(--space-2) var(--space-3)}
.bz-auth-table td{padding:var(--space-3);border-top:1px solid var(--border);vertical-align:middle}
.bz-auth-table td small{display:block;color:var(--muted-foreground);font-size:var(--fs-xs)}
.bz-auth-table tr[aria-selected=true] td{background:var(--selected)}
.bz-auth-table tbody tr{cursor:pointer}
.bz-auth-acts{display:flex;gap:var(--space-2);justify-content:flex-end;flex-wrap:wrap}
.bz-auth-err{color:var(--destructive)}.bz-auth-err code,.bz-auth-cerr code{font-family:var(--font-mono);font-size:var(--fs-xs);color:var(--subtle-foreground)}
.bz-auth .bz-mono{font-family:var(--font-mono)}
.bz-auth-hist h3{margin:0 0 var(--space-3);font-size:var(--fs-md);display:flex;gap:var(--space-2)}.bz-auth-hist h3 small{margin-left:auto;color:var(--muted-foreground);font-weight:400}
.bz-auth-hist ol{list-style:none;margin:0;padding:0;display:grid;gap:var(--space-3)}.bz-auth-hist li{display:grid;gap:2px;font-size:var(--fs-sm)}.bz-auth-hist small{color:var(--muted-foreground);font-size:var(--fs-xs)}
.bz-auth-warn{display:flex;align-items:center;gap:var(--space-3);margin:0;padding:var(--space-3) var(--space-4);border-radius:var(--radius-sm);background:var(--warning-soft);color:var(--foreground);border:1px solid var(--warning)}.bz-auth-warn span{flex:1}
/* [2026-12-02 10:48 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c8 — đoạn cảnh báo trong sheet là chữ liền: không xếp flex (mã code từng thành cột riêng) */
p.bz-auth-warn{display:block}
.bz-auth-warn code,.bz-auth-ba .bz-mono{font-family:var(--font-mono)}
.bz-auth-ba{display:grid;grid-template-columns:1fr auto 1fr;gap:var(--space-2);align-items:center}.bz-auth-ba>div{display:grid;gap:2px;padding:var(--space-3);border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--background);font-weight:400}.bz-auth-ba small{color:var(--muted-foreground)}
.bz-auth-st{display:grid;gap:2px;padding:var(--space-3) var(--space-4);border-radius:var(--radius-sm);border:1px solid var(--border);background:var(--muted);font-size:var(--fs-sm)}
.bz-auth-st-ok{border-color:var(--success);background:var(--success-soft)}.bz-auth-st-warn{border-color:var(--warning);background:var(--warning-soft)}.bz-auth-st-bad{border-color:var(--destructive);background:var(--destructive-soft)}
.bz-auth-dlv .bz-btn{justify-self:start;margin-top:var(--space-1)}
.bz-auth-steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,1fr);gap:var(--space-2);font-size:var(--fs-xs);font-weight:400}
.bz-auth-steps li{padding:var(--space-2);border-radius:var(--radius-sm);background:var(--muted);color:var(--muted-foreground)}
.bz-auth-steps li.bz-done{background:var(--success-soft);color:var(--success)}.bz-auth-steps li.bz-cur{background:var(--primary-soft);color:var(--primary);font-weight:700}
.bz-auth-dl{display:grid;grid-template-columns:120px 1fr;gap:var(--space-1) var(--space-3);margin:0;font-size:var(--fs-sm);font-weight:400}.bz-auth-dl dt{color:var(--muted-foreground)}.bz-auth-dl dd{margin:0}
.bz-auth-map{display:grid;gap:var(--space-3);font-weight:400}
.bz-auth-map-src{display:grid;gap:var(--space-2);font-size:var(--fs-sm)}.bz-auth-form .bz-auth-map-src label{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2);font-weight:400}.bz-auth-map-src code,.bz-auth-map-row code{font-family:var(--font-mono)}
.bz-auth-map-list{display:grid;gap:var(--space-1);max-height:320px;overflow:auto}
.bz-auth-map-row{display:grid;grid-template-columns:auto auto 1fr;gap:var(--space-2) var(--space-3);align-items:center;padding:var(--space-2);border-bottom:1px solid var(--border);font-size:var(--fs-sm)}
.bz-auth-map-row small{grid-column:1/-1}.bz-auth-map-pick{display:flex;flex-wrap:wrap;gap:var(--space-1)}
.bz-auth-map-bar{display:flex;align-items:center;gap:var(--space-3);flex-wrap:wrap;padding:var(--space-3);border:1px solid var(--border);border-radius:var(--radius-sm);font-size:var(--fs-sm)}.bz-auth-map-bar span{flex:1}
.bz-auth-dl-file{display:grid;gap:var(--space-1);justify-items:start}
.bz-auth-done{padding:var(--space-3) var(--space-4);border-radius:var(--radius-sm);background:var(--success-soft);color:var(--success)}
.bz-auth-form{display:grid;gap:var(--space-4)}.bz-auth-form label{display:grid;gap:var(--space-1);font-size:var(--fs-sm);font-weight:600}.bz-auth-form small{font-weight:400;color:var(--muted-foreground)}
.bz-auth-form select,.bz-auth-form textarea{font:inherit;font-weight:400;padding:var(--space-2) var(--space-3);border:1px solid var(--input);border-radius:var(--radius-sm);background:var(--card);color:var(--foreground)}
.bz-auth-form textarea{min-height:72px}
.bz-auth-cons{margin:0;padding-left:20px;display:grid;gap:var(--space-1);font-size:var(--fs-sm);color:var(--muted-foreground)}
.bz-auth-cerr{display:block;margin-top:var(--space-3);padding:var(--space-2) var(--space-3);border:1px solid var(--destructive);background:var(--destructive-soft);border-radius:var(--radius-sm);font-size:var(--fs-sm)}
.bz-auth-cerr b{color:var(--destructive)}
@media (max-width:640px){
  .bz-auth-grid{grid-template-columns:1fr}
  .bz-auth-table thead{display:none}
  .bz-auth-table,.bz-auth-table tbody,.bz-auth-table tr,.bz-auth-table td{display:block}
  .bz-auth-table tr{border-top:1px solid var(--border);padding:var(--space-3)}
  .bz-auth-table td{border:0;padding:2px 0}
  .bz-auth-table td[data-l]::before{content:attr(data-l);color:var(--muted-foreground);font-size:var(--fs-xs);margin-right:var(--space-1)}
  .bz-auth-acts{justify-content:stretch}.bz-auth-acts .bz-btn{flex:1;min-height:var(--control)}
  .bz-auth .bz-overlay{align-items:flex-end}
  .bz-auth .bz-overlay>.bz-panel{width:100%;max-height:88%;border-left:0;border-top:1px solid var(--border);border-radius:var(--radius-lg) var(--radius-lg) 0 0}
  .bz-auth .bz-panel footer{flex-direction:column-reverse;align-items:stretch}.bz-auth .bz-panel footer .bz-btn{height:var(--control)}
  .bz-auth-ba{grid-template-columns:1fr}.bz-auth-ba>span{justify-self:center;transform:rotate(90deg)}
}
`;

/**
 * Chèn AUTHORITY_CSS một lần (cạnh UiKitStyles). Chuỗi không có dấu nháy ⇒ chèn như con thường, không cần HTML thô.
 * @bizcity-role UIX
 */
export function AuthorityStyles(): ReactElement {
  // [2026-12-01 09:04 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-99 — qua styleEl (một chỗ chèn <style>, không thoát ký tự khi render máy chủ)
  return styleEl('authority', AUTHORITY_CSS);
}
