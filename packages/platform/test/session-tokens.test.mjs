// [2026-12-02 11:56 PM Johnny Chu - Chu Hoàng Anh] KHUNG-TEST-2 — test bảo mật cho vé phiên đăng nhập (core/security/tokens.ts: signSession / verifySession):
//   P1 của scoreboard có mã ở lõi mà chưa test trực tiếp. Vé đúng ⇒ đủ trường; sửa nội dung / chữ ký, hết hạn, alg none / thuật toán khác, khoá khác,
//   thiếu sub / tid ⇒ null (không ném); chế độ nhiều site: vé của site khác / vé không có site ⇒ null; chế độ một site nhận vé cũ không có sid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT, UnsecuredJWT } from 'jose';

process.env.JWT_SECRET ??= 'khoa-thu-phien-dang-nhap-32-ky-tu-tro-len';
const T = await import('../dist/core/security/tokens.js');
const SITE = await import('../dist/db/site.js');
const { withRequestContext } = await import('../dist/core/request-context.js');
const key = new TextEncoder().encode(process.env.JWT_SECRET);
const ky = (payload, { alg = 'HS256', exp = '1h', secret = key, sub = '7' } = {}) => {
  let j = new SignJWT(payload).setProtectedHeader({ alg }).setIssuedAt().setExpirationTime(exp);
  if (sub !== null) j = j.setSubject(sub);
  return j.sign(secret);
};

test('vé đúng ⇒ đọc lại đủ trường (sub, tid, role, name, perms, sv); vé không có perms / sv ⇒ không perms, sv 0', async () => {
  const v = await T.signSession({ sub: '7', tid: '3', role: 'owner', name: 'Chủ', perms: ['documents:read'], sv: 4 });
  assert.deepEqual(await T.verifySession(v), { sub: '7', tid: '3', role: 'owner', name: 'Chủ', perms: ['documents:read'], sv: 4 });
  const cu = await ky({ tid: '3', role: 'staff', name: 'Cũ' });
  assert.deepEqual(await T.verifySession(cu), { sub: '7', tid: '3', role: 'staff', name: 'Cũ', sv: 0 }, 'vé cũ không có sid / sv vẫn nhận ở chế độ một site');
});

test('giả mạo: sửa nội dung giữ chữ ký, sửa chữ ký, ký bằng khoá khác, alg none, HS512 ⇒ null', async () => {
  const v = await T.signSession({ sub: '7', tid: '3', role: 'staff', name: 'A' });
  const [h, p, s] = v.split('.');
  const p2 = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), role: 'owner', tid: '1' })).toString('base64url');
  assert.equal(await T.verifySession(`${h}.${p2}.${s}`), null, 'leo quyền bằng sửa payload');
  assert.equal(await T.verifySession(`${h}.${p}.${s.slice(0, -2)}${s.endsWith('AA') ? 'BB' : 'AA'}`), null);
  assert.equal(await T.verifySession(await ky({ tid: '3', role: 'owner' }, { secret: new TextEncoder().encode('khoa-khac-cua-ke-gian-32-ky-tu-xx') })), null);
  assert.equal(await T.verifySession(new UnsecuredJWT({ tid: '3', role: 'owner' }).setSubject('7').setExpirationTime('1h').encode()), null, 'alg none');
  assert.equal(await T.verifySession(await ky({ tid: '3', role: 'owner' }, { alg: 'HS512' })), null, 'chỉ nhận HS256');
  assert.equal(await T.verifySession('khong-phai-jwt'), null);
  assert.equal(await T.verifySession(''), null);
});

test('hết hạn ⇒ null; thiếu sub hoặc tid (hoặc tid không phải chuỗi) ⇒ null', async () => {
  assert.equal(await T.verifySession(await ky({ tid: '3', role: 'owner' }, { exp: Math.floor(Date.now() / 1000) - 10 })), null);
  assert.equal(await T.verifySession(await ky({ tid: '3', role: 'owner' }, { sub: null })), null);
  assert.equal(await T.verifySession(await ky({ role: 'owner' })), null);
  assert.equal(await T.verifySession(await ky({ tid: 3, role: 'owner' })), null);
});

test('nhiều site: vé mang site cấp vé; dùng ở site khác ⇒ null; vé không có site ⇒ null ở chế độ multi', async () => {
  SITE.registerSitePool('site-a', { end: async () => {} }); SITE.registerSitePool('site-b', { end: async () => {} });
  const ctx = (site, fn) => withRequestContext({ requestId: 'r', correlationId: 'r', siteId: site }, fn);
  SITE.setSiteModeForTest('multi');
  try {
    const v = await ctx('site-a', () => T.signSession({ sub: '7', tid: '3', role: 'owner', name: 'A' }));
    assert.equal((await ctx('site-a', () => T.verifySession(v)))?.sub, '7');
    assert.equal(await ctx('site-b', () => T.verifySession(v)), null, 'vé site A không dùng được ở site B');
    assert.equal(await ctx('site-a', async () => T.verifySession(await ky({ tid: '3', role: 'owner' }))), null, 'vé không có sid ⇒ từ chối ở multi');
  } finally { SITE.setSiteModeForTest('single'); }
});
