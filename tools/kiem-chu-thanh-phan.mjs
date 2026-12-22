#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 03:46 PM Võ Hoàng] VFER-024 (ADR-0025 D5) — mỗi thành phần web-shell có chủ: bảng docs/ui/CHU-THANH-PHAN.json là nguồn, .github/CODEOWNERS sinh từ bảng.
//   node tools/kiem-chu-thanh-phan.mjs            # kiểm, chỉ CẢNH BÁO (thoát 0) — chưa là phép kiểm chặn (ADR-0025 Q-0025-2)
//   node tools/kiem-chu-thanh-phan.mjs --strict   # có phát hiện ⇒ thoát 1 (dùng trong test)
//   node tools/kiem-chu-thanh-phan.mjs --write    # sinh lại khối web-shell trong .github/CODEOWNERS từ bảng
//   --root <thư mục>                              # gốc repo khác (test)
// Phát hiện: CTP-1 tệp .tsx của gói chưa có dòng trong bảng · CTP-2 dòng trỏ tệp không còn · CTP-3 dòng trùng
//            CTP-4 CODEOWNERS lệch bảng (thiếu / thừa / khác tài khoản) · CTP-5 dòng thiếu lane
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BANG = 'docs/ui/CHU-THANH-PHAN.json';
const CODEOWNERS = '.github/CODEOWNERS';
const SRC = 'packages/web-shell/src';
const MO = '# >>> web-shell — sinh từ docs/ui/CHU-THANH-PHAN.json (node tools/kiem-chu-thanh-phan.mjs --write), không sửa tay';
const DONG = '# <<< web-shell';

/** Dòng CODEOWNERS mong đợi từ bảng: chỉ dòng có tài khoản GitHub đã biết (dòng không tài khoản thì không thể ghi vào CODEOWNERS). */
export function dongCodeowners(bang) {
  return bang.chu.filter((c) => c.github).map((c) => `/${c.tep} @${c.github}`);
}

/** Kiểm bảng với cây tệp và CODEOWNERS; trả [{ ma, tep, chu }]. */
export function kiem(root) {
  const bang = JSON.parse(readFileSync(path.join(root, BANG), 'utf8'));
  const loi = [];
  const thay = new Set();
  for (const c of bang.chu) {
    if (thay.has(c.tep)) loi.push({ ma: 'CTP-3', tep: c.tep, chu: 'dòng trùng trong bảng' });
    thay.add(c.tep);
    if (!existsSync(path.join(root, c.tep))) loi.push({ ma: 'CTP-2', tep: c.tep, chu: 'tệp không còn — bỏ dòng hoặc sửa đường' });
    if (!c.lane) loi.push({ ma: 'CTP-5', tep: c.tep, chu: 'thiếu lane' });
  }
  const dir = path.join(root, SRC);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.tsx')).sort()) {
    const tep = `${SRC}/${f}`;
    if (!thay.has(tep)) loi.push({ ma: 'CTP-1', tep, chu: 'thành phần chưa có chủ — thêm dòng vào docs/ui/CHU-THANH-PHAN.json' });
  }
  const co = existsSync(path.join(root, CODEOWNERS)) ? readFileSync(path.join(root, CODEOWNERS), 'utf8') : '';
  const khoi = khoiWebShell(co);
  const can = dongCodeowners(bang);
  if (khoi === null) loi.push({ ma: 'CTP-4', tep: CODEOWNERS, chu: 'chưa có khối web-shell — chạy --write' });
  else {
    const dang = khoi.filter((l) => l.trim() && !l.startsWith('#'));
    for (const l of can) if (!dang.includes(l)) loi.push({ ma: 'CTP-4', tep: CODEOWNERS, chu: `thiếu dòng: ${l}` });
    for (const l of dang) if (!can.includes(l)) loi.push({ ma: 'CTP-4', tep: CODEOWNERS, chu: `dòng không có trong bảng: ${l}` });
  }
  return loi;
}

/** Các dòng giữa hai mốc của khối web-shell; null khi chưa có khối. */
function khoiWebShell(text) {
  const l = text.split(/\r?\n/);
  const a = l.indexOf(MO); const b = l.indexOf(DONG);
  return a === -1 || b === -1 || b < a ? null : l.slice(a + 1, b);
}

/** Sinh lại khối web-shell của CODEOWNERS (giữ nguyên phần ngoài khối). */
export function ghi(root) {
  const bang = JSON.parse(readFileSync(path.join(root, BANG), 'utf8'));
  const f = path.join(root, CODEOWNERS);
  const cu = existsSync(f) ? readFileSync(f, 'utf8') : '';
  const khoi = [MO, '# Tệp không có tài khoản GitHub đã xác nhận (chủ là lane, xem bảng) không ghi ở đây.', ...dongCodeowners(bang), DONG];
  const l = cu.split(/\r?\n/);
  const a = l.indexOf(MO); const b = l.indexOf(DONG);
  const moi = a !== -1 && b > a ? [...l.slice(0, a), ...khoi, ...l.slice(b + 1)].join('\n') : `${cu.trimEnd()}${cu.trim() ? '\n\n' : ''}${khoi.join('\n')}\n`;
  writeFileSync(f, moi);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const i = a.indexOf('--root');
  const root = i === -1 ? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..') : path.resolve(a[i + 1]);
  if (a.includes('--write')) ghi(root);
  const loi = kiem(root);
  for (const x of loi) console.log(`  ⚠ ${x.ma} ${x.tep} — ${x.chu}`);
  const bang = JSON.parse(readFileSync(path.join(root, BANG), 'utf8'));
  const n = readdirSync(path.join(root, SRC)).filter((x) => x.endsWith('.tsx')).length;
  console.log(`kiem-chu-thanh-phan: ${n} thành phần .tsx · ${bang.chu.length} dòng chủ · ${dongCodeowners(bang).length} dòng CODEOWNERS · ${loi.length} cảnh báo — ${loi.length ? (a.includes('--strict') ? 'KHÔNG ĐẠT' : 'CẢNH BÁO (chưa chặn)') : 'ĐẠT'}`);
  process.exitCode = loi.length && a.includes('--strict') ? 1 : 0;
}
