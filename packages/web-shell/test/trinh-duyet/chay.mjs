#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 03:42 PM Võ Hoàng] VFER-024 (ADR-0025 D3, D7) — một lệnh chạy mọi test trình duyệt của web-shell và ghi MỘT lượt vào Sổ bằng chứng (@bizcity/testing, ADR-0016).
//   node packages/web-shell/test/trinh-duyet/chay.mjs              # build dist nếu thiếu, chạy, ghi lượt `web-shell-browser` (LOCAL_ONLY — CI chưa chạy)
//   node packages/web-shell/test/trinh-duyet/chay.mjs --khong-ghi  # chỉ chạy, không ghi sổ
//   node packages/web-shell/test/trinh-duyet/chay.mjs --ghi-anh-moc   # ghi lại ảnh mốc so ảnh của hệ điều hành này (có chủ ý; [2026-12-22 03:58 PM Võ Hoàng] VFER-024 (ADR-0025 D4))
//   Không có trình duyệt ⇒ các tệp không đăng ký ca nào ⇒ lượt SKIPPED (NO_TESTS), không bao giờ PASS. Không thuộc `pnpm test` (chưa quyết, ADR-0025 Q-0025-2).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { timTrinhDuyet } from './cdp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const goc = path.resolve(here, '../../../..');
const tsc = path.join(goc, 'node_modules/typescript/bin/tsc');
const dung = (moTa, tsconfig, xong) => {
  if (existsSync(xong)) return;
  console.log(`dựng ${moTa}…`);
  const r = spawnSync(process.execPath, [tsc, '-p', tsconfig], { cwd: goc, stdio: 'inherit' });
  if (r.status !== 0) { console.error(`không dựng được ${moTa}`); process.exit(r.status ?? 1); }
};
dung('@bizcity/web-shell', 'packages/web-shell/tsconfig.json', path.join(goc, 'packages/web-shell/dist/index.js'));

const tep = readdirSync(here).filter((f) => f.endsWith('.test.mjs')).sort().map((f) => path.join(here, f));
const ghi = !process.argv.includes('--khong-ghi');
if (process.argv.includes('--ghi-anh-moc')) process.env.BIZCITY_GHI_ANH_MOC = '1';
const tam = mkdtempSync(path.join(tmpdir(), 'bz-tdu-junit-'));
const junit = path.join(tam, 'junit.xml');
// node --test đếm mỗi tệp là một ca ⇒ không có trình duyệt thì KHÔNG chạy node --test (5 tệp rỗng sẽ thành "5 ca đạt");
// thay bằng bo-qua.mjs: in SKIP và ghi JUnit 0 ca ⇒ Sổ bằng chứng ghi SKIPPED (NO_TESTS), không bao giờ PASS (ADR-0025 D2)
const coTrinhDuyet = timTrinhDuyet() !== null;
const boQua = [path.join(here, 'bo-qua.mjs'), String(tep.length), ...(ghi ? [junit] : [])];
const nodeTest = !coTrinhDuyet ? boQua : ['--test', '--test-concurrency=1', '--test-reporter=spec', '--test-reporter-destination=stdout', ...(ghi ? ['--test-reporter=junit', `--test-reporter-destination=${junit}`] : []), ...tep];

let r;
if (ghi) {
  dung('Sổ bằng chứng (@bizcity/testing)', 'packages/testing/tsconfig.evidence.json', path.join(goc, 'packages/testing/dist/evidence/index.js'));
  r = spawnSync(process.execPath, [path.join(goc, 'tools/ghi-bang-chung.mjs'), '--kind', 'test', '--name', 'web-shell-browser', '--report-file', junit, '--', process.execPath, ...nodeTest], { cwd: goc, stdio: 'inherit' });
  console.log('Lượt chạy trên máy này: LOCAL_ONLY (CI chưa chạy).');
} else r = spawnSync(process.execPath, nodeTest, { cwd: goc, stdio: 'inherit' });
rmSync(tam, { recursive: true, force: true });
process.exitCode = r.status ?? 1;
