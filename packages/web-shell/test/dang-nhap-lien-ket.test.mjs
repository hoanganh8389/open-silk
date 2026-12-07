// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 11:09 PM Johnny Chu - Chu Hoàng Anh] S003-21 u9 ①②③ · u1 ③ — liên kết trong thư (nhận lời mời, đặt lại mật khẩu), liên kết hỏng, đếm ngược tạm khoá,
//   nhớ mã đơn vị, nút đăng nhập khác (lấy từ LoginPage của open-ketoan — PHASE-046 S046-9). Phần HTTP đi thật: action-client ⇒ Fastify inject ⇒ core.auth.* ⇒ Postgres.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_dang_nhap_lk');
const W = await import('../dist/index.js');
const { createHttpCall } = await import('../dist/action-client.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const call0 = async () => ({});
const noop = () => {};

test('thuần: liên kết trong thư — #/dang-nhap/moi và #/dang-nhap/dat-lai; thiếu mã hoặc đường khác ⇒ null', () => {
  assert.deepEqual(W.parseAuthLink('#/dang-nhap/moi?token=abc_DEF-1'), { kind: 'invite', token: 'abc_DEF-1' });
  assert.deepEqual(W.parseAuthLink('/dang-nhap/dat-lai?token=xyz'), { kind: 'reset', token: 'xyz' });
  assert.equal(W.parseAuthLink('#/dang-nhap/moi?token='), null);
  assert.equal(W.parseAuthLink('#/dang-nhap/xac-nhan?token=abc'), null);
  assert.equal(W.parseAuthLink('#/nguoi-dung'), null);
  assert.equal(W.parseAuthLink(`#/dang-nhap/moi?token=${'a'.repeat(201)}`), null);
  assert.ok(W.isTokenInvalid({ reason: 'AUTH_TOKEN_INVALID', message: '' }));
  assert.ok(!W.isTokenInvalid({ reason: 'AUTH_PASSWORD_WEAK', message: '' }));
});

test('thuần: đếm ngược tạm khoá, mm:ss, thước độ mạnh, nhớ mã đơn vị (localStorage bị chặn ⇒ không lỗi)', () => {
  assert.equal(W.lockLeft(840, 1000, 1000), 840);
  assert.equal(W.lockLeft(840, 1000, 1000 + 839_500), 1);
  assert.equal(W.lockLeft(840, 1000, 1000 + 900_000), 0);
  assert.equal(W.mmss(840), '14:00');
  assert.equal(W.mmss(65), '1:05');
  assert.equal(W.passwordMeter('ngan'), 0);
  assert.equal(W.passwordMeter('aaaaaaaaaa'), 1);
  assert.equal(W.passwordMeter('Bau-troi-xanh-2026'), 4);
  const kho = new Map();
  const store = { getItem: (k) => kho.get(k) ?? null, setItem: (k, v) => kho.set(k, v) };
  W.rememberTenant('  hoamai ', store);
  assert.equal(W.rememberedTenant(store), 'hoamai');
  W.rememberTenant('   ', store);
  assert.equal(W.rememberedTenant(store), 'hoamai', 'mã rỗng không ghi đè');
  const chan = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(W.rememberedTenant(chan), '');
  assert.doesNotThrow(() => W.rememberTenant('x', chan));
});

test('vẽ: u1 ③ — nút Đăng nhập khoá kèm đếm ngược, email chỉ đọc, link đặt lại qua email', () => {
  const out = html(h(W.SignInScreen, { call: call0, onSignedIn: noop, initialProblem: { reason: 'AUTH_TEMPORARILY_LOCKED', message: 'Tạm khoá đăng nhập do nhập sai nhiều lần.', retryAfter: 840 }, now: new Date(2026, 11, 7, 20, 53).getTime() }));
  assert.match(out, /<button[^>]*disabled[^>]*>.*Đăng nhập \(sau 14:00\)/s);
  assert.match(out, /lúc 21:07/);
  assert.match(out, /Quên mật khẩu\? Đặt lại qua email/);
});

test('vẽ: từ LoginPage của open-ketoan — nhớ mã đơn vị lần trước, nút đăng nhập khác sau "hoặc", chân trang', () => {
  const kho = new Map([[W.TENANT_MEMORY_KEY, 'hoamai']]);
  globalThis.localStorage = { getItem: (k) => kho.get(k) ?? null, setItem: (k, v) => kho.set(k, v) };
  try {
    const out = html(h(W.SignInScreen, { call: call0, onSignedIn: noop, altSignIn: h('button', { type: 'button' }, 'Đăng nhập bằng tài khoản trang quản trị'), footer: h('small', null, 'lõi 0.8') }));
    assert.match(out, /name="tenantCode"[^>]*value="hoamai"|value="hoamai"[^>]*name="tenantCode"/);
    assert.match(out, /— hoặc —.*Đăng nhập bằng tài khoản trang quản trị/s);
    assert.match(out, /lõi 0\.8/);
    const tat = html(h(W.SignInScreen, { call: call0, onSignedIn: noop, rememberTenantCode: false }));
    assert.ok(!/value="hoamai"/.test(tat), 'tắt nhớ ⇒ ô trống');
  } finally { delete globalThis.localStorage; }
});

test('vẽ: u9 ③ liên kết hỏng · ① nhận lời mời · ② đặt lại — chữ, ô, thước; bản tiếng Anh', () => {
  const lk = html(h(W.AuthLinkInvalid, { onBackToLogin: noop, onRequestReset: noop, problem: { reason: 'AUTH_TOKEN_INVALID', message: '', requestId: 'req-90ab' } }));
  assert.match(lk, /Liên kết đã hết hạn hoặc đã dùng/);
  assert.match(lk, /AUTH_TOKEN_INVALID · req-90ab/);
  assert.match(lk, /Gửi yêu cầu đặt lại mới/);
  const moi = html(h(W.AcceptInviteScreen, { call: call0, token: 't', onSignedIn: noop, onBackToLogin: noop, initialInvite: { tenantName: 'Hoa Mai', email: 'tuan@hoamai.vn', invitedBy: 'Lan Nguyễn', role: 'Nhân viên chăm sóc' } }));
  assert.match(moi, /Đặt mật khẩu để vào Hoa Mai/);
  assert.match(moi, /<dd>Lan Nguyễn<\/dd>/);
  assert.match(moi, /name="fullName"/);
  assert.match(moi, /role="meter"/);
  assert.match(moi, /Đặt mật khẩu và vào/);
  const dl = html(h(W.ResetPasswordScreen, { call: call0, token: 't', onBackToLogin: noop }));
  assert.match(dl, /mọi máy đang đăng nhập bị đăng xuất/);
  assert.match(dl, /autoComplete="new-password"|autocomplete="new-password"/);
  const en = html(h(W.I18nProvider, { locale: 'en' }, h(W.AuthLinkInvalid, { onBackToLogin: noop })));
  assert.match(en, /This link has expired or was already used/);
});

// ---- qua HTTP thật (cần TEST_DATABASE_URL) ----
const { buildViDuApp } = await import('../../../examples/app.mjs');
const { AUTH_ACTIONS } = url ? await import('../../platform/dist/core/auth-actions.js') : { AUTH_ACTIONS: [] };
const { issueToken } = url ? await import('../../platform/dist/core/auth-token-actions.js') : {};
const { hashPassword } = await import('../../platform/dist/core/security/password.js');
const built = url ? await buildViDuApp({ extraActions: [...AUTH_ACTIONS] }) : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};
const callWith = (headers = {}) => createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => headers });
const loiCua = async (p) => { try { await p; return null; } catch (e) { return e; } };
const MAT_KHAU = 'Bau-troi-xanh-2026';
async function nguoiDung(email, { daCoMatKhau = true } = {}) {
  const row = await built.db.insertInto('users').values({ tenant_id: Number(built.tenantId), email, full_name: 'Người thử liên kết', password_hash: await hashPassword(MAT_KHAU),
    role: 'owner', is_active: true, password_set_at: daCoMatKhau ? new Date() : null, invited_at: daCoMatKhau ? null : new Date(), must_change_password: false }).returning('id').executeTakeFirstOrThrow();
  return String(row.id);
}
const maMot = async (userId, kind) => (await issueToken(built.db, String(built.tenantId), userId, kind, 'test', 600)).raw;

test('qua HTTP: u9 ① — đọc lời mời, đặt mật khẩu bằng đúng đầu vào của màn ⇒ vào luôn; dùng lại liên kết ⇒ khung ③', { skip }, async () => {
  const id = await nguoiDung('tuan@vi-du.invalid', { daCoMatKhau: false });
  const lk = W.parseAuthLink(`#/dang-nhap/moi?token=${await maMot(id, 'invite')}`);
  assert.equal(lk.kind, 'invite');
  const call = callWith();
  const info = await call('core.auth.invite.inspect', { token: lk.token });
  assert.equal(info.email, 'tuan@vi-du.invalid');
  assert.ok(info.tenantName && info.invitedBy && info.role);
  const r = await call('core.auth.invite.accept', { token: lk.token, newPassword: 'Song-nuoc-xanh-2027', fullName: 'Tuấn Lê' });
  assert.ok(r.accessToken);
  assert.equal(r.user.email, 'tuan@vi-du.invalid');
  assert.equal(W.nextAfterSignIn(r), 'app');
  const lai = W.authProblem(await loiCua(call('core.auth.invite.inspect', { token: lk.token })));
  assert.ok(W.isTokenInvalid(lai), 'liên kết đã dùng ⇒ AUTH_TOKEN_INVALID');
  // lỗi THẬT của máy chủ đưa vào màn ⇒ màn chuyển sang khung u9 ③, không hiện ô mật khẩu
  const man = html(h(W.AcceptInviteScreen, { call, token: lk.token, onSignedIn: noop, onBackToLogin: noop, initialProblem: lai }));
  // kiểm thứ CHỈ khung u9 ③ có (câu "cách sửa"); câu lỗi của máy chủ cũng chứa "liên kết đã hết hạn" nên không dùng làm bằng chứng
  assert.match(man, /nhờ người mời "Gửi lại lời mời"|nhờ người mời &quot;Gửi lại lời mời&quot;/);
  assert.ok(!/name="newPassword"/.test(man));
  assert.ok(!/Đang đọc lời mời/.test(man));
});

test('qua HTTP: u9 ② — mật khẩu yếu không tiêu mã (sửa rồi gửi lại được); đổi xong đăng nhập bằng mật khẩu mới, mật khẩu cũ hết dùng, liên kết hết dùng', { skip }, async () => {
  const id = await nguoiDung('hoa@vi-du.invalid');
  const token = W.parseAuthLink(`#/dang-nhap/dat-lai?token=${await maMot(id, 'password_reset')}`).token;
  const call = callWith();
  const yeu = W.authProblem(await loiCua(call('core.auth.password.reset', { token, newPassword: 'ngan' })));
  assert.equal(yeu.reason, 'AUTH_PASSWORD_WEAK');
  assert.ok(!W.isTokenInvalid(yeu));
  assert.deepEqual(await call('core.auth.password.reset', { token, newPassword: 'Song-nuoc-xanh-2027' }), { ok: true });
  const vao = await call('core.auth.login', W.signInInput({ email: 'hoa@vi-du.invalid', password: 'Song-nuoc-xanh-2027' }, 'vi-du'));
  assert.ok(vao.accessToken);
  const cu = W.authProblem(await loiCua(call('core.auth.login', W.signInInput({ email: 'hoa@vi-du.invalid', password: MAT_KHAU }, 'vi-du'))));
  assert.equal(cu.reason, 'AUTH_INVALID_CREDENTIALS');
  const lai = W.authProblem(await loiCua(call('core.auth.password.reset', { token, newPassword: 'Mot-cau-khac-2028' })));
  assert.ok(W.isTokenInvalid(lai));
  const hong = html(h(W.ResetPasswordScreen, { call, token, onBackToLogin: noop, initialProblem: lai }));
  assert.match(hong, /nhờ người mời "Gửi lại lời mời"|nhờ người mời &quot;Gửi lại lời mời&quot;/);
  assert.ok(!/name="newPassword"/.test(hong), 'liên kết hỏng ⇒ không còn ô mật khẩu');
  // mật khẩu yếu thì ở lại màn, báo trong màn
  const yeuMan = html(h(W.ResetPasswordScreen, { call, token, onBackToLogin: noop, initialProblem: yeu }));
  assert.match(yeuMan, /name="newPassword"/);
  assert.match(yeuMan, /AUTH_PASSWORD_WEAK/);
});
