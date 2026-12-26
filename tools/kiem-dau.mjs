#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-26 11:57 PM Johnny Chu - Chu Hoàng Anh] LANES 1009(1) — máy kiểm dấu sửa (R-STAMP), thay luật chữ L-60 / L-95 / L-134 (dấu ghi giờ ở tương lai, ba lần một phiên).
//   Chỉ xét DÒNG MỚI THÊM (dấu cũ không đụng): mỗi commit trong <base>..HEAD + phần chưa commit (đã stage hoặc chưa).
//   DAU-1.khuon     dấu phải đủ khuôn: [YYYY-MM-DD HH:MM AM/PM <tác giả>] <mã> [— <mô tả>]   (thiếu giờ, giờ sai, thiếu tác giả, thiếu mã ⇒ lỗi)
//   Dòng SỬA (không phải dòng mới): dấu đã có trên dòng bị xoá cùng tệp, cùng commit là dấu cũ ⇒ không xét lại.
//   DAU-2.tuong-lai giờ trong dấu muộn hơn giờ commit đã thêm dòng đó (phần chưa commit: muộn hơn đồng hồ) ⇒ lỗi
//   Giờ dấu là giờ dự án (mặc định +07:00; đổi bằng --tz +HH:MM), so cùng phút: dấu 10:05 với commit 10:05:40 là đạt.
//   Miễn có lý do trên cùng dòng: `kiem-dau: bỏ qua — <lý do>` (vd ví dụ khuôn trong tài liệu).
//   node tools/kiem-dau.mjs                     base = origin/main; không có ref ⇒ SKIP (không phải ĐẠT)
//   node tools/kiem-dau.mjs --base <ref>        khoảng khác;  --khong-chua-commit  bỏ phần chưa commit;  --goc <thư mục>  repo khác (test)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const root = path.resolve(opt('--goc', path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')));
const base = opt('--base', 'origin/main');
const tz = opt('--tz', '+07:00');
const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', maxBuffer: 512 << 20 });
const MIEN_TEP = new Set(['tools/kiem-dau.mjs', 'packages/platform/test/kiem-dau.test.mjs']);
// Ứng viên: [ngày …chữ…] — có chữ sau ngày (bỏ qua ["2026-12-01"] của dữ liệu)
const UNG_VIEN = /\[(\d{4}-\d{2}-\d{2})( [^\]\n]*?[A-Za-zÀ-ỹ][^\]\n]*?)\]([^\n]*)/g;
const KHUON = /^ (0[1-9]|1[0-2]):([0-5]\d) (AM|PM) (\S[^\]]*)$/;
const tzMin = (() => { const m = /^([+-])(\d{2}):(\d{2})$/.exec(tz); if (!m) { console.error(`--tz sai: ${tz}`); process.exit(2); } return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])); })();

/** Thời điểm (ms UTC) của dấu theo giờ dự án; null nếu không đủ khuôn. */
export function dauMs(ngay, gio, phut, ap) {
  let h = Number(gio) % 12; if (ap === 'PM') h += 12;
  const [y, mo, d] = ngay.split('-').map(Number);
  return Date.UTC(y, mo - 1, d, h, Number(phut)) - tzMin * 60_000;
}

function xet(tep, dong, noiDung, mocMs, nguon, out, cu = new Set()) {
  if (MIEN_TEP.has(tep) || /kiem-dau: bỏ qua — \S/.test(noiDung)) return;
  for (const m of noiDung.matchAll(UNG_VIEN)) {
    if (cu.has(m[1] + m[2])) continue; // dấu cũ trên dòng được sửa
    const [, ngay, giua, sau] = m;
    const k = KHUON.exec(giua);
    const tacGia = k?.[4]?.trim() ?? '';
    const loi = !k ? 'thiếu giờ "HH:MM AM/PM" (đọc đồng hồ: date "+%Y-%m-%d %I:%M %p")'
      : !tacGia || /^<.*>$/.test(tacGia) ? 'thiếu tên người chỉ đạo'
      : !/^ ?[A-Za-zÀ-ỹ0-9]/.test(sau) ? 'thiếu mã việc / luật sau dấu' : null;
    if (loi) { out.push({ ma: 'DAU-1.khuon', tep, dong, nguon, chi: `${m[0].slice(0, 90)} — ${loi}` }); continue; }
    const ms = dauMs(ngay, k[1], k[2], k[3]);
    const phutMoc = Math.floor(mocMs / 60_000) * 60_000;
    if (ms > phutMoc) {
      const lech = Math.round((ms - phutMoc) / 60_000);
      out.push({ ma: 'DAU-2.tuong-lai', tep, dong, nguon, chi: `${m[0].slice(0, 70)} muộn hơn ${nguon === 'chưa commit' ? 'đồng hồ' : 'giờ commit'} ${lech} phút — sửa theo giờ thật lúc sửa` });
    }
  }
}

/** Đọc diff unified=0: trả [{tep, dong, noiDung}] các dòng thêm. */
function dongThem(diff) {
  const res = []; let tep = null; let so = 0; let cu = null; let cuTruoc = new Set();
  for (const l of diff.split('\n')) {
    if (l.startsWith('--- ')) { cuTruoc = new Set(); continue; }
    if (l.startsWith('+++ ')) { tep = l === '+++ /dev/null' ? null : l.slice(6); cu = cuTruoc; continue; }
    if (l.startsWith('-') && !l.startsWith('--- ')) { for (const m of l.matchAll(UNG_VIEN)) cuTruoc.add(m[1] + m[2]); continue; }
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(l); if (h) { so = Number(h[1]); continue; }
    if (l.startsWith('+') && tep) { res.push({ tep, dong: so, noiDung: l.slice(1), cu }); so++; }
  }
  return res;
}

const out = [];
let coBase = true;
try { git('rev-parse', '--verify', '--quiet', `${base}^{commit}`); } catch { coBase = false; }
if (coBase) {
  for (const c of git('rev-list', '--reverse', '--no-merges', `${base}..HEAD`).split('\n').filter(Boolean)) {
    const ct = Number(git('show', '-s', '--format=%ct', c).trim()) * 1000;
    for (const d of dongThem(git('show', '--format=', '--unified=0', '--no-color', '--no-renames', c))) xet(d.tep, d.dong, d.noiDung, ct, c.slice(0, 9), out, d.cu);
  }
}
if (!argv.includes('--khong-chua-commit')) {
  for (const d of dongThem(git('diff', 'HEAD', '--unified=0', '--no-color', '--no-renames'))) xet(d.tep, d.dong, d.noiDung, Date.now(), 'chưa commit', out, d.cu);
  // tệp mới chưa `git add`: git diff không thấy ⇒ đọc thẳng (bỏ tệp nhị phân / quá lớn)
  for (const tep of git('ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean)) {
    let txt; try { txt = readFileSync(path.join(root, tep), 'utf8'); } catch { continue; }
    if (txt.length > 2_000_000 || txt.includes('\u0000')) continue;
    txt.split(/\r?\n/).forEach((l, i) => xet(tep, i + 1, l, Date.now(), 'chưa commit', out));
  }
}

for (const f of out) console.log(`  ✗ ${f.ma}  ${f.tep}:${f.dong} (${f.nguon})  ${f.chi}`);
const pham = coBase ? `${base}..HEAD + chưa commit` : 'chưa commit (không có ref ' + base + ' — phần commit: SKIP)';
console.log(`kiem-dau: ${out.length} lỗi dấu sửa · phạm vi ${pham} · giờ dự án ${tz} — ${out.length ? 'KHÔNG ĐẠT' : coBase ? 'ĐẠT' : 'SKIP'}`);
process.exit(out.length ? 1 : 0);
