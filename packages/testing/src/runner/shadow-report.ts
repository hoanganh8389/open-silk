// @bizcity-layer T testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-19 10:19 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7a — tổng hợp chọn bóng từ CHÍNH sổ bằng chứng (không sổ thứ hai): lượt nào được tính,
//   bao nhiêu tệp đỏ, đề xuất sót tệp nào. Không có tệp đỏ ⇒ tỉ lệ sót là null (UNKNOWN), không phải 0.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { listRuns, runDir, verifyRun, type Manifest } from '../evidence/index.js';
import type { BatchResult, Problem } from './aggregate.js';
import type { PlanShadow } from './plan-memory.js';
import type { TestPlan } from './plan.js';
import type { FileOutcome } from './report.js';
import { shadowOutcome } from './shadow.js';

/** Why a run counts, or does not, as a measurement of the selection. */
export type ShadowUse = 'counted' | 'no_impact' | 'fallback_full' | 'not_confident' | 'incomplete' | 'bad_evidence';

/** A failing file the proposal would have deferred; `retry` is its status in a later --retry-of run, null when none. */
export interface ShadowMiss { file: string; retry: 'PASS' | 'FAIL' | null }

/** One full run that carried a shadow selection. */
export interface ShadowRun {
  run_id: string; commit: string | null; dirty: boolean | null; since_commit: string; use: ShadowUse;
  changed: number; proposed: number; planned: number; failed: string[]; missed: ShadowMiss[];
}

// [2026-12-19 11:04 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7c — mỗi lượt --select ghép với lượt đủ cùng commit sạch trong 24 giờ; tệp hoãn mà đỏ ở lượt đủ = sót thật
/** One --select run and the full run that checks it; `control` is null until there is one. */
export interface SelectRun { run_id: string; commit: string | null; ran: number; deferred: number; control: string | null; missed: string[] }

/**
 * Selection measured over a ledger. Only `counted` runs enter the totals.
 * @bizcity-role TST CTR
 */
export interface ShadowReport {
  runs: ShadowRun[];
  selects: SelectRun[];
  /** Recorded shadow runs whose plan or results can no longer be read. */
  unreadable: number;
  counted: number;
  /** Distinct (since, commit) pairs among the counted runs on a clean tree. */
  changes: number;
  /** Mean share of the planned files the proposal would run; null without a counted run. */
  proposed_share: number | null;
  failing: number; missed: number;
  /** Part of `missed` that passed when rerun at the same commit: likely flaky, still counted as missed. */
  missed_passed_on_retry: number;
  /** missed / failing; null (unknown) when no counted run had a failing file. */
  missed_rate: number | null;
}

interface Read { manifest: Manifest; plan: TestPlan; batches: BatchResult[]; problems: Problem[] }

function read(root: string, manifest: Manifest): Read | null {
  const json = <X>(name: string): X => JSON.parse(readFileSync(path.join(runDir(root, manifest.run_id), 'artifacts', name), 'utf8')) as X;
  try { return { manifest, plan: json<TestPlan>('plan.json'), ...json<{ batches: BatchResult[]; problems: Problem[] }>('aggregate.json') }; } catch { return null; }
}

const outcomes = (r: Read): FileOutcome[] => r.batches.flatMap((b) => b.files ?? []);

// mọi tệp trong kế hoạch phải chạy THẬT trong lượt này và nguồn không đổi giữa chừng; thiếu một tệp ⇒ không biết nó có đỏ không
function ranEverything(r: Read): boolean {
  const ran = new Set(r.batches.filter((b) => !b.reused_from).flatMap((b) => b.files ?? []).filter((f) => !f.notRun).map((f) => f.file));
  return r.plan.files.every((f) => ran.has(f)) && !r.problems.some((p) => p.code === 'SOURCE_CHANGED');
}

function useOf(root: string, r: Read, s: PlanShadow): ShadowUse {
  const rules: [boolean, ShadowUse][] = [
    [verifyRun(root, r.manifest.run_id).problems.some((p) => p.level !== 'warn'), 'bad_evidence'],
    [!s.analyzer, 'no_impact'], [s.fallback === 'full', 'fallback_full'], [!s.confident, 'not_confident'], [!ranEverything(r), 'incomplete'],
  ];
  return rules.find(([hit]) => hit)?.[1] ?? 'counted';
}

function retryOf(file: string, retries: Read[]): ShadowMiss['retry'] {
  const seen = retries.flatMap(outcomes).filter((f) => f.file === file);
  if (!seen.length) return null;
  return seen.some((f) => f.failed) ? 'FAIL' : 'PASS';
}

function rowOf(root: string, r: Read, s: PlanShadow, retries: Read[]): ShadowRun {
  const out = shadowOutcome(s, outcomes(r));
  return {
    run_id: r.manifest.run_id, commit: r.plan.source.commit, dirty: r.plan.source.dirty, since_commit: s.since_commit, use: useOf(root, r, s),
    changed: s.changed.length, proposed: s.impacted.length, planned: r.plan.files.length,
    failed: [...out.caught, ...out.missed].sort(), missed: out.missed.map((file) => ({ file, retry: retryOf(file, retries) })),
  };
}

const DAY_MS = 86_400_000;
const near = (a: Read, b: Read): boolean => Math.abs(Date.parse(a.manifest.started_at ?? '') - Date.parse(b.manifest.started_at ?? '')) <= DAY_MS;
const isControl = (r: Read): boolean => r.plan.scope === 'full' && r.plan.source.dirty === false && ranEverything(r);

function selectRow(r: Read, controls: Read[]): SelectRun {
  const { commit, dirty } = r.plan.source;
  const deferred = new Set(r.plan.deferred);
  const mine = dirty === false ? controls.filter((c) => c.plan.source.commit === commit && near(c, r)) : [];
  const missed = mine.flatMap(outcomes).filter((f) => f.failed && deferred.has(f.file)).map((f) => f.file);
  return { run_id: r.manifest.run_id, commit, ran: r.plan.files.length, deferred: deferred.size, control: mine[0]?.manifest.run_id ?? null, missed: [...new Set(missed)].sort() };
}

/**
 * Summarise every shadow run of a ledger.
 * @bizcity-role TST
 * @bizcity-use Khi cần biết chọn test theo thay đổi (test impact selection) có bỏ sót hồi quy không, đo trên các lượt chạy đủ.
 */
export function shadowReport(root: string): ShadowReport {
  const mine = listRuns(root).flatMap(({ manifest: m }) => (m?.runner === 'bizcity-test' ? [m] : []));
  const all = mine.flatMap((m) => read(root, m) ?? []);
  const lost = mine.filter((m) => m.recipe?.command?.includes('--shadow-since') && !all.some((r) => r.manifest === m));
  const retriesOf = (id: string): Read[] => all.filter((r) => r.manifest.relations?.retry_of === id);
  const runs = all.filter((r) => r.plan.shadow && r.plan.scope === 'full').map((r) => rowOf(root, r, r.plan.shadow!, retriesOf(r.manifest.run_id)));
  runs.sort((a, b) => (a.run_id < b.run_id ? -1 : 1));
  const counted = runs.filter((r) => r.use === 'counted');
  const sum = (f: (r: ShadowRun) => number): number => counted.reduce((n, r) => n + f(r), 0);
  const rate = (a: number, b: number): number | null => (b ? Math.round((a / b) * 1000) / 1000 : null);
  const failing = sum((r) => r.failed.length);
  const missed = sum((r) => r.missed.length);
  return {
    runs, selects: all.filter((r) => r.plan.deferred).map((r) => selectRow(r, all.filter(isControl))), unreadable: lost.length, counted: counted.length, changes: new Set(counted.filter((r) => r.dirty === false).map((r) => `${r.since_commit}..${r.commit}`)).size,
    proposed_share: rate(sum((r) => r.proposed), sum((r) => r.planned)), failing, missed,
    missed_passed_on_retry: sum((r) => r.missed.filter((m) => m.retry === 'PASS').length), missed_rate: rate(missed, failing),
  };
}
