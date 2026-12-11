// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 06:02 PM Johnny Chu - Chu Hoàng Anh] S003-21 u3 — sheet "Mời / tạo người dùng" mặc định của lõi (mockup u3, chủ duyệt 2026-12-07).
//   Hai cách: thư mời (core.users.invite — 72 giờ, một lần, người được mời tự đặt mật khẩu) · tạo ngay (core.users.create — mật khẩu tạm hiện MỘT lần, lần đầu phải đổi;
//   lõi đòi xác thực lại ⇒ sheet hỏi mật khẩu của chính người tạo rồi gửi lại). Vai theo đơn vị tuỳ chọn: tạo xong mới gán (core.roles.assign, có lý do);
//   gán hỏng ⇒ người dùng VẪN đã tạo, sheet nói rõ và không tạo lại. Lỗi của lõi hiện trong sheet (câu + cách sửa + mã); thiếu kênh email ⇒ nút chuyển sang mật khẩu tạm.
//   Đang nhập dở mà đóng ⇒ hỏi lại (Confirm). Không window.confirm / prompt.
/**
 *   <UsersScreen … onInvite={() => setAdd('invite')} onCreate={() => setAdd('create')} reloadKey={n} />
 *   <InviteUserSheet open={!!add} mode={add} call={call} onClose={() => setAdd(null)} onDone={() => setN((x) => x + 1)} scopeOptions={chiNhanh} />
 */
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { Btn, Confirm, Sheet } from './ui-kit.js';
import { Field } from './form-kit.js';
import { DateInput } from './filter-kit.js';
import { dateTime, type FormatOptions } from './format.js';
import { todayIso } from './date-model.js';
import { useT } from './i18n.js';
import { styleEl } from './style-el.js';
import {
  EMPTY_ADD_FORM, PURPOSES, addProblem, addProblems, extraRoles, isDirty, primaryRoles, runAdd, scopeKey,
  type AddDone, type AddForm, type AddMode, type AddProblem, type AddedUser, type RoleOption, type ScopeOption,
} from './invite-model.js';

export type { AddedUser, AddDone };
/**
 * Props of `InviteUserSheet`: `open`, `call`, initial `mode`, `onClose`, `onDone`, `onOpenExisting`, optional `roles` and `scopeOptions`, `today`, `format` and initial state.
 * @bizcity-role CTR UIX
 */
export interface InviteUserSheetProps {
  open: boolean;
  call: Call;
  /** Cách thêm lúc mở (nút "Mời" ⇒ invite, "Tạo" ⇒ create); người dùng đổi được trong sheet. */
  mode?: AddMode;
  onClose: () => void;
  /** Đã thêm xong (kể cả khi gán vai theo đơn vị hỏng) — app tải lại danh sách. */
  onDone?: (r: { user: AddedUser; mode: AddMode; assigned: boolean }) => void;
  /** Mở người dùng đã có (email trùng). */
  onOpenExisting?: (email: string) => void;
  /** Vai lấy sẵn (core.roles.list); thiếu ⇒ sheet tự gọi. */
  roles?: RoleOption[];
  /** Phạm vi chọn được cho vai theo đơn vị (chi nhánh / kho của app). Thiếu ⇒ chỉ "Cả đơn vị". */
  scopeOptions?: ScopeOption[];
  /** Hôm nay (yyyy-mm-dd) — test cố định. */
  today?: string;
  format?: FormatOptions;
  /** Trạng thái có sẵn (vẽ ở máy chủ / test). */
  initialForm?: Partial<AddForm>;
  initialProblem?: AddProblem;
  initialDone?: Done;
}
type Done = AddDone;

/**
 * Sheet to invite or create a user with a primary role and optional scoped extra role, handling step-up, duplicate email and showing the temporary password once.
 * @bizcity-role UIX GRD
 */
export function InviteUserSheet({ open, call, mode = 'invite', onClose, onDone, onOpenExisting, roles: roles0, scopeOptions = [], today: today0, format, initialForm, initialProblem, initialDone }: InviteUserSheetProps): ReactElement | null {
  const { t } = useT();
  const today = today0 ?? todayIso();
  const [roles, setRoles] = useState<RoleOption[] | null>(roles0 ?? null);
  const [f, setF] = useState<AddForm>({ ...EMPTY_ADD_FORM, mode, ...initialForm });
  const [shown, setShown] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<AddProblem | null>(initialProblem ?? null);
  const [busy, setBusy] = useState(false);
  const [stepUp, setStepUp] = useState(initialProblem?.fix === 'step_up');
  const [pw, setPw] = useState('');
  const [done, setDone] = useState<Done | null>(initialDone ?? null);
  const [askClose, setAskClose] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (open && !initialForm && !initialDone) { setF({ ...EMPTY_ADD_FORM, mode }); setShown({}); setProblem(null); setStepUp(false); setPw(''); setDone(null); setCopied(false); } }, [open, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open || roles) return;
    let live = true;
    call('core.roles.list', {}).then((r) => { if (live) setRoles((r?.roles ?? []) as RoleOption[]); }, (e) => { if (live) { setRoles([]); setProblem(addProblem(e, t)); } });
    return () => { live = false; };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const primary = useMemo(() => primaryRoles(roles ?? []), [roles]);
  const extra = useMemo(() => extraRoles(roles ?? []), [roles]);
  if (!open) return null;
  const set = <K extends keyof AddForm>(k: K, v: AddForm[K]) => { setF((x) => ({ ...x, [k]: v })); setShown((s) => { const n = { ...s }; delete n[k]; return n; }); };
  const close = () => { if (busy) return; if (!done && isDirty(f)) setAskClose(true); else onClose(); };
  const submit = async () => {
    const p = addProblems(f, today);
    if (Object.keys(p).length) { setShown(p); return; }
    if (f.mode === 'create' && stepUp && !pw) { setShown({ pw: 'invite.err_required' }); return; }
    setBusy(true); setProblem(null);
    const r = await runAdd(call, f, t, pw || undefined);
    setBusy(false);
    if (!r.ok) {
      setProblem(r.problem);
      if (r.problem.fix === 'step_up') setStepUp(true);
      if (r.problem.field) setShown((s) => ({ ...s, [r.problem.field!]: '' }));
      return;
    }
    setDone(r.done); setPw(''); setStepUp(false);
    onDone?.({ user: r.done.user, mode: f.mode, assigned: r.assigned });
  };
  const err = (k: string) => (shown[k] !== undefined ? (shown[k] ? t(shown[k]!) : problem?.message ?? '') : null);
  const roleName = (k: string) => (roles ?? []).find((r) => r.key === k)?.label ?? k;
  const title = done ? t(done.temporaryPassword ? 'invite.done_create_title' : 'invite.done_invite_title') : t(f.mode === 'invite' ? 'invite.title_invite' : 'invite.title_create');
  const footer = done
    ? <Btn tone="primary" data-act="done" onClick={onClose}>{t('invite.close_done')}</Btn>
    : <><span className="bz-inv-ev">{t('invite.evidence_note')}</span><Btn onClick={close} disabled={busy}>{t('invite.cancel')}</Btn>
      <Btn tone="primary" data-act="submit" busy={busy} onClick={submit}>{t(f.mode === 'invite' ? 'invite.submit_invite' : 'invite.submit_create')}</Btn></>;

  return (<>
    <Sheet open title={title} onClose={close} busy={busy} footer={footer}>
      {done ? <div className="bz-inv" data-done={done.temporaryPassword ? 'create' : 'invite'}>
        <p>{t(done.temporaryPassword ? 'invite.done_create' : 'invite.done_invite', { name: done.user.fullName, email: done.user.email, role: roleName(done.user.role), at: done.inviteExpiresAt ? dateTime(done.inviteExpiresAt, format) : '' })}</p>
        {done.temporaryPassword && <div className="bz-inv-pw">
          <span>{t('invite.temp_password')}</span>
          <code data-secret="once">{done.temporaryPassword}</code>
          <Btn size="sm" onClick={() => { void globalThis.navigator?.clipboard?.writeText(done.temporaryPassword!).then(() => setCopied(true), () => setCopied(false)); }}>{copied ? t('invite.copied') : t('invite.copy')}</Btn>
          <p className="bz-inv-note">{t('invite.temp_password_note')}</p>
        </div>}
        {done.assignProblem && <Problem p={done.assignProblem} lead={t('invite.assign_failed', { role: roleName(f.extraRole) })} />}
      </div> : <div className="bz-inv">
        <fieldset className="bz-inv-mode">
          <legend>{t('invite.how')}</legend>
          {(['invite', 'create'] as const).map((m) => <label key={m} data-on={f.mode === m || undefined}>
            <input type="radio" name="bz-inv-mode" value={m} checked={f.mode === m} disabled={busy} onChange={() => { set('mode', m); setProblem(null); }} />
            <span><b>{t(`invite.mode_${m}`)}</b><small>{t(`invite.mode_${m}_desc`)}</small></span>
          </label>)}
        </fieldset>
        <Field label={t('invite.email')} required name="email" htmlFor="bz-inv-email" error={err('email')}>
          <input id="bz-inv-email" type="email" autoComplete="off" value={f.email} disabled={busy} onChange={(e) => set('email', e.target.value)} />
        </Field>
        <Field label={t('invite.full_name')} required name="fullName" htmlFor="bz-inv-name" error={err('fullName')}>
          <input id="bz-inv-name" value={f.fullName} disabled={busy} onChange={(e) => set('fullName', e.target.value)} />
        </Field>
        <Field label={t('invite.role')} required name="role" htmlFor="bz-inv-role" hint={t('invite.role_hint')} error={err('role')}>
          <select id="bz-inv-role" value={f.role} disabled={busy || roles === null} onChange={(e) => set('role', e.target.value)}>
            <option value="">{roles === null ? t('invite.roles_loading') : t('invite.pick_role')}</option>
            {primary.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
        </Field>
        <fieldset className="bz-inv-extra">
          <legend>{t('invite.extra')}</legend>
          <div className="bz-inv-row">
            <select aria-label={t('invite.extra_role')} value={f.extraRole} disabled={busy || roles === null} onChange={(e) => set('extraRole', e.target.value)}>
              <option value="">{t('invite.extra_none')}</option>
              {extra.map((r) => <option key={`${r.type}:${r.key}`} value={r.key}>{r.label}</option>)}
            </select>
            <select aria-label={t('invite.scope')} value={f.scope} disabled={busy || !f.extraRole} onChange={(e) => set('scope', e.target.value)}>
              <option value="tenant">{t('users.scope_tenant')}</option>
              {scopeOptions.filter((s) => s.type !== 'tenant' && s.id).map((s) => <option key={scopeKey(s)} value={scopeKey(s)}>{s.label}</option>)}
            </select>
            <select aria-label={t('invite.purpose_label')} value={f.purpose} disabled={busy || !f.extraRole} onChange={(e) => set('purpose', e.target.value)}>
              {PURPOSES.map((p) => <option key={p} value={p}>{p === 'operate' ? t('invite.purpose_operate') : t(`users.purpose_${p}`)}</option>)}
            </select>
          </div>
          {f.extraRole && <>
            <Field label={t('invite.valid_to')} name="validTo" hint={t('invite.valid_to_hint')} error={err('validTo')}>
              <DateInput value={f.validTo} today={today} disabled={busy} onValueChange={(v) => set('validTo', v)} />
            </Field>
            <Field label={t('invite.reason')} required name="reason" htmlFor="bz-inv-reason" error={err('reason')}>
              <input id="bz-inv-reason" value={f.reason} maxLength={200} disabled={busy} onChange={(e) => set('reason', e.target.value)} />
            </Field>
          </>}
        </fieldset>
        <p className="bz-inv-note">{t(f.mode === 'invite' ? 'invite.note_invite' : 'invite.note_create')}</p>
        {stepUp && f.mode === 'create' && <Field label={t('invite.step_up')} required name="pw" htmlFor="bz-inv-pw" hint={t('invite.step_up_hint')} error={err('pw')}>
          <input id="bz-inv-pw" type="password" autoComplete="current-password" value={pw} disabled={busy} onChange={(e) => { setPw(e.target.value); setShown((s) => { const n = { ...s }; delete n.pw; return n; }); }} />
        </Field>}
        {problem && <Problem p={problem} action={problem.fix === 'switch_create' && f.mode === 'invite' ? <Btn size="sm" data-fix="switch_create" onClick={() => { set('mode', 'create'); setProblem(null); }}>{t('invite.fix_switch_create')}</Btn>
          : problem.fix === 'open_existing' && onOpenExisting ? <Btn size="sm" data-fix="open_existing" onClick={() => onOpenExisting(f.email.trim())}>{t('invite.fix_open_existing')}</Btn> : null} />}
      </div>}
    </Sheet>
    <Confirm open={askClose} title={t('invite.discard_title')} consequence={t('invite.discard_body')} confirmLabel={t('invite.discard_ok')}
      onConfirm={() => { setAskClose(false); onClose(); }} onCancel={() => setAskClose(false)} />
  </>);
}

function Problem({ p, lead, action }: { p: AddProblem; lead?: string; action?: ReactElement | null }) {
  return <div className="bz-inv-bad" role="alert" data-reason={p.reason}>
    <b>{lead ? `${lead} ` : ''}{p.message}</b>{p.hint ? <> {p.hint}</> : null}
    <span className="bz-inv-ref">{[p.code, p.reason !== p.code ? p.reason : null, p.requestId].filter(Boolean).join(' · ')}</span>
    {action}
  </div>;
}

// [2026-12-08 06:02 PM Johnny Chu - Chu Hoàng Anh] S003-21 u3 — CSS chỉ token, lớp `bz-inv*` riêng (L-99); ô nhập dùng .bz-field của lõi
/**
 * Token-only CSS for the invite / account / role sheets (`.bz-inv*` classes).
 * @bizcity-role UIX
 */
export const INVITE_CSS = `
.bz-inv{display:flex;flex-direction:column;gap:var(--space-3)}
.bz-inv fieldset{margin:0;padding:var(--space-3);border:1px solid var(--border);border-radius:var(--radius-sm);display:flex;flex-direction:column;gap:var(--space-2)}
.bz-inv legend{padding:0 var(--space-1);font-size:var(--fs-sm);color:var(--muted-foreground)}
.bz-inv-mode label{display:flex;gap:var(--space-2);align-items:flex-start;padding:var(--space-2);border-radius:var(--radius-sm);cursor:pointer}
.bz-inv-mode label[data-on]{background:var(--primary-soft)}
.bz-inv-mode span{display:flex;flex-direction:column}
.bz-inv-mode small,.bz-inv-note,.bz-inv-ev{color:var(--muted-foreground);font-size:var(--fs-xs)}
.bz-inv-note{margin:0}
.bz-inv-ev{margin-right:auto}
.bz-inv-row{display:flex;flex-wrap:wrap;gap:var(--space-2)}
.bz-inv-row select{flex:1 1 140px;min-height:var(--control-sm)}
.bz-inv-bad{display:flex;flex-direction:column;gap:var(--space-1);padding:var(--space-3);border-radius:var(--radius-sm);background:var(--destructive-soft);color:var(--foreground);font-size:var(--fs-sm)}
.bz-inv-ref{font-family:var(--font-mono);font-size:var(--fs-xs);color:var(--muted-foreground)}
.bz-inv-pw{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2);padding:var(--space-3);border:1px solid var(--warning);border-radius:var(--radius-sm);background:var(--warning-soft)}
.bz-inv-pw code{font-family:var(--font-mono);font-size:var(--fs-lg);user-select:all}
.bz-inv-pw .bz-inv-note{flex-basis:100%}
`;
/**
 * CSS sheet mời / tạo: một lần mỗi trang (ScreenStyles đã kèm).
 * @bizcity-role UIX
 */
export function InviteStyles() { return styleEl('invite', INVITE_CSS); }
