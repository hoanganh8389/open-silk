// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 10:29 PM Johnny Chu - Chu Hoàng Anh] S003-21 u1 · u9 — màn đăng nhập mặc định của lõi: hàm thuần, vẽ màn, và QUA HTTP THẬT
//   (action-client ⇒ Fastify inject ⇒ authPlugin ⇒ core.auth.* ⇒ Postgres): đăng nhập, cùng một câu cho sai mật khẩu / email không có,
//   đăng xuất thu hồi phiên ở máy chủ (vé cũ gửi lại ⇒ 401), mật khẩu tạm ⇒ màn đổi mật khẩu rồi mới vào.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_dang_nhap');
const W = await import('../dist/index.js');
const { createHttpCall } = await import('../dist/action-client.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');

test('thuần: mã đơn vị theo tên miền thắng ô nhập; rỗng thì không gửi; email bỏ khoảng trắng, mật khẩu giữ nguyên', () => {
  assert.deepEqual(W.signInInput({ tenantCode: 'khac', email: ' lan@x.vn ', password: ' a b ' }, 'hoamai'), { tenantCode: 'hoamai', email: 'lan@x.vn', password: ' a b ' });
  assert.deepEqual(W.signInInput({ tenantCode: '  ', email: 'a@b.c', password: 'p' }), { email: 'a@b.c', password: 'p' });
  assert.deepEqual(W.forgotInput({ tenantCode: 'vi-du', email: 'a@b.c ' }), { tenantCode: 'vi-du', email: 'a@b.c' });
});

test('thuần: lỗi theo LÝ DO (không theo mã HTTP); lý do lạ ⇒ câu máy chủ; tạm khoá có giờ thử lại', () => {
  const sai = W.authProblem({ code: 'UNAUTHORIZED', message: 'x', details: { reason: 'AUTH_INVALID_CREDENTIALS' }, requestId: 'req-1' });
  assert.equal(sai.message, 'Email hoặc mật khẩu không đúng.');
  assert.ok(sai.hint);
  assert.equal(sai.requestId, 'req-1');
  assert.equal(W.authProblem({ code: 'VALIDATION_ERROR', message: 'Mật khẩu mới chưa đạt: cần ít nhất 12 ký tự', details: { reason: 'AUTH_PASSWORD_WEAK' } }).message, 'Mật khẩu mới chưa đạt: cần ít nhất 12 ký tự');
  const khoa = W.authProblem({ code: 'RATE_LIMITED', details: { reason: 'AUTH_TEMPORARILY_LOCKED', retryAfter: 840 } });
  assert.ok(W.isLockout(khoa));
  assert.equal(khoa.retryAfter, 840);
  const now = new Date(2026, 11, 7, 20, 53, 0).getTime();
  assert.equal(W.retryText(840, undefined, now), 'Thử lại sau 14 phút (lúc 21:07).');
  assert.deepEqual(W.newPasswordProblems('ngan', 'khac'), ['Mật khẩu mới cần ít nhất 10 ký tự.', 'Hai lần nhập mật khẩu mới chưa khớp.']);
  assert.deepEqual(W.newPasswordProblems('Bau-troi-xanh-2026', 'Bau-troi-xanh-2026'), []);
  assert.equal(W.nextAfterSignIn({ mustChangePassword: true }), 'change-password');
  assert.equal(W.nextAfterSignIn({ mustChangePassword: false }), 'app');
});

test('vẽ: u1 ① — biết đơn vị theo tên miền thì ẩn ô Mã đơn vị; có form, ô mật khẩu đúng autocomplete, nút chính, link quên mật khẩu', () => {
  const call = async () => ({});
  const co = html(h(W.SignInScreen, { call, onSignedIn() {}, appName: 'Hoa Mai' }));
  assert.match(co, /<h1>Đăng nhập Hoa Mai<\/h1>/);
  assert.match(co, /name="tenantCode"/);
  assert.match(co, /autoComplete="current-password"|autocomplete="current-password"/);
  assert.match(co, /Quên mật khẩu\?/);
  assert.match(co, /class="bz-btn bz-btn-primary bz-signin-wide"/);
  const an = html(h(W.SignInScreen, { call, onSignedIn() {}, tenantCode: 'hoamai' }));
  assert.ok(!/name="tenantCode"/.test(an), 'Q-U-2: tên miền đã gắn đơn vị ⇒ ẩn ô');
  const khoa = html(h(W.SignInScreen, { call, onSignedIn() {}, initialProblem: { reason: 'AUTH_TEMPORARILY_LOCKED', message: 'Tạm khoá đăng nhập do nhập sai nhiều lần.', retryAfter: 840 }, now: new Date(2026, 11, 7, 20, 53).getTime() }));
  assert.match(khoa, /Tạm khoá đăng nhập/);
  assert.match(khoa, /lúc 21:07/);
  const en = html(h(W.I18nProvider, { locale: 'en' }, h(W.SignInScreen, { call, onSignedIn() {} })));
  assert.match(en, /<h1>Sign in<\/h1>/);
  assert.match(en, /Forgot password\?/);
});

test('kiểu: AUTH_CSS chỉ dùng token (không mã màu cứng) và có bản điện thoại', () => {
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/.test(W.AUTH_CSS));
  assert.match(W.AUTH_CSS, /@media \(max-width:640px\)/);
  assert.match(html(h(W.AuthStyles)), /^<style data-bz="signin">/);
});

// ---- qua HTTP thật (cần TEST_DATABASE_URL) ----
const { buildViDuApp } = await import('../../../examples/app.mjs');
const { AUTH_ACTIONS } = url ? await import('../../platform/dist/core/auth-actions.js') : { AUTH_ACTIONS: [] };
const { hashPassword } = await import('../../platform/dist/core/security/password.js');
const built = url ? await buildViDuApp({ extraActions: [...AUTH_ACTIONS] }) : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};
const callWith = (headers = {}) => createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => headers });
const bearer = (token) => callWith({ authorization: `Bearer ${token}` });
const MAT_KHAU = 'Bau-troi-xanh-2026';
async function nguoiDung(email, { tam = false } = {}) {
  await built.db.insertInto('users').values({ tenant_id: Number(built.tenantId), email, full_name: 'Người thử đăng nhập', password_hash: await hashPassword(MAT_KHAU),
    role: 'owner', is_active: true, password_set_at: new Date(), must_change_password: tam }).execute();
}
const loiCua = async (p) => { try { await p; return null; } catch (e) { return e; } };

test('qua HTTP: đăng nhập bằng đúng đầu vào của SignInScreen; sai mật khẩu và email không có ⇒ CÙNG một câu', { skip }, async () => {
  await nguoiDung('lan@vi-du.invalid');
  const call = callWith();
  const r = await call('core.auth.login', W.signInInput({ email: 'lan@vi-du.invalid', password: MAT_KHAU }, 'vi-du'));
  assert.ok(r.accessToken);
  assert.equal(r.mustChangePassword, false);
  assert.equal(W.nextAfterSignIn(r), 'app');
  assert.equal((await bearer(r.accessToken)('core.auth.me', {})).user.email, 'lan@vi-du.invalid');

  const sai = W.authProblem(await loiCua(call('core.auth.login', W.signInInput({ email: 'lan@vi-du.invalid', password: 'sai-mat-khau-1' }, 'vi-du'))));
  const khong = W.authProblem(await loiCua(call('core.auth.login', W.signInInput({ email: 'khong-co@vi-du.invalid', password: 'sai-mat-khau-1' }, 'vi-du'))));
  assert.equal(sai.reason, 'AUTH_INVALID_CREDENTIALS');
  assert.equal(khong.reason, sai.reason);
  assert.equal(khong.message, sai.message, 'không lộ email nào có tài khoản');
});

test('qua HTTP: nút Đăng xuất thu hồi phiên ở MÁY CHỦ — vé cũ gửi lại bị từ chối (401)', { skip }, async () => {
  await nguoiDung('minh@vi-du.invalid');
  const r = await callWith()('core.auth.login', W.signInInput({ email: 'minh@vi-du.invalid', password: MAT_KHAU }, 'vi-du'));
  const call = bearer(r.accessToken);
  await call('core.auth.me', {});
  // cùng lời gọi SignOutButton dùng
  assert.deepEqual(Object.keys(await call('core.auth.logout', {})), ['revoked']);
  const e = await loiCua(call('core.auth.me', {}));
  assert.ok(e, 'vé cũ sau khi đăng xuất phải bị từ chối');
  assert.equal(e.status, 401);
});

test('qua HTTP: mật khẩu tạm ⇒ ChangePasswordScreen (u9 ④); lõi chặn việc khác tới khi đổi; đổi xong vào được', { skip }, async () => {
  await nguoiDung('tuan@vi-du.invalid', { tam: true });
  const r = await callWith()('core.auth.login', W.signInInput({ email: 'tuan@vi-du.invalid', password: MAT_KHAU }, 'vi-du'));
  assert.equal(W.nextAfterSignIn(r), 'change-password');
  const out = html(h(W.ChangePasswordScreen, { call: bearer(r.accessToken), onChanged() {}, user: r.user, onSignedOut() {} }));
  assert.match(out, /Đổi mật khẩu tạm/);
  assert.match(out, /tuan@vi-du\.invalid/);
  assert.match(out, /autoComplete="new-password"|autocomplete="new-password"/);
  assert.match(out, /Đăng xuất/);
  const chan = await loiCua(bearer(r.accessToken)('vidu.tai-san.list', {}));
  assert.equal(chan?.details?.reason, 'AUTH_PASSWORD_CHANGE_REQUIRED');
  const moi = await bearer(r.accessToken)('core.auth.change-password', { currentPassword: MAT_KHAU, newPassword: 'Song-nuoc-xanh-2027' });
  assert.equal(moi.mustChangePassword, false);
  assert.equal(W.nextAfterSignIn(moi), 'app');
  await bearer(moi.accessToken)('vidu.tai-san.list', {});
});
