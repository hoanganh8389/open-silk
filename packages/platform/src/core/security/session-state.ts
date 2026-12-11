// @bizcity-layer P permissions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-10-29 10:24 PM Johnny Chu - Chu Hoàng Anh] INIT — khởi tạo Bizcity Core Framework: sổ cái chỉ thêm, cửa nạp sự việc, CANON, hợp đồng, bộ kiểm chuẩn.
// [2026-10-30 09:58 AM Johnny Chu - Chu Hoàng Anh] PHASE-002 — nhãn lớp @bizcity-layer, đồ thị phụ thuộc mốc, bản nháp API module-sdk.
// [2026-11-01 04:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-010 — dời từ apps/api/src/core/security/session-state.ts sang packages/platform (@bizcity/platform, D010-7 chặng 2); import tương đối viết lại theo chỗ mới
// [2026-11-22 10:16 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B2d (R-SITE-6): đệm trạng thái phiên theo (site, người dùng)
/**
 * PHIÊN ĐĂNG NHẬP THU HỒI ĐƯỢC. Vé (JWT) mang sv = users.session_version lúc cấp; mỗi lần xác thực đối chiếu với bảng người dùng:
 * khác số (đã đổi / đặt lại mật khẩu, đổi vai trò, đăng xuất các thiết bị khác) hoặc tài khoản bị khoá → từ chối (401, máy đó tự
 * đăng xuất). Nhớ đệm CACHE_MS / người dùng để không truy vấn mỗi lần gọi; tăng số trong tiến trình này thì xoá đệm ngay.
 *
 * checkSession (đường yêu cầu, PHASE-028 S028-16): KHÔNG đệm — một truy vấn khoá chính users ⋈ tenants mỗi yêu cầu, trả cùng lúc
 * session_version và tenants.authz_version. Thu hồi phiên / đổi phân quyền có hiệu lực từ yêu cầu kế tiếp ở MỌI bản API (trước: tới 15
 * giây, mỗi tiến trình đếm riêng). authzVersion dùng làm khoá đệm quyền (role-assignments.ts).
 */
import { sql } from 'kysely';
import { db, type Db } from '../../db/client.js';
// [2026-11-29 04:11 PM Johnny Chu - Chu Hoàng Anh] S006-C2-2 — đệm trạng thái phiên dời sang defineCache (ADR-0007): lõi tự ghép site vào khoá; hạn 15 s; người dùng không tồn tại vẫn không lưu đệm
import { defineCache } from '../../cache/cache.js';

const CACHE_MS = 15_000;
// [2026-11-29 04:11 PM Johnny Chu - Chu Hoàng Anh] S006-C2-2 — đệm trạng thái phiên dời sang defineCache (ADR-0007): lõi tự ghép site vào khoá; hạn 15 s; người dùng không tồn tại vẫn không lưu đệm
// [2026-11-29 04:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 — khớp bizcity_cache@1: khai invalidatedBy
const sessions = defineCache<{ version: number; active: boolean } | null>({ name: 'core.auth.session-state', scope: 'site', ttlMs: CACHE_MS, max: 10_000,
  invalidatedBy: ['hết hạn 15 giây', 'bumpSession (đổi / đặt lại mật khẩu, đăng xuất máy khác)', 'forgetSession (khoá / mở khoá tài khoản)'] });

// [2026-12-01 10:13 PM Johnny Chu - Chu Hoàng Anh] S006-C1-4 — huỷ đệm SAU commit: xoá ngay (như cũ) VÀ xoá lại khi giao dịch commit — yêu cầu khác đọc giữa lúc xoá và lúc commit
//   (thấy dòng cũ, nạp lại vào đệm) không còn giữ giá trị cũ tới hết hạn. Truyền ctx của action (ctx.afterCommit); không truyền ⇒ như cũ.
/**
 * Nơi đăng ký việc chạy sau commit — ActionContext có sẵn (`ctx`).
 * @bizcity-role CTR RNT
 */
export interface AfterCommit { afterCommit(fn: () => void | Promise<void>): void }

/**
 * Vé còn dùng được: tài khoản còn hoạt động và số phiên bản phiên trong vé đúng bằng số hiện tại.
 * @bizcity-role GRD
 */
export async function sessionStillValid(userId: string, sv: number): Promise<boolean> {
  // [2026-11-29 04:11 PM Johnny Chu - Chu Hoàng Anh] S006-C2-2 — đệm trạng thái phiên dời sang defineCache (ADR-0007): lõi tự ghép site vào khoá; hạn 15 s; người dùng không tồn tại vẫn không lưu đệm
  const state = await sessions.get(userId, {}, async () => {
    const row = await db.selectFrom('users').select(['session_version', 'is_active']).where('id', '=', userId).executeTakeFirst();
    return row ? { version: Number(row.session_version), active: row.is_active } : null;
  });
  if (!state) {
    sessions.forget(userId); // như cũ: không đệm người dùng không tồn tại
    return false;
  }
  return state.active && state.version === sv;
}

// [2026-11-09 02:30 PM kiennt] PHASE-028 — S028-16 (80 §4, draft W0 20 §5): kiểm phiên không đệm, kèm authz_version của đơn vị cho đệm quyền
// [2026-12-05 12:22 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — B5 (R-USER-19, R-USER-22): vé có ssn ⇒ cùng MỘT truy vấn khoá chính kiểm thêm phiên user_sessions chưa thu hồi
//   và trả cờ phải đổi mật khẩu. Vé không ssn (phát trước 1.2.0 / đường cũ của app) đi đúng câu cũ — không chạm cột của 0021, nên app chưa áp 0021
//   (open-ketoan: 'chờ' trong CORE_COVERED_BY_KETOAN) không đổi gì. Không đệm, như session_version: thu hồi phiên có hiệu lực từ yêu cầu kế ở mọi bản API.
/**
 * Result of `checkSession`: whether the token is still valid, the tenant's current `authzVersion` and whether a password change is required.
 * @bizcity-role CTR GRD
 */
export interface SessionCheck { valid: boolean; authzVersion: number; mustChangePassword?: boolean }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Vé còn dùng được không, và phiên bản phân quyền hiện tại của đơn vị — một truy vấn, không đệm. `ssn` (vé 1.2.0): phiên phải còn, chưa thu hồi.
 * @bizcity-role GRD DAT
 */
export async function checkSession(userId: string, sv: number, conn: Db = db, ssn?: string): Promise<SessionCheck> {
  if (ssn !== undefined) {
    if (!UUID.test(ssn)) return { valid: false, authzVersion: 0 };
    const r = await conn.selectFrom('users').innerJoin('tenants', 'tenants.id', 'users.tenant_id')
      .leftJoin('user_sessions as s', (j) => j.onRef('s.user_id', '=', 'users.id').on('s.id', '=', ssn))
      .select(['users.session_version', 'users.is_active', 'users.must_change_password', sql<string>`tenants.authz_version`.as('authz_version'), 's.id as ssn', 's.revoked_at'])
      .where('users.id', '=', userId).executeTakeFirst();
    if (!r) return { valid: false, authzVersion: 0 };
    return { valid: r.is_active && Number(r.session_version) === sv && !!r.ssn && r.revoked_at === null, authzVersion: Number(r.authz_version), mustChangePassword: r.must_change_password };
  }
  const row = await conn.selectFrom('users').innerJoin('tenants', 'tenants.id', 'users.tenant_id')
    .select(['users.session_version', 'users.is_active', sql<string>`tenants.authz_version`.as('authz_version')])
    .where('users.id', '=', userId).executeTakeFirst();
  if (!row) return { valid: false, authzVersion: 0 };
  return { valid: row.is_active && Number(row.session_version) === sv, authzVersion: Number(row.authz_version) };
}

/**
 * Thu hồi mọi vé đang có của người dùng (tăng số phiên bản phiên); trả số mới để cấp vé mới cho máy đang thao tác (nếu cần).
 * @bizcity-role GRD DAT
 */
export async function bumpSession(trx: Db, userId: string, after?: AfterCommit): Promise<number> {
  // [2026-12-01 10:13 PM Johnny Chu - Chu Hoàng Anh] S006-C1-4 — after ⇒ xoá lại sau commit
  after?.afterCommit(() => sessions.forget(userId));
  const row = await trx.updateTable('users').set({ session_version: sql`session_version + 1` }).where('id', '=', userId).returning('session_version').executeTakeFirstOrThrow();
  sessions.forget(userId);
  return Number(row.session_version);
}

/**
 * Bỏ nhớ đệm của người dùng (vd vừa khoá / mở khoá tài khoản).
 * @bizcity-role GRD
 */
export function forgetSession(userId: string, after?: AfterCommit): void {
  sessions.forget(userId);
  // [2026-12-01 10:13 PM Johnny Chu - Chu Hoàng Anh] S006-C1-4 — after ⇒ xoá lại sau commit
  after?.afterCommit(() => sessions.forget(userId));
}
