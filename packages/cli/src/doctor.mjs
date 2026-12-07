// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 11:30 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 2 (ADR-0014 D1) — `bizcity doctor`: kiểm một APP (repo riêng, cài lõi từ gói) trước khi chạy / triển khai.
//   Hợp đồng check lấy nguyên của examples/personal-assets/doctor.mjs: { id, title, run(ctx) → { status: pass | warn | fail | skip, message, remedy? } }.
//   Check KHÔNG đổi gì: không migrate, không CREATE, không ghi sổ (module: installModules({ dryRun })). Check `ledger` theo LANES §6 FL-03b: sổ không đọc được = warn (KHÔNG phải pass),
//   thao tác rủi ro có bằng chứng cũ / thiếu = fail, không miễn được. App góp check qua package.json "bizcity": { "doctor": "./bizcity.doctor.mjs" } (export CHECKS, cùng hợp đồng).
//   `bizcity doctor --tim <từ khoá…>` gọi search() của tools/tim-loi.mjs trong bản mã open-silk (không viết lại).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** Thao tác rủi ro hỏi sổ lỗi (docs/trust/fl-nang-luc.json) — cùng danh sách với doctor của personal-assets. */
export const LEDGER_OPS = ['start', 'migrate.apply', 'module.upgrade', 'action.write'];

/** Bản mã nguồn open-silk: --core, OPENSILK_CORE_DIR, hoặc đi lên từ thư mục app / thư mục hiện tại. null = không có. */
export function findCoreDir(flags, env, from) {
  const ok = (d) => d && existsSync(path.join(d, 'tools', 'tim-loi.mjs')) && existsSync(path.join(d, 'packages'));
  for (const d of [flags.core, env.OPENSILK_CORE_DIR]) if (d) return ok(path.resolve(d)) ? path.resolve(d) : null;
  for (let d = path.resolve(from); ; d = path.dirname(d)) { if (ok(d)) return d; if (path.dirname(d) === d) return null; }
}

/** Lỗi PostgreSQL / mạng ⇒ nghĩa + việc cần làm (bản chung của explainDbError trong doctor personal-assets, không gợi ý lệnh của app mẫu). */
export function explainDbError(e, url) {
  let host = '?', db = '?';
  try { const u = new URL(url); host = `${u.hostname}:${u.port || 5432}`; db = u.pathname.slice(1); } catch { /* đã kiểm ở check env */ }
  const code = e?.code ?? '';
  if (['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'EAI_AGAIN'].includes(code)) return { message: `PostgreSQL is not reachable at ${host} (${code})`, remedy: 'start PostgreSQL or fix host / port in DATABASE_URL' };
  if (code === '28P01' || code === '28000') return { message: `PostgreSQL refused the login (${code}: wrong user or password)`, remedy: 'fix the user / password in DATABASE_URL' };
  if (code === '3D000') return { message: `database "${db}" does not exist`, remedy: 'create it (CREATE DATABASE …), then bizcity migrate apply' };
  if (code === 'SELF_SIGNED_CERT_IN_CHAIN' || /SSL/i.test(e?.message ?? '')) return { message: `TLS problem: ${e.message}`, remedy: 'fix sslmode in DATABASE_URL' };
  return { message: `${code ? `${code}: ` : ''}${e?.message ?? String(e)}`, remedy: 'check DATABASE_URL and that the database accepts connections' };
}

/** Một thao tác ⇒ biên nhận của tools/kiem-loi-da-gap.mjs trong bản mã open-silk. Bất kỳ trục trặc nào ⇒ 'unavailable' (không bao giờ là pass). */
export function ledgerOperation(coreDir, op) {
  const unavailable = (why) => ({ operation: op, search_status: 'unavailable', matched_cases: [], unresolved_blockers: [], gate: { blocked: false }, why });
  if (!coreDir) return unavailable('no open-silk checkout (pass --core <dir> or set OPENSILK_CORE_DIR)');
  try {
    const r = spawnSync(process.execPath, [path.join(coreDir, 'tools', 'kiem-loi-da-gap.mjs'), '--thao-tac', op], { cwd: coreDir, encoding: 'utf8', timeout: 30_000 });
    if (r.error || !r.stdout) return unavailable(r.error?.message ?? 'no output');
    const j = JSON.parse(r.stdout); return j.search_status ? { operation: op, ...j } : unavailable('unexpected output');
  } catch (e) { return unavailable(e.message); }
}

const vOf = (s) => s.replace(/[^0-9.]/g, '').split('.').map(Number);

/** Danh sách check của lõi, theo thứ tự (check sau đọc kết quả check trước qua ctx). */
export const CHECKS = [
  { id: 'node', title: 'Node.js version', run: (ctx) => {
    const want = ctx.corePkg?.engines?.node ?? '>=22.12';
    const [maj, min] = vOf(process.versions.node); const [wm, wn] = vOf(want);
    return maj > wm || (maj === wm && min >= (wn ?? 0)) ? { status: 'pass', message: `node ${process.versions.node} (needs ${want})` }
      : { status: 'fail', message: `node ${process.versions.node} is older than ${want}`, remedy: 'install Node.js 22 LTS or newer' };
  } },
  { id: 'core', title: 'Core installed for the app', run: (ctx) => {
    if (!ctx.corePkg) return { status: 'fail', message: `@bizcity/server is not installed for ${ctx.app}`, remedy: 'pnpm install in the app folder' };
    return { status: 'pass', message: `@bizcity/server ${ctx.corePkg.version}` };
  } },
  { id: 'env', title: 'DATABASE_URL', run: (ctx) => {
    const url = ctx.env.DATABASE_URL?.trim();
    if (!url) return { status: 'fail', message: 'DATABASE_URL is not set', remedy: 'set DATABASE_URL to the database of this app — the runner never falls back to a default database' };
    let u; try { u = new URL(url); } catch { return { status: 'fail', message: 'DATABASE_URL is not a valid URL', remedy: 'postgres://<user>:<password>@<host>:<port>/<database>' }; }
    if (!/^postgres(ql)?:$/.test(u.protocol)) return { status: 'fail', message: `DATABASE_URL protocol ${u.protocol} (need postgres:)`, remedy: 'postgres://<user>:<password>@<host>:<port>/<database>' };
    ctx.urlOk = true;
    return { status: 'pass', message: `${u.hostname}:${u.port || 5432}/${u.pathname.slice(1)}` };
  } },
  { id: 'app', title: 'App modules load', run: async (ctx) => {
    if (!ctx.urlOk) return { status: 'skip', message: 'needs DATABASE_URL (the module SDK reads the core configuration when it loads)' };
    if (!ctx.corePkg) return { status: 'skip', message: 'needs the core' };
    try {
      const app = await ctx.loadApp();
      ctx.mods = app.modules; ctx.migrations = app.migrations;
      return { status: 'pass', message: `${app.modules.length} module(s): ${app.modules.map((m) => `${m.manifest.key}@${m.manifest.version}`).join(', ') || '—'}` };
    } catch (e) {
      if (e?.name === 'EnvError') return { status: 'fail', message: `core configuration: ${e.message}`, remedy: 'set the environment variables named above' };
      return { status: 'fail', message: `cannot load the app modules: ${e?.message ?? e}`, remedy: 'export { modules, migrations } from ./modules.mjs (or package.json "bizcity.modules")' };
    }
  } },
  { id: 'db', title: 'PostgreSQL reachable', run: async (ctx) => {
    if (!ctx.urlOk) return { status: 'skip', message: 'needs a valid DATABASE_URL' };
    const pg = (await import('pg')).default;
    const c = new pg.Client({ connectionString: ctx.env.DATABASE_URL, connectionTimeoutMillis: 3000 });
    try {
      await c.connect();
      const r = (await c.query("SELECT current_setting('server_version_num')::int AS v, current_user AS u, (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS su")).rows[0];
      ctx.client = c;
      return r.v >= 160000 ? { status: 'pass', message: `PostgreSQL ${Math.floor(r.v / 10000)} as ${r.u}${r.su ? ' (superuser)' : ''}` }
        : { status: 'warn', message: `PostgreSQL ${Math.floor(r.v / 10000)} — tested on 16`, remedy: 'use PostgreSQL 16 or newer' };
    } catch (e) { await c.end().catch(() => {}); return { status: 'fail', ...explainDbError(e, ctx.env.DATABASE_URL) }; }
  } },
  { id: 'role', title: 'App runs without bypassing row-level security', run: async (ctx) => {
    if (!ctx.client) return { status: 'skip', message: 'needs the database' };
    const role = ctx.env.DB_SET_ROLE?.trim() || ctx.env.APP_RUNTIME_ROLE?.trim();
    if (!role) {
      const me = (await ctx.client.query('SELECT current_user AS u, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user')).rows[0];
      return me.rolsuper || me.rolbypassrls ? { status: 'fail', message: `no DB_SET_ROLE: the app would run as ${me.u}, which bypasses row-level security`, remedy: 'bizcity migrate apply with APP_RUNTIME_ROLE=<role>, then start the app with DB_SET_ROLE=<role>' }
        : { status: 'warn', message: `no DB_SET_ROLE: the app runs as the login role ${me.u}`, remedy: 'run with a dedicated runtime role (APP_RUNTIME_ROLE at migrate, DB_SET_ROLE at start)' };
    }
    const r = (await ctx.client.query('SELECT rolsuper, rolbypassrls, rolcreaterole FROM pg_roles WHERE rolname = $1', [role])).rows[0];
    if (!r) return { status: 'fail', message: `runtime role ${role} does not exist`, remedy: `bizcity migrate apply with APP_RUNTIME_ROLE=${role} creates it` };
    if (r.rolsuper || r.rolbypassrls || r.rolcreaterole) return { status: 'fail', message: `runtime role ${role} is privileged (${[r.rolsuper && 'SUPERUSER', r.rolbypassrls && 'BYPASSRLS', r.rolcreaterole && 'CREATEROLE'].filter(Boolean).join(', ')}) — tenants would not be isolated`, remedy: 'use a NOLOGIN role without SUPERUSER / BYPASSRLS / CREATEROLE (APP_RUNTIME_ROLE creates one)' };
    return { status: 'pass', message: `app session runs as ${role} (no superuser, no RLS bypass)` };
  } },
  { id: 'migrations', title: 'Schema migrations', run: async (ctx) => {
    if (!ctx.client || !ctx.mods) return { status: 'skip', message: 'needs the database and the app modules' };
    try {
      const p = await (await ctx.server()).pendingMigrationFiles({ migrations: ctx.migrations });
      ctx.schemaOk = p.length === 0;
      return p.length ? { status: 'warn', message: `${p.length} migration(s) not applied (${p.slice(0, 3).join(', ')}${p.length > 3 ? ', …' : ''}) — the app will not be ready`, remedy: 'bizcity migrate plan, then bizcity migrate apply (migration role)' }
        : { status: 'pass', message: 'core + app schema up to date' };
    } catch (e) { return { status: 'fail', message: `${e.code ? `${e.code}: ` : ''}${e.message}`, remedy: 'an applied migration file was changed — restore it; never edit applied migrations' }; }
  } },
  { id: 'modules', title: 'Modules installed with matching code', run: async (ctx) => {
    if (!ctx.schemaOk) return { status: 'skip', message: 'needs an up-to-date schema' };
    const policy = ctx.env.NODE_ENV === 'production' ? 'production' : 'dev';
    const rep = await (await ctx.server()).installModules(ctx.mods, { by: 'doctor', policy, dryRun: true });
    if (rep.errors.length) return { status: 'fail', message: rep.errors.join(' · '), remedy: 'fix the module (production: a changed module needs a new version), then bizcity module install' };
    const todo = (rep.planned ?? []).filter((p) => p.step !== 'unchanged');
    if (todo.length) return { status: 'warn', message: `not installed as is: ${todo.map((p) => `${p.key} (${p.step})`).join(', ')} — production will not load them`, remedy: 'bizcity module install --dry-run, then bizcity module install' };
    return { status: 'pass', message: `${(rep.planned ?? []).length} module(s) installed, code unchanged (${policy})` };
  } },
  // [2026-12-08 11:30 PM Johnny Chu - Chu Hoàng Anh] FL-03b (LANES §6) — nhấc nguyên check `ledger` của doctor personal-assets: CHỈ ĐỌC sổ cục bộ của bản mã open-silk, không mạng
  { id: 'ledger', title: 'Known failures for the risky operations (Failure Ledger)', run: async (ctx) => {
    const out = LEDGER_OPS.map((op) => ledgerOperation(ctx.coreDir, op));
    const off = out.filter((r) => r.search_status === 'unavailable');
    if (off.length) return { status: 'warn', message: `failure ledger unavailable (${off.map((r) => r.operation).join(', ')}: ${off[0].why}) — degraded, this is NOT a pass`, remedy: 'pass --core <open-silk checkout> or set OPENSILK_CORE_DIR so that tools/kiem-loi-da-gap.mjs and docs/trust/fl-nang-luc.json are readable' };
    const blocked = out.filter((r) => r.gate?.blocked);
    if (blocked.length) return { status: 'fail', message: blocked.map((r) => `${r.operation}: ${r.unresolved_blockers.map((b) => `${b.failureId} ${b.text}`).join('; ')}`).join(' · '),
      remedy: 'a lesson relevant to a risky operation has stale or missing evidence and this cannot be waived — re-run the evidence (node tools/trust-scoreboard.mjs --run) or name the full test path in docs/LOI-DA-GAP.md, then re-run doctor' };
    const line = (r) => `${r.operation}: ${r.search_status === 'no_match' ? 'no lesson matched (not proof of safety)' : `${r.matched_cases.length} lesson(s), ${r.matched_cases.filter((c) => c.evidenceState === 'usable').length} verified`}`;
    return { status: 'pass', message: out.map(line).join(' · ') };
  } },
];

/** Chạy check lõi rồi check của app (nếu khai). Check ném ⇒ fail "check crashed", không làm sập doctor. */
export async function runDoctor(ctx, extra = []) {
  const results = [];
  try {
    for (const c of [...CHECKS, ...extra]) {
      const t = performance.now();
      let r; try { r = await c.run(ctx); } catch (e) { r = { status: 'fail', message: `check crashed: ${e?.message ?? e}`, remedy: 'report this — the check itself failed' }; }
      if (!['pass', 'warn', 'fail', 'skip'].includes(r?.status)) r = { status: 'fail', message: `check returned status ${JSON.stringify(r?.status)}`, remedy: 'a check must return pass | warn | fail | skip' };
      results.push({ id: c.id, title: c.title, ...r, ms: Math.round(performance.now() - t) });
    }
  } finally { await ctx.client?.end().catch(() => {}); }
  const count = (s) => results.filter((r) => r.status === s).length;
  return { ok: count('fail') === 0, summary: { pass: count('pass'), warn: count('warn'), fail: count('fail'), skip: count('skip') }, checks: results };
}

export function printDoctor(rep) {
  const mark = { pass: '✓', warn: '⚠', fail: '✗', skip: '·' };
  const lines = [];
  for (const r of rep.checks) { lines.push(`${mark[r.status]} ${r.title}: ${r.message}`); if (r.remedy && r.status !== 'pass') lines.push(`    → ${r.remedy}`); }
  lines.push('', `${rep.summary.pass} pass · ${rep.summary.warn} warn · ${rep.summary.fail} fail · ${rep.summary.skip} skip — ${rep.ok ? 'OK' : 'fix the ✗ lines first'}`);
  return lines.join('\n');
}

/** `doctor --tim`: cùng kết quả với `node tools/tim-loi.mjs <từ khoá…> --json` (gọi search() / buildIndex() của chính công cụ đó). */
export async function tim(coreDir, words, limit = 20) {
  const T = await import(pathToFileURL(path.join(coreDir, 'tools', 'tim-loi.mjs')).href);
  let head = null;
  const g = spawnSync('git', ['-C', coreDir, 'rev-parse', '--short=8', 'HEAD'], { encoding: 'utf8' });
  if (g.status === 0) head = g.stdout.trim() || null;
  return { tool: 'tools/tim-loi.mjs', version: T.VERSION, core_head: head, query: words.join(' '), ...T.search(T.buildIndex(coreDir), words, { limit }) };
}

/** package.json của @bizcity/server mà app đã cài (đi lên từ thư mục app). */
export function corePkgOf(dir) {
  for (let d = dir; ; d = path.dirname(d)) {
    const pj = path.join(d, 'node_modules', '@bizcity', 'server', 'package.json');
    if (existsSync(pj)) return JSON.parse(readFileSync(pj, 'utf8'));
    if (path.dirname(d) === d) return null;
  }
}
