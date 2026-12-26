// [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-AT-23 (ADR-0015) — SelfFix của Runner, tiến trình thật, Postgres thật, app chạy production:
//   chạy thử (plan) không đổi gì + có bằng chứng; F1 áp ⇒ kiểm lại độc lập VERIFIED + bằng chứng; áp lại ⇒ STALE;
//   kế hoạch bị sửa ⇒ BLOCKED; kế hoạch của đơn vị khác ⇒ FORBIDDEN; thiếu quyền ⇒ bị từ chối; khoá CSDL đang giữ (bản app khác) ⇒ BLOCKED;
//   F2 lập được kế hoạch, áp ⇒ BLOCKED, recipe không chạy; CLI `bizcity repair` = cùng action, cùng mã lỗi với REST, thoát 1 khi không VERIFIED.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { csdlTrong, skip, tenCsdl } from '../../platform/test/_csdl.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(HERE, 'fixtures', 'app');
const BIN = path.join(HERE, '..', 'bin', 'bizcity.mjs');
const RUNTIME_ROLE = tenCsdl('at23_app'); // vai của cả cụm ⇒ hậu tố worktree (L-190)
const CHECK = 'MODULES_CACHE_FRESH';
const F1 = 'core.modules.refresh-disabled-cache';
const F2 = 'fixture.modules.rewrite-settings';

let url, env, child, base, T1, T2, owner1, owner2, readKey, tmp;
const q = async (sql, params = []) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(sql, params)).rows; } finally { await c.end(); } };
const freePort = () => new Promise((ok) => { const s = netServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
function cli(args, extra = {}, { json = true, baseEnv = env } = {}) {
  const r = spawnSync(process.execPath, [BIN, ...args, ...(json ? ['--json'] : [])], { cwd: tmp, env: { ...baseEnv, ...extra }, encoding: 'utf8', timeout: 120_000 });
  let res = null; if (json) { try { res = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { res = null; } }
  return { status: r.status, res, out: r.stdout, err: r.stderr };
}
const remoteEnv = () => { const e = { ...process.env, BIZCITY_SERVER: base }; for (const k of ['DATABASE_URL', 'TEST_DATABASE_URL', 'JWT_SECRET', 'DB_SET_ROLE', 'BIZCITY_API_KEY', 'BIZCITY_TOKEN']) delete e[k]; return e; };
const rest = async (method, p, { bearer, key, body } = {}) => {
  const r = await fetch(base + p, { method, headers: { accept: 'application/json', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...(key ? { 'x-api-key': key } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const mint = (tid, uid) => {
  const r = spawnSync(process.execPath, ['--input-type=module', '-e',
    "const { signSession } = await import('@bizcity/platform/core/security/tokens'); process.stdout.write(await signSession({ sub: process.argv[1], tid: process.argv[2], role: 'owner', name: 'Chủ' }));", String(uid), String(tid)],
  { cwd: path.join(HERE, '..'), env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr); return r.stdout.trim();
};
/** Đệm "phân hệ tắt" của đơn vị trong tiến trình app ấm (một yêu cầu tới module greet), rồi đổi CSDL NGOÀI đường chính ⇒ đệm lệch CSDL đúng ở `greet`. */
const makeStale = async (tid, bearer) => {
  // bật lại bằng đường chính (xoá đệm sau commit), làm ấm đệm, rồi tắt bằng SQL tay — đệm của tiến trình còn nói "bật"
  const on = await rest('POST', '/api/v1/modules/greet/enable', { bearer, body: { reason: 'AT-23: đặt lại' } });
  assert.equal(on.status, 200, JSON.stringify(on.json));
  assert.equal((await rest('GET', '/api/v1/greet/ping', { bearer })).status, 200, 'đệm ấm: greet đang bật');
  await q("UPDATE tenant_modules SET enabled = false, changed_by = 'sql-tay', reason = 'AT-23: đổi ngoài setModuleEnabled' WHERE tenant_id = $1 AND module_key = 'greet'", [tid]);
};
const evidence = async (action) => (await q("SELECT action, after_data -> 'notes' -> 'repair' AS repair FROM audit_logs WHERE action = $1 ORDER BY id", [action]));

let port;
/** Chạy app production bằng vai chạy (cổng `port`), có thêm một recipe F2 của app. [2026-12-26 03:17 PM Johnny Chu - Chu Hoàng Anh] FP-03-GAP: tách ra để ca ③ khởi động lại tiến trình (bộ nhớ trống). */
async function startApp() {
  child = spawn(process.execPath, ['main.mjs'], { cwd: APP, env: { ...env, PORT: String(port), DB_SET_ROLE: RUNTIME_ROLE, CLI_FIXTURE_F2_RECIPE: '1' } });
  let log = ''; child.stdout.on('data', (b) => { log += b; }); child.stderr.on('data', (b) => { log += b; });
  for (let i = 0; i < 1500 && !/READY/.test(log) && child.exitCode === null; i += 1) await new Promise((ok) => setTimeout(ok, 20));
  assert.match(log, /READY/, log.slice(-1500));
}
before(async () => {
  if (skip) return;
  url = await csdlTrong('oc_t_at23_repair');
  env = { ...process.env, DATABASE_URL: url, NODE_ENV: 'production', OTEL_SDK_DISABLED: 'true', JWT_SECRET: 'at23-'.padEnd(48, 'r'), APP_RUNTIME_ROLE: RUNTIME_ROLE, INSTALLED_BY: 'at23' };
  for (const k of ['DB_SET_ROLE', 'METRICS_TOKEN', 'BIZCITY_SERVER', 'BIZCITY_API_KEY', 'BIZCITY_TOKEN']) delete env[k];
  tmp = mkdtempSync(path.join(HERE, '.tmp-at23-'));
  // dựng app: migrate + cài bằng CLI (vai migration), rồi chạy production bằng vai chạy, có thêm một recipe F2 của app
  for (const args of [['migrate', 'apply', '--app', APP], ['module', 'install', '--app', APP]]) { const r = cli(args); assert.equal(r.status, 0, r.out + r.err); }
  port = await freePort(); base = `http://127.0.0.1:${port}`;
  await startApp();
  [{ id: T1 }] = await q("INSERT INTO tenants (id, code, name) VALUES (2301, 'at23a', 'AT-23 A') RETURNING id");
  [{ id: T2 }] = await q("INSERT INTO tenants (id, code, name) VALUES (2302, 'at23b', 'AT-23 B') RETURNING id");
  await q("INSERT INTO users (id, tenant_id, email, full_name, password_hash, role) VALUES (2301, $1, 'a@at23.vn', 'A', 'x', 'owner'), (2302, $2, 'b@at23.vn', 'B', 'x', 'owner')", [T1, T2]);
  owner1 = mint(T1, 2301); owner2 = mint(T2, 2302);
  readKey = `kt_${randomBytes(24).toString('base64url')}`;
  await q("INSERT INTO api_keys (id, tenant_id, name, key_prefix, key_hash, scopes) VALUES (2301, $1, 'at23', $2, $3, ARRAY['reports:read'])", [T1, readKey.slice(0, 10), createHash('sha256').update(readKey).digest('hex')]);
});
after(async () => {
  if (child && child.exitCode === null) { child.kill(); await new Promise((ok) => child.on('exit', ok)); }
  if (tmp) rmSync(tmp, { recursive: true, force: true });
});

test('AT-23 ① chạy thử không đổi gì · F1 áp ⇒ VERIFIED · áp lại ⇒ STALE · có bằng chứng; CLI = REST', { skip, timeout: 300_000 }, async () => {
  const op = { ...remoteEnv(), BIZCITY_TOKEN: owner1 };
  const list = cli(['repair', 'list'], {}, { baseEnv: op });
  assert.equal(list.status, 0, list.out + list.err);
  const viaRest = await rest('GET', '/api/v1/system/repair/recipes', { bearer: owner1 });
  assert.equal(viaRest.status, 200);
  assert.deepEqual(list.res.data.recipes, viaRest.json.data.recipes, 'CLI = REST');
  assert.deepEqual(list.res.data.recipes.map((r) => [r.id, r.risk]), [[F1, 'F1'], [F2, 'F2']]);

  await makeStale(T1, owner1);
  const before = await evidence('core.repair.plan');
  const plan = cli(['repair', 'plan', CHECK, '--recipe', F1, '--out', 'plan.json'], {}, { baseEnv: op });
  assert.equal(plan.status, 0, plan.out + plan.err);
  const d = plan.res.data;
  assert.deepEqual([d.action, d.state, d.plan.recipeId, d.plan.risk, d.plan.tenantId, d.plan.before.sample, d.mutates, d.recheck, d.applicable],
    ['core.repair.plan', 'PLAN_CREATED', F1, 'F1', String(T1), ['greet'], ['cache:core.modules.disabled'], CHECK, true]);
  assert.match(d.instance, /:\d+$/);
  assert.equal((await rest('GET', '/api/v1/greet/ping', { bearer: owner1 })).status, 200, 'chạy thử không đổi gì: đệm vẫn lệch, greet vẫn trả lời');
  assert.equal((await evidence('core.repair.plan')).length, before.length + 1, 'lập kế hoạch có bằng chứng');
  assert.deepEqual(JSON.parse(readFileSync(path.join(tmp, 'plan.json'), 'utf8')), d.plan, '--out ghi đúng kế hoạch');

  const applied = cli(['repair', 'apply', 'plan.json'], {}, { baseEnv: op });
  assert.equal(applied.status, 0, applied.out + applied.err);
  assert.deepEqual([applied.res.data.state, applied.res.data.applied, applied.res.data.before.sample, applied.res.data.after.count], ['VERIFIED', true, ['greet'], 0]);
  assert.notEqual((await rest('GET', '/api/v1/greet/ping', { bearer: owner1 })).status, 200, 'sau khi sửa: tiến trình thấy greet đã tắt như CSDL');
  const ev = await evidence('core.repair.apply');
  assert.deepEqual([ev.at(-1)?.repair?.state, ev.at(-1)?.repair?.applied, ev.at(-1)?.repair?.after?.count], ['VERIFIED', true, 0], 'kết quả áp nằm trong bằng chứng (chuỗi băm)');
  assert.equal((await evidence('core.repair.plan')).at(-1).repair.state, 'PLAN_CREATED');

  const again = cli(['repair', 'apply', 'plan.json'], {}, { baseEnv: op });
  assert.equal(again.status, 1, 'áp lại ⇒ không VERIFIED ⇒ thoát 1');
  assert.equal(again.res.error.code, 'CLI_OPERATION_FAILED');
  assert.equal(again.res.error.details.state, 'STALE'); assert.equal(again.res.error.details.applied, false); assert.match(again.res.error.details.reason, /lỗi không còn/);

  // không có gì để sửa / không có recipe
  const clean = cli(['repair', 'plan', CHECK, '--recipe', F1], {}, { baseEnv: op });
  assert.equal(clean.status, 0); assert.equal(clean.res.data.state, 'NOTHING_TO_FIX');
  const none = cli(['repair', 'plan', 'NO_SUCH_CHECK'], {}, { baseEnv: op });
  assert.equal(none.status, 1); assert.equal(none.res.error.details.state, 'NO_RECIPE');
  const two = cli(['repair', 'plan', CHECK], {}, { baseEnv: op });
  assert.equal(two.res.error.details.state, 'NO_RECIPE'); assert.match(two.res.error.details.reason, /chỉ rõ recipeId/);
});

test('AT-23 ② bị chặn: kế hoạch bị sửa · đơn vị khác · thiếu quyền · khoá CSDL đang giữ · F2 chỉ lập kế hoạch', { skip, timeout: 300_000 }, async () => {
  const op = { ...remoteEnv(), BIZCITY_TOKEN: owner1 };
  const planOf = async (recipeId) => { await makeStale(T1, owner1); const r = await rest('POST', '/api/v1/system/repair/plan', { bearer: owner1, body: { check: CHECK, recipeId } }); assert.equal(r.status, 200, JSON.stringify(r.json)); return r.json.data; };

  // kế hoạch bị sửa sau khi lập (kéo dài hạn) ⇒ chữ ký không khớp ⇒ BLOCKED, không áp
  const p = (await planOf(F1)).plan;
  const forged = { ...p, expiresAt: new Date(Date.now() + 86_400_000).toISOString() };
  writeFileSync(path.join(tmp, 'forged.json'), JSON.stringify(forged));
  const f = cli(['repair', 'apply', 'forged.json'], {}, { baseEnv: op });
  assert.equal(f.status, 1); assert.equal(f.res.error.details.state, 'BLOCKED'); assert.match(f.res.error.details.reason, /băm không khớp/);
  assert.equal((await rest('GET', '/api/v1/greet/ping', { bearer: owner1 })).status, 200, 'bị chặn ⇒ đệm không đổi');
  // người gọi tự tính lại băm (sha256 trần trên đúng các trường) — không có khoá máy chủ ⇒ vẫn BLOCKED
  const { hash: _h, ...body } = forged;
  const rehashed = { ...forged, hash: createHash('sha256').update(JSON.stringify([body.planId, body.recipeId, body.recipeVersion, body.risk, body.checkCode, body.layer, body.tenantId, body.before, body.createdAt, body.expiresAt])).digest('hex') };
  const rh = await rest('POST', '/api/v1/system/repair/apply', { bearer: owner1, body: { plan: rehashed } });
  assert.equal(rh.json.data.state, 'BLOCKED', 'băm tự tính không qua được chữ ký HMAC'); assert.equal(rh.json.data.applied, false);
  // sửa đơn vị (B lấy kế hoạch của A, đổi tenantId thành của mình) / sửa recipe ⇒ chữ ký không khớp ⇒ BLOCKED
  const asB = await rest('POST', '/api/v1/system/repair/apply', { bearer: owner2, body: { plan: { ...p, tenantId: String(T2) } } });
  assert.deepEqual([asB.status, asB.json.data.state, asB.json.data.applied], [200, 'BLOCKED', false]); assert.match(asB.json.data.reason, /băm không khớp/);
  const otherRecipe = await rest('POST', '/api/v1/system/repair/apply', { bearer: owner1, body: { plan: { ...p, recipeId: F2, risk: 'F2' } } });
  assert.deepEqual([otherRecipe.json.data.state, otherRecipe.json.data.applied], ['BLOCKED', false]); assert.match(otherRecipe.json.data.reason, /băm không khớp/);

  // kế hoạch của đơn vị khác: chủ đơn vị B áp kế hoạch của A ⇒ FORBIDDEN, cùng mã ở CLI và REST
  const other = await rest('POST', '/api/v1/system/repair/apply', { bearer: owner2, body: { plan: p } });
  assert.equal(other.status, 403); assert.equal(other.json.error.code, 'FORBIDDEN');
  writeFileSync(path.join(tmp, 'p.json'), JSON.stringify(p));
  const otherCli = cli(['repair', 'apply', 'p.json'], {}, { baseEnv: { ...remoteEnv(), BIZCITY_TOKEN: owner2 } });
  assert.equal(otherCli.status, 1); assert.equal(otherCli.res.error.code, other.json.error.code); assert.equal(otherCli.res.error.details.status, 403);

  // thiếu quyền (khoá API chỉ đọc báo cáo) ⇒ cùng mã ở REST và CLI
  const noPerm = await rest('POST', '/api/v1/system/repair/plan', { key: readKey, body: { check: CHECK } });
  assert.equal(noPerm.status, 403);
  const noPermCli = cli(['repair', 'plan', CHECK], {}, { baseEnv: { ...remoteEnv(), BIZCITY_API_KEY: readKey } });
  assert.equal(noPermCli.status, 1); assert.equal(noPermCli.res.error.code, noPerm.json.error.code);

  // khoá CSDL theo (phép kiểm, đơn vị) đang bị giữ — như một bản app khác đang áp ⇒ BLOCKED, không áp
  const holder = new pg.Client({ connectionString: url }); await holder.connect();
  try {
    await holder.query('BEGIN');
    await holder.query("SELECT pg_advisory_xact_lock(hashtext('bizcity.repair'), hashtext($1))", [`${CHECK}\u0001${T1}`]);
    const locked = await rest('POST', '/api/v1/system/repair/apply', { bearer: owner1, body: { plan: p } });
    assert.equal(locked.status, 200); assert.equal(locked.json.data.state, 'BLOCKED'); assert.match(locked.json.data.reason, /bản app khác/); assert.equal(locked.json.data.applied, false);
  } finally { await holder.query('ROLLBACK').catch(() => {}); await holder.end(); }
  const free = await rest('POST', '/api/v1/system/repair/apply', { bearer: owner1, body: { plan: p } });
  assert.equal(free.json.data.state, 'VERIFIED', 'nhả khoá ⇒ áp được');

  // F2: lập được kế hoạch (chủ thấy sẽ đổi gì), áp ⇒ BLOCKED, recipe KHÔNG chạy (nó ném nếu bị gọi)
  const hi = await planOf(F2);
  assert.deepEqual([hi.state, hi.plan.risk, hi.mutates, hi.applicable], ['PLAN_CREATED', 'F2', ['settings:tenant_modules'], false]);
  writeFileSync(path.join(tmp, 'f2.json'), JSON.stringify(hi.plan));
  const f2 = cli(['repair', 'apply', 'f2.json'], {}, { baseEnv: op });
  assert.equal(f2.status, 1); assert.equal(f2.res.error.details.state, 'BLOCKED'); assert.match(f2.res.error.details.reason, /F2 cần duyệt riêng/); assert.equal(f2.res.error.details.applied, false);

  // dùng sai ⇒ 2
  for (const args of [['repair', 'plan'], ['repair', 'apply'], ['repair', 'apply', 'missing.json'], ['repair', 'list', 'x']]) {
    const r = cli(args, {}, { baseEnv: op });
    assert.equal(r.status, 2, args.join(' ')); assert.equal(r.res.error.code, 'CLI_USAGE');
  }
  const dry = cli(['repair', 'apply', 'f2.json', '--dry-run'], {}, { baseEnv: op });
  assert.equal(dry.status, 0); assert.deepEqual([dry.res.data.dryRun, dry.res.data.request.path], [true, '/api/v1/system/repair/apply']);
});

// [2026-12-26 03:17 PM Johnny Chu - Chu Hoàng Anh] FP-03-GAP (STAB FP-03) — kế hoạch dùng một lần, GIỮA các bản app: tiến trình mới (bộ nhớ trống), chỗ lệch giống hệt quay lại ⇒ áp lại kế hoạch cũ bị chặn
//   nhờ sổ bằng chứng (core.repair.apply đã áp planId này), không chạy recipe lần hai.
test('AT-23 ③ kế hoạch dùng một lần giữa các bản app: khởi động lại, chỗ lệch cũ quay lại ⇒ áp lại plan.json cũ ⇒ STALE, recipe không chạy', { skip, timeout: 300_000 }, async () => {
  const op = { ...remoteEnv(), BIZCITY_TOKEN: owner1 };
  const plan = JSON.parse(readFileSync(path.join(tmp, 'plan.json'), 'utf8'));
  const appliedBefore = (await q("SELECT count(*)::int AS n FROM audit_logs WHERE action = 'core.repair.apply' AND object_id = $1 AND after_data -> 'notes' -> 'repair' ->> 'applied' = 'true'", [plan.planId]))[0].n;
  assert.equal(appliedBefore, 1, 'ca ① đã áp kế hoạch này đúng một lần');
  child.kill(); await new Promise((ok) => child.on('exit', ok));
  await startApp();
  await makeStale(T1, owner1); // cùng chỗ lệch (greet) như lúc lập kế hoạch
  const again = cli(['repair', 'apply', 'plan.json'], {}, { baseEnv: op });
  assert.equal(again.status, 1, again.out + again.err);
  assert.deepEqual([again.res.error.details.state, again.res.error.details.applied], ['STALE', false]);
  assert.match(again.res.error.details.reason, /đã được áp/);
  assert.equal((await rest('GET', '/api/v1/greet/ping', { bearer: owner1 })).status, 200, 'recipe không chạy: đệm vẫn lệch, greet vẫn trả lời');
  const appliedAfter = (await q("SELECT count(*)::int AS n FROM audit_logs WHERE action = 'core.repair.apply' AND object_id = $1 AND after_data -> 'notes' -> 'repair' ->> 'applied' = 'true'", [plan.planId]))[0].n;
  assert.equal(appliedAfter, 1, 'không thêm lần áp thật nào');
});
