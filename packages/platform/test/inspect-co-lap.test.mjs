// [2026-12-02 03:05 PM Johnny Chu - Chu Hoàng Anh] S007-I-3 — PHÉP THỬ 6 (gom): cô lập trace + cache giữa đơn vị và giữa instance, một tệp test ÂM.
//   Đơn vị A (devtools:read) không đọc được trace / liên kết / gói truy vết / lần đọc đệm của B; giá trị đệm phạm vi tenant không đi sang B;
//   khoá đệm trên trace chỉ ở dạng băm; core.inspect.caches chỉ trả số đếm của đơn vị người gọi (Q-I-6, chủ chốt 2026-12-02), cả tiến trình qua cổng Vận hành;
//   instance khác (tiến trình khác) không thấy đệm của tiến trình này (đệm trong bộ nhớ, không kho dùng chung — chủ chốt Q-C-5: không Redis cho 1.0).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_inspect_co_lap');
const { env } = await import('../dist/config/env.js');
env.OTEL_SDK_DISABLED = '';
const { initTracing, disableTracing } = await import('../dist/core/tracing.js');
initTracing();
const ins = await import('../dist/inspect/collector.js');
const A = await import('../dist/inspect/actions.js');
const { defineCache, listCaches } = await import('../dist/cache/cache.js');
const { defineAction, runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

const skipDem = skip || (process.env.CACHE === 'off' && 'CACHE=off: ca này đo giá trị trong đệm');
let tA, tB;
before(async () => { if (url) { tA = await themDonVi(url, 'co-lap-a'); tB = await themDonVi(url, 'co-lap-b'); } });
after(async () => { ins.disableInspector(); await disableTracing(); await db.destroy(); });
beforeEach(() => { ins.disableInspector(); ins.enableInspector(); });

const MOI = 'moi-co-lap-0909123456';
const DEM = defineCache({ invalidatedBy: ['phép thử 6'], name: 'thu.co-lap.ten', scope: 'tenant' });
const GHI_DOC = defineAction({
  id: 'thu.co-lap.lam', title: 'Phép thử 6: ghi + đọc đệm', permission: 'documents:write', effect: 'write', idempotency: 'required', sideEffects: ['documents'], expose: {},
  input: z.object({ ten: z.string(), khoa: z.string().default('khoa-chung') }), output: z.object({ ten: z.string() }),
  async handler(ctx, { ten, khoa }) {
    const v = await DEM.get(khoa, { tenantId: ctx.tenant.id }, async () => `${ten}|${MOI}`);
    await ctx.events.emit('thu.co-lap.da-lam', { ten: MOI }, { subject: `thu.co-lap:${ctx.tenant.id}` });
    return { ten: v.split('|')[0] };
  },
});
const dev = (t) => nguoi(t, 9, 'devtools:read');
const ghi = (t) => nguoi(t, 1, 'documents:write');
let k = 0;
const goi = (def, input, auth) => runAction(def, input, { auth, requestId: `r-co-lap-${++k}`, ...(def.effect === 'write' ? { idempotencyKey: `khoa-co-lap-${k}` } : {}) });
const maLoi = async (p) => { try { await p; return 'OK'; } catch (e) { return e.code; } };
const traceCua = async (t, id) => (await goi(A.inspectTracesAction, {}, dev(t))).data.traces.find((x) => JSON.stringify(x).includes(id));

test('trace: A chỉ thấy lượt của A; mã trace của B ⇒ NOT_FOUND ở chi tiết và gói truy vết, liên kết rỗng', { skip }, async () => {
  await goi(GHI_DOC, { ten: 'cua-a' }, ghi(tA));
  await goi(GHI_DOC, { ten: 'cua-b' }, ghi(tB));
  const dsA = (await goi(A.inspectTracesAction, {}, dev(tA))).data.traces;
  assert.ok(dsA.length >= 1 && dsA.every((x) => x.tenantId === tA), 'danh sách của A chỉ có lượt của A');
  const trB = await traceCua(tB, 'thu.co-lap.lam');
  assert.ok(trB, 'B thấy lượt của B');
  assert.ok(!dsA.some((x) => x.traceId === trB.traceId));
  assert.equal(await maLoi(goi(A.inspectTraceAction, { traceId: trB.traceId }, dev(tA))), 'NOT_FOUND');
  assert.equal(await maLoi(goi(A.inspectPackAction, { traceId: trB.traceId }, dev(tA))), 'NOT_FOUND');
  const lk = (await goi(A.inspectLinksAction, { traceId: trB.traceId }, dev(tA))).data;
  assert.deepEqual([lk.events.length, lk.audit.length], [0, 0], 'không thấy sự kiện / bằng chứng của B');
});

test('đệm phạm vi tenant: cùng khoá, A và B mỗi bên một giá trị; lần đọc đệm của B không nằm trong trace của A; khoá chỉ ở dạng băm', { skip: skipDem }, async () => {
  ins.clearInspector();
  const a = await goi(GHI_DOC, { ten: 'gia-tri-a', khoa: 'khoa-hai' }, ghi(tA)); // khoá riêng: ca trước đã nạp khoa-chung
  const b = await goi(GHI_DOC, { ten: 'gia-tri-b', khoa: 'khoa-hai' }, ghi(tB));
  assert.equal(a.data.ten, 'gia-tri-a'); assert.equal(b.data.ten, 'gia-tri-b', 'B không nhận giá trị đệm của A');
  const trA = await traceCua(tA, 'thu.co-lap.lam');
  const ct = (await goi(A.inspectTraceAction, { traceId: trA.traceId }, dev(tA))).data;
  const raw = JSON.stringify(ct);
  assert.ok(ct.cache.length >= 1, 'trace của A có lần đọc đệm');
  for (const bi of ['khoa-hai', 'gia-tri-b', MOI, `"${tB}"`]) assert.ok(!raw.includes(bi), `trace của A không có ${bi}`);
});

// [2026-12-02 03:22 PM Johnny Chu - Chu Hoàng Anh] Q-I-6 — chủ chốt: đếm đệm theo từng đơn vị; Bàn soi chỉ trả số của đơn vị người gọi, cả tiến trình qua cổng Vận hành
test('core.inspect.caches: chỉ số đếm của đơn vị người gọi — B đọc đệm không làm đổi số của A; vùng dùng chung không lộ cỡ; không khoá / giá trị / mã đơn vị', { skip: skipDem }, async () => {
  const cua = async (t) => (await goi(A.inspectCachesAction, {}, dev(t))).data;
  const dong = (r) => r.caches.find((x) => x.name === 'thu.co-lap.ten');
  await goi(GHI_DOC, { ten: 'a-ba', khoa: 'khoa-ba' }, ghi(tA));
  const truoc = dong(await cua(tA));
  for (let i = 0; i < 3; i++) await goi(GHI_DOC, { ten: `b-${i}`, khoa: `khoa-b-${i}` }, ghi(tB));
  const rA = await cua(tA); const sau = dong(rA);
  assert.equal(rA.view, 'tenant');
  assert.deepEqual([sau.hits, sau.misses, sau.loads, sau.size], [truoc.hits, truoc.misses, truoc.loads, truoc.size], 'B đọc / nạp đệm không làm đổi số của A');
  assert.equal(sau.tenantView, true);
  const sB = dong(await cua(tB));
  assert.ok(sB.misses >= 3 && sB.size >= 3, 'B thấy số của chính B');
  const raw = JSON.stringify(rA);
  for (const bi of ['khoa-ba', 'khoa-b-0', 'b-0', MOI, `"${tA}"`, `"${tB}"`]) assert.ok(!raw.includes(bi), `không có ${bi}`);
  // vùng dùng chung (site): xem theo đơn vị ⇒ cỡ null (cỡ gồm mục của mọi đơn vị)
  const CHUNG = defineCache({ invalidatedBy: ['phép thử 6'], name: 'thu.co-lap.chung-site', scope: 'site' });
  CHUNG.set('k', 1);
  assert.equal(listCaches({ tenantId: tA }).find((x) => x.name === 'thu.co-lap.chung-site').size, null);
  assert.equal(listCaches().find((x) => x.name === 'thu.co-lap.chung-site').size, 1, 'cả tiến trình (vận hành) vẫn thấy cỡ thật');
});

test('core.inspect.caches view=process: qua cổng Vận hành — chưa bật DEVTOOLS_OPS / nhiều đơn vị ⇒ FORBIDDEN', { skip }, async () => {
  assert.equal(await maLoi(goi(A.inspectCachesAction, { view: 'process' }, dev(tA))), 'FORBIDDEN');
  const cu = env.DEVTOOLS_OPS; env.DEVTOOLS_OPS = 'true';
  try { assert.equal(await maLoi(goi(A.inspectCachesAction, { view: 'process' }, { ...dev(tA), role: 'owner' })), 'FORBIDDEN', 'bản cài nhiều đơn vị ⇒ chưa mở'); }
  finally { env.DEVTOOLS_OPS = cu; }
});

test('instance khác (tiến trình khác) không thấy đệm của tiến trình này: đệm trong bộ nhớ, không kho dùng chung', { skip: skipDem }, async () => {
  const pre = `const { defineCache } = await import(${JSON.stringify(new URL('../dist/cache/cache.js', import.meta.url).href)});
    const d = defineCache({ invalidatedBy: ['phép thử 6'], name: 'thu.co-lap.ten', scope: 'global' });
    let nap = 0; const v = await d.get('khoa-chung', {}, async () => { nap++; return 'cua-tien-trinh-moi'; });
    console.log(JSON.stringify({ nap, v }));`;
  const G = defineCache({ invalidatedBy: ['phép thử 6'], name: 'thu.co-lap.chung', scope: 'global' });
  await G.get('khoa-chung', {}, async () => 'cua-tien-trinh-nay');
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', pre], { env: { ...process.env, BIZCITY_INSTANCE: 'oc-instance-khac' }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.deepEqual(out, { nap: 1, v: 'cua-tien-trinh-moi' }, 'tiến trình khác tự nạp, không đọc được giá trị của tiến trình này');
});
