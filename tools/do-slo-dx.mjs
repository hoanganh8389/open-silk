#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-05 05:11 PM Johnny Chu - Chu Hoàng Anh] DX-SLO — đo SLO DX/AX đúng chuẩn đặc tả §11 + chiến lược Agent-Centric §6: "clone sạch → app chạy thật + một lần ghi" lặp n lần,
//   lạnh / ấm tách riêng, theo từng bước, lần hỏng nằm trong mẫu số, p50 / p95 chỉ khi đủ mẫu; kết quả thành số đo (actuals) cho bảng chỉ số
//   bizcity_adoption_scoreboard@1 (ZF03 thời gian tới app mẫu đầu tiên, ZF04 tỷ lệ chạy lần đầu thành công). Không tốn token API.
/**
 *   node tools/do-slo-dx.mjs run --n 10 --profile windows-dev|linux-ref --cache cold|warm --db postgres://<user>:<pw>@127.0.0.1:<port>/postgres
 *        [--ref HEAD] [--template minimal-app] [--out <dir>] [--keep] [--dry-run]
 *   node tools/do-slo-dx.mjs report --out <dir> [--actuals <out.json>] [--catalog <bizcity-platform docs/standard/metrics/opensilk-agent-adoption.json>]
 *
 * One run: git clone → pnpm install --frozen-lockfile → pnpm run build → templates create <template> (ngoài repo) → run.mjs dev --create-db (đến khi /health/ready 200)
 *          → smoke: một lần ghi thật qua API + đọc lại. Bất kỳ bước hỏng ⇒ dừng, ghi bước hỏng. Mã thoát 3221226505 (Windows, L-160) ⇒ `invalid` kèm lý do.
 * cold = kho pnpm MỚI (tải lại phụ thuộc, tính cả thời gian mạng); warm = kho pnpm mặc định của máy. Hồ sơ phải khớp hệ điều hành (windows-dev ⇔ win32, linux-ref ⇔ linux).
 * Đo trên CSDL thử dùng một lần `slo_<id>_dev` (tạo bằng run.mjs --create-db, xoá sau khi xong). Không chạm CSDL nào khác.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PROFILES = { 'windows-dev': 'win32', 'linux-ref': 'linux' };
export const STEPS = ['clone', 'install', 'build', 'create', 'start', 'smoke'];
/** Windows native crash (open-silk LOI-DA-GAP L-160): `invalid`, không phải lỗi của bản mã đang đo. */
export const WIN_NATIVE_CRASH = 3221226505;
/** Từ mức này mới được `pass` / `miss` ở bảng chỉ số (cùng ngưỡng với SilkBench); p95 chỉ công bố từ MIN_P95. */
export const CHECKPOINT_RUNS = 10;
export const MIN_P95 = 20;

// ── thống kê (thuần, test được) ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Phân vị theo hạng gần nhất (nearest-rank): không nội suy ra số chưa từng đo. */
export function percentile(xs, p) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}
const round1 = (x) => Math.round(x * 10) / 10;

/**
 * Tóm tắt một nhóm lần chạy (cùng hồ sơ + cùng chế độ cache). Lần `invalid` không tính (kèm lý do, đếm riêng);
 * lần hỏng NẰM trong mẫu số của tỷ lệ thành công (R-SB-6).
 */
export function summarizeRuns(runs) {
  const invalid = runs.filter((r) => r.outcome === 'invalid');
  const valid = runs.filter((r) => r.outcome !== 'invalid');
  const ok = valid.filter((r) => r.outcome === 'ok');
  const totals = ok.map((r) => r.totalMs);
  const step = (name) => ok.map((r) => r.stepsMs[name]).filter((x) => typeof x === 'number');
  const failedAt = {};
  for (const r of valid.filter((x) => x.outcome === 'failed')) failedAt[r.failedStep] = (failedAt[r.failedStep] ?? 0) + 1;
  return {
    runs: runs.length, invalid: invalid.length, valid: valid.length, ok: ok.length, failed: valid.length - ok.length, failedAt,
    successRate: valid.length ? { numerator: ok.length, denominator: valid.length, percent: round1((100 * ok.length) / valid.length) } : null,
    totalMs: { median: percentile(totals, 50), p95: totals.length >= MIN_P95 ? percentile(totals, 95) : null, min: totals.length ? Math.min(...totals) : null, max: totals.length ? Math.max(...totals) : null },
    stepMedianMs: Object.fromEntries(STEPS.map((n) => [n, percentile(step(n), 50)])),
    invalidReasons: [...new Set(invalid.map((r) => r.invalidReason))],
  };
}

/**
 * Số đo cho bảng chỉ số (bizcity_adoption_scoreboard@1/actuals). Trạng thái: `unknown` nếu chưa đủ CHECKPOINT_RUNS lần hợp lệ hoặc không có danh mục để so;
 * có đủ thì pass / miss theo mục tiêu D30.
 */
export function actualsFor(summary, { profile, cache, node, ref, catalog = null, measuredAt = new Date().toISOString().slice(0, 10),
  evidenceRef = 'https://github.com/hoanganh8389/open-silk/blob/main/tools/do-slo-dx.mjs' } = {}) {
  const byId = new Map((catalog?.metrics ?? []).map((m) => [m.id, m]));
  const judge = (id, value, n) => {
    const m = byId.get(id);
    if (!m || value == null || n < CHECKPOINT_RUNS) return 'unknown';
    const t = m.targets.D30;
    const good = m.comparison === '<=' ? value <= t : m.comparison === '>=' ? value >= t : value === t;
    return good ? 'pass' : 'miss';
  };
  const scope = `open-silk minimal-app template, clean clone → running app + one write · ${profile} · ${cache} cache · Node ${node}${ref ? ` · ${ref.slice(0, 7)}` : ''}`;
  const base = { checkpoint: 'D30', scope, measured_at: measuredAt, evidence_ref: evidenceRef, owner_role: 'UAR' };
  const out = [];
  if (summary.ok > 0) {
    const minutes = round1(summary.totalMs.median / 60000);
    out.push({ metric_id: 'ZF03', ...base, unit: 'minutes', sample_count: summary.ok, value: minutes, status: judge('ZF03', minutes, summary.ok),
      ...(summary.ok < CHECKPOINT_RUNS || !catalog ? { next_action: `reach ${CHECKPOINT_RUNS} valid runs per profile × cache mode${catalog ? '' : ' and pass --catalog'} (now ${summary.ok})` } : {}),
      note: `median of ${summary.ok} successful runs, ${(summary.totalMs.median / 1000).toFixed(1)} s${summary.totalMs.p95 != null ? `; p95 ${(summary.totalMs.p95 / 1000).toFixed(1)} s` : `; p95 needs ≥ ${MIN_P95} runs`}; steps (median ms) ${JSON.stringify(summary.stepMedianMs)}.` });
  }
  if (summary.successRate) {
    const { numerator, denominator, percent } = summary.successRate;
    out.push({ metric_id: 'ZF04', ...base, unit: 'percent', sample_count: denominator, value: percent, numerator, denominator, status: judge('ZF04', percent, denominator),
      ...(denominator < CHECKPOINT_RUNS || !catalog ? { next_action: `reach ${CHECKPOINT_RUNS} valid runs per profile × cache mode${catalog ? '' : ' and pass --catalog'} (now ${denominator})` } : {}),
      note: `${numerator} of ${denominator} valid runs reached a working app; failed runs stay in the denominator${Object.keys(summary.failedAt).length ? `; failed at ${JSON.stringify(summary.failedAt)}` : ''}${summary.invalid ? `; ${summary.invalid} invalid run(s) excluded: ${summary.invalidReasons.join('; ')}` : ''}.` });
  }
  return out;
}

// ── một lần chạy ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Chạy các bước lần lượt (đã bấm giờ). Mỗi bước trả { ok, code?, why? }. Hỏng ⇒ dừng. Mã sập native của Windows ⇒ `invalid`.
 * `steps` tách khỏi thực thi để test bằng bước giả (không cần clone / cài / build thật).
 */
export async function runSteps(steps, { now = () => performance.now() } = {}) {
  const stepsMs = {};
  let outcome = 'ok', failedStep = null, why = null, invalidReason = null;
  for (const s of steps) {
    const t0 = now();
    let r;
    try { r = await s.run(); } catch (e) { r = { ok: false, why: e.message }; }
    stepsMs[s.name] = Math.round(now() - t0);
    if (r.code === WIN_NATIVE_CRASH) { outcome = 'invalid'; failedStep = s.name; invalidReason = `Windows native crash ${WIN_NATIVE_CRASH} (0xC0000409) in step ${s.name} — open-silk L-160`; break; }
    if (!r.ok) { outcome = 'failed'; failedStep = s.name; why = r.why ?? `exit ${r.code}`; break; }
  }
  return { outcome, failedStep, ...(why ? { why } : {}), ...(invalidReason ? { invalidReason } : {}), stepsMs, totalMs: Object.values(stepsMs).reduce((a, b) => a + b, 0) };
}

// ── thực thi thật ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((ok, no) => { const s = createServer(); s.unref(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
function killTree(child) {
  if (!child?.pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f']);
  else try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
}
/** Chạy lệnh đến khi xong (pnpm là .cmd trên Windows ⇒ qua shell). */
function sh(cmd, args, opts = {}) {
  return new Promise((ok) => {
    // pnpm là pnpm.cmd trên Windows: qua cmd.exe /c (đối số là hằng của công cụ, không có dữ liệu ngoài) thay vì shell:true — Node cảnh báo DEP0190
    const [bin, argv] = process.platform === 'win32' && cmd === 'pnpm' ? ['cmd.exe', ['/d', '/s', '/c', 'pnpm', ...args]] : [cmd, args];
    const child = spawn(bin, argv, { ...opts, stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => { err = (err + d).slice(-600); });
    child.stdout.on('data', () => {});
    child.on('error', (e) => ok({ ok: false, code: -1, why: e.message }));
    child.on('exit', (code) => ok({ ok: code === 0, code, ...(code === 0 ? {} : { why: `${cmd} ${args[0] ?? ''} exit ${code}: ${err.trim().split('\n').pop() ?? ''}` }) }));
  });
}

export function defaultSteps(ctx) {
  const { repo, ref, work, template, dbAdmin, dbName, cache, storeDir, keepApp } = ctx;
  const clone = path.join(work, 'core'), app = path.join(work, 'app');
  let appProc = null;
  const dbUrl = (() => { const u = new URL(dbAdmin); u.pathname = `/${dbName}`; return u.toString(); })();
  const pnpmEnv = { ...process.env, ...(cache === 'cold' ? { npm_config_store_dir: storeDir } : {}) };
  ctx.cleanup = async () => {
    killTree(appProc);
    try {
      const req = createRequire(path.join(ROOT, 'packages', 'platform', 'package.json'));
      const pg = (await import(pathToFileURL(req.resolve('pg')).href)).default;
      const admin = new pg.Client({ connectionString: Object.assign(new URL(dbAdmin), { pathname: '/postgres' }).toString() });
      await admin.connect();
      if (/^slo_[a-z0-9]+_dev$/.test(dbName)) await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
      await admin.end();
    } catch { /* CSDL chưa tạo (hỏng trước bước start) hoặc đã xoá */ }
    if (!keepApp) rmSync(work, { recursive: true, force: true });
  };
  return [
    { name: 'clone', run: async () => { const r = await sh('git', ['clone', '-q', '--no-hardlinks', repo, clone]); return r.ok ? sh('git', ['checkout', '-q', ref], { cwd: clone }) : r; } },
    { name: 'install', run: () => sh('pnpm', ['install', '--frozen-lockfile'], { cwd: clone, env: pnpmEnv }) },
    { name: 'build', run: () => sh('pnpm', ['run', 'build'], { cwd: clone, env: pnpmEnv }) },
    { name: 'create', run: () => sh(process.execPath, [path.join(clone, 'tools', 'opensilk-template.mjs'), 'create', 'slo-app', '--template', template, '--to', app, '--by', 'do-slo-dx'], { cwd: clone }) },
    { name: 'start', run: async () => {
      const port = await freePort(); ctx.port = port;
      appProc = spawn(process.execPath, [path.join(app, 'run.mjs'), 'dev', '--create-db', '--port', String(port)], { cwd: app, stdio: 'ignore', detached: process.platform !== 'win32',
        env: { ...process.env, OPENSILK_CORE: clone, APP_NO_ENV_FILE: '1', DATABASE_URL: dbUrl, OTEL_SDK_DISABLED: 'true' } });
      let exit = null; appProc.on('exit', (c) => { exit = c; });
      for (let i = 0; i < 240; i++) {
        if (exit !== null) return { ok: false, code: exit, why: `run.mjs dev exited with ${exit} before ready` };
        const ready = await fetch(`http://127.0.0.1:${port}/api/v1/system/health/ready`).then((r) => r.status === 200, () => false);
        if (ready) return { ok: true };
        await wait(500);
      }
      return { ok: false, why: 'not ready within 120 s' };
    } },
    { name: 'smoke', run: async () => {
      const base = `http://127.0.0.1:${ctx.port}`;
      const key = /name="app-key" content="(mn_[0-9a-f]+)"/.exec(await fetch(`${base}/`).then((r) => r.text()))?.[1];
      if (!key) return { ok: false, why: 'no dev key in the page' };
      const h = { 'x-api-key': key, 'content-type': 'application/json', 'idempotency-key': `slo-${Date.now()}` };
      const w = await fetch(`${base}/api/v1/minimal/items`, { method: 'POST', headers: h, body: JSON.stringify({ name: 'slo smoke' }) });
      if (w.status !== 200) return { ok: false, why: `write returned ${w.status}` };
      const r = await (await fetch(`${base}/api/v1/minimal/items?count=exact`, { headers: { 'x-api-key': key } })).json();
      return r?.data?.meta?.total >= 1 ? { ok: true } : { ok: false, why: 'the record written was not read back' };
    } },
  ];
}

export function loadRuns(dir) {
  const out = [];
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.json') && e.name !== 'actuals.json') out.push(JSON.parse(readFileSync(p, 'utf8'))); } };
  if (existsSync(dir)) walk(dir);
  return out;
}

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const val = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
  const die = (m) => { console.error(`✗ ${m}`); process.exitCode = 2; };
  const out = path.resolve(val('out', path.join(ROOT, '..', 'oslo-do-slo')));
  if (cmd === 'run') {
    const n = Number(val('n', 1)), profile = val('profile'), cache = val('cache'), dbAdmin = val('db'), ref = val('ref', 'HEAD'), template = val('template', 'minimal-app');
    if (!(n > 0) || !PROFILES[profile] || !['cold', 'warm'].includes(cache)) return die('usage: run --n <runs> --profile windows-dev|linux-ref --cache cold|warm --db <admin url> [--ref] [--template] [--out] [--keep] [--dry-run]');
    if (PROFILES[profile] !== process.platform) return die(`profile ${profile} needs ${PROFILES[profile]}, this machine is ${process.platform} — a wrong label would contaminate the scoreboard`);
    const commit = spawnSync('git', ['rev-parse', ref], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
    if (!commit) return die(`git ref ${ref} not found`);
    const plan = { n, profile, cache, node: process.version, template, commit, repo: ROOT, out, steps: STEPS, cleanup: 'work folder and slo_<id>_dev database removed after each run (--keep keeps the folder)' };
    if (argv.includes('--dry-run')) { console.log(JSON.stringify({ dryRun: true, plan }, null, 2)); return; }
    if (!dbAdmin) return die('--db <admin url to a throwaway PostgreSQL server> is required');
    for (let i = 1; i <= n; i++) {
      const id = `${Date.now().toString(36)}${i}`;
      const work = mkdtempSync(path.join(tmpdir(), 'slo-'));
      const ctx = { repo: ROOT, ref: commit, work, template, dbAdmin, dbName: `slo_${id}_dev`, cache, storeDir: path.join(work, 'pnpm-store'), keepApp: argv.includes('--keep') };
      const startedAt = new Date().toISOString();
      const steps = defaultSteps(ctx);
      const r = await runSteps(steps).finally(() => ctx.cleanup());
      const rec = { schema: 'do-slo-dx@1', run: i, startedAt, profile, cache, node: process.version, commit, template, ...r };
      const file = path.join(out, profile, cache, `${id}.json`);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, `${JSON.stringify(rec, null, 2)}\n`);
      console.log(`${i}/${n} ${r.outcome}${r.failedStep ? ` at ${r.failedStep}` : ''} · ${(r.totalMs / 1000).toFixed(1)} s · ${Object.entries(r.stepsMs).map(([k, v]) => `${k} ${(v / 1000).toFixed(1)}`).join(' · ')}`);
    }
    return;
  }
  if (cmd === 'report') {
    const runs = loadRuns(out);
    if (!runs.length) return die(`no runs in ${out}`);
    const groups = new Map();
    for (const r of runs) { const k = `${r.profile}|${r.cache}`; (groups.get(k) ?? groups.set(k, []).get(k)).push(r); }
    const catPath = val('catalog');
    const catalog = catPath ? JSON.parse(readFileSync(catPath, 'utf8')) : null;
    const rows = [];
    for (const [k, rs] of groups) {
      const [profile, cache] = k.split('|');
      const s = summarizeRuns(rs);
      const f = (ms) => (ms == null ? '—' : `${(ms / 1000).toFixed(1)} s`);
      console.log(`${profile} · ${cache}: ${s.ok}/${s.valid} ok${s.invalid ? ` (+${s.invalid} invalid)` : ''} · median ${f(s.totalMs.median)} · p95 ${f(s.totalMs.p95)} · ${STEPS.map((n) => `${n} ${f(s.stepMedianMs[n])}`).join(' · ')}${Object.keys(s.failedAt).length ? ` · failed at ${JSON.stringify(s.failedAt)}` : ''}`);
      rows.push(...actualsFor(s, { profile, cache, node: rs[0].node, ref: rs[0].commit, catalog }));
    }
    const ap = val('actuals');
    if (ap) {
      writeFileSync(ap, `${JSON.stringify({ schema: 'bizcity_adoption_scoreboard@1/actuals', metric_schema_version: catalog?.metric_schema_version ?? '0.1.0', source: 'open-silk tools/do-slo-dx.mjs', actuals: rows }, null, 2)}\n`);
      console.log(`wrote ${ap} (${rows.length} rows${catalog ? '' : '; no --catalog ⇒ every status unknown'})`);
    }
    return;
  }
  die('usage: do-slo-dx.mjs run … | report …');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
