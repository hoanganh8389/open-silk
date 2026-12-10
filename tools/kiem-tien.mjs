#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-11-29 11:17 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-8 — máy kiểm tĩnh "không tính tiền bằng số thực" (docs/R-MONEY.md), cùng heuristic + cùng mã SC-STD-5
//   với bộ kiểm của open-ketoan (tests/conformance/checks/module/money.check.mjs, PHASE-030 · 18) để hai repo báo giống nhau; mở rộng thêm parseFloat và ép kiểu SQL số thực.
// Sổ nợ docs/scoreboard/tien.json: vi phạm cũ ghi theo dấu vân (luật | tệp | dòng đã bỏ khoảng trắng); chỉ chỗ MỚI mới đỏ (như kiem-ranh-gioi).
//   node tools/kiem-tien.mjs                    in mọi vi phạm + so với sổ nợ (không chặn)
//   node tools/kiem-tien.mjs --check            có vi phạm MỚI (không có trong sổ) ⇒ thoát 1; đã trả nợ ⇒ nhắc --ghi
//   node tools/kiem-tien.mjs --ghi              ghi số đo hiện tại làm sổ nợ (chỉ khi không có vi phạm mới, trừ khi thêm --cho-phep-tang)
//   node tools/kiem-tien.mjs --goc ../open-cake --duoi apps/api/src,packages     quét repo khác (app), không dùng sổ nợ của lõi
// Mỗi dòng báo: <mã> ✗ <tệp>:<dòng> <dòng mã> — <cách sửa> (docs/R-MONEY.md). Bỏ qua có chủ ý: chú thích `kiem-tien: bỏ qua — <lý do>` trên cùng dòng.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const here = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
const flag = (k) => argv.includes(k);
const root = path.resolve(opt('--goc') ?? here);
const other = root !== here;
const UNDER = (opt('--duoi') ?? 'packages').split(',').map((s) => s.trim()).filter(Boolean);
const LEDGER = path.join(here, 'docs/scoreboard/tien.json');
const EXT = /\.(ts|tsx|mts|cts|mjs|js)$/;
const NOT = /(^|\/)(node_modules|dist|dist-release|build|coverage)(\/|$)|(^|\/)(test|tests|__tests__|fixtures)\/|\.(test|spec)\.[cm]?[jt]sx?$|\.d\.ts$/;

// ── Cùng heuristic với SC-STD-5 của open-ketoan ────────────────────────────────────────────────────────────────────────────
const SPLITTER_DECL = /\b(?:function|const|let|var)\s+(allocate|spread[A-Za-z0-9_]*|split(?:ByPercent|ByDays|ByRatio|Money|Amount|Cost[A-Za-z0-9_]*)|chia[A-Za-z0-9_]*|phanBo[A-Za-z0-9_]*|phan_bo[A-Za-z0-9_]*)\b/;
const USES_SHARED = /import\s*(?:type\s*)?\{[^}]*\b(allocate|schedule|roundMoney)\b[^}]*\}\s*from\s*['"](@ketoan\/contracts|@bizcity\/module-sdk|@bizcity\/contracts)['"]/;
const ROUNDING = /\bMath\.(round|floor|ceil|trunc)\s*\(|\.toFixed\s*\(/;
// Khác open-ketoan một chỗ: `\bck` (đầu từ) thay `ck` — `ck[A-Z_]` không phân biệt hoa thường khớp giữa chữ "TICKET" (báo nhầm apps.ts:137, đo 2026-11-29); đã báo lại open-ketoan.
// [2026-12-10 08:49 PM Johnny Chu - Chu Hoàng Anh] L-135 (DK-080 D11) — thêm so_tien / tien (đúng tên trong lỗi L-20: `Number(row.so_tien)`)
const MONEY_WORD = /(amount|total|money|price|payable|beforetax|aftertax|\btax|vat|discount|cost|\bfee|salary|thanhtien|tien[A-Z_]|so_?tien|\btien\b|dongia|giamua|giavon|chietkhau|luong|\bck[A-Z_]|rebate)/i;
/** Tệp được miễn, có lý do (hiện ra khi chạy). Chỉ thêm khi tệp CHÍNH LÀ bản chung của phép tính tiền. */
const EXEMPT = {
  'packages/contracts/src/money.ts': 'thư viện tiền — nơi định nghĩa roundMoney / allocate / schedule / toCents (bản chung mà luật bắt mọi chỗ khác dùng)',
};
// ── Mở rộng R-MONEY-8 ──────────────────────────────────────────────────────────────────────────────────────────────────────
const PARSE_FLOAT = /\bparseFloat\s*\(|\bNumber\.parseFloat\s*\(/;
// [2026-12-10 08:49 PM Johnny Chu - Chu Hoàng Anh] L-135 (DK-080 D11) — `Number(<tiền>)` và `+<tiền>` (một ngôi): chuỗi thập phân "1234567.89" thành số thực, mất chính xác / "" thành 0 (L-20)
const NUMBER_CALL = /\bNumber\s*\(((?:[^()]|\([^()]*\))*)\)/g;
const UNARY_PLUS = /(?:^|[=(,:?[!&|]|\breturn)\s*\+(?![+=])\s*([A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*|\[[^\]]+\])*)/g;
/** Đối số / toán hạng có mang nghĩa tiền (không chỉ dòng có chữ tiền). */
const moneyCast = (code) => [...code.matchAll(NUMBER_CALL)].some((m) => MONEY_WORD.test(m[1])) || [...code.matchAll(UNARY_PLUS)].some((m) => MONEY_WORD.test(m[1]));
const SQL_FLOAT = /::\s*(float8|float4|real|double\s+precision)\b|\bAS\s+(float8|float4|real|double\s+precision)\s*\)/i;

const RULES = {
  'SC-STD-5.splitter': (name) => `tự viết hàm chia tiền "${name}" — dùng allocate / schedule (Σ phần = tổng): import { allocate, schedule } from '@bizcity/module-sdk' (R-MONEY-3)`,
  'SC-STD-5.round': () => 'làm tròn tiền bằng Math.round / floor / ceil / trunc / toFixed — dùng roundMoney (nửa xa số 0, một lần) (R-MONEY-2, R-MONEY-9)',
  'R-MONEY-8.parse': () => 'đọc tiền bằng parseFloat (nhận "12abc" thành 12, "" thành NaN) — dùng checkDecimal (đầu vào) / decimalFromDb (từ CSDL) (R-MONEY-8)',
  'R-MONEY-8.number': () => 'đổi tiền sang số thực bằng Number(…) / +x (chuỗi "1234567.89" mất chính xác, "" thành 0) — dùng decimalFromDb / checkDecimal; hiển thị bằng formatMoney (R-MONEY-8, L-20)',
  'R-MONEY-8.sql-float': () => 'ép tiền sang số thực trong SQL — giữ numeric, đọc ra bằng ::numeric::text rồi decimalFromDb (R-MONEY-8, R-MONEY-12)',
};

function* walk(dir) {
  if (!existsSync(dir)) return;
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n); const rel = path.relative(root, p).split(path.sep).join('/');
    if (NOT.test(rel + (statSync(p).isDirectory() ? '/' : ''))) continue;
    if (statSync(p).isDirectory()) yield* walk(p); else if (EXT.test(n)) yield rel;
  }
}

/** Quét: mỗi vi phạm { rule, file, line, code, fix, fp }. */
export function scan() {
  const out = [];
  for (const u of UNDER) for (const file of walk(path.join(root, u))) {
    if (!other && EXEMPT[file]) continue;
    const text = readFileSync(path.join(root, file), 'utf8');
    const shared = USES_SHARED.test(text);
    let inBlock = false;
    text.split('\n').forEach((raw, i) => {
      let t = raw;
      if (inBlock) { const e = t.indexOf('*/'); if (e < 0) return; t = t.slice(e + 2); inBlock = false; }
      t = t.replace(/\/\*.*?\*\//g, ''); // chú thích khối gọn trên một dòng
      const b = t.indexOf('/*'); if (b >= 0) { inBlock = true; t = t.slice(0, b); }
      if (/^\s*(\/\/|\*)/.test(t)) return;
      if (/kiem-tien:\s*bỏ qua\s*—\s*\S/.test(raw)) return;
      const code = t.replace(/\/\/.*$/, '');
      const hit = (rule, arg) => out.push({ rule, file, line: i + 1, code: raw.trim().slice(0, 140), fix: RULES[rule](arg), fp: `${rule}|${file}|${code.replace(/\s+/g, '')}` });
      const d = SPLITTER_DECL.exec(code);
      if (d && !shared) return hit('SC-STD-5.splitter', d[1]);
      if (!MONEY_WORD.test(code)) return;
      if (ROUNDING.test(code)) hit('SC-STD-5.round');
      if (PARSE_FLOAT.test(code)) hit('R-MONEY-8.parse');
      if (moneyCast(code)) hit('R-MONEY-8.number');
      if (SQL_FLOAT.test(code)) hit('R-MONEY-8.sql-float');
    });
  }
  return out;
}

const found = scan();
const print = (f, tag = '✗') => console.log(`${f.rule} ${tag} ${f.file}:${f.line} ${f.code} — ${f.fix} (docs/R-MONEY.md)`);
if (other) {
  for (const f of found) print(f);
  console.log(`kiem-tien: ${root} — ${found.length} vi phạm (quét repo khác, không dùng sổ nợ của lõi)`);
  process.exit(flag('--check') && found.length ? 1 : 0);
}

const ledger = existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, 'utf8')) : { debts: [] };
const known = new Set(ledger.debts.map((d) => d.fp));
const nowFp = new Set(found.map((f) => f.fp));
const fresh = found.filter((f) => !known.has(f.fp));
const paid = ledger.debts.filter((d) => !nowFp.has(d.fp));

if (flag('--ghi')) {
  if (fresh.length && !flag('--cho-phep-tang')) { for (const f of fresh) print(f, '✗ MỚI'); console.error(`\nKHÔNG GHI: ${fresh.length} vi phạm mới — sửa trước, hoặc --cho-phep-tang nếu chủ đã duyệt`); process.exit(1); }
  writeFileSync(LEDGER, JSON.stringify({
    $comment: '[2026-11-29 11:17 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-8 — sổ nợ "tính tiền bằng số thực" của lõi (docs/R-MONEY.md): mỗi mục một vi phạm cũ theo dấu vân; CHỈ ĐƯỢC GIẢM. Sinh bằng node tools/kiem-tien.mjs --ghi.',
    debts: found.map((f) => ({ rule: f.rule, file: f.file, line: f.line, fp: f.fp })).sort((a, b) => a.fp.localeCompare(b.fp)),
  }, null, 2) + '\n');
  console.log(`kiem-tien: ghi sổ nợ ${found.length} mục → ${path.relative(here, LEDGER)}`);
  process.exit(0);
}

for (const f of fresh) print(f, '✗ MỚI');
for (const d of paid) console.log(`  ↓ đã sửa: ${d.rule} ${d.file}:${d.line} (chạy --ghi để bỏ khỏi sổ nợ)`);
for (const [f, why] of Object.entries(EXEMPT)) console.log(`  miễn: ${f} — ${why}`);
console.log(`kiem-tien: ${found.length} vi phạm · sổ nợ ${ledger.debts.length} · mới ${fresh.length} · đã sửa ${paid.length} — ${fresh.length ? 'KHÔNG ĐẠT' : 'ĐẠT'}`);
if (flag('--check') && fresh.length) process.exit(1);
