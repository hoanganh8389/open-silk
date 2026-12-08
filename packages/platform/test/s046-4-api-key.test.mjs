// [2026-12-08 08:04 PM Johnny Chu - Chu Hoàng Anh] S046-4 phần 2 — action khoá API của lõi trên Postgres thật: tạo (khoá một lần, chỉ lưu băm), danh sách không lộ khoá,
//   phạm vi theo sổ registerApiScopes (app cộng thêm được), khoá không vượt quyền người tạo, thu hồi hai lần ⇒ NOT_FOUND, đơn vị khác không thấy / không thu hồi được,
//   dòng thu hồi giữ lại (revoked_at).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_api_key');
const K = await import('../dist/core/api-key-actions.js');
const { runAction } = await import('../dist/core/actions.js');
const { registerApiScopes, resetRolesForTest } = await import('../dist/core/roles.js');
const { hashApiKey } = await import('../dist/core/security/password.js');
const { db } = await import('../dist/db/client.js');

let t, t2;
before(async () => { if (url) { t = await themDonVi(url, 'akey-1'); t2 = await themDonVi(url, 'akey-2'); } });
after(async () => { resetRolesForTest(); await db.destroy(); });

let n = 0;
const call = (a, input, auth) => runAction(a, input, { auth, requestId: `ak-${++n}`, ...(a.effect === 'write' ? { idempotencyKey: `ak-key-${String(n).padStart(4, '0')}` } : {}) });
const ALL = ['users:write', 'documents:write', 'documents:edit-all', 'documents:read', 'reports:read', 'conformance:read', 'catalog:write', 'catalog:read'];

test('S046-4 khoá API: tạo / danh sách / thu hồi; phạm vi theo sổ; không vượt quyền người tạo; cô lập đơn vị', { skip }, async () => {
  const qt = nguoi(t, 1, ...ALL);

  // mặc định documents:write + reports:read; khoá trả một lần, chỉ lưu băm
  const c = (await call(K.apiKeyCreateAction, { name: 'Máy bán 1' }, qt)).data;
  assert.match(c.id, /^\d+$/);
  assert.ok(c.key.startsWith(c.keyPrefix) && c.key.length > c.keyPrefix.length);
  const row = await db.selectFrom('api_keys').select(['key_hash', 'scopes']).where('id', '=', c.id).executeTakeFirstOrThrow();
  assert.equal(row.key_hash, hashApiKey(c.key));
  assert.deepEqual(row.scopes, ['documents:write', 'reports:read']);

  // danh sách: không có khoá, có tiền tố
  const ds = (await call(K.apiKeyListAction, {}, qt)).data;
  assert.equal(ds.length, 1);
  assert.equal(ds[0].keyPrefix, c.keyPrefix);
  assert.equal(JSON.stringify(ds).includes(c.key), false);

  // phạm vi lạ ⇒ lỗi dữ liệu vào; app khai thêm phạm vi ⇒ dùng được
  assert.equal(await ma(call(K.apiKeyCreateAction, { name: 'x', scopes: ['catalog:write'] }, qt)), 'ZOD'); // runAction trong tiến trình ném ZodError; HTTP trả VALIDATION_ERROR
  registerApiScopes('thu', { 'catalog:write': ['catalog:write', 'catalog:read'] });
  assert.equal(await ma(call(K.apiKeyCreateAction, { name: 'Danh mục', scopes: ['catalog:write'] }, qt)), 'OK');

  // khoá không vượt quyền người tạo (documents:write kéo theo documents:edit-all)
  const thieu = nguoi(t, 2, 'users:write', 'documents:write', 'documents:read');
  assert.equal(await ma(call(K.apiKeyCreateAction, { name: 'vượt', scopes: ['documents:write'] }, thieu)), 'FORBIDDEN');
  // thiếu users:write ⇒ không gọi được
  assert.equal(await ma(call(K.apiKeyListAction, {}, nguoi(t, 3, 'documents:read'))), 'FORBIDDEN');

  // đơn vị khác: không thấy, không thu hồi được
  const qt2 = nguoi(t2, 9, ...ALL);
  assert.deepEqual((await call(K.apiKeyListAction, {}, qt2)).data, []);
  assert.equal(await ma(call(K.apiKeyDeleteAction, { id: c.id }, qt2)), 'NOT_FOUND');

  // thu hồi; lần hai ⇒ NOT_FOUND; dòng giữ, có revoked_at
  assert.deepEqual((await call(K.apiKeyDeleteAction, { id: c.id }, qt)).data, { revoked: true });
  assert.equal(await ma(call(K.apiKeyDeleteAction, { id: c.id }, qt)), 'NOT_FOUND');
  const sau = (await call(K.apiKeyListAction, {}, qt)).data.find((k) => k.id === c.id);
  assert.ok(sau.revokedAt instanceof Date || typeof sau.revokedAt === 'string');
});
