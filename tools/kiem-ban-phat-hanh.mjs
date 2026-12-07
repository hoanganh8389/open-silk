#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 10:10 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-33 — `opensilk release check`: kiểm một thư mục phát hành (sau dong-goi) hoặc bộ tệp tải từ GitHub Release.
//   Dùng: node tools/kiem-ban-phat-hanh.mjs <thư mục> [--json]   ⇒ thoát 0 = đạt, 1 = có lỗi (liệt kê), 2 = dùng sai.
//   Kiểm (tools/ban-phat-hanh.mjs › checkRelease): manifest + SHA256SUMS + sha256 / integrity từng tệp, package.json trong tgz (tên, phiên bản, không workspace:,
//   không điều kiện development, @bizcity/* trỏ tệp cùng bản), SBOM đủ gói + phụ thuộc chạy thật.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkRelease } from './ban-phat-hanh.mjs';

// [2026-12-07 10:53 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 (cll:0002) — phát hành 0.8.0-beta.10 — bộ phát hành phải có @bizcity/cli
export const RELEASE_PACKAGES = ['contracts', 'platform', 'module-sdk', 'server', 'testing', 'catalog', 'web-shell', 'cli'];

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith('--'));
  if (!dir) { console.error('Dùng: node tools/kiem-ban-phat-hanh.mjs <thư mục phát hành> [--json]'); process.exit(2); }
  const errs = checkRelease(path.resolve(dir), { expect: RELEASE_PACKAGES });
  if (args.includes('--json')) console.log(JSON.stringify({ ok: errs.length === 0, errors: errs }));
  else console.log(errs.length ? `kiem-ban-phat-hanh: ${errs.length} lỗi — KHÔNG ĐẠT\n${errs.map((e) => `  ✗ ${e}`).join('\n')}` : 'kiem-ban-phat-hanh: manifest, SHA256SUMS, SBOM, package.json trong tgz — ĐẠT');
  process.exit(errs.length ? 1 : 0);
}
