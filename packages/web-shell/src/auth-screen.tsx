// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 10:29 PM Johnny Chu - Chu Hoàng Anh] S003-21 u1 · u9 — màn đăng nhập mặc định của lõi (chủ 2026-12-07: "UI UX signin, signout mặc định ở lõi open-silk";
//   chủ duyệt mockup u1, u9 — docs/ui/mockup-src/nguoi-dung-vai.html). App dùng màn này, không tự vẽ màn đăng nhập riêng.
/**
 *   <UiKitStyles /><AuthStyles />
 *   <SignInScreen call={call} appName="Hoa Mai" tenantCode={maTheoTenMien} onSignedIn={(r) => …} />   u1 ① đăng nhập · ② quên mật khẩu · ③ tạm khoá
 *   <ChangePasswordScreen call={call} user={r.user} onChanged={(r2) => …} onSignedOut={…} />          u9 ④ bắt đổi mật khẩu tạm lần đầu
 *   <SignOutButton call={call} onSignedOut={() => …} />                                                 nút Đăng xuất: thu hồi phiên ở MÁY CHỦ rồi mới báo app
 * Luật: mọi gọi qua `call` (core.auth.*); không tự lưu vé — app giữ `accessToken` nhận ở onSignedIn / onChanged.
 * Câu báo sai giống nhau dù email có hay không (lõi trả một lý do cho mọi trường hợp — màn không thêm gì lộ tài khoản).
 */
import { useState, type FormEvent, type ReactElement, type ReactNode } from 'react';
import type { Call } from './components.js';
import { Btn } from './ui-kit.js';
import { styleEl } from './style-el.js';
import { useT } from './i18n.js';
import { authProblem, forgotInput, isLockout, newPasswordProblems, retryText, signInInput, type AuthProblem, type AuthUser, type LoginResult, type SignInMode } from './auth-model.js';

// [2026-12-07 10:29 PM Johnny Chu - Chu Hoàng Anh] S003-21 — biểu tượng mặc định (cột biểu đồ, giống trang đăng nhập ERP); app thay bằng `logo`
const DefaultLogo = () => <span className="bz-signin-logo" aria-hidden="true">
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>
</span>;

function Head({ title, subtitle, logo }: { title: string; subtitle?: ReactNode; logo?: ReactNode }) {
  return <div className="bz-signin-head">{logo ?? <DefaultLogo />}<div><h1>{title}</h1>{subtitle ? <p className="bz-signin-sub">{subtitle}</p> : null}</div></div>;
}

function Problem({ p }: { p: AuthProblem }) {
  return <div className="bz-signin-bad" role="alert"><b>{p.message}</b>{p.hint ? <> {p.hint}</> : null}
    <span className="bz-signin-ref">{[p.reason, p.requestId].filter(Boolean).join(' · ')}</span></div>;
}

export interface SignInScreenProps {
  call: Call;
  /** Đã nhận lời đăng nhập (vé + người dùng). `mustChangePassword` ⇒ app mở ChangePasswordScreen (nextAfterSignIn). */
  onSignedIn: (r: LoginResult) => void;
  /** Tên app / đơn vị trên tiêu đề: "Đăng nhập {appName}". */
  appName?: string;
  subtitle?: ReactNode;
  logo?: ReactNode;
  /** Mã đơn vị đã biết theo tên miền (Q-U-2) ⇒ ẩn ô Mã đơn vị. Thiếu ⇒ hiện ô (bỏ trống được khi bản cài một đơn vị). */
  tenantCode?: string;
  /** Khung đang mở; app giữ trên URL nếu muốn (R-ROUTE). Thiếu ⇒ màn tự giữ. */
  mode?: SignInMode; onMode?: (m: SignInMode) => void;
  /** Lỗi có sẵn (render máy chủ / test). */
  initialProblem?: AuthProblem;
  /** Giờ cố định cho test câu "thử lại lúc…". */
  now?: number;
}

export function SignInScreen({ call, onSignedIn, appName, subtitle, logo, tenantCode, mode: m0, onMode, initialProblem, now }: SignInScreenProps): ReactElement {
  const { t } = useT();
  const [own, setOwn] = useState<SignInMode>(isLockout(initialProblem) ? 'locked' : 'login');
  const mode = m0 ?? own;
  const go = (m: SignInMode) => { if (onMode) onMode(m); else setOwn(m); };
  const [tenant, setTenant] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<AuthProblem | null>(initialProblem ?? null);
  const [sent, setSent] = useState(false);

  const signIn = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setProblem(null);
    try {
      const r = await call('core.auth.login', signInInput({ tenantCode: tenant, email, password }, tenantCode)) as LoginResult;
      setPassword('');
      onSignedIn(r);
    } catch (err) {
      const p = authProblem(err, t);
      setProblem(p);
      if (isLockout(p)) go('locked');
    } finally { setBusy(false); }
  };
  const forgot = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setProblem(null);
    try { await call('core.auth.password.forgot', forgotInput({ tenantCode: tenant, email }, tenantCode)); setSent(true); }
    catch (err) { setProblem(authProblem(err, t)); }
    finally { setBusy(false); }
  };
  const back = () => { setProblem(null); setSent(false); go('login'); };

  const tenantField = tenantCode ? null : <label className="bz-signin-f">{t('auth.field.tenant')}
    <input name="tenantCode" autoComplete="organization" value={tenant} onChange={(e) => setTenant(e.target.value)} /></label>;
  const emailField = <label className="bz-signin-f">{t('auth.field.email')}
    <input name="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>;

  if (mode === 'forgot') {
    return <div className="bz-signin"><form className="bz-signin-card" onSubmit={forgot}>
      <Head title={t('auth.forgot.title')} logo={logo} />
      {sent ? <div className="bz-signin-ok" role="status">{t('auth.forgot.sent')}</div> : <>
        {tenantField}{emailField}
        {problem ? <Problem p={problem} /> : null}
        <Btn tone="primary" type="submit" busy={busy} className="bz-signin-wide">{t('auth.forgot.submit')}</Btn>
      </>}
      <button type="button" className="bz-signin-link" onClick={back}>{t('auth.back_to_login')}</button>
    </form></div>;
  }

  if (mode === 'locked') {
    return <div className="bz-signin"><div className="bz-signin-card">
      <Head title={t('auth.locked.title')} logo={logo} />
      <div className="bz-signin-bad" role="alert"><b>{problem?.message ?? t('auth.err.auth_temporarily_locked')}</b>
        {problem?.retryAfter ? <> {retryText(problem.retryAfter, t, now)}</> : null}
        {problem ? <span className="bz-signin-ref">{[problem.reason, problem.requestId].filter(Boolean).join(' · ')}</span> : null}</div>
      <p className="bz-signin-sub">{t('auth.locked.not_you')}</p>
      <Btn tone="primary" className="bz-signin-wide" onClick={back}>{t('auth.back_to_login')}</Btn>
      <button type="button" className="bz-signin-link" onClick={() => { setProblem(null); go('forgot'); }}>{t('auth.login.forgot')}</button>
    </div></div>;
  }

  return <div className="bz-signin"><form className="bz-signin-card" onSubmit={signIn}>
    <Head title={appName ? t('auth.login.title_app', { app: appName }) : t('auth.login.title')} subtitle={subtitle} logo={logo} />
    {tenantField}{emailField}
    <label className="bz-signin-f"><span className="bz-signin-row">{t('auth.field.password')}
      <button type="button" className="bz-signin-link" onClick={() => go('forgot')}>{t('auth.login.forgot')}</button></span>
      <span className="bz-signin-pw"><input name="password" type={show ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <button type="button" className="bz-signin-link" aria-pressed={show} onClick={() => setShow(!show)}>{show ? t('auth.password.hide') : t('auth.password.show')}</button></span></label>
    {problem ? <Problem p={problem} /> : null}
    <Btn tone="primary" type="submit" busy={busy} className="bz-signin-wide">{busy ? t('auth.login.busy') : t('auth.login.submit')}</Btn>
  </form></div>;
}

export interface ChangePasswordScreenProps {
  call: Call;
  /** Đổi xong ⇒ vé MỚI (lõi thu hồi mọi phiên khác). */
  onChanged: (r: LoginResult) => void;
  user?: AuthUser;
  /** Bỏ qua bằng cách đăng xuất (không vào app được với mật khẩu tạm). */
  onSignedOut?: () => void;
  /** Độ dài tối thiểu để báo sớm; máy chủ vẫn kiểm theo cài đặt của đơn vị. */
  minLength?: number;
  logo?: ReactNode;
}

// [2026-12-07 10:29 PM Johnny Chu - Chu Hoàng Anh] S003-21 u9 ④ — bắt đổi mật khẩu tạm lần đầu (lõi chặn mọi action khác bằng AUTH_PASSWORD_CHANGE_REQUIRED)
export function ChangePasswordScreen({ call, onChanged, user, onSignedOut, minLength = 10, logo }: ChangePasswordScreenProps): ReactElement {
  const { t } = useT();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<AuthProblem | null>(null);
  const local = tried ? newPasswordProblems(next, confirm, minLength, t) : [];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (busy || newPasswordProblems(next, confirm, minLength, t).length) return;
    setBusy(true); setProblem(null);
    try { onChanged(await call('core.auth.change-password', { currentPassword: current, newPassword: next }) as LoginResult); }
    catch (err) { setProblem(authProblem(err, t)); }
    finally { setBusy(false); }
  };

  return <div className="bz-signin"><form className="bz-signin-card" onSubmit={submit}>
    <Head title={t('auth.change.title')} subtitle={user?.email ? t('auth.change.for', { email: user.email }) : undefined} logo={logo} />
    <p className="bz-signin-sub">{t('auth.change.why')}</p>
    <label className="bz-signin-f">{t('auth.change.current')}
      <input name="currentPassword" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
    <label className="bz-signin-f">{t('auth.change.new')}
      <input name="newPassword" type="password" autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} /></label>
    <label className="bz-signin-f">{t('auth.change.confirm')}
      <input name="confirmPassword" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
    {local.length ? <div className="bz-signin-bad" role="alert">{local.map((s) => <div key={s}>{s}</div>)}</div> : null}
    {problem ? <Problem p={problem} /> : null}
    <Btn tone="primary" type="submit" busy={busy} className="bz-signin-wide">{t('auth.change.submit')}</Btn>
    {onSignedOut ? <SignOutButton call={call} onSignedOut={onSignedOut} className="bz-signin-link" /> : null}
  </form></div>;
}

export interface SignOutButtonProps {
  call: Call;
  /** Gọi SAU KHI máy chủ đã thu hồi phiên; app bỏ vé và về màn đăng nhập. */
  onSignedOut: () => void;
  /** Đăng xuất mọi thiết bị. */
  all?: boolean;
  className?: string;
  label?: string;
}

// [2026-12-07 10:29 PM Johnny Chu - Chu Hoàng Anh] S003-21 — nút Đăng xuất: lỗi ⇒ nói "chưa đăng xuất được", KHÔNG báo app đã ra (phiên có thể còn mở ở máy chủ)
export function SignOutButton({ call, onSignedOut, all, className, label }: SignOutButtonProps): ReactElement {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const out = async () => {
    if (busy) return;
    setBusy(true); setFailed(null);
    try { await call('core.auth.logout', all ? { all: true } : {}); onSignedOut(); }
    catch (err) { setFailed(authProblem(err, t).message); }
    finally { setBusy(false); }
  };
  return <span className="bz-signin-out">
    <Btn tone="ghost" busy={busy} className={className} onClick={out}>{label ?? (all ? t('auth.logout.all') : t('auth.logout'))}</Btn>
    {failed ? <span className="bz-signin-out-err" role="alert">{t('auth.logout.failed', { message: failed })}</span> : null}
  </span>;
}

// [2026-12-07 10:29 PM Johnny Chu - Chu Hoàng Anh] S003-21 — kiểu: chỉ token (SC-UX-1); nền tối như trang đăng nhập ERP (foreground ⇒ primary), thẻ trắng, nút chính full-width; có bản ≤ 640 px
export const AUTH_CSS = `
.bz-signin{min-height:100vh;display:grid;place-items:center;padding:var(--space-6);background:linear-gradient(135deg,var(--foreground),var(--primary));font-family:var(--font-sans);color:var(--foreground)}
.bz-signin-card{width:100%;max-width:400px;background:var(--card);border-radius:var(--radius-lg);box-shadow:var(--shadow);padding:var(--space-7);display:grid;gap:var(--space-4)}
.bz-signin-head{display:flex;align-items:center;gap:var(--space-3)}
.bz-signin-head h1{margin:0;font-size:var(--fs-xl);line-height:1.25}
.bz-signin-sub{margin:0;color:var(--muted-foreground);font-size:var(--fs-sm)}
.bz-signin-logo{width:40px;height:40px;border-radius:var(--radius);display:grid;place-items:center;background:var(--foreground);color:var(--primary-soft);flex:none}
.bz-signin-f{display:grid;gap:var(--space-1);font-size:var(--fs-sm);font-weight:500}
.bz-signin-f input{height:var(--control);padding:0 var(--space-3);border:1px solid var(--input);border-radius:var(--radius);font:inherit;font-weight:400;background:var(--card);color:var(--foreground);min-width:0}
.bz-signin-f input:focus{outline:2px solid var(--primary);outline-offset:1px}
.bz-signin-row{display:flex;justify-content:space-between;align-items:baseline;gap:var(--space-2)}
.bz-signin-pw{display:flex;align-items:center;gap:var(--space-2)}
.bz-signin-pw input{flex:1}
.bz-signin-link{background:none;border:0;padding:0;color:var(--primary);cursor:pointer;font:inherit;font-size:var(--fs-sm);justify-self:center}
.bz-signin-bad{border:1px solid var(--destructive);background:var(--destructive-soft);border-radius:var(--radius);padding:var(--space-3);font-size:var(--fs-sm)}
.bz-signin-ok{border:1px solid var(--success);background:var(--success-soft);border-radius:var(--radius);padding:var(--space-3);font-size:var(--fs-sm)}
.bz-signin-ref{display:block;margin-top:var(--space-1);font-family:var(--font-mono);font-size:var(--fs-xs);color:var(--muted-foreground)}
.bz-signin-wide{width:100%;justify-content:center;height:40px}
.bz-signin-out{display:inline-flex;align-items:center;gap:var(--space-2)}
.bz-signin-out-err{color:var(--destructive);font-size:var(--fs-sm)}
@media (max-width:640px){.bz-signin{padding:var(--space-3)}.bz-signin-card{padding:var(--space-5)}}
`;

export function AuthStyles(): ReactElement {
  return styleEl('signin', AUTH_CSS);
}
