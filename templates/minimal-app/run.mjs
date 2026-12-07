#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-04 06:40 PM Johnny Chu - Chu Hoàng Anh] TPL-0.1 — minimal-app runner (dev only).
/**
 *   node run.mjs dev [--port 8150] [--create-db]     running app on a DEVELOPMENT PostgreSQL database (name contains _dev, _demo or _test)
 *   node run.mjs modules discover [--json]           read every folder in modules/ (manifest + files only, nothing imported)
 *   node run.mjs modules install <key> [--dry-run] --by "<name>"   record the module (version + code hash) in modules.lock.json; restart to apply
 *   node run.mjs modules enable|disable <key> [--url http://127.0.0.1:8150] [--note "<reason>"]   on the running app, for workspace "demo"; data kept
 * Settings: .env in this folder (copy of .env.example); a variable already set in the shell wins. APP_NO_ENV_FILE=1 ignores the file.
 * Exit codes: 2 setup (database / core) / usage, 3 module refused, 4 port busy, 5 start failed, 6 not ready.
 */
// [2026-12-04 07:40 PM Johnny Chu - Chu Hoàng Anh] DX-P1A-6 — modules discover / install / enable / disable: same lifecycle as personal-assets (đặc tả DX/AX §5.4 mục 6)
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { fromCore } from './core.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ENV_FILE = path.join(here, '.env');
if (existsSync(ENV_FILE) && process.env.APP_NO_ENV_FILE !== '1') {
  const keep = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== '')); // an empty variable does not hide the value in .env
  process.loadEnvFile(ENV_FILE);
  Object.assign(process.env, keep);
}
const { positionals, values: opt } = parseArgs({ allowPositionals: true, options: {
  port: { type: 'string' }, 'create-db': { type: 'boolean' }, json: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, by: { type: 'string' }, url: { type: 'string' }, note: { type: 'string' } } });
const die = (code, msg, remedy) => { console.error(`✗ ${msg}${remedy ? `\n  → ${remedy}` : ''}`); process.exitCode = code; throw Object.assign(new Error(msg), { quiet: true }); };
const t0 = performance.now(); const ms = () => Math.round(performance.now() - t0);

async function dev() {
  const url = process.env.DATABASE_URL;
  if (!url) die(2, 'DATABASE_URL is not set', 'copy .env.example to .env and set DATABASE_URL (a database whose name contains _dev)');
  const dbName = new URL(url).pathname.slice(1);
  if (!/(^|_)(dev|demo|test)(_|$)/.test(dbName)) die(2, `database "${dbName}" does not look like a development database`, 'use a database whose name contains _dev, _demo or _test (never a production database)');
  if (process.env.NODE_ENV === 'production') die(2, 'NODE_ENV=production: this runner is for development only', 'unset NODE_ENV');
  process.env.DB_SET_ROLE ??= 'mn_app';
  process.env.OTEL_SDK_DISABLED ??= 'true';
  if (opt['create-db']) {
    const pg = (await fromCore('pg')).default;
    const admin = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: '/postgres' }).toString() });
    await admin.connect().catch((e) => die(2, `cannot reach PostgreSQL: ${e.code ?? e.message}`, 'start PostgreSQL and check host / port / user / password in DATABASE_URL'));
    const exists = (await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName])).rowCount > 0;
    if (!exists) await admin.query(`CREATE DATABASE "${dbName.replace(/"/g, '')}"`);
    await admin.end();
    console.log(`${exists ? '·' : '✓'} database ${dbName} ${exists ? 'already exists' : 'created'} (${ms()} ms)`);
  }
  const { buildApp, readiness } = await import('./app.mjs');
  const built = await buildApp({ web: true }).catch((e) => die(5, `start failed — ${e.code ?? ''} ${e.message}`, e.code === '3D000' ? 'database missing: run again with --create-db' : 'check DATABASE_URL and that the core is built (pnpm run build in the open-silk folder)'));
  const port = Number(opt.port ?? 8150);
  await built.app.listen({ host: '127.0.0.1', port }).catch((e) => die(4, `port ${port}: ${e.code ?? e.message}`, 'free the port or pass --port <n>'));
  const ready = await readiness();
  if (!ready.ok) { console.error('✗ not ready:', ready.checks); await built.app.close(); process.exitCode = 6; return; }
  console.log(`✓ migrations + workspace "demo" · ready: ${Object.entries(ready.checks).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  for (const k of built.modules.loaded) console.log(`✓ module ${k}: loaded`);
  for (const s of built.modules.skipped) console.log(`⚠ module ${s.key}: SKIPPED — ${s.reason}`);
  console.log(`\nRUNNING APP (dev) in ${ms()} ms: http://127.0.0.1:${port}/   ·   Ctrl+C to stop`);
  const stop = async () => { await built.app.close(); await built.db.destroy(); };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
}

/** Drop-in modules: discover reads files only; install writes one lock entry (who reviewed it, code hash); enable / disable go through the core API. */
async function modules() {
  process.env.DATABASE_URL ??= 'postgres://no-database@modules.invalid/none'; // discover / install never connect
  process.env.OTEL_SDK_DISABLED ??= 'true';
  const sub = positionals[1] ?? 'discover';
  const { loader: L } = await import('./modules.mjs'); // DX-LOADER: the shared dev loader (@bizcity/module-sdk/dev-loader)
  const { Item } = await import('./module.mjs');
  const appActions = [...Object.values(Item.actions).map((a) => a.id), 'core.meta.screens', 'core.meta.menu', 'core.meta.about'];
  const show = (r) => {
    console.log(`${r.ok ? '✓' : '✗'} ${path.basename(r.dir)}  ${r.manifest ? `${r.manifest.id}@${r.manifest.version}` : '(no valid manifest)'}${r.plan ? `  → ${r.plan.action}${r.plan.from ? ` from ${r.plan.from}` : ''}` : ''}`);
    for (const e of r.errors) console.log(`    ✗ ${e}`);
    for (const w of r.warnings) console.log(`    ⚠ ${w}`);
  };
  if (sub === 'discover') {
    const reports = [];
    for (const d of L.folders()) reports.push(L.inspect(d, appActions));
    if (opt.json) console.log(JSON.stringify(reports));
    else { if (!reports.length) console.log(`no module folders in ${L.dir}`); reports.forEach(show); }
    if (!reports.every((r) => r.ok)) process.exitCode = 3;
  } else if (sub === 'install') {
    const key = positionals[2];
    if (!key) die(2, 'modules install <key>');
    const r = L.inspect(key, appActions);
    show(r);
    if (!r.ok) die(3, `${key} cannot be installed — fix the errors above (nothing was changed)`);
    console.log(`  plan: ${r.plan.action} ${r.manifest.id} ${r.plan.from ? `${r.plan.from} → ` : ''}${r.plan.to} · migrations ${r.plan.migrations.join(', ') || 'none'} · ${r.plan.actions.length} actions`);
    if (!opt['dry-run'] && !opt.by?.trim()) die(2, 'install needs --by "<your name>" (who reviewed and installs this code)');
    let res;
    try { res = L.install(key, { by: opt.by, appActionIds: appActions, dryRun: opt['dry-run'] }); } catch (e) { die(3, e.message); }
    if (res.outcome === 'dry-run') console.log('  dry run: nothing written');
    else if (res.outcome === 'unchanged') console.log(`  already installed with this exact code (${res.entry.installedBy}, ${res.entry.installedAt})`);
    else console.log(`✓ ${key} recorded in modules.lock.json — restart the app (run.mjs dev) to apply: migrations, actions, screens`);
  } else if (sub === 'enable' || sub === 'disable') {
    const key = positionals[2];
    if (!key) die(2, `modules ${sub} <key> --note "<reason>"`);
    const base = (opt.url ?? 'http://127.0.0.1:8150').replace(/\/$/, '');
    const page = await fetch(`${base}/`).then((x) => x.text()).catch(() => die(2, `no running app at ${base}`, 'start it with run.mjs dev, or pass --url'));
    const devKey = /name="app-key" content="(mn_[0-9a-f]+)"/.exec(page)?.[1];
    if (!devKey) die(2, 'could not read the dev key from the page (is this a minimal-app dev server?)');
    const res = await fetch(`${base}/api/v1/modules/${encodeURIComponent(key)}/${sub}`, { method: 'POST', headers: { 'x-api-key': devKey, 'content-type': 'application/json', 'idempotency-key': `cli-${sub}-${Date.now()}` },
      body: JSON.stringify({ reason: opt.note ?? `${sub} from run.mjs` }) }).then((x) => x.json());
    if (!res.ok) die(3, `${res.error.code}: ${res.error.message}`);
    console.log(`✓ ${key} ${res.data.enabled ? 'enabled' : 'disabled'} for workspace "demo" (data kept)`);
  } else die(2, `unknown: modules ${sub}`, 'modules discover | install <key> [--dry-run] --by "<name>" | enable <key> | disable <key>');
}

const cmd = positionals[0] ?? 'help';
try {
  if (cmd === 'dev') await dev();
  else if (cmd === 'modules') await modules();
  else { console.log('usage: node run.mjs dev [--port 8150] [--create-db] | modules discover | modules install <key> [--dry-run] --by "<name>" | modules enable|disable <key>'); if (cmd !== 'help') process.exitCode = 2; }
} catch (e) { if (!e.quiet) throw e; }
