// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 — màn danh sách trường tuỳ biến theo loại: bảng + xuất .xlsx + nhập hàng loạt (chạy thử → lỗi theo dòng → ghi).
/**
 *   import { ItemFieldsTable } from '@bizcity/web-shell/item-fields';
 *   <ItemFieldsTable call={call} typeKey="retail.display_equipment" onDownload={(file) => saveBase64(file)} onOpenItem={(id) => nav(id)} />
 * Mọi suy luận ở item-fields-model.ts. Ghi chỉ qua `catalog.item.fields.import` (tất cả hoặc không gì); không ô nào sửa tại chỗ (R-SETTINGS-4L: sửa một mặt hàng ở màn của nó).
 */
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { Btn, Sheet, State, type UiError } from './ui-kit.js';
import { cellText, importErrorLine, importOutcome, missingRequired, parseImportText, tableSummary, type FieldsTable, type ImportError, type ImportRow } from './item-fields-model.js';

/**
 * Base64-encoded file returned for download (e.g. the item fields export): filename, content type and content.
 * @bizcity-role CTR DAT
 */
export interface DownloadFile { filename: string; contentType: string; content: string; encoding: 'base64' }
/**
 * Props of `ItemFieldsTable`: `call`, item `typeKey`, page size, download and open-item callbacks, `canImport` flag and preloaded `initial` table.
 * @bizcity-role CTR UIX
 */
export interface ItemFieldsTableProps {
  call: Call; typeKey: string; pageSize?: number;
  onDownload?: (f: DownloadFile) => void; onOpenItem?: (itemId: string) => void;
  /** Cho nhập hàng loạt hay không (quyền ghi do app biết). false ⇒ nút khoá kèm lý do. */
  canImport?: boolean;
  initial?: FieldsTable;
}
const errOf = (e: unknown): UiError => { const x = e as { code?: string; message?: string; hint?: string; details?: { remedy?: { hint?: string } }; requestId?: string } | null;
  return { code: x?.code, message: typeof x?.message === 'string' && x.message ? x.message : 'Không đọc được danh sách', hint: x?.hint ?? x?.details?.remedy?.hint, requestId: x?.requestId }; };

/**
 * Table of custom item fields for one item type, with paging, `.xlsx` export via `onDownload` and bulk import that dry-runs, shows row errors and then writes.
 * @bizcity-role UIX DAT
 */
export function ItemFieldsTable({ call, typeKey, pageSize = 50, onDownload, onOpenItem, canImport = true, initial }: ItemFieldsTableProps): ReactElement {
  const [t, setT] = useState<FieldsTable | null>(initial ?? null);
  const [err, setErr] = useState<UiError | null>(null); const [moreErr, setMoreErr] = useState<UiError | null>(null); const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false); const [text, setText] = useState('');
  const [plan, setPlan] = useState<{ rows: ImportRow[]; problems: string[]; errors: ImportError[]; ok: number; written: boolean; checked: boolean } | null>(null);
  const [impErr, setImpErr] = useState<string | null>(null);

  const load = useCallback((cursor?: string) => {
    setBusy(true); if (cursor) setMoreErr(null); else { setErr(null); setT(null); }
    call('catalog.item.fields.table', { type_key: typeKey, limit: pageSize, ...(cursor ? { cursor } : {}) }).then(
      (r: FieldsTable) => { setT((d) => (cursor && d ? { ...r, rows: [...d.rows, ...r.rows] } : r)); setBusy(false); },
      (e: unknown) => { setBusy(false); if (cursor) setMoreErr(errOf(e)); else setErr(errOf(e)); });
  }, [call, typeKey, pageSize]);
  useEffect(() => { if (!initial) load(); }, [typeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const head = <header className="bz-jr-head"><h2>Trường tuỳ biến</h2><span className="bz-jr-mono">{typeKey}</span>
    {t ? <span className="bz-jr-tag">phiên bản {t.type_version}</span> : null}
    <Btn size="sm" onClick={() => load()} disabled={busy}>⟳ Nạp lại</Btn>
    <Btn size="sm" disabled={!t || !onDownload || busy} title={onDownload ? undefined : 'App chưa gắn cách tải tệp'} onClick={() => { setBusy(true); call('catalog.item.fields.export', { type_key: typeKey }).then((f: DownloadFile) => { setBusy(false); onDownload?.(f); }, (e: unknown) => { setBusy(false); setErr(errOf(e)); }); }}>⬇ Xuất .xlsx</Btn>
    {canImport ? <Btn size="sm" tone="primary" disabled={!t} onClick={() => { setOpen(true); setText(''); setPlan(null); setImpErr(null); }}>⬆ Nhập hàng loạt</Btn>
      : <span className="bz-jr-chip" title="Cần quyền ghi danh mục">Nhập hàng loạt — chưa có quyền</span>}</header>;
  const shell = (body: ReactElement) => <section className="bz-jr" aria-label="Trường tuỳ biến">{head}{body}</section>;

  if (err) return shell(<State kind={err.code === 'FORBIDDEN' ? 'denied' : 'error'} error={err} action={<Btn onClick={() => load()}>Thử lại</Btn>} />);
  if (!t) return shell(<State kind="loading" title="Đang đọc danh sách…" />);
  const s = tableSummary(t);
  const check = (dry: boolean) => {
    const parsed = dry ? parseImportText(text, t.columns) : { rows: plan!.rows, problems: plan!.problems };
    if (!parsed.rows.length) { setPlan({ rows: [], problems: parsed.problems, errors: [], ok: 0, written: false, checked: true }); return; }
    setBusy(true); setImpErr(null);
    call('catalog.item.fields.import', { type_key: typeKey, dry_run: dry, rows: parsed.rows }).then(
      (r: { ok: number; errors: ImportError[]; written: boolean }) => { setBusy(false); setPlan({ rows: parsed.rows, problems: parsed.problems, errors: r.errors, ok: r.ok, written: r.written, checked: true }); if (r.written) load(); },
      (e: unknown) => { setBusy(false); const x = errOf(e); setImpErr(`${x.message}${x.hint ? ` — Cách sửa: ${x.hint}` : ''}`); });
  };
  const out = plan?.checked && plan.rows.length ? importOutcome(plan) : null;

  return shell(<>
    <div className="bz-jr-tiles" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>
      <div className="bz-jr-tile"><small>Mặt hàng đã tải</small><b>{s.rows}{s.more ? '+' : ''}</b><span>{s.more ? 'còn trang chưa tải' : 'đã tải hết'}</span></div>
      <div className="bz-jr-tile"><small>Thiếu trường bắt buộc</small><b>{s.incomplete}</b><span>{s.more ? 'theo các mục đã tải' : s.incomplete ? 'cần nhập bổ sung' : 'không có'}</span></div>
      <div className="bz-jr-tile"><small>Số trường</small><b>{t.columns.length}</b><span>{t.columns.filter((c) => c.required).length} bắt buộc</span></div></div>
    {t.rows.length === 0 ? <State kind="empty" title="Chưa có mặt hàng nào thuộc loại này" desc="Tạo mặt hàng với loại này ở danh mục, rồi nhập trường tuỳ biến." />
      : <div style={{ overflowX: 'auto' }}><table className="bz-table" aria-label={`Trường tuỳ biến của ${typeKey}`}>
        <thead><tr><th scope="col">Mã</th><th scope="col">Tên</th>{t.columns.map((c) => <th key={c.name} scope="col" data-l={c.label}>{c.label}{c.required ? ' *' : ''}</th>)}</tr></thead>
        <tbody>{t.rows.map((r) => { const miss = missingRequired(r, t.columns); return <tr key={r.item_id} data-incomplete={String(miss.length > 0)}>
          <td>{onOpenItem ? <button type="button" onClick={() => onOpenItem(r.item_id)}>{r.code}</button> : <span className="bz-jr-mono">{r.code}</span>}{r.status === 'retired' ? <span className="bz-jr-chip">đã ngừng</span> : null}</td>
          <td>{r.name}</td>
          {t.columns.map((c) => <td key={c.name} data-l={c.label}>{r.values[c.name] === null || r.values[c.name] === undefined ? (c.required ? <span className="bz-jr-chip" role="note">thiếu</span> : '') : cellText(r.values[c.name], c.kind)}</td>)}</tr>; })}</tbody></table></div>}
    {s.more ? <div className="bz-jr-more">{moreErr ? <><span role="alert">Không tải thêm được: {moreErr.message}{moreErr.hint ? ` — Cách sửa: ${moreErr.hint}` : ''}</span><Btn size="sm" onClick={() => load(t.next_cursor!)}>Thử lại</Btn></>
      : <Btn onClick={() => load(t.next_cursor!)} disabled={busy}>{busy ? 'Đang tải…' : 'Tải thêm'}</Btn>}</div> : <div className="bz-jr-more" role="status">Đã hết — {s.rows} mặt hàng.</div>}
    <Sheet open={open} title="Nhập trường tuỳ biến hàng loạt" onClose={() => setOpen(false)} busy={busy} error={impErr}
      footer={<><Btn onClick={() => setOpen(false)} disabled={busy}>Đóng</Btn><Btn tone="primary" disabled={busy || !text.trim()} onClick={() => check(true)}>Chạy thử</Btn>
        <Btn tone="primary" disabled={busy || !out?.canWrite} onClick={() => check(false)}>Ghi {out?.canWrite ? `${plan!.ok} mặt hàng` : ''}</Btn></>}>
      <p className="bz-jr-note">Dán nội dung từ Excel / CSV (dòng đầu là tiêu đề; cột <b>Mã</b> bắt buộc). Dùng tệp <b>Xuất .xlsx</b> làm mẫu. Ô trống = bỏ qua; muốn xoá giá trị, làm ở màn của từng mặt hàng. Tối đa 500 dòng.</p>
      <textarea aria-label="Nội dung nhập" rows={8} style={{ width: '100%' }} value={text} onChange={(e) => { setText(e.target.value); setPlan(null); }} />
      {plan?.problems.map((p) => <p key={p} className="bz-jr-note" data-tone="warn" role="status">{p}</p>)}
      {out ? <p className="bz-jr-note" role="status" data-tone={plan!.errors.length ? 'warn' : undefined}>{out.line}</p> : null}
      {plan?.errors.length ? <ul className="bz-jr-chain" aria-label="Lỗi theo dòng">{plan.errors.map((e, i) => <li key={i}>{importErrorLine(e, t.columns)}</li>)}</ul> : null}
    </Sheet>
  </>);
}
