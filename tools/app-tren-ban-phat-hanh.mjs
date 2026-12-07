#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-05 02:42 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 9 (Trust A04 — chủ duyệt "theo đề xuất" 2026-12-05) — chạy test của MỘT app trong repo trên bản lõi ĐÃ PHÁT HÀNH.
/**
 * App trong repo (examples/<tên>) luôn dựng cùng lõi đang sửa ⇒ app lặng lẽ dựa vào thứ lõi chưa phát hành mà không ai biết. Công cụ này:
 *   1. dựng worktree của open-silk ở thẻ phát hành (mặc định: thẻ v* mới nhất), cài + build ở đó (dùng lại nếu đã có, kiểm đúng commit của thẻ);
 *   2. chạy test của app HIỆN TẠI với OPENSILK_CORE=<worktree> — core.mjs của app (TPL-5) nạp lõi + _csdl.mjs từ bản phát hành, không từ repo đang sửa.
 *   Thoát 1 khi có test trượt / tệp hỏng; in "KẾT LUẬN: ĐẠT | KHÔNG ĐẠT". Ca bị bỏ qua (thiếu CSDL…) ⇒ KHÔNG ĐẠT (không tính là đạt).
 *
 *   node tools/app-tren-ban-phat-hanh.mjs [--app examples/personal-assets] [--ref v0.8.0-beta.2] [--work <thư mục>]
 *   Cần TEST_DATABASE_URL (test của app dùng Postgres thật).
 */
import { existsSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const sh = (cmd, args, cwd, o = {}) => spawnSync(cmd, args, { cwd, encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 256 * 1024 * 1024, ...o });
// [2026-12-05 03:03 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 9 — git KHÔNG qua shell: trên Windows cmd.exe ăn dấu ^ của 'thẻ^{commit}' (lần chạy đầu: invalid reference); chỉ pnpm (.cmd) cần shell
const run = (cmd, args, cwd) => spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const git = (...a) => run('git', a, ROOT).stdout.trim();

const APP = path.resolve(ROOT, arg('app', 'examples/personal-assets'));
const REF = arg('ref', git('tag', '--list', 'v*', '--sort=-creatordate').split(/\r?\n/)[0]);
if (!REF) { console.log('Không có thẻ phát hành v* — KẾT LUẬN: KHÔNG ĐẠT'); process.exit(1); }
const SHA = git('rev-parse', '--verify', '--quiet', `${REF}^{commit}`);
// [2026-12-05 03:08 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 9 — thẻ không có ⇒ nói thẳng (trước: lỗi git worktree khó hiểu)
if (!/^[0-9a-f]{40}$/.test(SHA)) { console.log(`Không có thẻ ${REF} trong repo (git fetch --tags?) — KẾT LUẬN: KHÔNG ĐẠT`); process.exit(1); }
const WORK = path.resolve(arg('work', path.join(tmpdir(), `open-silk-ban-${REF.replace(/[^A-Za-z0-9.-]/g, '_')}`)));
if (!existsSync(path.join(APP, 'core.mjs'))) { console.log(`${path.relative(ROOT, APP)} không có core.mjs (TPL-5) — không chạy được trên lõi khác. KẾT LUẬN: KHÔNG ĐẠT`); process.exit(1); }
if (!process.env.TEST_DATABASE_URL) { console.log('Cần TEST_DATABASE_URL — KẾT LUẬN: KHÔNG ĐẠT'); process.exit(1); }

console.log(`app ${path.relative(ROOT, APP)} trên lõi ${REF} (${SHA.slice(0, 10)})`);
// 1. worktree ở thẻ phát hành (dùng lại nếu đúng commit)
if (existsSync(WORK) && run('git', ['rev-parse', 'HEAD'], WORK).stdout.trim() !== SHA) { console.log(`  thư mục ${path.basename(WORK)} không ở ${REF} — xoá rồi dựng lại`); run('git', ['worktree', 'remove', '--force', WORK], ROOT); }
if (!existsSync(WORK)) {
  const w = run('git', ['worktree', 'add', '--detach', WORK, SHA], ROOT);
  if (w.status !== 0) { console.log(`  không dựng được worktree: ${w.stderr.trim().slice(0, 200)} — KẾT LUẬN: KHÔNG ĐẠT`); process.exit(1); }
}
if (!existsSync(path.join(WORK, 'packages/platform/dist/core/actions.js'))) {
  console.log('  cài + build lõi phát hành…');
  const i = sh('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], WORK);
  if (i.status !== 0) { console.log(`  pnpm install lỗi: ${(i.stderr || i.stdout).trim().split(/\r?\n/).slice(-2).join(' / ').slice(0, 300)} — KẾT LUẬN: KHÔNG ĐẠT`); process.exit(1); }
  const b = sh('pnpm', ['-r', 'build'], WORK);
  if (b.status !== 0) { console.log(`  build lõi phát hành lỗi: ${(b.stderr || b.stdout).trim().split(/\r?\n/).slice(-2).join(' / ').slice(0, 300)} — KẾT LUẬN: KHÔNG ĐẠT`); process.exit(1); }
}
// 2. test của app hiện tại trên lõi phát hành
const tests = readdirSync(path.join(APP, 'test')).filter((f) => f.endsWith('.test.mjs')).sort().map((f) => path.join(APP, 'test', f));
let pass = 0, fail = 0, skip = 0;
const lost = [];
for (const f of tests) {
  const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=tap', f], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, OPENSILK_CORE: WORK }, timeout: 600_000, maxBuffer: 64 * 1024 * 1024 });
  const top = String(r.stdout).split(/\r?\n/).filter((l) => /^(not ok|ok) \d+ - /.test(l));
  const p = top.filter((l) => l.startsWith('ok') && !/# (SKIP|TODO)/.test(l)).length; const s = top.filter((l) => /# (SKIP|TODO)/.test(l)).length; const x = top.length - p - s;
  pass += p; skip += s; fail += x + (top.length ? 0 : 1);
  if (x || !top.length) lost.push(`${path.basename(f)}${top.length ? `: ${top.filter((l) => l.startsWith('not ok')).map((l) => l.replace(/^not ok \d+ - /, '').slice(0, 80)).join(' · ')}` : ' (hỏng khi nạp)'}`);
  console.log(`  ${x || !top.length ? '✗' : s ? '–' : '✓'} ${path.basename(f)} — ${top.length} ca: ${p} qua · ${x} trượt · ${s} bỏ qua`);
}
for (const l of lost) console.log(`  ✗ ${l}`);
const ok = !fail && !skip && pass > 0;
console.log(`app-tren-ban-phat-hanh: ${tests.length} tệp · ${pass} qua · ${fail} trượt · ${skip} bỏ qua trên ${REF}`);
console.log(`KẾT LUẬN: ${ok ? 'ĐẠT' : 'KHÔNG ĐẠT'}`);
process.exitCode = ok ? 0 : 1;
