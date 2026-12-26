// [2026-12-08 11:30 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 2 (ADR-0014 §4) — `bizcity doctor` + `doctor --tim`, tiến trình thật, Postgres thật:
//   doctor theo vòng đời triển khai: CSDL trống (vai chạy chưa có ⇒ fail, migration chờ ⇒ warn) → migrate (module chưa cài ⇒ warn) → cài (đạt hết);
//   doctor KHÔNG ghi gì (sổ migration / sổ module không đổi); mã đổi sau khi cài ở production ⇒ fail; vai đặc quyền ⇒ fail; CSDL không tới được ⇒ fail có giải thích;
//   thiếu DATABASE_URL ⇒ fail, check phụ thuộc skip; sổ lỗi: chặn ⇒ fail, không đọc được / không có bản mã ⇒ warn (không bao giờ pass), bản mã thật ⇒ cùng kết luận với
//   doctor personal-assets; check của app chạy + fail được; id trùng check lõi ⇒ dùng sai; --tim = tools/tim-loi.mjs --json; mã thoát 0 / 1 / 2.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';
import { csdlTrong, skip, tenCsdl } from '../../platform/test/_csdl.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(HERE, 'fixtures', 'app');
const STUB = path.join(HERE, 'fixtures', 'core-stub');
const REPO = path.resolve(HERE, '..', '..', '..');
const BIN = path.join(HERE, '..', 'bin', 'bizcity.mjs');
const ROLE = tenCsdl('cli_doctor_app'); // vai là của CẢ cụm Postgres dùng chung: mang hậu tố worktree như tên CSDL, kẻo phiên song song tạo / xoá vai giữa chừng (L-190)
const STATUS_STACK_BUFFER_OVERRUN = 0xC0000409; // L-189

let url, env;
const q = async (sql) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(sql)).rows; } finally { await c.end(); } };
const freePort = () => new Promise((ok) => { const s = netServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
function cli(args, extra = {}, { cwd = APP, json = true } = {}) {
  const e = { ...env, ...extra };
  for (const [k, v] of Object.entries(extra)) if (v === undefined) delete e[k];
  const once = () => spawnSync(process.execPath, [BIN, ...args, ...(json ? ['--json'] : [])], { cwd, env: e, encoding: 'utf8', timeout: 180_000 });
  let r = once();
  // [2026-12-07 Johnny Chu - Chu Hoàng Anh] L-189 (đường vòng) — Windows: tiến trình CLI đôi khi sập 0xC0000409 lúc thoát, SAU khi đã in kết quả.
  //   doctor chỉ đọc ⇒ chạy lại MỘT lần là an toàn; ghi ra stderr để lần sập không bị giấu. Gỡ khi L-189 có nguyên nhân gốc.
  if (r.status === STATUS_STACK_BUFFER_OVERRUN) { process.stderr.write(`L-189: bizcity ${args.join(' ')} exited 0xC0000409 — retrying once\n`); r = once(); }
  let res = null; if (json) { try { res = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { res = null; } }
  return { status: r.status, res, out: r.stdout, err: r.stderr };
}
/** Báo cáo doctor (đạt: data; không đạt: error.details) ⇒ { id: status }. */
const report = (r) => (r.res.ok ? r.res.data : r.res.error.details);
const statuses = (r) => Object.fromEntries(report(r).checks.map((c) => [c.id, c.status]));
const check = (r, id) => report(r).checks.find((c) => c.id === id);
const ledgers = async () => ({ mig: (await q("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name = 'schema_migrations'"))[0].n
  ? (await q('SELECT count(*)::int AS n FROM schema_migrations'))[0].n : 0,
  reg: (await q("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name = 'module_registry'"))[0].n ? (await q('SELECT count(*)::int AS n FROM module_registry'))[0].n : 0 });

before(async () => {
  if (skip) return;
  url = await csdlTrong('oc_t_cli_doctor');
  env = { ...process.env, DATABASE_URL: url, NODE_ENV: 'production', OTEL_SDK_DISABLED: 'true', JWT_SECRET: 'doctor-'.padEnd(48, 'd'), APP_RUNTIME_ROLE: ROLE, OPENSILK_CORE_DIR: STUB, CLI_STUB_LEDGER: 'pass' };
  for (const k of ['DB_SET_ROLE', 'CLI_FIXTURE_DOCTOR', 'BIZCITY_SERVER']) delete env[k];
  await q(`DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${ROLE}') THEN EXECUTE 'DROP OWNED BY ${ROLE}'; EXECUTE 'DROP ROLE ${ROLE}'; END IF; END $$`).catch(() => {});
  assert.equal((await q(`SELECT count(*)::int AS n FROM pg_roles WHERE rolname = '${ROLE}'`))[0].n, 0, `vai ${ROLE} còn sót — xoá không được`);
});

test('doctor theo vòng đời triển khai: trống → migrate → cài; không ghi gì; mã đổi / vai đặc quyền / CSDL hỏng ⇒ fail', { skip, timeout: 600_000 }, async () => {
  // CSDL trống: vai chạy chưa có ⇒ fail; migration chờ ⇒ warn; module chưa kiểm được ⇒ skip
  const before0 = await ledgers();
  const fresh = cli(['doctor']);
  assert.equal(fresh.status, 1, fresh.out + fresh.err);
  assert.equal(fresh.res.error.code, 'CLI_DOCTOR_FAILED');
  assert.deepEqual(statuses(fresh), { node: 'pass', core: 'pass', env: 'pass', app: 'pass', db: 'pass', role: 'fail', migrations: 'warn', modules: 'skip', ledger: 'pass', 'app:notes': 'pass' });
  assert.match(check(fresh, 'role').remedy, /APP_RUNTIME_ROLE/);
  assert.match(check(fresh, 'migrations').remedy, /bizcity migrate apply/);
  assert.deepEqual(await ledgers(), before0, 'doctor không áp migration');

  assert.equal(cli(['migrate', 'apply']).status, 0);
  const migrated = cli(['doctor'], { DB_SET_ROLE: ROLE });
  assert.equal(migrated.status, 0, migrated.out + migrated.err);
  assert.deepEqual(statuses(migrated), { node: 'pass', core: 'pass', env: 'pass', app: 'pass', db: 'pass', role: 'pass', migrations: 'pass', modules: 'warn', ledger: 'pass', 'app:notes': 'pass' });
  assert.match(check(migrated, 'modules').message, /hello \(install\), greet \(install\)/);
  assert.equal((await ledgers()).reg, 0, 'doctor không ghi sổ module (installModules dryRun)');

  assert.equal(cli(['module', 'install', '--by', 'doctor-test']).status, 0);
  const ok = cli(['doctor'], { DB_SET_ROLE: ROLE });
  assert.equal(ok.status, 0, ok.out + ok.err);
  assert.equal(ok.res.ok, true); assert.deepEqual(ok.res.data.summary, { pass: 10, warn: 0, fail: 0, skip: 0 });
  const human = cli(['doctor'], { DB_SET_ROLE: ROLE }, { json: false });
  assert.equal(human.status, 0); assert.match(human.out, /✓ Modules installed with matching code/); assert.match(human.out, /10 pass · 0 warn · 0 fail · 0 skip — OK/);
  // [2026-12-26 12:16 PM Johnny Chu - Chu Hoàng Anh] GROW-DOCTOR — dòng lời mời: tiến trình thật (stdout là ống, không TTY) ⇒ im, không ghi dấu; main() với terminal ⇒ in một lần, báo cáo giữ nguyên
  const cfg = mkdtempSync(path.join(tmpdir(), 'grow-doctor-'));
  const seen = path.join(cfg, 'opensilk', 'support-seen.json');
  const piped = cli(['doctor'], { DB_SET_ROLE: ROLE, XDG_CONFIG_HOME: cfg, CI: undefined, OPENSILK_NO_SUPPORT: undefined }, { json: false });
  assert.equal(piped.status, 0); assert.doesNotMatch(piped.out, /OPENSILK_NO_SUPPORT|star it/); assert.equal(existsSync(seen), false, 'không TTY ⇒ không ghi dấu');
  // một tiến trình mỗi lượt như CLI thật; chỉ khác bin ở chỗ báo stdout là terminal (isTTY: true) — ống của spawnSync không phải TTY
  const MAIN = pathToFileURL(path.join(HERE, '..', 'src', 'cli.mjs')).href;
  const tty = async (args, extra = {}) => { const e = { ...env, DB_SET_ROLE: ROLE, XDG_CONFIG_HOME: cfg }; delete e.CI; delete e.OPENSILK_NO_SUPPORT; Object.assign(e, extra);
    const code = `const { main } = await import(${JSON.stringify(MAIN)}); process.exitCode = await main(${JSON.stringify(args)}, { env: process.env, cwd: process.cwd(), stdout: (s) => process.stdout.write(s), stderr: (s) => process.stderr.write(s), isTTY: true });`;
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: APP, env: e, encoding: 'utf8', timeout: 180_000 });
    return { code: r.status, out: r.stdout + r.stderr }; };
  const quiet = await tty(['doctor'], { OPENSILK_NO_SUPPORT: '1' });
  assert.equal(quiet.code, 0, quiet.out); assert.doesNotMatch(quiet.out, /star it/, 'OPENSILK_NO_SUPPORT=1 ⇒ im');
  const asJson = await tty(['doctor', '--json']);
  assert.equal(asJson.code, 0, asJson.out); assert.equal(asJson.out.trim().split('\n').length, 1, '--json ⇒ đúng một dòng JSON'); assert.doesNotMatch(asJson.out, /star it/);
  const first = await tty(['doctor']);
  assert.equal(first.code, 0); assert.match(first.out, /10 pass · 0 warn · 0 fail · 0 skip — OK\n\n {2}Built in the open by the OpenSilk maintainers — star it or report an issue: https:\/\/github\.com\/hoanganh8389\/open-silk\n {2}\(hide: OPENSILK_NO_SUPPORT=1\)\n$/);
  assert.ok(existsSync(seen));
  const second = await tty(['doctor']);
  assert.equal(second.code, 0); assert.doesNotMatch(second.out, /star it/, 'lần hai không in');
  rmSync(cfg, { recursive: true, force: true });

  // mã module đổi sau khi cài, cùng phiên bản, production ⇒ fail (MODULE_IMMUTABLE)
  // [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-AT-23 — sửa trên BẢN SAO (trong packages/cli/test để @bizcity/* phân giải), không sửa fixture gốc tại chỗ:
  //   test khác chạy song song (AT-35, AT-23) cài module từ fixture gốc, gặp đúng lúc mã đã đổi ⇒ MODULE_IMMUTABLE giả
  const copy = mkdtempSync(path.join(HERE, '.tmp-doctor-'));
  try {
    cpSync(APP, copy, { recursive: true, filter: (src) => !src.includes(`${path.sep}data`) });
    appendFileSync(path.join(copy, 'modules', 'hello', 'module.mjs'), '\n// doctor test: code changed after install\n');
    const changed = cli(['doctor'], { DB_SET_ROLE: ROLE }, { cwd: copy });
    assert.equal(changed.status, 1); assert.equal(check(changed, 'modules').status, 'fail');
    assert.match(check(changed, 'modules').message, /MODULE_IMMUTABLE/);
  } finally { rmSync(copy, { recursive: true, force: true }); }

  // vai đặc quyền (đăng nhập quản trị của máy thử) ⇒ fail
  const login = new URL(url).username;
  const priv = cli(['doctor'], { DB_SET_ROLE: login });
  assert.equal(priv.status, 1); assert.equal(check(priv, 'role').status, 'fail'); assert.match(check(priv, 'role').message, /privileged/);

  // CSDL không tới được ⇒ fail có giải thích; check cần CSDL ⇒ skip
  const dead = new URL(url); dead.port = String(await freePort());
  const down = cli(['doctor'], { DATABASE_URL: dead.toString(), DB_SET_ROLE: ROLE });
  assert.equal(down.status, 1);
  assert.equal(check(down, 'db').status, 'fail'); assert.match(check(down, 'db').message, /not reachable/);
  for (const id of ['role', 'migrations', 'modules']) assert.equal(check(down, id).status, 'skip', id);

  // thiếu DATABASE_URL ⇒ fail; module / CSDL ⇒ skip (không rơi về CSDL mặc định)
  const none = cli(['doctor'], { DATABASE_URL: undefined });
  assert.equal(none.status, 1);
  assert.equal(check(none, 'env').status, 'fail');
  for (const id of ['app', 'db', 'role', 'migrations', 'modules']) assert.equal(check(none, id).status, 'skip', id);
});

test('doctor: sổ lỗi (chặn ⇒ fail · không đọc được ⇒ warn, không bao giờ pass · bản mã thật ⇒ cùng kết luận với doctor personal-assets); check của app', { skip, timeout: 300_000 }, async () => {
  const blocked = cli(['doctor'], { DB_SET_ROLE: ROLE, CLI_STUB_LEDGER: 'blocked' });
  assert.equal(blocked.status, 1);
  assert.equal(check(blocked, 'ledger').status, 'fail'); assert.match(check(blocked, 'ledger').message, /module\.upgrade: stub:L-1 stale receipt/);
  const garbage = cli(['doctor'], { DB_SET_ROLE: ROLE, CLI_STUB_LEDGER: 'garbage' });
  assert.equal(garbage.status, 0, 'warn không chặn');
  assert.equal(check(garbage, 'ledger').status, 'warn'); assert.match(check(garbage, 'ledger').message, /NOT a pass/);
  const noCore = cli(['doctor'], { DB_SET_ROLE: ROLE, OPENSILK_CORE_DIR: path.join(tmpdir(), 'khong-co-open-silk') });
  assert.equal(check(noCore, 'ledger').status, 'warn'); assert.match(check(noCore, 'ledger').message, /no open-silk checkout/);

  // bản mã thật: cùng kết luận + cùng thông điệp với check ledger của doctor personal-assets (hợp đồng nhấc nguyên, FL-03b)
  const real = cli(['doctor'], { DB_SET_ROLE: ROLE, OPENSILK_CORE_DIR: REPO });
  const pa = spawnSync(process.execPath, [path.join(REPO, 'examples', 'personal-assets', 'run.mjs'), 'doctor', '--json'], { cwd: REPO, encoding: 'utf8', timeout: 180_000, env: { ...process.env } });
  const paLedger = JSON.parse(pa.stdout).checks.find((c) => c.id === 'ledger');
  assert.equal(check(real, 'ledger').status, paLedger.status);
  assert.equal(check(real, 'ledger').message, paLedger.message);

  // check của app: fail ⇒ doctor fail; id trùng check lõi ⇒ dùng sai (thoát 2)
  const appFail = cli(['doctor'], { DB_SET_ROLE: ROLE, CLI_FIXTURE_DOCTOR: 'fail' });
  assert.equal(appFail.status, 1); assert.deepEqual(check(appFail, 'app:notes'), { ...check(appFail, 'app:notes'), status: 'fail', message: 'fixture says no', remedy: 'unset CLI_FIXTURE_DOCTOR' });
  const tmp = mkdtempSync(path.join(tmpdir(), 'oc-doctor-'));
  try {
    cpSync(APP, tmp, { recursive: true });
    writeFileSync(path.join(tmp, 'bizcity.doctor.mjs'), "export const CHECKS = [{ id: 'db', title: 'mine', run: () => ({ status: 'pass', message: 'x' }) }];\n");
    const clash = cli(['doctor'], {}, { cwd: tmp });
    assert.equal(clash.status, 2, clash.out + clash.err); assert.equal(clash.res.error.code, 'CLI_USAGE'); assert.match(clash.res.error.message, /clash with core checks/);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  const extraArg = cli(['doctor', 'now']);
  assert.equal(extraArg.status, 2); assert.equal(extraArg.res.error.code, 'CLI_USAGE');
});

test('doctor --tim = tools/tim-loi.mjs --json (cùng hàm search); thiếu từ khoá / không có bản mã / --limit sai ⇒ thoát 2', { timeout: 120_000 }, async () => {
  const base = { ...process.env, OPENSILK_CORE_DIR: REPO };
  const run = (args, cwd = APP, e = base) => { const r = spawnSync(process.execPath, [BIN, ...args, '--json'], { cwd, env: e, encoding: 'utf8' }); return { status: r.status, res: JSON.parse(r.stdout.trim()) }; };
  for (const [words, limit] of [[['module', 'enable'], '5'], [['khoá', 'api'], '20'], [['registerApiScopes'], '3'], [['module'], '2']]) {
    const c = run(['doctor', '--tim', ...words, '--limit', limit]);
    const t = spawnSync(process.execPath, [path.join(REPO, 'tools', 'tim-loi.mjs'), ...words, '--limit', limit, '--json'], { cwd: REPO, encoding: 'utf8' });
    assert.equal(c.status, 0); assert.equal(t.status, 0);
    assert.deepEqual(c.res.data, JSON.parse(t.stdout), `doctor --tim ${words.join(' ')} = tim-loi`);
    assert.ok(c.res.data.total > 0, `${words.join(' ')} có kết quả`);
    assert.ok(c.res.data.items.length <= Number(limit), `--limit ${limit} được tôn trọng`);
    if (words.join(' ') === 'module') assert.ok(c.res.data.total > 2 && c.res.data.items.length === 2, 'truy vấn rộng: cắt đúng --limit');
  }
  const noWords = run(['doctor', '--tim']);
  assert.equal(noWords.status, 2); assert.equal(noWords.res.error.code, 'CLI_USAGE');
  const badLimit = run(['doctor', '--tim', 'module', '--limit', '0']);
  assert.equal(badLimit.status, 2); assert.equal(badLimit.res.error.code, 'CLI_USAGE');
  const e = { ...process.env }; delete e.OPENSILK_CORE_DIR;
  const noCore = run(['doctor', '--tim', 'module'], tmpdir(), e);
  assert.equal(noCore.status, 2); assert.equal(noCore.res.error.code, 'CLI_CORE_NOT_FOUND'); assert.ok(noCore.res.error.remedy);
});
