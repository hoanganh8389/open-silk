#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 08:03 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP M4 (gốc GD) — máy kiểm CSS của @bizcity/web-shell: chặn CẢ LOẠI lỗi giao diện đã gặp, thay cho luật chữ.
// Đọc CSS THẬT mà gói xuất (mọi hằng `*_CSS` trong packages/web-shell/dist), không đọc mã nguồn bằng regex (L-106).
//   CSS-1.mau          màu cứng (#hex, rgb(), hsl()) ngoài TOKENS_CSS — kể cả màu dự phòng `var(--x, #…)` (L-24, SC-UX-1)
//   CSS-2.tien-to      lớp không có tiền tố `bz-` trong CSS của gói ⇒ đè lớp của app (L-26)
//   CSS-3.tran-trung   một lớp `bz-*` định kiểu TRẦN (bộ chọn chỉ là `.bz-x`) ở hai hằng CSS ⇒ kết quả tuỳ thứ tự thẻ <style> (L-99)
//   CSS-4.thieu-ui-kit trang app mẫu vẽ màn dựng bằng ui-kit (Kết nối, Chủ dữ liệu, Cài đặt…) mà không nạp UiKitStyles (L-124)
// Sổ nợ tools/kiem-css.no.json theo dấu vân — chỗ CŨ không chặn, chỗ MỚI chặn (cùng khuôn kiem-dem).
//   node tools/kiem-css.mjs [--check] [--ghi [--cho-phep-tang]] [--dist <thư mục dist>] [--vi-du <thư mục examples/web>] [--no <json>]
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const COLOR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;
const ALLOW_COLOR = new Set(['TOKENS_CSS']); // nguồn màu duy nhất (ui-kit-tokens.ts)
const UI_KIT_SCREENS = /@bizcity\/web-shell\/(sync-peers|sync-mailbox|authority-screen|settings-screen|peer-pair)(\.js)?['"]/;

/** CSS ⇒ các khối { bộ chọn, khai báo } (bỏ qua @media / @supports làm vỏ, giữ khối bên trong). */
export function blocks(css) {
  const out = []; let buf = ''; const stack = [];
  for (const ch of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (ch === '{') { stack.push(buf.trim()); buf = ''; } else if (ch === '}') {
      const sel = stack.pop() ?? ''; if (sel && !sel.startsWith('@')) out.push({ sel, decl: buf.trim() }); buf = '';
    } else buf += ch;
  }
  return out;
}

/** Mọi phát hiện trên một tập hằng CSS { tên: chuỗi } và các tệp trang app mẫu { tên tệp: mã }. */
export function scan(cssByName, pages = {}) {
  const found = []; const bare = new Map();
  // hằng nằm TRỌN trong hằng khác (vd PIN_CSS ⊂ UI_KIT_CSS) là một phần của nó, không phải nguồn thứ hai
  const parts = new Set(Object.entries(cssByName).filter(([n, c]) => Object.entries(cssByName).some(([n2, c2]) => n2 !== n && c2.length > c.length && c2.includes(c))).map(([n]) => n));
  for (const [name, css] of Object.entries(cssByName)) {
    if (parts.has(name)) continue;
    for (const { sel, decl } of blocks(css)) {
      if (!ALLOW_COLOR.has(name) && COLOR.test(decl)) found.push({ rule: 'CSS-1.mau', where: name, what: `${sel.slice(0, 50)} { ${decl.match(COLOR)[0]} }`, fix: 'chỉ đọc token var(--tên), không màu cứng / màu dự phòng — màu mới thêm ở ui-kit-tokens.ts' });
      for (const s of sel.split(',')) {
        // lớp phụ không tiền tố (`.bz-mail-dir.in`, `.bz-box em.w`) được phép khi cùng bộ chọn đã có lớp bz-: chỉ chạm phần tử của gói
        const scoped = /\.bz-[\w-]/.test(s);
        if (!scoped) for (const m of s.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) found.push({ rule: 'CSS-2.tien-to', where: name, what: `.${m[1]}`, fix: 'lớp trong CSS của gói có tiền tố bz- (không đè lớp của app)' });
        const t = s.trim(); if (/^\.bz-[\w-]+$/.test(t)) { if (!bare.has(t)) bare.set(t, new Set()); bare.get(t).add(name); }
      }
    }
  }
  for (const [cls, names] of bare) if (names.size > 1) found.push({ rule: 'CSS-3.tran-trung', where: [...names].sort().join(' + '), what: cls, fix: 'một lớp bz-* chỉ một hằng CSS làm chủ; chỗ khác định kiểu trong phạm vi (.bz-man .bz-x)' });
  for (const [file, src] of Object.entries(pages)) if (UI_KIT_SCREENS.test(src) && !/\bUiKitStyles\b/.test(src)) found.push({ rule: 'CSS-4.thieu-ui-kit', where: file, what: 'vẽ màn dựng bằng ui-kit', fix: 'render <UiKitStyles /> cùng màn (nút, ô số, bảng mất kiểu nếu thiếu)' });
  // dấu vân: không phụ thuộc số dòng
  const seen = new Map();
  return found.filter((f) => { const k = `${f.rule}|${f.where}|${f.what}`; if (seen.has(k)) return false; seen.set(k, 1); f.fp = k; return true; });
}

/** Đọc mọi hằng `*_CSS` (chuỗi) mà các mô-đun trong dist xuất. */
export async function loadCss(dist) {
  const out = {};
  for (const f of readdirSync(dist).filter((x) => x.endsWith('.js')).sort()) {
    const mod = await import(pathToFileURL(path.join(dist, f)).href);
    for (const [k, v] of Object.entries(mod)) if (/_CSS$/.test(k) && typeof v === 'string') out[k] = v;
  }
  return out;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const argv = process.argv.slice(2); const flag = (k) => argv.includes(k);
  const val = (k, d) => (argv.indexOf(k) >= 0 ? path.resolve(argv[argv.indexOf(k) + 1]) : d);
  const dist = val('--dist', path.join(here, 'packages/web-shell/dist'));
  const viDu = val('--vi-du', path.join(here, 'examples/web'));
  const NO = val('--no', path.join(here, 'tools/kiem-css.no.json'));
  if (!existsSync(dist)) { console.log(`kiem-css: chưa có ${path.relative(here, dist) || dist} — Cách sửa: pnpm --filter @bizcity/web-shell run build`); process.exit(2); }
  const pages = existsSync(viDu) ? Object.fromEntries(readdirSync(viDu).filter((f) => f.endsWith('.mjs')).map((f) => [`examples/web/${f}`, readFileSync(path.join(viDu, f), 'utf8')])) : {};
  const css = await loadCss(dist); const found = scan(css, pages);
  const debt = existsSync(NO) ? JSON.parse(readFileSync(NO, 'utf8')).debts ?? [] : [];
  const fresh = found.filter((f) => !debt.includes(f.fp)); const gone = debt.filter((fp) => !found.some((f) => f.fp === fp));
  for (const f of found) console.log(`${f.rule} ${fresh.includes(f) ? '✗ MỚI' : '· nợ'} ${f.where}: ${f.what} — Cách sửa: ${f.fix}`);
  if (gone.length) console.log(`↓ đã sửa: ${gone.length} (chạy --ghi để giảm sổ nợ)`);
  if (flag('--ghi')) {
    if (fresh.length && !flag('--cho-phep-tang')) { console.log('KHÔNG ghi: có chỗ mới'); process.exit(1); }
    writeFileSync(NO, `${JSON.stringify({ $comment: 'kiem-css — sổ nợ CSS của web-shell. CHỈ ĐƯỢC GIẢM. Sinh bằng --ghi.', debts: found.map((f) => f.fp) }, null, 2)}\n`);
  }
  console.log(`kiem-css: ${Object.keys(css).length} hằng CSS · ${Object.keys(pages).length} trang app mẫu · ${found.length} phát hiện · sổ nợ ${debt.length} · mới ${fresh.length} — ${fresh.length ? 'KHÔNG ĐẠT' : 'ĐẠT'}`);
  if (flag('--check') && fresh.length) process.exit(1);
}
