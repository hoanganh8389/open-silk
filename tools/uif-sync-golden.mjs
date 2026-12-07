#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// @bizcity-layer platform
// [2026-12-05 07:26 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-2 — chép sáu hồ sơ vòng đời vàng của open-platform (bizcity_item_lifecycle@1, schema/item-lifecycle/golden-profiles.json) vào mã: packages/contracts/src/item-lifecycle-golden.ts.
//   node tools/uif-sync-golden.mjs [đường dẫn golden-profiles.json]   # mặc định: ../bizcity-platform hoặc $BIZCITY_PLATFORM_DIR
//   node tools/uif-sync-golden.mjs --check                              # mã đã khớp bản chủ chưa (chỉ đọc; mã thoát 1 nếu lệch)
// Nguồn chủ là open-platform; sửa ở đó trước (R-PLAT-6), rồi chạy lại tệp này. Không sửa tay tệp sinh ra.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'packages/contracts/src/item-lifecycle-golden.ts');
const args = process.argv.slice(2);
const check = args.includes('--check');
const given = args.find((a) => !a.startsWith('--'));
const src = given ? resolve(given) : join(process.env.BIZCITY_PLATFORM_DIR ?? resolve(ROOT, '..', 'bizcity-platform'), 'schema/item-lifecycle/golden-profiles.json');
if (!existsSync(src)) { console.error(`Không thấy ${src} (đặt BIZCITY_PLATFORM_DIR hoặc truyền đường dẫn)`); process.exit(2); }
const raw = JSON.parse(readFileSync(src, 'utf8'));
const { $comment: _c, ...golden } = raw;
const sha = createHash('sha256').update(JSON.stringify(golden)).digest('hex');
const body = `// @bizcity-layer P module-sdk
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// TỆP SINH RA bởi tools/uif-sync-golden.mjs từ open-platform schema/item-lifecycle/golden-profiles.json (bizcity_item_lifecycle@1 ${golden.version}) — KHÔNG sửa tay.
// [2026-12-05 07:26 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-2 — sáu hồ sơ vòng đời vàng + sổ năng lực: nguồn chủ là open-platform.
import type { GoldenProfiles } from './item-lifecycle.js';

/** sha256 của JSON chuẩn hoá của bản chủ (bỏ $comment): test đối chiếu với open-platform khi có. */
export const GOLDEN_SHA256 = '${sha}';
export const GOLDEN_PROFILES: GoldenProfiles = ${JSON.stringify(golden, null, 2)};
`;
if (check) {
  const cur = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
  if (cur !== body) { console.error('LỆCH: item-lifecycle-golden.ts khác bản chủ — chạy node tools/uif-sync-golden.mjs'); process.exit(1); }
  console.log(`khớp bản chủ ${golden.version} (${sha.slice(0, 12)})`);
  process.exit(0);
}
writeFileSync(OUT, body);
console.log(`đã ghi ${OUT} (${golden.version}, ${sha.slice(0, 12)})`);
