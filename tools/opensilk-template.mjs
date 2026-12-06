#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-04 06:40 PM Johnny Chu - Chu Hoàng Anh] TPL-0.1 — template drop-in (bizcity_template@1 0.1.0-draft, đặc tả DX/AX §5.2 / P1-A; chủ chốt 2026-12-04):
//   công cụ TẠM của lane I — @bizcity/cli (lane R, S005-ML-3) gom sau. Tìm / kiểm khuôn chỉ ĐỌC tệp (manifest, nội dung, băm): không import, không chạy
//   một dòng mã nào của khuôn (R-TPL-1). Tạo app = chép đúng `files` vào thư mục MỚI, thay {{tham số}} ở `render`, ghi bizcity.template.lock.json.
/**
 *   node tools/opensilk-template.mjs list [--json]                     # sổ khuôn cục bộ: templates/, examples/ (+ OPENSILK_TEMPLATES=<dir>[;<dir>])
 *   node tools/opensilk-template.mjs check <thư mục khuôn> [--json]    # TPL-1…5 cho một khuôn (tác giả chạy trước khi gửi)
 *   node tools/opensilk-template.mjs digest <thư mục khuôn> [--write]  # tính digest; --write ghi vào manifest
 *   node tools/opensilk-template.mjs create <tên> --template <id|thư mục> [--to <thư mục>] [--param k=v]… [--by "<người>"] [--dry-run] [--json]
 * Mã thoát: 0 đạt · 1 khuôn / tham số / đích bị từ chối (in mã TPL-*, lý do, cách sửa) · 2 dùng sai lệnh.
 */
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MANIFEST = 'bizcity.template.json';
export const LOCK = 'bizcity.template.lock.json';
const REQUIRED = ['contract', 'id', 'name', 'kind', 'version', 'description', 'owner', 'license', 'provenance', 'compat', 'files', 'acceptance', 'digest'];
const KNOWN = new Set([...REQUIRED, 'requires', 'params', 'render', 'spec', 'seed', 'deploy']);
const FORBIDDEN = ['scripts', 'hooks', 'postinstall', 'preinstall', 'install', 'postcreate', 'precreate', 'run', 'exec']; // R-TPL-6
const TEXT = /\.(mjs|cjs|js|ts|tsx|json|html|css|md|sql|txt|yml|yaml|example)$/i;
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

/** Lỗi có mã TPL-*, lý do, cách sửa — để CLI in và test so. */
export class TemplateError extends Error {
  constructor(code, message, remedy, where) { super(message); this.code = code; this.remedy = remedy; this.where = where; }
}
const fail = (code, message, remedy, where) => { throw new TemplateError(code, message, remedy, where); };

const coreVersion = () => JSON.parse(readFileSync(path.join(ROOT, 'packages', 'platform', 'package.json'), 'utf8')).version;
const sdk = () => import(pathToFileURL(path.join(ROOT, 'packages', 'module-sdk', 'dist', 'index.js')).href);

/** TPL-1 + R-TPL-6: đọc và kiểm khuôn manifest — chỉ JSON, không chạy gì. */
export function readManifest(dir) {
  const f = path.join(dir, MANIFEST);
  if (!existsSync(f)) fail('TPL-1', `không có ${MANIFEST} trong ${dir}`, `tạo ${MANIFEST} theo bizcity_template@1 §2`);
  let m; try { m = JSON.parse(readFileSync(f, 'utf8')); } catch (e) { fail('TPL-1', `${MANIFEST} không phải JSON: ${e.message}`, 'sửa cú pháp JSON'); }
  const bad = (field, why) => fail('TPL-1', `${MANIFEST}: ${field} ${why}`, `sửa trường ${field} theo bizcity_template@1 §2`, field);
  if (!m || typeof m !== 'object' || Array.isArray(m)) bad('(gốc)', 'phải là object');
  for (const k of FORBIDDEN) if (k in m) fail('TPL-1', `${MANIFEST}: trường "${k}" không được phép — tạo app từ khuôn không chạy lệnh nào (R-TPL-6)`, `bỏ trường "${k}"; việc cần làm sau khi tạo ghi vào README của khuôn`, k);
  for (const k of REQUIRED) if (m[k] === undefined || m[k] === null || m[k] === '') bad(k, 'thiếu');
  for (const k of Object.keys(m)) if (!KNOWN.has(k)) bad(k, 'không có trong chuẩn (trường lạ)');
  if (m.contract !== 'bizcity_template@1') bad('contract', `phải là "bizcity_template@1" (đang là ${JSON.stringify(m.contract)})`);
  if (!/^[a-z][a-z0-9-]{1,62}$/.test(m.id)) bad('id', 'phải là kebab-case: chữ thường, số, gạch ngang');
  if (m.kind !== 'app') bad('kind', 'bản 0.1.0 chỉ có "app" (Q-TPL-3)');
  if (!SEMVER.test(m.version)) bad('version', 'phải là semver (vd 0.1.0)');
  if (typeof m.provenance !== 'object' || typeof m.provenance.source !== 'string' || !m.provenance.source) bad('provenance', 'cần { source, path }');
  if (typeof m.compat !== 'object' || typeof m.compat.core !== 'string' || typeof m.compat.tested !== 'string') bad('compat', 'cần { core: <khoảng semver>, tested: <bản lõi> }');
  for (const k of ['files', 'acceptance']) if (!Array.isArray(m[k]) || m[k].length === 0 || !m[k].every((x) => typeof x === 'string' && x)) bad(k, 'phải là danh sách đường dẫn, không rỗng');
  for (const k of ['render', 'spec']) if (m[k] !== undefined && !(Array.isArray(m[k]) ? m[k] : [m[k]]).every((x) => typeof x === 'string' && x)) bad(k, 'phải là đường dẫn / danh sách đường dẫn');
  if (m.params !== undefined && (!Array.isArray(m.params) || !m.params.every((p) => p && /^[a-zA-Z][a-zA-Z0-9]*$/.test(p.name ?? '')))) bad('params', 'mỗi tham số cần name (chữ + số)');
  if (!/^sha256:[0-9a-f]{64}$/.test(m.digest)) bad('digest', 'phải là sha256:<64 hex> — chạy `templates digest <thư mục> --write`');
  return m;
}

/** TPL-2: một đường dẫn khai trong manifest — tương đối, không "..", không tuyệt đối. */
function safeRel(rel, field) {
  const norm = rel.replace(/\\/g, '/');
  if (path.isAbsolute(rel) || /^[a-zA-Z]:/.test(norm) || norm.startsWith('/')) fail('TPL-2', `${field}: "${rel}" là đường dẫn tuyệt đối`, 'chỉ dùng đường dẫn tương đối với thư mục khuôn', rel);
  if (norm.split('/').includes('..')) fail('TPL-2', `${field}: "${rel}" có ".." (thoát khỏi thư mục khuôn)`, 'bỏ ".."; chỉ khai tệp nằm trong thư mục khuôn', rel);
  return norm.replace(/\/+$/, '');
}

/** TPL-2: liệt kê mọi tệp thuộc `files` (thư mục lấy đệ quy), sắp xếp; liên kết tượng trưng trỏ ra ngoài khuôn ⇒ từ chối. */
export function listFiles(dir, m) {
  const root = realpathSync(dir); const out = new Set();
  const inside = (p) => { const r = realpathSync(p); return r === root || r.startsWith(root + path.sep); };
  const visit = (abs, rel) => {
    const st = lstatSync(abs);
    if (st.isSymbolicLink() && !inside(abs)) fail('TPL-2', `"${rel}" là liên kết tượng trưng trỏ ra ngoài thư mục khuôn`, 'thay liên kết bằng tệp thật nằm trong khuôn', rel);
    const real = statSync(abs);
    if (real.isDirectory()) { for (const e of readdirSync(abs).sort()) if (e !== 'node_modules' && e !== '.git') visit(path.join(abs, e), `${rel}/${e}`); return; }
    if (real.isFile()) out.add(rel);
  };
  for (const entry of m.files) {
    const rel = safeRel(entry, 'files');
    const abs = path.join(dir, rel);
    if (!existsSync(abs)) fail('TPL-2', `files: "${entry}" không có trong khuôn`, 'sửa danh sách files hoặc thêm tệp', entry);
    visit(abs, rel);
  }
  out.delete(MANIFEST); out.delete(LOCK);
  for (const k of ['render', 'spec', 'acceptance']) for (const x of [].concat(m[k] ?? [])) safeRel(x, k);
  return [...out].sort();
}

/** Digest theo §4: sha256 của (đường dẫn \0 nội dung-LF \0) mọi tệp, theo thứ tự đường dẫn. */
export function computeDigest(dir, files) {
  const h = createHash('sha256');
  for (const rel of files) {
    const buf = readFileSync(path.join(dir, rel));
    const body = TEXT.test(rel) ? Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n')) : buf;
    h.update(rel); h.update('\0'); h.update(body); h.update('\0');
  }
  return `sha256:${h.digest('hex')}`;
}

/** TPL-5: mã nguồn không thoát khỏi thư mục khuôn bằng đường dẫn tương đối (`../../packages/…`, `path.resolve(here, '..', '..')`). */
export function sourceEscapes(dir, files) {
  const hits = [];
  for (const rel of files) {
    if (!/\.(mjs|cjs|js|ts|tsx|html|css)$/.test(rel)) continue;
    const depth = rel.split('/').length - 1;
    readFileSync(path.join(dir, rel), 'utf8').split(/\r?\n/).forEach((line, i) => {
      const code = line.replace(/\/\/.*$/, '');
      const ups = Math.max(0, ...[...code.matchAll(/((?:\.\.\/)+)/g)].map((x) => x[1].length / 3));
      const dots = (code.match(/['"]\.\.['"]/g) ?? []).length;
      if (ups > depth || dots > depth) hits.push({ file: rel, line: i + 1, text: line.trim().slice(0, 160) });
    });
  }
  return hits;
}

/** Kiểm đủ TPL-1…5 cho một khuôn. Trả { manifest, files, digest, compatible, core }; lỗi ⇒ ném TemplateError. */
export async function checkTemplate(dir) {
  const m = readManifest(dir);
  const files = listFiles(dir, m);
  for (const a of m.acceptance) if (!files.some((f) => f.startsWith(a.replace(/\*.*$/, '').replace(/\/$/, '')))) fail('TPL-1', `acceptance: "${a}" không nằm trong files`, 'test nghiệm thu phải được chép cùng app (thêm vào files)', a);
  const { satisfies, validRange } = await sdk();
  if (!validRange(m.compat.core)) fail('TPL-1', `compat.core "${m.compat.core}" không phải khoảng semver đọc được`, 'vd ">=0.8.0-beta.0 <0.9.0" (lõi đang là bản beta: "^0.8.0" không nhận 0.8.0-beta.N — L-188)', 'compat.core');
  const core = coreVersion();
  const compatible = satisfies(core, m.compat.core);
  const esc = sourceEscapes(dir, files);
  if (esc.length) fail('TPL-5', `mã của khuôn trỏ ra ngoài thư mục khuôn (${esc.length} chỗ), đầu tiên ${esc[0].file}:${esc[0].line} — ${esc[0].text}`, 'tìm lõi qua một tệp định vị (vd core.mjs: OPENSILK_CORE hoặc thư mục cha có packages/platform), không dùng "../../packages"', esc);
  const digest = computeDigest(dir, files);
  if (digest !== m.digest) fail('TPL-4', `digest không khớp: manifest ${m.digest.slice(0, 19)}…, nội dung ${digest.slice(0, 19)}… — khuôn đã đổi sau khi ghi manifest`, 'người giữ khuôn xem lại thay đổi rồi chạy `templates digest <thư mục> --write`', 'digest');
  return { dir, manifest: m, files, digest, compatible, core };
}

/** Sổ khuôn cục bộ: quét một cấp `*\/bizcity.template.json` trong các thư mục cấu hình. */
export function registryRoots(env = process.env) {
  const extra = (env.OPENSILK_TEMPLATES ?? '').split(path.delimiter).map((s) => s.trim()).filter(Boolean).map((s) => path.resolve(s));
  return [path.join(ROOT, 'templates'), path.join(ROOT, 'examples'), ...extra];
}
export async function listTemplates(roots = registryRoots()) {
  const out = [];
  for (const r of roots) {
    if (!existsSync(r)) continue;
    for (const e of readdirSync(r, { withFileTypes: true })) {
      const dir = path.join(r, e.name);
      if (!e.isDirectory() || !existsSync(path.join(dir, MANIFEST))) continue;
      try { const c = await checkTemplate(dir); out.push({ id: c.manifest.id, version: c.manifest.version, name: c.manifest.name, dir, coreRange: c.manifest.compat.core, compatible: c.compatible, core: c.core, ok: c.compatible }); }
      catch (err) { if (!(err instanceof TemplateError)) throw err; let id = e.name; try { id = JSON.parse(readFileSync(path.join(dir, MANIFEST), 'utf8')).id ?? id; } catch { /* manifest hỏng: giữ tên thư mục */ }
        out.push({ id, dir, ok: false, error: { code: err.code, message: err.message, remedy: err.remedy } }); }
    }
  }
  return out;
}

/** Kế hoạch + thực hiện tạo app. dryRun ⇒ chỉ trả kế hoạch, không ghi gì. */
export async function createApp({ name, template, to, params = {}, by = '', dryRun = false, roots = registryRoots(), now = new Date() }) {
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(name ?? '')) fail('TPL-7', `tên app "${name ?? ''}" không hợp lệ`, 'chữ thường, số, gạch ngang; bắt đầu bằng chữ (vd my-assets)', 'name');
  let dir;
  if (template && (template.includes('/') || template.includes('\\') || template.startsWith('.'))) dir = path.resolve(template);
  else {
    const all = await listTemplates(roots);
    const hit = all.filter((t) => t.id === template);
    if (hit.length === 0) fail('TPL-1', `không có khuôn "${template}" trong sổ khuôn (${roots.join(', ')})`, `xem \`templates list\`; hoặc đưa đường dẫn thư mục khuôn`, 'template');
    dir = hit[0].dir;
  }
  const c = await checkTemplate(dir);
  if (!c.compatible) fail('TPL-3', `khuôn ${c.manifest.id}@${c.manifest.version} cần lõi ${c.manifest.compat.core}, lõi đang có ${c.core}`, `dùng bản lõi khớp (khuôn đã test với ${c.manifest.compat.tested}) hoặc khuôn bản hợp lõi`, 'compat.core');
  const values = { appName: name, ...params };
  for (const p of c.manifest.params ?? []) {
    if (values[p.name] === undefined && p.default !== undefined) values[p.name] = p.default;
    if (values[p.name] === undefined) fail('TPL-7', `thiếu tham số ${p.name}${p.label ? ` (${p.label})` : ''}`, `thêm --param ${p.name}=<giá trị>`, p.name);
    if (p.pattern && !new RegExp(p.pattern).test(String(values[p.name]))) fail('TPL-7', `tham số ${p.name}="${values[p.name]}" không khớp ${p.pattern}`, 'sửa giá trị tham số', p.name);
  }
  const target = path.resolve(to ?? name);
  if (existsSync(target) && readdirSync(target).length > 0) fail('TPL-6', `thư mục đích ${target} đã có tệp — không ghi đè`, 'chọn tên / --to khác, hoặc dọn thư mục đích', target);
  const render = new Set((c.manifest.render ?? []).map((r) => safeRel(r, 'render')));
  const plan = c.files.map((f) => ({ file: f, render: render.has(f) }));
  const lock = { template: c.manifest.id, version: c.manifest.version, digest: c.digest, source: c.manifest.provenance.source, path: c.manifest.provenance.path ?? null,
    params: values, core: c.core, createdAt: now.toISOString(), createdBy: by || null };
  if (dryRun) return { dryRun: true, template: c.manifest.id, version: c.manifest.version, from: dir, to: target, files: plan, lock };
  mkdirSync(target, { recursive: true });
  for (const { file, render: r } of plan) {
    const src = path.join(dir, file); const dst = path.join(target, file);
    mkdirSync(path.dirname(dst), { recursive: true });
    let buf = readFileSync(src);
    if (r) buf = Buffer.from(buf.toString('utf8').replace(/\{\{([a-zA-Z][a-zA-Z0-9]*)\}\}/g, (all, k) => (values[k] !== undefined ? String(values[k]) : all)));
    writeFileSync(dst, buf);
  }
  writeFileSync(path.join(target, LOCK), `${JSON.stringify(lock, null, 2)}\n`);
  return { dryRun: false, template: c.manifest.id, version: c.manifest.version, from: dir, to: target, files: plan, lock };
}

// ── CLI ──────────────────────────────────────────────────────────────────────
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { values: o, positionals: [cmd, arg] } = parseArgs({ allowPositionals: true, options: {
    json: { type: 'boolean' }, write: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, template: { type: 'string' }, to: { type: 'string' },
    param: { type: 'string', multiple: true }, by: { type: 'string' } } });
  const say = (x, text) => console.log(o.json ? JSON.stringify(x, null, 2) : text());
  const usage = () => { console.error('dùng: list | check <thư mục> | digest <thư mục> [--write] | create <tên> --template <id|thư mục> [--to …] [--param k=v] [--by …] [--dry-run]'); process.exitCode = 2; };
  try {
    if (cmd === 'list') {
      const all = await listTemplates();
      say(all, () => (all.length ? all.map((t) => (t.error ? `✗ ${t.id.padEnd(18)} ${t.error.code} ${t.error.message}\n    → ${t.error.remedy}`
        : `${t.compatible ? '✓' : '✗'} ${t.id.padEnd(18)} ${t.version.padEnd(8)} lõi ${t.coreRange} — ${t.compatible ? `KHỚP lõi ${t.core}` : `KHÔNG KHỚP lõi ${t.core}`}  (${path.relative(ROOT, t.dir) || t.dir})`)).join('\n') : 'chưa có khuôn nào'));
      if (all.some((t) => !t.ok)) process.exitCode = 1;
    } else if (cmd === 'check' && arg) {
      const c = await checkTemplate(path.resolve(arg));
      say({ ok: c.compatible, id: c.manifest.id, version: c.manifest.version, files: c.files.length, digest: c.digest, compatible: c.compatible, core: c.core },
        () => `✓ ${MANIFEST} hợp lệ (TPL-1)\n✓ ${c.files.length} tệp, không thoát thư mục khuôn (TPL-2, TPL-5)\n✓ digest khớp (TPL-4)\n${c.compatible ? '✓' : '✗'} lõi ${c.core} ${c.compatible ? 'khớp' : 'KHÔNG khớp'} ${c.manifest.compat.core} (TPL-3)`);
      if (!c.compatible) process.exitCode = 1;
    } else if (cmd === 'digest' && arg) {
      const dir = path.resolve(arg); const m = JSON.parse(readFileSync(path.join(dir, MANIFEST), 'utf8'));
      const d = computeDigest(dir, listFiles(dir, m));
      if (o.write) { m.digest = d; writeFileSync(path.join(dir, MANIFEST), `${JSON.stringify(m, null, 2)}\n`); }
      say({ digest: d, written: !!o.write }, () => `${d}${o.write ? `  (đã ghi vào ${MANIFEST})` : ''}`);
    } else if (cmd === 'create' && arg && o.template) {
      const params = Object.fromEntries((o.param ?? []).map((kv) => { const i = kv.indexOf('='); if (i < 1) throw new TemplateError('TPL-7', `--param "${kv}" phải dạng k=v`, 'vd --param title="Sổ tài sản"'); return [kv.slice(0, i), kv.slice(i + 1)]; }));
      const r = await createApp({ name: arg, template: o.template, to: o.to, params, by: o.by, dryRun: !!o['dry-run'] });
      say(r, () => [`✓ manifest hợp lệ · ✓ lõi ${r.lock.core} khớp · ✓ digest khớp · ✓ không chạy mã của khuôn`,
        `${r.dryRun ? 'KẾ HOẠCH (dry-run, chưa ghi gì)' : '✓ đã tạo'}: ${r.template}@${r.version} → ${r.to}`,
        ...r.files.map((f) => `   ${f.file}${f.render ? '   (thay tham số)' : ''}`), `   ${LOCK}   (nguồn gốc)`,
        ...(r.dryRun ? [] : ['', 'Tiếp theo: đọc README.md của app vừa tạo (cài đặt CSDL dev, duyệt mockup, chạy dev, chạy test nghiệm thu).'])].join('\n'));
    } else usage();
  } catch (e) {
    if (!(e instanceof TemplateError)) throw e;
    if (o.json) console.log(JSON.stringify({ ok: false, error: { code: e.code, message: e.message, remedy: e.remedy, where: e.where } }, null, 2));
    else console.error(`✗ ${e.code} ${e.message}\n  → ${e.remedy}`);
    process.exitCode = 1;
  }
}
