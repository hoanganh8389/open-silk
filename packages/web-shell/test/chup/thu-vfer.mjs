// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-14 06:59 PM Johnny Chu - Chu Hoàng Anh] VFER-001…008 (#699–#706) — thử TƯƠNG TÁC THẬT (Edge headless): tiêu điểm, phím, hộp lồng nhau, sửa dòng, chọn phạm vi, xem nhanh.
// [2026-12-22 03:42 PM Võ Hoàng] VFER-024 (ADR-0025 D1) — kịch bản đã chuyển sang thao tác THẬT qua CDP ở test/trinh-duyet/vfer-tuong-tac.test.mjs; tệp này chỉ còn là lối gọi cũ.
//   Không thuộc `pnpm test`; không có trình duyệt ⇒ SKIP (không phải PASS). Ghi Sổ bằng chứng: node packages/web-shell/test/trinh-duyet/chay.mjs
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const tep = fileURLToPath(new URL('../trinh-duyet/vfer-tuong-tac.test.mjs', import.meta.url));
process.exitCode = spawnSync(process.execPath, ['--test', tep], { stdio: 'inherit' }).status ?? 1;
