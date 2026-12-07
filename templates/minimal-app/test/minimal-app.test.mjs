// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-04 06:40 PM Johnny Chu - Chu Hoàng Anh] TPL-0.1 — acceptance test of the minimal-app template (bizcity_template@1 R-TPL-8): an app created
//   from this template must pass it on real PostgreSQL, under a non-superuser role (RLS applies), over real HTTP.
//   TEST_DATABASE_URL=postgres://<user>:<password>@127.0.0.1:<port>/postgres node --test --test-concurrency=1 "test/*.test.mjs"
//   Outside an open-silk checkout: OPENSILK_CORE=<folder of the open-silk clone>.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { core, fromCore } from '../core.mjs';
const { csdlMoi, skip } = await import(core('platform/test/_csdl.mjs'));

const here = path.dirname(fileURLToPath(import.meta.url));
process.env.DB_SET_ROLE = 'oc_app'; // BEFORE the core loads (env is read at load): non-superuser ⇒ RLS applies
const url = await csdlMoi('oc_t_minimal_app');

test('runner refuses a non-development database and production mode (no database touched)', () => {
  const run = (env) => spawnSync(process.execPath, [path.join(here, '..', 'run.mjs'), 'dev'], { env: { ...process.env, APP_NO_ENV_FILE: '1', ...env }, encoding: 'utf8', timeout: 30000 });
  const prod = run({ DATABASE_URL: 'postgres://x:y@127.0.0.1:1/company' });
  assert.equal(prod.status, 2, prod.stderr); assert.match(prod.stderr, /does not look like a development database/);
  const env = run({ DATABASE_URL: 'postgres://x:y@127.0.0.1:1/app_dev', NODE_ENV: 'production' });
  assert.equal(env.status, 2, env.stderr); assert.match(env.stderr, /development only/);
});

let built, H;
before(async () => {
  if (!url) return;
  const { buildApp } = await import('../app.mjs');
  built = await buildApp({ web: true });
  H = (key) => (method, u, body, extra = {}) => built.app.inject({ method, url: u, headers: { 'x-api-key': key, ...(method !== 'GET' ? { 'idempotency-key': `k-${Math.random()}` } : {}), ...extra }, ...(body ? { payload: body } : {}) });
});
after(async () => { if (built) { await built.app.close(); await built.db.destroy(); } });

test('ready: database, schema and RLS checks pass; page and web-shell are served', { skip }, async () => {
  const r = await built.app.inject({ method: 'GET', url: '/api/v1/system/health/ready' });
  assert.equal(r.statusCode, 200, r.body);
  assert.deepEqual(r.json().checks, { database: 'pass', schema: 'pass', rls: 'pass' });
  const page = await built.app.inject({ method: 'GET', url: '/' });
  assert.equal(page.statusCode, 200); assert.match(page.body, /<div id="app">/); assert.equal(page.body.includes('__APP_KEY__'), false, 'dev key put into the page');
  assert.equal((await built.app.inject({ method: 'GET', url: '/web-shell/components.js' })).statusCode, 200);
  assert.equal((await built.app.inject({ method: 'GET', url: '/web-shell/..%2Fpackage.json' })).statusCode, 404, 'no path escape');
});

test('data is real: create, search, update, archive persist in PostgreSQL; same Idempotency-Key ⇒ one row; no key ⇒ 401', { skip }, async () => {
  const owner = H(built.key);
  const c = await owner('POST', '/api/v1/minimal/items', { name: 'Mục đầu tiên', note: 'tạo từ khuôn minimal-app' });
  assert.equal(c.statusCode, 200, c.body);
  const id = c.json().data.id;
  assert.equal((await owner('GET', '/api/v1/minimal/items?q=%C4%91%E1%BA%A7u&count=exact')).json().data.meta.total, 1, 'search');
  assert.equal((await owner('PATCH', `/api/v1/minimal/items/${id}`, { note: 'đã sửa' })).json().data.note, 'đã sửa');
  await owner('POST', `/api/v1/minimal/items/${id}/archive`, {});
  assert.equal((await owner('GET', '/api/v1/minimal/items?f.archived_at.null=true&count=exact')).json().data.meta.total, 0, 'archived ⇒ out of the active list');
  const k = { 'idempotency-key': 'minimal-same-key' };
  const r1 = await owner('POST', '/api/v1/minimal/items', { name: 'Bấm hai lần' }, k); const r2 = await owner('POST', '/api/v1/minimal/items', { name: 'Bấm hai lần' }, k);
  assert.equal(r1.json().data.id, r2.json().data.id);
  assert.equal((await built.app.inject({ method: 'GET', url: '/api/v1/minimal/items' })).statusCode, 401, 'no key ⇒ no data');
  const pg = (await fromCore('pg')).default;
  const cli = new pg.Client({ connectionString: url }); await cli.connect();
  try {
    const row = (await cli.query('SELECT name, note, archived_at IS NOT NULL AS archived FROM mn_items WHERE id = $1', [id])).rows[0];
    assert.deepEqual(row, { name: 'Mục đầu tiên', note: 'đã sửa', archived: true }, 'read back through a new connection');
  } finally { await cli.end(); }
});

test('screens come from the declarations: one menu item, list / form / detail with activities', { skip }, async () => {
  const owner = H(built.key);
  const menu = (await owner('GET', '/api/v1/meta/menu')).json().data.groups.flatMap((g) => g.items.map((i) => i.screen));
  assert.deepEqual(menu, ['minimal.item']);
  const s = (await owner('GET', '/api/v1/meta/screens?key=minimal.item')).json().data.screens[0];
  assert.deepEqual(s.form.fields.map((f) => f.name), ['name', 'note']);
  assert.equal(s.detail.activities, true);
});
