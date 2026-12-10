#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-06 11:50 AM Johnny Chu - Chu Hoàng Anh] UIF-CANON-1 — CỔNG kiểm "nghiệp vụ viết thêm đi theo UIF từ lõi" (chuẩn bizcity_item_lifecycle@1 §11, R-STD-UIF-17…22).
//   Chạy trên MỘT thư mục ứng dụng (open-ketoan, open-kiot, …) — không cần nằm trong repo này: OPENSILK_CORE không bắt buộc, chỉ cần Node.
//   node tools/kiem-uif-ung-dung.mjs --app <thư mục>            đo + so với sổ nợ (<app>/bizcity.uif-no.json): TĂNG hoặc tệp mới ⇒ thoát 1
//   node tools/kiem-uif-ung-dung.mjs --app <thư mục> --strict    MỌI vi phạm ⇒ thoát 1 (app mới: sổ nợ phải rỗng)
//   node tools/kiem-uif-ung-dung.mjs --app <thư mục> --ghi        ghi số đo hiện tại làm sổ nợ (chỉ khi KHÔNG tăng, trừ khi thêm --cho-phep-tang)
//   node tools/kiem-uif-ung-dung.mjs --self-test                 chạy trên tools/fixtures/uif-ung-dung: app đúng phải qua, mỗi app sai phải bị bắt đúng luật
//   Đây là kiểm TĨNH theo mẫu chữ (như kiem-ranh-gioi): bắt lối đi tắt phổ biến, KHÔNG chứng minh đúng nghiệp vụ. Bằng chứng chạy thật là test đường vàng của app (AC-5).
//   SKIP không phải PASS: AC-1.strict cần BIZCITY_PLATFORM_DIR (bộ kiểm item-lifecycle-check của open-platform); thiếu ⇒ SKIP, ghi rõ.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
// [2026-12-10 06:46 PM Johnny Chu - Chu Hoàng Anh] UIF-CLI-1 — phần lõi ở packages/cli/src/uif-check.mjs (cũng là `bizcity uif check`); tệp này giữ lệnh cũ + tự thử
import { LEDGER, presence, run, scan, summaryLine, writeLedger } from '../packages/cli/src/uif-check.mjs';
// AC3_MAPPING_TABLE — dấu nhận bản ≥ UIF-U1 (#595) mà app đang đọc (open-ketoan scripts/kiem-so-no-uif.mjs); luật thật ở packages/cli/src/uif-check.mjs. Giữ dòng này.

function selfTest() {
  const base = path.join(HERE, 'fixtures', 'uif-ung-dung');
  const want = { dung: [], 'sai-bang-theo-loai': ['AC-2'], 'sai-ghi-tat': ['AC-3'], 'dung-bang-ghep-ma': [], 'sai-danh-muc-tham-so': ['AC-3'], 'sai-chep-loi': ['AC-7'], 'sai-thieu-khai-bao': ['AC-1.declared'], 'sai-co-tien': ['AC-4.no-money'], 'sai-thieu-test': ['AC-5.golden-test'], 'sai-thieu-su-kien': ['AC-6.step-event'], 'dung-nap-tep': [], 'sai-nap-tep-khong-module': ['AC-6.step-event'] };
  let bad = 0;
  process.env.BIZCITY_PLATFORM_DIR = path.join(base, '__khong-co__');   // kết quả tự thử không phụ thuộc máy có bộ kiểm open-platform hay không (AC-1.strict ⇒ SKIP)
  for (const [name, expect] of Object.entries(want)) {
    const dir = path.join(base, name);
    if (!existsSync(dir)) { console.log(`✗ thiếu fixture ${name}`); bad++; continue; }
    const { found, files } = scan(dir); const pres = presence(dir, files, { platformDir: process.env.BIZCITY_PLATFORM_DIR });
    const got = [...pres.filter((p) => p.status === 'FAIL').map((p) => p.id), ...Object.keys(found)].sort();
    const ok = JSON.stringify(got) === JSON.stringify([...expect].sort());
    console.log(`${ok ? '✔' : '✗'} ${name} — ${expect.length ? `phải bắt đúng ${expect.join(', ')}` : 'phải qua sạch'}${ok ? '' : `; bắt được: ${got.join(', ') || '(không gì)'}`}`);
    if (!ok) bad++;
  }
  console.log(`kiem-uif-ung-dung --self-test: ${bad ? 'KHÔNG ĐẠT' : 'ĐẠT'} (${Object.keys(want).length} app dựng sẵn)`);
  process.exit(bad ? 1 : 0);
}

if (flag('--self-test')) selfTest();
const app = opt('--app');
if (!app) { console.error('cần --app <thư mục> hoặc --self-test'); process.exit(2); }
const dir = path.resolve(app);
if (!existsSync(dir)) { console.error(`không có thư mục ${dir}`); process.exit(2); }
const res = run(dir, { strict: flag('--strict'), platformDir: process.env.BIZCITY_PLATFORM_DIR ?? path.resolve(HERE, '..', '..', 'bizcity-platform') });
if (flag('--ghi')) {
  try { const w = writeLedger(dir, res, { allowIncrease: flag('--cho-phep-tang') }); console.log(`đã ghi ${LEDGER}: ${w.total} vi phạm còn nợ`); process.exit(0); }
  catch (e) { console.error(`${e.message.replace('thêm cờ cho phép tăng', 'thêm --cho-phep-tang')}`); process.exit(1); }
}
console.log(res.lines.join('\n'));
console.log(summaryLine(res));
process.exit(res.ok ? 0 : 1);
