// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-02 11:57 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G5 — màn "Cài đặt chung" (mockup f9, chủ duyệt 2026-11-28) vẽ từ sổ cài đặt của lõi (#241, #247):
//   "Đang xem ở bậc" (Đơn vị · Chi nhánh · Cá nhân), nhóm theo miền khoá, mỗi khoá: nhãn, khoá · lớp · bậc ghi đè · căn cứ, giá trị theo kiểu, nguồn giá trị.
//   Bậc Chi nhánh khoá: chưa có nguồn danh sách chi nhánh.
// [2026-12-03 12:21 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 — thêm "Sửa…" / "Lịch sử" theo mockup s1…s4 (chủ duyệt 2026-12-03, Q-S-1…3 theo đề xuất).
//   Dùng kèm <UiKitStyles /> + <SettingsStyles />.
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { Badge, Btn, Confirm, Sheet, State, type UiError } from './ui-kit.js';
import { styleEl } from './style-el.js';
// [2026-12-03 08:14 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 — chữ của màn Cài đặt qua useT() (khoá `shell`)
import { useT } from './i18n.js';
import { basisText, editInput, editProblems, editRules, groupSettings, historyRows, parseSettingInput, setError, settingInput, settingNote, settingSourceLabel, settingValueText, settingsError, vnToday,
  type EditDraft, type SettingItem, type SettingSource, type SettingVersion, type SettingView } from './settings-model.js';

/**
 * Props of `SettingsScreen`: `call`, current level `view` and `onView`, preloaded values and personal values, and a fixed `today` for tests.
 * @bizcity-role CTR UIX
 */
export interface SettingsScreenProps {
  call: Call;
  /** Bậc đang xem; app giữ trên URL (R-ROUTE). Thiếu ⇒ màn tự giữ, mặc định "tenant". */
  view?: SettingView; onView?: (v: SettingView) => void;
  /** Đọc sẵn core.settings.values (render máy chủ / test). */
  initial?: { items: SettingItem[] };
  /** Đọc sẵn giá trị bậc cá nhân (key ⇒ { value, source }). */
  initialPersonal?: Record<string, { value: unknown; source: SettingSource }>;
  // [2026-12-03 12:21 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 — ngày "hôm nay" cố định cho test (mặc định giờ Việt Nam)
  today?: string;
}

// [2026-12-03 08:14 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 — nhãn bậc / lý do khoá là khoá settings.view.*; mọi chữ của màn đi qua useT() (không provider ⇒ tiếng Việt như cũ)
const VIEWS: { id: SettingView; lock?: boolean }[] = [
  { id: 'tenant' },
  { id: 'branch', lock: true },
  { id: 'user' },
];

/**
 * Settings screen built from `core.settings.values`: pick a level (tenant, branch, personal), see settings grouped by domain with value and source, edit or view history.
 * @bizcity-role UIX POL
 */
export function SettingsScreen({ call, view: v0, onView, initial, initialPersonal, today }: SettingsScreenProps): ReactElement {
  const { t } = useT();
  // [2026-12-03 12:21 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 — sheet sửa / lịch sử của một khoá
  const [edit, setEdit] = useState<SettingItem | null>(null);
  const [hist, setHist] = useState<SettingItem | null>(null);
  const [own, setOwn] = useState<SettingView>(v0 ?? 'tenant');
  const view = v0 ?? own;
  const [data, setData] = useState<{ items: SettingItem[] } | null>(initial ?? null);
  const [err, setErr] = useState<UiError | null>(null);
  const [mine, setMine] = useState<Record<string, { value: unknown; source: SettingSource }> | null>(initialPersonal ?? null);
  const load = useCallback(() => {
    setErr(null); setData(null);
    call('core.settings.values', {}).then((r: { items: SettingItem[] }) => setData(r), (e: unknown) => setErr(settingsError(e, t)));
  }, [call, t]);
  useEffect(() => { if (!initial) load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // bậc cá nhân: giá trị hiệu lực cho người đang xem (lõi tự lấy userId của phiên) — mỗi khoá một lần đọc
  useEffect(() => {
    if (view !== 'user' || !data || mine) return;
    Promise.all(data.items.map((i) => call('core.settings.get', { key: i.key }).then((r: { value: unknown; source: SettingSource }) => [i.key, r] as const)))
      .then((pairs) => setMine(Object.fromEntries(pairs)), (e: unknown) => setErr(settingsError(e, t)));
  }, [view, data, mine, call, t]);
  const pick = (x: SettingView) => { if (onView) onView(x); else setOwn(x); };

  // [2026-12-03 08:14 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 — tiêu đề, bậc, bốn trạng thái, nút và dòng gợi ý qua khoá settings.*; tên khoá, mã quyền, nhãn khoá của sổ giữ nguyên
  const head = <header className="bz-set-head"><h3>{t('settings.title')}</h3><span className="bz-sp" />
    <div className="bz-set-views" role="tablist" aria-label={t('settings.view_at')}><small>{t('settings.view_at')}</small>
      {VIEWS.map((x) => <button key={x.id} type="button" role="tab" aria-selected={view === x.id} disabled={!!x.lock} title={x.lock ? t('settings.view.branch_lock') : undefined} className="bz-set-view" onClick={() => pick(x.id)}>{t(`settings.view.${x.id}`)}</button>)}
    </div></header>;
  if (err) return <div className="bz-set">{head}<State kind={err.code === 'FORBIDDEN' ? 'denied' : 'error'} error={err} action={<Btn onClick={load}>{t('common.retry')}</Btn>} /></div>;
  if (!data) return <div className="bz-set">{head}<State kind="loading" title={t('settings.loading')} /></div>;
  if (data.items.length === 0) return <div className="bz-set">{head}<State kind="empty" title={t('settings.empty')} desc={t('settings.empty_desc')} /></div>;
  if (view === 'user' && !mine) return <div className="bz-set">{head}<State kind="loading" title={t('settings.loading_mine')} /></div>;

  return <div className="bz-set" data-view={view}>{head}
    {groupSettings(data.items, t).map((g) => <section key={g.group} className="bz-card bz-set-group" aria-label={g.label}><h4>{g.label}</h4>
      <dl>{g.items.map((i) => {
        const cur = view === 'user' && mine?.[i.key] ? mine[i.key]! : { value: i.value, source: i.source };
        return <div key={i.key} className="bz-set-row" data-key={i.key}>
          <dt><b>{i.label}</b><small className="bz-mono">{settingNote(i, t)}</small></dt>
          <dd><span className="bz-set-val">{settingValueText(i.valueType, cur.value, t)}</span><small data-src={typeof cur.source === 'string' ? cur.source : cur.source.scope}>{settingSourceLabel(cur.source, view, t)}</small></dd>
          {/* [2026-12-03 12:21 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 — mockup s1: "Sửa…" theo canWrite (thiếu quyền ⇒ khoá, rê chuột thấy quyền cần) + "Lịch sử" */}
          <span className="bz-set-acts">
            {i.canWrite ? <Btn size="sm" onClick={() => setEdit(i)}>{t('settings.edit')}</Btn>
              : <Btn size="sm" disabled title={t('settings.need_perm', { extra: i.permission && i.permission !== 'settings:write' ? ` + ${i.permission}` : '' })}>{t('settings.edit')}</Btn>}
            <Btn size="sm" onClick={() => setHist(i)}>{t('settings.history')}</Btn></span>
        </div>;
      })}</dl></section>)}
    <p className="bz-hint">{t('settings.footer_hint')}</p>
    {edit && <SettingEditSheet call={call} item={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); setMine(null); load(); }} {...(today ? { today } : {})} />}
    {hist && <SettingHistorySheet call={call} item={hist} onClose={() => setHist(null)} {...(today ? { today } : {})} />}
  </div>;
}

// [2026-12-03 12:21 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 — mockup s1 / s2: sheet "Sửa cài đặt". Ô theo kiểu, Áp cho (đơn vị; chi nhánh khoá kèm lý do), Hiệu lực từ,
//   Lý do (bắt buộc lớp A / B — Q-S-1), Căn cứ (lớp A), Ảnh hưởng (usedBy). Lớp A ⇒ hộp xác nhận nói hậu quả + gõ lại mã khoá (Q-S-2). Lỗi lõi hiện trong sheet.
const rawOf = (valueType: string, v: unknown): unknown => {
  const k = settingInput(valueType).kind;
  if (k === 'string[]') return Array.isArray(v) ? v.join('\n') : '';
  if (k === 'int') return v === null || v === undefined ? '' : String(v);
  if (k === 'enum[]') return Array.isArray(v) ? v : [];
  return v ?? (k === 'bool' ? false : '');
};
/**
 * Sheet to edit one setting: typed value input, effective date, reason and legal basis, validated by the setting's class rules and saved via `core.settings.set`.
 * @bizcity-role UIX POL
 */
export function SettingEditSheet({ call, item, onClose, onSaved, today = vnToday() }: { call: Call; item: SettingItem; onClose: () => void; onSaved: () => void; today?: string }): ReactElement {
  // [2026-12-03 08:14 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 — mọi chữ của sheet sửa (nhãn, gợi ý, lỗi, hộp xác nhận lớp A) qua khoá settings.*
  const { t } = useT();
  const [d, setD] = useState<EditDraft>({ raw: rawOf(item.valueType, item.value), validFrom: today, reason: '', basis: { doc: '', article: '', clause: '', url: '' } });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [top, setTop] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const inp = settingInput(item.valueType, t);
  const rules = editRules(item.class, d.validFrom, today);
  const after = parseSettingInput(item.valueType, d.raw, t);
  const send = () => {
    setBusy(true); setTop(null);
    call('core.settings.set', editInput(item.key, item, d)).then(() => { setBusy(false); setConfirm(false); onSaved(); },
      (e: unknown) => { const x = setError(e, t); setBusy(false); setConfirm(false); if (x.field && ['value', 'validFrom', 'reason', 'basis'].includes(x.field)) setErrs({ [x.field]: x.message }); else setTop(x.message); });
  };
  const save = () => { const p = editProblems(item, d, today, t); setErrs(p); if (Object.keys(p).length) return; if (rules.confirmKey) setConfirm(true); else send(); };
  const set = (patch: Partial<EditDraft>) => { setD({ ...d, ...patch }); setErrs({}); };
  const fieldErr = (k: string) => errs[k] ? <small className="bz-set-err" role="alert">{errs[k]}</small> : null;
  return <>
    <Sheet open title={t('settings.edit.title', { label: item.label })} busy={busy} error={top} onClose={onClose}
      footer={<><span className="bz-hint bz-sp bz-set-foot">{t('settings.edit.foot')}</span><Btn disabled={busy} onClick={onClose}>{t('common.cancel')}</Btn>
        <Btn tone="primary" busy={busy} disabled={inp.kind === 'readonly'} onClick={save}>{rules.confirmKey ? t('settings.edit.save_confirm') : t('settings.edit.save')}</Btn></>}>
      <div className="bz-set-form">
        <dl className="bz-set-kv"><dt>{t('settings.edit.key')}</dt><dd className="bz-mono">{item.key}</dd>{item.class && <><dt>{t('settings.edit.class')}</dt><dd>{item.class} — {CLASS_KEY[item.class] ? t(CLASS_KEY[item.class]!) : undefined}</dd></>}
          <dt>{t('settings.edit.current')}</dt><dd><b>{settingValueText(item.valueType, item.value, t)}</b> <small>{settingSourceLabel(item.source, 'tenant', t)}</small></dd></dl>
        <label className="bz-set-f">{t('settings.edit.new_value')}
          {inp.kind === 'bool' ? <span className="bz-set-bool">{[true, false].map((b) => <label key={String(b)}><input type="radio" name="bz-set-bool" checked={d.raw === b} onChange={() => set({ raw: b })} disabled={busy} /> {b ? t('settings.value.on') : t('settings.value.off')}</label>)}</span>
            : inp.kind === 'enum' ? <select value={String(d.raw ?? '')} onChange={(e) => set({ raw: e.target.value })} disabled={busy}>{inp.options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
            : inp.kind === 'enum[]' ? <span className="bz-set-bool">{inp.options.map((o) => { const a = (d.raw as string[]) ?? []; return <label key={o}><input type="checkbox" checked={a.includes(o)} disabled={busy} onChange={(e) => set({ raw: e.target.checked ? [...a, o] : a.filter((x) => x !== o) })} /> {o}</label>; })}</span>
            : inp.kind === 'int' ? <input inputMode="numeric" value={String(d.raw ?? '')} onChange={(e) => set({ raw: e.target.value })} disabled={busy} />
            : inp.kind === 'string[]' ? <textarea rows={4} value={String(d.raw ?? '')} onChange={(e) => set({ raw: e.target.value })} disabled={busy} placeholder={t('settings.edit.lines_placeholder')} />
            : inp.kind === 'string' ? <input value={String(d.raw ?? '')} onChange={(e) => set({ raw: e.target.value })} disabled={busy} />
            : <span className="bz-hint">{inp.why}</span>}
          {fieldErr('value')}</label>
        <div className="bz-set-f">{t('settings.edit.apply_to')}
          <label className="bz-set-scope"><input type="radio" checked readOnly /> {t('settings.edit.whole_tenant')}</label>
          <label className="bz-set-scope bz-set-locked"><input type="radio" disabled /> {t('settings.edit.one_branch')} <small>— {item.scopes.includes('branch') ? t('settings.edit.branch_lock') : t('settings.edit.tenant_only')}</small></label></div>
        <label className="bz-set-f">{t('settings.edit.valid_from')}<input type="date" value={d.validFrom} onChange={(e) => set({ validFrom: e.target.value })} disabled={busy} />
          <small className="bz-hint">{d.validFrom > today ? t('settings.edit.future') : d.validFrom < today ? t('settings.edit.past') : t('settings.edit.today')}</small>{fieldErr('validFrom')}</label>
        <label className="bz-set-f">{t('settings.edit.reason')} {rules.reasonRequired ? '*' : <small>{item.class ? t('settings.edit.reason_optional', { cls: item.class }) : t('settings.edit.reason_optional_any')}</small>}<textarea rows={2} maxLength={500} value={d.reason} onChange={(e) => set({ reason: e.target.value })} disabled={busy} />{fieldErr('reason')}</label>
        {rules.basisRequired && <div className="bz-set-f">{t('settings.edit.basis')} <small>{t('settings.edit.basis_class')}</small>
          <span className="bz-set-basis"><input placeholder={t('settings.edit.basis_doc')} value={d.basis.doc} onChange={(e) => set({ basis: { ...d.basis, doc: e.target.value } })} disabled={busy} />
            <input placeholder={t('settings.edit.basis_article')} value={d.basis.article} onChange={(e) => set({ basis: { ...d.basis, article: e.target.value } })} disabled={busy} />
            <input placeholder={t('settings.edit.basis_clause')} value={d.basis.clause} onChange={(e) => set({ basis: { ...d.basis, clause: e.target.value } })} disabled={busy} /></span>
          <input placeholder={t('settings.edit.basis_url')} value={d.basis.url} onChange={(e) => set({ basis: { ...d.basis, url: e.target.value } })} disabled={busy} />{fieldErr('basis')}</div>}
        <p className="bz-set-imp"><b>{t('settings.edit.impact')}</b> — {item.usedBy.length ? <>{t('settings.edit.used_by')} {item.usedBy.map((u) => <span key={u.kind + u.ref} className="bz-mono">{u.ref} </span>)}</> : t('settings.edit.used_by_none')}</p>
      </div>
    </Sheet>
    <Confirm open={confirm} title={t('settings.confirm.title', { label: item.label })} busy={busy} typeToConfirm={item.key} confirmLabel={t('settings.confirm.label')}
      consequence={<><b>{settingValueText(item.valueType, item.value, t)} → {'value' in after ? settingValueText(item.valueType, after.value, t) : '?'}</b>{t('settings.confirm.effective')}<b>{dmy(d.validFrom)}</b>{t('settings.confirm.for')}<b>{t('settings.confirm.whole_tenant')}</b>{t('settings.confirm.consequence')}</>}
      onCancel={() => setConfirm(false)} onConfirm={send} />
  </>;
}
// [2026-12-03 08:14 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 — tên lớp A / B / C là khoá settings.class.*
const CLASS_KEY: Record<string, string> = { A: 'settings.class.a', B: 'settings.class.b', C: 'settings.class.c' };
const dmy = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? `${m[3]}/${m[2]}/${m[1]}` : iso; };

// [2026-12-03 12:21 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 — mockup s3: sheet "Lịch sử" (core.settings.history), đánh dấu đang áp / sắp hiệu lực, bốn trạng thái
/**
 * Sheet listing the version history of one setting from `core.settings.history`, marking the active and upcoming versions, with loading, error and empty states.
 * @bizcity-role UIX POL
 */
export function SettingHistorySheet({ call, item, onClose, today = vnToday(), initial }: { call: Call; item: SettingItem; onClose: () => void; today?: string; initial?: SettingVersion[] | { error: unknown } }): ReactElement {
  // [2026-12-03 08:14 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 — chữ của sheet Lịch sử (tiêu đề, cột, dấu đang áp / sắp hiệu lực, bốn trạng thái) qua khoá settings.hist.*
  const { t } = useT();
  const [res, setRes] = useState<SettingVersion[] | { error: unknown } | null>(initial ?? null);
  const load = useCallback(() => { setRes(null); call('core.settings.history', { key: item.key }).then((r: { items: SettingVersion[] }) => setRes(r.items), (e: unknown) => setRes({ error: e })); }, [call, item.key]);
  useEffect(() => { if (!initial) load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const err = res && !Array.isArray(res) ? settingsError(res.error, t) : null;
  return <Sheet open title={t('settings.hist.title', { label: item.label })} onClose={onClose} footer={<><span className="bz-hint bz-sp">{t('settings.hist.foot')}</span><Btn onClick={onClose}>{t('ui.close')}</Btn></>}>
    <p className="bz-hint bz-mono">{item.key}{item.class ? t('settings.hist.class', { cls: item.class }) : ''}</p>
    {res === null ? <State kind="loading" title={t('settings.hist.loading')} />
      : err ? <State kind={err.code === 'FORBIDDEN' ? 'denied' : 'error'} error={{ ...err, message: err.code === 'FORBIDDEN' ? t('settings.hist.forbidden') : err.message }} action={err.code === 'FORBIDDEN' ? undefined : <Btn onClick={load}>{t('common.retry')}</Btn>} />
      : (res as SettingVersion[]).length === 0 ? <State kind="empty" title={t('settings.hist.empty')} desc={t('settings.hist.empty_desc', { value: settingValueText(item.valueType, item.default === null ? null : safeJson(item.default), t) })} />
      : <div className="bz-set-scroll"><table className="bz-set-hist"><thead><tr><th>{t('settings.hist.col.version')}</th><th>{t('settings.hist.col.value')}</th><th>{t('settings.hist.col.valid_from')}</th><th>{t('settings.hist.col.scope')}</th><th>{t('settings.hist.col.by')}</th><th>{t('settings.hist.col.reason')}</th><th>{t('settings.hist.col.basis')}</th></tr></thead>
        <tbody>{historyRows(res as SettingVersion[], today).map((v) => <tr key={`${v.scope}:${v.scopeId}:${v.version}`} data-mark={v.mark ?? undefined}>
          <td>{v.version}{v.mark === 'current' ? <Badge tone="success">{t('settings.hist.current')}</Badge> : v.mark === 'upcoming' ? <Badge tone="warning">{t('settings.hist.upcoming')}</Badge> : null}</td>
          <td><b>{settingValueText(item.valueType, v.value, t)}</b></td><td>{dmy(v.validFrom)}</td><td>{v.scope === 'tenant' ? t('settings.edit.whole_tenant') : `${v.scope} ${v.scopeId}`}</td>
          <td>{v.by} · {new Date(v.at).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</td><td>{v.reason ?? '—'}</td><td>{basisText(v.basis)}</td></tr>)}</tbody></table></div>}
  </Sheet>;
}
const safeJson = (s: string): unknown => { try { return JSON.parse(s); } catch { return s; } };

/**
 * CSS riêng (chỉ token, không dấu nháy, không mã màu).
 * @bizcity-role UIX
 */
export const SETTINGS_CSS = `
.bz-set{display:grid;gap:var(--space-4);font-family:var(--font-sans);color:var(--foreground);min-width:0}
.bz-set-head{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2)}.bz-set-head h3{margin:0}
.bz-set-views{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-1)}.bz-set-views small{color:var(--muted-foreground);margin-right:var(--space-1)}
.bz-set-view{font:inherit;font-size:var(--fs-sm);padding:var(--space-1) var(--space-3);border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--card);color:var(--foreground);cursor:pointer}
.bz-set-view[aria-selected=true]{background:var(--primary);border-color:var(--primary);color:var(--primary-foreground)}.bz-set-view:disabled{opacity:.5;cursor:not-allowed}
.bz-set-group{display:grid;gap:var(--space-2);padding:var(--space-3) var(--space-4)}.bz-set-group h4{margin:0;font-size:var(--fs-sm);color:var(--muted-foreground);text-transform:uppercase;letter-spacing:.04em}
.bz-set-group dl{margin:0;display:grid}
.bz-set-row{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) auto;align-items:center;gap:var(--space-3);padding:var(--space-2) 0;border-top:1px solid var(--border)}.bz-set-row:first-child{border-top:0}
.bz-set-row dt,.bz-set-row dd{margin:0;display:grid;gap:2px;min-width:0}.bz-set-row small{color:var(--muted-foreground);font-size:var(--fs-xs);overflow-wrap:anywhere}
.bz-set-val{font-weight:600;overflow-wrap:anywhere}
.bz-set-acts{display:flex;gap:var(--space-1);flex-wrap:wrap}
.bz-set-form{display:grid;gap:var(--space-3)}.bz-set-kv{display:grid;grid-template-columns:90px 1fr;gap:2px var(--space-3);margin:0;font-size:var(--fs-sm)}.bz-set-kv dt{color:var(--muted-foreground)}.bz-set-kv dd{margin:0}
.bz-set-f{display:grid;gap:var(--space-1);font-size:var(--fs-sm);font-weight:600}.bz-set-f input,.bz-set-f select,.bz-set-f textarea{font:inherit;font-weight:400;padding:var(--space-2);border:1px solid var(--input);border-radius:var(--radius-sm);background:var(--card);color:var(--foreground)}
.bz-set-bool{display:flex;flex-wrap:wrap;gap:var(--space-3);font-weight:400}.bz-set-scope{display:flex;gap:var(--space-2);align-items:center;font-weight:400}.bz-set-locked{color:var(--muted-foreground)}
.bz-set-basis{display:grid;grid-template-columns:2fr 1fr 1fr;gap:var(--space-2)}.bz-set-err{color:var(--destructive);font-weight:400}
.bz-set-imp{margin:0;font-size:var(--fs-sm);padding:var(--space-2) var(--space-3);border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--muted)}
.bz-set-scroll{overflow-x:auto}.bz-set-hist{width:100%;border-collapse:collapse;font-size:var(--fs-sm)}.bz-set-hist th,.bz-set-hist td{text-align:left;padding:var(--space-2);border-top:1px solid var(--border);vertical-align:top}.bz-set-hist th{color:var(--muted-foreground)}
.bz-set-hist tr[data-mark=current]{background:var(--success-soft)}.bz-set-hist .bz-badge{margin-left:var(--space-1)}
@media (max-width:640px){.bz-set-row{grid-template-columns:1fr}.bz-set-basis{grid-template-columns:1fr}.bz-set-foot{display:none}}
`;
/**
 * Inject the settings screen CSS (`SETTINGS_CSS`) once per page via `styleEl`.
 * @bizcity-role UIX
 */
export function SettingsStyles(): ReactElement { return styleEl('settings', SETTINGS_CSS); }
