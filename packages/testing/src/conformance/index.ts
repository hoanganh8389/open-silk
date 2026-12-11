// [2026-12-11 05:31 PM Johnny Chu - Chu Hoàng Anh] S046-6 — `@bizcity/testing/conformance`: khung chạy check dùng chung (bizcity_check@1, bizcity_check_baseline@1)
export type { Baseline, BaselineDebt, CheckContextBase, CheckDef, CheckRunResult, DiscoveredCheck, Enforce, Finding, JudgedCheck, Lane, Status } from './types.js';
export { addedDebts, applyBaseline, BASELINE_CONTRACT, buildBaseline, countDebts, fingerprint } from './baseline.js';
export { baseContext, buildContext, type ContextOptions } from './context.js';
export { CHECK_FILE, discoverChecks, loadChecks, type CheckDir } from './discover.js';
export { runPool, type PoolResult } from './pool.js';
export { judge, readBaseline, runChecks, updateBaseline, type RunOptions, type RunReport } from './run.js';
