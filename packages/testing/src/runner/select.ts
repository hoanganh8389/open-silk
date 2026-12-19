// @bizcity-layer T testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-19 11:04 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7c — chạy chọn (opt-in): chỉ chạy tệp đề xuất (gồm mọi tệp broad), phần còn lại là UNKNOWN;
//   đề xuất không tự tin hoặc có tệp toàn cục đổi ⇒ chạy đủ. Lượt chọn không bao giờ PASS; cổng phát hành vẫn cần lượt đủ.
import { canonicalJson, sha256Of } from '../evidence/index.js';
import { testDigest, type TestPlan } from './plan.js';

/** What --select decided: the narrowed plan, or the full plan with the reason it was kept. */
export interface Selection { plan: TestPlan; full?: string }

function keepFull({ shadow: s }: TestPlan): string | null {
  if (!s?.analyzer) throw new Error('--select needs --shadow-since REF --impact');
  if (s.fallback === 'full') return `${s.global?.[0]?.file} changed (${s.global?.[0]?.why})`;
  return s.confident ? null : `no Silk or import reaches ${s.unmapped.slice(0, 3).join(', ')}`;
}

/**
 * Narrow a full plan to the files its shadow proposal would run. Batches keep their number and order.
 * @bizcity-role TST
 * @bizcity-use Khi cần chạy nhanh đúng các test mà thay đổi chạm tới (test impact selection, run affected tests) trước khi chạy đủ.
 */
export function selectPlan(plan: TestPlan, appDir: string): Selection {
  const full = keepFull(plan);
  if (full) return { plan, full };
  const wanted = new Set(plan.shadow!.impacted.map((i) => i.file));
  const files = plan.files.filter((f) => wanted.has(f));
  const batches = plan.batches.map((b) => ({ ...b, files: b.files.filter((f) => wanted.has(f)) })).filter((b) => b.files.length);
  const { plan_digest: _old, ...rest } = plan;
  const base = { ...rest, scope: 'partial' as const, files, batches, deferred: plan.files.filter((f) => !wanted.has(f)), test_digest: testDigest(appDir, files) };
  return { plan: { ...base, plan_digest: sha256Of(canonicalJson(base)) } };
}
