#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 10:10 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-33 — `opensilk release check`: kiểm một thư mục phát hành (sau dong-goi) hoặc bộ tệp tải từ GitHub Release.
//   Dùng: node tools/kiem-ban-phat-hanh.mjs <thư mục> [--json]   ⇒ thoát 0 = đạt, 1 = có lỗi (liệt kê), 2 = dùng sai.
//   Kiểm (tools/ban-phat-hanh.mjs › checkRelease): manifest + SHA256SUMS + sha256 / integrity từng tệp, package.json trong tgz (tên, phiên bản, không workspace:,
//   không điều kiện development, @bizcity/* trỏ tệp cùng bản), SBOM đủ gói + phụ thuộc chạy thật.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkRelease } from './ban-phat-hanh.mjs';
import { RELEASE_PACKAGES } from '../packages/cli/src/release-check.mjs';
import { NAMESPACE, SIGNATURE, signatureProblem, verifyReleaseSignature } from '../packages/cli/src/release-signature.mjs';
import { readFileSync } from 'node:fs';

// [2026-12-16 12:30 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-02b — danh sách gói phát hành sống ở packages/cli/src/release-check.mjs (một nơi), xuất lại cho chỗ gọi cũ
export { RELEASE_PACKAGES };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith('--'));
  if (!dir) { console.error('Dùng: node tools/kiem-ban-phat-hanh.mjs <thư mục phát hành> [--json] [--chua-ky]'); process.exit(2); }
  const errs = checkRelease(path.resolve(dir), { expect: RELEASE_PACKAGES });
  // [2026-12-16 03:07 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-01b — chữ ký người phát hành; --chua-ky: kiểm trước khi chủ ký (thiếu chữ ký không tính lỗi, nhưng in lệnh ký)
  let version = null; try { version = JSON.parse(readFileSync(path.join(path.resolve(dir), 'release-manifest.json'), 'utf8')).version; } catch { /* checkRelease đã báo */ }
  const sig = verifyReleaseSignature(path.resolve(dir), { version });
  const beforeSigning = args.includes('--chua-ky') && sig.state === 'UNSIGNED';
  const bad = beforeSigning ? null : signatureProblem(sig);
  if (bad) errs.push(bad);
  if (beforeSigning) console.error(`chưa ký (${version}) — chủ dự án ký rồi kiểm lại không có --chua-ky:\n  ssh-keygen -Y sign -f <khoá bí mật> -n ${NAMESPACE} ${path.join(dir, 'release-manifest.json')}   # tạo ${SIGNATURE}`);
  if (args.includes('--json')) console.log(JSON.stringify({ ok: errs.length === 0, errors: errs, signature: sig }));
  else console.log(errs.length ? `kiem-ban-phat-hanh: ${errs.length} lỗi — KHÔNG ĐẠT\n${errs.map((e) => `  ✗ ${e}`).join('\n')}` : `kiem-ban-phat-hanh: manifest, SHA256SUMS, SBOM, package.json trong tgz — ĐẠT · chữ ký ${sig.state}${sig.state === 'VERIFIED' ? ` (${sig.signer})` : ''}`);
  process.exit(errs.length ? 1 : 0);
}
