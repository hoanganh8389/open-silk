// [2026-12-05 03:15 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 — B10 lát 2 (PHASE-003 · 50): mã một lần trên Postgres thật + Fastify thật (inject, đường HTTP của
//   mountActions — L-138), vai ứng dụng oc_app (RLS có hiệu lực). Quên mật khẩu không lộ tài khoản (cùng câu + cùng hình + cùng lớp thời gian), bộ hãm forgot.email
//   và token.ip, đặt lại thu hồi mọi phiên, mã dùng lại / hết hạn / sai loại / phát lại bị từ chối cùng một câu, mời ⇒ xem ⇒ nhận ⇒ đăng nhập, mời lặp khoá, email
//   trùng, không cấp quá quyền, chưa có bộ gửi email, cách ly đơn vị, tự đăng ký (tắt mặc định · request · open + xác nhận), bí mật không vào bằng chứng.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { csdlMoi, themDonVi, skip } from './_csdl.mjs';

process.env.DB_SET_ROLE = 'oc_app';
process.env.JWT_SECRET ??= 'khoa-thu-phien-dang-nhap-32-ky-tu-tro-len';
const url = await csdlMoi('oc_t_auth_token_actions');
const Fastify = (await import('fastify')).default;
const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
const A = await import('../dist/core/auth-actions.js');
const T = await import('../dist/core/auth-token-actions.js');
const M = await import('../dist/core/mailer.js');
const { authPlugin } = await import('../dist/core/auth.js');
const { registerRoles } = await import('../dist/core/roles.js');
const { mountActions, requestHash } = await import('../dist/core/actions.js');
const { registerErrorHandler } = await import('../dist/core/http.js');
const { registerRequestContext } = await import('../dist/core/request-context.js');
const { hashPassword } = await import('../dist/core/security/password.js');
const { checkSettingValue, settingsRegistry } = await import('../dist/core/settings.js');
const P = await import('../dist/core/security/auth-policy.js');
const { db } = await import('../dist/db/client.js');

registerRoles('thu', [
  { key: 'quan_ly', label: 'Quản lý', permissions: ['users:write', 'documents:read'] },
  { key: 'thu_ngan', label: 'Thu ngân', permissions: ['documents:read'] },
  { key: 'ke_toan', label: 'Kế toán', permissions: ['documents:read', 'documents:write'] },
]);
const PW = { chu: 'Chu-don-vi-A-1', ql: 'Quan-ly-don-vi-2', nv: 'Nhan-vien-cu-33', khoa: 'Da-khoa-roi-44', chuB: 'Chu-don-vi-B-5', t1: 'Thoi-gian-mot-6', t2: 'Thoi-gian-hai-7' };
const NEW = { nv: 'Ngua-xanh-dat-lai-1', moi: 'Loi-moi-da-nhan-22', moiB: 'Loi-moi-ben-B-33', dk: 'Tu-dang-ky-mo-44', dkReq: 'Tu-dang-ky-cho-55' };
const SECRETS = [...Object.values(PW), ...Object.values(NEW)];
const mailer = M.createRecordingMailer({ quiet: true });
let app, admin, tA, tB;
const q = (s, v) => admin.query(s, v);
let ipSeq = 10;
const nextIp = () => `203.0.113.${(ipSeq += 1)}`;
const call = (method, path, { body, token, ip = nextIp(), idem } = {}) => app.inject({
  method, url: path, remoteAddress: ip, ...(body === undefined ? {} : { payload: body }),
  headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(idem ? { 'idempotency-key': idem } : {}) },
});
const login = async (tenantCode, email, password) => call('POST', '/api/v1/auth/login', { body: { tenantCode, email, password, refreshTransport: 'body' } });
const tokenOf = async (tenantCode, email, password) => { const r = await login(tenantCode, email, password); assert.equal(r.statusCode, 200, r.body); return r.json().data.accessToken; };
const errOf = (res) => { const b = res.json(); return { status: res.statusCode, code: b.error?.code, reason: b.error?.details?.reason, message: b.error?.message }; };
const shape = (r) => { const b = r.json(); if (b.error) delete b.error.requestId; if (b.meta) delete b.meta.requestId; return { status: r.statusCode, body: b }; };
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const linkToken = (m) => /#\/dang-nhap\/[a-z-]+\?token=([A-Za-z0-9_-]{43})$/.exec(m.link)?.[1];
const mailsTo = (email) => mailer.mails.filter((m) => m.to === email);
// [2026-12-20 09:06 AM Johnny Chu - Chu Hoàng Anh] L-221 — forgot làm phần theo tài khoản sau khi trả lời: chờ tới khi thấy, quá 5 giây thì để phép kiểm nói lý do
const until = async (f) => { for (let i = 0; i < 250 && !(await f()); i += 1) await new Promise((k) => setTimeout(k, 20)); };
const forgot = (tenantCode, email, ip) => call('POST', '/api/v1/auth/password/forgot', { body: { tenantCode, email }, ip });
const setSetting = async (tenantId, key, value) => {
  const v = (await q('SELECT coalesce(max(version), 0) + 1 AS v FROM setting_values WHERE tenant_id = $1 AND key = $2', [tenantId, key])).rows[0].v;
  await q("INSERT INTO setting_values (id, tenant_id, key, scope_type, scope_id, value, version, created_by) VALUES ((SELECT coalesce(max(id), 0) + 1 FROM setting_values), $1, $2, 'tenant', '', $3, $4, 'test')", [tenantId, key, JSON.stringify(value), v]);
};

before(async () => {
  if (!url) return;
  tA = await themDonVi(url, 'dv-a');
  tB = await themDonVi(url, 'dv-b');
  admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await q("UPDATE tenants SET name = 'Cửa hàng A' WHERE id = $1", [tA]);
  await q("UPDATE tenants SET name = 'Cửa hàng B' WHERE id = $1", [tB]);
  const add = async (id, t, email, pw, role, active = true) => q('INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, password_set_at, is_active) VALUES ($1, $2, $3, $4, $5, $6, now(), $7)', [id, t, email, `Người ${id}`, await hashPassword(pw), role, active]);
  await add(1, tA, 'chu@a.vn', PW.chu, 'owner');
  await add(2, tA, 'ql@a.vn', PW.ql, 'quan_ly');
  await add(3, tA, 'nv@a.vn', PW.nv, 'thu_ngan');
  await add(4, tA, 'khoa@a.vn', PW.khoa, 'thu_ngan', false);
  await add(5, tA, 't1@a.vn', PW.t1, 'thu_ngan');
  await add(6, tA, 't2@a.vn', PW.t2, 'thu_ngan');
  await add(10, tB, 'chu@b.vn', PW.chuB, 'owner');
  await q("SELECT setval('users_id_seq', 100)");
  A.registerMailer(mailer);
  A.registerAuthLinkBase(() => 'https://cua-hang.test/');
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler);
  registerRequestContext(app);
  registerErrorHandler(app);
  await app.register(authPlugin);
  mountActions(app, [...A.AUTH_ACTIONS, ...A.USER_ACTIONS]);
  await app.ready();
});
after(async () => { A.registerMailer(null); A.registerAuthLinkBase(null); await app?.close(); await admin?.end(); await db.destroy(); });

test('bộ action: 6 id mã một lần + core.users.invite, không mở cho trợ lý, input.omit được (L-138); khuôn ra khớp vector chuẩn', async () => {
  assert.deepEqual(T.AUTH_TOKEN_ACTIONS.map((d) => d.id), ['core.auth.password.forgot', 'core.auth.password.reset', 'core.auth.invite.inspect', 'core.auth.invite.accept', 'core.auth.register', 'core.auth.signup.verify']);
  // [2026-12-05 06:10 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B — USER_ACTIONS mở đầu bằng core.users.invite, phần còn lại ở users-admin-actions.test.mjs
  assert.equal(A.USER_ACTIONS[0].id, 'core.users.invite');
  for (const d of [...A.AUTH_ACTIONS, ...A.USER_ACTIONS]) {
    assert.equal(d.expose.mcp, false, d.id); assert.equal(d.expose.ai, 'deny', d.id);
    assert.doesNotThrow(() => d.input.omit({}), d.id);
  }
  for (const d of T.AUTH_TOKEN_ACTIONS) if (d.effect === 'write') assert.equal(d.secretInput, true, `${d.id} secretInput`);
  const { readFileSync } = await import('node:fs');
  const S = JSON.parse(readFileSync(new URL('../../contracts/vectors/users-auth.vectors.json', import.meta.url), 'utf8'));
  const of = (def) => S.cases.find((c) => c.def === def);
  for (const v of of('InviteInspect').valid) assert.ok(T.InviteInspectSchema.safeParse(v).success);
  for (const v of of('InviteInspect').invalid) assert.equal(T.InviteInspectSchema.safeParse(v).success, false, JSON.stringify(v).slice(0, 80));
  const accepted = T.authPasswordForgotAction.output;
  for (const v of of('AcceptedResult').valid) assert.ok(accepted.safeParse(v).success);
  for (const v of of('AcceptedResult').invalid) assert.equal(accepted.safeParse(v).success, false);
  // cài đặt bizcity.auth.* của lõi: chỉ siết (AuthSettings vector: 168 giờ, 8 ký tự là nới ⇒ từ chối khi lưu)
  const reg = settingsRegistry();
  assert.equal(checkSettingValue(reg.get('bizcity.auth.invite_ttl_hours').valueType, 168) !== null, true);
  assert.equal(checkSettingValue(reg.get('bizcity.auth.invite_ttl_hours').valueType, 24), null);
  assert.equal(checkSettingValue(reg.get('bizcity.auth.password_min_length').valueType, 8) !== null, true);
  assert.equal(checkSettingValue(reg.get('bizcity.auth.self_signup').valueType, 'yes') !== null, true);
  assert.equal(reg.get('bizcity.auth.self_signup').default, '"off"');
});

test('quên mật khẩu: email có / không có / đã khoá / của đơn vị khác ⇒ cùng mã + cùng hình; chỉ email có mới có thư, mã chỉ lưu băm, liên kết đặt mã sau #', { skip }, async () => {
  const before0 = mailer.mails.length;
  const has = shape(await forgot('dv-a', ' NV@a.vn '));
  const none = shape(await forgot('dv-a', 'khong-co@a.vn'));
  const locked = shape(await forgot('dv-a', 'khoa@a.vn'));
  const otherTenant = shape(await forgot('dv-a', 'chu@b.vn'));
  const noTenant = shape(await forgot('khong-co-don-vi', 'nv@a.vn'));
  assert.deepEqual(has, { status: 200, body: { ok: true, data: { accepted: true }, meta: {} } });
  for (const r of [none, locked, otherTenant, noTenant]) assert.deepEqual(r, has);
  await until(() => mailer.mails.length > before0);
  await new Promise((ok) => setTimeout(ok, 100)); // thừa thì giờ cho thư thứ hai (không được có)
  assert.equal(mailer.mails.length, before0 + 1, 'chỉ một thư (email có)');
  const m = mailsTo('nv@a.vn').at(-1);
  assert.equal(m.kind, 'password_reset');
  assert.equal(m.fromName, 'Cửa hàng A');
  assert.match(m.link, /^https:\/\/cua-hang\.test\/#\/dang-nhap\/dat-lai\?token=/);
  assert.match(m.subject, /Cửa hàng A/);
  assert.match(m.text, /30 phút/);
  const raw = linkToken(m);
  assert.match(raw, P.RAW_TOKEN);
  const rows = (await q("SELECT token_hash, kind, created_by, expires_at - created_at AS ttl FROM user_tokens WHERE user_id = 3 AND used_at IS NULL AND revoked_at IS NULL")).rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].token_hash, sha(raw));
  assert.equal(rows[0].kind, 'password_reset');
  assert.ok(Math.abs(rows[0].ttl.minutes * 60 + (rows[0].ttl.seconds ?? 0) - 1800) <= 2, JSON.stringify(rows[0].ttl));
  assert.ok(!JSON.stringify((await q('SELECT * FROM user_tokens')).rows).includes(raw), 'không lưu mã thô');
});

// [2026-12-20 12:56 AM Johnny Chu - Chu Hoàng Anh] L-220 — trung vị thay trung bình: một lần gọi bị máy bận làm chậm không được quyết định kết quả; ngưỡng giữ 40 ms
const trungVi = (xs) => { const s = [...xs].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const chenh = (co, khong) => Math.abs(trungVi(co) - trungVi(khong));
// [2026-12-20 09:06 AM Johnny Chu - Chu Hoàng Anh] L-221 — tất định, không đo giờ: bộ gửi thư bị CHẶN mà câu trả lời vẫn về ⇒ câu trả lời không chờ việc nào chỉ xảy ra khi email có tài khoản
test('L-221: quên mật khẩu trả lời trước mọi việc phụ thuộc tài khoản; thả ra thì vẫn phát đúng một mã, có bằng chứng và thư', { skip }, async () => {
  const count = async (sqlText) => Number((await q(sqlText)).rows[0].count);
  const TOKENS = "SELECT count(*) FROM user_tokens WHERE user_id = 2 AND kind = 'password_reset'";
  const EVIDENCE = "SELECT count(*) FROM audit_logs WHERE action = 'core.auth.password.forgot' AND actor = 'user:2'";
  const [t0, e0, m0] = [await count(TOKENS), await count(EVIDENCE), mailsTo('ql@a.vn').length];
  let release; const gate = new Promise((k) => { release = k; });
  let asked = false;
  A.registerMailer({ configured: async (...a) => { asked = true; await gate; return mailer.configured(...a); }, send: (...a) => mailer.send(...a) });
  try {
    const r = await Promise.race([forgot('dv-a', 'ql@a.vn'), new Promise((k) => setTimeout(() => k(null), 5000))]);
    assert.ok(r, 'câu trả lời chờ bộ gửi thư ⇒ lộ email có tài khoản');
    assert.deepEqual(r.json().data, { accepted: true });
    await until(() => asked);
    assert.equal(asked, true, 'phép thử không rỗng: nhánh email có tài khoản đã chạy tới bộ gửi thư');
    assert.equal(await count(TOKENS), t0);
  } finally { release(); A.registerMailer(mailer); }
  await until(() => mailsTo('ql@a.vn').length > m0);
  assert.deepEqual([mailsTo('ql@a.vn').length - m0, await count(TOKENS) - t0, await count(EVIDENCE) - e0], [1, 1, 1]);
});

test('L-220: phép so thời gian bỏ qua MỘT lần chậm do máy, vẫn bắt chênh đều giữa hai phía', () => {
  const nen = [100, 104, 98, 102];
  assert.ok(chenh([100, 104, 98, 270], nen) < 40, 'một lần chậm 170 ms (trung bình cũ chênh 42 ms)');
  assert.ok(chenh(nen.map((x) => x + 45), nen) >= 40, 'email có luôn chậm hơn 45 ms ⇒ phải đỏ');
  assert.ok(chenh(nen, nen.map((x) => x + 45)) >= 40, 'chiều ngược lại cũng phải đỏ');
});

test('quên mật khẩu — cùng lớp thời gian: email có (phát mã, gửi sau commit) và email không có chênh trung vị < 40 ms', { skip }, async () => {
  const t = async (email) => { const s = process.hrtime.bigint(); await forgot('dv-a', email); return Number(process.hrtime.bigint() - s) / 1e6; };
  const co = []; const khong = [];
  for (const e of ['t1@a.vn', 't2@a.vn']) for (let i = 0; i < 2; i += 1) { co.push(await t(e)); khong.push(await t(`khong-${e}`)); }
  assert.ok(chenh(co, khong) < 40, `chênh ${chenh(co, khong)} ms · có ${co.map(Math.round)} · không ${khong.map(Math.round)}`);
});

test('bộ hãm forgot.email: lần thứ 4 / giờ ⇒ 429 AUTH_THROTTLED + Retry-After, như nhau cho email có và không có', { skip }, async () => {
  for (const email of ['t1@a.vn', 'khong-t1@a.vn']) {
    const r = await forgot('dv-a', email); // t1 đã 2 lần ở ca thời gian ⇒ đây là lần 3 (còn được)
    assert.equal(r.statusCode, 200, r.body);
  }
  const has = await forgot('dv-a', 't1@a.vn');
  const none = await forgot('dv-a', 'khong-t1@a.vn');
  assert.deepEqual(errOf(has), { status: 429, code: 'RATE_LIMITED', reason: 'AUTH_THROTTLED', message: 'Thử quá nhiều lần — thử lại sau' });
  // [2026-12-06 02:10 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-TEST (LOI-DA-GAP L-174) — retryAfter là số giây CÒN LẠI của cửa sổ: hai lời gọi cách nhau vài ms có thể rơi
  //   vào hai giây khác nhau (gặp 2026-12-06: 256 ≠ 257) ⇒ so hình dạng phản hồi KHÔNG kèm retryAfter, retryAfter chỉ được lệch ≤ 1 giây. Ý của ca không đổi:
  //   email có / không có cho cùng phản hồi (không lộ email nào tồn tại).
  const [sn, sh] = [shape(none), shape(has)];
  const [ran, rah] = [sn.body.error?.details?.retryAfter, sh.body.error?.details?.retryAfter];
  assert.ok(Number.isInteger(ran) && Number.isInteger(rah) && Math.abs(ran - rah) <= 1, `retryAfter lệch quá 1 giây: ${ran} / ${rah}`);
  delete sn.body.error.details.retryAfter; delete sh.body.error.details.retryAfter;
  assert.deepEqual(sn, sh);
  const ra = Number(has.headers['retry-after']);
  assert.ok(ra >= 1 && ra <= 3600, String(ra));
});

test('đặt lại: mật khẩu yếu không tiêu mã; đặt được ⇒ thu hồi mọi phiên + session_version++, không tự đăng nhập; mã dùng lại ⇒ AUTH_TOKEN_INVALID', { skip }, async () => {
  const s1 = await tokenOf('dv-a', 'nv@a.vn', PW.nv);
  const raw = linkToken(mailsTo('nv@a.vn').at(-1));
  const sv0 = (await q('SELECT session_version FROM users WHERE id = 3')).rows[0].session_version;
  const weak = await call('POST', '/api/v1/auth/password/reset', { body: { token: raw, newPassword: 'nv@a.vn' } });
  assert.equal(errOf(weak).reason, 'AUTH_PASSWORD_WEAK');
  assert.equal(weak.json().error.details.rule, 'length_min');
  const common = await call('POST', '/api/v1/auth/password/reset', { body: { token: raw, newPassword: 'PassWord1234' } });
  assert.equal(common.json().error.details.rule, 'common');
  const ok = await call('POST', '/api/v1/auth/password/reset', { body: { token: raw, newPassword: NEW.nv } });
  assert.equal(ok.statusCode, 200, ok.body);
  assert.deepEqual(ok.json().data, { ok: true });
  assert.equal(ok.headers['set-cookie'], undefined, 'không tự đăng nhập');
  assert.equal((await q('SELECT session_version FROM users WHERE id = 3')).rows[0].session_version, sv0 + 1);
  assert.equal(Number((await q('SELECT count(*) FROM user_sessions WHERE user_id = 3 AND revoked_at IS NULL')).rows[0].count), 0);
  assert.equal((await call('GET', '/api/v1/auth/me', { token: s1 })).statusCode, 401, 'vé cũ bị thu hồi');
  const again = await call('POST', '/api/v1/auth/password/reset', { body: { token: raw, newPassword: 'Mat-khau-khac-99' } });
  assert.deepEqual(errOf(again), { status: 401, code: 'UNAUTHORIZED', reason: 'AUTH_TOKEN_INVALID', message: 'Liên kết không còn dùng được (sai, hết hạn hoặc đã dùng) — xin một liên kết mới' });
  assert.equal(errOf(await login('dv-a', 'nv@a.vn', PW.nv)).reason, 'AUTH_INVALID_CREDENTIALS');
  assert.equal((await login('dv-a', 'nv@a.vn', NEW.nv)).statusCode, 200);
  const ev = (await q("SELECT actor, object_type, after_data FROM audit_logs WHERE action = 'core.auth.password.reset'")).rows;
  assert.equal(ev.length, 1);
  assert.equal(ev[0].actor, 'user:3');
  assert.ok(ev[0].after_data.revokedSessions >= 1);
});

test('phát lại huỷ mã cũ (một mã còn sống mỗi người + loại); hết hạn / sai loại / sai hình ⇒ cùng một câu AUTH_TOKEN_INVALID', { skip }, async () => {
  const n0 = mailsTo('t2@a.vn').length;
  await forgot('dv-a', 't2@a.vn'); // t2: lần 3 trong giờ
  await until(() => mailsTo('t2@a.vn').length > n0);
  const old = linkToken(mailsTo('t2@a.vn').at(-2) ?? mailsTo('t2@a.vn').at(-1));
  const cur = linkToken(mailsTo('t2@a.vn').at(-1));
  assert.notEqual(old, cur, 'mã mới');
  assert.equal(Number((await q("SELECT count(*) FROM user_tokens WHERE user_id = 6 AND kind = 'password_reset' AND used_at IS NULL AND revoked_at IS NULL")).rows[0].count), 1);
  const bodyOf = async (token) => shape(await call('POST', '/api/v1/auth/password/reset', { body: { token, newPassword: 'Mat-khau-moi-cua-t2' } }));
  const replaced = await bodyOf(old);
  assert.equal(replaced.body.error.details.reason, 'AUTH_TOKEN_INVALID');
  await q("UPDATE user_tokens SET expires_at = now() - interval '1 second' WHERE token_hash = $1", [sha(cur)]);
  const expired = await bodyOf(cur);
  const garbage = await bodyOf('x'.repeat(43));
  const wrongShape = await bodyOf('ngan');
  for (const r of [expired, garbage, wrongShape]) assert.deepEqual(r, replaced);
  assert.equal((await login('dv-a', 't2@a.vn', PW.t2)).statusCode, 200, 'mật khẩu cũ vẫn dùng được');
});

test('mời ⇒ xem (không tiêu mã) ⇒ nhận (đăng nhập luôn, sửa họ tên, phát core.user.activated); mã mời dùng lại / sai loại ⇒ AUTH_TOKEN_INVALID', { skip }, async () => {
  const chu = await tokenOf('dv-a', 'chu@a.vn', PW.chu);
  const r = await call('POST', '/api/v1/users/invite', { token: chu, idem: 'moi-binh-0001', body: { email: 'Binh@A.vn', fullName: 'Bình', role: 'thu_ngan' } });
  assert.equal(r.statusCode, 201, r.body);
  const d = r.json().data;
  assert.deepEqual({ ...d.user, id: undefined }, { id: undefined, email: 'binh@a.vn', fullName: 'Bình', role: 'thu_ngan', status: 'invited' });
  assert.ok(r.json().meta.receipt?.evidenceId, 'biên nhận bằng chứng');
  const exp = Date.parse(d.inviteExpiresAt) - Date.now();
  assert.ok(exp > 71.9 * 3600e3 && exp <= 72 * 3600e3, String(exp));
  const u = (await q('SELECT password_set_at, invited_at, invited_by, is_active FROM users WHERE id = $1', [d.user.id])).rows[0];
  assert.equal(u.password_set_at, null); assert.ok(u.invited_at); assert.equal(u.invited_by, 'user:1'); assert.equal(u.is_active, true);
  const m = mailsTo('binh@a.vn').at(-1);
  assert.equal(m.kind, 'invite');
  assert.match(m.link, /#\/dang-nhap\/moi\?token=/);
  assert.match(m.text, /Người 1 mời bạn tham gia Cửa hàng A với vai Thu ngân/);
  const raw = linkToken(m);
  assert.equal(errOf(await login('dv-a', 'binh@a.vn', 'gi-cung-duoc-1')).reason, 'AUTH_INVALID_CREDENTIALS', 'chưa đặt mật khẩu');
  const ins = await call('GET', `/api/v1/auth/invite?token=${raw}`);
  assert.equal(ins.statusCode, 200, ins.body);
  assert.deepEqual(ins.json().data, { tenantName: 'Cửa hàng A', email: 'binh@a.vn', invitedBy: 'Người 1', role: 'Thu ngân' });
  assert.equal((await call('GET', `/api/v1/auth/invite?token=${raw}`)).statusCode, 200, 'xem không tiêu mã');
  assert.equal(errOf(await call('POST', '/api/v1/auth/password/reset', { body: { token: raw, newPassword: NEW.moi } })).reason, 'AUTH_TOKEN_INVALID', 'mã mời không đặt lại được');
  assert.equal(errOf(await call('POST', '/api/v1/auth/invite/accept', { body: { token: raw, newPassword: 'binh@a.vn' } })).reason, 'AUTH_PASSWORD_WEAK');
  const acc = await call('POST', '/api/v1/auth/invite/accept', { body: { token: raw, fullName: 'Trần Bình', newPassword: NEW.moi, refreshTransport: 'body' } });
  assert.equal(acc.statusCode, 200, acc.body);
  const lr = acc.json().data;
  assert.ok(A.LoginResultSchema.safeParse(lr).success);
  assert.equal(lr.user.fullName, 'Trần Bình');
  assert.equal((await call('GET', '/api/v1/auth/me', { token: lr.accessToken })).statusCode, 200, 'đăng nhập luôn');
  assert.ok((await q('SELECT password_set_at FROM users WHERE id = $1', [d.user.id])).rows[0].password_set_at);
  assert.equal(errOf(await call('POST', '/api/v1/auth/invite/accept', { body: { token: raw, newPassword: 'Lan-hai-nhan-99' } })).reason, 'AUTH_TOKEN_INVALID');
  assert.equal(errOf(await call('GET', `/api/v1/auth/invite?token=${raw}`)).reason, 'AUTH_TOKEN_INVALID', 'đã nhận ⇒ không xem lại được');
  assert.equal((await login('dv-a', 'binh@a.vn', NEW.moi)).statusCode, 200);
  const evs = (await q("SELECT type, data, tenant_id FROM event_outbox WHERE type LIKE 'core.user.%' AND subject = $1 ORDER BY id", [`user:${d.user.id}`])).rows;
  assert.deepEqual(evs.map((e) => e.type), ['core.user.invited', 'core.user.activated']);
  for (const e of evs) { assert.equal(String(e.tenant_id), tA); assert.ok(!JSON.stringify(e.data).includes('binh@a.vn'), 'sự kiện không mang email'); }
});

test('mời: gửi lặp cùng Idempotency-Key ⇒ phát lại, không thêm người / thư; email đã có ⇒ 409 USER_EMAIL_TAKEN + trạng thái; vai lạ ⇒ 400; vai vượt quyền ⇒ 403; thiếu khoá ⇒ 400', { skip }, async () => {
  const chu = await tokenOf('dv-a', 'chu@a.vn', PW.chu);
  const body = { email: 'cuong@a.vn', fullName: 'Cường', role: 'ke_toan' };
  const r1 = await call('POST', '/api/v1/users/invite', { token: chu, idem: 'moi-cuong-0001', body });
  assert.equal(r1.statusCode, 201, r1.body);
  const n = mailsTo('cuong@a.vn').length;
  const r2 = await call('POST', '/api/v1/users/invite', { token: chu, idem: 'moi-cuong-0001', body });
  assert.equal(r2.statusCode, 201);
  assert.equal(r2.json().meta.idempotency, 'replayed');
  assert.equal(r2.json().data.user.id, r1.json().data.user.id);
  assert.equal(mailsTo('cuong@a.vn').length, n, 'không thư thứ hai');
  assert.equal(Number((await q("SELECT count(*) FROM users WHERE email = 'cuong@a.vn'")).rows[0].count), 1);
  const dup = await call('POST', '/api/v1/users/invite', { token: chu, idem: 'moi-cuong-0002', body: { ...body, email: ' CUONG@a.vn' } });
  assert.deepEqual({ ...errOf(dup), status_: dup.json().error.details.status }, { status: 409, code: 'CONFLICT', reason: 'USER_EMAIL_TAKEN', message: 'Email này đã có trong đơn vị', status_: 'invited' });
  const dupActive = await call('POST', '/api/v1/users/invite', { token: chu, idem: 'moi-chu-00001', body: { ...body, email: 'chu@a.vn' } });
  assert.equal(dupActive.json().error.details.status, 'active');
  assert.equal(errOf(await call('POST', '/api/v1/users/invite', { token: chu, idem: 'moi-vai-la-001', body: { ...body, email: 'x1@a.vn', role: 'khong_co' } })).code, 'VALIDATION_ERROR');
  assert.equal(errOf(await call('POST', '/api/v1/users/invite', { token: chu, body: { ...body, email: 'x2@a.vn' } })).code, 'VALIDATION_ERROR', 'thiếu Idempotency-Key');
  const ql = await tokenOf('dv-a', 'ql@a.vn', PW.ql);
  const over = await call('POST', '/api/v1/users/invite', { token: ql, idem: 'moi-vuot-0001', body: { ...body, email: 'x3@a.vn' } });
  assert.equal(errOf(over).reason, 'AUTHZ_ROLE_EXCEEDS_GRANTOR');
  assert.deepEqual(over.json().error.details.permissions, ['documents:write']);
  const okQl = await call('POST', '/api/v1/users/invite', { token: ql, idem: 'moi-ql-tn-0001', body: { ...body, email: 'x4@a.vn', role: 'thu_ngan' } });
  assert.equal(okQl.statusCode, 201, okQl.body);
  const nv = await tokenOf('dv-a', 'nv@a.vn', NEW.nv);
  assert.equal(errOf(await call('POST', '/api/v1/users/invite', { token: nv, idem: 'moi-nv-000001', body: { ...body, email: 'x5@a.vn', role: 'thu_ngan' } })).code, 'FORBIDDEN', 'không có users:write');
});

test('chưa có bộ gửi email: mời ⇒ 400 EMAIL_CHANNEL_MISSING (không tạo người); quên mật khẩu vẫn cùng một câu, không phát mã', { skip }, async () => {
  const chu = await tokenOf('dv-a', 'chu@a.vn', PW.chu);
  A.registerMailer(null);
  try {
    const r = await call('POST', '/api/v1/users/invite', { token: chu, idem: 'moi-khong-thu-01', body: { email: 'dung@a.vn', fullName: 'Dũng', role: 'thu_ngan' } });
    assert.deepEqual(errOf(r), { status: 400, code: 'VALIDATION_ERROR', reason: 'EMAIL_CHANNEL_MISSING', message: errOf(r).message });
    assert.equal(Number((await q("SELECT count(*) FROM users WHERE email = 'dung@a.vn'")).rows[0].count), 0);
    const before0 = Number((await q("SELECT count(*) FROM user_tokens WHERE user_id = 2")).rows[0].count);
    const f = await forgot('dv-a', 'ql@a.vn');
    assert.deepEqual(f.json().data, { accepted: true });
    await new Promise((ok) => setTimeout(ok, 150));
    assert.equal(Number((await q("SELECT count(*) FROM user_tokens WHERE user_id = 2")).rows[0].count), before0, 'không phát mã khi không gửi được');
  } finally { A.registerMailer(mailer); }
});

test('cách ly đơn vị: mời cùng email ở đơn vị B được (email duy nhất trong đơn vị); chủ B không thấy người / mã của A; mã của B chỉ mở người của B', { skip }, async () => {
  const chuB = await tokenOf('dv-b', 'chu@b.vn', PW.chuB);
  const r = await call('POST', '/api/v1/users/invite', { token: chuB, idem: 'moi-binh-b-001', body: { email: 'binh@a.vn', fullName: 'Bình B', role: 'thu_ngan' } });
  assert.equal(r.statusCode, 201, r.body);
  const raw = linkToken(mailer.mails.filter((m) => m.to === 'binh@a.vn' && m.tenantId === tB).at(-1));
  assert.equal((await call('GET', `/api/v1/auth/invite?token=${raw}`)).json().data.tenantName, 'Cửa hàng B');
  const acc = await call('POST', '/api/v1/auth/invite/accept', { body: { token: raw, newPassword: NEW.moiB, refreshTransport: 'body' } });
  assert.equal(acc.statusCode, 200, acc.body);
  const p = JSON.parse(Buffer.from(acc.json().data.accessToken.split('.')[1], 'base64url').toString('utf8'));
  assert.equal(p.tid, tB);
  assert.equal((await login('dv-a', 'binh@a.vn', NEW.moi)).statusCode, 200, 'người của A không đổi');
  assert.equal(errOf(await login('dv-a', 'binh@a.vn', NEW.moiB)).reason, 'AUTH_INVALID_CREDENTIALS');
  // RLS: kết nối vai ứng dụng đặt đơn vị B không thấy dòng của A
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    await c.query('BEGIN'); await c.query('SET LOCAL ROLE oc_app'); await c.query("SELECT set_config('bizcity.tenant_id', $1, true)", [tB]);
    const seen = (await c.query('SELECT DISTINCT tenant_id::text AS t FROM user_tokens UNION SELECT DISTINCT tenant_id::text FROM users')).rows.map((x) => x.t);
    assert.deepEqual(seen, [tB]);
    await c.query('ROLLBACK');
  } finally { await c.end(); }
});

test('bộ hãm token.ip: quá 30 lần / IP / 15 phút ⇒ 429 AUTH_THROTTLED ở đặt lại, xem lời mời, nhận lời mời', { skip }, async () => {
  const ip = nextIp();
  await q('INSERT INTO auth_throttle (bucket_hash, window_start, count) VALUES ($1, $2, 30)', [P.bucketHash('token.ip', [ip]), P.windowStart(P.unixSec(), 900)]);
  const t = 'y'.repeat(43);
  for (const r of [
    await call('POST', '/api/v1/auth/password/reset', { ip, body: { token: t, newPassword: 'Mat-khau-gi-do-1' } }),
    await call('GET', `/api/v1/auth/invite?token=${t}`, { ip }),
    await call('POST', '/api/v1/auth/invite/accept', { ip, body: { token: t, newPassword: 'Mat-khau-gi-do-1' } }),
  ]) assert.equal(errOf(r).reason, 'AUTH_THROTTLED');
});

test('tự đăng ký: mặc định tắt ⇒ 404 AUTH_SIGNUP_DISABLED (email có / không, đơn vị lạ — cùng hình)', { skip }, async () => {
  const reg = (tenantCode, email) => call('POST', '/api/v1/auth/register', { body: { tenantCode, email, fullName: 'Ai đó', password: NEW.dk } });
  const a = shape(await reg('dv-a', 'moi-tinh@a.vn'));
  const b = shape(await reg('dv-a', 'chu@a.vn'));
  const c = shape(await reg('khong-co', 'moi-tinh@a.vn'));
  assert.equal(a.status, 404); assert.equal(a.body.error.details.reason, 'AUTH_SIGNUP_DISABLED');
  assert.deepEqual(b, a); assert.deepEqual(c, a);
});

test('tự đăng ký request: tạo người chờ duyệt + báo quản trị; email đã có ⇒ cùng câu, không thêm dòng; đúng mật khẩu ⇒ AUTH_ACCOUNT_DISABLED', { skip }, async () => {
  await setSetting(tA, 'bizcity.auth.self_signup', 'request');
  const reg = (email, password = NEW.dkReq) => call('POST', '/api/v1/auth/register', { body: { tenantCode: 'dv-a', email, fullName: 'Người xin vào', password } });
  const r = await reg('xin@a.vn');
  assert.equal(r.statusCode, 200, r.body);
  const dup = await reg('chu@a.vn');
  assert.deepEqual(shape(dup), shape(r));
  assert.equal(Number((await q("SELECT count(*) FROM users WHERE tenant_id = $1 AND email = 'chu@a.vn'", [tA])).rows[0].count), 1);
  await until(async () => (await q("SELECT 1 FROM users WHERE email = 'xin@a.vn'")).rows.length);
  const u = (await q("SELECT is_active, signup_pending, role, password_set_at IS NOT NULL AS pw FROM users WHERE email = 'xin@a.vn'")).rows[0];
  assert.deepEqual(u, { is_active: false, signup_pending: true, role: 'viewer', pw: true });
  const n = (await q("SELECT audience_permission, title FROM notifications WHERE source = 'core' AND tenant_id = $1", [tA])).rows;
  assert.ok(n.some((x) => x.audience_permission === 'users:write'), 'báo người có users:write');
  assert.equal(errOf(await login('dv-a', 'xin@a.vn', NEW.dkReq)).reason, 'AUTH_ACCOUNT_DISABLED');
  assert.equal(errOf(await reg('yeu@a.vn', 'yeu@a.vn')).reason, 'AUTH_PASSWORD_WEAK');
});

// [2026-12-20 10:58 AM Johnny Chu - Chu Hoàng Anh] L-223 — tất định như L-221: khoá bảng users khỏi ghi mà câu trả lời vẫn về ⇒ câu trả lời không chờ việc chỉ xảy ra với email mới
test('L-223: tự đăng ký trả lời trước khi tra / tạo người; mở khoá thì tạo đúng một người, có bằng chứng; email đã có không sinh gì', { skip }, async () => {
  await setSetting(tA, 'bizcity.auth.self_signup', 'request');
  const reg = (email) => call('POST', '/api/v1/auth/register', { body: { tenantCode: 'dv-a', email, fullName: 'Người bị chặn', password: NEW.dkReq } });
  const people = async () => Number((await q("SELECT count(*) FROM users WHERE email = 'chan@a.vn'")).rows[0].count);
  const proofs = async () => Number((await q("SELECT count(*) FROM audit_logs WHERE action = 'core.auth.register'")).rows[0].count);
  const e0 = await proofs();
  await q('BEGIN'); await q('LOCK TABLE users IN EXCLUSIVE MODE');
  try {
    const r = await Promise.race([reg('chan@a.vn'), new Promise((k) => setTimeout(() => k(null), 5000))]);
    assert.ok(r, 'câu trả lời chờ tạo người ⇒ lộ email chưa có tài khoản');
    assert.deepEqual(r.json().data, { accepted: true });
    assert.equal(await people(), 0);
  } finally { await q('COMMIT'); }
  await until(async () => await proofs() > e0);
  assert.deepEqual([await people(), await proofs() - e0], [1, 1]);
  assert.equal((await reg('chan@a.vn')).statusCode, 200);
  await new Promise((k) => setTimeout(k, 200));
  assert.deepEqual([await people(), await proofs() - e0], [1, 1]);
});

test('tự đăng ký open: vai rủi ro / quản trị ⇒ coi như tắt; vai an toàn ⇒ thư xác nhận 24 giờ; chưa xác nhận không đăng nhập được; xác nhận ⇒ đăng nhập; tên miền ngoài danh sách ⇒ cùng câu, không tạo', { skip }, async () => {
  await setSetting(tA, 'bizcity.auth.self_signup', 'open');
  await setSetting(tA, 'bizcity.auth.self_signup_role', 'owner');
  const reg = (email) => call('POST', '/api/v1/auth/register', { body: { tenantCode: 'dv-a', email, fullName: 'Người mở', password: NEW.dk } });
  assert.equal(errOf(await reg('mo1@a.vn')).reason, 'AUTH_SIGNUP_DISABLED', 'vai owner không cho tự đăng ký');
  await setSetting(tA, 'bizcity.auth.self_signup_role', 'quan_ly');
  assert.equal(errOf(await reg('mo1@a.vn')).reason, 'AUTH_SIGNUP_DISABLED', 'vai có users:write không cho tự đăng ký');
  await setSetting(tA, 'bizcity.auth.self_signup_role', 'thu_ngan');
  await setSetting(tA, 'bizcity.auth.self_signup_domains', ['a.vn']);
  const r = await reg('mo1@a.vn');
  assert.equal(r.statusCode, 200, r.body);
  const out = await reg('ngoai@khac.vn');
  assert.deepEqual(shape(out), shape(r));
  assert.equal(Number((await q("SELECT count(*) FROM users WHERE email = 'ngoai@khac.vn'")).rows[0].count), 0);
  await until(() => mailsTo('mo1@a.vn').length);
  const m = mailsTo('mo1@a.vn').at(-1);
  assert.equal(m.kind, 'signup_verify');
  assert.match(m.link, /#\/dang-nhap\/xac-nhan\?token=/);
  assert.match(m.text, /24 giờ/);
  assert.equal(errOf(await login('dv-a', 'mo1@a.vn', NEW.dk)).reason, 'AUTH_INVALID_CREDENTIALS', 'chưa xác nhận');
  const raw = linkToken(m);
  const v = await call('POST', '/api/v1/auth/signup/verify', { body: { token: raw } });
  assert.equal(v.statusCode, 200, v.body);
  const lr = await login('dv-a', 'mo1@a.vn', NEW.dk);
  assert.equal(lr.statusCode, 200, lr.body);
  assert.equal(lr.json().data.user.role, 'thu_ngan');
  assert.equal(errOf(await call('POST', '/api/v1/auth/signup/verify', { body: { token: raw } })).reason, 'AUTH_TOKEN_INVALID');
  await setSetting(tA, 'bizcity.auth.self_signup', 'off');
  assert.equal(errOf(await reg('mo2@a.vn')).reason, 'AUTH_SIGNUP_DISABLED');
});

test('bí mật không vào audit_logs / action_requests / event_outbox / notifications (mật khẩu, mã một lần); băm đầu vào tính trên bản đã che', { skip }, async () => {
  const raws = mailer.mails.map(linkToken).filter(Boolean);
  assert.ok(raws.length >= 5);
  const dump = JSON.stringify((await q('SELECT * FROM audit_logs')).rows) + JSON.stringify((await q('SELECT * FROM action_requests')).rows)
    + JSON.stringify((await q('SELECT * FROM event_outbox')).rows) + JSON.stringify((await q('SELECT * FROM notifications')).rows);
  for (const s of [...SECRETS, ...raws]) assert.ok(!dump.includes(s), `lộ ${s.slice(0, 6)}…`);
  const ev = (await q("SELECT action, input_hash FROM audit_logs WHERE action IN ('core.auth.password.reset', 'core.auth.invite.accept')")).rows;
  assert.ok(ev.length >= 2);
  const rawHash = `sha256:${requestHash({ token: raws[0], newPassword: NEW.nv })}`;
  for (const e of ev) assert.notEqual(e.input_hash, rawHash);
  const actions = new Set((await q("SELECT DISTINCT action FROM audit_logs WHERE action LIKE 'core.auth.%' OR action LIKE 'core.users.%'")).rows.map((x) => x.action));
  for (const a of ['core.auth.password.forgot', 'core.auth.password.reset', 'core.auth.invite.accept', 'core.auth.register', 'core.auth.signup.verify', 'core.users.invite']) assert.ok(actions.has(a), `bằng chứng ${a}`);
});
