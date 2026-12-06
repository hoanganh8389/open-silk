#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-06 08:25 PM Johnny Chu - Chu Hoàng Anh] S005-BX-2 (phần tra) / CLL-05a — bước ① "tra lõi trước khi viết" (R-CORE-10, PHASE-005 · 95 §2):
//   tìm theo từ khoá trong mã nguồn lõi — action (`defineAction` / `defineListAction`: id, title), export của `packages/*/src`
//   (tên, đường import `@bizcity/<gói>/<đường>`, dòng chú thích đứng trước), đầu mục CHANGELOG. Không cần server, không cần quyền:
//   action `core.meta.registry` (devtools:read, không mở cho AI) cho thấy cả phần module đăng ký lúc chạy; công cụ này chỉ thấy phần lõi tĩnh.
//   `bizcity doctor --tim` (S005-ML-3, gói CLI — chưa có) sẽ gói lại hàm `search()` ở đây, không viết lại.
// Dùng: node tools/tim-loi.mjs <từ khoá…> [--core <thư mục open-silk>] [--limit 20] [--json]
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION = '0.1.0';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Bỏ dấu tiếng Việt, tách camelCase / dấu chấm / gạch: "registerAgentScope" → "register agent scope". */
export function fold(s) {
  return String(s ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const n of readdirSync(dir).sort()) {
    const p = path.join(dir, n); const st = statSync(p);
    if (st.isDirectory()) { if (!['node_modules', 'dist', 'test', '__tests__'].includes(n)) walk(p, out); }
    else if (/\.(ts|tsx|mts)$/.test(n) && !/\.d\.ts$|\.test\.tsx?$/.test(n)) out.push(p);
  }
  return out;
}

const STAMP = /^\[\d{4}-\d{2}-\d{2} /; // dấu R-SIG không phải mô tả
/** Dòng chú thích ngay trên dòng `i` (JSDoc hoặc khối `//` liền trên): dòng chữ đầu không phải dấu R-SIG. */
function docAbove(lines, i) {
  let k = i - 1;
  while (k >= 0 && /^\s*(@|export\s+\*)/.test(lines[k])) k--;
  if (k < 0) return '';
  let body = [];
  if (/\*\/\s*$/.test(lines[k])) {
    let s = k; while (s > 0 && !/\/\*\*?/.test(lines[s])) s--;
    body = lines.slice(s, k + 1).map((l) => l.replace(/^\s*\/?\*+\/?\s?/, '').replace(/\*\/\s*$/, '').trim());
  } else {
    let s = k; while (s >= 0 && /^\s*\/\//.test(lines[s])) s--;
    body = lines.slice(s + 1, k + 1).map((l) => l.replace(/^\s*\/\/\s?/, '').trim());
  }
  return body.find((l) => l && !l.startsWith('@') && !STAMP.test(l)) ?? '';
}

/** Chỉ mục lõi: [{ kind: action|register|export|changelog, name, title, doc, file, line, import }] */
export function buildIndex(coreDir = ROOT) {
  const items = [];
  const pkgRoot = path.join(coreDir, 'packages');
  for (const p of existsSync(pkgRoot) ? readdirSync(pkgRoot).sort() : []) {
    let pj; try { pj = JSON.parse(readFileSync(path.join(pkgRoot, p, 'package.json'), 'utf8')); } catch { continue; }
    const src = path.join(pkgRoot, p, 'src');
    for (const f of walk(src)) {
      const rel = path.relative(coreDir, f).split(path.sep).join('/');
      const sub = path.relative(src, f).split(path.sep).join('/').replace(/\.(ts|tsx|mts)$/, '');
      const imp = sub === 'index' ? pj.name : `${pj.name}/${sub.replace(/\/index$/, '')}`;
      const text = readFileSync(f, 'utf8'); const lines = text.split(/\r?\n/);
      lines.forEach((ln, i) => {
        const m = /^export\s+(?:declare\s+)?(?:default\s+)?(?:async\s+)?(function\*?|const|let|class|abstract\s+class|interface|type|enum)\s+([A-Za-z0-9_$]+)/.exec(ln);
        if (!m) return;
        const name = m[2]; const isType = /^(interface|type)$/.test(m[1]);
        const kind = /^(register|define|provide|use)[A-Z]/.test(name) && !isType ? 'register' : 'export';
        items.push({ kind, name, title: '', doc: docAbove(lines, i), file: rel, line: i + 1, import: `import { ${isType ? 'type ' : ''}${name} } from '${imp}'` });
      });
      for (const m of text.matchAll(/define(?:List)?Action\(\s*\{[\s\S]{0,300}?\bid:\s*['"]([a-z0-9_.-]+)['"]/g)) {
        const at = m.index; const near = text.slice(at, at + 600);
        const title = /\btitle:\s*['"]([^'"]+)['"]/.exec(near)?.[1] ?? '';
        const line = text.slice(0, at).split('\n').length;
        items.push({ kind: 'action', name: m[1], title, doc: docAbove(lines, line - 1), file: rel, line, import: '' });
      }
    }
  }
  const ch = path.join(coreDir, 'CHANGELOG.md');
  if (existsSync(ch)) readFileSync(ch, 'utf8').split(/\r?\n/).forEach((ln, i) => {
    const m = /^###\s+(.+)$/.exec(ln); if (m) items.push({ kind: 'changelog', name: m[1].replace(/<!--.*?-->/g, '').trim(), title: '', doc: '', file: 'CHANGELOG.md', line: i + 1, import: '' });
  });
  for (const it of items) it._hay = { name: fold(it.name), text: fold(`${it.title} ${it.doc} ${it.file}`) };
  return items;
}

const KIND_W = { action: 3, register: 2, export: 1, changelog: 0 };
/** Từ tiếng Việt của thao tác phổ thông → từ trong mã tiếng Anh. Chỉ mở rộng tra cứu; từ tiếng Anh vẫn khớp như cũ. */
export const SYNONYMS = {
  nhap: ['import'], xuat: ['export'], 'danh sach': ['list'], quyen: ['permission', 'role'], vai: ['role'], 'cai dat': ['setting', 'settings'],
  'chung tu': ['document'], 'su kien': ['event'], 'dong bo': ['sync'], 'thong bao': ['notification', 'notify'], tep: ['file', 'attachment'],
  'dinh kem': ['attachment'], 'bao cao': ['report'], mau: ['template'], tim: ['search'], 'tim kiem': ['search'], 'nguoi dung': ['user'],
  'don vi': ['tenant'], 'chi nhanh': ['branch'], 'nhat ky': ['audit', 'activity'], 'lich su': ['history', 'version'], 'phien ban': ['version'],
  'sao luu': ['backup'], 'khoi phuc': ['restore'], 'viec nen': ['job'], 'hang doi': ['queue', 'outbox'], 'xac thuc': ['auth'], 'dang nhap': ['login', 'auth'],
  'man hinh': ['screen'], 'bieu mau': ['form'], 'phan he': ['module'], 'danh muc': ['catalog', 'item'], 'mat hang': ['item'], 'luoc do': ['schema', 'migration'],
};
/** Nhóm từ của truy vấn: cụm hai từ có trong SYNONYMS gộp thành một nhóm. Mỗi nhóm = [từ gốc, …đồng nghĩa]; khớp một từ trong nhóm là đủ. */
export function expand(q) {
  const w = fold(q).split(' ').filter(Boolean); const groups = [];
  for (let i = 0; i < w.length; i++) {
    const two = i + 1 < w.length ? `${w[i]} ${w[i + 1]}` : null;
    if (two && SYNONYMS[two]) { groups.push([two, ...SYNONYMS[two]]); i++; }
    else groups.push([w[i], ...(SYNONYMS[w[i]] ?? [])]);
  }
  return groups;
}
const termScore = (t, words, hay) => t.includes(' ')
  ? (hay.name.includes(t) ? 6 : hay.text.includes(t) ? 1 : 0)
  : words.includes(t) ? 6 : words.some((w) => w.startsWith(t)) ? 4 : hay.name.includes(t) ? 3 : hay.text.includes(t) ? 1 : 0;
/** Mọi từ khoá phải có (AND); điểm: trùng tên > đầu từ trong tên > có trong tên > tiêu đề / chú thích / đường tệp. */
export function search(index, query, { limit = 20 } = {}) {
  const groups = expand(Array.isArray(query) ? query.join(' ') : query);
  const terms = groups.map((g) => g[0]);
  if (!groups.length) return { terms, expanded: groups, total: 0, items: [] };
  const hits = [];
  for (const it of index) {
    let score = 0, ok = true;
    const words = it._hay.name.split(' ');
    for (const g of groups) {
      const best = Math.max(...g.map((t) => termScore(t, words, it._hay)));
      if (!best) { ok = false; break; }
      score += best;
    }
    if (ok) hits.push({ it, score: (it.kind === 'changelog' ? Math.ceil(score / 2) : score) * 10 + KIND_W[it.kind] });
  }
  hits.sort((a, b) => b.score - a.score || a.it.name.localeCompare(b.it.name) || a.it.file.localeCompare(b.it.file));
  return { terms, expanded: groups, total: hits.length, items: hits.slice(0, limit).map(({ it, score }) => { const { _hay, ...rest } = it; return { ...rest, score }; }) };
}

const FOOT = [
  'Không thấy thứ cần ⇒ lõi chưa có: chọn đúng một đường A / B / C (R-CORE-10), ghi ô "Lõi hay app?" của PR;',
  'có tín hiệu học (năng lực thiếu, mã trùng, điểm mở rộng bất tiện…) ⇒ ghi quan sát CLL ở app (`docs/learning/obs-<NNNN>.json`, bizcity_capability_learning@1 §3).',
  'Thấy mà dùng không được ⇒ cũng là tín hiệu học: ghi quan sát, đừng viết bản riêng lặng lẽ.',
];

async function main(argv) {
  const arg = (k) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
  const skip = new Set(); for (const k of ['core', 'limit']) { const i = argv.indexOf(`--${k}`); if (i >= 0) { skip.add(i); skip.add(i + 1); } }
  const q = argv.filter((a, i) => !skip.has(i) && !a.startsWith('--'));
  if (!q.length) { console.log('Dùng: node tools/tim-loi.mjs <từ khoá…> [--core <thư mục open-silk>] [--limit 20] [--json]'); return 2; }
  const coreDir = path.resolve(arg('core') ?? ROOT);
  if (!existsSync(path.join(coreDir, 'packages'))) { console.log(`✘ ${coreDir} không có packages/ — không phải bản mã nguồn open-silk`); return 2; }
  let head = null; try { head = execFileSync('git', ['-C', coreDir, 'rev-parse', '--short=8', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* không phải git */ }
  const r = search(buildIndex(coreDir), q, { limit: Number(arg('limit') ?? 20) });
  if (argv.includes('--json')) { console.log(JSON.stringify({ tool: 'tools/tim-loi.mjs', version: VERSION, core_head: head, query: q.join(' '), ...r }, null, 2)); return 0; }
  console.log(`tim-loi "${q.join(' ')}" — open-silk${head ? ' @ ' + head : ''}: ${r.total} kết quả${r.total > r.items.length ? `, hiện ${r.items.length}` : ''}`);
  for (const it of r.items) {
    console.log(`  ${it.kind.padEnd(9)} ${it.name}${it.title ? ` — ${it.title}` : ''}   ${it.file}:${it.line}`);
    if (it.doc) console.log(`            ${it.doc.slice(0, 140)}`);
    if (it.import) console.log(`            ${it.import}`);
  }
  console.log(`\n${FOOT.join('\n')}`);
  return 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
