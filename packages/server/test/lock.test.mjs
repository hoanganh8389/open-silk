// [2026-12-05 09:15 PM Johnny Chu - Chu Hoàng Anh] UAR-02a (UAR-AT-04) — lockfile bizcity_app_lock@1: cùng đầu vào ⇒ cùng digest (generatedAt không tính);
//   đổi mã module / sửa tệp migration / thêm tệp / sửa tay lock ⇒ verifyLock báo lệch có lý do; thứ tự khai module không đổi digest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.DATABASE_URL ??= 'postgres://x@localhost/x'; // không chạm CSDL — chỉ để nạp lõi
process.env.OTEL_SDK_DISABLED = 'true';
const S = await import('../dist/index.js');

const tmp = (files) => { const d = mkdtempSync(path.join(tmpdir(), 'lock-')); for (const [n, s] of Object.entries(files)) writeFileSync(path.join(d, n), s); return d; };
const app = { id: 'lock-app', version: '1.0.0' };

test('computeLock: tất định — gọi lại / đảo thứ tự module ⇒ cùng digest; generatedAt không vào digest; CRLF = LF', async () => {
  const modA = { manifest: { key: 'a-mod', version: '1.0.0' }, dir: tmp({ 'index.js': 'export default 1;\n' }) };
  const modB = { manifest: { key: 'b-mod', version: '2.0.0' }, requires: { modules: { 'a-mod': '^1' } }, dir: tmp({ 'index.js': 'export default 2;\n' }) };
  const migLf = tmp({ '0101_x.sql': 'CREATE TABLE x (id int);\n' }), migCrlf = tmp({ '0101_x.sql': 'CREATE TABLE x (id int);\r\n' });
  const l1 = await S.computeLock({ app, modules: [modA, modB], migrations: [{ name: 'app', dir: migLf }] }, { now: () => new Date('2026-01-01') });
  const l2 = await S.computeLock({ app, modules: [modB, modA], migrations: [{ name: 'app', dir: migCrlf }] }, { now: () => new Date('2027-01-01') });
  assert.equal(l1.schema, 'bizcity_app_lock@1');
  assert.match(l1.digest, /^sha256:[0-9a-f]{64}$/);
  assert.equal(l1.digest, l2.digest);
  assert.notEqual(l1.generatedAt, l2.generatedAt);
  assert.deepEqual(l1.modules.map((m) => m.key), ['a-mod', 'b-mod']);
  assert.match(l1.modules[0].hash, /^sha256:/);
  assert.ok(l1.migrations.some((m) => m.source === 'core'), 'gồm migration lõi');
  assert.ok(l1.migrations.some((m) => m.source === 'app' && m.file === '0101_x.sql'));
  assert.deepEqual(S.verifyLock(l1, l2), []);
});

test('verifyLock: đổi mã module không nâng bản / sửa migration đã khoá / thêm tệp / thiếu module / sửa tay lock ⇒ lệch có lý do', async () => {
  const dir = tmp({ 'index.js': 'export default 1;\n' });
  const mig = tmp({ '0101_x.sql': 'CREATE TABLE x (id int);\n' });
  const mod = { manifest: { key: 'a-mod', version: '1.0.0' }, dir };
  const locked = await S.computeLock({ app, modules: [mod], migrations: [{ name: 'app', dir: mig }] });

  writeFileSync(path.join(dir, 'index.js'), 'export default 42;\n');
  writeFileSync(path.join(mig, '0101_x.sql'), 'CREATE TABLE x (id bigint);\n');
  writeFileSync(path.join(mig, '0102_y.sql'), 'CREATE TABLE y (id int);\n');
  const extra = { manifest: { key: 'z-mod', version: '1.0.0' } };
  const actual = await S.computeLock({ app, modules: [mod, extra], migrations: [{ name: 'app', dir: mig }] });
  const d = S.verifyLock(locked, actual);
  assert.ok(d.includes('module a-mod code changed (hash differs) without a version bump'), d.join('\n'));
  assert.ok(d.includes('migration app/0101_x.sql content changed after lock'));
  assert.ok(d.includes('migration app/0102_y.sql not in the lock'));
  assert.ok(d.includes('module z-mod present but not in the lock'));

  const hand = { ...locked, core: { version: '9.9.9' } }; // sửa tay, giữ digest cũ
  const dh = S.verifyLock(hand, locked);
  assert.ok(dh.some((x) => /does not match its digest/.test(x)));
  assert.ok(dh.some((x) => /core 9\.9\.9 locked/.test(x)));
  assert.deepEqual(S.verifyLock({ ...locked, schema: 'x@1' }, locked), ['schema x@1 is not bizcity_app_lock@1']);
});

test('lockDigest: khớp digest do computeLock sinh; canonicalJson bỏ undefined, sắp khoá', async () => {
  const l = await S.computeLock({ app });
  assert.equal(S.lockDigest(l), l.digest);
  assert.equal(S.canonicalJson({ b: 1, a: undefined, c: [{ y: 1, x: 2 }] }), '{"b":1,"c":[{"x":2,"y":1}]}');
});

// [2026-12-05 11:40 PM Johnny Chu - Chu Hoàng Anh] UAR-02c — digest registry trong lock: có thì vào digest lock; lệch ⇒ verifyLock báo
test('registry trong lock: vào digest; hai bên có registry khác nhau ⇒ lệch; một bên không có ⇒ không so', async () => {
  const a = await S.computeLock({ app, registry: 'sha256:' + 'a'.repeat(64) });
  const b = await S.computeLock({ app, registry: 'sha256:' + 'b'.repeat(64) });
  const none = await S.computeLock({ app });
  assert.notEqual(a.digest, none.digest, 'registry vào digest');
  assert.ok(S.verifyLock(a, b).some((x) => /^registry sha256:aaaa.* locked, sha256:bbbb.* running/.test(x)));
  assert.deepEqual(S.verifyLock(a, { ...none }), []);
});

// [2026-12-08 01:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-31 — ba phiên bản độc lập trong lock: lõi (phiên bản + vân mã), Distribution (id, phiên bản, vân), module của app
test('UAR-AT-31 lock ghim lõi (coreDigest) + Distribution; đổi từng phần ⇒ lệch nêu đúng phần đó', async () => {
  const relock = (l, patch) => { const b = { ...l, ...patch }; return { ...b, digest: S.lockDigest(b) }; };
  const distDir = tmp({ 'index.mjs': 'export const v = 1;\n', 'package.json': '{"name":"demo-dist","version":"1.0.0"}\n' });
  const mod = { manifest: { key: 'ext-mod', version: '1.0.0' }, requires: { modules: { 'dist-mod': '^1.0.0' } }, dir: tmp({ 'index.js': 'export default 1;\n' }) };
  const base = await S.computeLock({ app, modules: [mod], distribution: { id: 'demo-dist', version: '1.0.0', dir: distDir } });
  assert.match(base.coreDigest, /^sha256:[0-9a-f]{64}$/, 'chạy từ dist ⇒ có vân mã lõi');
  assert.deepEqual(Object.keys(base.distribution).sort(), ['digest', 'id', 'version']);
  assert.equal(base.distribution.version, '1.0.0');
  assert.deepEqual(base.modules[0].requires, { 'dist-mod': '^1.0.0' });
  assert.deepEqual(S.verifyLock(base, await S.computeLock({ app, modules: [mod], distribution: { id: 'demo-dist', version: '1.0.0', dir: distDir } })), [], 'tính lại ⇒ khớp');

  // lõi: cùng phiên bản, khác mã ⇒ lệch; khác phiên bản ⇒ chỉ báo phiên bản
  assert.deepEqual(S.verifyLock(relock(base, { coreDigest: 'sha256:' + '0'.repeat(64) }), base), [`core ${base.core.version}: installed code differs from the locked build (same version, different files)`]);
  assert.deepEqual(S.verifyLock(relock(base, { core: { version: '0.0.1' }, coreDigest: 'sha256:' + '0'.repeat(64) }), base), [`core 0.0.1 locked, ${base.core.version} installed`]);
  // Distribution: phiên bản / mã / vắng / có mà lock không có
  const d11 = await S.computeLock({ app, modules: [mod], distribution: { id: 'demo-dist', version: '1.1.0', dir: distDir } });
  assert.deepEqual(S.verifyLock(base, d11), ['distribution demo-dist 1.0.0 locked, 1.1.0 installed']);
  writeFileSync(path.join(distDir, 'index.mjs'), 'export const v = 2;\n');
  const dCode = await S.computeLock({ app, modules: [mod], distribution: { id: 'demo-dist', version: '1.0.0', dir: distDir } });
  assert.deepEqual(S.verifyLock(base, dCode), ['distribution demo-dist@1.0.0: installed code differs from the locked build']);
  assert.deepEqual(S.verifyLock(base, await S.computeLock({ app, modules: [mod], distribution: null })), ['distribution demo-dist@1.0.0 locked but not present']);
  const standalone = await S.computeLock({ app, modules: [mod], distribution: null });
  assert.equal(standalone.distribution, null);
  assert.deepEqual(S.verifyLock(standalone, d11), ['distribution demo-dist@1.1.0 present but the lock has none']);
  // lock cũ (không có khối distribution / coreDigest) ⇒ không so hai phần đó
  const { distribution: _d, coreDigest: _c, ...old } = base;
  assert.deepEqual(S.verifyLock({ ...old, digest: S.lockDigest(old) }, dCode), []);
});
