// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-17 09:22 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-07b (S005-UC-2, PHASE-005 · 90 §3) — siêu dữ liệu migration theo phiên bản:
//   mỗi thư mục migration có `migrations.meta.json` (bizcity_migrations@0): tệp → `since` (bản ổn định đầu tiên mang tệp), `reversible`, sha256.
//   Đọc tĩnh, không chạm CSDL. Trình chạy vẫn lấy `schema_migrations` làm sự thật về cái đã áp; tệp này cho biết nâng từ A lên C có những tệp nào,
//   tệp nào không đảo được, và chặn tệp đã phát hành bị sửa. Migration không đảo được CHƯA phát hành phải có kế hoạch + chủ duyệt (README §10).
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const META_FILE = 'migrations.meta.json';
export const META_FORMAT = 'bizcity_migrations@0';
export const CORE_MIGRATION_DIRS = ['packages/platform/db/migrations', 'packages/platform/db/control-migrations'];
const FILE_RE = /^\d{4}_.+\.sql$/;
const STABLE = /^v?(\d+)\.(\d+)\.(\d+)$/;
const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

/** Cùng dấu vân với trình chạy (@bizcity/platform migrationChecksum): sha256 hex, CRLF ⇒ LF. */
export const migrationChecksum = (text) => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');

// ── so phiên bản (semver; bản thử < bản ổn định cùng số) ─────────────────────────
const preParts = (pre) => (pre ? pre.split('.').map((x) => (/^\d+$/.test(x) ? Number(x) : x)) : null);
/** Một định danh của bản thử: số < chữ; cùng loại thì so thường. */
function compareId(x, y) {
  if (x === y) return 0;
  if (typeof x !== typeof y) return typeof x === 'number' ? -1 : 1;
  return x < y ? -1 : 1;
}
/** Không có phần bản thử (bản ổn định) > có; ngắn hơn mà trùng đầu < dài hơn. */
function comparePre(a, b) {
  if (!a || !b) return Number(Boolean(b)) - Number(Boolean(a));
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) { const c = compareId(a[i], b[i]); if (c) return c; }
  return Math.sign(a.length - b.length);
}
/** -1 / 0 / 1; phiên bản sai khuôn ⇒ ném lỗi. */
export function compareVersions(a, b) {
  const [x, y] = [SEMVER.exec(String(a).replace(/^v/, '')), SEMVER.exec(String(b).replace(/^v/, ''))];
  if (!x || !y) throw new Error(`not a version: ${x ? b : a}`);
  for (let i = 1; i <= 3; i += 1) if (Number(x[i]) !== Number(y[i])) return Number(x[i]) < Number(y[i]) ? -1 : 1;
  return comparePre(preParts(x[4]), preParts(y[4]));
}

// ── thẻ phát hành của repo ───────────────────────────────────────────────────
const git = (cwd, args) => { const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); return r.status === 0 ? r.stdout : null; };
/** Thẻ ổn định vX.Y.Z của repo chứa `dir`, tăng dần. Không phải repo git ⇒ null. */
export function stableTags(dir) {
  const out = git(dir, ['tag', '-l', 'v*']);
  if (out === null) return null;
  return out.split(/\r?\n/).filter((t) => STABLE.test(t)).sort(compareVersions);
}
/** Bản ổn định mới nhất đã phát hành (không có thẻ ⇒ null). */
export const latestRelease = (tags) => (tags?.length ? tags[tags.length - 1].replace(/^v/, '') : null);

/**
 * Từng tệp ⇒ { since, sha256 }: bản ổn định đầu tiên có tệp ở đúng đường dẫn này, và dấu vân của tệp TẠI thẻ đó
 * (tệp bị sửa sau khi phát hành thì `migrate meta` báo, không lặng lẽ nhận nội dung mới). Tệp chưa ở thẻ nào ⇒ không có trong kết quả.
 */
export function sinceFromTags(dir, tags) {
  const rel = (git(dir, ['rev-parse', '--show-prefix']) ?? '').trim().replace(/\/$/, '');
  const since = new Map();
  for (const tag of tags ?? []) {
    const out = git(dir, ['ls-tree', '--full-tree', '--name-only', `${tag}:${rel}`]) ?? '';
    for (const f of out.split(/\r?\n/)) {
      if (!FILE_RE.test(f) || since.has(f)) continue;
      const body = git(dir, ['show', `${tag}:${rel ? `${rel}/` : ''}${f}`]);
      since.set(f, { since: tag.replace(/^v/, ''), sha256: body === null ? null : migrationChecksum(body) });
    }
  }
  return since;
}

// ── đọc / kiểm ───────────────────────────────────────────────────────────────
const sqlFiles = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => FILE_RE.test(f)).sort() : []);
function readMeta(dir) {
  const f = path.join(dir, META_FILE);
  if (!existsSync(f)) return { error: `${META_FILE} is missing — run: bizcity migrate meta --dir ${dir} --write` };
  try { return { meta: JSON.parse(readFileSync(f, 'utf8')) }; } catch (e) { return { error: `${META_FILE} is not JSON: ${e.message}` }; }
}
const isVersion = (v) => typeof v === 'string' && SEMVER.test(v);
const isReleased = (e, released) => released != null && isVersion(e.since) && compareVersions(e.since, released) <= 0;
const APPROVAL_KEYS = ['plan', 'approved_by', 'approved_at'];

// [2026-12-17 09:55 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-07b — thử trên open-ketoan thật: 7 tệp đã phát hành có sửa CÓ CHỦ Ý (runner nhận qua acceptChecksumChange)
//   ⇒ `accepted_changes` ghi lý do, thành cảnh báo; mọi migration mới đều "không đảo được" (chưa repo nào có tệp đảo) ⇒ thiếu kế hoạch duyệt là CẢNH BÁO,
//   `--strict` mới chặn (mặc định cho phép, nhắc khi sai — R-GATE-9); release check của lõi chạy --strict.
const err = (msg) => ({ level: 'error', msg });
const warn = (msg) => ({ level: 'warn', msg });
/** Vấn đề của một mục (tệp có, since, reversible, dấu vân, kế hoạch đảo / duyệt): { level, msg } hoặc rỗng. */
const ENTRY_RULES = [
  (e) => !FILE_RE.test(String(e.file)) && err(`${e.file}: not a NNNN_name.sql migration file name`),
  (e, c) => FILE_RE.test(String(e.file)) && !existsSync(path.join(c.dir, e.file)) && err(`${e.file}: listed but the file does not exist`),
  (e) => !isVersion(e.since) && err(`${e.file}: since "${e.since}" is not a version`),
  (e) => typeof e.reversible !== 'boolean' && err(`${e.file}: reversible must be true or false`),
  (e, c) => e.reversible === true && !downOk(e.down, c.dir) && err(`${e.file}: reversible: true needs "down", an existing undo script the runner never picks up (in a subfolder, e.g. down/${e.file})`),
  (e, c) => shaProblem(e, c),
  // [2026-12-22 09:36 PM Johnny Chu - Chu Hoàng Anh] MIG-AFTER (L-236) — `after`: tệp phải chạy trước (bộ chạy hoãn theo khi tệp đó bị app hoãn); sai tên thì luật âm thầm không có tác dụng
  (e, c) => afterProblem(e, c),
  (e, c) => e.reversible === false && !isReleased(e, c.released) && c.released !== undefined && !approvalOk(e, c) && (c.strict ? err : warn)(`${e.file}: irreversible and not released yet — needs an owner-approved plan: "approval": { "plan": "<file>", "approved_by": "…", "approved_at": "YYYY-MM-DD" }`),
];
/** Dấu vân lệch: chưa phát hành ⇒ cũ, ghi lại; đã phát hành ⇒ lỗi, trừ khi `accepted_changes` có đúng dấu vân hiện tại kèm lý do (như acceptChecksumChange của runner). */
function shaProblem(e, c) {
  const now = c.sha(e.file);
  if (now === null || now === e.sha256) return null;
  if (!isReleased(e, c.released)) return err(`${e.file}: sha256 is stale — run: bizcity migrate meta --write`);
  const ok = (Array.isArray(e.accepted_changes) ? e.accepted_changes : []).find((a) => a?.sha256 === now && typeof a.reason === 'string' && a.reason.trim());
  if (ok) return warn(`${e.file}: changed after its release ${e.since}, accepted: ${ok.reason.trim()}`);
  return err(`${e.file}: released in ${e.since} but its content changed — released migrations are never edited, add a new file (a deliberate change the runner accepts goes in "accepted_changes": [{ "sha256": "${now}", "reason": "…" }])`);
}
/** `after` (tuỳ chọn): danh sách tên tệp NNNN_*.sql có thật cùng thư mục, đứng TRƯỚC tệp này theo tên. */
function afterProblem(e, c) {
  if (e.after === undefined) return null;
  if (!Array.isArray(e.after) || !e.after.length || e.after.some((x) => typeof x !== 'string')) return err(`${e.file}: after must be a non-empty list of migration file names`);
  const bad = e.after.find((x) => !FILE_RE.test(x) || !existsSync(path.join(c.dir, x)) || x.localeCompare(String(e.file)) >= 0);
  return bad ? err(`${e.file}: after "${bad}" is not an earlier migration file in this folder`) : null;
}
/** Tệp đảo: có thật, nằm trong thư mục migration, và không phải tệp NNNN_*.sql ở tầng trên cùng (trình chạy chỉ đọc tầng đó). */
function downOk(down, dir) {
  if (typeof down !== 'string' || !down.trim()) return false;
  const rel = path.relative(dir, path.resolve(dir, down));
  if (rel.startsWith('..') || path.isAbsolute(rel)) return false;
  return !(path.dirname(rel) === '.' && FILE_RE.test(rel)) && existsSync(path.join(dir, rel));
}
function approvalOk(e, c) {
  const a = e.approval;
  if (!a || typeof a !== 'object' || APPROVAL_KEYS.some((k) => typeof a[k] !== 'string' || !a[k].trim())) return false;
  return existsSync(path.resolve(c.dir, a.plan));
}

function listErrors(meta, dir) {
  if (meta?.format !== META_FORMAT) return [`format is ${meta?.format}, expected ${META_FORMAT}`];
  if (!Array.isArray(meta.files)) return ['files must be a list'];
  const names = meta.files.map((e) => e?.file);
  const errs = names.filter((n, i) => names.indexOf(n) !== i).map((n) => `${n}: listed twice`);
  for (const f of sqlFiles(dir)) if (!names.includes(f)) errs.push(`${f}: on disk but not in ${META_FILE} — run: bizcity migrate meta --write --since <next version>`);
  return errs;
}
function orderErrors(files) {
  const errs = [];
  const sorted = files.filter((e) => isVersion(e.since)).sort((a, b) => String(a.file).localeCompare(String(b.file)));
  for (let i = 1; i < sorted.length; i += 1) {
    if (compareVersions(sorted[i].since, sorted[i - 1].since) < 0) errs.push(`${sorted[i].file}: since ${sorted[i].since} is older than ${sorted[i - 1].file} (${sorted[i - 1].since}) — file order and versions disagree`);
  }
  return errs;
}

/**
 * Kiểm một thư mục migration. `released`: bản ổn định mới nhất (null = chưa phát hành bản nào; undefined = không biết ⇒ không kiểm điều kiện duyệt, có cảnh báo).
 * `strict`: migration không đảo được chưa phát hành mà thiếu kế hoạch duyệt là LỖI (mặc định: cảnh báo).
 * Trả { dir, files, errors, warnings, irreversible: [tệp], unreleased: [tệp] }.
 */
export function checkMigrationMeta(dir, { released, strict = false } = {}) {
  const base = { dir, files: 0, errors: [], warnings: [], irreversible: [], unreleased: [] };
  const read = readMeta(dir);
  if (read.error) return { ...base, errors: [read.error] };
  const errors = listErrors(read.meta, dir);
  if (!Array.isArray(read.meta?.files) || read.meta.format !== META_FORMAT) return { ...base, errors };
  const shaCache = new Map();
  const sha = (f) => { if (!shaCache.has(f)) shaCache.set(f, existsSync(path.join(dir, f)) && FILE_RE.test(f) ? migrationChecksum(readFileSync(path.join(dir, f), 'utf8')) : null); return shaCache.get(f); };
  const c = { dir, released, sha, strict };
  const found = read.meta.files.flatMap((e) => ENTRY_RULES.map((rule) => rule(e ?? {}, c)).filter(Boolean));
  errors.push(...found.filter((x) => x.level === 'error').map((x) => x.msg), ...orderErrors(read.meta.files));
  const warnings = [...found.filter((x) => x.level === 'warn').map((x) => x.msg), ...(released === undefined ? ['release tags unknown (not a git checkout) — unreleased irreversible migrations were not checked for an approved plan'] : [])];
  return {
    ...base, files: read.meta.files.length, errors, warnings,
    irreversible: read.meta.files.filter((e) => e.reversible === false).map((e) => e.file),
    unreleased: read.meta.files.filter((e) => isVersion(e.since) && !isReleased(e, released ?? null)).map((e) => e.file),
  };
}

/** Nâng từ `from` lên `to`: tệp có from < since ≤ to, và những tệp trong số đó không đảo được. */
export function migrationRange(dir, from, to) {
  const read = readMeta(dir);
  if (read.error) return { dir, error: read.error, files: [], irreversible: [] };
  const inRange = (read.meta.files ?? []).filter((e) => isVersion(e.since) && compareVersions(e.since, from) > 0 && compareVersions(e.since, to) <= 0);
  return { dir, files: inRange.map((e) => e.file), irreversible: inRange.filter((e) => e.reversible !== true).map((e) => e.file) };
}

// ── ghi ──────────────────────────────────────────────────────────────────────
/** Một tệp khi --write: mục đã có ⇒ làm mới dấu vân nếu chưa phát hành; mục mới ⇒ since từ thẻ hoặc --since; không có phiên bản ⇒ missing. */
function writeStep(f, { dir, byName, tagSince, since, released }) {
  const sum = migrationChecksum(readFileSync(path.join(dir, f), 'utf8'));
  const e = byName.get(f);
  if (e) {
    if (e.sha256 === sum || isReleased(e, released)) return { kind: 'unchanged' };
    e.sha256 = sum; return { kind: 'refreshed' };
  }
  const fromTag = tagSince.get(f);
  const v = fromTag?.since ?? since;
  if (!isVersion(v)) return { kind: 'missing' };
  return { kind: 'added', entry: { file: f, since: v, reversible: false, sha256: fromTag?.sha256 ?? sum } };
}
/**
 * Thêm mục cho tệp chưa có; làm mới sha256 CHỈ của tệp chưa phát hành. Không bao giờ đổi since / sha256 của tệp đã phát hành.
 * `since`: phiên bản cho tệp mới (bắt buộc nếu tệp mới không có ở thẻ nào); `fromTags`: lấy since từ thẻ phát hành.
 */
/** Tệp đang có phải đúng khuôn mới được ghi tiếp; chưa có ⇒ bắt đầu rỗng; có mà hỏng ⇒ từ chối (không bao giờ ghi đè tệp hỏng). */
function metaForWrite(dir) {
  const read = readMeta(dir);
  if (read.error) return existsSync(path.join(dir, META_FILE)) ? { error: read.error } : { meta: { format: META_FORMAT, files: [] } };
  const ok = read.meta?.format === META_FORMAT && Array.isArray(read.meta.files);
  return ok ? { meta: read.meta } : { error: `${META_FILE} is not ${META_FORMAT} — fix it by hand; --write never replaces it` };
}
export function writeMigrationMeta(dir, opts = {}) {
  const base = metaForWrite(dir);
  if (base.error) return { dir, written: false, added: [], refreshed: [], missing: [], error: base.error };
  const byName = new Map(base.meta.files.map((e) => [e.file, e]));
  const ctx = { dir, byName, tagSince: opts.fromTags ? sinceFromTags(dir, opts.tags) : new Map(), since: opts.since, released: opts.released ?? null };
  const out = { added: [], refreshed: [], missing: [], unchanged: [] };
  for (const f of sqlFiles(dir)) {
    const step = writeStep(f, ctx);
    out[step.kind].push(f);
    if (step.entry) byName.set(f, step.entry);
  }
  if (out.missing.length) return { dir, written: false, added: [], refreshed: [], missing: out.missing };
  base.meta.files = [...byName.values()].sort((a, b) => String(a.file).localeCompare(String(b.file)));
  writeFileSync(path.join(dir, META_FILE), `${JSON.stringify(base.meta, null, 2)}\n`);
  return { dir, written: true, added: out.added, refreshed: out.refreshed, missing: [] };
}

// ── in ───────────────────────────────────────────────────────────────────────
const dirLine = (r) => `${r.errors?.length ? '✗' : '✓'} ${r.dir}: ${r.files} file(s), ${r.irreversible.length} irreversible, ${r.unreleased.length} not released yet`;
const RENDER_PART = {
  check: (r) => [dirLine(r), ...r.errors.map((e) => `    ✗ ${e}`), ...r.warnings.map((w) => `    ! ${w}`)],
  range: (r) => [`  ${r.dir} ${r.from} → ${r.to}: ${r.files.length} file(s) to run${r.files.length ? `: ${r.files.join(', ')}` : ''}`, ...(r.irreversible.length ? [`    irreversible (restore from a verified backup is the only way back): ${r.irreversible.join(', ')}`] : []), ...(r.error ? [`    ✗ ${r.error}`] : [])],
  write: (r) => [`${r.written ? 'wrote' : 'NOT written'} ${r.dir}/${META_FILE}: ${r.added.length} added, ${r.refreshed.length} sha256 refreshed${r.missing.length ? `; no version for ${r.missing.join(', ')} — pass --since <version>` : ''}${r.error ? `; ${r.error}` : ''}`],
};
export function renderMigrationMeta(data) {
  return data.results.flatMap((r) => RENDER_PART[r.kind](r)).join('\n');
}
