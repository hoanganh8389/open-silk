#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// @bizcity-layer platform
// [2026-12-10 10:56 PM Johnny Chu - Chu Hoàng Anh] LCQ-05 — pilot Lean Code ở open-silk (bizcity-platform PHASE-005; chủ duyệt 2026-12-10 "pilot + đưa vào rubric"): bọc mỏng cho phép kiểm T09.code-quality
//   của docs/trust/trust-rubric.json. Bộ so nợ ở bizcity-platform (bizcity_code_quality@1); analyzer ghim ở tools/lean-code (chỉ dev, ngoài workspace — ADR-0002).
//   BIZCITY_PLATFORM_DIR=<bản sao bizcity-platform> node tools/kiem-lean-code.mjs [--changed <base>]
//   Thoát: mã của code-quality-check (0 ĐẠT · 1 KHÔNG ĐẠT / BỊ CHẶN / CHƯA ĐO) · 2 thiếu BIZCITY_PLATFORM_DIR hoặc công cụ — không bao giờ coi là đạt.
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = process.env.BIZCITY_PLATFORM_DIR;
const tool = dir && path.join(dir, 'tools', 'code-quality-check.mjs');
if (!tool || !existsSync(tool)) {
  console.error(`kiem-lean-code: thiếu ${dir ? tool : 'BIZCITY_PLATFORM_DIR'} — đặt BIZCITY_PLATFORM_DIR về bản sao bizcity-platform (main)`);
  process.exit(2);
}
const r = spawnSync(process.execPath, [tool, 'check', '--repo', ROOT, ...process.argv.slice(2)], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
if (out) console.log(out);
const last = out.split(/\r?\n/).filter((l) => l.startsWith('code-quality-check:')).pop();
console.log(`kiem-lean-code: ${last ? last.slice('code-quality-check: '.length) : `không đọc được kết quả (mã thoát ${r.status})`}`);
process.exit(r.status ?? 1);
