// [2026-12-07 10:11 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 3 (ADR-0014 §4 "dev link-core chỉ đổi máy dev", PHASE-005 · 95 §2 ③) — tiến trình thật:
//   app (repo git, gói lõi ghim đã cài như pnpm: node_modules/@bizcity/<x> là liên kết vào kho) nối sang bản open-silk cạnh bên ⇒ app import chạy MÃ CỦA BẢN CẠNH BÊN;
//   `git status` sạch (package.json, lockfile không đổi); chạy lại được; --undo trả đúng bản ghim; `pnpm install` chen giữa rồi --undo vẫn đúng;
//   CI / NODE_ENV=production ⇒ từ chối (thoát 2); thư mục không phải open-silk ⇒ thoát 2; gói chưa build ⇒ thoát 1 kèm lệnh build; gói lõi app không cài thì không đụng.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(HERE, '..', 'bin', 'bizcity.mjs');
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });

const pkgDir = (dir, name, version, marker, { built = true } = {}) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, version, type: 'module', exports: { '.': { import: './dist/index.js' } } }, null, 2));
  if (built) { mkdirSync(path.join(dir, 'dist'), { recursive: true }); writeFileSync(path.join(dir, 'dist', 'index.js'), `export const marker = ${JSON.stringify(marker)};\n`); }
};
const git = (cwd, ...args) => spawnSync('git', args, { cwd, encoding: 'utf8' });

/** App như sau `pnpm install`: gói lõi ghim nằm trong kho .pnpm, node_modules/@bizcity/<x> là liên kết tới đó; repo git đã commit. */
function setup({ coreBuilt = true } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'oc-link-'));
  temps.push(root);
  const app = path.join(root, 'shop');
  const core = path.join(root, 'open-silk');
  mkdirSync(app, { recursive: true });
  writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: 'shop', private: true, type: 'module', dependencies: { '@bizcity/server': 'https://example.invalid/bizcity-server-0.8.0-beta.9.tgz' } }, null, 2));
  writeFileSync(path.join(app, 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n");
  writeFileSync(path.join(app, '.gitignore'), 'node_modules/\n');
  writeFileSync(path.join(app, 'main.mjs'), "import { marker } from '@bizcity/server';\nimport { marker as p } from '@bizcity/platform';\nconsole.log(`${marker}|${p}`);\n");
  for (const [name, dir] of [['@bizcity/server', 'server'], ['@bizcity/platform', 'platform']]) {
    const store = path.join(app, 'node_modules', '.pnpm', `${dir}@0.8.0-beta.9`, 'node_modules', '@bizcity', dir);
    pkgDir(store, name, '0.8.0-beta.9', 'pinned');
    mkdirSync(path.join(app, 'node_modules', '@bizcity'), { recursive: true });
    symlinkSync(store, path.join(app, 'node_modules', '@bizcity', dir), 'junction');
  }
  pkgDir(path.join(app, 'node_modules', '@bizcity', 'other-thing'), '@bizcity/other-thing', '1.0.0', 'not-core'); // gói @bizcity không có trong lõi
  git(app, 'init', '-q'); git(app, 'add', '-A'); git(app, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init');
  pkgDir(path.join(core, 'packages', 'server'), '@bizcity/server', '0.8.0-beta.10', 'core-dev', { built: coreBuilt });
  pkgDir(path.join(core, 'packages', 'platform'), '@bizcity/platform', '0.8.0-beta.10', 'core-dev', { built: coreBuilt });
  pkgDir(path.join(core, 'packages', 'catalog'), '@bizcity/catalog', '0.8.0-beta.10', 'core-dev');
  return { app, core };
}
const baseEnv = () => { const e = { ...process.env }; for (const k of ['CI', 'NODE_ENV', 'OPENSILK_CORE_DIR', 'GITHUB_ACTIONS']) delete e[k]; return e; };
const cli = (args, cwd, extra = {}) => {
  const r = spawnSync(process.execPath, [BIN, ...args, '--json'], { cwd, env: { ...baseEnv(), ...extra }, encoding: 'utf8', timeout: 60_000 });
  let res = null; try { res = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { /* assert báo */ }
  return { status: r.status, res, out: r.stdout + r.stderr };
};
const runApp = (app) => spawnSync(process.execPath, ['main.mjs'], { cwd: app, encoding: 'utf8' }).stdout.trim();

test('dev link-core: app chạy mã của bản open-silk cạnh bên; git sạch; chạy lại được; --undo trả bản ghim', () => {
  const { app, core } = setup();
  assert.equal(runApp(app), 'pinned|pinned');
  const r = cli(['dev', 'link-core', '../open-silk'], app);
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.res.data.linked.map((l) => [l.name, l.from, l.to]).sort(), [['@bizcity/platform', '0.8.0-beta.9', '0.8.0-beta.10'], ['@bizcity/server', '0.8.0-beta.9', '0.8.0-beta.10']]);
  assert.deepEqual(r.res.data.skipped, ['@bizcity/other-thing'], 'gói @bizcity không có trong lõi: không đụng');
  assert.equal(realpathSync(path.join(app, 'node_modules', '@bizcity', 'server')), realpathSync(path.join(core, 'packages', 'server')));
  assert.equal(runApp(app), 'core-dev|core-dev', 'app import chạy mã của bản open-silk cạnh bên');
  writeFileSync(path.join(core, 'packages', 'server', 'dist', 'index.js'), 'export const marker = "core-dev-2";\n');
  assert.equal(runApp(app), 'core-dev-2|core-dev', 'sửa lõi ⇒ app chạy ngay, không cài lại');
  assert.equal(git(app, 'status', '--porcelain').stdout, '', 'không đổi tệp nào git theo dõi (package.json, lockfile)');

  const again = cli(['dev', 'link-core', path.join(core)], app);
  assert.equal(again.status, 0, again.out);
  assert.deepEqual(again.res.data.linked, []);
  assert.deepEqual(again.res.data.already.sort(), ['@bizcity/platform', '@bizcity/server']);

  const undo = cli(['dev', 'link-core', '--undo'], app);
  assert.equal(undo.status, 0, undo.out);
  assert.deepEqual(undo.res.data.restored.map((x) => [x.name, x.version]).sort(), [['@bizcity/platform', '0.8.0-beta.9'], ['@bizcity/server', '0.8.0-beta.9']]);
  assert.equal(runApp(app), 'pinned|pinned', 'trả đúng bản ghim');
  assert.ok(lstatSync(path.join(app, 'node_modules', '@bizcity', 'server')).isSymbolicLink(), 'liên kết kho như pnpm để lại');
  assert.equal(existsSync(path.join(app, 'node_modules', '.bizcity-link-core')), false);
  assert.equal(git(app, 'status', '--porcelain').stdout, '');
  assert.equal(cli(['dev', 'link-core', '--undo'], app).res.data.note, 'nothing was linked');
});

test('dev link-core: pnpm install chen giữa (thay liên kết) rồi --undo ⇒ để nguyên bản cài lại, dọn bản cất', () => {
  const { app } = setup();
  assert.equal(cli(['dev', 'link-core', '../open-silk'], app).status, 0);
  // giả lập pnpm install: đặt lại liên kết server về kho
  const at = path.join(app, 'node_modules', '@bizcity', 'server');
  rmSync(at, { recursive: true, force: true }); // gỡ liên kết (không đụng đích)
  symlinkSync(path.join(app, 'node_modules', '.pnpm', 'server@0.8.0-beta.9', 'node_modules', '@bizcity', 'server'), at, 'junction');
  const undo = cli(['dev', 'link-core', '--undo'], app);
  assert.equal(undo.status, 0, undo.out);
  assert.deepEqual(undo.res.data.reinstalled, ['@bizcity/server']);
  assert.deepEqual(undo.res.data.restored.map((x) => x.name), ['@bizcity/platform']);
  assert.equal(runApp(app), 'pinned|pinned');
});

test('dev link-core: CI / production từ chối (2); không phải open-silk (2); chưa build (1, kèm lệnh build); không đổi gì', () => {
  const { app, core } = setup();
  for (const extra of [{ CI: 'true' }, { NODE_ENV: 'production' }]) {
    const r = cli(['dev', 'link-core', '../open-silk'], app, extra);
    assert.equal(r.status, 2, r.out);
    assert.equal(r.res.error.code, 'CLI_LINK_CORE_REFUSED');
  }
  const notCore = cli(['dev', 'link-core', '.'], app);
  assert.equal(notCore.status, 2, notCore.out);
  assert.equal(notCore.res.error.code, 'CLI_CORE_NOT_FOUND');
  const none = cli(['dev', 'link-core'], app);
  assert.equal(none.status, 2);
  assert.equal(runApp(app), 'pinned|pinned', 'từ chối thì không đổi gì');

  const unbuilt = setup({ coreBuilt: false });
  const nb = cli(['dev', 'link-core', '../open-silk'], unbuilt.app);
  assert.equal(nb.status, 1, nb.out);
  assert.equal(nb.res.error.code, 'CLI_LINK_CORE_NOT_BUILT');
  assert.match(nb.res.error.remedy, /run build/);
  assert.equal(runApp(unbuilt.app), 'pinned|pinned');
  assert.ok(core);
});
