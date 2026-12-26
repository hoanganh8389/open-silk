// [2026-12-26 02:02 PM Johnny Chu - Chu Hoàng Anh] S006-I2-3 — span `action <id>` mang `bizcity.action.permission` (quyền action đòi), qua được danh sách thuộc tính cho phép;
//   action bị từ chối vẫn có thuộc tính ⇒ Bàn soi biết "cần quyền gì". Đọc span qua chính đường đọc của Bàn soi (core.inspect.trace).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_quyen_span');
const { env } = await import('../dist/config/env.js');
env.OTEL_SDK_DISABLED = ''; // cần span thật; không bộ xuất nào
const { initTracing, disableTracing, allowedAttributes, TRACE_ATTRIBUTES } = await import('../dist/core/tracing.js');
initTracing();
const ins = await import('../dist/inspect/collector.js');
const { inspectTracesAction, inspectTraceAction } = await import('../dist/inspect/actions.js');
const { defineAction, runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

let t1; let n = 0;
before(async () => { if (url) t1 = await themDonVi(url, 'quyen-span'); });
after(async () => { ins.disableInspector(); await disableTracing(); await db.destroy(); });
beforeEach(() => { ins.disableInspector(); ins.enableInspector(); });

const GHI = defineAction({
  id: 'thu.quyenspan.ghi', title: 'Quyền span: ghi', permission: 'documents:write', effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({}), output: z.object({ ok: z.boolean() }), expose: {},
  async handler() { return { ok: true }; },
});
const goi = (def, input, auth) => runAction(def, input, { auth, requestId: 'r-qs-' + (++n).toString().padStart(4, '0'), idempotencyKey: 'khoa-quyen-span-' + n });
const dev = () => nguoi(t1, 9, 'devtools:read');
const rootOf = async () => {
  const [s] = (await goi(inspectTracesAction, {}, dev())).data.traces;
  assert.ok(s, 'phải có trace');
  return (await goi(inspectTraceAction, { traceId: s.traceId }, dev())).data.spans.find((x) => x.name === 'action thu.quyenspan.ghi');
};

test('khoá nằm trong danh sách cho phép; allowedAttributes giữ nó', () => {
  assert.ok(TRACE_ATTRIBUTES.has('bizcity.action.permission'));
  assert.deepEqual(allowedAttributes({ 'bizcity.action.permission': 'documents:write', 'user.email': 'x' }), { 'bizcity.action.permission': 'documents:write' });
});

test('bị từ chối ⇒ span gốc vẫn nêu quyền action đòi', { skip }, async () => {
  await assert.rejects(goi(GHI, {}, nguoi(t1, 1, 'documents:read')), (e) => e.code === 'FORBIDDEN');
  const root = await rootOf();
  assert.equal(root.attributes['bizcity.error.code'], 'FORBIDDEN');
  assert.equal(root.attributes['bizcity.action.permission'], 'documents:write');
});

test('được phép ⇒ cùng thuộc tính', { skip }, async () => {
  const r = await goi(GHI, {}, nguoi(t1, 1, 'documents:write'));
  assert.equal(r.data.ok, true);
  assert.equal((await rootOf()).attributes['bizcity.action.permission'], 'documents:write');
});
