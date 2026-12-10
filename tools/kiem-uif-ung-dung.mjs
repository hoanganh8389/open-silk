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
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };

const DECL = 'bizcity.item-lifecycle.json';
const LEDGER = 'bizcity.uif-no.json';
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.git', 'coverage', '.next']);
const CODE_EXT = /\.(?:ts|tsx|js|mjs|cjs|sql)$/;
const TEST_RE = /(?:^|[\\/])(?:test|tests|__tests__)[\\/]|\.(?:test|spec)\.[a-z]+$/;

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    if (SKIP_DIRS.has(n)) continue;
    const p = path.join(dir, n);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
/** Bỏ chú thích dòng / khối (chữ trong chú thích không phải vi phạm). Giữ nguyên chuỗi. */
function strip(s) {
  return s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1').replace(/(^|\n)\s*--[^\n]*/g, '$1');
}

/** [2026-12-10 04:31 PM Johnny Chu - Chu Hoàng Anh] UIF-U1 — AC-3: chỗ ghi KHÔNG phải vòng đời vật phẩm.
 *  (1) bảng ghép mã giữa một bên và mặt hàng (supplier_items, customer_items, *_item_map…) — "status" là trạng thái của dòng ghép;
 *  (2) trạng thái DANH MỤC của mặt hàng gốc (items / cc_items .status = 'active' | 'inactive' | 'archived' | 'deleted' | 'trashed' | 'draft'), ví dụ khôi phục từ thùng rác.
 *  Chỉ miễn khi chắc: giá trị là tham số / biến thì vẫn đếm. */
const AC3_MAPPING_TABLE = /^(?:\w+\.)?(?:supplier|vendor|customer|partner|ncc)_items?$|_items?_(?:map|maps|mapping|aliases?|links?)$/i;
const AC3_CATALOG_TABLE = /^(?:\w+\.)?(?:cc_)?items$/i;
const AC3_CATALOG_STATUS = /^['"`](?:active|inactive|archived|deleted|trashed|draft)['"`]$/i;
function ac3Exempt(table, col, value) {
  if (AC3_MAPPING_TABLE.test(table)) return true;
  return AC3_CATALOG_TABLE.test(table) && /^status$/i.test(col) && AC3_CATALOG_STATUS.test(String(value).trim());
}

/** Luật → hàm kiểm trên (đường dẫn tương đối, mã đã bỏ chú thích, đã là tệp test hay chưa) → số vi phạm. id ổn định (ghi vào sổ nợ). */
const RULES = {
  'AC-2': { std: 'R-STD-UIF-4', label: 'bảng danh mục / vòng đời THEO LOẠI (gold_items, tool_items, asset_types…)',
    count: (s, _f, isTest) => isTest ? 0 : (s.match(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["`]?(?:\w+\.)?\w*(?:gold|tool|asset|goods|consumable|material|service|custody)\w*_(?:items?|types?|kinds?|catalog)\b|CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["`]?(?:\w+\.)?\w*item_(?:types?|kinds?|states?|statuses)\b/gi) ?? []).length },
  'AC-3': { std: 'R-STD-UIF-6, R-STD-UIF-12', label: 'ghi thẳng trạng thái / người giữ của vật phẩm, không qua recordItemSteps',
    count: (s, f, isTest) => {
      // [2026-12-06 01:12 PM Johnny Chu - Chu Hoàng Anh] UIF-CANON-3 — migration = lịch sử một lần (backfill / sửa dữ liệu), không phải đường ghi chạy: AC-3 bỏ qua; AC-2 (bảng theo loại) vẫn quét migration.
      if (isTest || /(?:^|\/)migrations?\//i.test(f) || /\brecordItemSteps\b/.test(s)) return 0;   // tệp có cổng ghi thì tệp đó là chỗ đi qua cổng
      // [2026-12-10 04:31 PM Johnny Chu - Chu Hoàng Anh] UIF-U1 — chỉ đếm bảng VẬT PHẨM: bỏ bảng ghép mã (supplier_items…) và trạng thái DANH MỤC của mặt hàng (items.status = 'active'…); giá trị là tham số thì vẫn đếm.
      let n = 0;
      const sqlRe = /UPDATE\s+["`]?((?:\w+\.)?\w*(?:item|asset|tool|custody|lifecycle)\w*)["`]?\s+SET\s+([^;]*?)\b(status|state|lifecycle\w*|custody\w*|holder\w*)\s*=\s*([^,\s;)]+)/gi;
      for (const m of s.matchAll(sqlRe)) if (!ac3Exempt(m[1], m[3], m[4])) n++;
      const kysRe = /updateTable\(\s*['"`]((?:\w+\.)?\w*(?:item|asset|tool|custody|lifecycle)\w*)['"`]\s*\)\s*\.set\(\s*\{([^}]*)\}/gi;
      for (const m of s.matchAll(kysRe)) {
        const hit = /\b(status|state|lifecycle\w*|custody\w*|holder\w*)\b\s*(?::\s*([^,}\s]+))?/i.exec(m[2]);
        if (hit && !ac3Exempt(m[1], hit[1], hit[2] ?? hit[1])) n++;
      }
      return n;
    } },
  'AC-7': { std: 'R-STD-UIF-11, UIF-AT16', label: 'chép lại runtime của lõi (recordItemSteps, sổ loại, hồ sơ vàng) thay vì dùng bản phát hành',
    count: (s, f, isTest) => isTest ? 0 : (/(?:^|[\\/])(?:item-record|item-lifecycle-golden)\.(?:ts|js|mjs)$/.test(f) ? 1 : 0) + (s.match(/\bexport\s+(?:async\s+)?function\s+(?:recordItemSteps|defineItemType)\b/g) ?? []).length },
};

function scan(app) {
  const files = walk(app).filter((p) => CODE_EXT.test(p));
  const found = {}; // rule → { file → count }
  for (const abs of files) {
    const rel = path.relative(app, abs).split(path.sep).join('/');
    if (rel === 'tools/kiem-uif-ung-dung.mjs') continue;
    const code = strip(readFileSync(abs, 'utf8'));
    const isTest = TEST_RE.test(rel);
    for (const [id, r] of Object.entries(RULES)) {
      const n = r.count(code, rel, isTest);
      if (n > 0) (found[id] ??= {})[rel] = n;
    }
  }
  return { found, files: files.map((p) => path.relative(app, p).split(path.sep).join('/')) };
}

/** Kiểm có/không (không đếm theo tệp): trả [{id, status, msg}]. status: PASS | FAIL | SKIP */
function presence(app, files) {
  const out = [];
  const add = (id, status, msg) => out.push({ id, status, msg });
  const declPath = path.join(app, DECL);
  let decl = null;
  if (!existsSync(declPath)) add('AC-1.declared', 'FAIL', `thiếu ${DECL} ở gốc app — mọi loại vật phẩm khai ở đây (R-STD-UIF-17)`);
  else {
    try { decl = JSON.parse(readFileSync(declPath, 'utf8')); } catch (e) { add('AC-1.declared', 'FAIL', `${DECL} không phải JSON: ${e.message}`); }
    if (decl) {
      if (!Array.isArray(decl.types) || !decl.types.length) add('AC-1.declared', 'FAIL', `${DECL} không có "types" (cần ≥ 1 loại)`);
      else add('AC-1.declared', 'PASS', `${decl.types.length} loại khai trong ${DECL}`);
    }
  }
  if (decl) {
    // AC-4 không tiền trong khai báo (R-STD-UIF-7/9): quét KHOÁ của JSON, không quét chữ trong nhãn.
    const bad = [];
    const visit = (v, at) => { if (Array.isArray(v)) v.forEach((x, i) => visit(x, `${at}[${i}]`)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (/^(?:price|cost|amount|debit|credit|account|currency|gia|gia_von|tien|tai_khoan)$/i.test(k)) bad.push(`${at}.${k}`); visit(x, `${at}.${k}`); } };
    visit(decl, '$');
    add('AC-4.no-money', bad.length ? 'FAIL' : 'PASS', bad.length ? `khoá tiền / tài khoản trong khai báo: ${bad.slice(0, 5).join(', ')} — tiền ở sổ của app, không ở khai báo vòng đời (R-STD-UIF-7)` : 'khai báo không có khoá tiền / tài khoản');
    // AC-1.strict: bộ kiểm của open-platform (SC-UIF-4). Thiếu bộ kiểm ⇒ SKIP, KHÔNG PASS.
    const plat = process.env.BIZCITY_PLATFORM_DIR ?? path.resolve(HERE, '..', '..', 'bizcity-platform');
    const chk = path.join(plat, 'tools', 'item-lifecycle-check.mjs');
    if (!existsSync(chk)) add('AC-1.strict', 'SKIP', 'không có BIZCITY_PLATFORM_DIR (tools/item-lifecycle-check.mjs) — chưa đo khai báo theo sáu hồ sơ vàng');
    else {
      const r = spawnSync(process.execPath, [chk, '--app', declPath, '--strict'], { encoding: 'utf8' });
      add('AC-1.strict', r.status === 0 ? 'PASS' : 'FAIL', r.status === 0 ? 'khai báo khớp sáu hồ sơ vàng (item-lifecycle-check --strict)' : `item-lifecycle-check --strict thoát ${r.status}: ${(r.stdout + r.stderr).split('\n').filter((l) => /✗|FAIL|lỗi|sai/i.test(l)).slice(0, 3).join(' | ')}`);
    }
  }
  const code = files.filter((f) => !TEST_RE.test(f)).map((f) => ({ f, s: strip(readFileSync(path.join(app, f), 'utf8')) }));
  const tests = files.filter((f) => TEST_RE.test(f)).map((f) => ({ f, s: readFileSync(path.join(app, f), 'utf8') }));
  // AC-5: có test đường vàng qua cổng ghi thật (bằng chứng chạy thật là việc của test này; cổng chỉ kiểm nó TỒN TẠI).
  const gp = tests.filter((t) => /\brecordItemSteps\b|item-record|\.item\.step\b|\brecordStep\b|step\.mjs/.test(t.s) && /golden|đường vàng|UIF-AT/i.test(t.s));
  add('AC-5.golden-test', gp.length ? 'PASS' : 'FAIL', gp.length ? `test đường vàng: ${gp.map((t) => t.f).slice(0, 3).join(', ')}` : 'chưa có test đường vàng chạy qua cổng ghi (recordItemSteps) — UIF-L1 chưa chứng minh');
  // AC-6: app khai loại sự kiện bước `<module>.item.stepped` để đối soát / trace thấy (Q-UIF-10).
  const ev = code.filter((c) => /\bregisterItemStepEvent\s*\(|\bloadItemTypes\s*\(/.test(c.s));
  add('AC-6.step-event', ev.length ? 'PASS' : 'FAIL', ev.length ? `khai loại sự kiện bước ở ${ev[0].f}` : 'chưa khai <module>.item.stepped (registerItemStepEvent / loadItemTypes) — người nhận chung không thấy bước');
  return out;
}

function run(app, { strict }) {
  const { found, files } = scan(app);
  const pres = presence(app, files);
  const ledgerPath = path.join(app, LEDGER);
  const ledger = existsSync(ledgerPath) ? JSON.parse(readFileSync(ledgerPath, 'utf8')) : {};
  const lines = []; let fails = 0; let skips = 0;
  for (const p of pres) { lines.push(`${p.status === 'PASS' ? '✔' : p.status === 'SKIP' ? '·' : '✗'} ${p.id} — ${p.msg}`); if (p.status === 'FAIL') fails++; if (p.status === 'SKIP') skips++; }
  let total = 0; let fresh = 0;
  for (const [id, r] of Object.entries(RULES)) {
    const per = found[id] ?? {}; const sum = Object.values(per).reduce((a, b) => a + b, 0); total += sum;
    const debt = ledger[id] ?? {}; const worse = [];
    for (const [f, n] of Object.entries(per)) if (strict ? n > 0 : n > (debt[f] ?? 0)) worse.push(`${f}: ${n}${strict ? '' : ` (sổ nợ ${debt[f] ?? 0})`}`);
    fresh += worse.length;
    lines.push(`${worse.length ? '✗' : '✔'} ${id} [${r.std}] — ${r.label}: ${sum} vi phạm${worse.length ? `; TĂNG/MỚI ở ${worse.slice(0, 5).join('; ')}` : ''}`);
  }
  return { lines, fails, skips, total, fresh, found, ok: fails === 0 && fresh === 0 };
}

function selfTest() {
  const base = path.join(HERE, 'fixtures', 'uif-ung-dung');
  const want = { dung: [], 'sai-bang-theo-loai': ['AC-2'], 'sai-ghi-tat': ['AC-3'], 'dung-bang-ghep-ma': [], 'sai-danh-muc-tham-so': ['AC-3'], 'sai-chep-loi': ['AC-7'], 'sai-thieu-khai-bao': ['AC-1.declared'], 'sai-co-tien': ['AC-4.no-money'], 'sai-thieu-test': ['AC-5.golden-test'], 'sai-thieu-su-kien': ['AC-6.step-event'] };
  let bad = 0;
  process.env.BIZCITY_PLATFORM_DIR = path.join(base, '__khong-co__');   // kết quả tự thử không phụ thuộc máy có bộ kiểm open-platform hay không (AC-1.strict ⇒ SKIP)
  for (const [name, expect] of Object.entries(want)) {
    const dir = path.join(base, name);
    if (!existsSync(dir)) { console.log(`✗ thiếu fixture ${name}`); bad++; continue; }
    const { found, files } = scan(dir); const pres = presence(dir, files);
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
const res = run(dir, { strict: flag('--strict') });
if (flag('--ghi')) {
  const first = !existsSync(path.join(dir, LEDGER));   // [2026-12-06 01:05 PM Johnny Chu - Chu Hoàng Anh] UIF-CANON-3 — lần ghi ĐẦU lập sổ nợ từ số đo hiện tại; chỉ các lần sau mới so "tăng"
  const prev = first ? {} : JSON.parse(readFileSync(path.join(dir, LEDGER), "utf8"));
  const grew = !first && Object.entries(res.found).some(([id, per]) => Object.entries(per).some(([f, n]) => n > (prev[id]?.[f] ?? 0)));
  if (grew && !flag('--cho-phep-tang')) { console.error('sổ nợ sẽ TĂNG — không ghi (thêm --cho-phep-tang nếu chủ duyệt)'); process.exit(1); }
  writeFileSync(path.join(dir, LEDGER), JSON.stringify(res.found, null, 2) + '\n');
  console.log(`đã ghi ${LEDGER}: ${res.total} vi phạm còn nợ`);
  process.exit(0);
}
console.log(res.lines.join('\n'));
console.log(`kiem-uif-ung-dung: ${res.total} vi phạm đang đo · mới/tăng ${res.fresh} · ${res.fails} chặn · ${res.skips} SKIP — ${res.ok ? 'ĐẠT' : 'KHÔNG ĐẠT'}${res.skips ? ' (SKIP không phải PASS)' : ''}`);
process.exit(res.ok ? 0 : 1);
