// @bizcity-layer P observability
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] ADR-0015 (UAR-AT-23) — SelfFix của Runner: action lõi core.repair.list / plan / apply (REST + MCP, CLI `bizcity repair` gọi đúng các action này).
/**
 *   core.repair.list    GET  /api/v1/system/repair/recipes   recipe đang khai: mã, phiên bản, mức rủi ro, phép kiểm khớp, thứ bị đổi, quyền cần
 *   core.repair.plan    POST /api/v1/system/repair/plan      CHẠY THỬ: chạy phép kiểm, lập kế hoạch có ký; không đổi gì. Ghi bằng chứng (chuỗi băm).
 *   core.repair.apply   POST /api/v1/system/repair/apply     áp kế hoạch đã ký (F1), kiểm lại độc lập. F2 / F3 ⇒ BLOCKED (D2). Ghi bằng chứng.
 *
 * - Đơn vị lấy từ PHIÊN (ctx.tenant), không từ thân yêu cầu; kế hoạch của đơn vị khác ⇒ FORBIDDEN (D1).
 * - Khoá giữa các bản app: pg_try_advisory_xact_lock theo (phép kiểm, đơn vị), giữ tới hết giao dịch của action (D3).
 * - Kết quả ghi vào bằng chứng của action (audit_logs, chuỗi băm; `after_data.notes.repair`) — không thêm bảng (D3).
 * - Recipe đệm nằm trong từng tiến trình: kết quả ghi `instance` (bản app đã chạy phép kiểm và áp).
 */
import { hostname } from 'node:os';
import { z } from 'zod';
import { sql } from 'kysely';
import { defineAction, type AnyActionDef } from '../core/actions.js';
import { Errors } from '../core/errors.js';
import { runDiagnostics } from '../system/diagnostics.js';
import { applyRepair, listRepairRecipes, planRepair, type RepairPlan } from './repair.js';
import './repair-recipes.js'; // recipe của lõi khai cùng action

const INSTANCE = `${hostname()}:${process.pid}`;
const PERMISSION = 'conformance:run';
const CHECK = z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/, 'mã phép kiểm dạng CHU_HOA_GACH_DUOI');
const RECIPE_ID = z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/);
const Sample = z.object({ count: z.number().int(), sample: z.array(z.string()) });
const Plan = z.object({
  planId: z.string().uuid(), recipeId: RECIPE_ID, recipeVersion: z.number().int().min(1), risk: z.enum(['F1', 'F2', 'F3']),
  checkCode: CHECK, layer: z.enum(['L1', 'L3', 'L5']), tenantId: z.string(), before: Sample,
  createdAt: z.string(), expiresAt: z.string(), hash: z.string().regex(/^[0-9a-f]{64}$/),
});
const Recipe = z.object({
  id: z.string(), version: z.number(), owner: z.string(), risk: z.string(), title: z.string(),
  matchChecks: z.array(z.string()), layer: z.string(), mutates: z.array(z.string()), permission: z.string(),
});

/**
 * Action `core.repair.list` (GET /api/v1/system/repair/recipes): list the registered safe-repair recipes with owner, risk and the checks they match.
 * @bizcity-role TRS
 */
export const repairListAction = defineAction({
  id: 'core.repair.list', title: 'Sửa an toàn: cách sửa đang có', permission: PERMISSION, effect: 'read', idempotency: 'natural',
  input: z.object({}), output: z.object({ recipes: z.array(Recipe) }),
  expose: { http: { method: 'GET', path: '/api/v1/system/repair/recipes' }, mcp: true, ai: 'read' },
  async handler() {
    return { recipes: listRepairRecipes().map((r) => ({ id: r.id, version: r.version, owner: r.owner, risk: r.risk, title: r.title, matchChecks: [...r.matchChecks], layer: r.layer, mutates: [...r.mutates], permission: r.permission })).sort((a, b) => a.id.localeCompare(b.id)) };
  },
});

/**
 * Action `core.repair.plan` (POST /api/v1/system/repair/plan): dry-run a repair for a failing check and return a plan, what it would change and the re-check, recorded as evidence.
 * @bizcity-role TRS
 */
export const repairPlanAction = defineAction({
  id: 'core.repair.plan', title: 'Sửa an toàn: lập kế hoạch (chạy thử)', permission: PERMISSION, effect: 'write', idempotency: 'natural', sideEffects: ['analysis'],
  input: z.object({ check: CHECK, recipeId: RECIPE_ID.optional() }),
  output: z.object({
    state: z.enum(['PLAN_CREATED', 'NO_RECIPE', 'NOTHING_TO_FIX', 'BLOCKED']), reason: z.string().optional(), plan: Plan.optional(),
    /** Thứ sẽ bị đổi khi áp, và phép kiểm dùng để kiểm lại (= `check`). */
    mutates: z.array(z.string()), recheck: z.string(), applicable: z.boolean(), instance: z.string(),
  }),
  expose: { http: { method: 'POST', path: '/api/v1/system/repair/plan' }, mcp: true, ai: 'propose' },
  evidence: { objectType: 'repair', objectId: (i) => i.check },
  async handler(ctx, input) {
    const out = await planFor(ctx, input);
    // D3: kết quả vào bằng chứng (after_data.notes.repair, chuỗi băm)
    ctx.evidence.note('repair', { state: out.state, reason: out.reason, planId: out.plan?.planId, recipeId: out.plan?.recipeId, risk: out.plan?.risk, before: out.plan?.before, applicable: out.applicable, instance: out.instance });
    return out;
  },
});

type PlanOut = { state: 'PLAN_CREATED' | 'NO_RECIPE' | 'NOTHING_TO_FIX' | 'BLOCKED'; reason?: string; plan?: RepairPlan & { risk: 'F1' | 'F2' | 'F3' }; mutates: string[]; recheck: string; applicable: boolean; instance: string };
async function planFor(ctx: { tenant: { id: string }; can: (permission: never) => boolean }, { check, recipeId }: { check: string; recipeId?: string | undefined }): Promise<PlanOut> {
  const match = listRepairRecipes().filter((r) => r.matchChecks.includes(check) && (!recipeId || r.id === recipeId));
  const base = { recheck: check, instance: INSTANCE };
  if (match.length !== 1) {
    const reason = match.length ? `nhiều recipe khớp ${check} — chỉ rõ recipeId` : `chưa có recipe cho ${check}${recipeId ? ` (${recipeId})` : ''} — chỉ chẩn đoán (F0), làm theo remedy`;
    return { state: 'NO_RECIPE' as const, reason, mutates: [], applicable: false, ...base };
  }
  const recipe = match[0]!;
  const finding = (await runDiagnostics({ tenantId: ctx.tenant.id }, { layer: recipe.layer, codes: [check] })).checks[0];
  if (!finding) return { state: 'NO_RECIPE' as const, reason: `phép kiểm ${check} không có ở lớp ${recipe.layer}`, mutates: [], applicable: false, ...base };
  const p = planRepair({ finding, tenantId: ctx.tenant.id, recipeId: recipe.id });
  if (p.state !== 'PLAN_CREATED') return { state: p.state, reason: p.reason, mutates: [...recipe.mutates], applicable: false, ...base };
  // F2 / F3: lập được kế hoạch để chủ thấy sẽ đổi gì; áp sẽ bị chặn (ADR-0015 D2)
  return { state: 'PLAN_CREATED' as const, plan: p.plan as RepairPlan & { risk: 'F1' | 'F2' | 'F3' }, mutates: [...recipe.mutates], applicable: recipe.risk === 'F1' && ctx.can(recipe.permission as never), ...base };
}

/**
 * Action `core.repair.apply` (POST /api/v1/system/repair/apply): apply a repair plan of the caller's tenant under an advisory lock and re-check; returns VERIFIED, FAILED, STALE or BLOCKED.
 * @bizcity-role TRS
 */
export const repairApplyAction = defineAction({
  id: 'core.repair.apply', title: 'Sửa an toàn: áp kế hoạch', permission: PERMISSION, effect: 'write', idempotency: 'natural', sideEffects: ['analysis'],
  input: z.object({ plan: Plan }),
  output: z.object({
    state: z.enum(['VERIFIED', 'FAILED', 'STALE', 'BLOCKED']), planId: z.string(), recipeId: z.string(), reason: z.string().optional(),
    before: Sample, after: z.object({ status: z.string().optional(), count: z.number(), sample: z.array(z.string()) }).optional(), applied: z.boolean(), instance: z.string(),
  }),
  expose: { http: { method: 'POST', path: '/api/v1/system/repair/apply' }, mcp: true, ai: 'propose' },
  evidence: { objectType: 'repair', objectId: (i) => i.plan.planId },
  async handler(ctx, { plan }) {
    if (plan.tenantId !== ctx.tenant.id) throw Errors.forbidden('Kế hoạch sửa lập cho đơn vị khác — lập kế hoạch mới trong đơn vị của bạn');
    const tryLock = async (key: string) => Boolean((await sql<{ ok: boolean }>`SELECT pg_try_advisory_xact_lock(hashtext('bizcity.repair'), hashtext(${key})) AS ok`.execute(ctx.data.tx)).rows[0]?.ok);
    // [2026-12-26 03:16 PM Johnny Chu - Chu Hoàng Anh] FP-03-GAP — giữa các bản app: kế hoạch đã áp nếu sổ bằng chứng của đơn vị có lần core.repair.apply thật với planId này và đã chạy recipe
    const usedBefore = async (planId: string) => Boolean(await ctx.data.tx.selectFrom('audit_logs').select('id')
      .where('tenant_id', '=', ctx.tenant.id).where('object_id', '=', planId).where('action', '=', 'core.repair.apply').where('dry_run', '=', false)
      .where(sql<string>`after_data->'notes'->'repair'->>'applied'`, '=', 'true').limit(1).executeTakeFirst());
    const r = await applyRepair(plan as RepairPlan, { can: (p) => ctx.can(p as never), tryLock, usedBefore });
    ctx.evidence.note('repair', { state: r.state, reason: r.reason, recipeId: r.recipeId, before: r.before, after: r.after, applied: r.applied, instance: INSTANCE });
    return { ...r, after: r.after ? { ...r.after, status: r.after.status ?? undefined } : undefined, instance: INSTANCE };
  },
});

/**
 * Action SelfFix của Runner — @bizcity/server gắn mặc định (tắt bằng `repairActions: false`).
 * @bizcity-role TRS
 */
export const REPAIR_ACTIONS: readonly AnyActionDef[] = [repairListAction, repairPlanAction, repairApplyAction];
