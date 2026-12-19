// @bizcity-layer T testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-18 01:38 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-2 — kiểu dữ liệu bộ nhớ test (Trust Silk) mà kế hoạch ghi lại; tách riêng để plan.ts không vòng import với priority.ts / shadow.ts

/** One Trust Silk read from the repository, with what the ranking used from it. */
export interface TrustSilkSource {
  id: string;
  version: string;
  /** Commit the Silk is pinned to; empty when the Silk does not say. */
  commit: string;
  /** Path of the Silk file, relative to the repository root. */
  path: string;
  /** sha256 of the Silk file: the ranking is only valid for this exact text. */
  digest: string;
  /** Files the Silk names, relative to the repository root, without `#symbol`. */
  refs: string[];
  /** Known failures the Silk links (`Lỗi đã gặp` lines). */
  failures: number;
}

/** Why one test file was moved forward. */
export interface RankedFile { file: string; score: number; reasons: string[] }

/**
 * Provenance of a prioritised plan. Ordering only: every planned file still runs.
 * @bizcity-role TST CTR
 */
export interface PlanPriority {
  basis: 'trust-silk';
  silks: Omit<TrustSilkSource, 'refs'>[];
  ranked: RankedFile[];
  /** Silk refs that are not test files of this plan (tools, sources, other apps). */
  refs_outside_plan: number;
  digest: string;
}

/** Why one test file is proposed as impacted by the change. */
export interface ImpactedFile { file: string; reasons: string[] }

/**
 * A shadow selection: what the Trust Silks would run for this change. Recorded only; the run stays full, so the
 * proposal can be checked against what actually failed.
 * @bizcity-role TST CTR
 */
export interface PlanShadow {
  /* [2026-12-19 06:07 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — 'trust-silk+import': thêm cạnh suy từ mã (runner/impact.ts) */
  basis: 'trust-silk' | 'trust-silk+import';
  /** Ref the change is measured from, as given, and the commit it resolved to (merge base with HEAD). */
  since: string;
  since_commit: string;
  /** Files changed since `since_commit`, relative to the repository root. */
  changed: string[];
  impacted: ImpactedFile[];
  deferred: number;
  /** Changed files no Silk names and that are not test files: the proposal cannot vouch for them. */
  unmapped: string[];
  /* [2026-12-18 01:49 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-3 — tệp đổi được bỏ qua theo shadowIgnore; Silk chỉ đổi dòng commit: (ghim lại) */
  ignored: string[];
  pin_only: string[];
  /** True only when every changed file is mapped; a proposal with unmapped changes must not be used to skip. */
  confident: boolean;
  /** Set with --impact: analysis version, changed files that force the full scope, tests that always run because their area is not fully known. */
  analyzer?: string;
  fallback?: 'full' | null;
  global?: { file: string; why: string }[];
  broad?: number;
  digest: string;
  /* [2026-12-19 07:22 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-5a — Impact Analysis Duration (đo, ms); nằm NGOÀI digest để digest vẫn tất định */
  analysis_ms?: number;
}
