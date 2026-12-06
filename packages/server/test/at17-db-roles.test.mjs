// [2026-12-06 05:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-17 — vai runtime không DDL / BYPASSRLS / CREATEROLE: /ready phát hiện, bằng TIẾN TRÌNH THẬT trên Postgres thật.
//   Mỗi cấu hình vai một tiến trình con (fixtures/at17-role.mjs): createServer đọc DATABASE_URL / DB_SET_ROLE lúc nạp như khi chạy thật.
//   Mỗi cảnh báo / lỗi được đối chứng bằng THỬ THẬT trên chính kết nối runtime: vai sạch ⇒ tạo / xoá / sửa bảng bị từ chối (42501), bảng FORCE RLS không thấy
//   dòng của đơn vị khác; vai có quyền ⇒ thao tác đó làm được thật (cảnh báo không phải báo động giả).
//   Vai là của CẢ máy chủ Postgres ⇒ tên có hậu tố worktree (HAU_TO), test tự xoá ở after().
//   Kiểm (2026-12-06): TRƯỚC bản sửa lõi, các ca "chủ bảng", "CREATE trên schema", "CREATEDB", "vai đăng nhập đặc quyền + DB_SET_ROLE" đều ra role = pass (đỏ).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { csdlMoi, skip, HAU_TO } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_at17');
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const FIX = fileURLToPath(new URL('./fixtures/at17-role.mjs', import.meta.url));
const APP = `at17_${HAU_TO || 'x'}_app`;
const PASS = 'at17-thu';
const appUrl = url && (() => { const u = new URL(url); u.username = APP; u.password = PASS; return u.toString(); })();
const children = new Set();

async function q(text, values = []) {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try { return (await c.query(text, values)).rows; } finally { await c.end(); }
}

before(async () => {
  if (skip) return;
  await q(`DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP}') THEN EXECUTE 'DROP OWNED BY ${APP}'; EXECUTE 'DROP ROLE ${APP}'; END IF; END $$`);
  await q(`CREATE ROLE ${APP} LOGIN PASSWORD '${PASS}' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB`);
  await q(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP}`);
  await q(`GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO ${APP}`);
  await q(`GRANT ${APP} TO CURRENT_USER`); // cho DB_SET_ROLE từ vai quản trị (ca "vai đăng nhập đặc quyền")
  await q("INSERT INTO tenants (id, code, name) VALUES (9017, 'at17', 'at17') ON CONFLICT DO NOTHING");
  await q("INSERT INTO audit_logs (id, tenant_id, actor, action, object_type) VALUES (9017, 9017, 'at17', 'thu', 'at17')");
});
after(async () => {
  for (const c of children) c.kill('SIGKILL');
  if (skip) return;
  await q(`DROP OWNED BY ${APP}`).catch(() => {});
  await q(`DROP ROLE IF EXISTS ${APP}`).catch(() => {});
});

/** Chạy fixture với kết nối `dbUrl`, DB_SET_ROLE = `setRole` (undefined ⇒ không đặt), hồ sơ `profile`. */
function run({ dbUrl, setRole, profile = 'production' }) {
  return new Promise((resolve) => {
    const env = { ...process.env, DATABASE_URL: dbUrl, AT17_PROFILE: profile };
    delete env.DB_SET_ROLE;
    if (setRole) env.DB_SET_ROLE = setRole;
    const child = spawn(process.execPath, [FIX], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    children.add(child);
    let out = '';
    child.stdout.on('data', (b) => { out += b; });
    child.stderr.on('data', (b) => { out += b; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 30_000);
    child.on('exit', (code) => {
      clearTimeout(timer); children.delete(child);
      const line = (k) => out.split('\n').find((l) => l.startsWith(`${k} `))?.slice(k.length + 1);
      const probes = Object.fromEntries(out.split('\n').filter((l) => l.startsWith('PROBE ')).map((l) => l.split(' ').slice(1)));
      resolve({ code, out, ready: line('READY') ? JSON.parse(line('READY')) : null, probes, rows: Number(line('ROWS')), afterReset: line('AFTER_RESET') });
    });
  });
}
const DENIED = { create: '42501', drop: '42501', alter: '42501' };
async function withRole(attr, fn) { await q(`ALTER ROLE ${APP} ${attr}`); try { return await fn(); } finally { await q(`ALTER ROLE ${APP} NO${attr}`); } }

test('AT-17 vai runtime sạch (đăng nhập thẳng, chỉ DML) ⇒ role pass, sẵn sàng; tạo / xoá / sửa bảng bị từ chối, RLS có hiệu lực, RESET ROLE không thoát', { skip, timeout: 60_000 }, async () => {
  const r = await run({ dbUrl: appUrl });
  assert.equal(r.ready?.checks.role, 'pass', r.out);
  assert.equal(r.ready.ok, true, JSON.stringify(r.ready));
  assert.deepEqual(r.probes, DENIED, 'vai runtime không làm được DDL');
  assert.equal(r.rows, 0, 'bảng FORCE RLS: gắn đơn vị khác ⇒ không thấy dòng của đơn vị 9017');
  assert.equal(r.afterReset, APP, 'RESET ROLE không lên được vai nào khác');
});

test('AT-17 superuser làm vai runtime ⇒ production: fail UAR_ROLE_PRIVILEGED, không sẵn sàng; dev: chỉ cảnh báo. Đối chứng: vượt RLS, tắt được RLS', { skip, timeout: 60_000 }, async () => {
  const prod = await run({ dbUrl: url });
  assert.match(prod.ready?.checks.role ?? '', /^fail: UAR_ROLE_PRIVILEGED role \w+ is superuser/, prod.out);
  assert.equal(prod.ready.ok, false);
  assert.equal(prod.rows, 1, 'superuser thấy dòng của đơn vị khác — đúng là nguy hiểm');
  assert.equal(prod.probes.alter, 'ok', 'superuser tắt được RLS');
  const dev = await run({ dbUrl: url, profile: 'dev' });
  assert.match(dev.ready?.checks.role ?? '', /^warn: UAR_ROLE_PRIVILEGED/);
  assert.equal(dev.ready.ok, true);
});

for (const [attr, word] of [['BYPASSRLS', 'bypassrls'], ['CREATEROLE', 'createrole']]) {
  test(`AT-17 vai runtime có ${attr} ⇒ production: fail UAR_ROLE_PRIVILEGED (${word}), không sẵn sàng`, { skip, timeout: 60_000 }, async () => {
    const r = await withRole(attr, () => run({ dbUrl: appUrl }));
    assert.match(r.ready?.checks.role ?? '', new RegExp(`^fail: UAR_ROLE_PRIVILEGED role ${APP} is ${word}`), r.out);
    assert.equal(r.ready.ok, false);
    if (attr === 'BYPASSRLS') assert.equal(r.rows, 1, 'đối chứng: BYPASSRLS thấy dòng của đơn vị khác');
  });
}

test('AT-17 production: vai đăng nhập đặc quyền + DB_SET_ROLE xuống vai sạch ⇒ cảnh báo; dev: không (RESET ROLE thoát được — đối chứng: thoát thật)', { skip, timeout: 60_000 }, async () => {
  const r = await run({ dbUrl: url, setRole: APP });
  assert.match(r.ready?.checks.role ?? '', new RegExp(`^warn: UAR_ROLE_PRIVILEGED login role \\w+ is privileged — RESET ROLE leaves ${APP}`), r.out);
  assert.equal(r.ready.ok, true, 'cảnh báo, không chặn (mặc định cho phép, báo khi sai)');
  assert.deepEqual(r.probes, DENIED, 'trong lúc ở vai sạch vẫn bị từ chối DDL');
  assert.notEqual(r.afterReset, APP, 'RESET ROLE lên lại vai đăng nhập');
  const dev = await run({ dbUrl: url, setRole: APP, profile: 'dev' });
  assert.equal(dev.ready?.checks.role, 'pass', 'dev / test: đăng nhập quản trị + DB_SET_ROLE là cách cố ý của freshDb — không cảnh báo');
});

test('AT-17 vai runtime là CHỦ một bảng ⇒ warn UAR_ROLE_DDL owns …; đối chứng: chủ xoá được bảng của mình', { skip, timeout: 60_000 }, async () => {
  await q('CREATE TABLE at17_cua (x int)');
  await q(`ALTER TABLE at17_cua OWNER TO ${APP}`);
  try {
    const r = await run({ dbUrl: appUrl });
    assert.match(r.ready?.checks.role ?? '', new RegExp(`^warn: UAR_ROLE_DDL role ${APP} can change the schema \\(owns public\\.at17_cua\\)`), r.out);
    assert.equal(r.ready.ok, true);
    const c = new pg.Client({ connectionString: appUrl }); await c.connect();
    try { await c.query('BEGIN'); await c.query('DROP TABLE at17_cua'); await c.query('ROLLBACK'); } finally { await c.end(); }
  } finally { await q('DROP TABLE at17_cua'); }
});

test('AT-17 vai runtime có CREATE trên schema public ⇒ warn UAR_ROLE_DDL; đối chứng: tạo bảng được', { skip, timeout: 60_000 }, async () => {
  await q(`GRANT CREATE ON SCHEMA public TO ${APP}`);
  try {
    const r = await run({ dbUrl: appUrl });
    assert.match(r.ready?.checks.role ?? '', /^warn: UAR_ROLE_DDL .*CREATE on schema public/, r.out);
    assert.equal(r.probes.create, 'ok');
  } finally { await q(`REVOKE CREATE ON SCHEMA public FROM ${APP}`); }
});

test('AT-17 vai runtime có CREATEDB ⇒ warn UAR_ROLE_DDL (CREATEDB)', { skip, timeout: 60_000 }, async () => {
  const r = await withRole('CREATEDB', () => run({ dbUrl: appUrl }));
  assert.match(r.ready?.checks.role ?? '', /^warn: UAR_ROLE_DDL .*\(CREATEDB\)/, r.out);
  assert.equal(r.ready.ok, true);
});
