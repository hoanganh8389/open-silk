#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 06:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-10 (docs/uar/30 §1, UAR-03a) — BỀ MẶT API mà app thật đang dùng: chụp + so ⇒ nhận ra thay đổi phá vỡ trước khi phát hành.
//   Đo: đường con `@bizcity/<gói>[/<đường>]` mà consumer import thật (tĩnh + import() động; quét git của repo app ở một ref, KHÔNG sửa repo app).
//   Chụp: với mỗi đường con, mọi export trong `.d.ts` đã build (đọc `exports` của package.json) ⇒ loại + chữ ký; kiểu có thành viên (interface, lớp, đối tượng)
//   ghi TỪNG thành viên (tên, tuỳ chọn hay không, băm kiểu) để phân biệt thêm-tuỳ-chọn (không phá) với bỏ / đổi / thêm-bắt-buộc (phá).
//   Băm (sha256, 16 ký tự) thay vì chép chữ ký: kiểu zod nở rất dài; tệp chụp phải đọc được trong diff PR.
// Dùng:
//   node tools/api-surface.mjs --consumer open-ketoan=../open-ketoan@origin/dev --consumer open-cake=../open-cake@origin/main --write
//        ⇒ đo lại danh sách đường con + chụp, ghi docs/scoreboard/api-surface.json (chủ ý đổi API công khai: chạy lại rồi rà diff trong PR)
//   node tools/api-surface.mjs --check [--json]
//        ⇒ chụp lại từ dist hiện tại theo danh sách đã ghi, so với tệp chụp: phá vỡ ⇒ thoát 1; chỉ thêm ⇒ thoát 0, liệt kê. Cổng phát hành (UAR-AT-10).
//   Tuỳ chọn: --root <thư mục lõi> (mặc định repo này) · --file <tệp chụp> · --extra <đường con,…> (thêm vào danh sách khi --write).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (k) => args.includes(`--${k}`);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const opts = (k) => args.flatMap((a, i) => (a === `--${k}` ? [args[i + 1]] : []));

/** Đường con Runner + SDK luôn thuộc bề mặt (app sắp lên Runner chưa import trong mã — UAR-05B). */
export const ALWAYS = ['@bizcity/server', '@bizcity/module-sdk', '@bizcity/testing'];
const IMPORT_RE = /['"](@bizcity\/(?:platform|server|contracts|module-sdk|testing|catalog|web-shell)(?:\/[A-Za-z0-9/._-]+)?)['"]/g;
// [2026-12-10 08:16 PM Johnny Chu - Chu Hoàng Anh] L-204 — chỉ đếm chỗ DÙNG làm import (from / import() / import '…' / require() / vi.mock() / declare module),
//   không đếm chuỗi tên gói khác (khoá object `'@bizcity/platform': url` trong script đóng gói của app) — đếm nhầm ⇒ bản chụp ghi "app import đường con
//   lõi không có: @bizcity/platform" ⇒ AT-10 đỏ từ bản chụp beta.16. git grep (IMPORT_RE) chỉ lọc thô.
const USE_RE = new RegExp(String.raw`(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*|\bmock\s*\(\s*|\bmodule\s+)` + IMPORT_RE.source, 'g');

/** Đường con mà một repo app import ở `ref` (git grep — không checkout, không sửa repo app). Dòng chú thích bị bỏ (tệp chuyển tiếp hay nhắc đường cũ trong chú thích). */
export function consumerPaths(dir, ref) {
  let out = '';
  try {
    out = execFileSync('git', ['-C', dir, 'grep', '-hE', IMPORT_RE.source.replace(/\(\?:/g, '('), ref, '--', '*.ts', '*.tsx', '*.mts', '*.mjs', '*.js', ':!**/node_modules/**', ':!**/dist/**'],
      { encoding: 'utf8', maxBuffer: 64 << 20 });
  } catch (e) { if (e.status !== 1) throw e; } // 1 = không thấy
  const code = out.split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n');
  return [...new Set([...code.matchAll(USE_RE)].map((m) => m[1]))].sort();
}

/** Tệp .d.ts của một đường con theo `exports` của gói trong `root/packages/<tên>`. null ⇒ đường con không còn. */
export function dtsOf(root, spec) {
  const m = /^@bizcity\/([^/]+)(?:\/(.+))?$/.exec(spec);
  if (!m) return null;
  const dir = path.join(root, 'packages', m[1]);
  if (!existsSync(path.join(dir, 'package.json'))) return null;
  const exp = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')).exports ?? {};
  const want = m[2] ? `./${m[2]}` : '.';
  const pick = (e, star) => { const t = typeof e === 'string' ? e : e?.types; return t ? path.join(dir, star === undefined ? t : t.replace('*', star)) : null; };
  let file = exp[want] !== undefined ? pick(exp[want]) : null;
  if (!file) for (const [k, v] of Object.entries(exp)) if (k.endsWith('/*') && want.startsWith(k.slice(0, -1))) { file = pick(v, want.slice(k.length - 1)); break; }
  if (file && !file.endsWith('.d.ts')) file = file.replace(/\.(m?js|ts)$/, '.d.ts');
  if (!file || !existsSync(file)) return null;
  // dist cũ còn sót (nguồn đã xoá, dist chưa dọn) ⇒ coi như KHÔNG có: gói có src thì tệp nguồn tương ứng phải còn
  const rel = path.relative(path.join(dir, 'dist'), file).replace(/\.d\.ts$/, '');
  if (existsSync(path.join(dir, 'src')) && !rel.startsWith('..') && !['.ts', '.tsx', '.mts'].some((x) => existsSync(path.join(dir, 'src', rel + x)))) return null;
  return file;
}

/** API_SURFACE_RAW=1 ⇒ ghi chữ khai thô thay vì băm (gỡ lỗi). */
const h = (s) => (process.env.API_SURFACE_RAW ? s : createHash('sha256').update(s).digest('hex').slice(0, 16));
/** Chữ của khai báo, bỏ chú thích + gộp khoảng trắng — chỉ phụ thuộc tệp .d.ts, không phụ thuộc chương trình TS (typeToString đổi theo tệp khác được nạp). */
const norm = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').replace(/^(export )?(declare )?/, '').trim();

/** Chụp export của các tệp .d.ts. Chữ ký = băm CHỮ khai báo (tất định); thành viên tách riêng để phân biệt thêm tuỳ chọn (không phá) với bỏ / đổi. */
export function describeFiles(root, specs) {
  const ts = createRequire(path.join(HERE, 'package.json'))('typescript'); // typescript của repo lõi — root có thể là thư mục thử / gói bung từ tarball
  const files = Object.fromEntries(specs.map((s) => [s, dtsOf(root, s)]));
  const program = ts.createProgram(Object.values(files).filter(Boolean), { noEmit: true, skipLibCheck: true, noResolve: false, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, target: ts.ScriptTarget.ES2022 });
  const checker = program.getTypeChecker();
  const T = (n) => (n ? norm(n.getText()) : '');
  const tparams = (d) => (d.typeParameters ? `<${d.typeParameters.map(T).join(',')}>` : '');
  const params = (d) => d.parameters.map((p) => `${p.questionToken || p.initializer ? '?' : '!'}${h(`${p.dotDotDotToken ? '...' : ''}${T(p.type)}`)}`);
  const isPrivate = (m) => m.modifiers?.some((x) => x.kind === ts.SyntaxKind.PrivateKeyword) || (m.name && ts.isPrivateIdentifier(m.name));
  const isStatic = (m) => m.modifiers?.some((x) => x.kind === ts.SyntaxKind.StaticKeyword);
  /** Thành viên của interface / type literal / lớp: tên → `?|!` + băm phần sau tên. */
  const members = (list) => {
    const o = {};
    for (const m of list) {
      if (isPrivate(m)) continue;
      let name; let body; let methodParams = null; let methodSig = '';
      if (ts.isConstructorDeclaration(m)) { name = 'constructor'; body = `(${m.parameters.map((p) => `${p.questionToken ? '?' : ''}${T(p.type)}`).join(',')})`; }
      else if (ts.isIndexSignatureDeclaration(m)) { name = `[${m.parameters.map((p) => T(p.type)).join(',')}]`; body = T(m.type); }
      else if (ts.isCallSignatureDeclaration(m) || ts.isConstructSignatureDeclaration(m)) { name = ts.isCallSignatureDeclaration(m) ? '()' : 'new()'; body = norm(m.getText()); }
      else if (!m.name) continue;
      else {
        name = m.name.getText();
        // [2026-12-10 08:52 PM Johnny Chu - Chu Hoàng Anh] L-183 (DK-080 D11) — phương thức: tách tham số như hàm rời (`<chữ ký>#<tham số>`), để thêm tham số tuỳ chọn là "thêm", không phải "đổi kiểu"
        if (ts.isMethodSignature(m) || ts.isMethodDeclaration(m)) { body = null; methodParams = params(m); methodSig = `${tparams(m)}:${T(m.type)}`; }
        else if (ts.isGetAccessor(m) || ts.isSetAccessor(m)) body = `${ts.isGetAccessor(m) ? 'get' : 'set'}:${T(m.type ?? m.parameters?.[0]?.type)}`;
        else body = `${m.modifiers?.some((x) => x.kind === ts.SyntaxKind.ReadonlyKeyword) ? 'readonly ' : ''}${T(m.type)}`;
      }
      const key = `${isStatic(m) ? 'static ' : ''}${name}`;
      const v = methodParams ? `${m.questionToken ? '?' : '!'}${h(methodSig)}#${methodParams.join(',')}` : `${m.questionToken ? '?' : '!'}${h(body)}`;
      o[key] = o[key] && o[key] !== v ? `!${h(`${o[key]}|${v}`)}` : v; // overload: gộp
    }
    return Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
  };
  const out = {};
  for (const [spec, file] of Object.entries(files)) {
    if (!file) { out[spec] = null; continue; }
    const sf = program.getSourceFile(file);
    const mod = sf && checker.getSymbolAtLocation(sf);
    const ex = {};
    for (const sym0 of mod ? checker.getExportsOfModule(mod) : []) {
      const sym = sym0.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym0) : sym0;
      const decls = (sym.declarations ?? []).filter((d) => !ts.isSourceFile(d));
      const fns = decls.filter(ts.isFunctionDeclaration);
      const cls = decls.find(ts.isClassDeclaration);
      const ifs = decls.filter(ts.isInterfaceDeclaration);
      const ta = decls.find(ts.isTypeAliasDeclaration);
      const en = decls.find(ts.isEnumDeclaration);
      const vd = decls.find(ts.isVariableDeclaration);
      const ns = decls.find(ts.isModuleDeclaration);
      let e;
      if (cls) e = { kind: 'class', sig: h(`${tparams(cls)} ${(cls.heritageClauses ?? []).map(T).join(' ')}`), members: members(cls.members) };
      else if (fns.length === 1) e = { kind: 'function', sig: h(`${tparams(fns[0])}:${T(fns[0].type)}`), params: params(fns[0]) };
      else if (fns.length > 1) e = { kind: 'function', sig: h(fns.map((d) => norm(d.getText())).join(' | ')) };
      else if (ifs.length) e = { kind: 'type', sig: h(ifs.map((d) => `${tparams(d)} ${(d.heritageClauses ?? []).map(T).join(' ')}`).join('|')), members: members(ifs.flatMap((d) => [...d.members])) };
      else if (ta && ts.isTypeLiteralNode(ta.type)) e = { kind: 'type', sig: h(tparams(ta)), members: members(ta.type.members) };
      else if (ta) e = { kind: 'type', sig: h(`${tparams(ta)}=${T(ta.type)}`) };
      else if (en) e = { kind: 'enum', members: Object.fromEntries(en.members.map((m) => [m.name.getText(), `!${h(T(m.initializer))}`]).sort(([a], [b]) => a.localeCompare(b))) };
      else if (vd && vd.type && ts.isTypeLiteralNode(vd.type)) e = { kind: 'const', members: members(vd.type.members) };
      else if (vd && vd.type && ts.isFunctionTypeNode(vd.type)) e = { kind: 'const', sig: h(`${tparams(vd.type)}:${T(vd.type.type)}`), params: params(vd.type) };
      else if (vd) e = { kind: 'const', sig: h(T(vd.type) || norm(vd.getText())) };
      else if (ns) e = { kind: 'namespace', sig: h(norm(ns.getText())) };
      else e = { kind: 'other', sig: h(decls.map((d) => norm(d.getText())).join('|')) };
      ex[sym0.name] = e;
    }
    out[spec] = Object.fromEntries(Object.entries(ex).sort(([a], [b]) => a.localeCompare(b)));
  }
  return out;
}


/**
 * So hai bản chụp (theo đường con). Phá vỡ: đường con mất · export mất · đổi loại · đổi chữ ký · thành viên mất / đổi kiểu / tuỳ chọn → bắt buộc ·
 * thêm thành viên BẮT BUỘC (app dựng đối tượng kiểu đó sẽ hỏng). Không phá: đường con / export / thành viên tuỳ chọn mới · bắt buộc → tuỳ chọn.
 */
/** [2026-12-10 08:52 PM Johnny Chu - Chu Hoàng Anh] L-183 (DK-080 D11) — luật tham số dùng chung cho hàm rời và phương thức: bỏ / đổi kiểu / tuỳ chọn → bắt buộc / thêm bắt buộc = phá vỡ; thêm tuỳ chọn = thêm. */
function diffParams(at, ep, np, breaking, added) {
  ep.forEach((p, i) => {
    if (np[i] === undefined) breaking.push(`${at}: bỏ tham số thứ ${i + 1}`);
    else if (p.slice(1) !== np[i].slice(1)) breaking.push(`${at}: đổi kiểu tham số thứ ${i + 1}`);
    else if (p[0] === '?' && np[i][0] === '!') breaking.push(`${at}: tham số thứ ${i + 1} tuỳ chọn → bắt buộc`);
  });
  np.slice(ep.length).forEach((p, j) => (p[0] === '!' ? breaking : added).push(`${at}: thêm tham số thứ ${ep.length + j + 1}${p[0] === '!' ? ' (bắt buộc)' : ' (tuỳ chọn)'}`));
}
/** Giá trị thành viên phương thức `<?|!><chữ ký>#<tham số,…>` ⇒ { sig, params }; thành viên khác ⇒ null. */
const methodOf = (v) => { const i = v.indexOf('#'); if (i < 0) return null; const p = v.slice(i + 1); return { sig: v.slice(1, i), params: p ? p.split(',') : [] }; };

export function diffSurface(before, after) {
  const breaking = []; const added = [];
  for (const [spec, ex] of Object.entries(before)) {
    const now = after[spec];
    if (ex && !now) { breaking.push(`${spec}: đường con không còn`); continue; }
    if (!ex) continue;
    for (const [name, e] of Object.entries(ex)) {
      const n = now[name];
      const at = `${spec} › ${name}`;
      if (!n) { breaking.push(`${at}: export không còn`); continue; }
      if (n.kind !== e.kind) { breaking.push(`${at}: đổi loại ${e.kind} → ${n.kind}`); continue; }
      if ((e.sig ?? '') !== (n.sig ?? '')) breaking.push(`${at}: đổi chữ ký`);
      if (e.params || n.params) {
        const ep = e.params ?? []; const np = n.params ?? [];
        if (!e.params || !n.params) breaking.push(`${at}: đổi dạng khai báo (tham số)`);
        else diffParams(at, ep, np, breaking, added);
      }
      const em = e.members ?? {}; const nm = n.members ?? {};
      for (const [k, v] of Object.entries(em)) {
        if (!(k in nm)) breaking.push(`${at}.${k}: thành viên không còn`);
        else if (methodOf(v) && methodOf(nm[k])) {
          const o = methodOf(v); const w = methodOf(nm[k]);
          if (o.sig !== w.sig) breaking.push(`${at}.${k}: đổi chữ ký`);
          diffParams(`${at}.${k}`, o.params, w.params, breaking, added);
          if (v[0] === '?' && nm[k][0] === '!') breaking.push(`${at}.${k}: tuỳ chọn → bắt buộc`);
        }
        else if (v.slice(1) !== nm[k].slice(1)) breaking.push(`${at}.${k}: đổi kiểu${!methodOf(v) !== !methodOf(nm[k]) ? ' (bản chụp khác dạng — chụp lại bằng --write)' : ''}`);
        else if (v[0] === '?' && nm[k][0] === '!') breaking.push(`${at}.${k}: tuỳ chọn → bắt buộc`);
      }
      for (const [k, v] of Object.entries(nm)) if (!(k in em)) (v[0] === '!' && e.kind !== 'enum' && e.kind !== 'const' ? breaking : added).push(`${at}.${k}: thành viên mới${v[0] === '!' ? ' (bắt buộc)' : ''}`);
    }
    for (const name of Object.keys(now ?? {})) if (!(name in ex)) added.push(`${spec} › ${name}: export mới`);
  }
  for (const spec of Object.keys(after)) if (!(spec in before)) added.push(`${spec}: đường con mới`);
  return { breaking, added };
}

/** Một export một dòng (diff PR đọc được theo export, tệp gọn). */
export function serialize(snap) {
  const { surface, ...head } = snap;
  const lines = Object.entries(surface).map(([spec, ex]) => `  ${JSON.stringify(spec)}: {\n${Object.entries(ex).map(([n, e]) => `   ${JSON.stringify(n)}: ${JSON.stringify(e)}`).join(',\n')}\n  }`);
  const top = JSON.stringify(head, null, 1);
  return `${top.slice(0, -2)},\n "surface": {\n${lines.join(',\n')}\n }\n}\n`;
}

function main() {
  const root = path.resolve(opt('root', HERE));
  const file = path.resolve(opt('file', path.join(HERE, 'docs/scoreboard/api-surface.json')));
  const coreVersion = JSON.parse(readFileSync(path.join(root, 'packages/platform/package.json'), 'utf8')).version;
  if (flag('write')) {
    const consumers = {};
    for (const c of opts('consumer')) {
      const m = /^([a-z0-9-]+)=(.+?)@([^@]+)$/.exec(c);
      if (!m) { console.error(`--consumer "${c}": dạng <tên>=<thư mục>@<ref>`); process.exit(2); }
      const paths = consumerPaths(path.resolve(m[2]), m[3]);
      const sha = execFileSync('git', ['-C', path.resolve(m[2]), 'rev-parse', '--short', m[3]], { encoding: 'utf8' }).trim();
      consumers[m[1]] = { ref: `${m[3]}@${sha}`, paths };
    }
    if (!Object.keys(consumers).length) { console.error('--write cần ít nhất một --consumer'); process.exit(2); }
    const extra = (opt('extra', '') || '').split(',').filter(Boolean);
    const specs = [...new Set([...ALWAYS, ...extra, ...Object.values(consumers).flatMap((c) => c.paths)])].sort();
    const surface = describeFiles(root, specs);
    const missing = Object.entries(surface).filter(([, v]) => v === null).map(([k]) => k);
    const snap = { schema: 'bizcity_api_surface@1', $comment: 'UAR-AT-10 — sinh bằng tools/api-surface.mjs --write; KHÔNG sửa tay. Phá vỡ ⇒ --check thoát 1.', coreVersion,
      consumers, missing, surface: Object.fromEntries(Object.entries(surface).filter(([, v]) => v !== null)) };
    writeFileSync(file, serialize(snap));
    const n = Object.values(snap.surface).reduce((a, x) => a + Object.keys(x).length, 0);
    console.log(`api-surface: ${Object.keys(snap.surface).length} đường con · ${n} export · ${missing.length} đường con app import mà lõi không có${missing.length ? `: ${missing.join(', ')}` : ''} — đã ghi ${path.relative(HERE, file)}`);
    return;
  }
  if (!existsSync(file)) { console.error(`không có ${file} — chạy --write trước`); process.exit(2); }
  const snap = JSON.parse(readFileSync(file, 'utf8'));
  const now = describeFiles(root, Object.keys(snap.surface));
  const d = diffSurface(snap.surface, now);
  if (flag('json')) console.log(JSON.stringify({ coreVersion, snapshotOf: snap.coreVersion, ...d }, null, 1));
  else {
    for (const b of d.breaking) console.log(`API-1.pha-vo ✗ ${b}`);
    for (const a of d.added) console.log(`API-2.them   + ${a}`);
    console.log(`api-surface: ${Object.keys(snap.surface).length} đường con (chụp ở ${snap.coreVersion}, đang ${coreVersion}) · phá vỡ ${d.breaking.length} · thêm ${d.added.length} — ${d.breaking.length ? 'KHÔNG ĐẠT (chủ ý? đổi lõi theo semver + chạy --write, rà diff trong PR)' : 'ĐẠT'}`);
  }
  if (flag('check') && d.breaking.length) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
