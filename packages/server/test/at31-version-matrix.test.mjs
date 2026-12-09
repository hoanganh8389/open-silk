// [2026-12-08 02:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-31 — ba phiên bản ĐỘC LẬP (lõi · Distribution · extension của khách), ghim trong bizcity.lock.json;
//   nâng lõi tương thích KHÔNG sửa extension. Chạy thật, ngoài monorepo, Postgres thật, production, cài offline từ .tgz:
//   lõi 0.8.0-beta.7 (đóng từ nguồn) và 0.8.1 / 0.9.0 (cùng mã, đổi nhãn phiên bản trong gói) · Distribution opensilk-demo 1.0.0 / 1.1.0 / 2.0.0 · extension shop-ext 1.0.0 → 1.0.1.
//   ① (lõi beta.7, dist 1.0.0, ext 1.0.0): migrate, cài, lock ghim ba phiên bản + vân mã lõi + vân Distribution, READY, cả hai action trả lời;
//   ② nâng lõi lên 0.8.1: tệp của extension không đổi một byte; lock cũ ⇒ production từ chối, lệch DUY NHẤT là lõi; lock lại ⇒ chỉ khối lõi đổi; module unchanged; READY;
//   ③ nâng Distribution lên 1.1.0: lệch chỉ Distribution + module của nó; lock lại; module Distribution upgraded, extension unchanged; READY, action báo 1.1.0;
//   ④ nâng riêng extension lên 1.0.1: lock lại ⇒ chỉ module shop-ext đổi; lõi + Distribution giữ nguyên;
//   ⑤ ngoài khoảng: Distribution 2.0.0 (extension cần ^1.0.0) ⇒ cài module bị chặn, nêu demo-sales; lõi 0.9.0 (extension cần <0.9.0) ⇒ không nạp, nêu requires.core.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { csdlTrong, skip } from '../../platform/test/_csdl.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const FIX = path.join(HERE, 'fixtures', 'at31');
const VER = JSON.parse(readFileSync(path.join(REPO, 'packages', 'server', 'package.json'), 'utf8')).version;
const { tgzEntries } = await import(new URL('../../../tools/ban-phat-hanh.mjs', import.meta.url).href);
const win = process.platform === 'win32';
const within = (p, base) => { const r = path.relative(base, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
const freePort = () => new Promise((ok) => { const s = netServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const posix = (p) => p.split(path.sep).join('/');

/** Ghi .tgz (ustar tối thiểu) từ [{ name, body }]. */
function writeTgz(file, entries) {
  const blocks = [];
  for (const { name, body } of entries) {
    const h = Buffer.alloc(512);
    let nm = name, prefix = '';
    if (Buffer.byteLength(nm) > 100) { // ustar: tên dài tách thành prefix (≤155) + name (≤100) tại một dấu /
      let j = nm.indexOf('/');
      while (j >= 0 && Buffer.byteLength(nm.slice(j + 1)) > 100) j = nm.indexOf('/', j + 1);
      prefix = nm.slice(0, j); nm = nm.slice(j + 1);
    }
    h.write(nm, 0, 100); h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
    h.write(body.length.toString(8).padStart(11, '0') + '\0', 124); h.write('00000000000\0', 136);
    h.write('        ', 148); h.write('0', 156); h.write('ustar\0', 257); h.write('00', 263); h.write(prefix, 345, 155);
    let sum = 0; for (const b of h) sum += b;
    h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
    blocks.push(h, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  writeFileSync(file, gzipSync(Buffer.concat(blocks)));
}
/** Bộ lõi cùng mã, đổi nhãn phiên bản `from` → `to` (package.json + URL phụ thuộc @bizcity/* trỏ thư mục mới). */
function relabelCore(srcDir, outDir, from, to) {
  mkdirSync(outDir, { recursive: true });
  const goc = `file:${posix(outDir)}/`;
  for (const f of readdirSync(srcDir).filter((x) => x.endsWith(`-${from}.tgz`))) {
    const entries = tgzEntries(path.join(srcDir, f)).map((e) => {
      if (e.name !== 'package/package.json') return e;
      const pj = JSON.parse(e.body.toString('utf8'));
      pj.version = to;
      for (const k of ['dependencies', 'optionalDependencies']) for (const [d, v] of Object.entries(pj[k] ?? {})) if (d.startsWith('@bizcity/')) pj[k][d] = `${goc}${d.replace('@bizcity/', 'bizcity-')}-${to}.tgz`;
      return { name: e.name, body: Buffer.from(JSON.stringify(pj, null, 2) + '\n') };
    });
    writeTgz(path.join(outDir, f.replace(`-${from}.tgz`, `-${to}.tgz`)), entries);
  }
  return goc;
}
/** Gói Distribution phiên bản `ver` từ fixture. */
// [2026-12-07 06:29 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-31 — fixture Distribution ở fixtures/at31/distribution/ (trước là dist/: luật dist/ của .gitignore chặn nên chưa từng vào git ⇒ test hỏng trên mọi bản clone, ENOENT).
const DIST_FIX = path.join(FIX, 'distribution');
function packDist(outDir, ver) {
  const walk = (d, out = []) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, out); else out.push(p); } return out; };
  const entries = walk(DIST_FIX).map((p) => {
    let body = readFileSync(p);
    if (p.endsWith('.json')) body = Buffer.from(body.toString('utf8').replace(/__VER__/g, ver));
    return { name: `package/${posix(path.relative(DIST_FIX, p))}`, body };
  });
  const file = path.join(outDir, `opensilk-demo-distribution-${ver}.tgz`);
  writeTgz(file, entries);
  return `file:${posix(file)}`;
}
/** Vân các tệp của extension (mã + migration + điểm nạp), không gồm package.json / lock / node_modules. */
function extFingerprint(app) {
  const h = createHash('sha256');
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { if (['node_modules', 'package.json', 'bizcity.lock.json', 'pnpm-lock.yaml'].includes(e.name)) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else h.update(posix(path.relative(app, p))).update('\0').update(readFileSync(p)); } };
  walk(app);
  return h.digest('hex');
}

test('AT-31 lõi · Distribution · extension: ba phiên bản độc lập trong lock; nâng lõi tương thích không sửa extension; ngoài khoảng ⇒ chặn', { skip, timeout: 1_800_000 }, async () => {
  const tmp = realpathSync(mkdtempSync(path.join(tmpdir(), 'oc-at31-')));
  assert.ok(!within(tmp, REPO));
  const c7 = path.join(tmp, `core-${VER}`);
  const goc7 = `file:${posix(c7)}/`;
  const pack = spawnSync(process.execPath, [path.join(REPO, 'tools', 'dong-goi.mjs'), VER, c7, '--goc', goc7], { cwd: REPO, encoding: 'utf8', timeout: 400_000 });
  assert.equal(pack.status, 0, `đóng gói lõi hỏng: ${(pack.stdout + pack.stderr).slice(-1500)}`);
  const goc81 = relabelCore(c7, path.join(tmp, 'core-0.8.1'), VER, '0.8.1');
  const goc90 = relabelCore(c7, path.join(tmp, 'core-0.9.0'), VER, '0.9.0');
  const distDir = path.join(tmp, 'dist'); mkdirSync(distDir);
  const D = { '1.0.0': packDist(distDir, '1.0.0'), '1.1.0': packDist(distDir, '1.1.0'), '2.0.0': packDist(distDir, '2.0.0') };

  const app = path.join(tmp, 'app');
  cpSync(path.join(FIX, 'ext'), app, { recursive: true });
  const setDeps = (goc, dist) => {
    const pj = JSON.parse(readFileSync(path.join(app, 'package.json'), 'utf8'));
    for (const k of ['@bizcity/server', '@bizcity/module-sdk']) pj.dependencies[k] = `${goc}${k.replace('@bizcity/', 'bizcity-')}-${goc === goc7 ? VER : goc === goc81 ? '0.8.1' : '0.9.0'}.tgz`;
    pj.dependencies['opensilk-demo-distribution'] = dist;
    writeFileSync(path.join(app, 'package.json'), JSON.stringify(pj, null, 2) + '\n');
    const r = spawnSync('pnpm', ['install', '--offline', '--ignore-workspace', '--reporter=append-only'], { cwd: app, encoding: 'utf8', timeout: 400_000, shell: win });
    assert.equal(r.status, 0, `pnpm install --offline hỏng: ${(r.stdout + r.stderr).slice(-1500)}`);
  };
  const url = await csdlTrong('oc_t_at31_matrix');
  const env = { ...process.env, DATABASE_URL: url, NODE_ENV: 'production', OTEL_SDK_DISABLED: 'true', JWT_SECRET: 'at31-'.padEnd(48, 'x') };
  delete env.DB_SET_ROLE;
  const op = (a) => spawnSync(process.execPath, ['ops.mjs', a], { cwd: app, env, encoding: 'utf8', timeout: 300_000 });
  const ok = (r) => { assert.equal(r.status, 0, (r.stdout + r.stderr).slice(-1500)); return r.stdout; };
  const lockNow = () => JSON.parse(readFileSync(path.join(app, 'bizcity.lock.json'), 'utf8'));
  const installed = () => JSON.parse(/INSTALLED (.*)/.exec(ok(op('install')))[1]);
  const start = async () => {
    const port = await freePort();
    const child = spawn(process.execPath, ['main.mjs'], { cwd: app, env: { ...env, PORT: String(port) } });
    let out = '';
    child.stdout.on('data', (b) => { out += b; }); child.stderr.on('data', (b) => { out += b; });
    const done = new Promise((res) => child.on('exit', res));
    for (let i = 0; i < 300 && !/READY|REFUSED/.test(out) && child.exitCode === null; i += 1) await new Promise((res) => setTimeout(res, 200));
    const refused = /REFUSED (.*)/.exec(out);
    if (refused) { await done; return { refused: JSON.parse(refused[1]), out }; }
    assert.match(out, /READY/, out.slice(-1500));
    try {
      const get = async (p) => (await (await fetch(`http://127.0.0.1:${port}${p}`)).json());
      const unwrap = (b) => b.data ?? b;
      return { dist: unwrap(await get('/api/v1/demo-sales/info')), ext: unwrap(await get('/api/v1/shop-ext/status')), ready: ((b) => b.data ?? b.error?.details)(await get('/api/v1/system/health/ready')), out };
    } finally { child.kill(); await done; }
  };
  /** Khối nào của lock đổi (bỏ digest / generatedAt). */
  const changed = (a, b) => {
    const out = [];
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (k === 'digest' || k === 'generatedAt') continue;
      if (k === 'modules') { for (const m of new Set([...a.modules, ...b.modules].map((x) => x.key))) if (JSON.stringify(a.modules.find((x) => x.key === m)) !== JSON.stringify(b.modules.find((x) => x.key === m))) out.push(`module:${m}`); continue; }
      if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push(k);
    }
    return out.sort();
  };

  // ① lõi beta.7 · Distribution 1.0.0 · extension 1.0.0
  setDeps(goc7, D['1.0.0']);
  ok(op('migrate'));
  assert.deepEqual(installed(), { installed: ['demo-sales', 'shop-ext'], upgraded: [], unchanged: [] });
  ok(op('lock'));
  const L1 = lockNow();
  assert.equal(L1.core.version, VER);
  assert.match(L1.coreDigest, /^sha256:[0-9a-f]{64}$/);
  assert.deepEqual({ id: L1.distribution.id, version: L1.distribution.version }, { id: 'opensilk-demo', version: '1.0.0' });
  assert.match(L1.distribution.digest, /^sha256:/);
  assert.deepEqual(L1.modules.map((m) => [m.key, m.version]), [['demo-sales', '1.0.0'], ['shop-ext', '1.0.0']]);
  assert.deepEqual(L1.modules.find((m) => m.key === 'shop-ext').requires, { 'demo-sales': '^1.0.0' });
  assert.ok(L1.migrations.some((m) => m.source === 'opensilk-demo' && m.file === '0100_demo_sales.sql') && L1.migrations.some((m) => m.source === 'shop-ext'));
  const s1 = await start();
  assert.equal(s1.refused, undefined, s1.out);
  assert.deepEqual([s1.dist.version, s1.ext.version], ['1.0.0', '1.0.0']);
  for (const k of ['database', 'schema', 'modules']) assert.equal(s1.ready.checks[k], 'pass', JSON.stringify(s1.ready));
  assert.equal(s1.ready.checks.lock, 'pass');
  const fpExt = extFingerprint(app);

  // ② nâng lõi tương thích 0.8.1 — extension không sửa
  setDeps(goc81, D['1.0.0']);
  assert.equal(extFingerprint(app), fpExt, 'tệp của extension không đổi khi nâng lõi');
  const r2 = await start();
  assert.deepEqual(r2.refused, { code: 'UAR_LOCK_DRIFT', details: [`core ${VER} locked, 0.8.1 installed`] }, 'lock cũ ⇒ chỉ lõi lệch');
  ok(op('lock'));
  const L2 = lockNow();
  assert.deepEqual(changed(L1, L2), ['core', 'coreDigest'], 'lock lại sau khi nâng lõi: chỉ khối lõi đổi');
  assert.equal(L2.core.version, '0.8.1');
  assert.match(ok(op('migrate')), /APPLIED 0/);
  assert.deepEqual(installed(), { installed: [], upgraded: [], unchanged: ['demo-sales', 'shop-ext'] });
  const s2 = await start();
  assert.equal(s2.refused, undefined, s2.out);
  assert.deepEqual([s2.dist.version, s2.ext.version, s2.ready.checks.lock], ['1.0.0', '1.0.0', 'pass']);

  // ③ nâng Distribution 1.1.0 — lõi, extension giữ nguyên
  setDeps(goc81, D['1.1.0']);
  assert.equal(extFingerprint(app), fpExt);
  const r3 = await start();
  assert.equal(r3.refused?.code, 'UAR_LOCK_DRIFT', r3.out);
  assert.deepEqual(r3.refused.details.slice().sort(), ['distribution opensilk-demo 1.0.0 locked, 1.1.0 installed', 'module demo-sales version 1.0.0 locked, 1.1.0 present']);
  ok(op('lock'));
  const L3 = lockNow();
  assert.deepEqual(changed(L2, L3), ['distribution', 'module:demo-sales']);
  const i3 = installed();
  assert.deepEqual(i3.upgraded, [{ key: 'demo-sales', from: '1.0.0', to: '1.1.0' }]);
  assert.deepEqual(i3.unchanged, ['shop-ext']);
  const s3 = await start();
  assert.deepEqual([s3.dist.version, s3.ext.version, s3.ready.checks.lock], ['1.1.0', '1.0.0', 'pass']);

  // ④ nâng riêng extension 1.0.1
  const em = path.join(app, 'modules', 'shop-ext', 'bizcity.module.json');
  writeFileSync(em, readFileSync(em, 'utf8').replace('"version": "1.0.0"', '"version": "1.0.1"'));
  ok(op('lock'));
  const L4 = lockNow();
  assert.deepEqual(changed(L3, L4), ['module:shop-ext']);
  assert.deepEqual([L4.core.version, L4.distribution.version], ['0.8.1', '1.1.0']);
  assert.deepEqual(installed().upgraded, [{ key: 'shop-ext', from: '1.0.0', to: '1.0.1' }]);
  const s4 = await start();
  assert.deepEqual([s4.dist.version, s4.ext.version], ['1.1.0', '1.0.1']);

  // ⑤ ngoài khoảng extension khai: Distribution 2.0.0, lõi 0.9.0
  setDeps(goc81, D['2.0.0']);
  const i5 = op('install');
  assert.notEqual(i5.status, 0, 'Distribution 2.0.0 ngoài ^1.0.0 ⇒ không cài');
  assert.match(i5.stdout + i5.stderr, /demo-sales/);
  assert.match(i5.stdout + i5.stderr, /\^1\.0\.0/);
  setDeps(goc90, D['1.1.0']);
  const i6 = op('install');
  assert.notEqual(i6.status, 0, 'lõi 0.9.0 ngoài <0.9.0 ⇒ module không nạp');
  assert.match(i6.stdout + i6.stderr, /requires\.core ">=0\.8\.0-beta\.7 <0\.9\.0" không khớp bản lõi đang chạy 0\.9\.0/);
  assert.equal(extFingerprint(app) !== fpExt, true, 'chỉ bước ④ (chủ ý nâng extension) đổi tệp extension');
});
