// [2026-12-08 11:30 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 2 — stub failure ledger for the doctor test: CLI_STUB_LEDGER = pass | blocked | garbage.
const op = process.argv[process.argv.indexOf('--thao-tac') + 1];
const mode = process.env.CLI_STUB_LEDGER ?? 'pass';
if (mode === 'garbage') { process.stdout.write('not json'); process.exit(0); }
const blocked = mode === 'blocked' && op === 'module.upgrade';
process.stdout.write(JSON.stringify({
  operation: op, search_status: 'matched', matched_cases: [{ failureId: 'stub:L-1', evidenceState: blocked ? 'stale' : 'usable' }],
  unresolved_blockers: blocked ? [{ code: 'FL_STALE_EVIDENCE', failureId: 'stub:L-1', blocking: true, text: 'stale receipt (stub)' }] : [],
  gate: { risk_sensitive: true, blocked, waivable: false },
}));
