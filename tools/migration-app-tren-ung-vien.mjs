#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-10 07:04 PM Johnny Chu - Chu Hoàng Anh] L-203 (chủ giao 2026-12-10 "làm luôn 3") — trước khi phát hành bản có migration lõi mới:
//   chạy migration THẬT của một app (mặc định open-ketoan) trên gói tgz ứng viên, trên CSDL mới. Bắt loại lỗi của beta.15: tệp lõi 0025 dùng hàm RLS
//   mà CSDL kế toán chỉ có sau migration app 0041 ⇒ hỏng trên CSDL kế toán dù mọi cổng của lõi đều đạt (cổng lõi không chạy migration của app).
/**
 * Dùng: node tools/migration-app-tren-ung-vien.mjs [--app ../open-ketoan-main] [--ref origin/dev] [--tgz <thư mục tgz>] [--work <tạm>] [--khong-nen]
 *       node tools/migration-app-tren-ung-vien.mjs --tu-kiem
 *   Cần TEST_DATABASE_URL: Postgres có quyền CREATE DATABASE. Công cụ tạo CSDL tạm `ostmp_mig_*` và xoá khi xong; không đụng CSDL trong URL.
 *   1. Lấy app ở --ref (git clone --shared vào thư mục tạm; không sửa repo app).
 *   2. Gói ứng viên: --tgz <thư mục> (bản đã đóng gói) hoặc tự dựng lõi đang sửa (pnpm install + build + dong-goi --goc file:).
 *   3. Trỏ mọi phụ thuộc @bizcity/* của app (gốc + workspace + overrides) sang tgz ứng viên, npm install, npm run build, `npm run db:migrate` trên CSDL mới.
 *   4. Hỏng ⇒ chạy lại y hệt trên lõi app đang ghim (mốc nền) để phân loại: hỏng MỚI do lõi ứng viên (thoát 1) hay app hỏng sẵn (thoát 3).
 *   Thoát 0 = ĐẠT · 1 = KHÔNG ĐẠT (hỏng mới) · 2 = dùng sai / thiếu điều kiện · 3 = KHÔNG KẾT LUẬN (hỏng cả trên lõi đang ghim).
 *   Có --tgz ⇒ ghi biên nhận <thư mục tgz>/migration-app-receipt.json (kết quả + sha256 từng tgz); kiem-ban-phat-hanh đòi biên nhận ĐẠT khi bộ có migration lõi mới.
 *   Lần chạy bị bỏ qua (thiếu CSDL, thiếu app) KHÔNG phải đạt: thoát 2.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RECEIPT, coreCommitOf, makeReceipt, tgzHashes } from '../packages/cli/src/release-migration-receipt.mjs';

const CORE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ── phần thuần (có --tu-kiem) ── */

/** Tên gói @bizcity/<x> ⇒ đường tệp tgz ứng viên (file:…), hoặc null nếu bộ ứng viên không có gói đó. */
export function tgzMap(dir, files) {
  const m = new Map();
  for (const f of files) {
    const r = /^bizcity-(.+)-(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\.tgz$/.exec(f);
    if (r) m.set(`@bizcity/${r[1]}`, `file:${path.join(dir, f).split(path.sep).join('/')}`);
  }
  return m;
}

/**
 * Trỏ phụ thuộc @bizcity/* của MỘT package.json sang tgz ứng viên. Chỉ đổi mục có trong `map`; mục `workspace:` / `*` của gói nội bộ app giữ nguyên.
 * isRoot ⇒ thêm `overrides` để gói lồng (vd @bizcity/server phụ thuộc @bizcity/platform) cũng nhận bản ứng viên — không thì một app có hai bản lõi.
 * own = tên các gói workspace của chính app: giữ nguyên, không override. Trả { pkg, changed } (không sửa đối tượng vào).
 */
export function pointToCandidate(pkg, map, isRoot, own = new Set()) {
  const out = JSON.parse(JSON.stringify(pkg));
  const changed = [];
  for (const k of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const [name, spec] of Object.entries(out[k] ?? {})) {
      if (!map.has(name) || own.has(name) || String(spec).startsWith('workspace:')) continue;
      if (k === 'peerDependencies') continue; // peer giữ dải phiên bản; bản thật do overrides quyết
      if (out[k][name] !== map.get(name)) { out[k][name] = map.get(name); changed.push(name); }
    }
  }
  // [2026-12-10 07:20 PM Johnny Chu - Chu Hoàng Anh] L-203 — gói cùng tên là workspace của chính app (open-ketoan có packages/cli = @bizcity/cli) ⇒ không override (npm EOVERRIDE)
  if (isRoot) out.overrides = { ...(out.overrides ?? {}), ...Object.fromEntries([...map].filter(([n]) => !own.has(n))) };
  return { pkg: out, changed: [...new Set(changed)] };
}

/** Tệp migration đang áp lúc hỏng: dòng "→ Áp migration NNNN_…" CUỐI trước lỗi (trình chạy của lõi in dòng đó trước mỗi tệp). */
export function failingMigration(output) {
  const hits = [...String(output).matchAll(/→ Áp migration (\d{4}_[^\s()]+\.sql)(?: \(([^)]+)\))?/g)];
  if (!hits.length) return null;
  const last = hits[hits.length - 1];
  return { file: last[1], source: last[2] ?? 'app' };
}

/** Phân loại hai lượt: { candidate: {ok}, base: {ok}|null } ⇒ 'dat' | 'hong-moi' | 'hong-san' | 'hong-chua-so' (chưa chạy mốc nền). */
export function classify(candidate, base) {
  if (candidate.ok) return 'dat';
  if (!base) return 'hong-chua-so';
  return base.ok ? 'hong-moi' : 'hong-san';
}

export const EXIT = { dat: 0, 'hong-moi': 1, 'hong-chua-so': 1, 'hong-san': 3 };

function selfTest() {
  const fails = [];
  const ok = (c, m) => { if (!c) fails.push(m); };
  const map = tgzMap('/r', ['bizcity-platform-0.8.0-beta.17.tgz', 'bizcity-module-sdk-0.8.0-beta.17.tgz', 'SHA256SUMS', 'bizcity-web-shell-0.8.0.tgz']);
  ok(map.get('@bizcity/platform') === 'file:/r/bizcity-platform-0.8.0-beta.17.tgz', 'tgzMap: platform');
  ok(map.get('@bizcity/module-sdk')?.endsWith('bizcity-module-sdk-0.8.0-beta.17.tgz'), 'tgzMap: tên có gạch ngang');
  ok(map.has('@bizcity/web-shell') && map.size === 3, 'tgzMap: bỏ tệp không phải tgz');
  const root = { dependencies: { '@bizcity/platform': 'https://x/v0.8.0-beta.15/bizcity-platform-0.8.0-beta.15.tgz', '@bizcity/cake': 'https://x/c.tgz', zod: '4.0.0' }, devDependencies: { '@bizcity/module-sdk': 'https://x/m.tgz' } };
  const r = pointToCandidate(root, map, true);
  ok(r.pkg.dependencies['@bizcity/platform'] === map.get('@bizcity/platform'), 'pointToCandidate: đổi dependencies');
  ok(r.pkg.devDependencies['@bizcity/module-sdk'] === map.get('@bizcity/module-sdk'), 'pointToCandidate: đổi devDependencies');
  ok(r.pkg.dependencies['@bizcity/cake'] === 'https://x/c.tgz', 'pointToCandidate: gói không có trong bộ ứng viên giữ nguyên');
  ok(r.pkg.dependencies.zod === '4.0.0', 'pointToCandidate: gói ngoài giữ nguyên');
  ok(r.pkg.overrides?.['@bizcity/web-shell'] === map.get('@bizcity/web-shell'), 'pointToCandidate: gốc có overrides');
  ok(root.dependencies['@bizcity/platform'].startsWith('https://'), 'pointToCandidate: không sửa đối tượng vào');
  const ws = pointToCandidate({ dependencies: { '@bizcity/platform': 'workspace:*' } }, map, false);
  ok(ws.changed.length === 0 && !ws.pkg.overrides, 'pointToCandidate: workspace: giữ nguyên, workspace không có overrides');
  const o2 = pointToCandidate({ dependencies: { '@bizcity/web-shell': 'https://x/w.tgz' } }, map, true, new Set(['@bizcity/web-shell']));
  ok(o2.changed.length === 0 && !('@bizcity/web-shell' in o2.pkg.overrides), 'pointToCandidate: gói workspace của app không đổi, không override');
  const out = 'x\n→ Áp migration 0024_a.sql\n→ Áp migration 0025_platform_item_serials.sql (core)\nfunction bizcity_tenant_visible(bigint) does not exist\n';
  const f = failingMigration(out);
  ok(f?.file === '0025_platform_item_serials.sql' && f.source === 'core', 'failingMigration: tệp cuối + nguồn');
  ok(failingMigration('→ Áp migration 0041_rls.sql\nlỗi')?.source === 'app', 'failingMigration: không ghi nguồn = app');
  ok(failingMigration('không có dòng áp') === null, 'failingMigration: không có dòng áp');
  ok(classify({ ok: true }, null) === 'dat', 'classify: đạt');
  ok(classify({ ok: false }, { ok: true }) === 'hong-moi', 'classify: hỏng mới');
  ok(classify({ ok: false }, { ok: false }) === 'hong-san', 'classify: hỏng sẵn');
  ok(EXIT[classify({ ok: false }, null)] === 1, 'classify: chưa so ⇒ không đạt');
  if (fails.length) { console.log(`tự kiểm: ${fails.length} ca trượt — KHÔNG ĐẠT`); for (const x of fails) console.log(`  ✗ ${x}`); return 1; }
  console.log('tự kiểm: 18 / 18 ca — ĐẠT');
  return 0;
}

/* ── phần chạy thật ── */

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
// git, tar không qua shell (cmd.exe ăn dấu ^); npm / pnpm là .cmd trên Windows ⇒ cần shell
const run = (cmd, args, cwd, env) => spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 512 << 20, env: env ? { ...process.env, ...env } : process.env });
// [2026-12-10 07:20 PM Johnny Chu - Chu Hoàng Anh] L-203 — một chuỗi lệnh (tham số cố định, không nhận dữ liệu người dùng) ⇒ không cảnh báo DEP0190 của Node
const runPm = (cmd, args, cwd, env) => spawnSync([cmd, ...args].join(' '), { cwd, encoding: 'utf8', maxBuffer: 512 << 20, shell: true, env: env ? { ...process.env, ...env } : process.env });
const tail = (s, n = 12) => String(s ?? '').replace(/\x1b\[[0-9;]*m/g, '').trim().split(/\r?\n/).slice(-n);
const die = (msg, code = 2) => { console.log(`${msg} — KẾT LUẬN: KHÔNG ĐẠT (không chạy được)`); process.exit(code); };

// [2026-12-10 07:20 PM Johnny Chu - Chu Hoàng Anh] L-203 — bản sao bằng `git clone --shared` (không tar: GNU tar của Git Bash hiểu `C:` là máy từ xa); repo app không bị sửa
function exportApp(appRepo, sha, dir) {
  rmSync(dir, { recursive: true, force: true });
  const c = run('git', ['clone', '-q', '--shared', '--no-checkout', appRepo, dir]);
  if (c.status !== 0) die(`git clone app lỗi: ${tail(c.stderr, 3).join(' ')}`);
  const k = run('git', ['-C', dir, 'checkout', '-q', '--detach', sha]);
  if (k.status !== 0) die(`git checkout ${sha.slice(0, 10)} lỗi: ${tail(k.stderr, 3).join(' ')}`);
}

function packageJsons(dir) {
  const out = [path.join(dir, 'package.json')];
  const root = JSON.parse(readFileSync(out[0], 'utf8'));
  const globs = Array.isArray(root.workspaces) ? root.workspaces : root.workspaces?.packages ?? [];
  for (const g of globs) {
    const m = /^([^*]+)\/\*$/.exec(g);
    const base = path.join(dir, m ? m[1] : g);
    if (!existsSync(base)) continue;
    const cands = m ? readdirSync(base).map((n) => path.join(base, n, 'package.json')) : [path.join(base, 'package.json')];
    for (const p of cands) if (existsSync(p)) out.push(p);
  }
  return out;
}

function buildCandidate(work) {
  const ver = JSON.parse(readFileSync(path.join(CORE, 'package.json'), 'utf8')).version;
  const out = path.join(work, 'tgz');
  rmSync(out, { recursive: true, force: true });
  console.log(`  dựng lõi đang sửa ${ver} (pnpm install + build + dong-goi)…`);
  for (const [cmd, args] of [['pnpm', ['install', '--frozen-lockfile']], ['pnpm', ['run', '-s', 'build']]]) {
    const r = runPm(cmd, args, CORE);
    if (r.status !== 0) die(`${cmd} ${args.join(' ')} lỗi ở lõi: ${tail(r.stdout + r.stderr, 4).join(' | ')}`);
  }
  const goc = `file:${out.split(path.sep).join('/')}/`;
  const d = run(process.execPath, ['tools/dong-goi.mjs', ver, out, '--goc', goc], CORE);
  if (d.status !== 0) die(`dong-goi lỗi: ${tail(d.stdout + d.stderr, 4).join(' | ')}`);
  return out;
}

// [2026-12-10 07:20 PM Johnny Chu - Chu Hoàng Anh] L-203 — pg lấy từ bản cài của app (lõi đang sửa có thể chưa pnpm install)
async function withFreshDb(appDir, adminUrl, label, fn) {
  const pg = createRequire(path.join(appDir, 'node_modules/@bizcity/platform/package.json'))('pg');
  const name = `ostmp_mig_${label}_${Date.now().toString(36)}`;
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${name}"`);
  const u = new URL(adminUrl); u.pathname = `/${name}`;
  try { return await fn(u.toString()); } finally {
    await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`).catch(() => undefined); // nuot-loi: dọn CSDL tạm, không đổi kết luận
    await admin.end();
  }
}

async function migrateOnce(dir, adminUrl, label) {
  const i = runPm('npm', ['install', '--no-audit', '--no-fund'], dir);
  if (i.status !== 0) return { ok: false, phase: 'npm install', lines: tail(i.stdout + i.stderr) };
  // [2026-12-10 07:20 PM Johnny Chu - Chu Hoàng Anh] L-203 — gói workspace của app (open-ketoan: @ketoan/contracts…) chạy từ dist ⇒ dựng trước khi migrate
  const b = runPm('npm', ['run', '-s', 'build'], dir);
  if (b.status !== 0) return { ok: false, phase: 'npm run build', lines: tail(b.stdout + b.stderr) };
  return withFreshDb(dir, adminUrl, label, (url) => {
    const m = runPm('npm', ['run', '-s', 'db:migrate'], dir, { DATABASE_URL: url, NODE_ENV: 'test' });
    const all = `${m.stdout}\n${m.stderr}`;
    const applied = [...all.matchAll(/→ Áp migration /g)].length;
    return { ok: m.status === 0, phase: 'db:migrate', applied, failing: m.status === 0 ? null : failingMigration(all), lines: tail(all) };
  });
}

async function main() {
  if (process.argv.includes('--tu-kiem')) process.exit(selfTest());
  const adminUrl = process.env.TEST_DATABASE_URL;
  if (!adminUrl) die('Cần TEST_DATABASE_URL (Postgres có quyền CREATE DATABASE)');
  const appRepo = path.resolve(arg('app', ['../open-ketoan-main', '../open-ketoan'].map((p) => path.resolve(CORE, p)).find((p) => existsSync(p)) ?? '../open-ketoan'));
  if (!existsSync(path.join(appRepo, '.git'))) die(`Không thấy repo app ở ${appRepo} (--app)`);
  const hasDev = run('git', ['-C', appRepo, 'rev-parse', '--verify', '--quiet', 'origin/dev']).status === 0;
  const ref = arg('ref', hasDev ? 'origin/dev' : 'HEAD');
  const sha = run('git', ['-C', appRepo, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).stdout.trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) die(`Không có ${ref} trong ${path.basename(appRepo)}`);
  const work = path.resolve(arg('work', path.join(tmpdir(), 'open-silk-mig-app')));
  mkdirSync(work, { recursive: true });
  const coreSha = run('git', ['rev-parse', '--short', 'HEAD'], CORE).stdout.trim();
  console.log(`migration app ${path.basename(appRepo)} @ ${ref} (${sha.slice(0, 10)}) trên lõi ứng viên (open-silk ${coreSha})`);

  const tgzDir = arg('tgz') ? path.resolve(arg('tgz')) : buildCandidate(work);
  const map = tgzMap(tgzDir, existsSync(tgzDir) ? readdirSync(tgzDir) : []);
  if (!map.size) die(`Không có tgz @bizcity/* trong ${tgzDir}`);

  // lượt 1: lõi ứng viên
  const cand = path.join(work, 'app-ung-vien');
  exportApp(appRepo, sha, cand);
  const touched = [];
  const pjs = packageJsons(cand);
  const own = new Set(pjs.slice(1).map((p) => JSON.parse(readFileSync(p, 'utf8')).name).filter(Boolean));
  for (const p of pjs) {
    const r = pointToCandidate(JSON.parse(readFileSync(p, 'utf8')), map, p === pjs[0], own);
    writeFileSync(p, JSON.stringify(r.pkg, null, 2) + '\n');
    if (r.changed.length) touched.push(`${path.relative(cand, p).split(path.sep).join('/')}: ${r.changed.join(', ')}`);
  }
  if (!touched.length) die('App không phụ thuộc gói @bizcity/* nào của bộ ứng viên — không có gì để kiểm');
  console.log(`  trỏ sang tgz ứng viên: ${touched.join(' · ')}`);
  const a = await migrateOnce(cand, adminUrl, 'uv');
  console.log(`  lõi ứng viên: ${a.ok ? `ĐẠT (${a.applied} tệp áp)` : `HỎNG ở ${a.phase}${a.failing ? ` — tệp ${a.failing.file} (${a.failing.source})` : ''}`}`);
  if (!a.ok) for (const l of a.lines) console.log(`    ${l}`);

  // lượt 2 (chỉ khi hỏng): lõi app đang ghim — phân loại
  let b = null;
  if (!a.ok && !process.argv.includes('--khong-nen')) {
    const base = path.join(work, 'app-nen');
    exportApp(appRepo, sha, base);
    b = await migrateOnce(base, adminUrl, 'nen');
    console.log(`  mốc nền (lõi app đang ghim): ${b.ok ? `ĐẠT (${b.applied} tệp áp)` : `HỎNG ở ${b.phase}${b.failing ? ` — tệp ${b.failing.file}` : ''}`}`);
  }
  const k = classify(a, b);
  const word = { dat: 'ĐẠT', 'hong-moi': 'KHÔNG ĐẠT — hỏng MỚI do lõi ứng viên', 'hong-chua-so': 'KHÔNG ĐẠT (chưa so mốc nền)', 'hong-san': 'KHÔNG KẾT LUẬN — app hỏng cả trên lõi đang ghim' }[k];
  console.log(`KẾT LUẬN: ${word}`);
  // [2026-12-22 09:50 PM Johnny Chu - Chu Hoàng Anh] BIEN-NHAN-MIG (L-236) — biên nhận cho kiem-ban-phat-hanh (chỉ khi kiểm một bộ đã đóng gói)
  if (arg('tgz')) {
    // [2026-12-24 10:34 AM Johnny Chu - Chu Hoàng Anh] RECEIPT-CORE (L-238) — commit lõi = source.commit của bộ (release-manifest.json), không phải checkout của công cụ
    const rec = makeReceipt({ app: path.basename(appRepo), ref, appCommit: sha, ...coreCommitOf(tgzDir, coreSha), result: k === 'dat' ? 'ĐẠT' : word, applied: a.applied ?? null, tgz: tgzHashes(tgzDir) });
    writeFileSync(path.join(tgzDir, RECEIPT), JSON.stringify(rec, null, 2) + '\n');
    console.log(`  biên nhận: ${path.join(tgzDir, RECEIPT)}`);
  }
  if (k === 'hong-moi' && a.failing?.source !== 'app') console.log(`  Gợi ý (L-203): tệp lõi ${a.failing?.file ?? '?'} chạy trên CSDL app trước migration app nó cần — app "phủ" migration lõi phải khai tệp này là "chạy" (runLast), hoặc lõi bỏ phụ thuộc đó.`);
  process.exit(EXIT[k]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
