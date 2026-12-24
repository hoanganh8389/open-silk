// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-16 11:31 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09b — biên nhận theo app cho bảng chỉ số: kế hoạch `bizcity upgrade plan --out`.
//   Chỉ nhận kế hoạch tin được: đúng khuôn, digest tính lại khớp (sửa tay ⇒ loại), cây git sạch ở một commit, một kế hoạch cho mỗi app.
//   Kế hoạch bị loại không bao giờ thành số đo; lý do loại được in ra. Không có biên nhận nào ⇒ chỉ số vẫn UNKNOWN có lý do.
import { canonical, gitState, PLAN_FORMAT, planDigest } from './upgrade.mjs';
import { sha256 } from './release-check.mjs';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const PLAN_SOURCE = '`bizcity upgrade plan --out` receipts (digest re-checked)';
const INSTRUCTION_CODES = new Set(['UIU_AGENTS_MISSING', 'UIU_BLOCK_MISSING', 'UIU_BLOCK_BROKEN', 'UIU_BLOCK_DRIFT']);

/** Luật nhận kế hoạch theo thứ tự: [hỏng khi, lý do]. */
const REJECT_RULES = [
  [(p) => !p || typeof p !== 'object', () => 'not a JSON object'],
  [(p) => p.format !== PLAN_FORMAT, (p) => `format ${JSON.stringify(p.format)} ≠ ${PLAN_FORMAT}`],
  [(p) => p.digest !== planDigest(p), () => 'digest does not match the content (edited after it was written)'],
  [(p) => !p.git?.available || !p.git.head, () => 'not planned in a git work tree'],
  [(p) => !p.git.clean, (p) => `planned on a dirty tree (${p.git.changed} uncommitted) — not a commit`],
  [(p) => !p.dimensions || typeof p.dimensions !== 'object', () => 'no dimensions'],
];
/** Vì sao một kế hoạch không dùng được; null khi dùng được. */
function rejectWhy(p) {
  const hit = REJECT_RULES.find(([bad]) => bad(p));
  return hit ? hit[1](p) : null;
}
const appKey = (p) => `${p.app?.name ?? '?'}${p.git?.subfolder && p.git.subfolder !== '.' ? `/${p.git.subfolder}` : ''}`;

/** `items` = [{ file, plan }] (plan = JSON đã đọc, hoặc null). Trả { accepted: [{ file, app, head, target, digest, plan }], rejected: [{ file, reason }] }. */
export function planReceipts(items = []) {
  const accepted = []; const rejected = [];
  for (const { file, plan } of items) {
    const why = rejectWhy(plan);
    if (why) { rejected.push({ file, reason: why }); continue; }
    accepted.push({ file, app: appKey(plan), head: plan.git.head, target: plan.target ?? null, digest: plan.digest, plan });
  }
  const seen = new Map();
  for (const a of accepted) seen.set(a.app, (seen.get(a.app) ?? 0) + 1);
  const dup = accepted.filter((a) => seen.get(a.app) > 1);
  for (const a of dup) rejected.push({ file: a.file, reason: `more than one plan for app ${a.app} — give one per app` });
  return { accepted: accepted.filter((a) => seen.get(a.app) === 1), rejected };
}

const measured = (value, extra) => ({ status: 'MEASURED', value, source: PLAN_SOURCE, ...extra });
const unknown = (reason) => ({ status: 'UNKNOWN', value: null, source: PLAN_SOURCE, reason });
const perApp = (acc, fn) => acc.map((a) => ({ app: a.app, head: a.head.slice(0, 12), ...fn(a.plan) }));
const pctOf = (num, den) => Math.round((num / den) * 1000) / 10;

/** Core/Tool Pin Drift: số phát hiện ghim của chiều software_runtime; app không có ghim lõi (BLOCKED) ⇒ UNKNOWN. */
function pinDrift(acc) {
  const blocked = acc.filter((a) => a.plan.dimensions.software_runtime?.state !== 'CONFIGURED' && a.plan.dimensions.software_runtime?.state !== 'DRIFT');
  if (blocked.length) return unknown(`software_runtime not assessed for ${blocked.map((a) => a.app).join(', ')}`);
  const apps = perApp(acc, (p) => ({ findings: p.dimensions.software_runtime.findings.length }));
  return measured(apps.reduce((n, a) => n + a.findings, 0), { apps });
}
/** Managed Instruction Drift: khối quản lý thiếu / hỏng / lệch mẫu ĐÃ GHIM. Không so được (không hồ sơ, checkout trôi) ⇒ UNKNOWN. */
function instructionDrift(acc) {
  const unpinned = acc.filter((a) => { const r = a.plan.dimensions.agent_runtime?.reference; return !r || r.error || !r.pinned; });
  if (unpinned.length) return unknown(`managed block not compared with the pinned template for ${unpinned.map((a) => a.app).join(', ')} (plan with --release or the pinned Platform)`);
  const apps = perApp(acc, (p) => ({ findings: p.dimensions.agent_runtime.findings.filter((f) => INSTRUCTION_CODES.has(f.code)).length }));
  return measured(apps.reduce((n, a) => n + a.findings, 0), { apps });
}
/** Verified Inheritance Coverage: chiều áp dụng (≠ NOT_APPLICABLE); CONFIGURED và VERIFIED báo riêng (README §12). */
function coverage(acc) {
  let den = 0; let configured = 0; let verified = 0;
  for (const a of acc) for (const d of Object.values(a.plan.dimensions)) {
    if (d.state === 'NOT_APPLICABLE') continue;
    den += 1; if (d.state === 'CONFIGURED') configured += 1; if (d.state === 'VERIFIED') verified += 1;
  }
  if (!den) return unknown('no applicable dimension in the receipts — denominator is zero');
  return measured({ num: verified, den, pct: pctOf(verified, den) }, { configured: { num: configured, den, pct: pctOf(configured, den) }, note: 'a read-only plan never says VERIFIED; verified needs apply + verify receipts' });
}

/** Ba chỉ số README §12 tính từ kế hoạch nhận được; không có kế hoạch nào ⇒ null (giữ lý do "chưa nối"). */
export function planMetrics(receipts) {
  if (!receipts.accepted.length) return null;
  return { verified_inheritance_coverage: coverage(receipts.accepted), pin_drift: pinDrift(receipts.accepted), managed_instruction_drift: instructionDrift(receipts.accepted) };
}

// ── biên nhận công cụ — [2026-12-16 11:53 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09b ──
//   `bizcity tool run <op> --receipt <file>` ghi: app, commit (cây sạch hay không), thao tác, commit công cụ đã ghim, trạng thái, đầu ra, digest.
//   Bảng chỉ số đọc silk.check ⇒ Knowledge Integrity (số phát hiện của bộ kiểm Silk ghim). Luật nhận giống kế hoạch.
export const TOOL_RECEIPT_FORMAT = 'opensilk-tool-receipt/0';
export const TOOL_SOURCE = '`bizcity tool run silk.check --receipt` receipts (digest re-checked)';
const receiptDigest = (r) => { const { digest, file, ...body } = r; return `sha256:${sha256(canonical(body))}`; }; // eslint-disable-line no-unused-vars

/** Biên nhận một lượt `tool run` (không chứa đường dẫn máy, không giờ). */
export function toolReceipt({ appDir, appName, result }) {
  const body = { format: TOOL_RECEIPT_FORMAT, app: { name: appName ?? null }, git: gitState(appDir), operation: result.operation, pin: result.pin ?? null, status: result.status, exit: result.exit ?? null, duration_ms: result.duration_ms ?? null, output: result.output ?? '' };
  return { ...body, digest: receiptDigest(body) };
}
const TOOL_REJECT_RULES = [
  [(r) => !r || typeof r !== 'object', () => 'not a JSON object'],
  [(r) => r.format !== TOOL_RECEIPT_FORMAT, (r) => `format ${JSON.stringify(r.format)} ≠ ${TOOL_RECEIPT_FORMAT}`],
  [(r) => r.digest !== receiptDigest(r), () => 'digest does not match the content (edited after it was written)'],
  [(r) => !r.git?.available || !r.git.head, () => 'not run in a git work tree'],
  [(r) => !r.git.clean, (r) => `run on a dirty tree (${r.git.changed} uncommitted) — not a commit`],
  [(r) => !r.pin?.commit, () => 'tool not run at a pinned commit'],
];
/** `items` = [{ file, receipt }] ⇒ { accepted, rejected }; một biên nhận cho mỗi (app, thao tác). */
export function toolReceipts(items = []) {
  const accepted = []; const rejected = [];
  for (const { file, receipt: r } of items) {
    const hit = TOOL_REJECT_RULES.find(([bad]) => bad(r));
    if (hit) rejected.push({ file, reason: hit[1](r) });
    else accepted.push({ file, app: appKey(r), operation: r.operation, head: r.git.head, pin: r.pin.commit, receipt: r });
  }
  const key = (a) => `${a.app} ${a.operation}`;
  const n = new Map(); for (const a of accepted) n.set(key(a), (n.get(key(a)) ?? 0) + 1);
  for (const a of accepted.filter((x) => n.get(key(x)) > 1)) rejected.push({ file: a.file, reason: `more than one ${a.operation} receipt for app ${a.app}` });
  return { accepted: accepted.filter((a) => n.get(key(a)) === 1), rejected };
}
const SILK_LINE = /SILK: (\d+) tệp, (\d+) phát hiện/;
/** Knowledge Integrity từ silk.check: tổng phát hiện; đầu ra không đọc được hoặc trạng thái khác OK / INVALID ⇒ UNKNOWN. */
export function toolMetrics(receipts) {
  const silk = receipts.accepted.filter((a) => a.operation === 'silk.check');
  if (!silk.length) return null;
  const apps = silk.map((a) => { const m = SILK_LINE.exec(a.receipt.output); return { app: a.app, head: a.head.slice(0, 12), ok: ['OK', 'INVALID'].includes(a.receipt.status) && Boolean(m), files: m ? Number(m[1]) : null, findings: m ? Number(m[2]) : null }; });
  const bad = apps.filter((a) => !a.ok);
  if (bad.length) return { knowledge_integrity: { status: 'UNKNOWN', value: null, source: TOOL_SOURCE, reason: `silk.check did not report a result for ${bad.map((a) => a.app).join(', ')}` } };
  // 0 tệp Silk = "không có gì để kiểm": không phải 0 phát hiện — loại khỏi số đo, nêu tên
  const checked = apps.filter((a) => a.files > 0); const empty = apps.filter((a) => a.files === 0).map((a) => a.app);
  if (!checked.length) return { knowledge_integrity: { status: 'UNKNOWN', value: null, source: TOOL_SOURCE, reason: `no Silk file to check in ${empty.join(', ')}` } };
  return { knowledge_integrity: { status: 'MEASURED', value: checked.reduce((n, a) => n + a.findings, 0), source: TOOL_SOURCE, apps: checked.map(({ ok, ...a }) => a), not_checked: empty, note: `findings of the pinned Silk checker; cycles and lost inherited invariants only as far as it checks them${empty.length ? `; no Silk to check (not counted): ${empty.join(', ')}` : ''}` } }; // eslint-disable-line no-unused-vars
}

// ── hồi quy theo ca từ sổ bằng chứng của app — [2026-12-17 12:04 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09b ──
//   `--app-ledger <app>/.bizcity/evidence`: lượt mới nhất ĐÃ CHỐT, có lượt nền (relations.comparison_run_id), chạy ở commit sạch. Bảng chỉ số không tin
//   kết quả in sẵn: `bizcity-evidence` của bản lõi (--core) kiểm toàn vẹn hai lượt (verify) rồi tự so lại (compare). Không kiểm / không so được ⇒ UNKNOWN.
export const LEDGER_SOURCE = 'app evidence ledgers: latest committed baseline/candidate pair, verified and re-compared by the core `bizcity-evidence`';
const readManifest = (dir, id) => { try { return JSON.parse(readFileSync(path.join(dir, 'runs', id, 'manifest.json'), 'utf8')); } catch { return null; } }; // nuot-loi: lượt hỏng ⇒ bỏ qua, chọn lượt khác

/** Lượt mới nhất (theo run_id) đủ điều kiện so trong một sổ; null khi không có. */
export function latestComparedRun(dir) {
  let ids = []; try { ids = readdirSync(path.join(dir, 'runs')).sort().reverse(); } catch { return null; } // nuot-loi: không có sổ ⇒ null
  for (const id of ids) {
    const m = readManifest(dir, id);
    if (m?.relations?.comparison_run_id && m.source?.dirty === false && ['PASS', 'FAIL'].includes(m.status)) return m;
  }
  return null;
}
const evidence = (coreDir, dir, args) => spawnSync(process.execPath, [path.join(coreDir, 'packages', 'testing', 'bin', 'bizcity-evidence.mjs'), ...args, '--dir', dir, '--json'], { encoding: 'utf8', timeout: 120_000, windowsHide: true });
const jsonOf = (r) => { try { return JSON.parse(r.stdout); } catch { return null; } }; // nuot-loi: đầu ra không phải JSON ⇒ UNKNOWN ở nơi gọi
/** Kết quả một sổ: { ledger, app, candidate, baseline, commit, status, new, existing, fixed, reason }. */
export function ledgerRegression(coreDir, dir) {
  const m = latestComparedRun(dir);
  if (!m) return { ledger: dir, status: 'UNKNOWN', reason: 'no committed run with a baseline at a clean commit' };
  const base = m.relations.comparison_run_id;
  const head = { ledger: dir, app: m.repo ?? null, candidate: m.run_id, baseline: base, commit: m.source.commit };
  const bad = [base, m.run_id].find((id) => !jsonOf(evidence(coreDir, dir, ['verify', id]))?.runs?.[0]?.ok);
  if (bad) return { ...head, status: 'UNKNOWN', reason: `run ${bad} does not verify (ledger integrity)` };
  const c = jsonOf(evidence(coreDir, dir, ['compare', base, m.run_id]));
  if (!c) return { ...head, status: 'UNKNOWN', reason: 'the core bizcity-evidence compare did not answer' };
  return { ...head, status: c.status, new: c.new, existing: c.existing, fixed: c.fixed, reason: c.reasons?.join('; ') || null };
}
/** New Required Regressions: tổng ca MỚI hỏng; app nào UNKNOWN ⇒ cả chỉ số UNKNOWN (không bao giờ 0). */
export function regressionMetrics(results) {
  if (!results.length) return null;
  const unknownApps = results.filter((r) => !['CLEAR', 'REGRESSION'].includes(r.status));
  if (unknownApps.length) return { new_required_regressions: { status: 'UNKNOWN', value: null, source: LEDGER_SOURCE, reason: unknownApps.map((r) => `${r.app ?? r.ledger}: ${r.reason}`).join(' | ') } };
  const apps = results.map((r) => ({ app: r.app, commit: r.commit.slice(0, 12), candidate: r.candidate, baseline: r.baseline, new: r.new.length, existing: r.existing.length, fixed: r.fixed.length }));
  return { new_required_regressions: { status: 'MEASURED', value: apps.reduce((n, a) => n + a.new, 0), source: LEDGER_SOURCE, apps, note: 'failures already in the baseline stay listed per app (existing)' } };
}

// ── biên nhận apply — [2026-12-17 12:10 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09b ──
//   `bizcity upgrade apply --plan <f> --receipt <file>`: app, commit của kế hoạch, băm kế hoạch, trạng thái, số tệp đã ghi, digest.
//   Idempotency (README §12): mỗi kế hoạch đã áp (APPLIED / RESUMED) phải có lượt áp LẠI cùng kế hoạch là ALREADY_APPLIED, 0 tệp ghi.
export const APPLY_RECEIPT_FORMAT = 'opensilk-apply-receipt/0';
export const APPLY_SOURCE = '`bizcity upgrade apply --receipt` receipts (digest re-checked)';
const APPLY_STATUSES = ['APPLIED', 'RESUMED', 'ALREADY_APPLIED', 'NOTHING_TO_APPLY'];
/** Biên nhận một lượt apply (không giờ, không đường dẫn máy). */
export function applyReceipt({ plan, result }) {
  const body = { format: APPLY_RECEIPT_FORMAT, app: { name: plan.app?.name ?? null }, git: { head: plan.git?.head ?? null, subfolder: plan.git?.subfolder ?? null }, plan_digest: plan.digest, target: plan.target ?? null, status: result.status, written: result.written, files: (result.files ?? []).map((f) => f.path) };
  return { ...body, digest: receiptDigest(body) };
}
const APPLY_REJECT_RULES = [
  [(r) => !r || typeof r !== 'object', () => 'not a JSON object'],
  [(r) => r.format !== APPLY_RECEIPT_FORMAT, (r) => `format ${JSON.stringify(r.format)} ≠ ${APPLY_RECEIPT_FORMAT}`],
  [(r) => r.digest !== receiptDigest(r), () => 'digest does not match the content (edited after it was written)'],
  [(r) => !APPLY_STATUSES.includes(r.status) || !Number.isInteger(r.written), (r) => `status ${JSON.stringify(r.status)} / written ${JSON.stringify(r.written)} is not an apply result`],
];
/** `items` = [{ file, receipt }] ⇒ { accepted, rejected }. */
export function applyReceipts(items = []) {
  const accepted = []; const rejected = [];
  for (const { file, receipt: r } of items) {
    const hit = APPLY_REJECT_RULES.find(([bad]) => bad(r));
    if (hit) rejected.push({ file, reason: hit[1](r) }); else accepted.push({ file, app: appKey(r), plan: r.plan_digest, status: r.status, written: r.written });
  }
  return { accepted, rejected };
}
/** Idempotency: kế hoạch đã áp có lượt áp lại ghi 0 tệp; thiếu lượt áp lại ⇒ UNKNOWN (không phải đạt); áp lại mà còn ghi ⇒ đo được, KHÔNG đạt. */
export function applyMetrics(receipts) {
  const groups = new Map();
  for (const a of receipts.accepted) { const k = `${a.app} ${a.plan}`; groups.set(k, [...(groups.get(k) ?? []), a]); }
  const applied = [...groups.values()].filter((g) => g.some((a) => ['APPLIED', 'RESUMED'].includes(a.status)));
  if (!applied.length) return null;
  const repeats = applied.map((g) => ({ app: g[0].app, plan: g[0].plan, repeat: g.find((a) => a.status === 'ALREADY_APPLIED') ?? null }));
  const missing = repeats.filter((r) => !r.repeat);
  if (missing.length) return { idempotency: { status: 'UNKNOWN', value: null, source: APPLY_SOURCE, reason: `no repeat apply of the same plan for ${missing.map((r) => r.app).join(', ')}` } };
  const pass = repeats.filter((r) => r.repeat.written === 0).length;
  return { idempotency: { status: 'MEASURED', value: { num: pass, den: repeats.length, pct: Math.round((pass / repeats.length) * 1000) / 10 }, source: APPLY_SOURCE, apps: repeats.map((r) => ({ app: r.app, plan: r.plan.slice(0, 19), repeat_written: r.repeat.written })) } };
}

// ── Silk Completion Gate — [2026-12-19 03:56 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-8 (doc 56 §5) ──
//   Nguồn: biên nhận `tool run silk.shadow` (cổng chạy bóng trên danh sách PR) và `tool run silk.kpi`, công cụ Platform ở commit ghim.
//   Không runtime, CSDL hay sổ mới. Mẫu số 0, đầu ra không đúng khuôn, thiếu biên nhận ⇒ UNKNOWN có lý do; không quy ra tiền / token.
export const SILK_SHADOW_SOURCE = '`bizcity tool run silk.shadow --receipt` receipts (pinned Silk gate, shadow over merged PRs)';
export const SILK_KPI_SOURCE = '`bizcity tool run silk.kpi --receipt` receipts (pinned Silk KPI)';
const parsed = (a, schema) => { if (a.receipt.status !== 'OK') return null; try { const j = JSON.parse(a.receipt.output); return j?.schema_version === schema ? j : null; } catch { return null; } }; // nuot-loi: đầu ra lạ ⇒ UNKNOWN ở nơi gọi
const silkMeasured = (value, source, extra = {}) => ({ status: 'MEASURED', value, source, ...extra });
const silkUnknown = (reason, source) => ({ status: 'UNKNOWN', value: null, source, reason });
const silkRatio = (num, den) => ({ num, den, pct: Math.round((num / den) * 1000) / 10 });
const DECISIONS = ['REUSE', 'EVOLVE', 'CREATE', 'NO-OP'];
const sum = (xs, f) => xs.reduce((n, x) => n + f(x), 0);
/** Các hàng §5: trả { id: số đo } cho hàng có nguồn; hàng không có biên nhận do phase-scoreboard điền UNKNOWN. */
export function silkMetrics(receipts) {
  // [2026-12-24 03:35 PM Johnny Chu - Chu Hoàng Anh] LEAN-L1 — tách hai nhóm (bóng / KPI) và nhánh "đủ biên nhận" ra hàm riêng (độ phức tạp 11, nhận thức 24 → dưới ngưỡng); số đo giữ nguyên
  const out = {};
  const shadows = receipts.accepted.filter((a) => a.operation === 'silk.shadow');
  if (shadows.length) Object.assign(out, silkShadowMetrics(shadows));
  const kpis = receipts.accepted.filter((a) => a.operation === 'silk.kpi');
  if (kpis.length) Object.assign(out, silkKpiMetrics(kpis));
  return out;
}
/** Hàng §5 từ biên nhận silk.shadow. */
function silkShadowMetrics(shadows) {
  const out = {};
  const apps = shadows.map((a) => ({ a, j: parsed(a, 'bizcity_silk_gate_shadow@1') }));
  const bad = apps.filter((x) => !x.j).map((x) => x.a.app);
  if (bad.length) {
    const why = { status: 'UNKNOWN', value: null, source: SILK_SHADOW_SOURCE, reason: `silk.shadow did not print a shadow report for ${bad.join(', ')}` };
    for (const id of ['silk_task_coverage', 'silk_missing_rate', 'silk_decision_mix', 'silk_version_integrity', 'silk_process_cost']) out[id] = why;
    return out;
  }
  return silkShadowRows(shadows, apps);
}
function silkShadowRows(shadows, apps) {
  const out = {};
  const js = apps.map((x) => x.j);
  const business = sum(js, (j) => j.business ?? 0);
  const per = apps.map(({ a, j }) => ({ app: a.app, head: a.head.slice(0, 12), prs: j.prs, business: j.business, by_status: j.by_status }));
  // tử số đếm trên CHÍNH các PR nghiệp vụ: by_status gồm cả PR không nghiệp vụ có dòng Silk (COVERED) ⇒ không dùng được làm tử số
  const bizRows = js.flatMap((j) => (j.rows ?? []).filter((r) => r.business));
  const rate = (k) => (business > 0 && bizRows.length === business ? silkMeasured(silkRatio(bizRows.filter((r) => r.status === k).length, business), SILK_SHADOW_SOURCE, { apps: per }) : silkUnknown(business > 0 ? 'shadow rows do not match its business count' : 'no business PR in the shadow window — denominator is zero', SILK_SHADOW_SOURCE));
  out.silk_task_coverage = rate('COVERED');
  out.silk_missing_rate = rate('MISSING');
  const rows = bizRows;
  const mix = Object.fromEntries(DECISIONS.map((d) => [d, sum(rows, (r) => ((r.decisions ?? []).some((x) => x === d || x.startsWith(`${d} `)) ? 1 : 0))]));
  out.silk_decision_mix = rows.length ? silkMeasured(mix, SILK_SHADOW_SOURCE, { of_prs: rows.length, note: 'PRs that declare each decision; one PR can declare several; no target distribution' }) : silkUnknown('no business PR in the shadow window', SILK_SHADOW_SOURCE);
  const codes = (k) => sum(js, (j) => j.by_code?.[k] ?? 0);
  out.silk_version_integrity = silkMeasured({ VERSION_NOT_BUMPED: codes('VERSION_NOT_BUMPED'), EVOLVE_WITHOUT_CHANGE: codes('EVOLVE_WITHOUT_CHANGE') }, SILK_SHADOW_SOURCE, { note: 'PRs flagged by the gate; 0 is the goal' });
  const prs = sum(js, (j) => j.prs ?? 0); const ms = shadows.map((a) => a.receipt.duration_ms);
  out.silk_process_cost = prs > 0 && ms.every((x) => Number.isInteger(x))
    ? silkMeasured({ gate_ms_per_pr: Math.round(sum(ms, (x) => x) / prs), tokens: 'UNKNOWN' }, SILK_SHADOW_SOURCE, { note: 'wall time of the shadow gate run ÷ PRs; tokens stay UNKNOWN until opensilk-benchmarks measures them' })
    : silkUnknown('receipt has no run time (older CLI) or no PR', SILK_SHADOW_SOURCE);
  return out;
}
/** Hàng §5 từ biên nhận silk.kpi. */
function silkKpiMetrics(kpis) {
  const out = {};
  const apps = kpis.map((a) => ({ a, j: parsed(a, 'bizcity_silk_kpi@1') }));
  const bad = apps.filter((x) => !x.j || (x.j.repos ?? []).some((r) => r.status !== 'OK')).map((x) => x.a.app); // repo UNKNOWN (vd thiếu index) ⇒ không cộng như 0
  if (bad.length) {
    const why = { status: 'UNKNOWN', value: null, source: SILK_KPI_SOURCE, reason: `silk.kpi did not give a usable KPI report for ${bad.join(', ')}` };
    out.silk_native_capture = why; out.silk_cross_repo_reuse = why;
    return out;
  }
  const js = apps.map((x) => x.j);
  const native = sum(js, (j) => j.native ?? 0); const retro = sum(js, (j) => j.retrospective ?? 0);
  out.silk_native_capture = native + retro > 0
    ? silkMeasured(silkRatio(native, native + retro), SILK_KPI_SOURCE, { note: 'native ÷ (native + retrospective) Silks; retrospective Silks never count for UIU-05b' })
    : silkUnknown('no Silk with an origin — denominator is zero', SILK_KPI_SOURCE);
  const reused = js.map((j) => j.reused_by_other_repo);
  out.silk_cross_repo_reuse = reused.every((x) => Number.isInteger(x))
    ? silkMeasured(sum(reused, (x) => x), SILK_KPI_SOURCE, { declared: sum(js, (j) => (j.declared_reuse ?? []).length) })
    : silkUnknown(`the KPI could not resolve reuse in other repos (needs the library, --library) — declared: ${sum(js, (j) => (j.declared_reuse ?? []).length)}`, SILK_KPI_SOURCE);
  return out;
}

// ── Silk Lifecycle Maturity — [2026-12-20 12:57 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-10 ──
//   Nguồn: biên nhận `tool run silk.maturity`. Một lượt có thể gồm nhiều repo (--with); hai lượt cùng nói về một repo ⇒ UNKNOWN, không cộng đôi.
//   Số đo lấy nguyên từ công cụ, sau khi tính lại digest của bảng. Mẫu số 0 ⇒ UNKNOWN. Chưa có sổ của repo nào ⇒ nêu tên, vì "0 quy tắc đã kiểm" khi đó chỉ là cận dưới.
export const MATURITY_SOURCE = '`bizcity tool run silk.maturity --receipt` receipts (pinned tool, digest re-checked)';
const MATURITY_IDS = ['silk_maturity_levels', 'silk_rule_verification', 'silk_conformance', 'silk_evidence_freshness', 'silk_verified_reuse', 'silk_loop_closure'];
const maturityDigest = ({ digest, ...body }) => `sha256:${sha256(JSON.stringify(body))}`; // eslint-disable-line no-unused-vars
/** Vì sao các biên nhận maturity không dùng được; null khi dùng được. */
function maturityProblem(apps) {
  const bad = apps.filter((x) => !x.j || x.j.digest !== maturityDigest(x.j)).map((x) => x.a.app);
  if (bad.length) return `silk.maturity did not give an intact report for ${bad.join(', ')}`;
  const repos = apps.flatMap((x) => x.j.repos.map((r) => r.repo));
  const twice = [...new Set(repos.filter((r, i) => repos.indexOf(r) !== i))];
  if (twice.length) return `more than one receipt covers ${twice.join(', ')}`;
  const dirty = apps.flatMap((x) => x.j.repos.filter((r) => !r.clean).map((r) => r.repo));
  return dirty.length ? `measured on a dirty tree: ${dirty.join(', ')}` : null;
}
export function maturityMetrics(receipts) {
  const runs = receipts.accepted.filter((a) => a.operation === 'silk.maturity');
  if (!runs.length) return {};
  const apps = runs.map((a) => ({ a, j: parsed(a, 'bizcity_silk_maturity@1') }));
  const why = maturityProblem(apps);
  if (why) return Object.fromEntries(MATURITY_IDS.map((id) => [id, silkUnknown(why, MATURITY_SOURCE)]));
  const all = apps.map((x) => x.j.summary);
  const repos = apps.flatMap((x) => x.j.repos);
  const noLedger = repos.filter((r) => !r.evidence.given).map((r) => r.repo);
  const extra = noLedger.length ? { note: `no evidence ledger given for ${noLedger.join(', ')} — a lower bound` } : {};
  const rate = (k, none) => { const den = sum(all, (s) => s[k].den); return den > 0 ? silkMeasured(silkRatio(sum(all, (s) => s[k].num), den), MATURITY_SOURCE, extra) : silkUnknown(none, MATURITY_SOURCE); };
  const silks = sum(all, (s) => s.silks);
  const levels = Object.fromEntries(Object.keys(all[0].level_distribution).map((l) => [l, sum(all, (s) => s.level_distribution[l])]));
  return {
    silk_maturity_levels: silks > 0 ? silkMeasured(levels, MATURITY_SOURCE, { ...extra, silks, repos: repos.map((r) => ({ repo: r.repo, head: r.commit.slice(0, 12), runs: r.evidence.runs, rejected: r.evidence.rejected.length })) }) : silkUnknown('no Silk found', MATURITY_SOURCE),
    silk_rule_verification: rate('rule_verification_coverage', 'no rule found'),
    silk_conformance: rate('conformance_coverage', 'no rule found'),
    silk_evidence_freshness: rate('evidence_freshness', 'no rule is linked to a recorded run yet — denominator is zero'),
    silk_verified_reuse: silks > 0 ? silkMeasured({ verified: sum(all, (s) => s.verified_reuse), 'cross-repo': sum(all, (s) => s.verified_cross_repo_reuse) }, MATURITY_SOURCE, { note: 'later tasks with a receipt before the code and passing runs; declared reuse is not counted' }) : silkUnknown('no Silk found', MATURITY_SOURCE),
    silk_loop_closure: rate('learning_loop_closure', 'no task with a Silk receipt yet — denominator is zero'),
  };
}
