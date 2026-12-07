// [2026-11-29 06:36 PM Johnny Chu - Chu Hoàng Anh] S005-F7-3 — quy tắc thông báo chạy thật: một subscriber mỗi kênh; chuông theo quyền / theo người (chống trùng);
// kênh ngoài tới người đang có quyền (vai trò), kênh chưa cấu hình ⇒ skipped, người tắt nhận ⇒ skipped, giao lại không gửi lần hai; chuông + tuỳ chọn của người gọi.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_notify_rules');
const { runAction } = await import('../dist/core/actions.js');
const { emitEvent, registerSubscribers, dispatchOnce } = await import('../dist/core/events.js');
const { registerRoles } = await import('../dist/core/roles.js');
const N = await import('../dist/core/notify-rules.js');
const { db } = await import('../dist/db/client.js');

registerRoles('thu', [
  { key: 'thu_duyet', label: 'Duyệt', permissions: ['documents:read', 'documents:write'] },
  { key: 'thu_xem', label: 'Xem', permissions: ['documents:read'] },
]);

const gui = [];
const email = { channel: 'email', async configured(_trx, t) { return t === t1; }, async send(_trx, m) { gui.push(`${m.userId}|${m.title}|${m.link}|${m.idempotencyKey}`); } };
const choDuyet = N.defineNotificationRule({
  id: 'thu.don-cho-duyet', module: 'thu', on: 'thu.don.submitted', to: { permission: 'documents:write' },
  title: (e) => `Đơn ${e.data.docNo} chờ duyệt`, link: (e) => `/app/thu/don/${e.data.id}`, channels: ['in_app', 'email', 'zalo'],
});
const giaoCho = N.defineNotificationRule({
  id: 'thu.giao-cho', module: 'thu', on: ['thu.don.assigned'], to: (e) => [String(e.data.user), '99', '4'],
  title: 'Bạn được giao một đơn', body: (e) => `Đơn ${e.data.docNo}`, channels: ['in_app'], when: (e) => e.data.urgent === true,
});

// [2026-12-03 08:28 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-TEST — đăng ký kênh ở cấp tệp: ca khai báo (không cần CSDL) kiểm đăng ký trùng; trước đây nằm trong before() nên thiếu CSDL thì ca đó hỏng
N.registerNotificationChannel(email);
let t1, t2, c;
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 'nr-1'); t2 = await themDonVi(url, 'nr-2');
  c = new pg.Client({ connectionString: url }); await c.connect();
  // 1 chủ (mọi quyền) · 2 duyệt · 3 xem · 4 duyệt nhưng đã nghỉ · 5 duyệt ở đơn vị khác
  for (const [id, t, role, on] of [[1, t1, 'owner', true], [2, t1, 'thu_duyet', true], [3, t1, 'thu_xem', true], [4, t1, 'thu_duyet', false], [5, t2, 'thu_duyet', true]]) {
    await c.query("INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, is_active) VALUES ($1, $2, $3, $3, 'x', $4, $5)", [id, t, `u${id}@nr.vn`, role, on]);
  }
  registerSubscribers([...choDuyet, ...giaoCho]);
});
after(async () => { await c?.end(); await db.destroy(); });
let k = 0;
const goi = (def, input, auth) => runAction(def, input, { auth, requestId: `r-nr-${++k}`, idempotencyKey: `nr-khoa-${String(k).padStart(4, '0')}` });
const tx = (fn) => db.transaction().execute(fn);
const phat = (t, type, data, key) => tx((trx) => emitEvent(trx, { tenantId: t, type, subject: `thu.don:${data.id}`, source: 'thu', data, actor: { kind: 'user', id: 'user:1' }, dedupeKey: key }));

test('khai báo sai bị chặn ngay lúc nạp; một subscriber mỗi kênh', () => {
  const sai = (r) => assert.throws(() => N.defineNotificationRule({ id: 'thu.x', module: 'thu', on: 'thu.don.submitted', to: { userId: '1' }, title: 'x', channels: ['in_app'], ...r }));
  sai({ id: 'Thu_X' });
  sai({ module: 'khac' });
  sai({ on: 'sai' });
  sai({ channels: [] });
  sai({ channels: ['in_app', 'in_app'] });
  sai({ channels: ['sms'] });
  sai({ to: { permission: 'khong:co' } });
  sai({ title: '  ' });
  assert.deepEqual(choDuyet.map((s) => s.id), ['thu.don-cho-duyet.in-app', 'thu.don-cho-duyet.email', 'thu.don-cho-duyet.zalo']);
  assert.throws(() => N.registerNotificationChannel({ ...email }), /đã có bộ gửi/);
  assert.throws(() => N.registerNotificationChannel({ channel: 'in_app', configured: async () => true, send: async () => {} }), /không phải kênh ngoài/);
});

test('sự kiện ⇒ chuông theo quyền + email tới người đang có quyền; zalo chưa cấu hình ⇒ skipped; người tắt nhận ⇒ skipped; không gửi lại', { skip }, async () => {
  assert.deepEqual((await goi(N.notifyPrefsSetAction, { channel: 'email', enabled: false }, nguoi(t1, 2, 'documents:read'))).data, { channel: 'email', rule: '*', enabled: false });
  assert.deepEqual(await N.holdersOf(db, t1, 'documents:write'), ['1', '2'], 'chủ + vai duyệt; bỏ người đã nghỉ, người xem, đơn vị khác');
  const ev = await phat(t1, 'thu.don.submitted', { id: 7, docNo: 'DH-7' }, 'sub-7');
  const r = await dispatchOnce({ tenantId: t1 });
  assert.equal(r.done, 3);
  const nt = (await c.query("SELECT source, recipient_user_id, audience_permission, title, link FROM notifications WHERE tenant_id = $1 ORDER BY id", [t1])).rows;
  assert.deepEqual(nt.map((x) => [x.source, x.recipient_user_id, x.audience_permission, x.title, x.link]), [['thu', null, 'documents:write', 'Đơn DH-7 chờ duyệt', '/app/thu/don/7']]);
  assert.deepEqual(gui, [`1|Đơn DH-7 chờ duyệt|/app/thu/don/7|thu.don-cho-duyet:${ev}:1:email`]);
  const dv = async () => (await c.query('SELECT channel, user_id::text u, status, reason FROM notification_deliveries ORDER BY channel, user_id')).rows.map((x) => `${x.channel}:${x.u}:${x.status}:${x.reason ?? ''}`);
  assert.deepEqual(await dv(), ['email:1:sent:', 'email:2:skipped:opted_out', 'zalo:1:skipped:channel_unconfigured', 'zalo:2:skipped:channel_unconfigured']);
  // giao lại thẳng vào subscriber (bỏ qua dấu đã xử lý của outbox): khoá chống trùng của lần gửi giữ nguyên một lần
  const env = { id: ev, type: 'thu.don.submitted', version: 1, tenantId: t1, occurredAt: new Date().toISOString(), source: { module: 'thu' }, subject: 'thu.don:7', actor: { kind: 'user', id: 'user:1' }, correlationId: null, causationId: null, data: { id: 7, docNo: 'DH-7' } };
  await tx((trx) => choDuyet[1].handle({ tx: trx, tenantId: t1 }, env));
  await tx((trx) => choDuyet[0].handle({ tx: trx, tenantId: t1 }, env));
  assert.equal(gui.length, 1, 'không gửi email lần hai');
  assert.equal((await c.query('SELECT count(*)::int n FROM notifications WHERE tenant_id = $1', [t1])).rows[0].n, 1, 'chuông không thêm dòng');
  assert.equal((await dv()).length, 4);
  // đơn vị 2: email chưa cấu hình ⇒ skipped, không gửi
  await phat(t2, 'thu.don.submitted', { id: 8, docNo: 'DH-8' }, 'sub-8');
  await dispatchOnce({ tenantId: t2 });
  assert.equal(gui.length, 1);
  assert.deepEqual((await c.query("SELECT channel, status, reason FROM notification_deliveries WHERE tenant_id = $1 ORDER BY channel", [t2])).rows.map((x) => `${x.channel}:${x.status}:${x.reason}`), ['email:skipped:channel_unconfigured', 'zalo:skipped:channel_unconfigured']);
});

test('người nhận là hàm: chỉ người đang hoạt động; when lọc sự kiện', { skip }, async () => {
  await phat(t1, 'thu.don.assigned', { id: 9, docNo: 'DH-9', user: 3, urgent: false }, 'as-9');
  await phat(t1, 'thu.don.assigned', { id: 10, docNo: 'DH-10', user: 3, urgent: true }, 'as-10');
  await dispatchOnce({ tenantId: t1 });
  const rows = (await c.query("SELECT recipient_user_id::text u, title, body FROM notifications WHERE tenant_id = $1 AND recipient_user_id IS NOT NULL ORDER BY id", [t1])).rows;
  assert.deepEqual(rows.map((x) => `${x.u}|${x.title}|${x.body}`), ['3|Bạn được giao một đơn|Đơn DH-10'], 'bỏ người lạ (99), người đã nghỉ (4), sự kiện không gấp');
});

test('chuông: người có quyền thấy thông báo theo quyền, đánh dấu đã đọc; người không có quyền không thấy; khoá API bị chặn; tuỳ chọn', { skip }, async () => {
  const duyet = () => nguoi(t1, 2, 'documents:read', 'documents:write');
  const mine = (await goi(N.notifyMineAction, {}, duyet())).data;
  assert.deepEqual(mine.items.map((x) => x.title), ['Đơn DH-7 chờ duyệt']);
  assert.equal(mine.unread, 1);
  const xem = (await goi(N.notifyMineAction, {}, nguoi(t1, 3, 'documents:read'))).data;
  assert.deepEqual(xem.items.map((x) => x.title), ['Bạn được giao một đơn'], 'người xem chỉ thấy thông báo gửi riêng mình');
  assert.equal((await goi(N.notifyReadAction, { ids: [mine.items[0].id] }, duyet())).data.marked, 1);
  assert.equal((await goi(N.notifyReadAction, { ids: [mine.items[0].id] }, nguoi(t1, 3, 'documents:read'))).data.marked, 0, 'không đánh dấu được thông báo mình không thấy');
  assert.equal((await goi(N.notifyMineAction, {}, duyet())).data.unread, 0);
  assert.equal(await ma(goi(N.notifyMineAction, {}, { ...nguoi(t1, 1, 'documents:read'), actor: 'apikey:1', kind: 'apikey' })), 'FORBIDDEN');
  const p = (await goi(N.notifyPrefsAction, {}, nguoi(t1, 2, 'documents:read'))).data;
  assert.deepEqual(p, { channels: ['email'], prefs: [{ channel: 'email', rule: '*', enabled: false }] });
  assert.equal(await ma(goi(N.notifyPrefsSetAction, { channel: 'sms', enabled: true }, nguoi(t1, 2, 'documents:read'))), 'ZOD');
  await goi(N.notifyPrefsSetAction, { channel: 'email', rule: 'thu.don-cho-duyet', enabled: true }, nguoi(t1, 2, 'documents:read'));
  assert.equal((await goi(N.notifyPrefsAction, {}, nguoi(t1, 2, 'documents:read'))).data.prefs.length, 2, 'dòng theo quy tắc thêm cạnh dòng *');
});
