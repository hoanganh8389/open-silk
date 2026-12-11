// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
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
import { useEffect, useState, type FormEvent, type ReactElement, type ReactNode } from 'react';
import type { Call } from './components.js';
import { Btn } from './ui-kit.js';
import { styleEl } from './style-el.js';
import { useT } from './i18n.js';
import {
  authProblem, forgotInput, isLockout, isTokenInvalid, lockLeft, mmss, newPasswordProblems, passwordMeter, rememberedTenant, rememberTenant, retryText, signInInput,
  type AuthProblem, type AuthUser, type LoginResult, type SignInMode,
} from './auth-model.js';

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

/**
 * Props of `SignInScreen`: `call`, `onSignedIn`, branding (`appName`, `subtitle`, `logo`), known `tenantCode`, controlled `mode`, alternative sign-in, footer and initial problem.
 * @bizcity-role CTR UIX GRD
 */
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
  // [2026-12-07 11:05 PM Johnny Chu - Chu Hoàng Anh] S003-21 — từ LoginPage của open-ketoan (S046-9): nhớ mã đơn vị, nút đăng nhập khác (vd qua trang quản trị), chân trang (huy hiệu phiên bản)
  /** Nhớ mã đơn vị lần trước trên máy này (mặc định có). Chỉ khi ô Mã đơn vị hiện. */
  rememberTenantCode?: boolean;
  /** Cách đăng nhập khác của app (vd nút "Đăng nhập bằng tài khoản trang quản trị") — hiện dưới nút chính, sau dòng "hoặc". */
  altSignIn?: ReactNode;
  /** Dưới thẻ (vd phiên bản lõi). */
  footer?: ReactNode;
}

/**
 * Sign-in screen with tenant code, email and password, forgot-password and lockout modes (countdown from `retryAfter`); calls `onSignedIn` with the login result.
 * @bizcity-role UIX GRD
 */
export function SignInScreen({ call, onSignedIn, appName, subtitle, logo, tenantCode, mode: m0, onMode, initialProblem, now, rememberTenantCode = true, altSignIn, footer }: SignInScreenProps): ReactElement {
  const { t } = useT();
  const [own, setOwn] = useState<SignInMode>(isLockout(initialProblem) ? 'locked' : 'login');
  const mode = m0 ?? own;
  const go = (m: SignInMode) => { if (onMode) onMode(m); else setOwn(m); };
  const [tenant, setTenant] = useState(() => (tenantCode || !rememberTenantCode ? '' : rememberedTenant()));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<AuthProblem | null>(initialProblem ?? null);
  const [sent, setSent] = useState(false);
  // [2026-12-07 11:05 PM Johnny Chu - Chu Hoàng Anh] S003-21 u1 ③ — đếm ngược theo retryAfter; hết giờ thì nút Đăng nhập tự mở lại
  const [clock, setClock] = useState(() => now ?? Date.now());
  const [lockedAt, setLockedAt] = useState(() => now ?? Date.now());
  const left = problem?.retryAfter ? lockLeft(problem.retryAfter, lockedAt, clock) : 0;
  useEffect(() => {
    if (mode !== 'locked' || !left) return undefined;
    const id = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(id);
  }, [mode, left > 0]);

  const signIn = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setProblem(null);
    try {
      const r = await call('core.auth.login', signInInput({ tenantCode: tenant, email, password }, tenantCode)) as LoginResult;
      setPassword('');
      if (!tenantCode && rememberTenantCode) rememberTenant(tenant);
      onSignedIn(r);
    } catch (err) {
      const p = authProblem(err, t);
      setProblem(p);
      if (isLockout(p)) { const at = Date.now(); setLockedAt(at); setClock(at); go('locked'); }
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
  const back = () => { setProblem(null); setSent(false); setPassword(''); go('login'); };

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
    </form>{footer}</div>;
  }

  if (mode === 'locked') {
    return <div className="bz-signin"><div className="bz-signin-card">
      <Head title={t('auth.locked.title')} logo={logo} />
      <div className="bz-signin-warn" role="alert"><b>{problem?.message ?? t('auth.err.auth_temporarily_locked')}</b>
        {problem?.retryAfter ? <> {retryText(problem.retryAfter, t, lockedAt)}</> : null} {t('auth.locked.not_you')}
        {problem ? <span className="bz-signin-ref">{[problem.reason, problem.requestId].filter(Boolean).join(' · ')}</span> : null}</div>
      {email ? <label className="bz-signin-f">{t('auth.field.email')}<input name="email" value={email} readOnly /></label> : null}
      <Btn tone="primary" className="bz-signin-wide" disabled={left > 0} onClick={back}>{left > 0 ? t('auth.locked.wait', { left: mmss(left) }) : t('auth.login.submit')}</Btn>
      <button type="button" className="bz-signin-link" onClick={() => { setProblem(null); go('forgot'); }}>{t('auth.locked.forgot')}</button>
    </div>{footer}</div>;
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
    {altSignIn ? <><div className="bz-signin-or">{t('auth.or')}</div>{altSignIn}</> : null}
  </form>{footer}</div>;
}

/**
 * Props of `ChangePasswordScreen`: `call`, `onChanged` (receives the new login), optional `user`, `onSignedOut`, `minLength` and `logo`.
 * @bizcity-role CTR UIX GRD
 */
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
/**
 * Screen that forces a user with a temporary password to set a new one, validating length and confirmation locally before calling the server.
 * @bizcity-role UIX GRD
 */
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
    <NewPasswordFields next={next} confirm={confirm} setNext={setNext} setConfirm={setConfirm} minLength={minLength} />
    {local.length ? <div className="bz-signin-bad" role="alert">{local.map((s) => <div key={s}>{s}</div>)}</div> : null}
    {problem ? <Problem p={problem} /> : null}
    <Btn tone="primary" type="submit" busy={busy} className="bz-signin-wide">{t('auth.change.submit')}</Btn>
    {onSignedOut ? <SignOutButton call={call} onSignedOut={onSignedOut} className="bz-signin-link" /> : null}
  </form></div>;
}

// [2026-12-07 11:05 PM Johnny Chu - Chu Hoàng Anh] S003-21 — thước độ mạnh khi gõ mật khẩu mới (mockup u9 ①); luật thật ở máy chủ
/**
 * Render a four-step strength meter (`role="meter"`) for a new password; the server still enforces the real rules.
 * @bizcity-role UIX
 */
export function PasswordMeter({ value, minLength = 10 }: { value: string; minLength?: number }): ReactElement {
  const { t } = useT();
  const n = passwordMeter(value, minLength);
  return <span className="bz-signin-meter" role="meter" aria-valuemin={0} aria-valuemax={4} aria-valuenow={n} aria-label={t('auth.meter', { n })}>
    {[1, 2, 3, 4].map((i) => <i key={i} className={i <= n ? 'on' : undefined} />)}</span>;
}

/** Hai ô mật khẩu mới + thước + câu luật; dùng chung cho nhận lời mời, đặt lại, bắt đổi mật khẩu tạm. */
function NewPasswordFields({ next, confirm, setNext, setConfirm, minLength }: { next: string; confirm: string; setNext: (v: string) => void; setConfirm: (v: string) => void; minLength: number }) {
  const { t } = useT();
  return <>
    <label className="bz-signin-f">{t('auth.change.new')}
      <input name="newPassword" type="password" autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} />
      <PasswordMeter value={next} minLength={minLength} />
      <small className="bz-signin-sub">{t('auth.password.rules', { min: minLength })}</small></label>
    <label className="bz-signin-f">{t('auth.change.confirm')}
      <input name="confirmPassword" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
  </>;
}

/**
 * Props of `AuthLinkInvalid`: optional `problem` (for its request id), `onRequestReset`, `onBackToLogin` and `logo`.
 * @bizcity-role CTR UIX
 */
export interface AuthLinkInvalidProps {
  problem?: AuthProblem | null;
  /** Mở khung "Quên mật khẩu" (gửi yêu cầu đặt lại mới). */
  onRequestReset?: () => void;
  onBackToLogin: () => void;
  logo?: ReactNode;
}

// [2026-12-07 11:05 PM Johnny Chu - Chu Hoàng Anh] S003-21 u9 ③ — liên kết hết hạn / đã dùng / sai: MỘT câu cho cả ba (không cho người lạ dò mã)
/**
 * Card shown for an expired, used or wrong email link, using one message for all three cases, with buttons to request a new reset or go back to sign-in.
 * @bizcity-role UIX GRD
 */
export function AuthLinkInvalid({ problem, onRequestReset, onBackToLogin, logo }: AuthLinkInvalidProps): ReactElement {
  const { t } = useT();
  return <div className="bz-signin"><div className="bz-signin-card">
    <Head title={t('auth.link.title')} logo={logo} />
    <div className="bz-signin-bad" role="alert">{t('auth.link.why')}
      <span className="bz-signin-ref">{['AUTH_TOKEN_INVALID', problem?.requestId].filter(Boolean).join(' · ')}</span></div>
    <p className="bz-signin-sub">{t('auth.link.fix')}</p>
    {onRequestReset ? <Btn tone="primary" className="bz-signin-wide" onClick={onRequestReset}>{t('auth.link.request')}</Btn> : null}
    <button type="button" className="bz-signin-link" onClick={onBackToLogin}>{t('auth.back_to_login')}</button>
  </div></div>;
}

interface InviteInfo { tenantName: string; email: string; invitedBy: string; role: string }
/**
 * Props of `AcceptInviteScreen`: `call`, invite `token`, `onSignedIn`, navigation callbacks, `minLength`, `logo` and optional initial invite / problem.
 * @bizcity-role CTR UIX
 */
export interface AcceptInviteScreenProps {
  call: Call;
  /** Mã trong liên kết thư (parseAuthLink). */
  token: string;
  /** Nhận lời mời xong là đăng nhập luôn (LoginResult). */
  onSignedIn: (r: LoginResult) => void;
  onRequestReset?: () => void;
  onBackToLogin: () => void;
  minLength?: number;
  logo?: ReactNode;
  /** Lời mời có sẵn (render máy chủ / test) — bỏ qua bước đọc. */
  initialInvite?: InviteInfo;
  /** Lỗi có sẵn (render máy chủ / test): AUTH_TOKEN_INVALID ⇒ khung u9 ③. */
  initialProblem?: AuthProblem;
}

// [2026-12-07 11:05 PM Johnny Chu - Chu Hoàng Anh] S003-21 u9 ① — nhận lời mời: đọc lời mời (core.auth.invite.inspect, không tiêu mã) ⇒ đặt mật khẩu (core.auth.invite.accept) ⇒ vào luôn
/**
 * Invite acceptance screen: reads the invite with `core.auth.invite.inspect`, lets the user set name and password, accepts it and signs in.
 * @bizcity-role UIX GRD
 */
export function AcceptInviteScreen({ call, token, onSignedIn, onRequestReset, onBackToLogin, minLength = 10, logo, initialInvite, initialProblem }: AcceptInviteScreenProps): ReactElement {
  const { t } = useT();
  const [invite, setInvite] = useState<InviteInfo | null>(initialInvite ?? null);
  const [problem, setProblem] = useState<AuthProblem | null>(initialProblem ?? null);
  const [fullName, setFullName] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (initialInvite || initialProblem) return undefined;
    let live = true;
    call('core.auth.invite.inspect', { token }).then((r) => { if (live) setInvite(r as InviteInfo); }, (e: unknown) => { if (live) setProblem(authProblem(e, t)); });
    return () => { live = false; };
  }, [token]);
  if (isTokenInvalid(problem)) return <AuthLinkInvalid problem={problem} onRequestReset={onRequestReset} onBackToLogin={onBackToLogin} logo={logo} />;
  const local = tried ? newPasswordProblems(next, confirm, minLength, t) : [];
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (busy || newPasswordProblems(next, confirm, minLength, t).length) return;
    setBusy(true); setProblem(null);
    try { onSignedIn(await call('core.auth.invite.accept', { token, newPassword: next, ...(fullName.trim() ? { fullName: fullName.trim() } : {}) }) as LoginResult); }
    catch (err) { setProblem(authProblem(err, t)); }
    finally { setBusy(false); }
  };
  if (!invite) {
    return <div className="bz-signin"><div className="bz-signin-card"><Head title={t('auth.invite.loading')} logo={logo} />
      {problem ? <Problem p={problem} /> : <p className="bz-signin-sub" role="status">{t('auth.invite.loading')}</p>}</div></div>;
  }
  return <div className="bz-signin"><form className="bz-signin-card" onSubmit={submit}>
    <Head title={t('auth.invite.title', { tenant: invite.tenantName })} logo={logo} />
    <dl className="bz-signin-kv">
      <dt>{t('auth.invite.tenant')}</dt><dd>{invite.tenantName}</dd>
      <dt>{t('auth.field.email')}</dt><dd>{invite.email}</dd>
      <dt>{t('auth.invite.by')}</dt><dd>{invite.invitedBy}</dd>
      <dt>{t('auth.invite.role')}</dt><dd>{invite.role}</dd>
    </dl>
    <input type="email" name="username" autoComplete="username" value={invite.email} readOnly hidden />
    <label className="bz-signin-f">{t('auth.invite.full_name')}
      <input name="fullName" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} /></label>
    <NewPasswordFields next={next} confirm={confirm} setNext={setNext} setConfirm={setConfirm} minLength={minLength} />
    {local.length ? <div className="bz-signin-bad" role="alert">{local.map((s) => <div key={s}>{s}</div>)}</div> : null}
    {problem ? <Problem p={problem} /> : null}
    <Btn tone="primary" type="submit" busy={busy} className="bz-signin-wide">{t('auth.invite.submit')}</Btn>
  </form></div>;
}

/**
 * Props of `ResetPasswordScreen`: `call`, reset `token`, `onBackToLogin`, `onRequestReset`, `minLength`, `logo` and optional initial problem.
 * @bizcity-role CTR UIX
 */
export interface ResetPasswordScreenProps {
  call: Call;
  token: string;
  /** Đổi xong: lõi KHÔNG tự đăng nhập (Q-U-4) ⇒ về màn đăng nhập. */
  onBackToLogin: () => void;
  onRequestReset?: () => void;
  minLength?: number;
  logo?: ReactNode;
  /** Lỗi có sẵn (render máy chủ / test): AUTH_TOKEN_INVALID ⇒ khung u9 ③. */
  initialProblem?: AuthProblem;
}

// [2026-12-07 11:05 PM Johnny Chu - Chu Hoàng Anh] S003-21 u9 ② — đặt lại mật khẩu từ thư (core.auth.password.reset); mọi máy đang đăng nhập bị đăng xuất
/**
 * Screen that sets a new password from an email reset link; on success it does not sign in but sends the user back to sign-in, and shows `AuthLinkInvalid` for bad tokens.
 * @bizcity-role UIX GRD
 */
export function ResetPasswordScreen({ call, token, onBackToLogin, onRequestReset, minLength = 10, logo, initialProblem }: ResetPasswordScreenProps): ReactElement {
  const { t } = useT();
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState<AuthProblem | null>(initialProblem ?? null);
  if (isTokenInvalid(problem)) return <AuthLinkInvalid problem={problem} onRequestReset={onRequestReset} onBackToLogin={onBackToLogin} logo={logo} />;
  const local = tried ? newPasswordProblems(next, confirm, minLength, t) : [];
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (busy || newPasswordProblems(next, confirm, minLength, t).length) return;
    setBusy(true); setProblem(null);
    try { await call('core.auth.password.reset', { token, newPassword: next }); setNext(''); setConfirm(''); setDone(true); }
    catch (err) { setProblem(authProblem(err, t)); }
    finally { setBusy(false); }
  };
  if (done) {
    return <div className="bz-signin"><div className="bz-signin-card"><Head title={t('auth.reset.title')} logo={logo} />
      <div className="bz-signin-ok" role="status">{t('auth.reset.done')}</div>
      <Btn tone="primary" className="bz-signin-wide" onClick={onBackToLogin}>{t('auth.login.submit')}</Btn></div></div>;
  }
  return <div className="bz-signin"><form className="bz-signin-card" onSubmit={submit}>
    <Head title={t('auth.reset.title')} logo={logo} />
    <NewPasswordFields next={next} confirm={confirm} setNext={setNext} setConfirm={setConfirm} minLength={minLength} />
    {local.length ? <div className="bz-signin-bad" role="alert">{local.map((s) => <div key={s}>{s}</div>)}</div> : null}
    {problem ? <Problem p={problem} /> : null}
    <dl className="bz-signin-kv"><dt>{t('auth.reset.after_k')}</dt><dd>{t('auth.reset.after_v')}</dd></dl>
    <Btn tone="primary" type="submit" busy={busy} className="bz-signin-wide">{t('auth.reset.submit')}</Btn>
    <button type="button" className="bz-signin-link" onClick={onBackToLogin}>{t('auth.back_to_login')}</button>
  </form></div>;
}

/**
 * Props of `SignOutButton`: `call`, `onSignedOut` (called after the server revoked the session), `all` devices flag, `className` and `label`.
 * @bizcity-role CTR UIX
 */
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
/**
 * Sign-out button that calls `core.auth.logout` and only calls `onSignedOut` on success; on failure it shows an inline error instead.
 * @bizcity-role UIX GRD
 */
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
/**
 * Token-only CSS for the sign-in / password screens (`.bz-signin*` classes), including a narrow-screen variant.
 * @bizcity-role UIX
 */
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
.bz-signin-warn{border:1px solid var(--warning);background:var(--warning-soft);border-radius:var(--radius);padding:var(--space-3);font-size:var(--fs-sm)}
.bz-signin-or{text-align:center;color:var(--muted-foreground);font-size:var(--fs-xs)}
.bz-signin-kv{display:grid;grid-template-columns:auto 1fr;gap:var(--space-1) var(--space-3);margin:0;font-size:var(--fs-sm)}
.bz-signin-kv dt{color:var(--muted-foreground)}
.bz-signin-kv dd{margin:0;font-weight:500}
.bz-signin-meter{display:grid;grid-template-columns:repeat(4,1fr);gap:var(--space-1)}
.bz-signin-meter i{height:4px;border-radius:var(--radius);background:var(--input)}
.bz-signin-meter i.on{background:var(--success)}
.bz-signin-f input[readonly]{background:var(--muted);color:var(--muted-foreground)}
.bz-signin-out{display:inline-flex;align-items:center;gap:var(--space-2)}
.bz-signin-out-err{color:var(--destructive);font-size:var(--fs-sm)}
@media (max-width:640px){.bz-signin{padding:var(--space-3)}.bz-signin-card{padding:var(--space-5)}}
/* [2026-12-08 08:50 PM Johnny Chu - Chu Hoàng Anh] S003-21 u8a — điện thoại: nút đăng nhập 44 px */
@media (max-width:640px){.bz-signin-wide,.bz-signin .bz-btn{min-height:var(--control)}}
`;

/**
 * Render a `<style>` element that injects `AUTH_CSS` once.
 * @bizcity-role UIX
 */
export function AuthStyles(): ReactElement {
  return styleEl('signin', AUTH_CSS);
}
