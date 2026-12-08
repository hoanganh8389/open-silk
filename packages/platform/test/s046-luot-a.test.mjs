// [2026-12-08 07:09 PM Johnny Chu - Chu Hoàng Anh] S046-12 — lượt A app mỏng: năm khối rút từ open-ketoan giữ đúng hợp đồng cũ (mã action, đường, quyền, cờ MCP / trợ lý),
//   sửa khuôn ngày của core.evidence.verify, presence đếm theo thiết bị, cửa lỗi giao diện công khai có giới hạn + che; tra mã / bằng chứng / sự kiện trên Postgres thật.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'oc-s046a-'));
const url = await csdlMoi('oc_t_s046_luot_a');
const Fastify = (await import('fastify')).default;
const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
const { EVENTS_ACTIONS } = await import('../dist/core/events-actions.js');
const { EVIDENCE_ACTIONS, evidenceGetAction, evidenceVerifyAction } = await import('../dist/core/evidence-actions.js');
const { FINDINGS_ACTIONS, findingsActions } = await import('../dist/core/findings-actions.js');
// open-ketoan giữ quyền cũ: findingsActions('catalog:read').
const [findingsListAction, findingsExplainAction] = findingsActions('catalog:read');
const P = await import('../dist/core/presence.js');
const CE = await import('../dist/core/client-errors.js');
const { runAction } = await import('../dist/core/actions.js');
const { registerErrorHandler } = await import('../dist/core/http.js');
const { registerFindingsData, FINDINGS_LIBRARY } = await import('@bizcity/contracts');
const { db } = await import('../dist/db/client.js');

// Hợp đồng open-ketoan đang dùng (apps/api/src/modules/system/{events,evidence,findings}.routes.ts trên main 08/12): đổi một ô = phá app.
const HOP_DONG = [
  ['core.events.status', 'GET', '/api/v1/system/events', 'reports:read', false, 'deny'],
  ['core.events.replay', 'POST', '/api/v1/system/events/replay', 'settings:write', false, 'deny'],
  ['core.evidence.verify', 'GET', '/api/v1/evidence/verify', 'conformance:run', true, 'read'],
  ['core.evidence.get', 'GET', '/api/v1/evidence/:id', 'documents:read', true, 'read'],
  ['core.findings.list', 'GET', '/api/v1/findings', 'catalog:read', true, 'read'],
  ['core.findings.explain', 'GET', '/api/v1/findings/:code', 'catalog:read', true, 'read'],
];

test('mã action, đường, quyền, cờ MCP / trợ lý giữ đúng bản open-ketoan; verify gắn trước get', () => {
  const all = [...EVENTS_ACTIONS, ...EVIDENCE_ACTIONS, findingsListAction, findingsExplainAction];
  assert.deepEqual(all.map((a) => [a.id, a.expose.http.method, a.expose.http.path, a.permission, a.expose.mcp, a.expose.ai]), HOP_DONG);
  assert.equal(EVENTS_ACTIONS.find((a) => a.id === 'core.events.replay').idempotency, 'required', 'phát lại là lệnh ghi có khoá lặp');
  assert.deepEqual(FINDINGS_ACTIONS.map((a) => a.permission), ['documents:read', 'documents:read'], 'mặc định của lõi không viết cứng quyền danh mục');
});

test('core.evidence.verify nhận ngày YYYY-MM-DD (bản app thiếu \\d nên từ chối mọi ngày), từ chối chữ', () => {
  assert.equal(evidenceVerifyAction.input.safeParse({ from: '2026-12-01', to: '2026-12-07' }).success, true);
  assert.equal(evidenceVerifyAction.input.safeParse({ from: 'dddd-dd-dd' }).success, false);
  assert.equal(evidenceVerifyAction.input.safeParse({ to: '2026-1-7' }).success, false);
});

test('presence: đếm theo thiết bị (nhiều tab một máy = 1), tài khoản dùng chung nhiều máy = nhiều; leave và hết hạn bỏ thiết bị', () => {
  P._resetPresence();
  const t0 = Date.parse('2026-12-08T03:00:00Z');
  const tab = (deviceId, tabId, extra = {}) => ({ deviceId, tabId, path: '/app', screen: 'Tổng quan', ...extra });
  P.touchPresence('9', 'user:1', 'An', 'owner', 'Chrome · Windows', tab('may-1', 't1'), t0);
  P.touchPresence('9', 'user:1', 'An', 'owner', 'Chrome · Windows', tab('may-1', 't2'), t0);
  P.touchPresence('9', 'user:2', 'Chung', null, 'Safari · iPhone', tab('may-2', 't1'), t0);
  P.touchPresence('9', 'user:2', 'Chung', null, 'Edge · Windows', tab('may-3', 't1'), t0);
  let r = P.readPresence('9', true, t0);
  assert.deepEqual([r.online, r.accounts, r.tabs, r.today, r.todayAccounts], [3, 2, 4, 3, 2]);
  assert.equal(r.users[0].name, 'Chung', 'nhiều thiết bị đứng trước');
  assert.equal(P.readPresence('9', false, t0).users, undefined, 'không quyền ⇒ không danh sách');
  assert.equal(P.readPresence('10', false, t0).online, 0, 'đơn vị khác không thấy');
  P.touchPresence('9', 'user:2', 'Chung', null, '', tab('may-3', 't1', { leave: true }), t0);
  assert.equal(P.readPresence('9', false, t0).online, 2);
  r = P.readPresence('9', false, t0 + P.PRESENCE_ONLINE_MS + 1);
  assert.deepEqual([r.online, r.today], [0, 3], 'hết hạn ⇒ không còn online, vẫn tính đã vào hôm nay');
  P.touchPresence('9', 'user:3', 'Dũng', null, 'Firefox', tab('', 'tab-x'), t0);
  assert.equal(P.readPresence('9', true, t0).users.find((u) => u.name === 'Dũng').devices.length, 1, 'trình duyệt cũ không gửi deviceId ⇒ mỗi tab một thiết bị');
});

test('agentLabel rút trình duyệt · hệ điều hành, không giữ chuỗi User-Agent', () => {
  assert.equal(P.agentLabel('Mozilla/5.0 (Windows NT 10.0) AppleWebKit Chrome/120 Safari/537 Edg/120'), 'Edge · Windows');
  assert.equal(P.agentLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604'), 'Safari · iPhone');
  assert.equal(P.agentLabel(''), 'Trình duyệt khác');
});

test('cửa lỗi giao diện: công khai, khuôn chặt, che thông báo, errFp ổn định, giới hạn theo phiên ⇒ RATE_LIMITED', async () => {
  CE._datLaiNhipLoiTrinhDuyet();
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);
  await CE.mountClientErrorRoutes(app);
  await app.ready();
  const gui = (payload) => app.inject({ method: 'POST', url: '/api/v1/system/client-errors', payload });
  const loi = { kind: 'error', type: 'TypeError', message: 'x is undefined tại dòng 12', frames: ['assets/index-abc.js:1:200'], screen: '/app/ke-toan', cid: 'a1b2c3d4', sid: 'deadbeef' };
  const r1 = await gui(loi);
  assert.equal(r1.statusCode, 200, r1.body);
  const fp = r1.json().data.errFp;
  assert.match(fp, /^[0-9a-f]{12}$/);
  assert.equal((await gui(loi)).json().data.errFp, fp, 'cùng lỗi ⇒ cùng dấu');
  assert.equal((await gui({ ...loi, extra: 1 })).statusCode, 400, 'trường lạ bị từ chối (strict)');
  assert.equal((await gui({ ...loi, sid: 'KHONG-HEX' })).statusCode, 400);
  let cuoi;
  for (let i = 0; i < 20; i += 1) cuoi = await gui(loi);
  assert.equal(cuoi.statusCode, 429, 'quá giới hạn mỗi phút của một phiên');
  assert.equal(cuoi.json().error.code, 'RATE_LIMITED');
  assert.equal((await gui({ ...loi, sid: 'cafebabe' })).statusCode, 200, 'phiên khác vẫn gửi được');
  assert.equal(CE.errFpWeb('E', [], 'lỗi 12'), CE.errFpWeb('E', [], 'lỗi 99'), 'không khung ⇒ bỏ số trong thông báo');
  await app.close();
});

let t1, c;
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 's046a');
  c = new pg.Client({ connectionString: url }); await c.connect();
});
after(async () => { await c?.end(); await db.destroy(); });

let k = 0;
const goi = (action, input, ...perms) => runAction(action, input, { auth: nguoi(t1, 1, ...perms), requestId: `r-s046a-${++k}` });

test('core.findings.*: đọc mã do gói nội dung đăng ký, lọc theo cổng / chữ; mã không có ⇒ NOT_FOUND; thiếu quyền ⇒ FORBIDDEN', { skip }, async () => {
  const truoc = FINDINGS_LIBRARY.length;
  registerFindingsData({ intake: { 'IN-THU-001': { severity: 'block', layer: 'thu', title: 'Mã thử lượt A', why: 'vì thử', fix: 'sửa thử', ref: 'R-THU-1' } } });
  const list = (await goi(findingsListAction, { q: 'thu-001' }, 'catalog:read')).data;
  assert.ok(FINDINGS_LIBRARY.length >= truoc);
  assert.deepEqual(list.items.map((f) => f.code), ['IN-THU-001']);
  assert.equal(list.total, 1);
  const one = (await goi(findingsExplainAction, { code: 'in-thu-001' }, 'catalog:read')).data;
  assert.equal(one.code, 'IN-THU-001'); assert.equal(one.gate, 'B');
  assert.equal(await ma(goi(findingsExplainAction, { code: 'KHONG-CO-001' }, 'catalog:read')), 'NOT_FOUND');
  assert.equal(await ma(goi(findingsListAction, {}, 'documents:read')), 'FORBIDDEN');
});

test('core.evidence.get: bản ghi của đơn vị kèm kiểm băm; đơn vị khác / mã lạ ⇒ NOT_FOUND', { skip }, async () => {
  const r = await c.query(`INSERT INTO audit_logs (tenant_id, actor, action, object_type, object_id, request_id, after_data) VALUES ($1, 'user:1', 'thu.lap', 'thu', 'T1', 'req-s046a', '{"a":1}') RETURNING id`, [t1]);
  const id = String(r.rows[0].id);
  const e = (await goi(evidenceGetAction, { id }, 'documents:read')).data;
  assert.equal(e.id, id); assert.equal(e.action, 'thu.lap'); assert.equal(e.requestId, 'req-s046a');
  assert.notEqual(e.verify.hashValid, false, 'băm tính lại không được lệch');
  assert.notEqual(e.verify.linked, false, 'nối chuỗi không được đứt');
  const t2 = await themDonVi(url, 's046a-2');
  assert.equal(await ma(runAction(evidenceGetAction, { id }, { auth: nguoi(t2, 1, 'documents:read'), requestId: 'r-s046a-x' })), 'NOT_FOUND');
  assert.equal(await ma(goi(evidenceGetAction, { id: '999999999' }, 'documents:read')), 'NOT_FOUND');
});

test('core.evidence.verify: khoảng ngày hợp lệ chạy được; from sau to ⇒ VALIDATION_ERROR', { skip }, async () => {
  const v = (await goi(evidenceVerifyAction, { from: '2026-12-01', to: '2026-12-02' }, 'conformance:run')).data;
  assert.equal(v.from, '2026-12-01'); assert.equal(v.to, '2026-12-02'); assert.equal(typeof v.ok, 'boolean');
  assert.deepEqual(Object.keys(v.counts).sort(), ['EVIDENCE_SEAL_CHAIN', 'EVIDENCE_SEAL_DB', 'EVIDENCE_SEAL_FILE', 'EVIDENCE_SEAL_MISSING']);
  assert.equal(await ma(goi(evidenceVerifyAction, { from: '2026-12-05', to: '2026-12-01' }, 'conformance:run')), 'VALIDATION_ERROR');
});

test('core.events.status chạy trên đơn vị trống; phát lại cho nơi nhận không đăng ký ⇒ NOT_FOUND', { skip }, async () => {
  const s = (await goi(EVENTS_ACTIONS[0], {}, 'reports:read')).data;
  assert.ok(Array.isArray(s.subscribers)); assert.deepEqual(s.consumers, []);
  assert.equal(await ma(runAction(EVENTS_ACTIONS[1], { consumer: 'khong.co', from: '2026-12-01T00:00:00Z' },
    { auth: nguoi(t1, 1, 'settings:write'), requestId: 'r-s046a-rp', idempotencyKey: 'idem-s046a-rp-1' })), 'NOT_FOUND');
});
