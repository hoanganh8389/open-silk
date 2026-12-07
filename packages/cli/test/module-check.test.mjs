// [2026-12-07 Johnny Chu - Chu Hoàng Anh] S005-ML-3 (ADR-0014 D1 "module new / check / list") — `bizcity module check`, tiến trình thật, KHÔNG CSDL:
//   module do `bizcity module new` sinh (khuôn thả vào) và module tĩnh của app đều ĐẠT; chưa có trong danh sách ⇒ cảnh báo, không chặn;
//   bắt lỗi: action khai mà không định nghĩa, định nghĩa mà chưa khai (lõi chặn khi nạp), sai tiền tố, JSON hỏng, module.mjs nạp lỗi, không có module,
//   khoá trong mã ≠ khoá manifest; chế độ người đọc in ĐỦ mọi lỗi; thiếu / thừa đối số ⇒ dùng sai (2).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, 'fixtures', 'app');
const BIN = path.join(HERE, '..', 'bin', 'bizcity.mjs');

let APP, env;
function cli(args, { json = true } = {}) {
  const r = spawnSync(process.execPath, [BIN, ...args, ...(json ? ['--json'] : [])], { cwd: APP, env, encoding: 'utf8', timeout: 120_000 });
  let res = null; if (json) { try { res = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { res = null; } }
  return { status: r.status, res, out: r.stdout, err: r.stderr };
}
const mod = (key, f) => path.join(APP, 'modules', key, f);

before(() => {
  // bản sao app mẫu NẰM TRONG packages/cli/test (node_modules của packages/cli phân giải @bizcity/*), không đụng fixture gốc
  APP = mkdtempSync(path.join(HERE, '.tmp-module-check-'));
  cpSync(FIXTURE, APP, { recursive: true, filter: (src) => !src.includes(`${path.sep}data`) });
  env = { ...process.env, NODE_ENV: 'development', OTEL_SDK_DISABLED: 'true' };
  for (const k of ['DATABASE_URL', 'TEST_DATABASE_URL', 'DB_SET_ROLE', 'APP_RUNTIME_ROLE']) delete env[k]; // không CSDL
});
after(() => { if (APP) rmSync(APP, { recursive: true, force: true }); });

test('module check ĐẠT: module thả vào do module new sinh + module tĩnh của app; chưa có trong danh sách ⇒ cảnh báo', { timeout: 300_000 }, () => {
  const made = cli(['module', 'new', 'stock', '--owner', '@team']);
  assert.equal(made.status, 0, made.out + made.err);

  const fresh = cli(['module', 'check', 'stock']);
  assert.equal(fresh.status, 0, fresh.out + fresh.err);
  const d = fresh.res.data;
  assert.equal(d.ok, true); assert.equal(d.code, 'pass'); assert.equal(d.shape, 'drop-in'); assert.equal(d.registered, false);
  assert.equal(d.module.key, 'stock');
  assert.ok(d.actions.includes('stock.item.create'));
  assert.deepEqual(d.migrations, ['0001_items.sql']);
  assert.match(d.hash, /^sha256:[0-9a-f]{64}$/);
  assert.ok(d.warnings.some((w) => /not in the app's module list yet — the app's drop-in loader/.test(w)), JSON.stringify(d.warnings));

  // đối số là thư mục cũng được
  assert.equal(cli(['module', 'check', './modules/stock']).status, 0);

  // module tĩnh đã có trong modules.mjs ⇒ registered, không cảnh báo danh sách
  const hello = cli(['module', 'check', 'hello']);
  assert.equal(hello.status, 0, hello.out + hello.err);
  assert.equal(hello.res.data.shape, 'static'); assert.equal(hello.res.data.registered, true);
  assert.ok(!hello.res.data.warnings.some((w) => /module list/.test(w)));

  const human = cli(['module', 'check', 'stock'], { json: false });
  assert.equal(human.status, 0); assert.match(human.out, /module check cli-fixture-app\.stock: PASS/); assert.match(human.out, /⚠/);
});

test('module check bắt lỗi ⇒ 1 (CLI_OPERATION_FAILED, đủ mọi lỗi); dùng sai ⇒ 2', { timeout: 300_000 }, () => {
  cpSync(mod('stock', ''), mod('broken', ''), { recursive: true });
  const mf = mod('broken', 'bizcity.module.json'); const code = mod('broken', 'module.mjs');
  const asBroken = (s) => s.split('stock').join('broken');
  writeFileSync(mf, asBroken(readFileSync(mf, 'utf8'))); writeFileSync(code, asBroken(readFileSync(code, 'utf8')));
  const good = { mf: readFileSync(mf, 'utf8'), code: readFileSync(code, 'utf8') };
  const reset = () => { writeFileSync(mf, good.mf); writeFileSync(code, good.code); };
  assert.equal(cli(['module', 'check', 'broken']).status, 0, 'bản sao đổi khoá vẫn ĐẠT');
  const fails = (re) => {
    const r = cli(['module', 'check', 'broken']);
    assert.equal(r.status, 1, r.out + r.err);
    assert.equal(r.res.error.code, 'CLI_OPERATION_FAILED');
    assert.ok(r.res.error.details.errors.some((e) => re.test(e)), `${re} ∉ ${JSON.stringify(r.res.error.details.errors)}`);
    return r;
  };

  // manifest khai action mà mã không định nghĩa — phần CLI thêm (lõi chưa so chiều này)
  writeFileSync(mf, good.mf.replace('"broken.item.list",', '"broken.item.list", "broken.item.extra",'));
  fails(/"broken\.item\.extra" is listed in bizcity\.module\.json but module\.mjs does not define it/);
  reset();
  // action sinh cho thực thể không cần khai trong manifest (MOD-1.7) ⇒ vẫn ĐẠT
  writeFileSync(mf, good.mf.replace('"broken.item.list",', ''));
  assert.equal(cli(['module', 'check', 'broken']).status, 0, 'action sinh cho thực thể tính là đã khai (MOD-1.7)');
  reset();
  // module chỉ khai thực thể (actions: []) — action sinh của thực thể vẫn tính là đã định nghĩa
  writeFileSync(code, good.code.replace('manifest, actions: Object.values(Item.actions),', 'manifest, actions: [],'));
  const entOnly = cli(['module', 'check', 'broken']);
  assert.equal(entOnly.status, 0, entOnly.out + entOnly.err);
  reset();
  // action TỰ VIẾT mà manifest chưa khai ⇒ lõi chặn khi nạp (STD-MOD-2), CLI báo lại
  writeFileSync(code, good.code.replace('manifest, actions: Object.values(Item.actions),',
    "manifest, actions: [...Object.values(Item.actions), defineAction({ id: 'broken.ping.get', title: 'Ping', permission: 'public', effect: 'read', idempotency: 'natural', input: z.object({}), output: z.object({}), async handler() { return {}; } })],")
    .replace('{ defineEntity, field, defineScreen, defineModule }', '{ defineEntity, field, defineScreen, defineModule, defineAction, z }'));
  fails(/module\.mjs failed to load: .*broken\.ping\.get.*STD-MOD-2/);
  reset();
  // sai tiền tố — luật lúc cài (inspectModuleDir, STD-ACT-6)
  writeFileSync(mf, good.mf.replace('"broken.item.list"', '"other.item.list"'));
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
  // export mặc định không trả module
  writeFileSync(code, 'export default function setup() { return null; }\n');
  fails(/no module in the default export/);
  writeFileSync(code, "export default function setup() { return 'not a module'; }\n");
  fails(/no module in the default export/);
  reset();
  // action trùng với module khác của app (cùng luật lúc cài: takenActions)
  cpSync(mod('broken', ''), mod('broken-twin', ''), { recursive: true });
  try { fails(/trùng action đã có của app/); } finally { rmSync(mod('broken-twin', ''), { recursive: true, force: true }); }

  // nhiều lỗi một lúc: chế độ người đọc in ĐỦ, không chỉ lỗi đầu
  writeFileSync(mf, good.mf.replace('"broken.item.list",', '"broken.item.list", "broken.item.aaa", "broken.item.bbb",'));
  const human = cli(['module', 'check', 'broken'], { json: false });
  assert.equal(human.status, 1);
  assert.match(human.out, /broken\.item\.aaa/); assert.match(human.out, /broken\.item\.bbb/);
  reset();
  assert.equal(cli(['module', 'check', 'broken']).status, 0, 'trả lại ⇒ ĐẠT lại');

  // module tĩnh: khoá trong mã ≠ khoá manifest (không action ⇒ lõi không có gì để so; CLI đối chiếu) + thiếu `dir` ⇒ cảnh báo
  cpSync(mod('hello', ''), mod('solo', ''), { recursive: true });
  const smf = mod('solo', 'bizcity.module.json');
  writeFileSync(smf, JSON.stringify({ ...JSON.parse(readFileSync(smf, 'utf8')), id: 'clifixture.solo', key: 'solo', actions: [] }));
  writeFileSync(mod('solo', 'module.mjs'), [
    "import { readFileSync } from 'node:fs';",
    "import { defineModule } from '@bizcity/module-sdk';",
    "const manifest = JSON.parse(readFileSync(new URL('./bizcity.module.json', import.meta.url), 'utf8'));",
    "export default { ...defineModule({ manifest: { ...manifest, key: 'other', id: 'clifixture.other' }, actions: [] }) };",
  ].join('\n'));
  const solo = cli(['module', 'check', 'solo']);
  assert.equal(solo.status, 1, solo.out + solo.err);
  assert.ok(solo.res.error.details.errors.some((e) => /manifest key "other" ≠ bizcity\.module\.json key "solo"/.test(e)));
  assert.ok(solo.res.error.details.warnings.some((w) => /no `dir`/.test(w)));

  // không có module / dùng sai
  const none = cli(['module', 'check', 'nothing-here']);
  assert.equal(none.status, 1); assert.ok(none.res.error.details.errors.some((e) => /không có thư mục/.test(e)));
  for (const args of [['module', 'check'], ['module', 'check', 'a1', 'b1']]) {
    const r = cli(args);
    assert.equal(r.status, 2, args.join(' ')); assert.equal(r.res.error.code, 'CLI_USAGE');
  }
});
