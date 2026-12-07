// [2026-12-08 11:30 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 2 — an app check plugged into `bizcity doctor` (same contract as the core checks).
export const CHECKS = [
  { id: 'app:notes', title: 'Fixture app check', run: (ctx) => (ctx.env.CLI_FIXTURE_DOCTOR === 'fail'
    ? { status: 'fail', message: 'fixture says no', remedy: 'unset CLI_FIXTURE_DOCTOR' }
    : { status: 'pass', message: 'fixture ok' }) },
];
