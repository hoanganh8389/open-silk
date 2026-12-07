// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — module drop-in proof (spec §5.4; DX-AT-10…13 are PROPOSED ids): discover (no code runs) → install (lock) → restart
//   → module works on its own schema under RLS → disable blocks REST + in-process / MCP path + menu, data kept → enable → restart installs nothing twice → tampered code not loaded.
//   Works on a TEMPORARY copy of modules/insurance and a temporary lock (PA_MODULES_DIR / PA_MODULES_LOCK); the committed files are not touched.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { core, fromCore } from '../core.mjs'; // TPL-5: the core is located by core.mjs
const { csdlMoi, skip } = await import(core('platform/test/_csdl.mjs'));

const here = path.dirname(fileURLToPath(import.meta.url));
const RUN = path.join(here, '..', 'run.mjs');
const tmp = mkdtempSync(path.join(tmpdir(), 'pa-mod-'));
const drop = path.join(tmp, 'modules'); mkdirSync(drop);
cpSync(path.join(here, '..', 'modules', 'insurance'), path.join(drop, 'insurance'), { recursive: true });
const lockFile = path.join(tmp, 'modules.lock.json');
// BEFORE the app / core load (env read at load): non-superuser role, temporary drop folder + lock
process.env.DB_SET_ROLE = 'oc_app';
process.env.PA_NO_ENV_FILE = '1'; // a developer's local .env must not change the test
process.env.PA_MODULES_DIR = drop;
process.env.PA_MODULES_LOCK = lockFile;
const url = await csdlMoi('oc_t_pa_modules');
const run = (...args) => spawnSync(process.execPath, [RUN, ...args], { env: process.env, encoding: 'utf8', timeout: 60000 });

test('DX-AT-11 discovery reads files only and refuses bad folders with a reason', async (t) => {
  const { inspectModuleDir } = await import(core('module-sdk/dist/index.js'));
  const root = mkdtempSync(path.join(tmpdir(), 'pa-bad-'));
  const good = JSON.parse(readFileSync(path.join(drop, 'insurance', 'bizcity.module.json'), 'utf8'));
  const mk = (name, manifest, files = {}) => {
    const d = path.join(root, name); mkdirSync(d, { recursive: true });
    if (manifest !== undefined) writeFileSync(path.join(d, 'bizcity.module.json'), typeof manifest === 'string' ? manifest : JSON.stringify(manifest));
    for (const [f, body] of Object.entries({ 'module.mjs': `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(path.join(root, `RAN-${name}`))}, 'x');\n`, ...files })) {
      mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); writeFileSync(path.join(d, f), body);
    }
    return d;
  };
  const m = (o) => ({ ...good, ...o });
  const errs = (d, ctx = {}) => inspectModuleDir(d, { root, ...ctx }).errors.join(' | ');
  assert.equal(inspectModuleDir(mk('ok', m({}))).ok, true);
  assert.match(errs(mk('nojson', '{ not json')), /không đọc được JSON/);
  assert.match(errs(mk('nomanifest', undefined)), /thiếu bizcity\.module\.json/);
  assert.match(errs(mk('badkey', m({ key: 'Bad Key' }))), /key "Bad Key" sai khuôn/);
  assert.match(errs(mk('idkey', m({ id: 'personal.other' }))), /phải kết thúc bằng "\.insurance"/);
  assert.match(errs(mk('collide', m({})), { installed: [{ id: 'someone.insurance', key: 'insurance', version: '1.0.0' }] }), /đã thuộc module khác/);
  assert.match(errs(mk('downgrade', m({})), { installed: [{ id: good.id, key: 'insurance', version: '2.0.0' }] }), /hạ cấp 2\.0\.0 → 1\.0\.1/);
  assert.match(errs(mk('act', m({})), { takenActions: ['insurance.policy.list'] }), /trùng action đã có/);
  assert.match(errs(mk('prefix', m({ actions: ['personal.asset.list'] }))), /phải dạng "insurance\.<…>"/);
  assert.match(errs(mk('dep', m({ requires: { capabilities: [], modules: { 'personal.loans': '^1.0.0' } } }))), /cần module personal\.loans/);
  assert.match(errs(mk('depver', m({ requires: { capabilities: [], modules: { 'personal.loans': '^2.0.0' } } })), { installed: [{ id: 'personal.loans', key: 'loans', version: '1.4.0' }] }), /cần personal\.loans \^2\.0\.0, đang có 1\.4\.0/);
  assert.match(errs(mk('cycle', m({ requires: { capabilities: [], modules: { 'personal.loans': '^1.0.0' } } })), { candidates: [{ id: 'personal.loans', key: 'loans', version: '1.0.0', requires: { 'personal.insurance': '^1.0.0' } }] }), /vòng phụ thuộc/);
  assert.match(errs(mk('script', m({}), { 'package.json': JSON.stringify({ scripts: { postinstall: 'node steal.js' } }) })), /script "postinstall"/);
  assert.match(errs(mk('nodemod', m({}), { 'node_modules/x/index.js': '' })), /không mang node_modules/);
  const noEntry = mk('noentry', m({})); rmSync(path.join(noEntry, 'module.mjs'));
  assert.match(errs(noEntry), /thiếu module\.mjs/);
  assert.match(errs(mk('migname', m({}), { 'migrations/1_x.sql': 'SELECT 1;' })), /tên phải dạng NNNN_<tên>\.sql/);
  assert.match(inspectModuleDir(mk('drop', m({}), { 'migrations/0002_drop.sql': 'ALTER TABLE policies DROP COLUMN note;' })).warnings.join(), /câu phá huỷ/);
  assert.match(inspectModuleDir(mk('delall', m({}), { 'migrations/0002_d.sql': 'DELETE FROM policies;' })).warnings.join(), /câu phá huỷ/);
  assert.equal(inspectModuleDir(mk('delwhere', m({}), { 'migrations/0002_d.sql': "DELETE FROM policies WHERE provider = 'x';" })).warnings.filter((w) => /phá huỷ/.test(w)).length, 0);
  const outside = mk('../outside-root', m({}));
  assert.match(errs(outside), /nằm ngoài thư mục thả module/);
  let linked = false;
  try { symlinkSync(path.join(root, 'ok', 'module.mjs'), path.join(mk('link', m({})), 'evil.mjs')); linked = true; } catch { /* Windows without symlink rights */ }
  if (linked) assert.match(errs(path.join(root, 'link')), /liên kết tượng trưng không được phép/);
  // nothing above ever imported a module.mjs (each would have written a RAN-<name> file)
  assert.deepEqual(['ok', 'act', 'dep', 'cycle'].filter((n) => existsSync(path.join(root, `RAN-${n}`))), [], 'discovery never runs module code');
  if (!linked) t.diagnostic('symlink case not exercised: this machine cannot create symlinks (needs Windows developer mode)');
});

test('DX-AT-10a discover / dry-run / install write nothing until a person installs', () => {
  const d = run('modules', 'discover');
  assert.equal(d.status, 0, d.stderr + d.stdout); assert.match(d.stdout, /personal\.insurance@1\.0\.1\s+→ install/);
  const dry = run('modules', 'install', 'insurance', '--dry-run');
  assert.equal(dry.status, 0, dry.stderr); assert.match(dry.stdout, /migrations 0001_policies\.sql/); assert.equal(existsSync(lockFile), false, 'dry run writes nothing');
  const noBy = run('modules', 'install', 'insurance');
  assert.equal(noBy.status, 2); assert.match(noBy.stderr, /needs --by/);
  const ok = run('modules', 'install', 'insurance', '--by', 'test reviewer');
  assert.equal(ok.status, 0, ok.stderr);
  const lock = JSON.parse(readFileSync(lockFile, 'utf8'));
  assert.deepEqual(lock.modules.map((x) => [x.key, x.id, x.version, x.installedBy, /^sha256:[0-9a-f]{64}$/.test(x.hash)]), [['insurance', 'personal.insurance', '1.0.1', 'test reviewer', true]]);
  assert.match(run('modules', 'install', 'insurance', '--by', 'x').stdout, /already installed with this exact code/);
});

let A, built, H, other;
// built lazily by the first database test: the discover / install test above must see an EMPTY lock first
const ensureBuilt = async () => {
  if (built) return;
  if (!existsSync(lockFile)) spawnSync(process.execPath, [RUN, 'modules', 'install', 'insurance', '--by', 'test reviewer'], { env: process.env });
  A = await import('../app.mjs');
  built = await A.buildPersonalAssetsApp({ seed: true, extraWorkspaces: ['other'] });
  H = (key) => (method, u, body) => built.app.inject({ method, url: u, headers: { 'x-api-key': key, ...(method !== 'GET' ? { 'idempotency-key': `k-${Math.random()}` } : {}) }, ...(body ? { payload: body } : {}) });
  other = H(built.issueKey(A.ownerAuth(built.others.other.tenantId, built.others.other.userId)));
};
after(async () => { if (built) { await built.app.close(); await built.db.destroy(); } });
const P1 = { provider: 'Bảo Việt', policy_no: 'bv-2026-001', asset_name: 'Xe máy', starts_on: '2026-01-01', ends_on: '2026-12-31', premium: '1200000' };

test('DX-AT-10b after restart the module runs on its own schema: screens, menu, CRUD, exact totals, workspace isolation', { skip }, async () => {
  await ensureBuilt();
  assert.deepEqual(built.modules.loaded, ['insurance']); assert.deepEqual(built.modules.skipped, []);
  assert.deepEqual(built.modules.installReport.installed, ['insurance']);
  const owner = H(built.key);
  const ready = (await built.app.inject({ method: 'GET', url: '/api/v1/system/health/ready' })).json();
  assert.equal(ready.ok, true); assert.deepEqual(ready.modules, { insurance: 'loaded' });
  const menu = (await owner('GET', '/api/v1/meta/menu')).json().data.groups.flatMap((g) => g.items.map((i) => i.label));
  assert.deepEqual(menu, ['Tài sản', 'Bảo hiểm']);
  const c = await owner('POST', '/api/v1/m/insurance/policies', P1);
  assert.equal(c.statusCode, 200, c.body); assert.equal(c.json().data.policy_no, 'BV-2026-001');
  await owner('POST', '/api/v1/m/insurance/policies', { ...P1, policy_no: 'PTI-77', provider: 'PTI', premium: '800000' });
  assert.equal((await owner('POST', '/api/v1/m/insurance/policies', P1)).json().error.code, 'CONFLICT', 'unique policy number (checked under the module role)');
  const l = (await owner('GET', '/api/v1/m/insurance/policies?sums=1&count=exact')).json().data;
  assert.equal(l.meta.total, 2); assert.equal(l.meta.sums.premium, 2000000);
  const pg = (await fromCore('pg')).default;
  const cli = new pg.Client({ connectionString: url }); await cli.connect();
  try {
    assert.equal((await cli.query("SELECT count(*)::int AS n FROM mod_insurance.policies")).rows[0].n, 2, 'rows live in the module schema');
    assert.equal((await cli.query("SELECT to_regclass('public.policies') AS t")).rows[0].t, null, 'nothing in public');
    assert.equal((await cli.query("SELECT has_table_privilege('oc_app', 'mod_insurance.policies', 'SELECT') AS p")).rows[0].p, false, 'the app role cannot touch the module table directly (INHERIT FALSE)');
  } finally { await cli.end(); }
  assert.equal((await other('GET', '/api/v1/m/insurance/policies?count=exact')).json().data.meta.total, 0, 'another workspace sees none');
  assert.equal((await other('GET', `/api/v1/m/insurance/policies/${c.json().data.id}`)).statusCode, 404);
  // [2026-12-04 10:20 AM Johnny Chu - Chu Hoàng Anh] DX-P1 — nhập theo lô (S005-F8-3 từ main) trên thực thể của module: kiểm trùng + ghi chạy bằng vai mod_insurance_rw
  const rows = [['Công ty bảo hiểm', 'Số hợp đồng', 'Tài sản được bảo hiểm', 'Hiệu lực từ', 'Hết hiệu lực', 'Phí bảo hiểm (VND)'], ['MIC', 'MIC-9', 'Laptop', '2026-02-01', '2027-01-31', '650000']];
  const dup = (await owner('POST', '/api/v1/m/insurance/policies/import', { rows: [rows[0], ['X', 'PTI-77', 'Y', '2026-01-01', '2026-12-31', '1']], dryRun: false })).json().data;
  assert.deepEqual([dup.written, dup.errors.map((e) => e.field)], [false, ['policy_no']], 'duplicate number found in the module table');
  const im = await owner('POST', '/api/v1/m/insurance/policies/import', { rows, dryRun: false });
  assert.equal(im.statusCode, 200, im.body); assert.equal(im.json().data.written, true);
  assert.equal((await owner('GET', '/api/v1/m/insurance/policies?count=exact')).json().data.meta.total, 3, 'imported into mod_insurance');
});

test('DX-AT-12 disable blocks REST, in-process / MCP calls and the menu; data stays; enable restores', { skip }, async () => {
  await ensureBuilt();
  const owner = H(built.key);
  const { runAction } = await import(core('platform/dist/core/actions.js'));
  const { registeredModules } = await import(core('platform/dist/core/module-lifecycle.js'));
  const act = (id) => registeredModules().find((x) => x.manifest.key === 'insurance').actions.find((a) => a.id === id);
  const Policy = { actions: { list: act('insurance.policy.list'), create: act('insurance.policy.create') } };
  const auth = A.ownerAuth(built.tenantId, built.ownerId);
  const off = await owner('POST', '/api/v1/modules/insurance/disable', { reason: 'test: tạm tắt bảo hiểm' });
  assert.equal(off.statusCode, 200, off.body);
  const r = await owner('GET', '/api/v1/m/insurance/policies');
  assert.equal(r.json().error.code, 'MODULE_DISABLED');
  await assert.rejects(runAction(Policy.actions.list, {}, { auth, requestId: 'mcp-1', via: 'mcp' }), (e) => e.code === 'MODULE_DISABLED', 'MCP path blocked too');
  await assert.rejects(runAction(Policy.actions.create, P1, { auth, requestId: 'in-1', idempotencyKey: 'in-process-0001' }), (e) => e.code === 'MODULE_DISABLED');
  const menu = (await owner('GET', '/api/v1/meta/menu')).json().data.groups.flatMap((g) => g.items.map((i) => i.label));
  assert.deepEqual(menu, ['Tài sản'], 'menu hides the disabled module');
  const sm = (await owner('GET', '/api/v1/meta/screens?key=insurance.policy')).json().data;
  assert.deepEqual(sm.screens, []);
  assert.deepEqual(sm.disabled, [{ key: 'insurance.policy', module: 'insurance' }], 'the page can say "module disabled", not "no permission" (owner decision 2026-12-04, item 4)');
  assert.equal((await owner('GET', '/api/v1/personal/assets?count=exact')).json().data.meta.total, 7, 'the rest of the app keeps working');
  assert.equal((await other('GET', '/api/v1/m/insurance/policies?count=exact')).statusCode, 200, 'disable is per workspace: the other workspace still has it');
  const on = await owner('POST', '/api/v1/modules/insurance/enable', { reason: 'test: bật lại' });
  assert.equal(on.statusCode, 200, on.body);
  assert.equal((await owner('GET', '/api/v1/m/insurance/policies?count=exact')).json().data.meta.total, 3, 'data kept across disable / enable');
});

test('DX-AT-13 a second start installs nothing twice; tampered code is not loaded and the app still runs', { skip }, async () => {
  await ensureBuilt();
  const { installModules, registeredModules } = await import(core('platform/dist/core/module-lifecycle.js'));
  const again = await installModules(registeredModules(), { by: 'restart', connectionString: url });
  assert.deepEqual([again.installed, again.upgraded, again.unchanged, again.errors], [[], [], ['insurance'], []]);
  const pg = (await fromCore('pg')).default;
  const cli = new pg.Client({ connectionString: url }); await cli.connect();
  try {
    assert.equal((await cli.query("SELECT count(*)::int AS n FROM schema_migrations WHERE module = 'insurance'")).rows[0].n, 1);
    const h = (await cli.query("SELECT jsonb_array_length(history) AS n FROM module_registry WHERE key = 'insurance'")).rows[0].n;
    assert.equal(h, 1, 'one install in the history');
  } finally { await cli.end(); }
  appendFileSync(path.join(drop, 'insurance', 'module.mjs'), '\n// changed after install\n');
  const { loadLockedModules } = await import('../modules.mjs');
  const res = await loadLockedModules();
  assert.deepEqual(res.loaded, []);
  assert.match(res.skipped[0].reason, /code changed since install/);
  assert.match(run('modules', 'discover').stdout, /code changed since install/);
});
