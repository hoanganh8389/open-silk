// @bizcity-layer P permissions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-10-29 10:24 PM Johnny Chu - Chu Hoàng Anh] INIT — khởi tạo Bizcity Core Framework: sổ cái chỉ thêm, cửa nạp sự việc, CANON, hợp đồng, bộ kiểm chuẩn.
// [2026-10-30 12:37 AM Johnny Chu - Chu Hoàng Anh] PHASE-001 — migration đúng chuẩn, vai trò CSDL thường cho API, bộ test xanh.
// [2026-10-30 09:58 AM Johnny Chu - Chu Hoàng Anh] PHASE-002 — nhãn lớp @bizcity-layer, đồ thị phụ thuộc mốc, bản nháp API module-sdk.
// [2026-11-01 04:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-010 — dời từ apps/api/src/core/security/tokens.ts sang packages/platform (@bizcity/platform, D010-7 chặng 2); import tương đối viết lại theo chỗ mới
// [2026-11-22 12:47 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B2b (D039-5, R-SITE-4): vé đăng nhập mang claim sid = site cấp vé; vé lệch site của yêu cầu → không hợp lệ
/**
 * Phiên đăng nhập giao diện: JWT ký HS256 bằng JWT_SECRET.
 */
import { SignJWT, jwtVerify } from 'jose';
import { env } from '../../config/env.js';
import { currentSiteId, ticketSiteAccepted } from '../../db/site.js';

// [2026-12-10 09:14 PM Johnny Chu - Chu Hoàng Anh] L-182 — mã hoá khoá ký ở lần dùng đầu, không đọc env lúc nạp module
let secretBytes: Uint8Array | undefined;
const secret = (): Uint8Array => (secretBytes ??= new TextEncoder().encode(env.JWT_SECRET));

/**
 * Claims of a session JWT: user id, tenant id, role, name, optional granted permissions, session version and session row id (`ssn`).
 * @bizcity-role CTR GRD
 */
export interface SessionClaims {
  sub: string; // user id
  tid: string; // tenant id
  role: string;
  name: string;
  /** Quyền do hệ thống quản trị cấp (đăng nhập qua vé) — có thì dùng thay cho quyền theo vai trò. */
  perms?: string[];
  /** Số phiên bản phiên của người dùng lúc cấp vé (users.session_version); vé cũ không có = 0 = mặc định của cột (migration 0029). */
  sv?: number;
  // [2026-12-05 12:22 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — B5 (bizcity_users@1 1.2.0 §10.2, R-USER-19): claim ssn = user_sessions.id (sid là site); vé có ssn sống 30 phút
  /** Phiên (user_sessions.id) của vé cấp bởi core.auth.* (1.2.0). Vé cũ không có ssn: còn dùng tới hết hạn (thời kỳ chuyển, §17). */
  ssn?: string;
}

/**
 * Hạn vé có ssn (R-USER-19: ≤ 30 phút). Vé không ssn (đường cũ của app) giữ JWT_TTL_HOURS.
 * @bizcity-role GRD POL
 */
export const ACCESS_TOKEN_SECONDS = 30 * 60;

/**
 * Sign an HS256 session JWT for the claims, bound to the current site; expires after `ACCESS_TOKEN_SECONDS` when `ssn` is set, else after `JWT_TTL_HOURS`.
 * @bizcity-role GRD
 */
// [2026-12-25 10:47 PM Johnny Chu - Chu Hoàng Anh] SSO-HAN — expiresAtSec: vé truy cập không sống quá mốc của họ phiên (Unix giây); bỏ trống ⇒ như cũ
export async function signSession(claims: SessionClaims, opts?: { expiresAtSec?: number }): Promise<string> {
  return new SignJWT({ tid: claims.tid, sid: currentSiteId(), role: claims.role, name: claims.name, sv: claims.sv ?? 0, ...(claims.perms ? { perms: claims.perms } : {}), ...(claims.ssn ? { ssn: claims.ssn } : {}) })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(opts?.expiresAtSec !== undefined ? opts.expiresAtSec : claims.ssn ? `${ACCESS_TOKEN_SECONDS}s` : `${env.JWT_TTL_HOURS}h`)
    .sign(secret());
}

/**
 * Verify an HS256 session JWT and return its `SessionClaims`, or `null` if invalid, expired, missing subject/tenant, or issued for another site.
 * @bizcity-role GRD
 */
export async function verifySession(token: string): Promise<SessionClaims | null> {
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ['HS256'] });
    if (!payload.sub || typeof payload.tid !== 'string') return null;
    if (!ticketSiteAccepted(payload.sid)) return null; // vé của site khác (R-SITE-4)
    return {
      sub: payload.sub,
      tid: payload.tid,
      role: String(payload.role),
      name: String(payload.name ?? ''),
      ...(Array.isArray(payload.perms) ? { perms: payload.perms.map(String) } : {}),
      sv: typeof payload.sv === 'number' ? payload.sv : 0,
      ...(typeof payload.ssn === 'string' && payload.ssn ? { ssn: payload.ssn } : {}), // [2026-12-05 12:22 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — B5: đọc claim ssn
    };
  } catch {
    return null;
  }
}
