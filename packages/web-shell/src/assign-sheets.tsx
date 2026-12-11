// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 06:45 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4c — hai sheet mặc định của lõi cho "Vai theo đơn vị" ở màn Chi tiết người dùng (mockup u4 + u8):
//   AssignRoleSheet: vai (mọi vai đang dùng trừ Chủ sở hữu) × phạm vi (chi nhánh / kho của app) × mục đích × hiệu lực × lý do; vai rủi ro cao ⇒ ô mật khẩu khi lõi đòi.
//   RevokeRoleSheet: nói rõ lần gán nào, hậu quả (mất quyền của vai này từ lần gọi kế; phiên không bị ngắt), lý do bắt buộc.
//   Đóng khi đã nhập ⇒ hỏi lại (Confirm). Lỗi lõi hiện trong sheet: câu + cách sửa + mã. Dùng lớp `bz-inv*` của sheet mời — không thêm CSS.
import { useEffect, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { Btn, Confirm, Sheet } from './ui-kit.js';
import { Field } from './form-kit.js';
import { DateInput } from './filter-kit.js';
import { todayIso } from './date-model.js';
import { useT } from './i18n.js';
import type { LockProblem } from './lock-model.js';
import { reasonProblem } from './lock-model.js';
import { PURPOSES, extraRoles, scopeKey, type RoleOption, type ScopeOption } from './invite-model.js';
import { scopeText, type UserAssignment } from './users-model.js';
import { EMPTY_ASSIGN_FORM, assignProblems, isAssignDirty, runAssign, runRevoke, type AssignForm } from './assign-model.js';
import { validity } from './user-detail-model.js';
import { ProblemBox } from './account-sheets.js';

/**
 * Minimal user shape (`id`, `email`, optional `fullName`) used by the role assign / revoke sheets.
 * @bizcity-role CTR UIX
 */
export interface AssignUser { id: string; fullName?: string; email: string }
const nameOf = (u: AssignUser) => u.fullName || u.email;


/**
 * Props of `AssignRoleSheet`: `open`, `call`, target `user`, `onDone`, optional preloaded `roles`, selectable `scopeOptions`, `today` and initial form / problem.
 * @bizcity-role CTR UIX
 */
export interface AssignRoleSheetProps {
  open: boolean; call: Call; user: AssignUser; onClose: () => void;
  /** Đã gán (created=false: lần gán đó đã có sẵn) — màn tải lại. */ onDone?: (r: { id: string; created: boolean }) => void;
  /** Vai có sẵn (core.roles.list); thiếu ⇒ sheet tự tải. */ roles?: RoleOption[];
  /** Phạm vi chọn được (chi nhánh / kho của app). Thiếu ⇒ chỉ "Cả đơn vị". */ scopeOptions?: ScopeOption[];
  today?: string;
  initialForm?: Partial<AssignForm>; initialProblem?: LockProblem;
}

/**
 * Sheet that assigns a role to a user with scope and validity dates, loading `core.roles.list` when needed and asking for step-up password when the server requires it.
 * @bizcity-role UIX GRD
 */
export function AssignRoleSheet({ open, call, user, onClose, onDone, roles: roles0, scopeOptions = [], today: today0, initialForm, initialProblem }: AssignRoleSheetProps): ReactElement | null {
  const { t } = useT();
  const today = today0 ?? todayIso();
  const [roles, setRoles] = useState<RoleOption[] | null>(roles0 ?? null);
  const [f, setF] = useState<AssignForm>({ ...EMPTY_ASSIGN_FORM, ...initialForm });
  const [shown, setShown] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<LockProblem | null>(initialProblem ?? null);
  const [stepUp, setStepUp] = useState(initialProblem?.fix === 'step_up');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [leave, setLeave] = useState(false);
  useEffect(() => { if (open && !initialForm && !initialProblem) { setF(EMPTY_ASSIGN_FORM); setShown({}); setProblem(null); setStepUp(false); setPw(''); setLeave(false); } }, [open, user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open || roles0) return;
    let live = true;
    call('core.roles.list', {}).then((r) => { if (live) setRoles(Array.isArray(r?.roles) ? r.roles : []); }, (e) => { if (live) { setRoles([]); setProblem({ reason: String(e?.code ?? 'ERROR'), message: t('role.load_failed'), code: e?.code, requestId: e?.requestId }); } });
    return () => { live = false; };
  }, [open, roles0]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const name = nameOf(user);
  const set = <K extends keyof AssignForm>(k: K, v: AssignForm[K]) => { setF((x) => ({ ...x, [k]: v })); setShown((s) => { const n = { ...s }; delete n[k]; return n; }); setProblem(null); };
  const err = (k: string) => (shown[k] ? t(shown[k]) : null);
  const close = () => (isAssignDirty(f) && !busy ? setLeave(true) : onClose());
  const submit = async () => {
    const p = assignProblems(f, today);
    if (stepUp && !pw) p.pw = 'lock.err_password';
    if (Object.keys(p).length) { setShown(p); return; }
    setBusy(true); setProblem(null);
    const r = await runAssign(call, f, user.id, t, pw || undefined);
    setBusy(false);
    if (!r.ok) {
      setProblem(r.problem);
      if (r.problem.fix === 'step_up') setStepUp(true);
      return;
    }
    onDone?.({ id: r.id, created: r.created });
    onClose();
  };
  return (
    <Sheet open title={t('assign.title', { name })} onClose={close} busy={busy}
      footer={<><Btn onClick={close} disabled={busy}>{t('lock.cancel')}</Btn><Btn tone="primary" data-act="submit" busy={busy} onClick={submit}>{t('assign.submit')}</Btn></>}>
      <div className="bz-inv">
        <Field label={t('assign.role')} required name="role" htmlFor="bz-asg-role" hint={roles === null ? t('role.loading') : undefined} error={err('role')}>
          <select id="bz-asg-role" value={f.role} disabled={busy || roles === null} onChange={(e) => set('role', e.target.value)}>
            <option value="">{t('role.pick')}</option>
            {extraRoles(roles ?? []).map((r) => <option key={`${r.type}:${r.key}`} value={r.key}>{r.label}{r.type === 'tenant' ? ` · ${t('detail.kind_tenant')}` : ''}</option>)}
          </select>
        </Field>
        <div className="bz-inv-row">
          <Field label={t('invite.scope')} name="scope" htmlFor="bz-asg-scope">
            <select id="bz-asg-scope" value={f.scope} disabled={busy} onChange={(e) => set('scope', e.target.value)}>
              <option value="tenant">{t('users.scope_tenant')}</option>
              {scopeOptions.filter((s) => s.type !== 'tenant' && s.id).map((s) => <option key={scopeKey(s)} value={scopeKey(s)}>{s.label}</option>)}
            </select>
          </Field>
          <Field label={t('invite.purpose_label')} name="purpose" htmlFor="bz-asg-purpose">
            <select id="bz-asg-purpose" value={f.purpose} disabled={busy} onChange={(e) => set('purpose', e.target.value)}>
              {PURPOSES.map((p) => <option key={p} value={p}>{p === 'operate' ? t('invite.purpose_operate') : t(`users.purpose_${p}`)}</option>)}
            </select>
          </Field>
        </div>
        <div className="bz-inv-row">
          <Field label={t('assign.valid_from')} name="validFrom" hint={t('assign.valid_from_hint')} error={err('validFrom')}>
            <DateInput value={f.validFrom} today={today} disabled={busy} onValueChange={(v) => set('validFrom', v)} />
          </Field>
          <Field label={t('invite.valid_to')} name="validTo" hint={t('invite.valid_to_hint')} error={err('validTo')}>
            <DateInput value={f.validTo} today={today} disabled={busy} onValueChange={(v) => set('validTo', v)} />
          </Field>
        </div>
        <Field label={t('lock.reason')} required name="reason" htmlFor="bz-asg-reason" hint={t('assign.reason_hint')} error={err('reason')}>
          <input id="bz-asg-reason" value={f.reason} maxLength={200} disabled={busy} onChange={(e) => set('reason', e.target.value)} />
        </Field>
        <p className="bz-inv-note">{t('assign.note', { name })}</p>
        {stepUp && <Field label={t('lock.step_up')} required name="pw" htmlFor="bz-asg-pw" hint={t('assign.step_up_hint')} error={err('pw')}>
          <input id="bz-asg-pw" type="password" autoComplete="current-password" value={pw} disabled={busy} onChange={(e) => { setPw(e.target.value); setShown((s) => { const n = { ...s }; delete n.pw; return n; }); }} />
        </Field>}
        {problem && <ProblemBox p={problem} />}
      </div>
      <Confirm open={leave} danger={false} title={t('assign.leave_title')} consequence={t('assign.leave_body')} confirmLabel={t('assign.leave')} onConfirm={() => { setLeave(false); onClose(); }} onCancel={() => setLeave(false)} />
    </Sheet>
  );
}

/**
 * Props of `RevokeRoleSheet`: `open`, `call`, the user and `assignment` to revoke, `onClose`, `onDone` and optional initial reason / problem.
 * @bizcity-role CTR UIX
 */
export interface RevokeRoleSheetProps {
  open: boolean; call: Call; user: AssignUser; assignment: UserAssignment; onClose: () => void;
  onDone?: (r: { assignmentId: string }) => void;
  initialReason?: string; initialProblem?: LockProblem;
}

/**
 * Sheet that revokes one role assignment of a user after a required reason, then calls `onDone` with the assignment id.
 * @bizcity-role UIX GRD
 */
export function RevokeRoleSheet({ open, call, user, assignment: a, onClose, onDone, initialReason, initialProblem }: RevokeRoleSheetProps): ReactElement | null {
  const { t } = useT();
  const [reason, setReason] = useState(initialReason ?? '');
  const [shown, setShown] = useState<string | null>(null);
  const [problem, setProblem] = useState<LockProblem | null>(initialProblem ?? null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open && initialReason === undefined && !initialProblem) { setReason(''); setShown(null); setProblem(null); } }, [open, a.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const name = nameOf(user);
  const submit = async () => {
    const r0 = reasonProblem(reason);
    if (r0) { setShown(r0); return; }
    setBusy(true); setProblem(null);
    const r = await runRevoke(call, user.id, a.id, reason, t);
    setBusy(false);
    if (!r.ok) { setProblem(r.problem); return; }
    onDone?.({ assignmentId: a.id });
    onClose();
  };
  return (
    <Sheet open title={t('revoke.title', { role: a.label })} onClose={onClose} busy={busy}
      footer={<><Btn onClick={onClose} disabled={busy}>{t('lock.cancel')}</Btn><Btn tone="danger" data-act="submit" busy={busy} onClick={submit}>{t('revoke.submit')}</Btn></>}>
      <div className="bz-inv" data-assignment={a.id}>
        <dl className="bz-udetail-dl">
          <dt>{t('revoke.person')}</dt><dd>{name}</dd>
          <dt>{t('invite.scope')}</dt><dd>{scopeText({ ...a, validTo: null }, t)}</dd>
          <dt>{t('detail.col_validity')}</dt><dd>{validity(a, t)}</dd>
        </dl>
        <Field label={t('revoke.reason')} required name="reason" htmlFor="bz-rvk-reason" hint={t('revoke.reason_hint')} error={shown ? t(shown) : null}>
          <input id="bz-rvk-reason" value={reason} maxLength={200} disabled={busy} onChange={(e) => { setReason(e.target.value); setShown(null); setProblem(null); }} />
        </Field>
        <p className="bz-lock-what">{t('revoke.consequence', { name })}</p>
        {problem && <ProblemBox p={problem} />}
      </div>
    </Sheet>
  );
}
