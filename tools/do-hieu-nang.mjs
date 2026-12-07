#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 10:00 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-34 — `opensilk perf`: đo một app ĐÃ CÀI (đã migrate + cài module) chạy production, so với ngân sách
//   và / hoặc với cùng app trên bản lõi trước (không suy giảm). Đo từ bên ngoài, không sửa lõi:
//     bootstrapMs   spawn `node <main>` → dòng READY (trung vị của --runs lần)
//     p50Ms / p95Ms mỗi đường trong ngân sách, --requests yêu cầu tuần tự sau 30 yêu cầu làm nóng (trung vị phân vị của từng lần chạy: một lần máy bận không kéo cả số)
//     rssMb         RSS sau làm nóng (GET /metrics: process_resident_memory_bytes), trung vị
//     rssGrowthMb   RSS sau loạt yêu cầu − RSS sau làm nóng (rò bộ nhớ theo yêu cầu), lớn nhất các lần
//   Dùng:
//     node tools/do-hieu-nang.mjs --app <thư mục> [--main main.mjs] [--ngan-sach docs/scoreboard/perf-budget.json] [--so-voi <thư mục app bản trước>] [--json] [--write]
//   --so-voi: chạy XEN KẼ app này và app bản trước (A B A B …) để tải máy dao động rơi đều cho cả hai.
//   Thoát 0 = đạt, 1 = vượt ngân sách / suy giảm (nêu đúng chỉ số), 2 = dùng sai / app không chạy.
//   --write: ghi số đo làm baseline + giới hạn (= baseline × hệ số) vào tệp ngân sách — việc của làn phát hành, rà diff trong PR.
//   Env của app (DATABASE_URL, JWT_SECRET…) lấy từ môi trường; METRICS_TOKEN đặt thì gửi kèm Bearer.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BUDGET_SCHEMA = 'bizcity_perf_budget@1';
/** Hệ số giới hạn so với baseline / bản trước. Rộng có chủ ý: cùng máy vẫn dao động; mục tiêu là bắt suy giảm thật (gấp rưỡi, rò bộ nhớ), không bắt nhiễu. */
export const FACTORS = { bootstrapMs: 1.5, p95Ms: 2, rssMb: 1.3, rssGrowthMb: 2 };
/** Sàn tuyệt đối cộng thêm (đo nhỏ thì nhiễu tương đối lớn). */
export const FLOORS = { bootstrapMs: 500, p95Ms: 5, rssMb: 20, rssGrowthMb: 20 };

const freePort = () => new Promise((ok) => { const s = netServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN; };
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] : NaN; };
const r1 = (x) => Math.round(x * 10) / 10;

async function rssOf(base) {
  const h = process.env.METRICS_TOKEN ? { authorization: `Bearer ${process.env.METRICS_TOKEN}` } : {};
  const t = await (await fetch(`${base}/metrics`, { headers: h })).text();
  const m = /^process_resident_memory_bytes(?:\{[^}]*\})?\s+([0-9.e+]+)/m.exec(t);
  if (!m) throw new Error('/metrics không có process_resident_memory_bytes');
  return Number(m[1]) / 1048576;
}

/** Một lần chạy: khởi động, làm nóng, loạt yêu cầu, đọc RSS, dừng. */
async function oneRun(app, main, paths, requests) {
  const port = await freePort();
  const t0 = performance.now();
  const child = spawn(process.execPath, [main], { cwd: app, env: { ...process.env, PORT: String(port) } });
  let out = '';
  child.stdout.on('data', (b) => { out += b; }); child.stderr.on('data', (b) => { out += b; });
  const done = new Promise((ok) => child.on('exit', ok));
  try {
    for (let i = 0; i < 1500 && !/READY/.test(out) && child.exitCode === null; i += 1) await new Promise((ok) => setTimeout(ok, 20));
    if (!/READY/.test(out)) throw Object.assign(new Error(`app không lên READY: ${out.slice(-800)}`), { usage: true });
    const bootstrapMs = performance.now() - t0;
    const base = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 30; i += 1) for (const p of paths) await (await fetch(base + p)).arrayBuffer();
    const rssReady = await rssOf(base);
    const lat = Object.fromEntries(paths.map((p) => [p, []]));
    for (let i = 0; i < requests; i += 1) {
      for (const p of paths) {
        const s = performance.now();
        const r = await fetch(base + p);
        await r.arrayBuffer();
        if (r.status >= 500) throw Object.assign(new Error(`${p} trả ${r.status}`), { usage: true });
        lat[p].push(performance.now() - s);
      }
    }
    const rssAfter = await rssOf(base);
    return { bootstrapMs, lat, rssReady, rssGrowth: rssAfter - rssReady };
  } finally { child.kill(); await done; }
}

const summarize = (rs, paths) => ({
  bootstrapMs: Math.round(median(rs.map((r) => r.bootstrapMs))),
  p50Ms: Object.fromEntries(paths.map((p) => [p, r1(median(rs.map((r) => pct(r.lat[p], 50))))])),
  p95Ms: Object.fromEntries(paths.map((p) => [p, r1(median(rs.map((r) => pct(r.lat[p], 95))))])),
  rssMb: r1(median(rs.map((r) => r.rssReady))),
  rssGrowthMb: r1(Math.max(...rs.map((r) => r.rssGrowth))),
});
const mainOk = (app, main) => { if (!existsSync(path.join(app, main))) throw Object.assign(new Error(`không có ${path.join(app, main)}`), { usage: true }); };

/** Đo app: { bootstrapMs, p50Ms{}, p95Ms{}, rssMb, rssGrowthMb }. */
export async function measure(app, { main = 'main.mjs', paths, runs = 3, requests = 300 } = {}) {
  mainOk(app, main);
  const rs = [];
  for (let i = 0; i < runs; i += 1) rs.push(await oneRun(app, main, paths, requests));
  return summarize(rs, paths);
}

/** Đo hai app xen kẽ (A B A B …), cùng tham số: { a, b }. */
export async function measurePair(a, b, { main = 'main.mjs', paths, runs = 3, requests = 300 } = {}) {
  mainOk(a, main); mainOk(b, main);
  const ra = [], rb = [];
  for (let i = 0; i < runs; i += 1) { ra.push(await oneRun(a, main, paths, requests)); rb.push(await oneRun(b, main, paths, requests)); }
  return { a: summarize(ra, paths), b: summarize(rb, paths) };
}

const limitOf = (k, v) => Math.round((v * FACTORS[k] + FLOORS[k]) * 10) / 10;
/** Giới hạn từ một lần đo (baseline): mỗi chỉ số × hệ số + sàn. */
export function limitsFrom(m) {
  return {
    bootstrapMs: limitOf('bootstrapMs', m.bootstrapMs),
    p95Ms: Object.fromEntries(Object.entries(m.p95Ms).map(([p, v]) => [p, limitOf('p95Ms', v)])),
    rssMb: limitOf('rssMb', m.rssMb),
    rssGrowthMb: limitOf('rssGrowthMb', Math.max(0, m.rssGrowthMb)),
  };
}
/** So số đo với giới hạn: danh sách vượt (rỗng = đạt). `label` = nguồn giới hạn (ngân sách / bản trước). */
export function overLimits(m, lim, label) {
  const out = [];
  if (m.bootstrapMs > lim.bootstrapMs) out.push(`bootstrapMs ${m.bootstrapMs} > ${lim.bootstrapMs} (${label})`);
  for (const [p, v] of Object.entries(m.p95Ms)) if (lim.p95Ms?.[p] !== undefined && v > lim.p95Ms[p]) out.push(`p95Ms ${p} ${v} > ${lim.p95Ms[p]} (${label})`);
  if (m.rssMb > lim.rssMb) out.push(`rssMb ${m.rssMb} > ${lim.rssMb} (${label})`);
  if (m.rssGrowthMb > lim.rssGrowthMb) out.push(`rssGrowthMb ${m.rssGrowthMb} > ${lim.rssGrowthMb} (${label})`);
  return out;
}

const appName = (app) => { try { return JSON.parse(readFileSync(path.join(app, 'package.json'), 'utf8')).name ?? path.basename(path.resolve(app)); } catch { return path.basename(path.resolve(app)); } };
const coreVersionOf = (app) => { try { return JSON.parse(readFileSync(path.join(app, 'node_modules', '@bizcity', 'server', 'package.json'), 'utf8')).version; } catch { return null; } };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const val = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const app = val('--app');
  const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const budgetFile = path.resolve(val('--ngan-sach') ?? path.join(here, 'docs', 'scoreboard', 'perf-budget.json'));
  const prev = val('--so-voi');
  if (!app) { console.error('Dùng: node tools/do-hieu-nang.mjs --app <thư mục> [--main main.mjs] [--ngan-sach <tệp>] [--so-voi <thư mục app bản trước>] [--runs 3] [--requests 300] [--json] [--write]'); process.exit(2); }
  const budget = existsSync(budgetFile) ? JSON.parse(readFileSync(budgetFile, 'utf8')) : null;
  if (budget && budget.schema !== BUDGET_SCHEMA) { console.error(`${budgetFile}: schema ${budget.schema} ≠ ${BUDGET_SCHEMA}`); process.exit(2); }
  const paths = (val('--paths') ?? '').split(',').filter(Boolean);
  const opts = { main: val('--main') ?? 'main.mjs', paths: paths.length ? paths : budget?.paths ?? ['/api/v1/system/health'], runs: Number(val('--runs') ?? 3), requests: Number(val('--requests') ?? 300) };
  try {
    const problems = [];
    let m, before = null;
    if (prev) {
      ({ a: m, b: before } = await measurePair(path.resolve(app), path.resolve(prev), opts));
      problems.push(...overLimits(m, limitsFrom(before), `bản trước ${coreVersionOf(prev) ?? prev}`));
    } else m = await measure(path.resolve(app), opts);
    if (args.includes('--write')) {
      const doc = { schema: BUDGET_SCHEMA, app: appName(app), paths: opts.paths, measuredOn: { core: coreVersionOf(app), node: process.versions.node, platform: `${process.platform}-${process.arch}` }, factors: FACTORS, floors: FLOORS, baseline: m, limits: limitsFrom(m) };
      writeFileSync(budgetFile, JSON.stringify(doc, null, 2) + '\n');
    } else if (budget) problems.push(...overLimits(m, budget.limits, 'ngân sách'));
    const res = { ok: problems.length === 0, core: coreVersionOf(app), measured: m, ...(before ? { previous: { core: coreVersionOf(prev), measured: before } } : {}), problems };
    if (args.includes('--json')) console.log(JSON.stringify(res));
    else console.log(problems.length ? `do-hieu-nang: ${problems.length} chỉ số vượt — KHÔNG ĐẠT\n${problems.map((p) => `  ✗ ${p}`).join('\n')}` : `do-hieu-nang: bootstrap ${m.bootstrapMs} ms · p95 ${Object.entries(m.p95Ms).map(([p, v]) => `${p} ${v} ms`).join(', ')} · RSS ${m.rssMb} MB (+${m.rssGrowthMb}) — ĐẠT`);
    process.exit(problems.length ? 1 : 0);
  } catch (e) { console.error(`do-hieu-nang: ${e.message}`); process.exit(2); }
}
