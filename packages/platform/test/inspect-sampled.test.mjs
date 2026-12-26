// [2026-11-29 09:30 PM Johnny Chu - Chu Hoàng Anh] S006-I6-1 — Bàn soi chế độ lấy mẫu (bản chạy thật): không cờ ⇒ không thu; có cờ ⇒ thu theo tỷ lệ,
// quyết theo traceId, không câu, không nơi gọi; trần tỷ lệ / phút; hết hạn tự gỡ; đặt cờ qua cổng Vận hành + ghi bằng chứng.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { sql } from 'kysely';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_inspect_smp');
const { env } = await import('../dist/config/env.js');
env.OTEL_SDK_DISABLED = '';
const { initTracing, disableTracing } = await import('../dist/core/tracing.js');
initTracing();
const ins = await import('../dist/inspect/collector.js');
const { inspectSampleAction, inspectTracesAction } = await import('../dist/inspect/actions.js');
const { defineAction, runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

let t1;
before(async () => { if (url) t1 = await themDonVi(url, 'smp-1'); });
after(async () => { ins.disableInspector(); env.DEVTOOLS_OPS = ''; await disableTracing(); await db.destroy(); });
beforeEach(() => { ins.disableInspector(); ins.enableInspector({ mode: 'sampled' }); });

const LAP = defineAction({
  id: 'thu.smp.lap', title: 'lặp', permission: 'documents:read', effect: 'read', idempotency: 'natural', input: z.object({}), output: z.object({ n: z.number() }), expose: {},
  async handler(ctx) { let n = 0; for (let i = 0; i < 3; i++) n += (await sql`SELECT ${i}::int AS v, 'gia-tri-bi-mat' AS k`.execute(ctx.data.tx)).rows.length; return { n }; },
});
const chay = () => runAction(LAP, {}, { auth: nguoi(t1, 1, 'documents:read'), requestId: 'r-smp-0001' });
const tyLe = (traceId) => parseInt(traceId.slice(0, 8), 16) / 0x1_0000_0000;
const chu = (perm = 'devtools:read') => ({ ...nguoi(t1, 7, perm), role: 'owner' });
// [2026-12-26 05:26 PM Johnny Chu - Chu Hoàng Anh] LANES 970(1) — đặt cờ cần devtools:write; đọc danh sách vẫn là devtools:read.
const viet = () => chu('devtools:write');
const datCo = (input, auth, key) => runAction(inspectSampleAction, input, { auth, requestId: 'r-smp-co01', idempotencyKey: key });

test('chế độ sampled không có cờ ⇒ không thu gì; action chạy y hệt', { skip }, async () => {
  assert.deepEqual((await chay()).data, { n: 3 });
  assert.equal(ins.listInspectorTraces().length, 0);
  assert.equal(ins.inspectorStats().mode, 'sampled');
});

test('có cờ 20 % ⇒ chỉ thu trace có traceId dưới ngưỡng; không câu, không nơi gọi, vẫn có dấu vân + bảng + thời gian', { skip }, async () => {
  ins.armSampling({ rate: 0.2, minutes: 5, by: 'user:7' });
  for (let i = 0; i < 60; i++) await chay();
  const ds = ins.listInspectorTraces();
  assert.ok(ds.length > 0 && ds.length < 40, `thu một phần (${ds.length} / 60)`);
  for (const s of ds) {
    assert.ok(tyLe(s.traceId) < 0.2, 'quyết theo traceId');
    const d = ins.getInspectorTrace(s.traceId);
    assert.ok(d.spans.length > 0);
    assert.ok(d.sql.length > 0);
    for (const q of d.sql) { assert.equal(q.text, ''); assert.equal(q.caller, undefined); assert.match(q.fingerprint, /^[0-9a-f]+$/); }
    assert.ok(!JSON.stringify(d).includes('gia-tri-bi-mat'));
  }
});

test('trần: tỷ lệ ≤ 20 %, 1 … 60 phút; chế độ dev không đặt cờ được; hết hạn tự gỡ', () => {
  assert.throws(() => ins.armSampling({ rate: 0.5, minutes: 5, by: 'x' }));
  assert.throws(() => ins.armSampling({ rate: 0.1, minutes: 0, by: 'x' }));
  assert.throws(() => ins.armSampling({ rate: 0.1, minutes: 61, by: 'x' }));
  ins.armSampling({ rate: 0.1, minutes: 1, by: 'x' }, Date.now() - 61_000);
  assert.equal(ins.samplingFlag(), null, 'hết hạn ⇒ không còn cờ');
  ins.disableInspector(); ins.enableInspector();
  assert.throws(() => ins.armSampling({ rate: 0.1, minutes: 5, by: 'x' }), /chế độ lấy mẫu/);
});

test('core.inspect.sample: cổng Vận hành (DEVTOOLS_OPS, chủ đơn vị, một đơn vị); bật / tắt có bằng chứng; danh sách báo cờ', { skip }, async () => {
  env.DEVTOOLS_OPS = '';
  assert.equal(await ma(datCo({ rate: 0.05, minutes: 10 }, viet(), 'khoa-smp-0001')), 'FORBIDDEN', 'chưa bật chế độ Vận hành');
  env.DEVTOOLS_OPS = 'true';
  assert.equal(await ma(datCo({ rate: 0.05, minutes: 10 }, { ...viet(), role: 'admin' }, 'khoa-smp-0002')), 'FORBIDDEN', 'không phải chủ đơn vị');
  assert.equal(await ma(datCo({ rate: 0.05, minutes: 10 }, nguoi(t1, 8, 'documents:read'), 'khoa-smp-0003')), 'FORBIDDEN', 'thiếu devtools:write');
  assert.equal(await ma(datCo({ rate: 0.05, minutes: 10 }, chu('devtools:read'), 'khoa-smp-0003b')), 'FORBIDDEN', 'chỉ có quyền đọc devtools:read ⇒ không đặt được cờ');
  const r = (await datCo({ rate: 0.05, minutes: 10 }, viet(), 'khoa-smp-0004')).data;
  assert.equal(r.mode, 'sampled');
  assert.equal(r.sampling.rate, 0.05);
  assert.ok(r.sampling.until > Date.now() + 9 * 60_000);
  const ds = (await runAction(inspectTracesAction, {}, { auth: chu(), requestId: 'r-smp-ds01' })).data;
  assert.deepEqual([ds.mode, ds.sampling?.rate], ['sampled', 0.05]);
  assert.equal((await datCo({ off: true }, viet(), 'khoa-smp-0005')).data.sampling, null);
  const n = await sql`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'core.inspect.sample' AND result_ok`.execute(db);
  assert.equal(n.rows[0].n, 2, 'mỗi lần bật / tắt một dòng bằng chứng');
  await themDonVi(url, 'smp-2');
  assert.equal(await ma(datCo({ rate: 0.05, minutes: 10 }, viet(), 'khoa-smp-0006')), 'FORBIDDEN', 'bản cài nhiều đơn vị ⇒ chặn');
});
