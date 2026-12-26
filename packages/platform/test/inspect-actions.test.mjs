// [2026-11-29 03:11 PM Johnny Chu - Chu Hoàng Anh] S006-I2-1 / I2-2 — Bàn soi đọc ra qua action: quyền devtools:read, cô lập đơn vị, tắt ⇒ NOT_READY,
// action không quyền hiện trên Bàn soi (kịch bản 6 của FOUNDATION §8), trace của chính core.inspect.* không hiện.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { sql } from 'kysely';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_inspect_act');
const { env } = await import('../dist/config/env.js');
env.OTEL_SDK_DISABLED = ''; // cần span thật; không bộ xuất nào — span chỉ tới chỗ nghe tại chỗ
const { initTracing, disableTracing } = await import('../dist/core/tracing.js');
initTracing();
const ins = await import('../dist/inspect/collector.js');
const { inspectTracesAction, inspectTraceAction, INSPECTOR_ACTIONS } = await import('../dist/inspect/actions.js');
const { defineAction, runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

let t1, t2;
before(async () => { if (url) { t1 = await themDonVi(url, 'soi-a'); t2 = await themDonVi(url, 'soi-b'); } });
after(async () => { ins.disableInspector(); await disableTracing(); await db.destroy(); });
beforeEach(() => { ins.disableInspector(); ins.enableInspector(); });

const LAP = defineAction({
  id: 'thu.soi2.lap', title: 'Soi: lặp', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({}), output: z.object({ n: z.number() }), expose: {},
  async handler(ctx) { let n = 0; for (let i = 0; i < 3; i++) n += (await sql`SELECT ${i}::int AS v`.execute(ctx.data.tx)).rows.length; return { n }; },
});
const nhanVien = (t) => nguoi(t, 1, 'documents:read');
const devA = () => nguoi(t1, 9, 'devtools:read');
const goi = (def, input, auth) => runAction(def, input, { auth, requestId: 'r-soi2-0001' });

test('INSPECTOR_ACTIONS: hai action đọc, quyền devtools:read, có REST + MCP', () => {
  // [2026-11-29 04:11 PM Johnny Chu - Chu Hoàng Anh] S006-I7-1 — thêm core.inspect.caches
  // [2026-11-29 09:34 PM Johnny Chu - Chu Hoàng Anh] S006-I6-1 — thêm core.inspect.sample: action GHI duy nhất (đặt cờ lấy mẫu), không mở qua MCP
  assert.deepEqual(INSPECTOR_ACTIONS.map((a) => a.id), ['core.inspect.traces', 'core.inspect.trace', 'core.inspect.caches', 'core.inspect.links', 'core.inspect.pack', 'core.inspect.sample']);
  for (const a of INSPECTOR_ACTIONS) {
    // [2026-12-26 05:27 PM Johnny Chu - Chu Hoàng Anh] LANES 970(1) — action ghi dùng devtools:write, action đọc dùng devtools:read
    assert.equal(a.permission, a.id === 'core.inspect.sample' ? 'devtools:write' : 'devtools:read');
    assert.match(a.expose.http.path, /^\/api\/v1\/system\/inspect\/(traces|caches|sample)/);
    if (a.id === 'core.inspect.sample') {
      assert.equal(a.effect, 'write', 'bật / tắt phải là action ghi để có bằng chứng');
      assert.equal(a.expose.mcp, false, 'agent không tự bật lấy mẫu');
      continue;
    }
    assert.equal(a.effect, 'read');
    assert.equal(a.expose.mcp, true);
  }
});

test('danh sách + chi tiết: chỉ trace của đơn vị người gọi; nhóm SQL có nơi gọi', { skip }, async () => {
  await goi(LAP, {}, nhanVien(t1));
  await goi(LAP, {}, nhanVien(t2));
  const r = (await goi(inspectTracesAction, {}, devA())).data;
  assert.equal(r.enabled, true);
  assert.equal(r.traces.length, 1, 'chỉ trace của đơn vị A');
  assert.equal(r.traces[0].root, 'action thu.soi2.lap');
  assert.equal(r.traces[0].tenantId, t1);
  const d = (await goi(inspectTraceAction, { traceId: r.traces[0].traceId }, devA())).data;
  const g = d.groups.find((x) => x.count === 3);
  assert.ok(g);
  assert.match(g.callers[0].caller, /inspect-actions\.test\.mjs:\d+$/);
  // đơn vị B không đọc được trace của A theo mã
  await assert.rejects(goi(inspectTraceAction, { traceId: r.traces[0].traceId }, nguoi(t2, 9, 'devtools:read')), (e) => e.code === 'NOT_FOUND');
});

// [2026-11-30 06:14 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 — ô Môi trường (#i1): phiên bản lõi thật, migration cuối thật, đơn vị bị che
test('danh sách kèm Môi trường: lõi đang chạy, migration cuối, đơn vị che còn 2 ký tự', { skip }, async () => {
  const r = (await goi(inspectTracesAction, {}, devA())).data;
  const { readAbout } = await import('../dist/core/about.js');
  assert.equal(r.env.openSilk, readAbout().openSilk.version);
  const last = (await sql`SELECT max(name) AS name FROM schema_migrations`.execute(db)).rows[0].name;
  assert.ok(last, 'CSDL thử có migration');
  assert.equal(r.env.lastMigration, last);
  assert.ok(Array.isArray(r.env.modules));
  // mã ≤ 2 ký tự ⇒ không lộ ký tự nào; dài hơn ⇒ chỉ 2 ký tự cuối
  const id = String(t1);
  assert.equal(r.env.tenant, id.length > 2 ? `t-•••${id.slice(-2)}` : 't-•••');
  const { maskTenant } = await import('../dist/inspect/actions.js');
  assert.equal(maskTenant('1234567'), 't-•••67');
  assert.equal(maskTenant('7'), 't-•••');
  // Bàn soi tắt ⇒ không có env (không đọc CSDL)
  ins.disableInspector();
  assert.equal((await goi(inspectTracesAction, {}, devA())).data.env, undefined);
});

test('không có devtools:read ⇒ từ chối', { skip }, async () => {
  await assert.rejects(goi(inspectTracesAction, {}, nhanVien(t1)), (e) => e.code === 'FORBIDDEN');
});

test('action không quyền hiện trên Bàn soi với mã lỗi, tính là từ chối đúng luật', { skip }, async () => {
  await assert.rejects(goi(LAP, {}, nguoi(t1, 1, 'payments:approve')), (e) => e.code === 'FORBIDDEN');
  const [s] = (await goi(inspectTracesAction, {}, devA())).data.traces;
  assert.ok(s, 'trace của lời gọi bị từ chối phải có');
  const d = (await goi(inspectTraceAction, { traceId: s.traceId }, devA())).data;
  const root = d.spans.find((x) => x.name === 'action thu.soi2.lap');
  assert.equal(root.attributes['bizcity.error.code'], 'FORBIDDEN');
  assert.equal(root.attributes['bizcity.outcome'], 'rejected');
  assert.equal(s.rejected >= 1, true);
  assert.equal(s.sqlCount, 0, 'bị chặn trước khi chạy câu nào');
});

test('trace của chính core.inspect.* không hiện', { skip }, async () => {
  for (let i = 0; i < 3; i++) await goi(inspectTracesAction, {}, devA());
  assert.equal((await goi(inspectTracesAction, {}, devA())).data.traces.length, 0);
});

test('Bàn soi tắt: danh sách báo enabled=false, chi tiết báo NOT_READY', { skip }, async () => {
  ins.disableInspector();
  const r = (await goi(inspectTracesAction, {}, devA())).data;
  assert.deepEqual([r.enabled, r.traces.length], [false, 0]);
  await assert.rejects(goi(inspectTraceAction, { traceId: '0'.repeat(32) }, devA()), (e) => e.code === 'NOT_READY');
});

test('traceId sai khuôn ⇒ lỗi kiểm dữ liệu, không đọc gì', { skip }, async () => {
  await assert.rejects(goi(inspectTraceAction, { traceId: 'abc' }, devA()));
});

// [2026-11-29 06:53 PM Johnny Chu - Chu Hoàng Anh] S006-I4-1 — core.inspect.links: từ trace ⇒ sự kiện đã đẩy + bằng chứng, cô lập đơn vị, không trả nội dung
const { inspectLinksAction } = await import('../dist/inspect/actions.js');
const GHI = defineAction({
  id: 'thu.soi4.ghi', title: 'Soi: ghi + sự kiện', permission: 'documents:write', effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({}), output: z.object({ ok: z.boolean() }), expose: {},
  async handler(ctx) { await ctx.events.emit('thu.soi4.da-ghi', { bi_mat: '0909123456' }, { subject: 'thu.soi4:1' }); return { ok: true }; },
});

test('core.inspect.links: trace của action ghi ⇒ thấy sự kiện + bằng chứng, không lộ nội dung; đơn vị khác không thấy', { skip }, async () => {
  await runAction(GHI, {}, { auth: nguoi(t1, 1, 'documents:write'), requestId: 'r-soi4-0001', idempotencyKey: 'khoa-soi4-001' });
  const tr = (await goi(inspectTracesAction, {}, devA())).data.traces.find((x) => x.rootName?.includes?.('thu.soi4.ghi') || JSON.stringify(x).includes('thu.soi4.ghi'));
  assert.ok(tr, 'thấy trace của action ghi');
  const r = (await goi(inspectLinksAction, { traceId: tr.traceId }, devA())).data;
  assert.equal(r.events.length, 1);
  assert.equal(r.events[0].type, 'thu.soi4.da-ghi');
  assert.ok(r.audit.some((a) => a.action === 'thu.soi4.ghi' && a.ok === true));
  assert.ok(!JSON.stringify(r).includes('0909123456'), 'không trả nội dung sự kiện');
  const khac = (await goi(inspectLinksAction, { traceId: tr.traceId }, nguoi(t2, 9, 'devtools:read'))).data;
  assert.deepEqual([khac.events.length, khac.audit.length], [0, 0]);
});

test('core.inspect.links: Bàn soi tắt ⇒ NOT_READY; traceId sai khuôn ⇒ lỗi', { skip }, async () => {
  await assert.rejects(goi(inspectLinksAction, { traceId: 'abc' }, devA()));
  ins.disableInspector();
  await assert.rejects(goi(inspectLinksAction, { traceId: '0'.repeat(32) }, devA()), (e) => e.code === 'NOT_READY');
});

// [2026-11-29 08:07 PM Johnny Chu - Chu Hoàng Anh] S006-I3-2 — core.inspect.pack chạy thật: TP-1 không dữ liệu khách, TP-5 chỉ đơn vị mình + một dòng bằng chứng, TP-6 tắt ⇒ NOT_READY
const { inspectPackAction } = await import('../dist/inspect/actions.js');

test('core.inspect.pack: gói đúng schema, có sự kiện, không lộ số điện thoại; ghi bằng chứng; đơn vị khác không xuất được', { skip }, async () => {
  await runAction(GHI, {}, { auth: nguoi(t1, 1, 'documents:write'), requestId: 'r-soi5-0001', idempotencyKey: 'khoa-soi5-001' });
  const tr = (await goi(inspectTracesAction, {}, devA())).data.traces.find((x) => JSON.stringify(x).includes('thu.soi4.ghi'));
  assert.ok(tr, 'thấy trace của action ghi');
  const p = (await goi(inspectPackAction, { traceId: tr.traceId }, devA())).data;
  assert.equal(p.schema, 'bizcity_trace_pack@1');
  assert.equal(p.traceId, tr.traceId);
  assert.ok(p.core.lastMigration, 'có migration cuối');
  assert.ok(p.events.some((e) => e.type === 'thu.soi4.da-ghi'));
  assert.ok(!JSON.stringify(p).includes('0909123456'), 'TP-1: không có nội dung sự kiện');
  const ev = await sql`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'core.inspect.pack' AND object_id = ${tr.traceId} AND tenant_id = ${t1}::bigint`.execute(db);
  assert.equal(ev.rows[0].n, 1, 'TP-5: một dòng bằng chứng');
  await assert.rejects(goi(inspectPackAction, { traceId: tr.traceId }, nguoi(t2, 9, 'devtools:read')), (e) => e.code === 'NOT_FOUND');
  await assert.rejects(goi(inspectPackAction, { traceId: tr.traceId }, nguoi(t1, 2, 'documents:read')), (e) => e.code === 'FORBIDDEN');
});

test('core.inspect.pack: Bàn soi tắt ⇒ NOT_READY (TP-6)', { skip }, async () => {
  ins.disableInspector();
  await assert.rejects(goi(inspectPackAction, { traceId: '0'.repeat(32) }, devA()), (e) => e.code === 'NOT_READY');
});

// [2026-11-29 08:37 PM Johnny Chu - Chu Hoàng Anh] S006-I2-3 — khối action / quyền trên cây span: qua cửa quyền, bị từ chối, gửi trùng, bước + SQL thuộc đúng action
const BUOC = defineAction({
  id: 'thu.soi6.buoc', title: 'Soi: có bước', permission: 'documents:write', effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({}), output: z.object({ ok: z.boolean() }), expose: {},
  async handler(ctx) {
    await ctx.trace.step('doc-truoc', async () => { await sql`SELECT 1`.execute(ctx.data.tx); await sql`SELECT 2`.execute(ctx.data.tx); });
    return { ok: true };
  },
});
const traceCo = async (id) => (await goi(inspectTracesAction, {}, devA())).data.traces.find((x) => JSON.stringify(x).includes(id));

test('khối action: qua cửa quyền, gửi trùng new → replayed, bước và SQL tính vào đúng action', { skip }, async () => {
  const ghi = nguoi(t1, 1, 'documents:write');
  await runAction(BUOC, {}, { auth: ghi, requestId: 'r-soi6-0001', idempotencyKey: 'khoa-soi6-001' });
  const t = await traceCo('thu.soi6.buoc');
  const a = (await goi(inspectTraceAction, { traceId: t.traceId }, devA())).data.actions.find((x) => x.action === 'thu.soi6.buoc');
  assert.equal(a.authz, 'allowed');
  assert.equal(a.effect, 'write');
  assert.equal(a.outcome, 'ok');
  assert.equal(a.idempotency, 'new');
  assert.deepEqual(a.steps, ['doc-truoc']);
  assert.ok(a.sql.count >= 2, 'hai câu trong bước tính vào action');
  ins.clearInspector();
  await runAction(BUOC, {}, { auth: ghi, requestId: 'r-soi6-0002', idempotencyKey: 'khoa-soi6-001' });
  const t2 = await traceCo('thu.soi6.buoc');
  const b = (await goi(inspectTraceAction, { traceId: t2.traceId }, devA())).data.actions.find((x) => x.action === 'thu.soi6.buoc');
  assert.equal(b.idempotency, 'replayed', 'gửi lặp cùng khoá ⇒ trả lại kết quả cũ');
});

test('khối action: thiếu quyền ⇒ authz denied, mã FORBIDDEN, không đếm SQL nghiệp vụ', { skip }, async () => {
  await assert.rejects(runAction(BUOC, {}, { auth: nguoi(t1, 2, 'documents:read'), requestId: 'r-soi6-0003', idempotencyKey: 'khoa-soi6-002' }));
  const t = await traceCo('thu.soi6.buoc');
  const a = (await goi(inspectTraceAction, { traceId: t.traceId }, devA())).data.actions.find((x) => x.action === 'thu.soi6.buoc');
  assert.equal(a.authz, 'denied');
  assert.equal(a.code, 'FORBIDDEN');
  assert.deepEqual(a.steps, []);
});
