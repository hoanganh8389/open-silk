// @bizcity-layer P permissions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 05:31 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B — R-USER-29 (bizcity_users@1 1.2.0 §14.4): xác thực lại bằng mật khẩu trước việc rủi ro cao, có hãm số lần nhập sai.
/**
 * XÁC THỰC LẠI (step-up). Một chỗ ghi: `user_sessions.step_up_at` của phiên `ssn` đang gọi (không gắn vào người). Còn hiệu lực ≤ 10 phút (`stepUpValid`).
 *   requireStepUp(tx, me, confirmPassword?)  cổng cho action rủi ro cao: còn hiệu lực ⇒ qua; chưa mà có confirmPassword đúng ⇒ ghi step_up_at rồi qua;
 *                                            không ⇒ FORBIDDEN + AUTH_STEP_UP_REQUIRED. Cùng cách với core.roles.assign (confirmPassword trong lời gọi).
 *   core.auth.step-up                        POST /api/v1/auth/step-up {password} → {ok, expiresAt}: màn nhập lại mật khẩu gọi trước, rồi gọi action rủi ro.
 * Hãm nhập sai: dùng đúng bộ đếm tạm khoá của đăng nhập (users.failed_login_count / locked_until, ngưỡng bizcity.auth.lockout_threshold) — kẻ cầm trộm vé
 * truy cập không dò mật khẩu qua đường này mà không bị khoá. Đếm đi bằng câu tự commit (giao dịch action bị huỷ khi ném lỗi). Người đang bị tạm khoá ⇒ 429.
 */
import { sql } from 'kysely';
import { z } from 'zod';
import { ERROR_CODES } from '@bizcity/contracts';
import { db, type Db } from '../db/client.js';
import { defineAction } from './actions.js';
import type { AuthContext } from './auth.js';
import { authError, caller, iso, toSec } from './auth-session.js';
import { lockoutThresholdOf } from './auth-token-actions.js';
import { AppError } from './errors.js';
import * as P from './security/auth-policy.js';
import { verifyPassword } from './security/password.js';

/**
 * Build a 403 `FORBIDDEN` `AppError` with reason `AUTH_STEP_UP_REQUIRED`, telling the user to re-enter their password before retrying.
 * @bizcity-role GRD
 */
export const stepUpRequired = (message = 'Việc này rủi ro cao — nhập lại mật khẩu của bạn (trong 10 phút) rồi làm lại'): AppError =>
  new AppError(ERROR_CODES.FORBIDDEN, message, 403, { reason: 'AUTH_STEP_UP_REQUIRED' });

/** Kiểm mật khẩu của chính người gọi, đếm sai vào bộ tạm khoá. Đúng ⇒ true; sai ⇒ ném (403 sai mật khẩu, 429 khi chạm ngưỡng / đang khoá). */
async function proveOwnPassword(tx: Db, me: AuthContext & { userId: string }, password: string): Promise<void> {
  const now = P.unixSec();
  const u = await tx.selectFrom('users').select(['password_hash', 'password_set_at', 'locked_until', 'failed_login_count']).where('id', '=', me.userId).executeTakeFirst();
  const lockedUntil = toSec(u?.locked_until);
  if (lockedUntil != null && lockedUntil > now) throw authError('AUTH_TEMPORARILY_LOCKED', { retryAfter: lockedUntil - now });
  const ok = !!u && u.password_set_at !== null && (await verifyPassword(password, u.password_hash));
  if (ok) {
    if (Number(u!.failed_login_count) > 0) await tx.updateTable('users').set({ failed_login_count: 0 }).where('id', '=', me.userId).execute();
    return;
  }
  const r = await db.updateTable('users').set({ failed_login_count: sql`failed_login_count + 1` }).where('id', '=', me.userId).returning('failed_login_count').executeTakeFirst();
  const lock = r ? P.lockoutSeconds(Number(r.failed_login_count), { threshold: await lockoutThresholdOf(tx, me.tenantId) }) : 0;
  if (lock) {
    await db.updateTable('users').set({ locked_until: new Date((now + lock) * 1000) }).where('id', '=', me.userId).execute();
    throw authError('AUTH_TEMPORARILY_LOCKED', { retryAfter: lock });
  }
  throw stepUpRequired('Mật khẩu xác nhận không đúng — nhập lại mật khẩu của bạn');
}

/**
 * Cổng xác thực lại cho action rủi ro cao. Vé không có phiên (`ssn`): chỉ confirmPassword trong chính lời gọi, không ghi gì.
 * @bizcity-role GRD
 */
export async function requireStepUp(tx: Db, me: AuthContext & { userId: string }, confirmPassword?: string): Promise<void> {
  if (me.sessionId) {
    const s = await tx.selectFrom('user_sessions').select('step_up_at').where('id', '=', me.sessionId).where('user_id', '=', me.userId).executeTakeFirst();
    if (P.stepUpValid(toSec(s?.step_up_at), P.unixSec())) return;
  }
  if (!confirmPassword) throw stepUpRequired();
  await proveOwnPassword(tx, me, confirmPassword);
  if (me.sessionId) await tx.updateTable('user_sessions').set({ step_up_at: sql`now()` }).where('id', '=', me.sessionId).execute();
}

/**
 * Action `core.auth.step-up`: the signed-in user re-enters their password so the session may perform high-risk operations for a short time; returns the expiry.
 * @bizcity-role GRD
 */
export const authStepUpAction = defineAction({
  id: 'core.auth.step-up', title: 'Nhập lại mật khẩu để làm việc rủi ro cao', tags: ['auth'],
  description: 'Nhập lại mật khẩu của chính mình ⇒ phiên này được làm việc rủi ro cao (khoá người dùng, đặt lại mật khẩu, tạo với mật khẩu tạm, gán vai quyền cao) trong 10 phút. Sai nhiều lần ⇒ tạm khoá như đăng nhập.',
  permission: 'public', effect: 'write', idempotency: 'natural', sideEffects: ['settings'], secretInput: true,
  publicWrite: { reason: 'đã đăng nhập — kiểm trong handler (người dùng có phiên, không khoá API); mở cả khi đang phải đổi mật khẩu sẽ bị cổng R-USER-22 chặn' },
  input: z.object({ password: z.string().min(1).max(1024) }),
  output: z.object({ ok: z.literal(true), expiresAt: z.string() }).strict(),
  expose: { http: { method: 'POST', path: '/api/v1/auth/step-up' }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.UNAUTHORIZED, ERROR_CODES.FORBIDDEN, ERROR_CODES.RATE_LIMITED],
  evidence: { objectType: 'session', objectId: () => undefined },
  async handler(ctx, input) {
    const me = caller(ctx);
    if (!me.sessionId) throw authError('AUTH_SESSION_REVOKED'); // vé cũ không có phiên: đăng nhập lại để có phiên
    const tx = ctx.data.tx as unknown as Db;
    await proveOwnPassword(tx, me, input.password);
    const now = P.unixSec();
    const r = await tx.updateTable('user_sessions').set({ step_up_at: sql`now()` }).where('id', '=', me.sessionId).where('user_id', '=', me.userId).where('revoked_at', 'is', null).executeTakeFirst();
    if (!Number(r.numUpdatedRows ?? 0)) throw authError('AUTH_SESSION_REVOKED');
    return { ok: true as const, expiresAt: iso(now + P.AUTH_POLICY.stepUpSeconds) };
  },
});
