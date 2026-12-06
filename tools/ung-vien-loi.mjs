#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-06 08:25 PM Johnny Chu - Chu Hoàng Anh] S005-BX-1 / CLL-05a — bước ② "nhận ra" của bánh xe Lõi trước (PHASE-005 · 95 §2):
//   dò ứng viên lõi trên bản chép các app — (1) tệp có dấu `@bizcity-core-candidate`, (2) hàm trùng giữa ≥ 2 app sau khi chuẩn hoá
//   (bỏ chú thích, đổi tên biến theo thứ tự xuất hiện, chuỗi / số thành ký hiệu), (3) hàm ở app trùng hàm đã có ở lõi (app nên xoá bản riêng),
//   (4) bảng app trùng tên bảng lõi. Chỉ ĐỌC; không cài phụ thuộc, không gọi mạng, không sửa repo app.
//   Kết quả chỉ là ỨNG VIÊN — không tự phán, không tự mở ca (bizcity_capability_learning@1 R-STD-CLL, PHASE-004 §3). Người xem bảng mở quan sát CLL ở app nguồn khi đáng.
// Dùng: node tools/ung-vien-loi.mjs --apps ../open-ketoan,../open-cake,../open-kiot [--core .] [--write] [--json]
//       node tools/ung-vien-loi.mjs --check      # bảng Markdown khớp tệp JSON đã ghi (không cần bản app)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION = '0.1.0';
export const FORMAT = 'bizcity_core_candidates@1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_JSON = 'docs/scoreboard/ung-vien-loi.json';
const OUT_MD = 'docs/scoreboard/UNG-VIEN-LOI.md';
export const PARAMS = { min_tokens: 60, min_lines: 6 };

const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', 'vendor', '.git', '.next', '.turbo', 'dist-release', 'test', 'tests', '__tests__', 'fixtures', 'examples', 'templates']);
const CODE_RE = /\.(ts|tsx|mts|cts|mjs|cjs|js|jsx)$/;
const SKIP_FILE_RE = /(\.d\.ts|\.min\.js|\.test\.[a-z]+|\.spec\.[a-z]+|\.generated\.[a-z]+)$/;
const MARK_RE = /@bizcity-core-candidate\b[ \t]*([^\n*]*)/;

/* ── đọc cây tệp ── */
export function walk(dir, base = dir, out = { code: [], sql: [] }) {
  if (!existsSync(dir)) return out;
  for (const n of readdirSync(dir).sort()) {
    if (n.startsWith('.') && n !== '.') continue;
    const p = path.join(dir, n);
    let st; try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) { if (!SKIP_DIRS.has(n)) walk(p, base, out); continue; }
    const rel = path.relative(base, p).split(path.sep).join('/');
    if (CODE_RE.test(n) && !SKIP_FILE_RE.test(n)) out.code.push(rel);
    else if (/\.sql$/.test(n) && /(^|\/)migrations?\//.test(rel)) out.sql.push(rel);
  }
  return out;
}

/* ── tách token (đủ cho JS / TS; không phải bộ phân tích đầy đủ) ── */
const KW = new Set(('break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof let new return super switch this throw try typeof var void while with yield async await of static get set type interface enum implements private public protected readonly declare abstract as from null true false undefined satisfies keyof infer is').split(' '));
const REGEX_PREV_KW = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw', 'yield', 'await']);
export function tokenize(s) {
  const out = []; let i = 0, line = 1; const n = s.length;
  const nl = (a, b) => { for (let k = a; k < b; k++) if (s.charCodeAt(k) === 10) line++; };
  while (i < n) {
    const c = s[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v' || c === '﻿') { i++; continue; }
    if (c === '/' && s[i + 1] === '/') { while (i < n && s[i] !== '\n') i++; continue; }
    if (c === '/' && s[i + 1] === '*') { const j = s.indexOf('*/', i + 2); const e = j < 0 ? n : j + 2; nl(i, e); i = e; continue; }
    if (c === '"' || c === "'") { let j = i + 1; while (j < n && s[j] !== c && s[j] !== '\n') { if (s[j] === '\\') j++; j++; } out.push({ t: 'str', line }); i = j + 1; continue; }
    if (c === '`') {
      const l0 = line; let j = i + 1, depth = 0;
      while (j < n) { const d = s[j]; if (d === '\\') { j += 2; continue; } if (depth === 0 && d === '`') break; if (d === '$' && s[j + 1] === '{') { depth++; j += 2; continue; } if (depth > 0 && d === '{') depth++; else if (depth > 0 && d === '}') depth--; j++; }
      nl(i, j); out.push({ t: 'tpl', line: l0 }); i = j + 1; continue;
    }
    if (/[A-Za-z_$À-￿]/.test(c)) { let j = i + 1; while (j < n && /[A-Za-z0-9_$À-￿]/.test(s[j])) j++; const v = s.slice(i, j); out.push({ t: KW.has(v) ? 'kw' : 'id', v, line }); i = j; continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(s[i + 1] ?? ''))) { let j = i + 1; while (j < n && /[0-9A-Za-z_.]/.test(s[j])) j++; out.push({ t: 'num', line }); i = j; continue; }
    if (c === '/') {
      const p = out[out.length - 1];
      const isRe = !p || (p.t === 'p' && !')]}'.includes(p.v)) || (p.t === 'kw' && REGEX_PREV_KW.has(p.v));
      if (isRe) { let j = i + 1, cls = false; while (j < n && s[j] !== '\n') { const d = s[j]; if (d === '\\') { j += 2; continue; } if (d === '[') cls = true; else if (d === ']') cls = false; else if (d === '/' && !cls) break; j++; } j++; while (j < n && /[a-z]/.test(s[j])) j++; out.push({ t: 're', line }); i = j; continue; }
    }
    if (c === '=' && s[i + 1] === '>') { out.push({ t: 'p', v: '=>', line }); i += 2; continue; }
    out.push({ t: 'p', v: c, line }); i++;
  }
  return out;
}

const match = (tk, i, open, close) => { let d = 0; for (let k = i; k < tk.length; k++) { const v = tk[k].t === 'p' ? tk[k].v : null; if (v === open) d++; else if (v === close && --d === 0) return k; } return -1; };
const isP = (t, v) => t && t.t === 'p' && t.v === v;
const CONTROL = new Set(['if', 'for', 'while', 'switch', 'catch', 'with']);
const FN_PREV = new Set(['function', 'get', 'set', 'async', 'static']);

/** Thân hàm khối (function / method / arrow có `{`), không lồng trong thân hàm khác đã lấy. */
export function units(tk) {
  const out = []; let coveredTo = -1;
  for (let i = 0; i < tk.length; i++) {
    if (i <= coveredTo) continue;
    let start = -1, body = -1;
    if (isP(tk[i], '(')) {
      const prev = tk[i - 1];
      if (prev && prev.t === 'kw' && CONTROL.has(prev.v)) continue;
      const close = match(tk, i, '(', ')'); if (close < 0) continue;
      let k = close + 1;
      if (isP(tk[k], ':')) { // kiểu trả về TS
        k++; if (isP(tk[k], '{')) { const e = match(tk, k, '{', '}'); if (e < 0) continue; k = e + 1; }
        let d = 0; while (k < tk.length) { const t = tk[k]; if (t.t === 'p' && '(<['.includes(t.v)) d++; else if (t.t === 'p' && ')>]'.includes(t.v)) d--; else if (d <= 0 && (isP(t, '{') || isP(t, '=>') || isP(t, ';'))) break; k++; }
      }
      if (isP(tk[k], '=>')) k++; // arrow: (a, b) => {
      else if (!(prev && (prev.t === 'id' || (prev.t === 'kw' && FN_PREV.has(prev.v))))) continue; // function f(…) { · method(…) { · get x() {
      if (!isP(tk[k], '{')) continue;
      start = i; body = k;
    } else if (tk[i].t === 'id' && isP(tk[i + 1], '=>') && isP(tk[i + 2], '{')) { start = i; body = i + 2; }
    else continue;
    const end = match(tk, body, '{', '}'); if (end < 0) continue;
    out.push({ start, end, line: tk[start].line, endLine: tk[end].line });
    coveredTo = end; i = end;
  }
  return out;
}

/** Chuẩn hoá: tên định danh đổi theo thứ tự xuất hiện ($0, $1…), chuỗi / số / regex thành ký hiệu, giữ từ khoá và dấu. */
export function normalize(tk, a = 0, b = tk.length - 1) {
  const names = new Map(); const parts = [];
  for (let k = a; k <= b; k++) {
    const t = tk[k];
    if (t.t === 'id' && isP(tk[k - 1], '.')) parts.push(t.v); // thuộc tính / phương thức (.query, .localeCompare): giữ tên — đổi là đổi nghĩa
    else if (t.t === 'id') { if (!names.has(t.v)) names.set(t.v, `$${names.size}`); parts.push(names.get(t.v)); }
    else if (t.t === 'kw' || t.t === 'p') parts.push(t.v);
    else parts.push(t.t === 'str' || t.t === 'tpl' ? 'S' : t.t === 're' ? 'R' : 'N');
  }
  return parts.join(' ');
}
const sha = (s) => createHash('sha256').update(s).digest('hex');

/* ── quét một repo ── */
export function appIdOf(dir) {
  for (const f of ['bizcity.app.json', 'package.json']) {
    try { const j = JSON.parse(readFileSync(path.join(dir, f), 'utf8')); const id = f === 'package.json' ? j.name : j.id; if (typeof id === 'string' && id) return id === 'open-core' ? 'open-silk' : id; } catch { /* thử tệp kế */ }
  }
  return path.basename(path.resolve(dir));
}
const gitHead = (dir) => { try { return execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };

export function scanRepo(dir, { id = appIdOf(dir), roots = null } = {}) {
  const files = { code: [], sql: [] };
  for (const r of roots ?? ['.']) { const w = walk(path.join(dir, r), dir); files.code.push(...w.code); files.sql.push(...w.sql); }
  const rec = { id, head: gitHead(dir), files: files.code.length, units: [], marked: [], tables: [] };
  for (const f of files.code) {
    let src; try { src = readFileSync(path.join(dir, f), 'utf8'); } catch { continue; }
    const m = MARK_RE.exec(src);
    if (m) rec.marked.push({ file: f, note: m[1].trim().slice(0, 160), lines: src.split('\n').length });
    let tk; try { tk = tokenize(src); } catch { continue; }
    for (const u of units(tk)) {
      const tokens = u.end - u.start + 1; const lines = u.endLine - u.line + 1;
      if (tokens < PARAMS.min_tokens || lines < PARAMS.min_lines) continue;
      rec.units.push({ hash: sha(normalize(tk, u.start, u.end)), file: f, line: u.line, end: u.endLine, lines });
    }
  }
  for (const f of files.sql) {
    let src; try { src = readFileSync(path.join(dir, f), 'utf8'); } catch { continue; }
    for (const m of src.replace(/--[^\n]*/g, '').matchAll(/create\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?(?:"?([a-z_][a-z0-9_]*)"?\.)?"?([a-z_][a-z0-9_]*)"?/gi)) rec.tables.push({ file: f, table: m[2].toLowerCase() });
  }
  return rec;
}

/* ── gom ứng viên ── */
export function analyze(core, apps) {
  const byHash = new Map();
  const add = (repo, u) => { if (!byHash.has(u.hash)) byHash.set(u.hash, []); byHash.get(u.hash).push({ repo, ...u }); };
  for (const u of core?.units ?? []) add(core.id, u);
  for (const a of apps) for (const u of a.units) add(a.id, u);
  const cands = [];
  for (const [hash, occ] of byHash) {
    const appOcc = occ.filter((o) => o.repo !== core?.id);
    const appIds = [...new Set(appOcc.map((o) => o.repo))].sort();
    const inCore = occ.some((o) => o.repo === core?.id);
    if (!appIds.length || (!inCore && appIds.length < 2)) continue;
    const lines = Math.min(...appOcc.map((o) => o.lines));
    cands.push({
      id: `UV-${hash.slice(0, 10)}`, kind: inCore ? 'core-duplicate' : 'duplicate', apps: appIds, lines, score: appIds.length * lines,
      occurrences: occ.map(({ repo, file, line, end }) => ({ repo, file, line, end })).sort((x, y) => (x.repo + x.file + String(x.line).padStart(6)).localeCompare(y.repo + y.file + String(y.line).padStart(6))),
      note: inCore ? 'app có bản trùng hàm đã có ở lõi — dùng lõi, xoá bản riêng (bước ④)' : `cùng hàm ở ${appIds.length} app — xét đường A / B (R-CORE-10)`,
    });
  }
  for (const a of apps) for (const m of a.marked) {
    cands.push({ id: `UV-${sha(a.id + ':' + m.file).slice(0, 10)}`, kind: 'marked', apps: [a.id], lines: m.lines, score: m.lines, occurrences: [{ repo: a.id, file: m.file, line: 1, end: m.lines }], note: m.note || 'đánh dấu @bizcity-core-candidate' });
  }
  const order = { 'duplicate': 0, 'marked': 1, 'core-duplicate': 2 };
  cands.sort((x, y) => y.score - x.score || order[x.kind] - order[y.kind] || x.id.localeCompare(y.id));
  const coreTables = new Set((core?.tables ?? []).map((t) => t.table));
  const tmap = new Map();
  for (const a of apps) for (const t of a.tables) {
    const bare = coreTables.has(t.table) ? t.table : (/^[a-z0-9]{1,8}_(.+)$/.exec(t.table)?.[1] ?? null);
    if (!bare || !coreTables.has(bare)) continue;
    if (!tmap.has(bare)) tmap.set(bare, []);
    const list = tmap.get(bare); if (!list.some((x) => x.repo === a.id && x.table === t.table)) list.push({ repo: a.id, table: t.table, file: t.file });
  }
  const tables = [...tmap].map(([core_table, apps]) => ({ core_table, apps: apps.sort((x, y) => (x.repo + x.table).localeCompare(y.repo + y.table)) })).sort((x, y) => y.apps.length - x.apps.length || x.core_table.localeCompare(y.core_table));
  return { candidates: cands, tables };
}

export function buildReport(core, apps, missing = []) {
  const { candidates, tables } = analyze(core, apps);
  const body = {
    format: FORMAT, tool: 'tools/ung-vien-loi.mjs', version: VERSION, params: PARAMS,
    core: { id: core.id, head: core.head?.slice(0, 8) ?? null, files: core.files, units: core.units.length },
    apps: [...apps.map((a) => ({ id: a.id, head: a.head?.slice(0, 8) ?? null, files: a.files, units: a.units.length, marked: a.marked.length, status: 'ok' })), ...missing.map((m) => ({ id: m, head: null, files: 0, units: 0, marked: 0, status: 'missing' }))].sort((x, y) => x.id.localeCompare(y.id)),
    totals: { candidates: candidates.length, duplicate: candidates.filter((c) => c.kind === 'duplicate').length, marked: candidates.filter((c) => c.kind === 'marked').length, core_duplicate: candidates.filter((c) => c.kind === 'core-duplicate').length, tables: tables.length },
    candidates, tables,
  };
  return { ...body, digest: sha(JSON.stringify(body)).slice(0, 16) };
}

const KIND_VI = { duplicate: 'trùng giữa app', marked: 'đã đánh dấu', 'core-duplicate': 'trùng lõi' };
export function reportMarkdown(r, top = 10) {
  const L = [];
  L.push('# Ứng viên lõi — bảng sinh (không sửa tay)', '');
  L.push(`<!-- sinh bởi ${r.tool} ${r.version} · ${r.format} · digest ${r.digest} -->`, '');
  L.push('> Bước ② "nhận ra" của bánh xe Lõi trước (R-CORE-10, PHASE-005 · 95 §2). **Ứng viên ≠ quyết định**: người xem chọn đường A / B / C, và khi đáng thì ghi quan sát CLL ở app nguồn (`docs/learning/obs-<NNNN>.json`, tín hiệu "mã trùng" — `bizcity_capability_learning@1` §3). Công cụ không tự mở ca, không tự gộp.', '');
  L.push(`Lõi \`${r.core.id}\` @ \`${r.core.head ?? '—'}\` · ngưỡng: ≥ ${r.params.min_tokens} token và ≥ ${r.params.min_lines} dòng mỗi hàm.`, '');
  L.push('| App | HEAD | Tệp mã | Hàm đủ ngưỡng | Đánh dấu | Trạng thái |', '|---|---|---|---|---|---|');
  for (const a of r.apps) L.push(`| ${a.id} | ${a.head ? '`' + a.head + '`' : '—'} | ${a.files} | ${a.units} | ${a.marked} | ${a.status === 'ok' ? 'đã quét' : '**không có bản chép**'} |`);
  L.push('', `Tổng: ${r.totals.candidates} ứng viên — ${r.totals.duplicate} trùng giữa app · ${r.totals.marked} đã đánh dấu · ${r.totals.core_duplicate} trùng hàm lõi đã có · ${r.totals.tables} bảng trùng tên bảng lõi.`, '');
  L.push(`## ${Math.min(top, r.candidates.length)} ứng viên đầu (điểm = số app × số dòng xoá được)`, '');
  if (!r.candidates.length) L.push('Chưa có ứng viên. Không thấy ≠ không có: công cụ chỉ bắt hàm trùng gần nguyên văn và tệp đã đánh dấu.');
  else {
    L.push('| # | Mã | Loại | App | Dòng | Điểm | Chỗ | Gợi ý |', '|---|---|---|---|---|---|---|---|');
    r.candidates.slice(0, top).forEach((c, i) => {
      const where = c.occurrences.slice(0, 4).map((o) => `${o.repo}:\`${o.file}:${o.line}\``).join('<br>') + (c.occurrences.length > 4 ? `<br>… +${c.occurrences.length - 4}` : '');
      L.push(`| ${i + 1} | ${c.id} | ${KIND_VI[c.kind]} | ${c.apps.join(', ')} | ${c.lines} | ${c.score} | ${where} | ${c.note.replace(/\|/g, '\\|')} |`);
    });
  }
  L.push('', '## Bảng app trùng tên bảng lõi', '', 'Trùng tên ≠ phải xoá: bảng do migration đã phát hành tạo ra thì giữ (lõi có thể đã nhận chính bảng đó). Dùng phần này để soát app có còn đọc / ghi một bảng riêng song song với bảng lõi cùng khái niệm.', '');
  if (!r.tables.length) L.push('Không có.');
  else { L.push('| Bảng lõi | Bảng ở app |', '|---|---|'); for (const t of r.tables) L.push(`| \`${t.core_table}\` | ${t.apps.map((a) => `${a.repo}: \`${a.table}\``).join(' · ')} |`); }
  L.push('', '## Sinh lại', '', '```bash', 'node tools/ung-vien-loi.mjs --apps ../open-ketoan,../open-cake,../open-kiot --write   # bản chép main của từng app', 'node tools/ung-vien-loi.mjs --check                                                  # bảng này khớp ung-vien-loi.json', '```', '');
  return L.join('\n');
}

/* ── dòng lệnh ── */
async function main(argv) {
  const arg = (k) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
  const has = (k) => argv.includes(`--${k}`);
  if (has('check')) {
    const jf = path.join(ROOT, OUT_JSON), mf = path.join(ROOT, OUT_MD);
    if (!existsSync(jf) || !existsSync(mf)) { console.log(`✘ thiếu ${OUT_JSON} hoặc ${OUT_MD}`); return 1; }
    const r = JSON.parse(readFileSync(jf, 'utf8')); const { digest, ...body } = r;
    const errs = [];
    if (sha(JSON.stringify(body)).slice(0, 16) !== digest) errs.push(`${OUT_JSON}: digest không khớp nội dung (sửa tay?)`);
    if (readFileSync(mf, 'utf8').replace(/\r\n/g, '\n') !== reportMarkdown(r)) errs.push(`${OUT_MD}: không khớp ${OUT_JSON} — chạy lại --write`);
    for (const e of errs) console.log(`✘ ${e}`);
    if (!errs.length) console.log(`✔ ung-vien-loi --check: ${r.totals.candidates} ứng viên, digest ${digest}`);
    return errs.length ? 1 : 0;
  }
  const list = (arg('apps') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!list.length) { console.log('Dùng: node tools/ung-vien-loi.mjs --apps <thư mục>[,<thư mục>…] [--core .] [--write] [--json] | --check'); return 2; }
  const coreDir = path.resolve(arg('core') ?? ROOT);
  const core = scanRepo(coreDir, { roots: ['packages'] });
  if (!core.id || core.id === 'open-core') core.id = 'open-silk';
  const apps = [], missing = [];
  for (const d of list) { if (!existsSync(d)) { missing.push(path.basename(path.resolve(d))); continue; } apps.push(scanRepo(path.resolve(d))); }
  const r = buildReport(core, apps, missing);
  if (has('json')) console.log(JSON.stringify(r, null, 2));
  else console.log(`ung-vien-loi: ${r.totals.candidates} ứng viên (${r.totals.duplicate} trùng giữa app · ${r.totals.marked} đánh dấu · ${r.totals.core_duplicate} trùng lõi) · ${r.totals.tables} bảng trùng · digest ${r.digest}${missing.length ? ` · KHÔNG có bản chép: ${missing.join(', ')}` : ''}`);
  if (has('write')) {
    writeFileSync(path.join(ROOT, OUT_JSON), JSON.stringify(r, null, 2) + '\n');
    writeFileSync(path.join(ROOT, OUT_MD), reportMarkdown(r));
    console.log(`đã ghi ${OUT_JSON}, ${OUT_MD}`);
  }
  return missing.length ? 1 : 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
