// [2026-12-03 10:35 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 2 (Trust Engine — vòng SelfCheck → kế hoạch → sửa F1 → kiểm lại độc lập) trên Postgres thật:
//   CSDL bị đổi NGOÀI setModuleEnabled ⇒ MODULES_CACHE_FRESH báo đúng phân hệ ⇒ kế hoạch cố định (băm, hạn) ⇒ áp một lần ⇒ kiểm lại VERIFIED;
//   kế hoạch bị sửa / hết hạn / thiếu quyền / lỗi đã hết / áp chồng ⇒ không áp; F2 chỉ lập kế hoạch; F4 không khai được (TE-AT-15…19).
//   Kèm L-139 (kiểm không chạy được ≠ có chỗ sai: UNKNOWN / BLOCKED, notRun) và TE0-1 (ghi đè phép kiểm không lý do ⇒ DIAGNOSTIC_OVERRIDES).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlMoi, themDonVi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_inspect_repair');
const D = await import('../dist/system/diagnostics.js');
const R = await import('../dist/inspect/repair.js');
await import('../dist/inspect/repair-recipes.js');
const M = await import('../dist/core/module-registry.js');
const { db } = await import('../dist/db/client.js');

let t, c;
before(async () => { if (!url) return; t = await themDonVi(url, 'sua-1'); c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { await c?.end(); await db.destroy(); });
const kiem = async () => (await D.runDiagnostics({ tenantId: t }, { layer: 'L1', codes: ['MODULES_CACHE_FRESH'] })).checks[0];
const tatNgoai = (key) => c.query("INSERT INTO tenant_modules (tenant_id, module_key, enabled, changed_by, reason) VALUES ($1, $2, false, 'sql-tay', 'giả lập đổi ngoài setModuleEnabled')", [t, key]);
const co = () => true;

// [2026-12-26 09:57 PM Johnny Chu - Chu Hoàng Anh] LANES 964 — pnpm test:cache-off: ca dựa vào chính lớp đệm tự bỏ qua có lý do (như cache-dong-bo).
const coDem = process.env.CACHE === 'off' ? 'CACHE=off: phép kiểm MODULES_CACHE_FRESH so đệm với CSDL ⇒ NOT_APPLICABLE khi tắt đệm' : skip;
test('vòng F1 trọn: đổi CSDL ngoài đường chính ⇒ phát hiện đúng ⇒ kế hoạch ⇒ áp ⇒ kiểm lại độc lập VERIFIED; đệm đọc lại đúng CSDL', { skip: coDem }, async () => {
  M.forgetTenantModules(t);
  assert.deepEqual([...(await M.disabledModules(t))], [], 'đệm ấm: chưa phân hệ nào tắt');
  assert.equal((await kiem()).status, 'PASS', 'đệm khớp CSDL');
  await tatNgoai('kho-hang');
  const f = await kiem();
  assert.deepEqual([f.ran, f.status, f.count, f.sample], [true, 'FAIL', 1, ['kho-hang']], 'phát hiện đúng phân hệ lệch');
  const p = R.planRepair({ finding: f, tenantId: t });
  assert.equal(p.state, 'PLAN_CREATED');
  assert.deepEqual([p.plan.recipeId, p.plan.risk, p.plan.checkCode, p.plan.before.sample], ['core.modules.refresh-disabled-cache', 'F1', 'MODULES_CACHE_FRESH', ['kho-hang']]);
  assert.match(p.plan.hash, /^[0-9a-f]{64}$/);
  assert.deepEqual([...(M.peekDisabledModules(t) ?? [])], [], 'lập kế hoạch không đổi gì');

  const r = await R.applyRepair(p.plan, { can: co });
  assert.deepEqual([r.state, r.applied, r.after.status], ['VERIFIED', true, 'NOT_APPLICABLE'], 'kiểm lại độc lập sau khi áp');
  assert.deepEqual([...(await M.disabledModules(t))], ['kho-hang'], 'lần đọc sau nạp đúng CSDL');
  assert.equal((await kiem()).status, 'PASS');

  const lai = await R.applyRepair(p.plan, { can: co });
  assert.deepEqual([lai.state, lai.applied], ['STALE', false], 'áp lại kế hoạch cũ khi lỗi đã hết ⇒ không áp gì');
});

test('chặn trước khi áp: kế hoạch bị sửa · hết hạn · thiếu quyền · lỗi đã đổi · áp chồng cùng lúc (TE-AT-16, TE-AT-17)', { skip: coDem }, async () => {
  M.forgetTenantModules(t); await M.disabledModules(t);
  await tatNgoai('ban-hang');
  const p = R.planRepair({ finding: await kiem(), tenantId: t }).plan;
  assert.equal((await R.applyRepair({ ...p, tenantId: '999' }, { can: co })).state, 'BLOCKED', 'đổi đơn vị trong kế hoạch ⇒ băm không khớp');
  assert.equal((await R.applyRepair(p, { can: co, now: new Date(Date.now() + 16 * 60_000) })).state, 'STALE', 'hết hạn 15 phút');
  const q = await R.applyRepair(p, { can: (perm) => perm !== 'conformance:run' });
  assert.deepEqual([q.state, q.reason], ['BLOCKED', 'thiếu quyền conformance:run']);
  assert.ok((M.peekDisabledModules(t) ?? new Set()).has('ban-hang') === false, 'các lần bị chặn không đụng đệm');

  await tatNgoai('nhan-su');
  assert.equal((await R.applyRepair(p, { can: co })).state, 'STALE', 'lỗi đã đổi so với lúc lập kế hoạch (thêm phân hệ lệch) ⇒ lập lại');

  const p2 = R.planRepair({ finding: await kiem(), tenantId: t }).plan;
  const [a, b] = await Promise.all([R.applyRepair(p2, { can: co }), R.applyRepair(p2, { can: co })]);
  assert.deepEqual([a.state, b.state].sort(), ['BLOCKED', 'VERIFIED'], 'hai lần áp cùng lúc ⇒ một lần chạy, lần kia bị chặn');
});

test('mức rủi ro: F4 / F0 không khai được; F1 đổi dữ liệu không phải sinh ra ⇒ từ chối; F2 chỉ lập kế hoạch, áp bị chặn; kiểm chưa chạy được ⇒ không lập kế hoạch', async () => {
  const base = { version: 1, owner: 'thu', title: 't', layer: 'L1', permission: 'conformance:run', async apply() {} };
  assert.throws(() => R.defineRepairRecipe({ ...base, id: 'thu.so-cai.sua', risk: 'F4', matchChecks: ['X'], mutates: ['ledger:entries'] }), /F4 không phải recipe tự động/);
  assert.throws(() => R.defineRepairRecipe({ ...base, id: 'thu.ton.sua', risk: 'F1', matchChecks: ['X'], mutates: ['table:stock'] }), /F1 chỉ được đổi dữ liệu sinh ra/);
  assert.throws(() => R.defineRepairRecipe({ ...base, id: 'Sai', risk: 'F1', matchChecks: ['X'], mutates: ['cache:x'] }), /phải dạng/);
  R.defineRepairRecipe({ ...base, id: 'thu.cau-hinh.doi', risk: 'F2', matchChecks: ['THU_F2'], mutates: ['config:x'] });
  const p = R.planRepair({ finding: { code: 'THU_F2', ran: true, status: 'FAIL', level: 'error', count: 1, sample: ['a'], examined: 1, title: '', fix: '' }, tenantId: '1' });
  assert.equal(p.state, 'PLAN_CREATED');
  const r = await R.applyRepair(p.plan, { can: () => true });
  assert.deepEqual([r.state, r.applied], ['BLOCKED', false]); assert.match(r.reason, /F2 cần duyệt riêng/);
  assert.equal(R.planRepair({ finding: { code: 'MODULES_CACHE_FRESH', ran: false, status: 'UNKNOWN', level: 'error', count: 1, sample: [], examined: 0, title: '', fix: '' }, tenantId: '1' }).state, 'BLOCKED');
  assert.equal(R.planRepair({ finding: { code: 'KHONG_RECIPE', ran: true, status: 'FAIL', level: 'error', count: 1, sample: ['a'], examined: 1, title: '', fix: '' }, tenantId: '1' }).state, 'NO_RECIPE', 'không recipe ⇒ chỉ chẩn đoán (F0)');
});

test('L-139: phép kiểm không chạy được ⇒ ran false + UNKNOWN / BLOCKED, notRun đếm riêng (vẫn error để cổng chặn); TE0-1: ghi đè không lý do ⇒ DIAGNOSTIC_OVERRIDES', { skip }, async () => {
  const cheo = { code: 'THU_HONG', layer: 'L1', level: 'error', scoped: false, closeRef: 'none', title: 'Thử hỏng', fix: 'x', async run() { throw Object.assign(new Error('mất kết nối'), { code: '57P01' }); } };
  const quyen = { code: 'THU_QUYEN', layer: 'L1', level: 'error', scoped: false, closeRef: 'none', title: 'Thử quyền', fix: 'x', async run() { throw Object.assign(new Error('permission denied'), { code: '42501' }); } };
  D.registerDiagnostics([cheo, quyen]);
  const rep = await D.runDiagnostics({ tenantId: t }, { layer: 'L1', codes: ['THU_HONG', 'THU_QUYEN'] });
  assert.deepEqual(rep.checks.map((x) => [x.code, x.ran, x.status, x.level]), [['THU_HONG', false, 'UNKNOWN', 'error'], ['THU_QUYEN', false, 'BLOCKED', 'error']]);
  assert.equal(rep.notRun, 2); assert.match(rep.checks[0].reason, /mã 57P01/); assert.ok(!/mất kết nối/.test(rep.checks[0].reason), 'lý do không chép thông báo gốc');

  const truoc = D.diagnosticOverrides().length;
  D.registerDiagnostics([{ ...cheo }]);
  assert.equal(D.diagnosticOverrides().length, truoc, 'nạp lại phép kiểm giống hệt ⇒ không tính ghi đè');
  D.registerDiagnostics([{ ...cheo, title: 'Phép kiểm khác cùng mã', async run() { return { examined: 1, count: 0, sample: [] }; } }]);
  D.registerDiagnostics([{ ...quyen, title: 'Thay có lý do', replaces: 'app dùng bản kiểm riêng cho đơn vị kế toán', async run() { return { examined: 1, count: 0, sample: [] }; } }]);
  const ov = (await D.runDiagnostics({ tenantId: t }, { layer: 'L1', codes: ['DIAGNOSTIC_OVERRIDES'] })).checks[0];
  assert.deepEqual([ov.status, ov.count, ov.sample], ['WARN', 1, ['THU_HONG']], 'chỉ ghi đè KHÔNG lý do bị báo');
});
