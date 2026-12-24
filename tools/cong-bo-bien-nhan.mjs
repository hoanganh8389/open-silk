#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// @bizcity-layer platform
// [2026-12-24 10:45 PM Johnny Chu - Chu Hoàng Anh] EXP-LOOP LL4 (ADR-0016 §8) — gói công bố đã lọc của sổ bằng chứng: chép một lượt test ĐẠT
//   từ sổ cục bộ (gitignore) sang `docs/trust/bien-nhan/` (được commit), chỉ manifest + JUnit; `output.log` và mọi artifact khác ở lại máy.
//   Không có khuôn mới: thư mục đích là một sổ `bizcity_verification_run@1` bình thường, đọc bằng `@bizcity/testing/evidence` (verifyRun).
//
//   node tools/cong-bo-bien-nhan.mjs --tu <sổ cục bộ> <run_id> [<run_id> …]   công bố (đã có cùng băm ⇒ không làm gì)
//   node tools/cong-bo-bien-nhan.mjs --check                                   kiểm gói đã commit (thoát 1 nếu có lượt hỏng / lộ / không đủ điều kiện)
//   --den <thư mục>  đổi sổ đích (mặc định docs/trust/bien-nhan)
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PUBLISHED_DIR = 'docs/trust/bien-nhan';
const FL_REF = /^L-\d+$/;

/** Lý do một lượt KHÔNG được công bố (rỗng = được). Chỉ lượt test ĐẠT thật, đo trên cây mã sạch, gắn bài học, mọi ca chạy. Thuần, để test. */
export function publishProblems(m, { checkRun, LEAKS }, artifactText = () => null) {
  const why = [];
  if (!m || typeof m !== 'object') return ['không đọc được manifest'];
  for (const e of checkRun(m)) why.push(`manifest sai khuôn: ${e.rule} ${e.message}`);
  if (m.kind !== 'test') why.push(`kind ${m.kind} — chỉ công bố lượt test`);
  if (m.status !== 'PASS') why.push(`trạng thái ${m.status} — chỉ công bố lượt PASS`);
  if (!m.source?.commit) why.push('thiếu source.commit');
  if (m.source?.dirty !== false) why.push('đo trên cây mã chưa commit (source.dirty khác false)');
  const c = m.counts ?? {};
  if (!(c.passed > 0) || c.failed !== 0 || c.skipped !== 0 || (c.todo ?? 0) !== 0 || (c.cancelled ?? 0) !== 0) why.push(`số ca phải toàn đạt, không bỏ qua (đạt ${c.passed ?? '?'}, hỏng ${c.failed ?? '?'}, bỏ qua ${c.skipped ?? '?'})`);
  const refs = m.relations?.failure_refs ?? [];
  if (!refs.length || !refs.every((r) => FL_REF.test(r))) why.push('thiếu relations.failure_refs dạng L-xxx (chạy bằng --fl L-xxx)');
  const xml = (m.artifacts ?? []).filter((a) => a.path.endsWith('.xml'));
  if (!xml.length) why.push('không có artifact JUnit (.xml) — chạy bằng --report-file');
  for (const a of xml) {
    const t = artifactText(a.path);
    if (t === null) { why.push(`${a.path}: không đọc được`); continue; }
    for (const [re, what] of LEAKS) if (re.test(t)) why.push(`${a.path}: ${what}`);
  }
  return why;
}

async function evidence() {
  try { return await import('../packages/testing/dist/evidence/index.js'); } catch {
    console.error('cong-bo-bien-nhan: chưa dựng @bizcity/testing/evidence — chạy: pnpm --filter @bizcity/testing run build:evidence'); process.exit(2);
  }
}

/** Công bố một lượt từ sổ `src` sang sổ `dest`. Trả 'published' | 'same'. Ném Error với lý do nếu không được. */
export function publishRun(E, src, dest, id) {
  const v = E.verifyRun(src, id);
  if (!v.ok || !v.complete) throw new Error(`${id}: lượt ở sổ cục bộ không kiểm được (${v.problems.map((p) => p.code).join(', ')})`);
  const from = E.runDir(src, id);
  const text = readFileSync(path.join(from, 'manifest.json'), 'utf8');
  const m = JSON.parse(text);
  const why = publishProblems(m, E, (p) => readFileSync(path.join(from, p), 'utf8'));
  if (why.length) throw new Error(`${id}: không công bố — ${why.join('; ')}`);
  const to = E.runDir(dest, id);
  if (existsSync(path.join(to, 'manifest.json'))) {
    if (E.sha256Of(readFileSync(path.join(to, 'manifest.json'), 'utf8')) === E.sha256Of(text)) return 'same';
    throw new Error(`${id}: gói công bố đã có lượt cùng mã, khác nội dung`);
  }
  const stage = path.join(dest, 'runs', `.cong-bo-${process.pid}`);
  rmSync(stage, { recursive: true, force: true });
  try {
    for (const a of m.artifacts.filter((x) => x.path.endsWith('.xml'))) { mkdirSync(path.dirname(path.join(stage, a.path)), { recursive: true }); copyFileSync(path.join(from, a.path), path.join(stage, a.path)); }
    E.writeOnce(path.join(stage, 'manifest.json'), text);
    mkdirSync(path.dirname(to), { recursive: true });
    rmSync(to, { recursive: true, force: true });
    copyDir(stage, to);
  } finally { rmSync(stage, { recursive: true, force: true }); }
  E.rebuildHistory(dest); // chỉ mục dựng lại từ manifest, sắp theo run_id ⇒ hai PR song song không lệch nhau
  return 'published';
}
function copyDir(a, b) { mkdirSync(b, { recursive: true }); for (const n of readdirSync(a, { withFileTypes: true })) n.isDirectory() ? copyDir(path.join(a, n.name), path.join(b, n.name)) : copyFileSync(path.join(a, n.name), path.join(b, n.name)); }

/** Kiểm gói đã commit: mỗi lượt verify được, đủ điều kiện công bố, trên đĩa CHỈ có manifest + JUnit. Trả danh sách lỗi. */
export function checkPublished(E, dest) {
  const errs = [];
  if (!existsSync(path.join(dest, 'runs'))) return errs;
  for (const n of readdirSync(path.join(dest, 'runs'))) {
    if (!E.RUN_ID_RE.test(n)) { errs.push(`runs/${n}: không phải run_id`); continue; }
    const v = E.verifyRun(dest, n);
    for (const p of v.problems) if (p.level === 'error' || (p.level === 'warn' && p.code === 'NOT_INDEXED')) errs.push(`${n}: ${p.code} ${p.message}`);
    const dir = E.runDir(dest, n);
    let m; try { m = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8')); } catch { continue; }
    for (const w of publishProblems(m, E, (p) => (existsSync(path.join(dir, p)) ? readFileSync(path.join(dir, p), 'utf8') : null))) errs.push(`${n}: ${w}`);
    const allowed = new Set(['manifest.json', ...(m.artifacts ?? []).filter((a) => a.path.endsWith('.xml')).map((a) => a.path)]);
    const walk = (d, rel = '') => readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? walk(path.join(d, x.name), `${rel}${x.name}/`) : [`${rel}${x.name}`]));
    for (const f of walk(dir)) if (!allowed.has(f)) errs.push(`${n}: tệp không được công bố: ${f}`);
  }
  return errs;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const val = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
  const dest = path.resolve(here, val('--den', PUBLISHED_DIR));
  const E = await evidence();
  if (argv.includes('--check')) {
    const errs = checkPublished(E, dest);
    for (const e of errs) console.log(`  ✗ ${e}`);
    const n = existsSync(path.join(dest, 'runs')) ? readdirSync(path.join(dest, 'runs')).length : 0;
    console.log(`cong-bo-bien-nhan --check: ${n} lượt · ${errs.length} lỗi — ${errs.length ? 'KHÔNG ĐẠT' : 'ĐẠT'}`);
    process.exit(errs.length ? 1 : 0);
  }
  const src = val('--tu', null);
  const ids = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--tu' && argv[i - 1] !== '--den');
  if (!src || !ids.length) { console.error('Cách dùng: node tools/cong-bo-bien-nhan.mjs --tu <sổ cục bộ> <run_id> [<run_id> …] | --check'); process.exit(2); }
  let bad = 0;
  for (const id of ids) {
    try { console.log(`${id}: ${publishRun(E, path.resolve(src), dest, id) === 'same' ? 'đã có, cùng băm — không làm gì' : 'đã công bố'}`); } catch (e) { bad++; console.error(e.message); }
  }
  process.exit(bad ? 1 : 0);
}
