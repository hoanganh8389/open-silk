// [2026-12-05 02:03 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — B10 lát 1 (PHASE-003 · 50): AUTH_ACTIONS trên Postgres thật + Fastify thật (inject, đường HTTP của
//   mountActions — L-138), vai ứng dụng oc_app (RLS có hiệu lực). Đăng nhập đúng / sai / email không có (cùng câu, cùng đường scrypt), tạm khoá + gấp đôi + hết khoá,
//   bộ hãm IP, khoá tài khoản, phải đổi mật khẩu, làm mới xoay + dùng lại ⇒ thu hồi cả họ, đăng xuất máy này / mọi máy, đổi mật khẩu thu hồi máy khác,
//   vé cũ không ssn còn dùng được, bí mật không vào action_requests / audit_logs, dọn định kỳ.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { csdlMoi, themDonVi, skip } from './_csdl.mjs';

process.env.DB_SET_ROLE = 'oc_app';
process.env.JWT_SECRET ??= 'khoa-thu-phien-dang-nhap-32-ky-tu-tro-len';
const url = await csdlMoi('oc_t_auth_actions');
const Fastify = (await import('fastify')).default;
const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
const A = await import('../dist/core/auth-actions.js');
const { authPlugin, requireUser } = await import('../dist/core/auth.js');
const { mountActions, runAction, requestHash } = await import('../dist/core/actions.js');
const { registerErrorHandler } = await import('../dist/core/http.js');
const { registerRequestContext, withRequestContext } = await import('../dist/core/request-context.js');
const { hashPassword } = await import('../dist/core/security/password.js');
const { signSession } = await import('../dist/core/security/tokens.js');
const P = await import('../dist/core/security/auth-policy.js');
const { db } = await import('../dist/db/client.js');

const PW = { an: 'Mat-khau-dung-1', binh: 'Mat-khau-dung-2', chi: 'Mat-khau-tam-123', dung: 'Mat-khau-dung-4', em: 'Mat-khau-dung-5', anB: 'Mat-khau-cua-B-9', moi: 'Ngua-xanh-moi-77', moiChi: 'Chi-doi-roi-2026' };
const SECRETS = new Set(Object.values(PW));
let app, admin, tA, tB;
const q = (s, v) => admin.query(s, v);
let ipSeq = 10;
const nextIp = () => `198.51.100.${(ipSeq += 1)}`;
const call = (method, path, { body, token, cookie, ip = '198.51.100.1' } = {}) => app.inject({
  method, url: path, remoteAddress: ip, ...(body === undefined ? {} : { payload: body }),
  headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(cookie ? { cookie: `${A.REFRESH_COOKIE}=${cookie}` } : {}) },
});
const login = (email, password, extra = {}) => call('POST', '/api/v1/auth/login', { body: { tenantCode: 'dv-a', email, password, ...extra.body }, ip: extra.ip ?? nextIp() });
const rtOf = (res) => /bizcity_rt=([^;]*)/.exec([].concat(res.headers['set-cookie'] ?? []).join('\n'))?.[1];
const errOf = (res) => { const b = res.json(); return { status: res.statusCode, code: b.error?.code, reason: b.error?.details?.reason, message: b.error?.message }; };
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const payload = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'));

before(async () => {
  if (!url) return;
  tA = await themDonVi(url, 'dv-a');
  tB = await themDonVi(url, 'dv-b');
  admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await q("UPDATE tenants SET name = 'Cửa hàng A' WHERE id = $1", [tA]);
  const add = async (id, t, email, pw, extra = '') => q(`INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, password_set_at${extra ? ', ' + extra.split('=')[0] : ''}) VALUES ($1, $2, $3, $4, $5, 'owner', now()${extra ? ', ' + extra.split('=')[1] : ''})`, [id, t, email, `Người ${id}`, await hashPassword(pw)]);
  await add(1, tA, 'an@a.vn', PW.an);
  await add(2, tA, 'binh@a.vn', PW.binh, 'is_active=false');
  await add(3, tA, 'chi@a.vn', PW.chi, 'must_change_password=true');
  await add(4, tA, 'dung@a.vn', PW.dung);
  await add(5, tA, 'em@a.vn', PW.em);
  await add(6, tB, 'an@a.vn', PW.anB);
  await q('INSERT INTO users (id, tenant_id, email, full_name, password_hash, role) VALUES (7, $1, $2, $3, $4, $5)', [tA, 'moi@a.vn', 'Được mời', await hashPassword('Chua-dat-mat-khau-1'), 'viewer']); // password_set_at NULL = lời mời chưa nhận
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler);
  registerRequestContext(app);
  registerErrorHandler(app);
  await app.register(authPlugin);
  mountActions(app, [...A.AUTH_ACTIONS]);
  app.get('/api/v1/thu', { preHandler: requireUser() }, async (req) => ({ actor: req.auth.actor }));
  await app.ready();
});
after(async () => { await app?.close(); await admin?.end(); await db.destroy(); });

// [2026-12-05 03:14 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 — AUTH_ACTIONS thêm 6 id mã một lần (lát 2; kiểm đủ ở auth-token-actions.test.mjs)
test('bộ action: 5 id phiên + 6 id mã một lần, không mở cho trợ lý, gắn HTTP được (input.omit — L-138)', () => {
  assert.deepEqual(A.AUTH_ACTIONS.map((d) => d.id).slice(0, 5), ['core.auth.login', 'core.auth.refresh', 'core.auth.logout', 'core.auth.me', 'core.auth.change-password']);
  // [2026-12-05 06:10 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B — thêm core.auth.step-up (12 action)
  assert.equal(A.AUTH_ACTIONS.length, 12);
  for (const d of A.AUTH_ACTIONS) {
    assert.equal(d.expose.mcp, false, d.id); assert.equal(d.expose.ai, 'deny', d.id);
    assert.doesNotThrow(() => d.input.omit({}), d.id);
  }
});

test('đăng nhập đúng: LoginResult, vé 30 phút có ssn, vé làm mới ở cookie HttpOnly (không ở thân), phiên chỉ lưu băm', { skip }, async () => {
  const r = await login('An@A.vn ', PW.an);
  assert.equal(r.statusCode, 200, r.body);
  const d = r.json().data;
  assert.ok(A.LoginResultSchema.safeParse(d).success);
  assert.equal(d.refreshToken, undefined);
  assert.deepEqual(d.user, { id: '1', email: 'an@a.vn', fullName: 'Người 1', role: 'owner' });
  assert.equal(d.mustChangePassword, false);
  const p = payload(d.accessToken);
  assert.equal(p.exp - p.iat, 1800);
  assert.match(p.ssn, /^[0-9a-f-]{36}$/);
  const cookie = [].concat(r.headers['set-cookie']).join(';');
  for (const f of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/api/v1/auth']) assert.ok(cookie.includes(f), f);
  const rt = rtOf(r);
  assert.match(rt, P.RAW_TOKEN);
  const s = (await q('SELECT refresh_hash, user_agent, ip_prefix, family_id FROM user_sessions WHERE id = $1', [p.ssn])).rows[0];
  assert.equal(s.refresh_hash, sha(rt));
  assert.match(s.ip_prefix, /^198\.51\.100\.\*$/);
  const me = await call('GET', '/api/v1/auth/me', { token: d.accessToken });
  assert.equal(me.statusCode, 200, me.body);
  assert.equal(me.json().data.tenant.name, 'Cửa hàng A');
  assert.ok(me.json().data.sessions >= 1);
  assert.ok(me.json().data.permissions.includes('users:write'));
  assert.equal((await call('GET', '/api/v1/thu', { token: d.accessToken })).statusCode, 200);
});

test('đơn vị (Q-U-2): bản cài 2 đơn vị mà không gửi mã ⇒ cùng câu sai; mã đơn vị B ⇒ đúng người của B (cùng email)', { skip }, async () => {
  const noCode = await call('POST', '/api/v1/auth/login', { body: { email: 'an@a.vn', password: PW.an }, ip: nextIp() });
  assert.deepEqual(errOf(noCode), { status: 401, code: 'UNAUTHORIZED', reason: 'AUTH_INVALID_CREDENTIALS', message: 'Email hoặc mật khẩu không đúng' });
  const b = await call('POST', '/api/v1/auth/login', { body: { tenantCode: 'dv-b', email: 'an@a.vn', password: PW.anB }, ip: nextIp() });
  assert.equal(b.statusCode, 200, b.body);
  assert.equal(b.json().data.user.id, '6');
  assert.equal(payload(b.json().data.accessToken).tid, tB);
  const wrongTenantPw = await call('POST', '/api/v1/auth/login', { body: { tenantCode: 'dv-b', email: 'an@a.vn', password: PW.an }, ip: nextIp() });
  assert.equal(errOf(wrongTenantPw).reason, 'AUTH_INVALID_CREDENTIALS');
});

/** Trung vị của số cặp chẵn: trung bình hai giá trị giữa. */
const middle = (xs) => { const s = [...xs].sort((x, y) => x - y); const m = s.length / 2; return (s[m - 1] + s[m]) / 2; };
test('L-222: so thời gian đăng nhập bỏ qua MỘT cặp lệch do máy, vẫn bắt chênh đều', () => {
  assert.ok(middle([1, 0.05, 1.1, 0.9]) > 0.4);
  assert.ok(middle([1, 30, 1.1, 0.9]) < 2.5);
  assert.ok(middle([0.25, 0.2, 0.3, 0.25]) < 0.4, 'bỏ scrypt ở email lạ (≈ 0,25) vẫn phải đỏ');
});

test('không lộ tài khoản: sai mật khẩu, email không có, chưa đặt mật khẩu ⇒ cùng mã + câu + hình; email lạ vẫn chạy scrypt', { skip }, async () => {
  const shape = (r) => { const b = r.json(); delete b.error.requestId; return { status: r.statusCode, body: b }; };
  const wrong = shape(await login('an@a.vn', 'sai-mat-khau-1'));
  const none = shape(await login('khong-co-ai@a.vn', 'sai-mat-khau-1'));
  const invited = shape(await login('moi@a.vn', 'Chua-dat-mat-khau-1'));
  assert.deepEqual(none, wrong);
  assert.deepEqual(invited, wrong);
  assert.equal(wrong.status, 401);
  // thời gian: cùng đường scrypt (4 cặp xen kẽ, tỷ lệ trong khoảng 0,4 … 2,5; bỏ scrypt ở email lạ đo được ≈ 0,25 — đột biến M3a). 4 lần sai mỗi email < ngưỡng 5.
  const t = async (email) => { const s = process.hrtime.bigint(); await login(email, 'sai-mat-khau-2'); return Number(process.hrtime.bigint() - s); };
  // [2026-12-20 09:31 AM Johnny Chu - Chu Hoàng Anh] L-222 — trung vị tỷ lệ của 4 cặp thay tổng: một lần gọi bị máy bận làm chậm không được quyết định kết quả; khoảng 0,4 … 2,5 giữ nguyên
  const ratios = [];
  for (let i = 0; i < 4; i += 1) { const known = await t('em@a.vn'); ratios.push(await t('khong-co-2@a.vn') / known); }
  const ratio = middle(ratios);
  assert.ok(ratio > 0.4 && ratio < 2.5, `tỷ lệ thời gian ${ratio} (từng cặp: ${ratios.map((r) => r.toFixed(2)).join(' · ')})`);
  await q('UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id IN (1, 5)');
});

test('tạm khoá: lần sai thứ 5 ⇒ 429 + Retry-After 900; đúng mật khẩu lúc khoá vẫn khoá, không đếm thêm; lần 10 ⇒ 1 800; hết khoá + đúng ⇒ về 0', { skip }, async () => {
  for (let i = 1; i <= 4; i += 1) assert.equal(errOf(await login('dung@a.vn', `sai-${i}-xxxxxx`)).reason, 'AUTH_INVALID_CREDENTIALS', `lần ${i}`);
  const fifth = await login('dung@a.vn', 'sai-5-xxxxxx');
  assert.deepEqual(errOf(fifth), { status: 429, code: 'RATE_LIMITED', reason: 'AUTH_TEMPORARILY_LOCKED', message: 'Sai mật khẩu nhiều lần — tài khoản tạm khoá, thử lại sau' });
  assert.equal(fifth.headers['retry-after'], '900');
  assert.equal(fifth.json().error.details.retryAfter, 900);
  const whileLocked = await login('dung@a.vn', PW.dung);
  assert.equal(errOf(whileLocked).reason, 'AUTH_TEMPORARILY_LOCKED');
  assert.ok(Number(whileLocked.headers['retry-after']) <= 900);
  assert.equal((await q('SELECT failed_login_count FROM users WHERE id = 4')).rows[0].failed_login_count, 5);
  await q("UPDATE users SET locked_until = now() - interval '1 second' WHERE id = 4"); // giả lập hết 15 phút
  for (let i = 6; i <= 9; i += 1) assert.equal(errOf(await login('dung@a.vn', `sai-${i}-xxxxxx`)).reason, 'AUTH_INVALID_CREDENTIALS');
  const tenth = await login('dung@a.vn', 'sai-10-xxxxx');
  assert.equal(errOf(tenth).reason, 'AUTH_TEMPORARILY_LOCKED');
  assert.equal(tenth.headers['retry-after'], '1800');
  await q("UPDATE users SET locked_until = now() - interval '1 second' WHERE id = 4");
  assert.equal((await login('dung@a.vn', PW.dung)).statusCode, 200);
  assert.deepEqual((await q('SELECT failed_login_count, locked_until FROM users WHERE id = 4')).rows[0], { failed_login_count: 0, locked_until: null });
});

test('email không có cũng bị đếm và tạm khoá như email có; bộ đếm chỉ lưu băm', { skip }, async () => {
  for (let i = 1; i <= 4; i += 1) assert.equal(errOf(await login('ma@a.vn', `sai-${i}-xxxxxx`)).reason, 'AUTH_INVALID_CREDENTIALS');
  const fifth = await login('ma@a.vn', 'sai-5-xxxxxx');
  assert.equal(errOf(fifth).reason, 'AUTH_TEMPORARILY_LOCKED');
  assert.equal(fifth.headers['retry-after'], '900');
  const row = (await q("SELECT bucket_hash, count, locked_until IS NOT NULL AS khoa FROM auth_throttle WHERE window_start = 0 AND bucket_hash = $1", [P.bucketHash('login.account', [tA, 'ma@a.vn'])])).rows[0];
  assert.deepEqual({ count: row.count, khoa: row.khoa }, { count: 5, khoa: true });
  const dump = JSON.stringify((await q('SELECT * FROM auth_throttle')).rows);
  assert.ok(!dump.includes('ma@a.vn') && !dump.includes('198.51.100'), 'không email / IP rõ');
});

test('bộ hãm IP: vượt 50 lần / 15 phút ⇒ 429 AUTH_THROTTLED + Retry-After (kể cả đúng mật khẩu)', { skip }, async () => {
  const ip = nextIp();
  const now = P.unixSec();
  await q('INSERT INTO auth_throttle (bucket_hash, window_start, count) VALUES ($1, $2, 50)', [P.bucketHash('login.ip', [ip]), P.windowStart(now, 900)]);
  const r = await login('an@a.vn', PW.an, { ip });
  assert.equal(errOf(r).reason, 'AUTH_THROTTLED');
  assert.equal(r.statusCode, 429);
  const ra = Number(r.headers['retry-after']);
  assert.ok(ra >= 1 && ra <= 900, String(ra));
});

test('tài khoản đã khoá: đúng mật khẩu ⇒ AUTH_ACCOUNT_DISABLED; sai ⇒ AUTH_INVALID_CREDENTIALS (không lộ đã khoá)', { skip }, async () => {
  assert.deepEqual(errOf(await login('binh@a.vn', PW.binh)), { status: 401, code: 'UNAUTHORIZED', reason: 'AUTH_ACCOUNT_DISABLED', message: 'Tài khoản đã bị khoá hoặc đang chờ duyệt — liên hệ quản trị đơn vị' });
  assert.equal(errOf(await login('binh@a.vn', 'sai-mat-khau-9')).reason, 'AUTH_INVALID_CREDENTIALS');
});

test('phải đổi mật khẩu: chỉ me / change-password / logout; mật khẩu yếu ⇒ AUTH_PASSWORD_WEAK; đổi xong làm việc được', { skip }, async () => {
  const r = await login('chi@a.vn', PW.chi);
  assert.equal(r.statusCode, 200);
  const d = r.json().data;
  assert.equal(d.mustChangePassword, true);
  assert.deepEqual(errOf(await call('GET', '/api/v1/thu', { token: d.accessToken })), { status: 403, code: 'FORBIDDEN', reason: 'AUTH_PASSWORD_CHANGE_REQUIRED', message: 'Bạn đang dùng mật khẩu tạm — đổi mật khẩu trước khi làm việc khác' });
  const me = await call('GET', '/api/v1/auth/me', { token: d.accessToken });
  assert.equal(me.json().data.mustChangePassword, true);
  // gọi action không công khai qua runAction (mọi đường vào) cũng bị chặn
  const weak = await call('POST', '/api/v1/auth/change-password', { token: d.accessToken, body: { currentPassword: PW.chi, newPassword: 'PassWord1234' } });
  assert.deepEqual({ ...errOf(weak), rule: weak.json().error.details.rule }, { status: 400, code: 'VALIDATION_ERROR', reason: 'AUTH_PASSWORD_WEAK', message: weak.json().error.message, rule: 'common' });
  const same = await call('POST', '/api/v1/auth/change-password', { token: d.accessToken, body: { currentPassword: PW.chi, newPassword: 'chi@a.vn' } });
  assert.equal(same.json().error.details.rule, 'length_min');
  const ok = await call('POST', '/api/v1/auth/change-password', { token: d.accessToken, body: { currentPassword: PW.chi, newPassword: PW.moiChi } });
  assert.equal(ok.statusCode, 200, ok.body);
  assert.equal(ok.json().data.mustChangePassword, false);
  assert.equal((await call('GET', '/api/v1/thu', { token: ok.json().data.accessToken })).statusCode, 200);
  assert.equal((await call('GET', '/api/v1/thu', { token: d.accessToken })).statusCode, 401, 'vé cũ đã bị thu hồi');
});

test('làm mới vé: xoay qua cookie; vé truy cập của dòng cũ hết dùng; dùng lại vé đã xoay ⇒ thu hồi CẢ HỌ + bằng chứng', { skip }, async () => {
  const r = await login('an@a.vn', PW.an);
  const rt1 = rtOf(r); const at1 = r.json().data.accessToken;
  const fam = (await q('SELECT family_id FROM user_sessions WHERE id = $1', [payload(at1).ssn])).rows[0].family_id;
  const r2 = await call('POST', '/api/v1/auth/refresh', { cookie: rt1 });
  assert.equal(r2.statusCode, 200, r2.body);
  const rt2 = rtOf(r2); const at2 = r2.json().data.accessToken;
  assert.notEqual(rt2, rt1);
  assert.equal(r2.json().data.refreshToken, undefined);
  assert.equal((await q('SELECT family_id FROM user_sessions WHERE id = $1', [payload(at2).ssn])).rows[0].family_id, fam, 'cùng họ');
  assert.equal((await call('GET', '/api/v1/thu', { token: at1 })).statusCode, 401, 'dòng cũ đã xoay');
  assert.equal((await call('GET', '/api/v1/thu', { token: at2 })).statusCode, 200);
  const reuse = await call('POST', '/api/v1/auth/refresh', { cookie: rt1 });
  assert.deepEqual(errOf(reuse), { status: 401, code: 'UNAUTHORIZED', reason: 'AUTH_REFRESH_REUSED', message: 'Vé đăng nhập đã bị dùng lại — mọi máy của phiên này đã bị đăng xuất, đăng nhập lại' });
  assert.ok(/bizcity_rt=;/.test([].concat(reuse.headers['set-cookie']).join('\n')), 'xoá cookie');
  const rows = (await q('SELECT revoked_reason FROM user_sessions WHERE family_id = $1 ORDER BY created_at', [fam])).rows.map((x) => x.revoked_reason);
  assert.deepEqual(rows, ['rotated', 'refresh_reused']);
  assert.equal((await call('GET', '/api/v1/thu', { token: at2 })).statusCode, 401, 'vé truy cập của họ bị thu hồi');
  assert.equal(errOf(await call('POST', '/api/v1/auth/refresh', { cookie: rt2 })).reason, 'AUTH_SESSION_REVOKED');
  const ev = (await q("SELECT result_ok, object_id, after_data FROM audit_logs WHERE action = 'core.auth.refresh' AND object_id = $1", [fam])).rows;
  assert.equal(ev.length, 1);
  assert.equal(ev[0].result_ok, false);
  assert.equal(ev[0].after_data.reason, 'AUTH_REFRESH_REUSED');
});

test('vé làm mới ở thân JSON (app di động, hoặc gọi không qua HTTP); vé sai hình ⇒ AUTH_SESSION_REVOKED', { skip }, async () => {
  const r = await login('an@a.vn', PW.an, { body: { refreshTransport: 'body' } });
  const rt = r.json().data.refreshToken;
  assert.match(rt, P.RAW_TOKEN);
  assert.equal(rtOf(r), undefined);
  const r2 = await call('POST', '/api/v1/auth/refresh', { body: { refreshToken: rt } });
  assert.equal(r2.statusCode, 200, r2.body);
  assert.match(r2.json().data.refreshToken, P.RAW_TOKEN);
  assert.equal(errOf(await call('POST', '/api/v1/auth/refresh', { body: { refreshToken: 'x'.repeat(10) } })).reason, 'AUTH_SESSION_REVOKED');
  assert.equal(errOf(await call('POST', '/api/v1/auth/refresh', { body: {} })).reason, 'AUTH_SESSION_REVOKED');
  const direct = await withRequestContext({ requestId: 'r-auth-direct-1', correlationId: 'c-auth-direct-1' },
    () => runAction(A.authLoginAction, { tenantCode: 'dv-a', email: 'an@a.vn', password: PW.an }, { auth: undefined, requestId: 'r-auth-direct-1' }));
  assert.match(direct.data.refreshToken, P.RAW_TOKEN);
});

test('đăng xuất: máy này chỉ thu hồi phiên đó; mọi máy ⇒ thu hồi hết + session_version++', { skip }, async () => {
  const s1 = (await login('an@a.vn', PW.an)).json().data.accessToken;
  const s2 = (await login('an@a.vn', PW.an)).json().data.accessToken;
  const out = await call('POST', '/api/v1/auth/logout', { token: s1, body: {} });
  assert.equal(out.statusCode, 200, out.body);
  assert.equal(out.json().data.revoked, 1);
  assert.equal((await q('SELECT revoked_reason FROM user_sessions WHERE id = $1', [payload(s1).ssn])).rows[0].revoked_reason, 'logout');
  assert.equal((await call('GET', '/api/v1/thu', { token: s1 })).statusCode, 401);
  assert.equal((await call('GET', '/api/v1/thu', { token: s2 })).statusCode, 200);
  const sv0 = (await q('SELECT session_version FROM users WHERE id = 1')).rows[0].session_version;
  const all = await call('POST', '/api/v1/auth/logout', { token: s2, body: { all: true } });
  assert.ok(all.json().data.revoked >= 1);
  assert.equal((await q('SELECT session_version FROM users WHERE id = 1')).rows[0].session_version, sv0 + 1);
  assert.equal(Number((await q('SELECT count(*) FROM user_sessions WHERE user_id = 1 AND revoked_at IS NULL')).rows[0].count), 0);
  assert.equal((await call('GET', '/api/v1/thu', { token: s2 })).statusCode, 401);
  assert.equal(errOf(await call('POST', '/api/v1/auth/logout', { body: {} })).code, 'UNAUTHORIZED', 'không đăng nhập');
});

test('đổi mật khẩu: sai mật khẩu cũ ⇒ AUTH_INVALID_CREDENTIALS; đúng ⇒ thu hồi máy khác, giữ máy này bằng vé mới', { skip }, async () => {
  const s1 = (await login('em@a.vn', PW.em)).json().data.accessToken;
  const s2 = (await login('em@a.vn', PW.em)).json().data.accessToken;
  assert.equal(errOf(await call('POST', '/api/v1/auth/change-password', { token: s1, body: { currentPassword: 'sai-mat-khau-1', newPassword: PW.moi } })).reason, 'AUTH_INVALID_CREDENTIALS');
  const r = await call('POST', '/api/v1/auth/change-password', { token: s1, body: { currentPassword: PW.em, newPassword: PW.moi } });
  assert.equal(r.statusCode, 200, r.body);
  const s3 = r.json().data.accessToken;
  assert.equal((await call('GET', '/api/v1/thu', { token: s1 })).statusCode, 401);
  assert.equal((await call('GET', '/api/v1/thu', { token: s2 })).statusCode, 401);
  assert.equal((await call('GET', '/api/v1/thu', { token: s3 })).statusCode, 200);
  assert.ok(rtOf(r), 'vé làm mới mới ở cookie');
  assert.equal(errOf(await login('em@a.vn', PW.em)).reason, 'AUTH_INVALID_CREDENTIALS');
  assert.equal((await login('em@a.vn', PW.moi)).statusCode, 200);
  const reasons = (await q("SELECT revoked_reason, count(*)::int AS n FROM user_sessions WHERE user_id = 5 AND revoked_reason = 'password_changed' GROUP BY 1")).rows;
  assert.deepEqual(reasons, [{ revoked_reason: 'password_changed', n: 2 }]);
});

test('thời kỳ chuyển: vé cũ không ssn (đường riêng của app) vẫn dùng được; vé có ssn lạ / bịa ⇒ 401', { skip }, async () => {
  const sv = (await q('SELECT session_version FROM users WHERE id = 4')).rows[0].session_version;
  const legacy = await withRequestContext({ requestId: 'r-auth-legacy-2', correlationId: 'c-auth-legacy-2' }, () => signSession({ sub: '4', tid: tA, role: 'owner', name: 'Cũ', sv }));
  assert.equal(payload(legacy).ssn, undefined);
  assert.equal(payload(legacy).exp - payload(legacy).iat, 12 * 3600);
  assert.equal((await call('GET', '/api/v1/thu', { token: legacy })).statusCode, 200);
  const forged = await withRequestContext({ requestId: 'r-auth-legacy-3', correlationId: 'c-auth-legacy-3' }, () => signSession({ sub: '4', tid: tA, role: 'owner', name: 'X', sv, ssn: '00000000-0000-4000-8000-000000000000' }));
  assert.equal((await call('GET', '/api/v1/thu', { token: forged })).statusCode, 401);
  const bad = await withRequestContext({ requestId: 'r-auth-legacy-4', correlationId: 'c-auth-legacy-4' }, () => signSession({ sub: '4', tid: tA, role: 'owner', name: 'X', sv, ssn: 'khong-phai-uuid' }));
  assert.equal((await call('GET', '/api/v1/thu', { token: bad })).statusCode, 401);
});

test('bí mật không vào action_requests / audit_logs (mật khẩu, vé làm mới, vé truy cập)', { skip }, async () => {
  const r = await login('an@a.vn', PW.an, { body: { refreshTransport: 'body' } });
  const { accessToken, refreshToken } = r.json().data;
  await call('POST', '/api/v1/auth/change-password', { token: accessToken, body: { currentPassword: PW.an, newPassword: 'sai-yeu-1' } });
  const dump = JSON.stringify((await q('SELECT * FROM audit_logs')).rows) + JSON.stringify((await q('SELECT * FROM action_requests')).rows);
  for (const s of [...SECRETS, refreshToken, accessToken, 'sai-yeu-1']) assert.ok(!dump.includes(s), `lộ ${s.slice(0, 6)}…`);
  // băm đầu vào của bằng chứng đổi mật khẩu tính trên bản đã che (không dò ngược được mật khẩu)
  const ev = (await q("SELECT input_hash, after_data FROM audit_logs WHERE action = 'core.auth.change-password' ORDER BY id")).rows;
  assert.ok(ev.length >= 1);
  const rawHash = `sha256:${requestHash({ currentPassword: PW.an, newPassword: 'sai-yeu-1' })}`;
  for (const e of ev) {
    assert.notEqual(e.input_hash, rawHash, 'input_hash không băm mật khẩu thật');
    assert.equal(e.after_data.input.currentPassword, '***');
    assert.equal(e.after_data.input.newPassword, '***');
  }
  assert.ok((await q("SELECT count(*)::int AS n FROM audit_logs WHERE action = 'core.auth.login' AND result_ok")).rows[0].n >= 1, 'đăng nhập có bằng chứng');
});

test('dọn định kỳ: phiên / mã quá 30 ngày, bộ hãm quá 1 ngày (không còn khoá)', { skip }, async () => {
  await q("INSERT INTO user_sessions (tenant_id, user_id, refresh_hash, family_id, expires_at) VALUES ($1, 1, $2, gen_random_uuid(), now() - interval '31 days')", [tA, sha('cu')]);
  await q("INSERT INTO user_tokens (tenant_id, user_id, kind, token_hash, expires_at) VALUES ($1, 1, 'invite', $2, now() - interval '31 days')", [tA, sha('ma-cu')]);
  await q("INSERT INTO auth_throttle (bucket_hash, window_start, count, updated_at) VALUES ($1, 1, 3, now() - interval '2 days'), ($2, 1, 3, now() - interval '2 days')", [sha('b1'), sha('b2')]);
  await q("UPDATE auth_throttle SET locked_until = now() + interval '1 hour' WHERE bucket_hash = $1", [sha('b2')]);
  const n = await withRequestContext({ requestId: 'r-auth-prune-1', correlationId: 'c-auth-prune-1', tenantId: tA }, () => db.transaction().execute((trx) => A.pruneAuth(trx, tA)));
  assert.deepEqual(n, { sessions: 1, tokens: 1, throttle: 1 });
  assert.equal((await q('SELECT count(*)::int AS n FROM auth_throttle WHERE bucket_hash = $1', [sha('b2')])).rows[0].n, 1, 'còn khoá thì giữ');
  assert.equal(A.authCleanupSchedule.id, 'core.auth-cleanup');
});
