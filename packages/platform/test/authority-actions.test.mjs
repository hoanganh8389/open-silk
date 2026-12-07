// [2026-11-30 10:59 PM Johnny Chu - Chu Hoàng Anh] S007-T-11 — action chuyển chủ dữ liệu chạy thật: quyền settings:write, khoá idempotency bắt buộc, chủ hiện tại = mã bản cài
// (selfInstance), đóng băng → kích hoạt có ánh xạ ⇒ replica + epoch + 1, đọc lịch sử; trợ lý AI (via) KHÔNG gọi được action ghi (ai: 'deny', mcp: false) — chốt ở runAction.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_authority_act');
const A = await import('../dist/entity/authority.js');
const { configureInstance } = await import('../dist/core/instance.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

let t1, c;
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 'auth-act'); c = new pg.Client({ connectionString: url }); await c.connect();
  configureInstance('cake-1');
  await c.query("INSERT INTO data_authority (tenant_id, axis, owner_instance) VALUES ($1, 'item', 'cake-1')", [t1]);
});
after(async () => { await c?.end(); await db.destroy(); });
let k = 0;
const goi = (def, input, auth, extra = {}) => runAction(def, input, { auth, requestId: `r-au-${++k}`, idempotencyKey: `au-khoa-${String(k).padStart(4, '0')}`, ...extra });
const qtri = () => nguoi(t1, 1, 'documents:read', 'settings:write');
const xem = () => nguoi(t1, 2, 'documents:read');

test('quyền + idempotency: chỉ settings:write; thiếu khoá ⇒ VALIDATION; đọc cần documents:read', { skip }, async () => {
  assert.equal(await ma(goi(A.authorityFreezeAction, { axis: 'item', to: 'ketoan-1' }, xem())), 'FORBIDDEN');
  assert.equal(await ma(runAction(A.authorityFreezeAction, { axis: 'item', to: 'ketoan-1' }, { auth: qtri(), requestId: 'r-au-nokey' })), 'VALIDATION_ERROR', 'thiếu Idempotency-Key');
  const g = (await goi(A.authorityGetAction, { axis: 'item' }, xem())).data;
  assert.deepEqual([g.self, g.authority.ownerInstance, g.authority.state, g.history.length], ['cake-1', 'cake-1', 'local', 0]);
});

test('trợ lý AI không gọi được action ghi chuyển chủ (chốt ở runAction), đọc thì được', { skip }, async () => {
  const via = { via: 'mcp:thu' };
  assert.equal(await ma(goi(A.authorityFreezeAction, { axis: 'item', to: 'ketoan-1' }, qtri(), via)), 'FORBIDDEN');
  assert.equal(await ma(goi(A.authorityActivateAction, { axis: 'item', to: 'ketoan-1', ownerEpoch: 2, eventPrefix: null, entityType: 'item', pairs: [] }, qtri(), via)), 'FORBIDDEN');
  // [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — bốn action mới / đổi của bắt tay cũng đóng với trợ lý
  for (const [def, input] of [[A.authorityAcceptAction, { axis: 'item', pairingToken: '1234' }], [A.authorityDeclineAction, { axis: 'item', reason: 'x' }], [A.authorityReissueAction, { axis: 'item' }], [A.authorityPairingAction, { axis: 'item' }]]) {
    assert.equal(await ma(goi(def, input, qtri(), via)), 'FORBIDDEN', def.id);
  }
  assert.equal(await ma(goi(A.authorityAcceptAction, { axis: 'item', from: 'ketoan-1', fromEpoch: 1 }, qtri())), 'ZOD', 'accept kiểu cũ (from/fromEpoch gõ tay) không còn — phải gõ mã ghép');
  assert.equal(await ma(goi(A.authorityGetAction, { axis: 'item' }, xem(), via)), 'OK', 'action đọc đã mở cho trợ lý');
  assert.equal((await c.query("SELECT state FROM data_authority WHERE tenant_id = $1 AND axis = 'item'", [t1])).rows[0].state, 'local', 'không đổi gì');
});

// [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — freeze = mời (kèm mã, mã bị che ở kết quả lưu); kích hoạt chỉ sau khi bên kia đồng ý
//   (ở đây giả lập bên kia đã xác nhận + công bố epoch bằng cách đặt offer; đường đi thật qua sổ nhận: bat-tay-chuyen-chu.test.mjs)
test('mời (mã ghép) → chưa đồng ý thì không kích hoạt → bên kia đồng ý ⇒ kích hoạt có ánh xạ, replica epoch 2; mã bị che khi lưu', { skip }, async () => {
  const f = (await goi(A.authorityFreezeAction, { axis: 'item', to: 'ketoan-1', reason: 'nối kế toán' }, qtri())).data;
  assert.deepEqual([f.state, f.offer.role, f.offer.status, f.offer.to], ['transferring', 'giver', 'open', 'ketoan-1']);
  assert.match(f.pairingToken, /^\d{4}$/);
  const stored = (await c.query("SELECT response::text r FROM action_requests WHERE response::text LIKE '%pairingToken%' ORDER BY created_at DESC LIMIT 1")).rows[0]?.r ?? '';
  assert.ok(stored && !stored.includes(`"${f.pairingToken}"`), 'kết quả lưu cho gửi lặp KHÔNG chứa mã');
  assert.equal((await goi(A.authorityPairingAction, { axis: 'item' }, qtri())).data.pairingToken, f.pairingToken, 'người có quyền xem lại được mã');
  // [2026-12-02 10:48 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 — get / list kèm trạng thái giao lời mời (khung này không khai registerPeer ⇒ no_route)
  assert.deepEqual(((d) => [d.kind, d.state])((await goi(A.authorityGetAction, { axis: 'item' }, xem())).data.delivery), ['offered', 'no_route']);
  assert.equal((await goi(A.authorityListAction, {}, xem())).data.items.find((i) => i.axis === 'item').delivery.state, 'no_route');
  assert.equal(await ma(goi(A.authorityPairingAction, { axis: 'item' }, xem())), 'FORBIDDEN', 'người chỉ đọc không xem được mã');
  assert.equal((await ma(goi(A.authorityActivateAction, { axis: 'item', eventPrefix: null, entityType: 'item', pairs: [] }, qtri()))), 'CONFLICT', 'chưa đồng ý ⇒ không gắn');
  await c.query("UPDATE data_authority SET offer = offer || '{\"status\":\"confirmed\",\"peerEpoch\":2}'::jsonb WHERE tenant_id = $1 AND axis = 'item'", [t1]);
  assert.equal(await ma(goi(A.authorityActivateAction, { axis: 'item', to: 'ketoan-1', ownerEpoch: 2, eventPrefix: null, entityType: 'item', pairs: [{ localId: 'L1' }] }, qtri())), 'ZOD', 'cặp cần remoteId hoặc remoteCode');
  assert.equal(await ma(goi(A.authorityActivateAction, { axis: 'item', to: 'kiot-1', eventPrefix: null, entityType: 'item', pairs: [] }, qtri())), 'CONFLICT', 'chủ mới phải là bên đã được mời');
  const r = (await goi(A.authorityActivateAction, { axis: 'item', eventPrefix: null, entityType: 'item', pairs: [{ localId: 'L1', remoteCode: 'SP-01' }] }, qtri())).data;
  assert.deepEqual([r.ownerInstance, r.state, r.epoch, r.links], ['ketoan-1', 'replica', 2, 1]);
  const g = (await goi(A.authorityGetAction, { axis: 'item' }, xem())).data;
  assert.deepEqual(g.history.map((h) => h.op), ['freeze', 'activate']);
  assert.equal(g.history[0].reason, 'nối kế toán');
  assert.equal((await c.query("SELECT remote_code FROM entity_links WHERE tenant_id = $1 AND local_id = 'L1' AND link_kind = 'canonical'", [t1])).rows[0].remote_code, 'SP-01');
  assert.equal(await ma(goi(A.authorityCancelAction, { axis: 'item' }, qtri())), 'CONFLICT', 'bản chiếu không quay lại');
});

// [2026-12-01 02:05 PM Johnny Chu - Chu Hoàng Anh] L-98 — core.authority.follow: bản chiếu theo chủ mới; trợ lý không gọi được; epoch phải vượt epoch đang biết; lịch sử ghi bước follow
test('L-98: theo chủ mới — chỉ người có settings:write, trợ lý bị chặn, epoch không vượt ⇒ CONFLICT, hợp lệ ⇒ replica chủ mới', { skip }, async () => {
  const input = { axis: 'item', to: 'kiot-9', ownerEpoch: 3, reason: 'kế toán chuyển trục cho kiot-9' };
  assert.equal(await ma(goi(A.authorityFollowAction, input, qtri(), { via: 'mcp:thu' })), 'FORBIDDEN', 'trợ lý không theo chủ thay người');
  assert.equal(await ma(goi(A.authorityFollowAction, input, xem())), 'FORBIDDEN');
  const stale = await goi(A.authorityFollowAction, { ...input, ownerEpoch: 2 }, qtri()).catch((e) => e);
  assert.equal(stale.details?.reason, 'EPOCH_NOT_AHEAD');
  const r = (await goi(A.authorityFollowAction, input, qtri())).data;
  assert.deepEqual([r.ownerInstance, r.state, r.epoch], ['kiot-9', 'replica', 3]);
  const g = (await goi(A.authorityGetAction, { axis: 'item' }, xem())).data;
  assert.deepEqual(g.history.map((h) => h.op), ['freeze', 'activate', 'follow']);
  assert.equal(g.history[2].reason, 'kế toán chuyển trục cho kiot-9');
});
