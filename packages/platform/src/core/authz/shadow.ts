// @bizcity-layer P permissions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-06 10:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-028 — W3 đợt 2 (ADR-0027 Phụ lục A, W3 đợt 2 mục 2): shadow — so quyết định của bộ tính `authorize` với đường cũ (auth.ts) ở requirePermission, chỉ đếm và ghi, không đổi quyết định
// [2026-11-22 10:16 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B2d (R-SITE-6): đệm bật / tắt, số đếm, lệch gần nhất theo (site, đơn vị)
/**
 * SHADOW: sau khi `requirePermission` quyết theo `auth.permissions` (đường cũ), tính lại bằng bộ tính mới và so:
 *   match          cùng quyết định
 *   only_legacy    đường cũ cho, bộ tính từ chối   → bộ tính chặt hơn / thiếu dữ liệu: phải sửa trước khi chuyển
 *   only_engine    đường cũ từ chối, bộ tính cho    → bộ tính cho THỪA: chặn chuyển (T028-9 "không có ALLOW sai")
 *   skipped_admin  người giữ vai trò quản trị cao (ADMIN_ROLES): đường cũ miễn Cấm, bộ tính chưa có ngoại lệ đó — không so
 * Không bao giờ đổi quyết định, không bao giờ ném lỗi (lỗi của shadow chỉ đếm `error`). Bật theo đơn vị bằng khoá cấu hình
 * `bizcity.authz.shadow` = on (mặc định off); khi tắt chỉ tốn một lần tra khoá đã đệm 15 giây. Khi bật, mỗi yêu cầu có người dùng đăng nhập
 * nạp lại lần gán + vai trò từ CSDL (không đệm, để không so trên dữ liệu cũ) — dùng để chạy thử một thời gian, không để mãi.
 * Số đếm trong tiến trình (`shadowStats`) và số đo Prometheus `bizcity_authz_shadow_total{result}` (PHASE-028 S028-16). Lệch gần nhất
 * xem theo đơn vị ở GET /api/v1/system/authz-shadow (cần users:write).
 */
import type { Role } from '../roles.js';
import { db, type Db } from '../../db/client.js';
import { currentSiteId, siteScopedKey } from '../../db/site.js';
import { getSetting } from '../settings.js';
// [2026-12-02 08:48 PM Johnny Chu - Chu Hoàng Anh] S006-C2-3 — đệm bật / tắt qua lớp cache chung
import { defineCache } from '../../cache/cache.js';
import { listModulePermissions } from '../auth.js';
import { authorize } from './engine.js';
import { buildCatalog, codePermissions, type CatalogEntry } from './catalog.js';
import { loadAuthzSnapshot } from './store.js';
// [2026-11-09 02:35 PM kiennt] PHASE-028 — S028-16: mỗi lần đếm cũng tăng bizcity_authz_shadow_total{result}; lệch gần nhất lọc được theo đơn vị
import { metrics } from '../metrics.js';

/**
 * Settings key (`bizcity.authz.shadow`) that turns shadow comparison of the new authorization engine against the legacy permission check on or off per tenant.
 * @bizcity-role GRD TRS
 */
export const SHADOW_KEY = 'bizcity.authz.shadow';
const CACHE_MS = 15_000;
const RECENT_MAX = 50;

/**
 * Outcome of a shadow comparison: `match`, `only_legacy`, `only_engine`, `skipped_admin` or `error`.
 * @bizcity-role CTR TRS
 */
export type ShadowResult = 'match' | 'only_legacy' | 'only_engine' | 'skipped_admin' | 'error';

/**
 * Input to `shadowCompare`: tenant, user id, permission, the legacy allow decision and whether the user holds an admin role.
 * @bizcity-role CTR GRD
 */
export interface ShadowInput {
  tenantId: string;
  /** users.id (không có tiền tố `user:`). */
  userId: string;
  permission: string;
  /** Quyết định của đường cũ: auth.permissions.has(permission). */
  legacyAllowed: boolean;
  /** Người giữ vai trò thuộc ADMIN_ROLES (chính hoặc bổ sung). */
  isAdmin: boolean;
}

/**
 * Record of one shadow comparison: time, site, tenant, user, permission, result, engine reason and the legacy decision.
 * @bizcity-role CTR TRS
 */
export interface ShadowDiff { at: string; siteId?: string; tenantId: string; userId: string; permission: string; result: ShadowResult; engineReason: string; legacyAllowed: boolean }

const counters: Record<ShadowResult, number> = { match: 0, only_legacy: 0, only_engine: 0, skipped_admin: 0, error: 0 };
const recent: ShadowDiff[] = [];
// [2026-12-02 08:48 PM Johnny Chu - Chu Hoàng Anh] S006-C2-3 — đệm bật / tắt shadow dời sang defineCache (ADR-0007, R-STD-CACHE-1): lõi ghép site vào khoá, giữ hạn 15 giây,
//   hiện ở listCaches / Bàn soi, CACHE=off đọc thẳng cấu hình. catalogCache GIỮ nguyên: chỉ nhớ danh mục tính từ quyền khai trong mã (không đọc dữ liệu, đổi khi số quyền đổi) — miễn R-STD-CACHE-1, xem 20-CACHE-CHUNG §7.
const enabledCache = defineCache<boolean>({ name: 'core.authz.shadow-enabled', scope: 'site', ttlMs: CACHE_MS, max: 10_000,
  invalidatedBy: ['khoá cấu hình bizcity.authz.shadow đổi (hết hạn 15 giây; forgetShadowEnabled ở tiến trình đổi)'] });
let catalogCache: { size: number; map: Map<string, CatalogEntry> } | null = null;

const zero = (): Record<ShadowResult, number> => ({ match: 0, only_legacy: 0, only_engine: 0, skipped_admin: 0, error: 0 });
const byTenant = new Map<string, Record<ShadowResult, number>>();

/**
 * Số đếm theo kết quả và các lệch gần nhất (tối đa 50) trong tiến trình này; `tenantId` thì chỉ số đếm và lệch của đơn vị đó.
 * @bizcity-role TRS
 */
export function shadowStats(tenantId?: string): { counters: Record<ShadowResult, number>; recent: readonly ShadowDiff[] } {
  if (!tenantId) return { counters: { ...counters }, recent: [...recent] };
  const site = currentSiteId();
  return { counters: { ...(byTenant.get(siteScopedKey(tenantId)) ?? zero()) }, recent: recent.filter((d) => d.tenantId === tenantId && d.siteId === site) };
}

const count = (tenantId: string, r: ShadowResult) => {
  counters[r]++;
  const key = siteScopedKey(tenantId);
  const t = byTenant.get(key) ?? zero();
  t[r]++;
  byTenant.set(key, t);
  metrics.authzShadow.inc({ result: r });
};

/**
 * Reset the in-process shadow comparison counters, recent diffs and per-tenant stats, and drop the cached enabled flags.
 * @bizcity-role TRS TST
 */
export function resetShadowStats(): void {
  for (const k of Object.keys(counters) as ShadowResult[]) counters[k] = 0;
  recent.length = 0;
  byTenant.clear();
  // [2026-12-02 08:48 PM Johnny Chu - Chu Hoàng Anh] S006-C2-3 — defineCache: forgetAll thay clear
  enabledCache.forgetAll();
}

/**
 * Bỏ đệm bật / tắt (vừa đổi khoá cấu hình ở tiến trình này).
 * @bizcity-role GRD
 */
export function forgetShadowEnabled(tenantId?: string): void {
  // [2026-12-02 08:48 PM Johnny Chu - Chu Hoàng Anh] S006-C2-3 — khoá là mã đơn vị, site do lõi ghép
  if (tenantId) enabledCache.forget(tenantId); else enabledCache.forgetAll();
}

/**
 * Khoá `bizcity.authz.shadow` = on cho đơn vị? Lỗi đọc → tắt (shadow không được làm hỏng yêu cầu).
 * @bizcity-role GRD
 */
export async function shadowEnabled(tenantId: string, conn: Db = db): Promise<boolean> {
  // [2026-12-02 08:48 PM Johnny Chu - Chu Hoàng Anh] S006-C2-3 — qua defineCache; lỗi đọc vẫn đệm "tắt" 15 giây như cũ (không đọc lại liên tục khi CSDL lỗi)
  return enabledCache.wrap(tenantId, {}, async () => {
    try { return (await getSetting(conn, tenantId, SHADOW_KEY)).value === 'on'; } catch { return false; }
  });
}

function catalog(): Map<string, CatalogEntry> {
  const size = listModulePermissions().length;
  if (!catalogCache || catalogCache.size !== size) catalogCache = { size, map: buildCatalog(codePermissions()) };
  return catalogCache.map;
}

/**
 * So một quyết định. Trả kết quả đã đếm; không ném. `log` (nếu có) nhận một dòng cảnh báo khi lệch — chỉ mã và định danh, không dữ liệu kế toán.
 * @bizcity-role GRD TRS
 */
export async function shadowCompare(input: ShadowInput, conn: Db = db, log?: { warn: (o: object, msg: string) => void }): Promise<ShadowResult> {
  if (input.isAdmin) { count(input.tenantId, 'skipped_admin'); return 'skipped_admin'; }
  try {
    const snap = await loadAuthzSnapshot(conn, input.tenantId, input.userId);
    const d = authorize({
      principal: { kind: 'user', id: input.userId }, permission: input.permission, purpose: 'operate', now: new Date(),
      authzVersion: snap.authzVersion, catalog: catalog(), assignments: snap.assignments, roles: snap.roles,
    });
    const result: ShadowResult = d.allowed === input.legacyAllowed ? 'match' : input.legacyAllowed ? 'only_legacy' : 'only_engine';
    count(input.tenantId, result);
    if (result !== 'match') {
      const diff: ShadowDiff = { at: new Date().toISOString(), siteId: currentSiteId(), tenantId: input.tenantId, userId: input.userId, permission: input.permission, result, engineReason: d.reasonCode, legacyAllowed: input.legacyAllowed };
      recent.push(diff);
      if (recent.length > RECENT_MAX) recent.shift();
      log?.warn({ authzShadow: result, permission: input.permission, reasonCode: d.reasonCode, tenantId: input.tenantId, userId: input.userId }, 'authz shadow: bộ tính và đường cũ quyết khác nhau');
    }
    return result;
  } catch {
    count(input.tenantId, 'error');
    return 'error';
  }
}

/**
 * Vai trò thuộc tập quản trị cao? (truyền vào để shadow không tự nhập ADMIN_ROLES — tránh vòng nhập với auth.ts).
 * @bizcity-role GRD
 */
export const hasAdminRole = (roles: readonly Role[], admin: ReadonlySet<Role>): boolean => roles.some((r) => admin.has(r));
