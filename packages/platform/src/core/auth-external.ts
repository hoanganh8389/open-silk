// @bizcity-layer P permissions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-11 01:07 PM Johnny Chu - Chu Hoàng Anh] SSO-CORE-1 — phiên lõi cho đăng nhập qua hệ thống ngoài (open-ketoan S045-23, chủ 2026-12-11 "SSO chọn a")
/**
 * App tự kiểm vé của hệ thống ngoài (chữ ký, hạn, đối tượng, khớp người dùng) rồi gọi `issueExternalSession` để mở **phiên lõi**:
 * có dòng `user_sessions` (đăng xuất / thu hồi được như đăng nhập bằng mật khẩu), vé truy cập 30 phút có `ssn`, vé làm mới xoay theo họ.
 *
 * `perms` có ⇒ quyền của phiên là đúng danh sách đó (hệ thống ngoài quyết), lưu ở `user_sessions.granted_perms` (0026) để mỗi lần
 * `core.auth.refresh` ký lại đúng quyền đó; không có ⇒ quyền theo vai trò như phiên thường.
 *
 * Lõi KHÔNG kiểm vé ngoài và không tạo người dùng: người dùng phải có sẵn trong đơn vị (app tạo / nối trước khi gọi).
 */
import { sql } from 'kysely';
import { ERROR_CODES } from '@bizcity/contracts';
import { db, type Db } from '../db/client.js';
import type { ActionHttp } from './actions.js';
import { writeEvidence } from './audit.js';
import { AppError } from './errors.js';
import { authError, enterTenant, issueSession, type LoginResult } from './auth-session.js';
import { unixSec } from './security/auth-policy.js';

const PERM = /^[A-Za-z0-9_.:*-]{1,120}$/;
const SOURCE = /^[a-z0-9][a-z0-9._-]{0,39}$/;
/**
 * Maximum number of permissions an external system may grant to one session; `normalizeGrantedPerms` throws when exceeded.
 * @bizcity-role GRD
 */
export const MAX_GRANTED_PERMS = 1000;

/**
 * Input for `issueExternalSession`: tenant and user ids, external source name, optional granted permissions, transport (cookie or body), HTTP context and transaction.
 * @bizcity-role CTR GRD
 */
export interface ExternalSessionInput {
  tenantId: string | number;
  userId: string | number;
  /** Tên hệ thống ngoài, ghi vào bằng chứng (vd. `wp-sso`). */
  source: string;
  /** Quyền do hệ thống ngoài cấp; bỏ trống ⇒ theo vai trò. Mảng rỗng = phiên không có quyền nào. */
  perms?: readonly string[];
  /** Mặc định: cookie khi có `http`, thân JSON khi không. */
  transport?: 'cookie' | 'body';
  /** Lớp HTTP (IP, user-agent, Set-Cookie) — cùng khuôn `ActionHttp` của action. */
  http?: ActionHttp;
  requestId?: string;
  /** Chạy trong giao dịch của người gọi; bỏ trống ⇒ lõi mở giao dịch riêng. */
  tx?: Db;
  // [2026-12-25 10:47 PM Johnny Chu - Chu Hoàng Anh] SSO-HAN — hạn phiên do app đặt (open-ketoan S028-17)
  /** Thời gian sống tối đa của CẢ họ phiên, tính từ lúc mở (giây, số nguyên ≥ 60). Làm mới không vượt mốc này; chỉ rút ngắn được so với AUTH_POLICY. Bỏ trống ⇒ như phiên thường. */
  maxLifetimeSeconds?: number;
}

function invalid(message: string): AppError {
  return new AppError(ERROR_CODES.VALIDATION, message, 400);
}

/**
 * Chuẩn hoá danh sách quyền: bỏ trùng, giữ thứ tự, từ chối mục sai khuôn hoặc quá dài.
 * @bizcity-role GRD
 */
export function normalizeGrantedPerms(perms: readonly string[] | undefined): string[] | null {
  if (perms === undefined) return null;
  if (!Array.isArray(perms)) throw invalid('perms phải là mảng chuỗi');
  const out = [...new Set(perms.map((p) => String(p).trim()))];
  const bad = out.find((p) => !PERM.test(p));
  if (bad !== undefined) throw invalid(`quyền không hợp lệ: ${JSON.stringify(bad.slice(0, 40))}`);
  if (out.length > MAX_GRANTED_PERMS) throw invalid(`quá ${MAX_GRANTED_PERMS} quyền trong một phiên`);
  return out;
}

/**
 * Issue a login session for an existing active user on behalf of an external system (e.g. SSO) and record evidence. Throws on invalid input or a disabled account.
 * @bizcity-role GRD INT
 */
export async function issueExternalSession(input: ExternalSessionInput): Promise<LoginResult> {
  if (!SOURCE.test(String(input.source ?? ''))) throw invalid('source phải là tên ngắn chữ thường (vd. wp-sso)');
  const tenantId = String(input.tenantId);
  const userId = String(input.userId);
  if (!/^[0-9]+$/.test(tenantId) || !/^[0-9]+$/.test(userId)) throw invalid('tenantId / userId phải là số');
  const perms = normalizeGrantedPerms(input.perms);
  // [2026-12-25 10:47 PM Johnny Chu - Chu Hoàng Anh] SSO-HAN — số nguyên ≥ 60; mốc tính lúc mở phiên, lưu ở user_sessions.family_expires_at (0036)
  const life = input.maxLifetimeSeconds;
  if (life !== undefined && (!Number.isInteger(life) || life < 60)) throw invalid('maxLifetimeSeconds phải là số nguyên giây, tối thiểu 60');
  const ctx = { http: input.http ?? null };
  const transport = input.transport ?? (input.http ? 'cookie' : 'body');

  const run = async (tx: Db): Promise<LoginResult> => {
    await enterTenant(tx, tenantId);
    const u = await tx.selectFrom('users')
      .select(['id', 'tenant_id', 'email', 'full_name', 'role', 'is_active', 'signup_pending', 'session_version', 'must_change_password'])
      .where('id', '=', userId).where('tenant_id', '=', tenantId).executeTakeFirst();
    if (!u || !u.is_active || u.signup_pending) throw authError('AUTH_ACCOUNT_DISABLED');
    await tx.updateTable('users').set({ last_login_at: new Date() }).where('id', '=', u.id).execute();
    const { result, sessionId } = await issueSession(tx, ctx, {
      id: String(u.id), tenant_id: String(u.tenant_id), email: u.email, full_name: u.full_name, role: u.role,
      session_version: Number(u.session_version), must_change_password: u.must_change_password, granted_perms: perms,
    }, transport, undefined, life === undefined ? undefined : { familyEndsSec: unixSec() + life });
    // Bằng chứng: không email, không vé, không danh sách quyền (chỉ số lượng).
    await writeEvidence(tx, {
      tenantId, actor: `user:${u.id}`, actorKind: 'user', action: 'core.auth.external', moduleId: 'core', objectType: 'session', objectId: sessionId,
      subject: `session:${sessionId}`, ...(input.requestId ? { requestId: input.requestId } : {}), result: { ok: true },
      after: { session: sessionId, transport, source: input.source, grantedPerms: perms === null ? null : perms.length, ...(life === undefined ? {} : { maxLifetimeSeconds: life }) },
    });
    return result;
  };

  if (input.tx) return run(input.tx);
  return db.transaction().execute(async (tx) => {
    await sql`SELECT set_config('bizcity.tenant_id', ${tenantId}, true)`.execute(tx);
    return run(tx as unknown as Db);
  });
}
