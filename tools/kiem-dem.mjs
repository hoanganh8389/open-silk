#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-02 09:51 PM Johnny Chu - Chu Hoàng Anh] S006-C2 bước 4 (doc 40 §6) — máy kiểm "không ai dùng new Map() làm đệm ngoài defineCache" (bizcity_cache@1 R-STD-CACHE-1, ADR-0007).
// Cùng khuôn kiem-bao-mat: sổ nợ tools/kiem-dem.no.json theo dấu vân (tệp | dòng đã bỏ khoảng trắng) — chỗ CŨ đã biết không chặn, chỗ MỚI chặn.
//   CACHE-1.map-dem   Map / WeakMap ở cấp module trong mã nguồn gói (packages/*/src) mà:
//                       tên có cache / memo, HOẶC kiểu giá trị mang mốc thời gian `at: number` (đệm có hạn tự viết)
//                     ⇒ dùng defineCache (phạm vi site / tenant / global do lõi ghép, hạn ≤ 5 phút, khai invalidatedBy, hiện ở Bàn soi, CACHE=off).
//   Sổ đăng ký (registry, handlers, sources…) KHÔNG bị bắt: tên không có cache / memo và không có mốc thời gian.
// Miễn có chủ ý (chỉ cho đệm TÍNH từ mã, không đọc dữ liệu): chú thích `kiem-dem: miễn — <lý do>` trên cùng dòng.
//   node tools/kiem-dem.mjs                 in mọi phát hiện + so sổ nợ
//   node tools/kiem-dem.mjs --check         có phát hiện MỚI ⇒ thoát 1
//   node tools/kiem-dem.mjs --ghi           ghi số đo làm sổ nợ (không ghi khi có chỗ mới trừ khi --cho-phep-tang)
//   node tools/kiem-dem.mjs --goc <thư mục> quét thư mục khác (test), không dùng sổ nợ của lõi
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const here = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const gi = argv.indexOf('--goc');
const root = gi >= 0 ? path.resolve(argv[gi + 1]) : here;
const other = root !== here;
const LEDGER = path.join(here, 'tools/kiem-dem.no.json');
const CODE = /\.(ts|tsx|mts|cts|mjs|js|jsx)$/;
const NOT_CODE = /(^|\/)(node_modules|dist|dist-release|build|coverage)(\/|$)|(^|\/)(test|tests|__tests__|fixtures)\/|\.(test|spec)\.[cm]?[jt]sx?$|\.d\.ts$/;
const FIX = 'đệm tự viết bằng Map — dùng defineCache (packages/platform/src/cache/cache.ts): khai name, scope, ttlMs ≤ 5 phút, invalidatedBy; đệm chỉ TÍNH từ mã thì ghi `kiem-dem: miễn — <lý do>`';
// Map ở cấp module (không thụt lề): `const|let x[: kiểu] = new Map<…>(` — kiểu giá trị lấy trong <…> hoặc chú kiểu
const DECL = /^(?:export\s+)?(?:const|let)\s+([A-Za-z_$][\w$]*)\s*(?::\s*([^=]+))?=\s*new\s+(?:Weak)?Map\s*(<.*?>)?\s*\(/;
const NAME = /cache|memo/i;
const TIMED = /\bat\s*:\s*number\b/;

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    const rel = path.relative(root, p).split(path.sep).join('/');
    if (/(^|\/)(node_modules|dist|\.git)$/.test(rel)) continue;
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (CODE.test(name) && /^packages\/[^/]+\/src\//.test(rel) && !NOT_CODE.test(rel)) out.push(rel);
  }
  return out;
}

const found = [];
const pk = path.join(root, 'packages');
for (const rel of existsSync(pk) ? walk(pk, []) : []) {
  const lines = readFileSync(path.join(root, rel), 'utf8').split('\n');
  lines.forEach((line, i) => {
    const m = DECL.exec(line);
    if (!m || /kiem-dem:\s*miễn\s*—\s*\S/.test(line)) return;
    const [, name, annot = '', generic = ''] = m;
    const why = NAME.test(name) ? `tên "${name}"` : TIMED.test(annot + generic) ? 'giá trị mang mốc thời gian `at: number`' : null;
    if (!why) return;
    found.push({ rule: 'CACHE-1.map-dem', file: rel, line: i + 1, name, why, fp: `CACHE-1.map-dem|${rel}|${line.replace(/\s+/g, '')}` });
  });
}

const print = (f, tag) => console.log(`${f.rule} ${tag} ${f.file}:${f.line} ${f.name} (${f.why}) — ${FIX}`);
const ledger = !other && existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, 'utf8')) : { debts: [] };
const known = new Set(ledger.debts.map((d) => d.fp));
const fresh = found.filter((f) => !known.has(f.fp));
const now = new Set(found.map((f) => f.fp));
const paid = ledger.debts.filter((d) => !now.has(d.fp));
if (flag('--ghi') && !other) {
  if (fresh.length && !flag('--cho-phep-tang')) { for (const f of fresh) print(f, '✗ MỚI'); console.error(`\nKHÔNG GHI: ${fresh.length} chỗ mới — dời sang defineCache trước, hoặc --cho-phep-tang nếu chủ đồng ý`); process.exit(1); }
  writeFileSync(LEDGER, JSON.stringify({
    $comment: '[2026-12-02 09:51 PM Johnny Chu - Chu Hoàng Anh] S006-C2 — sổ nợ đệm Map tự viết (tools/kiem-dem.mjs): chỗ đã biết, CHỈ ĐƯỢC GIẢM. Sinh bằng --ghi.',
    debts: found.map((f) => ({ rule: f.rule, file: f.file, line: f.line, name: f.name, fp: f.fp })).sort((a, b) => a.fp.localeCompare(b.fp)),
  }, null, 2) + '\n');
  console.log(`kiem-dem: ghi sổ nợ ${found.length} mục → ${path.relative(here, LEDGER)}`);
  process.exit(0);
}
for (const f of found) print(f, known.has(f.fp) ? '· nợ cũ' : '✗ MỚI');
for (const d of paid) console.log(`  ↓ đã sửa: ${d.file}:${d.line} ${d.name} (chạy --ghi để bỏ khỏi sổ nợ)`);
console.log(`kiem-dem: ${found.length} đệm Map tự viết · sổ nợ ${ledger.debts.length} · mới ${fresh.length} — ${fresh.length ? 'KHÔNG ĐẠT' : 'ĐẠT'}`);
if (flag('--check') && fresh.length) process.exit(1);
