// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-15 11:14 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-02a (ADR-0019 D1, D4, D5) — `bizcity upgrade plan`: kế hoạch nâng cấp CHỈ ĐỌC cho một app.
//   Kiểm kê sáu chiều kế thừa (runtime, agent, Neuralese, Silk, Trust, tương thích) trên MỌI workspace, phân loại từng ghim @bizcity/*, so khối chỉ dẫn chung
//   với mẫu của bizcity-platform (khi có bản), đọc Silk index, rồi tính băm kế hoạch. Không ghi một byte nào vào thư mục app; không gọi mạng; không phụ thuộc gói ngoài.
//   Trạng thái chỉ dùng đúng bộ chữ của ADR-0019 D5; không bao giờ in VERIFIED ở lát này (chưa chạy kiểm chứng nào) — SKIP / UNKNOWN không phải PASS.
//   Lát sau: 02b (--to có bản phát hành đã kiểm), 02c (apply / rollback — upgrade-apply.mjs), UIU-03 (đồng bộ khối qua agents-block.mjs của Platform, không tự viết lại).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
// [2026-12-16 12:30 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-02b — bộ phát hành đích kiểm bằng ĐÚNG checkRelease của UAR-AT-33 (một bản, dời vào gói CLI)
import { checkRelease, MANIFEST, RELEASE_PACKAGES } from './release-check.mjs';
import { signatureProblem, verifyReleaseSignature } from './release-signature.mjs';
// [2026-12-16 09:16 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-01a — hồ sơ kế thừa của bản phát hành đích: khối chỉ dẫn so với mẫu ĐÃ GHIM (sha256 trong hồ sơ), không cần bản sao Platform
import { DIMENSIONS, TRUSTED_REPOS } from './inheritance.mjs';

/** Khuôn kế hoạch: bản nháp, CHƯA là chuẩn (ADR-0019 D4 — chuẩn @1 cần admission + vector trước). */
export const PLAN_FORMAT = 'opensilk-upgrade-plan/0';
/** ADR-0019 D5. */
export const STATES = Object.freeze(['AVAILABLE', 'CONFIGURED', 'VERIFIED', 'DRIFT', 'BLOCKED', 'UNKNOWN', 'NOT_APPLICABLE']);
export { DIMENSIONS } from './inheritance.mjs';
/** Dấu khối chung — cùng dấu bizcity-platform/tools/agents-block.mjs. Ở đây chỉ ĐỌC; ghi khối là việc của công cụ đó (ADR-0019 D6). */
export const BLOCK_OPEN = '<!-- bizcity:loi-truoc@1';
export const BLOCK_CLOSE = '<!-- /bizcity:loi-truoc -->';
export const PLATFORM_BLOCK_TEMPLATE = path.join('templates', 'loi-truoc', 'AGENTS-khoi.md');
/** Lệnh tri thức khối chung phải nhắc tới (Silk / Neuralese, bizcity-platform tools/silk.mjs). */
export const GUIDANCE_COMMANDS = Object.freeze({ project: /\bproject <id>/, dupes: /\bdupes\b/, reconcile: /\breconcile\b/ });
const DEP_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

const lf = (s) => s.replace(/\r\n/g, '\n');
const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const posix = (p) => p.split(path.sep).join('/');
const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const fail = (code, message, { remedy, exit = 1, details } = {}) => Object.assign(new Error(message), { code, remedy, exit, details });

/** JSON có khoá sắp xếp ⇒ cùng nội dung, cùng chuỗi, cùng băm. */
export function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

const finding = (code, message, where) => (where ? { code, message, where } : { code, message });
const pinWhere = (p) => [`${p.workspace}/package.json ${p.field}`];
const tick = (v) => (v ? '✓' : '✗');
const uniqSorted = (xs) => [...new Set(xs)].sort();

/** Luật phân loại spec, theo thứ tự; luật đầu khớp thắng. Spec lạ ⇒ `range` (không đoán). */
const SPEC_RULES = [
  [(s) => /\/releases\/download\/v([^/]+)\/bizcity-([a-z0-9-]+)-([^/]+)\.tgz$/.exec(s), (m) => ({ kind: 'release', version: m[1], artifactPackage: m[2], consistent: m[1] === m[3] })],
  [(s) => s === '*' || s === '', () => ({ kind: 'inherit' })],
  [(s) => s.startsWith('workspace:'), () => ({ kind: 'workspace' })],
  [(s) => s.startsWith('catalog:') && s, (s) => ({ kind: 'catalog', catalog: s.slice('catalog:'.length) || 'default' })],
  [(s) => /^(file|link):/.test(s), () => ({ kind: 'local' })],
  [(s) => /^(git\+|git:|github:)/.test(s) || /\.git(#|$)/.test(s), () => ({ kind: 'git' })],
  [(s) => /^https?:/.test(s), () => ({ kind: 'url' })],
  [(s) => SEMVER.test(s) && s, (s) => ({ kind: 'exact', version: s })],
];
/**
 * Phân loại một spec phụ thuộc. `release` = tarball của GitHub Release open-silk (`…/releases/download/vX/bizcity-<pkg>-X.tgz`) — khuôn ghim của mọi app hiện nay.
 * `inherit` = "*" (nhận ghim của gốc qua workspace pnpm).
 */
export function classifySpec(spec) {
  const s = String(spec ?? '').trim();
  for (const [test, make] of SPEC_RULES) { const m = test(s); if (m) return make(m); }
  return { kind: 'range' };
}

const unquote = (s) => s.trim().replace(/^(['"])(.*)\1$/, '$2');
const PNPM_SECTIONS = {
  packages: (out, line) => { const m = /^\s+-\s+(.+)$/.exec(line); if (m) out.packages.push(unquote(m[1])); },
  catalog: (out, line) => { const m = /^\s+(['"]?[^:'"]+['"]?):\s*(.+)$/.exec(line); if (m) out.catalog[unquote(m[1])] = unquote(m[2]); },
};
/** `packages:` và `catalog:` (danh mục mặc định) của pnpm-workspace.yaml — bộ đọc tối thiểu cho hai khoá này, không phải YAML đầy đủ. */
export function readPnpmWorkspace(text) {
  const out = { packages: [], catalog: {}, unsupported: [] };
  let section = null;
  const lines = lf(text).split('\n').map((raw) => raw.replace(/\s+#.*$/, '')).filter((l) => l.trim() && !l.trimStart().startsWith('#'));
  for (const line of lines) {
    const top = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!top) { PNPM_SECTIONS[section]?.(out, line); continue; }
    section = top[1];
    if (top[2] && section === 'packages') out.unsupported.push(`packages: ${top[2]} (inline list)`);
  }
  return out;
}

/** Mở rộng mẫu workspace theo từng đoạn: `*` = đúng một thư mục, `**` = mọi độ sâu (tới 6, bỏ node_modules / thư mục ẩn), `!mẫu` loại trừ.
 *  Ký tự glob khác (`?`, `[…]`, `{…}`, `*` giữa tên) ⇒ báo `unsupported`, không đoán. Trả thư mục tương đối có package.json, đã sắp. */
export function expandWorkspaces(root, patterns) {
  const found = new Set(); const excluded = new Set(); const unsupported = [];
  const join = (rel, name) => (rel === '.' ? name : `${rel}/${name}`);
  const children = (rel) => { try { return readdirSync(path.join(root, rel), { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== 'node_modules' && !d.name.startsWith('.')).map((d) => join(rel, d.name)); } catch { return []; } };
  const match = (rel, segs, depth) => {
    if (!segs.length) return existsSync(path.join(root, rel, 'package.json')) ? [rel] : [];
    const [s, ...rest] = segs;
    if (s === '**') return depth > 6 ? [] : [...match(rel, rest, depth), ...children(rel).flatMap((c) => match(c, segs, depth + 1))];
    if (s === '*') return children(rel).flatMap((c) => match(c, rest, depth));
    return existsSync(path.join(root, rel, s)) ? match(join(rel, s), rest, depth) : [];
  };
  for (const raw of patterns) {
    const neg = raw.startsWith('!');
    const segs = posix(neg ? raw.slice(1) : raw).replace(/^\.\//, '').split('/').filter((x) => x && x !== '.');
    if (segs.some((x) => x !== '*' && x !== '**' && /[*?[{]/.test(x))) { unsupported.push(raw); continue; }
    for (const d of match('.', segs, 0)) (neg ? excluded : found).add(d);
  }
  return { dirs: [...found].filter((d) => !excluded.has(d)).sort(), unsupported };
}

/** Chạy git trong `dir`; stdout khi thành công, null khi lỗi. Dùng chung với upgrade-apply.mjs. */
export function git(dir, args) {
  const r = spawnSync('git', ['--no-optional-locks', '-C', dir, ...args], { encoding: 'utf8', timeout: 30_000 }); // không làm mới .git/index: kế hoạch không ghi gì, kể cả trong .git
  return r.status === 0 ? r.stdout : null;
}
/** HEAD, nhánh, sạch hay bẩn (gồm tệp chưa theo dõi). Không phải repo git ⇒ available: false. */
export function gitState(dir) {
  const head = git(dir, ['rev-parse', 'HEAD'])?.trim();
  if (!head) return { available: false, reason: 'not a git work tree (or git is not installed)' };
  const top = git(dir, ['rev-parse', '--show-toplevel'])?.trim();
  const branch = git(dir, ['rev-parse', '--abbrev-ref', 'HEAD'])?.trim();
  const dirty = (git(dir, ['status', '--porcelain', '--untracked-files=all', '--', '.']) ?? '').split('\n').filter(Boolean).map((l) => l.slice(3)).sort();
  return { available: true, head, branch: branch && branch !== 'HEAD' ? branch : null, clean: dirty.length === 0, changed: dirty.length, changedSample: dirty.slice(0, 20), subfolder: top ? posix(path.relative(path.resolve(top), path.resolve(dir))) || '.' : null };
}

const LOCKFILES = [['pnpm-lock.yaml', 'pnpm'], ['package-lock.json', 'npm'], ['yarn.lock', 'yarn'], ['bun.lockb', 'bun']];
function detectPackageManager(dir, pj) {
  const locks = LOCKFILES.filter(([f]) => existsSync(path.join(dir, f)));
  const lockfile = locks.length ? { file: locks[0][0], sha256: sha256(lf(readFileSync(path.join(dir, locks[0][0]), 'utf8'))) } : null;
  const declared = typeof pj.packageManager === 'string' ? pj.packageManager : null;
  return { name: declared?.split('@')[0] ?? locks[0]?.[1] ?? null, declared, lockfile, lockfiles: locks.map(([f]) => f) };
}

/** Khối chung trong một tệp AGENTS: có dấu hay không, băm (LF), lệnh tri thức được nhắc. */
export function managedBlock(text) {
  const t = lf(text); const a = t.indexOf(BLOCK_OPEN); const b = a < 0 ? -1 : t.indexOf(BLOCK_CLOSE, a);
  if (a < 0) return { present: false };
  if (b < 0) return { present: false, broken: 'opening marker without closing marker' };
  const block = t.slice(a, b + BLOCK_CLOSE.length);
  return { present: true, sha256: sha256(block), mentions: Object.fromEntries(Object.entries(GUIDANCE_COMMANDS).map(([k, re]) => [k, re.test(block)])) };
}

/** Mẫu khối đã ghim trong hồ sơ kế thừa của bản phát hành đích (đã qua checkRelease). Có bản sao Platform ⇒ ghi nhận nó có đúng commit đã ghim không. */
function profileReference(profile, platformDir) {
  const t = profile.managed_templates.agents_block; const commit = profile.platform_tooling.commit;
  const head = platformDir ? gitState(platformDir).head ?? null : null;
  return { sha256: t.sha256, commit, pinned: true, source: 'release inheritance profile', checkout: platformDir ? { commit: head, matches: head === commit } : null };
}
function platformReference(platformDir, profile) {
  if (profile) return profileReference(profile, platformDir);
  if (!platformDir) return null;
  const f = path.join(platformDir, PLATFORM_BLOCK_TEMPLATE);
  if (!existsSync(f)) return { error: `${posix(PLATFORM_BLOCK_TEMPLATE)} not found in the given bizcity-platform folder` };
  const blk = managedBlock(readFileSync(f, 'utf8'));
  if (!blk.present) return { error: `${posix(PLATFORM_BLOCK_TEMPLATE)} has no complete managed block` };
  const g = gitState(platformDir);
  return { sha256: blk.sha256, mentions: blk.mentions, commit: g.head ?? null, clean: g.clean ?? null, pinned: false };
}

// [2026-12-16 09:16 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-01a — đối chiếu hồ sơ kế thừa với NGUỒN thật (bản sao git của Platform / AgentLess):
//   đúng repo (remote origin), commit có thật, mẫu khối ở đúng commit có đúng sha256, thẻ AgentLess trỏ đúng commit. Thiếu bản sao ⇒ UNKNOWN, không bao giờ coi là đạt.
export const remoteIs = (dir, repo) => { const url = git(dir, ['remote', 'get-url', 'origin'])?.trim() ?? ''; return url.replace(/\.git$/, '').endsWith(`/${repo}`) || url.replace(/\.git$/, '').endsWith(`:${repo}`); };
function platformSourceErrors(p, dir) {
  const pin = p.platform_tooling; const t = p.managed_templates.agents_block;
  if (!remoteIs(dir, TRUSTED_REPOS.platform_tooling)) return [`${dir}: origin is not ${TRUSTED_REPOS.platform_tooling}`];
  if (git(dir, ['cat-file', '-e', `${pin.commit}^{commit}`]) === null) return [`platform_tooling.commit ${pin.commit.slice(0, 8)} not found in ${dir} — git fetch, or the pin is wrong`];
  const text = git(dir, ['show', `${pin.commit}:${t.path}`]);
  const blk = text === null ? { present: false } : managedBlock(text);
  if (!blk.present) return [`${t.path} has no complete managed block at ${pin.commit.slice(0, 8)}`];
  return blk.sha256 === t.sha256 ? [] : [`agents_block sha256 ${t.sha256.slice(0, 12)} ≠ ${blk.sha256.slice(0, 12)} of ${t.path} at ${pin.commit.slice(0, 8)}`];
}
function agentlessSourceErrors(p, dir) {
  const pin = p.agentless;
  if (!remoteIs(dir, TRUSTED_REPOS.agentless)) return [`${dir}: origin is not ${TRUSTED_REPOS.agentless}`];
  const at = git(dir, ['rev-parse', '--verify', '--quiet', `refs/tags/${pin.release}^{commit}`])?.trim();
  if (!at) return [`agentless tag ${pin.release} not found in ${dir} — git fetch --tags`];
  return at === pin.commit ? [] : [`agentless tag ${pin.release} is ${at.slice(0, 8)}, the profile pins ${pin.commit.slice(0, 8)}`];
}
/** { errors, unknown } — `unknown` liệt kê nguồn không kiểm được vì không có bản sao. Hồ sơ phải hợp lệ về hình dạng trước (validateInheritance). */
export function verifyInheritanceSources(profile, { platformDir, agentlessDir } = {}) {
  const unknown = [...(platformDir ? [] : ['platform_tooling (no bizcity-platform checkout)']), ...(agentlessDir ? [] : ['agentless (no agentless-skill checkout)'])];
  const errors = [...(platformDir ? platformSourceErrors(profile, platformDir) : []), ...(agentlessDir ? agentlessSourceErrors(profile, agentlessDir) : [])];
  return { errors, unknown };
}

// ── sáu chiều ─────────────────────────────────────────────────────────────────────
/** Mỗi luật ghim: (ghim lõi, đã cài) ⇒ phát hiện. Thêm luật = thêm một dòng. */
const PIN_RULES = [
  (core) => {
    const exact = core.filter((p) => p.version); const versions = uniqSorted(exact.map((p) => p.version));
    return versions.length > 1 ? [finding('UIU_PIN_MIXED', `core pinned at ${versions.length} versions: ${versions.join(', ')}`, exact.map((p) => `${p.workspace} ${p.name}@${p.version}`))] : [];
  },
  (core) => {
    const rootNames = new Set(core.filter((p) => p.workspace === '.' && p.kind !== 'inherit').map((p) => p.name));
    return core.filter((p) => p.kind === 'inherit' && !rootNames.has(p.name)).map((p) => finding('UIU_PIN_FLOATING', `${p.workspace} ${p.name} is "*" but the root does not pin ${p.name}`, pinWhere(p)));
  },
  (core) => core.filter((p) => ['range', 'url', 'git', 'local'].includes(p.kind)).map((p) => finding('UIU_PIN_NOT_IMMUTABLE', `${p.workspace} ${p.name} uses a ${p.kind} spec "${p.spec}" — not a release artifact`, pinWhere(p))),
  (core) => core.filter((p) => p.kind === 'release' && (!p.consistent || `@bizcity/${p.artifactPackage}` !== p.name)).map((p) => finding('UIU_PIN_ARTIFACT_MISMATCH', `${p.workspace} ${p.name} points at another package or version file: ${p.spec}`, pinWhere(p))),
  (core, installed) => installed.filter((i) => i.installed && i.declared && i.installed !== i.declared).map((i) => finding('UIU_INSTALLED_DRIFT', `${i.name} installed ${i.installed}, declared ${i.declared} — run the package manager install`, i.at.length ? i.at : [`node_modules/${i.name}`])),
];
function softwareRuntime(pins, installed) {
  const core = pins.filter((p) => p.core);
  if (!core.length) return { state: 'BLOCKED', summary: 'no @bizcity/* core package pinned in any workspace — not an OpenSilk app', findings: [] };
  const findings = PIN_RULES.flatMap((rule) => rule(core, installed));
  const versions = uniqSorted(core.filter((p) => p.version).map((p) => p.version));
  const notInstalled = installed.filter((x) => !x.installed).map((x) => x.name);
  const where = `${core.length} core pin(s) in ${new Set(core.map((p) => p.workspace)).size} workspace(s)`;
  const ver = `version${versions.length === 1 ? '' : 's'} ${versions.join(', ') || '(none exact)'}`;
  return { state: findings.length ? 'DRIFT' : 'CONFIGURED', summary: [where, ver, ...(notInstalled.length ? [`not installed: ${notInstalled.join(', ')}`] : [])].join('; '), versions, findings };
}

function blockFindings(files, blocks, ref) {
  const out = [];
  if (!files.length) out.push(finding('UIU_AGENTS_MISSING', 'no AGENTS.md or CLAUDE.md — agents get no OpenSilk guidance'));
  else if (!Object.values(blocks).some((b) => b.present)) out.push(finding('UIU_BLOCK_MISSING', `no ${BLOCK_OPEN} … ${BLOCK_CLOSE} block in ${files.join(', ')} — adopt it after review with bizcity-platform tools/agents-block.mjs --write`));
  out.push(...Object.entries(blocks).filter(([, b]) => b.broken).map(([f, b]) => finding('UIU_BLOCK_BROKEN', `${f}: ${b.broken}`)));
  if (ref?.error) out.push(finding('UIU_PLATFORM_UNREADABLE', ref.error));
  return out;
}
function driftFindings(present, ref) {
  if (!ref || ref.error) return [];
  const at = ref.commit ? ` @ ${ref.commit.slice(0, 8)}` : '';
  return present.filter(([, b]) => b.sha256 !== ref.sha256).map(([f, b]) => finding('UIU_BLOCK_DRIFT', `${f} block ${b.sha256.slice(0, 12)} ≠ bizcity-platform template ${ref.sha256.slice(0, 12)}${at}`));
}
function agentRuntime(dir, ref) {
  const files = ['AGENTS.md', 'CLAUDE.md'].filter((f) => existsSync(path.join(dir, f)));
  const blocks = Object.fromEntries(files.map((f) => [f, managedBlock(readFileSync(path.join(dir, f), 'utf8'))]));
  const present = Object.entries(blocks).filter(([, b]) => b.present);
  const findings = [...blockFindings(files, blocks, ref), ...driftFindings(present, ref)];
  const usable = Boolean(ref && !ref.error);
  const vs = usable ? ` vs template ${ref.sha256.slice(0, 12)}${ref.pinned ? ` pinned @ ${ref.commit.slice(0, 8)}` : ' (unpinned checkout)'}` : ' — no release profile or bizcity-platform folder given, cannot compare (--release / --platform)';
  const summary = present.length ? `${present.map(([f, b]) => `${f} ${b.sha256.slice(0, 12)}`).join(', ')}${vs}` : 'no managed block';
  return { state: findings.length ? 'DRIFT' : usable ? 'CONFIGURED' : 'UNKNOWN', summary, files: blocks, reference: ref ?? null, findings };
}

function neuralese(agent) {
  const present = Object.values(agent.files).filter((b) => b.present);
  const mentions = Object.fromEntries(Object.keys(GUIDANCE_COMMANDS).map((k) => [k, present.some((b) => b.mentions[k])]));
  const missing = Object.keys(mentions).filter((k) => !mentions[k]);
  const findings = missing.length ? [finding('UIU_GUIDANCE_INCOMPLETE', `managed guidance does not name: ${missing.join(', ')} (bizcity-platform tools/silk.mjs)`)] : [];
  return { state: findings.length ? 'DRIFT' : 'UNKNOWN', summary: `guidance names ${Object.entries(mentions).map(([k, v]) => `${k} ${tick(v)}`).join(' · ')}; pinned tooling: see bizcity tool list (not part of the plan digest)`, mentions, findings };
}

/** Đọc docs/silk/index.json: { items | null, schema, findings }. */
function readSilkIndex(idxFile) {
  if (!existsSync(idxFile)) return { items: null, schema: null, findings: [finding('UIU_SILK_INDEX_MISSING', 'docs/silk/index.json missing — run the Silk index command of the pinned tooling')] };
  let j;
  try { j = readJson(idxFile); } catch (e) { return { items: null, schema: null, findings: [finding('UIU_SILK_INDEX_INVALID', `index.json unreadable: ${e.message}`)] }; }
  const schema = j.schema_version ?? null; const items = Array.isArray(j.items) ? j.items : null;
  const findings = [];
  if (schema !== 'bizcity_silk_index@1') findings.push(finding('UIU_SILK_INDEX_SCHEMA', `index schema_version ${schema} ≠ bizcity_silk_index@1`));
  if (!items) findings.push(finding('UIU_SILK_INDEX_INVALID', 'index has no items array'));
  return { items, schema, findings };
}
function staleFindings(ids, items) {
  if (!items) return [];
  const idxIds = new Set(items.map((i) => i.id));
  const notIndexed = ids.filter((i) => !idxIds.has(i)); const orphan = [...idxIds].filter((i) => !ids.includes(i)).sort();
  if (!notIndexed.length && !orphan.length) return [];
  return [finding('UIU_SILK_INDEX_STALE', `index out of date: ${notIndexed.length} Silk(s) not indexed, ${orphan.length} index item(s) without a file`, [...notIndexed.map((i) => `+${i}`), ...orphan.map((i) => `-${i}`)])];
}
function knowledge(dir) {
  const silkDir = path.join(dir, 'docs', 'silk');
  if (!existsSync(silkDir)) return { state: 'DRIFT', summary: 'no docs/silk — the Silk ledger is not set up', files: 0, items: null, findings: [finding('UIU_SILK_MISSING', 'no docs/silk/; an empty valid index is created by the Silk tooling, never invented business rules')] };
  const ids = readdirSync(silkDir).filter((f) => f.endsWith('.silk.md')).sort().map((f) => f.slice(0, -'.silk.md'.length));
  const idx = readSilkIndex(path.join(silkDir, 'index.json'));
  const findings = [...idx.findings, ...staleFindings(ids, idx.items)];
  const n = idx.items?.length ?? null;
  const summary = `${ids.length} Silk file(s), index ${n === null ? 'unreadable / missing' : `${n} item(s)`}${ids.length === 0 && n === 0 ? ' (empty and valid)' : ''}`;
  // [2026-12-16 11:43 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05a — kế hoạch chỉ so mã sợi với index; nội dung do công cụ ghim kiểm (không đo thì nói không đo, không coi là đạt)
  const verify = ['bizcity tool run silk.index --check', 'bizcity tool run silk.check'];
  return { state: findings.length ? 'DRIFT' : 'CONFIGURED', summary: `${summary}; ids compared only, content not checked here (${verify.join(' · ')})`, files: ids.length, items: n, schema: idx.schema, verify, findings };
}

function trust(dir, pj) {
  const has = (f) => existsSync(path.join(dir, f));
  const hookFiles = (d) => readdirSync(path.join(dir, d)).filter((f) => !f.startsWith('_') && statSync(path.join(dir, d, f)).isFile()).map((f) => `${d}/${f}`);
  const hooks = ['.githooks', '.husky'].filter(has).flatMap(hookFiles).sort();
  const cfg = { lint: has('bizcity.lint.json'), codeQuality: has('bizcity.code-quality.json'), testScript: typeof pj.scripts?.test === 'string', hooks };
  const findings = [
    ...(cfg.lint ? [] : [finding('UIU_LINT_MISSING', 'no bizcity.lint.json — OpenSilk Lint (advisory) is not configured')]),
    ...(cfg.testScript ? [] : [finding('UIU_TEST_MISSING', 'package.json has no "test" script')]),
  ];
  const summary = `lint ${tick(cfg.lint)} · code-quality ${tick(cfg.codeQuality)} · test script ${tick(cfg.testScript)} · hooks ${hooks.join(', ') || 'none'}; checks not run (SKIP)`;
  return { state: findings.length ? 'DRIFT' : 'CONFIGURED', summary, config: cfg, findings };
}

/** Manifest đã đọc (lỗi đọc đã nằm trong kết quả checkRelease). */
function manifestOf(releaseDir) {
  let m = {};
  try { m = readJson(path.join(releaseDir, MANIFEST)); } catch { /* checkRelease đã báo */ }
  const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o?.[k] ?? null]));
  return { ...pick(m, ['version', 'inheritance']), ...pick(m.source, ['commit', 'repo', 'dirty']), packages: new Map((m.packages ?? []).map((p) => [p.name, p])) };
}
/** Bộ phát hành đích (thư mục có release-manifest.json, SHA256SUMS, SBOM, các .tgz): kiểm bằng checkRelease, đọc manifest. null khi không đưa --release. */
export function readRelease(releaseDir, target) {
  if (!releaseDir) return null;
  if (!existsSync(path.join(releaseDir, MANIFEST))) return { errors: [`${MANIFEST} not found in ${releaseDir}`], version: null, commit: null, packages: new Map() };
  const errors = checkRelease(releaseDir, { expect: RELEASE_PACKAGES });
  const m = manifestOf(releaseDir);
  if (target && m.version && m.version !== target) errors.push(`${MANIFEST} is version ${m.version}, not --to ${target}`);
  // [2026-12-16 03:07 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-01b — chữ ký người phát hành (bắt buộc từ 0.9.1); sai / thiếu khi bắt buộc ⇒ bộ phát hành hỏng (BLOCKED)
  const signature = verifyReleaseSignature(releaseDir, { version: m.version });
  const bad = signatureProblem(signature);
  if (bad) errors.push(bad);
  return { ...m, signature, errors };
}

// [2026-12-16 08:58 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-02c (ADR-0019 D3, Q009-9) — nguồn gốc bộ phát hành: commit nguồn trong manifest phải đúng commit của thẻ v<version>
//   trong bản open-silk của người chạy (--core / OPENSILK_CORE_DIR). Đây là liên kết thẻ → commit, CHƯA phải chữ ký số (UIU-01). Không khớp ⇒ BLOCKED; không kiểm được ⇒ apply bị chặn.
export const OFFICIAL_REPO = 'hoanganh8389/open-silk';
const sourceProblem = (r) => (r.repo !== OFFICIAL_REPO ? `source repo ${r.repo} ≠ ${OFFICIAL_REPO}` : r.dirty !== false ? 'release was built from a dirty tree (source.dirty is not false)' : null);
/** { state: MATCHED | MISMATCH | UNKNOWN, tag, tagCommit, sourceCommit, reason } — null khi không có bộ phát hành đọc được. */
export function releaseProvenance(release, coreDir) {
  if (!release || release.errors.length) return null;
  const tag = `v${release.version}`; const base = { tag, sourceCommit: release.commit };
  if (!coreDir) return { ...base, state: 'UNKNOWN', reason: 'no open-silk checkout given (--core <dir> or OPENSILK_CORE_DIR) to match the release source commit with its tag' };
  const tagCommit = git(coreDir, ['rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`])?.trim();
  if (!tagCommit) return { ...base, state: 'UNKNOWN', reason: `tag ${tag} not found in the open-silk checkout — git fetch --tags` };
  const problem = tagCommit === release.commit ? sourceProblem(release) : `tag ${tag} is ${tagCommit.slice(0, 8)}, the release says it was built from ${String(release.commit).slice(0, 8)}`;
  return { ...base, tagCommit, state: problem ? 'MISMATCH' : 'MATCHED', ...(problem ? { reason: problem } : {}) };
}

/** Phát hiện CHẶN khi có bộ phát hành: bộ hỏng, gói app dùng mà bản đích không có, tên tệp ghim mới không phải tệp của bản đích. */
function releaseFindings(release, core, changes) {
  if (release.errors.length) return release.errors.slice(0, 30).map((e) => finding('UIU_RELEASE_INVALID', e));
  if (release.provenance?.state === 'MISMATCH') return [finding('UIU_RELEASE_PROVENANCE', release.provenance.reason)];
  const missing = uniqSorted(core.map((p) => p.name)).filter((n) => !release.packages.has(n));
  const wrongFile = changes.filter((c) => path.posix.basename(c.spec) !== release.packages.get(c.name)?.file && release.packages.has(c.name) && /\.tgz$/.test(c.spec));
  return [
    ...missing.map((n) => finding('UIU_PACKAGE_NOT_IN_RELEASE', `${n} is used by the app but release v${release.version} does not ship it`, core.filter((p) => p.name === n).map(pinWhere).flat())),
    ...wrongFile.map((c) => finding('UIU_ARTIFACT_NAME', `${c.workspace} ${c.name}: new pin file ${path.posix.basename(c.spec)} ≠ release file ${release.packages.get(c.name).file}`)),
  ];
}

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Spec mới của một ghim khi lên `to`: null = không đổi; không có luật = không tự viết lại được. */
const REWRITE = {
  release: (p, to) => p.spec.split(`v${p.version}/`).join(`v${to}/`).replace(new RegExp(`-${escRe(p.version)}\\.tgz$`), `-${to}.tgz`),
  exact: (p, to) => to,
  inherit: () => null, workspace: () => null, catalog: () => null,
};
const UNVERIFIED = (to) => finding('UIU_TARGET_UNVERIFIED', `release v${to} artifacts are not verified — pass --release <folder with release-manifest.json, SHA256SUMS, sbom.cdx.json and the .tgz files>`);
/** Không có phiên bản đích: bộ phát hành đưa vào mà đọc không được ⇒ BLOCKED; không đưa gì ⇒ UNKNOWN. */
function noTarget(release) {
  if (release?.errors.length) return { state: 'BLOCKED', summary: 'the release folder cannot be read', changes: [], findings: release.errors.map((e) => finding('UIU_RELEASE_INVALID', e)) };
  return { state: 'UNKNOWN', summary: 'no target release (--to <version> or --release <folder>)', changes: [], findings: [] };
}
const manifestFile = (ws) => (ws === '.' ? 'package.json' : `${ws}/package.json`);
/** Ghim qua danh mục pnpm sửa ở pnpm-workspace.yaml (một lần cho mọi workspace dùng nó); ghim thường sửa ở package.json của workspace. `fromSpec` = chữ đang có trong tệp. */
const editTarget = (p) => (p.via === 'catalog' ? { file: 'pnpm-workspace.yaml', field: 'catalog', fromSpec: p.catalogSpec } : { file: manifestFile(p.workspace), field: p.field, fromSpec: p.spec });
function pinChanges(core, to, release) {
  const rows = core.filter((p) => REWRITE[p.kind]?.(p, to) && p.version !== to).map((p) => {
    const art = release?.packages.get(p.name); const t = editTarget(p);
    return { ...t, workspace: p.workspace, name: p.name, from: p.version, to, spec: REWRITE[p.kind]({ ...p, spec: t.fromSpec }, to), ...(art ? { sha256: art.sha256, integrity: art.integrity } : {}) };
  });
  return [...new Map(rows.map((c) => [`${c.file}|${c.field}|${c.name}`, c])).values()];
}
/**
 * Đổi ghim sang `to`. Không có bộ phát hành ⇒ chỉ đề xuất, UNKNOWN. Có bộ phát hành: hỏng / thiếu gói / sai tệp ⇒ BLOCKED;
 * đạt ⇒ AVAILABLE (toàn vẹn đã kiểm; nguồn phát hành — chữ ký / hồ sơ kế thừa — là UIU-01, chưa kiểm ⇒ không bao giờ VERIFIED ở đây).
 */
const releaseSummary = (r) => ({ version: r.version, commit: r.commit, valid: !r.errors.length, provenance: r.provenance ?? null, signature: r.signature ?? null });
const signatureText = (s) => (s?.state === 'VERIFIED' ? `signed by ${s.signer}` : `signature ${s?.state ?? 'UNKNOWN'}${s?.required ? '' : ' (not required before 0.9.1)'}`);
const provenanceText = (pv, sig) => (pv?.state === 'MATCHED' ? `provenance: tag ${pv.tag} → ${pv.tagCommit.slice(0, 8)}; ${signatureText(sig)}` : `provenance ${pv?.state ?? 'UNKNOWN'}; ${signatureText(sig)}`);
function compatibility(pins, to, release) {
  if (!to) return noTarget(release);
  const core = pins.filter((p) => p.core);
  const changes = pinChanges(core, to, release);
  const manual = core.filter((p) => !REWRITE[p.kind]).map((p) => finding('UIU_PIN_NOT_REWRITABLE', `${p.workspace} ${p.name}: a ${p.kind} spec is not rewritten automatically`, pinWhere(p)));
  if (!release) return { state: 'UNKNOWN', summary: `${changes.length} pin change(s) to ${to}; artifacts not verified`, changes, findings: [...manual, UNVERIFIED(to)] };
  const blocking = [...releaseFindings(release, core, changes), ...manual];
  const summary = blocking.length ? `release v${release.version ?? to} cannot be adopted: ${blocking.length} blocking finding(s)`
    : `${changes.length} pin change(s) to ${to}; release integrity verified (manifest, SHA256SUMS, sha256 + sha512 of each tarball) @ ${String(release.commit).slice(0, 8)}; ${provenanceText(release.provenance, release.signature)}`;
  return { state: blocking.length ? 'BLOCKED' : 'AVAILABLE', summary, release: releaseSummary(release), changes, findings: blocking };
}

/** Mọi workspace (gốc trước) + ghim @bizcity/* của từng cái. Gói @bizcity/* là tên của một workspace ⇒ gói nội bộ, không phải lõi. */
function collectPins(appDir, pj) {
  const pnpmFile = path.join(appDir, 'pnpm-workspace.yaml');
  const pnpm = existsSync(pnpmFile) ? readPnpmWorkspace(readFileSync(pnpmFile, 'utf8')) : { packages: [], catalog: {}, unsupported: [] };
  const patterns = [...pnpm.packages, ...(Array.isArray(pj.workspaces) ? pj.workspaces : pj.workspaces?.packages ?? [])];
  const ws = expandWorkspaces(appDir, patterns);
  const dirs = ['.', ...ws.dirs.filter((d) => d !== '.')];
  const manifests = dirs.map((d) => ({ dir: d, pj: readJson(path.join(appDir, d, 'package.json')) }));
  const localNames = new Set(manifests.map((m) => m.pj.name).filter(Boolean));
  const resolve = (name, spec) => {
    const c = classifySpec(spec);
    return c.kind === 'catalog' && c.catalog === 'default' && pnpm.catalog[name] !== undefined ? { ...classifySpec(pnpm.catalog[name]), via: 'catalog', catalogSpec: pnpm.catalog[name] } : c;
  };
  const pins = manifests.flatMap(({ dir, pj: m }) => DEP_FIELDS.flatMap((field) => Object.entries(m[field] ?? {})
    .filter(([name]) => name.startsWith('@bizcity/')).sort(([a], [b]) => a.localeCompare(b))
    .map(([name, spec]) => ({ workspace: dir, field, name, spec: String(spec), ...resolve(name, spec), core: !localNames.has(name) }))));
  return { pins, workspaces: { patterns, dirs, unsupported: [...ws.unsupported, ...pnpm.unsupported] } };
}

// [2026-12-16 12:35 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-08 — pilot open-cake: pnpm cài gói vào node_modules CỦA WORKSPACE khai ghim (apps/api/node_modules),
//   không phải gốc ⇒ kế hoạch báo "not installed" sai. Tìm như Node: từ workspace khai ghim đi ngược lên tới gốc app.
/** Phiên bản đã cài của `name` nhìn từ workspace `ws` (Node resolution, dừng ở gốc app) + nơi tìm thấy; không có ⇒ null. */
function installedFrom(appDir, ws, name) {
  const root = path.resolve(appDir);
  for (let d = path.resolve(appDir, ws); ; d = path.dirname(d)) {
    const f = path.join(d, 'node_modules', ...name.split('/'), 'package.json');
    if (existsSync(f)) return { version: readJson(f).version ?? null, at: posix(path.relative(root, path.dirname(f))) };
    if (d === root || path.dirname(d) === d) return null;
  }
}
function installedOf(appDir, pins) {
  const core = pins.filter((p) => p.core && p.version);
  const declaredOf = (n) => core.find((p) => p.workspace === '.' && p.name === n)?.version ?? (uniqSorted(core.filter((p) => p.name === n).map((p) => p.version)).join(' | ') || null);
  return uniqSorted(pins.filter((p) => p.core).map((p) => p.name)).map((name) => {
    const found = uniqSorted(pins.filter((p) => p.core && p.name === name).map((p) => p.workspace)).map((ws) => installedFrom(appDir, ws, name)).filter(Boolean);
    return { name, declared: declaredOf(name), installed: uniqSorted(found.map((x) => x.version)).join(' | ') || null, at: uniqSorted(found.map((x) => x.at)) };
  });
}

// [2026-12-16 08:58 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-02c — lý do CHẶN apply; không còn lý do nào ⇒ apply.allowed (ADR-0019 D3, D4)
const APPLY_RULES = [
  ({ g }) => (!g.available ? 'target is not a git work tree' : g.clean ? null : `work tree has ${g.changed} uncommitted change(s) — apply refuses a dirty tree`),
  ({ target, compat }) => (!target ? 'no target release (--to / --release)' : compat.state === 'AVAILABLE' ? null : `release v${target} not adoptable or not verified (compatibility ${compat.state})`),
  ({ compat }) => { const pv = compat.release?.provenance; return compat.state !== 'AVAILABLE' || pv?.state === 'MATCHED' ? null : `release provenance not established (ADR-0019 D3): ${pv?.reason ?? 'unknown'}`; },
  ({ unsupported }) => (unsupported.length ? `workspace pattern(s) not understood: ${unsupported.join(', ')}` : null),
];
function applyReasons(g, target, unsupported, compat) {
  return APPLY_RULES.map((rule) => rule({ g, target, unsupported, compat })).filter(Boolean);
}

function targetOf(to) {
  if (to === undefined) return null;
  const v = String(to).replace(/^v/, '');
  if (!SEMVER.test(v)) throw fail('CLI_USAGE', `--to "${to}" is not a release version`, { remedy: 'e.g. --to 0.9.0', exit: 2 });
  return v;
}

/** Ghim của mọi workspace, bản đã cài, và sáu chiều. Hồ sơ kế thừa chỉ dùng khi bộ phát hành đã qua kiểm. */
function inventory(appDir, pj, { platformDir, release, target }) {
  const { pins, workspaces } = collectPins(appDir, pj);
  const installed = installedOf(appDir, pins);
  const profile = release && !release.errors.length ? release.inheritance : null;
  const agent = agentRuntime(appDir, platformReference(platformDir, profile));
  const dimensions = {
    software_runtime: softwareRuntime(pins, installed),
    agent_runtime: agent,
    neuralese: neuralese(agent),
    knowledge: knowledge(appDir),
    trust: trust(appDir, pj),
    compatibility: compatibility(pins, target, release),
  };
  return { pins, workspaces, installed, dimensions };
}
/** [2026-12-16 11:20 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-04a — bản lõi app đang ghim (một phiên bản duy nhất trên mọi ghim lõi), hoặc null khi không ghim / ghim trộn. */
export function coreVersionOf(appDir) {
  const { pins } = collectPins(appDir, readJson(path.join(appDir, 'package.json')));
  const versions = uniqSorted(pins.filter((p) => p.core && p.version).map((p) => p.version));
  return versions.length === 1 ? versions[0] : null;
}
/** Bộ phát hành đích đã kiểm + nguồn gốc của nó; null khi không đưa --release. */
function targetRelease(releaseDir, to, coreDir) {
  const release = readRelease(releaseDir, targetOf(to));
  if (release) release.provenance = releaseProvenance(release, coreDir);
  return release;
}

/**
 * Kế hoạch nâng cấp CHỈ ĐỌC. `appDir` tuyệt đối; `to` phiên bản đích (tuỳ chọn); `platformDir` bản bizcity-platform để so khối (tuỳ chọn);
 * `releaseDir` bộ phát hành đích để kiểm toàn vẹn (tuỳ chọn; không có `to` thì lấy phiên bản của manifest).
 * Trả { format, app, git, packageManager, workspaces, pins, dimensions, apply, digest }. Cùng đầu vào ⇒ cùng `digest` (không giờ, không đường tuyệt đối).
 */
export function upgradePlan({ appDir, to, platformDir, releaseDir, coreDir } = {}) {
  if (!appDir || !existsSync(path.join(appDir, 'package.json'))) throw fail('CLI_APP_NOT_FOUND', `no package.json in ${appDir}`, { remedy: 'run in the app folder or pass --app <dir>', exit: 2 });
  const release = targetRelease(releaseDir, to, coreDir);
  const target = targetOf(to) ?? release?.version ?? null;
  const pj = readJson(path.join(appDir, 'package.json'));
  const { pins, workspaces, installed, dimensions } = inventory(appDir, pj, { platformDir, release, target });
  const g = gitState(appDir);
  const reasons = applyReasons(g, target, workspaces.unsupported, dimensions.compatibility);
  const body = {
    format: PLAN_FORMAT,
    app: { name: pj.name ?? null, version: pj.version ?? null },
    target, git: g, packageManager: detectPackageManager(appDir, pj), workspaces, pins, installed, dimensions,
    apply: { allowed: reasons.length === 0, reasons },
  };
  return { ...body, dir: appDir, digest: planDigest(body) };
}
/** Băm kế hoạch: mọi trường trừ `dir`, `digest`, `written` (nơi đặt máy và đầu ra không thuộc nội dung đã duyệt). */
export function planDigest(plan) {
  const { dir, digest, written, ...body } = plan; // eslint-disable-line no-unused-vars
  return `sha256:${sha256(canonical(body))}`;
}

const ICON = { CONFIGURED: '✓', VERIFIED: '✓', AVAILABLE: '·', DRIFT: '≠', BLOCKED: '✘', UNKNOWN: '?', NOT_APPLICABLE: '–' };
function headLine(p) {
  const at = p.git.head ? `@ ${p.git.head.slice(0, 8)}${p.git.clean ? '' : ` (+${p.git.changed} uncommitted)`}` : '(not a git work tree)';
  return `upgrade plan (read-only) — ${p.app.name ?? '(no name)'} ${at}${p.target ? ` → ${p.target}` : ''}`;
}
function dimensionLines(name, x) {
  return [`${ICON[x.state]} ${x.state.padEnd(10)} ${name.padEnd(17)} ${x.summary}`,
    ...x.findings.map((f) => `      ${f.code}: ${f.message}`),
    ...(x.changes ?? []).map((c) => `      ${c.file} ${c.name} ${c.from} → ${c.to}`)];
}
/** Bản in cho người: một dòng mỗi chiều + phát hiện, rồi lý do chưa áp dụng và băm kế hoạch. */
export function renderPlan(p) {
  const pm = p.packageManager;
  return [headLine(p),
    `  workspaces: ${p.workspaces.dirs.join(', ')} · package manager ${pm.name ?? 'unknown'}${pm.lockfile ? ` (${pm.lockfile.file})` : ''}`,
    ...DIMENSIONS.flatMap((d) => dimensionLines(d, p.dimensions[d])),
    p.apply.allowed ? 'apply: allowed — save with --out <file outside the app>, review, then bizcity upgrade apply --plan <file>' : 'apply: not allowed',
    ...p.apply.reasons.map((r) => `  - ${r}`), `plan digest ${p.digest}`,
    ...(p.written ? [`written to ${p.written}`] : [])].join('\n');
}
