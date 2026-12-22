// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-14 11:51 PM Johnny Chu - Chu Hoàng Anh] VFER-009…012 (#708…#711) — thử TƯƠNG TÁC THẬT (Edge headless): phím đi dòng, ô tìm giữ tiêu điểm, cây, mở chi tiết, gộp ô ở màn rộng / hẹp.
// [2026-12-22 03:42 PM Võ Hoàng] VFER-024 (ADR-0025 D1) — kịch bản đã chuyển sang thao tác THẬT qua CDP ở test/trinh-duyet/luoi-dong.test.mjs; tệp này chỉ còn là lối gọi cũ.
//   Không thuộc `pnpm test`; không có trình duyệt ⇒ SKIP (không phải PASS). Ghi Sổ bằng chứng: node packages/web-shell/test/trinh-duyet/chay.mjs
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const tep = fileURLToPath(new URL('../trinh-duyet/luoi-dong.test.mjs', import.meta.url));
process.exitCode = spawnSync(process.execPath, ['--test', tep], { stdio: 'inherit' }).status ?? 1;
