// [2026-12-06 10:14 PM Johnny Chu - Chu Hoàng Anh] ADR-0013 (cll:0001) — nghiệm thu §4 bằng TIẾN TRÌNH THẬT trên Postgres thật: migrate({ runtimeRole }) tạo vai chạy sạch và cấp quyền dữ liệu;
//   app chạy DB_SET_ROLE = vai đó ⇒ /ready không UAR_ROLE_PRIVILEGED / UAR_ROLE_DDL, DDL bị từ chối, RLS chặn đơn vị khác; chạy lại được; tên sai lỗi trước khi kết nối;
//   createServer không tạo vai. Vai là của CẢ máy chủ ⇒ tên có hậu tố worktree (HAU_TO), test tự xoá ở after().
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { csdlMoi, skip, HAU_TO } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_cll0001');
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const MIG = fileURLToPath(new URL('./fixtures/cll0001-migrate.mjs', import.meta.url));
const APPFIX = fileURLToPath(new URL('./fixtures/at17-role.mjs', import.meta.url));
const ROLE = `cll1_${HAU_TO || 'x'}_app`;
const ROLE2 = `cll1_${HAU_TO || 'x'}_env`;
const SUPER = `cll1_${HAU_TO || 'x'}_su`;
const children = new Set();

async function q(text, values = []) {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try { return (await c.query(text, values)).rows; } finally { await c.end(); }
}
const dropRole = (r) => q(`DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${r}') THEN EXECUTE 'DROP OWNED BY ${r}'; EXECUTE 'DROP ROLE ${r}'; END IF; END $$`);
const roleRow = async (r) => (await q('SELECT rolcanlogin, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = $1', [r]))[0];

before(async () => {
  if (skip) return;
  for (const r of [ROLE, ROLE2, SUPER]) await dropRole(r);
  await q("INSERT INTO tenants (id, code, name) VALUES (9101, 'cll1', 'cll1') ON CONFLICT DO NOTHING");
  await q("INSERT INTO audit_logs (id, tenant_id, actor, action, object_type) VALUES (9101, 9101, 'cll1', 'thu', 'cll1') ON CONFLICT DO NOTHING");
});
after(async () => {
  for (const c of children) c.kill('SIGKILL');
  if (skip) return;
  for (const r of [ROLE, ROLE2, SUPER]) await dropRole(r).catch(() => {});
});

function spawnFix(file, env) {
  return new Promise((resolve) => {
    const e = { ...process.env, ...env };
    for (const k of ['DB_SET_ROLE', 'APP_RUNTIME_ROLE', 'CLL1_ROLE']) if (!(k in env)) delete e[k];
    const child = spawn(process.execPath, [file], { env: e, stdio: ['ignore', 'pipe', 'pipe'] });
    children.add(child);
    let out = '';
    child.stdout.on('data', (b) => { out += b; });
    child.stderr.on('data', (b) => { out += b; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 60_000);
    child.on('exit', (code) => {
      clearTimeout(timer); children.delete(child);
      const line = (k) => out.split('\n').find((l) => l.startsWith(`${k} `))?.slice(k.length + 1);
      const probes = Object.fromEntries(out.split('\n').filter((l) => l.startsWith('PROBE ')).map((l) => l.split(' ').slice(1)));
      resolve({ code, out, line, probes, ready: line('READY') ? JSON.parse(line('READY')) : null });
    });
  });
}
const migrate = (env) => spawnFix(MIG, { DATABASE_URL: url, ...env });

test('ADR-0013 §4 tên vai sai ⇒ lỗi RUNTIME_ROLE_INVALID TRƯỚC khi kết nối (CSDL không tới được vẫn ra lỗi tên, không ra lỗi mạng)', { timeout: 60_000 }, async () => {
  for (const bad of ['App-Role', 'x', '1abc', 'a; DROP TABLE tenants', 'a'.repeat(64)]) {
    const r = await spawnFix(MIG, { DATABASE_URL: 'postgres://khong:co@127.0.0.1:1/khong_co', CLL1_ROLE: bad });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /ERROR RUNTIME_ROLE_INVALID/, `${bad}: ${r.out}`);
  }
});

test('ADR-0013 §4 D2: createServer / readiness với DB_SET_ROLE trỏ vai chưa có ⇒ KHÔNG tạo vai', { skip, timeout: 60_000 }, async () => {
  const r = await spawnFix(APPFIX, { DATABASE_URL: url, DB_SET_ROLE: ROLE, AT17_PROFILE: 'dev' });
  assert.ok(r.out.includes('END') || r.out.includes('ERR'), r.out);
  assert.equal(await roleRow(ROLE), undefined, 'createServer không được tạo vai chạy');
});

test('ADR-0013 §4 migrate({ runtimeRole }) ⇒ vai NOLOGIN, không superuser, không BYPASSRLS / CREATEROLE / CREATEDB; có DML + sequence + hàm, không CREATE trên schema', { skip, timeout: 60_000 }, async () => {
  const r = await migrate({ CLL1_ROLE: ROLE });
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(await roleRow(ROLE), { rolcanlogin: false, rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false });
  const [p] = await q(`SELECT has_table_privilege($1, 'audit_logs', 'SELECT,INSERT,UPDATE,DELETE') AS dml,
      has_schema_privilege($1, 'public', 'USAGE') AS usage, has_schema_privilege($1, 'public', 'CREATE') AS create_schema,
      (SELECT bool_and(has_sequence_privilege($1, c.oid, 'USAGE,SELECT')) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind = 'S' AND n.nspname = 'public') AS seqs,
      (SELECT bool_and(has_function_privilege($1, p.oid, 'EXECUTE')) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public') AS funcs,
      (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND pg_get_userbyid(c.relowner) = $1) AS owns`, [ROLE]);
  assert.deepEqual(p, { dml: true, usage: true, create_schema: false, seqs: true, funcs: true, owns: 0 });
});

test('ADR-0013 §4 app chạy DB_SET_ROLE = vai vừa cấp ⇒ /ready role pass (không UAR_ROLE_PRIVILEGED / UAR_ROLE_DDL), DDL bị từ chối, RLS chặn đơn vị khác', { skip, timeout: 60_000 }, async () => {
  if (!(await roleRow(ROLE))) assert.equal((await migrate({ CLL1_ROLE: ROLE })).code, 0);
  const r = await spawnFix(APPFIX, { DATABASE_URL: url, DB_SET_ROLE: ROLE, AT17_PROFILE: 'dev' });
  assert.equal(r.ready?.checks.role, 'pass', r.out);
  assert.doesNotMatch(JSON.stringify(r.ready), /UAR_ROLE_PRIVILEGED|UAR_ROLE_DDL/);
  assert.equal(r.ready.ok, true, JSON.stringify(r.ready));
  assert.deepEqual(r.probes, { create: '42501', drop: '42501', alter: '42501' }, 'vai chạy không làm được DDL');
  assert.equal(Number(r.line('ROWS')), 0, 'gắn đơn vị khác ⇒ không thấy dòng của đơn vị 9101');
});

test('ADR-0013 §4 D4: gọi migrate() hai lần ⇒ lần hai OK, vai không đổi; env APP_RUNTIME_ROLE dùng khi không truyền tham số, tham số thắng env', { skip, timeout: 60_000 }, async () => {
  assert.equal((await migrate({ CLL1_ROLE: ROLE })).code, 0);
  const again = await migrate({ CLL1_ROLE: ROLE });
  assert.equal(again.code, 0, again.out);
  assert.deepEqual(JSON.parse(again.line('RESULT')).applied, [], 'lần hai không áp migration nào');
  assert.equal((await roleRow(ROLE)).rolcanlogin, false);
  const viaEnv = await migrate({ APP_RUNTIME_ROLE: ROLE2 });
  assert.equal(viaEnv.code, 0, viaEnv.out);
  assert.equal((await roleRow(ROLE2))?.rolsuper, false, 'env APP_RUNTIME_ROLE tạo vai');
  const paramWins = await migrate({ APP_RUNTIME_ROLE: 'Env-Sai', CLL1_ROLE: ROLE });
  assert.equal(paramWins.code, 0, `tham số thắng env (env sai không được đọc): ${paramWins.out}`);
});

test('ADR-0013 vai đã có mà là superuser ⇒ dừng RUNTIME_ROLE_PRIVILEGED, không cấp quyền', { skip, timeout: 60_000 }, async () => {
  await q(`CREATE ROLE ${SUPER} NOLOGIN SUPERUSER`);
  const r = await migrate({ CLL1_ROLE: SUPER });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /ERROR RUNTIME_ROLE_PRIVILEGED: role "\w+" is superuser/);
});
