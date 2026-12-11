// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 06:12 PM Johnny Chu - Chu Hoàng Anh] S003-21 u7 — sheet "Khoá / mở khoá người dùng" mặc định của lõi: nói HẬU QUẢ trước (R-UX-7), lý do bắt buộc
//   (vào bằng chứng), khoá cần xác thực lại ⇒ hỏi mật khẩu của chính người khoá rồi gửi lại; lõi chặn (người quản trị cuối, việc còn dở của app, tự khoá mình) ⇒ câu + cách sửa trong sheet.
//   UsersScreen dùng sẵn khi app không đưa onLock / onUnlock riêng.
import { useEffect, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { Btn, Sheet } from './ui-kit.js';
import { Field } from './form-kit.js';
import { useT } from './i18n.js';
import { reasonProblem, runLock, type LockAction, type LockProblem } from './lock-model.js';

/**
 * Props of `LockUserSheet`: open flag, `call`, lock / unlock action, target user, close and done callbacks, and preset reason / problem for rendering.
 * @bizcity-role CTR UIX GRD
 */
export interface LockUserSheetProps {
  open: boolean; call: Call; action: LockAction;
  user: { id: string; full_name?: string; email: string; status?: string };
  onClose: () => void;
  /** Xong: trạng thái mới (lõi trả) — app / màn tải lại danh sách. */
  onDone?: (r: { id: string; action: LockAction; status: string }) => void;
  /** Có sẵn (vẽ ở máy chủ / test). */
  initialReason?: string; initialProblem?: LockProblem;
}

/**
 * Sheet to lock, unlock or approve a user: states the consequence, requires a reason, asks for the admin's password on step-up, and shows core rejections with fixes.
 * @bizcity-role UIX GRD
 */
export function LockUserSheet({ open, call, action, user, onClose, onDone, initialReason, initialProblem }: LockUserSheetProps): ReactElement | null {
  const { t } = useT();
  const [reason, setReason] = useState(initialReason ?? '');
  const [pw, setPw] = useState('');
  const [stepUp, setStepUp] = useState(initialProblem?.fix === 'step_up');
  const [shown, setShown] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<LockProblem | null>(initialProblem ?? null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open && initialReason === undefined && !initialProblem) { setReason(''); setPw(''); setStepUp(false); setShown({}); setProblem(null); } }, [open, user.id, action]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const name = user.full_name || user.email;
  const approve = action === 'unlock' && user.status === 'pending_approval';
  const verb = approve ? 'approve' : action;
  const submit = async () => {
    const r0 = reasonProblem(reason);
    if (r0) { setShown({ reason: r0 }); return; }
    if (action === 'lock' && stepUp && !pw) { setShown({ pw: 'lock.err_password' }); return; }
    setBusy(true); setProblem(null);
    const r = await runLock(call, action, user.id, reason, t, pw || undefined);
    setBusy(false);
    if (!r.ok) { setProblem(r.problem); if (r.problem.fix === 'step_up') setStepUp(true); return; }
    onDone?.({ id: user.id, action, status: r.status });
    onClose();
  };
  return (
    <Sheet open title={t(`lock.title_${verb}`, { name })} onClose={onClose} busy={busy}
      footer={<><Btn onClick={onClose} disabled={busy}>{t('lock.cancel')}</Btn>
        <Btn tone={action === 'lock' ? 'danger' : 'primary'} data-act="submit" busy={busy} onClick={submit}>{t(`lock.submit_${verb}`)}</Btn></>}>
      <div className="bz-inv" data-action={action}>
        <p className="bz-lock-what">{t(`lock.consequence_${verb}`, { name, email: user.email })}</p>
        <Field label={t('lock.reason')} required name="reason" htmlFor="bz-lock-reason" hint={t('lock.reason_hint')} error={shown.reason ? t(shown.reason) : null}>
          <input id="bz-lock-reason" value={reason} maxLength={200} disabled={busy} onChange={(e) => { setReason(e.target.value); setShown({}); }} />
        </Field>
        {stepUp && action === 'lock' && <Field label={t('lock.step_up')} required name="pw" htmlFor="bz-lock-pw" hint={t('lock.step_up_hint')} error={shown.pw ? t(shown.pw) : null}>
          <input id="bz-lock-pw" type="password" autoComplete="current-password" value={pw} disabled={busy} onChange={(e) => { setPw(e.target.value); setShown({}); }} />
        </Field>}
        {problem && <div className="bz-inv-bad" role="alert" data-reason={problem.reason}>
          <b>{problem.message}</b>{problem.hint ? <> {problem.hint}</> : null}
          {problem.blockedBy && <ul>{problem.blockedBy.map((b) => <li key={b}>{b}</li>)}</ul>}
          <span className="bz-inv-ref">{[problem.code, problem.reason !== problem.code ? problem.reason : null, problem.requestId].filter(Boolean).join(' · ')}</span>
        </div>}
      </div>
    </Sheet>
  );
}
