#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 (S005-ML-3, ADR-0014) — lệnh `bizcity` / `opensilk`: gọi main, in xong rồi thoát (thao tác tại chỗ mở pool CSDL của lõi — không đợi pool tự đóng).
import { main } from '../src/cli.mjs';

const code = await main(process.argv.slice(2), { env: process.env, cwd: process.cwd(), stdout: (s) => process.stdout.write(s), stderr: (s) => process.stderr.write(s) });
process.stdout.write('', () => process.stderr.write('', () => process.exit(code)));
