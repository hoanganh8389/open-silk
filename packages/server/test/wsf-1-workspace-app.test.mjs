// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 08:29 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — F10: the sample workspace app outside the monorepo, on packed tarballs.
//   ① pack the current core, copy templates/workspace-app to the system temp folder, install (no workspace link, nothing resolved inside this repository);
//   ② contract kit + the app's own acceptance tests: all run, none skipped;
//   ③ a database made by the RELEASED core (tarballs checked against their published SHA256SUMS) with people, roles and tasks → copy = backup → upgrade → same data, seats work, the old core still starts;
//   ④ undo core migration 0033 on a copy and apply it again; ⑤ production start on the upgraded database.
//   No network ⇒ part ③–⑤ is SKIPPED, which is not a pass. No TEST_DATABASE_URL ⇒ everything is.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { base, csdlTrong, skip as skipDb, tenCsdl } from '../../platform/test/_csdl.mjs';

const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..'), TPL = path.join(REPO, 'templates', 'workspace-app');
const VER = JSON.parse(readFileSync(path.join(REPO, 'packages', 'server', 'package.json'), 'utf8')).version;
/** The version open-ketoan runs today: the starting point of the upgrade. */
const PREV = '0.9.8', REL = `https://github.com/hoanganh8389/open-silk/releases/download/v${PREV}/`;
const inside = (p, dir) => { const r = path.relative(dir, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
const sums = skipDb ? null : await fetch(`${REL}SHA256SUMS`, { signal: AbortSignal.timeout(20_000) }).then((r) => (r.ok ? r.text() : null), () => null);
const skipUp = skipDb || (sums ? false : `cannot download ${REL}SHA256SUMS (no network?)`);
const env = (url) => { const e = { ...process.env, NODE_ENV: 'production', OTEL_SDK_DISABLED: 'true', JWT_SECRET: 'wsf1-'.padEnd(48, 'x'), ...(url ? { DATABASE_URL: url } : {}) }; delete e.DB_SET_ROLE; delete e.NODE_TEST_CONTEXT; return e; };
const run = (cmd, args, opts) => new Promise((ok) => { const c = spawn(cmd, args, opts); let out = ''; c.stdout.on('data', (b) => { out += b; }); c.stderr.on('data', (b) => { out += b; }); c.on('exit', (status) => ok({ status, out })); });
const must = (r, what) => { assert.equal(r.status, 0, `${what}: ${r.out.slice(-2500)}`); return r.out; };
const node = (cwd, args, url) => run(process.execPath, args, { cwd, env: env(url) });
const app = async (dir, spec) => {
  cpSync(TPL, dir, { recursive: true, filter: (s) => !s.split(path.sep).includes('node_modules') });
  const file = path.join(dir, 'package.json'), pj = JSON.parse(readFileSync(file, 'utf8'));
  for (const k of ['dependencies', 'devDependencies']) for (const d of Object.keys(pj[k])) if (d.startsWith('@bizcity/')) pj[k][d] = spec(d.replace('@bizcity/', 'bizcity-'));
  writeFileSync(file, JSON.stringify(pj, null, 2));
  must(await run('pnpm', ['install', '--prefer-offline', '--reporter=append-only'], { cwd: dir, shell: process.platform === 'win32' }), 'pnpm install');
};
const sqlOn = async (url, text, args) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(text, args)).rows; } finally { await c.end(); } };
/** Start in production, wait for READY, call `use`, stop. */
const started = async (dir, url, use) => {
  const port = await new Promise((ok) => { const s = netServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  const child = spawn(process.execPath, ['main.mjs'], { cwd: dir, env: { ...env(url), PORT: String(port) } }), done = new Promise((ok) => { child.on('exit', ok); }); let out = '';
  child.stdout.on('data', (b) => { out += b; }); child.stderr.on('data', (b) => { out += b; });
  try { for (let i = 0; i < 300 && !/READY/.test(out) && child.exitCode === null; i += 1) await new Promise((ok) => { setTimeout(ok, 100); }); assert.match(out, /READY/, out.slice(-1500)); await use(`http://127.0.0.1:${port}/api/v1`); } finally { child.kill(); await done; }
};
/** The server's own readiness. Not its 'role' check: the test database is opened by its owner, which that check rightly refuses. */
const ready = async (b) => { const r = await fetch(`${b}/system/health/ready`), h = await r.json(), c = (h.data ?? h.error?.details).checks; for (const k of ['database', 'schema', 'modules']) assert.equal(c[k], 'pass', JSON.stringify(h)); };
let tmp, now, old;

before(async () => {
  if (skipDb) return;
  tmp = realpathSync(mkdtempSync(path.join(tmpdir(), 'oc-wsf1-'))); assert.ok(!inside(tmp, REPO)); now = path.join(tmp, 'app'); old = path.join(tmp, 'old');
  const tgz = path.join(tmp, 'tgz'), at = `file:${tgz.split(path.sep).join('/')}/`;
  must(await node(REPO, [path.join(REPO, 'tools', 'dong-goi.mjs'), VER, tgz, '--goc', at]), 'pack the core');
  await app(now, (f) => `${at}${f}-${VER}.tgz`);
}, { timeout: 900_000 });
after(() => { if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); });

test('F10 fresh install from tarballs: nothing comes from this repository; contract kit and acceptance pass with none skipped', { skip: skipDb, timeout: 600_000 }, async () => {
  for (const d of readdirSync(path.join(now, 'node_modules', '@bizcity'))) { const real = realpathSync(path.join(now, 'node_modules', '@bizcity', d)); assert.ok(inside(real, now) && !inside(real, REPO), `${d} is installed in the app`); }
  assert.doesNotMatch(readFileSync(path.join(now, 'modules', 'store', 'module.mjs'), 'utf8'), /from '(?!node:|@bizcity\/module-sdk')/, 'the module imports only the SDK');
  const kit = path.join(now, 'node_modules', '@bizcity', 'testing', 'bin', 'bizcity-workspace.mjs');
  assert.match(must(await node(now, [kit, 'check', 'modules.mjs', 'wiring.mjs']), 'contract kit'), /PASS/);
  // each file has its own database, so they run side by side
  const out = must(await run(process.execPath, ['--test', '--test-reporter=tap', ...readdirSync(path.join(now, 'test')).map((f) => path.join('test', f))], { cwd: now, env: { ...env(), NODE_ENV: 'test' } }), 'acceptance of the sample');
  assert.match(out, /^# fail 0$/m); assert.match(out, /^# skipped 0$/m); assert.ok(Number(/^# pass (\d+)$/m.exec(out)[1]) >= 12, out.slice(-400));
});

test(`F10 upgrade from ${PREV}: data kept, backup restorable, 0033 undone and applied again on a copy, production start`, { skip: skipUp, timeout: 900_000 }, async () => {
  const dir = path.join(tmp, 'prev'), want = new Map(sums.trim().split('\n').map((l) => { const [h, f] = l.trim().split(/\s+\*?/); return [f, h]; })); mkdirSync(dir);
  await Promise.all(['contracts', 'server', 'module-sdk', 'platform', 'testing', 'web-shell'].map(async (p) => {
    const f = `bizcity-${p}-${PREV}.tgz`, buf = Buffer.from(await (await fetch(REL + f, { signal: AbortSignal.timeout(120_000) })).arrayBuffer());
    assert.equal(createHash('sha256').update(buf).digest('hex'), want.get(f), `${f} matches the published checksum`); writeFileSync(path.join(dir, f), buf);
  }));
  await app(old, (f) => `${REL}${f}-${PREV}.tgz`);
  // the released core has no workspace: the same app before it adopted one — same migrations, no module yet
  writeFileSync(path.join(old, 'modules.mjs'), readFileSync(path.join(old, 'modules.mjs'), 'utf8').replace(/^import store.*$/m, '').replace('[store]', '[]')); writeFileSync(path.join(old, 'wiring.mjs'), '');
  const url = await csdlTrong('oc_t_wsf1_up'), copy = async (from, to) => { await sqlOn(base, `DROP DATABASE IF EXISTS ${tenCsdl(to)} WITH (FORCE)`); await sqlOn(base, `CREATE DATABASE ${tenCsdl(to)} TEMPLATE ${tenCsdl(from)}`); const u = new URL(url); u.pathname = `/${tenCsdl(to)}`; return u.toString(); };
  must(await node(old, ['ops.mjs', 'migrate'], url), `migrate with ${PREV}`);
  assert.deepEqual(await sqlOn(url, "SELECT 1 FROM information_schema.columns WHERE table_name = 'entity_tasks' AND column_name = 'duty_id'"), [], 'the starting point really is the old schema');
  await sqlOn(url, `INSERT INTO tenants (id, code, name) VALUES (1, 'up', 'Up'); INSERT INTO users (id, tenant_id, email, full_name, password_hash, role) VALUES (1, 1, 'boss@up.vn', 'Boss', 'x', 'owner'), (2, 1, 'k@up.vn', 'K', 'x', 'staff');
    INSERT INTO tenant_roles (id, tenant_id, code, label, kind, created_by) VALUES (5, 1, 'keeper', 'Keeper', 'job', 'user:1'); INSERT INTO tenant_role_rules (tenant_id, tenant_role_id, permission, effect, created_by) VALUES (1, 5, 'store:read', 'allow', 'user:1');
    INSERT INTO user_role_assignments (tenant_id, user_id, tenant_role_id, scope_type, scope_id, purpose, reason, granted_by) VALUES (1, 2, 5, 'warehouse', 70, 'operate', 'before the upgrade', 'user:1');
    INSERT INTO store_places (tenant_id, id, kind, parent_id, code, path) VALUES (1, 7, 'branch', NULL, 'S7', 'S7'), (1, 70, 'warehouse', 7, 'K1', 'S7\\K1');
    INSERT INTO entity_tasks (tenant_id, ref, title, assignee_user_id, created_by) VALUES (1, 'app.thing:1', 'made before the upgrade', 2, 'user:1')`);
  const cols = (await sqlOn(url, "SELECT table_name AS t, string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) AS c FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('tenants', 'users', 'tenant_roles', 'tenant_role_rules', 'user_role_assignments', 'entity_tasks', 'store_places') GROUP BY 1 ORDER BY 1"));
  assert.equal(cols.length, 7);
  const data = async (u) => Object.fromEntries(await Promise.all(cols.map(async ({ t, c }) => [t, await sqlOn(u, `SELECT ${c} FROM ${t} ORDER BY id`)]))), was = await data(url), backup = await copy('oc_t_wsf1_up', 'oc_t_wsf1_backup');

  must(await node(now, ['ops.mjs', 'migrate'], url), 'upgrade'); must(await node(now, ['ops.mjs', 'install'], url), 'install the module');
  assert.deepEqual(await data(url), was, 'every column that existed before holds the same value'); assert.match(must(await node(now, ['ops.mjs', 'migrate'], url), 'migrate again'), /APPLIED 0/);
  const open = "await import('./wiring.mjs'); const { db } = await import('@bizcity/platform/db/client'); const { openWorkspace } = await import('@bizcity/platform/core/workspace/seats'); const w = await openWorkspace(db, { tenantId: '1', actor: 'user:2', actorName: 'K', kind: 'user', role: 'staff', roles: ['staff'], permissions: new Set() }); console.log('SEATS ' + w.seats.map((s) => s.id).join(' ')); process.exit(0)";
  assert.match(must(await node(now, ['--input-type=module', '-e', open], url), 'open the workspace'), /SEATS .*tenant:5@warehouse:70/, 'an assignment made before the upgrade is a seat, nobody had to grant it again');

  // way back 1: the copy taken before; way back 2: the old code on the new schema (additive); way back 3: undo 0034, then 0033, on a copy
  assert.deepEqual(await data(backup), was); await started(old, backup, async (b) => { await ready(b); });
  await started(old, url, async (b) => { await ready(b); });
  const undo = await copy('oc_t_wsf1_up', 'oc_t_wsf1_undo'), names = ['0034_platform_chuyen_tiep.sql', '0033_platform_ban_lam_viec.sql'];
  for (const name of names) { await sqlOn(undo, readFileSync(path.join(REPO, 'packages/platform/db/migrations/down', name), 'utf8')); await sqlOn(undo, 'DELETE FROM schema_migrations WHERE name = $1', [name]); }
  assert.deepEqual(await data(undo), was); assert.deepEqual(await sqlOn(undo, "SELECT to_regclass('workspace_duties') AS t"), [{ t: null }]);
  assert.match(must(await node(now, ['ops.mjs', 'migrate'], undo), 'apply both again'), /APPLIED 2/); assert.deepEqual(await data(undo), was);

  await started(now, url, async (b) => {
    await ready(b); assert.equal((await fetch(`${b}/workspace`)).status, 401, 'the workspace is mounted and asks who is there');
  });
});
