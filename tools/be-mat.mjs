#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-05 03:16 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 10 (Trust T01 · TE0-6, chủ duyệt "theo đề xuất" 2026-12-05) — BỀ MẶT CÔNG KHAI của lõi = những gì app THẬT SỰ import.
/**
 * Hạt giống: import của app vào lõi (bộ quét chung tools/lib/import-scan.mjs): examples/* (khuôn TPL-5: core(...) / P(...)) + open-cake / open-ketoan khi có
 * OPENSILK_CAKE_DIR / OPENSILK_KETOAN_DIR. Mỗi (gói, đường, tên) có CHỮ KÝ đọc bằng trình biên dịch TypeScript từ .d.ts trong dist (cái app nhìn thấy):
 * hàm / hằng = kiểu đầy đủ; interface / class = danh sách thành phần + chữ ký gọi / dựng. Đường dẫn máy trong tên kiểu chuẩn hoá về `packages/...`.
 *
 *   node tools/be-mat.mjs --ghi     ghi docs/trust/be-mat-cong-khai.json (lane T duyệt danh sách; đổi có chủ ý = ghi lại + changelog lý do)
 *   node tools/be-mat.mjs --ghi --chi-goi web-shell   chỉ ghi lại mục của MỘT gói, giữ nguyên mục các gói khác ([2026-12-22 03:50 PM Võ Hoàng] VFER-024 (ADR-0025 D5b))
 *   node tools/be-mat.mjs --check   MẤT (tên không còn) · ĐỔI (chữ ký khác) · CHƯA KHAI (app dùng mà chưa có trong bề mặt) ⇒ thoát 1
 * Cần `pnpm -r build` trước (đọc dist/*.d.ts).
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanImports } from './lib/import-scan.mjs';

const CORE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(CORE, 'docs/trust/be-mat-cong-khai.json');
const ts = createRequire(path.join(CORE, 'packages/platform/package.json'))('typescript');

/** Nguồn import: [{ app, root, dirs }]. */
export function sources(env = process.env) {
  const out = [{ app: 'examples', root: CORE, dirs: ['examples'] }];
  if (env.OPENSILK_CAKE_DIR) out.push({ app: 'open-cake', root: path.resolve(env.OPENSILK_CAKE_DIR), dirs: ['apps', 'packages', 'modules'] });
  if (env.OPENSILK_KETOAN_DIR) out.push({ app: 'open-ketoan', root: path.resolve(env.OPENSILK_KETOAN_DIR), dirs: ['apps', 'packages', 'modules'] });
  return out;
}
/** Mục dùng: Map(key = `${pkg}/${sub}#${name}`) ⇒ { pkg, sub, name, usedBy:Set }. */
export function usage(srcs) {
  const m = new Map();
  for (const s of srcs) for (const x of scanImports(s.root, s.dirs)) {
    if (x.from.endsWith('core.mjs')) continue;
    for (const name of x.names) {
      const key = `${x.pkg}/${x.sub}#${name}`;
      if (!m.has(key)) m.set(key, { pkg: x.pkg, sub: x.sub, name, usedBy: new Set() });
      m.get(key).usedBy.add(s.app);
    }
  }
  return m;
}

const dts = (pkg, sub) => [path.join(CORE, 'packages', pkg, 'dist', `${sub}.d.ts`), path.join(CORE, 'packages', pkg, 'dist', sub, 'index.d.ts')].find(existsSync) ?? null;
const norm = (s) => s.replace(/import\("([^"]+)"\)/g, (_m, p) => { const r = p.replace(/\\/g, '/'); const i = r.indexOf('/packages/'); return `import("${i >= 0 ? r.slice(i + 1) : r.replace(/^.*\/node_modules\//, '')}")`; }).replace(/\s+/g, ' ').trim();

// [2026-12-13 11:02 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.1 L-209 — bỏ số định danh nội bộ của trình biên dịch trong tên thành viên symbol (__@asyncDispose@5217): số đổi theo tập tệp được biên dịch ⇒ báo ĐỔI giả
/** Chữ ký không phụ thuộc bộ đếm symbol của trình biên dịch. */
export const stable = (s) => s.replace(/__@(\w+)@\d+/g, '__@$1');

/** Chữ ký của các mục `[{ pkg, sub, name }]` ⇒ Map(key ⇒ chữ ký | null nếu không còn). */
export function signatures(entries0) {
  // [2026-12-05 05:58 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 10 — thứ tự kiểm của trình biên dịch quyết định thứ tự thành viên union ⇒ chữ ký đổi giữa hai lần chạy; cố định bằng cách khử trùng + sắp theo khoá, tệp sắp theo tên.
  const entries = [...new Map(entries0.map((e) => [`${e.pkg}/${e.sub}#${e.name}`, e])).values()].sort((x, y) => `${x.pkg}/${x.sub}#${x.name}`.localeCompare(`${y.pkg}/${y.sub}#${y.name}`));
  const files = [...new Set(entries.map((e) => dts(e.pkg, e.sub)).filter(Boolean))].sort();
  const program = ts.createProgram(files, { noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext });
  const ck = program.getTypeChecker();
  const F = ts.TypeFormatFlags.NoTruncation;
  const str = (t) => norm(ck.typeToString(t, undefined, F));
  const members = (t) => ck.getPropertiesOfType(t).map((p) => `${p.name}${p.flags & ts.SymbolFlags.Optional ? '?' : ''}: ${str(ck.getTypeOfSymbol(p))}`).sort();
  const out = new Map();
  for (const e of entries) {
    const key = `${e.pkg}/${e.sub}#${e.name}`;
    const file = dts(e.pkg, e.sub);
    const sf = file && program.getSourceFile(file);
    const mod = sf && ck.getSymbolAtLocation(sf);
    let sym = mod && ck.getExportsOfModule(mod).find((x) => x.name === e.name);
    if (sym && sym.flags & ts.SymbolFlags.Alias) sym = ck.getAliasedSymbol(sym);
    if (!sym) { out.set(key, null); continue; }
    const parts = [];
    if (sym.flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.TypeAlias | ts.SymbolFlags.Class | ts.SymbolFlags.Enum)) {
      const t = ck.getDeclaredTypeOfSymbol(sym);
      // [2026-12-05 07:10 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 11 — alias kiểu union / có tên: in THÀNH PHẦN thật, không chỉ tên alias (HookDef đổi từ interface sang union mà chữ ký cũ chỉ ghi "type = HookDef").
      const expand = (x) => (x.isUnion() ? x.types.map((y) => (y.flags & ts.TypeFlags.Object ? `{ ${members(y).join('; ')} }` : str(y))).sort().join(' | ') : norm(ck.typeToString(x, undefined, F | ts.TypeFormatFlags.InTypeAlias)));
      parts.push(sym.flags & ts.SymbolFlags.TypeAlias ? `type = ${expand(t)}` : `{ ${members(t).join('; ')} }`);
    }
    if (sym.flags & (ts.SymbolFlags.Function | ts.SymbolFlags.Variable | ts.SymbolFlags.Class | ts.SymbolFlags.Enum)) {
      const t = ck.getTypeOfSymbol(sym);
      const sigs = [...t.getCallSignatures(), ...t.getConstructSignatures()].map((s) => norm(ck.signatureToString(s, undefined, F)));
      parts.push(sigs.length ? sigs.join(' | ') : str(t));
    }
    out.set(key, stable(parts.join(' & ') || str(ck.getTypeOfSymbol(sym))));
  }
  return out;
}
export const fp = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);

/** So bề mặt đã ghi với hiện tại: { lost[], changed[], undeclared[] }. */
export function compare(snapshot, now, used) {
  const lost = [], changed = [];
  for (const e of snapshot.entries) {
    const s = now.get(e.key);
    if (s == null) lost.push(e.key); else if (fp(s) !== e.fp) changed.push({ key: e.key, was: e.sig, now: s });
  }
  const known = new Set(snapshot.entries.map((e) => e.key));
  // [2026-12-05 03:24 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 10 — app import tên lõi KHÔNG CÒN và chưa từng vào bề mặt ⇒ việc tương thích của app (T04), báo riêng, không làm T01 trượt;
  //   tên ĐÃ vào bề mặt mà mất ⇒ MẤT (lõi phá bề mặt) ⇒ T01 trượt.
  const undeclared = [...used.keys()].filter((k) => !known.has(k) && now.get(k) != null);
  const appMissing = [...used.keys()].filter((k) => !known.has(k) && now.get(k) == null);
  return { lost, changed, undeclared, appMissing };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  if (!existsSync(path.join(CORE, 'packages/platform/dist/core/actions.d.ts'))) { console.log('Chưa build lõi (dist/*.d.ts) — chạy pnpm -r build. KẾT LUẬN: KHÔNG ĐẠT'); process.exit(1); }
  const srcs = sources();
  const used = usage(srcs);
  const refs = Object.fromEntries(srcs.filter((s) => s.app !== 'examples').map((s) => [s.app, spawnSync('git', ['-C', s.root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim().slice(0, 10)]));
  if (process.argv.includes('--ghi')) {
    const sig = signatures([...used.values()]);
    const entries = [...used.entries()].map(([key, u]) => ({ key, usedBy: [...u.usedBy].sort(), sig: sig.get(key), fp: sig.get(key) == null ? null : fp(sig.get(key)) })).sort((a, b) => a.key.localeCompare(b.key));
    const gone = entries.filter((e) => e.sig == null);
    // [2026-12-05 07:12 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 11 — giữ changelog cũ; ghi lại bề mặt đã có ⇒ BẮT BUỘC --ly-do "<lý do>" (đổi chữ ký có chủ ý phải có người duyệt, ghi vết); các khoá đổi / mất / thêm được ghi cùng.
    const old = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { changelog: [], entries: [] };
    // [2026-12-22 03:50 PM Võ Hoàng] VFER-024 (ADR-0025 D5b) — --chi-goi <gói>: chỉ thay mục của gói đó; mục gói khác giữ nguyên chữ ký đã duyệt (không ghi lại cả bề mặt vì một gói) (đóng góp)
    const gi = process.argv.indexOf('--chi-goi');
    const chiGoi = gi > 0 ? process.argv[gi + 1] : null;
    const cuaGoi = (e) => !chiGoi || e.key.startsWith(`${chiGoi}/`);
    const next = [...old.entries.filter((e) => !cuaGoi(e)), ...entries.filter((e) => e.sig != null && cuaGoi(e))].sort((x, y) => x.key.localeCompare(y.key));
    const oldFp = new Map(old.entries.map((e) => [e.key, e.fp]));
    const diff = { them: next.filter((e) => !oldFp.has(e.key)).map((e) => e.key), doi: next.filter((e) => oldFp.has(e.key) && oldFp.get(e.key) !== e.fp).map((e) => e.key), mat: old.entries.filter((e) => !next.some((n) => n.key === e.key)).map((e) => e.key) };
    const li = process.argv.indexOf('--ly-do');
    const lyDo = li > 0 ? process.argv[li + 1] : '';
    if (old.entries.length && (diff.doi.length || diff.mat.length) && !lyDo) { console.log(`Bề mặt đã có ${old.entries.length} mục; ghi lại làm ĐỔI ${diff.doi.length} · MẤT ${diff.mat.length} ⇒ cần --ly-do "<lý do duyệt>". KẾT LUẬN: KHÔNG ĐẠT`); process.exit(1); }
    const changelog = [...(old.changelog ?? [])];
    if (old.entries.length && (diff.them.length || diff.doi.length || diff.mat.length)) changelog.push({ date: new Date().toISOString().slice(0, 10), reason: lyDo || 'thêm tên mới (app mới import)', them: diff.them.length, doi: diff.doi.length, doiVD: diff.doi.slice(0, 12), mat: diff.mat, ...(chiGoi ? { goi: chiGoi, nguon: refs } : {}) });
    writeFileSync(OUT, JSON.stringify({ _note: 'Bề mặt công khai của lõi (TE0-6) — hạt giống từ import THẬT của app (tools/be-mat.mjs --ghi). Lane T duyệt; đổi chữ ký có chủ ý = ghi lại với --ly-do (ghi vào changelog). Mục sig null = app import tên không còn ở lõi.', apps: chiGoi ? old.apps : Object.keys(refs).length ? refs : undefined, // --chi-goi: mục gói khác vẫn đo ở nguồn cũ ⇒ giữ `apps` cũ, nguồn mới ghi trong changelog
       changelog, entries: next }, null, 2) + '\n');
    console.log(`đã ghi ${entries.length - gone.length} mục vào docs/trust/be-mat-cong-khai.json${gone.length ? ` (bỏ ${gone.length} mục app import mà lõi không còn: ${gone.map((e) => e.key).join(', ')})` : ''}`);
    process.exit(0);
  }
  if (!existsSync(OUT)) { console.log('Chưa có docs/trust/be-mat-cong-khai.json — chạy --ghi. KẾT LUẬN: KHÔNG ĐẠT'); process.exit(1); }
  const snap = JSON.parse(readFileSync(OUT, 'utf8'));
  const now = signatures([...snap.entries.map((e) => { const [ps, name] = e.key.split('#'); const i = ps.indexOf('/'); return { pkg: ps.slice(0, i), sub: ps.slice(i + 1), name }; }), ...used.values()]);
  const r = compare(snap, now, used);
  for (const k of r.lost) console.log(`  ✗ MẤT ${k}`);
  for (const c of r.changed) console.log(`  ✗ ĐỔI ${c.key}\n      trước: ${c.was.slice(0, 200)}\n      nay:   ${c.now.slice(0, 200)}`);
  for (const k of r.undeclared) console.log(`  ✗ CHƯA KHAI ${k} — app dùng (${[...used.get(k).usedBy].join(', ')}) mà chưa có trong bề mặt`);
  for (const k of r.appMissing) console.log(`  ~ APP DÙNG TÊN LÕI KHÔNG CÒN ${k} ← ${[...used.get(k).usedBy].join(', ')} (việc tương thích của app — xem T04)`);
  const bad = r.lost.length + r.changed.length + r.undeclared.length;
  console.log(`be-mat: ${snap.entries.length} mục · nguồn ${srcs.map((s) => s.app).join(', ')} · mất ${r.lost.length} · đổi ${r.changed.length} · chưa khai ${r.undeclared.length} · app dùng tên không còn ${r.appMissing.length} — ${bad ? 'KHÔNG ĐẠT' : 'ĐẠT'}`);
  process.exitCode = process.argv.includes('--check') && bad ? 1 : 0;
}
