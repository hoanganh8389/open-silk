// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 08:14 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3 — bước 3 duyệt ánh xạ + bước 4 kích hoạt (mockup c4, c5; chủ duyệt 2026-12-01):
//   danh sách bản ghi ở đây (core.authority.records) + tệp bản ghi bên kia ⇒ proposeMapping (app truyền vào) ⇒ bốn nhóm; người chọn chỗ trùng,
//   bỏ chọn được cặp khớp mã; nút kích hoạt khoá tới khi chọn hết ⇒ xác nhận gõ MÃ TRỤC ⇒ core.authority.activate { axis, eventPrefix, entityType, pairs }.
//   Bên nhận: "Tải danh sách cho bên giao" ⇒ tệp JSON { axis, instance, at, items }.
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { Btn, Chip, Confirm, Locked, Tabs, UI_TEXT, type UiError } from './ui-kit.js';
import { ambiguousKey, authorityError, checkRecordsFile, mappingResult, type AmbiguousChoice, type AxisDef, type GiverOffer, type ProposeMapping, type RecordItem, type RecordsFile, type ScreenError } from './authority-model.js';

const uiErr = (e: unknown): UiError => { const x = authorityError((e ?? {}) as ScreenError); return { message: x.message, ...(x.hint ? { hint: x.hint } : {}), code: x.code, ...(x.requestId ? { requestId: x.requestId } : {}) }; };

/**
 * Đọc hết danh sách bản ghi của trục (theo trang).
 * @bizcity-role DAT EVT
 */
export async function loadAllRecords(call: Call, axis: string): Promise<RecordsFile> {
  let cursor: string | null = null; const items: RecordItem[] = []; let head: { axis: string; instance: string | null; at: string; entityType?: string } | null = null;
  do {
    const r = await call('core.authority.records', { axis, ...(cursor ? { cursor } : {}) }) as RecordsFile & { nextCursor?: string | null };
    // [2026-12-01 09:47 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3b — giữ entityType trong tệp (test HTTP bắt được bị rơi)
    head ??= { axis: r.axis, instance: r.instance, at: r.at, ...(r.entityType ? { entityType: r.entityType } : {}) };
    items.push(...r.items); cursor = r.nextCursor ?? null;
  } while (cursor);
  return { ...head!, items };
}

/**
 * Bên nhận: tải tệp danh sách bản ghi để gửi bên giao.
 * @bizcity-role UIX DAT
 */
export function RecordsDownload({ def, call }: { def: AxisDef; call: Call }): ReactElement {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<UiError | null>(null); const [n, setN] = useState<number | null>(null);
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      const f = await loadAllRecords(call, def.axis);
      setN(f.items.length);
      if (typeof document !== 'undefined') {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(f, null, 1)], { type: 'application/json' }));
        a.download = `ban-ghi-${f.axis}-${f.instance}.json`; a.click(); URL.revokeObjectURL(a.href);
      }
    } catch (e) { setErr(uiErr(e)); } finally { setBusy(false); }
  };
  return <div className="bz-auth-dl-file">
    <Btn busy={busy} onClick={() => void go()}>Tải danh sách cho bên giao</Btn>
    <span className="bz-hint">{n != null ? `Đã tải ${n} bản ghi — gửi tệp cho người quản trị bên giao.` : 'Bên giao cần tệp này để ghép mã hai bên (bước 3).'}</span>
    {err && <span className="bz-auth-cerr" role="alert"><b>{err.message}</b>{err.hint ? ` Cách sửa: ${err.hint}` : ''}</span>}
  </div>;
}

type Tab = 'exact' | 'ambiguous' | 'localOnly' | 'remoteOnly';

/**
 * Bên giao: bước 3 + 4. `local` / `remote` có sẵn ⇒ khỏi gọi (render máy chủ / test).
 * @bizcity-role UIX EVT
 */
export function MappingStep({ def, offer, call, propose, onDone, local: local0, remote: remote0 }: {
  def: AxisDef; offer: GiverOffer; call: Call; propose: ProposeMapping | undefined; onDone: () => void; local?: RecordsFile; remote?: RecordsFile;
}): ReactElement {
  const [local, setLocal] = useState<RecordsFile | null>(local0 ?? null);
  const [remote, setRemote] = useState<RecordsFile | null>(remote0 ?? null);
  const [fileErr, setFileErr] = useState<{ message: string; hint: string } | null>(null);
  const [loadErr, setLoadErr] = useState<UiError | null>(null);
  const [tab, setTab] = useState<Tab>('ambiguous');
  const [choices, setChoices] = useState<Record<string, AmbiguousChoice | undefined>>({});
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [ask, setAsk] = useState(false); const [busy, setBusy] = useState(false); const [actErr, setActErr] = useState<UiError | null>(null);
  useEffect(() => { if (!local) loadAllRecords(call, def.axis).then(setLocal, (e) => setLoadErr(uiErr(e))); }, [local, call, def.axis]);
  const proposal = useMemo(() => (local && remote && propose ? propose(local.items.map((r) => ({ id: r.id, code: r.code, ...(r.kind ? { kind: r.kind } : {}) })), remote.items.map((r) => ({ id: r.id, code: r.code, ...(r.kind ? { kind: r.kind } : {}) }))) : null), [local, remote, propose]);
  const nameL = useMemo(() => new Map((local?.items ?? []).map((r) => [r.id, r.name])), [local]);
  const nameR = useMemo(() => new Map((remote?.items ?? []).map((r) => [r.id, r.name])), [remote]);
  const res = proposal ? mappingResult(proposal, choices, skipped) : null;

  if (!propose) return <Locked label="Duyệt ánh xạ" why="App chưa truyền hàm proposeMapping cho màn." how="Truyền proposeMapping từ @bizcity/contracts vào DataAuthorityScreen." />;
  // [2026-12-01 09:47 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3b — nối #189 (defineAxis + core.authority.records): lõi tự lấy entityType + eventPrefix từ defineAxis ⇒ không còn bắt app khai; trục khai mà không có cách đọc bản ghi ⇒ khoá nói vì sao */
  if (def.hasRecords === false) return <Locked label="Duyệt ánh xạ" why={`Trục ${def.axis} chưa khai cách đọc bản ghi (records).`} how="Module sở hữu trục thêm records vào defineAxis." />;
  const onFile = async (file: File | undefined) => {
    if (!file) return; setFileErr(null);
    try { const c = checkRecordsFile(JSON.parse(await file.text()), { axis: def.axis, instance: offer.to, notBefore: offer.at }); if (c.ok) { setRemote(c.file); setChoices({}); setSkipped(new Set()); } else setFileErr(c); }
    catch { setFileErr({ message: 'Không đọc được tệp (không phải JSON).', hint: 'Chọn đúng tệp tải từ bản cài bên kia.' }); }
  };
  const activate = async () => {
    if (!res) return; setBusy(true); setActErr(null);
    // lõi lấy entityType + eventPrefix từ defineAxis (gửi lệch ⇒ VALIDATION_ERROR) ⇒ chỉ gửi axis + pairs
    try { await call('core.authority.activate', { axis: def.axis, pairs: res.pairs }); setAsk(false); onDone(); }
    catch (e) { setActErr(uiErr(e)); } finally { setBusy(false); }
  };
  const label = (m: Map<string, string>, id: string) => `${m.get(id) ?? ''} #${id}`.trim();

  return <div className="bz-auth-map">
    <div className="bz-auth-map-src">
      <span>Ở đây: {local ? <b>{local.items.length} bản ghi</b> : loadErr ? <span className="bz-auth-err">{loadErr.message}</span> : 'đang đọc…'}</span>
      <label>Tệp bản ghi của <code>{offer.to}</code>: <input type="file" accept="application/json,.json" onChange={(e) => void onFile(e.target.files?.[0])} /></label>
      {remote && <span>bên kia: <b>{remote.items.length} bản ghi</b> · {remote.at.slice(0, 16).replace('T', ' ')}</span>}
    </div>
    {fileErr && <p className="bz-auth-cerr" role="alert"><b>{fileErr.message}</b> Cách sửa: {fileErr.hint}</p>}
    {!proposal ? <p className="bz-hint">Nhờ người quản trị <code>{offer.to}</code> mở lời mời ở màn của họ, bấm "Tải danh sách cho bên giao" và gửi tệp cho bạn.</p> : <>
      <Tabs value={tab} onChange={(t) => setTab(t as Tab)} items={[
        { id: 'ambiguous', label: 'Trùng mã — cần chọn', count: proposal.ambiguous.length },
        { id: 'exact', label: 'Khớp mã', count: proposal.exact.length },
        { id: 'localOnly', label: 'Chỉ ở đây', count: proposal.localOnly.length },
        { id: 'remoteOnly', label: 'Chỉ ở bên kia', count: proposal.remoteOnly.length }]} />
      <div className="bz-auth-map-list">
        {tab === 'exact' && proposal.exact.map((x) => <label key={x.localId} className="bz-auth-map-row">
          <input type="checkbox" checked={!skipped.has(x.localId)} onChange={(e) => setSkipped((s) => { const n = new Set(s); if (e.target.checked) n.delete(x.localId); else n.add(x.localId); return n; })} />
          <code>{x.code}</code><span>{label(nameL, x.localId)}</span><span>↔ {label(nameR, x.remoteId)}</span></label>)}
        {tab === 'ambiguous' && proposal.ambiguous.map((a) => { const k = ambiguousKey(a); const c = choices[k];
          return <div key={k} className="bz-auth-map-row" data-amb={a.code}>
            <code>{a.code}</code>
            <span className="bz-auth-map-pick">{a.localIds.flatMap((l) => a.remoteIds.map((r) => <Chip key={l + r} on={!!c && c.localId === l && c.remoteId === r} onClick={() => setChoices((s) => ({ ...s, [k]: { localId: l, remoteId: r } }))}>{label(nameL, l)} ↔ {label(nameR, r)}</Chip>))}
              <Chip on={k in choices && c === null} onClick={() => setChoices((s) => ({ ...s, [k]: null }))}>không ghép</Chip></span>
            <small className="bz-hint">{a.remoteIds.length === 0 ? 'Nhiều bản ghi ở đây cùng mã, bên kia không có — chọn "không ghép".' : 'Chọn một cặp; bản ghi còn lại giữ riêng. Máy không tự gộp.'}</small></div>; })}
        {tab === 'localOnly' && proposal.localOnly.map((id) => <div key={id} className="bz-auth-map-row"><span>{label(nameL, id)}</span><small className="bz-hint">giữ riêng — bản ghi vẫn còn ở đây</small></div>)}
        {tab === 'remoteOnly' && proposal.remoteOnly.map((id) => <div key={id} className="bz-auth-map-row"><span>{label(nameR, id)}</span><small className="bz-hint">sẽ tới đây qua kết nối như bản ghi mới</small></div>)}
      </div>
      <div className="bz-auth-map-bar" role="status">
        <span><b>{res!.pairs.length} cặp</b> sẽ ghép · {res!.pending > 0 ? <b className="bz-auth-err">{res!.pending} mã trùng chưa chọn</b> : 'đã chọn hết chỗ trùng'} · {res!.keptApart} giữ riêng</span>
        {res!.ready ? <Btn tone="primary" onClick={() => { setActErr(null); setAsk(true); }}>Sang bước 4 — kích hoạt…</Btn>
          : <Locked label="Sang bước 4 — kích hoạt…" why={`Còn ${res!.pending} mã trùng chưa chọn.`} how="Mở thẻ Trùng mã và chọn một cặp hoặc không ghép." />}
      </div>
    </>}
    <Confirm open={ask} busy={busy} title={`Kích hoạt chủ mới cho ${def.label}?`} confirmLabel="Kích hoạt" typeToConfirm={def.axis}
      text={{ ...UI_TEXT, typeToConfirm: (w: string) => `Gõ mã trục "${w}" để xác nhận (${def.label})` }}
      consequence={<>Bản cài này sẽ <b>chỉ đọc</b> {def.label}; <code>{offer.to}</code> thành chủ{offer.peerEpoch != null ? ` (epoch ${offer.peerEpoch})` : ''}. <b>{res?.pairs.length ?? 0} cặp</b> ánh xạ được ghi. Không quay lại bằng một nút — muốn lấy lại, bên kia phải chuyển chủ ngược về đây.
        {actErr && <span className="bz-auth-cerr" role="alert"><b>{actErr.message}</b>{actErr.hint ? ` Cách sửa: ${actErr.hint}` : ''} <code>{[actErr.code, actErr.requestId].filter(Boolean).join(' · ')}</code></span>}</>}
      onConfirm={() => void activate()} onCancel={() => setAsk(false)} />
  </div>;
}
