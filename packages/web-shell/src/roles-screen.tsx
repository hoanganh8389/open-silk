// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 06:55 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5a — màn "Vai & quyền" mặc định của lõi (mockup u5, chủ duyệt 2026-12-07), phần CHỈ XEM:
//   cột trái danh sách vai (liên kết thật, vai đang xem trên URL), bên phải ma trận quyền của vai đó nhóm theo module với cột Rủi ro · Từ vai gốc · Cho · Cấm,
//   lọc Tất cả / Chỉ khác vai gốc / Rủi ro cao + tìm quyền (trên URL). Bốn trạng thái. Sửa / tạo / ngừng vai: lát u5b · u5c.
// Dùng:
//   <RolesScreen call={call} search={location.search} onSearch={(s) => navigate(`/vai${s}`)} hrefBase="/vai" />
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { Badge, Btn, Loading, PageHeader, Search, State, Tabs, toUiError } from './ui-kit.js';
import { useT } from './i18n.js';
import { styleEl } from './style-el.js';
import { loadKind } from './lock-model.js';
import {
  MATRIX_VIEWS, filterMatrix, groupByModule, isDiff, matrixCells, parseRolesUrl, roleGroup, roleTag, rolesUrl, sortRoles, toRoleDetail,
  type RoleDetail, type RoleSummary, type RolesUrl,
} from './roles-model.js';

type Err = { code?: string; message?: string; details?: Record<string, unknown>; requestId?: string } | null;

export interface RolesScreenProps {
  call: Call;
  /** Chuỗi tìm của URL (`?role=…&view=…&q=…`). */ search: string;
  /** Đổi vị trí ⇒ app điều hướng (đổi vai: push; đổi lọc / chữ tìm: replace). */ onSearch: (next: string, how: 'push' | 'replace') => void;
  /** Đường dẫn của màn để dựng liên kết thật cho từng vai (mặc định chỉ chuỗi tìm). */ hrefBase?: string;
  onSignIn?: () => void;
  /** Có sẵn (vẽ ở máy chủ / test). */ initialRoles?: RoleSummary[] | { error: Err }; initialDetail?: unknown | { error: Err };
}

const isErr = (v: unknown): v is { error: Err } => !!v && typeof v === 'object' && 'error' in (v as object);

export function RolesScreen({ call, search, onSearch, hrefBase = '', onSignIn, initialRoles, initialDetail }: RolesScreenProps): ReactElement {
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
    setDetailErr(null); setDetail(null);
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
        <h2>{detail.label}</h2>
        <small>{tenant ? t('roles.head_tenant', { key: detail.key, version: detail.version ?? 1 }) : roleTag(detail, t, labelOf)}</small>
        {!detail.isActive && <Badge tone="warning">{t('roles.archived')}</Badge>}
      </header>
      {tenant ? <dl className="bz-roles-facts">
        <dt>{t('roles.base')}</dt><dd>{detail.baseRole ? labelOf(detail.baseRole) : t('roles.no_base')}</dd>
        <dt>{t('roles.kind')}</dt><dd>{t(`roles.kind_${detail.kind}`)}</dd>
        <dt>{t('roles.holders')}</dt><dd>{t('roles.holders_n', { count: detail.holders, assignments: detail.assignments })}</dd>
      </dl> : <p className="bz-roles-note">{t(detail.key === 'owner' ? 'roles.note_owner' : 'roles.note_system')}</p>}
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
            {g.rows.map((r) => { const c = matrixCells(r); return <tr key={r.key} data-perm={r.key} data-granted={r.granted || undefined}>
              <td><b>{r.label}</b><code>{r.key}</code></td>
              <td>{r.risk === 'high' ? <Badge tone="danger">{t('roles.risk_high')}</Badge> : <span className="bz-roles-low">{t('roles.risk_low')}</span>}</td>
              <td data-cell="from">{c.fromRole ? <span className={c.deny ? 'bz-roles-off' : 'bz-roles-on'} aria-label={t('roles.yes')}>✔</span> : <span aria-label={t('roles.no')}>—</span>}</td>
              {tenant && <><td data-cell="allow">{c.allow ? <span className={c.deny ? 'bz-roles-off' : 'bz-roles-on'} aria-label={t('roles.yes')}>✔</span> : <span aria-label={t('roles.no')}>—</span>}</td>
                <td data-cell="deny">{c.deny ? <span className="bz-roles-deny" title={t('roles.denied_by', { rule: c.deny })} aria-label={t('roles.denied_by', { rule: c.deny })}>✕</span> : <span aria-label={t('roles.no')}>—</span>}</td></>}
            </tr>; })}
          </tbody>)}
        </table>}
      <p className="bz-roles-note">{t('roles.rules_note')}</p>
    </section>;
  }

  return (
    <section className="bz-roles" data-view={url.view}>
      <PageHeader title={t('roles.title')} subtitle={t('roles.subtitle')} />
      <div className="bz-roles-body">
        <nav className="bz-roles-list" aria-label={t('roles.list')}>
          {sorted.length === 0 ? <p className="bz-roles-note">{t('roles.none')}</p> : <ul>{sorted.map((r) => (
            <li key={r.key} data-group={roleGroup(r)}>
              <a href={`${hrefBase}${rolesUrl({ ...url, role: r.key })}`} aria-current={r.key === current ? 'page' : undefined}
                onClick={(e) => { if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); go({ role: r.key }, 'push'); }}>
                <span><b>{r.label}</b><small>{roleTag(r, t, labelOf)}</small></span>
                <span className="bz-roles-n" title={t('roles.holders_title')}>{r.holders}</span>
              </a>
            </li>))}</ul>}
          <p className="bz-roles-note">{t('roles.system_note')}</p>
        </nav>
        {right}
      </div>
    </section>
  );
}

// [2026-12-08 06:55 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5a — CSS chỉ token, lớp `bz-roles*` riêng (L-99); điện thoại: danh sách trên, ma trận dưới, cuộn ngang trong khung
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
@media (max-width:768px){.bz-roles-body{grid-template-columns:1fr}}
`;
/** CSS màn Vai & quyền: một lần mỗi trang (ScreenStyles đã kèm). */
export function RolesStyles() { return styleEl('roles', ROLES_CSS); }
