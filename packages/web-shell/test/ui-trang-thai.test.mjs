// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 11:54 PM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 1 — Loading / ErrorBox / Empty chuyển từ open-ketoan về lõi:
//   cùng tên + props (thay import là chạy), lỗi qua MỘT toUiError, ca HTTP thật đọc phong bì lỗi của máy chủ lõi.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_ui_trang_thai');
const ui = await import('../dist/ui-kit.js');
const W = await import('../dist/index.js');
const { createHttpCall } = await import('../dist/action-client.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');

test('toUiError: chuỗi · Error · phong bì lõi · ApiError có details mảng; rỗng ⇒ null', () => {
  for (const x of [null, undefined, '', false, {}]) assert.equal(ui.toUiError(x), null);
  assert.deepEqual(ui.toUiError('Mất mạng'), { message: 'Mất mạng' });
  assert.deepEqual(ui.toUiError(new Error('Hỏng')), { message: 'Hỏng' });
  const loi = Object.assign(new Error('Không có quyền'), { code: 'FORBIDDEN', requestId: 'req-9', details: { reason: 'X', remedy: { hint: 'Nhờ chủ đơn vị cấp quyền.' }, help_code: 'quyen' } });
  assert.deepEqual(ui.toUiError(loi), { message: 'Không có quyền', hint: 'Nhờ chủ đơn vị cấp quyền.', help_code: 'quyen', code: 'FORBIDDEN', requestId: 'req-9' });
  // ApiError của open-ketoan: details là mảng ⇒ nối như errorText()
  assert.equal(ui.toUiError({ message: 'Dữ liệu chưa hợp lệ', details: ['thiếu ngày', { message: 'số tiền âm' }] }).message, 'Dữ liệu chưa hợp lệ: thiếu ngày; số tiền âm');
  assert.equal(ui.toUiError({ code: 'NETWORK_ERROR' }).message, 'NETWORK_ERROR', 'không có câu ⇒ dùng mã, không để trống');
});

test('ErrorBox: không lỗi ⇒ không vẽ; có lỗi ⇒ role=alert + câu + Cách sửa + mã; nút sửa nhanh của app nhận lỗi đã chuẩn hoá', () => {
  assert.equal(html(h(ui.ErrorBox, { error: null })), '');
  const nhan = [];
  const out = html(h(ui.ErrorBox, { error: { message: 'Tài khoản 1121 bắt buộc phải chọn nguồn vốn', code: 'VALIDATION_ERROR', details: { remedy: { hint: 'Sửa cấu hình tài khoản.' } } },
    fix: (e) => { nhan.push(e.message); return h('button', null, 'Sửa cấu hình tài khoản 1121'); } }));
  assert.match(out, /role="alert"/);
  assert.match(out, /<h4>Tài khoản 1121 bắt buộc phải chọn nguồn vốn<\/h4>/);
  assert.match(out, /Sửa cấu hình tài khoản\./);
  assert.match(out, /<code>VALIDATION_ERROR<\/code>/);
  assert.match(out, /<button>Sửa cấu hình tài khoản 1121<\/button>/);
  assert.deepEqual(nhan, ['Tài khoản 1121 bắt buộc phải chọn nguồn vốn']);
  assert.match(html(h(ui.ErrorBox, { error: 'Chuỗi như open-ketoan đang truyền' })), /<h4>Chuỗi như open-ketoan đang truyền<\/h4>/);
});

test('Loading / Empty: cùng props open-ketoan; chữ mặc định theo ngôn ngữ; Empty có hình (chỉ token) + nút làm tiếp', () => {
  assert.match(html(h(ui.Loading, {})), /aria-busy="true".*Đang tải…/);
  assert.match(html(h(ui.Loading, { text: 'Đang tải sổ…' })), /Đang tải sổ…/);
  const trong = html(h(ui.Empty, { text: 'Chưa có chứng từ', actions: h('button', null, '+ Thêm') }));
  assert.match(trong, /class="bz-state bz-state-empty"><svg class="bz-empty-art"/);
  assert.match(trong, /<h4>Chưa có chứng từ<\/h4>/);
  assert.match(trong, /<div class="bz-empty-actions"><button>\+ Thêm<\/button><\/div>/);
  assert.ok(!/fill="#|stroke="#|fill="var|stroke="var/.test(trong), 'màu hình nằm ở CSS token, không gắn trong SVG');
  assert.match(html(h(W.I18nProvider, { locale: 'en' }, h(ui.Empty, {}))), /<h4>No data yet<\/h4>/);
  assert.match(html(h(W.I18nProvider, { locale: 'en' }, h(ui.Loading, {}))), /Loading…/);
  for (const c of ['bz-ea-box', 'bz-ea-bar', 'bz-ea-dot', 'bz-ea-plus', 'bz-empty-actions']) assert.match(ui.UI_KIT_CSS, new RegExp(`\\.${c}\\{|\\.${c}`), `thiếu CSS ${c}`);
});

// ---- qua HTTP thật (cần TEST_DATABASE_URL) ----
const { buildViDuApp } = await import('../../../examples/app.mjs');
const { AUTH_ACTIONS } = url ? await import('../../platform/dist/core/auth-actions.js') : { AUTH_ACTIONS: [] };
const built = url ? await buildViDuApp({ extraActions: [...AUTH_ACTIONS] }) : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};
const loiCua = async (p) => { try { await p; return null; } catch (e) { return e; } };

test('qua HTTP: lỗi thật của máy chủ lõi (chưa đăng nhập) ⇒ ErrorBox hiện câu máy chủ + mã + mã yêu cầu', { skip }, async () => {
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({}) });
  const e = await loiCua(call('core.auth.me', {}));
  assert.ok(e, 'gọi core.auth.me không có vé phải lỗi');
  const u = ui.toUiError(e);
  assert.equal(u.message, e.message);
  assert.equal(u.code, e.code);
  assert.ok(u.requestId, 'phong bì lõi có requestId để tra');
  const out = html(h(ui.ErrorBox, { error: e }));
  assert.match(out, new RegExp(`<h4>${u.message.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</h4>`));
  assert.match(out, new RegExp(u.requestId));
});
