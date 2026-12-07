// [2026-12-05 12:27 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — B4 (PHASE-003 · 50): hàm thuần core/security/auth-policy.ts chạy MỌI ca của vector chuẩn
//   packages/contracts/vectors/users-auth-algorithms.vectors.json (chép nguyên bizcity-platform schema/users/vectors/auth-algorithms.vectors.json @ 8cc16cc,
//   bizcity_users@1 1.2.0 §15.3). Không cần CSDL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.DATABASE_URL ??= 'postgres://x@localhost/x';
const P = await import('../dist/core/security/auth-policy.js');
const V = JSON.parse(readFileSync(new URL('../../contracts/vectors/users-auth-algorithms.vectors.json', import.meta.url), 'utf8'));

test('vector policy: hằng số trùng chuẩn 1.2.0', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(P.AUTH_POLICY)), V.policy);
});

test('vector password: độ dài NFC + luật theo thứ tự (danh sách mẫu của vector)', () => {
  assert.equal(V.password.length, 18);
  for (const c of V.password) {
    assert.equal(P.passwordLength(c.password), c.length, `${c.name}: độ dài`);
    assert.equal(P.checkPassword(c.password, { ...c.context, common: V.commonSample }), c.rule, c.name);
  }
});

test('danh sách mật khẩu phổ biến đóng gói: ≥ 10 000 mục, chứa commonSample, cùng kết quả vector', () => {
  const list = P.commonPasswords();
  assert.ok(list.size >= 10000, `chỉ ${list.size} mục`);
  for (const s of V.commonSample) assert.ok(list.has(P.foldForCompare(s)), s);
  for (const c of V.password) assert.equal(P.checkPassword(c.password, c.context), c.rule, `${c.name} (danh sách thật)`);
});

test('vector lockout: khoá ở bội số ngưỡng, gấp đôi, trần 24 giờ', () => {
  assert.equal(V.lockout.length, 15);
  for (const c of V.lockout) assert.equal(P.lockoutSeconds(c.failures), c.lockSeconds, `failures ${c.failures}`);
});

test('vector mã: hình 43 ký tự base64url, băm sha256 hex thường; mã mới đúng hình', () => {
  for (const c of V.tokenShape) assert.equal(P.RAW_TOKEN.test(c.raw), c.valid, c.raw);
  for (const c of V.tokenHash) assert.equal(P.tokenHash(c.raw), c.hash, c.raw);
  for (let i = 0; i < 20; i += 1) assert.match(P.newRawToken(), P.RAW_TOKEN);
});

test('vector chuẩn hoá email / IP, khoá bộ hãm', () => {
  for (const c of V.emails) assert.equal(P.normEmail(c.input), c.normalized, c.input);
  for (const c of V.ips) assert.equal(P.normIp(c.input), c.normalized, c.input);
  for (const c of V.buckets) {
    assert.equal([c.kind, ...c.parts].join('\n'), c.text);
    assert.equal(P.bucketHash(c.kind, c.parts), c.hash, c.text);
  }
  assert.throws(() => P.normIp('không phải ip'), /IP không hợp lệ/);
  assert.equal(P.ipPrefix('203.0.113.7'), '203.0.113.*');
  assert.equal(P.ipPrefix('2001:db8:85a3::1'), '2001:0db8:85a3:0000::/64');
});

test('vector bộ hãm: ngưỡng, cửa sổ cố định, Retry-After', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(P.THROTTLES)), V.throttles);
  for (const c of V.throttle) {
    assert.equal(P.windowStart(c.nowSec, V.throttles[c.kind].windowSec), c.windowStart);
    assert.deepEqual(P.throttleDecision(c.kind, c.count, c.nowSec), c.result, `${c.kind} ${c.count}`);
  }
  assert.throws(() => P.throttleDecision('la', 1, 0), /bộ hãm lạ/);
});

test('vector đăng nhập: thứ tự quyết định, không lộ tài khoản (16 ca)', () => {
  assert.equal(V.login.length, 16);
  for (const c of V.login) assert.deepEqual(P.loginOutcome(c.input), c.expect, c.name);
});

test('vector làm mới vé: xoay, dùng lại ⇒ thu hồi họ, hạn tuyệt đối (9 ca)', () => {
  assert.equal(V.refresh.length, 9);
  for (const c of V.refresh) assert.deepEqual(P.refreshDecision(c.row, c.nowSec), c.expect, c.name);
});

test('vector mã một lần, hạn mã, trạng thái suy ra, xác thực lại', () => {
  for (const c of V.oneTimeToken) assert.deepEqual(P.oneTimeTokenDecision(c.row, c.expectKind, c.nowSec), c.expect, c.name);
  for (const c of V.tokenTtl) assert.equal(P.oneTimeTokenExpiresAt(c.kind, c.nowSec), c.expiresAt, c.kind);
  assert.equal(V.status.length, 10);
  for (const c of V.status) assert.equal(P.userStatus(c.user, c.nowSec), c.status, c.name);
  for (const c of V.stepUp) assert.equal(P.stepUpValid(c.confirmedAtSec, c.nowSec), c.valid, JSON.stringify(c));
});

test('vector khuôn (users-auth.vectors.json): LoginResult / MeResult của core.auth.* khớp chuẩn; UserStatus đủ sáu giá trị', async () => {
  const S = JSON.parse(readFileSync(new URL('../../contracts/vectors/users-auth.vectors.json', import.meta.url), 'utf8'));
  const A = await import('../dist/core/auth-actions.js');
  const of = (def) => S.cases.find((c) => c.def === def);
  for (const v of of('LoginResult').valid) assert.ok(A.LoginResultSchema.safeParse(v).success, JSON.stringify(v).slice(0, 80));
  for (const v of of('LoginResult').invalid) assert.equal(A.LoginResultSchema.safeParse(v).success, false, JSON.stringify(v).slice(0, 120));
  for (const v of of('MeResult').valid) assert.ok(A.MeResultSchema.safeParse(v).success);
  assert.equal(A.MeResultSchema.safeParse(of('MeResult').invalid[0]).success, false, 'thiếu sessions');
  const statuses = new Set(V.status.map((c) => c.status));
  assert.deepEqual([...statuses].sort(), [...of('UserStatus').valid].sort());
});

test('unixSec cắt phần nghìn giây (không làm tròn lên)', () => {
  assert.equal(P.unixSec(1796400000999), 1796400000);
  assert.equal(P.unixSec(new Date(1796400000001)), 1796400000);
});
