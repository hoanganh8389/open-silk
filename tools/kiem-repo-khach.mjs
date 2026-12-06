#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 09:10 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-30 (docs/uar/10-KIEN-TRUC.md §5) — `opensilk check extension`: repo khách (app / phần mở rộng
//   trên lõi hoặc trên một Distribution) chỉ THÊM thuộc tính / action / bảng của mình, không chép và không sửa lõi.
//   Dùng: node tools/kiem-repo-khach.mjs <repo> --loi <nguồn> [--loi <nguồn>…] [--json]   ⇒ thoát 0 = đạt, 1 = có lỗi (liệt kê), 2 = dùng sai.
//   <nguồn> = thư mục phát hành (mọi .tgz trong đó), một tệp .tgz, hoặc thư mục nguồn (bỏ node_modules / .git). Nhiều --loi = lõi + Distribution.
//   Kiểm:
//     ① băm: không tệp nào của repo trùng băm (sha256 sau khi bỏ BOM, CRLF → LF, bỏ khoảng trắng cuối tệp) với một tệp của lõi;
//        bỏ qua tệp giấy phép (LICENSE / COPYING / NOTICE) và tệp dưới MIN_BYTES byte (`{}`, `export {};`… trùng ngẫu nhiên, không phải bản chép);
//     ② SQL của repo không đổi đối tượng của lõi (bảng / hàm lấy từ migration lõi): ALTER / DROP / TRUNCATE / CREATE lại bảng, INSERT / UPDATE / DELETE,
//        CREATE INDEX / TRIGGER / POLICY / RULE trên bảng lõi, GRANT / REVOKE trên bảng lõi, CREATE OR REPLACE / DROP hàm lõi. Tham chiếu (REFERENCES, SELECT) được phép;
//     ③ module: khoá không trùng khoá dành cho lõi (CORE_KEYS) hay module của nguồn lõi; action khai trong manifest có tiền tố `<khoá>.`;
//        defineEntity chỉ cho thực thể của module trong repo — thực thể lõi chỉ được mở rộng (extendEntity).
//   Giới hạn: so băm là so NGUYÊN tệp (sau chuẩn hoá xuống dòng); chép rồi sửa vài dòng không bị bắt ở ①, nhưng ② / ③ vẫn bắt việc sửa lõi qua SQL / khoá.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256, tgzEntries } from './ban-phat-hanh.mjs';

/** Khoá module dành cho lõi (action lõi `core.*`, danh mục chung `catalog.*`). */
export const CORE_KEYS = ['core', 'catalog', 'system', 'platform', 'server', 'bizcity'];
export const MIN_BYTES = 64;
const SKIP_DIRS = new Set(['node_modules', '.git']);
const LICENSE_RE = /^(LICEN[CS]E|COPYING|NOTICE)(\.[A-Za-z0-9]+)?$/i;

function walk(dir, base = dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else if (e.isFile()) out.push({ name: path.relative(base, p).split(path.sep).join('/'), body: readFileSync(p) });
  }
  return out;
}

/** Băm so sánh: tệp chữ (không có byte 0) bỏ BOM, CRLF → LF, bỏ khoảng trắng cuối; tệp nhị phân giữ nguyên. null = không so (giấy phép / quá nhỏ). */
export function contentHash(name, body) {
  if (LICENSE_RE.test(path.posix.basename(name))) return null;
  let b = body;
  if (!b.subarray(0, 8000).includes(0)) b = Buffer.from(b.toString('utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n').replace(/\s+$/, ''), 'utf8');
  return b.length < MIN_BYTES ? null : sha256(b);
}

/** Tệp của một nguồn lõi: [{ where, name, body }]. */
function sourceFiles(src) {
  const abs = path.resolve(src);
  if (!existsSync(abs)) throw new Error(`không có ${src}`);
  if (statSync(abs).isFile()) return tgzEntries(abs).map((e) => ({ where: `${path.basename(abs)}:${e.name}`, name: e.name, body: e.body }));
  const tgzs = readdirSync(abs).filter((f) => f.endsWith('.tgz')).sort();
  if (tgzs.length) return tgzs.flatMap((f) => tgzEntries(path.join(abs, f)).map((e) => ({ where: `${f}:${e.name}`, name: e.name, body: e.body })));
  return walk(abs).map((e) => ({ where: `${path.basename(abs)}/${e.name}`, name: e.name, body: e.body }));
}

const NAME = String.raw`((?:"?[A-Za-z_][\w$]*"?\.)?"?[A-Za-z_][\w$]*"?)`;
const ident = (n) => n.replace(/"/g, '').toLowerCase().replace(/^public\./, '');
const stripSql = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
const isMigration = (name) => /(^|\/)migrations\/[^/]+\.sql$/.test(name);

/** Bảng + hàm do migration lõi tạo. */
export function coreObjects(files) {
  const tables = new Set();
  const functions = new Set();
  for (const f of files) {
    if (!isMigration(f.name)) continue;
    const sql = stripSql(f.body.toString('utf8'));
    for (const m of sql.matchAll(new RegExp(String.raw`\bCREATE\s+(?:UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?${NAME}`, 'gi'))) tables.add(ident(m[1]));
    for (const m of sql.matchAll(new RegExp(String.raw`\bCREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+${NAME}`, 'gi'))) functions.add(ident(m[1]));
  }
  return { tables, functions };
}

/** Câu SQL của repo đụng đối tượng lõi: [{ what, target }]. */
export function sqlTouchesCore(text, core) {
  const sql = stripSql(text);
  const hits = [];
  const scan = (re, what, set = core.tables) => { for (const m of sql.matchAll(new RegExp(re, 'gi'))) { const t = ident(m[m.length - 1]); if (set.has(t)) hits.push({ what: typeof what === 'function' ? what(m) : what, target: t }); } };
  scan(String.raw`\b(ALTER|DROP|TRUNCATE)\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?${NAME}`, (m) => `${m[1].toUpperCase()} TABLE`);
  scan(String.raw`\bCREATE\s+(?:UNLOGGED\s+|TEMP(?:ORARY)?\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?${NAME}`, 'CREATE TABLE (trùng tên bảng lõi)');
  scan(String.raw`\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(?:ONLY\s+)?${NAME}`, (m) => m[1].toUpperCase().replace(/\s+/g, ' '));
  scan(String.raw`\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:CONSTRAINT\s+)?(TRIGGER|POLICY|RULE)\s[^;]*?\bON\s+(?:TABLE\s+)?${NAME}`, (m) => `CREATE ${m[1].toUpperCase()}`);
  scan(String.raw`\bCREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(?:[\w$"]+\s+)?ON\s+(?:ONLY\s+)?${NAME}`, 'CREATE INDEX');
  scan(String.raw`\b(GRANT|REVOKE)\s[^;]*?\bON\s+(?:TABLE\s+)?${NAME}`, (m) => m[1].toUpperCase());
  scan(String.raw`\b(CREATE\s+OR\s+REPLACE\s+FUNCTION|DROP\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?)\s*${NAME}`, (m) => (/^DROP/i.test(m[1]) ? 'DROP FUNCTION' : 'CREATE OR REPLACE FUNCTION'), core.functions);
  return hits;
}

/**
 * Kiểm repo khách so với các nguồn lõi. Trả { errors, stats }; errors rỗng = đạt.
 * @param {string} repo
 * @param {string[]} sources
 */
export function checkCustomerRepo(repo, sources) {
  const errors = [];
  const files = walk(path.resolve(repo));
  const core = sources.flatMap(sourceFiles);
  const coreHash = new Map();
  for (const f of core) { const h = contentHash(f.name, f.body); if (h && !coreHash.has(h)) coreHash.set(h, f.where); }
  let compared = 0;
  for (const f of files) {
    const h = contentHash(f.name, f.body);
    if (!h) continue;
    compared += 1;
    if (coreHash.has(h)) errors.push(`${f.name}: trùng băm với lõi ${coreHash.get(h)} — chép lõi vào repo; dùng gói phát hành thay vì chép`);
  }

  const objs = coreObjects(core);
  const sqlFiles = files.filter((f) => f.name.endsWith('.sql'));
  for (const f of sqlFiles) for (const h of sqlTouchesCore(f.body.toString('utf8'), objs)) errors.push(`${f.name}: ${h.what} ${h.target} — đối tượng của lõi; repo khách chỉ thêm bảng / cột của mình`);
  // [2026-12-08 10:40 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-30 (L-187) — db/migrate.ts xếp CHUNG mọi nguồn theo tên tệp (localeCompare): migration của repo đứng trước
  //   migration cuối của lõi sẽ chạy XEN / TRƯỚC lõi (0001_computer_specs < 0001_platform_nen_tang ⇒ "public.tenants does not exist"). Lõi dùng 00xx, app từ 0100.
  const lastCore = core.filter((f) => isMigration(f.name)).map((f) => path.posix.basename(f.name)).sort((a, b) => a.localeCompare(b)).at(-1);
  if (lastCore) {
    for (const f of sqlFiles) {
      const base = path.posix.basename(f.name);
      if (isMigration(f.name) && base.localeCompare(lastCore) <= 0) errors.push(`${f.name}: tên xếp trước migration cuối của lõi ${lastCore} — trình chạy xếp chung theo tên nên migration này chạy trước lõi; đánh số từ 0100`);
    }
  }

  const coreKeys = new Set(CORE_KEYS);
  for (const f of core) if (path.posix.basename(f.name) === 'bizcity.module.json') { try { coreKeys.add(JSON.parse(f.body.toString('utf8')).key); } catch { /* manifest lõi hỏng: không phải việc của bộ kiểm này */ } }
  const ownKeys = [];
  for (const f of files.filter((x) => path.posix.basename(x.name) === 'bizcity.module.json')) {
    let m;
    try { m = JSON.parse(f.body.toString('utf8')); } catch { errors.push(`${f.name}: không đọc được JSON`); continue; }
    ownKeys.push(m.key);
    if (coreKeys.has(m.key)) errors.push(`${f.name}: khoá module "${m.key}" là của lõi — đặt khoá riêng của repo`);
    for (const a of m.actions ?? []) if (!String(a).startsWith(`${m.key}.`)) errors.push(`${f.name}: action "${a}" không dưới "${m.key}." — không khai action của lõi / module khác`);
  }
  for (const f of files.filter((x) => /\.(m?[jt]s|cjs|tsx?)$/.test(x.name))) {
    for (const m of f.body.toString('utf8').matchAll(/defineEntity\(\s*\{[^}]*?\bkey:\s*['"`]([^'"`]+)['"`]/g)) {
      const owner = m[1].split('.')[0];
      if (!ownKeys.includes(owner)) errors.push(`${f.name}: defineEntity "${m[1]}" — thực thể không thuộc module của repo; thực thể lõi chỉ được mở rộng bằng extendEntity`);
    }
  }
  return { errors, stats: { files: files.length, compared, coreFiles: core.length, coreTables: objs.tables.size, sql: sqlFiles.length, modules: ownKeys } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const sources = [];
  let repo = null;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--loi') sources.push(args[++i]);
    else if (!args[i].startsWith('--')) repo = args[i];
  }
  if (!repo || !sources.length || sources.includes(undefined)) {
    console.error('Dùng: node tools/kiem-repo-khach.mjs <repo> --loi <thư mục phát hành | .tgz | thư mục nguồn> [--loi …] [--json]');
    process.exit(2);
  }
  let r;
  try { r = checkCustomerRepo(repo, sources); } catch (e) { console.error(`kiem-repo-khach: ${e.message}`); process.exit(2); }
  if (args.includes('--json')) console.log(JSON.stringify({ ok: r.errors.length === 0, ...r }));
  else console.log(r.errors.length
    ? `kiem-repo-khach: ${r.errors.length} lỗi — KHÔNG ĐẠT\n${r.errors.map((e) => `  ✗ ${e}`).join('\n')}`
    : `kiem-repo-khach: ${r.stats.compared} tệp so với ${r.stats.coreFiles} tệp lõi, ${r.stats.sql} tệp SQL, module ${r.stats.modules.join(', ') || '—'} — ĐẠT`);
  process.exit(r.errors.length ? 1 : 0);
}
