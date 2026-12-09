// [2026-12-05 05:20 PM Johnny Chu - Chu Hoàng Anh] UAR-01 (S004-W3-1) — @bizcity/server trên Postgres thật: config kiểm trước khi nạp lõi (UAR-AT-06),
//   kế hoạch module lỗi ⇒ UAR_MODULE_PLAN (AT-03), module chưa cài ở production ⇒ từ chối, start không migrate (AT-18), liveness ≠ readiness (AT-24),
//   start / close giải phóng tài nguyên, trạng thái theo decideInstance (AT-02, AT-07).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const S = await import('../dist/index.js');

test('preflightConfig: thiếu DATABASE_URL ⇒ UAR_CONFIG_MISSING, không rơi về CSDL mặc định của lõi', () => {
  assert.throws(() => S.preflightConfig({}), (e) => e.code === 'UAR_CONFIG_MISSING' && e.details.includes('DATABASE_URL') && /never falls back/.test(e.remedy));
  assert.throws(() => S.preflightConfig({ DATABASE_URL: '  ' }), { code: 'UAR_CONFIG_MISSING' });
  assert.doesNotThrow(() => S.preflightConfig({ DATABASE_URL: 'postgres://u@h/db' }));
});

test('decideInstance — vector (hàm thuần)', () => {
  const V = [
    ['CREATED', 'start', 'STARTING'], ['STARTING', 'started', 'READY'], ['STARTING', 'start_failed', 'START_FAILED'],
    ['READY', 'degrade', 'DEGRADED'], ['DEGRADED', 'recover', 'READY'], ['READY', 'drain', 'DRAINING'], ['DEGRADED', 'drain', 'DRAINING'],
    ['DRAINING', 'stopped', 'STOPPED'], ['START_FAILED', 'stopped', 'STOPPED'],
    ['CREATED', 'started', null], ['READY', 'start', null], ['STOPPED', 'start', null], ['DRAINING', 'recover', null],
  ];
  for (const [a, ev, b] of V) assert.equal(S.decideInstance(a, ev), b, `${a} --${ev}-->`);
  assert.equal(S.acceptsTraffic('READY'), true); assert.equal(S.acceptsTraffic('DEGRADED'), true);
  for (const s of ['CREATED', 'STARTING', 'DRAINING', 'STOPPED', 'START_FAILED']) assert.equal(S.acceptsTraffic(s), false, s);
});

const url = await csdlMoi('oc_t_server');
const handles = [];
after(async () => { for (const h of handles) await h.close().catch(() => {}); });

test('kế hoạch module lỗi ⇒ UAR_MODULE_PLAN, không lắp app', { skip }, async () => {
  const mo = { manifest: { key: 'srv-mo', version: '1.0.0' }, requires: { modules: { 'khong-co': '^1' } } };
  await assert.rejects(S.createServer({ modules: [mo], profile: 'dev' }), (e) => e.code === 'UAR_MODULE_PLAN' && e.details.some((d) => /khong-co/.test(d)));
});

test('liveness không chạm CSDL; readiness báo migration app chưa áp (không tự áp); vai đặc quyền chỉ cảnh báo ở dev', { skip }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'srv-mig-'));
  writeFileSync(path.join(dir, '0001_srv.sql'), 'CREATE TABLE srv_thu (id int);');
  const s = await S.createServer({ profile: 'dev', migrations: [{ name: 'srv-app', dir }], healthInfo: () => ({ version: '9.9.9', standard: 'thu' }) });
  handles.push(s);
  const live = await s.app.inject({ method: 'GET', url: '/api/v1/system/health' });
  assert.equal(live.statusCode, 200);
  assert.equal(live.json().ok, true);
  assert.equal(live.json().data.state, 'CREATED');
  assert.equal(live.json().data.status, 'up'); assert.ok(live.json().data.kernel, 'phiên bản lõi'); assert.equal(live.json().data.version, '9.9.9', 'healthInfo của app'); // khuôn BIZCITY-API-v1 (S045-13 H1/H2)
  const notYet = await s.app.inject({ method: 'GET', url: '/api/v1/system/health/ready' });
  assert.equal(notYet.statusCode, 503, 'chưa start ⇒ chưa nhận traffic');
  assert.equal(notYet.json().ok, false); assert.equal(notYet.json().error.code, 'NOT_READY'); assert.equal(notYet.json().error.details.state, 'CREATED');
  const r = await s.readiness();
  assert.equal(r.ok, false);
  assert.match(r.checks.schema, /^fail: UAR_SCHEMA_PENDING 1 migration/);
  assert.match(r.checks.role, /^(pass|warn: UAR_ROLE_PRIVILEGED)/);
  const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg'); // pg là phụ thuộc của lõi, không của server
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try { assert.equal((await c.query("SELECT to_regclass('public.srv_thu') AS t")).rows[0].t, null, 'start / readiness không áp migration'); } finally { await c.end(); }
});

test('migrate(): thao tác riêng áp nguồn của app một lần (lần hai không áp lại); readiness hết UAR_SCHEMA_PENDING', { skip }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'srv-mig2-'));
  writeFileSync(path.join(dir, '0001_srv2.sql'), 'CREATE TABLE srv_thu2 (id int);');
  const first = await S.migrate({ migrations: [{ name: 'srv-app2', dir }] });
  assert.ok(first.some((f) => /0001_srv2\.sql/.test(f)), JSON.stringify(first));
  assert.deepEqual(await S.migrate({ migrations: [{ name: 'srv-app2', dir }] }), [], 'lần hai không áp lại');
});

test('dev: lockfile lệch ⇒ vẫn lắp nhưng readiness có lock: warn UAR_LOCK_DRIFT; lock khớp ⇒ pass', { skip }, async () => {
  const good = await S.computeLock({ app: { id: 'd-app', version: '1.0.0' } });
  const ok = await S.createServer({ profile: 'dev', lock: good });
  handles.push(ok);
  assert.equal((await ok.readiness()).checks.lock, 'pass');
  const bad = { ...good, core: { version: '0.0.1' } }; bad.digest = S.lockDigest(bad);
  const warn = await S.createServer({ profile: 'dev', lock: bad });
  handles.push(warn);
  assert.match((await warn.readiness()).checks.lock, /^warn: UAR_LOCK_DRIFT core 0.0.1 locked/);
});

test('registry: status().registry là digest; khoá vào lock ⇒ lắp lại khớp (pass); registry khoá khác ⇒ dev cảnh báo', { skip }, async () => {
  const s1 = await S.createServer({ profile: 'dev' });
  handles.push(s1);
  const reg = s1.status().registry;
  assert.match(reg, /^sha256:[0-9a-f]{64}$/);
  const lock = await S.computeLock({ app: { id: 'r-app', version: '1.0.0' }, registry: reg });
  const s2 = await S.createServer({ profile: 'dev', lock });
  handles.push(s2);
  assert.equal(s2.status().registry, reg, 'lắp lại cùng mã ⇒ cùng digest');
  assert.equal((await s2.readiness()).checks.lock, 'pass');
  const other = await S.computeLock({ app: { id: 'r-app', version: '1.0.0' }, registry: 'sha256:' + '0'.repeat(64) });
  const s3 = await S.createServer({ profile: 'dev', lock: other });
  handles.push(s3);
  assert.match((await s3.readiness()).checks.lock, /^warn: UAR_LOCK_DRIFT registry sha256:0000/);
});

// [2026-12-06 02:40 AM Johnny Chu - Chu Hoàng Anh] L-169 — createServer đăng ký nguồn migration của app cho chẩn đoán L1: phép kiểm MIGRATIONS_PENDING phải THẤY migration của app (trước khi sửa: đọc thư mục mặc định của lõi ⇒ ENOENT, "không chạy được").
test('L-169: createServer đăng ký nguồn migration ⇒ chẩn đoán L1 MIGRATIONS_PENDING chạy được và thấy đúng migration của app (1 chưa áp → 0 sau migrate())', { skip }, async () => {
  const { runDiagnostics } = await import('../../platform/dist/system/diagnostics.js');
  const M = await import('../../platform/dist/db/migrate.js');
  const dir = mkdtempSync(path.join(tmpdir(), 'srv-l169-'));
  writeFileSync(path.join(dir, '0001_l169.sql'), 'CREATE TABLE srv_l169 (id int);');
  try {
    const s = await S.createServer({ profile: 'dev', migrations: [{ name: 'srv-l169', dir }] });
    handles.push(s);
    const pick = async () => (await runDiagnostics({ tenantId: '1' }, { layer: 'L1', codes: ['MIGRATIONS_PENDING', 'MIGRATION_CHECKSUM'] })).checks;
    const before = Object.fromEntries((await pick()).map((c) => [c.code, c]));
    assert.equal(before.MIGRATIONS_PENDING.ran, true, JSON.stringify(before.MIGRATIONS_PENDING));
    assert.deepEqual([before.MIGRATIONS_PENDING.count, before.MIGRATIONS_PENDING.sample], [1, ['0001_l169.sql']], 'thấy migration của app chưa áp');
    assert.equal(before.MIGRATION_CHECKSUM.ran, true, JSON.stringify(before.MIGRATION_CHECKSUM));
    await S.migrate({ migrations: [{ name: 'srv-l169', dir }] });
    const after = Object.fromEntries((await pick()).map((c) => [c.code, c]));
    assert.equal(after.MIGRATIONS_PENDING.count, 0);
    assert.equal(after.MIGRATIONS_PENDING.level, 'pass');
    assert.equal(after.MIGRATION_CHECKSUM.ran, true);
  } finally { M.resetMigrationDefaults(); }
});
// (đặt TRƯỚC ca close(): close() đóng pool CSDL dùng chung của lõi, chẩn đoán sau đó không chạy được vì lý do không liên quan)

test('start → READY / DEGRADED → close → STOPPED; readiness công khai chỉ trả mã; close lần hai vô hại', { skip }, async () => {
  const s = await S.createServer({ profile: 'dev', extend: (app) => { app.get('/app/ping', { config: { public: true } }, async () => ({ pong: true })); } });
  handles.push(s);
  await s.start({ port: 0, host: '127.0.0.1' });
  assert.ok(['READY', 'DEGRADED'].includes(s.status().state), s.status().state);
  assert.ok(s.status().startedAt);
  const ready = await s.app.inject({ method: 'GET', url: '/api/v1/system/health/ready' });
  assert.equal(ready.statusCode, 200, ready.body);
  assert.equal(ready.json().data.status, 'ready');
  for (const v of Object.values(ready.json().data.checks)) assert.ok(['pass', 'warn', 'fail'].includes(v), `chỉ mã, không chi tiết: ${v}`);
  assert.equal((await s.app.inject({ method: 'GET', url: '/app/ping' })).json().pong, true, 'route qua extend');
  const about = await s.app.inject({ method: 'GET', url: '/api/v1/meta/about' });
  assert.notEqual(about.statusCode, 404, 'core.meta.about do server tự gắn');
  await s.close();
  assert.equal(s.status().state, 'STOPPED');
  await s.close();
  assert.equal(s.status().state, 'STOPPED');
});
