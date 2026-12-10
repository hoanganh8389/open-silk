#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// @bizcity-layer platform
// [2026-12-10 11:55 PM Johnny Chu - Chu Hoàng Anh] LCQ-04 — pilot chỉ báo Bizcity Open Library (bizcity-platform PHASE-005 · 30 V2-4; Q-LCL-8 advisory trước): bọc mỏng cho
//   `symbol-inventory advise` — symbol công khai mới / đổi chữ ký trong gói thư viện (allowlist) thiếu mô tả TSDoc hoặc thẻ @bizcity-role.
//   BIZCITY_PLATFORM_DIR=<bản sao bizcity-platform> node tools/kiem-thu-vien.mjs [--json]
//   Luôn thoát 0 khi chạy được (chỉ báo, không chặn); 2 khi thiếu BIZCITY_PLATFORM_DIR / công cụ — in rõ, không coi là đạt.
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = process.env.BIZCITY_PLATFORM_DIR;
const tool = dir && path.join(dir, 'tools', 'symbol-inventory.mjs');
if (!tool || !existsSync(tool)) {
  console.error(`kiem-thu-vien: BỎ QUA (không phải đạt) — thiếu ${dir ? tool : 'BIZCITY_PLATFORM_DIR'}; đặt BIZCITY_PLATFORM_DIR về bản sao bizcity-platform (main)`);
  process.exit(2);
}
const r = spawnSync(process.execPath, [tool, 'advise', '--repo', ROOT, ...process.argv.slice(2)], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
process.stdout.write(r.stdout ?? '');
process.stderr.write(r.stderr ?? '');
process.exit(r.status === 0 ? 0 : 2);
