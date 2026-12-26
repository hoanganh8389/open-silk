#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-26 09:09 PM Johnny Chu - Chu Hoàng Anh] LANES 964(1) (SC-CACHE-P2) — chạy bộ test lõi với CACHE=off: kết quả nghiệp vụ không được phụ thuộc lớp đệm.
//   Ca kiểm chính cơ chế đệm tự bỏ qua có lý do khi CACHE=off. Chạy được trên Windows / Linux (không cần cross-env).
//   Dùng: pnpm test:cache-off [-- <tệp test khác>]   (cần TEST_DATABASE_URL như pnpm test; mặc định: platform + server)
import { spawnSync } from 'node:child_process';
import { globSync } from 'node:fs';

const files = process.argv.slice(2).filter((a) => a !== '--');
// node --test hiểu đối số là mẫu glob: đường dẫn Windows có "\\" không khớp gì và vẫn thoát 0 ⇒ tự mở rộng mẫu, không có tệp nào thì báo lỗi.
const globs = (files.length ? files : ['packages/platform/test/*.test.mjs', 'packages/server/test/*.test.mjs']).map((g) => g.replaceAll('\\', '/'));
const found = globs.flatMap((g) => globSync(g));
if (!found.length) { console.error(`test:cache-off: không có tệp test nào khớp ${globs.join(' ')}`); process.exit(2); }
// Ca STAB có bằng chứng ghim theo băm tệp test (docs/trust/stability-evidence-latest.json): không sửa tệp để thêm điều kiện bỏ qua, mà bỏ qua ở đây, có lý do.
const BO_QUA = [
  ['STAB SI-03 negative', 'đột biến cần đệm phân quyền cũ để tái hiện — tắt đệm thì không có gì để bắt'],
];
for (const [ten, lyDo] of BO_QUA) console.log(`test:cache-off: bỏ qua "${ten}" — ${lyDo}`);
// NODE_TEST_CONTEXT của tiến trình cha (khi gọi từ trong một node --test) làm tiến trình con báo về cha và luôn thoát 0 ⇒ bỏ đi.
const { NODE_TEST_CONTEXT: _cha, ...env } = process.env;
const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...BO_QUA.map(([ten]) => `--test-skip-pattern=^${ten}`), ...found], { stdio: 'inherit', env: { ...env, CACHE: 'off' } });
process.exit(r.status ?? 1);
