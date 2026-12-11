#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-11 11:57 PM Johnny Chu - Chu Hoàng Anh] BAS-08 (bizcity-platform PHASE-006, pilot opensilk-pilot-dieu-chuyen phát hiện 1): mẫu app ghim lõi
//   bằng URL bản phát hành phải trỏ đúng phiên bản đang phát hành. Trước đây tarball-app ở thẻ beta.20 vẫn ghim beta.6, extension-app ghim beta.7 —
//   test của lõi đóng gói lại lõi hiện tại nên không lộ; người chép mẫu nhận lõi cũ.
//   node tools/kiem-mau-ghim.mjs --check      thoát 1 khi templates/*/package.json có URL @bizcity/* khác phiên bản package.json gốc
//   node tools/kiem-mau-ghim.mjs --write      đổi các URL đó sang phiên bản gốc — chạy trong PR phát hành, cùng lúc nâng phiên bản
//   node tools/kiem-mau-ghim.mjs --self-test  vector của hai hàm dưới (đột biến phải bị bắt)
// Không đụng `bizcity.template.json › tested` (bản đã thực sự thử — đổi khi đã chạy mẫu trên bản đó).
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const URL_RE = /(\/releases\/download\/v)([^/"]+)(\/bizcity-[a-z-]+-)([^"/]+?)(\.tgz)/g;

/** URL gói lõi trong `text` không trỏ phiên bản `ver` (thẻ hoặc tên tệp). */
export function lechBan(text, ver) {
  const out = [];
  for (const m of text.matchAll(URL_RE)) if (m[2] !== ver || m[4] !== ver) out.push(m[0]);
  return out;
}

/** Đổi mọi URL gói lõi trong `text` sang phiên bản `ver`. */
export function doiBan(text, ver) {
  return text.replace(URL_RE, (_all, a, _tag, c, _file, e) => `${a}${ver}${c}${ver}${e}`);
}

function selfTest() {
  const v = '0.8.0-beta.20';
  const cu = '"x": "https://github.com/o/r/releases/download/v0.8.0-beta.6/bizcity-server-0.8.0-beta.6.tgz"';
  const moi = doiBan(cu, v);
  const ca = [
    ['bản cũ bị bắt', lechBan(cu, v).length === 1],
    ['sau khi đổi thì sạch', lechBan(moi, v).length === 0],
    ['đổi cả thẻ lẫn tên tệp', moi.includes('/v0.8.0-beta.20/bizcity-server-0.8.0-beta.20.tgz')],
    ['thẻ đúng mà tên tệp sai vẫn bị bắt', lechBan(cu.replace('/v0.8.0-beta.6/', '/v0.8.0-beta.20/'), v).length === 1],
    ['không có URL lõi thì không báo', lechBan('"fastify": "5.12.8"', v).length === 0],
  ];
  for (const [ten, ok] of ca) console.log(`${ok ? '✔' : '✘'} ${ten}`);
  return ca.every(([, ok]) => ok) ? 0 : 1;
}

function main(argv) {
  if (argv.includes('--self-test')) return selfTest();
  const write = argv.includes('--write');
  if (!write && !argv.includes('--check')) { console.error('Dùng: node tools/kiem-mau-ghim.mjs --check | --write | --self-test'); return 2; }
  const ver = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
  const dir = join(ROOT, 'templates');
  let bad = 0;
  for (const t of readdirSync(dir).sort()) {
    const f = join(dir, t, 'package.json');
    if (!existsSync(f)) continue;
    const text = readFileSync(f, 'utf8');
    const lech = lechBan(text, ver);
    if (!lech.length) continue;
    if (write) { writeFileSync(f, doiBan(text, ver)); console.log(`đã đổi templates/${t}/package.json → ${ver} (${lech.length} URL)`); continue; }
    bad += lech.length;
    for (const u of lech) console.log(`✘ templates/${t}/package.json: ${u} — khác phiên bản lõi ${ver}`);
  }
  if (write) return 0;
  console.log(bad ? `kiem-mau-ghim: KHÔNG ĐẠT — ${bad} URL lệch; chạy node tools/kiem-mau-ghim.mjs --write trong PR phát hành` : `kiem-mau-ghim: ĐẠT — mẫu ghim lõi ${ver}`);
  return bad ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2));
