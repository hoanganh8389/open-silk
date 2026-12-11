// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 — màn Hành trình mặt hàng (mockup j0…j11 chủ DUYỆT 2026-12-06). Chỉ ĐỌC: không nút Thêm / Sửa / Xoá (bước mới do app tạo qua recordItemStep).
/**
 *   import { ItemJourneyScreen } from '@bizcity/web-shell/journey';
 *   import { JourneyStyles } from '@bizcity/web-shell/journey-css';
 *   <ItemJourneyScreen call={call} itemId={id} resolveProfile={(typeKey) => profile} search={location.search} onSearch={(q) => history.replace(q)} />
 *
 * Mọi suy luận ở journey-model.ts. Màn: đầu màn (coverage, partial) · sáu ô · bộ lọc (URL) · dòng thời gian nhóm theo chứng từ · ngăn chi tiết / chuỗi chứng từ · bản đồ vòng đời.
 * `docs-only` ⇒ KHÔNG vẽ dòng thời gian. Lỗi / không quyền / rỗng / tải thêm lỗi / đã hết đều có trạng thái riêng (R-UX-5, R-UX-6).
 */
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { Btn, Sheet, State, type UiError } from './ui-kit.js';
import {
  activeFilterCount, applyJourneyFilter, atLabel, brokenChainAt, chainNodes, entryLinkRole, formatJourneyQuery, groupByDocument, isReversal,
  journeyViewKind, lifecycleMap, linkRoleLabel, parseJourneyQuery, partialNote, stateLabel, summarizeJourney,
  type ChainNode, type JourneyEntry, type JourneyFilter, type JourneyProfile, type JourneyResult,
} from './journey-model.js';

/**
 * Props of `ItemJourneyScreen`: `call`, `itemId`, optional item type profile resolver, URL `search` / `onSearch`, `onOpenDoc`, `pageSize` and preloaded data.
 * @bizcity-role CTR UIX
 */
export interface ItemJourneyProps {
  call: Call; itemId: string;
  /** Hồ sơ vàng của loại mặt hàng (nhãn trạng thái, vai liên kết). Không có ⇒ màn vẫn chạy, nhãn là mã. */
  resolveProfile?: (typeKey: string | undefined) => JourneyProfile | null | undefined;
  /** Chuỗi truy vấn hiện tại của URL (R-ROUTE) và hàm ghi lại; lọc đổi ⇒ replace, mở chứng từ ⇒ push (app quyết). */
  search?: string; onSearch?: (query: string, mode: 'replace' | 'push') => void;
  /** Mở chứng từ ở app (liên kết thật). Không có ⇒ chỉ chọn trong màn. */
  onOpenDoc?: (docRef: string) => void;
  pageSize?: number;
  /** Dữ liệu đọc sẵn (render máy chủ / test). */
  initial?: JourneyResult; initialChain?: Record<string, ChainNode[]>;
}

const errOf = (e: unknown): UiError => {
  const x = e as { code?: string; message?: string; details?: { remedy?: { hint?: string } }; requestId?: string; hint?: string; help_code?: string } | null;
  return { code: x?.code, message: typeof x?.message === 'string' && x.message ? x.message : 'Không đọc được hành trình', hint: x?.hint ?? x?.details?.remedy?.hint, help_code: x?.help_code, requestId: x?.requestId };
};

function Tile({ k, v, s }: { k: string; v: string; s?: string }): ReactElement {
  return <div className="bz-jr-tile"><small>{k}</small><b>{v}</b>{s ? <span>{s}</span> : null}</div>;
}

/**
 * Read-only item journey screen loaded from `core.item.journey`: summary, filters kept in the URL, timeline grouped by document, document chain panel and lifecycle map.
 * @bizcity-role UIX DAT
 */
export function ItemJourneyScreen({ call, itemId, resolveProfile, search = '', onSearch, onOpenDoc, pageSize = 50, initial, initialChain }: ItemJourneyProps): ReactElement {
  const [data, setData] = useState<JourneyResult | null>(initial ?? null);
  const [err, setErr] = useState<UiError | null>(null);
  const [moreErr, setMoreErr] = useState<UiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [chains, setChains] = useState<Record<string, ChainNode[] | 'error'>>(initialChain ?? {});
  const [local, setLocal] = useState(search);
  const q = onSearch ? search : local;
  const f = parseJourneyQuery(q);
  const setF = (next: JourneyFilter, mode: 'replace' | 'push' = 'replace') => { const s = formatJourneyQuery(next); if (onSearch) onSearch(s, mode); else setLocal(s); };

  const load = useCallback((cursor?: string) => {
    setBusy(true); if (cursor) setMoreErr(null); else { setErr(null); setData(null); }
    call('core.item.journey', { item_id: itemId, limit: pageSize, ...(cursor ? { cursor } : {}) }).then(
      (r: JourneyResult) => { setData((d) => (cursor && d ? { ...r, entries: [...d.entries, ...r.entries] } : r)); setBusy(false); },
      (e: unknown) => { setBusy(false); if (cursor) setMoreErr(errOf(e)); else setErr(errOf(e)); },
    );
  }, [call, itemId, pageSize]);
  useEffect(() => { if (!initial) load(); }, [itemId]); // eslint-disable-line react-hooks/exhaustive-deps

  const kind = journeyViewKind(data, err);
  const head = <header className="bz-jr-head"><h2>Hành trình mặt hàng</h2><span className="bz-jr-mono">{itemId}</span>
    {data ? <span className="bz-jr-tag" data-coverage={data.coverage} data-tone={data.coverage === 'by-item' ? 'ok' : 'warn'}>{data.coverage === 'by-item' ? 'Theo mặt hàng' : 'Chỉ theo chứng từ'}</span> : null}
    <Btn size="sm" onClick={() => load()} disabled={busy}>⟳ Nạp lại</Btn></header>;
  const shell = (body: ReactElement) => <section className="bz-jr" aria-label="Hành trình mặt hàng">{head}{body}</section>;

  if (kind === 'loading') return shell(<State kind="loading" title="Đang đọc hành trình…" />);
  if (kind === 'denied') return shell(<State kind="denied" error={err ?? undefined} title="Bạn chưa có quyền xem hành trình" desc="Cần quyền xem chứng từ — nhờ quản trị cấp quyền." />);
  if (kind === 'error') return shell(<State kind="error" error={err ?? undefined} action={<Btn onClick={() => load()}>Thử lại</Btn>} />);
  const r = data!;
  if (kind === 'docs-only') return shell(<>
    <p className="bz-jr-note" data-tone="warn" role="status"><b>Chỉ theo chứng từ.</b> {r.note ?? 'App này chưa cấp cổng hành trình theo mặt hàng.'} Không có dòng thời gian để hiển thị; tra từng chứng từ ở app.</p>
    {onOpenDoc ? null : <p className="bz-jr-note">Mở chứng từ của mặt hàng ở app để xem chuỗi liên kết.</p>}</>);

  const first = r.entries[0]?.typeKey; const profile = resolveProfile?.(first) ?? null;
  const sum = summarizeJourney(r, profile);
  const more = r.nextCursor !== null;
  if (kind === 'empty') return shell(<State kind="empty" title="Mặt hàng chưa có bước nào" desc="Khi app ghi bước vòng đời (recordItemStep), dòng thời gian hiện ở đây." />);

  const shown = applyJourneyFilter(r.entries, f, profile);
  const broken = brokenChainAt(r.entries);
  const idx = new Map(r.entries.map((e, i) => [e, i]));
  const groups = groupByDocument(shown);
  const sel = f.select ?? null;
  const selEntries = sel ? r.entries.filter((e) => e.doc_ref === sel) : [];
  const nFilters = activeFilterCount(f);
  const note = partialNote(r);
  const openChain = (docRef: string) => {
    setF({ ...f, select: docRef, chain: true }, 'push');
    if (chains[docRef] === undefined) call('core.trace.lookup', { docRef }).then((t: { nodes?: Record<string, unknown>[] }) => setChains((c) => ({ ...c, [docRef]: chainNodes(t.nodes ?? []) })), () => setChains((c) => ({ ...c, [docRef]: 'error' })));
  };
  const transitions = [...new Set(r.entries.map((e) => e.transition))].sort();

  const step = (e: JourneyEntry): ReactElement => {
    const i = idx.get(e)!; const role = entryLinkRole(profile, e); const isBroken = broken.has(i);
    return <div key={`${e.doc_ref}|${e.at}|${i}`} className="bz-jr-step" data-known={String(e.known)} data-broken={String(isBroken)} data-reversal={String(isReversal(profile, e))}>
      <time dateTime={e.at}>{atLabel(e.at)}</time>
      <div><div className="bz-jr-flow"><b>{e.transition}</b>{e.from || e.to ? <span>{stateLabel(profile, e.from)} → {stateLabel(profile, e.to)}</span> : null}
        <span className="bz-jr-mono">{e.qty} {e.uom}</span>
        {isReversal(profile, e) ? <span className="bz-jr-chip">↩ {linkRoleLabel(role)}</span> : null}
        {e.stateVerified === true ? <span className="bz-jr-chip">✓ đã kiểm số lượng</span> : e.stateVerified === false ? <span className="bz-jr-chip">chưa kiểm số lượng</span> : null}
        {e.known === false ? <span className="bz-jr-chip" role="note">⚠ Bước lạ — không có trong loại đã ghim</span> : null}
        {isBroken ? <span className="bz-jr-chip" role="note">⚠ Chuỗi trạng thái đứt: bước trước kết thúc ở {stateLabel(profile, r.entries[i - 1]?.to)}</span> : null}</div>
        <div className="bz-jr-flow">{[e.location && `nơi ${e.location}`, e.holder && `người giữ ${e.holder}`, e.lot && `lô ${e.lot}`, e.serial && `serial ${e.serial}`, e.asset_id && `tài sản ${e.asset_id}`, e.actor && `bởi ${e.actor}`].filter(Boolean).map((t) => <span key={String(t)} className="bz-jr-chip">{t}</span>)}</div></div>
    </div>;
  };

  const side = sel ? <aside className="bz-jr-side" aria-label="Chi tiết chứng từ"><h3>Chứng từ <span className="bz-jr-mono">{sel}</span></h3>
    <dl className="bz-jr-dl"><dt>Số bước</dt><dd>{selEntries.length}</dd>
      <dt>Loại / phiên bản đã chụp</dt><dd>{selEntries[0]?.typeKey ? `${selEntries[0].typeKey} v${selEntries[0].typeVersion ?? '?'}` : 'app không khai'}</dd>
      <dt>Mục đích</dt><dd>{selEntries[0]?.purpose ?? '—'}</dd></dl>
    <div className="bz-jr-flow">{onOpenDoc ? <Btn size="sm" tone="primary" onClick={() => onOpenDoc(sel)}>Mở chứng từ</Btn> : null}
      <Btn size="sm" onClick={() => openChain(sel)}>Chuỗi chứng từ</Btn><Btn size="sm" onClick={() => setF({ ...f, select: undefined, chain: false })}>Bỏ chọn</Btn></div></aside> : null;

  const chainBody = (() => {
    const c = sel ? chains[sel] : undefined;
    if (!sel) return null;
    if (c === undefined) return <State kind="loading" title="Đang đọc chuỗi chứng từ…" />;
    if (c === 'error') return <State kind="error" error={{ message: 'Không đọc được chuỗi chứng từ', hint: 'Thử lại sau ít phút.' }} action={<Btn onClick={() => { setChains((x) => { const n = { ...x }; delete n[sel]; return n; }); openChain(sel); }}>Thử lại</Btn>} />;
    return <ul className="bz-jr-chain">{c.map((n) => <li key={n.docRef} data-v={n.visibility}>{n.visibility === 'shown' ? <><span className="bz-jr-mono">{n.docRef}</span>{onOpenDoc ? <Btn size="sm" onClick={() => onOpenDoc(n.docRef)}>Mở</Btn> : null}</> : n.visibility === 'hidden' ? <span>Không xem được</span> : <span>Ngoài app này — không xem được</span>}</li>)}</ul>;
  })();

  return shell(<>
    {note ? <p className="bz-jr-note" data-tone="warn" role="status">{note}</p> : null}
    <div className="bz-jr-tiles">
      <Tile k="Trạng thái hiện tại" v={sum.current.label} s={sum.current.final ? (sum.current.terminal ? 'đã kết thúc' : undefined) : 'theo các mục đã tải'} />
      <Tile k="Số bước" v={`${sum.steps}${more ? '+' : ''}`} s={more ? 'còn trang chưa tải' : 'đã tải hết'} />
      <Tile k="Chứng từ" v={String(sum.documents)} />
      <Tile k="Bước đầu" v={sum.firstAt ? atLabel(sum.firstAt) : '—'} />
      <Tile k="Bước gần nhất" v={sum.lastAt ? atLabel(sum.lastAt) : '—'} />
      <Tile k="Cần xem" v={String(sum.unknown + sum.broken)} s={sum.unknown + sum.broken ? `${sum.unknown} bước lạ · ${sum.broken} chỗ đứt` : 'không có'} />
    </div>
    <div className="bz-jr-bar" role="search" aria-label="Bộ lọc hành trình">
      <select aria-label="Nhóm bước" value={f.groups[0] ?? ''} onChange={(e) => setF({ ...f, groups: e.target.value ? [e.target.value] : [] })}>
        <option value="">Mọi bước</option>{transitions.map((t) => <option key={t} value={t}>{t}</option>)}</select>
      <input type="date" aria-label="Từ ngày" value={f.from ?? ''} onChange={(e) => setF({ ...f, from: e.target.value || undefined })} />
      <input type="date" aria-label="Đến ngày" value={f.to ?? ''} onChange={(e) => setF({ ...f, to: e.target.value || undefined })} />
      <input type="search" aria-label="Chứng từ" placeholder="Tìm theo mã chứng từ" value={f.doc ?? ''} onChange={(e) => setF({ ...f, doc: e.target.value || undefined })} />
      <label><input type="checkbox" checked={f.reversalOnly} onChange={(e) => setF({ ...f, reversalOnly: e.target.checked })} /> Chỉ bước đảo / điều chỉnh</label>
      <label><input type="checkbox" checked={f.unknownOnly} onChange={(e) => setF({ ...f, unknownOnly: e.target.checked })} /> Chỉ bước lạ</label>
      {nFilters ? <Btn size="sm" onClick={() => setF({ ...f, groups: [], from: undefined, to: undefined, holder: undefined, place: undefined, doc: undefined, reversalOnly: false, unknownOnly: false })}>Xoá bộ lọc ({nFilters})</Btn> : null}
    </div>
    {nFilters && more ? <p className="bz-jr-note" role="status">Lọc ở máy khách chỉ thấy các mục <b>đã tải</b> ({r.entries.length}). Còn trang chưa tải — tải thêm để lọc đủ.</p> : null}
    <div className="bz-jr-cols">
      <div>
        {groups.length === 0 ? <State kind="empty" title="Không có bước nào khớp bộ lọc" desc={nFilters ? `Đang ẩn ${r.entries.length} mục theo bộ lọc.` : undefined} action={<Btn onClick={() => setF({ ...f, groups: [], from: undefined, to: undefined, holder: undefined, place: undefined, doc: undefined, reversalOnly: false, unknownOnly: false })}>Xoá bộ lọc</Btn>} />
          : <ol className="bz-jr-list" aria-live="polite">{groups.map((g) => <li key={`${g.docRef}|${g.from}`} className="bz-jr-grp" data-sel={String(g.docRef === sel)}>
            <header><b className="bz-jr-mono">{g.docRef}</b><span>{g.entries.length > 1 ? `${g.entries.length} dòng cùng chứng từ` : '1 bước'}</span>
              <Btn size="sm" aria-pressed={g.docRef === sel} onClick={() => setF({ ...f, select: g.docRef }, 'push')}>Chi tiết</Btn></header>
            {g.entries.map(step)}</li>)}</ol>}
        {more ? <div className="bz-jr-more">{moreErr ? <><span role="alert">Không tải thêm được: {moreErr.message}{moreErr.hint ? ` — Cách sửa: ${moreErr.hint}` : ''}</span><Btn size="sm" onClick={() => load(r.nextCursor!)}>Thử lại</Btn></>
          : <Btn onClick={() => load(r.nextCursor!)} disabled={busy}>{busy ? 'Đang tải…' : 'Tải thêm'}</Btn>}</div>
          : <div className="bz-jr-more" role="status">Đã hết — {r.entries.length} bước.</div>}
      </div>
      <div>{side}
        {profile ? <section className="bz-jr-side" aria-label="Bản đồ vòng đời"><h3>Bản đồ vòng đời{profile.label ? ` — ${profile.label.vi}` : ''}</h3>
          <div className="bz-jr-map">{lifecycleMap(profile, r.entries, more).states.map((s) => <span key={s.state} data-visited={String(s.visited)} data-current={String(s.current)}>{s.label}{s.current ? ' · hiện tại' : ''}{s.terminal ? ' ⏹' : ''}</span>)}</div></section> : null}</div>
    </div>
    <Sheet open={!!(sel && f.chain)} title={`Chuỗi chứng từ — ${sel ?? ''}`} onClose={() => setF({ ...f, chain: false })}>{chainBody}</Sheet>
  </>);
}
