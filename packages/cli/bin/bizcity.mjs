#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 (S005-ML-3, ADR-0014) — lệnh `bizcity` / `opensilk`: gọi main, in xong rồi thoát (thao tác tại chỗ mở pool CSDL của lõi — không đợi pool tự đóng).
import { main } from '../src/cli.mjs';

const code = await main(process.argv.slice(2), { env: process.env, cwd: process.cwd(), stdout: (s) => process.stdout.write(s), stderr: (s) => process.stderr.write(s) });
// [2026-12-08 Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 2 — main đã đóng pool (closeDatabase) nên để tiến trình tự thoát; ép process.exit giữa lúc addon gốc còn dọn từng làm Windows sập 0xC0000409. Bộ hẹn giờ unref chỉ là lưới an toàn nếu còn handle treo.
process.exitCode = code;
setTimeout(() => process.exit(code), 3000).unref();
