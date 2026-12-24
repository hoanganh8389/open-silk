// [2026-12-04 06:46 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 5 (Trust Foundation Scoreboard, đặc tả §11.3–11.4) — luật tính của tools/trust-scoreboard.mjs:
//   bỏ qua / chưa chạy / chưa có bằng chứng / bằng chứng cũ KHÔNG BAO GIỜ thành PASS; N/A cần lý do; trụ cột trống không bị bỏ im lặng;
//   độ phủ + blocker + "tạm"; mỗi phạm vi tính riêng; thước đo thật hợp lệ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const T = await import('../../../tools/trust-scoreboard.mjs');
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

test('TAP: chỉ ca cấp đầu; ok / not ok / # SKIP / # TODO', () => {
  const tap = ['TAP version 13', '# Subtest: a', 'ok 1 - a', '    ok 1 - con không tính', 'not ok 2 - b', 'ok 3 - c # SKIP không có TEST_DATABASE_URL', 'ok 4 - d # TODO sau', '1..4'].join('\n');
  assert.deepEqual(T.parseTap(tap), [{ name: 'a', status: 'pass' }, { name: 'b', status: 'fail' }, { name: 'c', status: 'skip' }, { name: 'd', status: 'todo' }]);
});

const ck = (evidence, o = {}) => ({ id: 'X.1', pillar: 'T01', scope: 'core', mandatory: true, weight: 1, what: 'x', evidence, ...o });
const same = () => 'h1';
test('trạng thái phép kiểm: bỏ qua / chưa chạy / thiếu bằng chứng / bằng chứng cũ / tệp hỏng / thiếu ca ⇒ không bao giờ PASS', () => {
  const ev = (tests, exit = 0, sha = 'h1') => ({ files: { 'a.test.mjs': { sha, exit, tests } }, tools: { 'node tools/k.mjs --check': { sha: 'h1', exit } } });
  const t = ck({ kind: 'test', file: 'a.test.mjs' });
  assert.equal(T.checkResult(t, ev([{ name: 'x', status: 'pass' }]), same).status, 'PASS');
  assert.equal(T.checkResult(t, ev([{ name: 'x', status: 'pass' }, { name: 'y', status: 'skip' }]), same).status, 'SKIPPED');
  assert.equal(T.checkResult(t, ev([{ name: 'x', status: 'fail' }, { name: 'y', status: 'skip' }]), same).status, 'FAIL');
  assert.equal(T.checkResult(t, null, same).status, 'UNKNOWN', 'chưa chạy');
  assert.match(T.checkResult(t, ev([{ name: 'x', status: 'pass' }], 0, 'cũ'), same).reason, /bằng chứng cũ/);
  assert.equal(T.checkResult(t, ev([{ name: 'x', status: 'pass' }], 0, 'cũ'), same).status, 'UNKNOWN');
  assert.equal(T.checkResult(t, ev([], 1), same).status, 'BLOCKED', 'tệp hỏng khi nạp');
  const ten = ck({ kind: 'test', file: 'a.test.mjs', names: ['vòng F1', 'không có'] });
  assert.match(T.checkResult(ten, ev([{ name: 'vòng F1 trọn', status: 'pass' }]), same).reason, /không thấy ca: không có/);
  const ten1 = ck({ kind: 'test', file: 'a.test.mjs', names: ['vòng F1'] });
  assert.equal(T.checkResult(ten1, ev([{ name: 'vòng F1 trọn', status: 'pass' }, { name: 'khác', status: 'fail' }]), same).status, 'PASS', 'chỉ chấm ca được chọn');
  assert.equal(T.checkResult(ck({ kind: 'missing', why: 'chưa làm' }), null, same).status, 'UNKNOWN');
  assert.equal(T.checkResult(ck({ kind: 'na' }), null, same).status, 'UNKNOWN', 'N/A không lý do không được bỏ khỏi mẫu số');
  assert.equal(T.checkResult(ck({ kind: 'na', why: 'không có bộ đệm ở bản này' }), null, same).status, 'NOT_APPLICABLE');
  const tool = ck({ kind: 'tool', cmd: ['node', 'tools/k.mjs', '--check'] });
  assert.equal(T.checkResult(tool, ev([], 0), same).status, 'PASS');
  assert.equal(T.checkResult(tool, ev([], 1), same).status, 'FAIL');
  // [2026-12-05 02:25 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 8 — L-165: thoát 0 mà công cụ tự báo KHÔNG ĐẠT ⇒ FAIL, không PASS giả
  const gia = T.checkResult(tool, { tools: { 'node tools/k.mjs --check': { sha: 'h1', exit: 0, says: 'KHÔNG ĐẠT', tail: 'MỚI 42 / KẾT LUẬN: KHÔNG ĐẠT' } } }, same);
  assert.equal(gia.status, 'FAIL'); assert.match(gia.reason, /mã thoát 0 nhưng công cụ tự báo KHÔNG ĐẠT — MỚI 42/);
  // [2026-12-04 09:05 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 6 — máy kiểm cần repo app thật: thiếu ⇒ SKIPPED (không bao giờ PASS); có ⇒ nguồn gốc là commit của repo app
  const ma = ck({ kind: 'tool', cmd: ['node', 'tools/k.mjs', '--ketoan', '${OPENSILK_KETOAN_DIR}'], requires: { env: ['OPENSILK_KETOAN_DIR'] } });
  const key = 'node tools/k.mjs --ketoan ${OPENSILK_KETOAN_DIR}';
  assert.deepEqual(T.checkResult(ma, { tools: { [key]: { sha: 'h1', skipped: 'thiếu biến môi trường OPENSILK_KETOAN_DIR' } } }, same), { status: 'SKIPPED', reason: 'chưa chạy được: thiếu biến môi trường OPENSILK_KETOAN_DIR' });
  assert.match(T.checkResult(ma, { tools: { [key]: { sha: 'h1', exit: 0, refs: { 'open-ketoan': '10423fa9abcdef' } } } }, same).reason, /mã thoát 0 · open-ketoan@10423fa9ab/);
  assert.match(T.checkResult(ma, { tools: { [key]: { sha: 'h1', exit: 1, tail: 'KẾT LUẬN: KHÔNG ĐẠT' } } }, same).reason, /mã thoát 1 — KẾT LUẬN: KHÔNG ĐẠT/);
  const sai = { version: 't', changelog: [], pillars: [{ id: 'T01', name: 'A', weight: 100 }], checks: [{ ...ma, evidence: { ...ma.evidence, requires: { env: ['thuong'], refs: [['x', 'KHAC']] } } }] };
  const loi = T.validateRubric(sai, () => true).join('\n');
  assert.match(loi, /requires\.env phải là tên biến/); assert.match(loi, /refs .* phải trỏ biến/); assert.match(loi, /OPENSILK_KETOAN_DIR\} chưa khai/);
});

// [2026-12-05 02:12 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 8 — chính sách T04: nợ nâng cấp đã công bố có hạn chót ⇒ WARN (không điểm, không blocker); quá hạn / lỗi khác hình ⇒ FAIL
test('nợ nâng cấp: còn hạn + đúng hình ⇒ WARN không blocker, vẫn hiện riêng; quá hạn / thiếu export / vượt số lỗi ⇒ FAIL', () => {
  const debt = { why: 'kysely 0.27 → 0.28', until: '2027-01-03', require: ['thiếu 0'], cap: { re: 'MỚI (\\d+)', max: 42 } };
  const c = ck({ kind: 'tool', cmd: ['node', 'tools/ma.mjs'] }, { id: 'm', debt });
  const ev = (tail, at = '2026-12-05T10:00:00Z') => ({ at, tools: { 'node tools/ma.mjs': { sha: 'h1', exit: 1, tail } } });
  const dung = 'khớp tên: 73 import · thiếu 0 / khớp kiểu: mốc 0 lỗi · MỚI 42 · hết 0';
  const w = T.checkResult(c, ev(dung), same);
  assert.equal(w.status, 'WARN'); assert.equal(w.debt, true); assert.match(w.reason, /nợ nâng cấp đã chấp nhận tới 2027-01-03/);
  assert.equal(T.checkResult(c, ev(dung, '2027-01-04T00:00:00Z'), same).status, 'FAIL', 'quá hạn');
  assert.match(T.checkResult(c, ev(dung, '2027-01-04T00:00:00Z'), same).reason, /QUÁ HẠN 2027-01-03/);
  assert.match(T.checkResult(c, ev('khớp tên: 73 import · thiếu 2 / MỚI 42'), same).reason, /KHÁC hình/, 'thiếu export ⇒ không miễn');
  assert.equal(T.checkResult(c, ev('thiếu 0 / MỚI 43'), same).status, 'FAIL', 'thêm lỗi kiểu mới ngoài nợ ⇒ không miễn');
  assert.equal(T.checkResult({ ...c, debt: undefined }, ev(dung), same).status, 'FAIL', 'không khai nợ ⇒ FAIL');
  const s = T.scoreScope({ version: 't', changelog: [], pillars: [{ id: 'T01', name: 'A', weight: 100 }], checks: [{ ...c, weight: 1 }, ck({}, { id: 'p', weight: 1 })] }, 'core', { m: w, p: { status: 'PASS' } });
  assert.deepEqual([s.score, s.coverage, s.blockers.length, s.debts.map((x) => x.id), s.provisional], [50, 100, 0, ['m'], false], 'WARN nợ: không điểm, có phủ, không blocker');
  const md = T.render({ version: 't', changelog: [], pillars: [{ id: 'T01', name: 'A', weight: 100 }], checks: [c] }, { ...ev(dung), commit: 'abc1234567', node: 'v24', db: true, dirty: false }, same);
  assert.match(md, /### Nợ nâng cấp đã chấp nhận \(1\)/); assert.match(md, /⚠ `m` WARN/);
});

const rub = (checks) => ({ version: 't', changelog: [], pillars: [{ id: 'T01', name: 'A', weight: 60 }, { id: 'T02', name: 'B', weight: 40 }], checks });
test('điểm bảo thủ + độ phủ + blocker + tạm; trụ cột trống không bị bỏ im lặng; N/A có lý do bỏ khỏi mẫu số và được công bố', () => {
  const checks = [ck({}, { id: 'a', weight: 3 }), ck({}, { id: 'b', weight: 1 }), ck({}, { id: 'c', pillar: 'T02', weight: 1 })];
  const all = T.scoreScope(rub(checks), 'core', { a: { status: 'PASS' }, b: { status: 'PASS' }, c: { status: 'PASS' } });
  assert.deepEqual([all.score, all.coverage, all.blockers.length, all.provisional], [100, 100, 0, false]);
  const mot = T.scoreScope(rub(checks), 'core', { a: { status: 'PASS' }, b: { status: 'FAIL' }, c: { status: 'SKIPPED' } });
  assert.equal(mot.score, 45, '60 × 3/4 = 45; trụ cột B: bỏ qua không có điểm');
  assert.equal(mot.coverage, 60, 'FAIL có kết quả (tính phủ); SKIPPED không');
  assert.deepEqual(mot.blockers.map((c) => c.id), ['b', 'c']);
  assert.equal(mot.provisional, true);
  const trong = T.scoreScope(rub([ck({}, { id: 'a' })]), 'core', { a: { status: 'PASS' } });
  assert.equal(trong.score, 60, 'trụ cột B không có phép kiểm ⇒ UNKNOWN cả 40 điểm, không bỏ khỏi mẫu số');
  assert.equal(trong.blockers[0].virtual, true);
  const na = T.scoreScope(rub([ck({}, { id: 'a' }), ck({}, { id: 'c', pillar: 'T02' })]), 'core', { a: { status: 'PASS' }, c: { status: 'NOT_APPLICABLE' } });
  assert.deepEqual([na.score, na.excludedWeight, na.naChecks.length, na.blockers.length], [100, 40, 1, 0]);
  const warn = T.scoreScope(rub([ck({}, { id: 'a' }), ck({}, { id: 'w', pillar: 'T02' }), ck({}, { id: 'w2', pillar: 'T02', warnCounts: true })]), 'core', { a: { status: 'PASS' }, w: { status: 'WARN' }, w2: { status: 'WARN' } });
  assert.equal(warn.score, 80, 'WARN chỉ có điểm khi phép kiểm khai warnCounts');
  const app = T.scoreScope(rub([ck({}, { id: 'a' }), ck({}, { id: 'x', scope: 'app:mau' })]), 'app:mau', { a: { status: 'PASS' }, x: { status: 'PASS' } });
  assert.equal(app.score, 60, 'phạm vi app tính riêng — PASS của lõi không vào điểm app');
});

test('thước đo thật hợp lệ (tổng 100, mã duy nhất, tệp bằng chứng có thật); thước đo sai bị bắt', () => {
  const real = JSON.parse(readFileSync(`${ROOT}docs/trust/trust-rubric.json`, 'utf8'));
  assert.deepEqual(T.validateRubric(real), []);
  assert.equal(real.pillars.reduce((s, p) => s + p.weight, 0), 100);
  const bad = { ...real, pillars: real.pillars.map((p, i) => (i ? p : { ...p, weight: p.weight + 1 })), checks: [...real.checks, real.checks[0], { ...real.checks[1], id: 'Z.1', evidence: { kind: 'test', file: 'khong-co.test.mjs' } }, { ...real.checks[1], id: 'Z.2', evidence: { kind: 'missing' } }] };
  const errs = T.validateRubric(bad).join('\n');
  assert.match(errs, /tổng trọng số trụ cột 101 ≠ 100/); assert.match(errs, /mã trùng/); assert.match(errs, /không có tệp test khong-co/); assert.match(errs, /'missing' phải nói vì sao/);
});

test('bản .md dựng tất định; chưa đo ⇒ nói rõ "chưa đo", mọi phép kiểm UNKNOWN, TẠM', () => {
  const real = JSON.parse(readFileSync(`${ROOT}docs/trust/trust-rubric.json`, 'utf8'));
  const md = T.render(real, null, () => null);
  assert.equal(md, T.render(real, null, () => null));
  assert.match(md, /\*\*chưa đo\*\*/);
  assert.match(md, /## Phạm vi `core`\n\n\*\*Điểm 0\.0 \/ 100 · độ phủ 0\.0 % · blocker \d+ · TẠM/);
  assert.match(md, /## Phạm vi `app:personal-assets`/);
  assert.doesNotMatch(md, /\| PASS \|/);
});

// [2026-12-05 05:12 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 10 (chủ chỉ đạo "đưa trust-scoreboard vào lệnh phát hành") — CỔNG PHÁT HÀNH: chặn thoái lui, bằng chứng cũ, mã đổi sau lần đo, nợ quá hạn; KHÔNG đòi hết blocker
const gateRub = { version: 'g1', changelog: [], pillars: [{ id: 'T01', name: 'A', weight: 100 }] };
const sc = (results, checks) => T.scoreScope({ ...gateRub, checks }, 'core', results);
const gk = (id, weight = 1) => ({ id, pillar: 'T01', scope: 'core', mandatory: true, weight, what: id, evidence: { kind: 'missing', why: 'x' } });
const base = (o = {}) => ({ rubric: 'g1', scopes: { core: { score: 50, coverage: 100, blockers: ['b'], debts: [] } }, ...o });
const gate = (o = {}) => {
  const checks = [gk('a'), gk('b')];
  const scopes = { core: sc({ a: { status: 'PASS' }, b: { status: 'FAIL' } }, checks) };
  return T.gateDecision({ rubric: gateRub, evidence: { rubric: 'g1', codeHash: 'h' }, baseline: base(), scopes, codeHashNow: 'h', today: '2026-12-05', checks: [], ...o });
};

test('cổng phát hành: đúng baseline + mã không đổi ⇒ ĐẠT dù còn blocker (blocker đã có ở baseline vẫn được IN)', () => {
  const g = gate();
  assert.equal(g.ok, true, g.problems.join(' | '));
  assert.match(g.lines.join('\n'), /core: điểm 50\.0 \(baseline 50\.0\) · độ phủ 100\.0 % \(baseline 100\.0 %\) · blocker 1/);
  assert.match(g.lines.join('\n'), /blocker b FAIL \(đã có ở baseline\)/);
});

test('cổng phát hành chặn: thoái lui điểm · độ phủ · blocker MỚI · mã đổi · thước đo lệch · thiếu bằng chứng / baseline', () => {
  const checks = [gk('a'), gk('b')];
  const nho = sc({ a: { status: 'FAIL' }, b: { status: 'FAIL' } }, checks); // điểm 0, blocker a + b
  const g1 = gate({ scopes: { core: nho } });
  assert.match(g1.problems.join('\n'), /điểm 0\.0 thấp hơn baseline 50\.0/); assert.match(g1.problems.join('\n'), /blocker MỚI so với baseline: a/);
  const phu = sc({ a: { status: 'PASS' }, b: { status: 'UNKNOWN' } }, checks); // điểm 50, độ phủ 50
  assert.match(gate({ scopes: { core: phu } }).problems.join('\n'), /độ phủ 50\.0 % thấp hơn baseline 100\.0 %/);
  assert.match(gate({ codeHashNow: 'khac' }).problems.join('\n'), /mã .* đã đổi sau lần đo/);
  assert.match(gate({ evidence: { rubric: 'g0', codeHash: 'h' } }).problems.join('\n'), /bằng chứng đo theo thước đo g0, hiện hành g1/);
  assert.match(gate({ baseline: base({ rubric: 'g0' }) }).problems.join('\n'), /baseline đo theo thước đo g0.*không so điểm hai thước đo/);
  assert.match(gate({ baseline: null }).problems.join('\n'), /chưa có docs\/trust\/trust-baseline\.json/);
  assert.match(gate({ evidence: null }).problems[0], /chưa có bằng chứng đo/);
  assert.match(gate({ baseline: base({ scopes: {} }) }).problems.join('\n'), /phạm vi core chưa có trong baseline/);
  assert.ok(g1.problems.every((p) => p.length > 20), 'mỗi vấn đề có câu đủ nghĩa / cách sửa');
});

test('cổng phát hành: nợ nâng cấp đã chấp nhận mà HÔM NAY quá hạn ⇒ chặn (dù lúc đo còn hạn); chưa tới hạn ⇒ qua', () => {
  const checks = [{ id: 'm', status: 'WARN', debt: true, debtUntil: '2027-01-03' }];
  assert.equal(gate({ checks, today: '2027-01-03' }).ok, true, 'đúng ngày hạn vẫn còn hạn');
  const g = gate({ checks, today: '2027-01-04' });
  assert.equal(g.ok, false); assert.match(g.problems.join('\n'), /nợ nâng cấp m quá hạn 2027-01-03 \(hôm nay 2027-01-04\)/);
});

test('ratchet: chỉ nâng baseline, không ghi thấp hơn; đổi thước đo thì cho ghi lại; codeHash tất định, đổi nội dung / tên là đổi', () => {
  const checks = [gk('a'), gk('b')];
  const tot = { core: sc({ a: { status: 'PASS' }, b: { status: 'PASS' } }, checks) };
  const xau = { core: sc({ a: { status: 'FAIL' }, b: { status: 'PASS' } }, checks) };
  const up = T.ratchetDecision(base(), 'g1', tot);
  assert.equal(up.ok, true); assert.deepEqual(up.next.scopes.core, { score: 100, coverage: 100, blockers: [], debts: [] });
  const down = T.ratchetDecision(base({ scopes: { core: { score: 100, coverage: 100, blockers: [], debts: [] } } }), 'g1', xau);
  assert.equal(down.ok, false); assert.match(down.worse.join(' | '), /core: điểm 50\.0 < 100\.0.*core: blocker mới a/);
  assert.equal(T.ratchetDecision(base({ rubric: 'g0', scopes: { core: { score: 100, coverage: 100, blockers: [], debts: [] } } }), 'g1', xau).ok, true, 'thước đo đổi ⇒ ghi lại (git diff cho người duyệt)');
  assert.equal(T.ratchetDecision(null, 'g1', xau).ok, true, 'lần đầu');
  const files = { 'b.mjs': 'x', 'a.mjs': 'y' };
  const rd = (f) => files[f];
  const h1 = T.codeHashOf(['b.mjs', 'a.mjs'], rd);
  assert.equal(h1, T.codeHashOf(['a.mjs', 'b.mjs'], rd), 'không phụ thuộc thứ tự');
  assert.notEqual(h1, T.codeHashOf(['a.mjs', 'b.mjs'], (f) => files[f] + '!'), 'đổi nội dung');
  assert.notEqual(h1, T.codeHashOf(['a.mjs', 'c.mjs'], () => 'x'), 'đổi tên / tập tệp');
});

// [2026-12-22 10:46 PM Johnny Chu - Chu Hoàng Anh] TRUST-PREFLIGHT — --run kiểm biến môi trường trước khi chạy
test('TRUST-PREFLIGHT: missingRunEnv gom TEST_DATABASE_URL + requires.env, nêu phép kiểm cần biến; đủ biến ⇒ rỗng', () => {
  const r = { checks: [
    { id: 'X1', evidence: { kind: 'tool', cmd: ['node', 'a.mjs', '${APP_DIR}'], requires: { env: ['APP_DIR'] } } },
    { id: 'X2', evidence: { kind: 'tool', cmd: ['node', 'b.mjs'], requires: { env: ['APP_DIR', 'TEST_DATABASE_URL'] } } },
    { id: 'X3', evidence: { kind: 'test', file: 'x.test.mjs' } },
  ] };
  assert.deepEqual(T.missingRunEnv(r, {}), [{ name: 'TEST_DATABASE_URL', checks: ['test có CSDL', 'X2'] }, { name: 'APP_DIR', checks: ['X1', 'X2'] }]);
  assert.deepEqual(T.missingRunEnv(r, { TEST_DATABASE_URL: 'postgres://x' }).map((x) => x.name), ['APP_DIR']);
  assert.deepEqual(T.missingRunEnv(r, { TEST_DATABASE_URL: 'postgres://x', APP_DIR: '/a' }), []);
});

test('TRUST-PREFLIGHT: thước đo thật — mỗi biến requires.env đều được kiểm trước khi chạy', () => {
  const rubric = JSON.parse(readFileSync(new URL('../../../docs/trust/trust-rubric.json', import.meta.url), 'utf8'));
  const declared = new Set(rubric.checks.flatMap((c) => c.evidence?.requires?.env ?? []));
  const names = new Set(T.missingRunEnv(rubric, {}).map((x) => x.name));
  for (const v of declared) assert.ok(names.has(v), v);
  assert.ok(names.has('TEST_DATABASE_URL'));
});

// [2026-12-24 02:03 PM Johnny Chu - Chu Hoàng Anh] TRUST-TOOLS (L-239) — --run kiểm bộ phân tích đã cài trước khi chạy (0.9.11: lean-code BỊ CHẶN không ai biết)
test('TRUST-TOOLS: missingRunTools nêu gói phân tích chưa cài của bước dùng nó; đủ gói hoặc không có bước ⇒ rỗng', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'ttools-'));
  try {
    const dir = path.join(root, 'tools', 'lean-code');
    mkdirSync(path.join(dir, 'node_modules', 'jscpd'), { recursive: true });
    writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ devDependencies: { jscpd: '4.3.0', 'dependency-cruiser': '16.10.4' } }));
    writeFileSync(path.join(dir, 'node_modules', 'jscpd', 'package.json'), '{}');
    const r = { checks: [{ id: 'T09.code-quality', evidence: { kind: 'tool', cmd: ['node', 'tools/kiem-lean-code.mjs'] } }, { id: 'X', evidence: { kind: 'tool', cmd: ['node', 'tools/khac.mjs'] } }] };
    assert.deepEqual(T.missingRunTools(r, root), [{ dir: 'tools/lean-code', missing: ['dependency-cruiser'], checks: ['T09.code-quality'] }]);
    mkdirSync(path.join(dir, 'node_modules', 'dependency-cruiser'), { recursive: true });
    writeFileSync(path.join(dir, 'node_modules', 'dependency-cruiser', 'package.json'), '{}');
    assert.deepEqual(T.missingRunTools(r, root), []);
    assert.deepEqual(T.missingRunTools({ checks: [r.checks[1]] }, path.join(root, 'khong-co')), []);
    rmSync(path.join(dir, 'node_modules'), { recursive: true, force: true });
    assert.deepEqual(T.missingRunTools(r, root)[0].missing, ['dependency-cruiser', 'jscpd']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('TRUST-TOOLS: thước đo thật — bước kiem-lean-code được kiểm bộ phân tích', () => {
  const rubric = JSON.parse(readFileSync(new URL('../../../docs/trust/trust-rubric.json', import.meta.url), 'utf8'));
  const lean = rubric.checks.filter((c) => (c.evidence?.cmd ?? []).includes('tools/kiem-lean-code.mjs')).map((c) => c.id);
  assert.ok(lean.length >= 1, 'rubric có bước lean-code');
  const empty = mkdtempSync(path.join(tmpdir(), 'ttools-'));
  try {
    mkdirSync(path.join(empty, 'tools', 'lean-code'), { recursive: true });
    writeFileSync(path.join(empty, 'tools', 'lean-code', 'package.json'), readFileSync(path.join(ROOT, 'tools', 'lean-code', 'package.json')));
    assert.deepEqual(T.missingRunTools(rubric, empty).flatMap((x) => x.checks), lean);
  } finally { rmSync(empty, { recursive: true, force: true }); }
});

// [2026-12-24 10:25 PM Johnny Chu - Chu Hoàng Anh] TRUST-PG — preflight của --run: bước test cần container pg_dump mà container không chạy được ⇒ được nêu tên
test('TRUST-PG: missingPgContainers nêu container pg_dump không chạy được (TEST_PG_CONTAINER hoặc mặc định trong tệp test); chạy được ⇒ rỗng', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'tpg-'));
  try {
    mkdirSync(path.join(root, 't'), { recursive: true });
    writeFileSync(path.join(root, 't', 'a.test.mjs'), "const CT = process.env.TEST_PG_CONTAINER ?? 'pg-mac-dinh';");
    writeFileSync(path.join(root, 't', 'b.test.mjs'), "const x = 1;");
    const r = { checks: [{ id: 'T05.restore', evidence: { kind: 'test', file: 't/a.test.mjs' } }, { id: 'X', evidence: { kind: 'test', file: 't/b.test.mjs' } }, { id: 'Y', evidence: { kind: 'tool', cmd: ['node', 't/a.test.mjs'] } }] };
    const seen = [];
    const probe = (ok) => (ct) => { seen.push(ct); return ok.includes(ct); };
    assert.deepEqual(T.missingPgContainers(r, { root, env: {}, probe: probe([]) }), [{ container: 'pg-mac-dinh', checks: ['T05.restore'] }]);
    assert.deepEqual(seen, ['pg-mac-dinh'], 'chỉ dò container của bước test có TEST_PG_CONTAINER');
    assert.deepEqual(T.missingPgContainers(r, { root, env: { TEST_PG_CONTAINER: 'pg-dat' }, probe: probe([]) }), [{ container: 'pg-dat', checks: ['T05.restore'] }]);
    assert.deepEqual(T.missingPgContainers(r, { root, env: { TEST_PG_CONTAINER: 'pg-dat' }, probe: probe(['pg-dat']) }), []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('TRUST-PG: thước đo thật — T05.restore được kiểm container pg_dump', () => {
  const rubric = JSON.parse(readFileSync(new URL('../../../docs/trust/trust-rubric.json', import.meta.url), 'utf8'));
  const miss = T.missingPgContainers(rubric, { env: {}, probe: () => false });
  assert.ok(miss.flatMap((m) => m.checks).includes('T05.restore'), JSON.stringify(miss));
});
