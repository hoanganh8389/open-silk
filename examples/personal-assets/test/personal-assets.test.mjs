// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 07:38 PM Johnny Chu - Chu Hoàng Anh] DX-P0 — acceptance tests of the first-app slice (spec ids DX-AT-01…05, 19 are PROPOSED ids, not canon).
//   Mockup without a database; approval gate; running app over real HTTP on real PostgreSQL under a non-superuser role (RLS applies).
//   TEST_DATABASE_URL=postgres://octest:octest@127.0.0.1:55499/postgres node --test examples/personal-assets/test/
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { core, fromCore } from '../core.mjs'; // TPL-5: the core is located by core.mjs
const { csdlMoi, skip } = await import(core('platform/test/_csdl.mjs'));

const here = path.dirname(fileURLToPath(import.meta.url));
const RUN = path.join(here, '..', 'run.mjs');
const FX = JSON.parse(readFileSync(path.join(here, '..', 'fixtures.json'), 'utf8'));
// Database FIRST: node:test starts the tests declared below while a top-level await is still pending, and the core reads env once at load
process.env.DB_SET_ROLE = 'oc_app'; // BEFORE the core loads (env is read at load): non-superuser ⇒ RLS applies (a superuser would bypass it)
const url = await csdlMoi('oc_t_personal_assets');
const run = (args, env = {}) => {
  const e = { ...process.env, PA_NO_ENV_FILE: '1', ...env }; // a developer's local .env must not change the test for (const [k, v] of Object.entries(env)) if (v === undefined) delete e[k];
  return spawnSync(process.execPath, [RUN, ...args], { env: e, encoding: 'utf8', timeout: 60000 });
};

// ── mockup: no database (DX-AT-01) ──
test('DX-AT-01 mockup: built from the declarations with NO database; writes stay in memory; validation is the entity\'s own', async () => {
  const st = run(['status', '--json'], { DATABASE_URL: undefined, TEST_DATABASE_URL: undefined });
  assert.equal(st.status, 0, st.stderr);
  const s = JSON.parse(st.stdout);
  assert.match(s.hash, /^[0-9a-f]{64}$/);

  // in-process: the mockup adapter answers from memory (the subprocess above is the proof that no database is needed)
  const { Asset } = await import('../module.mjs');
  const { createPreviewCall } = await import('../preview.mjs');
  const a = await createPreviewCall({ entity: Asset, fixtures: FX.assets });
  const b = await createPreviewCall({ entity: Asset, fixtures: FX.assets });
  const all = (c) => c('personal.asset.list', { 'f.archived_at.null': 'true', count: 'exact', sums: '1', limit: '1' });
  assert.deepEqual((await all(a)).meta.sums, { purchase_price: Number(FX.expected.totalPurchasePrice) }, 'fixture total');
  await a('personal.asset.create', { name: 'Ấm siêu tốc', category: 'other', purchased_on: '2026-12-01', purchase_price: '450000' });
  assert.equal((await all(a)).meta.total, FX.expected.count + 1);
  assert.equal((await all(b)).meta.total, FX.expected.count, 'another mockup session does not see it: nothing was stored');
  const err = await a('personal.asset.create', { name: 'x', category: 'other', purchased_on: '2026-12-01', purchase_price: '1.5' }).catch((e) => e);
  assert.equal(err.code, 'VALIDATION_ERROR');
  assert.deepEqual(err.details.issues.map((i) => i.path[0]), ['purchase_price'], 'whole VND only — same rule as the real action');
  assert.equal((await a('personal.asset.list', { q: 'xe' })).data.map((r) => r.name).join(), 'Xe máy', 'search');
  const s1 = (await a('core.meta.screens', { key: 'personal.asset' })).screens[0];
  assert.deepEqual(s1.actions.map((x) => x.verb), ['create', 'update', 'archive'], 'mockup screens = real core metadata');
});

// ── approval gate (DX-AT-02, DX-AT-19 part) ──
test('DX-AT-02 approval: the tool never approves on its own; dev refuses a changed mockup and a non-dev database', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pa-approval-'));
  const book = path.join(dir, 'approval.json');
  const noBy = run(['approve'], { PA_APPROVALS: book, DATABASE_URL: undefined });
  assert.equal(noBy.status, 2); assert.match(noBy.stderr, /needs --by/);

  const noApproval = run(['dev'], { PA_APPROVALS: book, DATABASE_URL: 'postgres://x:y@127.0.0.1:1/pa_dev' });
  assert.equal(noApproval.status, 3, noApproval.stderr); assert.match(noApproval.stderr, /not been approved/);

  const stale = { approvals: [{ revision: 0, specHash: '0'.repeat(64), approvedBy: 'test', approvedAt: '2026-01-01T00:00:00Z', spec: { scope: { revision: 0 }, screens: [], menu: [] } }] };
  writeFileSync(book, JSON.stringify(stale));
  const changed = run(['dev'], { PA_APPROVALS: book, DATABASE_URL: 'postgres://x:y@127.0.0.1:1/pa_dev' });
  assert.equal(changed.status, 3); assert.match(changed.stderr, /changed after the last approval/); assert.match(changed.stderr, /\+ personal\.asset\.name/, 'shows what changed');

  // [2026-12-03 10:32 PM Johnny Chu - Chu Hoàng Anh] DX-P1B — L-146: a real approval of the current mockup, then: a core-only presentation change keeps it, an app change breaks it
  writeFileSync(book, JSON.stringify({ approvals: [] }));
  assert.equal(run(['approve', '--by', 'test reviewer'], { PA_APPROVALS: book, DATABASE_URL: undefined }).status, 0);
  const real = JSON.parse(readFileSync(book, 'utf8'));
  assert.equal(JSON.parse(run(['status', '--json'], { PA_APPROVALS: book, DATABASE_URL: undefined }).stdout).approved, true);
  const variant = (mutate) => { const b = structuredClone(real); mutate(b.approvals[0].spec.screens[0]); writeFileSync(book, JSON.stringify(b)); return JSON.parse(run(['status', '--json'], { PA_APPROVALS: book, DATABASE_URL: undefined }).stdout).approved; };
  assert.equal(variant((s) => { s.export.formats = ['csv']; }), true, 'core adding / removing an export format does not invalidate the approval');
  assert.equal(variant((s) => { s.form.fields[0].label = 'Tên khác'; }), false, 'a field label the person approved changed ⇒ not approved');
  assert.equal(variant((s) => { s.list.filters.pop(); }), false, 'a filter removed ⇒ not approved');
  writeFileSync(book, JSON.stringify(real));
  const prodLike = run(['dev'], { PA_APPROVALS: book, DATABASE_URL: 'postgres://x:y@127.0.0.1:1/company' });
  assert.equal(prodLike.status, 2); assert.match(prodLike.stderr, /does not look like a development database/);
  const prodEnv = run(['dev'], { PA_APPROVALS: book, NODE_ENV: 'production', DATABASE_URL: 'postgres://x:y@127.0.0.1:1/pa_dev' });
  assert.equal(prodEnv.status, 2); assert.match(prodEnv.stderr, /production/);
});

// ── running app on PostgreSQL (DX-AT-03, 04, 05) ──
let A, built, H;
before(async () => {
  if (!url) return;
  A = await import('../app.mjs');
  built = await A.buildPersonalAssetsApp({ seed: true, extraWorkspaces: ['other'] });
  H = (key) => (method, u, body, extra = {}) => built.app.inject({ method, url: u, headers: { 'x-api-key': key, ...(method !== 'GET' ? { 'idempotency-key': `k-${Math.random()}` } : {}), ...extra }, ...(body ? { payload: body } : {}) });
});
after(async () => { if (built) { await built.app.close(); await built.db.destroy(); } });

test('DX-AT-03 running app: readiness tells the truth (DB, schema, RLS) and the screens come from the approved declarations', { skip }, async () => {
  const r = await built.app.inject({ method: 'GET', url: '/api/v1/system/health/ready' });
  assert.equal(r.statusCode, 200, r.body);
  assert.deepEqual(r.json().checks, { database: 'pass', schema: 'pass', rls: 'pass' });
  const owner = H(built.key);
  const m = (await owner('GET', '/api/v1/meta/screens?key=personal.asset')).json();
  assert.deepEqual(m.data.screens[0].form.fields.map((f) => f.name), ['name', 'category', 'purchased_on', 'purchase_price', 'status', 'warranty_until', 'note'], 'revision 2 fields (approved 2026-12-03)');
  assert.equal(built.seeded, FX.expected.count);
});

// [2026-12-05 08:50 PM Johnny Chu - Chu Hoàng Anh] DT-UI-2 — core.trust.summary trên app thật: có quyền thì đọc được; mỗi phép kiểm mang mã bằng chứng của MỘT lượt đã lưu và đọc lại được bằng runId; không khoá API ⇒ 401; workspace khác không đọc được lượt của workspace này.
test('DT-UI-2 running app: core.trust.summary returns the core checks with the receipt of one stored run; the run can be read back; another workspace cannot read it; no key is refused', { skip }, async () => {
  const owner = H(built.key);
  assert.equal((await built.app.inject({ method: 'GET', url: '/api/v1/trust/summary' })).statusCode, 401, 'không khoá API');
  const r = (await owner('GET', '/api/v1/trust/summary'));
  assert.equal(r.statusCode, 200, r.body);
  const d = r.json().data;
  assert.ok(d.run && d.checks.length > 0);
  const ids = d.checks.map((c) => c.id);
  assert.ok(ids.includes('diag.MIGRATIONS_PENDING') && ids.includes('module.insurance'), ids.join(', '));
  for (const c of d.checks) { assert.equal(c.evidenceRef, `trust-run:${d.run.id}`); assert.ok(['technical', 'business'].includes(c.layer)); } // DT-UI-4: có thêm phép kiểm nghiệp vụ của app
  const insurance = d.checks.find((c) => c.id === 'module.insurance');
  assert.ok(['pass', 'unknown'].includes(insurance.outcome), 'module khoẻ hoặc không khai health — không bao giờ "pass" giả');
  const back = (await owner('GET', `/api/v1/trust/summary?runId=${d.run.id}`)).json().data;
  assert.deepEqual(back.checks, d.checks);
  // workspace khác: lượt của workspace này không đọc được bằng runId (NOT_FOUND), và có lượt riêng
  const other = H(built.issueKey(A.ownerAuth(built.others.other.tenantId, built.others.other.userId)));
  const cross = await other('GET', `/api/v1/trust/summary?runId=${d.run.id}`);
  assert.equal(cross.statusCode, 404, cross.body);
  const own = (await other('GET', '/api/v1/trust/summary')).json().data;
  assert.notEqual(own.run.id, d.run.id);
  // vai chỉ có documents:read (không conformance:read) ⇒ bị từ chối
  const viewer = H(built.issueKey({ tenantId: built.tenantId, actor: `user:${built.ownerId}`, actorName: 'Viewer', kind: 'user', role: 'viewer', permissions: new Set(['documents:read']) }));
  assert.equal((await viewer('GET', '/api/v1/trust/summary')).statusCode, 403);
});

test('DX-AT-04 data is real: create / update / archive persist in PostgreSQL; total is exact and leaves archived out; no duplicate seed or retry', { skip }, async () => {
  const owner = H(built.key);
  const sums = async () => (await owner('GET', '/api/v1/personal/assets?f.archived_at.null=true&sums=1&count=exact&limit=1')).json().data.meta;
  assert.deepEqual(await sums(), { ...(await sums()), total: FX.expected.count, sums: { purchase_price: Number(FX.expected.totalPurchasePrice) } });

  const c = await owner('POST', '/api/v1/personal/assets', { name: 'Tủ lạnh', category: 'electronics', purchased_on: '2026-11-30', purchase_price: '9990000' });
  assert.equal(c.statusCode, 200, c.body);
  const id = c.json().data.id;
  assert.equal((await sums()).sums.purchase_price, 123140000 + 9990000);
  const u = await owner('PATCH', `/api/v1/personal/assets/${id}`, { status: 'stored' });
  assert.equal(u.json().data.status, 'stored');
  await owner('POST', `/api/v1/personal/assets/${id}/archive`, {});
  assert.equal((await sums()).sums.purchase_price, 123140000, 'archived ⇒ out of the total');
  assert.equal((await owner('PATCH', `/api/v1/personal/assets/${id}`, { status: 'in-use' })).json().error.code, 'CONFLICT', 'archived ⇒ restore before editing');
  await owner('POST', `/api/v1/personal/assets/${id}/archive`, { restore: true });

  // the same Idempotency-Key twice ⇒ one row (a double click / retry does not create two assets)
  const k = { 'idempotency-key': 'dx-at-04-same-key' };
  const body = { name: 'Bàn ủi', category: 'other', purchased_on: '2026-11-01', purchase_price: '350000' };
  const r1 = await owner('POST', '/api/v1/personal/assets', body, k); const r2 = await owner('POST', '/api/v1/personal/assets', body, k);
  assert.equal(r1.json().data.id, r2.json().data.id);
  assert.equal((await owner('GET', '/api/v1/personal/assets?q=B%C3%A0n%20%E1%BB%A7i&count=exact')).json().data.meta.total, 1);

  // persisted: read back through a NEW connection (as after a restart), and a second start does not seed again
  const pg = (await fromCore('pg')).default;
  const cli = new pg.Client({ connectionString: url }); await cli.connect();
  try {
    const row = (await cli.query('SELECT name, status, purchase_price::text AS p, archived_at FROM pa_assets WHERE id = $1', [id])).rows[0];
    assert.deepEqual(row, { name: 'Tủ lạnh', status: 'stored', p: '9990000', archived_at: null });
  } finally { await cli.end(); }
  assert.equal(await A.seedIfEmpty(built.tenantId, A.ownerAuth(built.tenantId, built.ownerId)), 0, 'workspace has data ⇒ no re-seed');

  const bad = await owner('POST', '/api/v1/personal/assets', { name: 'Lẻ', category: 'other', purchased_on: '2026-11-01', purchase_price: '1.5' });
  assert.equal(bad.statusCode, 400); assert.equal(bad.json().error.code, 'VALIDATION_ERROR');
});

test('DX-AT-05 isolation and permissions are enforced by the server, not by hiding buttons', { skip }, async () => {
  const owner = H(built.key);
  const anyId = (await owner('GET', '/api/v1/personal/assets?limit=1')).json().data.data[0].id;
  const other = H(built.issueKey(A.ownerAuth(built.others.other.tenantId, built.others.other.userId)));
  const ol = (await other('GET', '/api/v1/personal/assets?count=exact&sums=1')).json().data;
  assert.equal(ol.meta.total, 0, 'another workspace sees none of these assets');
  assert.equal(ol.meta.sums.purchase_price, 0, '…and its total does not include them');
  assert.equal((await other('GET', `/api/v1/personal/assets/${anyId}`)).statusCode, 404, 'direct id from another workspace ⇒ not found (no leak)');
  assert.equal((await other('PATCH', `/api/v1/personal/assets/${anyId}`, { status: 'sold' })).statusCode, 404);
  assert.equal((await other('POST', `/api/v1/personal/assets/${anyId}/archive`, {})).statusCode, 404);

  const viewer = H(built.issueKey({ tenantId: built.tenantId, actor: `user:${built.ownerId}`, actorName: 'Viewer', kind: 'user', role: 'viewer', permissions: new Set(['documents:read']) }));
  assert.equal((await viewer('GET', '/api/v1/personal/assets?limit=1')).statusCode, 200);
  const w = await viewer('POST', '/api/v1/personal/assets', { name: 'X', category: 'other', purchased_on: '2026-11-01', purchase_price: '1' });
  assert.equal(w.statusCode, 403); assert.equal(w.json().error.code, 'FORBIDDEN');
  const vm = (await viewer('GET', '/api/v1/meta/screens?key=personal.asset')).json().data.screens[0];
  assert.deepEqual(vm.actions, [], 'viewer metadata carries no write buttons (computed by the server)');

  const anon = await built.app.inject({ method: 'GET', url: '/api/v1/personal/assets' });
  assert.equal(anon.statusCode, 401);
  const wrong = await built.app.inject({ method: 'GET', url: '/api/v1/personal/assets', headers: { 'x-api-key': 'pa_not-a-real-key' } });
  assert.equal(wrong.statusCode, 401);
});

// [2026-12-06 07:20 AM Johnny Chu - Chu Hoàng Anh] DT-UI-4 — phép kiểm nghiệp vụ của app (trust.mjs): hàm so khớp thuần (không CSDL) và phép kiểm đạt trên app thật qua core.trust.summary.
import { reconcileTotals, MAX_ROWS, TOTALS_CHECK } from '../trust.mjs';
test('DT-UI-4 reconcileTotals: khớp ⇒ pass; lệch số lượng hoặc tổng ⇒ fail nêu ĐÚNG mục lệch, không lộ số tiền; giá lạ / quá nhiều ⇒ unknown, không đoán', () => {
  const rows = ['1000000', '2500000', null, '0'];
  assert.deepEqual(reconcileTotals({ total: 4, sum: 3500000 }, rows), { outcome: 'pass' });
  assert.deepEqual(reconcileTotals({ total: 0, sum: 0 }, []), { outcome: 'pass' }, 'không có tài sản: 0 = 0');
  assert.deepEqual(reconcileTotals({ total: 4, sum: '3500000' }, rows), { outcome: 'pass' }, 'tổng dạng chuỗi số nguyên');
  const count = reconcileTotals({ total: 3, sum: 3500000 }, rows);
  assert.equal(count.outcome, 'fail'); assert.match(count.reason, /số tài sản/); assert.doesNotMatch(count.reason, /tổng giá mua/);
  const sum = reconcileTotals({ total: 4, sum: 3500001 }, rows);
  assert.equal(sum.outcome, 'fail'); assert.match(sum.reason, /tổng giá mua/); assert.doesNotMatch(sum.reason, /số tài sản/);
  const both = reconcileTotals({ total: 9, sum: 1 }, rows);
  assert.match(both.reason, /số tài sản, tổng giá mua/);
  for (const r of [count, sum, both]) assert.doesNotMatch(JSON.stringify(r), /3500000|3500001|1000000|2500000/, 'không số tiền trong chữ trả ra');
  assert.equal(reconcileTotals({ total: 1, sum: 1 }, ['1.5']).outcome, 'unknown', 'không phải số đồng nguyên ⇒ không đoán');
  assert.equal(reconcileTotals({ total: 1, sum: 1 }, ['-5']).outcome, 'unknown');
  assert.equal(reconcileTotals({ total: 1, sum: 1 }, ['1e3']).outcome, 'unknown');
  assert.equal(reconcileTotals({ total: 1, sum: 1.5 }, ['1']).outcome, 'fail', 'tổng trên màn hình không nguyên');
  assert.equal(reconcileTotals({ total: 1, sum: 1 }, Array(MAX_ROWS + 1).fill('1')).outcome, 'unknown');
  const big = ['9007199254740993', '9007199254740993']; // vượt số nguyên an toàn của JS: cộng bằng BigInt, so bằng chuỗi
  assert.equal(reconcileTotals({ total: 2, sum: '18014398509481986' }, big).outcome, 'pass');
  assert.equal(reconcileTotals({ total: 2, sum: 18014398509481984 }, big).outcome, 'fail', 'số JS đã mất độ chính xác ⇒ không coi là khớp');
});

test('DT-UI-4 running app: core.trust.summary có phép kiểm nghiệp vụ personal.totals-reconcile ĐẠT trên dữ liệu thật, lớp business, có mã bằng chứng; vẫn tách theo workspace', { skip }, async () => {
  const owner = H(built.key);
  const d = (await owner('GET', '/api/v1/trust/summary')).json().data;
  const biz = d.checks.filter((c) => c.layer === 'business');
  assert.deepEqual(biz.map((c) => c.id), [TOTALS_CHECK]);
  assert.equal(biz[0].outcome, 'pass', JSON.stringify(biz[0]));
  assert.equal(biz[0].evidenceRef, `trust-run:${d.run.id}`);
  assert.ok(!JSON.stringify({ l: biz[0].label, r: biz[0].reason, n: biz[0].nextAction }).match(/\d{4,}/), 'không số tiền trong chữ của phép kiểm (mã lượt nằm ở evidenceRef, không tính)');
  // workspace khác (không có tài sản) cũng đối chiếu được và có lượt riêng
  const other = H(built.issueKey(A.ownerAuth(built.others.other.tenantId, built.others.other.userId)));
  const od = (await other('GET', '/api/v1/trust/summary')).json().data;
  assert.equal(od.checks.find((c) => c.id === TOTALS_CHECK).outcome, 'pass', 'workspace trống: 0 khớp 0');
  assert.notEqual(od.run.id, d.run.id);
});

// [2026-12-06 12:15 AM Johnny Chu - Chu Hoàng Anh] DT-UI-5 — core.setup.receipt trên app thật: đọc approval.json + modules.lock.json thật của app, không lộ nội dung đặc tả; cần khoá API.
test('DT-UI-5 running app: core.setup.receipt reports the recorded approval and locked modules, never the approved spec; no key is refused', { skip }, async () => {
  const owner = H(built.key);
  assert.equal((await built.app.inject({ method: 'GET', url: '/api/v1/setup/receipt' })).statusCode, 401);
  const r = await owner('GET', '/api/v1/setup/receipt');
  assert.equal(r.statusCode, 200, r.body);
  const d = r.json().data;
  assert.equal(d.approval.state, 'recorded');
  assert.ok(d.approval.approvedBy && d.approval.specHash);
  assert.ok(d.modules.items.some((m) => m.key === 'insurance'), JSON.stringify(d.modules));
  assert.ok(!r.body.includes('"spec"') && !r.body.includes('"screens"'), 'không trả nội dung đặc tả');
});
