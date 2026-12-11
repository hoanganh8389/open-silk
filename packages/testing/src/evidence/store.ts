// @bizcity-layer P testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:07 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P2 (ADR-0016 D3) — Sổ bằng chứng cục bộ: mỗi lượt một thư mục, manifest là nguồn sự thật.
//   .bizcity/evidence/runs/<run_id>/manifest.json   bất biến: ghi tệp tạm → fsync → link sang tên cuối (tên đã có ⇒ lỗi, không ghi đè; mẫu STD-EVD-9)
//   .bizcity/evidence/runs/<run_id>/running.json    lượt dang dở; còn mà không có manifest và tiến trình đã mất ⇒ ABORTED (suy ra, không đoán PASS)
//   .bizcity/evidence/runs/<run_id>/artifacts/…     báo cáo gốc đã lọc (D8)
//   .bizcity/evidence/history.jsonl                 chỉ mục ghi thêm dưới khoá tệp (wx); hỏng / mất ⇒ rebuild từ manifest
//   .bizcity/evidence/pins/<run_id>.json            lượt được ghim (gói phát hành): gc không đụng
// Chỉ node:fs / node:crypto / node:os / node:path. Không bảng, không service (D1, EL-AT-21).
import { createHash, randomBytes } from 'node:crypto';
import {
  closeSync, copyFileSync, existsSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync,
  statSync, unlinkSync, writeSync,
} from 'node:fs';
import { hostname } from 'node:os';
import path from 'node:path';
import { VR_SCHEMA } from './chuan-ghim.js';
import { checkRunWith, runStamp } from './validate.js';

const checkRun = (run: unknown) => checkRunWith(VR_SCHEMA, run);

/**
 * Pattern of an evidence run id: UTC time to the millisecond, then 16 random hex digits.
 * @bizcity-role TST CTR
 */
export const RUN_ID_RE = /^[0-9]{8}T[0-9]{9}Z-[0-9a-f]{16}$/;
const REL_PATH_RE = /^(?![/\\])(?![A-Za-z]:)(?!.*(^|[/\\])\.\.([/\\]|$))[A-Za-z0-9._/-]{1,200}$/;
const RELATION_KEYS = ['parent_run_id', 'retry_of', 'comparison_run_id', 'supersedes'] as const;

/**
 * Lỗi của sổ có mã ổn định (bên gọi in mã + lời, cổng đọc mã).
 * @bizcity-role TST
 */
export class EvidenceError extends Error {
  constructor(public readonly code: string, message: string) { super(`${code}: ${message}`); this.name = 'EvidenceError'; }
}

/**
 * Manifest of one evidence run (`bizcity_verification_run@1`).
 * @bizcity-role TST CTR
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Manifest = Record<string, any> & { run_id: string; status: string; started_at?: string; kind: string; scope: { mode: string; name?: string } };
/**
 * One artifact of an evidence run: path, media type, hash, size, visibility and availability.
 * @bizcity-role TST CTR
 */
export interface Artifact { path: string; media_type: string; sha256: string; bytes: number; visibility: 'private' | 'internal' | 'public'; availability: 'present' | 'expired' | 'deleted' }
/**
 * One line of the evidence history index: run id, kind, scope, status, times and manifest hash.
 * @bizcity-role TST CTR
 */
export interface HistoryEntry { run_id: string; kind: string; scope: { mode: string; name?: string }; status: string; started_at?: string; finished_at?: string; commit?: string | null; manifest_sha256: string }

/**
 * SHA-256 of a string or buffer, prefixed `sha256:`.
 * @bizcity-role TST
 */
export const sha256Of = (data: string | Buffer): string => `sha256:${createHash('sha256').update(data).digest('hex')}`;
/**
 * Thẻ máy không định danh (băm tên máy) — chỉ để biết running.json có phải của máy này không.
 * @bizcity-role TST
 */
export const hostTag = (): string => createHash('sha256').update(hostname()).digest('hex').slice(0, 12);

function assertRunId(id: string): void {
  if (!RUN_ID_RE.test(id)) throw new EvidenceError('BAD_RUN_ID', `run_id không đúng khuôn: ${JSON.stringify(id).slice(0, 80)}`);
}
/**
 * Directory of an evidence run; throws when the run id is malformed.
 * @bizcity-role TST
 */
export function runDir(root: string, id: string): string { assertRunId(id); return path.join(root, 'runs', id); }

/**
 * run_id = <giờ UTC tới mili giây>-<16 hex ngẫu nhiên> (D3).
 * @bizcity-role TST
 */
export function newRunId(at: Date = new Date()): { run_id: string; started_at: string } {
  const started_at = at.toISOString();
  return { started_at, run_id: `${runStamp(started_at)}-${randomBytes(8).toString('hex')}` };
}

/**
 * Ghi một lần: tạm → fsync → link. Tên cuối đã có ⇒ EEXIST (không ghi đè).
 * @bizcity-role TST
 */
export function writeOnce(file: string, data: string | Buffer): void {
  const tmp = `${file}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`;
  const fd = openSync(tmp, 'wx');
  try { writeSync(fd, typeof data === 'string' ? Buffer.from(data, 'utf8') : data); fsyncSync(fd); } finally { closeSync(fd); }
  try {
    linkSync(tmp, file);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new EvidenceError('ALREADY_COMMITTED', `${path.basename(path.dirname(file))}/${path.basename(file)} đã có — lượt đã chốt là bất biến`);
    throw e;
  } finally { try { unlinkSync(tmp); } catch { /* đã link hoặc chưa tạo */ } }
}

const sleepSync = (ms: number): void => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };

/**
 * Khoá tệp cho history.jsonl: mở `wx`; chờ tối đa timeoutMs; khoá cũ hơn staleMs (tiến trình chết giữa chừng) thì gỡ.
 * @bizcity-role TST
 */
export function withLock<T>(root: string, fn: () => T, { timeoutMs = 10_000, staleMs = 60_000 } = {}): T {
  const lock = path.join(root, 'history.lock');
  const t0 = Date.now();
  let fd: number | undefined;
  while (fd === undefined) {
    try { fd = openSync(lock, 'wx'); } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      try { if (Date.now() - statSync(lock).mtimeMs > staleMs) { unlinkSync(lock); continue; } } catch { continue; }
      if (Date.now() - t0 > timeoutMs) throw new EvidenceError('LOCK_TIMEOUT', `chờ khoá history.lock quá ${timeoutMs} ms`);
      sleepSync(5 + Math.floor(Math.random() * 20));
    }
  }
  try { writeSync(fd, String(process.pid)); return fn(); } finally { closeSync(fd); try { unlinkSync(lock); } catch { /* đã gỡ */ } }
}

/**
 * Mở lượt: tạo thư mục (không đệ quy ở bậc cuối ⇒ trùng mã là lỗi) + running.json.
 * @bizcity-role TST
 */
export function beginRun(root: string, info: { run_id: string; started_at: string; kind: string; scope: { mode: string; name?: string } }): string {
  const dir = runDir(root, info.run_id);
  mkdirSync(path.join(root, 'runs'), { recursive: true });
  try { mkdirSync(dir); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new EvidenceError('DUPLICATE_RUN_ID', info.run_id);
    throw e;
  }
  writeOnce(path.join(dir, 'running.json'), `${JSON.stringify({ status: 'RUNNING', ...info, pid: process.pid, host: hostTag() })}\n`);
  return dir;
}

/**
 * Ghi một artifact (đã lọc) vào lượt đang mở. Trả mục artifact cho manifest.
 * @bizcity-role TST
 */
export function addArtifact(root: string, runId: string, rel: string, data: string | Buffer, opts: { media_type: string; visibility?: Artifact['visibility'] }): Artifact {
  const stored = `artifacts/${rel}`;
  if (!REL_PATH_RE.test(rel) || !REL_PATH_RE.test(stored)) throw new EvidenceError('BAD_ARTIFACT_PATH', rel);
  const file = path.join(runDir(root, runId), stored);
  mkdirSync(path.dirname(file), { recursive: true });
  writeOnce(file, data);
  const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  return { path: stored, media_type: opts.media_type, sha256: sha256Of(buf), bytes: buf.length, visibility: opts.visibility ?? 'private', availability: 'present' };
}

/**
 * A problem found when verifying an evidence run: code, level (error, unavailable or warn) and message.
 * @bizcity-role TST CTR
 */
export interface Problem { code: string; level: 'error' | 'unavailable' | 'warn'; message: string }

/** Kiểm một artifact trên đĩa: đường dẫn trong thư mục lượt, không symlink, băm + cỡ khớp. Mất tệp ⇒ `unavailable` (không phải giả mạo). */
export function checkArtifactFile(dir: string, a: Artifact): Problem | null {
  if (!REL_PATH_RE.test(a.path)) return { code: 'PATH_TRAVERSAL', level: 'error', message: `${a.path}: đường dẫn không hợp lệ` };
  const file = path.resolve(dir, a.path);
  const rel = path.relative(dir, file);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return { code: 'PATH_TRAVERSAL', level: 'error', message: `${a.path}: thoát khỏi thư mục lượt` };
  let st;
  try { st = lstatSync(file); } catch { return { code: 'ARTIFACT_UNAVAILABLE', level: 'unavailable', message: `${a.path}: không còn trên đĩa (unavailable)` }; }
  if (st.isSymbolicLink()) return { code: 'SYMLINK', level: 'error', message: `${a.path}: là symlink — không chấp nhận` };
  // thư mục cha có thể là symlink / junction trỏ ra ngoài
  const real = realpathSync(file); const realDir = realpathSync(dir);
  const r2 = path.relative(realDir, real);
  if (r2.startsWith('..') || path.isAbsolute(r2)) return { code: 'SYMLINK', level: 'error', message: `${a.path}: thực chất nằm ngoài thư mục lượt` };
  const buf = readFileSync(file);
  if (buf.length !== a.bytes || sha256Of(buf) !== a.sha256) return { code: 'ARTIFACT_TAMPERED', level: 'error', message: `${a.path}: băm / cỡ không khớp manifest` };
  return null;
}

function relationsMustExist(root: string, m: Manifest): void {
  for (const k of RELATION_KEYS) {
    const id = m.relations?.[k];
    if (!id) continue;
    if (!RUN_ID_RE.test(id) || !existsSync(path.join(root, 'runs', id, 'manifest.json'))) throw new EvidenceError('RELATION_UNKNOWN', `relations.${k} = ${id} không có trong sổ`);
  }
}

/**
 * Result of `commitRun`: the manifest path, its hash and whether the history index was updated.
 * @bizcity-role TST CTR
 */
export interface CommitResult { manifestPath: string; manifest_sha256: string; history: 'ok' | string }

/**
 * Chốt lượt: bộ kiểm khuôn phải rỗng lỗi, artifact khớp đĩa, quan hệ trỏ lượt có thật; rồi ghi-một-lần manifest và thêm dòng chỉ mục.
 * @bizcity-role TST
 */
export function commitRun(root: string, manifest: Manifest): CommitResult {
  const errs = checkRun(manifest);
  if (errs.length) throw new EvidenceError('INVALID_MANIFEST', errs.map((e) => `${e.rule} ${e.message}`).join('; '));
  const dir = runDir(root, manifest.run_id);
  if (!existsSync(dir)) throw new EvidenceError('RUN_NOT_OPEN', `chưa mở lượt ${manifest.run_id}`);
  for (const a of (manifest.artifacts ?? []) as Artifact[]) { const p = checkArtifactFile(dir, a); if (p) throw new EvidenceError(p.code, p.message); }
  relationsMustExist(root, manifest);
  const text = `${JSON.stringify(manifest, null, 2)}\n`;
  const manifestPath = path.join(dir, 'manifest.json');
  writeOnce(manifestPath, text);
  try { unlinkSync(path.join(dir, 'running.json')); } catch { /* lượt nhập không có */ }
  const manifest_sha256 = sha256Of(text);
  let history: CommitResult['history'] = 'ok';
  try { appendHistory(root, historyEntry(manifest, manifest_sha256)); } catch (e) { history = (e as Error).message; }
  return { manifestPath, manifest_sha256, history };
}

export function historyEntry(m: Manifest, manifest_sha256: string): HistoryEntry {
  return {
    run_id: m.run_id, kind: m.kind, scope: { mode: m.scope.mode, ...(m.scope.name ? { name: m.scope.name } : {}) }, status: m.status,
    ...(m.started_at ? { started_at: m.started_at } : {}), ...(m.finished_at ? { finished_at: m.finished_at } : {}), commit: m.source?.commit ?? null, manifest_sha256,
  };
}

/**
 * Append one entry to the evidence history index under a file lock, with fsync.
 * @bizcity-role TST
 */
export function appendHistory(root: string, entry: HistoryEntry): void {
  withLock(root, () => {
    const fd = openSync(path.join(root, 'history.jsonl'), 'a');
    try { writeSync(fd, `${JSON.stringify(entry)}\n`); fsyncSync(fd); } finally { closeSync(fd); }
  });
}

/**
 * Đọc chỉ mục; dòng hỏng được đếm, không làm sập.
 * @bizcity-role TST
 */
export function readHistory(root: string): { entries: HistoryEntry[]; broken: number } {
  const f = path.join(root, 'history.jsonl');
  if (!existsSync(f)) return { entries: [], broken: 0 };
  const entries: HistoryEntry[] = []; let broken = 0;
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { const e = JSON.parse(line) as HistoryEntry; if (RUN_ID_RE.test(e.run_id) && e.manifest_sha256) entries.push(e); else broken++; } catch { broken++; }
  }
  return { entries, broken };
}

function runIds(root: string): string[] {
  const d = path.join(root, 'runs');
  return existsSync(d) ? readdirSync(d).filter((n) => RUN_ID_RE.test(n)).sort() : [];
}

/**
 * Dựng lại history.jsonl từ manifest (thay nguyên tử bằng rename). Lượt gốc không bao giờ mất vì chỉ mục hỏng.
 * @bizcity-role TST
 */
export function rebuildHistory(root: string): number {
  return withLock(root, () => {
    const lines: string[] = [];
    for (const id of runIds(root)) {
      const f = path.join(root, 'runs', id, 'manifest.json');
      if (!existsSync(f)) continue;
      const text = readFileSync(f, 'utf8');
      try { lines.push(JSON.stringify(historyEntry(JSON.parse(text) as Manifest, sha256Of(text)))); } catch { /* manifest hỏng: verify báo */ }
    }
    const tmp = path.join(root, `history.jsonl.tmp-${process.pid}`);
    const fd = openSync(tmp, 'w');
    try { writeSync(fd, lines.map((l) => `${l}\n`).join('')); fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(tmp, path.join(root, 'history.jsonl'));
    return lines.length;
  });
}

function pidAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}

/**
 * State of one run in the evidence store: committed, running, aborted or broken, with its manifest if any.
 * @bizcity-role TST CTR
 */
export interface RunInfo { run_id: string; state: 'COMMITTED' | 'RUNNING' | 'ABORTED' | 'BROKEN'; status: string; manifest?: Manifest; problem?: string }

/**
 * Mọi lượt trong sổ. Không có manifest: tiến trình còn sống trên máy này ⇒ RUNNING; không thì ABORTED (suy ra, D3).
 * @bizcity-role TST
 */
export function listRuns(root: string): RunInfo[] {
  const out: RunInfo[] = [];
  for (const id of runIds(root)) {
    const dir = path.join(root, 'runs', id);
    const mf = path.join(dir, 'manifest.json');
    if (existsSync(mf)) {
      try { const m = JSON.parse(readFileSync(mf, 'utf8')) as Manifest; out.push({ run_id: id, state: 'COMMITTED', status: m.status, manifest: m }); } catch { out.push({ run_id: id, state: 'BROKEN', status: 'UNKNOWN', problem: 'manifest.json không đọc được' }); }
      continue;
    }
    const rf = path.join(dir, 'running.json');
    if (existsSync(rf)) {
      let r: { pid?: number; host?: string } = {};
      try { r = JSON.parse(readFileSync(rf, 'utf8')); } catch { /* hỏng ⇒ coi như mất */ }
      const alive = r.host === hostTag() && typeof r.pid === 'number' && pidAlive(r.pid);
      out.push(alive ? { run_id: id, state: 'RUNNING', status: 'RUNNING' } : { run_id: id, state: 'ABORTED', status: 'ABORTED', problem: 'có running.json, không có manifest, tiến trình không còn' });
      continue;
    }
    out.push({ run_id: id, state: 'BROKEN', status: 'UNKNOWN', problem: 'thư mục lượt rỗng' });
  }
  return out;
}

/**
 * Lượt mới nhất đã chốt theo kind + phạm vi. `mode: 'full'` không bao giờ trả lượt partial (EL-AT-04).
 * @bizcity-role TST
 */
export function latestRun(root: string, q: { kind: string; mode?: 'full' | 'partial'; name?: string; status?: string }): Manifest | null {
  const mode = q.mode ?? 'full';
  const hits = listRuns(root)
    .filter((r) => r.state === 'COMMITTED' && r.manifest && r.manifest.kind === q.kind && r.manifest.scope?.mode === mode && (q.name === undefined || r.manifest.scope?.name === q.name) && (q.status === undefined || r.status === q.status))
    .map((r) => r.manifest as Manifest);
  return hits.length ? (hits[hits.length - 1] as Manifest) : null; // run_id sắp theo giờ bắt đầu
}

/**
 * Kiểm thư mục một lượt (không cần chỉ mục): manifest đúng khuôn, đúng mã, không symlink, artifact khớp.
 * @bizcity-role TST
 */
export function verifyRunDir(dir: string, expectId?: string): { manifest?: Manifest; manifestText?: string; problems: Problem[] } {
  const problems: Problem[] = [];
  const mf = path.join(dir, 'manifest.json');
  if (!existsSync(mf)) return { problems: [{ code: 'NOT_COMMITTED', level: 'error', message: 'không có manifest.json (lượt dang dở / bị dừng)' }] };
  if (lstatSync(mf).isSymbolicLink()) return { problems: [{ code: 'SYMLINK', level: 'error', message: 'manifest.json là symlink' }] };
  const manifestText = readFileSync(mf, 'utf8');
  let m: Manifest;
  try { m = JSON.parse(manifestText) as Manifest; } catch { return { problems: [{ code: 'INVALID_MANIFEST', level: 'error', message: 'manifest.json không phải JSON' }] }; }
  for (const e of checkRun(m)) problems.push({ code: 'INVALID_MANIFEST', level: 'error', message: `${e.rule} ${e.message}` });
  if (expectId && m.run_id !== expectId) problems.push({ code: 'ID_MISMATCH', level: 'error', message: `thư mục ${expectId} chứa run_id ${m.run_id}` });
  for (const a of (Array.isArray(m.artifacts) ? m.artifacts : []) as Artifact[]) { const p = checkArtifactFile(dir, a); if (p) problems.push(p); }
  return { manifest: m, manifestText, problems };
}

/**
 * Kiểm một lượt trong sổ, đối chiếu cả băm manifest trong chỉ mục (sửa tay manifest ⇒ MANIFEST_TAMPERED).
 * @bizcity-role TST
 */
export function verifyRun(root: string, id: string): { ok: boolean; complete: boolean; problems: Problem[] } {
  const dir = runDir(root, id);
  const { manifestText, problems } = existsSync(dir) ? verifyRunDir(dir, id) : { manifestText: undefined, problems: [{ code: 'NOT_FOUND', level: 'error' as const, message: `không có lượt ${id}` }] };
  if (manifestText !== undefined) {
    const h = readHistory(root).entries.filter((e) => e.run_id === id);
    if (!h.length) problems.push({ code: 'NOT_INDEXED', level: 'warn', message: 'chưa có trong history.jsonl (chạy rebuild)' });
    else if (!h.some((e) => e.manifest_sha256 === sha256Of(manifestText))) problems.push({ code: 'MANIFEST_TAMPERED', level: 'error', message: 'băm manifest khác chỉ mục — manifest bị sửa sau khi chốt' });
  }
  return { ok: !problems.some((p) => p.level === 'error'), complete: !problems.some((p) => p.level === 'unavailable'), problems };
}

/**
 * Nhập một lượt từ thư mục khác (máy / worktree khác). Cùng mã + cùng băm ⇒ không làm gì (idempotent); cùng mã khác băm ⇒ chặn.
 * @bizcity-role TST
 */
export function importRun(root: string, srcDir: string): { run_id: string; imported: boolean } {
  const { manifest, manifestText, problems } = verifyRunDir(srcDir);
  const bad = problems.filter((p) => p.level !== 'warn');
  if (!manifest || !manifestText || bad.length) throw new EvidenceError('IMPORT_REJECTED', bad.map((p) => `${p.code} ${p.message}`).join('; ') || 'không đọc được');
  const id = manifest.run_id;
  const dest = runDir(root, id);
  const destMf = path.join(dest, 'manifest.json');
  if (existsSync(destMf)) {
    if (sha256Of(readFileSync(destMf, 'utf8')) === sha256Of(manifestText)) return { run_id: id, imported: false };
    throw new EvidenceError('DUPLICATE_ID_DIFFERENT', `${id} đã có trong sổ với nội dung khác`);
  }
  if (existsSync(dest)) throw new EvidenceError('DUPLICATE_RUN_ID', `${id} đang dang dở trong sổ`);
  relationsMustExist(root, manifest);
  const stage = path.join(root, 'runs', `.import-${randomBytes(6).toString('hex')}`);
  mkdirSync(stage, { recursive: true });
  try {
    for (const a of (manifest.artifacts ?? []) as Artifact[]) {
      const from = path.join(srcDir, a.path);
      if (!existsSync(from)) continue; // không có ⇒ verify báo unavailable, không bịa
      const to = path.join(stage, a.path);
      mkdirSync(path.dirname(to), { recursive: true });
      copyFileSync(from, to);
    }
    writeOnce(path.join(stage, 'manifest.json'), manifestText);
    renameSync(stage, dest);
  } catch (e) { rmSync(stage, { recursive: true, force: true }); throw e; }
  appendHistory(root, historyEntry(manifest, sha256Of(manifestText)));
  return { run_id: id, imported: true };
}

/**
 * Ghim một lượt (gói phát hành) — gc không đụng. Ghim lại là không làm gì.
 * @bizcity-role TST
 */
export function pinRun(root: string, id: string, reason: string): void {
  if (!existsSync(path.join(runDir(root, id), 'manifest.json'))) throw new EvidenceError('NOT_FOUND', `không có lượt đã chốt ${id}`);
  mkdirSync(path.join(root, 'pins'), { recursive: true });
  try { writeOnce(path.join(root, 'pins', `${id}.json`), `${JSON.stringify({ run_id: id, reason, pinned_at: new Date().toISOString() })}\n`); } catch (e) {
    if (!(e instanceof EvidenceError && e.code === 'ALREADY_COMMITTED')) throw e;
  }
}
/**
 * Whether an evidence run is pinned, so garbage collection keeps its artifacts.
 * @bizcity-role TST
 */
export const isPinned = (root: string, id: string): boolean => existsSync(path.join(root, 'pins', `${id}.json`));

/**
 * Hạn giữ: xoá artifacts/ của lượt cũ hơn N ngày, chưa ghim. Manifest và chỉ mục giữ nguyên (lịch sử không mất); verify sau đó báo unavailable.
 * @bizcity-role TST
 */
export function gc(root: string, opt: { olderThanDays: number; dryRun?: boolean; now?: Date }): { run_id: string; bytes: number; removed: boolean }[] {
  if (!(opt.olderThanDays >= 0)) throw new EvidenceError('BAD_ARG', 'olderThanDays phải ≥ 0');
  const cutoff = (opt.now ?? new Date()).getTime() - opt.olderThanDays * 86_400_000;
  const out: { run_id: string; bytes: number; removed: boolean }[] = [];
  for (const r of listRuns(root)) {
    if (r.state !== 'COMMITTED' || !r.manifest?.started_at || Date.parse(r.manifest.started_at) >= cutoff || isPinned(root, r.run_id)) continue;
    const art = path.join(root, 'runs', r.run_id, 'artifacts');
    if (!existsSync(art)) continue;
    let bytes = 0;
    const walk = (d: string): void => { for (const n of readdirSync(d)) { const p = path.join(d, n); const s = lstatSync(p); if (s.isDirectory()) walk(p); else bytes += s.size; } };
    walk(art);
    if (!opt.dryRun) rmSync(art, { recursive: true, force: true });
    out.push({ run_id: r.run_id, bytes, removed: !opt.dryRun });
  }
  return out;
}
