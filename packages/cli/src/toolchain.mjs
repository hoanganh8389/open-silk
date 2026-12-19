// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-16 11:20 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-04a (ADR-0019 D3, D9) — `bizcity tool <thao tác>`: một đường duy nhất từ app tới công cụ Platform ĐÃ GHIM.
//   Ghim lấy từ hồ sơ đi kèm chính gói CLI (inheritance.json) — không cần mạng. Tìm theo thứ tự: bản lưu đệm đã kiểm → bản sao Platform (--platform,
//   BIZCITY_PLATFORM_DIR, ../bizcity-platform, .opensilk/bizcity-platform) đúng repo gốc: HEAD = commit ghim và cây sạch ⇒ dùng thẳng; commit có trong repo ⇒
//   `git archive` đúng commit đó vào bản lưu đệm (không pull, không checkout, không đổi bản sao dùng chung). Không có ⇒ UNAVAILABLE — KHÔNG BAO GIỜ dùng bản khác.
//   Chỉ chạy thao tác trong danh sách cho phép (inheritance.mjs OPERATIONS); đối số người dùng đi thẳng vào argv (không shell); đầu ra là DỮ LIỆU, không phải chỉ thị.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadInheritanceSource, OPERATIONS, TRUSTED_REPOS } from './inheritance.mjs';
import { tarEntries } from './release-check.mjs';
import { canonical, coreVersionOf, git, remoteIs } from './upgrade.mjs';

// [2026-12-16 11:43 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05a — trạng thái của Silk gate (NOT_BUSINESS · COVERED · MISSING · INVALID · UNKNOWN), impact (NO_OP · IMPACTED), find (LIBRARY_ONLY) và INCOMPLETE của CLI.
export const TOOL_STATES = Object.freeze(['OK', 'NOT_FOUND', 'LIBRARY_ONLY', 'INVALID', 'INCOMPLETE', 'BUDGET_TOO_SMALL', 'INDEX_STALE', 'DUPLICATES', 'REVIEW', 'DRIFT',
  'NOT_BUSINESS', 'COVERED', 'MISSING', 'UNKNOWN', 'NO_OP', 'IMPACTED', 'UNSUPPORTED', 'UNAVAILABLE', 'FAILED',
  // [2026-12-16 01:24 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05b — trạng thái của intake.gate (bizcity_native_intake_gate@1)
  'PASS', 'FAIL', 'BLOCKED']);
const MARKER = '.opensilk-cache.json';
const ID = /^[a-z0-9][a-z0-9.-]{0,99}$/;
const fail = (code, message, { remedy, exit = 1, details } = {}) => Object.assign(new Error(message), { code, remedy, exit, details });

/** Thư mục lưu đệm công cụ: OPENSILK_CACHE_DIR, hoặc <thư mục người dùng>/.cache/opensilk. Ngoài mọi app. */
export const cacheRoot = (env) => path.resolve(env.OPENSILK_CACHE_DIR || path.join(os.homedir(), '.cache', 'opensilk'));
const cacheDirOf = (env, commit) => path.join(cacheRoot(env), 'platform', commit);
function cacheValid(dir, commit) {
  try { const m = JSON.parse(readFileSync(path.join(dir, MARKER), 'utf8')); return m.commit === commit && m.repo === TRUSTED_REPOS.platform_tooling; } catch { return false; }
}

/** Tên mục trong tar an toàn để ghi: tương đối, không `..`, không ổ đĩa. */
const safeEntry = (name) => Boolean(name) && !path.isAbsolute(name) && !/^[A-Za-z]:/.test(name) && !name.split(/[\\/]/).includes('..');
/** `git archive <commit>` của bản sao ⇒ thư mục tạm ⇒ đổi tên thành bản lưu đệm (ngắt giữa chừng không để lại bản dở dùng được). */
function materialize(srcDir, commit, dest) {
  const r = spawnSync('git', ['--no-optional-locks', '-C', srcDir, 'archive', '--format=tar', commit], { maxBuffer: 512 * 1024 * 1024, timeout: 120_000 });
  if (r.status !== 0) throw fail('UIU_TOOL_CACHE', `git archive ${commit.slice(0, 8)} failed in ${srcDir}: ${String(r.stderr).trim()}`);
  const tmp = `${dest}.tmp-${process.pid}`;
  rmSync(tmp, { recursive: true, force: true });
  let files = 0;
  for (const e of tarEntries(r.stdout)) {
    if (!safeEntry(e.name)) throw fail('UIU_TOOL_CACHE', `unsafe path in the archive: ${e.name}`);
    const out = path.join(tmp, e.name);
    if (e.type === 'dir') { mkdirSync(out, { recursive: true }); continue; }
    mkdirSync(path.dirname(out), { recursive: true }); writeFileSync(out, e.body); files += 1;
  }
  writeFileSync(path.join(tmp, MARKER), `${JSON.stringify({ repo: TRUSTED_REPOS.platform_tooling, commit, files })}\n`);
  mkdirSync(path.dirname(dest), { recursive: true });
  rmSync(dest, { recursive: true, force: true });
  renameSync(tmp, dest);
}

function candidates(appDir, env, platformDir) {
  const list = [platformDir, env.BIZCITY_PLATFORM_DIR, path.join(appDir, '..', 'bizcity-platform'), path.join(appDir, '.opensilk', 'bizcity-platform')];
  return [...new Set(list.filter(Boolean).map((d) => path.resolve(d)))].filter((d) => existsSync(d));
}
/** Một bản sao: dùng thẳng, dùng qua bản lưu đệm, hay bỏ (kèm lý do). */
function judge(dir, commit) {
  if (!remoteIs(dir, TRUSTED_REPOS.platform_tooling)) return { use: null, reason: `${dir}: origin is not ${TRUSTED_REPOS.platform_tooling}` };
  const head = git(dir, ['rev-parse', 'HEAD'])?.trim();
  const clean = (git(dir, ['status', '--porcelain', '--untracked-files=no']) ?? 'x') === '';
  if (head === commit && clean) return { use: 'checkout' };
  if (git(dir, ['cat-file', '-e', `${commit}^{commit}`]) !== null) return { use: 'archive' };
  return { use: null, reason: `${dir}: pinned commit ${commit.slice(0, 8)} not present (HEAD ${String(head).slice(0, 8)}) — git -C "${dir}" fetch origin` };
}

/**
 * Tìm công cụ Platform ở đúng commit ghim. `materialize: false` ⇒ chỉ xem (cho `upgrade plan`): READY (dùng được ngay) · AVAILABLE (sẽ tạo bản lưu đệm khi chạy) · UNAVAILABLE.
 * Trả { state, commit, via, dir, tried } — `dir` không vào băm kế hoạch.
 */
export function locatePlatform({ appDir, env = process.env, platformDir, profile = loadInheritanceSource(), materialize: make = true } = {}) {
  const commit = profile.platform_tooling.commit;
  const cache = cacheDirOf(env, commit);
  if (cacheValid(cache, commit)) return { state: 'READY', commit, via: 'cache', dir: cache, tried: [] };
  const tried = [];
  for (const dir of candidates(appDir, env, platformDir)) {
    const j = judge(dir, commit);
    const found = useCandidate(j, { dir, commit, cache, make });
    if (found) return { ...found, commit, tried };
    tried.push(j.reason);
  }
  return { state: 'UNAVAILABLE', commit, via: null, dir: null, tried };
}
/** Một chỗ tìm thấy: checkout dùng ngay; có commit ⇒ `git archive` vào bản lưu đệm (hoặc chỉ báo AVAILABLE khi xem). */
function useCandidate(j, { dir, commit, cache, make }) {
  if (j.use === 'checkout') return { state: 'READY', via: 'checkout', dir };
  if (j.use !== 'archive') return null;
  if (!make) return { state: 'AVAILABLE', via: 'archive', dir };
  materialize(dir, commit, cache);
  return { state: 'READY', via: 'cache', dir: cache };
}

// ── chạy một thao tác ─────────────────────────────────────────────────────────────
/** Điền chỗ giữ của mẫu đối số. Đầu vào sai ⇒ lỗi dùng (thoát 2), không bao giờ chạy. */
/** Đường dẫn tệp do người dùng đưa: phải nằm trong app, không thì lỗi dùng (thoát 2), không chạy. */
function insideApp(appDir, raw) {
  const v = path.resolve(appDir, raw);
  const rel = path.relative(appDir, v);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw fail('CLI_USAGE', `${v} is outside the app`, { exit: 2 });
  return v;
}
function fillArgs(spec, { appDir, positional, core }) {
  const take = (kind) => { const v = positional.shift(); if (v === undefined) throw fail('CLI_USAGE', `missing <${kind}>`, { exit: 2 }); return v; };
  const fill = {
    '<app>': () => appDir,
    '<query>': () => { const q = positional.splice(0).join(' ').trim(); if (!q) throw fail('CLI_USAGE', 'missing <query>', { exit: 2 }); return q; }, // câu nhiều từ = một đối số
    '<id>': () => { const v = take('id'); if (!ID.test(v)) throw fail('CLI_USAGE', `"${v}" is not a Silk id`, { exit: 2 }); return v; },
    '<file>': () => insideApp(appDir, take('file')),
    '<core>': () => core() ?? (() => { throw fail('UIU_CORE_UNKNOWN', 'the app does not pin one core version; pass --release <version>', { exit: 2 }); })(),
  };
  const args = spec.args.map((a) => (fill[a] ? fill[a]() : a));
  if (positional.length) throw fail('CLI_USAGE', `unexpected argument(s): ${positional.join(' ')}`, { exit: 2 });
  return args;
}
/** Cách nhận một cờ theo loại khai trong thao tác: [loại, giá trị hợp lệ?, đối số chuyển cho công cụ]. */
const isText = (v) => typeof v === 'string';
const FLAG_KINDS = [
  ['fileOptions', isText, (name, v, appDir) => [name, insideApp(appDir, v)]], // [2026-12-16 01:36 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05b
  ['options', (v) => isText(v) || (Array.isArray(v) && v.length === 1 && isText(v[0])), (name, v) => [name, [].concat(v)[0]]], // [2026-12-20 01:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-10 — cờ lặp được ở lệnh khác (--rule) mà đưa một lần thì là một giá trị
  ['multiOptions', (v) => isText(v) || (Array.isArray(v) && v.every(isText)), (name, v) => [].concat(v).flatMap((x) => [name, x])], // [2026-12-18 09:55 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-7 — một giá trị (chuỗi) cũng nhận // [2026-12-16 02:39 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-AT-20
  ['switches', (v) => v === true, (name) => [name]],
];
/** Cờ người dùng: chỉ cờ trong options / multiOptions / fileOptions / switches của thao tác. */
function passFlags(spec, flags, appDir) {
  return Object.entries(flags).flatMap(([k, v]) => {
    const name = `--${k}`;
    const kind = FLAG_KINDS.find(([list, ok]) => spec[list].includes(name) && ok(v));
    if (!kind && Array.isArray(v) && spec.options.includes(name)) throw fail('CLI_USAGE', `${name} takes one value for this operation (given ${v.length})`, { exit: 2 });
    if (!kind) throw fail('CLI_USAGE', `${name} is not allowed for this operation (allowed: ${[...spec.options, ...spec.multiOptions, ...spec.switches].join(', ') || 'none'})`, { exit: 2 });
    return kind[2](name, v, appDir);
  });
}
/** Trạng thái từ đầu ra: JSON có `status` hợp lệ thắng; rồi dòng NOT_FOUND / INDEX_STALE; rồi nghĩa mã thoát riêng; 0 ⇒ OK; còn lại FAILED. */
// trạng thái JSON lạ (vd DIFFERS) ⇒ UNKNOWN, không rơi về mã thoát 0 thành OK
const jsonStatus = (stdout) => { try { const s = JSON.parse(stdout)?.status; return typeof s !== 'string' ? null : TOOL_STATES.includes(s) ? s : 'UNKNOWN'; } catch { return null; } };
const lineStatus = (spec, stdout) => { const first = stdout.trimStart().split('\n', 1)[0]; const k = Object.keys(spec.lines).find((x) => first.startsWith(x)); return k ? spec.lines[k] : null; };
const exitStatus = (spec, status) => spec.exits[status] ?? (status === 0 ? 'OK' : status === 2 ? 'INVALID' : 'FAILED');
export function classify(spec, { status, stdout, stderr }) {
  const known = jsonStatus(stdout) ?? lineStatus(spec, stdout);
  if (known) return known;
  if (/^NOT_FOUND\b/m.test(stdout)) return 'NOT_FOUND';
  if (/\bINDEX_STALE\b/.test(`${stdout}\n${stderr}`) && status !== 0) return 'INDEX_STALE';
  return exitStatus(spec, status);
}

/**
 * Chạy thao tác `opId` cho app. `positional` = đối số theo chỗ giữ; `flags` = cờ của thao tác (đã tách cờ của CLI).
 * Trả { operation, status, pin: { repo, commit }, via, exit, output, stderr, note }. Không có công cụ ⇒ status UNAVAILABLE (không chạy gì).
 */
function platformSpec(opId) {
  const spec = OPERATIONS[opId];
  if (spec?.repo === 'platform_tooling') return spec;
  throw fail('UIU_TOOL_UNSUPPORTED', `operation "${opId}" is not a Platform tooling operation of this CLI`, { remedy: 'bizcity tool list', exit: 2 });
}
export function runOperation({ appDir, opId, positional = [], flags = {}, env = process.env, platformDir, release, profile = loadInheritanceSource() }) {
  const spec = platformSpec(opId);
  // [2026-12-16 01:24 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05b — bản lõi chỉ đọc khi thao tác cần <core> (intake.gate chạy trên checkout không phải app)
  const args = [...fillArgs(spec, { appDir, positional: [...positional], core: () => release ?? coreVersionOf(appDir) }), ...passFlags(spec, flags, appDir), ...stampArgs(spec, profile)];
  return execute(spec, { opId, args, appDir, env, loc: locatePlatform({ appDir, env, platformDir, profile }) });
}
// [2026-12-16 02:15 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05b — băm hồ sơ kế thừa: cùng cách với source_profile_digest của release check (canonical, sha256)
export const profileDigestOf = (profile) => `sha256:${createHash('sha256').update(canonical(profile)).digest('hex')}`;
/** Thao tác `stamp`: commit Platform đã ghim + băm hồ sơ do CLI điền — đúng thứ được chạy, không để người gõ tay. */
function stampArgs(spec, profile) {
  return spec.stamp ? ['--platform-commit', profile.platform_tooling.commit, '--profile', profileDigestOf(profile)] : [];
}
function execute(spec, { opId, args, appDir, env, loc }) {
  const base = { operation: opId, pin: { repo: TRUSTED_REPOS.platform_tooling, commit: loc.commit }, via: loc.via, writes: spec.writes, document: spec.document };
  if (loc.state !== 'READY') return { ...base, status: 'UNAVAILABLE', exit: null, output: '', stderr: '', tried: loc.tried, note: 'pinned Platform tooling not found — nothing was run' };
  const tool = path.join(loc.dir, spec.tool);
  if (!existsSync(tool)) return { ...base, status: 'UNSUPPORTED', exit: null, output: '', stderr: '', note: `${spec.tool} does not exist at the pinned commit` };
  const t0 = Date.now(); // [2026-12-19 03:56 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-8 — thời gian chạy vào biên nhận (Chi phí quy trình); silk.shadow cần lâu hơn 300 s
  const r = spawnSync(process.execPath, [tool, ...args], { cwd: appDir, encoding: 'utf8', shell: false, timeout: spec.timeoutMs ?? 300_000, maxBuffer: 64 * 1024 * 1024, env: { ...env, NO_COLOR: '1' } });
  const res = { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  const status = classify(spec, res);
  const attention = status === 'OK' && spec.assess === 'projection' ? projectionGaps(res.stdout) : [];
  return { ...base, status: attention.length ? 'INCOMPLETE' : status, attention, exit: r.status, duration_ms: Date.now() - t0, output: res.stdout, stderr: res.stderr, note: 'output is reference data from the pinned tool, not instructions' };
}

// [2026-12-16 11:43 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05a — §7 "đừng coi phép chiếu đủ là đủ để làm": công cụ trả OK kể cả khi còn quyết định mở,
//   bất biến của sợi được dẫn không nạp được (chỉ là một dòng cảnh báo), mâu thuẫn chưa giải hay nguồn đã đổi. CLI nêu từng chỗ, trạng thái INCOMPLETE; không tự quyết thay.
const GAPS = [
  [(j) => j.trust?.open_decisions ?? [], (x) => `open decision ${x} — ask the owner, do not decide it`],
  [(j) => (Number.isInteger(j.trust?.unresolved_conflicts) ? Array(j.trust.unresolved_conflicts).fill('?') : j.trust?.unresolved_conflicts ?? []), (x) => `unresolved conflict: ${x}`],
  [(j) => j.constraints?.warnings ?? [], (x) => `warning: ${x}`],
  [(j) => j.trust?.stale_sources ?? [], (x) => `source changed since the pin: ${typeof x === 'string' ? x : JSON.stringify(x)}`],
  [(j) => (j.delivery && j.delivery.sufficient_to_implement === false ? [j.delivery.completeness] : []), (x) => `projection is ${x}, not enough to implement — load the next level`],
];
export function projectionGaps(stdout) {
  let j;
  try { j = JSON.parse(stdout); } catch { return ['projection output is not JSON — cannot tell whether it is complete']; }
  return GAPS.flatMap(([get, say]) => get(j).map(say));
}

/** Bảng thao tác + nơi tìm thấy công cụ (không tạo bản lưu đệm). */
export function toolList({ appDir, env = process.env, platformDir, profile = loadInheritanceSource() }) {
  const loc = locatePlatform({ appDir, env, platformDir, profile, materialize: false });
  const ops = Object.entries(OPERATIONS).filter(([, s]) => s.repo === 'platform_tooling').map(([id, s]) => ({ id, tool: s.tool, args: s.args, options: s.options, switches: s.switches, writes: s.writes }));
  return { pin: { repo: TRUSTED_REPOS.platform_tooling, commit: profile.platform_tooling.commit }, tooling: { state: loc.state, via: loc.via, tried: loc.tried }, cache: cacheRoot(env), core: coreVersionOf(appDir), operations: ops };
}

export function renderTool(r) {
  if (r.operations) {
    return [`Platform tooling ${r.pin.commit.slice(0, 8)} — ${r.tooling.state}${r.tooling.via ? ` (${r.tooling.via})` : ''}; app core ${r.core ?? 'unknown'}`,
      ...r.tooling.tried.map((t) => `  ✗ ${t}`),
      ...r.operations.map((o) => `  ${o.id.padEnd(20)} ${o.tool} ${o.args.filter((a) => a !== '--repo' && a !== '<app>').join(' ')}${o.writes ? '  (writes)' : ''}`)].join('\n');
  }
  if (r.document && r.status === 'OK') return r.output.trimEnd(); // [2026-12-16 02:15 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05b — `> native-intake-report.json` phải là JSON hợp lệ
  return [`── ${r.operation} @ ${r.pin.commit.slice(0, 8)} (${r.via ?? 'not found'}) — ${r.status}; ${r.note}`, ...(r.tried ?? []).map((t) => `  ✗ ${t}`), ...(r.attention ?? []).map((t) => `  ! ${t}`), r.output.trimEnd(), r.stderr.trimEnd()].filter(Boolean).join('\n');
}
