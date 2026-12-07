// [2026-12-06 01:20 AM Johnny Chu - Chu Hoàng Anh] UAR-01b (Q-UAR-6 R1b) — observability + runtime sự kiện của @bizcity/server trên Postgres thật:
//   X-Request-Id (nhận / sinh), /metrics (token, số đo http, build_info), observability:false ⇒ không hook / không /metrics, logger của lõi (service / version),
//   events:false ⇒ sự kiện KHÔNG được giao; events:true ⇒ dispatcher của lõi giao đúng sự kiện đó; close() dừng sự kiện rồi đóng pool.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { csdlMoi, themDonVi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_server_runtime');
process.env.LOG_LEVEL = 'error'; // logger của lõi: không in dòng info trong báo cáo test
const S = await import('../dist/index.js');

const handles = [];
after(async () => { for (const h of handles) await h.close().catch(() => {}); delete process.env.METRICS_TOKEN; });
const wait = async (cond, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await cond()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

test('metricsTokenOk — vector: chưa đặt token ⇒ mở; đặt ⇒ cần đúng Bearer, sai / thiếu / khác độ dài ⇒ từ chối', () => {
  const V = [
    [undefined, undefined, true], ['Bearer x', '', true],
    ['Bearer s3cret', 's3cret', true], ['Bearer s3cret!', 's3cret', false], ['Bearer s3cre', 's3cret', false],
    ['s3cret', 's3cret', false], [undefined, 's3cret', false], ['Bearer ', 's3cret', false],
  ];
  for (const [h, want, ok] of V) assert.equal(S.metricsTokenOk(h, want), ok, JSON.stringify({ h, want }));
});

test('genReqId — nhận X-Request-Id hợp lệ, thay cái lạ / quá ngắn / có ký tự cấm bằng req-…', () => {
  assert.equal(S.genReqId({ headers: { 'x-request-id': 'edge-abc_123:45' } }), 'edge-abc_123:45');
  for (const bad of ['x', 'có dấu cách', 'a'.repeat(129), 'ok id with space']) assert.match(S.genReqId({ headers: { 'x-request-id': bad } }), /^req-[0-9a-f-]{13}$/, bad);
  assert.match(S.genReqId({ headers: {} }), /^req-/);
  assert.equal(S.genReqId({ headers: { 'x-request-id': ['edge-first-1', 'x'] } }), 'edge-first-1');
});

test('observability: X-Request-Id ở mọi phản hồi (nhận / sinh); /metrics có số đo http + build_info; token đặt thì cần Bearer', { skip }, async () => {
  const s = await S.createServer({ profile: 'dev' });
  handles.push(s);
  const a = await s.app.inject({ method: 'GET', url: '/api/v1/system/health', headers: { 'x-request-id': 'edge-req-0001' } });
  assert.equal(a.headers['x-request-id'], 'edge-req-0001');
  const b = await s.app.inject({ method: 'GET', url: '/api/v1/system/health' });
  assert.match(b.headers['x-request-id'], /^req-/);
  const nf = await s.app.inject({ method: 'GET', url: '/khong-co' });
  assert.equal(nf.statusCode, 404);
  assert.match(nf.headers['x-request-id'], /^req-/, 'cả 404');

  const m = await s.app.inject({ method: 'GET', url: '/metrics' });
  assert.equal(m.statusCode, 200);
  assert.match(m.headers['content-type'], /^text\/plain; version=0\.0\.4/);
  assert.match(m.body, /bizcity_build_info\{[^}]*kernel="[^"]+"/);
  assert.match(m.body, /bizcity_http_requests_total\{[^}]*route="\/api\/v1\/system\/health"[^}]*status="200"[^}]*\} [1-9]/);
  assert.match(m.body, /bizcity_db_pool_max/);

  process.env.METRICS_TOKEN = 's3cret-token';
  try {
    assert.equal((await s.app.inject({ method: 'GET', url: '/metrics' })).statusCode, 401);
    assert.equal((await s.app.inject({ method: 'GET', url: '/metrics', headers: { authorization: 'Bearer nope' } })).statusCode, 401);
    assert.equal((await s.app.inject({ method: 'GET', url: '/metrics', headers: { authorization: 'Bearer s3cret-token' } })).statusCode, 200);
  } finally { delete process.env.METRICS_TOKEN; }
});

test('observability:false ⇒ không X-Request-Id, không /metrics; metricsRoute:false ⇒ chỉ bỏ /metrics', { skip }, async () => {
  const off = await S.createServer({ profile: 'dev', observability: false });
  handles.push(off);
  const r = await off.app.inject({ method: 'GET', url: '/api/v1/system/health' });
  assert.equal(r.statusCode, 200);
  assert.equal(r.headers['x-request-id'], undefined);
  assert.equal((await off.app.inject({ method: 'GET', url: '/metrics' })).statusCode, 404);
  const part = await S.createServer({ profile: 'dev', observability: { metricsRoute: false } });
  handles.push(part);
  assert.ok((await part.app.inject({ method: 'GET', url: '/api/v1/system/health' })).headers['x-request-id']);
  assert.equal((await part.app.inject({ method: 'GET', url: '/metrics' })).statusCode, 404);
});

test('logger:true ⇒ logger của lõi với service / version của app', { skip }, async () => {
  const s = await S.createServer({ profile: 'dev', logger: true, service: 'svc-x', version: '9.9.9' });
  handles.push(s);
  const b = s.app.log.bindings();
  assert.equal(b.service, 'svc-x');
  assert.equal(b.version, '9.9.9');
});

test('events: tắt ⇒ sự kiện KHÔNG được giao; bật ⇒ dispatcher của lõi giao đúng sự kiện đó sau start (không migrate, không cài thêm)', { skip }, async () => {
  const { defineSubscriber, registerSubscribers, emitEvent } = await import('@bizcity/platform/core/events');
  const { db } = await import('@bizcity/platform/db/client');
  const tenantId = await themDonVi(url, 'srv-ev');
  const got = [];
  registerSubscribers([defineSubscriber({ id: 'srv.ghi-nhan', module: 'srv', on: ['srv.ghi.da-tao'], retry: { maxAttempts: 2, baseDelayMs: 50, maxDelayMs: 100 }, async handle(_c, e) { got.push(e.subject); } })]);

  const off = await S.createServer({ profile: 'dev', events: false });
  handles.push(off);
  await off.start({ port: 0, host: '127.0.0.1' });
  await db.transaction().execute((trx) => emitEvent(trx, { tenantId, type: 'srv.ghi.da-tao', subject: 'S-1', source: 'srv', data: { n: 1 }, actor: { kind: 'user', id: 'u1' } }));
  await new Promise((r) => setTimeout(r, 2500));
  assert.deepEqual(got, [], 'events:false ⇒ không ai giao');

  const on = await S.createServer({ profile: 'dev', events: true });
  handles.push(on);
  await on.start({ port: 0, host: '127.0.0.1' });
  assert.ok(await wait(() => got.length > 0), 'events:true ⇒ dispatcher giao sự kiện đang chờ');
  assert.deepEqual(got, ['S-1'], 'giao đúng một lần');
  await on.close();
  assert.equal(on.status().state, 'STOPPED');
});
