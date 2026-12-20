// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-16 02:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09a — bảng chỉ số PHASE-009 do MÁY SINH từ biên nhận (README §12, phụ lục 55 §7).
//   Bảng Trust (docs/trust) không chứa được: tổng trọng số trụ cột khoá 100, phép kiểm phải có trọng số > 0, phạm vi chỉ core / app:* ⇒ thêm vào
//   là đổi điểm toàn cục (đặc tả cấm đổi âm thầm). Nên đây là phần mở rộng sinh ra theo lệnh, KHÔNG commit, không sửa tay; lưu thì lưu làm artifact
//   của một lượt trong sổ bằng chứng. Chỉ số chưa có nguồn biên nhận ⇒ UNKNOWN có lý do, không bao giờ đoán; mẫu số 0 ⇒ UNKNOWN.
//   Số đo của intake.gate chỉ được đọc khi kết quả tin được (đúng khuôn, digest khớp, đúng cohort đã đóng băng).
import { intakeTrusted } from './phase-close.mjs';
import { applyMetrics, maturityMetrics, planMetrics, regressionMetrics, silkMetrics, toolMetrics } from './phase-receipts.mjs'; // [2026-12-16 11:31 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09b — biên nhận kế hoạch theo app

export const SCOREBOARD_SCHEMA = 'bizcity_phase_scoreboard@1';
const INTAKE_SOURCE = 'intake.gate (bizcity-platform, pinned) on the frozen cohort';

const measured = (value, source, extra = {}) => ({ status: 'MEASURED', value, source, ...extra });
const unknown = (reason, source = null) => ({ status: 'UNKNOWN', value: null, source, reason });
const ratio = (num, den) => (Number.isInteger(num) && Number.isInteger(den) && den > 0 ? { num, den, pct: Math.round((num / den) * 1000) / 10 } : null);

/** Chỉ số README §12 chưa nối nguồn biên nhận: nêu rõ sẽ lấy từ đâu. */
const NOT_WIRED = [
  ['verified_inheritance_coverage', 'Verified Inheritance Coverage', 'no per-app `bizcity upgrade plan` receipt given (--plan)'],
  ['pin_drift', 'Core/Tool Pin Drift', 'no per-app `bizcity upgrade plan` receipt given (--plan)'],
  ['managed_instruction_drift', 'Managed Instruction Drift', 'no per-app `bizcity upgrade plan` receipt given (--plan)'],
  ['upgrade_completion', 'Upgrade Completion Rate', 'no ledger of attempted eligible upgrades yet'],
  ['new_required_regressions', 'New Required Regressions', 'no app evidence ledger given (--app-ledger)'],
  ['idempotency', 'Idempotency', 'no `bizcity upgrade apply --receipt` receipt given (--apply-receipt)'],
  ['knowledge_integrity', 'Knowledge Integrity', 'no per-app `bizcity tool run silk.check --receipt` receipt given (--tool-receipt)'],
  ['time_manual_cost', 'Time / Manual Steps / Cost', 'no matched before/after task measurements'],
  ['rollback_proof', 'Rollback Proof', 'per-app recovery receipts (UIU-07b) do not exist yet'],
  ['agent_efficiency', 'Agent Efficiency', 'no matched ON-07 benchmark runs (B0–B3)'],
];
// [2026-12-19 03:56 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-8 — bảng chỉ số Silk Completion Gate (doc 56 §5); không có biên nhận ⇒ UNKNOWN
const SILK_ROWS = [
  ['silk_task_coverage', 'Business Task Coverage', 'no `bizcity tool run silk.shadow --receipt` receipt given (--tool-receipt)'],
  ['silk_missing_rate', 'Missing Silk Decision Rate', 'no `bizcity tool run silk.shadow --receipt` receipt given (--tool-receipt)'],
  ['silk_native_capture', 'Native Capture Rate', 'no `bizcity tool run silk.kpi --receipt` receipt given (--tool-receipt)'],
  ['silk_decision_mix', 'Reuse / Evolve / Create / NO-OP', 'no `bizcity tool run silk.shadow --receipt` receipt given (--tool-receipt)'],
  ['silk_version_integrity', 'Version Integrity', 'no `bizcity tool run silk.shadow --receipt` receipt given (--tool-receipt)'],
  ['silk_cross_repo_reuse', 'Cross-repo Reuse', 'no `bizcity tool run silk.kpi --receipt` receipt given (--tool-receipt)'],
  ['silk_rediscovery_avoided', 'Rediscovery Avoided', 'needs intake receipts (find / dupes before code) — none are recorded yet; counted as events, never money or tokens'],
  ['silk_process_cost', 'Silk process cost', 'no `bizcity tool run silk.shadow --receipt` receipt given (--tool-receipt); tokens stay UNKNOWN until opensilk-benchmarks measures them'],
];
// [2026-12-20 12:57 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-10 — mức trưởng thành THẬT của Silk (khác tiến độ xây công cụ ở doc 59). Không gộp thành một điểm.
const MATURITY_ROWS = [['silk_maturity_levels', 'Silk maturity M1–M5'], ['silk_rule_verification', 'Rule Verification Coverage'], ['silk_conformance', 'Conformance Coverage'], ['silk_evidence_freshness', 'Evidence Freshness'], ['silk_verified_reuse', 'Verified Reuse'], ['silk_loop_closure', 'Learning Loop Closure']]
  .map(([id, title]) => [id, title, 'no `bizcity tool run silk.maturity --receipt` receipt given (--tool-receipt)']);

/** Chỉ số phụ lục §7 lấy từ số đo của intake.gate. `m` = metrics tin được, hoặc null. */
const INTAKE_ROWS = [['eligible_tasks', 'Eligible task count'], ['verified_native_coverage', 'Verified native coverage'], ['contributor_participation', 'Contributor participation'], ['decision_mix', 'Decision mix'], ['false_noop', 'False NO-OP / missed capture'], ['manual_authoring', 'Manual authoring'], ['net_efficiency', 'Net efficiency']];
const isCount = (v) => Number.isInteger(v) && v >= 0;
/** Số báo cáo việc đã nhận (đủ điều kiện − thiếu báo cáo); không tính được ⇒ null. */
const reportedOf = (m) => (isCount(m.eligible_tasks) && isCount(m.missing_reports) ? m.eligible_tasks - m.missing_reports : null);
/** Số đếm trên các báo cáo đã nhận: chưa có báo cáo nào ⇒ UNKNOWN (mẫu số 0), không phải "0 lỗi". */
function onReports(m, value, ok, extra = {}) {
  const reported = reportedOf(m);
  if (!(reported > 0)) return unknown('no task report received yet — denominator is zero', INTAKE_SOURCE);
  return ok(value) ? measured(value, INTAKE_SOURCE, { of_reports: reported, ...extra }) : unknown('not reported by the gate', INTAKE_SOURCE);
}
const INTAKE_VALUES = {
  eligible_tasks: (m) => (isCount(m.eligible_tasks) && m.eligible_tasks > 0
    ? measured(m.eligible_tasks, INTAKE_SOURCE, { excluded: m.excluded_tasks ?? null, missing_reports: m.missing_reports ?? null })
    : unknown('no eligible tasks — denominator is zero', INTAKE_SOURCE)),
  verified_native_coverage: (m) => { const cov = ratio(m.verified_native, m.eligible_tasks); return cov ? measured(cov, INTAKE_SOURCE) : unknown('denominator is zero', INTAKE_SOURCE); },
  contributor_participation: (m) => (Array.isArray(m.contributors) ? measured(m.contributors.length, INTAKE_SOURCE, { note: 'distinct verified non-owner contributors; people are not ranked' }) : unknown('not reported by the gate', INTAKE_SOURCE)),
  decision_mix: (m) => onReports(m, m.decision_mix, (v) => Boolean(v) && typeof v === 'object', { note: 'no target distribution' }),
  false_noop: (m) => onReports(m, m.false_noop, isCount),
  manual_authoring: (m) => onReports(m, m.manual_authoring_tasks, isCount),
  net_efficiency: (m) => (m.net_efficiency && m.net_efficiency !== 'UNKNOWN' ? measured(m.net_efficiency, INTAKE_SOURCE) : unknown('UNKNOWN until a matched benchmark is measured', INTAKE_SOURCE)),
};
const intakeMetrics = (m, why) => INTAKE_ROWS.map(([id, title]) => ({ id, title, ...(m ? INTAKE_VALUES[id](m) : unknown(why, INTAKE_SOURCE)) }));

/** Đếm chỉ số có giá trị (dòng cổng là trạng thái, đếm riêng). */
function summaryOf(metrics) {
  const values = metrics.filter((x) => x.id !== 'native_intake_gate');
  return { measured: values.filter((x) => x.status === 'MEASURED').length, unknown: values.filter((x) => x.status === 'UNKNOWN').length, total: values.length, gate: metrics.find((x) => x.id === 'native_intake_gate')?.status ?? 'UNKNOWN' };
}
/**
 * Bảng chỉ số từ kết quả `phaseClosure` + đầu ra intake.gate thô + cohort. Không tự tính điểm tổng; đóng phase vẫn là `close-out` (= close-check).
 */
/** Vì sao không đọc số đo của cổng. */
const untrustedWhy = (intake, cohort) => {
  if (!cohort) return 'no frozen cohort';
  if (!intake) return 'the pinned intake.gate did not run or did not print JSON';
  return 'intake gate result is not trustworthy (shape, digest or cohort) — its numbers are not used';
};
/** Dòng cổng UIU-05b: trạng thái đúng như close-check; digest chỉ khi kết quả tin được. */
function gateRow(closure, intake, trusted) {
  const g = closure.gates.find((x) => x.id === 'UIU-05b') ?? { status: 'UNKNOWN', errors: ['no UIU-05b gate'] };
  return { id: 'native_intake_gate', title: 'Gate (UIU-05b)', status: g.status, value: g.status, source: INTAKE_SOURCE, digest: trusted ? intake.digest : null, errors: g.errors };
}
export function phaseScoreboard({ closure, intake, cohort, intakeRun = null, plans = { accepted: [], rejected: [] }, tools = { accepted: [], rejected: [] }, regressions = [], applies = { accepted: [], rejected: [] } }) {
  const trusted = intakeTrusted(intake, cohort);
  const fromPlans = { ...planMetrics(plans), ...toolMetrics(tools), ...regressionMetrics(regressions), ...applyMetrics(applies), ...silkMetrics(tools), ...maturityMetrics(tools) };
  const metrics = [
    ...NOT_WIRED.map(([id, title, reason]) => ({ id, title, ...(fromPlans[id] ?? unknown(reason)) })),
    ...[...SILK_ROWS, ...MATURITY_ROWS].map(([id, title, reason]) => ({ id, title, ...(fromPlans[id] ?? unknown(reason)) })),
    ...intakeMetrics(trusted ? intake.metrics ?? null : null, untrustedWhy(intake, cohort)),
    gateRow(closure, intake, trusted),
  ];
  return {
    schema: SCOREBOARD_SCHEMA, phase: closure.phase, core_commit: closure.core_commit, cohort_digest: closure.cohort_digest,
    intake_run: intakeRun,
    receipts: { plans: plans.accepted.map(({ plan, ...a }) => a), tools: tools.accepted.map(({ receipt, ...a }) => a), ledgers: regressions, applies: applies.accepted, rejected: [...plans.rejected, ...tools.rejected, ...applies.rejected] }, // eslint-disable-line no-unused-vars
    metrics,
    summary: summaryOf(metrics),
    close_out: { eligible: closure.eligible, reasons: closure.reasons, source: 'bizcity phase close-check' },
    note: 'generated from receipts on demand — not committed, never edited by hand; UNKNOWN is never a pass',
  };
}

const notMeasured = (x) => (x.status === 'UNKNOWN' ? `UNKNOWN — ${x.reason ?? x.errors.join('; ')}` : `${x.status}${x.errors?.length ? ` — ${x.errors.join('; ')}` : ''}`);
const VALUE_TEXT = [
  [(x) => x.id === 'eligible_tasks', (x) => `${x.value} (excluded ${x.excluded ?? '?'}, missing reports ${x.missing_reports ?? '?'})`],
  [(x) => x.not_checked?.length, (x) => `${x.value} (no Silk to check, not counted: ${x.not_checked.join(', ')})`],
  [(x) => x.configured, (x) => `verified ${x.value.num}/${x.value.den} (${x.value.pct} %) · configured ${x.configured.num}/${x.configured.den} (${x.configured.pct} %)`],
  [(x) => typeof x.value?.pct === 'number', (x) => `${x.value.num}/${x.value.den} (${x.value.pct} %)`],
  [(x) => Boolean(x.value) && typeof x.value === 'object', (x) => Object.entries(x.value).map(([k, v]) => `${k} ${v}`).join(' · ')],
];
const plain = (x) => String(x.value);
const show = (x) => (x.status === 'MEASURED' ? (VALUE_TEXT.find(([when]) => when(x))?.[1] ?? plain)(x) : notMeasured(x));
/** In cho người. */
export function renderScoreboard(r) {
  const lines = [`phase scoreboard — ${r.phase} @ ${String(r.core_commit).slice(0, 12)} · cohort ${String(r.cohort_digest).slice(7, 19)} · measured ${r.summary.measured}/${r.summary.total} · gate ${r.summary.gate}`];
  for (const x of r.metrics) lines.push(`  ${x.title.padEnd(30)} ${show(x)}`);
  lines.push(...receiptLines(r.receipts), closeLine(r.close_out), r.note);
  return lines.join('\n');
}
/** Mỗi loại biên nhận: [khoá trong receipts, cách in một dòng]. */
const RECEIPT_TEXT = [
  ['plans', (a) => `  plan receipt  ${a.app} @ ${a.head.slice(0, 12)}${a.target ? ` → ${a.target}` : ''}`],
  ['tools', (a) => `  tool receipt  ${a.app} ${a.operation} @ ${a.head.slice(0, 12)} (tool ${a.pin.slice(0, 8)})`],
  ['ledgers', (l) => `  ledger        ${l.app ?? l.ledger}: ${l.status}${l.candidate ? ` ${l.baseline} → ${l.candidate}` : ''}${l.reason ? ` — ${l.reason}` : ''}`],
  ['applies', (a) => `  apply receipt ${a.app} ${a.status} (${a.written} file(s)) plan ${a.plan.slice(7, 19)}`],
  ['rejected', (x) => `  REJECTED ${x.file}: ${x.reason}`],
];
const receiptLines = (rc) => RECEIPT_TEXT.flatMap(([key, line]) => (rc?.[key] ?? []).map(line));
const closeLine = (c) => `close-out: ${c.eligible ? 'ELIGIBLE for the owner\'s decision' : 'NOT ELIGIBLE'}${c.reasons.length ? ` — ${c.reasons.join(' | ')}` : ''}`;
