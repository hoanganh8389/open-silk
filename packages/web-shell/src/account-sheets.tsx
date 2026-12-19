// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 06:34 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4b — hai sheet mặc định của lõi cho màn Chi tiết người dùng (mockup u4, chủ duyệt 2026-12-07):
//   ResetPasswordSheet: chọn gửi liên kết qua email (đề xuất) hoặc mật khẩu tạm hiện MỘT lần; lõi đòi xác thực lại ⇒ hiện ô mật khẩu của chính mình.
//   ChangeRoleSheet: chọn vai chính mới, nói rõ hậu quả (người đó bị đăng xuất mọi máy ngay). Lỗi của lõi hiện trong sheet: câu + cách sửa + mã.
//   Dùng lớp `bz-inv*` của sheet mời (INVITE_CSS) — không thêm CSS.
import { useEffect, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { Btn, Sheet } from './ui-kit.js';
import { Field } from './form-kit.js';
import { dateTime, type FormatOptions } from './format.js';
import { useFormat, useT } from './i18n.js';
import type { LockProblem } from './lock-model.js';
import type { RoleOption } from './invite-model.js';
import { RESET_MODES, roleChoices, runReset, runRoleChange, type ResetDone, type ResetMode } from './account-model.js';

/**
 * Minimal user shape (`id`, `email`, optional `fullName` and `role`) shown by the account sheets.
 * @bizcity-role CTR UIX
 */
export interface AccountUser { id: string; fullName?: string; email: string; role?: string }
const nameOf = (u: AccountUser) => u.fullName || u.email;

// [2026-12-08 06:48 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4c — xuất để sheet gán / thu hồi vai dùng chung
/**
 * Lỗi lõi trong sheet: câu + cách sửa + mã · lý do · mã yêu cầu (dùng chung cho các sheet người dùng).
 * @bizcity-role UIX TRS
 */
export function ProblemBox({ p }: { p: LockProblem }) {
  return <div className="bz-inv-bad" role="alert" data-reason={p.reason}>
    <b>{p.message}</b>{p.hint ? <> {p.hint}</> : null}
    <span className="bz-inv-ref">{[p.code, p.reason !== p.code ? p.reason : null, p.requestId].filter(Boolean).join(' · ')}</span>
  </div>;
}

/**
 * Props of `ResetPasswordSheet`: `open`, `call`, target `user`, `onClose`, `onDone`, date `format` and optional initial mode / problem / result for server render or tests.
 * @bizcity-role CTR UIX
 */
export interface ResetPasswordSheetProps {
  open: boolean; call: Call; user: AccountUser; onClose: () => void;
  /** Xong (email: liên kết đã gửi; tạm: mật khẩu đã hiện) — màn tải lại. */ onDone?: (d: ResetDone) => void;
  format?: FormatOptions;
  /** Có sẵn (vẽ ở máy chủ / test). */ initialMode?: ResetMode; initialProblem?: LockProblem; initialDone?: ResetDone;
}

/**
 * Sheet that resets a user's password by email link or temporary password, asks for step-up password when required, and shows the one-time temporary password with a copy button.
 * @bizcity-role UIX GRD
 */
export function ResetPasswordSheet({ open, call, user, onClose, onDone, format, initialMode, initialProblem, initialDone }: ResetPasswordSheetProps): ReactElement | null {
  const { t } = useT(); const fmt = useFormat(format); // [2026-12-18 11:55 PM Võ Hoàng] PHASE-008 VFER-017 — không truyền `format` ⇒ ngữ cảnh (đóng góp)
  const [mode, setMode] = useState<ResetMode>(initialMode ?? 'email');
  const [pw, setPw] = useState('');
  const [stepUp, setStepUp] = useState(initialProblem?.fix === 'step_up');
  const [pwErr, setPwErr] = useState(false);
  const [problem, setProblem] = useState<LockProblem | null>(initialProblem ?? null);
  const [done, setDone] = useState<ResetDone | null>(initialDone ?? null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open && !initialMode && !initialProblem && !initialDone) { setMode('email'); setPw(''); setStepUp(false); setPwErr(false); setProblem(null); setDone(null); setCopied(false); } }, [open, user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const name = nameOf(user);
  const submit = async () => {
    if (stepUp && !pw) { setPwErr(true); return; }
    setBusy(true); setProblem(null);
    const r = await runReset(call, user.id, mode, t, pw || undefined);
    setBusy(false);
    if (!r.ok) { setProblem(r.problem); if (r.problem.fix === 'step_up') setStepUp(true); return; }
    setDone(r.done); setPw('');
    onDone?.(r.done);
  };
  const footer = done
    ? <Btn tone="primary" data-act="close" onClick={onClose}>{t('pw.close')}</Btn>
    : <><Btn onClick={onClose} disabled={busy}>{t('lock.cancel')}</Btn><Btn tone="primary" data-act="submit" busy={busy} onClick={submit}>{t(`pw.submit_${mode}`)}</Btn></>;
  return (
    <Sheet open title={t(done ? `pw.done_${done.mode}_title` : 'pw.title', { name })} onClose={onClose} busy={busy} footer={footer}>
      {done ? <div className="bz-inv" data-done={done.mode}>
        <p>{t(`pw.done_${done.mode}`, { name, email: user.email, at: done.expiresAt ? dateTime(done.expiresAt, fmt) : '' })}</p>
        {done.temporaryPassword && <div className="bz-inv-pw">
          <span>{t('invite.temp_password')}</span>
          <code data-secret="once">{done.temporaryPassword}</code>
          <Btn size="sm" onClick={() => { void globalThis.navigator?.clipboard?.writeText(done.temporaryPassword!).then(() => setCopied(true), () => setCopied(false)); }}>{copied ? t('invite.copied') : t('invite.copy')}</Btn>
          <p className="bz-inv-note">{t('pw.temp_note', { name })}</p>
        </div>}
      </div> : <div className="bz-inv">
        <fieldset className="bz-inv-mode">
          <legend>{t('pw.how')}</legend>
          {RESET_MODES.map((m) => <label key={m} data-on={mode === m || undefined}>
            <input type="radio" name="bz-pw-mode" value={m} checked={mode === m} disabled={busy} onChange={() => { setMode(m); setProblem(null); }} />
            <span><b>{t(`pw.mode_${m}`)}</b><small>{t(`pw.mode_${m}_desc`, { email: user.email })}</small></span>
          </label>)}
        </fieldset>
        {stepUp && <Field label={t('lock.step_up')} required name="pw" htmlFor="bz-pw-confirm" hint={t('lock.step_up_hint')} error={pwErr ? t('lock.err_password') : null}>
          <input id="bz-pw-confirm" type="password" autoComplete="current-password" value={pw} disabled={busy} onChange={(e) => { setPw(e.target.value); setPwErr(false); }} />
        </Field>}
        {problem && <ProblemBox p={problem} />}
      </div>}
    </Sheet>
  );
}

/**
 * Props of `ChangeRoleSheet`: `open`, `call`, the user with current `role`, optional preloaded `roles`, open `sessions` count, `onDone` and initial state for server render / tests.
 * @bizcity-role CTR UIX
 */
export interface ChangeRoleSheetProps {
  open: boolean; call: Call; user: AccountUser & { role: string }; onClose: () => void;
  /** Vai có sẵn (core.roles.list); thiếu ⇒ sheet tự tải. */ roles?: RoleOption[];
  /** Phiên đang mở của người này (để nói hậu quả). */ sessions?: number;
  onDone?: (r: { id: string; role: string }) => void;
  initialRole?: string; initialProblem?: LockProblem;
}

/**
 * Sheet that changes a user's role: loads `core.roles.list` when `roles` is not given, shows the consequence for open sessions and calls `onDone` with the new role.
 * @bizcity-role UIX GRD
 */
export function ChangeRoleSheet({ open, call, user, onClose, roles: roles0, sessions = 0, onDone, initialRole, initialProblem }: ChangeRoleSheetProps): ReactElement | null {
  const { t } = useT();
  const [roles, setRoles] = useState<RoleOption[] | null>(roles0 ?? null);
  const [role, setRole] = useState(initialRole ?? '');
  const [problem, setProblem] = useState<LockProblem | null>(initialProblem ?? null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open && initialRole === undefined && !initialProblem) { setRole(''); setProblem(null); } }, [open, user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open || roles0) return;
    let live = true;
    call('core.roles.list', {}).then((r) => { if (live) setRoles(Array.isArray(r?.roles) ? r.roles : []); }, (e) => { if (live) { setRoles([]); setProblem({ reason: String(e?.code ?? 'ERROR'), message: t('role.load_failed'), code: e?.code, requestId: e?.requestId }); } });
    return () => { live = false; };
  }, [open, roles0]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const name = nameOf(user);
  const list = roles ?? [];
  const choices = roleChoices(list, user.role);
  const label = (k: string) => list.find((r) => r.key === k)?.label ?? k;
  const submit = async () => {
    setBusy(true); setProblem(null);
    const r = await runRoleChange(call, user.id, role, t);
    setBusy(false);
    if (!r.ok) { setProblem(r.problem); return; }
    onDone?.({ id: user.id, role: r.role });
    onClose();
  };
  return (
    <Sheet open title={t('role.title', { name })} onClose={onClose} busy={busy}
      footer={<><Btn onClick={onClose} disabled={busy}>{t('lock.cancel')}</Btn><Btn tone="primary" data-act="submit" busy={busy} disabled={!role} onClick={submit}>{t('role.submit')}</Btn></>}>
      <div className="bz-inv">
        <Field label={t('role.current')} name="current"><span data-role={user.role}>{label(user.role)}</span></Field>
        <Field label={t('role.new')} required name="role" htmlFor="bz-role-new" hint={roles === null ? t('role.loading') : choices.length ? undefined : t('role.none')}>
          <select id="bz-role-new" value={role} disabled={busy || roles === null} onChange={(e) => { setRole(e.target.value); setProblem(null); }}>
            <option value="">{t('role.pick')}</option>
            {choices.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
        </Field>
        <p className="bz-lock-what">{t(sessions > 0 ? 'role.consequence' : 'role.consequence_none', { name, count: sessions, role: role ? label(role) : t('role.new').toLowerCase() })}</p>
        {problem && <ProblemBox p={problem} />}
      </div>
    </Sheet>
  );
}
