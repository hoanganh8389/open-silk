// @bizcity-layer P permissions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 03:08 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 — B6 lát 2 (PHASE-003 · 50, chủ duyệt 2026-12-04): luồng mã một lần của bizcity_users@1 1.2.0 §10.1, §12 —
//   quên / đặt lại mật khẩu, nhận lời mời (xem + nhận), tự đăng ký (theo cài đặt, mặc định tắt) + xác nhận, và core.users.invite (§16.1).
/**
 * MÃ MỘT LẦN — gộp vào `AUTH_ACTIONS` / `USER_ACTIONS` ở auth-actions.ts (app mount như lát 1; lõi không tự mở đường, R-USER-33).
 *
 *   core.auth.password.forgot  POST /api/v1/auth/password/forgot  công khai            {tenantCode?, email} → {accepted: true} (luôn cùng câu)
 *   core.auth.password.reset   POST /api/v1/auth/password/reset   công khai (mang mã)  {token, newPassword} → {ok: true} (không tự đăng nhập, Q-U-4)
 *   core.auth.invite.inspect   GET  /api/v1/auth/invite           công khai (mang mã)  ?token → InviteInspect (không tiêu mã)
 *   core.auth.invite.accept    POST /api/v1/auth/invite/accept    công khai (mang mã)  {token, fullName?, newPassword} → LoginResult (đăng nhập luôn)
 *   core.auth.register         POST /api/v1/auth/register         công khai khi bizcity.auth.self_signup ≠ off  {tenantCode?, email, fullName, password} → {accepted: true}
 *   core.auth.signup.verify    POST /api/v1/auth/signup/verify    công khai (mang mã)  {token} → {ok: true}   (id chốt ở lõi — Q-USER-10 của chuẩn)
 *   core.users.invite          POST /api/v1/users/invite          users:write           {email, fullName, role} → {user, inviteExpiresAt}
 *
 * Mã: 32 byte base64url, CHỈ lưu băm (tokenHash), tra bằng băm, dùng một lần (UPDATE … WHERE used_at IS NULL — chỉ một lời gọi thắng), mã mới huỷ mã còn sống
 * cùng (user, kind) — chỉ mục duy nhất một phần của 0022 giữ "một mã còn sống". Mọi trường hợp hỏng ⇒ AUTH_TOKEN_INVALID (oneTimeTokenDecision).
 * Không lộ tài khoản (R-USER-25): forgot / register trả cùng một câu cho email có và không có; việc phụ thuộc tài khoản và thư chạy SAU commit, không chờ.
 * forgot: tìm người, phát mã và bằng chứng cũng chạy sau khi trả lời (L-221) — app / test đọc mã ngay sau lời gọi phải chờ thư.
 * Bộ hãm (§14.2): forgot.email 3 / (đơn vị, email) / giờ · register.ip 10 / IP / giờ · token.ip 30 / IP / 15 phút.
 * Bí mật (R-USER-30): mật khẩu / mã là đầu vào bí mật (secretInput); không vào log, bằng chứng, sự kiện; liên kết thư đặt mã sau `#`.
 * Cài đặt đơn vị `bizcity.auth.*` (R-USER-27, chỉ siết): self_signup, self_signup_role, self_signup_domains, invite_ttl_hours, password_min_length.
 */
import { assertApprovalCap } from './security/approval-cap.js';
import { sql } from 'kysely';
import { z } from 'zod';
import { ERROR_CODES } from '@bizcity/contracts';
import { env } from '../config/env.js';
import { db, type Db } from '../db/client.js';
import { defineAction, requestHash, redactSecrets, type ActionContext, type AnyActionDef } from './actions.js';
import { writeEvidence } from './audit.js';
import { isHighRiskPermission, rolePermissions } from './auth.js';
import { AppError, Errors } from './errors.js';
import { emitEvent } from './events.js';
import { defineMessages, LOCALE_KEY, resolveLocale, t } from './i18n.js';
import { currentMailer, maskEmail, type MailKind, type Mailer, type TransactionalMail } from './mailer.js';
import { sendNotification } from './notify.js';
import { isKnownRole, roleDef, ROLE_KEY_RE } from './roles.js';
import * as P from './security/auth-policy.js';
import { hashPassword } from './security/password.js';
import { bumpSession } from './security/session-state.js';
import { getSetting, registerCoreSetting } from './settings.js';
import {
  authError, caller, enforceThrottle, enterTenant, issueSession, LoginResultSchema, resolveTenant, revokeSessions, safeIp, toSec, Transport, weakPassword,
} from './auth-session.js';

/* ── cài đặt đơn vị bizcity.auth.* (§13, R-USER-27: chỉ siết — khoảng giá trị của valueType chặn giá trị nới khi lưu) ── */

/**
 * Frozen map of tenant auth setting keys (`bizcity.auth.*`: self-signup mode/role/domains, invite TTL, password minimum length, lockout threshold); importing registers them as core settings.
 * @bizcity-role CTR GRD
 */
export const AUTH_SETTING = Object.freeze({
  selfSignup: 'bizcity.auth.self_signup',
  selfSignupRole: 'bizcity.auth.self_signup_role',
  selfSignupDomains: 'bizcity.auth.self_signup_domains',
  inviteTtlHours: 'bizcity.auth.invite_ttl_hours',
  passwordMinLength: 'bizcity.auth.password_min_length',
  // [2026-12-05 05:30 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B — ngưỡng tạm khoá của đơn vị (§13: 3…5, chỉ siết); các hàm dùng chung của lát 2 được xuất cho users-admin-actions.ts
  lockoutThreshold: 'bizcity.auth.lockout_threshold',
});
const base = { owner: 'core', scopes: ['tenant'], storage: 'setting_values', class: 'B' as const, permission: 'settings:write' };
registerCoreSetting({ ...base, key: AUTH_SETTING.selfSignup, default: '"off"', valueType: 'enum(off|request|open)', label: 'Tự đăng ký vào đơn vị (off · request chờ duyệt · open)' });
registerCoreSetting({ ...base, key: AUTH_SETTING.selfSignupRole, default: '""', valueType: 'string', label: 'Vai của người tự đăng ký (chế độ open — vai không có quyền rủi ro cao)' });
registerCoreSetting({ ...base, key: AUTH_SETTING.selfSignupDomains, default: '[]', valueType: 'string[]', label: 'Tên miền email được tự đăng ký (trống = mọi tên miền)' });
registerCoreSetting({ ...base, key: AUTH_SETTING.inviteTtlHours, default: '72', valueType: 'integer[1..72]', label: 'Hạn lời mời (giờ, tối đa 72)' });
registerCoreSetting({ ...base, key: AUTH_SETTING.passwordMinLength, default: '10', valueType: 'integer[10..128]', label: 'Độ dài mật khẩu tối thiểu (10–128)' });
// [2026-12-05 05:30 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B — bizcity.auth.lockout_threshold: 5 lần sai mặc định, đơn vị chỉ được hạ xuống 3…5
registerCoreSetting({ ...base, key: AUTH_SETTING.lockoutThreshold, default: '5', valueType: 'integer[3..5]', label: 'Số lần sai mật khẩu liên tiếp thì tạm khoá (3–5)' });
/**
 * Ngưỡng tạm khoá của đơn vị: nằm trong 3…5, không bao giờ cao hơn mặc định của chuẩn.
 * @bizcity-role GRD POL
 */
export const lockoutThresholdOf = async (tx: Db, tenantId: string): Promise<number> => {
  const n = Number(await authSetting(tx, tenantId, AUTH_SETTING.lockoutThreshold, P.AUTH_POLICY.lockoutThreshold));
  return Number.isInteger(n) ? Math.min(P.AUTH_POLICY.lockoutThreshold, Math.max(3, n)) : P.AUTH_POLICY.lockoutThreshold;
};

/**
 * Đọc một khoá bizcity.auth.* của đơn vị; lỗi đọc ⇒ mặc định của chuẩn (cài đặt chỉ siết, mặc định luôn an toàn).
 * @bizcity-role GRD DAT
 */
export async function authSetting<T>(tx: Db, tenantId: string, key: string, fallback: T): Promise<T> {
  try { const v = (await getSetting(tx, tenantId, key)).value; return (v ?? fallback) as T; } catch { return fallback; } // nuot-loi: đọc cài đặt hỏng ⇒ mặc định của chuẩn
}
/**
 * Return the tenant's minimum password length from settings, clamped between the standard minimum and maximum; falls back to the standard minimum.
 * @bizcity-role GRD POL
 */
export const minLengthOf = async (tx: Db, tenantId: string): Promise<number> => {
  const n = Number(await authSetting(tx, tenantId, AUTH_SETTING.passwordMinLength, P.AUTH_POLICY.passwordMinLength));
  return Number.isInteger(n) ? Math.min(P.AUTH_POLICY.passwordMaxLength, Math.max(P.AUTH_POLICY.passwordMinLength, n)) : P.AUTH_POLICY.passwordMinLength;
};
/**
 * Hạn lời mời của đơn vị (giây): min(72 giờ, cài đặt) — không bao giờ dài hơn chuẩn.
 * @bizcity-role GRD POL
 */
export const inviteTtlSec = async (tx: Db, tenantId: string): Promise<number> => {
  const h = Number(await authSetting(tx, tenantId, AUTH_SETTING.inviteTtlHours, 72));
  return Math.min(P.AUTH_POLICY.tokenTtlSeconds.invite, (Number.isInteger(h) && h >= 1 ? h : 72) * 3600);
};

/* ── liên kết trong thư (R-USER-23: mã sau `#`, không vào log máy chủ web) ── */

/**
 * Gốc trang web của đơn vị cho liên kết trong thư (vd https://cuahang.vn). null ⇒ dùng mục đầu của CORS_ORIGINS.
 * @bizcity-role CTR GRD
 */
export type AuthLinkBase = (tenantId: string) => string | null | Promise<string | null>;
let linkBase: AuthLinkBase | null = null;
/**
 * App đăng ký gốc liên kết theo đơn vị (tên miền gắn đơn vị, SITE_MODE…).
 * @bizcity-role GRD RNT
 */
export function registerAuthLinkBase(fn: AuthLinkBase | null): void { linkBase = fn; }
const LINK_PATH: Record<MailKind, string> = { invite: 'moi', password_reset: 'dat-lai', signup_verify: 'xac-nhan' };
async function mailLink(tenantId: string, kind: MailKind, raw: string): Promise<string> {
  const fromApp = linkBase ? await linkBase(tenantId) : null;
  const origin = (fromApp ?? env.CORS_ORIGINS.split(',')[0] ?? '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s/#?]+(\/[^\s#?]*)?$/.test(origin)) throw new Error('Gốc liên kết thư không hợp lệ — registerAuthLinkBase hoặc CORS_ORIGINS');
  return `${origin}/#/dang-nhap/${LINK_PATH[kind]}?token=${raw}`;
}

/* ── mẫu thư (vi nguồn, en) ── */

defineMessages('auth', {
  vi: {
    'mail.invite.subject': '{tenant} mời bạn tham gia',
    'mail.invite.text': 'Chào {name},\n\n{inviter} mời bạn tham gia {tenant} với vai {role}.\nMở liên kết sau để đặt mật khẩu (dùng một lần, hết hạn sau {hours} giờ):\n{link}\n\nNếu bạn không chờ lời mời này, hãy bỏ qua thư.',
    'mail.password_reset.subject': 'Đặt lại mật khẩu {tenant}',
    'mail.password_reset.text': 'Chào {name},\n\nCó yêu cầu đặt lại mật khẩu tài khoản của bạn ở {tenant}.\nMở liên kết sau để đặt mật khẩu mới (dùng một lần, hết hạn sau {minutes} phút):\n{link}\n\nNếu không phải bạn yêu cầu, hãy bỏ qua thư — mật khẩu cũ vẫn dùng được.',
    'mail.signup_verify.subject': 'Xác nhận đăng ký {tenant}',
    'mail.signup_verify.text': 'Chào {name},\n\nMở liên kết sau để xác nhận địa chỉ email và bắt đầu dùng {tenant} (dùng một lần, hết hạn sau {hours} giờ):\n{link}\n\nNếu bạn không đăng ký, hãy bỏ qua thư.',
  },
  en: {
    'mail.invite.subject': '{tenant} invited you',
    'mail.invite.text': 'Hi {name},\n\n{inviter} invited you to join {tenant} as {role}.\nOpen this link to set your password (single use, expires in {hours} hours):\n{link}\n\nIf you were not expecting this invitation, ignore this email.',
    'mail.password_reset.subject': 'Reset your {tenant} password',
    'mail.password_reset.text': 'Hi {name},\n\nSomeone asked to reset the password of your {tenant} account.\nOpen this link to choose a new password (single use, expires in {minutes} minutes):\n{link}\n\nIf it was not you, ignore this email — your current password still works.',
    'mail.signup_verify.subject': 'Confirm your {tenant} sign-up',
    'mail.signup_verify.text': 'Hi {name},\n\nOpen this link to confirm your email address and start using {tenant} (single use, expires in {hours} hours):\n{link}\n\nIf you did not sign up, ignore this email.',
  },
});

/**
 * Recipient of a transactional auth mail: tenant id/name, user id, email and display name.
 * @bizcity-role CTR GRD
 */
export interface MailTarget { tenantId: string; tenantName: string; userId: string; email: string; name: string }
/**
 * Dựng thư theo ngôn ngữ đơn vị. Không ghi gì ra log.
 * @bizcity-role GRD INT
 */
export async function buildMail(tx: Db, kind: MailKind, to: MailTarget, tokenId: string, raw: string, ttlSec: number, extra: Record<string, string> = {}): Promise<TransactionalMail> {
  const locale = resolveLocale({ tenant: await authSetting(tx, to.tenantId, LOCALE_KEY, 'vi') });
  const link = await mailLink(to.tenantId, kind, raw);
  const p = { tenant: to.tenantName, name: to.name, link, hours: Math.ceil(ttlSec / 3600), minutes: Math.ceil(ttlSec / 60), ...extra };
  return {
    tenantId: to.tenantId, userId: to.userId, to: to.email, kind, locale, fromName: to.tenantName,
    subject: t(locale, `auth:mail.${kind}.subject`, p), text: t(locale, `auth:mail.${kind}.text`, p), link, idempotencyKey: `${kind}:${tokenId}`,
  };
}
/**
 * Return a validation `AppError` saying the tenant has no email sender configured (use a temporary password or configure an email channel).
 * @bizcity-role GRD
 */
export const emailChannelMissing = (): AppError => Errors.validation('Đơn vị chưa cấu hình bộ gửi email — dùng "mật khẩu tạm" hoặc cấu hình kênh email trước', { reason: 'EMAIL_CHANNEL_MISSING' });

/* ── mã một lần (§12) ── */

interface TokenRow { id: string; tenant_id: string; user_id: string; kind: string; expires_at: Date | string; used_at: Date | string | null; revoked_at: Date | string | null }
/**
 * Phát mã mới cho (user, kind): huỷ mã còn sống rồi chèn; lời gọi song song đã chèn trước ⇒ null (một mã còn sống — chỉ mục 0022).
 * @bizcity-role GRD DAT
 */
export async function issueToken(tx: Db, tenantId: string, userId: string, kind: P.OneTimeKind, createdBy: string, ttlSec: number): Promise<{ id: string; raw: string; expiresSec: number } | null> {
  const now = P.unixSec();
  const raw = P.newRawToken();
  const expiresSec = now + ttlSec;
  await tx.updateTable('user_tokens').set({ revoked_at: sql`now()` }).where('user_id', '=', userId).where('kind', '=', kind)
    .where('used_at', 'is', null).where('revoked_at', 'is', null).execute();
  const row = await tx.insertInto('user_tokens').values({ tenant_id: tenantId, user_id: userId, kind, token_hash: P.tokenHash(raw), expires_at: new Date(expiresSec * 1000), created_by: createdBy })
    .onConflict((oc) => oc.columns(['user_id', 'kind']).where('used_at', 'is', null).where('revoked_at', 'is', null).doNothing())
    .returning('id').executeTakeFirst();
  return row ? { id: String(row.id), raw, expiresSec } : null;
}
/** Tra mã bằng băm (trước khi biết đơn vị — chưa đặt ngữ cảnh RLS), quyết bằng hàm thuần. Hỏng ⇒ AUTH_TOKEN_INVALID. */
async function lookupToken(tx: Db, raw: unknown, kind: P.OneTimeKind): Promise<TokenRow> {
  const row = typeof raw === 'string' && P.RAW_TOKEN.test(raw)
    ? await tx.selectFrom('user_tokens').select(['id', 'tenant_id', 'user_id', 'kind', 'expires_at', 'used_at', 'revoked_at']).where('token_hash', '=', P.tokenHash(raw)).executeTakeFirst()
    : undefined;
  const d = P.oneTimeTokenDecision(row ? { kind: row.kind, expiresAt: toSec(row.expires_at)!, usedAt: toSec(row.used_at), revokedAt: toSec(row.revoked_at) } : null, kind, P.unixSec());
  if (!d.ok || !row) throw authError('AUTH_TOKEN_INVALID');
  await enterTenant(tx, String(row.tenant_id));
  return row;
}
/** Tiêu mã: chỉ một lời gọi thắng (lời gọi song song cùng mã ⇒ AUTH_TOKEN_INVALID). */
async function consumeToken(tx: Db, id: string): Promise<void> {
  const won = await tx.updateTable('user_tokens').set({ used_at: sql`now()` }).where('id', '=', id).where('used_at', 'is', null).where('revoked_at', 'is', null)
    .where('expires_at', '>', sql<Date>`now()`).returning('id').executeTakeFirst();
  if (!won) throw authError('AUTH_TOKEN_INVALID');
}
/** Bộ hãm cửa mang mã (token.ip). */
async function tokenThrottle(ctx: ActionContext): Promise<void> {
  const ip = safeIp(ctx.http?.ip);
  if (ip) await enforceThrottle('token.ip', [ip], P.unixSec());
}

interface TokenUser { id: string; tenant_id: string; email: string; full_name: string; role: string; is_active: boolean; signup_pending: boolean; password_set_at: Date | string | null; session_version: number; invited_by: string | null; tenant_name: string }
async function tokenUser(tx: Db, userId: string): Promise<TokenUser | undefined> {
  return tx.selectFrom('users').innerJoin('tenants', 'tenants.id', 'users.tenant_id')
    .select(['users.id', 'users.tenant_id', 'users.email', 'users.full_name', 'users.role', 'users.is_active', 'users.signup_pending', 'users.password_set_at', 'users.session_version', 'users.invited_by', 'tenants.name as tenant_name'])
    .where('users.id', '=', userId).executeTakeFirst() as Promise<TokenUser | undefined>;
}
/** Bằng chứng cho lời gọi công khai (runtime không ghi khi chưa có người gọi). Không email / mật khẩu / mã (R-USER-30). */
async function evidencePublic(tx: Db, ctx: ActionContext, action: string, input: unknown, e: { tenantId: string; userId: string; objectType?: string; objectId?: string; after: Record<string, unknown> }): Promise<void> {
  const objectType = e.objectType ?? 'user';
  const objectId = e.objectId ?? e.userId;
  await writeEvidence(tx, {
    tenantId: e.tenantId, actor: `user:${e.userId}`, actorKind: 'user', action, moduleId: 'core', objectType, objectId, subject: `${objectType}:${objectId}`,
    requestId: ctx.requestId, inputHash: `sha256:${requestHash(redactSecrets(input))}`, result: { ok: true }, after: e.after,
  });
}
const emailOk = (e: string): boolean => /^[^@\s]{1,64}@[^@\s]+\.[^@\s]+$/.test(e) && e.length <= 254;
/**
 * Return the display label of a registered role key, or the key itself if the role is unknown.
 * @bizcity-role FND
 */
export const roleLabel = (key: string): string => roleDef(key)?.label ?? key;

const Accepted = z.object({ accepted: z.literal(true) }).strict();
const Ok = z.object({ ok: z.literal(true) }).strict();
/**
 * Zod schema of the invite details returned by `core.auth.invite.inspect`: tenant name, email, inviter and role.
 * @bizcity-role CTR GRD
 */
export const InviteInspectSchema = z.object({ tenantName: z.string().min(1).max(200), email: z.string(), invitedBy: z.string().min(1).max(160), role: z.string().min(1).max(120) }).strict();

/* ── core.auth.password.forgot ── */

interface ResetJob { ctx: ActionContext; input: unknown; email: string; tenant: { id: string; name: string }; mailer: Mailer | null }
/** Tìm người, phát mã, ghi bằng chứng trong một giao dịch riêng; trả thư cần gửi, hoặc null khi không có gì để gửi. */
async function prepareReset(tx: Db, { ctx, input, email, tenant, mailer }: ResetJob): Promise<TransactionalMail | null> {
  await enterTenant(tx, tenant.id);
  const user = await tx.selectFrom('users').select(['id', 'email', 'full_name']).where('tenant_id', '=', tenant.id).where(sql<string>`lower(btrim(email))`, '=', email)
    .where('is_active', '=', true).where('signup_pending', '=', false).orderBy('id').executeTakeFirst();
  if (!user) return null;
  if (!mailer || !(await mailer.configured(tx, tenant.id))) {
    process.emitWarning(`Quên mật khẩu ở đơn vị ${tenant.id}: chưa có bộ gửi email (EMAIL_CHANNEL_MISSING) — không gửi được thư`);
    return null;
  }
  const ttl = P.AUTH_POLICY.tokenTtlSeconds.password_reset;
  const userId = String(user.id);
  const tok = await issueToken(tx, tenant.id, userId, 'password_reset', 'public', ttl);
  if (!tok) return null; // lời gọi song song đã phát mã (và gửi thư)
  await evidencePublic(tx, ctx, 'core.auth.password.forgot', input, { tenantId: tenant.id, userId, objectType: 'user-token', objectId: tok.id, after: { kind: 'password_reset', expiresAt: new Date(tok.expiresSec * 1000).toISOString() } });
  return buildMail(tx, 'password_reset', { tenantId: tenant.id, tenantName: tenant.name, userId, email: user.email, name: user.full_name }, tok.id, tok.raw, ttl);
}
async function sendReset(job: ResetJob): Promise<void> {
  const mail = await db.transaction().execute((tx) => prepareReset(tx as unknown as Db, job));
  if (mail) await job.mailer!.send(db, mail);
}

/**
 * Public action `core.auth.password.forgot`: email a one-time 30-minute reset link if the address belongs to an active user; always returns the same answer and is rate-limited.
 * @bizcity-role GRD
 */
export const authPasswordForgotAction = defineAction({
  id: 'core.auth.password.forgot', title: 'Quên mật khẩu', tags: ['auth'],
  description: 'Gửi thư có liên kết đặt lại mật khẩu (30 phút, dùng một lần) nếu email có trong đơn vị và đang hoạt động. Luôn trả cùng một câu (không lộ tài khoản). 3 lần / email / giờ.',
  permission: 'public', effect: 'write', idempotency: 'natural', sideEffects: ['settings'], secretInput: true,
  publicWrite: { reason: 'cửa trước đăng nhập: chưa có người gọi; một câu cho mọi email + bộ hãm forgot.email (R-USER-25, R-USER-26)' },
  input: z.object({
    tenantCode: z.string().min(1).max(64).optional().describe('Mã đơn vị — chỉ cần khi bản cài có nhiều đơn vị và tên miền không gắn đơn vị'),
    email: z.string().min(1).max(254),
  }),
  output: Accepted,
  expose: { http: { method: 'POST', path: '/api/v1/auth/password/forgot' }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.RATE_LIMITED],
  evidence: { objectType: 'user', objectId: () => undefined },
  async handler(ctx, input) {
    const tx = ctx.data.tx as unknown as Db;
    const now = P.unixSec();
    const email = P.normEmail(input.email);
    const tenant = await resolveTenant(tx, input.tenantCode, ctx.http?.host);
    await enforceThrottle('forgot.email', [tenant?.id ?? `code:${input.tenantCode ?? ''}`, email], now);
    if (!tenant) return { accepted: true as const };
    // [2026-12-20 09:06 AM Johnny Chu - Chu Hoàng Anh] L-221 — mọi việc phụ thuộc "email có tài khoản hay không" chạy SAU khi trả lời ⇒ thời gian trả lời không phụ thuộc email.
    //   Bộ gửi thư chốt ngay tại lời gọi (đăng ký lại sau đó không đổi lời gọi này). Hỏng ⇒ chỉ cảnh báo, không email / mã: người dùng xin lại.
    const job: ResetJob = { ctx, input, email, tenant, mailer: currentMailer() };
    ctx.afterCommit(() => { void sendReset(job).catch((err: unknown) => process.emitWarning(`Quên mật khẩu ở đơn vị ${tenant.id} lỗi: ${(err as Error).message}`)); });
    return { accepted: true as const };
  },
});

/* ── core.auth.password.reset ── */

/**
 * Public action `core.auth.password.reset`: set a new password with a one-time reset token, revoke all sessions and bump the session version; does not log in.
 * @bizcity-role GRD
 */
export const authPasswordResetAction = defineAction({
  id: 'core.auth.password.reset', title: 'Đặt lại mật khẩu', tags: ['auth'],
  description: 'Đặt mật khẩu mới bằng mã trong thư (dùng một lần). Thu hồi mọi phiên + session_version++. Không tự đăng nhập — đăng nhập lại bằng mật khẩu mới.',
  permission: 'public', effect: 'write', idempotency: 'natural', sideEffects: ['settings'], secretInput: true,
  publicWrite: { reason: 'mang mã một lần thay cho đăng nhập; bộ hãm token.ip (R-USER-23, R-USER-26)' },
  input: z.object({ token: z.string().max(200), newPassword: z.string().max(4096) }),
  output: Ok,
  expose: { http: { method: 'POST', path: '/api/v1/auth/password/reset' }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.UNAUTHORIZED, ERROR_CODES.VALIDATION, ERROR_CODES.RATE_LIMITED],
  evidence: { objectType: 'user', objectId: () => undefined },
  async handler(ctx, input) {
    const tx = ctx.data.tx as unknown as Db;
    await tokenThrottle(ctx);
    const tok = await lookupToken(tx, input.token, 'password_reset');
    const u = await tokenUser(tx, String(tok.user_id));
    if (!u || !u.is_active || u.signup_pending) throw authError('AUTH_TOKEN_INVALID');
    const min = await minLengthOf(tx, String(u.tenant_id));
    const rule = P.checkPassword(input.newPassword, { email: u.email, tenantName: u.tenant_name, minLength: min });
    if (rule) throw weakPassword(rule, min); // chưa tiêu mã: người dùng thử lại được
    await consumeToken(tx, String(tok.id));
    await tx.updateTable('users').set({ password_hash: await hashPassword(input.newPassword), password_set_at: new Date(), must_change_password: false, failed_login_count: 0, locked_until: null })
      .where('id', '=', u.id).execute();
    await bumpSession(tx, String(u.id), ctx);
    const revoked = await revokeSessions(tx, { userId: String(u.id) }, 'password_changed');
    // lời mời còn sống (người được mời chọn "quên mật khẩu") hết nghĩa: đã có mật khẩu
    await tx.updateTable('user_tokens').set({ revoked_at: sql`now()` }).where('user_id', '=', u.id).where('kind', '=', 'invite').where('used_at', 'is', null).where('revoked_at', 'is', null).execute();
    await evidencePublic(tx, ctx, 'core.auth.password.reset', input, { tenantId: String(u.tenant_id), userId: String(u.id), after: { revokedSessions: revoked, token: String(tok.id) } });
    return { ok: true as const };
  },
});

/* ── core.auth.invite.inspect ── */

/**
 * Public action `core.auth.invite.inspect` (GET /api/v1/auth/invite): read an invite token's tenant, email, inviter and role without consuming it; throws if invalid.
 * @bizcity-role GRD
 */
export const authInviteInspectAction = defineAction({
  id: 'core.auth.invite.inspect', title: 'Xem lời mời', tags: ['auth'],
  description: 'Đọc lời mời để vẽ trang nhận lời mời (đơn vị, email, người mời, vai). Không tiêu mã.',
  permission: 'public', effect: 'read', idempotency: 'natural',
  input: z.object({ token: z.string().max(200) }),
  output: InviteInspectSchema,
  expose: { http: { method: 'GET', path: '/api/v1/auth/invite' }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.UNAUTHORIZED, ERROR_CODES.RATE_LIMITED],
  async handler(ctx, input) {
    const tx = ctx.data.tx as unknown as Db;
    await tokenThrottle(ctx);
    const tok = await lookupToken(tx, input.token, 'invite');
    const u = await tokenUser(tx, String(tok.user_id));
    if (!u || !u.is_active || u.password_set_at !== null) throw authError('AUTH_TOKEN_INVALID');
    let invitedBy = u.tenant_name;
    const m = /^user:(\d+)$/.exec(u.invited_by ?? '');
    if (m) invitedBy = (await tx.selectFrom('users').select('full_name').where('id', '=', m[1]!).executeTakeFirst())?.full_name ?? invitedBy;
    return { tenantName: u.tenant_name, email: u.email, invitedBy: invitedBy.slice(0, 160), role: roleLabel(u.role).slice(0, 120) };
  },
});

/* ── core.auth.invite.accept ── */

/**
 * Public action `core.auth.invite.accept`: consume an invite token, set the password (and optional name), activate the user and return a login result; rate-limited.
 * @bizcity-role GRD
 */
export const authInviteAcceptAction = defineAction({
  id: 'core.auth.invite.accept', title: 'Nhận lời mời', tags: ['auth'],
  description: 'Đặt mật khẩu (+ sửa họ tên) bằng mã mời ⇒ tài khoản hoạt động ⇒ đăng nhập luôn (LoginResult). Phát core.user.activated.',
  permission: 'public', effect: 'write', idempotency: 'natural', sideEffects: ['settings'], secretInput: true,
  publicWrite: { reason: 'mang mã mời thay cho đăng nhập; bộ hãm token.ip (R-USER-23, R-USER-26)' },
  input: z.object({ token: z.string().max(200), fullName: z.string().trim().min(1).max(160).optional(), newPassword: z.string().max(4096), refreshTransport: Transport }),
  output: LoginResultSchema,
  expose: { http: { method: 'POST', path: '/api/v1/auth/invite/accept' }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.UNAUTHORIZED, ERROR_CODES.VALIDATION, ERROR_CODES.RATE_LIMITED],
  evidence: { objectType: 'user', objectId: (_i, o) => o.user.id },
  async handler(ctx, input) {
    const tx = ctx.data.tx as unknown as Db;
    await tokenThrottle(ctx);
    const tok = await lookupToken(tx, input.token, 'invite');
    const u = await tokenUser(tx, String(tok.user_id));
    if (!u || !u.is_active || u.signup_pending || u.password_set_at !== null) throw authError('AUTH_TOKEN_INVALID');
    const min = await minLengthOf(tx, String(u.tenant_id));
    const rule = P.checkPassword(input.newPassword, { email: u.email, tenantName: u.tenant_name, minLength: min });
    if (rule) throw weakPassword(rule, min);
    await consumeToken(tx, String(tok.id));
    const fullName = input.fullName ?? u.full_name;
    await tx.updateTable('users').set({ password_hash: await hashPassword(input.newPassword), password_set_at: new Date(), full_name: fullName, must_change_password: false, failed_login_count: 0, locked_until: null, last_login_at: new Date() })
      .where('id', '=', u.id).execute();
    await emitEvent(tx, { tenantId: String(u.tenant_id), type: 'core.user.activated', subject: `user:${u.id}`, source: 'core', actor: { kind: 'user', id: `user:${u.id}` }, data: { userId: String(u.id), role: u.role, via: 'invite' } });
    const transport = input.refreshTransport ?? (ctx.http ? 'cookie' : 'body');
    const { result, sessionId } = await issueSession(tx, ctx, { id: String(u.id), tenant_id: String(u.tenant_id), email: u.email, full_name: fullName, role: u.role, session_version: Number(u.session_version), must_change_password: false }, transport);
    await evidencePublic(tx, ctx, 'core.auth.invite.accept', input, { tenantId: String(u.tenant_id), userId: String(u.id), after: { session: sessionId, token: String(tok.id), fullNameChanged: fullName !== u.full_name } });
    return result;
  },
});

/* ── core.auth.register (Q-U-1: mặc định tắt) ── */

const signupDisabled = (): AppError => new AppError(ERROR_CODES.NOT_FOUND, 'Không tìm thấy trang đăng ký', 404, { reason: 'AUTH_SIGNUP_DISABLED' });
/** Vai cho người tự đăng ký chế độ open: có trong sổ, không phải vai quản trị, không quyền rủi ro cao (R-USER-28). */
const safeSignupRole = (key: string): boolean => {
  const d = roleDef(key);
  return !!d && isKnownRole(key) && !d.admin && ![...rolePermissions(key)].some((p) => isHighRiskPermission(p) || p === 'users:write' || p === 'settings:write');
};

interface SignupJob extends ResetJob { mode: 'request' | 'open'; role: string; hash: string; fullName: string }
/** Tạo người tự đăng ký trong một giao dịch riêng; trả thư xác nhận cần gửi, hoặc null (email đã có, chế độ chờ duyệt, chưa có bộ gửi). */
async function prepareSignup(tx: Db, job: SignupJob): Promise<TransactionalMail | null> {
  const { ctx, input, email, tenant, mode, role, hash, fullName } = job;
  await enterTenant(tx, tenant.id);
  const exists = await tx.selectFrom('users').select('id').where('tenant_id', '=', tenant.id).where(sql<string>`lower(btrim(email))`, '=', email).executeTakeFirst();
  if (exists) return null;
  const row = await tx.insertInto('users').values({
    tenant_id: tenant.id, email, full_name: fullName, password_hash: hash, role,
    is_active: mode === 'open', signup_pending: mode === 'request', password_set_at: mode === 'request' ? new Date() : null,
  }).onConflict((oc) => oc.columns(['tenant_id', 'email']).doNothing()).returning('id').executeTakeFirst();
  if (!row) return null; // lời gọi song song cùng email
  const userId = String(row.id);
  await evidencePublic(tx, ctx, 'core.auth.register', input, { tenantId: tenant.id, userId, after: { mode, role } });
  if (mode === 'open') return verifyMail(tx, job, userId);
  await sendNotification(tx, tenant.id, 'core', { to: { permission: 'users:write' }, title: 'Có người xin vào đơn vị — chờ duyệt', body: `${fullName.slice(0, 80)} tự đăng ký, chờ quản trị duyệt ở màn Người dùng`, link: '/nguoi-dung', dedupeKey: `signup:${userId}` });
  return null;
}
async function verifyMail(tx: Db, { email, tenant, mailer, fullName }: SignupJob, userId: string): Promise<TransactionalMail | null> {
  if (!mailer || !(await mailer.configured(tx, tenant.id))) {
    process.emitWarning(`Tự đăng ký ở đơn vị ${tenant.id}: chưa có bộ gửi email (EMAIL_CHANNEL_MISSING) — người đăng ký chưa xác nhận được`);
    return null;
  }
  const ttl = P.AUTH_POLICY.tokenTtlSeconds.signup_verify;
  const tok = await issueToken(tx, tenant.id, userId, 'signup_verify', 'public', ttl);
  return tok ? buildMail(tx, 'signup_verify', { tenantId: tenant.id, tenantName: tenant.name, userId, email, name: fullName }, tok.id, tok.raw, ttl) : null;
}
async function sendSignup(job: SignupJob): Promise<void> {
  const mail = await db.transaction().execute((tx) => prepareSignup(tx as unknown as Db, job));
  if (mail) await job.mailer!.send(db, mail);
}

/**
 * Public action `core.auth.register`: self-sign-up into an existing tenant when `bizcity.auth.self_signup` is not `off` (404 otherwise); `request` waits for approval, `open` sends a verify mail.
 * @bizcity-role GRD
 */
export const authRegisterAction = defineAction({
  id: 'core.auth.register', title: 'Tự đăng ký', tags: ['auth'],
  description: 'Tự đăng ký vào đơn vị CÓ SẴN khi cài đặt bizcity.auth.self_signup ≠ off (mặc định off ⇒ 404). request ⇒ chờ quản trị duyệt; open ⇒ vai mặc định + thư xác nhận. Cùng câu dù email đã có. Không bao giờ tạo đơn vị.',
  permission: 'public', effect: 'write', idempotency: 'natural', sideEffects: ['settings'], secretInput: true,
  publicWrite: { reason: 'cửa trước đăng nhập: chỉ mở khi đơn vị bật tự đăng ký; bộ hãm register.ip; một câu cho mọi email (R-USER-25, R-USER-28)' },
  input: z.object({
    tenantCode: z.string().min(1).max(64).optional(),
    email: z.string().min(1).max(254), fullName: z.string().trim().min(1).max(160), password: z.string().max(4096),
  }),
  output: Accepted,
  expose: { http: { method: 'POST', path: '/api/v1/auth/register' }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.NOT_FOUND, ERROR_CODES.VALIDATION, ERROR_CODES.RATE_LIMITED],
  evidence: { objectType: 'user', objectId: () => undefined },
  async handler(ctx, input) {
    const tx = ctx.data.tx as unknown as Db;
    const ip = safeIp(ctx.http?.ip);
    if (ip) await enforceThrottle('register.ip', [ip], P.unixSec());
    const tenant = await resolveTenant(tx, input.tenantCode, ctx.http?.host);
    if (!tenant) throw signupDisabled();
    await enterTenant(tx, tenant.id);
    const mode = await authSetting<string>(tx, tenant.id, AUTH_SETTING.selfSignup, 'off');
    if (mode !== 'request' && mode !== 'open') throw signupDisabled();
    const roleKey = String(await authSetting(tx, tenant.id, AUTH_SETTING.selfSignupRole, '') ?? '');
    if (mode === 'open' && !safeSignupRole(roleKey)) {
      process.emitWarning(`Tự đăng ký (open) ở đơn vị ${tenant.id}: vai "${roleKey}" không hợp lệ hoặc có quyền rủi ro cao — tạm coi như tắt`);
      throw signupDisabled();
    }
    const email = P.normEmail(input.email);
    if (!emailOk(email)) throw Errors.validation('Email không hợp lệ');
    const min = await minLengthOf(tx, tenant.id);
    const rule = P.checkPassword(input.password, { email, tenantName: tenant.name, minLength: min });
    if (rule) throw weakPassword(rule, min);
    const hash = await hashPassword(input.password); // luôn băm (cả khi email đã có): thời gian như nhau
    const domains = await authSetting<unknown>(tx, tenant.id, AUTH_SETTING.selfSignupDomains, []);
    const allowed = Array.isArray(domains) ? domains.filter((d): d is string => typeof d === 'string').map((d) => d.trim().toLowerCase()).filter(Boolean) : [];
    if (allowed.length && !allowed.includes(email.slice(email.lastIndexOf('@') + 1))) return { accepted: true as const };
    const role = mode === 'open' ? roleKey : ROLE_KEY_RE.test(roleKey) ? roleKey : 'viewer';
    // [2026-12-20 10:58 AM Johnny Chu - Chu Hoàng Anh] L-223 — như L-221: tra email, tạo người, báo quản trị, gửi thư chạy SAU khi trả lời ⇒ thời gian trả lời không cho biết email đã có tài khoản hay chưa
    const job: SignupJob = { ctx, input, email, tenant, mailer: currentMailer(), mode, role, hash, fullName: input.fullName };
    ctx.afterCommit(() => { void sendSignup(job).catch((err: unknown) => process.emitWarning(`Tự đăng ký ở đơn vị ${tenant.id} lỗi: ${(err as Error).message}`)); });
    return { accepted: true as const };
  },
});

/* ── core.auth.signup.verify ── */

/**
 * Public action `core.auth.signup.verify`: confirm a self-signed-up user's email with a one-time 24-hour token so they can log in; rate-limited.
 * @bizcity-role GRD
 */
export const authSignupVerifyAction = defineAction({
  id: 'core.auth.signup.verify', title: 'Xác nhận đăng ký', tags: ['auth'],
  description: 'Xác nhận email của người tự đăng ký (chế độ open) bằng mã trong thư (24 giờ, dùng một lần) ⇒ đăng nhập được bằng mật khẩu đã chọn. Phát core.user.activated.',
  permission: 'public', effect: 'write', idempotency: 'natural', sideEffects: ['settings'], secretInput: true,
  publicWrite: { reason: 'mang mã xác nhận thay cho đăng nhập; bộ hãm token.ip (R-USER-23, R-USER-26)' },
  input: z.object({ token: z.string().max(200) }),
  output: Ok,
  expose: { http: { method: 'POST', path: '/api/v1/auth/signup/verify' }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.UNAUTHORIZED, ERROR_CODES.RATE_LIMITED],
  evidence: { objectType: 'user', objectId: () => undefined },
  async handler(ctx, input) {
    const tx = ctx.data.tx as unknown as Db;
    await tokenThrottle(ctx);
    const tok = await lookupToken(tx, input.token, 'signup_verify');
    const u = await tokenUser(tx, String(tok.user_id));
    if (!u || !u.is_active || u.signup_pending || u.password_set_at !== null) throw authError('AUTH_TOKEN_INVALID');
    await consumeToken(tx, String(tok.id));
    await tx.updateTable('users').set({ password_set_at: new Date() }).where('id', '=', u.id).where('password_set_at', 'is', null).execute();
    await emitEvent(tx, { tenantId: String(u.tenant_id), type: 'core.user.activated', subject: `user:${u.id}`, source: 'core', actor: { kind: 'user', id: `user:${u.id}` }, data: { userId: String(u.id), role: u.role, via: 'signup' } });
    await evidencePublic(tx, ctx, 'core.auth.signup.verify', input, { tenantId: String(u.tenant_id), userId: String(u.id), after: { token: String(tok.id) } });
    return { ok: true as const };
  },
});

/* ── core.users.invite (§16.1) ── */

/**
 * Email đã có trong đơn vị ⇒ lỗi CONFLICT + USER_EMAIL_TAKEN kèm trạng thái suy ra của dòng cũ (R-USER-34); không ⇒ null.
 * @bizcity-role GRD
 */
export async function emailTaken(tx: Db, tenantId: string, email: string): Promise<AppError | null> {
  const old = await tx.selectFrom('users').select(['is_active', 'password_set_at', 'must_change_password', 'locked_until', 'signup_pending'])
    .where('tenant_id', '=', tenantId).where(sql<string>`lower(btrim(email))`, '=', email).executeTakeFirst();
  if (!old) return null;
  const status = P.userStatus({ is_active: old.is_active, password_set_at: toSec(old.password_set_at), must_change_password: old.must_change_password, locked_until: toSec(old.locked_until), signup_pending: old.signup_pending }, P.unixSec());
  return Errors.conflict('Email này đã có trong đơn vị', { reason: 'USER_EMAIL_TAKEN', status });
}

const InviteUser = z.object({ id: z.string(), email: z.string(), fullName: z.string(), role: z.string(), status: z.literal('invited') }).strict();
/**
 * Action `core.users.invite` (POST /api/v1/users/invite): create a password-less user and send a one-time invite mail; refuses roles carrying permissions the caller lacks.
 * @bizcity-role GRD
 */
export const usersInviteAction = defineAction({
  id: 'core.users.invite', title: 'Mời người dùng', tags: ['users'],
  description: 'Tạo người dùng chưa có mật khẩu + gửi thư mời (72 giờ, dùng một lần; cài đặt bizcity.auth.invite_ttl_hours chỉ rút ngắn). Không cấp vai có quyền mình không có. Email đã có ⇒ USER_EMAIL_TAKEN.',
  permission: 'users:write', effect: 'write', idempotency: 'required', sideEffects: ['settings', 'external'],
  input: z.object({
    email: z.string().min(3).max(254), fullName: z.string().trim().min(1).max(160),
    role: z.string().regex(ROLE_KEY_RE).describe('Vai chính (có trong sổ vai — registerRoles)'),
  }),
  output: z.object({ user: InviteUser, inviteExpiresAt: z.string() }).strict(),
  expose: { http: { method: 'POST', path: '/api/v1/users/invite', status: 201 }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.VALIDATION, ERROR_CODES.FORBIDDEN, ERROR_CODES.CONFLICT],
  evidence: { objectType: 'user', objectId: (_i, o) => o.user.id },
  async handler(ctx, input) {
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    const tenantId = ctx.tenant.id;
    const email = P.normEmail(input.email);
    if (!emailOk(email)) throw Errors.validation('Email không hợp lệ');
    if (!isKnownRole(input.role)) throw Errors.validation(`Vai "${input.role}" không có trong sổ vai`);
    const over = [...rolePermissions(input.role)].filter((p) => !ctx.can(p));
    if (over.length) throw new AppError(ERROR_CODES.FORBIDDEN, 'Không mời được với vai có quyền bạn không có', 403, { reason: 'AUTHZ_ROLE_EXCEEDS_GRANTOR', permissions: over.slice(0, 20) });
    await assertApprovalCap(ctx.data.tx as unknown as Db, ctx.tenant.id, ctx.actor.id.slice(ctx.actor.id.indexOf(':') + 1), rolePermissions(input.role), null, `Vai ${input.role}`); // [2026-12-20 10:01 PM Johnny Chu - Chu Hoàng Anh] L1-04 — trần hạn mức của người cấp
    const mailer = currentMailer();
    if (!mailer || !(await mailer.configured(tx, tenantId))) throw emailChannelMissing();
    const taken = await emailTaken(tx, tenantId, email);
    if (taken) throw taken;
    const row = await tx.insertInto('users').values({
      tenant_id: tenantId, email, full_name: input.fullName, password_hash: await hashPassword(P.newRawToken()), role: input.role,
      password_set_at: null, invited_at: new Date(), invited_by: me.actor,
    }).onConflict((oc) => oc.columns(['tenant_id', 'email']).doNothing()).returning('id').executeTakeFirst();
    if (!row) throw (await emailTaken(tx, tenantId, email)) ?? Errors.conflict('Email này đã có trong đơn vị', { reason: 'USER_EMAIL_TAKEN', status: 'invited' }); // lời mời song song cùng email
    const userId = String(row.id);
    const ttl = await inviteTtlSec(tx, tenantId);
    const tok = await issueToken(tx, tenantId, userId, 'invite', me.actor, ttl);
    if (!tok) throw Errors.conflict('Lời mời đang được tạo ở yêu cầu khác — thử lại');
    await ctx.events.emit('core.user.invited', { userId, role: input.role }, { subject: `user:${userId}` });
    const tenant = await tx.selectFrom('tenants').select('name').where('id', '=', tenantId).executeTakeFirstOrThrow();
    const inviter = (await tx.selectFrom('users').select('full_name').where('id', '=', me.userId).executeTakeFirst())?.full_name ?? tenant.name;
    // Gửi trong giao dịch: gửi lỗi ⇒ huỷ cả lời mời, quản trị gửi lại cùng Idempotency-Key.
    await mailer.send(tx, await buildMail(tx, 'invite', { tenantId, tenantName: tenant.name, userId, email, name: input.fullName }, tok.id, tok.raw, ttl, { inviter, role: roleLabel(input.role) }));
    return { user: { id: userId, email, fullName: input.fullName, role: input.role, status: 'invited' as const }, inviteExpiresAt: new Date(tok.expiresSec * 1000).toISOString() };
  },
});

/**
 * Luồng mã một lần của `core.auth.*` (gộp vào AUTH_ACTIONS).
 * @bizcity-role GRD
 */
export const AUTH_TOKEN_ACTIONS: readonly AnyActionDef[] = [
  authPasswordForgotAction, authPasswordResetAction, authInviteInspectAction, authInviteAcceptAction, authRegisterAction, authSignupVerifyAction,
] as AnyActionDef[];
/**
 * `core.users.*` có ở lát 2 (gộp vào USER_ACTIONS).
 * @bizcity-role GRD
 */
export const USER_ACTIONS: readonly AnyActionDef[] = [usersInviteAction] as AnyActionDef[];
