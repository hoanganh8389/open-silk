// [2026-12-11 01:07 PM Johnny Chu - Chu Hoàng Anh] SSO-CORE-1 — issueExternalSession trên Postgres thật + Fastify thật, vai oc_app (RLS có hiệu lực):
//   phiên lõi có dòng user_sessions, quyền SSO lưu ở phiên (0026) và đi theo khi làm mới, đăng xuất thu hồi được, không quyền ⇒ theo vai trò,
//   người dùng khoá / chờ duyệt / sai đơn vị ⇒ AUTH_ACCOUNT_DISABLED, đầu vào sai ⇒ VALIDATION_ERROR, bằng chứng không chứa danh sách quyền.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlMoi, themDonVi, skip } from './_csdl.mjs';

process.env.DB_SET_ROLE = 'oc_app';
process.env.JWT_SECRET ??= 'khoa-thu-phien-dang-nhap-32-ky-tu-tro-len';
const url = await csdlMoi('oc_t_auth_external');
const Fastify = (await import('fastify')).default;
const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
const A = await import('../dist/core/auth-actions.js');
const { authPlugin, requireUser } = await import('../dist/core/auth.js');
const { mountActions } = await import('../dist/core/actions.js');
const { registerErrorHandler } = await import('../dist/core/http.js');
const { registerRequestContext } = await import('../dist/core/request-context.js');
const { hashPassword } = await import('../dist/core/security/password.js');
const P = await import('../dist/core/security/auth-policy.js');
const { db } = await import('../dist/db/client.js');

let app, admin, tA, tB;
const q = (s, v) => admin.query(s, v);
const call = (method, path, { body, token, cookie } = {}) => app.inject({
  method, url: path, remoteAddress: '198.51.100.7', ...(body === undefined ? {} : { payload: body }),
  headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(cookie ? { cookie: `${A.REFRESH_COOKIE}=${cookie}` } : {}) },
});
const rtOf = (res) => /bizcity_rt=([^;]*)/.exec([].concat(res.headers['set-cookie'] ?? []).join('\n'))?.[1];
const payload = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'));
/** Lớp HTTP giả của route app: gom Set-Cookie. */
const fakeHttp = () => { const set = []; return { set, http: { ip: '203.0.113.9', userAgent: 'thu-sso', cookie: () => undefined, setHeader: (n, v) => { if (n === 'set-cookie') set.push(v); } } }; };
const reasonOf = async (p) => { try { await p; return 'OK'; } catch (e) { return e?.details?.reason ?? e?.code ?? String(e); } };

before(async () => {
  if (!url) return;
  tA = await themDonVi(url, 'dv-a');
  tB = await themDonVi(url, 'dv-b');
  admin = new pg.Client({ connectionString: url });
  await admin.connect();
  const add = (id, t, email, role, cols = '', vals = '') => hashPassword('Ngau-nhien-khong-dung-1').then((h) =>
    q(`INSERT INTO users (id, tenant_id, email, full_name, password_hash, role${cols}) VALUES ($1, $2, $3, $4, $5, $6${vals})`, [id, t, email, `Người ${id}`, h, role]));
  await add(1, tA, 'sso@a.vn', 'viewer');
  await add(2, tA, 'khoa@a.vn', 'viewer', ', is_active', ', false');
  await add(3, tA, 'cho@a.vn', 'viewer', ', signup_pending', ', true');
  await add(4, tA, 'chu@a.vn', 'owner');
  await add(5, tB, 'b@b.vn', 'viewer');
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler);
  registerRequestContext(app);
  registerErrorHandler(app);
  await app.register(authPlugin);
  mountActions(app, [...A.AUTH_ACTIONS]);
  app.get('/api/v1/quyen', { preHandler: requireUser() }, async (req) => ({ actor: req.auth.actor, perms: [...req.auth.permissions].sort() }));
  await app.ready();
});
after(async () => { await app?.close(); await admin?.end(); await db.destroy(); });

test('xuất công khai từ auth-actions', () => {
  assert.equal(typeof A.issueExternalSession, 'function');
});

test('vé SSO ⇒ phiên lõi: dòng user_sessions có granted_perms, vé có ssn + perms, quyền đúng danh sách được cấp', { skip }, async () => {
  const { set, http } = fakeHttp();
  const r = await A.issueExternalSession({ tenantId: tA, userId: 1, source: 'wp-sso', perms: ['documents:read', 'documents:read', 'settings:write'], http, requestId: 'r-sso-1' });
  const p = payload(r.accessToken);
  assert.ok(p.ssn, 'có ssn');
  assert.deepEqual(p.perms, ['documents:read', 'settings:write'], 'bỏ trùng, giữ thứ tự');
  assert.equal(r.refreshToken, undefined, 'có http ⇒ cookie');
  assert.ok(/^bizcity_rt=[^;]+; Max-Age=\d+; Path=\/api\/v1\/auth; HttpOnly; Secure; SameSite=Strict$/.test(set[0]), set[0]);
  const row = (await q('SELECT user_id, granted_perms, user_agent FROM user_sessions WHERE id = $1', [p.ssn])).rows[0];
  assert.equal(String(row.user_id), '1');
  assert.deepEqual(row.granted_perms, ['documents:read', 'settings:write']);
  assert.equal(row.user_agent, 'thu-sso');
  const me = await call('GET', '/api/v1/quyen', { token: r.accessToken });
  assert.equal(me.statusCode, 200, me.body);
  assert.ok(me.json().perms.includes('settings:write'), 'quyền SSO, không phải quyền của vai viewer');
  assert.ok(!me.json().perms.includes('users:write'));
  assert.ok((await q('SELECT last_login_at FROM users WHERE id = 1')).rows[0].last_login_at, 'ghi lần đăng nhập');
});

test('làm mới: quyền SSO đi theo cả họ phiên (lõi đọc từ phiên, không từ máy khách)', { skip }, async () => {
  const { set, http } = fakeHttp();
  const r1 = await A.issueExternalSession({ tenantId: tA, userId: 1, source: 'wp-sso', perms: ['settings:write'], http });
  const rt1 = /bizcity_rt=([^;]*)/.exec(set[0])[1];
  const r2 = await call('POST', '/api/v1/auth/refresh', { cookie: rt1 });
  assert.equal(r2.statusCode, 200, r2.body);
  const at2 = r2.json().data.accessToken;
  assert.deepEqual(payload(at2).perms, ['settings:write']);
  const rows = (await q('SELECT granted_perms, revoked_reason FROM user_sessions WHERE family_id = (SELECT family_id FROM user_sessions WHERE id = $1) ORDER BY created_at', [payload(r1.accessToken).ssn])).rows;
  assert.deepEqual(rows.map((x) => [x.granted_perms, x.revoked_reason]), [[['settings:write'], 'rotated'], [['settings:write'], null]]);
  // làm mới lần hai vẫn giữ
  const r3 = await call('POST', '/api/v1/auth/refresh', { cookie: rtOf(r2) });
  assert.deepEqual(payload(r3.json().data.accessToken).perms, ['settings:write']);
});

test('đăng xuất thu hồi phiên vào bằng SSO (lý do của S045-23)', { skip }, async () => {
  const r = await A.issueExternalSession({ tenantId: tA, userId: 1, source: 'wp-sso', perms: ['documents:read'], transport: 'body' });
  assert.match(r.refreshToken, P.RAW_TOKEN, 'không http ⇒ vé làm mới ở thân');
  assert.equal((await call('GET', '/api/v1/quyen', { token: r.accessToken })).statusCode, 200);
  const out = await call('POST', '/api/v1/auth/logout', { token: r.accessToken, body: {} });
  assert.equal(out.statusCode, 200, out.body);
  assert.equal((await call('GET', '/api/v1/quyen', { token: r.accessToken })).statusCode, 401, 'vé truy cập hết dùng ngay');
  assert.equal((await call('POST', '/api/v1/auth/refresh', { body: { refreshToken: r.refreshToken } })).statusCode, 401, 'vé làm mới hết dùng');
});

test('không gửi perms ⇒ phiên thường: granted_perms NULL, vé không có perms, quyền theo vai trò; mảng rỗng ⇒ không quyền nào', { skip }, async () => {
  const r = await A.issueExternalSession({ tenantId: tA, userId: 4, source: 'wp-sso' });
  const p = payload(r.accessToken);
  assert.equal(p.perms, undefined);
  assert.equal((await q('SELECT granted_perms FROM user_sessions WHERE id = $1', [p.ssn])).rows[0].granted_perms, null);
  assert.ok((await call('GET', '/api/v1/quyen', { token: r.accessToken })).json().perms.includes('users:write'), 'owner theo vai');
  const empty = await A.issueExternalSession({ tenantId: tA, userId: 4, source: 'wp-sso', perms: [] });
  assert.deepEqual(payload(empty.accessToken).perms, []);
  assert.deepEqual((await call('GET', '/api/v1/quyen', { token: empty.accessToken })).json().perms, []);
});

test('người dùng khoá / chờ duyệt / không có / sai đơn vị ⇒ AUTH_ACCOUNT_DISABLED, không mở phiên', { skip }, async () => {
  const before = Number((await q('SELECT count(*) FROM user_sessions')).rows[0].count);
  assert.equal(await reasonOf(A.issueExternalSession({ tenantId: tA, userId: 2, source: 'wp-sso' })), 'AUTH_ACCOUNT_DISABLED');
  assert.equal(await reasonOf(A.issueExternalSession({ tenantId: tA, userId: 3, source: 'wp-sso' })), 'AUTH_ACCOUNT_DISABLED');
  assert.equal(await reasonOf(A.issueExternalSession({ tenantId: tA, userId: 99, source: 'wp-sso' })), 'AUTH_ACCOUNT_DISABLED');
  assert.equal(await reasonOf(A.issueExternalSession({ tenantId: tA, userId: 5, source: 'wp-sso' })), 'AUTH_ACCOUNT_DISABLED', 'người của B, đơn vị A');
  assert.equal(Number((await q('SELECT count(*) FROM user_sessions')).rows[0].count), before);
});

test('đầu vào sai ⇒ VALIDATION_ERROR (quyền sai khuôn, quá nhiều, source lạ, id không phải số)', async () => {
  assert.equal(await reasonOf(A.issueExternalSession({ tenantId: 1, userId: 1, source: 'wp-sso', perms: ['ok:read', 'x y'] })), 'VALIDATION_ERROR');
  assert.equal(await reasonOf(A.issueExternalSession({ tenantId: 1, userId: 1, source: 'wp-sso', perms: Array.from({ length: 1001 }, (_, i) => `p${i}:read`) })), 'VALIDATION_ERROR');
  assert.equal(await reasonOf(A.issueExternalSession({ tenantId: 1, userId: 1, source: 'WP SSO' })), 'VALIDATION_ERROR');
  assert.equal(await reasonOf(A.issueExternalSession({ tenantId: '1 OR 1=1', userId: 1, source: 'wp-sso' })), 'VALIDATION_ERROR');
});

test('bằng chứng core.auth.external: nguồn + số quyền, không email / vé / danh sách quyền', { skip }, async () => {
  const r = await A.issueExternalSession({ tenantId: tA, userId: 1, source: 'wp-sso', perms: ['documents:read'], requestId: 'r-sso-ev' });
  const ssn = payload(r.accessToken).ssn;
  const ev = (await q("SELECT actor, after_data, request_id FROM audit_logs WHERE action = 'core.auth.external' AND object_id = $1", [ssn])).rows;
  assert.equal(ev.length, 1);
  assert.equal(ev[0].actor, 'user:1');
  assert.equal(ev[0].request_id, 'r-sso-ev');
  assert.deepEqual(ev[0].after_data, { session: ssn, transport: 'body', source: 'wp-sso', grantedPerms: 1 });
  const all = JSON.stringify((await q("SELECT * FROM audit_logs WHERE action = 'core.auth.external'")).rows);
  assert.ok(!all.includes('sso@a.vn') && !all.includes('documents:read') && !all.includes(r.accessToken), 'không lộ');
});

// [2026-12-25 10:47 PM Johnny Chu - Chu Hoàng Anh] SSO-HAN — hạn phiên do app đặt (maxLifetimeSeconds, 0036): mốc của cả họ phiên, làm mới không vượt, chỉ rút ngắn được.
const secOf = (s) => Math.floor(new Date(s).getTime() / 1000);
const rowOfSsn = async (ssn) => (await q('SELECT family_id, expires_at, family_expires_at FROM user_sessions WHERE id = $1', [ssn])).rows[0];

test('SSO-HAN refreshExpiresAt: mốc của họ chỉ rút ngắn, bỏ trống như cũ', () => {
  const s = 1_000_000;
  assert.equal(P.refreshExpiresAt(s, s), P.refreshExpiresAt(s, s, null));
  assert.equal(P.refreshExpiresAt(s, s, s + 120), s + 120);
  assert.equal(P.refreshExpiresAt(s, s, s + 10 * 365 * 86400), P.refreshExpiresAt(s, s), 'mốc xa hơn chính sách ⇒ không kéo dài');
});

test('SSO-HAN mở phiên có maxLifetimeSeconds: lưu mốc của họ; vé làm mới và vé truy cập không vượt mốc', { skip }, async () => {
  const t0 = Math.floor(Date.now() / 1000);
  const r = await A.issueExternalSession({ tenantId: tA, userId: 1, source: 'wp-sso', perms: ['documents:read'], transport: 'body', maxLifetimeSeconds: 120 });
  const p = payload(r.accessToken);
  const row = await rowOfSsn(p.ssn);
  const end = secOf(row.family_expires_at);
  assert.ok(end >= t0 + 120 && end <= t0 + 125, `mốc ≈ lúc mở + 120 giây (${end - t0})`);
  assert.ok(secOf(r.refreshExpiresAt) <= end, 'vé làm mới không vượt mốc');
  assert.ok(secOf(row.expires_at) <= end);
  assert.ok(p.exp <= end, 'vé truy cập (30 phút) bị cắt theo mốc');
  assert.ok(secOf(r.expiresAt) <= end);
  const ev = (await q("SELECT after_data FROM audit_logs WHERE action = 'core.auth.external' AND object_id = $1", [p.ssn])).rows[0].after_data;
  assert.equal(ev.maxLifetimeSeconds, 120, 'bằng chứng ghi hạn đã đặt');
});

test('SSO-HAN làm mới trước hạn: được, mốc của họ giữ nguyên trên dòng xoay; sau hạn ⇒ 401 AUTH_SESSION_REVOKED', { skip }, async () => {
  const r1 = await A.issueExternalSession({ tenantId: tA, userId: 1, source: 'wp-sso', perms: ['documents:read'], transport: 'body', maxLifetimeSeconds: 600 });
  const row1 = await rowOfSsn(payload(r1.accessToken).ssn);
  const r2 = await call('POST', '/api/v1/auth/refresh', { body: { refreshToken: r1.refreshToken } });
  assert.equal(r2.statusCode, 200, r2.body);
  const d2 = r2.json().data;
  const row2 = await rowOfSsn(payload(d2.accessToken).ssn);
  assert.equal(String(row2.family_id), String(row1.family_id), 'cùng họ');
  assert.equal(secOf(row2.family_expires_at), secOf(row1.family_expires_at), 'mốc đi theo khi xoay, không dời');
  assert.ok(secOf(d2.refreshExpiresAt) <= secOf(row1.family_expires_at), 'làm mới không vượt mốc');
  // Thời gian trôi qua mốc: dời mốc và hạn của dòng đang dùng về quá khứ (như đồng hồ đã chạy qua).
  await q("UPDATE user_sessions SET family_expires_at = now() - interval '1 second', expires_at = now() - interval '1 second' WHERE family_id = $1 AND revoked_at IS NULL", [row1.family_id]);
  const r3 = await call('POST', '/api/v1/auth/refresh', { body: { refreshToken: d2.refreshToken } });
  assert.equal(r3.statusCode, 401, r3.body);
  assert.equal(r3.json().error.details?.reason, 'AUTH_SESSION_REVOKED', r3.body);
});

test('SSO-HAN không kéo dài: maxLifetimeSeconds lớn hơn chính sách ⇒ hạn như phiên thường', { skip }, async () => {
  const t0 = Math.floor(Date.now() / 1000);
  const r = await A.issueExternalSession({ tenantId: tA, userId: 1, source: 'wp-sso', transport: 'body', maxLifetimeSeconds: 10 * 365 * 86400 });
  assert.ok(secOf(r.refreshExpiresAt) <= P.refreshExpiresAt(t0, t0) + 5, 'không vượt AUTH_POLICY');
  const plain = await A.issueExternalSession({ tenantId: tA, userId: 1, source: 'wp-sso', transport: 'body' });
  assert.equal((await rowOfSsn(payload(plain.accessToken).ssn)).family_expires_at, null, 'bỏ trống ⇒ NULL như trước');
});

test('SSO-HAN maxLifetimeSeconds sai ⇒ VALIDATION_ERROR (dưới 60, không nguyên, chuỗi)', async () => {
  for (const v of [59, 0, -5, 90.5, '120']) {
    assert.equal(await reasonOf(A.issueExternalSession({ tenantId: 1, userId: 1, source: 'wp-sso', maxLifetimeSeconds: v })), 'VALIDATION_ERROR', String(v));
  }
});
