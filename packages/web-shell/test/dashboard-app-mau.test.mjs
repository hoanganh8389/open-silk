// [2026-12-02 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-③ — màn Tổng quan của app mẫu QUA HTTP: mỗi thẻ (examples/tong-quan.mjs) gọi đúng action của nó,
//   thẻ số lấy meta.total (count=exact) — trước đây DashboardCardView bỏ mất meta nên thẻ số từ action danh sách không đếm được; vẽ với kết quả thật.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_dashboard_app_mau');
const { DashboardScreen } = await import('../dist/dashboard.js');
const { CARDS } = await import('../../../examples/tong-quan.mjs');

test('thẻ số nhận meta làm tham số thứ hai (thêm, không đổi tham số cũ)', () => {
  const kpi = CARDS.find((c) => c.key === 'don-cho');
  assert.equal(kpi.value([{}], { total: 7 }), '7', 'có meta.total ⇒ dùng tổng thật');
  assert.equal(kpi.value([{}, {}]), '2', 'không có meta ⇒ số dòng (cách cũ)');
  const html = renderToStaticMarkup(h(DashboardScreen, { title: 'T', cards: [kpi], call: async () => ({}), initial: { 'don-cho': { data: [{}], meta: { total: 12 } } } }));
  assert.match(html, /data-card="don-cho" data-state="ready">.*<div class="bz-kpi-value">12<\/div>/s);
});

const built = url ? await (async () => { const { buildViDuApp } = await import('../../../examples/app.mjs'); return buildViDuApp(); })() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

test('qua HTTP: mỗi thẻ gọi đúng action; số thẻ = số thật trong CSDL; danh sách đơn chờ có link tới chi tiết', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const fv = async (u, i = {}) => { const r = await built.app.inject({ method: i.method ?? 'GET', url: u, headers: i.headers, payload: i.body }); return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() }; };
  const call = createHttpCall(built.routes, { fetch: fv, headers: () => ({ 'x-api-key': built.key }) });
  for (const [code, tt] of [['TS-0701', 'dang-dung'], ['TS-0702', 'dang-dung'], ['TS-0703', 'thanh-ly']]) {
    const ts = await call('vidu.tai-san.create', { code, name: `Tài sản ${code}`, loai: 'xe', ngay_mua: '2026-05-01', nguyen_gia: '1000' });
    if (tt !== 'dang-dung') await call('vidu.tai-san.update', { id: ts.id, trang_thai: tt });
  }
  await call('vidu.don-nghi.create', { code: 'DN-0701', nhan_vien: 'Chị Lan', loai: 'phep-nam', tu_ngay: '2026-12-08', den_ngay: '2026-12-09', so_ngay: '2' });
  const initial = {};
  for (const c of CARDS) {
    assert.ok(built.routes[c.action], `${c.key}: action ${c.action} có trên app`);
    const r = await call(c.action, c.input ?? {});
    initial[c.key] = { data: r?.data ?? r, ...(r?.meta ? { meta: r.meta } : {}) }; // đúng cách DashboardCardView mở kết quả
  }
  const so = (k) => CARDS.find((c) => c.key === k).value(initial[k].data, initial[k].meta);
  assert.deepEqual([so('tai-san-dung'), so('don-cho'), so('nhan-vien')], ['2', '1', '0']);
  const html = renderToStaticMarkup(h(DashboardScreen, { title: 'Tổng quan', cards: CARDS, call, initial }));
  assert.match(html, /DN-0701 · Chị Lan/); assert.match(html, /Phép năm/); assert.match(html, /href="#\/vidu\.don-nghi\/detail\//);
  assert.match(html, /data-card="nhan-vien" data-state="ready"/, 'không có nhân viên ⇒ thẻ số vẫn "0", không phải rỗng');
});
