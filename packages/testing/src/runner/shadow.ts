// @bizcity-layer T testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-18 01:29 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-2 — Adaptive Test Memory bước (b): chọn bóng — Trust Silk đề xuất tệp bị ảnh hưởng / có thể hoãn, nhưng lượt vẫn chạy đủ để đối chiếu; không bỏ tệp nào
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { canonicalJson, sha256Of } from '../evidence/index.js';
import type { ShadowIgnore } from './config.js';
import type { FileOutcome } from './report.js';
import type { ImpactedFile, PlanShadow, TrustSilkSource } from './plan-memory.js';
import type { ImpactResult } from './impact.js';

export type { ImpactedFile, PlanShadow } from './plan-memory.js';

/**
 * Files changed between the merge base of `since` and HEAD, plus uncommitted changes, relative to the repo root.
 * @bizcity-role TST
 */
export function changedFiles(repoRoot: string, since: string): { commit: string; files: string[]; pinOnly: string[] } {
  const git = (...args: string[]): string => {
    const p = spawnSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8', windowsHide: true });
    if (p.status !== 0) throw new Error(`shadow: git ${args[0]} failed: ${(p.stderr || '').trim().slice(0, 200)}`);
    return p.stdout;
  };
  const commit = git('merge-base', since, 'HEAD').trim();
  const lines = [git('diff', '--name-only', commit), git('ls-files', '--others', '--exclude-standard')].join('\n');
  const files = [...new Set(lines.split(/\r?\n/).map((l) => l.trim().replace(/\\/g, '/')).filter(Boolean))].sort();
  return { commit, files, pinOnly: files.filter((f) => f.endsWith('.silk.md') && pinOnlyChange(repoRoot, commit, f)) };
}

// [2026-12-18 01:49 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-3 — Silk tái tạo chỉ để ghim commit mới: văn bản như cũ trừ dòng `commit:` ⇒ không phải "Silk đổi"
const unpinned = (text: string): string => text.replace(/\r\n/g, '\n').replace(/^commit:.*$/m, 'commit:');
function pinOnlyChange(repoRoot: string, base: string, file: string): boolean {
  const before = spawnSync('git', ['-C', repoRoot, 'show', `${base}:${file}`], { encoding: 'utf8', windowsHide: true });
  if (before.status !== 0) return false;
  try { return unpinned(readFileSync(path.join(repoRoot, file), 'utf8')) === unpinned(before.stdout); } catch { return false; }
}

/** Whether a repo-relative path matches a `shadowIgnore` entry: `dir/` prefix, `*.ext` suffix or exact file. */
export function ignoredBy(file: string, ignore: ShadowIgnore[]): boolean {
  return ignore.some(({ path: p }) => (p.endsWith('/') ? file.startsWith(p) : p.startsWith('*.') ? file.endsWith(p.slice(1)) : file === p));
}

/** The change a shadow proposal is made for: where it starts, what changed, and what the app declared harmless. */
// [2026-12-19 06:24 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — impact (từ --impact) đi cùng thay đổi: kết quả đồ thị import của đúng thay đổi này
export interface ShadowChange { since: string; commit: string; files: string[]; pinOnly?: string[]; ignore?: ShadowIgnore[]; impact?: ImpactResult; analysisMs?: number }

/**
 * Propose which planned test files a change touches. A test file is impacted when it changed itself, or when a
 * Trust Silk names both it and a changed file (or the Silk file itself changed). Everything else is deferred.
 * Changed files that are neither test files nor named by any Silk are `unmapped`: then the proposal is not confident.
 * @bizcity-role TST
 * @bizcity-use Khi cần đề xuất tệp test bị ảnh hưởng bởi một thay đổi (test impact analysis, shadow selection) mà vẫn chạy đủ để kiểm đề xuất.
 */
export function shadowSelect(files: string[], silks: TrustSilkSource[], appPrefix: string, change: ShadowChange): PlanShadow {
  const ignore = change.ignore ?? [];
  const planned = new Set(files);
  const inPlan = (ref: string): string | null => { const f = localRef(ref, appPrefix); return f && planned.has(f) ? f : null; };
  const impacted = new Map<string, ImpactedFile>();
  const hit = (file: string, reason: string): void => {
    const r = impacted.get(file) ?? { file, reasons: [] };
    if (!r.reasons.includes(reason)) r.reasons.push(reason);
    impacted.set(file, r);
  };
  for (const c of change.files) { const f = inPlan(c); if (f) hit(f, 'changed'); }
  const pinOnly = new Set(change.pinOnly ?? []);
  const mapped = new Set<string>(pinOnly);
  silkHits(silks, new Set(change.files.filter((f) => !pinOnly.has(f))), { inPlan, hit, mapped });
  if (change.impact) applyImpact(files, appPrefix, change.impact, { hit, mapped, silks, inPlan });
  const loose = change.files.filter((c) => !mapped.has(c) && !inPlan(c));
  const list = [...impacted.values()].sort((a, b) => (a.file < b.file ? -1 : 1));
  const body = {
    basis: 'trust-silk' as PlanShadow['basis'], since: change.since, since_commit: change.commit, changed: change.files,
    impacted: list, deferred: files.length - list.length, unmapped: loose.filter((c) => !ignoredBy(c, ignore)), ignored: loose.filter((c) => ignoredBy(c, ignore)),
    pin_only: [...pinOnly].sort(), confident: false, ...impactFields(change.impact),
  };
  body.confident = body.fallback === 'full' || body.unmapped.length === 0;
  if (body.broad !== undefined) body.broad = files.filter((f) => change.impact!.broad.has(appPrefix ? `${appPrefix}/${f}` : f)).length;
  // [2026-12-19 07:10 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4b — AT-4b: tệp đề xuất nào cũng có ít nhất một lý do; thiếu là lỗi của bộ chọn, không lặng lẽ đề xuất
  const bare = list.find((i) => !i.reasons.length);
  if (bare) throw new Error(`ATM-4b: proposed file without a reason: ${bare.file}`);
  const digest = sha256Of(canonicalJson(body));
  return change.analysisMs === undefined ? { ...body, digest } : { ...body, digest, analysis_ms: Math.round(change.analysisMs) };
}

interface Hits { inPlan: (ref: string) => string | null; hit: (f: string, why: string) => void; mapped: Set<string> }
function silkHits(silks: TrustSilkSource[], changed: Set<string>, to: Hits): void {
  for (const s of silks) {
    const why = silkReason(s, changed, to.mapped);
    if (!why) continue;
    for (const f of s.refs.map(to.inPlan)) if (f) to.hit(f, why);
  }
}

const localRef = (ref: string, appPrefix: string): string | null => {
  if (!appPrefix) return ref;
  return ref.startsWith(`${appPrefix}/`) ? ref.slice(appPrefix.length + 1) : null;
};

// [2026-12-19 06:07 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — --impact: cạnh suy từ mã; tệp toàn cục ⇒ mọi tệp chạy (fallback full)
function applyImpact(files: string[], appPrefix: string, impact: ImpactResult, to: Hits & { silks: TrustSilkSource[] }): void {
  const repoRel = (f: string): string => (appPrefix ? `${appPrefix}/${f}` : f);
  for (const f of files) for (const why of impact.impacted.get(repoRel(f)) ?? []) to.hit(f, why);
  // [2026-12-19 07:10 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4b — Silk nêu verifier V; thay đổi tới được V qua import ⇒ mọi test Silk đó nêu, lý do: Silk ⇐ chuỗi import của V
  for (const silk of to.silks) {
    const via = silk.refs.flatMap((r) => (to.inPlan(r) ? [] : impact.impacted.get(r) ?? []));
    if (!via.length) continue;
    const tests = silk.refs.map(to.inPlan).filter((f): f is string => f !== null);
    for (const f of tests) to.hit(f, `${silk.id}@${silk.version} ⇐ ${via[0]}`);
  }
  for (const c of impact.reached) to.mapped.add(c);
  const g = impact.global[0];
  if (g) for (const f of files) to.hit(f, `global: ${g.file} (${g.why})`);
}

function impactFields(impact: ImpactResult | undefined): Partial<Pick<PlanShadow, 'basis' | 'analyzer' | 'fallback' | 'global' | 'broad'>> {
  if (!impact) return {};
  return { basis: 'trust-silk+import', analyzer: impact.analyzer, fallback: impact.global.length ? 'full' : null, global: impact.global, broad: impact.broad.size };
}

// một Silk chạm thay đổi khi chính nó đổi hoặc nó nêu một tệp đổi; ghi lại tệp đổi nào đã có Silk nêu
function silkReason(s: TrustSilkSource, changed: Set<string>, mapped: Set<string>): string | null {
  const silkChanged = changed.has(s.path);
  const touched = s.refs.filter((r) => changed.has(r));
  if (silkChanged) mapped.add(s.path);
  for (const r of touched) mapped.add(r);
  if (!silkChanged && !touched.length) return null;
  return `${s.id}@${s.version} (${silkChanged ? 'Silk changed' : touched.slice(0, 3).join(', ')})`;
}

/**
 * Add a shadow selection to a full plan. Files, order and batches are unchanged; only the proposal is recorded.
 * @bizcity-role TST
 */
export function shadowPlan<P extends { scope: string; plan_digest: string }>(plan: P, shadow: PlanShadow): P & { shadow: PlanShadow } {
  if (plan.scope !== 'full') throw new Error('shadow: only a full plan can carry a shadow selection');
  const { plan_digest: _old, ...rest } = plan;
  const base = { ...rest, shadow };
  return { ...base, plan_digest: sha256Of(canonicalJson(base)) } as unknown as P & { shadow: PlanShadow };
}

/** What the full run says about the proposal: failing files the proposal would have deferred are misses. */
export interface ShadowOutcome { impacted: number; deferred: number; failed: number; caught: string[]; missed: string[] }

/**
 * Compare the proposal with the files that failed in the full run.
 * @bizcity-role TST
 */
export function shadowOutcome(shadow: PlanShadow, outcomes: FileOutcome[]): ShadowOutcome {
  const impacted = new Set(shadow.impacted.map((i) => i.file));
  const failed = [...new Set(outcomes.filter((o) => o.failed).map((o) => o.file))].sort();
  return {
    impacted: impacted.size, deferred: shadow.deferred, failed: failed.length,
    caught: failed.filter((f) => impacted.has(f)), missed: failed.filter((f) => !impacted.has(f)),
  };
}
