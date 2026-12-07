#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 08:37 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP M4 (gốc KG — kiểm giả) — máy kiểm "màn nào cũng có bằng chứng chạm đường thật".
// Loại lỗi KG: test / bằng chứng "qua" mà không chạm đường thật (L-62: test gọi thẳng runAction qua, chạy qua HTTP thì hỏng — L-01, L-06, L-10, L-35).
//   KG-1.man-http    mỗi màn `export function <Tên>Screen` của @bizcity/web-shell có ÍT NHẤT MỘT tệp test vừa nhắc tên màn, vừa đi đường HTTP thật
//                    (createHttpCall / buildViDuApp / app.inject) — không chỉ render với call giả
//   KG-2.self-check  mỗi `docs/tools/*.selfcheck.js` (bằng chứng runtime cho người vận hành): chỉ đọc (không fetch POST / PUT / PATCH / DELETE, trừ tệp tên có "-ghi"),
//                    có nhánh SKIP (không đổi thiếu điều kiện thành PASS), in dòng `[claude-handoff]` có `failed=` và `skipped=`
// Sổ nợ tools/kiem-man.no.json theo dấu vân — chỗ CŨ không chặn, chỗ MỚI chặn (cùng khuôn kiem-dem / kiem-css).
//   node tools/kiem-man.mjs [--check] [--ghi [--cho-phep-tang]] [--goc <thư mục repo>] [--no <json>]
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HTTP = /\bcreateHttpCall\b|\bbuildViDuApp\b|\.inject\(/;
const WRITE = /method\s*:\s*['"`](POST|PUT|PATCH|DELETE)['"`]/i;

const read = (dir, re) => (existsSync(dir) ? readdirSync(dir).filter((f) => re.test(f)).sort().map((f) => [f, readFileSync(path.join(dir, f), 'utf8')]) : []);

/** Phát hiện trên một repo (đọc tệp, không chạy gì). */
export function scan(root) {
  const found = [];
  const src = read(path.join(root, 'packages/web-shell/src'), /\.tsx?$/);
  const tests = read(path.join(root, 'packages/web-shell/test'), /\.test\.mjs$/);
  const screens = [...new Set(src.flatMap(([, s]) => [...s.matchAll(/export function ([A-Z][A-Za-z0-9]*Screen)\b/g)].map((m) => m[1])))];
  for (const name of screens) {
    const re = new RegExp(`\\b${name}\\b`);
    const any = tests.filter(([, t]) => re.test(t));
    const http = any.filter(([, t]) => HTTP.test(t));
    if (!http.length) found.push({ rule: 'KG-1.man-http', where: `packages/web-shell: ${name}`, what: any.length ? `chỉ có test không qua HTTP (${any.map(([f]) => f).slice(0, 2).join(', ')})` : 'không có test nào nhắc tên màn',
      fix: 'thêm ca VẼ màn từ dữ liệu máy chủ trả qua HTTP thật (buildViDuApp + createHttpCall + app.inject) — như app-mau-http.test.mjs' });
  }
  for (const [f, s] of read(path.join(root, 'docs/tools'), /\.selfcheck\.js$/)) {
    const where = `docs/tools/${f}`;
    if (!/-ghi\b/.test(f) && WRITE.test(s)) found.push({ rule: 'KG-2.self-check', where, what: `ghi dữ liệu (${WRITE.exec(s)[0]})`, fix: 'self-check chỉ đọc; phép thử ghi tách tệp riêng tên "-ghi" có cảnh báo + dọn lại' });
    if (!/['"`]SKIP['"`]/.test(s)) found.push({ rule: 'KG-2.self-check', where, what: 'không có nhánh SKIP', fix: 'thiếu điều kiện (màn khác, app chưa gắn, không có quyền) ⇒ SKIP, không bao giờ PASS' });
    if (!/\[claude-handoff\][^\n]*failed=[^\n]*skipped=/.test(s)) found.push({ rule: 'KG-2.self-check', where, what: 'thiếu dòng [claude-handoff] … failed= … skipped=', fix: 'in một dòng bàn giao ổn định có số FAIL và SKIP' });
  }
  for (const x of found) x.fp = `${x.rule}|${x.where}|${x.what}`;
  return { found, screens: screens.length };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const argv = process.argv.slice(2); const flag = (k) => argv.includes(k);
  const val = (k, d) => (argv.indexOf(k) >= 0 ? path.resolve(argv[argv.indexOf(k) + 1]) : d);
  const root = val('--goc', here); const NO = val('--no', path.join(here, 'tools/kiem-man.no.json'));
  const { found, screens } = scan(root);
  const debt = existsSync(NO) ? JSON.parse(readFileSync(NO, 'utf8')).debts ?? [] : [];
  const fresh = found.filter((f) => !debt.includes(f.fp)); const gone = debt.filter((fp) => !found.some((f) => f.fp === fp));
  for (const f of found) console.log(`${f.rule} ${fresh.includes(f) ? '✗ MỚI' : '· nợ'} ${f.where}: ${f.what} — Cách sửa: ${f.fix}`);
  if (gone.length) console.log(`↓ đã sửa: ${gone.length} (chạy --ghi để giảm sổ nợ)`);
  if (flag('--ghi')) {
    if (fresh.length && !flag('--cho-phep-tang')) { console.log('KHÔNG ghi: có chỗ mới'); process.exit(1); }
    writeFileSync(NO, `${JSON.stringify({ $comment: 'kiem-man — sổ nợ bằng chứng màn (KG). CHỈ ĐƯỢC GIẢM. Sinh bằng --ghi.', debts: found.map((f) => f.fp) }, null, 2)}\n`);
  }
  const sc = read(path.join(root, 'docs/tools'), /\.selfcheck\.js$/).length;
  console.log(`kiem-man: ${screens} màn · ${sc} self-check · ${found.length} phát hiện · sổ nợ ${debt.length} · mới ${fresh.length} — ${fresh.length ? 'KHÔNG ĐẠT' : 'ĐẠT'}`);
  if (flag('--check') && fresh.length) process.exit(1);
}
