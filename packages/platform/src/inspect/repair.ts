// @bizcity-layer P observability
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-03 10:33 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 2 (Trust Engine §9 — SelfFix / Repair Registry). Lane I làm theo lệnh chủ 2026-12-03.
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] ADR-0015 (UAR-AT-23) — hết EXPERIMENTAL: kế hoạch KÝ bằng HMAC (khoá suy từ JWT_SECRET, không còn sha256 trần — qua HTTP người gọi không tự tính lại được),
//   khoá chống áp chồng giữa các bản app do bên gọi đưa vào (`tryLock`, action dùng pg_try_advisory_xact_lock). Action + CLI: repair-actions.ts.
/**
 * SỬA AN TOÀN có kiểm soát: phát hiện (phép kiểm của sổ chẩn đoán) → KẾ HOẠCH cố định (băm, hạn) → kiểm lại điều kiện lúc áp → áp MỘT lần →
 * KIỂM LẠI ĐỘC LẬP bằng chính phép kiểm ban đầu. Recipe không tự tuyên bố thành công; "đã áp" ≠ "đã kiểm chứng".
 *
 *   F0  chỉ chẩn đoán — không có recipe
 *   F1  tự động được: chỉ dữ liệu SINH RA (đệm, metadata dựng lại được), có phạm vi, xác định
 *   F2 / F3  cần duyệt riêng (+ sao lưu, diễn tập ở F3) — luồng duyệt CHƯA có ⇒ áp bị chặn (BLOCKED), chỉ lập kế hoạch
 *   F4  không bao giờ tự sửa (sổ cái, tồn kho, tắt RLS, xoá dữ liệu…) — defineRepairRecipe từ chối
 *
 * Không nhận SQL / lệnh tuỳ ý: recipe là mã đã review, có owner + version. Không vòng lặp tự sửa: áp hỏng / kiểm lại hỏng ⇒ dừng.
 */
import { createHmac, randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { Database } from '../db/types.js';
import { runDiagnostics, type CheckStatus, type DiagLayer, type DiagResult } from '../system/diagnostics.js';
import { env } from '../config/env.js';

/**
 * Repair risk level: `F0` diagnose only, `F1` automatic on derived data, `F2`/`F3` need separate approval, `F4` never auto-repaired.
 * @bizcity-role CTR TRS
 */
export type RepairRisk = 'F0' | 'F1' | 'F2' | 'F3' | 'F4';
/**
 * Target passed to a recipe's `apply`: tenant id and sample of affected identifiers.
 * @bizcity-role CTR TRS
 */
export interface RepairTarget { tenantId: string; sample: string[] }
/**
 * Repair recipe definition: stable id, version, owner, risk (F1-F3), title, matched check codes, layer, declared mutations, required permission and `apply` function.
 * @bizcity-role CTR TRS
 */
export interface RepairRecipe {
  /** Mã ổn định `<owner>.<vùng>.<việc>`. */
  id: string;
  version: number;
  owner: string;
  risk: Exclude<RepairRisk, 'F0' | 'F4'>;
  title: string;
  /** Mã phép kiểm (sổ chẩn đoán) mà recipe sửa — cũng là phép kiểm dùng để kiểm lại. */
  matchChecks: readonly string[];
  layer: DiagLayer;
  /** Thứ bị đổi, khai rõ (vd `cache:core.modules.disabled`). F1 chỉ được đổi `cache:*` / `derived:*`. */
  mutates: readonly string[];
  /** Quyền người áp phải có. */
  permission: string;
  /** Bài học liên quan trong Engineering Memory (mã có tiền tố, vd core.L-119). */
  knowledge?: readonly string[];
  apply(target: RepairTarget): Promise<void>;
}

const ID = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/;
const recipes = new Map<string, RepairRecipe>();

/**
 * Khai recipe. Trùng mã, F4, F1 đổi dữ liệu không phải sinh ra ⇒ ném lỗi lúc khai.
 * @bizcity-role TRS GRD
 */
export function defineRepairRecipe(r: RepairRecipe): RepairRecipe {
  if (!ID.test(r.id)) throw new Error(`defineRepairRecipe: mã "${r.id}" phải dạng <owner>.<vùng>.<việc>`);
  if ((r.risk as RepairRisk) === 'F4' || (r.risk as RepairRisk) === 'F0') throw new Error(`defineRepairRecipe(${r.id}): ${r.risk} không phải recipe tự động — F4 chuyển chủ nghiệp vụ, F0 chỉ chẩn đoán`);
  if (!Number.isInteger(r.version) || r.version < 1) throw new Error(`defineRepairRecipe(${r.id}): version là số nguyên ≥ 1`);
  if (!r.matchChecks.length || !r.mutates.length) throw new Error(`defineRepairRecipe(${r.id}): khai matchChecks và mutates`);
  if (r.risk === 'F1' && r.mutates.some((m) => !/^(cache|derived):/.test(m))) throw new Error(`defineRepairRecipe(${r.id}): F1 chỉ được đổi dữ liệu sinh ra (cache:* / derived:*) — ${r.mutates.join(', ')}`);
  const old = recipes.get(r.id);
  if (old && old !== r) throw new Error(`defineRepairRecipe: mã ${r.id} đã có`);
  recipes.set(r.id, r);
  return r;
}
/**
 * Return all registered repair recipes.
 * @bizcity-role TRS
 */
export function listRepairRecipes(): RepairRecipe[] { return [...recipes.values()]; }
/**
 * Cho test.
 * @bizcity-role TST
 */
export function resetRepairRecipes(): void { recipes.clear(); }

/**
 * Signed, time-limited repair plan for one finding: recipe id and version, risk, check code, layer, tenant, affected sample, timestamps and HMAC `hash` over all fields.
 * @bizcity-role CTR TRS
 */
export interface RepairPlan {
  planId: string;
  recipeId: string;
  recipeVersion: number;
  risk: RepairRisk;
  checkCode: string;
  layer: DiagLayer;
  tenantId: string;
  before: { count: number; sample: string[] };
  createdAt: string;
  expiresAt: string;
  /** Chữ ký HMAC-SHA256 (khoá của máy chủ) trên mọi trường trên — đổi bất kỳ trường nào ⇒ kế hoạch không còn hợp lệ (ADR-0015 D1). */
  hash: string;
}
/**
 * Result of `planRepair`: a created `RepairPlan`, or `NO_RECIPE`, `NOTHING_TO_FIX` or `BLOCKED` with a reason.
 * @bizcity-role CTR TRS
 */
export type PlanOutcome = { state: 'PLAN_CREATED'; plan: RepairPlan } | { state: 'NO_RECIPE' | 'NOTHING_TO_FIX' | 'BLOCKED'; reason: string };

const PLAN_TTL_MS = 15 * 60_000;
// khoá riêng cho kế hoạch sửa, suy từ JWT_SECRET (cùng cách core/apps.ts suy khoá webhook) — không dùng thẳng khoá phiên
const planKey = () => createHmac('sha256', env.JWT_SECRET).update('bizcity.repair.plan').digest();
const planHash = (p: Omit<RepairPlan, 'hash'>) => createHmac('sha256', planKey()).update(JSON.stringify([p.planId, p.recipeId, p.recipeVersion, p.risk, p.checkCode, p.layer, p.tenantId, p.before, p.createdAt, p.expiresAt])).digest('hex');

/**
 * Lập kế hoạch từ MỘT kết quả kiểm. Không đổi gì. Kiểm chưa chạy được ⇒ BLOCKED (không sửa trên dữ liệu chưa biết).
 * @bizcity-role TRS
 */
export function planRepair(input: { finding: DiagResult; tenantId: string; recipeId?: string; now?: Date }): PlanOutcome {
  const f = input.finding;
  if (f.ran === false) return { state: 'BLOCKED', reason: `phép kiểm ${f.code} chưa chạy được (${f.status ?? 'UNKNOWN'}) — không lập kế hoạch sửa trên kết quả chưa biết` };
  if (f.count === 0) return { state: 'NOTHING_TO_FIX', reason: `phép kiểm ${f.code} không thấy chỗ sai` };
  const match = listRepairRecipes().filter((r) => (input.recipeId ? r.id === input.recipeId : true) && r.matchChecks.includes(f.code));
  if (match.length !== 1) return { state: 'NO_RECIPE', reason: match.length ? `nhiều recipe khớp ${f.code} — chỉ rõ recipeId` : `chưa có recipe cho ${f.code} — chỉ chẩn đoán (F0), làm theo remedy` };
  const r = match[0]!; const now = input.now ?? new Date();
  const base = { planId: randomUUID(), recipeId: r.id, recipeVersion: r.version, risk: r.risk, checkCode: f.code, layer: r.layer, tenantId: input.tenantId,
    before: { count: f.count, sample: [...f.sample] }, createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + PLAN_TTL_MS).toISOString() };
  return { state: 'PLAN_CREATED', plan: { ...base, hash: planHash(base) } };
}

/**
 * Result of `applyRepair`: state (`VERIFIED`, `FAILED`, `STALE`, `BLOCKED`), plan and recipe ids, reason, the before state and the independent re-check after applying.
 * @bizcity-role CTR TRS
 */
export interface RepairResult {
  state: 'VERIFIED' | 'FAILED' | 'STALE' | 'BLOCKED';
  planId: string;
  recipeId: string;
  reason?: string;
  before: { count: number; sample: string[] };
  /** Kết quả kiểm lại độc lập sau khi áp (khi đã áp). */
  after?: { status: CheckStatus | undefined; count: number; sample: string[] };
  applied: boolean;
}

const running = new Set<string>();
// [2026-12-26 03:16 PM Johnny Chu - Chu Hoàng Anh] FP-03-GAP (LANES §6 I → R, STAB FP-03) — kế hoạch DÙNG MỘT LẦN: planId đã tới bước áp recipe thì không áp lại (STALE), kể cả khi đúng chỗ lệch cũ
//   quay lại trong hạn. Nhớ trong tiến trình tới hết hạn kế hoạch; giữa các bản app, bên gọi đưa `usedBefore` (action tra sổ bằng chứng).
const usedPlans = new Map<string, number>(); // planId → hạn (ms)
function rememberUsed(plan: RepairPlan, nowMs: number): void {
  for (const [id, exp] of usedPlans) if (exp < nowMs) usedPlans.delete(id);
  usedPlans.set(plan.planId, Date.parse(plan.expiresAt));
}

/**
 * Áp một kế hoạch: kiểm băm, hạn, recipe, mức rủi ro, quyền; chạy lại phép kiểm (lỗi còn y như lúc lập kế hoạch — chống TOCTOU); áp MỘT lần;
 * rồi KIỂM LẠI ĐỘC LẬP. Không thử lại. Hai lần áp cùng phép kiểm + đơn vị cùng lúc ⇒ lần sau BLOCKED. Kế hoạch đã áp ⇒ STALE (dùng một lần).
 * @bizcity-role TRS GRD
 */
export async function applyRepair(plan: RepairPlan, opts: { can: (permission: string) => boolean; now?: Date; db?: Kysely<Database>; tryLock?: (key: string) => Promise<boolean>; usedBefore?: (planId: string) => Promise<boolean> }): Promise<RepairResult> {
  const out = (state: RepairResult['state'], reason?: string, extra: Partial<RepairResult> = {}): RepairResult =>
    ({ state, planId: plan.planId, recipeId: plan.recipeId, before: plan.before, applied: false, ...(reason ? { reason } : {}), ...extra });
  const { hash, ...rest } = plan;
  if (planHash(rest) !== hash) return out('BLOCKED', 'kế hoạch đã bị sửa sau khi lập (băm không khớp) — lập kế hoạch mới');
  if ((opts.now ?? new Date()).getTime() > Date.parse(plan.expiresAt)) return out('STALE', 'kế hoạch hết hạn — lập kế hoạch mới');
  const r = recipes.get(plan.recipeId);
  if (!r || r.version !== plan.recipeVersion) return out('STALE', 'recipe đã đổi phiên bản hoặc không còn — lập kế hoạch mới');
  if (r.risk !== 'F1') return out('BLOCKED', `mức ${r.risk} cần duyệt riêng — luồng duyệt chưa có, chỉ được lập kế hoạch`);
  if (!opts.can(r.permission)) return out('BLOCKED', `thiếu quyền ${r.permission}`);
  const lock = `${plan.checkCode}\u0001${plan.tenantId}`;
  if (running.has(lock)) return out('BLOCKED', 'đang có lần sửa khác cho cùng phép kiểm và đơn vị');
  // ADR-0015 D3: khoá giữa các bản app (khoá CSDL do bên gọi giữ tới hết giao dịch) — không lấy được ⇒ bản khác đang áp
  running.add(lock); // đánh dấu TRƯỚC lần chờ khoá CSDL, kẻo hai lần áp trong cùng tiến trình cùng lọt qua `running.has`
  try {
    if (opts.tryLock && !(await opts.tryLock(lock))) return out('BLOCKED', 'đang có lần sửa khác cho cùng phép kiểm và đơn vị (bản app khác)');
    const run = async () => (await runDiagnostics({ tenantId: plan.tenantId }, { layer: plan.layer, codes: [plan.checkCode], ...(opts.db ? { db: opts.db } : {}) })).checks[0];
    const now = await run();
    if (!now || now.ran === false) return out('BLOCKED', `không chạy lại được phép kiểm ${plan.checkCode} — không áp`);
    if (now.count === 0) return out('STALE', 'lỗi không còn — không áp gì');
    if (JSON.stringify([...now.sample].sort()) !== JSON.stringify([...plan.before.sample].sort())) return out('STALE', 'lỗi đã đổi so với lúc lập kế hoạch — lập kế hoạch mới');
    // [2026-12-26 03:16 PM Johnny Chu - Chu Hoàng Anh] FP-03-GAP — kiểm SAU khi giữ khoá (cùng phép kiểm + đơn vị ⇒ cùng khoá) nên hai lần áp cùng kế hoạch không cùng lọt
    if (usedPlans.has(plan.planId) || (opts.usedBefore && await opts.usedBefore(plan.planId))) return out('STALE', 'kế hoạch đã được áp — mỗi kế hoạch chỉ dùng một lần, lập kế hoạch mới');
    rememberUsed(plan, (opts.now ?? new Date()).getTime()); // [2026-12-26 03:16 PM Johnny Chu - Chu Hoàng Anh] FP-03-GAP — tới bước áp là đã dùng (recipe lỗi cũng không áp lại: không thử lại)
    try { await r.apply({ tenantId: plan.tenantId, sample: plan.before.sample }); } catch (err) {
      return out('FAILED', `recipe lỗi khi áp: ${(err as Error).message}`);
    }
    const v = await run();
    const after = { status: v?.status, count: v?.count ?? 0, sample: v?.sample ?? [] };
    const ok = v?.ran !== false && (v?.status === 'PASS' || v?.status === 'NOT_APPLICABLE');
    return out(ok ? 'VERIFIED' : 'FAILED', ok ? undefined : 'kiểm lại sau khi áp vẫn chưa đạt — dừng, không thử lại', { applied: true, after });
  } finally { running.delete(lock); }
}
