// [2026-12-22 08:47 AM Võ Hoàng] BL-28 — bộ lọc dùng chung theo vai (open-ketoan UAT80) trên Postgres thật: lưu kèm `roles`, người có vai đó thấy,
//   vai khác không thấy (kể cả gọi thẳng action), người quản lý (`settings:write`) thấy hết; vai bổ sung còn hiệu lực cũng tính; mã vai lạ / sai khuôn bị chặn (đóng góp)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_bl28_views');
const V = await import('../dist/core/shared-views.js');
const ST = await import('../dist/core/settings.js');
const { registerRoles } = await import('../dist/core/roles.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

registerRoles('thu', [{ key: 'accountant', label: 'Kế toán', permissions: [] }, { key: 'viewer', label: 'Người xem', permissions: [] }, { key: 'staff', label: 'Nhân viên', permissions: [] }]);

let c, t1;
const them = (id, role) => c.query("INSERT INTO users (id, tenant_id, email, full_name, password_hash, role) VALUES ($1, $2, $3, $3, 'x', $4)", [id, t1, `u${id}@bl28.vn`, role]);
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 'bl28');
  c = new pg.Client({ connectionString: url }); await c.connect();
  await them(21, 'accountant'); await them(22, 'viewer'); await them(23, 'staff');
});
after(async () => { await c?.end(); await db.destroy(); });
let k = 0;
const goi = (def, input, auth) => runAction(def, input, { auth, requestId: `r-bl28-${++k}`, idempotencyKey: `bl28-khoa-${String(k).padStart(4, '0')}` });
const ktt = () => nguoi(t1, 9, 'documents:read', 'settings:write');
const ai = (id) => nguoi(t1, id, 'documents:read');
const MAN = 'thu.so-cai';
const ten = async (auth) => (await goi(V.sharedViewsListAction, { screen: MAN }, auth)).data.items.map((x) => x.name);

test('BL-28 khuôn giá trị saved-views nhận `roles` là mảng mã vai; sai kiểu / sai khuôn ⇒ lỗi', () => {
  assert.equal(ST.checkSettingValue('saved-views', { 'thu.don': { views: [{ name: 'A', search: '', roles: ['accountant'] }] } }), null);
  assert.match(ST.checkSettingValue('saved-views', { 'thu.don': { views: [{ name: 'A', search: '', roles: 'accountant' }] } }), /roles/);
  assert.match(ST.checkSettingValue('saved-views', { 'thu.don': { views: [{ name: 'A', search: '', roles: ['Kế Toán'] }] } }), /roles/);
});

test('UAT80 bộ lọc dùng chung cho vai kế toán: kế toán thấy, vai khác không thấy; bộ lọc không vai ai cũng thấy; người quản lý thấy hết kèm vai', { skip }, async () => {
  await goi(V.sharedViewsSaveAction, { screen: MAN, name: 'Chờ ghi sổ', search: 'status=cho', roles: ['accountant'] }, ktt());
  await goi(V.sharedViewsSaveAction, { screen: MAN, name: 'Tháng này', search: 'date=gte:2026-12-01' }, ktt());
  assert.deepEqual(await ten(ai(21)), ['Chờ ghi sổ', 'Tháng này'], 'kế toán thấy cả hai');
  assert.deepEqual(await ten(ai(22)), ['Tháng này'], 'người xem không thấy bộ lọc của vai kế toán');
  assert.deepEqual(await ten(ai(99)), ['Tháng này'], 'người không có trong đơn vị chỉ thấy bộ lọc không vai');
  assert.deepEqual(await ten({ ...ai(5), kind: 'apikey', actor: 'apikey:5' }), ['Tháng này'], 'khoá API không có vai');
  const r = (await goi(V.sharedViewsListAction, { screen: MAN }, ktt())).data;
  assert.deepEqual(r.items.map((x) => [x.name, x.roles]), [['Chờ ghi sổ', ['accountant']], ['Tháng này', []]], 'người quản lý thấy hết, biết bộ lọc cho vai nào');
  assert.equal(r.items[0].search, 'status=cho', 'chỉ lưu cách lọc, không lưu số liệu');
});

test('UAT80 vai bổ sung còn hiệu lực cũng được thấy; thu hồi thì thôi', { skip }, async () => {
  assert.deepEqual(await ten(ai(23)), ['Tháng này']);
  const a = await c.query("INSERT INTO user_role_assignments (tenant_id, user_id, role, scope_type, scope_id, reason, granted_by) VALUES ($1, 23, 'accountant', 'tenant', NULL, 'thử BL-28', 'test') RETURNING id", [t1]);
  const { forgetRoles } = await import('../dist/core/security/role-assignments.js');
  forgetRoles('23');
  assert.deepEqual(await ten(ai(23)), ['Chờ ghi sổ', 'Tháng này'], 'có vai kế toán bổ sung');
  await c.query("UPDATE user_role_assignments SET revoked_at = now(), revoked_by = 'test', revoke_reason = 'thu hồi thử' WHERE id = $1", [a.rows[0].id]);
  forgetRoles('23');
  assert.deepEqual(await ten(ai(23)), ['Tháng này'], 'thu hồi ⇒ không thấy nữa');
});

test('BL-28 lưu: vai được sắp, bỏ trùng; mảng rỗng = cả đơn vị; lưu lại cùng tên không vai ⇒ bỏ giới hạn; mã vai lạ / sai khuôn bị chặn', { skip }, async () => {
  await goi(V.sharedViewsSaveAction, { screen: MAN, name: 'Hai vai', search: 'a=1', roles: ['viewer', 'accountant', 'viewer'] }, ktt());
  const hai = (await goi(V.sharedViewsListAction, { screen: MAN }, ktt())).data.items.find((x) => x.name === 'Hai vai');
  assert.deepEqual(hai.roles, ['accountant', 'viewer']);
  await goi(V.sharedViewsSaveAction, { screen: MAN, name: 'Rỗng', search: 'b=1', roles: [] }, ktt());
  assert.ok((await ten(ai(23))).includes('Rỗng'), 'mảng rỗng = ai cũng thấy');
  await goi(V.sharedViewsSaveAction, { screen: MAN, name: 'chờ ghi SỔ', search: 'status=cho' }, ktt());
  assert.ok((await ten(ai(22))).includes('chờ ghi SỔ'), 'thay cùng tên không kèm vai ⇒ bỏ giới hạn');
  const v = (await c.query("SELECT value FROM setting_values WHERE key = 'bizcity.list.shared_views' AND tenant_id = $1 ORDER BY id DESC LIMIT 1", [t1])).rows[0].value[MAN].views;
  assert.equal(v.find((x) => x.name === 'Rỗng').roles, undefined, 'không vai thì không ghi trường roles');
  assert.equal(await ma(goi(V.sharedViewsSaveAction, { screen: MAN, name: 'X', search: '', roles: ['khong_co_vai'] }, ktt())), 'VALIDATION_ERROR');
  assert.equal(await ma(goi(V.sharedViewsSaveAction, { screen: MAN, name: 'X', search: '', roles: ['Ke Toan'] }, ktt())), 'ZOD');
  assert.equal(await ma(goi(V.sharedViewsSaveAction, { screen: MAN, name: 'X', search: '', roles: ['accountant'] }, ai(21))), 'FORBIDDEN', 'chỉ người có settings:write chia sẻ');
});
