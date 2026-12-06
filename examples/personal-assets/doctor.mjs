// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 10:32 PM Johnny Chu - Chu Hoàng Anh] DX-P1B — doctor for the personal-assets sample: every check says what is wrong, why, and the exact command that fixes it.
/**
 *   node examples/personal-assets/run.mjs doctor            human report (no colours)
 *   node examples/personal-assets/run.mjs doctor --json     ONE JSON object on stdout, nothing else
 * Exit code: 0 = no failure (warnings allowed) · 1 = at least one failure · 2 = wrong usage.
 *
 * A check is a plain object { id, title, run(ctx) → { status: 'pass' | 'warn' | 'fail' | 'skip', message, remedy? } } so the generic `bizcity doctor`
 * (PHASE-005 S005-BX-2, lane R) can lift the list as is. Checks never change anything: no migration, no CREATE, no write.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { coreRoot } from './core.mjs'; // TPL-5: the core is located by core.mjs

const here = path.dirname(fileURLToPath(import.meta.url));
const root = coreRoot;
const DEV_DB = /(^|_)(dev|demo|test)(_|$)/;
/** Operations the failure ledger is asked about (docs/trust/fl-nang-luc.json). */
export const LEDGER_OPS = ['start', 'migrate.apply', 'module.upgrade', 'action.write'];
/** One operation → the tool's receipt fragment. Local, read-only, bounded; any problem ⇒ 'unavailable' (never a pass). */
function ledgerOperation(op) {
  const unavailable = (why) => ({ operation: op, search_status: 'unavailable', matched_cases: [], unresolved_blockers: [], gate: { blocked: false }, why });
  try {
    const r = spawnSync(process.execPath, [path.join(root, 'tools/kiem-loi-da-gap.mjs'), '--thao-tac', op], { cwd: root, encoding: 'utf8', timeout: 30000 });
    if (r.error || !r.stdout) return unavailable(r.error?.message ?? 'no output');
    const j = JSON.parse(r.stdout); return j.search_status ? { operation: op, ...j } : unavailable('unexpected output');
  } catch (e) { return unavailable(e.message); }
}
export const PORTS = { preview: 8140, app: 8141 };

/** PostgreSQL / network error ⇒ what it means + the command that fixes it. Shared by doctor and `run.mjs dev`. */
export function explainDbError(e, url) {
  let host = '?', db = '?';
  try { const u = new URL(url); host = `${u.hostname}:${u.port || 5432}`; db = u.pathname.slice(1); } catch { /* url checked elsewhere */ }
  const code = e?.code ?? '';
  if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'ETIMEDOUT' || code === 'EAI_AGAIN') return {
    message: `PostgreSQL is not reachable at ${host} (${code})`,
    remedy: `start it, e.g. docker run -d --name pa-pg -e POSTGRES_PASSWORD=dev -p 127.0.0.1:55600:5432 postgres:16-alpine — then DATABASE_URL=postgres://postgres:dev@127.0.0.1:55600/personal_assets_dev` };
  if (code === '28P01' || code === '28000') return { message: `PostgreSQL refused the login (${code}: wrong user or password)`, remedy: 'fix the user / password in DATABASE_URL (examples/personal-assets/.env)' };
  if (code === '3D000') return { message: `database "${db}" does not exist`, remedy: 'node examples/personal-assets/run.mjs dev --create-db   (creates it, then migrates)' };
  if (code === '42501') return { message: `permission denied (${e.message})`, remedy: 'the login role in DATABASE_URL needs CREATE on the database for migrations (dev: use the database owner)' };
  if (code === 'SELF_SIGNED_CERT_IN_CHAIN' || /SSL/i.test(e?.message ?? '')) return { message: `TLS problem: ${e.message}`, remedy: 'for a local dev database add ?sslmode=disable to DATABASE_URL' };
  return { message: `${code ? `${code}: ` : ''}${e?.message ?? String(e)}`, remedy: 'run node examples/personal-assets/run.mjs doctor for a full check' };
}

const pgModule = async () => (await import(pathToFileURL(createRequire(path.join(root, 'packages', 'platform', 'package.json')).resolve('pg')).href)).default;
const newest = (dir, filter) => {
  let t = 0;
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (filter(e.name)) t = Math.max(t, statSync(p).mtimeMs); } };
  if (existsSync(dir)) walk(dir);
  return t;
};
const portFree = (port) => new Promise((ok) => { const s = net.createServer().once('error', () => ok(false)).once('listening', () => s.close(() => ok(true))).listen(port, '127.0.0.1'); });

export const CHECKS = [
  { id: 'node', title: 'Node.js version', run: () => {
    const want = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).engines?.node ?? '>=22.12';
    const [maj, min] = process.versions.node.split('.').map(Number);
    const [wm, wn] = want.replace(/[^0-9.]/g, '').split('.').map(Number);
    return maj > wm || (maj === wm && min >= (wn ?? 0)) ? { status: 'pass', message: `node ${process.versions.node} (needs ${want})` }
      : { status: 'fail', message: `node ${process.versions.node} is older than ${want}`, remedy: 'install Node.js 22 LTS or newer (https://nodejs.org)' };
  } },
  { id: 'pnpm', title: 'pnpm', run: () => {
    const want = (JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).packageManager ?? '').replace(/^pnpm@/, '');
    // one command string (no separate args with shell: true — Node DEP0190); the shell is needed on Windows for pnpm.cmd
    const r = spawnSync('pnpm --version', { encoding: 'utf8', shell: true });
    if (r.status !== 0) return { status: 'fail', message: 'pnpm not found', remedy: `corepack enable && corepack prepare pnpm@${want || '9'} --activate` };
    const have = r.stdout.trim();
    return have.split('.')[0] === want.split('.')[0] ? { status: 'pass', message: `pnpm ${have}` } : { status: 'warn', message: `pnpm ${have}, repo pins ${want}`, remedy: `corepack prepare pnpm@${want} --activate` };
  } },
  { id: 'deps', title: 'Dependencies installed', run: () => {
    const react = path.join(root, 'node_modules', '.pnpm', 'react@18.3.1', 'node_modules', 'react', 'umd', 'react.development.js');
    if (!existsSync(path.join(root, 'node_modules'))) return { status: 'fail', message: 'node_modules missing', remedy: 'pnpm install --frozen-lockfile' };
    if (!existsSync(react)) return { status: 'fail', message: 'React 18.3.1 (UMD, used by the page) not installed', remedy: 'pnpm install --frozen-lockfile' };
    return { status: 'pass', message: 'node_modules present' };
  } },
  { id: 'build', title: 'Packages built and up to date', run: () => {
    const stale = []; const missing = [];
    for (const p of readdirSync(path.join(root, 'packages'))) {
      const src = path.join(root, 'packages', p, 'src'); const dist = path.join(root, 'packages', p, 'dist');
      if (!existsSync(src)) continue;
      if (!existsSync(dist)) { missing.push(p); continue; }
      if (newest(src, (n) => /\.tsx?$/.test(n)) > newest(dist, (n) => n.endsWith('.js')) + 1000) stale.push(p);
    }
    if (missing.length) return { status: 'fail', message: `not built: ${missing.join(', ')}`, remedy: 'pnpm run build' };
    if (stale.length) return { status: 'warn', message: `dist older than src: ${stale.join(', ')} (the app would run old code)`, remedy: 'pnpm run build' };
    return { status: 'pass', message: 'every package has a dist newer than its src' };
  } },
  { id: 'env', title: 'DATABASE_URL', run: (ctx) => {
    const url = ctx.env.DATABASE_URL;
    if (!url) return { status: 'fail', message: 'DATABASE_URL is not set', remedy: 'cp examples/personal-assets/.env.example examples/personal-assets/.env   (then edit it)' };
    let u; try { u = new URL(url); } catch { return { status: 'fail', message: 'DATABASE_URL is not a valid URL', remedy: 'postgres://<user>:<password>@<host>:<port>/<name>_dev' }; }
    if (!/^postgres(ql)?:$/.test(u.protocol)) return { status: 'fail', message: `DATABASE_URL protocol ${u.protocol} (need postgres:)`, remedy: 'postgres://<user>:<password>@<host>:<port>/<name>_dev' };
    const db = u.pathname.slice(1);
    if (!DEV_DB.test(db)) return { status: 'fail', message: `database "${db}" does not look like a development database`, remedy: 'use a name containing _dev, _demo or _test — never a production database' };
    ctx.dbOk = true;
    return { status: 'pass', message: `${u.hostname}:${u.port || 5432}/${db}${ctx.env.PA_ENV_FILE ? ` (from ${ctx.env.PA_ENV_FILE})` : ''}` };
  } },
  { id: 'db', title: 'PostgreSQL reachable', run: async (ctx) => {
    if (!ctx.dbOk) return { status: 'skip', message: 'needs a valid DATABASE_URL' };
    const pg = await pgModule();
    const c = new pg.Client({ connectionString: ctx.env.DATABASE_URL, connectionTimeoutMillis: 3000 });
    try {
      await c.connect();
      const r = (await c.query('SELECT current_setting(\'server_version_num\')::int AS v, current_user AS u, (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS su')).rows[0];
      ctx.client = c; ctx.dbUser = r;
      return r.v >= 160000 ? { status: 'pass', message: `PostgreSQL ${Math.floor(r.v / 10000)} as ${r.u}${r.su ? ' (superuser)' : ''}` }
        : { status: 'warn', message: `PostgreSQL ${Math.floor(r.v / 10000)} — tested on 16`, remedy: 'use postgres:16 or newer' };
    } catch (e) { await c.end().catch(() => {}); ctx.dbErr = e; const x = explainDbError(e, ctx.env.DATABASE_URL); return { status: e.code === '3D000' ? 'warn' : 'fail', ...x }; }
  } },
  { id: 'role', title: 'App runs without bypassing row-level security', run: async (ctx) => {
    if (!ctx.client) return { status: 'skip', message: 'needs the database' };
    const role = ctx.env.DB_SET_ROLE ?? 'pa_app';
    const r = (await ctx.client.query('SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = $1', [role])).rows[0];
    if (!r) return { status: 'warn', message: `role ${role} does not exist yet`, remedy: '`run.mjs dev` creates it (NOLOGIN, no superuser, no RLS bypass) on first start' };
    if (r.rolsuper || r.rolbypassrls) return { status: 'fail', message: `role ${role} can bypass RLS — workspaces would not be isolated`, remedy: `set DB_SET_ROLE to a role without SUPERUSER / BYPASSRLS (default pa_app)` };
    return { status: 'pass', message: `app session runs as ${role} (no superuser, no RLS bypass)` };
  } },
  { id: 'migrations', title: 'Schema migrations', run: async (ctx) => {
    if (!ctx.client) return { status: 'skip', message: 'needs the database' };
    const { pendingMigrations } = await import(pathToFileURL(path.join(root, 'packages', 'platform', 'dist', 'db', 'migrate.js')).href);
    const { PLATFORM_MIGRATIONS_DIR } = await import(pathToFileURL(path.join(root, 'packages', 'platform', 'dist', 'db', 'paths.js')).href);
    const p = await pendingMigrations(ctx.client, { sources: [{ name: 'core', dir: PLATFORM_MIGRATIONS_DIR }, { name: 'personal-assets', dir: path.join(here, 'migrations') }] });
    return p.length ? { status: 'warn', message: `${p.length} migration(s) not applied yet (${p.slice(0, 3).join(', ')}${p.length > 3 ? ', …' : ''})`, remedy: '`run.mjs dev` applies them on start (additive only); review them first if this is a shared database' }
      : { status: 'pass', message: 'core + app schema up to date' };
  } },
  { id: 'approval', title: 'Mockup approved', run: async (ctx) => {
    const s = ctx.status ? await ctx.status() : null;
    if (!s) return { status: 'skip', message: 'not available' };
    if (!s.lastApproval) return { status: 'warn', message: 'the mockup has never been approved — `dev` will refuse to start', remedy: 'node examples/personal-assets/run.mjs preview   then   run.mjs approve --by "<your name>"' };
    return s.approved ? { status: 'pass', message: `revision ${s.revision} approved by ${s.lastApproval.approvedBy}` }
      : { status: 'warn', message: 'the mockup changed after the last approval — `dev` will refuse to start', remedy: 'run.mjs status (shows what changed), then run.mjs preview and run.mjs approve --by "<your name>"' };
  } },
  { id: 'modules', title: 'Drop-in modules', run: async (ctx) => {
    const r = ctx.modules ? await ctx.modules() : null;
    if (!r) return { status: 'skip', message: 'not available' };
    if (!r.length) return { status: 'pass', message: 'no module folders' };
    const bad = r.filter((x) => !x.ok); const pending = r.filter((x) => x.ok && x.pending);
    if (bad.length) return { status: 'fail', message: bad.map((x) => `${x.folder}: ${x.errors[0]}`).join(' · '), remedy: 'run.mjs modules discover (full list of problems per folder)' };
    if (pending.length) return { status: 'warn', message: pending.map((x) => `${x.folder}: ${x.pending}`).join(' · '), remedy: pending.map((x) => `run.mjs modules install ${x.folder} --dry-run, then --by "<name>"`).join(' · ') };
    return { status: 'pass', message: `${r.length} module(s), all installed with matching code` };
  } },
  // [2026-12-06 08:20 PM Johnny Chu - Chu Hoàng Anh] FL-03b — Failure Ledger gắn vào UAR (Canon FL §8): trước thao tác nhạy rủi ro, tra bài học đã biết của đúng thao tác đó.
  //   CHỈ ĐỌC sổ cục bộ, không mạng, không đụng start / ready. Sổ không đọc được = 'warn' (degraded, KHÔNG phải pass). Thao tác rủi ro có bằng chứng cũ / thiếu = 'fail', không miễn được.
  //   Danh sách check này là hợp đồng để `bizcity doctor` chung (lane R) nhấc nguyên.
  { id: 'ledger', title: 'Known failures for the risky operations (Failure Ledger)', run: async (ctx) => {
    const run = ctx.ledger ?? ledgerOperation;
    const out = []; for (const op of LEDGER_OPS) out.push(await run(op));
    const off = out.filter((r) => r.search_status === 'unavailable');
    if (off.length) return { status: 'warn', message: 'failure ledger unavailable (' + off.map((r) => r.operation).join(', ') + ') — degraded, this is NOT a pass', remedy: 'run from the open-silk checkout so that tools/kiem-loi-da-gap.mjs and docs/trust/fl-nang-luc.json are readable' };
    const blocked = out.filter((r) => r.gate?.blocked);
    if (blocked.length) return { status: 'fail', message: blocked.map((r) => r.operation + ': ' + r.unresolved_blockers.map((b) => b.failureId + ' ' + b.text).join('; ')).join(' · '),
      remedy: 'a lesson relevant to a risky operation has stale or missing evidence and this cannot be waived — re-run the evidence (node tools/trust-scoreboard.mjs --run) or name the full test path in docs/LOI-DA-GAP.md, then re-run doctor' };
    const line = (r) => r.operation + ': ' + (r.search_status === 'no_match' ? 'no lesson matched (not proof of safety)' : r.matched_cases.length + ' lesson(s), ' + r.matched_cases.filter((c) => c.evidenceState === 'usable').length + ' verified');
    return { status: 'pass', message: out.map(line).join(' · ') };
  } },
  { id: 'ports', title: 'Ports 8140 (mockup) / 8141 (app)', run: async () => {
    const out = [];
    for (const [name, port] of Object.entries(PORTS)) {
      if (await portFree(port)) { out.push(`${port} free`); continue; }
      const ours = await fetch(`http://127.0.0.1:${port}/${name === 'app' ? 'api/v1/system/health/ready' : ''}`, { signal: AbortSignal.timeout(1500) })
        .then(async (x) => (name === 'app' ? 'checks' in (await x.json()) : (await x.text()).includes('pa-mode'))).catch(() => false);
      if (!ours) return { status: 'warn', message: `port ${port} (${name}) is used by another program`, remedy: `stop it, or pass --port <n> to run.mjs ${name === 'app' ? 'dev' : 'preview'}` };
      out.push(`${port} already serving the ${name === 'app' ? 'app' : 'mockup'}`);
    }
    return { status: 'pass', message: out.join(' · ') };
  } },
  { id: 'browser', title: 'Browser for the automated browser check', run: () => {
    const found = [process.env.EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
    return found ? { status: 'pass', message: path.basename(found) } : { status: 'warn', message: 'no Edge / Chrome found: test/browser-check.mjs will SKIP (a skip is not a pass)', remedy: 'install Chrome or Edge, or set EDGE=<path to the browser>' };
  } },
];

/** Run every check in order. `ctx.status` / `ctx.modules` are supplied by run.mjs (they need the app's declarations). */
export async function runDoctor(ctx) {
  const results = [];
  try {
    for (const c of CHECKS) {
      const t = performance.now();
      let r; try { r = await c.run(ctx); } catch (e) { r = { status: 'fail', message: `check crashed: ${e.message}`, remedy: 'report this — the doctor itself failed' }; }
      results.push({ id: c.id, title: c.title, ...r, ms: Math.round(performance.now() - t) });
    }
  } finally { await ctx.client?.end().catch(() => {}); }
  const count = (s) => results.filter((r) => r.status === s).length;
  return { ok: count('fail') === 0, summary: { pass: count('pass'), warn: count('warn'), fail: count('fail'), skip: count('skip') }, checks: results };
}

export function printDoctor(rep, log = console.log) {
  const mark = { pass: '✓', warn: '⚠', fail: '✗', skip: '·' };
  for (const r of rep.checks) {
    log(`${mark[r.status]} ${r.title}: ${r.message}`);
    if (r.remedy && r.status !== 'pass') log(`    → ${r.remedy}`);
  }
  log(`\n${rep.summary.pass} pass · ${rep.summary.warn} warn · ${rep.summary.fail} fail · ${rep.summary.skip} skip — ${rep.ok ? 'OK to run' : 'fix the ✗ lines first'}`);
}
