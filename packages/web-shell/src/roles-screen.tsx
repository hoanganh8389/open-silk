// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 06:55 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5a — màn "Vai & quyền" mặc định của lõi (mockup u5, chủ duyệt 2026-12-07), phần CHỈ XEM:
//   cột trái danh sách vai (liên kết thật, vai đang xem trên URL), bên phải ma trận quyền của vai đó nhóm theo module với cột Rủi ro · Từ vai gốc · Cho · Cấm,
//   lọc Tất cả / Chỉ khác vai gốc / Rủi ro cao + tìm quyền (trên URL). Bốn trạng thái. Sửa / tạo / ngừng vai: lát u5b · u5c.
// Dùng:
//   <RolesScreen call={call} search={location.search} onSearch={(s) => navigate(`/vai${s}`)} hrefBase="/vai" />
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { Badge, Btn, Confirm, Loading, PageHeader, Search, Sheet, State, Tabs, toUiError } from './ui-kit.js';
import { Field } from './form-kit.js';
import { useT } from './i18n.js';
import { styleEl } from './style-el.js';
import { loadKind, type LockProblem } from './lock-model.js';
import {
  MATRIX_VIEWS, filterMatrix, groupByModule, isDiff, matrixCells, parseRolesUrl, roleGroup, roleTag, rolesUrl, sortRoles, toRoleDetail,
  type MatrixRow, type RoleDetail, type RoleSummary, type RolesUrl,
} from './roles-model.js';
// [2026-12-08 07:03 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5b — sửa vai riêng theo R-CONFIG-MATRIX: bấm ô chỉ đánh dấu, ô khoá có lý do, thanh "N thay đổi", sheet trước → sau rồi lưu một lần
import { ProblemBox } from './account-sheets.js';
import {
  cellLock, changeCount, changeLines, roleLock, runSave, saveProblems, toggleCell, updateInput, type EditCol, type MatrixEdits,
} from './roles-edit-model.js';
// [2026-12-08 07:17 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5c — "＋ Tạo vai…" ở đầu danh sách, "Ngừng dùng…" ở đầu vai riêng; tạo xong mở ngay vai mới (URL) để Cho / Cấm
import { archiveLock } from './roles-create-model.js';
import { ArchiveRoleSheet, CreateRoleSheet } from './roles-sheets.js';

type Err = { code?: string; message?: string; details?: Record<string, unknown>; requestId?: string } | null;

/**
 * Props of `RolesScreen`: `call`, URL `search` and `onSearch`, link base, sign-in callback, `canWrite`, history link builder and preloaded state for rendering.
 * @bizcity-role CTR UIX GRD
 */
export interface RolesScreenProps {
  call: Call;
  /** Chuỗi tìm của URL (`?role=…&view=…&q=…`). */ search: string;
  /** Đổi vị trí ⇒ app điều hướng (đổi vai: push; đổi lọc / chữ tìm: replace). */ onSearch: (next: string, how: 'push' | 'replace') => void;
  /** Đường dẫn của màn để dựng liên kết thật cho từng vai (mặc định chỉ chuỗi tìm). */ hrefBase?: string;
  onSignIn?: () => void;
  /** Có quyền users:write? Không ⇒ ma trận chỉ xem. Mặc định có (lõi vẫn kiểm). */ canWrite?: boolean;
  /** Có sẵn (vẽ ở máy chủ / test). */ initialRoles?: RoleSummary[] | { error: Err }; initialDetail?: unknown | { error: Err };
  /** Thay đổi đã đánh dấu có sẵn (test). */ initialEdits?: MatrixEdits; initialSaveOpen?: boolean; initialProblem?: LockProblem & { reload?: boolean };
  /** Mở sẵn sheet tạo vai / ngừng dùng vai (test). */ initialCreateOpen?: boolean; initialArchiveOpen?: boolean;
  // [2026-12-08 08:05 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6b — liên kết thật tới Lịch sử vai của vai đang xem (R-ROUTE)
  /** Đường dẫn màn Lịch sử vai lọc theo một vai (vd `(k) => '/vai/lich-su?role=' + k`). Thiếu ⇒ không có nút. */ historyHref?: (roleKey: string) => string;
}

const isErr = (v: unknown): v is { error: Err } => !!v && typeof v === 'object' && 'error' in (v as object);

/**
 * Roles & permissions screen: role list and selected role's permission matrix driven by the URL, with edits saved via a reason sheet, plus create and archive role sheets.
 * @bizcity-role UIX GRD
 */
export function RolesScreen({ call, search, onSearch, hrefBase = '', onSignIn, canWrite = true, initialRoles, initialDetail, initialEdits, initialSaveOpen, initialProblem, initialCreateOpen, initialArchiveOpen, historyHref }: RolesScreenProps): ReactElement {
  const { t } = useT();
  const url = parseRolesUrl(search);
  const [roles, setRoles] = useState<RoleSummary[] | null>(initialRoles && !isErr(initialRoles) ? initialRoles : null);
  const [error, setError] = useState<Err>(isErr(initialRoles) ? initialRoles.error : null);
  const [detail, setDetail] = useState<RoleDetail | null>(initialDetail && !isErr(initialDetail) ? toRoleDetail(initialDetail) : null);
  const [detailErr, setDetailErr] = useState<Err>(isErr(initialDetail) ? initialDetail.error : null);
  const [tick, setTick] = useState(0);
  const sorted = useMemo(() => sortRoles(roles ?? []), [roles]);
  const current = url.role ?? sorted[0]?.key ?? null;
  const labelOf = (k: string) => roles?.find((r) => r.key === k)?.label ?? k;
  const [edits, setEdits] = useState<MatrixEdits>(initialEdits ?? {});
  const [name, setName] = useState<string | null>(null);
  const [saveOpen, setSaveOpen] = useState(!!initialSaveOpen);
  const [reason, setReason] = useState('');
  const [shown, setShown] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<(LockProblem & { reload?: boolean }) | null>(initialProblem ?? null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ key: string; text: string } | null>(null);
  const [createOpen, setCreateOpen] = useState(!!initialCreateOpen);
  const [archiveOpen, setArchiveOpen] = useState(!!initialArchiveOpen);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const [drop, setDrop] = useState(false);
  const reset = () => { setEdits({}); setName(null); setSaveOpen(false); setReason(''); setShown({}); setProblem(null); };
  useEffect(() => { if (!initialEdits) reset(); setNote((n) => (n && n.key === current ? n : null)); }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (initialRoles && tick === 0) return;
    let live = true;
    setError(null);
    call('core.roles.list', {}).then((r) => { if (live) setRoles(Array.isArray(r?.roles) ? r.roles : []); }, (e) => { if (live) { setRoles(null); setError(e ?? { message: t('roles.load_failed') }); } });
    return () => { live = false; };
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!current || (initialDetail && tick === 0 && (isErr(initialDetail) || toRoleDetail(initialDetail).key === current))) return;
    let live = true;
    setDetailErr(null); if (detail?.key !== current) setDetail(null);
    call('core.roles.get', { key: current }).then((r) => { if (live) setDetail(toRoleDetail(r)); }, (e) => { if (live) setDetailErr(e ?? { message: t('roles.load_failed') }); });
    return () => { live = false; };
  }, [current, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (next: Partial<RolesUrl>, how: 'push' | 'replace') => onSearch(rolesUrl({ ...url, ...next }), how);
  const failed = (e: NonNullable<Err>) => {
    const k = loadKind(e); const ue = toUiError(e) ?? { message: t('roles.load_failed') };
    if (k === 'denied') return <State kind="denied" title={t('roles.denied_title')} desc={t('users.denied_desc')} error={{ message: ue.message, code: ue.code, requestId: ue.requestId }} />;
    if (k === 'session') return <State kind="error" title={t('users.session_title')} desc={t('users.session_desc')} error={ue} action={onSignIn ? <Btn tone="primary" data-act="sign-in" onClick={onSignIn}>{t('users.sign_in_again')}</Btn> : undefined} />;
    if (e.code === 'NOT_FOUND') return <State kind="empty" title={t('roles.not_found')} desc={t('roles.not_found_desc')} />;
    return <State kind="error" title={t('roles.load_failed')} desc={ue.message} error={{ ...ue, hint: ue.hint ?? t('users.error_hint') }} action={<Btn onClick={() => setTick((n) => n + 1)}>{t('users.retry')}</Btn>} />;
  };

  if (error) return <section className="bz-roles"><PageHeader title={t('roles.title')} />{failed(error)}</section>;
  if (!roles) return <section className="bz-roles"><PageHeader title={t('roles.title')} /><Loading text={t('roles.loading')} /></section>;

  const labelChanged = !!detail && name !== null && name.trim() !== detail.label;
  const count = changeCount(edits, labelChanged);
  const editable = !!detail && canWrite && !roleLock(detail);
  const pick = (key: string) => { if (count > 0) setLeaveTo(key); else go({ role: key }, 'push'); };
  const save = async () => {
    if (!detail) return;
    const label = name ?? detail.label;
    const p = saveProblems(label, reason);
    if (Object.keys(p).length) { setShown(p); return; }
    setBusy(true); setProblem(null);
    const r = await runSave(call, updateInput(detail, edits, label, reason), t);
    setBusy(false);
    if (!r.ok) { setProblem(r.problem); return; }
    const d = toRoleDetail(r.role);
    setDetail(d); reset();
    setRoles((xs) => xs?.map((x) => (x.key === d.key ? { ...x, label: d.label, version: d.version } : x)) ?? xs);
    setNote({ key: d.key, text: t('roles.saved', { version: d.version ?? '' }) });
  };
  const created = (role: unknown) => {
    const d = toRoleDetail(role);
    const { rules: _r, permissions: _p, ...sum } = d;
    setRoles((xs) => [...(xs ?? []).filter((x) => x.key !== d.key), sum]);
    setDetail(d); setDetailErr(null);
    setNote({ key: d.key, text: t('rolecreate.done') });
    go({ role: d.key, view: 'all', q: '' }, 'push');
  };
  const archived = (role: unknown) => {
    const d = toRoleDetail(role);
    setDetail(d); reset();
    setRoles((xs) => xs?.map((x) => (x.key === d.key ? { ...x, isActive: false, version: d.version } : x)) ?? xs);
    setNote({ key: d.key, text: t('rolearchive.done', { version: d.version ?? '' }) });
  };
  const cell = (d: RoleDetail, r: MatrixRow, col: EditCol, denyOn: boolean) => {
    const lock = cellLock(d, r, col);
    const on = col === 'allow' ? edits[r.key]?.allow ?? r.from === 'allow' : denyOn;
    const pending = edits[r.key]?.[col] !== undefined;
    const cls = !on ? 'bz-roles-none' : col === 'deny' ? 'bz-roles-deny' : denyOn ? 'bz-roles-off' : 'bz-roles-on';
    const mark = on ? (col === 'deny' ? '✕' : '✔') : '—';
    const why = lock ? t(lock.why, { rule: lock.rule ?? '' }) : col === 'deny' && r.deniedBy && !pending ? t('roles.denied_by', { rule: r.deniedBy }) : undefined;
    return <td data-cell={col} data-pending={pending || undefined}>
      {editable ? <button type="button" className={`bz-roles-tg ${cls}`} aria-pressed={on} disabled={!!lock || busy} title={why ?? t(`roles.toggle_${col}`, { perm: r.label })}
        aria-label={`${t(`roles.col_${col}`)} · ${r.label}`} onClick={() => { setEdits((e) => toggleCell(e, d.rules, r.key, col)); setNote(null); }}>{mark}</button>
        : <span className={cls} title={why} aria-label={why ?? t(on ? 'roles.yes' : 'roles.no')}>{mark}</span>}
    </td>;
  };

  let right: ReactElement;
  if (detailErr) right = failed(detailErr);
  else if (!current) right = <State kind="empty" title={t('roles.none')} />;
  else if (!detail || detail.key !== current) right = <Loading text={t('roles.loading_one')} />;
  else {
    const rows = filterMatrix(detail.permissions, url.view, url.q);
    const diff = detail.permissions.filter(isDiff).length;
    const high = detail.permissions.filter((r) => r.risk === 'high').length;
    const tenant = detail.type === 'tenant';
    right = <section className="bz-roles-detail" aria-label={detail.label} data-role={detail.key} data-type={detail.type}>
      <header className="bz-roles-head">
        <h2>{labelChanged ? (name ?? '').trim() : detail.label}</h2>
        <small>{tenant ? t('roles.head_tenant', { key: detail.key, version: detail.version ?? 1 }) : roleTag(detail, t, labelOf)}</small>
        {!detail.isActive && <Badge tone="warning">{t('roles.archived')}</Badge>}
        {historyHref && <a className="bz-btn bz-btn-sm" data-act="history" href={historyHref(detail.key)}>{t('roles.history')}</a>}
        {tenant && canWrite && !archiveLock(detail) && <Btn size="sm" tone="danger" data-act="archive" disabled={count > 0 || busy}
          title={count > 0 ? t('roles.archive_pending') : undefined} onClick={() => setArchiveOpen(true)}>{t('roles.archive')}</Btn>}
      </header>
      {tenant ? <dl className="bz-roles-facts">
        {editable && <><dt><label htmlFor="bz-roles-name">{t('roles.name')}</label></dt><dd><input id="bz-roles-name" value={name ?? detail.label} maxLength={120} onChange={(e) => { setName(e.target.value); setNote(null); }} /></dd></>}
        <dt>{t('roles.base')}</dt><dd>{detail.baseRole ? labelOf(detail.baseRole) : t('roles.no_base')}</dd>
        <dt>{t('roles.kind')}</dt><dd>{t(`roles.kind_${detail.kind}`)}</dd>
        <dt>{t('roles.holders')}</dt><dd>{t('roles.holders_n', { count: detail.holders, assignments: detail.assignments })}</dd>
      </dl> : <p className="bz-roles-note">{t(detail.key === 'owner' ? 'roles.note_owner' : 'roles.note_system')}</p>}
      {tenant && !detail.isActive && <p className="bz-roles-note">{t('roles.lock_archived')}</p>}
      {tenant && detail.isActive && !canWrite && <p className="bz-roles-note">{t('users.need_write')}</p>}
      {note && note.key === detail.key && <div className="bz-state bz-ok" role="status">{note.text}</div>}
      <div className="bz-roles-tools">
        <Tabs value={url.view} onChange={(v) => go({ view: v as RolesUrl['view'] }, 'replace')}
          items={MATRIX_VIEWS.map((v) => ({ id: v, label: t(`roles.view_${v}`), ...(v === 'diff' ? { count: diff } : v === 'high' ? { count: high } : {}) }))} />
        <Search value={url.q} onChange={(q) => go({ q }, 'replace')} placeholder={t('roles.find')} />
      </div>
      {rows.length === 0 ? <State kind="empty" title={t('roles.matrix_empty')} desc={t(url.q || url.view !== 'all' ? 'roles.matrix_empty_filtered' : 'roles.matrix_empty_desc')} /> :
        <table className="bz-roles-matrix">
          <thead><tr><th>{t('roles.col_perm')}</th><th>{t('roles.col_risk')}</th><th>{t(tenant ? 'roles.col_from_base' : 'roles.col_from_role')}</th>{tenant && <><th>{t('roles.col_allow')}</th><th>{t('roles.col_deny')}</th></>}</tr></thead>
          {groupByModule(rows).map((g) => <tbody key={g.module} data-module={g.module}>
            <tr className="bz-roles-mod"><th colSpan={tenant ? 5 : 3} scope="colgroup">{t(`roles.module.${g.module}`) === `roles.module.${g.module}` ? g.module : t(`roles.module.${g.module}`)}</th></tr>
            {g.rows.map((r) => {
              const c = matrixCells(r);
              const denyOn = edits[r.key]?.deny ?? !!c.deny;
              return <tr key={r.key} data-perm={r.key} data-granted={r.granted || undefined} data-pending={edits[r.key] ? true : undefined}>
              <td><b>{r.label}</b><code>{r.key}</code></td>
              <td>{r.risk === 'high' ? <Badge tone="danger">{t('roles.risk_high')}</Badge> : <span className="bz-roles-low">{t('roles.risk_low')}</span>}</td>
              <td data-cell="from">{c.fromRole ? <span className={denyOn ? 'bz-roles-off' : 'bz-roles-on'} aria-label={t('roles.yes')}>✔</span> : <span aria-label={t('roles.no')}>—</span>}</td>
              {tenant && <>{cell(detail, r, 'allow', denyOn)}{cell(detail, r, 'deny', denyOn)}</>}
            </tr>; })}
          </tbody>)}
        </table>}
      <p className="bz-roles-note">{t('roles.rules_note')}</p>
      {count > 0 && <div className="bz-roles-bar" role="region" aria-label={t('roles.pending', { count })}>
        <span>{t('roles.pending', { count })}</span>
        <Btn data-act="discard" onClick={() => setDrop(true)}>{t('roles.discard')}</Btn>
        <Btn tone="primary" data-act="review" onClick={() => { setSaveOpen(true); setProblem(null); }}>{t('roles.review')}</Btn>
      </div>}
      {saveOpen && <SaveSheet d={detail} edits={edits} name={name ?? detail.label} labelChanged={labelChanged} reason={reason} shown={shown} problem={problem} busy={busy}
        onReason={(v) => { setReason(v); setShown({}); }} onClose={() => setSaveOpen(false)} onSave={save}
        onReload={() => { reset(); setTick((n) => n + 1); }} />}
      <ArchiveRoleSheet open={archiveOpen} call={call} role={detail} onClose={() => setArchiveOpen(false)} onDone={archived} />
    </section>;
  }

  return (
    <section className="bz-roles" data-view={url.view}>
      <PageHeader title={t('roles.title')} subtitle={t('roles.subtitle')} />
      <div className="bz-roles-body">
        <nav className="bz-roles-list" aria-label={t('roles.list')}>
          {canWrite && <Btn size="sm" data-act="create-role" onClick={() => setCreateOpen(true)}>{t('roles.create')}</Btn>}
          {sorted.length === 0 ? <p className="bz-roles-note">{t('roles.none')}</p> : <ul>{sorted.map((r) => (
            <li key={r.key} data-group={roleGroup(r)}>
              <a href={`${hrefBase}${rolesUrl({ ...url, role: r.key })}`} aria-current={r.key === current ? 'page' : undefined}
                onClick={(e) => { if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); pick(r.key); }}>
                <span><b>{r.label}</b><small>{roleTag(r, t, labelOf)}</small></span>
                <span className="bz-roles-n" title={t('roles.holders_title')}>{r.holders}</span>
              </a>
            </li>))}</ul>}
          <p className="bz-roles-note">{t('roles.system_note')}</p>
        </nav>
        {right}
      </div>
      <Confirm open={!!leaveTo || drop} danger={false} title={t('roles.leave_title', { count })} consequence={t('roles.leave_body')} confirmLabel={t('roles.discard')}
        onConfirm={() => { const to = leaveTo; setLeaveTo(null); setDrop(false); reset(); if (to) go({ role: to }, 'push'); }} onCancel={() => { setLeaveTo(null); setDrop(false); }} />
      <CreateRoleSheet open={createOpen} call={call} roles={roles} onClose={() => setCreateOpen(false)} onDone={created} />
    </section>
  );
}

/** Hộp "Xem & lưu": trước → sau từng ô (rủi ro cao cảnh báo), đổi tên, lý do, hậu quả (phiên bản mới, người giữ tính lại quyền). */
function SaveSheet({ d, edits, name, labelChanged, reason, shown, problem, busy, onReason, onClose, onSave, onReload }: {
  d: RoleDetail; edits: MatrixEdits; name: string; labelChanged: boolean; reason: string; shown: Record<string, string>; problem: (LockProblem & { reload?: boolean }) | null; busy: boolean;
  onReason: (v: string) => void; onClose: () => void; onSave: () => void; onReload: () => void;
}) {
  const { t } = useT();
  const lines = changeLines(d, edits);
  const high = lines.filter((l) => l.risk === 'high' && l.col === 'allow' && l.to).length;
  return <Sheet open title={t('roles.save_title', { role: d.label })} onClose={onClose} busy={busy}
    footer={<><Btn onClick={onClose} disabled={busy}>{t('lock.cancel')}</Btn><Btn tone="primary" data-act="save" busy={busy} onClick={onSave}>{t('roles.save', { count: lines.length + (labelChanged ? 1 : 0) })}</Btn></>}>
    <div className="bz-inv">
      <ul className="bz-roles-changes">
        {labelChanged && <li data-change="label">{t('roles.change_label', { from: d.label, to: name.trim() })}</li>}
        {lines.map((l) => <li key={`${l.key}:${l.col}`} data-change={`${l.col}:${l.to ? 'on' : 'off'}`}>
          <b>{t(`roles.col_${l.col}`)}</b> · {l.label} <code>{l.key}</code> — {t(l.to ? 'roles.change_on' : 'roles.change_off')}
          {l.risk === 'high' && <> <Badge tone="danger">{t('roles.risk_high')}</Badge></>}
        </li>)}
      </ul>
      {high > 0 && <p className="bz-inv-bad" role="note">{t('roles.high_warn', { count: high })}</p>}
      <p className="bz-lock-what">{t('roles.save_consequence', { version: (d.version ?? 1) + 1, count: d.holders })}</p>
      <Field label={t('lock.reason')} required name="reason" htmlFor="bz-roles-reason" hint={t('lock.reason_hint')} error={shown.reason ? t(shown.reason) : null}>
        <input id="bz-roles-reason" value={reason} maxLength={200} disabled={busy} onChange={(e) => onReason(e.target.value)} />
      </Field>
      {shown.label && <p className="bz-err" role="alert">{t(shown.label)}</p>}
      {problem && <><ProblemBox p={problem} />{problem.reload && <Btn size="sm" data-fix="reload" onClick={onReload}>{t('roles.reload')}</Btn>}</>}
    </div>
  </Sheet>;
}

// [2026-12-08 06:55 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5a — CSS chỉ token, lớp `bz-roles*` riêng (L-99); điện thoại: danh sách trên, ma trận dưới, cuộn ngang trong khung
/**
 * CSS string for the Roles & permissions screen: role list, detail panel and permission matrix.
 * @bizcity-role UIX
 */
export const ROLES_CSS = `
.bz-roles{display:flex;flex-direction:column;gap:var(--space-3);min-width:0}
.bz-roles-body{display:grid;grid-template-columns:minmax(220px,280px) 1fr;gap:var(--space-3);align-items:start;min-width:0}
.bz-roles-list,.bz-roles-detail{background:var(--card);border:1px solid var(--border);border-radius:var(--radius);padding:var(--space-3);min-width:0}
.bz-roles-list ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:var(--space-1)}
.bz-roles-list a{display:flex;align-items:center;gap:var(--space-2);padding:var(--space-2);border-radius:var(--radius-sm);color:var(--foreground);text-decoration:none}
.bz-roles-list a:hover{background:var(--muted)}
.bz-roles-list a[aria-current]{background:var(--primary-soft)}
.bz-roles-list a>span:first-child{display:flex;flex-direction:column;flex:1;min-width:0}
.bz-roles-list li[data-group="archived"] a{color:var(--muted-foreground)}
.bz-roles-list small,.bz-roles-head small,.bz-roles-note,.bz-roles-matrix code,.bz-roles-low{color:var(--muted-foreground);font-size:var(--fs-xs)}
.bz-roles-n{min-width:24px;text-align:center;font-size:var(--fs-xs);background:var(--muted);border-radius:var(--radius-sm);padding:0 var(--space-1)}
.bz-roles-detail{display:flex;flex-direction:column;gap:var(--space-3)}
.bz-roles-head{display:flex;align-items:baseline;gap:var(--space-2);flex-wrap:wrap}
.bz-roles-head h2{margin:0;font-size:var(--fs-lg)}
.bz-roles-facts{display:grid;grid-template-columns:minmax(120px,160px) 1fr;gap:var(--space-1) var(--space-3);margin:0}
.bz-roles-facts dt{color:var(--muted-foreground)}
.bz-roles-facts dd{margin:0}
.bz-roles-note{margin:0}
.bz-roles-tools{display:flex;gap:var(--space-2);flex-wrap:wrap;align-items:center;justify-content:space-between}
.bz-roles-matrix{width:100%;border-collapse:collapse;display:block;overflow-x:auto}
.bz-roles-matrix th,.bz-roles-matrix td{padding:var(--space-2);border-bottom:1px solid var(--border);text-align:left;vertical-align:top}
.bz-roles-matrix td[data-cell],.bz-roles-matrix thead th:nth-child(n+2){text-align:center;width:88px}
.bz-roles-matrix td:first-child{min-width:220px}
.bz-roles-matrix td code{display:block;font-family:var(--font-mono)}
.bz-roles-mod th{background:var(--muted);font-size:var(--fs-sm)}
.bz-roles-on{color:var(--success)}
.bz-roles-off{color:var(--subtle-foreground);text-decoration:line-through}
.bz-roles-deny{color:var(--destructive);font-weight:600}
.bz-roles-none{color:var(--subtle-foreground)}
.bz-roles-tg{min-width:36px;min-height:32px;border:1px solid transparent;border-radius:var(--radius-sm);background:none;cursor:pointer;font:inherit}
.bz-roles-tg:hover:not(:disabled){border-color:var(--border-strong);background:var(--muted)}
.bz-roles-tg:disabled{cursor:not-allowed;opacity:.7}
.bz-roles-matrix td[data-pending]{background:var(--warning-soft)}
.bz-roles-matrix td[data-pending] .bz-roles-tg{border-color:var(--warning)}
.bz-roles-bar{position:sticky;bottom:0;display:flex;align-items:center;gap:var(--space-2);justify-content:flex-end;padding:var(--space-2) var(--space-3);background:var(--popover);border:1px solid var(--warning);border-radius:var(--radius);box-shadow:var(--shadow)}
.bz-roles-bar>span{flex:1;font-weight:600}
.bz-roles-facts input{width:100%;max-width:360px}
.bz-roles-changes{margin:0;padding-left:var(--space-4);display:flex;flex-direction:column;gap:var(--space-1)}
.bz-roles-changes code{font-family:var(--font-mono);font-size:var(--fs-xs);color:var(--muted-foreground)}
@media (max-width:768px){.bz-roles-body{grid-template-columns:1fr}}
/* [2026-12-08 08:50 PM Johnny Chu - Chu Hoàng Anh] S003-21 u8a — điện thoại: nút, liên kết dạng nút, ô Cho / Cấm và ô nhập 44 px; thanh thay đổi xuống dòng */
@media (max-width:640px){.bz-roles .bz-btn,.bz-roles-facts input,.bz-roles .bz-search input{min-height:var(--control)}.bz-roles-tg{min-width:var(--control);min-height:var(--control)}.bz-roles-bar{flex-wrap:wrap}.bz-roles-bar>span{flex-basis:100%}}
`;
/**
 * CSS màn Vai & quyền: một lần mỗi trang (ScreenStyles đã kèm).
 * @bizcity-role UIX
 */
export function RolesStyles() { return styleEl('roles', ROLES_CSS); }
