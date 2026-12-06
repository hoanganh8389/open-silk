// [2026-12-07 01:40 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-22 — cổng TRIỂN KHAI theo app (tools/trust-scoreboard.mjs --deploy <phạm vi>), chủ duyệt 2026-12-07:
//   phép kiểm BẮT BUỘC FAIL / BLOCKED / UNKNOWN / SKIPPED (và WARN không phải nợ đã chấp nhận) ⇒ không deploy, KỂ CẢ blocker đã có ở baseline
//   (cổng phát hành lõi --gate vẫn chỉ chặn thoái lui — test trust-scoreboard.test.mjs). Không bắt buộc / N/A / nợ còn hạn ⇒ không chặn.
//   Phạm vi lạ, chưa đo, thước đo lệch, mã đổi sau lần đo ⇒ không deploy. CLI: mã thoát + --json cho Open-Setup, trên thước đo + bằng chứng thật của repo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const T = await import('../../../tools/trust-scoreboard.mjs');
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const TOOL = fileURLToPath(new URL('../../../tools/trust-scoreboard.mjs', import.meta.url));

const S = 'app:shop';
const rub = (checks) => ({ version: 'd1', changelog: [], pillars: [{ id: 'T01', name: 'A', weight: 60 }, { id: 'T02', name: 'B', weight: 40 }], checks });
const ck = (id, o = {}) => ({ id, pillar: 'T01', scope: S, mandatory: true, weight: 1, what: id, evidence: { kind: 'missing', why: 'x' }, ...o });
const CHECKS = [ck('a'), ck('b'), ck('opt', { mandatory: false }), ck('c2', { pillar: 'T02' })];
const ALL_PASS = { a: { status: 'PASS' }, b: { status: 'PASS' }, opt: { status: 'PASS' }, c2: { status: 'PASS' } };
function decide(results, o = {}) {
  const r = rub(o.checks ?? CHECKS);
  const scope = o.scope ?? S;
  const s = r.checks.some((c) => c.scope === scope) ? T.scoreScope(r, scope, results) : null;
  const checks = r.checks.map((c) => ({ id: c.id, scope: c.scope, status: results[c.id]?.status, debt: !!results[c.id]?.debt, debtUntil: c.debt?.until }));
  return T.deployDecision({ rubric: r, evidence: { rubric: 'd1', codeHash: 'h' }, scope, s, codeHashNow: 'h', today: '2026-12-07', checks, ...o.x });
}

test('AT-22 mọi phép kiểm bắt buộc PASS ⇒ được deploy', () => {
  assert.deepEqual(decide(ALL_PASS), { ok: true, scope: S, blockers: [], problems: [] });
});

test('AT-22 phép kiểm bắt buộc FAIL / BLOCKED / UNKNOWN / SKIPPED / WARN-không-nợ ⇒ không deploy, nêu mã + trạng thái + lý do', () => {
  for (const st of ['FAIL', 'BLOCKED', 'UNKNOWN', 'SKIPPED', 'WARN']) {
    const d = decide({ ...ALL_PASS, b: { status: st, reason: `lý do ${st}` } });
    assert.equal(d.ok, false, st);
    assert.deepEqual(d.blockers, [{ id: 'b', status: st, reason: `lý do ${st}` }], st);
    assert.match(d.problems.join('\n'), new RegExp(`phép kiểm bắt buộc b ${st} — lý do ${st}`));
  }
  const two = decide({ ...ALL_PASS, a: { status: 'SKIPPED', reason: 's' }, c2: { status: 'UNKNOWN', reason: 'u' } });
  assert.deepEqual(two.blockers.map((b) => b.id).sort(), ['a', 'c2'], 'mọi trụ cột, không dừng ở blocker đầu');
});

test('AT-22 không chặn: phép kiểm không bắt buộc FAIL, N/A, nợ nâng cấp còn hạn; nợ quá hạn ⇒ chặn', () => {
  assert.equal(decide({ ...ALL_PASS, opt: { status: 'FAIL', reason: 'x' } }).ok, true, 'không bắt buộc');
  assert.equal(decide({ ...ALL_PASS, b: { status: 'NOT_APPLICABLE', reason: 'không dùng' } }).ok, true, 'N/A có lý do');
  const debtChecks = [ck('a'), ck('b', { debt: { why: 'app chưa nâng', until: '2026-12-31' } }), ck('c2', { pillar: 'T02' })];
  const res = { a: { status: 'PASS' }, b: { status: 'WARN', reason: 'nợ', debt: true }, c2: { status: 'PASS' } };
  assert.equal(decide(res, { checks: debtChecks }).ok, true, 'nợ đã chấp nhận còn hạn');
  const late = decide(res, { checks: debtChecks, x: { today: '2027-01-01' } });
  assert.equal(late.ok, false);
  assert.match(late.problems.join('\n'), /nợ nâng cấp b quá hạn 2026-12-31/);
});

test('AT-22 bảo thủ: phạm vi lạ, chưa đo, thước đo lệch, mã đổi sau lần đo ⇒ không deploy', () => {
  const lạ = decide(ALL_PASS, { scope: 'app:khong-co' });
  assert.equal(lạ.ok, false); assert.match(lạ.problems[0], /phạm vi app:khong-co chưa có phép kiểm nào/);
  assert.match(decide(ALL_PASS, { x: { evidence: null } }).problems[0], /chưa có bằng chứng đo/);
  assert.match(decide(ALL_PASS, { x: { evidence: { rubric: 'd0', codeHash: 'h' } } }).problems.join('\n'), /thước đo d0, hiện hành d1/);
  assert.match(decide(ALL_PASS, { x: { codeHashNow: 'khác' } }).problems.join('\n'), /mã đã đổi sau lần đo/);
});

test('AT-22 khác cổng phát hành: blocker đã có ở baseline — --gate cho qua, --deploy chặn', () => {
  const r = rub(CHECKS);
  const results = { ...ALL_PASS, b: { status: 'FAIL', reason: 'cũ' } };
  const s = T.scoreScope(r, S, results);
  const baseline = { rubric: 'd1', scopes: { [S]: T.scopeSummary(s) } };
  const g = T.gateDecision({ rubric: r, evidence: { rubric: 'd1', codeHash: 'h' }, baseline, scopes: { [S]: s }, codeHashNow: 'h', today: '2026-12-07', checks: [] });
  assert.equal(g.ok, true, 'phát hành lõi: không thoái lui ⇒ qua');
  assert.equal(decide(results).ok, false, 'deploy app: còn blocker ⇒ chặn');
});

test('AT-22 CLI trên thước đo + bằng chứng thật: --json khớp mã thoát; phạm vi lạ ⇒ 1; thiếu phạm vi ⇒ 2', () => {
  const run = (...a) => spawnSync(process.execPath, [TOOL, ...a], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
  for (const scope of ['app:personal-assets', 'core']) {
    const r = run('--deploy', scope, '--json');
    const d = JSON.parse(r.stdout);
    assert.equal(d.scope, scope);
    assert.equal(r.status, d.ok ? 0 : 1, `${scope}: mã thoát phải khớp ok`);
    assert.equal(d.ok, d.problems.length === 0);
    for (const b of d.blockers) assert.ok(['FAIL', 'BLOCKED', 'UNKNOWN', 'SKIPPED', 'WARN'].includes(b.status), JSON.stringify(b));
  }
  const unk = run('--deploy', 'app:khong-co', '--json');
  assert.equal(unk.status, 1); assert.equal(JSON.parse(unk.stdout).ok, false);
  assert.equal(run('--deploy').status, 2);
  const txt = run('--deploy', 'app:khong-co');
  assert.match(txt.stdout, /KHÔNG ĐẠT \(không deploy\)/);
});
