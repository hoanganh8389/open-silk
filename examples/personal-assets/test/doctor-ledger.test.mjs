// [2026-12-06 08:20 PM Johnny Chu - Chu Hoàng Anh] FL-03b (FL-AT13) — check `ledger` của doctor: tra bài học của thao tác rủi ro TRƯỚC khi làm; chỉ đọc, local.
//   Sổ không đọc được ⇒ warn (degraded, KHÔNG pass); thao tác rủi ro có bằng chứng cũ / thiếu ⇒ fail, không miễn được; không có kết quả ≠ an toàn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS, LEDGER_OPS } from '../doctor.mjs';

const check = CHECKS.find((c) => c.id === 'ledger');
const rec = (op, over = {}) => ({ operation: op, search_status: 'matched', matched_cases: [{ failureId: 'open-silk:L-1', evidenceState: 'usable' }], unresolved_blockers: [], gate: { blocked: false, waivable: false }, ...over });
const fake = (f) => ({ ledger: async (op) => f(op) });

test('check có trong doctor và hỏi các thao tác rủi ro đã khai ở bản đồ', () => {
  assert.ok(check); assert.deepEqual([...LEDGER_OPS].sort(), ['action.write', 'migrate.apply', 'module.upgrade', 'start']);
});

test('có bài học và không bị chặn ⇒ pass, nêu số bài học đã kiểm chứng', async () => {
  const r = await check.run(fake((op) => rec(op)));
  assert.equal(r.status, 'pass'); assert.match(r.message, /migrate\.apply: 1 lesson\(s\), 1 verified/);
});

test('không có bài học khớp ⇒ pass nhưng nói rõ "not proof of safety" (không ghi an toàn)', async () => {
  const r = await check.run(fake((op) => rec(op, { search_status: 'no_match', matched_cases: [] })));
  assert.equal(r.status, 'pass'); assert.match(r.message, /not proof of safety/);
});

test('sổ không đọc được ⇒ warn, KHÔNG pass; kèm cách sửa', async () => {
  const r = await check.run(fake((op) => (op === 'migrate.apply' ? rec(op, { search_status: 'unavailable', matched_cases: [] }) : rec(op))));
  assert.equal(r.status, 'warn'); assert.match(r.message, /migrate\.apply/); assert.match(r.message, /NOT a pass/); assert.match(r.remedy, /open-silk checkout/);
});

test('thao tác rủi ro có bằng chứng cũ ⇒ fail, ghi mã bài học, nói không miễn được', async () => {
  const blocked = (op) => rec(op, { search_status: 'stale', unresolved_blockers: [{ code: 'FL_STALE_EVIDENCE', failureId: 'open-silk:L-9', blocking: true, text: 'biên nhận cũ' }], gate: { blocked: true, waivable: false } });
  const r = await check.run(fake((op) => (op === 'module.upgrade' ? blocked(op) : rec(op))));
  assert.equal(r.status, 'fail'); assert.match(r.message, /module\.upgrade: open-silk:L-9/); assert.match(r.remedy, /cannot be waived/);
});

// [2026-12-07 05:30 PM Johnny Chu - Chu Hoàng Anh] FL-03b — sửa test sổ thật: bản trước giả định sai "sổ thật không bao giờ fail". Biên nhận cũ của một thao tác risky là chặn THẬT (doctor fail đúng thiết kế); test chỉ đòi: công cụ đọc được sổ (không "unavailable"), và nếu fail thì phải nêu mã bài học + nói không miễn được.
test('trên sổ thật của repo: công cụ đọc được sổ (không crash, không "unavailable"); pass nêu đủ bốn thao tác, fail nêu mã bài học và không miễn được', async () => {
  const r = await check.run({});
  assert.ok(['pass', 'fail'].includes(r.status), `warn = sổ không đọc được (công cụ hỏng), không chấp nhận: ${r.status}: ${r.message}`);
  assert.doesNotMatch(r.message, /unavailable/, r.message);
  if (r.status === 'pass') for (const op of LEDGER_OPS) assert.match(r.message, new RegExp(op.replace('.', '\\.') + ': '));
  else {
    assert.match(r.message, /open-silk:L-\d+/, 'chặn phải dẫn mã bài học thật');
    assert.match(r.remedy, /cannot be waived/);
  }
});
