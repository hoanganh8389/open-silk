// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 05:58 PM Võ Hoàng] VFER-024 (ADR-0025 D2) — chạy thay node --test khi không có trình duyệt: in SKIP và (nếu có đường) ghi JUnit 0 ca
//   ⇒ Sổ bằng chứng ghi SKIPPED (NO_TESTS). node --test đếm mỗi tệp là một ca, nên chạy nó trên tệp không đăng ký ca nào sẽ thành "PASS" giả.
import { writeFileSync } from 'node:fs';

const [soTep, junit] = process.argv.slice(2);
console.log(`SKIP: không có Edge / Chrome (đặt BIZCITY_BROWSER=<đường>) — ${soTep} tệp test trình duyệt chưa chạy`);
if (junit) writeFileSync(junit, '<?xml version="1.0" encoding="utf-8"?>\n<testsuites tests="0" failures="0" skipped="0"></testsuites>\n');
