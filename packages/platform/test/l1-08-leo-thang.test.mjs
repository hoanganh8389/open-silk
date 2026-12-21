// L1-08 (ADR-0022 §Escalation) — việc ghế quá hạn thì chuyển cho vai leo thang ở đơn vị gần nhất có người; lịch sử ghi lý do (L1-C08).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_l108');
if (url) {
  const c0 = new pg.Client({ connectionString: url }); await c0.connect();
  try { await c0.query(readFileSync(new URL('./golden/0001_golden.sql', import.meta.url), 'utf8')); } finally { await c0.end(); }
}
const { runAction } = await import('../dist/core/actions.js');
const C = await import('../dist/entity/collab.js');
const nk = await import('./golden/nhom-khach.mjs');
const { db } = await import('../dist/db/client.js');
const { providePort } = await import('../dist/core/ports.js');
const { MASTERDATA } = await import('../dist/core/masterdata-port.js');

// Cây đơn vị của app: V1 ⊃ CN7 (kho 70); V2 ⊃ CN8.
const BR = { 7: { code: 'CN7', path: 'V1\\CN7' }, 8: { code: 'CN8', path: 'V2\\CN8' } };
const WH = { 70: { branchId: '7', branchCode: 'CN7' } };
const OU = { 1: { code: 'V1', path: 'V1', branchIds: ['7'], branchCodes: ['CN7'] } };
const pick = (ids, map) => Object.fromEntries(ids.filter((x) => map[x]).map((x) => [x, map[x]]));
providePort(MASTERDATA, () => ({ orgScopes: async (i) => ({ branch: pick(i.branch, BR), warehouse: pick(i.warehouse, WH), orgUnit: pick(i.orgUnit, OU) }) }));

let t1, c, ref, khoRole, quanLy;
const gan = async (userId, role, scope, scopeId) => (await c.query(
  `INSERT INTO user_role_assignments (tenant_id, user_id, tenant_role_id, scope_type, scope_id, reason, granted_by) VALUES ($1,$2,$3,$4,$5,'thử L1-08','user:1') RETURNING id`, [t1, userId, role, scope, scopeId])).rows[0].id;
const thoi = (id) => c.query("UPDATE user_role_assignments SET revoked_at = now(), revoked_by = 'user:1', revoke_reason = 'nghỉ việc' WHERE id = $1", [id]);
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 'l108'); c = new pg.Client({ connectionString: url }); await c.connect();
  for (let id = 1; id <= 6; id++) await c.query("INSERT INTO users (id, tenant_id, email, full_name, password_hash, role) VALUES ($1,$2,$3,$3,'x','staff')", [id, t1, `u${id}@l108.vn`]);
  const mk = async (code, label) => String((await c.query("INSERT INTO tenant_roles (tenant_id, code, label, kind, created_by) VALUES ($1,$2,$3,'job','user:1') RETURNING id", [t1, code, label])).rows[0].id);
  khoRole = await mk('thu-kho', 'Thủ kho'); quanLy = await mk('quan-ly', 'Quản lý');
});
after(async () => { await c?.end(); await db.destroy(); });
let k = 0;
const goi = (def, input, auth) => runAction(def, input, { auth, requestId: `r-l108-${++k}`, idempotencyKey: `l108-khoa-${String(k).padStart(4, '0')}` });
const ai = (id) => nguoi(t1, id, 'documents:read', 'documents:write');
const thay = async (id) => (await goi(C.myTasksAction, {}, ai(id))).data.tasks.map((x) => x.title).sort();
const giao = (title, extra = {}) => goi(C.taskCreateAction, { ref, title, seat: { role: `tenant:${khoRole}`, scope: { type: 'warehouse', id: '70' } }, escalateTo: { role: `tenant:${quanLy}` }, dueAt: '2020-01-01T08:00:00+07:00', ...extra }, ai(1));
const quet = async () => (await goi(C.taskEscalateAction, {}, ai(1))).data;

test('L1-C08 quá hạn thì cấp trên gần nhất thấy việc, lịch sử ghi lý do chuyển', { skip }, async () => {
  const a = (await goi(nk.createNhomKhach, { code: 'VIP', name: 'Khách VIP' }, ai(1))).data;
  ref = `golden.nhom-khach:${a.id}`;
  await gan(2, khoRole, 'warehouse', 70);
  const qlCn7 = await gan(3, quanLy, 'branch', 7);
  const qlV1 = await gan(4, quanLy, 'org_unit', 1);
  await gan(5, quanLy, 'tenant', null);
  await gan(6, quanLy, 'branch', 8);
  const t = (await giao('Đếm kho 70')).data;
  assert.equal(t.escalation.role, `tenant:${quanLy}`); assert.equal(t.escalation.at, null);
  await giao('Chưa tới hạn', { dueAt: '2099-01-01T08:00:00+07:00' });
  assert.deepEqual(await thay(2), ['Chưa tới hạn', 'Đếm kho 70']);
  for (const u of [3, 4, 5, 6]) assert.deepEqual(await thay(u), [], `trước khi quét, user ${u}`);

  assert.deepEqual(await quet(), { escalated: 1, unresolved: 0 });
  assert.deepEqual(await thay(3), ['Đếm kho 70'], 'quản lý chi nhánh 7 là cấp gần nhất');
  for (const u of [4, 5, 6]) assert.deepEqual(await thay(u), [], `user ${u}`);
  assert.deepEqual(await thay(2), ['Chưa tới hạn', 'Đếm kho 70'], 'thủ kho vẫn thấy');
  const ev = (await goi(nk.NhomKhach.actions.activities, { id: a.id }, ai(1))).data.activities.filter((x) => x.kind === 'system' && x.data.event === 'task.escalated');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].data.reason, 'overdue'); assert.equal(ev[0].data.level, 'branch:7'); assert.equal(ev[0].data.task, t.id);
  assert.deepEqual(await quet(), { escalated: 0, unresolved: 0 }, 'quét lại không chuyển lần hai');

  // người ở cấp gần nhất nghỉ ⇒ việc quá hạn mới lên đơn vị cha (V1)
  await thoi(qlCn7);
  await giao('Việc 2');
  assert.deepEqual(await quet(), { escalated: 1, unresolved: 0 });
  assert.deepEqual(await thay(4), ['Việc 2']);
  assert.deepEqual(await thay(5), []);
  // đơn vị cha cũng không còn ai ⇒ lên toàn đơn vị
  await thoi(qlV1);
  await giao('Việc 3');
  assert.deepEqual(await quet(), { escalated: 1, unresolved: 0 });
  assert.deepEqual(await thay(5), ['Việc 3']);
  // không ai ở bất cứ cấp nào ⇒ không chuyển, báo chưa xử lý được
  await c.query("UPDATE user_role_assignments SET revoked_at = now(), revoked_by = 'user:1', revoke_reason = 'nghỉ việc' WHERE tenant_id = $1 AND tenant_role_id = $2 AND user_id = 5 AND revoked_at IS NULL", [t1, quanLy]);
  await giao('Việc 4');
  assert.deepEqual(await quet(), { escalated: 0, unresolved: 1 });
});

test('vai leo thang: chỉ cho việc giao cho ghế, và phải là vai có thật', { skip }, async () => {
  const bad = (x) => ma(goi(C.taskCreateAction, { ref, title: 'x', ...x }, ai(1)));
  assert.equal(await bad({ assignee: '2', escalateTo: { role: `tenant:${quanLy}` } }), 'VALIDATION_ERROR');
  assert.equal(await bad({ seat: { role: `tenant:${khoRole}`, scope: { type: 'warehouse', id: '70' } }, escalateTo: { role: 'tenant:999999' } }), 'VALIDATION_ERROR');
});
