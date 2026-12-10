// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-10 06:46 PM Johnny Chu - Chu Hoàng Anh] UIF-CLI-1 — lõi bộ kiểm UIF cho ứng dụng (trước nằm ở tools/kiem-uif-ung-dung.mjs) chuyển vào @bizcity/cli để app
//   chạy `bizcity uif check` từ gói đã cài, không cần bản open-silk cạnh repo. tools/kiem-uif-ung-dung.mjs giữ lệnh cũ (--self-test, --ghi) và gọi tệp này.
//   Kiểm TĨNH theo mẫu chữ (như kiem-ranh-gioi): bắt lối đi tắt phổ biến, KHÔNG chứng minh đúng nghiệp vụ; bằng chứng chạy thật là test đường vàng của app (AC-5).
//   SKIP không phải PASS: AC-1.strict cần bộ kiểm item-lifecycle-check của bizcity-platform (platformDir / BIZCITY_PLATFORM_DIR); thiếu ⇒ SKIP.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

export const DECL = 'bizcity.item-lifecycle.json';
export const LEDGER = 'bizcity.uif-no.json';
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
export const RULES = {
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

export function scan(app) {
  const files = walk(app).filter((p) => CODE_EXT.test(p));
  const found = {}; // rule → { file → count }
  for (const abs of files) {
    const rel = path.relative(app, abs).split(path.sep).join('/');
    if (rel === 'tools/kiem-uif-ung-dung.mjs' || rel === 'packages/cli/src/uif-check.mjs') continue;   // chính bộ kiểm (khi đo repo open-silk)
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
export function presence(app, files, { platformDir } = {}) {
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
    const plat = platformDir ?? process.env.BIZCITY_PLATFORM_DIR;
    const chk = plat ? path.join(plat, 'tools', 'item-lifecycle-check.mjs') : '';
    if (!chk || !existsSync(chk)) add('AC-1.strict', 'SKIP', 'không có BIZCITY_PLATFORM_DIR (tools/item-lifecycle-check.mjs) — chưa đo khai báo theo sáu hồ sơ vàng');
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
  // [2026-12-10 06:46 PM Johnny Chu - Chu Hoàng Anh] UIF-CLI-2 — nhận cả bộ nạp của lõi `loadItemTypesFile(tệp, { module })` (DU-I1: tự khai <module>.item.stepped); thiếu `module` thì chưa khai sự kiện ⇒ không tính
  const ev = code.filter((c) => /\bregisterItemStepEvent\s*\(|\bloadItemTypes\s*\(|\bloadItemTypesFile\s*\([^;]*?\bmodule\s*[:,}]/.test(c.s));
  add('AC-6.step-event', ev.length ? 'PASS' : 'FAIL', ev.length ? `khai loại sự kiện bước ở ${ev[0].f}` : 'chưa khai <module>.item.stepped (registerItemStepEvent / loadItemTypes / loadItemTypesFile(…, { module })) — người nhận chung không thấy bước');
  return out;
}

export function run(app, { strict = false, platformDir } = {}) {
  const { found, files } = scan(app);
  const pres = presence(app, files, { platformDir });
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

/** Ghi số đo hiện tại làm sổ nợ. Lần đầu lập sổ; các lần sau sổ TĂNG ⇒ từ chối trừ khi allowIncrease (chủ duyệt). Trả { total, first }. */
export function writeLedger(app, res, { allowIncrease = false } = {}) {
  const file = path.join(app, LEDGER);
  const first = !existsSync(file);   // [2026-12-06 01:05 PM Johnny Chu - Chu Hoàng Anh] UIF-CANON-3 — lần ghi ĐẦU lập sổ nợ từ số đo hiện tại; chỉ các lần sau mới so "tăng"
  const prev = first ? {} : JSON.parse(readFileSync(file, 'utf8'));
  const grew = !first && Object.entries(res.found).some(([id, per]) => Object.entries(per).some(([f, n]) => n > (prev[id]?.[f] ?? 0)));
  if (grew && !allowIncrease) { const e = new Error('sổ nợ sẽ TĂNG — không ghi (chủ duyệt thì thêm cờ cho phép tăng)'); e.code = 'UIF_LEDGER_WOULD_GROW'; throw e; }
  writeFileSync(file, JSON.stringify(res.found, null, 2) + '\n');
  return { total: res.total, first };
}

/** Dòng tổng — ứng dụng (vd hook của open-ketoan) đọc chuỗi này, giữ nguyên khuôn. */
export const summaryLine = (res) => `kiem-uif-ung-dung: ${res.total} vi phạm đang đo · mới/tăng ${res.fresh} · ${res.fails} chặn · ${res.skips} SKIP — ${res.ok ? 'ĐẠT' : 'KHÔNG ĐẠT'}${res.skips ? ' (SKIP không phải PASS)' : ''}`;
