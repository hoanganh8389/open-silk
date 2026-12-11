// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 10:31 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k4 / k5 — Hộp thư kết nối (mockup chủ duyệt 2026-11-30, `docs/ui/mockup-src/ket-noi.html`):
//   k4 SyncMailboxScreen — thư mục trái (Hộp đến · Đã gửi · Chờ gửi · Đệm · Cách ly · Lỗi + theo ứng dụng), danh sách gói với HAI cột tách nhau
//   (Vận chuyển ≠ Nghiệp vụ), ô tìm. k5 SyncPackageView — đầu thư, nội dung đã che (chỉ đọc), hai biên nhận, dòng thời gian, bản cách ly,
//   Thử lại (sync:manage) / Mở lại từ cách ly (sync:quarantine) — mỗi nút mở sheet bắt buộc lý do. Không có nút sửa nội dung gói (R-STD-SYNC-5).
//   Dữ liệu: core.sync.mailbox.list / open / retry / reopen (S002-4e, `packages/platform/src/core/sync-mailbox.ts`).
//   Vị trí (thư mục, bản cài, gói đang mở) thuộc URL của app (R-ROUTE): truyền `folder` / `peer` / `onFolder` / `onPeer` / `onOpen`; thiếu ⇒ giữ trong màn.
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { Badge, Btn, Locked, Search, Sheet, State, cx, type UiError } from './ui-kit.js';
import { styleEl } from './style-el.js';
import {
  MAIL_FOLDERS, businessView, filterOptions, filterRows, folderCounts, mailboxError, packageActions, packageTitle, reasonLine, shortAt, transportView,
  type MailFilter, type MailFolder, type MailList, type MailPackage, type MailRow,
} from './sync-mailbox-model.js';

/**
 * Linked instance shown in the sync mailbox: instance id and display label.
 * @bizcity-role CTR UIX
 */
export interface MailPeer { instance: string; label: string }
const peerName = (peers: MailPeer[], id: string) => peers.find((p) => p.instance === id)?.label ?? id;

/**
 * Props of `SyncMailboxScreen`: `call`, linked peers, quarantine permission, controlled folder / peer / filter with change callbacks, `onOpen` and preloaded list.
 * @bizcity-role CTR UIX EVT
 */
export interface SyncMailboxProps {
  call: Call;
  /** Bản cài đã liên kết (cột trái "Theo ứng dụng" + tên hiển thị). */
  peers?: MailPeer[];
  /** Người xem có sync:quarantine (mở lại từ cách ly). Không ⇒ nút khoá, nói vì sao. */
  canQuarantine?: boolean;
  folder?: MailFolder; onFolder?: (f: MailFolder) => void;
  peer?: string | null; onPeer?: (p: string | null) => void;
  /** Mở một gói (app đẩy URL). Thiếu ⇒ mở ngay trong màn. */
  onOpen?: (dir: 'in' | 'out', ref: string) => void;
  /** Đọc sẵn (render máy chủ / test) ⇒ khỏi gọi lần đầu. */
  initial?: MailList;
  // [2026-12-02 09:21 AM Johnny Chu - Chu Hoàng Anh] S007-I-5 k4 — lọc Chiều / Vận chuyển / Nghiệp vụ; lọc đáng giữ khi tải lại ⇒ app giữ trên URL (R-ROUTE), thiếu ⇒ màn tự giữ */
  filter?: MailFilter; onFilter?: (f: MailFilter) => void;
}

/**
 * k4 — Hộp thư kết nối.
 * @bizcity-role UIX EVT
 */
export function SyncMailboxScreen({ call, peers = [], canQuarantine = false, folder: f0, onFolder, peer: p0, onPeer, onOpen, initial, filter: fl0, onFilter }: SyncMailboxProps): ReactElement {
  const [fIn, setFIn] = useState<MailFolder>(f0 ?? initial?.folder ?? 'inbox');
  const [pIn, setPIn] = useState<string | null>(p0 ?? null);
  const folder = f0 ?? fIn; const peer = p0 !== undefined ? p0 : pIn;
  const [data, setData] = useState<MailList | null>(initial ?? null);
  const [err, setErr] = useState<UiError | null>(null);
  // [2026-12-02 09:21 AM Johnny Chu - Chu Hoàng Anh] S007-I-5 k4 — lọc Chiều / Vận chuyển / Nghiệp vụ; */
  const [flIn, setFlIn] = useState<MailFilter>({});
  const fl = fl0 ?? flIn; const setFl = (x: MailFilter) => (onFilter ? onFilter(x) : setFlIn(x));
  const q = fl.q ?? ''; const setQ = (v: string) => setFl({ ...fl, q: v });
  const anyFilter = !!(q.trim() || fl.dir || fl.transport || fl.business);
  const [open, setOpen] = useState<{ dir: 'in' | 'out'; ref: string } | null>(null);
  const load = useCallback(() => {
    setErr(null); setData(null);
    call('core.sync.mailbox.list', { folder, ...(peer ? { peer } : {}) }).then((r: MailList) => setData(r), (e: unknown) => setErr(mailboxError(e)));
  }, [call, folder, peer]);
  const [first, setFirst] = useState(!!initial);
  useEffect(() => { if (first) { setFirst(false); return; } load(); }, [folder, peer]); // eslint-disable-line react-hooks/exhaustive-deps

  const goFolder = (x: MailFolder) => { setOpen(null); if (onFolder) onFolder(x); else setFIn(x); };
  const goPeer = (x: string | null) => { setOpen(null); if (onPeer) onPeer(x); else setPIn(x); };
  const goOpen = (r: MailRow) => { if (onOpen) onOpen(r.dir, r.ref); else setOpen({ dir: r.dir, ref: r.ref }); };

  if (open) return <SyncPackageView call={call} peers={peers} canQuarantine={canQuarantine} dir={open.dir} pkgRef={open.ref} onBack={() => { setOpen(null); load(); }} />;

  const n = data ? folderCounts(data.counts) : null;
  const rows = data ? filterRows(data.rows, fl) : [];
  const opts = data ? filterOptions(data.rows) : { transport: [], business: [] };
  const cur = MAIL_FOLDERS.find((x) => x.id === folder)!;
  return <div className="bz-mail" data-folder={folder}>
    <nav className="bz-mail-box" aria-label="Thư mục hộp thư kết nối">
      {MAIL_FOLDERS.map((x, i) => <span key={x.id} style={{ display: 'contents' }}>
        {x.attention && !MAIL_FOLDERS[i - 1]?.attention && <h6>Cần người xem</h6>}
        <button type="button" className={cx(x.id === folder && 'on')} aria-current={x.id === folder ? 'page' : undefined} onClick={() => goFolder(x.id)}>
          <span aria-hidden="true">{x.icon}</span> {x.label}{n && n[x.id] > 0 && <em className={cx(x.attention && (x.id === 'buffered' ? 'w' : 'r'), x.id === 'outbox' && 'w')}>{n[x.id]}</em>}
        </button></span>)}
      {peers.length > 0 && <><h6>Theo ứng dụng</h6>
        <button type="button" className={cx(!peer && 'on')} onClick={() => goPeer(null)}>Tất cả ứng dụng</button>
        {peers.map((p) => <button key={p.instance} type="button" className={cx(peer === p.instance && 'on')} aria-current={peer === p.instance ? 'true' : undefined} onClick={() => goPeer(p.instance)}>{p.label}</button>)}</>}
    </nav>
    <section className="bz-mail-main" aria-label={cur.label}>
      <header className="bz-mail-head"><h3>{cur.label}{peer && <small> · {peerName(peers, peer)}</small>}</h3>
        <Search value={q} onChange={setQ} placeholder="Mã chứng từ, mã gói, loại sự kiện…" />
        <Btn size="sm" onClick={load}>⟳ Nạp</Btn></header>
      {data && data.rows.length > 0 && <div className="bz-mail-filters">
        <label>Chiều<select value={fl.dir ?? ''} onChange={(e) => setFl({ ...fl, dir: (e.target.value || null) as MailFilter['dir'] })}><option value="">tất cả</option><option value="in">← đến</option><option value="out">đi →</option></select></label>
        <label>Vận chuyển<select value={fl.transport ?? ''} onChange={(e) => setFl({ ...fl, transport: e.target.value || null })}><option value="">tất cả</option>{opts.transport.map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
        <label>Nghiệp vụ<select value={fl.business ?? ''} onChange={(e) => setFl({ ...fl, business: e.target.value || null })}><option value="">tất cả</option>{opts.business.map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
        {anyFilter && <Btn size="sm" tone="ghost" onClick={() => setFl({})}>Bỏ lọc</Btn>}</div>}
      {err ? <State kind={err.code === 'FORBIDDEN' ? 'denied' : 'error'} error={err} action={<Btn onClick={load}>Thử lại</Btn>} />
        : !data ? <State kind="loading" title="Đang đọc hộp thư…" />
        : rows.length === 0 ? <State kind="empty" title={anyFilter ? 'Không gói nào khớp bộ lọc' : `${cur.label}: chưa có gói nào`}
            desc={anyFilter ? 'Đổi ô tìm / ô chọn, hoặc bỏ lọc.' : cur.attention ? 'Không có gói nào cần người xem.' : 'Gói đi / đến với bản cài đã liên kết sẽ hiện ở đây.'}
            {...(anyFilter ? { action: <Btn onClick={() => setFl({})}>Bỏ lọc</Btn> } : {})} />
        : <div className="bz-mail-scroll"><table className="bz-mail-list">
            <thead><tr><th>Thời gian</th><th>Chiều</th><th>Ứng dụng</th><th>Loại sự kiện</th><th>Chứng từ</th><th>Vận chuyển</th><th>Nghiệp vụ</th><th>Lần thử</th></tr></thead>
            <tbody>{rows.map((r) => {
              const tv = transportView(r); const bv = businessView(r); const why = reasonLine(r.reason);
              return <tr key={`${r.dir}:${r.ref}`} data-ref={r.ref} tabIndex={0} onClick={() => goOpen(r)} onKeyDown={(e) => { if (e.key === 'Enter') goOpen(r); }}>
                <td>{shortAt(r.at)}</td>
                <td><span className={cx('bz-mail-dir', r.dir)}>{r.dir === 'in' ? '← đến' : 'đi →'}</span></td>
                <td>{peerName(peers, r.peer)}</td>
                <td className="bz-mono">{r.type}</td>
                <td className="bz-mono">{r.docRef ?? r.subject}</td>
                <td><Badge tone={tv.tone}>{tv.label}</Badge>{r.transport !== 'received' && why && <small>{why}</small>}</td>
                <td><Badge tone={bv.tone}>{bv.label}</Badge>{r.transport === 'received' && why && <small>{why}</small>}</td>
                <td className="bz-mono">{r.attempts}</td></tr>;
            })}</tbody></table></div>}
      <p className="bz-hint"><b>Hai cột tách nhau:</b> Vận chuyển = gói đã tới bên kia chưa. Nghiệp vụ = bên kia đã làm gì với nó. "Đã nhận" không có nghĩa là "đã ghi sổ".</p>
    </section>
  </div>;
}

const TL_LABEL: Record<string, string> = {
  receivedAt: 'Nhận lúc', processedAt: 'Xử lý xong', occurredAt: 'Phát sinh', receiptAt: 'Bên kia trả biên nhận', doneAt: 'Hoàn tất', businessReceiptAt: 'Có biên nhận nghiệp vụ',
  nextCheckAt: 'Kiểm lại lúc', nextAt: 'Gửi lại lúc', attempts: 'Số lần thử', startedAttempts: 'Số lần bắt đầu gửi', lastError: 'Lỗi gần nhất',
};
const isTime = (k: string) => /At$/.test(k);
function KeyVals({ obj }: { obj: unknown }): ReactElement {
  if (!obj || typeof obj !== 'object') return <p className="bz-hint">— chưa có</p>;
  const ent = Object.entries(obj as Record<string, unknown>).filter(([, v]) => v !== null && v !== undefined && v !== '');
  if (!ent.length) return <p className="bz-hint">— chưa có</p>;
  return <dl className="bz-mail-dl">{ent.map(([k, v]) => <span key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd className="bz-mono">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd></span>)}</dl>;
}

/**
 * Props of `SyncPackageView`: `call`, direction and package ref, peers, quarantine permission, back and trace callbacks, and preloaded package.
 * @bizcity-role CTR UIX EVT
 */
export interface SyncPackageProps {
  call: Call; dir: 'in' | 'out'; pkgRef: string; peers?: MailPeer[]; canQuarantine?: boolean;
  onBack?: () => void;
  /** Lần theo sợi chỉ theo docRef (d6) — app nối khi có core.trace.lookup. */
  onTrace?: (docRef: string) => void;
  initial?: MailPackage;
}

/**
 * k5 — mở một gói.
 * @bizcity-role UIX EVT
 */
export function SyncPackageView({ call, dir, pkgRef, peers = [], canQuarantine = false, onBack, onTrace, initial }: SyncPackageProps): ReactElement {
  const [p, setP] = useState<MailPackage | null>(initial ?? null);
  const [err, setErr] = useState<UiError | null>(null);
  const [act, setAct] = useState<'retry' | 'reopen' | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [actErr, setActErr] = useState<UiError | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const load = useCallback(() => { setErr(null); call('core.sync.mailbox.open', { dir, ref: pkgRef }).then((r: MailPackage) => setP(r), (e: unknown) => setErr(mailboxError(e))); }, [call, dir, pkgRef]);
  useEffect(() => { if (!initial) load(); }, [dir, pkgRef]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <State kind={err.code === 'FORBIDDEN' ? 'denied' : 'error'} error={err} action={<>{onBack && <Btn onClick={onBack}>← Hộp thư</Btn>}<Btn onClick={load}>Thử lại</Btn></>} />;
  if (!p) return <State kind="loading" title="Đang mở gói…" />;

  const h = p.header; const a = packageActions(p, canQuarantine);
  const tv = p.dir === 'in' ? transportView({ transport: 'received' }) : transportView({ transport: p.state === 'done' ? 'received' : p.state === 'pending' ? 'retrying' : p.state });
  const bv = businessView({ dir: p.dir, business: p.dir === 'in' ? (p.state === 'received' ? null : ((p.businessReceipt as { outcome?: string } | null)?.outcome ?? p.state)) : ((p.businessReceipt as { outcome?: string } | null)?.outcome ?? null) });
  const docRef = typeof h.docRef === 'string' ? h.docRef : null;
  const go = async () => {
    setBusy(true); setActErr(null);
    try {
      const r = act === 'reopen' ? await call('core.sync.mailbox.reopen', { ref: pkgRef, reason: reason.trim() }) : await call('core.sync.mailbox.retry', { dir, ref: pkgRef, reason: reason.trim() });
      setDone(act === 'reopen' ? 'Đã mở lại từ cách ly — gói chạy lại kiểm tra với nội dung gốc.' : `Đã xếp thử lại (${String((r as { state?: string }).state ?? '')}).`);
      setAct(null); setReason(''); setP(null); load();
    } catch (e) { setActErr(mailboxError(e)); } finally { setBusy(false); }
  };
  const rows: [string, ReactElement | string][] = [
    p.dir === 'in' ? ['Từ', <><b>{peerName(peers, String(h.from))}</b> · <span className="bz-mono">{String(h.from)}</span></>] : ['Tới', <><b>{peerName(peers, String(h.to))}</b> · <span className="bz-mono">{String(h.to)}</span></>],
    ['Mã gói', String(h.eventId)], ['Idempotency-Key', String(h.idempotencyKey)], ['Loại · phiên bản', `${String(h.type)} · v${String(h.version)}`],
  ];
  if (docRef) rows.push(['Chứng từ', docRef]);
  if (h.subject) rows.push(['Chủ thể', String(h.subject)]);
  if (h.bodyHash) rows.push(['Băm nội dung', String(h.bodyHash)]);
  if (h.keyId) rows.push(['Khoá ký', String(h.keyId)]);
  if (h.module) rows.push(['Module phát', String(h.module)]);
  if (h.traceparent) rows.push(['Truy vết', String(h.traceparent)]);

  return <div className="bz-mail-pkg" data-ref={pkgRef} data-dir={dir}>
    <header className="bz-mail-head"><h3>{packageTitle(p)}</h3>
      <Badge tone={tv.tone}>Vận chuyển: {tv.label}</Badge><Badge tone={bv.tone}>Nghiệp vụ: {bv.label}</Badge>
      <span className="bz-sp" />
      {onBack && <Btn size="sm" onClick={onBack}>← Hộp thư</Btn>}
      {onTrace && docRef && <Btn size="sm" onClick={() => onTrace(docRef)}>🧭 Lần theo sợi chỉ</Btn>}</header>
    {done && <p className="bz-mail-ok" role="status">{done}</p>}
    <div className="bz-mail-read">
      <div className="bz-mail-col">
        <section className="bz-card bz-mail-card"><table className="bz-mail-hdr"><tbody>{rows.map(([k, v]) => <tr key={k}><td>{k}</td><td className={typeof v === 'string' ? 'bz-mono' : undefined}>{v}</td></tr>)}</tbody></table>
          {p.conflicts && p.conflicts.length > 1 && <div className="bz-mail-conf"><b>Các bản cùng mã gói</b>
            <ul>{p.conflicts.map((c) => <li key={c.ref} className="bz-mono">#{c.ref} · {c.bodyHash.slice(0, 18)}… · {shortAt(c.receivedAt)}{c.ref === pkgRef ? ' (bản này)' : ''}</li>)}</ul></div>}</section>
        <section className="bz-card bz-mail-card"><h4>Nội dung <small>đã che dữ liệu nhạy cảm · chỉ đọc</small></h4>
          <pre className="bz-mail-body">{JSON.stringify(p.content, null, 2)}</pre>
          <p className="bz-hint">Không có nút sửa nội dung: gói gốc là bằng chứng. Sai ở nguồn thì sửa ở bản cài gửi và gửi bản mới.</p></section>
      </div>
      <div className="bz-mail-col">
        <section className="bz-card bz-mail-card"><h4>📬 Biên nhận giao nhận</h4><KeyVals obj={p.deliveryReceipt} /></section>
        <section className="bz-card bz-mail-card"><h4>📒 Biên nhận nghiệp vụ</h4>
          {reasonLine(p.reason ?? p.errorClass) && <p><b>Lý do:</b> {reasonLine(p.reason ?? p.errorClass)}</p>}
          <KeyVals obj={p.businessReceipt} /></section>
        <section className="bz-card bz-mail-card"><h4>Dòng thời gian</h4>
          <ol className="bz-mail-tl">{Object.entries(p.timeline).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) =>
            <li key={k}><b>{TL_LABEL[k] ?? k}</b> <span className="bz-mono">{isTime(k) ? shortAt(String(v)) : String(v)}</span></li>)}</ol></section>
        <section className="bz-card bz-mail-card bz-mail-act"><h4>Việc với gói này</h4>
          {a.why && <p className="bz-hint">{a.why}</p>}
          <div className="bz-mail-btns">
            {a.retry && <Btn onClick={() => { setAct('retry'); setActErr(null); }}>⟳ {p.dir === 'in' ? 'Xử lý lại' : 'Gửi lại'}</Btn>}
            {a.reopen && <Btn tone="primary" onClick={() => { setAct('reopen'); setActErr(null); }}>Mở lại từ cách ly</Btn>}
            {a.reopenLocked && <Locked label="Mở lại từ cách ly" why={a.reopenLocked} how="Nhờ chủ đơn vị cấp quyền ở màn quyền." />}
          </div></section>
      </div>
    </div>
    <Sheet open={act !== null} busy={busy} title={act === 'reopen' ? 'Mở lại gói từ cách ly' : p.dir === 'in' ? 'Xử lý lại gói đến' : 'Gửi lại gói đi'}
      onClose={() => { setAct(null); setReason(''); }} error={actErr ? `${actErr.message}${actErr.hint ? ` — ${actErr.hint}` : ''}` : null}
      footer={<><Btn disabled={busy} onClick={() => { setAct(null); setReason(''); }}>Huỷ</Btn>
        <Btn tone="primary" busy={busy} disabled={reason.trim().length < 5} onClick={() => void go()}>{act === 'reopen' ? 'Mở lại' : 'Thử lại'}</Btn></>}>
      <p>{act === 'reopen' ? 'Chỉ chạy lại kiểm tra với NỘI DUNG GỐC (không sửa). Lý do ghi vào nhật ký kèm tên người làm.' : 'Gói chạy lại từ đầu với nội dung gốc. Lý do ghi vào nhật ký kèm tên người làm.'}</p>
      <label>Lý do (bắt buộc, ít nhất 5 ký tự)<textarea maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
    </Sheet>
  </div>;
}

/**
 * CSS riêng (chỉ token, không dấu nháy, không mã màu).
 * @bizcity-role UIX
 */
export const SYNC_MAILBOX_CSS = `
.bz-mail{display:grid;grid-template-columns:220px minmax(0,1fr);gap:var(--space-4);font-family:var(--font-sans);color:var(--foreground)}
.bz-mail-box{display:grid;align-content:start;gap:2px;padding:var(--space-2);border:1px solid var(--border);border-radius:var(--radius);background:var(--card)}
.bz-mail-box h6{margin:var(--space-3) var(--space-2) var(--space-1);font-size:var(--fs-xs);color:var(--subtle-foreground);text-transform:uppercase;letter-spacing:.04em}
.bz-mail-box button{display:flex;align-items:center;gap:var(--space-2);text-align:left;padding:var(--space-2);border:0;border-radius:var(--radius-sm);background:transparent;color:inherit;font:inherit;cursor:pointer}
.bz-mail-box button:hover{background:var(--muted)}.bz-mail-box button.on{background:var(--accent);font-weight:600}
.bz-mail-box em{margin-left:auto;font-style:normal;font-size:var(--fs-xs);padding:0 var(--space-2);border-radius:var(--radius-sm);background:var(--muted)}
.bz-mail-box em.w{background:var(--warning-soft)}.bz-mail-box em.r{background:var(--destructive-soft)}
.bz-mail-main,.bz-mail-pkg{display:grid;gap:var(--space-3);min-width:0}
.bz-mail-head{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2)}.bz-mail-head h3{margin:0;margin-right:auto}
.bz-mail-head h3 small{font-weight:400;color:var(--muted-foreground)}
/* [2026-12-03 08:04 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-133 — .bz-sp / .bz-mono định kiểu TRẦN ở cả hộp thư lẫn Liên kết (lặp L-99, kiem-css CSS-3): đưa vào phạm vi màn */
/* [2026-12-03 08:17 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-133 — hộp thư có HAI gốc: .bz-mail (danh sách) và .bz-mail-pkg (chi tiết gói, vẽ thay danh sách) — đo trình duyệt thấy 12 phần tử ngoài .bz-mail */
.bz-mail .bz-sp,.bz-mail-pkg .bz-sp{flex:1}
.bz-mail-filters{display:flex;flex-wrap:wrap;align-items:end;gap:var(--space-3);font-size:var(--fs-sm)}
.bz-mail-filters label{display:grid;gap:2px;color:var(--muted-foreground)}
.bz-mail-filters select{font:inherit;color:var(--foreground);background:var(--card);border:1px solid var(--border);border-radius:var(--radius-sm);padding:var(--space-1) var(--space-2)}
.bz-mail-scroll{overflow-x:auto;border:1px solid var(--border);border-radius:var(--radius)}
.bz-mail-list{width:100%;border-collapse:collapse;font-size:var(--fs-sm)}
.bz-mail-list th{text-align:left;font-weight:600;color:var(--muted-foreground);padding:var(--space-2);border-bottom:1px solid var(--border);white-space:nowrap}
.bz-mail-list td{padding:var(--space-2);border-bottom:1px solid var(--border);vertical-align:top}
.bz-mail-list td small{display:block;font-size:var(--fs-xs);color:var(--muted-foreground)}
.bz-mail-list tbody tr{cursor:pointer}.bz-mail-list tbody tr:hover,.bz-mail-list tbody tr:focus{background:var(--muted);outline:none}
.bz-mail-dir{font-size:var(--fs-xs);white-space:nowrap}.bz-mail-dir.in{color:var(--info)}.bz-mail-dir.out{color:var(--muted-foreground)}
.bz-mail .bz-mono,.bz-mail-pkg .bz-mono{font-family:var(--font-mono);font-size:var(--fs-xs);word-break:break-all}
.bz-mail-read{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:var(--space-4)}
.bz-mail-col{display:grid;align-content:start;gap:var(--space-4);min-width:0}
.bz-mail-card{padding:var(--space-4)}.bz-mail-card h4{margin:0 0 var(--space-2)}.bz-mail-card h4 small{font-weight:400;color:var(--muted-foreground)}
.bz-mail-hdr{width:100%;border-collapse:collapse;font-size:var(--fs-sm)}.bz-mail-hdr td{padding:var(--space-1) var(--space-2);vertical-align:top}
.bz-mail-hdr td:first-child{color:var(--muted-foreground);white-space:nowrap;width:1%}
.bz-mail-body{margin:0;padding:var(--space-3);background:var(--muted);border-radius:var(--radius-sm);font-family:var(--font-mono);font-size:var(--fs-xs);white-space:pre-wrap;word-break:break-all;max-height:420px;overflow:auto}
.bz-mail-dl{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:var(--space-1) var(--space-3);margin:0;font-size:var(--fs-sm)}
.bz-mail-dl dt{color:var(--muted-foreground)}.bz-mail-dl dd{margin:0}
.bz-mail-tl{margin:0;padding-left:var(--space-4);display:grid;gap:var(--space-1);font-size:var(--fs-sm)}
.bz-mail-conf{margin-top:var(--space-3);padding:var(--space-2) var(--space-3);border:1px solid var(--destructive);border-radius:var(--radius-sm);background:var(--destructive-soft);font-size:var(--fs-sm)}
.bz-mail-conf ul{margin:var(--space-1) 0 0;padding-left:var(--space-4)}
.bz-mail-btns{display:flex;flex-wrap:wrap;gap:var(--space-2);justify-content:flex-end}
.bz-mail-ok{margin:0;padding:var(--space-2) var(--space-3);border:1px solid var(--success);border-radius:var(--radius-sm);background:var(--success-soft);font-size:var(--fs-sm)}
@media (max-width:860px){.bz-mail,.bz-mail-read{grid-template-columns:minmax(0,1fr)}.bz-mail-box{grid-auto-flow:column;grid-auto-columns:max-content;overflow-x:auto}.bz-mail-box h6{display:none}}
`;

/**
 * Chèn SYNC_MAILBOX_CSS một lần (cạnh UiKitStyles).
 * @bizcity-role UIX
 */
export function SyncMailboxStyles(): ReactElement {
  return styleEl('sync-mailbox', SYNC_MAILBOX_CSS);
}
