// L1-14 (lane 1, L1-C15) — bổ sung ca cho Trust Silk trust.authorization (SI-02): lời từ chối nêu ĐÚNG bước đã chặn, mỗi lý do một bước riêng.
// Bộ tính quyền thuần (không CSDL): bảng kỳ vọng viết tay theo hợp đồng ADR-0021, không đọc lại từ bộ tính.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { explain } = await import('../dist/core/authz/engine.js');
const { buildCatalog } = await import('../dist/core/authz/catalog.js');
const { AUTHZ_REASONS } = await import('../dist/core/authz/types.js');

const catalog = buildCatalog([
  { key: 'phieu:duyet', label: 'Duyệt phiếu', module: 'phieu', operation: 'approve', separation: 'not_creator' },
  { key: 'phieu:xem', label: 'Xem phiếu', module: 'phieu', operation: 'read' },
]);
const ROLE = 'tenant:1';
const role = (rules, isActive = true) => ({ id: ROLE, code: 'duyet', label: 'Duyệt', kind: 'job', isActive, rules });
const allow = (pattern, conditions) => ({ id: `r:${pattern}`, pattern, effect: 'allow', ...(conditions ? { conditions } : {}) });
const NOW = new Date('2026-12-21T10:00:00Z');
const asg = (extra = {}) => ({ id: 'ura:1', principalKind: 'user', principalId: '7', roleId: ROLE, scopes: [{ kind: 'all' }], purposes: ['operate', 'approve'], ...extra });
const ask = (permission, { assignments = [asg()], roles = [role([allow('phieu:*')])], resource = {}, now = NOW } = {}) =>
  explain({ principal: { kind: 'user', id: '7' }, permission, purpose: 'approve', resource, now, authzVersion: 1, catalog, assignments, roles: new Map(roles.map((r) => [r.id, r])) });
// Bước đã chặn = bước đầu tiên có ok = false.
const chan = (d) => d.trace.find((s) => !s.ok)?.step;

const CASES = [
  ['quyền không có trong sổ ⇒ bước catalog', () => ask('phieu:khong-co'), AUTHZ_REASONS.UNKNOWN, 'catalog'],
  ['không có lần gán nào ⇒ bước assignments', () => ask('phieu:duyet', { assignments: [] }), AUTHZ_REASONS.NO_ASSIGNMENT, 'assignments'],
  ['uỷ quyền đã hết giờ: 17:00 là hết, 16:59 còn ⇒ bước assignments', () => ask('phieu:duyet', { assignments: [asg({ validTo: '2026-12-21T10:00:00.000Z' })] }), AUTHZ_REASONS.NO_ASSIGNMENT, 'assignments'],
  ['vai không cho quyền này ⇒ không có luật Cho', () => ask('phieu:duyet', { roles: [role([allow('phieu:xem')])] }), AUTHZ_REASONS.NO_ALLOW, 'allow'],
  ['luật Cấm thắng luật Cho ⇒ bước deny', () => ask('phieu:duyet', { roles: [role([allow('phieu:*'), { id: 'r:deny', pattern: 'phieu:duyet', effect: 'deny' }])] }), AUTHZ_REASONS.DENIED_BY_RULE, 'deny'],
  ['người lập tự duyệt ⇒ bước separation', () => ask('phieu:duyet', { resource: { createdBy: 'user:7' } }), AUTHZ_REASONS.SEPARATION, 'separation'],
  ['thiếu mã người lập ⇒ đóng, bước separation', () => ask('phieu:duyet', { resource: {} }), AUTHZ_REASONS.SEPARATION, 'separation'],
  ['vượt hạn mức của lần gán ⇒ bước condition', () => ask('phieu:duyet', { assignments: [asg({ amountMax: 50_000_000 })], resource: { createdBy: 'user:9', amount: 60_000_000 } }), AUTHZ_REASONS.CONDITION, 'condition'],
];
for (const [name, run, reason, step] of CASES) {
  test(`L1-C15 từ chối nêu đúng bước: ${name}`, () => {
    const d = run();
    assert.equal(d.allowed, false);
    assert.equal(d.reasonCode, reason);
    assert.equal(chan(d), step, JSON.stringify(d.trace.map((s) => [s.step, s.ok])));
  });
}

test('L1-C15 điều kiện đối chứng: cùng yêu cầu, người khác lập, trong hạn mức ⇒ cho phép', () => {
  const d = ask('phieu:duyet', { assignments: [asg({ amountMax: 50_000_000 })], resource: { createdBy: 'user:9', amount: 50_000_000 } });
  assert.equal(d.allowed, true);
  assert.equal(chan(d), undefined);
});
