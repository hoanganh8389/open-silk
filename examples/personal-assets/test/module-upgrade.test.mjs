// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — module upgrade (spec §5.4 item 5): v1.0.0 with data (child process = first run) → new version 1.1.0 with an ADDITIVE
//   migration dropped in → discover says "upgrade from 1.0.0" → install → restart: core installModules upgrades (registry + history), rows kept value for value.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { core, fromCore } from '../core.mjs'; // TPL-5: the core is located by core.mjs
const { csdlMoi, skip } = await import(core('platform/test/_csdl.mjs'));

const here = path.dirname(fileURLToPath(import.meta.url));
const RUN = path.join(here, '..', 'run.mjs');
const tmp = mkdtempSync(path.join(tmpdir(), 'pa-up-'));
const drop = path.join(tmp, 'modules'); mkdirSync(drop);
cpSync(path.join(here, '..', 'modules', 'insurance'), path.join(drop, 'insurance'), { recursive: true });
process.env.DB_SET_ROLE = 'oc_app';
process.env.PA_NO_ENV_FILE = '1'; // a developer's local .env must not change the test
process.env.PA_MODULES_DIR = drop;
process.env.PA_MODULES_LOCK = path.join(tmp, 'modules.lock.json');
const url = await csdlMoi('oc_t_pa_module_up');
const run = (...args) => spawnSync(process.execPath, [RUN, ...args], { env: process.env, encoding: 'utf8', timeout: 60000 });

test('module upgrade 1.0.1 → 1.1.0 keeps data; additive migration applied once; history records it', { skip }, async () => {
  assert.equal(run('modules', 'install', 'insurance', '--by', 'test v1').status, 0);
  // first run (separate process): app starts with v1, two policies are written through the module's own actions
  const first = path.join(tmp, 'first-run.mjs');
  writeFileSync(first, `
    const A = await import(${JSON.stringify(pathToFileURL(path.join(here, '..', 'app.mjs')).href)});
    const b = await A.buildPersonalAssetsApp({ seed: false });
    for (const [i, p] of [['BV-1', '1200000'], ['PTI-2', '800000']].entries())
      await b.app.inject({ method: 'POST', url: '/api/v1/m/insurance/policies', headers: { 'x-api-key': b.key, 'idempotency-key': 'first-run-' + String(i).padStart(4, '0') },
        payload: { provider: 'X', policy_no: p[0], asset_name: 'Xe', starts_on: '2026-01-01', ends_on: '2026-12-31', premium: p[1] } });
    console.log(JSON.stringify(b.modules.installReport)); await b.app.close(); await b.db.destroy();`);
  const r1 = spawnSync(process.execPath, [first], { env: process.env, encoding: 'utf8', timeout: 120000 });
  assert.equal(r1.status, 0, r1.stderr);
  assert.deepEqual(JSON.parse(r1.stdout.trim().split('\n').at(-1)).installed, ['insurance']);
  const pg = (await fromCore('pg')).default;
  const q = async (sql) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(sql)).rows; } finally { await c.end(); } };
  const before = await q('SELECT id, tenant_id, provider, policy_no, premium::text, created_by, created_at::text FROM mod_insurance.policies ORDER BY id');
  assert.equal(before.length, 2);

  // the developer drops version 1.1.0: additive migration + version bump
  const mf = path.join(drop, 'insurance', 'bizcity.module.json');
  writeFileSync(mf, JSON.stringify({ ...JSON.parse(readFileSync(mf, 'utf8')), version: '1.1.0' }, null, 2));
  writeFileSync(path.join(drop, 'insurance', 'migrations', '0002_policies_contact.sql'),
    "ALTER TABLE policies ADD COLUMN IF NOT EXISTS contact_phone text NOT NULL DEFAULT '';\n");
  const d = run('modules', 'discover');
  assert.equal(d.status, 0, d.stdout); assert.match(d.stdout, /→ upgrade from 1\.0\.1/);
  assert.equal(run('modules', 'install', 'insurance', '--by', 'test v1.1').status, 0);
  const lock = JSON.parse(readFileSync(process.env.PA_MODULES_LOCK, 'utf8')).modules[0];
  assert.deepEqual([lock.version, lock.previous.version], ['1.1.0', '1.0.1']);

  // restart (this process): core upgrades
  const A = await import('../app.mjs');
  const b = await A.buildPersonalAssetsApp({ seed: false });
  try {
    assert.deepEqual(b.modules.installReport.upgraded, [{ key: 'insurance', from: '1.0.1', to: '1.1.0' }]);
    assert.deepEqual(await q('SELECT id, tenant_id, provider, policy_no, premium::text, created_by, created_at::text FROM mod_insurance.policies ORDER BY id'), before, 'every row identical');
    assert.deepEqual((await q("SELECT DISTINCT contact_phone FROM mod_insurance.policies")).map((r) => r.contact_phone), [''], 'new column added with its default');
    assert.deepEqual((await q("SELECT name FROM schema_migrations WHERE module = 'insurance' ORDER BY name")).map((r) => r.name), ['insurance/0001_policies.sql', 'insurance/0002_policies_contact.sql']);
    assert.deepEqual((await q("SELECT jsonb_path_query_array(history, '$[*].action') AS a FROM module_registry WHERE key = 'insurance'"))[0].a, ['install', 'upgrade']);
    const l = await b.app.inject({ method: 'GET', url: '/api/v1/m/insurance/policies?sums=1', headers: { 'x-api-key': b.key } });
    assert.equal(l.json().data.meta.sums.premium, 2000000, 'old data readable through the upgraded module');
  } finally { await b.app.close(); await b.db.destroy(); }
});
