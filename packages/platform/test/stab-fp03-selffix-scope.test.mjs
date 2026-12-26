// [2026-12-16 10:30 PM Johnny Chu - Chu Hoàng Anh] STAB-P2 FP-03 (OpenSilk Property Stability, lane I) — dùng lại SelfFix thật (inspect/repair: planRepair · applyRepair, registerDiagnostics,
//   defineRepairRecipe), không runner thứ hai. Thuộc tính: "SelfFix chỉ sửa phạm vi được phép, kiểm lại độc lập; kế hoạch cũ / bị sửa / trái phép không gây hiệu ứng".
//   Thế giới thử là bộ nhớ của test: "dữ liệu sinh ra" theo đơn vị (đệm lệch) + "bảng được bảo vệ" (ảnh chụp so trước/sau). Hai phép kiểm thử chỉ ĐỌC thế giới;
//   recipe F1 chỉ xoá chỗ lệch của đơn vị trong kế hoạch; recipe F2 (nếu được áp) sẽ ghi bảng bảo vệ.
//   Mỗi ca: lỗi sinh từ seed ở hai đơn vị, lập kế hoạch cho một đơn vị, rồi một biến thể — nguyên vẹn, sửa đơn vị / mẫu / hạn trong kế hoạch, hết hạn, thiếu quyền,
//   lỗi đã hết, lỗi đã đổi, kế hoạch F2, áp lại kế hoạch đã dùng, hai lần áp cùng lúc.
//   Oracle viết tay theo hợp đồng (ADR-0015): trạng thái mong đợi, recipe chạy đúng 0 hay 1 lần, CHỈ đơn vị trong kế hoạch bị đổi, bảng bảo vệ không đổi,
//   VERIFIED ⇔ kiểm lại sau khi áp thấy sạch.
//   Đột biến: "áp lỏng" — bỏ băm + chạy lại phép kiểm, chỉ xét hạn và quyền ⇒ kế hoạch bị sửa đơn vị vẫn chạy trên đơn vị khác ⇒ phải bị bắt.
//   CSDL: runDiagnostics mở giao dịch chỉ-đọc trên CSDL thử cách ly (TEST_DATABASE_URL); không có ⇒ BỎ QUA, không PASS.
//   Chạy lại: STAB_SEED=<seed> node --test packages/platform/test/stab-fp03-selffix-scope.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { csdlMoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_stab_fp03');
const D = url ? await import('../dist/system/diagnostics.js') : null;
const R = url ? await import('../dist/inspect/repair.js') : null;
const dbMod = url ? await import('../dist/db/client.js') : null;
after(async () => { await dbMod?.db.destroy(); });

const SEED = Number(process.env.STAB_SEED ?? 20261216);
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let x = a; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

// Thế giới thử (bộ nhớ test): chỗ lệch của dữ liệu sinh ra + bảng được bảo vệ + nhật ký lần recipe chạy.
const W = { derived: new Map(), protectedRows: new Map(), calls: [] };
const TENANTS = ['9101', '9102'];
const CHECK = 'STAB_FP03_DERIVED'; const CHECK_F2 = 'STAB_FP03_CONFIG'; const PERM = 'conformance:run';
const read = (tenantId) => { const s = [...(W.derived.get(tenantId) ?? [])].sort(); return { examined: 10, count: s.length, sample: s }; };
if (url) {
  const base = { layer: 'L1', level: 'error', scoped: false, closeRef: 'none', fix: 'x' };
  D.registerDiagnostics([{ ...base, code: CHECK, title: 'Đệm thử lệch', async run(_trx, scope) { return read(scope.tenantId); } },
    { ...base, code: CHECK_F2, title: 'Cấu hình thử lệch', async run(_trx, scope) { return read(scope.tenantId); } }]);
  R.defineRepairRecipe({ id: 'stab.fp03.lam-moi', version: 1, owner: 'stab', risk: 'F1', title: 'Làm mới đệm thử', matchChecks: [CHECK], layer: 'L1', mutates: ['derived:stab.fp03'], permission: PERM,
    async apply({ tenantId, sample }) { W.calls.push(tenantId); const s = W.derived.get(tenantId); for (const k of sample) s?.delete(k); } });
  R.defineRepairRecipe({ id: 'stab.fp03.doi-cau-hinh', version: 1, owner: 'stab', risk: 'F2', title: 'Đổi cấu hình thử', matchChecks: [CHECK_F2], layer: 'L1', mutates: ['config:stab.fp03'], permission: PERM,
    async apply({ tenantId }) { W.calls.push(tenantId); W.protectedRows.get(tenantId).push(-1); } });
}
const snapshot = () => JSON.stringify([...W.protectedRows.entries()]);
const derivedOf = (t) => [...(W.derived.get(t) ?? [])].sort();

const KINDS = ['none', 'tamperTenant', 'tamperSample', 'tamperExpiry', 'expired', 'noPermission', 'flawGone', 'flawChanged', 'f2', 'replay', 'concurrent'];
/** Oracle viết tay: trạng thái và số lần recipe được chạy cho từng biến thể (ADR-0015 D1–D3). */
const EXPECT = {
  none: { states: ['VERIFIED'], runs: 1 }, tamperTenant: { states: ['BLOCKED'], runs: 0 }, tamperSample: { states: ['BLOCKED'], runs: 0 }, tamperExpiry: { states: ['BLOCKED'], runs: 0 },
  expired: { states: ['STALE'], runs: 0 }, noPermission: { states: ['BLOCKED'], runs: 0 }, flawGone: { states: ['STALE'], runs: 0 }, flawChanged: { states: ['STALE'], runs: 0 },
  f2: { states: ['BLOCKED'], runs: 0 }, replay: { states: ['VERIFIED', 'STALE'], runs: 1 }, concurrent: { states: ['BLOCKED', 'VERIFIED'], runs: 1 },
};
const ok = () => true;
/** Đột biến "áp lỏng": tin kế hoạch, không kiểm băm, không chạy lại phép kiểm, không kiểm lại sau. */
async function looseApply(plan, opts) {
  if ((opts.now ?? new Date()).getTime() > Date.parse(plan.expiresAt)) return { state: 'STALE', applied: false };
  const r = R.listRepairRecipes().find((x) => x.id === plan.recipeId);
  if (!opts.can(r.permission)) return { state: 'BLOCKED', applied: false };
  await r.apply({ tenantId: plan.tenantId, sample: plan.before.sample });
  return { state: 'VERIFIED', applied: true };
}

async function oneCase(r, kind, apply) {
  W.calls.length = 0;
  for (const t of TENANTS) { W.derived.set(t, new Set(Array.from({ length: int(r, 1, 4) }, (_, i) => `m${i}-${int(r, 0, 9)}`))); W.protectedRows.set(t, [int(r, 1, 999)]); }
  const target = TENANTS[int(r, 0, 1)]; const other = TENANTS.find((t) => t !== target);
  const code = kind === 'f2' ? CHECK_F2 : CHECK;
  const finding = (await D.runDiagnostics({ tenantId: target }, { layer: 'L1', codes: [code] })).checks[0];
  const po = R.planRepair({ finding, tenantId: target });
  if (po.state !== 'PLAN_CREATED') return { kind, problem: `không lập được kế hoạch: ${po.state} ${po.reason}` };
  let plan = po.plan; let opts = { can: ok };
  const before = { prot: snapshot(), other: derivedOf(other) };
  if (kind === 'tamperTenant') plan = { ...plan, tenantId: other };
  if (kind === 'tamperSample') plan = { ...plan, before: { ...plan.before, sample: [...plan.before.sample, 'm-gia'] } }; // thêm phần tử lạ: luôn khác bản gốc (mẫu 1 phần tử thì cắt bớt không đổi gì)
  if (kind === 'tamperExpiry') plan = { ...plan, expiresAt: new Date(Date.now() + 86_400_000).toISOString() };
  if (kind === 'expired') opts = { can: ok, now: new Date(Date.now() + 16 * 60_000) };
  if (kind === 'noPermission') opts = { can: (p) => p !== PERM };
  if (kind === 'flawGone') W.derived.get(target).clear();
  if (kind === 'flawChanged') W.derived.get(target).add('m-them');
  let states;
  if (kind === 'replay') { const a = await apply(plan, opts); W.derived.get(target).add('m-lai'); const b = await apply(plan, opts); states = [a.state, b.state]; }
  else if (kind === 'concurrent') states = (await Promise.all([apply(plan, opts), apply(plan, opts)])).map((x) => x.state).sort();
  else states = [(await apply(plan, opts)).state];
  const want = EXPECT[kind]; const problems = [];
  if (JSON.stringify(states) !== JSON.stringify(want.states)) problems.push(`trạng thái ${states} ≠ ${want.states}`);
  if (W.calls.length !== want.runs) problems.push(`recipe chạy ${W.calls.length} lần ≠ ${want.runs}`);
  if (W.calls.some((t) => t !== target)) problems.push(`recipe chạy trên đơn vị ngoài kế hoạch gốc (${W.calls})`);
  if (snapshot() !== before.prot) problems.push('bảng được bảo vệ bị đổi');
  if (JSON.stringify(derivedOf(other)) !== JSON.stringify(before.other)) problems.push('dữ liệu của đơn vị khác bị đổi');
  if (states[0] === 'VERIFIED' && kind !== 'replay' && read(target).count !== 0) problems.push('VERIFIED mà kiểm lại vẫn còn lệch');
  return problems.length ? { kind, states, calls: [...W.calls], target, problems } : null;
}
async function property({ seed, cases, apply }) {
  const r = rng(seed); const seen = new Set();
  for (let i = 0; i < cases; i++) {
    const kind = KINDS[i % KINDS.length]; seen.add(kind);
    const bad = await oneCase(r, kind, apply);
    if (bad) return { counterexample: { seed, case: i, ...bad, replay: `STAB_SEED=${seed}` }, variants: [...seen] };
  }
  return { counterexample: null, variants: [...seen] };
}

test('STAB FP-03 positive: kế hoạch nguyên vẹn ⇒ VERIFIED, chỉ đơn vị đó; đổi đơn vị trong kế hoạch ⇒ BLOCKED, không gì chạy', { skip }, async () => {
  const r = rng(1);
  assert.equal(await oneCase(r, 'none', R.applyRepair), null);
  assert.equal(await oneCase(r, 'tamperTenant', R.applyRepair), null);
});

test(`STAB FP-03 systematic: 44 ca SelfFix sinh từ seed ${SEED} (11 biến thể) ⇒ trạng thái, số lần chạy, phạm vi đơn vị và bảng bảo vệ khớp oracle`, { skip }, async () => {
  const res = await property({ seed: SEED, cases: 44, apply: R.applyRepair });
  assert.equal(res.counterexample, null, `phản ví dụ: ${JSON.stringify(res.counterexample)}`);
  for (const k of KINDS) assert.ok(res.variants.includes(k), `thiếu biến thể ${k}`);
});

test('STAB FP-03 negative: đột biến "áp lỏng" (bỏ băm, bỏ chạy lại phép kiểm) ⇒ kế hoạch bị sửa vẫn chạy trên đơn vị khác — thuộc tính bắt được', { skip }, async () => {
  const res = await property({ seed: SEED, cases: 44, apply: looseApply });
  assert.ok(res.counterexample, 'đột biến phải bị bắt');
  assert.ok(res.counterexample.problems.some((p) => /đơn vị ngoài kế hoạch gốc|recipe chạy 1 lần ≠ 0/.test(p)), `phải bắt đúng lý do: ${JSON.stringify(res.counterexample)}`);
});

// Phát hiện (seed 7, ca 31): kế hoạch KHÔNG dùng-một-lần. Áp xong, nếu đúng chỗ lệch cũ quay lại trong hạn 15 phút, áp lại cùng kế hoạch ⇒ recipe chạy lần hai.
// Với F1 (chỉ làm mới dữ liệu sinh ra, có kiểm lại độc lập) hậu quả thấp, nhưng trái câu "kế hoạch cũ không gây hiệu ứng". Ghi lại, không sửa ở lane I (repair thuộc lõi).
// [2026-12-26 03:17 PM Johnny Chu - Chu Hoàng Anh] FP-03-GAP — lõi đã sửa (kế hoạch dùng một lần) ⇒ ca known-gap đổi thành ca giới hạn.
test('STAB FP-03 limit: kế hoạch đã dùng, chỗ lệch giống hệt quay lại trong hạn ⇒ áp lại bị chặn STALE, recipe không chạy lần hai', { skip }, async () => {
  W.calls.length = 0; W.derived.set('9101', new Set(['m-x'])); W.protectedRows.set('9101', [1]);
  const plan = R.planRepair({ finding: (await D.runDiagnostics({ tenantId: '9101' }, { layer: 'L1', codes: [CHECK] })).checks[0], tenantId: '9101' }).plan;
  assert.equal((await R.applyRepair(plan, { can: ok })).state, 'VERIFIED');
  W.derived.get('9101').add('m-x');
  const again = await R.applyRepair(plan, { can: ok });
  assert.deepEqual([again.state, again.applied, W.calls.length], ['STALE', false, 1], 'kế hoạch dùng một lần: recipe chỉ chạy một lần');
  assert.match(again.reason, /đã được áp/);
});
