// @bizcity-layer P permissions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-05 06:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-028 — W1 (ADR-0027 D-AUTH-01 / -04): đọc vai trò bổ sung còn hiệu lực của người dùng (user_role_assignments, 0074), đệm 15 giây, xoá đệm khi gán / thu hồi
// [2026-11-06 04:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-028 — W2 đợt 2 (ADR-0027 Phụ lục A, chữ chốt bước 3): đọc thêm vai trò của đơn vị — vai trò nền, luật Cho đích danh, luật Cấm; xoá đệm cả đơn vị khi đổi vai trò / luật
/**
 * VAI TRÒ BỔ SUNG + VAI TRÒ CỦA ĐƠN VỊ. users.role là vai trò chính; user_role_assignments thêm vai trò hệ thống (W1) hoặc vai trò của
 * đơn vị (tenant_roles, W2) cho cùng người. Quyền hiệu lực (core/auth.ts) = (vai trò chính ∪ vai trò bổ sung ∪ nền + Cho của vai trò đơn
 * vị) − Cấm. Chỉ thi hành dòng phạm vi cả đơn vị + mục đích "operate" (chữ chốt PHASE-028 00 §4a); dòng chi nhánh / kho / mục đích khác
 * được lưu nhưng chưa cấp quyền cho tới bộ giải phạm vi (bước 4).
 * Nhớ đệm CACHE_MS / người dùng như session-state.ts; ghi trong tiến trình này xoá đệm ngay (một người khi gán / thu hồi, cả bộ đệm khi
 * đổi vai trò hoặc luật — không biết ai đang giữ vai trò).
 */
import { sql } from 'kysely';
import type { Role } from '../roles.js';
import { db, type Db } from '../../db/client.js';
// [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C2-1 — đệm vai trò bổ sung dời sang defineCache (ADR-0007): lõi tự ghép site vào khoá; giữ hai chế độ cũ (cùng authz_version + cùng ngày / 15 s)
import { defineCache } from '../../cache/cache.js';
import { assignmentInWindow, assignmentNotEnded } from './assignment-window.js';

const CACHE_MS = 15_000;

/**
 * Extra authorization of a user beyond the primary role: additional system roles, base roles of tenant roles, and explicit allow and deny permission patterns.
 * @bizcity-role CTR GRD
 */
export interface ExtraAuthz {
  /** Vai trò hệ thống bổ sung (W1). */
  roles: Role[];
  /** Vai trò nền của vai trò đơn vị còn hiệu lực (không thuộc ADMIN_ROLES — CSDL chặn). */
  baseRoles: Role[];
  /** Quyền Cho đích danh của vai trò đơn vị. */
  allow: string[];
  /** Mẫu quyền Cấm của vai trò đơn vị. */
  deny: string[];
}

// [2026-11-09 02:30 PM kiennt] PHASE-028 — S028-16: đệm theo tenants.authz_version — truyền version thì đệm còn đúng khi CÙNG version (không theo thời gian); đổi vai trò / luật / lần gán ở bản API nào cũng làm đệm mọi bản cũ ngay (trigger 0075)
// [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C2-1 — đệm vai trò bổ sung dời sang defineCache (ADR-0007): lõi tự ghép site vào khoá; giữ hai chế độ cũ (cùng authz_version + cùng ngày / 15 s)
// Hai vùng tên: có authz_version ⇒ hợp lệ khi cùng version VÀ cùng ngày (version = "<authz>@<ngày>") và chưa quá 5 phút; không có ⇒ hạn CACHE_MS.
// Đường không version không dùng lại mục của đường có version (tối đa thêm một lần đọc, không bao giờ cũ hơn).
// [2026-11-29 04:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 — khớp bizcity_cache@1: khai invalidatedBy; vùng theo version nay cũng hết hạn sau 5 phút (R-CACHE-3) — chỉ đọc lại sớm hơn, không bao giờ cũ hơn
const byVersion = defineCache<ExtraAuthz>({ name: 'core.authz.extra-roles', scope: 'site', max: 10_000,
  invalidatedBy: ['tenants.authz_version tăng (trigger 0075: đổi vai trò / luật / lần gán)', 'sang ngày mới (hiệu lực theo ngày)', 'forgetRoles / forgetAllRoles', 'hết hạn 5 phút'] });
const byTime = defineCache<ExtraAuthz>({ name: 'core.authz.extra-roles-ttl', scope: 'site', ttlMs: CACHE_MS, max: 10_000,
  invalidatedBy: ['hết hạn 15 giây', 'forgetRoles / forgetAllRoles'] });

// [2026-12-20 08:12 PM Johnny Chu - Chu Hoàng Anh] L1-02 (ADR-0021 D1) — mốc giờ kế tiếp làm đổi quyền của mục đệm (đồng hồ CSDL quy về đồng hồ tiến trình); đọc tới mốc ⇒ bỏ mục, nạp lại.
const staleAt = new WeakMap<ExtraAuthz, number>();

/**
 * Vai trò bổ sung và vai trò của đơn vị còn hiệu lực hôm nay (giờ Việt Nam), phạm vi cả đơn vị, mục đích operate.
 * `authzVersion` (tenants.authz_version, đường yêu cầu): đệm dùng lại khi cùng version và cùng ngày (hiệu lực theo ngày); không truyền: đệm CACHE_MS như cũ.
 * @bizcity-role GRD
 */
export async function extraAuthz(userId: string, conn: Db = db, authzVersion?: number): Promise<ExtraAuthz> {
  // [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C2-1 — đệm vai trò bổ sung dời sang defineCache (ADR-0007): lõi tự ghép site vào khoá; giữ hai chế độ cũ (cùng authz_version + cùng ngày / 15 s)
  const load = () => loadExtraAuthz(userId, conn);
  const cache = authzVersion === undefined ? byTime : byVersion;
  const read = () => cache.get(userId, authzVersion === undefined ? {} : { version: `${authzVersion}@${new Date().toDateString()}` }, load);
  const value = await read();
  const until = staleAt.get(value);
  if (until === undefined || Date.now() < until) return value;
  cache.forget(userId);
  return read();
}

// [2026-12-05 03:25 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3 — xuất để core.roles.assign / revoke đọc quyền hiện tại của người được gán, thẳng CSDL, không đệm (R-USER-34)
/**
 * Đọc thẳng CSDL (không đệm) vai bổ sung + vai riêng còn hiệu lực hôm nay của người dùng.
 * @bizcity-role GRD DAT
 */
export async function loadExtraAuthz(userId: string, conn: Db): Promise<ExtraAuthz> {
  // [2026-12-20 08:12 PM Johnny Chu - Chu Hoàng Anh] L1-02 (ADR-0021 D1) — đọc cả lần gán chưa tới giờ để biết mốc đổi kế tiếp.
  const { rows: all } = await sql<{ role: Role | null; tenant_role_id: string | null; base_role: Role | null; live: boolean; next_ms: string | null }>`
    SELECT a.role, a.tenant_role_id::text, r.base_role, ${assignmentInWindow} AS live,
           ceil(extract(epoch FROM (least(CASE WHEN a.valid_from_at > now() THEN a.valid_from_at END, a.valid_until) - now())) * 1000)::text AS next_ms
      FROM user_role_assignments a LEFT JOIN tenant_roles r ON r.id = a.tenant_role_id AND r.tenant_id = a.tenant_id
     WHERE a.user_id = ${userId} AND a.revoked_at IS NULL AND a.scope_type = 'tenant' AND a.purpose = 'operate'
       AND ${assignmentNotEnded}
       AND (a.tenant_role_id IS NULL OR r.is_active)`.execute(conn);
  const rows = all.filter((r) => r.live);
  const ids = [...new Set(rows.map((r) => r.tenant_role_id).filter((x): x is string => !!x))];
  const rules = ids.length
    ? (await sql<{ permission: string; effect: 'allow' | 'deny' }>`
        SELECT permission, effect FROM tenant_role_rules WHERE tenant_role_id = ANY(${ids}::bigint[]) AND removed_at IS NULL`.execute(conn)).rows
    : [];
  const value: ExtraAuthz = {
    roles: [...new Set(rows.map((r) => r.role).filter((x): x is Role => !!x))],
    baseRoles: [...new Set(rows.map((r) => r.base_role).filter((x): x is Role => !!x))],
    allow: [...new Set(rules.filter((r) => r.effect === 'allow').map((r) => r.permission))],
    deny: [...new Set(rules.filter((r) => r.effect === 'deny').map((r) => r.permission))],
  };
  const next = Math.min(...all.filter((r) => r.next_ms !== null).map((r) => Number(r.next_ms)));
  if (Number.isFinite(next)) staleAt.set(value, Date.now() + next);
  return value;
}

/**
 * Vai trò bổ sung hệ thống còn hiệu lực (W1) — giữ cho nơi chỉ cần danh sách vai trò.
 * @bizcity-role GRD
 */
export async function extraRoles(userId: string, conn: Db = db): Promise<Role[]> {
  return (await extraAuthz(userId, conn)).roles;
}

// [2026-12-01 10:13 PM Johnny Chu - Chu Hoàng Anh] S006-C1-4 — huỷ đệm SAU commit: xoá ngay (như cũ) VÀ xoá lại khi giao dịch commit — yêu cầu khác đọc giữa lúc xoá và lúc commit
//   (thấy dòng cũ, nạp lại vào đệm) không còn giữ giá trị cũ tới hết hạn. Truyền ctx của action (ctx.afterCommit); không truyền ⇒ như cũ.
/** Nơi đăng ký việc chạy sau commit — ActionContext có sẵn (`ctx`). */
interface AfterCommit { afterCommit(fn: () => void | Promise<void>): void }

/**
 * Bỏ đệm của người dùng (vừa gán / thu hồi vai trò). Gọi trong action ⇒ truyền `ctx` để xoá lại sau commit.
 * @bizcity-role GRD
 */
export function forgetRoles(userId: string, after?: AfterCommit): void {
  // [2026-12-01 10:13 PM Johnny Chu - Chu Hoàng Anh] S006-C1-4 — after ⇒ xoá lại sau commit
  after?.afterCommit(() => { byVersion.forget(userId); byTime.forget(userId); });
  // [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C2-1 — đệm vai trò bổ sung dời sang defineCache (ADR-0007): lõi tự ghép site vào khoá; giữ hai chế độ cũ (cùng authz_version + cùng ngày / 15 s)
  byVersion.forget(userId);
  byTime.forget(userId);
}

/**
 * Bỏ đệm của mọi người dùng (vừa đổi vai trò / luật của đơn vị).
 * @bizcity-role GRD
 */
export function forgetAllRoles(after?: AfterCommit): void {
  // [2026-12-01 10:13 PM Johnny Chu - Chu Hoàng Anh] S006-C1-4 — after ⇒ xoá lại sau commit
  after?.afterCommit(() => { byVersion.forgetAll(); byTime.forgetAll(); });
  byVersion.forgetAll();
  byTime.forgetAll();
}
