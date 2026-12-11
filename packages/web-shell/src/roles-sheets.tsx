// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 07:17 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5c — hai sheet của màn Vai & quyền (mockup u5):
//   CreateRoleSheet: tên → mã r-<slug> gợi ý (sửa được, không đổi sau khi tạo) · loại (Công việc · Đặc quyền · Hạn chế) · vai gốc (vai hệ thống không quản trị; Hạn chế không có) · lý do.
//   ArchiveRoleSheet: hậu quả (lần gán còn để tra cứu, không cấp gì, không xoá) · lý do bắt buộc.
//   Đóng khi đã nhập ⇒ hỏi lại (Confirm). Lỗi lõi hiện trong sheet: câu + cách sửa + mã. Dùng lớp `bz-inv*` — không thêm CSS.
import { useEffect, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { Btn, Confirm, Sheet } from './ui-kit.js';
import { Field } from './form-kit.js';
import { useT } from './i18n.js';
import type { LockProblem } from './lock-model.js';
import { reasonProblem } from './lock-model.js';
import type { RoleSummary } from './roles-model.js';
import { ProblemBox } from './account-sheets.js';
import {
  EMPTY_CREATE_FORM, ROLE_KINDS, baseChoices, createInput, createProblems, editCreate, isCreateDirty, runArchive, runCreate, type CreateForm,
} from './roles-create-model.js';

/**
 * Props of `CreateRoleSheet`: open flag, `call`, existing roles for base choices and duplicate checks, close and done callbacks, and preset form / problem.
 * @bizcity-role CTR UIX GRD
 */
export interface CreateRoleSheetProps {
  open: boolean; call: Call; /** Vai đang có (core.roles.list) — để chọn vai gốc và báo trùng mã. */ roles: readonly RoleSummary[];
  onClose: () => void; /** Lõi trả vai vừa tạo (RoleDetail). */ onDone?: (role: unknown) => void;
  initialForm?: Partial<CreateForm>; initialProblem?: LockProblem;
}

/**
 * Sheet to create a tenant role: label with auto-generated `r-` code, kind, base role and reason, validated locally before calling `core.roles.create`.
 * @bizcity-role UIX GRD
 */
export function CreateRoleSheet({ open, call, roles, onClose, onDone, initialForm, initialProblem }: CreateRoleSheetProps): ReactElement | null {
  const { t } = useT();
  const [f, setF] = useState<CreateForm>({ ...EMPTY_CREATE_FORM, ...initialForm });
  const [shown, setShown] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<LockProblem | null>(initialProblem ?? null);
  const [busy, setBusy] = useState(false);
  const [leave, setLeave] = useState(false);
  useEffect(() => { if (open && !initialForm && !initialProblem) { setF(EMPTY_CREATE_FORM); setShown({}); setProblem(null); setLeave(false); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const set = (k: keyof CreateForm, v: string) => {
    setF((x) => editCreate(x, k, v));
    setShown((s) => { const n = { ...s }; delete n[k]; if (k === 'label') delete n.code; if (k === 'kind') delete n.baseRole; return n; });
    setProblem(null);
  };
  const err = (k: string) => (shown[k] ? t(shown[k]) : null);
  const close = () => (isCreateDirty(f) && !busy ? setLeave(true) : onClose());
  const bases = baseChoices(roles);
  const submit = async () => {
    const p = createProblems(f, roles);
    if (Object.keys(p).length) { setShown(p); return; }
    setBusy(true); setProblem(null);
    const r = await runCreate(call, createInput(f), t);
    setBusy(false);
    if (!r.ok) { setProblem(r.problem); return; }
    onDone?.(r.role);
    onClose();
  };
  return (
    <Sheet open title={t('rolecreate.title')} onClose={close} busy={busy}
      footer={<><Btn onClick={close} disabled={busy}>{t('lock.cancel')}</Btn><Btn tone="primary" data-act="submit" busy={busy} onClick={submit}>{t('rolecreate.submit')}</Btn></>}>
      <div className="bz-inv">
        <Field label={t('rolecreate.label')} required name="label" htmlFor="bz-rc-label" error={err('label')}>
          <input id="bz-rc-label" value={f.label} maxLength={120} disabled={busy} onChange={(e) => set('label', e.target.value)} />
        </Field>
        <Field label={t('rolecreate.code')} required name="code" htmlFor="bz-rc-code" hint={t('rolecreate.code_hint')} error={err('code')}>
          <input id="bz-rc-code" value={f.code} maxLength={40} spellCheck={false} autoComplete="off" disabled={busy} onChange={(e) => set('code', e.target.value)} />
        </Field>
        <Field label={t('rolecreate.kind')} required name="kind" htmlFor="bz-rc-kind" hint={t(`rolecreate.kind_hint_${f.kind}`)}>
          <select id="bz-rc-kind" value={f.kind} disabled={busy} onChange={(e) => set('kind', e.target.value)}>
            {ROLE_KINDS.map((k) => <option key={k} value={k}>{t(`roles.kind_${k}`)}</option>)}
          </select>
        </Field>
        {f.kind === 'restriction' ? <p className="bz-inv-note" data-note="no-base">{t('rolecreate.no_base')}</p> :
          <Field label={t('rolecreate.base')} required name="baseRole" htmlFor="bz-rc-base" hint={t('rolecreate.base_hint')} error={err('baseRole')}>
            <select id="bz-rc-base" value={f.baseRole} disabled={busy} onChange={(e) => set('baseRole', e.target.value)}>
              <option value="">{t('rolecreate.base_pick')}</option>
              {bases.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
            </select>
          </Field>}
        <p className="bz-lock-what">{t('rolecreate.consequence')}</p>
        <Field label={t('lock.reason')} required name="reason" htmlFor="bz-rc-reason" hint={t('lock.reason_hint')} error={err('reason')}>
          <input id="bz-rc-reason" value={f.reason} maxLength={200} disabled={busy} onChange={(e) => set('reason', e.target.value)} />
        </Field>
        {problem && <ProblemBox p={problem} />}
      </div>
      <Confirm open={leave} danger={false} title={t('rolecreate.leave_title')} consequence={t('rolecreate.leave_body')} confirmLabel={t('roles.discard')}
        onConfirm={() => { setLeave(false); onClose(); }} onCancel={() => setLeave(false)} />
    </Sheet>
  );
}

/**
 * Props of `ArchiveRoleSheet`: open flag, `call`, the role (key, label, holders, assignments), close and done callbacks, and preset reason / problem.
 * @bizcity-role CTR UIX GRD
 */
export interface ArchiveRoleSheetProps {
  open: boolean; call: Call; role: Pick<RoleSummary, 'key' | 'label' | 'holders' | 'assignments'>;
  onClose: () => void; /** Lõi trả vai sau khi ngừng (RoleDetail). */ onDone?: (role: unknown) => void;
  initialReason?: string; initialProblem?: LockProblem;
}

/**
 * Sheet to archive a tenant role: shows holders and assignments affected, requires a reason, calls `core.roles.archive` and shows core problems.
 * @bizcity-role UIX GRD
 */
export function ArchiveRoleSheet({ open, call, role, onClose, onDone, initialReason, initialProblem }: ArchiveRoleSheetProps): ReactElement | null {
  const { t } = useT();
  const [reason, setReason] = useState(initialReason ?? '');
  const [shown, setShown] = useState<string | null>(null);
  const [problem, setProblem] = useState<LockProblem | null>(initialProblem ?? null);
  const [busy, setBusy] = useState(false);
  const [leave, setLeave] = useState(false);
  useEffect(() => { if (open && initialReason === undefined && !initialProblem) { setReason(''); setShown(null); setProblem(null); setLeave(false); } }, [open, role.key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const close = () => (reason.trim() && !busy ? setLeave(true) : onClose());
  const submit = async () => {
    const p = reasonProblem(reason);
    if (p) { setShown(p); return; }
    setBusy(true); setProblem(null);
    const r = await runArchive(call, role.key, reason, t);
    setBusy(false);
    if (!r.ok) { setProblem(r.problem); return; }
    onDone?.(r.role);
    onClose();
  };
  return (
    <Sheet open title={t('rolearchive.title', { role: role.label })} onClose={close} busy={busy}
      footer={<><Btn onClick={close} disabled={busy}>{t('lock.cancel')}</Btn><Btn tone="danger" data-act="submit" busy={busy} onClick={submit}>{t('rolearchive.submit')}</Btn></>}>
      <div className="bz-inv">
        <p className="bz-lock-what">{t('rolearchive.consequence', { assignments: role.assignments, count: role.holders })}</p>
        <Field label={t('lock.reason')} required name="reason" htmlFor="bz-ra-reason" hint={t('lock.reason_hint')} error={shown ? t(shown) : null}>
          <input id="bz-ra-reason" value={reason} maxLength={200} disabled={busy} onChange={(e) => { setReason(e.target.value); setShown(null); setProblem(null); }} />
        </Field>
        {problem && <ProblemBox p={problem} />}
      </div>
      <Confirm open={leave} danger={false} title={t('rolecreate.leave_title')} consequence={t('rolecreate.leave_body')} confirmLabel={t('roles.discard')}
        onConfirm={() => { setLeave(false); onClose(); }} onCancel={() => setLeave(false)} />
    </Sheet>
  );
}
