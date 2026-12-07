// [2026-12-03 07:21 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G4 — bộ lọc dùng chung theo đơn vị (mockup bo-loc-dung-chung v1…v4, chủ duyệt 2026-12-03):
//   phần thuần, vẽ nút, và QUA HTTP thật trên app mẫu với core.views.shared.* của lõi: người có settings:write lưu ⇒ người chỉ xem thấy (canWrite=false);
//   trùng tên ⇒ thay; người chỉ xem lưu ⇒ lõi chặn FORBIDDEN; quá 20 ⇒ VALIDATION_ERROR; xoá. Cô lập chi nhánh / phiên bản do lõi kiểm (platform shared-views.test.mjs).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_bo_loc_dung_chung');
const V = await import('../dist/saved-views-model.js');
const { SavedViews } = await import('../dist/components.js');

const meta = { key: 'vidu.tai-san', entity: 'e', class: 'record', label: 'Tài sản', views: ['list'],
  list: { action: 'e.list', columns: [{ name: 'loai', label: 'Loại', type: 'enum', sort: true }], search: ['loai'], defaultSort: [], archived: false,
    filters: [{ name: 'loai', label: 'Loại', type: 'enum', ops: ['eq', 'in'], values: ['may-tinh', 'xe'] }] },
  form: null, detail: null, actions: [], bulk: [], import: null, export: null };

const sv = (o) => ({ name: 'Tài sản trên 50 triệu', search: 'f.loai.in=xe', scope: 'tenant', branchId: null, branchCode: null, by: 'user:7', at: '2026-11-28T03:00:00Z', ...o });

test('thuần: làm sạch kết quả lõi, dòng phụ người · ngày, nút xoá theo quyền / bậc, trùng tên chỉ ở bậc đơn vị, câu lỗi có cách sửa + mã', () => {
  const r = V.sharedViewsOfResult({ items: [sv(), { name: 1 }, null, sv({ name: 'Kho Q1', scope: 'branch', branchId: '7', branchCode: 'Q1', by: null, at: 'hỏng' })], canWrite: true });
  assert.equal(r.items.length, 2, 'mục hỏng bị bỏ, không vỡ menu'); assert.equal(r.canWrite, true);
  assert.deepEqual(V.sharedViewsOfResult('hỏng'), { items: [], canWrite: false });
  assert.equal(V.sharedViewLine(r.items[0]), 'người dùng #7 · 28/11');
  assert.equal(V.sharedViewLine(r.items[1]), 'không rõ người lưu', 'ngày hỏng ⇒ bỏ, không in "Invalid Date"');
  assert.equal(V.sharedViewDay('2026-12-02T18:30:00Z'), '03/12', 'theo giờ Việt Nam');
  assert.equal(V.sharedDeleteState(r.items[0], true), 'del');
  assert.match(V.sharedDeleteState(r.items[1], true), /danh sách chi nhánh/, 'chi nhánh: khoá kèm lý do (Q-V-3)');
  assert.equal(V.sharedDeleteState(r.items[0], false), null, 'không có quyền ⇒ không vẽ ✕');
  assert.equal(V.sharedSameName(r.items, '  TÀI SẢN trên 50 triệu ')?.name, 'Tài sản trên 50 triệu', 'không phân biệt hoa thường');
  assert.equal(V.sharedSameName(r.items, 'kho q1'), undefined, 'bộ lọc chi nhánh không bị bộ lọc đơn vị thay');
  assert.equal(V.sharedSameName(r.items, '  '), undefined);
  assert.match(V.sharedOverwriteWarning(r.items[0]), /^Đã có bộ lọc dùng chung "Tài sản trên 50 triệu" \(người dùng #7 · 28\/11\) — lưu sẽ thay/);
  assert.match(V.sharedViewsError({ code: 'FORBIDDEN', requestId: 'req-1' }, 'lưu'), /quyền lưu .* settings:write\. \(FORBIDDEN · req-1\)/);
  assert.match(V.sharedViewsError({ code: 'VALIDATION_ERROR', message: 'Màn này đã có 20 bộ lọc dùng chung — xoá bớt rồi lưu' }, 'lưu'), /20 bộ lọc .*\(VALIDATION_ERROR\)/);
  assert.match(V.sharedViewsError({}, 'đọc'), /"Của tôi" vẫn dùng được\. \(INTERNAL_ERROR\)/);
  assert.equal(V.sharedViewsOff({ code: 'NOT_FOUND', status: 0 }), true, 'chưa có trong bảng tuyến ⇒ tắt phần dùng chung');
  assert.equal(V.sharedViewsOff({ code: 'NOT_FOUND', status: 404 }), false, '404 từ máy chủ là lỗi thật');
});

test('vẽ: có phần dùng chung ⇒ nút "★ Bộ lọc"; khi đang tải ⇒ khoá', () => {
  const html = renderToStaticMarkup(h(SavedViews, { meta, call: () => new Promise(() => {}), viewsKey: 'vidu.bo_loc', search: '', onSearch: () => {} }));
  assert.match(html, /<button type="button" class="bz-views-btn" aria-haspopup="true" aria-expanded="false" disabled="">★ Bộ lọc … ▾<\/button>/);
});

const built = url ? await (async () => { const { buildViDuApp } = await import('../../../examples/app.mjs'); return buildViDuApp(); })() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

test('qua HTTP (core.views.shared.*): lưu ⇒ người chỉ xem thấy; trùng tên ⇒ thay; thiếu quyền ⇒ lõi chặn; quá 20 ⇒ báo; xoá', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const { registerApiKeyResolver } = await import('../../platform/dist/core/auth.js');
  const viewer = `vlcx_${Math.random().toString(36).slice(2)}`;
  registerApiKeyResolver({ prefix: 'vlcx_', async resolve(_r, k) {
    return k === viewer ? { tenantId: built.tenantId, actor: 'user:999', actorName: 'Người xem thử', kind: 'user', role: 'viewer', permissions: new Set(['documents:read']) } : null;
  } });
  const fv = async (u, i = {}) => { const r = await built.app.inject({ method: i.method ?? 'GET', url: u, headers: i.headers, payload: i.body }); return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() }; };
  const chu = createHttpCall(built.routes, { fetch: fv, headers: () => ({ 'x-api-key': built.key }) });
  const xem = createHttpCall(built.routes, { fetch: fv, headers: () => ({ 'x-api-key': viewer }) });
  const screen = 'vidu.tai-san';
  const ds = async (call) => V.sharedViewsOfResult(await call('core.views.shared.list', { screen }));

  assert.deepEqual(await ds(chu), { items: [], canWrite: true }, 'chưa có ⇒ rỗng; chủ ghi được');
  await chu('core.views.shared.save', { screen, name: 'Xe cộ', search: 'f.loai.in=xe', scope: 'tenant' });
  const a = await ds(xem);
  assert.equal(a.canWrite, false, 'người chỉ xem: không có ✕, khung lưu khoá "Dùng chung"');
  assert.deepEqual(a.items.map((x) => [x.name, x.search, x.scope]), [['Xe cộ', 'f.loai.in=xe', 'tenant']], 'người khác thấy bộ lọc của đơn vị');
  assert.match(V.sharedViewLine(a.items[0]), /^người dùng #\d+ · \d{2}\/\d{2}$/);

  assert.ok(V.sharedSameName(a.items, 'XE CỘ'), 'menu báo trước sẽ thay');
  await chu('core.views.shared.save', { screen, name: 'XE CỘ', search: 'f.loai.eq=may-tinh', scope: 'tenant' });
  assert.deepEqual((await ds(xem)).items.map((x) => [x.name, x.search]), [['XE CỘ', 'f.loai.eq=may-tinh']], 'trùng tên ⇒ thay, không thêm');

  await assert.rejects(xem('core.views.shared.save', { screen, name: 'Lén', search: '', scope: 'tenant' }), (e) => e.code === 'FORBIDDEN' && /settings:write/.test(V.sharedViewsError(e, 'lưu')));
  await assert.rejects(xem('core.views.shared.delete', { screen, name: 'XE CỘ', scope: 'tenant' }), (e) => e.code === 'FORBIDDEN');

  for (let i = 1; i < 20; i++) await chu('core.views.shared.save', { screen, name: `b${i}`, search: '', scope: 'tenant' });
  await assert.rejects(chu('core.views.shared.save', { screen, name: 'b20', search: '', scope: 'tenant' }), (e) => e.code === 'VALIDATION_ERROR' && /20 bộ lọc/.test(V.sharedViewsError(e, 'lưu')));

  await chu('core.views.shared.delete', { screen, name: 'xe cộ', scope: 'tenant' });
  const z = await ds(chu);
  assert.equal(z.items.length, 19); assert.ok(!z.items.some((x) => x.name === 'XE CỘ'), 'xoá theo tên không phân biệt hoa thường');
});
