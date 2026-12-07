// [2026-12-02 07:40 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — "Thông tin thêm" (mockup e1…e4 chủ duyệt 2026-12-02): phần thuần, vẽ sheet + mục chi tiết
//   (bốn trạng thái, nhãn nguồn theo bậc), và chạy thật QUA HTTP trên app mẫu: màn vidu.tai-san-kt gửi form.extension; .set rồi .get trả đúng giá trị + nguồn;
//   chỉ gửi ô đã đổi. Che trường nhạy cảm với người thiếu quyền do lõi kiểm (S005-F4-2), tệp này không kiểm lại.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_thong_tin_them');
const X = await import('../dist/extension-model.js');
const { FormSheet, ExtensionSection } = await import('../dist/components.js');

const F = (name, label, kind = 'text', o = {}) => ({ name, label, kind, required: false, ...o });
const meta = { key: 'vidu.tai-san-kt', entity: 'vidu.tai-san', class: 'record', label: 'Tài sản', views: ['form', 'detail'], list: null, detail: { action: 'vidu.tai-san.get', activities: false },
  form: { fields: [F('code', 'Mã', 'code', { required: true })], extension: { app: 'vdkt', fields: [F('vdkt.tk_khau_hao', 'Tài khoản khấu hao'), F('vdkt.so_thang_kh', 'Số tháng khấu hao', 'number', { min: 1, max: 600 }), F('vdkt.mst_nguoi_ban', 'Mã số thuế người bán')] } },
  actions: [{ verb: 'update', id: 'vidu.tai-san.update', label: 'Sửa', effect: 'write', permission: 'documents:write' }], bulk: [], import: null, export: null };

test('thuần: mã action theo quy ước lõi; nguồn theo bậc; chỉ gửi ô đã đổi, không gửi ô bị che; lỗi bước 2 nói rõ đã lưu', () => {
  assert.deepEqual(X.extInfo(meta), { app: 'vdkt', fields: meta.form.extension.fields, get: 'vdkt.tai-san-ext.get', set: 'vdkt.tai-san-ext.set' });
  assert.equal(X.extInfo({ ...meta, form: { fields: [] } }), null, 'không khai app ⇒ không có mục');
  assert.deepEqual(['tenant', 'org', 'branch', 'extension', null].map((s) => X.sourceLabel(s)), ['mặc định đơn vị', 'theo tổ chức', 'theo chi nhánh', null, null]);
  assert.equal(X.sourceLabel('tenant', true), 'đã che');
  const init = X.extInitial({ 'vdkt.tk_khau_hao': { value: '2141', source: 'tenant' }, 'vdkt.mst_nguoi_ban': { value: '03•••789', source: 'tenant' }, 'vdkt.so_thang_kh': { value: null, source: null } });
  assert.deepEqual(init, { values: { 'vdkt.tk_khau_hao': '2141', 'vdkt.mst_nguoi_ban': '03•••789' }, masked: ['vdkt.mst_nguoi_ban'] });
  assert.deepEqual(X.extChanged(init.values, { ...init.values, 'vdkt.so_thang_kh': '36', 'vdkt.mst_nguoi_ban': 'đổi' }, init.masked), { 'vdkt.so_thang_kh': '36' }, 'ô bị che không bao giờ gửi');
  assert.deepEqual(X.extChanged(init.values, { ...init.values, 'vdkt.tk_khau_hao': '' }, []), { 'vdkt.tk_khau_hao': null }, 'xoá trắng ⇒ null');
  assert.ok(X.extEmpty({ a: { value: null, source: null } }) && !X.extEmpty(init.values && { a: { value: 'x', source: 'tenant' } }));
  assert.match(X.extSaveError('tài sản', { code: 'VALIDATION_ERROR', message: 'Số tháng khấu hao phải từ 1 tới 600' }), /^Đã lưu tài sản, chưa lưu "Thông tin thêm"\. Số tháng .* — Cách sửa: /);
});

test('vẽ e1: sheet sửa có nhóm "Thông tin thêm · vdkt" sau trường chính, ô bị che khoá; lỗi đọc ⇒ báo trong nhóm, phần chính vẫn sửa được', () => {
  const html = renderToStaticMarkup(h(FormSheet, { meta, call: async () => ({}), mode: 'edit', id: '1', initialValues: { code: 'TS-1' }, initialExt: { values: { 'vdkt.mst_nguoi_ban': '03•••789' }, masked: ['vdkt.mst_nguoi_ban'] } }));
  assert.match(html, /<div class="bz-ext" role="group" aria-label="Thông tin thêm · vdkt"><h3>Thông tin thêm <span class="bz-ext-app">vdkt<\/span>/);
  assert.ok(html.indexOf('bz-f-code') < html.indexOf('bz-ext'), 'nhóm nằm sau trường chính');
  assert.match(html, /Mã số thuế người bán<span class="bz-hint"> · đã che<\/span><\/label><input id="bz-f-vdkt\.mst_nguoi_ban" type="text" readonly=""/);
  const loi = renderToStaticMarkup(h(FormSheet, { meta, call: async () => ({}), mode: 'edit', id: '1', initialValues: { code: 'TS-1' }, initialExt: { error: { code: 'INTERNAL_ERROR', message: 'Hỏng' } } }));
  assert.match(loi, /Hỏng — Cách sửa: đóng rồi mở lại; phần chính vẫn lưu được/);
  assert.match(loi, /bz-f-code/);
});

test('vẽ e2 / e3: nhãn nguồn theo bậc; bốn trạng thái (sheet "Áp cho" chỉ mở khi bấm — kiểm trên trình duyệt)', () => {
  const ve = (initial) => renderToStaticMarkup(h(ExtensionSection, { meta, call: async () => ({}), id: '1', initial }));
  const ok = ve({ 'vdkt.tk_khau_hao': { value: '2141', source: 'branch' }, 'vdkt.so_thang_kh': { value: '36', source: 'tenant' }, 'vdkt.mst_nguoi_ban': { value: '03•••789', source: 'tenant' } });
  assert.match(ok, /data-state="ready"/);
  assert.match(ok, /2141<span class="bz-src" data-src="branch">theo chi nhánh<\/span>/);
  assert.match(ok, /36<span class="bz-src" data-src="tenant">mặc định đơn vị<\/span>/);
  assert.match(ok, /03•••789<span class="bz-src" data-src="tenant">đã che<\/span>/);
  assert.match(ok, />Sửa thông tin thêm…<\/button>/);
  assert.match(ve({ a: { value: null, source: null } }), /data-state="empty".*>Nhập thông tin thêm…<\/button>.*Chưa nhập thông tin vdkt/s);
  assert.match(ve({ error: { code: 'FORBIDDEN' } }), /data-state="forbidden".*Bạn chưa có quyền xem phần vdkt/s);
  const loi = ve({ error: { code: 'INTERNAL_ERROR', requestId: 'req-7f2a' } });
  assert.match(loi, /data-state="error".*>Thử lại<\/button>.*Cách sửa: thử lại.*INTERNAL_ERROR · req-7f2a/s);
  assert.match(renderToStaticMarkup(h(ExtensionSection, { meta, call: async () => ({}), id: '1' })), /data-state="loading"/);
});

const built = url ? await (async () => { const { buildViDuApp } = await import('../../../examples/app.mjs'); return buildViDuApp(); })() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

test('qua HTTP: màn vidu.tai-san-kt gửi form.extension; ghi bậc đơn vị ⇒ đọc lại đúng giá trị + nguồn "tenant"; chủ thấy nguyên trường nhạy cảm; ngoài khoảng ⇒ lõi từ chối', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const fv = async (u, i = {}) => { const r = await built.app.inject({ method: i.method ?? 'GET', url: u, headers: i.headers, payload: i.body }); return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() }; };
  const call = createHttpCall(built.routes, { fetch: fv, headers: () => ({ 'x-api-key': built.key }) });
  const man = (await call('core.meta.screens', { key: 'vidu.tai-san-kt' })).screens[0];
  const ext = X.extInfo(man);
  assert.ok(ext, 'màn gửi form.extension');
  assert.deepEqual(ext.fields.map((f) => f.name), ['vdkt.tk_khau_hao', 'vdkt.so_thang_kh', 'vdkt.mst_nguoi_ban']);
  assert.ok(built.routes[ext.get] && built.routes[ext.set], 'mã action đoán theo quy ước khớp tuyến thật');
  const ts = await call('vidu.tai-san.create', { code: 'TS-0501', name: 'Máy chiếu', loai: 'xe', ngay_mua: '2026-05-01', nguyen_gia: '1000' });
  assert.ok(X.extEmpty((await call(ext.get, { id: ts.id })).values), 'mới tạo ⇒ chưa nhập');
  const diff = X.extChanged({}, { 'vdkt.tk_khau_hao': '2141', 'vdkt.so_thang_kh': '36', 'vdkt.mst_nguoi_ban': '0312345678' }, []);
  await call(ext.set, { id: ts.id, values: diff, scope: { type: 'tenant' } });
  const v = (await call(ext.get, { id: ts.id })).values;
  assert.deepEqual([v['vdkt.tk_khau_hao'].value, v['vdkt.tk_khau_hao'].source, X.sourceLabel(v['vdkt.tk_khau_hao'].source)], ['2141', 'tenant', 'mặc định đơn vị']);
  assert.equal(String(v['vdkt.so_thang_kh'].value), '36');
  assert.equal(v['vdkt.mst_nguoi_ban'].value, '0312345678', 'chủ (có quyền ghi) thấy nguyên');
  await assert.rejects(call(ext.set, { id: ts.id, values: { 'vdkt.so_thang_kh': '900' }, scope: { type: 'tenant' } }), (e) => e.code === 'VALIDATION_ERROR', 'ngoài khoảng 1–600 ⇒ lõi từ chối (lỗi bước 2 của e1)');
});
