// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-04 07:40 PM Johnny Chu - Chu Hoàng Anh] DX-P1A-6 — đặc tả DX/AX §5.4 mục 6: the module framework on a SECOND sample app. The insurance module of
//   personal-assets is dropped in UNCHANGED (same folder, same code hash) and goes through the whole lifecycle here: discover → install (lock) → load →
//   own schema → disable / enable (data kept) → restart installs nothing twice → tampered code skipped while the app keeps running.
//   (spec DX-AT-10…13 are PROPOSED ids, not canon.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { core, coreRoot, fromCore } from '../core.mjs';
const { csdlMoi, skip: noDb } = await import(core('platform/test/_csdl.mjs'));

const here = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = path.join(coreRoot, 'examples', 'personal-assets', 'modules', 'insurance');
const noSample = existsSync(SAMPLE) ? false : `the sample module is not in this core checkout (${SAMPLE}) — this case did NOT run`;
const tmp = mkdtempSync(path.join(tmpdir(), 'mn-mod-'));
const drop = path.join(tmp, 'modules'); mkdirSync(drop);
if (!noSample) cpSync(SAMPLE, path.join(drop, 'insurance'), { recursive: true });
// BEFORE the app / core load (env read at load): non-superuser role, temporary drop folder + lock
process.env.DB_SET_ROLE = 'oc_app';
process.env.APP_NO_ENV_FILE = '1';
process.env.MN_MODULES_DIR = drop;
process.env.MN_MODULES_LOCK = path.join(tmp, 'modules.lock.json');
const url = noSample ? undefined : await csdlMoi('oc_t_minimal_modules');
const skip = noSample || noDb;
const run = (...args) => spawnSync(process.execPath, [path.join(here, '..', 'run.mjs'), ...args], { env: process.env, encoding: 'utf8', timeout: 60000 });
const P1 = { provider: 'Bảo Việt', policy_no: 'BV-2026-001', asset_name: 'Máy tính xách tay', starts_on: '2026-01-01', ends_on: '2026-12-31', premium: '1200000' };

test('same module, unchanged: discover reads files only; install --dry-run writes nothing; install needs a reviewer; the lock records the code hash', { skip: noSample }, async () => {
  const { hashModuleDir } = await import(core('platform/dist/core/module-registry.js'));
  assert.equal(hashModuleDir(path.join(drop, 'insurance')), hashModuleDir(SAMPLE), 'the very same code as in personal-assets');
  const d = run('modules', 'discover', '--json');
  assert.equal(d.status, 0, d.stderr);
  const [r] = JSON.parse(d.stdout);
  assert.deepEqual([r.ok, r.manifest.id, r.plan.action], [true, 'personal.insurance', 'install']);
  assert.equal(run('modules', 'install', 'insurance', '--dry-run').status, 0);
  assert.equal(existsSync(process.env.MN_MODULES_LOCK), false, 'dry run wrote nothing');
  const noBy = run('modules', 'install', 'insurance');
  assert.equal(noBy.status, 2); assert.match(noBy.stderr, /--by/);
  const ok = run('modules', 'install', 'insurance', '--by', 'test reviewer');
  assert.equal(ok.status, 0, ok.stderr);
  const lock = JSON.parse(readFileSync(process.env.MN_MODULES_LOCK, 'utf8')).modules[0];
  assert.deepEqual([lock.key, lock.version, lock.installedBy, lock.hash], ['insurance', r.manifest.version, 'test reviewer', hashModuleDir(SAMPLE)]);
});

let built, H;
const ensureBuilt = async () => {
  if (built) return;
  const { buildApp } = await import('../app.mjs');
  built = await buildApp({ web: false });
  H = (method, u, body) => built.app.inject({ method, url: u, headers: { 'x-api-key': built.key, ...(method !== 'GET' ? { 'idempotency-key': `k-${Math.random()}` } : {}) }, ...(body ? { payload: body } : {}) });
};
after(async () => { if (built) { await built.app.close(); await built.db.destroy(); } });

test('after restart the module runs in THIS app on its own schema: menu, CRUD, totals; the app table and the module table stay apart', { skip }, async () => {
  await ensureBuilt();
  assert.deepEqual([built.modules.loaded, built.modules.skipped, built.modules.installReport.installed], [['insurance'], [], ['insurance']]);
  const ready = (await built.app.inject({ method: 'GET', url: '/api/v1/system/health/ready' })).json();
  assert.equal(ready.ok, true); assert.deepEqual(ready.modules, { insurance: 'loaded' });
  const menu = (await H('GET', '/api/v1/meta/menu')).json().data.groups.flatMap((g) => g.items.map((i) => i.screen)).sort();
  assert.deepEqual(menu, ['insurance.policy', 'minimal.item']);
  const c = await H('POST', '/api/v1/m/insurance/policies', P1);
  assert.equal(c.statusCode, 200, c.body);
  await H('POST', '/api/v1/m/insurance/policies', { ...P1, policy_no: 'PTI-77', provider: 'PTI', premium: '800000' });
  assert.equal((await H('POST', '/api/v1/m/insurance/policies', P1)).json().error.code, 'CONFLICT', 'unique policy number, checked under the module role');
  assert.equal((await H('GET', '/api/v1/m/insurance/policies?sums=1&count=exact')).json().data.meta.sums.premium, 2000000);
  assert.equal((await H('POST', '/api/v1/minimal/items', { name: 'Mục của app' })).statusCode, 200, 'the app itself keeps working');
  const pg = (await fromCore('pg')).default;
  const cli = new pg.Client({ connectionString: url }); await cli.connect();
  try {
    assert.equal((await cli.query('SELECT count(*)::int AS n FROM mod_insurance.policies')).rows[0].n, 2, 'rows live in the module schema');
    assert.equal((await cli.query("SELECT has_table_privilege('oc_app', 'mod_insurance.policies', 'SELECT') AS p")).rows[0].p, false, 'the app role cannot read the module table directly');
  } finally { await cli.end(); }
});

test('disable blocks the module (REST + menu, with the "module off" reason), data stays; enable restores', { skip }, async () => {
  await ensureBuilt();
  assert.equal((await H('POST', '/api/v1/modules/insurance/disable', { reason: 'test: tạm tắt' })).statusCode, 200);
  assert.equal((await H('GET', '/api/v1/m/insurance/policies')).json().error.code, 'MODULE_DISABLED');
  const sm = (await H('GET', '/api/v1/meta/screens?key=insurance.policy')).json().data;
  assert.deepEqual([sm.screens, sm.disabled], [[], [{ key: 'insurance.policy', module: 'insurance' }]]);
  assert.deepEqual((await H('GET', '/api/v1/meta/menu')).json().data.groups.flatMap((g) => g.items.map((i) => i.screen)), ['minimal.item']);
  assert.equal((await H('POST', '/api/v1/modules/insurance/enable', { reason: 'test: bật lại' })).statusCode, 200);
  assert.equal((await H('GET', '/api/v1/m/insurance/policies?count=exact')).json().data.meta.total, 2, 'data kept across disable / enable');
});

test('a second start installs nothing twice; tampered code is skipped and the app still runs', { skip }, async () => {
  await ensureBuilt();
  const { installModules, registeredModules } = await import(core('platform/dist/core/module-lifecycle.js'));
  const again = await installModules(registeredModules(), { by: 'restart', connectionString: url });
  assert.deepEqual([again.installed, again.upgraded, again.unchanged, again.errors], [[], [], ['insurance'], []]);
  const pg = (await fromCore('pg')).default;
  const cli = new pg.Client({ connectionString: url }); await cli.connect();
  try {
    assert.equal((await cli.query("SELECT count(*)::int AS n FROM schema_migrations WHERE module = 'insurance'")).rows[0].n, 1);
  } finally { await cli.end(); }
  appendFileSync(path.join(drop, 'insurance', 'module.mjs'), '\n// changed after install\n');
  const { loadLockedModules } = await import('../modules.mjs');
  const res = await loadLockedModules();
  assert.deepEqual(res.loaded, []);
  assert.match(res.skipped[0].reason, /code changed since install/);
  const d = run('modules', 'discover');
  assert.match(d.stdout, /insurance/);
});
