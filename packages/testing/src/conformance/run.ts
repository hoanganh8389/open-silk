// @bizcity-layer P testing
// [2026-12-12 01:07 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-12-11 05:31 PM Johnny Chu - Chu Hoàng Anh] S046-6 — chạy bộ check + phán trạng thái + cập nhật baseline (bánh cóc), rút từ open-ketoan tests/conformance/selfcheck.mjs
/**
 * Một lời gọi: tìm check trong các thư mục app chỉ định ⇒ selfcheck chạy song song trên worker, diagnostics chạy ở luồng chính
 * (cần CSDL; không có ⇒ bỏ qua, check `planned` vẫn chạy) ⇒ phán từng check theo baseline ⇒ tổng kết + mã thoát.
 * Lõi không biết check nào của app: app giữ check, baseline và mô-đun ngữ cảnh của mình.
 */
import fs from 'node:fs';
import path from 'node:path';
import { applyBaseline, addedDebts, buildBaseline, countDebts } from './baseline.js';
import { buildContext } from './context.js';
import { discoverChecks, type CheckDir } from './discover.js';
import { runPool, type PoolResult } from './pool.js';
import type { Baseline, DiscoveredCheck, Enforce, JudgedCheck, Status } from './types.js';

/**
 * Options for `runChecks`: root, check directories, baseline file, context module, mode and filters.
 * @bizcity-role TST CTR
 */
export interface RunOptions {
  /** Gốc đang bị kiểm (đường dẫn tương đối trong kết quả tính từ đây). */
  root: string;
  /** Thư mục chứa `*.check.mjs` / `*.diag.mjs`. */
  dirs: CheckDir[];
  /** Tệp baseline (`bizcity_check_baseline@1`); thiếu tệp ⇒ mọi phát hiện là mới. */
  baselineFile?: string;
  /** Mô-đun ngữ cảnh của app: đường dẫn tệp hoặc URL file:// xuất `createContext(base)`. */
  contextModule?: string;
  mode?: string;
  args?: Record<string, unknown>;
  /** Chỉ chạy các id này (lần chạy một phần: không dùng để cập nhật baseline). */
  only?: string[];
  lane?: 'selfcheck' | 'diagnostics' | 'all';
  /** Diagnostics: có CSDL không và vì sao không. */
  db?: { available: boolean; reason?: string; handle?: unknown };
  jobs?: number;
  timeoutMs?: number;
  /** Nợ đã hết mà baseline chưa dọn cũng tính KHÔNG ĐẠT (CI dùng). */
  strict?: boolean;
}

/**
 * Report of a check run (`bizcity_check_result@1`): judged checks, counts per status, fixed debts and the exit code.
 * @bizcity-role TST CTR
 */
export interface RunReport {
  contract: 'bizcity_check_result@1';
  results: JudgedCheck[];
  counts: Record<Status, number>;
  /** Mục baseline đã sửa mà chưa dọn. */
  fixed: number;
  partial: boolean;
  /** 0 đạt · 1 có check fail / error (hoặc strict mà còn mục đã sửa chưa dọn). */
  exitCode: 0 | 1;
}

const toUrl = (m: string | undefined): string | undefined => (m === undefined ? undefined : /^file:/.test(m) ? m : new URL(`file:///${path.resolve(m).split(path.sep).join('/').replace(/^\/+/, '')}`).href);

/**
 * Đọc baseline; thiếu tệp ⇒ null; sai `contract` ⇒ lỗi.
 * @bizcity-role TST
 */
export function readBaseline(file: string | undefined): Baseline | null {
  if (!file || !fs.existsSync(file)) return null;
  const b = JSON.parse(fs.readFileSync(file, 'utf8')) as Baseline;
  if (b.contract !== 'bizcity_check_baseline@1') throw new Error(`${file}: contract phải là bizcity_check_baseline@1`);
  return b;
}

/**
 * Chạy bộ check của app và phán từng check theo baseline; `exitCode` 1 khi có fail / error (hoặc strict còn nợ đã sửa chưa dọn).
 * @bizcity-role TST
 */
export async function runChecks(o: RunOptions): Promise<RunReport> {
  const base = baseOf(o);
  const checks = selectChecks(await discoverChecks(o.dirs), o);
  const self = checks.filter((c) => c.lane === 'selfcheck');
  const selfP = runPool(self.map((c) => ({ file: c.file, id: c.id, ...base })), { size: o.jobs ?? 4, timeoutMs: o.timeoutMs ?? 120_000 })
    .then((rs) => rs.map((r, i) => ({ check: self[i]!, ...r })));
  const diagP = runDiagnostics(checks.filter((c) => c.lane === 'diagnostics'), base, o.db);
  const raw = [...await selfP, ...await diagP];
  const baseline = readBaseline(o.baselineFile);
  return summarize(raw.map((x) => judge(x, baseline, base.root)), o);
}

/** Gốc tuyệt đối, chế độ, tham số và mô-đun ngữ cảnh (URL) — mặc định của một lần chạy. */
function baseOf(o: RunOptions): { root: string; mode: string; args: Record<string, unknown>; contextModule?: string } {
  const contextModule = toUrl(o.contextModule);
  return { root: path.resolve(o.root), mode: o.mode ?? 'repo', args: o.args ?? {}, ...(contextModule ? { contextModule } : {}) };
}

/** Đếm trạng thái, nợ đã sửa chưa dọn, lần chạy một phần và mã thoát. */
function summarize(results: JudgedCheck[], o: Pick<RunOptions, 'only' | 'lane' | 'strict'>): RunReport {
  const counts = { pass: 0, debt: 0, warn: 0, fail: 0, error: 0, planned: 0, skip: 0 } as Record<Status, number>;
  for (const r of results) counts[r.status] += 1;
  const fixed = results.reduce((a, r) => a + r.fixed.length, 0);
  const partial = !!o.only?.length || (o.lane !== undefined && o.lane !== 'all');
  const red = counts.fail + counts.error > 0 || (!!o.strict && fixed > 0);
  return { contract: 'bizcity_check_result@1', results, counts, fixed, partial, exitCode: red ? 1 : 0 };
}

// [2026-12-11 06:09 PM Johnny Chu - Chu Hoàng Anh] S046-6 / T09 — tách hàm cho dưới ngưỡng độ phức tạp (lean code), không đổi hành vi
/** Lọc theo `only` (id lạ ⇒ lỗi) và `lane`. */
function selectChecks(all: DiscoveredCheck[], o: Pick<RunOptions, 'only' | 'lane'>): DiscoveredCheck[] {
  let checks = all;
  if (o.only?.length) {
    const unknown = o.only.filter((id) => !all.some((c) => c.id === id));
    if (unknown.length) throw new Error(`không có check: ${unknown.join(', ')}`);
    const want = new Set(o.only);
    checks = checks.filter((c) => want.has(c.id));
  }
  return o.lane && o.lane !== 'all' ? checks.filter((c) => c.lane === o.lane) : checks;
}

type RawResult = { check: DiscoveredCheck; skip?: string } & Partial<PoolResult>;

/** Diagnostics chạy ở luồng chính (I/O CSDL); không có CSDL ⇒ bỏ qua, check `planned` vẫn chạy để đo độ sẵn sàng. */
async function runDiagnostics(diag: DiscoveredCheck[], base: { root: string; mode: string; args: Record<string, unknown>; contextModule?: string }, dbOpt: RunOptions['db']): Promise<RawResult[]> {
  if (!diag.length) return [];
  const db = dbOpt ?? { available: false, reason: 'không có CSDL' };
  const ctx = await buildContext({ ...base, db: db.handle });
  return Promise.all(diag.map((check) => (db.available || check.enforce === 'planned' ? runOne(check, ctx) : { check, ok: true, skip: db.reason ?? 'không có CSDL', ms: 0 })));
}

async function runOne(check: DiscoveredCheck, ctx: unknown): Promise<RawResult> {
  const t = Date.now();
  try { return { check, ok: true, result: await check.run(ctx), ms: Date.now() - t }; } catch (e) { return { check, ok: false, error: String((e as Error)?.message ?? e), ms: Date.now() - t }; }
}

/**
 * Gắn trạng thái: pass / debt / warn / fail / error / planned / skip.
 * @bizcity-role TST
 */
export function judge(x: { check: DiscoveredCheck; ok?: boolean; result?: any; error?: string; skip?: string; ms?: number }, baseline: Baseline | null, root: string): JudgedCheck {
  const r = recordOf(x.check, root, x.ms ?? 0);
  if (x.skip) return { ...r, status: 'skip', skip: x.skip };
  if (!x.ok) return { ...r, status: 'error', error: x.error ?? 'lỗi không rõ' };
  takeResult(r, x.result ?? {});
  if (r.enforce === 'planned') return { ...r, status: 'planned' };
  markKnown(r, baseline);
  return { ...r, status: statusOf(r.findings, r.enforce) };
}

/** Bản ghi rỗng của một check (enforce mặc định `error`, tệp tương đối dấu /). */
function recordOf(check: DiscoveredCheck, root: string, ms: number): JudgedCheck {
  const enforce: Enforce = (check.enforce as Enforce | undefined) ?? 'error';
  return { id: check.id, title: check.title, lane: check.lane, enforce, file: path.relative(root, check.file).split(path.sep).join('/'), status: 'pass', ms, examined: 0, findings: [], notes: [], fixed: [] };
}

/** Selfcheck: so baseline (gắn known + fixed). Diagnostics: không baseline; xét 0 dòng ⇒ ghi chú "đạt rỗng". */
function markKnown(r: JudgedCheck, baseline: Baseline | null): void {
  if (r.lane === 'selfcheck') { r.fixed = applyBaseline(r.id, r.findings, baseline).fixed; return; }
  for (const f of r.findings) f.known = false;
  if (!r.examined && !r.findings.length) r.notes.push('CSDL không có dòng nào để xét — đạt rỗng, chưa chứng minh gì');
}

/** Chép kết quả thô của check vào bản ghi (kiểu sai ⇒ rỗng). */
function takeResult(r: JudgedCheck, res: any): void {
  r.examined = Number(res.examined ?? 0);
  r.findings = Array.isArray(res.findings) ? res.findings : [];
  r.notes = Array.isArray(res.notes) ? res.notes : [];
  if (res.metrics !== undefined) r.metrics = res.metrics;
}

/** Không phát hiện ⇒ pass; info ⇒ warn; có phát hiện mới ⇒ fail; chỉ nợ đã biết ⇒ debt. */
function statusOf(findings: JudgedCheck['findings'], enforce: Enforce): Status {
  if (!findings.length) return 'pass';
  if (enforce === 'info') return 'warn';
  return findings.some((f) => !f.known) ? 'fail' : 'debt';
}

/**
 * Ghi baseline từ một lần chạy ĐỦ (không `only` / `lane`). Bánh cóc: thêm nợ mới bị từ chối trừ khi `allowIncrease`
 * (khi đó người duyệt phải điền `why` / `ref` trong PR). Trả số nợ trước / sau và các nợ thêm.
 * @bizcity-role TST
 */
export function updateBaseline(report: RunReport, file: string, { allowIncrease = false, today }: { allowIncrease?: boolean; today?: string } = {}): { before: number; after: number; added: Array<{ check: string; fp: string }> } {
  if (report.partial) throw new Error('cập nhật baseline cần một lần chạy đủ mọi check (bỏ only / lane)');
  if (report.counts.error > 0) throw new Error('có check lỗi — sửa trước khi cập nhật baseline (check lỗi không có phát hiện nên sẽ xoá nợ của nó)');
  const previous = readBaseline(file);
  const next = buildBaseline(report.results, previous, today);
  const added = addedDebts(previous, next);
  if (added.length && !allowIncrease) {
    throw new Error(`baseline chỉ được bớt: ${added.length} nợ mới (${added.slice(0, 3).map((a) => a.fp).join('; ')}${added.length > 3 ? '; …' : ''}) — sửa, hoặc cho phép tăng có người duyệt`);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(next, null, 2) + '\n');
  return { before: countDebts(previous), after: countDebts(next), added };
}
