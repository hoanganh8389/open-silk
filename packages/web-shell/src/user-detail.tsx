// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 06:20 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4a — màn "Chi tiết người dùng" mặc định của lõi (mockup u4, chủ duyệt 2026-12-07), đọc core.users.get:
//   đầu màn (tên, trạng thái, nút theo trạng thái) · hồ sơ (email, vai chính, tạo lúc, đăng nhập gần nhất) · vai theo đơn vị (phạm vi, mục đích, hiệu lực) · phiên đang mở
//   (tên máy, IP rút gọn, dùng lúc nào; thu hồi từng phiên / đăng xuất mọi máy). Khoá / mở khoá dùng LockUserSheet; việc ghi khác hỏi lại bằng Confirm.
//   Đặt lại mật khẩu, đổi vai chính: sheet của lõi (u4b) hoặc của app (onResetPassword, onChangeRole); gán / thu hồi vai theo đơn vị: sheet của lõi (u4c) hoặc của app (onAssign, onRevokeAssignment).
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import type { Call } from './components.js';
import { Badge, Btn, Confirm, ErrorBox, Loading, PageHeader, State, toUiError } from './ui-kit.js';
import { dateTime, type FormatOptions } from './format.js';
import { useT } from './i18n.js';
import { styleEl } from './style-el.js';
import { LockUserSheet } from './lock-sheet.js';
// [2026-12-08 06:34 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4b — sheet đặt lại mật khẩu / đổi vai chính mặc định của lõi (app không cắm hàm riêng ⇒ dùng sheet này)
import { ChangeRoleSheet, ResetPasswordSheet } from './account-sheets.js';
// [2026-12-08 06:46 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4c — sheet gán / thu hồi vai theo đơn vị mặc định của lõi
import { AssignRoleSheet, RevokeRoleSheet } from './assign-sheets.js';
import type { ScopeOption } from './invite-model.js';
import { loadKind, type LockAction } from './lock-model.js';
import { isUserStatus, scopeText, statusTone, type UserAssignment } from './users-model.js';
import {
  DETAIL_ACTION, DETAIL_CONFIRM, ago, deviceName, detailAssignments, detailVerbs, toDetail, validity,
  type DetailSession, type DetailVerb, type UserDetailData,
} from './user-detail-model.js';

type Err = { code?: string; message?: string; details?: Record<string, unknown>; requestId?: string } | null;

/**
 * Props of `UserDetail`: `call`, user `id`, `meId`, `canWrite`, navigation callbacks, optional app sheets for password / role / assignments, scope options and preloaded data.
 * @bizcity-role CTR UIX GRD
 */
export interface UserDetailProps {
  call: Call;
  id: string;
  meId?: string;
  /** Có quyền users:write? Không ⇒ nút ghi khoá kèm lý do. Mặc định có (lõi vẫn kiểm). */
  canWrite?: boolean;
  onBack?: () => void;
  onSignIn?: () => void;
  /** Lịch sử vai của người này (u6). */ onHistory?: (id: string) => void;
  /** Quyền hiệu lực ("xem như …"). */ onPermissions?: (id: string) => void;
  /** Sheet riêng của app; thiếu ⇒ ResetPasswordSheet / ChangeRoleSheet của lõi (u4b). */
  onResetPassword?: (u: UserDetailData['user']) => void;
  onChangeRole?: (u: UserDetailData['user']) => void;
  /** Sheet riêng của app; thiếu ⇒ AssignRoleSheet / RevokeRoleSheet của lõi (u4c). */
  onAssign?: (u: UserDetailData['user']) => void;
  onRevokeAssignment?: (u: UserDetailData['user'], a: UserAssignment) => void;
  /** Phạm vi chọn được khi gán vai (chi nhánh / kho của app). Thiếu ⇒ chỉ "Cả đơn vị". */ scopeOptions?: ScopeOption[];
  /** Tên vai (core.roles.list) cho vai chính; thiếu ⇒ hiện mã. */ roleLabels?: Record<string, string>;
  /** Đổi để tải lại (sheet của app vừa ghi). */ reloadKey?: unknown;
  initial?: unknown | { error: Err };
  now?: number;
  format?: FormatOptions;
}

/**
 * User detail screen loaded from `core.users.get`: status, primary role, scoped role assignments, open sessions and status-dependent admin actions with built-in sheets as fallbacks.
 * @bizcity-role UIX GRD
 */
export function UserDetail({ call, id, meId, canWrite = true, onBack, onSignIn, onHistory, onPermissions, onResetPassword, onChangeRole, onAssign, onRevokeAssignment, scopeOptions, roleLabels = {}, reloadKey, initial, now: now0, format }: UserDetailProps): ReactElement {
  const { t } = useT();
  const first = initial && !(typeof initial === 'object' && 'error' in (initial as object)) ? toDetail(initial) : null;
  const [d, setD] = useState<UserDetailData | null>(first);
  const [error, setError] = useState<Err>(initial && typeof initial === 'object' && 'error' in (initial as object) ? (initial as { error: Err }).error : null);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: Err } | null>(null);
  const [ask, setAsk] = useState<{ verb: DetailVerb; session?: DetailSession } | null>(null);
  const [lockFor, setLockFor] = useState<LockAction | null>(null);
  const [sheet, setSheet] = useState<'reset' | 'role' | 'assign' | null>(null);
  const [revoking, setRevoking] = useState<UserAssignment | null>(null);
  useEffect(() => {
    if (initial && tick === 0 && reloadKey === undefined) return;
    let live = true;
    setError(null);
    call('core.users.get', { id }).then((r) => { if (live) setD(toDetail(r)); }, (e) => { if (live) { setD(null); setError(e ?? { message: t('detail.load_failed') }); } });
    return () => { live = false; };
  }, [id, tick, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = now0 ?? Date.now();
  const fmt = (v: string | null) => (v ? dateTime(v, format) : '—');
  const noWrite = t('users.need_write');

  if (error) {
    const k = loadKind(error); const ue = toUiError(error) ?? { message: t('detail.load_failed') };
    const back = onBack ? <Btn onClick={onBack}>{t('detail.back')}</Btn> : undefined;
    if (k === 'denied') return <State kind="denied" title={t('users.denied_title')} desc={t('users.denied_desc')} error={{ message: ue.message, code: ue.code, requestId: ue.requestId }} action={back} />;
    if (k === 'session') return <State kind="error" title={t('users.session_title')} desc={t('users.session_desc')} error={ue} action={onSignIn ? <Btn tone="primary" data-act="sign-in" onClick={onSignIn}>{t('users.sign_in_again')}</Btn> : undefined} />;
    if (error.code === 'NOT_FOUND') return <State kind="empty" title={t('detail.not_found')} desc={t('detail.not_found_desc')} action={back} />;
    return <State kind="error" title={t('detail.load_failed')} desc={ue.message} error={{ ...ue, hint: ue.hint ?? t('users.error_hint') }} action={<Btn onClick={() => setTick((n) => n + 1)}>{t('users.retry')}</Btn>} />;
  }
  if (!d) return <Loading text={t('detail.loading')} />;
  const u = d.user;
  const name = u.fullName || u.email;
  const self = !!meId && u.id === meId;
  const verbs = detailVerbs(u, d.sessions.length, meId);
  const run = (verb: DetailVerb, session?: DetailSession) => {
    const action = DETAIL_ACTION[verb];
    if (!action) return;
    setAsk(null); setBusy(true); setNote(null);
    const input = session ? { id: u.id, sessionId: session.id } : { id: u.id };
    const ns = session ? 'detail.revoke_session' : verb === 'logout_all' ? 'detail.logout_all' : `users.${verb}`;
    call(action, input).then(() => { setBusy(false); setNote({ text: t(noteKey(ns, 'done'), { name }) }); setTick((n) => n + 1); },
      (e) => { setBusy(false); setNote({ text: t(noteKey(ns, 'failed'), { name }), bad: e ?? {} }); });
  };
  const press = (v: DetailVerb) => {
    if (v === 'lock' || v === 'unlock') setLockFor(v);
    else if (v === 'reset_password') { if (onResetPassword) onResetPassword(u); else setSheet('reset'); }
    else if (DETAIL_CONFIRM.has(v)) setAsk({ verb: v });
    else run(v);
  };
  const label = (v: DetailVerb) => t(v === 'unlock' && u.status === 'pending_approval' ? 'users.verb_approve' : v === 'lock' || v === 'unlock' || v === 'clear_lockout' || v === 'resend_invite' || v === 'revoke_invite' ? `users.verb_${v}` : `detail.verb_${v}`);
  const writeBtn = (key: string, text: ReactNode, onClick: () => void, extra: Record<string, unknown> = {}) =>
    <Btn key={key} size="sm" disabled={!canWrite || busy} title={canWrite ? undefined : noWrite} onClick={onClick} {...extra}>{text}</Btn>;
  const rows = detailAssignments(d);
  const askNs = ask ? (ask.session ? 'detail.revoke_session' : ask.verb === 'logout_all' ? 'detail.logout_all' : `users.${ask.verb}`) : '';
  const askTitle = ask ? t(noteKey(askNs, 'confirm', '_title'), { name, device: (ask.session && deviceName(ask.session.userAgent)) || t('detail.unknown_device') }) : '';
  const askBody = ask ? t(noteKey(askNs, 'confirm', '_body'), { name, count: d.sessions.length }) : '';

  return (
    <section className="bz-udetail" aria-label={name} data-status={u.status}>
      <PageHeader title={name} note={<span className="bz-udetail-status"><Badge tone={statusTone(u.status)}>{isUserStatus(u.status) ? t(`users.status_${u.status}`) : u.status}</Badge>{self && <small>{t('detail.self_note')}</small>}</span>}
        actions={<>{onBack && <Btn data-act="back" onClick={onBack}>{t('detail.back')}</Btn>}
          {verbs.map((v) => <Btn key={v} data-verb={v} tone={v === 'lock' || v === 'revoke_invite' ? 'danger' : 'default'} disabled={!canWrite || busy} title={canWrite ? undefined : noWrite} onClick={() => press(v)}>{label(v)}</Btn>)}</>} />
      {note && (note.bad ? <ErrorBox error={{ ...note.bad, message: note.bad.message ? `${note.text} ${note.bad.message}` : note.text }} /> : <div className="bz-state bz-ok" role="status">{note.text}</div>)}

      <section className="bz-udetail-card" aria-label={t('detail.profile')}>
        <dl className="bz-udetail-dl">
          <dt>{t('detail.email')}</dt><dd>{u.email}</dd>
          <dt>{t('users.col_role')}</dt><dd>{roleLabels[u.role] ?? u.role}{!self && writeBtn('role', t('detail.change_role'), () => (onChangeRole ? onChangeRole(u) : setSheet('role')), { 'data-act': 'change-role' })}</dd>
          <dt>{t('detail.created')}</dt><dd>{fmt(u.createdAt)}{u.invitedAt ? ` · ${t('detail.via_invite')}` : ''}</dd>
          <dt>{t('users.col_last_login')}</dt><dd>{fmt(u.lastLoginAt)}</dd>
        </dl>
      </section>

      <section className="bz-udetail-card" aria-label={t('users.col_assignments')}>
        <header className="bz-udetail-head"><h2>{t('users.col_assignments')}</h2>{!self && writeBtn('assign', t('detail.assign'), () => (onAssign ? onAssign(u) : setSheet('assign')), { 'data-act': 'assign' })}</header>
        {rows.length === 0 ? <p className="bz-udetail-none">{t('detail.no_assignments')}</p> : <table className="bz-udetail-table">
          <thead><tr><th>{t('detail.col_role')}</th><th>{t('detail.col_scope')}</th><th>{t('detail.col_validity')}</th>{!self && <th><span className="bz-udetail-sr">{t('users.col_actions')}</span></th>}</tr></thead>
          <tbody>{rows.map((a) => <tr key={a.id} data-assignment={a.id}>
            <td><b>{a.label}</b><small>{t(a.kind === 'tenant' ? 'detail.kind_tenant' : 'detail.kind_system')}</small></td>
            <td>{scopeText({ ...a, validTo: null }, t)}</td>
            <td>{validity(a, t)}</td>
            {!self && <td>{writeBtn(`r${a.id}`, t('detail.revoke_role'), () => (onRevokeAssignment ? onRevokeAssignment(u, a) : setRevoking(a)), { 'data-act': 'revoke-role' })}</td>}
          </tr>)}</tbody></table>}
        {(onHistory || onPermissions) && <p className="bz-udetail-links">
          {onHistory && <button type="button" className="bz-udetail-link" onClick={() => onHistory(u.id)}>{t('detail.history', { name })}</button>}
          {onPermissions && <button type="button" className="bz-udetail-link" onClick={() => onPermissions(u.id)}>{t('detail.permissions', { name })}</button>}
        </p>}
      </section>

      <section className="bz-udetail-card" aria-label={t('detail.sessions')}>
        <header className="bz-udetail-head"><h2>{t('detail.sessions')}</h2><small>{t('detail.sessions_hint')}</small></header>
        {d.sessions.length === 0 ? <p className="bz-udetail-none">{t('detail.no_sessions')}</p> : <ul className="bz-udetail-sessions">{d.sessions.map((s) => <li key={s.id} data-session={s.current ? 'current' : 'other'}>
          <span><b>{deviceName(s.userAgent) ?? t('detail.unknown_device')}</b>{s.current && <Badge tone="info">{t('detail.this_device')}</Badge>}
            <small>{[s.ipPrefix && t('detail.ip', { ip: s.ipPrefix }), t('detail.opened', { at: fmt(s.createdAt) })].filter(Boolean).join(' · ')}</small></span>
          <span className="bz-udetail-used">{t('detail.used', { ago: ago(s.lastUsedAt, now, t) })}</span>
          {!self && writeBtn(s.id, t('detail.revoke_session'), () => setAsk({ verb: 'logout_all', session: s }), { 'data-act': 'revoke-session' })}
        </li>)}</ul>}
      </section>

      {lockFor && <LockUserSheet open call={call} action={lockFor} user={{ id: u.id, full_name: u.fullName, email: u.email, status: u.status }} onClose={() => setLockFor(null)}
        onDone={(r) => { setNote({ text: t(`users.done_${r.action === 'unlock' && u.status === 'pending_approval' ? 'approve' : r.action}`, { name }) }); setTick((n) => n + 1); }} />}
      <ResetPasswordSheet open={sheet === 'reset'} call={call} user={u} format={format} onClose={() => setSheet(null)} onDone={() => setTick((n) => n + 1)} />
      <ChangeRoleSheet open={sheet === 'role'} call={call} user={u} sessions={d.sessions.length} onClose={() => setSheet(null)}
        onDone={() => { setNote({ text: t('role.done', { name }) }); setTick((n) => n + 1); }} />
      <AssignRoleSheet open={sheet === 'assign'} call={call} user={u} scopeOptions={scopeOptions} today={now0 ? new Date(now0).toISOString().slice(0, 10) : undefined} onClose={() => setSheet(null)}
        onDone={(r) => { setNote({ text: t(r.created ? 'assign.done' : 'assign.done_existing', { name }) }); setTick((n) => n + 1); }} />
      {revoking && <RevokeRoleSheet open call={call} user={u} assignment={revoking} onClose={() => setRevoking(null)}
        onDone={() => { setNote({ text: t('revoke.done', { name, role: revoking.label }) }); setTick((n) => n + 1); }} />}
      <Confirm open={!!ask} danger={ask?.verb !== 'clear_lockout'} title={askTitle} consequence={askBody} busy={busy}
        confirmLabel={ask ? (ask.session ? t('detail.revoke_session') : label(ask.verb)) : undefined}
        onConfirm={() => ask && run(ask.verb, ask.session)} onCancel={() => setAsk(null)} />
    </section>
  );
}

// [2026-12-08 06:20 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4a — CSS chỉ token, lớp `bz-udetail*` riêng (L-99)
/**
 * "users.clear_lockout" + "done" ⇒ "users.done_clear_lockout"; "detail.logout_all" + "confirm" + "_title" ⇒ "detail.confirm_logout_all_title".
 * @bizcity-role UIX
 */
export const noteKey = (ns: string, kind: 'done' | 'failed' | 'confirm', suffix = ''): string => { const i = ns.indexOf('.'); return `${ns.slice(0, i)}.${kind}_${ns.slice(i + 1)}${suffix}`; };

/**
 * Token-only CSS for the user detail screen (`.bz-udetail*` classes).
 * @bizcity-role UIX
 */
export const USER_DETAIL_CSS = `
.bz-udetail{display:flex;flex-direction:column;gap:var(--space-3);min-width:0}
.bz-udetail-status{display:inline-flex;align-items:center;gap:var(--space-2)}
.bz-udetail-status small,.bz-udetail-head small,.bz-udetail-table small,.bz-udetail-sessions small,.bz-udetail-none{color:var(--muted-foreground);font-size:var(--fs-xs)}
.bz-udetail-card{display:flex;flex-direction:column;gap:var(--space-2);padding:var(--space-4);background:var(--card);border:1px solid var(--border);border-radius:var(--radius)}
.bz-udetail-head{display:flex;align-items:center;gap:var(--space-2);flex-wrap:wrap}
.bz-udetail-head h2{margin:0;font-size:var(--fs-md);flex:1}
.bz-udetail-dl{display:grid;grid-template-columns:minmax(120px,180px) 1fr;gap:var(--space-2) var(--space-3);margin:0}
.bz-udetail-dl dt{color:var(--muted-foreground)}
.bz-udetail-dl dd{margin:0;display:flex;align-items:center;gap:var(--space-2);flex-wrap:wrap;min-width:0;overflow-wrap:anywhere}
.bz-udetail-table{width:100%;border-collapse:collapse}
.bz-udetail-table th,.bz-udetail-table td{padding:var(--space-2);border-bottom:1px solid var(--border);text-align:left;vertical-align:top}
.bz-udetail-table td small{display:block}
.bz-udetail-links{display:flex;gap:var(--space-4);flex-wrap:wrap;margin:0}
.bz-udetail-link{background:none;border:0;padding:0;color:var(--primary);cursor:pointer;font:inherit;text-decoration:underline}
.bz-udetail-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.bz-udetail-sessions{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.bz-udetail-sessions li{display:flex;align-items:center;gap:var(--space-3);padding:var(--space-2) 0;border-bottom:1px solid var(--border);flex-wrap:wrap}
.bz-udetail-sessions li>span:first-child{display:flex;flex-direction:column;flex:1;min-width:180px}
.bz-udetail-used{color:var(--muted-foreground);font-size:var(--fs-sm)}
@media (max-width:640px){.bz-udetail-dl{grid-template-columns:1fr}.bz-udetail-table thead{display:none}.bz-udetail-table tr{display:flex;flex-direction:column}.bz-udetail-table td{border:0;padding:var(--space-1) 0}}
/* [2026-12-08 08:50 PM Johnny Chu - Chu Hoàng Anh] S003-21 u8a — điện thoại: nút chạm 44 px */
@media (max-width:640px){.bz-udetail .bz-btn{min-height:var(--control)}}
`;
/**
 * CSS màn chi tiết người dùng: một lần mỗi trang (ScreenStyles đã kèm).
 * @bizcity-role UIX
 */
export function UserDetailStyles() { return styleEl('user-detail', USER_DETAIL_CSS); }
