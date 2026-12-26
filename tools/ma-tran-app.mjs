#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-11-28 04:47 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 S001-1 — ma trận app (D-PLAT-6): open-core đang sửa có còn khớp open-ketoan và open-cake không.
//   Mỗi app: (1) KHỚP TÊN — mọi import tới @bizcity/platform/<đường>, @bizcity/contracts, @ketoan/contracts có đúng tệp + tên export ở open-core;
//            (2) KHỚP KIỂU — tsc của app trên mã lõi đang sửa; báo lỗi MỚI so với mốc (cùng app trên bản lõi nó đang dùng).
//   Không sửa repo app: chép bản git vào thư mục tạm (--work), cài phụ thuộc ở đó, nối gói lõi bằng junction / symlink.
// Dùng: node tools/ma-tran-app.mjs [--cake ../open-cake] [--cake-ref HEAD] [--work <tạm>, mặc định theo worktree] [--strict] [--in-work: chỉ in thư mục tạm]
//        [--chay-that]  (open-cake: cài lõi bằng tgz, chạy đủ test — cần CAKE_TEST_DATABASE_URL)
// [2026-12-05 05:16 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 (0.8.0-beta.3) — phần open-ketoan của ma trận (làn nền riêng, làn tgz, bắt trôi, codemod đổi nguồn) đã gỡ: open-ketoan đã đổi nguồn xong (open-ketoan #915, lõi 0.8.0-beta.2)
//   và không còn nền riêng để so; kiểm open-ketoan nay là build + typecheck + test của chính repo đó trên gói tgz của lõi (xem docs/phases/PHASE-004-CORE-DOC-LAP/50-KE-HOACH-0-8.md §3). Còn lại: open-cake.
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CORE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
// [2026-12-26 09:09 PM Johnny Chu - Chu Hoàng Anh] LANES 964(2) — thư mục tạm mặc định theo worktree (băm đường dẫn lõi, như hậu tố CSDL thử #69): hai worktree chạy ma trận cùng lúc không còn EPERM.
const defaultWork = (core = CORE) => path.join(tmpdir(), `open-core-ma-tran-${createHash('sha256').update(core.toLowerCase()).digest('hex').slice(0, 6)}`);
const WORK = path.resolve(arg('work', defaultWork()));
if (process.argv.includes('--in-work')) { console.log(WORK); process.exit(0); } // chỉ in thư mục tạm sẽ dùng (kiểm / script), không làm gì khác
const ONLY = arg('only', '');
const RUN = process.argv.includes('--chay-that');
const sh = (cmd, cwd, ok = false) => { try { return execSync(cmd, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 << 20 }); } catch (e) { if (ok) return `${e.stdout ?? ''}${e.stderr ?? ''}`; throw new Error(`${cmd}\n${e.stdout ?? ''}${e.stderr ?? ''}`.slice(0, 4000)); } };
const log = (s) => console.log(s);
const link = (target, at) => { rmSync(at, { recursive: true, force: true }); mkdirSync(path.dirname(at), { recursive: true }); symlinkSync(target, at, 'junction'); };

/* ── (1) khớp tên ── */
function walk(d, out = []) {
  if (!existsSync(d)) return out;
  for (const n of readdirSync(d)) { if (n === 'node_modules' || n === 'dist') continue; const p = path.join(d, n); if (statSync(p).isDirectory()) walk(p, out); else if (/\.(ts|tsx|mts|mjs)$/.test(n)) out.push(p); }
  return out;
}
const resolveTs = (base) => [base + '.ts', path.join(base, 'index.ts')].find((c) => existsSync(c)) ?? null;
const namesCache = new Map();
function exportNames(file, seen = new Set()) {
  if (namesCache.has(file)) return namesCache.get(file);
  if (seen.has(file)) return new Set(); seen.add(file);
  const s = readFileSync(file, 'utf8'); const names = new Set();
  for (const m of s.matchAll(/export\s+(?:declare\s+)?(?:async\s+)?(?:const|let|function\*?|class|type|interface|enum|abstract class)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]);
  for (const m of s.matchAll(/export\s+(?:type\s+)?\{([^}]+)\}/g)) for (const x of m[1].split(',')) { const n = x.trim().split(/\s+as\s+/).pop().replace(/^type\s+/, '').trim(); if (n) names.add(n); }
  for (const m of s.matchAll(/export\s+\*\s+from\s+['"](\.[^'"]+)['"]/g)) { const t = resolveTs(path.resolve(path.dirname(file), m[1].replace(/\.js$/, ''))); if (t) for (const n of exportNames(t, seen)) names.add(n); }
  // [2026-11-29 02:00 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 — gói kế toán xuất lại toàn bộ gói chung: `export * from '@bizcity/contracts'`
  if (/export\s+\*\s+from\s+['"]@bizcity\/contracts['"]/.test(s)) for (const n of exportNames(resolveTs(path.join(CORE, 'packages/contracts/src/index')), seen)) names.add(n);
  namesCache.set(file, names); return names;
}
/** Gói lõi mà một import trỏ tới: @ketoan/contracts = gói kế toán (alias lúc đổi nguồn, S004-W2-8 · Q-P4-7). */
const corePkgOf = (spec) => (spec === '@bizcity/platform' ? 'platform' : 'contracts');
function nameCheck(root, dirs) {
  let n = 0; const miss = [];
  for (const d of dirs) for (const f of walk(path.join(root, d))) {
    for (const m of readFileSync(f, 'utf8').matchAll(/import\s+(?:type\s+)?(\{[^}]*\})?[^'"]*?from\s+['"](@bizcity\/platform|@bizcity\/contracts|@ketoan\/contracts)(\/[^'"]*)?['"]/g)) {
      n++;
      const pkg = corePkgOf(m[2]);
      const sub = (m[3] ?? '').replace(/^\//, '').replace(/\.js$/, '') || 'index';
      const file = resolveTs(path.join(CORE, 'packages', pkg, 'src', sub));
      if (!file) { miss.push(`${m[2]}/${sub} (không có tệp) ← ${path.relative(root, f)}`); continue; }
      for (const raw of (m[1] ?? '').replace(/[{}]/g, '').split(',')) {
        const name = raw.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim();
        if (name && !exportNames(file).has(name)) miss.push(`${m[2]}/${sub} → ${name} ← ${path.relative(root, f)}`);
      }
    }
  }
  return { n, miss };
}

/* ── (2) khớp kiểu ── */
const tscErrors = (out) => new Set(out.split('\n').filter((l) => /error TS\d+/.test(l)).map((l) => l.replace(/\\/g, '/').replace(/^.*?((?:apps|packages|modules)\/)/, '$1').trim()));

function prepare(name, repo, ref, install) {
  const dir = path.join(WORK, name);
  const rev = sh(`git -C "${repo}" rev-parse ${ref}`).trim();
  const stamp = path.join(dir, '.ma-tran-rev');
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === rev) { log(`  ${name}: dùng lại bản tạm @ ${rev.slice(0, 7)}`); return dir; }
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const tar = path.join(WORK, `${name}.tar`);
  sh(`git -C "${repo}" archive -o "${tar}" ${rev}`); sh(`tar -xf ../${name}.tar`, dir); rmSync(tar, { force: true }); // đường tương đối: GNU tar trên Windows hiểu "C:" là máy ở xa
  log(`  ${name}: chép @ ${rev.slice(0, 7)}, cài phụ thuộc…`); sh(install, dir);
  writeFileSync(stamp, rev); return dir;
}

function cake() {
  const repo = path.resolve(arg('cake', path.join(CORE, '..', 'open-cake')));
  const dir = prepare('open-cake', repo, arg('cake-ref', 'HEAD'), 'pnpm install --frozen-lockfile');
  const names = nameCheck(dir, ['apps/api/src', 'packages']);
  const tc = 'pnpm run -s typecheck';
  const api = path.join(dir, 'apps/api/node_modules/@bizcity');
  // mốc: đúng bản lõi app đang cài (liên kết pnpm gốc); đo xong trả lại liên kết gốc để lần sau mốc vẫn đúng
  // [2026-12-15 04:09 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.0 — nối MỌI gói @bizcity app có (thêm module-sdk, server): open-cake dùng module-sdk từ S019-5; chỉ nối platform + contracts
  //   thì module-sdk bản cũ kéo platform bản cũ ⇒ hai bản AnyActionDef trong một lần biên dịch, báo lỗi kiểu giả khi lõi đổi kiểu (0.9.0: docType payroll).
  const PKGS = ['platform', 'contracts', 'module-sdk', 'server'].filter((p) => existsSync(path.join(api, p)) && existsSync(path.join(CORE, 'packages', p)));
  const orig = Object.fromEntries(PKGS.map((p) => [p, realpathSync(path.join(api, p))]));
  const base = tscErrors(sh(tc, dir, true));
  for (const p of PKGS) link(path.join(CORE, 'packages', p), path.join(api, p));
  let now;
  try { now = tscErrors(sh(tc, dir, true)); } finally { for (const p of PKGS) link(orig[p], path.join(api, p)); }
  const runtime = process.argv.includes('--chay-that') ? cakeRuntime(dir) : null;
  return { names, base, now, pkgErr: new Set(), runtime };
}

// [2026-11-28 05:39 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 S001-5 — làn CHẠY THẬT (--chay-that): đóng lõi đang sửa thành tgz (tools/dong-goi.mjs), cài vào bản tạm
//   của open-cake bằng file: + overrides, chạy đủ test của app trên Postgres (CAKE_TEST_DATABASE_URL). Không nối junction vào thư mục lõi: junction kéo zod / fastify
//   của open-core ⇒ hai bản, instanceof ZodError sai (PHASE-001 nhật ký S001-2). Xong trả package.json / lockfile gốc của bản tạm.
function cakeRuntime(dir) {
  const url = process.env.CAKE_TEST_DATABASE_URL;
  if (!url) return { skipped: 'thiếu CAKE_TEST_DATABASE_URL' };
  const ver = JSON.parse(readFileSync(path.join(CORE, 'package.json'), 'utf8')).version;
  const out = path.join(WORK, 'tgz'); rmSync(out, { recursive: true, force: true });
  sh(`node tools/dong-goi.mjs ${ver} "${out}"`, CORE);
  const files = ['apps/api/package.json', 'package.json', 'pnpm-lock.yaml'];
  const saved = Object.fromEntries(files.map((f) => [f, readFileSync(path.join(dir, f), 'utf8')]));
  const tgz = (p) => `file:${path.join(out, `bizcity-${p}-${ver}.tgz`).split(path.sep).join('/')}`;
  try {
    const api = JSON.parse(saved['apps/api/package.json']); api.dependencies['@bizcity/contracts'] = tgz('contracts'); api.dependencies['@bizcity/platform'] = tgz('platform');
    writeFileSync(path.join(dir, 'apps/api/package.json'), JSON.stringify(api, null, 2) + '\n');
    const root = JSON.parse(saved['package.json']); root.pnpm = { ...(root.pnpm ?? {}), overrides: { ...(root.pnpm?.overrides ?? {}), '@bizcity/contracts': tgz('contracts') } };
    writeFileSync(path.join(dir, 'package.json'), JSON.stringify(root, null, 2) + '\n');
    sh('pnpm install --no-frozen-lockfile', dir);
    process.env.TEST_DATABASE_URL = url; // test của app đọc TEST_DATABASE_URL; thiếu ⇒ test CSDL bị bỏ qua âm thầm
    const r = sh(`pnpm exec vitest run`, dir, true).replace(/\x1b\[[0-9;]*m/g, '');
    const m = /Tests\s+(?:(\d+) failed \| )?(\d+) passed(?: \| (\d+) skipped)?/.exec(r);
    return { failed: Number(m?.[1] ?? (m ? 0 : NaN)), passed: Number(m?.[2] ?? 0), skipped: Number(m?.[3] ?? 0), tail: m ? r.split('\n').filter((l) => /FAIL|Tests /.test(l)).slice(0, 12) : r.trim().split('\n').slice(-8) }; // [2026-11-28 07:52 PM Johnny Chu - Chu Hoàng Anh] S003-14 — vitest dừng trước dòng tổng ⇒ in đuôi để thấy lý do
  } finally {
    for (const f of files) writeFileSync(path.join(dir, f), saved[f]);
    sh('pnpm install --frozen-lockfile', dir, true);
  }
}

mkdirSync(WORK, { recursive: true });
log(`open-core @ ${sh('git rev-parse --short HEAD', CORE).trim()} — dựng gói lõi…`);
// [2026-12-01 06:45 PM Johnny Chu - Chu Hoàng Anh] S004-DG K-5 — cài lại theo pnpm-lock.yaml trước khi dựng: node_modules cũ (lock đã đổi, vd zod 3 → 4) cho lỗi kiểu giả ở chính lõi
sh('pnpm install --frozen-lockfile', CORE);
sh('pnpm run -s build', CORE);
let fail = 0;
for (const [name, fn] of [['open-cake', cake]]) {
  if (ONLY && !name.includes(ONLY)) continue;
  log(`\n── ${name}`);
  try {
    const r = await fn();
    const fresh = [...r.now].filter((e) => !r.base.has(e));
    const fixed = [...r.base].filter((e) => !r.now.has(e));
    log(`  khớp tên: ${r.n ?? r.names.n} import · thiếu ${r.names.miss.length}`); for (const m of r.names.miss.slice(0, 30)) log(`    ✗ ${m}`);
    if (r.pkgErr.size) { log(`  ✗ gói lõi không dựng được trong app (${r.pkgErr.size} lỗi)`); for (const e of [...r.pkgErr].slice(0, 10)) log(`    ${e}`); }
    log(`  khớp kiểu: mốc ${r.base.size} lỗi · trên lõi đang sửa ${r.now.size} · MỚI ${fresh.length} · hết ${fixed.length}`);
    for (const e of fresh.slice(0, 40)) log(`    ✗ ${e}`);
    if (typeof r.runtime?.skipped === 'string') log(`  chạy thật: bỏ qua (${r.runtime.skipped})`);
    else if (r.runtime?.base) {
      // [2026-11-29 04:25 PM Johnny Chu - Chu Hoàng Anh] S004-W1-10 — open-ketoan: so với mốc nền riêng; chặn khi có tệp test hỏng MỚI hoặc vitest dừng trước dòng tổng
      const b = r.runtime.base, n = r.runtime;
      const moi = n.failedFiles.filter((x) => !(b.failedFiles ?? []).includes(x)), het = (b.failedFiles ?? []).filter((x) => !n.failedFiles.includes(x));
      if (b.skipped && typeof b.skipped === 'string') log(`  chạy thật: bỏ qua (${b.skipped})`);
      else {
        log(`  chạy thật: nền riêng ${b.passed} qua · ${b.failed} hỏng · ${b.skipped} bỏ qua (${b.filesFailed} tệp hỏng) | trên lõi ${n.passed} qua · ${n.failed} hỏng · ${n.skipped} bỏ qua (${n.filesFailed} tệp hỏng) · tệp hỏng MỚI ${moi.length} · hết ${het.length}`);
        for (const x of moi.slice(0, 40)) log(`    ✗ ${x}`);
        if (!n.total) { log('    vitest dừng trước dòng tổng:'); for (const l of n.tail) log(`    ${l.trim()}`); }
        if (moi.length || !n.total) fail++;
        r.runtimeRes = { base: b, now: n, moi, het };
      }
    } else if (r.runtime) { log(`  chạy thật (tgz): ${r.runtime.passed} test qua · ${r.runtime.failed} hỏng · ${r.runtime.skipped} bỏ qua`); if (r.runtime.failed !== 0) { fail++; for (const l of r.runtime.tail) log(`    ${l.trim()}`); } }
    const res = { app: name, at: new Date().toISOString(), core: sh('git rev-parse HEAD', CORE).trim(), names: r.names.n, namesMissing: r.names.miss.length, base: r.base.size, now: r.now.size, fresh, fixed, runtime: r.runtimeRes ?? null };
    writeFileSync(path.join(WORK, `${name}.json`), JSON.stringify(res, null, 2));
    if (r.names.miss.length || r.pkgErr.size) fail++;
    if (fresh.length) fail += process.argv.includes('--strict') ? 1 : 0;
  } catch (e) { fail++; log(`  ✗ không chạy được: ${String(e.message).split('\n').slice(0, 6).join(' | ')}`); }
}
log(`\nKẾT LUẬN: ${fail ? 'KHÔNG ĐẠT' : 'ĐẠT'} (bản ghi: ${WORK})${process.argv.includes('--strict') ? '' : ' — lỗi kiểu mới chỉ báo, chặn khi --strict'}`);
process.exitCode = fail ? 1 : 0;
