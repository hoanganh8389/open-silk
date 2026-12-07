// [2026-12-08 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 — CLI / API / MCP chung thao tác, lỗi JSON, không cần SSH / root. Tiến trình thật, Postgres thật:
//   ① triển khai tại chỗ (vai migration): migrate plan / apply (--dry-run không áp), module install (--dry-run không ghi sổ), uninstall bị chặn / --dry-run không ghi;
//   ② app chạy production (tiến trình con); CLI từ xa CHỈ có địa chỉ + khoá / vé (không DATABASE_URL, không JWT_SECRET):
//      lệnh CLI = action lõi có đường HTTP + MCP (đối chiếu định nghĩa action); kết quả = REST; ghi qua CLI thấy ở REST và ngược lại;
//      lỗi: cùng mã với REST cho cùng yêu cầu (thiếu quyền, kiểm đầu vào, không có module, tắt module đang được cần, khoá sai), mã thoát 1; dùng sai ⇒ 2;
//   ③ lệnh của app cắm vào CLI (ADR-0014 D3); không ghi đè lệnh lõi.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync, cpSync, rmSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { csdlTrong, skip, tenCsdl } from '../../platform/test/_csdl.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(HERE, 'fixtures', 'app');
const BIN = path.join(HERE, '..', 'bin', 'bizcity.mjs');
const PKG = JSON.parse(readFileSync(path.join(HERE, '..', 'package.json'), 'utf8'));
const JWT_SECRET = 'at35-'.padEnd(48, 's');
const RUNTIME_ROLE = tenCsdl('at35_app'); // vai của cả cụm Postgres dùng chung ⇒ mang hậu tố worktree như tên CSDL (L-190)

let url, env, child, base, apiKey, token;
const q = async (sql, params = []) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(sql, params)).rows; } finally { await c.end(); } };
const freePort = () => new Promise((ok) => { const s = netServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

/** Chạy CLI như người vận hành: tiến trình riêng, `--json`, đọc MỘT dòng JSON. */
function cli(args, extraEnv = {}, { json = true, cwd = APP, baseEnv = env } = {}) {
  const r = spawnSync(process.execPath, [BIN, ...args, ...(json ? ['--json'] : [])], { cwd, env: { ...baseEnv, ...extraEnv }, encoding: 'utf8', timeout: 120_000 });
  let res = null;
  if (json) { const line = r.stdout.trim().split('\n').pop(); try { res = JSON.parse(line); } catch { res = null; } }
  return { status: r.status, res, out: r.stdout, err: r.stderr };
}
/** Môi trường máy người vận hành: KHÔNG có CSDL / bí mật của app. */
const remoteEnv = () => {
  const e = { ...process.env, BIZCITY_SERVER: base };
  for (const k of ['DATABASE_URL', 'TEST_DATABASE_URL', 'JWT_SECRET', 'DB_SET_ROLE', 'BIZCITY_API_KEY', 'BIZCITY_TOKEN']) delete e[k];
  return e;
};
const rest = async (method, p, { key, bearer, body } = {}) => {
  const headers = { accept: 'application/json', ...(key ? { 'x-api-key': key } : {}), ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) };
  const r = await fetch(base + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
};

before(async () => {
  if (skip) return;
  url = await csdlTrong('oc_t_at35_cli');
  env = { ...process.env, DATABASE_URL: url, NODE_ENV: 'production', OTEL_SDK_DISABLED: 'true', JWT_SECRET };
  for (const k of ['DB_SET_ROLE', 'METRICS_TOKEN', 'BIZCITY_SERVER', 'BIZCITY_API_KEY', 'BIZCITY_TOKEN']) delete env[k];
  env.APP_RUNTIME_ROLE = RUNTIME_ROLE; // migrate apply tạo vai chạy không đặc quyền + cấp DML (ADR-0013); app chạy bằng vai đó — readiness production đòi
});
after(async () => { if (child && child.exitCode === null) { child.kill(); await new Promise((ok) => child.on('exit', ok)); } });

test('AT-35 ① triển khai tại chỗ: migrate plan / apply, module install / uninstall; --dry-run không ghi; lỗi có mã', { skip, timeout: 300_000 }, async () => {
  // thiếu DATABASE_URL ⇒ lỗi có mã của lõi, không chạm CSDL mặc định
  const noDb = cli(['migrate', 'plan'], { DATABASE_URL: '' });
  assert.equal(noDb.status, 1, noDb.out + noDb.err);
  assert.equal(noDb.res.ok, false); assert.equal(noDb.res.error.code, 'UAR_CONFIG_MISSING'); assert.deepEqual(noDb.res.error.details, ['DATABASE_URL']); assert.ok(noDb.res.error.remedy);

  const plan = cli(['migrate', 'plan']);
  assert.equal(plan.status, 0, plan.out + plan.err);
  assert.ok(plan.res.data.pending.some((f) => f.includes('0100_cli_fixture')), 'migration của app có trong kế hoạch');
  assert.ok(plan.res.data.pending.length > 1, 'cả migration lõi');
  const dry = cli(['migrate', 'apply', '--dry-run']);
  assert.equal(dry.status, 0); assert.equal(dry.res.data.dryRun, true); assert.deepEqual(dry.res.data.pending, plan.res.data.pending);
  assert.deepEqual(cli(['migrate', 'plan']).res.data.pending, plan.res.data.pending, '--dry-run không áp gì');
  const apply = cli(['migrate', 'apply']);
  assert.equal(apply.status, 0, apply.out + apply.err);
  assert.equal(apply.res.data.applied.length, plan.res.data.pending.length);
  assert.deepEqual(cli(['migrate', 'plan']).res.data.pending, []);

  const reg = async () => (await q('SELECT key, status FROM module_registry ORDER BY key')).map((r) => `${r.key}:${r.status}`);
  const idry = cli(['module', 'install', '--dry-run', '--by', 'at35']);
  assert.equal(idry.status, 0, idry.out + idry.err);
  assert.deepEqual(idry.res.data.planned, [{ key: 'hello', step: 'install' }, { key: 'greet', step: 'install' }]);
  assert.deepEqual(await reg(), [], '--dry-run không ghi sổ');
  const ins = cli(['module', 'install', '--by', 'at35']);
  assert.equal(ins.status, 0, ins.out + ins.err);
  assert.deepEqual(ins.res.data.installed, ['hello', 'greet']);
  assert.deepEqual(cli(['module', 'install', '--by', 'at35']).res.data.unchanged, ['hello', 'greet'], 'cài lại = unchanged');
  assert.deepEqual(cli(['module', 'install', '--dry-run']).res.data.planned, [{ key: 'hello', step: 'unchanged' }, { key: 'greet', step: 'unchanged' }]);

  const blocked = cli(['module', 'uninstall', 'hello', '--dry-run']);
  assert.equal(blocked.status, 1, 'gỡ module đang được cần ⇒ không đạt');
  assert.equal(blocked.res.error.code, 'CLI_OPERATION_FAILED');
  assert.deepEqual(blocked.res.error.details.blocked, [{ key: 'hello', by: ['greet'] }]);
  assert.match(blocked.res.error.message, /UAR_MODULE_BLOCKED/);
  const udry = cli(['module', 'uninstall', 'greet', 'hello', '--dry-run']);
  assert.equal(udry.status, 0, udry.out + udry.err);
  assert.deepEqual(udry.res.data.planned, ['greet', 'hello'], 'gỡ cùng lượt: module cần nó gỡ trước');
  assert.deepEqual(await reg(), ['greet:active', 'hello:active'], '--dry-run không ghi sổ');

  const bad = cli(['module', 'uninstall']);
  assert.equal(bad.status, 2); assert.equal(bad.res.error.code, 'CLI_USAGE');
  const noApp = cli(['migrate', 'plan'], {}, { cwd: tmpdir() });
  assert.equal(noApp.status, 2); assert.equal(noApp.res.error.code, 'CLI_APP_NOT_FOUND');
});

test('AT-35 ② từ xa: lệnh CLI = action lõi của REST + MCP; cùng kết quả, cùng mã lỗi; không cần CSDL / bí mật / SSH', { skip, timeout: 300_000 }, async () => {
  // app chạy production (đã migrate + cài ở ①)
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['main.mjs'], { cwd: APP, env: { ...env, PORT: String(port), DB_SET_ROLE: RUNTIME_ROLE } });
  let log = ''; child.stdout.on('data', (b) => { log += b; }); child.stderr.on('data', (b) => { log += b; });
  for (let i = 0; i < 1500 && !/READY/.test(log) && child.exitCode === null; i += 1) await new Promise((ok) => setTimeout(ok, 20));
  assert.match(log, /READY/, log.slice(-1500));

  // người vận hành: một đơn vị, khoá API chỉ đọc, vé phiên của chủ đơn vị
  const [{ id: tid }] = await q("INSERT INTO tenants (id, code, name) VALUES (3501, 'at35', 'AT-35') RETURNING id");
  await q("INSERT INTO users (id, tenant_id, email, full_name, password_hash, role) VALUES (3501, $1, 'chu@at35.vn', 'Chủ', 'x', 'owner')", [tid]);
  apiKey = `kt_${randomBytes(24).toString('base64url')}`;
  await q("INSERT INTO api_keys (id, tenant_id, name, key_prefix, key_hash, scopes) VALUES (3501, $1, 'at35', $2, $3, ARRAY['reports:read'])", [tid, apiKey.slice(0, 10), createHash('sha256').update(apiKey).digest('hex')]);
  const mint = spawnSync(process.execPath, ['--input-type=module', '-e',
    "const { signSession } = await import('@bizcity/platform/core/security/tokens'); process.stdout.write(await signSession({ sub: '3501', tid: String(process.argv[1]), role: 'owner', name: 'Chủ' }));", String(tid)],
  { cwd: path.join(HERE, '..'), env, encoding: 'utf8' });
  assert.equal(mint.status, 0, mint.stderr); token = mint.stdout.trim();
  const op = remoteEnv();
  const asKey = { BIZCITY_API_KEY: apiKey }; const asOwner = { BIZCITY_TOKEN: token };
  assert.equal(op.DATABASE_URL, undefined); assert.equal(op.JWT_SECRET, undefined);

  // cùng thao tác: lệnh từ xa của CLI ⇒ đúng action lõi, đúng đường HTTP của action, action mở cho MCP
  const { REMOTE_ACTIONS } = await import('../src/cli.mjs');
  const defs = spawnSync(process.execPath, ['--input-type=module', '-e',
    "const L = await import('@bizcity/platform/core/module-lifecycle'); process.stdout.write(JSON.stringify(L.MODULE_ACTIONS.map((a) => ({ id: a.id, http: a.expose.http, mcp: a.expose.mcp, ai: a.expose.ai }))));"],
  { cwd: path.join(HERE, '..'), env, encoding: 'utf8' });
  assert.equal(defs.status, 0, defs.stderr);
  const byId = new Map(JSON.parse(defs.stdout).map((a) => [a.id, a]));
  for (const [cmd, r] of Object.entries(REMOTE_ACTIONS)) {
    const a = byId.get(r.action);
    assert.ok(a, `${cmd} ⇒ ${r.action} là action lõi`);
    assert.equal(a.http.method, r.method, `${cmd}: cùng phương thức`);
    assert.equal(a.http.path, r.path(':key').replace('%3Akey', ':key'), `${cmd}: cùng đường`);
    assert.equal(a.mcp, true, `${r.action} mở cho MCP`);
  }

  // trạng thái
  const st = cli(['status'], {}, { baseEnv: op });
  assert.equal(st.status, 0, st.out + st.err);
  // đăng nhập vai quản trị của máy thử rồi DB_SET_ROLE xuống ⇒ production cảnh báo UAR_ROLE_PRIVILEGED (warn ⇒ DEGRADED, vẫn nhận việc)
  assert.equal(st.res.data.ok, true); assert.ok(['READY', 'DEGRADED'].includes(st.res.data.state), st.res.data.state); assert.equal(st.res.data.checks.schema, 'pass'); assert.equal(st.res.data.checks.modules, 'pass');

  // đọc: CLI = REST
  const list = cli(['module', 'list'], asKey, { baseEnv: op });
  assert.equal(list.status, 0, list.out + list.err);
  assert.equal(list.res.data.action, 'core.module.list');
  const r1 = await rest('GET', '/api/v1/modules', { key: apiKey });
  assert.equal(r1.status, 200);
  assert.deepEqual(list.res.data.modules, r1.json.data.modules, 'CLI và REST trả cùng dữ liệu');
  assert.deepEqual(list.res.data.modules.map((m) => [m.key, m.enabled, m.installed]), [['greet', true, '1.0.0'], ['hello', true, '1.0.0']]);
  const human = cli(['module', 'list'], asKey, { json: false, baseEnv: op });
  assert.equal(human.status, 0); assert.match(human.out, /● hello/); assert.match(human.out, /needed by greet/);

  // lỗi: CÙNG mã / trạng thái với REST cho cùng yêu cầu
  const same = async (args, who, method, p, opts, why) => {
    const c = cli(args, who, { baseEnv: op });
    const r = await rest(method, p, opts);
    assert.equal(c.status, 1, `${why}: mã thoát 1 — ${c.out}${c.err}`);
    assert.equal(c.res.ok, false);
    assert.ok(r.status >= 400 && r.json?.error?.code, `${why}: REST cũng lỗi (${r.status})`);
    assert.equal(c.res.error.code, r.json.error.code, `${why}: cùng mã lỗi`);
    assert.equal(c.res.error.details.status, r.status, `${why}: cùng trạng thái HTTP`);
    assert.ok(c.res.error.message, `${why}: có thông điệp`);
    return c.res.error.code;
  };
  const forbidden = await same(['module', 'disable', 'greet', '--reason', 'bao tri'], asKey, 'POST', '/api/v1/modules/greet/disable', { key: apiKey, body: { reason: 'bao tri' } }, 'khoá chỉ đọc ghi');
  const invalid = await same(['module', 'disable', 'greet'], asOwner, 'POST', '/api/v1/modules/greet/disable', { bearer: token, body: { reason: '' } }, 'thiếu lý do');
  const notFound = await same(['module', 'enable', 'khong-co', '--reason', 'thu xem'], asOwner, 'POST', '/api/v1/modules/khong-co/enable', { bearer: token, body: { reason: 'thu xem' } }, 'module không có');
  const needed = await same(['module', 'disable', 'hello', '--reason', 'bao tri'], asOwner, 'POST', '/api/v1/modules/hello/disable', { bearer: token, body: { reason: 'bao tri' } }, 'tắt module đang được cần');
  const unauth = await same(['module', 'list'], { BIZCITY_API_KEY: `kt_${'x'.repeat(32)}` }, 'GET', '/api/v1/modules', { key: `kt_${'x'.repeat(32)}` }, 'khoá sai');
  assert.equal(new Set([forbidden, invalid, notFound, unauth]).size, 4, `mỗi loại lỗi một mã: ${[forbidden, invalid, notFound, needed, unauth]}`);
  const enabledNow = (await rest('GET', '/api/v1/modules', { key: apiKey })).json.data.modules.map((m) => [m.key, m.enabled]);
  assert.deepEqual(enabledNow, [['greet', true], ['hello', true]], 'các yêu cầu lỗi không đổi gì');

  // ghi: --dry-run không gửi; CLI tắt ⇒ REST thấy; REST bật ⇒ CLI thấy
  const dd = cli(['module', 'disable', 'greet', '--reason', 'bao tri', '--dry-run'], asOwner, { baseEnv: op });
  assert.equal(dd.status, 0); assert.deepEqual(dd.res.data, { action: 'core.module.disable', dryRun: true, request: { method: 'POST', path: '/api/v1/modules/greet/disable', body: { reason: 'bao tri' } } });
  assert.equal((await rest('GET', '/api/v1/modules', { key: apiKey })).json.data.modules.find((m) => m.key === 'greet').enabled, true, '--dry-run không gửi');
  const off = cli(['module', 'disable', 'greet', '--reason', 'bao tri'], asOwner, { baseEnv: op });
  assert.equal(off.status, 0, off.out + off.err);
  assert.deepEqual(off.res.data, { action: 'core.module.disable', key: 'greet', enabled: false });
  assert.equal((await rest('GET', '/api/v1/modules', { key: apiKey })).json.data.modules.find((m) => m.key === 'greet').enabled, false, 'REST thấy thay đổi của CLI');
  assert.notEqual((await rest('GET', '/api/v1/greet/ping', { key: apiKey })).status, 200, 'module đã tắt không trả lời');
  const on = await rest('POST', '/api/v1/modules/greet/enable', { bearer: token, body: { reason: 'xong bao tri' } });
  assert.equal(on.status, 200, JSON.stringify(on.json));
  assert.equal(cli(['module', 'list'], asKey, { baseEnv: op }).res.data.modules.find((m) => m.key === 'greet').enabled, true, 'CLI thấy thay đổi của REST');
  const audit = await q("SELECT count(*)::int AS n FROM tenant_modules WHERE module_key = 'greet'");
  assert.ok(audit[0].n >= 1, 'bật / tắt ghi vào sổ đơn vị như REST');

  // dùng sai ⇒ 2; không tới được ⇒ 1
  for (const [args, extra, why] of [[['module', 'enable'], asOwner, 'thiếu khoá module'], [['module', 'list'], { BIZCITY_SERVER: '' }, 'thiếu địa chỉ'], [['module', 'frobnicate'], {}, 'lệnh lạ'], [['module', 'list', '--url'], {}, 'cờ thiếu giá trị']]) {
    const r = cli(args, extra, { baseEnv: op });
    assert.equal(r.status, 2, `${why}: ${r.out}${r.err}`); assert.equal(r.res.error.code, 'CLI_USAGE', why);
  }
  const dead = await freePort();
  const down = cli(['module', 'list', '--url', `http://127.0.0.1:${dead}`], asKey, { baseEnv: op });
  assert.equal(down.status, 1); assert.equal(down.res.error.code, 'CLI_SERVER_UNREACHABLE'); assert.ok(down.res.error.remedy);
  assert.equal(spawnSync(process.execPath, [BIN], { encoding: 'utf8' }).status, 2, 'không lệnh ⇒ in hướng dẫn, thoát 2');
  assert.equal(spawnSync(process.execPath, [BIN, 'help'], { encoding: 'utf8' }).status, 0);
  assert.equal(PKG.bin.opensilk, PKG.bin.bizcity, 'opensilk là alias cùng lệnh');
});

test('AT-35 ③ lệnh của app cắm vào CLI lõi (ADR-0014 D3); không ghi đè lệnh lõi', { timeout: 60_000 }, async () => {
  const ok = cli(['hello', 'say', 'xin', 'chao'], {}, { baseEnv: { ...process.env } });
  assert.equal(ok.status, 0, ok.out + ok.err);
  assert.deepEqual(ok.res, { ok: true, command: 'hello say', data: { said: 'xin chao', app: APP } });
  const empty = cli(['hello', 'say'], {}, { baseEnv: { ...process.env } });
  assert.equal(empty.status, 1); assert.deepEqual(empty.res.error, { code: 'HELLO_EMPTY', message: 'nothing to say', remedy: 'bizcity hello say <words>' });
  // app khai lệnh trùng lệnh lõi ⇒ dùng sai, không chạy
  const tmp = mkdtempSync(path.join(tmpdir(), 'oc-at35-'));
  try {
    cpSync(APP, tmp, { recursive: true });
    writeFileSync(path.join(tmp, 'bizcity.cli.mjs'), "export const commands = { 'module': { run: async () => ({ hijacked: true }) } };\n");
    const r = cli(['module', 'frobnicate'], {}, { cwd: tmp, baseEnv: { ...process.env } });
    assert.equal(r.status, 2, r.out + r.err); assert.equal(r.res.error.code, 'CLI_USAGE'); assert.match(r.res.error.message, /shadows a core command/);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});
