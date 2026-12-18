// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-04 10:19 AM Johnny Chu - Chu Hoàng Anh] S005-F8-3 màn "Nhập từ tệp" (mockup n1…n7, chủ duyệt 2026-12-03) — sheet bốn bước ① Chọn tệp · ② Ghép cột · ③ Chạy thử · ④ Ghi
/**
 * Luật của mockup (docs/ui/NHAP-TU-TEP.md):
 *   - bốn bước, bước chưa tới khoá; có lỗi thì KHÔNG ghi dòng nào (Q-N-2) — nút ghi khoá, câu nói rõ;
 *   - tệp lớn hơn 5 000 dòng không bị từ chối: lõi báo `background` ⇒ chạy thử + ghi ở nền (n7), sheet đóng được, chuông báo khi xong;
 *   - lỗi trong sheet: câu của lõi + cách sửa + mã (R-ERROR-UX); không window.alert / prompt.
 * Gọi lõi qua phần thuần import-model.ts (test qua HTTP thật). `initial` = trạng thái sẵn để vẽ từng khung (test / render máy chủ).
 */
import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import type { ScreenMeta } from './model.js';
import { useT } from './i18n.js';
// [2026-12-19 02:10 AM Võ Hoàng] PHASE-008 VFER-015 — số đếm trên màn qua formatter chung `num` (R-STD-I18N-10), trả nợ I18N-FORMAT mà VFER-017 dời (đóng góp)
import { intlLocale, num } from './format.js';
import { Btn } from './ui-kit.js';
import {
  AUTO_PICK, IMPORT_LIMITS, buildMapping, chooseColumn, decodeDownload, encodeFile, errorsCsv, headersOf, importActions, jobView, loadRemembered, mapRows, mappingBlocked, precheckFile,
  runImport, startBackground, unusedHeaders, type ImportErrorView, type ImportJob, type ImportResult, type MapChoice, type MapRow, type PickedFile,
} from './import-model.js';

/**
 * State of the import sheet: wizard step 1-4, run mode (`now` or background `bg`), busy phase, picked file, error, column mapping, check result, written count and background job.
 * @bizcity-role CTR UIX
 */
export interface ImportState {
  step: 1 | 2 | 3 | 4;
  /** `now`: ≤ 5 000 dòng, chạy ngay · `bg`: nhập nền (n7). */
  mode: 'now' | 'bg';
  busy: null | 'reading' | 'checking' | 'writing' | 'starting';
  file: PickedFile | null;
  err: ImportErrorView | null;
  rows: MapRow[];
  headers: string[];
  choice: MapChoice;
  result: ImportResult | null;
  written: number | null;
  /** Số dòng lõi báo khi chuyển sang nền. */
  bgRows: number | null;
  autoWrite: boolean;
  job: ImportJob | null;
}
/**
 * Return a fresh `ImportState` at step 1 in `now` mode with no file, mapping, result or job.
 * @bizcity-role UIX
 */
export const emptyImportState = (): ImportState => ({ step: 1, mode: 'now', busy: null, file: null, err: null, rows: [], headers: [], choice: {}, result: null, written: null, bgRows: null, autoWrite: true, job: null });

/**
 * Tải một tệp về máy (trình duyệt). Không có trình duyệt ⇒ không làm gì.
 * @bizcity-role UIX
 */
export function saveDownload(f: { filename: string; type: string; bytes: Uint8Array }): void {
  if (typeof document === 'undefined' || typeof URL?.createObjectURL !== 'function') return;
  const url = URL.createObjectURL(new Blob([f.bytes as BlobPart], { type: f.type }));
  const a = document.createElement('a');
  a.href = url; a.download = f.filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Props of `ImportSheet`: screen `meta`, `call`, `onClose`, `onWritten` (row count and time, so the list can reload) and optional `initial` state.
 * @bizcity-role CTR UIX
 */
export interface ImportSheetProps {
  meta: ScreenMeta; call: Call; onClose: () => void;
  /** Ghi xong (chạy ngay hoặc nền): số dòng + lúc ghi ⇒ danh sách tải lại (Q-N-4). */
  onWritten?: (r: { count: number; at: string }) => void;
  initial?: Partial<ImportState>;
}

/**
 * Step-by-step import sheet for a screen: pick a file, map columns to fields, dry-run check with per-row errors, then write now or as a polled background job.
 * @bizcity-role UIX DAT
 */
export function ImportSheet({ meta, call, onClose, onWritten, initial }: ImportSheetProps): ReactElement {
  const { t, locale } = useT(); const loc = intlLocale(locale); // [2026-12-18 11:55 PM Võ Hoàng] PHASE-008 VFER-017 — số đếm trong câu theo ngôn ngữ (đóng góp)
  const ids = importActions(meta);
  const [s, setS] = useState<ImportState>({ ...emptyImportState(), ...initial });
  const set = (p: Partial<ImportState>) => setS((o) => ({ ...o, ...p }));
  const reading = useRef(0);
  const remembered = useRef<MapChoice | null>(null);
  const label = meta.label.toLowerCase();
  const fields = meta.form?.fields ?? [];
  const labels = Object.fromEntries(fields.map((f) => [f.name, f.label]));

  // n7: theo dõi việc nền (đọc lại mỗi 2 giây khi còn đổi; đóng sheet ⇒ dừng, chuông vẫn báo)
  useEffect(() => {
    if (!s.job || !jobView(s.job).poll) return;
    const id = setTimeout(() => { call('core.imports.get', { id: s.job!.id }).then((j) => set({ job: j }), () => undefined); }, 2000);
    return () => clearTimeout(id);
  }, [s.job]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (s.job && jobView(s.job).phase === 'done') onWritten?.({ count: s.job.written, at: new Date().toISOString() }); }, [s.job?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ids) return <aside className="bz-sheet bz-imp" role="dialog" aria-label={t('import.title', { label })}><div className="bz-state bz-forbidden" role="alert">{t('import.no_action')}</div></aside>;

  const afterRun = (r: Awaited<ReturnType<typeof runImport>>, fallbackStep: 1 | 2) => {
    if (r.kind === 'result') {
      const res = r.result;
      set({ busy: null, err: null, choice: r.choice, result: res, headers: headersOf(res), rows: mapRows({ columns: res.columns }, r.choice), step: fallbackStep === 1 ? 2 : 3 });
      return;
    }
    const v = r.view;
    if (v.kind === 'background') {
      set({ busy: null, err: null, mode: 'bg', bgRows: v.rows ?? null, choice: r.choice, rows: mapRows({ fields }, r.choice), step: 2 });
    } else if (v.kind === 'missing' || v.kind === 'mapping') {
      set({ busy: null, err: v, choice: r.choice, headers: v.headers ?? s.headers, rows: mapRows({ fields, missing: v.missing, headers: v.headers }, r.choice), step: 2 });
    } else set({ busy: null, err: v, step: fallbackStep });
  };

  const pick = async (f: File) => {
    const pre = precheckFile(f);
    if (!pre.ok) { set({ err: { kind: 'broken', message: t(`import.pre.${pre.reason}`), hint: t(pre.reason === 'too_large' ? 'import.hint.split' : 'import.hint.bad_type'), code: 'VALIDATION_ERROR', reason: pre.reason } }); return; }
    const mine = ++reading.current;
    set({ ...emptyImportState(), busy: 'reading' });
    const content = encodeFile(pre.format, new Uint8Array(await f.arrayBuffer()));
    if (mine !== reading.current) return; // đã huỷ
    const file: PickedFile = { name: f.name, format: pre.format, content, size: f.size };
    remembered.current ??= await loadRemembered(call, meta.entity);
    set({ file, busy: 'checking' });
    afterRun(await runImport(call, ids.run, file, remembered.current, true, t), 1);
  };
  const next = async () => {
    if (!s.file) return;
    const choice = buildMapping(s.rows);
    if (s.mode === 'bg') {
      set({ busy: 'starting', err: null });
      const r = await startBackground(call, ids.start, s.file, choice, s.autoWrite, t);
      if (r.kind === 'job') { set({ busy: null, job: r.job, step: 3 }); return; }
      if (r.view.kind === 'missing' || r.view.kind === 'mapping') set({ busy: null, err: r.view, headers: r.view.headers ?? s.headers, rows: mapRows({ fields, missing: r.view.missing, headers: r.view.headers }, choice) });
      else set({ busy: null, err: r.view });
      return;
    }
    set({ busy: 'checking', err: null });
    afterRun(await runImport(call, ids.run, s.file, choice, true, t), 2);
  };
  const write = async () => {
    if (!s.file || !s.result) return;
    set({ busy: 'writing', err: null });
    const r = await runImport(call, ids.run, s.file, s.choice, false, t);
    if (r.kind === 'error') { set({ busy: null, err: r.view }); return; }
    if (!r.result.written) { set({ busy: null, result: r.result }); return; } // dữ liệu đổi giữa lúc chạy thử và ghi ⇒ hiện lỗi mới, không ghi gì
    const at = new Date().toISOString();
    set({ busy: null, written: r.result.ok, step: 4 });
    onWritten?.({ count: r.result.ok, at });
  };
  const jobDo = (action: 'core.imports.cancel' | 'core.imports.write') => {
    if (!s.job) return;
    call(action, { id: s.job.id }).then((j) => set({ job: j, err: null }), (e) => set({ err: { kind: 'other', message: e?.message ?? t('import.err.unknown'), hint: null, code: e?.code ?? 'INTERNAL_ERROR' } }));
  };
  const template = () => call(ids.template, {}).then((r) => saveDownload(decodeDownload(r, 'mau-nhap.xlsx')), (e) => set({ err: { kind: 'other', message: e?.message ?? t('import.err.unknown'), hint: null, code: e?.code ?? 'INTERNAL_ERROR' } }));

  const steps = [t('import.step.pick'), t('import.step.map'), t('import.step.check'), t('import.step.write')];
  const errBox = s.err && (
    <div className={`bz-state ${s.err.kind === 'forbidden' ? 'bz-forbidden' : 'bz-error'}`} role="alert" data-kind={s.err.kind}>
      {s.err.message}{s.err.hint ? t('state.hint_suffix', { hint: s.err.hint }) : ''} <code className="bz-code">{s.err.code}{s.err.reason ? ` · ${s.err.reason}` : ''}</code>
    </div>
  );

  let body: ReactElement;
  let foot: ReactElement;
  if (s.step === 1) {
    body = <>
      <p className="bz-imp-target">{t('import.target', { label: meta.label })}</p>
      {s.busy ? <div className="bz-state bz-loading" role="status">{t(s.busy === 'reading' ? 'import.reading' : 'import.checking')} {t('import.nothing_written')}</div>
        : <label className="bz-imp-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void pick(f); }}>
            <b>{t('import.drop')}</b><span>{t('import.drop_types')}</span>
            <input type="file" accept=".xlsx,.csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); }} />
          </label>}
      <ul className="bz-imp-limits">
        <li>{t('import.limit.now', { rows: num(IMPORT_LIMITS.syncRows, { locale: loc }), mb: IMPORT_LIMITS.syncMb })}</li>
        <li>{t('import.limit.bg', { rows: num(IMPORT_LIMITS.bgRows, { locale: loc }), mb: IMPORT_LIMITS.bgMb })}</li>
        <li>{t('import.limit.cols', { cols: IMPORT_LIMITS.cols })}</li>
      </ul>
      {errBox}
      <p className="bz-hint">{t('import.note')}</p>
    </>;
    // [2026-12-09 09:50 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 bước 2b — nút chân sheet Nhập là ui-kit Btn (giữ bz-primary; busy của Btn khoá nút + aria-busy khi đang chạy)
    foot = <footer><Btn className="bz-imp-tpl" onClick={template}>{t('import.template')}</Btn>
      {s.busy ? <Btn onClick={() => { reading.current++; set({ busy: null }); }}>{t('common.cancel')}</Btn> : <Btn onClick={onClose}>{t('common.cancel')}</Btn>}</footer>;
  } else if (s.step === 2) {
    const blocked = mappingBlocked(s.rows);
    const unused = unusedHeaders(s.headers, s.rows);
    body = <>
      <p className="bz-imp-target">{t('import.file_line', { name: s.file?.name ?? '' })}</p>
      {s.mode === 'bg' && <div className="bz-imp-bg" role="status">
        <b>{s.bgRows ? t('import.bg.big', { rows: num(s.bgRows, { locale: loc }) }) : t('import.bg.big_unknown')}</b> {t('import.bg.bell')}
        <label><input type="checkbox" checked={s.autoWrite} onChange={(e) => set({ autoWrite: e.target.checked })} /> {t('import.bg.auto_write')}</label>
      </div>}
      {errBox}
      <div className="bz-imp-map">
        <table className="bz-table"><thead><tr><th>{t('import.map.field')}</th><th>{t('import.map.column')}</th><th>{t('import.map.how')}</th></tr></thead>
          <tbody>{s.rows.map((r) => (
            <tr key={r.field} data-how={r.how}>
              <td data-l={t('import.map.field')}>{r.label}{r.required ? <span className="bz-req" aria-label={t('import.map.required')}> *</span> : null}</td>
              <td data-l={t('import.map.column')}><select aria-label={t('import.map.pick_for', { label: r.label })} value={r.how === 'skip' ? '' : r.header ?? (r.how === 'auto' ? AUTO_PICK : '')}
                onChange={(e) => set({ err: null, rows: s.rows.map((x) => (x.field === r.field ? chooseColumn(x, e.target.value) : x)) })}>
                {r.how === 'auto' && !r.header && <option value={AUTO_PICK}>{t('import.map.auto_pending')}</option>}
                <option value="">{r.required ? t('import.map.choose') : t('import.map.skip')}</option>
                {[...new Set([...(r.header ? [r.header] : []), ...s.headers])].map((h) => <option key={h} value={h}>{h}</option>)}
              </select></td>
              <td data-l={t('import.map.how')}><span className="bz-badge" data-how={r.how}>{t(`import.how.${r.how}`)}</span></td>
            </tr>))}</tbody>
        </table>
        <aside className="bz-imp-unused"><b>{t('import.map.unused')}</b>{unused.length ? <ul>{unused.map((h) => <li key={h}>{h}</li>)}</ul> : <p className="bz-hint">{t('import.map.unused_none')}</p>}</aside>
      </div>
      {blocked.length > 0 && !s.err && <div className="bz-state bz-error" role="alert">{t('import.map.blocked', { fields: blocked.map((r) => r.label).join(', ') })}</div>}
      {s.busy && <div className="bz-state bz-loading" role="status">{t(s.busy === 'starting' ? 'import.bg.starting' : 'import.checking')} {t('import.nothing_written')}</div>}
    </>;
    foot = <footer><span className="bz-hint bz-imp-foot">{t('import.map.foot')}</span><Btn disabled={!!s.busy} onClick={() => set({ step: 1, err: null })}>{t('import.back')}</Btn>
      <Btn tone="primary" className="bz-primary" busy={!!s.busy} disabled={blocked.length > 0} onClick={() => void next()}>{s.mode === 'bg' ? t('import.bg.run') : t('import.next')}</Btn></footer>;
  } else if (s.step === 3 && s.mode === 'bg' && s.job) {
    const v = jobView(s.job);
    body = <>
      <p className="bz-imp-target">{t('import.file_line', { name: s.job.fileName })}</p>
      <div className="bz-imp-job" data-phase={v.phase} role="status">
        <b>{t(`import.job.${v.phase}`, { written: num(s.job.written, { locale: loc }), errors: num(s.job.errorCount, { locale: loc }), label })}</b>
        {v.percent !== null && v.poll && <progress max={100} value={v.percent} aria-label={t('import.job.progress', { done: num(v.phase === 'writing' ? s.job.written : s.job.checked, { locale: loc }), total: num(s.job.total, { locale: loc }) })} />}
        {v.poll && <span className="bz-hint">{t('import.job.progress', { done: num(v.phase === 'writing' ? s.job.written : s.job.checked, { locale: loc }), total: num(s.job.total, { locale: loc }) })} · {t('import.bg.bell')}</span>}
        {v.phase === 'errors' && <span className="bz-hint">{t('import.nothing_written_rule')}</span>}
      </div>
      {errBox}
    </>;
    foot = <footer>
      {v.canCancel && <Btn onClick={() => jobDo('core.imports.cancel')}>{t('import.job.cancel')}</Btn>}
      {v.phase === 'errors' && <Btn onClick={() => call('core.imports.errors', { id: s.job!.id }).then((r) => saveDownload(decodeDownload(r, 'loi-nhap.csv')), () => undefined)}>{t('import.errors_csv')}</Btn>}
      {v.phase === 'errors' && <Btn onClick={() => setS(emptyImportState())}>{t('import.again')}</Btn>}
      {v.phase === 'waiting' && <Btn tone="primary" className="bz-primary" onClick={() => jobDo('core.imports.write')}>{t('import.write', { count: num(s.job.total - s.job.errorCount, { locale: loc }) })}</Btn>}
      <Btn onClick={onClose}>{v.poll ? t('import.bg.close') : t('import.close')}</Btn>
    </footer>;
  } else if (s.step === 3 && s.result) {
    const r = s.result;
    const bad = r.errors.length;
    const cols = s.rows.filter((x) => x.header);
    body = <>
      <div className="bz-imp-nums">
        <span data-k="ok"><b>{num(r.ok, { locale: loc })}</b>{t('import.num.ok')}</span>
        <span data-k="bad"><b>{num(bad, { locale: loc })}</b>{t('import.num.bad')}</span>
        <span data-k="written"><b>0</b>{t('import.num.written')}</span>
      </div>
      {bad > 0 && <>
        <p className="bz-state bz-error" role="alert">{t('import.nothing_written_rule')}</p>
        <table className="bz-table bz-imp-errs"><thead><tr><th>{t('import.csv.row')}</th><th>{t('import.csv.field')}</th><th>{t('import.csv.error')}</th></tr></thead>
          <tbody>{r.errors.slice(0, 100).map((e, i) => <tr key={`${e.row}.${e.field}.${i}`}><td data-l={t('import.csv.row')}>{e.row}</td><td data-l={t('import.csv.field')}>{labels[e.field] ?? e.field}</td><td data-l={t('import.csv.error')}>{e.message}</td></tr>)}</tbody></table>
        {bad > 100 && <p className="bz-hint">{t('import.more_errors', { count: num(bad - 100, { locale: loc }) })}</p>}
      </>}
      {r.preview.length > 0 && <details className="bz-imp-preview" open={bad === 0}><summary>{t('import.preview', { count: r.preview.length })}</summary>
        <table className="bz-table"><thead><tr>{cols.map((c) => <th key={c.field}>{c.label}</th>)}</tr></thead>
          <tbody>{r.preview.map((p, i) => <tr key={i}>{cols.map((c) => <td key={c.field} data-l={c.label}>{p[c.field] == null ? '' : String(p[c.field])}</td>)}</tr>)}</tbody></table></details>}
      {errBox}
      {s.busy && <div className="bz-state bz-loading" role="status">{t('import.writing')}</div>}
    </>;
    foot = <footer><Btn disabled={!!s.busy} onClick={() => set({ step: 2, err: null })}>{t('import.back')}</Btn>
      {bad > 0 && <Btn onClick={() => saveDownload(decodeDownload({ filename: 'loi-nhap.csv', contentType: 'text/csv; charset=utf-8', content: errorsCsv(r.errors, labels, t), encoding: 'utf8' }))}>{t('import.errors_csv')}</Btn>}
      <Btn tone="primary" className="bz-primary" busy={s.busy === 'writing'} disabled={bad > 0 || r.ok === 0 || !!s.busy} onClick={() => void write()}>
        {bad > 0 ? t('import.write_blocked', { count: num(r.ok, { locale: loc }), errors: num(bad, { locale: loc }) }) : t('import.write', { count: num(r.ok, { locale: loc }) })}</Btn></footer>;
  } else {
    const n = s.written ?? s.job?.written ?? 0;
    body = <div className="bz-state bz-ok" role="status">{t('import.done', { count: num(n, { locale: loc }), label })}</div>;
    foot = <footer><Btn onClick={() => setS(emptyImportState())}>{t('import.another')}</Btn>
      <Btn tone="primary" className="bz-primary" onClick={onClose}>{t('import.view_new', { count: num(n, { locale: loc }) })}</Btn></footer>;
  }

  const reached = s.job && jobView(s.job).phase === 'done' ? 4 : s.step;
  return (
    <aside className="bz-sheet bz-imp" role="dialog" aria-label={t('import.title', { label })} data-step={reached} data-mode={s.mode} onKeyDown={(e) => { if (e.key === 'Escape' && !s.busy) onClose(); }}>
      <header><h2>{t('import.title', { label })}</h2><span className="bz-hint">{t('common.esc_hint')}</span></header>
      <ol className="bz-imp-steps" aria-label={t('import.steps')}>{steps.map((x, i) => (
        <li key={x} aria-current={i + 1 === reached ? 'step' : undefined} aria-disabled={i + 1 > reached || undefined} data-done={i + 1 < reached || undefined}>{i + 1}. {x}</li>
      ))}</ol>
      <div className="bz-fields">{body}</div>
      {foot}
    </aside>
  );
}
