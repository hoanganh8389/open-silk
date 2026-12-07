// [2026-12-07 10:38 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 4 (ADR-0014 D1, D2) — `bizcity template …` gom tools/opensilk-template.mjs (lane I) vào CLI lõi.
//   Tiến trình thật: kết quả CLI = kết quả hàm của công cụ (list / check / kế hoạch create); create chép đúng tệp, thay {{tham số}}, ghi lock, không ghi đè;
//   khuôn bị sửa ⇒ TPL-4; digest --write chỉ đổi trường digest; khuôn không hợp lõi ⇒ TPL-3; tham số / khuôn sai ⇒ mã TPL-*, thoát 1; dùng sai / không có bản open-silk ⇒ thoát 2.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const BIN = path.join(HERE, '..', 'bin', 'bizcity.mjs');
const T = await import(pathToFileURL(path.join(ROOT, 'tools', 'opensilk-template.mjs')).href);
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = mkdtempSync(path.join(tmpdir(), 'oc-tpl-')); temps.push(d); return d; };

const env = () => { const e = { ...process.env }; for (const k of ['OPENSILK_CORE_DIR', 'OPENSILK_TEMPLATES', 'CI']) delete e[k]; return e; };
const cli = (args, { cwd = ROOT, extra = {} } = {}) => {
  const r = spawnSync(process.execPath, [BIN, ...args, '--json'], { cwd, env: { ...env(), ...extra }, encoding: 'utf8', timeout: 120_000 });
  let res = null; try { res = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { /* assert báo */ }
  return { status: r.status, res, out: r.stdout + r.stderr };
};
const slash = (p) => p.split(path.sep).join('/');

test('template list / check: cùng kết quả với hàm của tools/opensilk-template.mjs', async () => {
  const r = cli(['template', 'list']);
  const tool = await T.listTemplates();
  assert.equal(r.status, tool.every((t) => t.ok) ? 0 : 1, r.out);
  const data = r.status === 0 ? r.res.data : r.res.error.details;
  assert.deepEqual(data.templates.map((t) => [t.id, t.version, t.ok, t.coreRange, t.dir]), tool.map((t) => [t.id, t.version, t.ok, t.coreRange, slash(t.dir)]));
  assert.ok(data.templates.some((t) => t.id === 'minimal-app'));

  const c = cli(['template', 'check', 'templates/minimal-app']);
  const tc = await T.checkTemplate(path.join(ROOT, 'templates', 'minimal-app'));
  assert.equal(c.status, 0, c.out);
  assert.deepEqual(c.res.data, { id: tc.manifest.id, version: tc.manifest.version, files: tc.files.length, digest: tc.digest, core: tc.core, coreRange: tc.manifest.compat.core, compatible: true });
});

test('template create: --dry-run không ghi; tạo thật chép đúng tệp của kế hoạch, thay {{appName}}, ghi lock; không ghi đè; --param lặp được', async () => {
  const base = tmp();
  const dest = path.join(base, 'my-notes');
  const dry = cli(['template', 'create', 'my-notes', '--template', 'minimal-app', '--to', dest, '--dry-run']);
  assert.equal(dry.status, 0, dry.out);
  assert.equal(dry.res.data.dryRun, true);
  assert.equal(existsSync(dest), false, 'dry-run không ghi gì');
  const plan = await T.createApp({ name: 'my-notes', template: 'minimal-app', to: dest, dryRun: true });
  assert.deepEqual(dry.res.data.files, plan.files, 'kế hoạch giống hàm của công cụ');

  const r = cli(['template', 'create', 'my-notes', '--template', 'minimal-app', '--to', dest, '--param', 'appName=my-notes', '--param', 'extra=1', '--by', 'tester']);
  assert.equal(r.status, 0, r.out);
  for (const f of plan.files) assert.ok(existsSync(path.join(dest, f.file)), f.file);
  const lock = JSON.parse(readFileSync(path.join(dest, T.LOCK), 'utf8'));
  assert.equal(lock.template, 'minimal-app');
  assert.equal(lock.createdBy, 'tester');
  assert.deepEqual(lock.params, { appName: 'my-notes', extra: '1' }, '--param lặp được, giữ cả hai');
  const rendered = plan.files.filter((f) => f.render).map((f) => readFileSync(path.join(dest, f.file), 'utf8'));
  assert.ok(rendered.length && rendered.every((t) => !t.includes('{{appName}}')), 'tệp render đã thay {{appName}}');
  assert.ok(rendered.some((t) => t.includes('my-notes')));

  const before = readdirSync(dest).sort();
  const again = cli(['template', 'create', 'my-notes', '--template', 'minimal-app', '--to', dest]);
  assert.equal(again.status, 1, again.out);
  assert.equal(again.res.error.code, 'TPL-6');
  assert.deepEqual(readdirSync(dest).sort(), before, 'không ghi đè');

  // đường dẫn tương đối theo thư mục gọi lệnh
  const rel = cli(['template', 'create', 'rel-app', '--template', path.join(ROOT, 'templates', 'minimal-app'), '--core', ROOT], { cwd: base });
  assert.equal(rel.status, 0, rel.out);
  assert.equal(rel.res.data.to, slash(path.join(base, 'rel-app')));
});

test('template digest / check trên bản sao: sửa tệp ⇒ TPL-4; digest --write chỉ đổi trường digest; lõi không khớp ⇒ TPL-3', () => {
  const dir = path.join(tmp(), 'tpl');
  cpSync(path.join(ROOT, 'templates', 'minimal-app'), dir, { recursive: true });
  const manifestFile = path.join(dir, T.MANIFEST);
  const m0 = JSON.parse(readFileSync(manifestFile, 'utf8'));
  writeFileSync(path.join(dir, 'README.md'), `${readFileSync(path.join(dir, 'README.md'), 'utf8')}\nchanged\n`);
  const bad = cli(['template', 'check', dir]);
  assert.equal(bad.status, 1, bad.out);
  assert.equal(bad.res.error.code, 'TPL-4');
  const d = cli(['template', 'digest', dir]);
  assert.equal(d.status, 0);
  assert.equal(d.res.data.written, false);
  assert.notEqual(d.res.data.digest, m0.digest);
  assert.equal(JSON.parse(readFileSync(manifestFile, 'utf8')).digest, m0.digest, 'không --write thì không ghi');
  const w = cli(['template', 'digest', dir, '--write']);
  assert.equal(w.res.data.written, true);
  const m1 = JSON.parse(readFileSync(manifestFile, 'utf8'));
  assert.deepEqual({ ...m1, digest: m0.digest }, m0, 'chỉ trường digest đổi');
  assert.equal(cli(['template', 'check', dir]).status, 0);

  writeFileSync(manifestFile, `${JSON.stringify({ ...m1, compat: { ...m1.compat, core: '>=9.0.0 <10.0.0' } }, null, 2)}\n`);
  const nc = cli(['template', 'check', dir]);
  assert.equal(nc.status, 1, nc.out);
  assert.equal(nc.res.error.code, 'TPL-3');
  assert.equal(nc.res.error.details.compatible, false);
});

test('template: mã TPL-* thoát 1; dùng sai / không có bản open-silk thoát 2', () => {
  for (const [args, code] of [
    [['template', 'create', 'x-app', '--template', 'khong-co'], 'TPL-1'],
    [['template', 'create', 'Bad Name', '--template', 'minimal-app', '--dry-run'], 'TPL-7'],
    [['template', 'create', 'ok-app', '--template', 'minimal-app', '--param', 'novalue', '--dry-run'], 'TPL-7'],
  ]) {
    const r = cli(args);
    assert.equal(r.status, 1, `${args.join(' ')}: ${r.out}`);
    assert.equal(r.res.error.code, code, r.out);
  }
  for (const args of [['template', 'check'], ['template', 'create', 'x-app'], ['template', 'digest']]) {
    const r = cli(args);
    assert.equal(r.status, 2, `${args.join(' ')}: ${r.out}`);
    assert.equal(r.res.error.code, 'CLI_USAGE');
  }
  const away = cli(['template', 'list'], { cwd: tmp() });
  assert.equal(away.status, 2, away.out);
  assert.equal(away.res.error.code, 'CLI_CORE_NOT_FOUND');
  const wrong = cli(['template', 'list', '--core', tmp()]);
  assert.equal(wrong.status, 2);
  assert.equal(wrong.res.error.code, 'CLI_CORE_NOT_FOUND');
});
