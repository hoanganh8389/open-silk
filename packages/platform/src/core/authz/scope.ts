// @bizcity-layer P permissions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-06 10:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-028 — W3 đợt 2 (ADR-0027 Phụ lục A, W3 đợt 2 mục 4): requireScope — quyền theo chi nhánh / kho cho tài nguyên có vị trí; thư viện, chưa gắn vào route nghiệp vụ (W5)
/**
 * QUYỀN THEO PHẠM VI. Có hai đường cho phép, theo thứ tự:
 *   1. quyền TOÀN ĐƠN VỊ (đường auth.ts: vai trò chính + bổ sung + vai trò đơn vị, đã trừ Cấm) → được, bất kể tài nguyên ở đâu;
 *   2. lần gán có phạm vi chi nhánh / kho (user_role_assignments.scope_type) chứa vị trí của tài nguyên → bộ tính `authorize`.
 * Vị trí của tài nguyên do MÁY CHỦ nạp từ bản ghi (resolver), không từ thân yêu cầu (AUTHZ-11). Tài nguyên không có vị trí thì đường 2
 * ĐÓNG (từ chối): bộ tính coi "không vị trí" là mọi phạm vi đều chứa, ở đây không được hiểu như vậy. Khoá API / app: chỉ đường 1.
 * Thư viện này chưa gắn vào route nào: lần gán có phạm vi chưa cấp gì cho tới khi một route gọi nó (AUTHZ-16) — W5 gắn vào luồng chuyển kho.
 */
import { randomUUID } from 'node:crypto';
import { currentActionScope } from '../audit.js';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { sql } from 'kysely';
import type { Role } from '../roles.js';
import { db, type Db } from '../../db/client.js';
import { Errors } from '../errors.js';
import { type AuthContext, type Permission } from '../auth.js';
import { WORKSPACE_REASONS } from '@bizcity/contracts';
import { authorize, explain, ORG_PATH_SEP, scopeOf } from './engine.js';
import { buildCatalog, codePermissions, type CatalogEntry } from './catalog.js';
import { loadAuthzSnapshot } from './store.js';
import { masterdataFor } from '../masterdata-port.js';
import { assignmentInWindow } from '../security/assignment-window.js';
import { apiKeyLegacy } from './legacy.js';
import { AUTHZ_REASONS } from './types.js';
import type { AuthzAssignment, AuthzDecision, AuthzPurpose, AuthzRecord, AuthzResourceContext, AuthzScopeResult } from './types.js';

/**
 * How a scoped decision was reached: `tenant` (tenant-wide permission), `scope` (scoped assignment rule) or `none` (denied).
 * @bizcity-role CTR GRD
 */
export type ScopeVia = 'tenant' | 'scope' | 'none';
/**
 * Result of `authorizeScoped`: allowed flag, `via` path, reason code and the underlying engine decision when a scoped evaluation ran.
 * @bizcity-role CTR GRD
 */
export interface ScopedDecision { allowed: boolean; via: ScopeVia; reasonCode: string; decision?: AuthzDecision; record?: AuthzRecord }
// [2026-11-07 09:30 AM Johnny Chu - Chu Hoàng Anh] PHASE-028 — W5 đợt 1: resolver trả một hoặc nhiều vị trí (cửa nạp theo lô) — mọi vị trí phải được phép; danh sách rỗng = không vị trí = từ chối
/**
 * Function that derives the resource location(s) (branch, warehouse, org path) of a request for `requireScope`; may return one or many, sync or async.
 * @bizcity-role CTR GRD
 */
export type ScopeResolver = (req: FastifyRequest) => Promise<AuthzResourceContext | AuthzResourceContext[]> | AuthzResourceContext | AuthzResourceContext[];

/**
 * Mã lý do bổ sung của lớp này (ngoài AUTHZ_REASONS của bộ tính).
 * @bizcity-role GRD
 */
export const SCOPE_REASONS = { TENANT: 'AUTHZ-SCOPE-TENANT', NO_LOCATION: 'AUTHZ-SCOPE-NO-LOCATION', NOT_USER: 'AUTHZ-SCOPE-NOT-USER' } as const;

let catalogCache: { size: number; map: Map<string, CatalogEntry> } | null = null;
// [2026-12-21 07:28 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — the seat decisions read the same permission catalog
/**
 * Permission catalog of the running code (core + modules) used by every authorization decision.
 * @bizcity-role GRD
 */
export const permissionCatalog = (): Promise<Map<string, CatalogEntry>> => catalog();
async function catalog(): Promise<Map<string, CatalogEntry>> {
  const { listModulePermissions } = await import('../auth.js');
  const size = listModulePermissions().length;
  if (!catalogCache || catalogCache.size !== size) catalogCache = { size, map: buildCatalog(codePermissions()) };
  return catalogCache.map;
}

const located = (r: AuthzResourceContext): boolean => !!(r.branchId || r.warehouseId || r.orgPath);
const userIdOf = (auth: AuthContext): string | null => (auth.kind === 'user' ? auth.actor.slice('user:'.length) : null);

/**
 * Người này làm được `permission` trên tài nguyên ở vị trí `resource` không? Không ném; ném là việc của requireScope.
 * @bizcity-role GRD
 */
export async function authorizeScoped(auth: AuthContext, permission: Permission, resource: AuthzResourceContext, purpose: AuthzPurpose = 'operate', conn: Db = db): Promise<ScopedDecision> {
  if (auth.permissions.has(permission)) return { allowed: true, via: 'tenant', reasonCode: SCOPE_REASONS.TENANT };
  const userId = userIdOf(auth);
  if (!userId) return { allowed: false, via: 'none', reasonCode: SCOPE_REASONS.NOT_USER };
  if (!located(resource)) return { allowed: false, via: 'none', reasonCode: SCOPE_REASONS.NO_LOCATION };
  const snap = await loadAuthzSnapshot(conn, auth.tenantId, userId);
  const decision = authorize({
    principal: { kind: 'user', id: userId }, permission, purpose, resource, now: new Date(),
    authzVersion: snap.authzVersion, catalog: await catalog(), assignments: snap.assignments, roles: snap.roles,
  });
  return { allowed: decision.allowed, via: decision.allowed ? 'scope' : 'none', reasonCode: decision.reasonCode, decision };
}

// [2026-12-20 08:35 PM Johnny Chu - Chu Hoàng Anh] L1-03 (ADR-0021 D2 / D4) — kiểm trên CHỨNG TỪ: luôn chạy bộ tính, kể cả người có quyền toàn đơn vị (authorizeScoped thì cho qua ngay)
// [2026-12-20 10:33 PM Johnny Chu - Chu Hoàng Anh] L1-05 (ADR-0021 D5) — một chỗ quyết + chụp; ghi bằng chứng là việc của người gọi
async function decideDocument(auth: AuthContext, permission: Permission, resource: AuthzResourceContext, purpose: AuthzPurpose, conn: Db, asUserId?: string): Promise<ScopedDecision> {
  const own = userIdOf(auth);
  const userId = asUserId ?? own;
  const other = userId !== own;
  const granted = !other && (!own || !auth.roles);
  const principal = { kind: userId ? 'user' as const : 'apikey' as const, id: userId ?? auth.actor.slice(auth.actor.indexOf(':') + 1) };
  const at = new Date();
  const refuse = (reasonCode: string): ScopedDecision => ({ allowed: false, via: 'none', reasonCode,
    record: { decisionId: `dz_${randomUUID()}`, authzVersion: 0, principal: `${principal.kind}:${principal.id}`, permission, purpose, at: at.toISOString(), allowed: false, reasonCode, trace: [] } });
  if (granted && !auth.permissions.has(permission)) return refuse(own ? AUTHZ_REASONS.NO_ALLOW : SCOPE_REASONS.NOT_USER);
  // Không có vị trí thì bộ tính coi mọi phạm vi đều chứa — người chỉ có quyền ở một chi nhánh không được lợi từ đó.
  if (!other && !located(resource) && !auth.permissions.has(permission)) return refuse(SCOPE_REASONS.NO_LOCATION);
  let roles, assignments, authzVersion = 0;
  if (granted) {
    const g = apiKeyLegacy(principal.id, auth.permissions);
    roles = new Map([[g.role.id, g.role]]);
    assignments = [{ ...g.assignment, principalKind: principal.kind }];
  } else {
    ({ roles, assignments, authzVersion } = await loadAuthzSnapshot(conn, auth.tenantId, principal.id));
    if (other && !located(resource)) assignments = assignments.filter((a) => a.scopes.some((x) => x.kind === 'all'));
  }
  const { trace, ...decision } = explain({ principal, permission, purpose, resource, now: at, authzVersion, catalog: await catalog(), assignments, roles });
  const used = assignments.find((a) => a.id === decision.matched[0]?.assignmentId);
  const record: AuthzRecord = {
    decisionId: decision.decisionId, authzVersion, principal: `${principal.kind}:${principal.id}`, permission, purpose, at: at.toISOString(), allowed: decision.allowed, reasonCode: decision.reasonCode,
    ...(used ? { assignment: { id: used.id, role: roles.get(used.roleId)?.code ?? used.roleId, scopes: used.scopes, validFrom: used.validFrom ?? null, validTo: used.validTo ?? null, amountMax: used.amountMax ?? null } } : {}),
    trace,
  };
  return { allowed: decision.allowed, via: decision.allowed ? 'scope' : 'none', reasonCode: decision.reasonCode, decision, record };
}

/**
 * Decide whether the caller may perform `permission` on one stored document. Unlike `authorizeScoped` it always runs the engine, so rule
 * conditions and separation of duty apply to tenant-wide holders too. The resource must be read from the stored record, never from the request body.
 * API keys and externally granted sessions (no `roles`) never get more than `auth.permissions`.
 * @bizcity-role GRD
 */
export async function authorizeDocument(auth: AuthContext, permission: Permission, resource: AuthzResourceContext, purpose: AuthzPurpose = 'operate', conn: Db = db): Promise<ScopedDecision> {
  const d = await decideDocument(auth, permission, resource, purpose, conn);
  const scope = currentActionScope(); // [2026-12-20 10:33 PM Johnny Chu - Chu Hoàng Anh] L1-05 (ADR-0021 D5) — trong action: vào bằng chứng, cả khi từ chối
  if (scope && d.record) (scope.authz ??= []).push(d.record);
  return d;
}

/**
 * The same decision and steps as `authorizeDocument` without recording anything, to answer "why can / cannot". Asking about another user needs `users:write`.
 * @bizcity-role GRD
 */
export async function explainDocument(auth: AuthContext, permission: Permission, resource: AuthzResourceContext, opts: { purpose?: AuthzPurpose; userId?: string; conn?: Db } = {}): Promise<ScopedDecision> {
  if (opts.userId && opts.userId !== userIdOf(auth) && !auth.permissions.has('users:write')) throw Errors.forbidden('Xem quyền của người khác cần quyền users:write');
  return decideDocument(auth, permission, resource, opts.purpose ?? 'operate', opts.conn ?? db, opts.userId);
}

/**
 * `authorizeDocument` that throws `FORBIDDEN` with the reason code when refused.
 * @bizcity-role GRD
 */
export async function requireDocument(auth: AuthContext, permission: Permission, resource: AuthzResourceContext, purpose: AuthzPurpose = 'operate', conn: Db = db): Promise<ScopedDecision> {
  const d = await authorizeDocument(auth, permission, resource, purpose, conn);
  // [2026-12-20 09:50 PM Johnny Chu - Chu Hoàng Anh] L1-04 (ADR-0021 D3) — nêu điều kiện trượt (vd hạn mức) để màn nói được
  if (!d.allowed) {
    const f = d.decision?.failed;
    throw Errors.forbidden(`Không có quyền ${permission} trên chứng từ này (${d.reasonCode}${f ? `: ${f.condition} ${JSON.stringify(f.need)}` : ''})`);
  }
  return d;
}

/**
 * preHandler: cho qua khi `authorizeScoped` cho phép MỌI vị trí resolver trả về, ngược lại FORBIDDEN. `resolve` nạp vị trí ở máy chủ
 * (từ bản ghi, hoặc tra chi nhánh thật của đơn vị — không tin thẳng thân yêu cầu). Có quyền toàn đơn vị thì qua NGAY, không gọi resolver
 * (route nóng như cửa nạp không tốn thêm truy vấn). Chỉ dùng cho route có tài nguyên theo chi nhánh / kho.
 * @bizcity-role GRD
 */
export function requireScope(permission: Permission, resolve: ScopeResolver, opts: { purpose?: AuthzPurpose } = {}) {
  return async (req: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const auth = req.auth;
    if (!auth) throw Errors.unauthorized();
    if (auth.permissions.has(permission)) return;
    const got = await resolve(req);
    const resources = Array.isArray(got) ? got : [got];
    if (!resources.length) throw Errors.forbidden(`Không có quyền ${permission} (${SCOPE_REASONS.NO_LOCATION})`);
    for (const r of resources) {
      const d = await authorizeScoped(auth, permission, r, opts.purpose ?? 'operate');
      if (!d.allowed) throw Errors.forbidden(`Không có quyền ${permission} tại chi nhánh / kho này (${d.reasonCode})`);
    }
  };
}

// [2026-12-21 11:15 PM Johnny Chu - Chu Hoàng Anh] L-227 (owner decision 2026-12-21) — a deny at one place removes that place only; "cannot tell" is an error, never an empty list
const cannotTell = () => Errors.notReady('Chưa đọc được cây đơn vị / kho nên chưa xác định được phạm vi dữ liệu — thử lại sau', { reason: WORKSPACE_REASONS.SCOPE_SOURCE_UNAVAILABLE });
/**
 * Places a report or export may cover for one permission: the whole tenant for a tenant-wide holder, otherwise the places of the assignments that allow it.
 * A deny over the tenant empties the result. A deny at a branch, warehouse or unit removes that place only; a branch holding a denied warehouse is removed whole,
 * because a list of branches cannot say "except this warehouse" (`workspaceWhere` can).
 * Throws `NOT_READY` when the unit tree cannot answer, and `VALIDATION_ERROR` when the answer would be "everything except some places", which this result cannot carry.
 * An empty result therefore always means "no right".
 * @bizcity-role GRD
 */
export async function allowedScope(auth: AuthContext, permission: Permission, purpose: AuthzPurpose = 'report', conn: Db = db): Promise<AuthzScopeResult> {
  if (auth.permissions.has(permission)) return { all: true };
  const none: AuthzScopeResult = { all: false, branchIds: [], warehouseIds: [], orgPaths: [] };
  const userId = userIdOf(auth);
  if (!userId) return none;
  const ask = async <T>(fn: () => Promise<T>): Promise<T> => { try { return await fn(); } catch { throw cannotTell(); } };
  const snap = await loadAuthzSnapshot(conn, auth.tenantId, userId, ask);
  const base = { principal: { kind: 'user' as const, id: userId }, permission, purpose, now: new Date(), authzVersion: snap.authzVersion, catalog: await catalog(), roles: snap.roles };
  // Ask the engine what each assignment says about this permission, as if it held everywhere: no second copy of the rule matching.
  const anywhere = (a: AuthzAssignment) => ({ ...base, assignments: [{ ...a, scopes: [{ kind: 'all' as const }] }] });
  const denying = snap.assignments.filter((a) => explain(anywhere(a)).reasonCode === AUTHZ_REASONS.DENIED_BY_RULE);
  const granting = snap.assignments.filter((a) => !denying.includes(a) && scopeOf(anywhere(a)).all);
  if (!granting.length || denying.some((a) => a.scopes.some((s) => s.kind === 'all'))) return none;

  const md = () => masterdataFor(conn, auth.tenantId, 'core.authz.scope');
  if (denying.some((a) => !a.scopes.length)) throw cannotTell(); // a deny whose place cannot be found must not disappear
  if (granting.some((a) => a.scopes.some((s) => s.kind === 'all'))) {
    if (!denying.length) return { all: true };
    throw Errors.validation(`allowedScope: người này xem được toàn đơn vị trừ một số nơi bị cấm (${permission}) — dùng workspaceWhere, kết quả này không diễn đạt được phần loại trừ`);
  }
  if (granting.some((a) => !a.scopes.length) && !md()) throw cannotTell(); // no source at all; a unit that no longer exists simply grants nothing
  const own = scopeOf({ ...base, assignments: granting });
  if (own.all || !denying.length) return own;

  const no = { branch: new Set<string>(), warehouse: new Set<string>(), paths: [] as string[] };
  for (const s of denying.flatMap((a) => a.scopes)) { if (s.kind === 'branch') no.branch.add(s.id); else if (s.kind === 'warehouse') no.warehouse.add(s.id); else if (s.kind === 'org_unit') no.paths.push(s.path); }
  const wanted = [...new Set([...own.warehouseIds, ...no.warehouse])];
  const info = wanted.length ? await ask(async () => md()?.orgScopes({ branch: [], warehouse: wanted, orgUnit: [] })) : undefined;
  if (wanted.length && !info) throw cannotTell();
  const branchOf = (w: string) => info?.warehouse[w]?.branchId;
  const holdsDenied = new Set<string>();
  for (const w of no.warehouse) { const b = branchOf(w); if (!b) throw cannotTell(); holdsDenied.add(b); }
  const branchOk = (b: string) => !no.branch.has(b) && !holdsDenied.has(b);
  const under = (path: string, root: string) => path === root || path.startsWith(`${root}${ORG_PATH_SEP}`);
  // A unit stays only when nothing in it is denied; otherwise its remaining branches are listed one by one.
  const paths = granting.flatMap((a) => (a.scopes.every((s) => s.kind !== 'branch' || branchOk(s.id)) ? a.scopes.flatMap((s) => (s.kind === 'org_unit' ? [s.path] : [])) : []));
  return {
    all: false,
    branchIds: own.branchIds.filter(branchOk),
    warehouseIds: own.warehouseIds.filter((w) => { const b = branchOf(w); return !no.warehouse.has(w) && !!b && !no.branch.has(b); }),
    orgPaths: [...new Set(paths)].filter((p) => !no.paths.some((d) => under(p, d) || under(d, p))),
  };
}

/**
 * Effective branch/warehouse filter after `restrictToScope`: `all` means tenant-wide, otherwise only the listed ids (empty lists mean nothing).
 * @bizcity-role CTR GRD
 */
export interface ScopeFilter { all: boolean; branchIds: string[]; warehouseIds: string[] }

/**
 * Giao phạm vi người dùng CHỌN với phạm vi được phép: `requested ∩ allowed`. Rỗng là rỗng — không bao giờ "rỗng = tất cả" (T028-8).
 * Không chọn gì (undefined) = lấy hết phạm vi được phép. Được phép toàn đơn vị thì giữ nguyên lựa chọn (không chọn = toàn đơn vị).
 * @bizcity-role GRD
 */
export function restrictToScope(allowed: AuthzScopeResult, requested: { branchIds?: readonly string[]; warehouseIds?: readonly string[] } = {}): ScopeFilter {
  if (allowed.all) return { all: !requested.branchIds && !requested.warehouseIds, branchIds: [...(requested.branchIds ?? [])], warehouseIds: [...(requested.warehouseIds ?? [])] };
  const pick = (want: readonly string[] | undefined, have: readonly string[]): string[] => (want ? have.filter((x) => want.includes(x)) : [...have]);
  return { all: false, branchIds: pick(requested.branchIds, allowed.branchIds), warehouseIds: pick(requested.warehouseIds, allowed.warehouseIds) };
}

// [2026-11-17 04:40 PM khanhtd] NT-HT-003 — GĐ5 (§15 bước 3): MỘT nơi khai triển lần gán theo chi nhánh / kho / nút sơ đồ tổ chức → mã chi nhánh (lớp chi nhánh, bảng rà dùng chung)
/**
 * Một lần gán có phạm vi, quy về một mã chi nhánh (nút sơ đồ tổ chức → mỗi chi nhánh thuộc nút và cây con một dòng).
 * @bizcity-role CTR GRD
 */
export interface LanGanChiNhanh {
  user_id: string; code: string; scope_type: 'branch' | 'warehouse' | 'org_unit';
  role: Role | null; tenant_role_id: string | null; base_role: Role | null; kind: string | null; label: string | null;
  /** Mã nút sơ đồ tổ chức khi scope_type = org_unit (để hiện "tại vùng X"). */
  nut: string | null;
}

/**
 * Lần gán theo chi nhánh / kho / nút sơ đồ tổ chức còn hiệu lực hôm nay (giờ Việt Nam) của một người (hoặc cả đơn vị khi không truyền
 * `userId`), mỗi dòng một mã chi nhánh. Lần gán kho → đơn vị của kho; lần gán tại đơn vị (scope_type org_unit) → chính đơn vị và mọi đơn vị
 * con (theo `branches.unit_path`, 0174), tính tại thời điểm gọi. Vai trò của đơn vị đã tắt bị bỏ.
 * @bizcity-role GRD DAT
 */
export async function lanGanTheoChiNhanh(conn: Db, tenantId: string, userId?: string): Promise<LanGanChiNhanh[]> {
  // [2026-11-29 12:55 AM Johnny Chu - Chu Hoàng Anh] S004-W2-9 (B-15, ADR-0001 D5) — lõi chỉ đọc bảng của lõi (user_role_assignments, tenant_roles); mã chi nhánh / kho / cây đơn vị hỏi CHỦ qua cổng MASTERDATA.
  //   Chưa có nhà cấp ⇒ lần gán theo chi nhánh / kho / nút không ra dòng nào (đóng — không bao giờ mở rộng quyền).
  const { rows } = await sql<{ user_id: string; scope_type: LanGanChiNhanh['scope_type']; scope_id: string; role: Role | null; tenant_role_id: string | null; base_role: Role | null; kind: string | null; label: string | null }>`
    SELECT a.user_id::text AS user_id, a.scope_type, a.scope_id::text AS scope_id, a.role, a.tenant_role_id::text AS tenant_role_id, r.base_role, r.kind, r.label
      FROM user_role_assignments a LEFT JOIN tenant_roles r ON r.id = a.tenant_role_id AND r.tenant_id = a.tenant_id
     WHERE a.tenant_id = ${tenantId} ${userId ? sql`AND a.user_id = ${userId}` : sql``}
       AND a.revoked_at IS NULL AND a.scope_type IN ('branch', 'warehouse', 'org_unit')
       AND ${assignmentInWindow}
       AND (a.tenant_role_id IS NULL OR r.is_active)`.execute(conn);
  if (!rows.length) return [];
  const md = masterdataFor(conn, tenantId, 'core.authz.scope');
  if (!md) return [];
  const ids = (k: LanGanChiNhanh['scope_type']) => [...new Set(rows.filter((r) => r.scope_type === k).map((r) => r.scope_id))];
  const info = await md.orgScopes({ branch: ids('branch'), warehouse: ids('warehouse'), orgUnit: ids('org_unit') });
  const out: LanGanChiNhanh[] = [];
  const base = (r: (typeof rows)[number]) => ({ user_id: r.user_id, scope_type: r.scope_type, role: r.role, tenant_role_id: r.tenant_role_id, base_role: r.base_role, kind: r.kind, label: r.label });
  for (const r of rows) {
    if (r.scope_type === 'branch') { const b = info.branch[r.scope_id]; if (b) out.push({ ...base(r), code: b.code, nut: null }); }
    else if (r.scope_type === 'warehouse') { const w = info.warehouse[r.scope_id]; if (w) out.push({ ...base(r), code: w.branchCode, nut: null }); }
    else { const n = info.orgUnit[r.scope_id]; if (n) for (const code of n.branchCodes) out.push({ ...base(r), code, nut: n.code }); }
  }
  return out;
}

// [2026-12-21 11:47 AM Johnny Chu - Chu Hoàng Anh] L1-12 (ADR-0023) — hỏi "người này làm được việc đó ở nơi này không" cho bàn giao; không ghi bằng chứng, không cần users:write vì kết quả chỉ dùng để chọn người nhận
/**
 * Whether a user of the tenant may do `permission` at the location of `resource` (the decision of `authorizeDocument`, taken for `userId`).
 * Records nothing. For picking who a piece of work can be handed to; do not return its trace to the caller.
 * @bizcity-role GRD
 */
export async function canUserDo(tenantId: string, userId: string, permission: Permission, resource: AuthzResourceContext, purpose: AuthzPurpose = 'operate', conn: Db = db): Promise<boolean> {
  const { roles, assignments, authzVersion } = await loadAuthzSnapshot(conn, tenantId, userId);
  // Không có vị trí thì bộ tính coi mọi phạm vi đều chứa — người chỉ có quyền ở một chi nhánh không được lợi từ đó.
  const usable = located(resource) ? assignments : assignments.filter((a) => a.scopes.some((x) => x.kind === 'all'));
  return explain({ principal: { kind: 'user', id: userId }, permission, purpose, resource, now: new Date(), authzVersion, catalog: await catalog(), assignments: usable, roles }).allowed;
}
