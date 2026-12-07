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
// [2026-12-07 08:57 AM Johnny Chu - Chu Hoàng Anh] ADR-0013 phụ lục A — ba vai cho ca cấp một lần: app thu quyền (RA), bản cài cũ chưa có quyền mặc định (ROLD), app tự đặt quyền mặc định kiểu open-ketoan 0032 (RKT)
const RA = `cll1_${HAU_TO || 'x'}_ra`;
const ROLD = `cll1_${HAU_TO || 'x'}_old`;
const RKT = `cll1_${HAU_TO || 'x'}_kt`;
const children = new Set();

async function q(text, values = []) {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try { return (await c.query(text, values)).rows; } finally { await c.end(); }
}
const dropRole = (r) => q(`DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${r}') THEN EXECUTE 'DROP OWNED BY ${r}'; EXECUTE 'DROP ROLE ${r}'; END IF; END $$`);
const roleRow = async (r) => (await q('SELECT rolcanlogin, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = $1', [r]))[0];

before(async () => {
  if (skip) return;
  for (const r of [ROLE, ROLE2, SUPER, RA, ROLD, RKT]) await dropRole(r);
  await q("INSERT INTO tenants (id, code, name) VALUES (9101, 'cll1', 'cll1') ON CONFLICT DO NOTHING");
  await q("INSERT INTO audit_logs (id, tenant_id, actor, action, object_type) VALUES (9101, 9101, 'cll1', 'thu', 'cll1') ON CONFLICT DO NOTHING");
});
after(async () => {
  for (const c of children) c.kill('SIGKILL');
  if (skip) return;
  for (const r of [ROLE, ROLE2, SUPER, RA, ROLD, RKT]) await dropRole(r).catch(() => {});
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

// [2026-12-07 08:57 AM Johnny Chu - Chu Hoàng Anh] ADR-0013 phụ lục A (§5 A.4) — cấp quyền MỘT LẦN, dấu là quyền mặc định; lần sau không GRANT lại ⇒ quyền app đã thu (bảng sổ, cột tiền, hàm SECURITY DEFINER) giữ nguyên.
const logs = (r) => r.out.split('\n').filter((l) => l.startsWith('LOG ')).map((l) => l.slice(4));
const GRANTED = /đã cấp quyền dữ liệu \+ quyền mặc định \(một lần\)/;
const SKIPPED = /đã có quyền mặc định — không cấp lại/;
const defAcl = async (r) => (await q(`SELECT EXISTS (SELECT 1 FROM pg_default_acl d JOIN pg_namespace n ON n.oid = d.defaclnamespace, aclexplode(d.defaclacl) a
    WHERE d.defaclrole = (SELECT oid FROM pg_roles WHERE rolname = current_user) AND d.defaclobjtype = 'r' AND n.nspname = 'public'
      AND a.grantee = (SELECT oid FROM pg_roles WHERE rolname = $1)) AS ok`, [r]))[0].ok;
const priv = async (r) => (await q(`SELECT has_table_privilege($1, 'cll1_ledger', 'DELETE') AS del, has_table_privilege($1, 'cll1_ledger', 'TRUNCATE') AS trunc,
    has_column_privilege($1, 'cll1_ledger', 'debit', 'UPDATE') AS upd_debit, has_column_privilege($1, 'cll1_ledger', 'status', 'UPDATE') AS upd_status,
    has_table_privilege($1, 'cll1_ledger', 'INSERT') AS ins, has_function_privilege($1, 'cll1_fill()', 'EXECUTE') AS exec`, [r]))[0];

test('ADR-0013 A.4 vai mới ⇒ cấp một lần + đặt quyền mặc định; bảng / hàm migration sau tạo tự có quyền; app thu quyền ⇒ migrate() lại KHÔNG trả quyền', { skip, timeout: 90_000 }, async () => {
  const first = await migrate({ CLL1_ROLE: RA });
  assert.equal(first.code, 0, first.out);
  assert.ok(logs(first).some((l) => GRANTED.test(l)), first.out);
  assert.equal(await defAcl(RA), true, 'có mục pg_default_acl trên bảng cho vai');
  // "migration sau" của app (cùng tài khoản): bảng sổ + hàm ghi giá vốn SECURITY DEFINER — quyền đến từ quyền mặc định, lõi không GRANT lại
  await q("CREATE TABLE cll1_ledger (id int, debit numeric(18,2), status text)");
  await q("CREATE FUNCTION cll1_fill() RETURNS int LANGUAGE sql SECURITY DEFINER AS 'SELECT 1'");
  assert.deepEqual(await priv(RA), { del: true, trunc: false, upd_debit: true, upd_status: true, ins: true, exec: true }, 'bảng / hàm mới có quyền nhờ quyền mặc định');
  // app thu quyền như open-ketoan 0086 / 0091
  await q(`REVOKE DELETE, TRUNCATE ON cll1_ledger FROM ${RA}`);
  await q(`REVOKE UPDATE ON cll1_ledger FROM ${RA}`);
  await q(`GRANT UPDATE (status) ON cll1_ledger TO ${RA}`);
  await q(`REVOKE ALL ON FUNCTION cll1_fill() FROM PUBLIC, ${RA}`);
  const again = await migrate({ CLL1_ROLE: RA });
  assert.equal(again.code, 0, again.out);
  assert.ok(logs(again).some((l) => SKIPPED.test(l)), again.out);
  assert.ok(!logs(again).some((l) => /CẢNH BÁO/.test(l)), `không bảng nào trống quyền: ${again.out}`);
  assert.deepEqual(await priv(RA), { del: false, trunc: false, upd_debit: false, upd_status: true, ins: true, exec: false }, 'quyền app đã thu vẫn bị thu sau migrate() lần hai');
});

test('ADR-0013 A.4 bản cài cũ (vai có sẵn, chưa có quyền mặc định) ⇒ lần đầu cấp + đặt dấu, lần sau không cấp lại', { skip, timeout: 90_000 }, async () => {
  await q(`CREATE ROLE ${ROLD} NOLOGIN`);
  await q(`GRANT SELECT ON audit_logs TO ${ROLD}`);
  assert.equal(await defAcl(ROLD), false);
  const first = await migrate({ CLL1_ROLE: ROLD });
  assert.equal(first.code, 0, first.out);
  assert.ok(logs(first).some((l) => GRANTED.test(l)), first.out);
  assert.equal(await defAcl(ROLD), true);
  assert.equal((await q("SELECT has_table_privilege($1, 'audit_logs', 'DELETE') AS ok", [ROLD]))[0].ok, true, 'bản cài cũ vẫn được cấp đủ như trước');
  const again = await migrate({ CLL1_ROLE: ROLD });
  assert.equal(again.code, 0, again.out);
  assert.ok(logs(again).some((l) => SKIPPED.test(l)), again.out);
});

test('ADR-0013 A.4 / A-D3 / A-D4 app tự đặt quyền mặc định trước (kiểu open-ketoan 0032) ⇒ lõi không cấp ngay lần đầu; bảng không có quyền nào ⇒ cảnh báo, không tự cấp', { skip, timeout: 90_000 }, async () => {
  await q(`CREATE ROLE ${RKT} NOLOGIN`);
  await q(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO ${RKT}`);
  const r = await migrate({ CLL1_ROLE: RKT });
  assert.equal(r.code, 0, r.out);
  assert.ok(logs(r).some((l) => SKIPPED.test(l)), r.out);
  assert.ok(!logs(r).some((l) => GRANTED.test(l)), r.out);
  const warn = logs(r).find((l) => /^CẢNH BÁO vai chạy/.test(l));
  assert.ok(warn && /audit_logs|tenants/.test(warn), `cảnh báo nêu bảng trống quyền: ${r.out}`);
  assert.equal((await q("SELECT has_table_privilege($1, 'audit_logs', 'SELECT, INSERT, UPDATE, DELETE') AS ok", [RKT]))[0].ok, false, 'lõi không tự cấp');
});
