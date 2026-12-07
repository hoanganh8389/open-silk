// [2026-12-07 Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 3 (ADR-0014 §4 "module new") — `bizcity module new` + `bizcity module check`, tiến trình thật:
//   module mới sinh ra ĐẠT module check ngay, chưa có trong danh sách ⇒ cảnh báo; ghi vào modules.mjs ⇒ migrate + install thật trên Postgres ⇒ action của nó trả lời qua HTTP;
//   --dry-run không ghi; khoá sai khuôn / đã có / chủ sai ⇒ dùng sai (2); module check bắt manifest ↔ mã lệch, action sai tiền tố, JSON hỏng, module.mjs nạp lỗi ⇒ 1, in đủ lỗi.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { csdlTrong, skip } from '../../platform/test/_csdl.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, 'fixtures', 'app');
const BIN = path.join(HERE, '..', 'bin', 'bizcity.mjs');

let APP, env;
const freePort = () => new Promise((ok) => { const s = netServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
function cli(args, extra = {}, { json = true } = {}) {
  const e = { ...env, ...extra };
  for (const [k, v] of Object.entries(extra)) if (v === undefined) delete e[k];
  const r = spawnSync(process.execPath, [BIN, ...args, ...(json ? ['--json'] : [])], { cwd: APP, env: e, encoding: 'utf8', timeout: 180_000 });
  let res = null; if (json) { try { res = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { res = null; } }
  return { status: r.status, res, out: r.stdout, err: r.stderr };
}
const mod = (key, f) => path.join(APP, 'modules', key, f);
const register = (key, name) => {
  const f = path.join(APP, 'modules.mjs');
  const s = readFileSync(f, 'utf8');
  writeFileSync(f, s.replace("import greet from './modules/greet/module.mjs';", (m) => `${m}\nimport ${name} from './modules/${key}/module.mjs';`).replace('[hello, greet]', `[hello, greet, ${name}]`));
};

before(async () => {
  // bản sao app mẫu NẰM TRONG packages/cli/test (node_modules của packages/cli phân giải @bizcity/*), không đụng fixture gốc
  APP = mkdtempSync(path.join(HERE, '.tmp-module-new-'));
  cpSync(FIXTURE, APP, { recursive: true, filter: (src) => !src.includes(`${path.sep}data`) });
  env = { ...process.env, NODE_ENV: 'development', OTEL_SDK_DISABLED: 'true', JWT_SECRET: 'module-new-'.padEnd(48, 'm') };
  for (const k of ['DATABASE_URL', 'DB_SET_ROLE', 'APP_RUNTIME_ROLE', 'CLI_FIXTURE_DOCTOR', 'BIZCITY_SERVER']) delete env[k];
});
after(() => { if (APP) rmSync(APP, { recursive: true, force: true }); });

test('module new → module check ĐẠT ngay → ghi vào danh sách → migrate + install thật → action trả lời qua HTTP', { skip, timeout: 600_000 }, async () => {
  // --dry-run: báo đủ tệp, không ghi gì
  const dry = cli(['module', 'new', 'contracts', '--dry-run']);
  assert.equal(dry.status, 0, dry.out + dry.err);
  assert.deepEqual(dry.res.data.files, ['modules/contracts/bizcity.module.json', 'modules/contracts/module.mjs']);
  assert.equal(dry.res.data.dryRun, true);
  assert.equal(existsSync(mod('contracts', '')), false, '--dry-run không ghi');

  // tạo thật — không gian tên theo module đã có (clifixture), nhãn theo khoá, chủ theo module đã có
  const made = cli(['module', 'new', 'contracts', '--description', 'Contracts of the fixture app.']);
  assert.equal(made.status, 0, made.out + made.err);
  assert.equal(made.res.data.id, 'clifixture.contracts');
  const manifest = JSON.parse(readFileSync(mod('contracts', 'bizcity.module.json'), 'utf8'));
  const helloOwners = JSON.parse(readFileSync(mod('hello', 'bizcity.module.json'), 'utf8')).owners;
  assert.deepEqual({ id: manifest.id, key: manifest.key, label: manifest.label, owners: manifest.owners, actions: manifest.actions, description: manifest.description },
    { id: 'clifixture.contracts', key: 'contracts', label: 'Contracts', owners: [helloOwners[0]], actions: ['contracts.ping.get'], description: 'Contracts of the fixture app.' });
  assert.match(readFileSync(mod('contracts', 'module.mjs'), 'utf8'), /from '@bizcity\/module-sdk'/);
  assert.doesNotMatch(readFileSync(mod('contracts', 'module.mjs'), 'utf8'), /from '@bizcity\/platform/, 'module chỉ import SDK công khai');
  assert.equal(made.res.data.register.import, "import contracts from './modules/contracts/module.mjs';");

  // module check: ĐẠT ngay (không CSDL), chưa có trong danh sách ⇒ cảnh báo, không chặn
  const fresh = cli(['module', 'check', 'contracts']);
  assert.equal(fresh.status, 0, fresh.out + fresh.err);
  assert.equal(fresh.res.data.ok, true); assert.equal(fresh.res.data.code, 'pass'); assert.equal(fresh.res.data.registered, false);
  assert.ok(fresh.res.data.warnings.some((w) => /not in the app's module list/.test(w)), JSON.stringify(fresh.res.data.warnings));
  assert.match(fresh.res.data.hash, /^sha256:[0-9a-f]{64}$/);
  assert.equal(env.DATABASE_URL, undefined, 'module check không cần CSDL');

  // khoá hai từ: tên biến camelCase, nhãn Title Case
  const two = cli(['module', 'new', 'sales-order', '--ns', 'clifixture', '--label', 'Sales orders']);
  assert.equal(two.status, 0, two.out + two.err);
  assert.equal(two.res.data.register.add, 'salesOrder');
  assert.equal(cli(['module', 'check', 'sales-order']).status, 0);

  // ghi vào danh sách ⇒ registered; migrate + install thật; action của module mới trả lời qua HTTP
  register('contracts', 'contracts');
  const listed = cli(['module', 'check', 'contracts']);
  assert.equal(listed.status, 0, listed.out + listed.err);
  assert.equal(listed.res.data.registered, true);
  assert.ok(!listed.res.data.warnings.some((w) => /not in the app's module list/.test(w)));

  const url = await csdlTrong('oc_t_cli_module_new');
  const db = { DATABASE_URL: url };
  const mig = cli(['migrate', 'apply'], db);
  assert.equal(mig.status, 0, mig.out + mig.err);
  const inst = cli(['module', 'install', '--by', 'module-new-test'], db);
  assert.equal(inst.status, 0, inst.out + inst.err);
  assert.ok(JSON.stringify(inst.res.data).includes('contracts'), JSON.stringify(inst.res.data));

  const port = await freePort();
  const child = spawn(process.execPath, ['main.mjs'], { cwd: APP, env: { ...env, ...db, PORT: String(port) } });
  try {
    let log = ''; child.stdout.on('data', (b) => { log += b; }); child.stderr.on('data', (b) => { log += b; });
    for (let i = 0; i < 1500 && !/READY/.test(log) && child.exitCode === null; i += 1) await new Promise((ok) => setTimeout(ok, 20));
    assert.match(log, /READY/, log.slice(-1500));
    const r = await fetch(`http://127.0.0.1:${port}/api/v1/contracts/ping`);
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal((body.data ?? body).module, 'contracts');
  } finally {
    child.kill();
    await new Promise((ok) => (child.exitCode !== null ? ok() : child.once('exit', ok)));
  }
});

test('module new từ chối: khoá sai khuôn, đã có, trùng khoá ở thư mục khác, chủ sai, thiếu / thừa đối số ⇒ dùng sai (2), không ghi gì', { skip, timeout: 300_000 }, () => {
  for (const [args, re] of [
    [['module', 'new', 'Bad_Key'], /must match/],
    [['module', 'new', 'x'], /must match/],
    [['module', 'new', 'hello'], /already exists/],
    [['module', 'new', 'reports', '--owner', 'team'], /must look like @name/],
    [['module', 'new', 'reports', '--ns', '9bad'], /--ns/],
    [['module', 'new'], /exactly one/],
    [['module', 'new', 'a1', 'b1'], /exactly one/],
  ]) {
    const r = cli(args);
    assert.equal(r.status, 2, `${args.join(' ')}: ${r.out}${r.err}`);
    assert.equal(r.res.error.code, 'CLI_USAGE');
    assert.match(r.res.error.message, re, args.join(' '));
  }
  assert.equal(existsSync(mod('reports', '')), false);
  // cùng khoá nhưng thư mục tên khác ⇒ vẫn từ chối (khoá lấy từ manifest, không từ tên thư mục)
  cpSync(path.join(APP, 'modules', 'hello'), path.join(APP, 'modules', 'hello-copy'), { recursive: true });
  try {
    const r = cli(['module', 'new', 'greet', '--ns', 'other']);
    assert.equal(r.status, 2); assert.match(r.res.error.message, /already exists|already used/);
    const viaFolder = cli(['module', 'new', 'hellox']);
    assert.equal(viaFolder.status, 0, 'khoá mới hợp lệ vẫn tạo được');
    const clash = JSON.parse(readFileSync(mod('hello-copy', 'bizcity.module.json'), 'utf8'));
    writeFileSync(mod('hello-copy', 'bizcity.module.json'), JSON.stringify({ ...clash, key: 'invoices', id: 'clifixture.invoices', actions: [] }));
    const keyClash = cli(['module', 'new', 'invoices']);
    assert.equal(keyClash.status, 2); assert.match(keyClash.res.error.message, /already used by modules\/hello-copy/);
  } finally { rmSync(path.join(APP, 'modules', 'hello-copy'), { recursive: true, force: true }); rmSync(path.join(APP, 'modules', 'hellox'), { recursive: true, force: true }); }
});

test('module check bắt lỗi: manifest ↔ mã lệch, action sai tiền tố, JSON hỏng, module.mjs nạp lỗi, không có module ⇒ 1, in đủ lỗi', { skip, timeout: 300_000 }, () => {
  const made = cli(['module', 'new', 'broken']);
  assert.equal(made.status, 0, made.out + made.err);
  const mf = mod('broken', 'bizcity.module.json'); const code = mod('broken', 'module.mjs');
  const good = { mf: readFileSync(mf, 'utf8'), code: readFileSync(code, 'utf8') };
  const reset = () => { writeFileSync(mf, good.mf); writeFileSync(code, good.code); };
  const fails = (re) => {
    const r = cli(['module', 'check', 'broken']);
    assert.equal(r.status, 1, r.out + r.err);
    assert.equal(r.res.error.code, 'CLI_OPERATION_FAILED');
    assert.ok(r.res.error.details.errors.some((e) => re.test(e)), `${re} ∉ ${JSON.stringify(r.res.error.details.errors)}`);
    return r;
  };

  // manifest khai action mà mã không định nghĩa (và ngược lại)
  writeFileSync(mf, good.mf.replace('"broken.ping.get"', '"broken.ping.get", "broken.extra.get"'));
  fails(/"broken\.extra\.get" is listed in bizcity\.module\.json but module\.mjs does not define it/);
  reset();
  writeFileSync(mf, good.mf.replace('"actions": [\n    "broken.ping.get"\n  ]', '"actions": []'));
  fails(/module\.mjs failed to load: .*broken\.ping\.get.*STD-MOD-2/); // luật của defineModule (lõi), CLI chỉ báo lại
  reset();
  // action sai tiền tố — luật của inspectModuleDir (STD-ACT-6), cùng luật lúc cài
  writeFileSync(mf, good.mf.replace('"broken.ping.get"', '"other.ping.get"'));
  fails(/phải dạng "broken\.<…>"/);
  reset();
  // JSON hỏng
  writeFileSync(mf, '{ "contract": ');
  fails(/không đọc được JSON/);
  reset();
  // module.mjs nạp lỗi
  writeFileSync(code, `${good.code}\nthrow new Error('boom at load');\n`);
  fails(/module\.mjs failed to load: boom at load/);
  reset();
  // khoá trong mã khác khoá trong manifest: có action ⇒ lõi chặn lúc nạp (STD-ACT-6);
  writeFileSync(code, good.code.replace('defineModule({ manifest,', "defineModule({ manifest: { ...manifest, key: 'other' },"));
  fails(/STD-ACT-6/);
  reset();
  // không action (lõi không có gì để so) ⇒ CLI đối chiếu khoá
  writeFileSync(mf, good.mf.replace('"actions": [\n    "broken.ping.get"\n  ]', '"actions": []'));
  writeFileSync(code, good.code.replace('defineModule({ manifest, actions: [ping] })', "defineModule({ manifest: { ...manifest, key: 'other', id: 'clifixture.other' }, actions: [] })"));
  fails(/manifest key "other" ≠ bizcity\.module\.json key "broken"/);
  reset();

  // nhiều lỗi một lúc: chế độ người đọc in ĐỦ, không chỉ lỗi đầu
  writeFileSync(mf, good.mf.replace('"broken.ping.get"', '"broken.ping.get", "broken.a.get", "broken.b.get"'));
  const human = cli(['module', 'check', 'broken'], {}, { json: false });
  assert.equal(human.status, 1);
  assert.match(human.out, /broken\.a\.get/); assert.match(human.out, /broken\.b\.get/);
  reset();
  assert.equal(cli(['module', 'check', 'broken']).status, 0, 'trả lại mẫu ⇒ ĐẠT lại');

  // không có module / thiếu đối số
  const none = cli(['module', 'check', 'nothing-here']);
  assert.equal(none.status, 1); assert.ok(none.res.error.details.errors.some((e) => /không có thư mục/.test(e)));
  const noArg = cli(['module', 'check']);
  assert.equal(noArg.status, 2); assert.equal(noArg.res.error.code, 'CLI_USAGE');
});
