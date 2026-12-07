// [2026-12-02 02:18 PM Johnny Chu - Chu Hoàng Anh] S006-I5-2 / S007-I-4 — Bàn soi trên app mẫu (chỗ thử chung của lane I) QUA HTTP thật:
//   buildViDuApp({ inspector: true }) ⇒ tracing + INSPECTOR_ACTIONS gắn cạnh action của app mẫu ⇒ action-client gọi một màn của app ⇒ core.inspect.traces / trace / pack
//   thấy đúng trace đó (đơn vị che, câu SQL đã chuẩn hoá, không giá trị khách) ⇒ thanh Bàn soi vẽ được từ đúng dữ liệu đó. Tắt ⇒ không gắn core.inspect.*.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_ban_soi_app_mau'); // trước mọi mã dist (mã đọc DATABASE_URL lúc nạp)
const { env } = await import('../../platform/dist/config/env.js');
env.OTEL_SDK_DISABLED = ''; // csdlMoi tắt OTel; Bàn soi cần span thật (không bộ xuất nào, span chỉ tới chỗ nghe tại chỗ)
const { buildViDuApp } = await import('../../../examples/app.mjs');
const { createHttpCall } = await import('../dist/action-client.js');
const { InspectorBar } = await import('../dist/inspector-bar.js');
const ins = await import('../../platform/dist/inspect/collector.js');
const { disableTracing } = await import('../../platform/dist/core/tracing.js');

const built = url ? await buildViDuApp({ inspector: true }) : null;
after(async () => { ins.disableInspector(); await disableTracing(); await built?.app.close(); await built?.db.destroy(); });

const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('app mẫu bật Bàn soi: bảng tuyến có core.inspect.* (trang web dựa vào đây để cắm thanh)', { skip }, () => {
  for (const id of ['core.inspect.traces', 'core.inspect.trace', 'core.inspect.links', 'core.inspect.pack', 'core.inspect.caches']) assert.ok(built.routes[id], id);
});

test('qua HTTP: gọi màn của app ⇒ Bàn soi thấy trace của chính lời gọi đó; gói truy vết sạch; thanh vẽ được', { skip }, async () => {
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  await call('vidu.tai-san.create', { code: 'ts-0901', name: 'Máy chiếu của chị Lan 0909123456', loai: 'may-tinh', ngay_mua: '2026-05-01', nguyen_gia: '73519286' });
  await call('vidu.tai-san.list', { 'f.loai.eq': 'may-tinh' });

  const ds = await call('core.inspect.traces', { limit: 20 });
  assert.equal(ds.enabled, true);
  assert.match(ds.env.tenant, /^t-•••/, 'đơn vị che, không lộ mã thật');
  const tr = ds.traces.find((t) => JSON.stringify(t).includes('vidu.tai-san.create'));
  assert.ok(tr, 'trace của action vừa gọi có trong danh sách');
  assert.ok(!ds.traces.some((t) => JSON.stringify(t).includes('core.inspect.')), 'trace của chính Bàn soi không hiện');

  const ct = await call('core.inspect.trace', { traceId: tr.traceId });
  const raw = JSON.stringify(ct);
  assert.ok(Array.isArray(ct.sql) && ct.sql.length > 0, 'có nhóm câu SQL');
  // giá trị mồi: số tiền 73519286 (khó trùng số đo thời gian dạng 0.15000000000000002), số điện thoại, tên khách, khoá API
  for (const bi of ['0909123456', 'Máy chiếu của chị Lan', '73519286', built.key]) assert.ok(!raw.includes(bi), `chi tiết trace không lộ ${bi}`);

  const pack = await call('core.inspect.pack', { traceId: tr.traceId });
  assert.ok(!JSON.stringify(pack).includes('0909123456'), 'gói truy vết qua tự quét');

  const html = renderToStaticMarkup(h(InspectorBar, { call, initial: { traces: ds.traces, enabled: true, env: ds.env, mode: ds.mode, detail: ct, open: true } }));
  assert.match(html, /vidu\.tai-san\.create/);
  assert.ok(!html.includes('0909123456'));
});
