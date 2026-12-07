// [2026-12-02 02:35 PM Johnny Chu - Chu Hoàng Anh] S007-I-4 — bơm lỗi trên app mẫu QUA HTTP thật, soi bằng chính action Bàn soi + hàm thuần của thanh:
//   câu trùng / nghi N+1 · câu chậm · câu SQL hỏng · gửi trùng (new → replayed) · từ chối quyền (khoá chỉ xem). Giá trị tham số mồi không lọt ra trace / gói.
//   "Epoch cũ": chưa bơm được — khối sổ nhận / epoch trên Bàn soi là S006-I4-3 (chờ lane T).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_ban_soi_bom_loi'); // trước mọi mã dist
const { env } = await import('../../platform/dist/config/env.js');
env.OTEL_SDK_DISABLED = '';
env.INSPECTOR = 'dev';
const { buildViDuApp } = await import('../../../examples/app.mjs');
const { SOI_MOI } = await import('../../../examples/ban-soi-thu/module.mjs');
const ins = await import('../../platform/dist/inspect/collector.js');
const { disableTracing } = await import('../../platform/dist/core/tracing.js');

const built = url ? await buildViDuApp({ inspector: true, faults: true }) : null;
after(async () => { ins.disableInspector(); await disableTracing(); await built?.app.close(); await built?.db.destroy(); });

const goi = async (path, { key = built.key, method = 'POST', idem } = {}) => {
  const r = await built.app.inject({ method, url: path, headers: { 'x-api-key': key, ...(idem ? { 'idempotency-key': idem } : {}), ...(method === 'POST' ? { 'content-type': 'application/json' } : {}) }, payload: method === 'POST' ? '{}' : undefined });
  return { status: r.statusCode, body: r.json() };
};
const T = '/api/v1/system/inspect/traces';
/** Trace mới nhất của action `id` (đọc qua HTTP như thanh). */
const soi = async (id) => {
  const ds = (await goi(`${T}?limit=50`, { method: 'GET' })).body.data;
  const tr = ds.traces.find((t) => JSON.stringify(t).includes(id));
  assert.ok(tr, `có trace của ${id}`);
  const ct = (await goi(`${T}/${tr.traceId}`, { method: 'GET' })).body.data;
  const pack = (await goi(`${T}/${tr.traceId}/pack`, { method: 'GET' })).body.data;
  for (const x of [JSON.stringify(ct), JSON.stringify(pack)]) assert.ok(!x.includes(SOI_MOI), `${id}: giá trị tham số mồi không lọt ra trace / gói`);
  return ct;
};
const flags = (ct) => ct.groups.flatMap((g) => g.flags); // cờ nằm ở nhóm câu (SqlGroup), không ở từng câu

test('bơm lỗi chỉ gắn khi Bàn soi dev: có tuyến vidu.soi.* + khoá chỉ xem', { skip }, () => {
  for (const id of ['vidu.soi.cau-trung', 'vidu.soi.cham', 'vidu.soi.loi-sql', 'vidu.soi.ghi-thu']) assert.ok(built.routes[id], id);
  assert.match(built.viewerKey, /^vxem_/);
});

test('câu trùng + nghi N+1: 6 lần cùng câu, cùng nơi gọi ⇒ cờ duplicate và n1', { skip }, async () => {
  assert.equal((await goi('/api/v1/vi-du/soi/cau-trung')).status, 200);
  const f = flags(await soi('vidu.soi.cau-trung'));
  assert.ok(f.includes('duplicate') && f.includes('n1'), `cờ: ${f}`);
});

test('câu chậm (pg_sleep 150 ms > ngưỡng 100 ms) ⇒ cờ slow', { skip }, async () => {
  assert.equal((await goi('/api/v1/vi-du/soi/cham')).status, 200);
  assert.ok(flags(await soi('vidu.soi.cham')).includes('slow'));
});

test('câu SQL hỏng ⇒ action báo lỗi, Bàn soi gắn cờ failed + mã lỗi trên khối action', { skip }, async () => {
  const r = await goi('/api/v1/vi-du/soi/loi-sql');
  assert.ok(r.status >= 400, 'action báo lỗi');
  const ct = await soi('vidu.soi.loi-sql');
  assert.ok(flags(ct).includes('failed'));
  const a = ct.actions.find((x) => x.action === 'vidu.soi.loi-sql');
  assert.notEqual(a.outcome, 'ok');
});

test('gửi trùng cùng Idempotency-Key ⇒ new rồi replayed', { skip }, async () => {
  assert.equal((await goi('/api/v1/vi-du/soi/ghi-thu', { idem: 'bom-loi-trung-0001' })).status, 200);
  assert.equal((await soi('vidu.soi.ghi-thu')).actions.find((x) => x.action === 'vidu.soi.ghi-thu').idempotency, 'new');
  ins.clearInspector();
  assert.equal((await goi('/api/v1/vi-du/soi/ghi-thu', { idem: 'bom-loi-trung-0001' })).status, 200);
  assert.equal((await soi('vidu.soi.ghi-thu')).actions.find((x) => x.action === 'vidu.soi.ghi-thu').idempotency, 'replayed');
});

test('từ chối quyền: khoá chỉ xem gọi action ghi ⇒ 403, Bàn soi thấy authz denied + FORBIDDEN, không bước nào chạy', { skip }, async () => {
  ins.clearInspector();
  const r = await goi('/api/v1/vi-du/soi/ghi-thu', { key: built.viewerKey, idem: 'bom-loi-cam-0001' });
  assert.equal(r.status, 403);
  // người xem không có devtools:read ⇒ đọc trace bằng khoá chủ (Bàn soi lọc theo đơn vị, cùng đơn vị)
  const a = (await soi('vidu.soi.ghi-thu')).actions.find((x) => x.action === 'vidu.soi.ghi-thu');
  assert.deepEqual([a.authz, a.code, a.sql.count], ['denied', 'FORBIDDEN', 0]);
  assert.equal((await goi(`${T}?limit=5`, { method: 'GET', key: built.viewerKey })).status, 403, 'khoá chỉ xem không đọc được Bàn soi');
});
