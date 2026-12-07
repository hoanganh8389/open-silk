// [2026-12-07 10:11 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 3 (ADR-0014 §4 "module new") — tiến trình thật:
//   `bizcity module new <key>` sinh modules/<key>/ qua được bộ khám module của lõi (inspectModuleDir), nạp được bằng SDK thả vào (DROP_IN_SDK) với action
//   khai trong manifest = action của thực thể, migration chạy thật trên Postgres bằng runModuleMigrations và bảng đạt luật D4 (tenant_id, RLS, FORCE, chính sách);
//   không ghi gì ngoài thư mục mới; dùng sai ⇒ thoát 2, thư mục đã có ⇒ thoát 1 và không ghi đè; khuôn không mang chuỗi nghiệp vụ / người phụ trách cứng (R-PLAT-1).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';
import { coreRangeOf, namespaceOf, TEMPLATE_DIR } from '../src/module-new.mjs';

// CSDL thử dựng TRƯỚC mọi import của lõi: module-sdk nạp cấu hình (DATABASE_URL) ngay lúc import
const url = skip ? null : await csdlMoi('oc_t_cli_modnew');
const { inspectModuleDir } = await import('@bizcity/module-sdk');
const { DROP_IN_SDK } = await import('@bizcity/module-sdk/dev-loader');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(HERE, '..', 'bin', 'bizcity.mjs');
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });

/** App giả: chỉ package.json (+ node_modules/@bizcity/server để CLI đọc bản lõi đã cài). */
function tempApp(name = '@acme/shop-app') {
  const dir = mkdtempSync(path.join(tmpdir(), 'oc-modnew-'));
  temps.push(dir);
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, private: true, type: 'module' }, null, 2));
  const srv = path.join(dir, 'node_modules', '@bizcity', 'server');
  cpSync(path.join(HERE, '..', '..', 'server', 'package.json'), path.join(srv, 'package.json'), { recursive: true });
  return dir;
}
const cli = (args, cwd) => {
  const r = spawnSync(process.execPath, [BIN, ...args, '--json'], { cwd, env: { ...process.env, CI: '' }, encoding: 'utf8', timeout: 60_000 });
  let res = null; try { res = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { /* để assert báo */ }
  return { status: r.status, res, out: r.stdout, err: r.stderr };
};
const snapshot = (dir) => {
  const out = {};
  const walk = (d) => { for (const e of readdirSync(d)) { const p = path.join(d, e); if (statSync(p).isDirectory()) { if (e !== 'node_modules') walk(p); } else out[path.relative(dir, p)] = readFileSync(p, 'utf8'); } };
  walk(dir); return out;
};

test('module new: sinh module qua bộ khám, nạp bằng SDK thả vào, action khớp manifest, không ghi ngoài thư mục mới', async () => {
  const app = tempApp();
  const before = snapshot(app);
  const r = cli(['module', 'new', 'stockcount', '--owner', '@shop-team', '--label', 'Kiểm kê "kho"'], app);
  assert.equal(r.status, 0, r.out + r.err);
  assert.equal(r.res.ok, true);
  const d = r.res.data;
  assert.equal(d.id, 'shop-app.stockcount', 'không gian tên lấy từ tên gói app');
  assert.deepEqual(d.files, ['modules/stockcount/README.md', 'modules/stockcount/bizcity.module.json', 'modules/stockcount/migrations/0001_items.sql', 'modules/stockcount/module.mjs']);
  const corePkg = JSON.parse(readFileSync(path.join(HERE, '..', '..', 'server', 'package.json'), 'utf8'));
  assert.equal(d.requiresCore, coreRangeOf(corePkg.version));
  // ngoài modules/stockcount không có gì đổi
  const after = snapshot(app);
  for (const [f, text] of Object.entries(before)) assert.equal(after[f], text, `${f} không được đổi`);
  assert.deepEqual(Object.keys(after).filter((f) => !(f in before)).map((f) => f.split(path.sep).join('/')).sort(), d.files);

  const dir = path.join(app, 'modules', 'stockcount');
  const rep = inspectModuleDir(dir, { root: path.join(app, 'modules') });
  assert.equal(rep.ok, true, JSON.stringify(rep.errors));
  assert.equal(rep.plan.action, 'install');
  assert.deepEqual(rep.plan.migrations, ['0001_items.sql']);
  const manifest = JSON.parse(readFileSync(path.join(dir, 'bizcity.module.json'), 'utf8'));
  assert.equal(manifest.label, 'Kiểm kê "kho"', 'nhãn có dấu ngoặc kép vẫn là JSON đúng');
  assert.deepEqual(manifest.owners, ['@shop-team']);

  const setup = (await import(pathToFileURL(path.join(dir, 'module.mjs')).href)).default;
  assert.equal(typeof setup, 'function', 'module thả vào: export default (sdk) => defineModule(…)');
  const def = setup(DROP_IN_SDK);
  assert.deepEqual(def.actions.map((a) => a.id).sort(), [...manifest.actions].sort(), 'action trong manifest = action của thực thể');
  assert.ok(readFileSync(path.join(dir, 'module.mjs'), 'utf8').includes(`requires: { core: '${d.requiresCore}' }`), 'requires.core theo bản lõi đang cài');
  assert.doesNotMatch(readFileSync(path.join(dir, 'module.mjs'), 'utf8'), /from '@bizcity\//, 'module thả vào không import lõi');
});

test('module new: migration sinh ra chạy thật bằng runModuleMigrations; bảng có tenant_id + RLS + FORCE + chính sách (luật D4)', { skip, timeout: 120_000 }, async () => {
  const app = tempApp();
  assert.equal(cli(['module', 'new', 'fieldnotes', '--owner', '@ops'], app).status, 0);
  const { runModuleMigrations, moduleTableProblems } = await import('@bizcity/platform/db/module-db');
  const applied = await runModuleMigrations('fieldnotes', path.join(app, 'modules', 'fieldnotes', 'migrations'), { connectionString: url });
  assert.deepEqual(applied, ['0001_items.sql']);
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    assert.deepEqual(await moduleTableProblems(c, 'fieldnotes'), []);
    const t = (await c.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'mod_fieldnotes' AND tablename = 'items'")).rows[0].n;
    assert.equal(t, 1);
  } finally { await c.end(); }
  assert.deepEqual(await runModuleMigrations('fieldnotes', path.join(app, 'modules', 'fieldnotes', 'migrations'), { connectionString: url }), [], 'chạy lại không áp gì');
});

// [2026-12-07 06:49 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 — khoá có "-" (trước đây CLI từ chối vì lõi chưa cho thực thể trong module như vậy): sinh, nạp bằng SDK thả vào, migration tạo mod_stock_count.items đạt luật D4
test('module new: khoá có "-" ⇒ thực thể stock-count.item, schema mod_stock_count', { timeout: 120_000 }, async () => {
  const app = tempApp();
  const r = cli(['module', 'new', 'stock-count', '--owner', '@x'], app);
  assert.equal(r.status, 0, r.out + r.err);
  const dir = path.join(app, 'modules', 'stock-count');
  const rep = inspectModuleDir(dir, { root: path.join(app, 'modules') });
  assert.equal(rep.ok, true, JSON.stringify(rep.errors));
  const manifest = JSON.parse(readFileSync(path.join(dir, 'bizcity.module.json'), 'utf8'));
  const def = (await import(pathToFileURL(path.join(dir, 'module.mjs')).href)).default(DROP_IN_SDK);
  assert.deepEqual(def.actions.map((a) => a.id).sort(), [...manifest.actions].sort());
  assert.ok(manifest.actions.includes('stock-count.item.create'));
  assert.match(readFileSync(path.join(dir, 'migrations', '0001_items.sql'), 'utf8'), /schema mod_stock_count/);
  if (skip) return;
  const { runModuleMigrations, moduleTableProblems } = await import('@bizcity/platform/db/module-db');
  assert.deepEqual(await runModuleMigrations('stock-count', path.join(dir, 'migrations'), { connectionString: url }), ['0001_items.sql']);
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    assert.deepEqual(await moduleTableProblems(c, 'stock-count'), []);
    assert.equal((await c.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'mod_stock_count' AND tablename = 'items'")).rows[0].n, 1);
  } finally { await c.end(); }
});

test('module new: dùng sai ⇒ thoát 2; thư mục đã có ⇒ thoát 1, không ghi đè', () => {
  const app = tempApp();
  for (const [args, re] of [
    [['module', 'new', 'Bad_Key', '--owner', '@x'], /module key "Bad_Key"/],
    [['module', 'new', 'notes'], /needs --owner/],
    [['module', 'new', 'notes', '--owner', 'team'], /must look like @name/],
    [['module', 'new', 'notes', '--owner', '@x', '--id', 'other.thing'], /must be <namespace>\.notes/],
  ]) {
    const r = cli(args, app);
    assert.equal(r.status, 2, `${args.join(' ')}: ${r.out}`);
    assert.equal(r.res.error.code, 'CLI_USAGE');
    assert.match(r.res.error.message, re);
  }
  assert.equal(existsSync(path.join(app, 'modules')), false, 'dùng sai không tạo gì');
  assert.equal(cli(['module', 'new', 'notes', '--owner', '@x'], app).status, 0);
  const file = path.join(app, 'modules', 'notes', 'module.mjs');
  writeFileSync(file, '// sửa của dev\n');
  const again = cli(['module', 'new', 'notes', '--owner', '@x'], app);
  assert.equal(again.status, 1);
  assert.equal(again.res.error.code, 'CLI_MODULE_EXISTS');
  assert.equal(readFileSync(file, 'utf8'), '// sửa của dev\n', 'không ghi đè');
});

test('module new: khuôn không mang chuỗi nghiệp vụ / người phụ trách / repo cứng (R-PLAT-1); hàm phụ', () => {
  const walk = (d) => readdirSync(d).flatMap((e) => (statSync(path.join(d, e)).isDirectory() ? walk(path.join(d, e)) : [path.join(d, e)]));
  for (const f of walk(TEMPLATE_DIR)) {
    assert.match(f, /\.tpl$/, `${f}: tệp khuôn phải có đuôi .tpl`);
    assert.doesNotMatch(readFileSync(f, 'utf8'), /ketoan|ke-toan|kế toán|@hoanganh|open-ketoan|insurance|personal/i, f);
  }
  assert.equal(namespaceOf('@acme/Shop App!'), 'shop-app');
  assert.equal(namespaceOf(''), 'app');
  assert.equal(coreRangeOf('0.8.0-beta.9'), '>=0.8.0-0 <0.9.0');
  assert.equal(coreRangeOf('1.2.3'), '>=1.2.0 <2.0.0');
});
