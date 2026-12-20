// [2026-12-05 10:20 PM Johnny Chu - Chu Hoàng Anh] UAR-03 (S005-ML-4) — @bizcity/testing trên Postgres thật: freshDb dựng CSDL sạch, áp migration lõi + app một lần,
//   vai app không đặc quyền có DML, DATABASE_URL / DB_SET_ROLE trỏ đúng; testServer sẵn sàng (schema pass); testDbName ổn định + ghi đè được.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const T = await import('../dist/index.js');
const mig = mkdtempSync(path.join(tmpdir(), 'testing-mig-'));
writeFileSync(path.join(mig, '0101_t.sql'), 'CREATE TABLE t_items (id serial PRIMARY KEY, tenant_id bigint NOT NULL, label text);');
const db = await T.freshDb('oc_t_testing_kit', { migrations: [{ name: 'kit-app', dir: mig }] });
const skip = T.testDbSkip();
const handles = [];
after(async () => { for (const h of handles) await h.close().catch(() => {}); });

test('testDbName: hậu tố theo thư mục, ổn định; TEST_DB_SUFFIX ghi đè; tên lạ bị từ chối', () => {
  // [2026-12-20 09:24 AM Johnny Chu - Chu Hoàng Anh] PHASE-007 — env rỗng tường minh: bizcity-test tự đặt TEST_DB_SUFFIX nên đọc process.env thì ca này luôn đỏ dưới chính bộ chạy
  assert.equal(T.testDbName('abc', 'D:/x', {}), T.testDbName('abc', 'd:/X', {}));
  assert.notEqual(T.testDbName('abc', 'D:/x', {}), T.testDbName('abc', 'D:/y', {}));
  assert.equal(T.testDbName('abc', 'D:/x', { TEST_DB_SUFFIX: 'k1' }), 'abc_k1');
  assert.equal(T.testDbName('abc', 'D:/x', { TEST_DB_SUFFIX: '' }), 'abc');
  assert.throws(() => T.testDbName('Bad-Name'), /lowercase/);
  assert.equal(T.testDbSkip({}), 'TEST_DATABASE_URL is not set');
});

test('freshDb: CSDL sạch, migration lõi + app đã áp, env trỏ đúng, vai app không đặc quyền có DML', { skip }, async () => {
  assert.ok(db.applied.some((f) => /0101_t\.sql/.test(f)), 'migration app đã áp');
  assert.ok(db.applied.length > 1, 'migration lõi đã áp');
  assert.equal(process.env.DATABASE_URL, db.url);
  assert.equal(process.env.DB_SET_ROLE, 'app_test');
  const pg = (await import('pg')).default;
  const c = new pg.Client({ connectionString: db.url }); await c.connect();
  try {
    const r = (await c.query("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'app_test'")).rows[0];
    assert.deepEqual(r, { rolsuper: false, rolbypassrls: false });
    await c.query('SET ROLE app_test');
    await c.query("INSERT INTO t_items (tenant_id, label) VALUES (1, 'x')");
    assert.equal((await c.query('SELECT count(*)::int AS n FROM t_items')).rows[0].n, 1);
  } finally { await c.end(); }
});

test('addTenant + testServer: readiness schema pass, vai không đặc quyền ⇒ role pass', { skip }, async () => {
  const id = await T.addTenant(db.url, 'kit-1');
  assert.match(id, /^\d+$/);
  const s = await T.testServer({ migrations: [{ name: 'kit-app', dir: mig }] });
  handles.push(s);
  const r = await s.readiness();
  assert.equal(r.checks.schema, 'pass', JSON.stringify(r.checks));
  assert.equal(r.checks.role, 'pass', JSON.stringify(r.checks));
});

// [2026-12-12 05:57 PM Johnny Chu - Chu Hoàng Anh] BAS-05 — signIn
test('signIn: phiên dùng được ngay, đúng đơn vị và vai; tenantId là số vẫn đúng; hai đơn vị không lẫn', { skip }, async () => {
  const { registerRoles } = await import('@bizcity/platform/core/roles');
  registerRoles('kit-app', [{ key: 'viewer', label: 'Người xem', permissions: [] }]);
  const a = await T.addTenant(db.url, 'kit-a'); const b = await T.addTenant(db.url, 'kit-b');
  const { authMeAction } = await import('@bizcity/platform/core/auth-actions');
  const s = await T.testServer({ migrations: [{ name: 'kit-app', dir: mig }], actions: [authMeAction] }); handles.push(s);
  const me = async (headers) => { const r = await s.app.inject({ url: '/api/v1/auth/me', headers }); return { status: r.statusCode, body: r.json() }; };
  assert.equal((await me({})).status, 401);
  const ua = await T.signIn(db.url, a, { role: 'owner' });
  const ub = await T.signIn(db.url, Number(b), { role: 'viewer', name: 'Người xem' });
  const ra = await me(ua.headers); const rb = await me(ub.headers);
  assert.equal(ra.status, 200, JSON.stringify(ra.body)); assert.equal(rb.status, 200, JSON.stringify(rb.body));
  assert.deepEqual([String(ra.body.data.user.id), String(ra.body.data.tenant.id), ra.body.data.role], [ua.userId, a, 'owner']);
  assert.deepEqual([String(rb.body.data.user.id), String(rb.body.data.tenant.id), rb.body.data.role], [ub.userId, b, 'viewer']);
});

test('signIn: vai lạ, đơn vị không có, môi trường production ⇒ báo rõ, không tạo người dùng', { skip }, async () => {
  const id = await T.addTenant(db.url, 'kit-c');
  await assert.rejects(T.signIn(db.url, id, { role: 'khong_co' }), /unknown role "khong_co" \(known: .*owner/);
  await assert.rejects(T.signIn(db.url, id, {}), /unknown role/);
  await assert.rejects(T.signIn(db.url, '999999', { role: 'owner' }), /tenant 999999 does not exist/);
  const cu = process.env.NODE_ENV; process.env.NODE_ENV = 'production';
  try { await assert.rejects(T.signIn(db.url, id, { role: 'owner' }), /tests only/); } finally { if (cu === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = cu; }
  const pg = (await import('pg')).default; const c = new pg.Client({ connectionString: db.url }); await c.connect();
  try { assert.equal((await c.query('SELECT count(*)::int AS n FROM users WHERE tenant_id = $1', [id])).rows[0].n, 0); } finally { await c.end(); }
});
