// [2026-12-20 10:33 PM Johnny Chu - Chu Hoàng Anh] L1-05 (ADR-0021 D5) — L1-C04: chứng từ đã ký đọc lại được phân công đã dùng và kết quả từng bước tại lúc ký, kể cả khi người đó đã chuyển việc.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_l1_05');
const { registerModulePermissions } = await import('../dist/core/auth.js');
const { registerRoles } = await import('../dist/core/roles.js');
const { defineAction, runAction } = await import('../dist/core/actions.js');
const { explainDocument } = await import('../dist/core/authz/scope.js');
const { db } = await import('../dist/db/client.js');

registerModulePermissions('phieu', [{ key: 'phieu:duyet', label: 'Duyệt phiếu', operation: 'approve' }]);
registerRoles('thu', [{ key: 'duyet_phieu', label: 'Duyệt', permissions: ['phieu:duyet'] }, { key: 'nhan_vien', label: 'Nhân viên', permissions: ['documents:read'] }]);
const ky = defineAction({
  id: 'phieu.phieu.ky', title: 'Ký phiếu', permission: 'documents:read', effect: 'write', idempotency: 'natural', sideEffects: ['audit.write'], expose: { http: { method: 'POST', path: '/api/v1/phieu/ky' }, mcp: false, ai: 'deny' },
  input: z.object({ amount: z.number() }), output: z.object({ ok: z.boolean() }),
  async handler(ctx, input) { await ctx.authz.require('phieu:duyet', { amount: input.amount, createdBy: 'user:9' }); return { ok: true }; },
});

let t, c;
const q = (s, v) => c.query(s, v);
before(async () => {
  if (!url) return;
  t = await themDonVi(url, 'bc-1');
  c = new pg.Client({ connectionString: url }); await c.connect();
  await q("INSERT INTO users (id, tenant_id, email, full_name, password_hash, role) VALUES (1, $1, 'an@a.vn', 'Người 1', 'x', 'nhan_vien')", [t]);
  await q("INSERT INTO user_role_assignments (tenant_id, user_id, role, scope_type, amount_max, reason, granted_by) VALUES ($1, 1, 'duyet_phieu', 'tenant', 500, 'thử', 'test')", [t]);
});
after(async () => { await c?.end(); await db.destroy(); });
// người chỉ có quyền tối thiểu ở phiên; thẩm quyền duyệt đến từ lần gán trong CSDL
const an = () => ({ ...nguoi(t, 1, 'documents:read', 'phieu:duyet'), roles: ['nhan_vien'] });
const last = async () => (await q("SELECT result_ok, after_data FROM audit_logs WHERE action = 'phieu.phieu.ky' ORDER BY id DESC LIMIT 1")).rows[0];

test('L1-C04 ký xong, người ký chuyển việc ⇒ bằng chứng vẫn còn lần gán đã dùng và từng bước', { skip }, async () => {
  await runAction(ky, { amount: 300 }, { auth: an(), requestId: 'r-ky' });
  await q("UPDATE user_role_assignments SET revoked_at = now(), revoked_by = 'test', revoke_reason = 'chuyển việc'");
  const e = await last();
  assert.equal(e.result_ok, true);
  const [a] = e.after_data.authz;
  assert.deepEqual([a.allowed, a.permission, a.principal, a.assignment.role, a.assignment.amountMax], [true, 'phieu:duyet', 'user:1', 'duyet_phieu', 500]);
  assert.deepEqual(a.assignment.scopes, [{ kind: 'all' }]);
  assert.ok(a.trace.some((s) => s.step === 'allow' && s.ok) && a.decisionId && a.at);
});

test('L1-C04 bị từ chối cũng có bằng chứng kèm lý do', { skip }, async () => {
  await assert.rejects(() => runAction(ky, { amount: 300 }, { auth: an(), requestId: 'r-ky2' }), (x) => x.code === 'FORBIDDEN');
  const e = await last();
  assert.equal(e.result_ok, false);
  assert.deepEqual([e.after_data.authz[0].allowed, e.after_data.authz[0].assignment], [false, undefined]);
  assert.match(e.after_data.authz[0].reasonCode, /^AUTHZ-/);
});

test('explainDocument trả lời vì sao, không ghi gì; hỏi về người khác cần users:write', { skip }, async () => {
  const before = (await q('SELECT count(*)::int AS n FROM audit_logs')).rows[0].n;
  const d = await explainDocument(an(), 'phieu:duyet', { amount: 300, createdBy: 'user:9' });
  assert.equal(d.allowed, false);
  assert.ok(d.record.trace.length);
  await assert.rejects(() => explainDocument(an(), 'phieu:duyet', {}, { userId: '2' }), (x) => x.code === 'FORBIDDEN');
  await explainDocument(nguoi(t, 3, 'users:write'), 'phieu:duyet', {}, { userId: '1' });
  assert.equal((await q('SELECT count(*)::int AS n FROM audit_logs')).rows[0].n, before);
});
