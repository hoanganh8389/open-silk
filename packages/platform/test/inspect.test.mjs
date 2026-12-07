// [2026-11-29 02:49 PM Johnny Chu - Chu Hoàng Anh] S006-I1-4 — Bàn soi trên Postgres thật: span + câu SQL theo nơi gọi, nhãn trùng / nghi N+1, lỗi kiểm dữ liệu,
// lọc theo đơn vị, trần bộ đệm, trace của core.inspect.* bị ẩn, tắt ⇒ kết quả action y hệt và không thu gì.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { sql } from 'kysely';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_inspect');
// csdlMoi tắt SDK cho mọi tệp test; tệp này cần span thật. Không bộ xuất nào: span chỉ tới chỗ nghe tại chỗ, không gửi đi đâu.
const { env } = await import('../dist/config/env.js');
env.OTEL_SDK_DISABLED = '';
const { initTracing, disableTracing } = await import('../dist/core/tracing.js');
initTracing();
const ins = await import('../dist/inspect/collector.js');
const { defineAction, runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

let t1, t2;
before(async () => { if (url) { t1 = await themDonVi(url, 'soi-1'); t2 = await themDonVi(url, 'soi-2'); } });
after(async () => { ins.disableInspector(); await disableTracing(); await db.destroy(); });
beforeEach(() => { ins.disableInspector(); ins.enableInspector(); });

const doc = (id, handler, input = z.object({})) => defineAction({
  id, title: id, permission: 'documents:read', effect: 'read', idempotency: 'natural', input, output: z.object({ n: z.number() }), expose: {}, handler,
});
const LAP = doc('thu.soi.lap', async (ctx) => {
  let n = 0;
  for (let i = 0; i < 5; i++) n += (await sql`SELECT ${i}::int AS v, 'gia-tri-bi-mat' AS k`.execute(ctx.data.tx)).rows.length; // dòng gọi câu trùng
  return { n };
});
const KIEM = doc('thu.soi.kiem', async () => ({ n: 1 }), z.object({ so: z.number() }));
const goi = (def, input = {}, tenant = t1) => runAction(def, input, { auth: nguoi(tenant, 1, 'documents:read'), requestId: 'r-soi-0001' });

test('một action lặp 5 câu: cây span + nhóm SQL theo nơi gọi, nhãn trùng và nghi N+1; không giá trị trong câu', { skip }, async () => {
  assert.deepEqual((await goi(LAP)).data, { n: 5 });
  const [s] = ins.listInspectorTraces({ tenantId: t1 });
  assert.ok(s, 'phải có một trace');
  assert.equal(s.root, 'action thu.soi.lap');
  assert.equal(s.tenantId, t1);
  assert.ok(s.sqlCount >= 5);
  assert.equal(s.duplicateGroups >= 1, true);
  assert.equal(s.n1Groups, 1);
  const d = ins.getInspectorTrace(s.traceId, { tenantId: t1 });
  const g = d.groups.find((x) => x.count === 5);
  assert.ok(g, JSON.stringify(d.groups.map((x) => [x.text, x.count])));
  assert.equal(g.action, 'action thu.soi.lap');
  assert.deepEqual(g.flags.filter((f) => f !== 'slow'), ['duplicate', 'n1']);
  assert.equal(g.callers.length, 1);
  assert.match(g.callers[0].caller, /inspect\.test\.mjs:\d+$/);
  assert.equal(g.text, 'SELECT $1::int AS v, ? AS k');
  assert.ok(!JSON.stringify(d).includes('gia-tri-bi-mat'), 'không giá trị nào trong trace');
  assert.ok(d.spans.some((x) => x.name.startsWith('db select')), 'có span CSDL của lõi');
});

test('lỗi kiểm dữ liệu: trace có mã lỗi trên span action, tính là từ chối đúng luật', { skip }, async () => {
  await assert.rejects(goi(KIEM, { so: 'x' })); // lõi ném ZodError thô; REST đổi thành VALIDATION_ERROR
  const [s] = ins.listInspectorTraces({ tenantId: t1 });
  const d = ins.getInspectorTrace(s.traceId);
  const root = d.spans.find((x) => x.name === 'action thu.soi.kiem');
  assert.equal(root.attributes['bizcity.error.code'], 'VALIDATION_ERROR');
  assert.equal(s.rejected + s.errors >= 1, true);
});

test('lọc theo đơn vị: đơn vị khác không thấy, không đọc được theo mã', { skip }, async () => {
  await goi(LAP);
  const [s] = ins.listInspectorTraces({ tenantId: t1 });
  assert.equal(ins.listInspectorTraces({ tenantId: t2 }).length, 0);
  assert.equal(ins.getInspectorTrace(s.traceId, { tenantId: t2 }), undefined);
});

test('trần bộ đệm: số trace, số câu / trace, đếm phần bỏ', { skip }, async () => {
  ins.disableInspector(); ins.enableInspector({ maxTraces: 2, maxSql: 3 });
  for (let i = 0; i < 3; i++) await goi(LAP);
  const list = ins.listInspectorTraces({ tenantId: t1 });
  assert.equal(list.length, 2);
  assert.equal(list[0].sqlCount, 3);
  assert.ok(list[0].dropped.sql >= 2);
});

test('trace của chính core.inspect.* không hiện', { skip }, async () => {
  const SOI = doc('core.inspect.thu', async (ctx) => ({ n: (await sql`SELECT 1 AS v`.execute(ctx.data.tx)).rows.length }));
  await goi(SOI);
  assert.equal(ins.listInspectorTraces().some((x) => x.root === 'action core.inspect.thu'), false);
});

test('tắt Bàn soi: kết quả action y hệt, không thu gì', { skip }, async () => {
  const bat = (await goi(LAP)).data;
  ins.disableInspector();
  const tat = (await goi(LAP)).data;
  assert.deepEqual(tat, bat);
  assert.equal(ins.listInspectorTraces().length, 0);
  assert.equal(ins.inspectorStats().enabled, false);
});

// [2026-12-01 08:50 PM Johnny Chu - Chu Hoàng Anh] S006-I5 Q-I5-3 — ngưỡng "câu trùng": mặc định 3 (chủ chốt), chỉnh bằng INSPECTOR_DUP_MIN 2…50
test('Q-I5-3: ngưỡng câu trùng mặc định 3; INSPECTOR_DUP_MIN nhận 2…50, ngoài khoảng bị từ chối', async () => {
  assert.equal(ins.DEFAULT_INSPECTOR_LIMITS.duplicateMin, 3);
  const { checkEnv } = await import('../dist/config/env.js');
  const ok = (v) => { const r = checkEnv({ ...process.env, INSPECTOR_DUP_MIN: v }); return r.success ? r.data.INSPECTOR_DUP_MIN : 'LỖI'; };
  assert.equal(checkEnv({ ...process.env, INSPECTOR_DUP_MIN: undefined }).data?.INSPECTOR_DUP_MIN, 3);
  assert.deepEqual([ok('2'), ok('4'), ok('50'), ok('1'), ok('51'), ok('ba')], [2, 4, 50, 'LỖI', 'LỖI', 'LỖI']);
});
