// L1-07 (ADR-0022, B-lite Δ4) — việc giao cho "vai trò @ phạm vi": ai đang giữ ghế thì thấy (L1-C06), đổi người giữ ghế thì việc đi theo ghế (L1-C07).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_l107');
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

// Danh mục của app: chi nhánh 7 (kho 70) thuộc vùng V1; chi nhánh 8 (kho 80) thuộc vùng V2.
const BR = { 7: { code: 'CN7' }, 8: { code: 'CN8' } };
const WH = { 70: { branchId: '7', branchCode: 'CN7' }, 80: { branchId: '8', branchCode: 'CN8' } };
const OU = { 1: { code: 'V1', path: 'V1', branchIds: ['7'], branchCodes: ['CN7'] } };
const pick = (ids, map) => Object.fromEntries(ids.filter((x) => map[x]).map((x) => [x, map[x]]));
providePort(MASTERDATA, () => ({ orgScopes: async (i) => ({ branch: pick(i.branch, BR), warehouse: pick(i.warehouse, WH), orgUnit: pick(i.orgUnit, OU) }) }));
const { registerRoles } = await import('../dist/core/roles.js');
registerRoles('thu-l107', [{ key: 'staff', label: 'Nhân viên', permissions: ['documents:read'] }]);

let t1, c, ref, roleId;
const gan = async (userId, scope, scopeId, { role = null, tenantRole = roleId, purpose = 'operate', from = null, until = null } = {}) => (await c.query(
  `INSERT INTO user_role_assignments (tenant_id, user_id, role, tenant_role_id, scope_type, scope_id, purpose, valid_from_at, valid_until, reason, granted_by)
   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'thử L1-07','user:1') RETURNING id`, [t1, userId, role, tenantRole, scope, scopeId, purpose, from, until])).rows[0].id;
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 'l107'); c = new pg.Client({ connectionString: url }); await c.connect();
  for (let id = 1; id <= 8; id++) await c.query("INSERT INTO users (id, tenant_id, email, full_name, password_hash, role) VALUES ($1,$2,$3,$3,'x','staff')", [id, t1, `u${id}@l107.vn`]);
  roleId = String((await c.query("INSERT INTO tenant_roles (tenant_id, code, label, kind, created_by) VALUES ($1,'thu-kho','Thủ kho','job','user:1') RETURNING id", [t1])).rows[0].id);
});
after(async () => { await c?.end(); await db.destroy(); });
let k = 0;
const goi = (def, input, auth) => runAction(def, input, { auth, requestId: `r-l107-${++k}`, idempotencyKey: `l107-khoa-${String(k).padStart(4, '0')}` });
const ai = (id) => nguoi(t1, id, 'documents:read', 'documents:write');
const thay = async (id) => (await goi(C.myTasksAction, {}, ai(id))).data.tasks.map((x) => x.title).sort();
const seat = (type, id, role = `tenant:${roleId}`) => ({ role, scope: id ? { type, id } : { type } });

test('L1-C06 việc giao cho thủ kho của một kho: người giữ ghế thấy, người ở kho khác không thấy', { skip }, async () => {
  const a = (await goi(nk.createNhomKhach, { code: 'VIP', name: 'Khách VIP' }, ai(1))).data;
  ref = `golden.nhom-khach:${a.id}`;
  await gan(2, 'warehouse', 70);                          // thủ kho kho 70
  await gan(3, 'warehouse', 80);                          // thủ kho kho 80
  await gan(4, 'branch', 7);                              // thủ kho cả chi nhánh 7 ⇒ gồm kho 70
  await gan(5, 'org_unit', 1);                            // thủ kho vùng V1 ⇒ gồm kho 70
  await gan(6, 'warehouse', 70, { purpose: 'report' });   // chỉ xem báo cáo ⇒ không giữ ghế
  await gan(7, 'warehouse', 70, { until: '2020-01-02T00:00:00Z', from: '2020-01-01T00:00:00Z' }); // hết hạn
  await gan(8, 'warehouse', 70, { tenantRole: null, role: 'accountant' }); // vai khác

  const t = (await goi(C.taskCreateAction, { ref, title: 'Đếm kho 70', seat: seat('warehouse', '70'), dueAt: '2020-01-01T08:00:00+07:00' }, ai(1))).data;
  assert.equal(t.assignee, null);
  assert.deepEqual(t.seat, { role: `tenant:${roleId}`, scope: { type: 'warehouse', id: '70' } });
  assert.equal(t.overdue, true);
  for (const u of [2, 4, 5]) assert.deepEqual(await thay(u), ['Đếm kho 70'], `user ${u}`);
  for (const u of [1, 3, 6, 7, 8]) assert.deepEqual(await thay(u), [], `user ${u}`);
  const bao = (await c.query("SELECT recipient_user_id::text u FROM notifications WHERE source = 'core.task' ORDER BY 1")).rows.map((r) => r.u);
  assert.deepEqual(bao, ['2', '4', '5'], 'báo đúng những người đang giữ ghế');
  assert.equal(await ma(goi(C.taskCompleteAction, { id: t.id }, ai(3))), 'FORBIDDEN', 'người kho khác không đóng được');
});

test('L1-C07 đổi người giữ ghế: người mới thấy việc cũ, người cũ không còn thấy', { skip }, async () => {
  const id2 = (await c.query('SELECT id FROM user_role_assignments WHERE tenant_id = $1 AND user_id = 2', [t1])).rows[0].id;
  await c.query("UPDATE user_role_assignments SET revoked_at = now(), revoked_by = 'user:1', revoke_reason = 'chuyển ca' WHERE id = $1", [id2]);
  await gan(3, 'warehouse', 70);
  assert.deepEqual(await thay(2), []);
  assert.deepEqual(await thay(3), ['Đếm kho 70']);
  const t = (await goi(C.myTasksAction, {}, ai(3))).data.tasks[0];
  assert.equal((await goi(C.taskCompleteAction, { id: t.id }, ai(3))).data.status, 'done');
  assert.deepEqual((await goi(C.myTasksAction, { status: 'done' }, ai(4))).data.tasks.map((x) => x.title), ['Đếm kho 70']);
});

test('ghế toàn đơn vị chỉ người giữ vai toàn đơn vị; uỷ quyền có giờ được tính', { skip }, async () => {
  await gan(6, 'tenant', null, { from: new Date(Date.now() - 3600_000).toISOString(), until: new Date(Date.now() + 3600_000).toISOString() });
  await goi(C.taskCreateAction, { ref, title: 'Chốt tồn toàn đơn vị', seat: seat('tenant') }, ai(1));
  assert.ok((await thay(6)).includes('Chốt tồn toàn đơn vị'));
  for (const u of [3, 4, 5]) assert.ok(!(await thay(u)).includes('Chốt tồn toàn đơn vị'), `user ${u}`);
  // vai hệ thống: vai chính (users.role) là lần gán toàn đơn vị
  await goi(C.taskCreateAction, { ref, title: 'Việc cho nhân viên CN8', seat: seat('branch', '8', 'staff') }, ai(1));
  assert.ok((await thay(1)).includes('Việc cho nhân viên CN8'));
});

test('đầu vào sai bị từ chối rõ: thiếu / thừa người nhận, vai lạ, phạm vi không có', { skip }, async () => {
  const bad = (x) => ma(goi(C.taskCreateAction, { ref, title: 'x', ...x }, ai(1)));
  assert.equal(await bad({}), 'VALIDATION_ERROR');
  assert.equal(await bad({ assignee: '2', seat: seat('branch', '7') }), 'VALIDATION_ERROR');
  assert.equal(await bad({ seat: seat('branch', '7', 'tenant:999999') }), 'VALIDATION_ERROR');
  assert.equal(await bad({ seat: seat('branch', '7', 'khong_co') }), 'VALIDATION_ERROR');
  assert.equal(await bad({ seat: seat('branch', '999') }), 'VALIDATION_ERROR');
  assert.equal(await bad({ seat: seat('branch') }), 'VALIDATION_ERROR');
  assert.equal(await bad({ seat: seat('tenant', '7') }), 'VALIDATION_ERROR');
});
