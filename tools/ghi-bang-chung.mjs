#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// @bizcity-layer platform
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P2 (ADR-0016 D5) — bọc mỏng cho lệnh chính thức của open-silk: `node tools/ghi-bang-chung.mjs --kind test -- <lệnh cũ>`.
//   Không có bản thứ hai: nạp CLI của @bizcity/testing/evidence trong cùng tiến trình như `bizcity-evidence run …` (Ctrl+C tới đúng trình xử lý ⇒ ABORTED).
process.argv.splice(2, 0, 'run');
await import('../packages/testing/bin/bizcity-evidence.mjs');
