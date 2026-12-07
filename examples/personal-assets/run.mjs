#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 07:38 PM Johnny Chu - Chu Hoàng Anh] DX-P0 — one request → mockup → approval → running app, for this sample. Commands:
/**
 *   node examples/personal-assets/run.mjs preview  [--port 8140]                 clickable mockup, fixtures in memory, NO database
 *   node examples/personal-assets/run.mjs status                                 what the mockup shows + whether it is approved
 *   node examples/personal-assets/run.mjs approve  --by "<name>" [--note "…"]    record YOUR approval of what the mockup shows (hash below)
 *   node examples/personal-assets/run.mjs dev      [--port 8141] [--create-db]   running app on PostgreSQL (needs an approval of the current mockup)
 *
 * This is the sample's own runner, not a second CLI: the generic commands belong to `@bizcity/cli` (PHASE-005 S005-ML-3, lane R), which should absorb
 * preview / approve / dev when it lands. Approval is never written by this tool on its own: `approve` needs --by, and `dev` refuses when what the mockup
 * shows changed after the last approval (it prints what changed).
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { explainDbError } from './doctor.mjs';
import { coreRoot, fromCore } from './core.mjs'; // TPL-5: the core is located by core.mjs

const here = path.dirname(fileURLToPath(import.meta.url));
// [2026-12-03 10:32 PM Johnny Chu - Chu Hoàng Anh] DX-P1B — settings from examples/personal-assets/.env (copy of .env.example, git-ignored): same on Windows / Linux / macOS,
//   no shell-specific `VAR=x cmd` syntax. A variable already set in the environment wins. PA_NO_ENV_FILE=1 (tests) ignores the file.
const ENV_FILE = path.join(here, '.env');
if (existsSync(ENV_FILE) && process.env.PA_NO_ENV_FILE !== '1') {
  // an EMPTY variable (exported but blank) does not count as set — it must not silently hide the value in .env (found in the clean-clone run)
  const keep = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ''));
  process.loadEnvFile(ENV_FILE);
  Object.assign(process.env, keep);
  process.env.PA_ENV_FILE = 'examples/personal-assets/.env';
}
// PA_APPROVALS: tests point the gate at a temporary file; the committed record stays untouched
const APPROVALS = process.env.PA_APPROVALS ?? path.join(here, 'approval.json');
const { positionals, values: opt } = parseArgs({ allowPositionals: true, options: {
  port: { type: 'string' }, by: { type: 'string' }, note: { type: 'string' }, 'create-db': { type: 'boolean' }, json: { type: 'boolean' }, evidence: { type: 'string' },
  'dry-run': { type: 'boolean' }, url: { type: 'string' }, watch: { type: 'boolean' },
} });
const cmd = positionals[0] ?? 'help';
const t0 = performance.now();
const ms = () => Math.round(performance.now() - t0);
const die = (code, msg, remedy) => { console.error(`✗ ${msg}${remedy ? `\n  → ${remedy}` : ''}`); process.exit(code); };

/** What the user sees in the mockup, computed WITHOUT a database: scope + screen metadata + menu. The approval hash covers exactly this. */
async function mockupSpec() {
  process.env.DATABASE_URL ??= 'postgres://no-database@preview.invalid/none'; // anything that tried to connect would fail loudly
  process.env.OTEL_SDK_DISABLED = 'true';
  const { Asset } = await import('./module.mjs');
  const { createPreviewCall } = await import('./preview.mjs');
  const fx = JSON.parse(readFileSync(path.join(here, 'fixtures.json'), 'utf8'));
  const call = await createPreviewCall({ entity: Asset, fixtures: fx.assets });
  const scope = JSON.parse(readFileSync(path.join(here, 'scope.json'), 'utf8'));
  delete scope.$comment;
  const screens = (await call('core.meta.screens', {})).screens;
  const menu = (await call('core.meta.menu', {})).groups;
  const spec = { scope, screens, menu };
  return { spec, call, hash: createHash('sha256').update(JSON.stringify(spec)).digest('hex') };
}
// [2026-12-03 10:32 PM Johnny Chu - Chu Hoàng Anh] DX-P1B — L-146: what an approval covers = what the APP declares and the person decided (scope, screens, columns, search,
//   filters, action verbs, form fields with type / label / required / allowed values / scale / limits, menu). NOT presentation the core generates (export formats,
//   ref list routes …): a core release adding "xlsx" to every export must not invalidate every app's approval. Compared against the spec stored in approval.json.
const approvedView = (spec) => ({
  scope: spec.scope,
  menu: (spec.menu ?? []).map((g) => ({ group: g.group, items: g.items.map(({ screen, label }) => ({ screen, label })) })),
  screens: (spec.screens ?? []).map((s) => ({
    key: s.key, label: s.label, views: s.views,
    list: s.list && { columns: s.list.columns.map(({ name, label, type, valueLabels }) => ({ name, label, type, valueLabels })), search: s.list.search, filters: s.list.filters.map(({ name, label }) => ({ name, label })) },
    form: s.form && { fields: s.form.fields.map(({ name, kind, label, required, values, valueLabels, scale, min, max, default: d }) => ({ name, kind, label, required, values, valueLabels, scale, min, max, default: d })) },
    actions: (s.actions ?? []).map((a) => a.verb), export: !!s.export,
  })),
});
const isApproved = (last, spec) => !!last?.spec && JSON.stringify(approvedView(last.spec)) === JSON.stringify(approvedView(spec));
const readApprovals = () => (existsSync(APPROVALS) ? JSON.parse(readFileSync(APPROVALS, 'utf8')) : { approvals: [] });
const fieldsOf = (spec) => spec.screens.flatMap((s) => (s.form?.fields ?? []).map((f) => `${s.key}.${f.name}`));
const filtersOf = (spec) => spec.screens.flatMap((s) => (s.list?.filters ?? []).map((f) => `${s.key}.filter:${f.name}`));
function describeChange(prev, cur) {
  if (!prev) return ['no earlier approval'];
  const a = new Set([...fieldsOf(prev), ...filtersOf(prev)]); const b = new Set([...fieldsOf(cur), ...filtersOf(cur)]);
  const out = [...[...b].filter((x) => !a.has(x)).map((x) => `+ ${x}`), ...[...a].filter((x) => !b.has(x)).map((x) => `- ${x}`)];
  if (prev.scope.revision !== cur.scope.revision) out.unshift(`scope revision ${prev.scope.revision} → ${cur.scope.revision}`);
  return out.length ? out : ['labels / options / assumptions changed (no field added or removed)'];
}
// [2026-12-03 10:32 PM Johnny Chu - Chu Hoàng Anh] DX-P1B — one place that inspects every drop folder (used by `modules discover` and `doctor`); reads files only
async function moduleReports() {
  process.env.DATABASE_URL ??= 'postgres://no-database@modules.invalid/none';
  const { loader: L } = await import('./modules.mjs'); // DX-LOADER: the shared dev loader (@bizcity/module-sdk/dev-loader)
  const { Asset } = await import('./module.mjs');
  const appActions = [...Object.values(Asset.actions).map((a) => a.id), 'core.meta.screens', 'core.meta.menu', 'core.meta.about'];
  const lock = L.readLock().modules;
  const out = [];
  for (const d of L.folders()) {
    const report = L.inspect(d, appActions);
    out.push({ folder: path.basename(d), report, lock: lock.find((x) => x.key === report.manifest?.key) ?? null });
  }
  return out;
}

function printSpec(spec, hash) {
  console.log(`App: ${spec.scope.app} · scope revision ${spec.scope.revision} · mockup hash ${hash.slice(0, 12)}`);
  console.log(`Screens: Tổng quan (dashboard) + ${spec.screens.map((s) => `${s.label} [${s.views.join(' · ')}]`).join(', ')}`);
  console.log(`Fields: ${spec.screens.flatMap((s) => s.form?.fields ?? []).map((f) => `${f.label}${f.required ? '*' : ''}`).join(', ')}`);
  console.log('Assumptions:'); for (const a of spec.scope.assumptions) console.log(`  - ${a}`);
  console.log('Open questions:'); for (const q of spec.scope.openQuestions) console.log(`  ? ${q}`);
}

if (cmd === 'preview') {
  const { call, hash, spec } = await mockupSpec();
  const { Fastify } = await import('./deps.mjs');
  const { mountWeb } = await import('./serve.mjs');
  const app = Fastify({ logger: false });
  app.post('/preview/call', async (req) => {
    try { return { ok: true, data: await call(req.body?.id, req.body?.input) }; }
    catch (e) { return { ok: false, error: { code: e.code ?? 'INTERNAL_ERROR', message: e.message, ...(e.details ? { details: e.details } : {}) } }; }
  });
  mountWeb(app, { mode: 'preview' });
  const port = Number(opt.port ?? 8140);
  await app.listen({ host: '127.0.0.1', port }).catch((e) => die(4, `port ${port}: ${e.code ?? e.message}`, `free the port or pass --port <n>`));
  printSpec(spec, hash);
  console.log(`\nMOCKUP ready in ${ms()} ms (no database): http://127.0.0.1:${port}/`);
  console.log(`Approve what you see: node examples/personal-assets/run.mjs approve --by "<your name>"`);
} else if (cmd === 'status') {
  const { spec, hash } = await mockupSpec();
  const last = readApprovals().approvals.at(-1);
  if (opt.json) { console.log(JSON.stringify({ hash, revision: spec.scope.revision, approved: isApproved(last, spec), lastApproval: last ?? null })); process.exit(0); }
  printSpec(spec, hash);
  console.log(isApproved(last, spec) ? `\n✓ approved by ${last.approvedBy} at ${last.approvedAt}` : `\n✗ not approved${last ? ` (changed since ${last.approvedAt}):\n  ${describeChange(last.spec, spec).join('\n  ')}` : ''}`);
} else if (cmd === 'approve') {
  if (!opt.by?.trim()) die(2, 'approve needs --by "<your name>": an approval is a person\'s decision, this tool never records one on its own');
  const { spec, hash } = await mockupSpec();
  const book = readApprovals();
  const last = book.approvals.at(-1);
  if (isApproved(last, spec)) { console.log(`✓ already approved by ${last.approvedBy} at ${last.approvedAt} (hash ${hash.slice(0, 12)})`); process.exit(0); }
  const change = describeChange(last?.spec, spec);
  book.approvals.push({ revision: spec.scope.revision, specHash: hash, approvedBy: opt.by.trim(), approvedAt: new Date().toISOString(), ...(opt.note ? { note: opt.note } : {}), changes: change, spec });
  writeFileSync(APPROVALS, `${JSON.stringify(book, null, 2)}\n`);
  printSpec(spec, hash);
  console.log(`\n✓ approval recorded in approval.json (revision ${spec.scope.revision}):\n  ${change.join('\n  ')}`);
} else if (cmd === 'doctor') {
  // [2026-12-03 10:32 PM Johnny Chu - Chu Hoàng Anh] DX-P1B — read-only health check of the dev setup; --json = one JSON object on stdout; exit 0 / 1 (fail) / 2 (usage)
  const { runDoctor, printDoctor } = await import('./doctor.mjs');
  const env = { ...process.env };
  process.env.OTEL_SDK_DISABLED = 'true';
  const rep = await runDoctor({
    env,
    status: async () => { const { spec, hash } = await mockupSpec(); const last = readApprovals().approvals.at(-1); return { revision: spec.scope.revision, approved: isApproved(last, spec), lastApproval: last ?? null }; },
    modules: async () => (await moduleReports()).map(({ folder, report, lock }) => ({ folder, ok: report.ok, errors: report.errors,
      pending: !lock ? 'found, not installed' : lock.version !== report.manifest?.version ? `folder ${report.manifest?.version}, installed ${lock.version} — not loaded until installed again`
        : lock.hash !== report.hash ? 'code changed since install — not loaded until installed again' : null })),
  });
  if (opt.json) process.stdout.write(`${JSON.stringify(rep)}\n`); else printDoctor(rep);
  // exitCode, not exit(): on Windows process.exit() while sockets are still closing aborts in libuv (exit 127 instead of the documented code)
  process.exitCode = rep.ok ? 0 : 1;
} else if (cmd === 'dev' && opt.watch && process.env.PA_WATCH_CHILD !== '1') {
  // [2026-12-03 10:32 PM Johnny Chu - Chu Hoàng Anh] DX-P1B — safe restart (spec §7: restart before HMR): Node's own watch mode re-runs `dev` when the app folder or a built
  //   package changes. Each start re-checks approval, applies additive migrations, re-checks module hashes; committed data is never touched.
  const { spawn } = await import('node:child_process');
  const pkgs = ['contracts', 'platform', 'module-sdk', 'web-shell'].map((p) => path.join(coreRoot, 'packages', p, 'dist')).filter((p) => existsSync(p));
  const args = process.argv.slice(2).filter((a) => a !== '--watch');
  const child = spawn(process.execPath, [...[here, ...pkgs].flatMap((p) => ['--watch-path', p]), fileURLToPath(import.meta.url), ...args],
    { stdio: 'inherit', env: { ...process.env, PA_WATCH_CHILD: '1' } });
  console.log(`watching ${path.relative(process.cwd(), here) || '.'} + packages/*/dist — save a file to restart; Ctrl+C to stop`);
  const stop = () => child.kill('SIGTERM');
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  child.on('exit', (code) => process.exit(code ?? 0));
} else if (cmd === 'dev') {
  if (process.env.NODE_ENV === 'production') die(2, 'dev refuses NODE_ENV=production: this is a development server');
  // BEFORE any core module loads (the core reads env at load): the app session runs as a non-superuser role so RLS applies
  process.env.DB_SET_ROLE ??= 'pa_app';
  process.env.OTEL_SDK_DISABLED = 'true';
  const { spec, hash } = await mockupSpec().finally(() => { if (process.env.DATABASE_URL?.includes('preview.invalid')) delete process.env.DATABASE_URL; });
  const last = readApprovals().approvals.at(-1);
  if (!last) die(3, 'the mockup has not been approved yet', 'run `run.mjs preview`, look at it, then `run.mjs approve --by "<your name>"`');
  if (!isApproved(last, spec)) die(3, `the mockup changed after the last approval (${last.approvedAt}):\n  ${describeChange(last.spec, spec).join('\n  ')}`, 'review it with `run.mjs preview`, then approve again');
  const url = process.env.DATABASE_URL;
  if (!url) die(2, 'DATABASE_URL is not set', 'start PostgreSQL, e.g. docker run -d --name pa-pg -e POSTGRES_PASSWORD=dev -p 127.0.0.1:55600:5432 postgres:16-alpine, then DATABASE_URL=postgres://postgres:dev@127.0.0.1:55600/personal_assets_dev');
  const dbName = new URL(url).pathname.slice(1);
  if (!/(^|_)(dev|demo|test)(_|$)/.test(dbName)) die(2, `database "${dbName}" does not look like a development database`, 'use a database whose name contains _dev, _demo or _test (never a production database)');
  if (opt['create-db']) {
    const { createRequire } = await import('node:module');
    const { pathToFileURL } = await import('node:url');
    const pg = (await fromCore('pg')).default;
    const admin = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: '/postgres' }).toString() });
    // DX-P1B: same explanation + fix as `run.mjs doctor`
    await admin.connect().catch((e) => { const x = explainDbError(e, url); die(2, x.message, x.remedy); });
    const exists = (await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName])).rowCount > 0;
    if (!exists) await admin.query(`CREATE DATABASE "${dbName.replace(/"/g, '')}"`);
    await admin.end();
    console.log(`${exists ? '·' : '✓'} database ${dbName} ${exists ? 'already exists' : 'created'} (${ms()} ms)`);
  }
  const marks = { approvalCheckedMs: ms() };
  const { buildPersonalAssetsApp, readiness } = await import('./app.mjs').catch((e) => die(2, `cannot load the app: ${e.code ?? e.message}`, 'run `pnpm install && pnpm run build` at the repo root first'));
  let migrated = 0;
  const built = await buildPersonalAssetsApp({ web: true, log: () => { migrated += 1; } })
    .catch((e) => { const x = explainDbError(e, url); die(5, `start failed — ${x.message}`, `${x.remedy}\n  → full check: node examples/personal-assets/run.mjs doctor`); });
  marks.migratedSeededMs = ms();
  const port = Number(opt.port ?? 8141);
  await built.app.listen({ host: '127.0.0.1', port }).catch((e) => die(4, `port ${port}: ${e.code ?? e.message}`, 'free the port or pass --port <n>'));
  const ready = await readiness();
  marks.listeningMs = ms();
  if (!ready.ok) { console.error('✗ not ready:', ready.checks); await built.app.close(); process.exit(6); }
  const ev = { at: new Date().toISOString(), app: 'personal-assets', mockupHash: hash, approvedBy: last.approvedBy, approvedAt: last.approvedAt, url: `http://127.0.0.1:${port}/`, database: dbName, role: process.env.DB_SET_ROLE, seeded: built.seeded, migrationsLogLines: migrated, ready, ...marks, node: process.version, platform: process.platform };
  if (opt.evidence) writeFileSync(opt.evidence, `${JSON.stringify(ev, null, 2)}\n`);
  console.log(`✓ approved mockup ${hash.slice(0, 12)} (by ${last.approvedBy})`);
  console.log(`✓ migrations + workspace "demo"${built.seeded ? ` + ${built.seeded} demo assets` : ' (data kept, nothing re-seeded)'} (${marks.migratedSeededMs} ms)`);
  console.log(`✓ ready: ${Object.entries(ready.checks).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  console.log(`\nRUNNING APP (dev) in ${marks.listeningMs} ms: http://127.0.0.1:${port}/   ·   Ctrl+C to stop`);
  const stop = async () => { await built.app.close(); await built.db.destroy(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
} else if (cmd === 'modules') {
  // [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — drop-in modules: discover (read-only) → install (lock entry) → restart; enable / disable on the running app
  process.env.DATABASE_URL ??= 'postgres://no-database@modules.invalid/none'; // discover / install never connect
  process.env.OTEL_SDK_DISABLED = 'true';
  const sub = positionals[1] ?? 'discover';
  const { loader: L } = await import('./modules.mjs'); // DX-LOADER: the shared dev loader (@bizcity/module-sdk/dev-loader)
  const { Asset } = await import('./module.mjs');
  const appActions = [...Object.values(Asset.actions).map((a) => a.id), 'core.meta.screens', 'core.meta.menu', 'core.meta.about'];
  const show = (r) => {
    const lock = L.readLock().modules.find((x) => x.key === r.manifest?.key);
    console.log(`${r.ok ? '✓' : '✗'} ${path.relative(here, r.dir)}  ${r.manifest ? `${r.manifest.id}@${r.manifest.version}` : '(no valid manifest)'}${r.plan ? `  → ${r.plan.action}${r.plan.from ? ` from ${r.plan.from}` : ''}` : ''}${lock && r.hash && lock.hash !== r.hash && r.plan?.action === 'unchanged' ? '  ⚠ code changed since install' : ''}`);
    for (const e of r.errors) console.log(`    ✗ ${e}`);
    for (const w of r.warnings) console.log(`    ⚠ ${w}`);
  };
  if (sub === 'discover') {
    const reports = (await moduleReports()).map((x) => x.report);
    if (opt.json) console.log(JSON.stringify(reports));
    else { if (!reports.length) console.log(`no module folders in ${path.relative(process.cwd(), L.dir) || L.dir}`); reports.forEach(show); console.log(`\nNot checked here: ${reports[0]?.notChecked.join('; ') ?? ''}`); }
    process.exit(reports.every((r) => r.ok) ? 0 : 3);
  } else if (sub === 'install') {
    const key = positionals[2];
    if (!key) die(2, 'modules install <key>');
    const r = L.inspect(key, appActions);
    show(r);
    if (!r.ok) die(3, `${key} cannot be installed — fix the errors above (nothing was changed)`);
    console.log(`  plan: ${r.plan.action} ${r.manifest.id} ${r.plan.from ? `${r.plan.from} → ` : ''}${r.plan.to} · migrations ${r.plan.migrations.join(', ') || 'none'} · ${r.plan.actions.length} actions · permissions ${r.plan.permissions.join(', ') || 'none'} · code ${r.hash.slice(7, 19)}`);
    if (!opt['dry-run'] && !opt.by?.trim()) die(2, 'install needs --by "<your name>" (who reviewed and installs this code)');
    let res;
    try { res = L.install(key, { by: opt.by, appActionIds: appActions, dryRun: opt['dry-run'] }); } catch (e) { die(3, e.message); }
    if (res.outcome === 'dry-run') { console.log('  dry run: nothing written'); process.exit(0); }
    if (res.outcome === 'unchanged') { console.log(`  already installed with this exact code (${res.entry.installedBy}, ${res.entry.installedAt})`); process.exit(0); }
    console.log(`✓ ${key} recorded in modules.lock.json — restart the app (run.mjs dev) to apply: migrations, actions, screens`);
  } else if (sub === 'enable' || sub === 'disable') {
    const key = positionals[2];
    if (!key) die(2, `modules ${sub} <key> --note "<reason>"`);
    const base = (opt.url ?? 'http://127.0.0.1:8141').replace(/\/$/, '');
    const page = await fetch(`${base}/`).then((x) => x.text()).catch(() => die(2, `no running app at ${base}`, 'start it with run.mjs dev, or pass --url'));
    const devKey = /name="pa-key" content="(pa_[0-9a-f]+)"/.exec(page)?.[1];
    if (!devKey) die(2, 'could not read the dev key from the page (is this the personal-assets dev server?)');
    const res = await fetch(`${base}/api/v1/modules/${encodeURIComponent(key)}/${sub}`, { method: 'POST', headers: { 'x-api-key': devKey, 'content-type': 'application/json', 'idempotency-key': `cli-${sub}-${Date.now()}` },
      body: JSON.stringify({ reason: opt.note ?? `${sub} from run.mjs` }) }).then((x) => x.json());
    if (!res.ok) die(3, `${res.error.code}: ${res.error.message}`);
    console.log(`✓ ${key} ${res.data.enabled ? 'enabled' : 'disabled'} for workspace "demo" (data kept)`);
  } else die(2, `unknown: modules ${sub}`, 'modules discover | install <key> [--dry-run] --by "<name>" | enable <key> | disable <key>');
} else {
  console.log('usage: node examples/personal-assets/run.mjs <doctor [--json] | preview | status | approve --by "<name>" | dev [--create-db] [--watch] | modules discover | modules install <key> [--dry-run] --by "<name>" | modules enable|disable <key>>');
  process.exit(cmd === 'help' ? 0 : 2);
}
