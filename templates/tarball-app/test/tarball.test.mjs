// [2026-12-07 12:20 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-01 — app NGOÀI monorepo, chỉ manifest + module, lõi cài từ tarball phát hành, không vendor lõi.
//   Chạy thật từ đầu tới cuối: đóng gói lõi hiện tại (tools/dong-goi.mjs --goc file:), chép template sang thư mục tạm của hệ điều hành (ngoài repo),
//   `pnpm install --offline --ignore-workspace` (chỉ kho pnpm cục bộ, không mạng), rồi trên CSDL TRỐNG: thao tác thiếu cấu hình ⇒ dừng, nêu biến;
//   migrate ⇒ lõi + migration app; start production trước khi cài module ⇒ từ chối; installModules ⇒ ghi sổ; start ⇒ action của module trả lời; cài lại ⇒ unchanged.
//   Không vendor: không tệp nào của app ra khỏi thư mục app, @bizcity/* nằm trong node_modules của app (không trỏ về repo), app chỉ import server + module-sdk.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { csdlTrong, skip } from '../../../packages/platform/test/_csdl.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TPL = path.resolve(HERE, '..');
const REPO = path.resolve(TPL, '..', '..');
const VER = JSON.parse(readFileSync(path.join(REPO, 'packages', 'server', 'package.json'), 'utf8')).version;
const win = process.platform === 'win32';
const within = (p, base) => { const r = path.relative(base, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
const walk = (d, out = []) => { for (const e of readdirSync(d, { withFileTypes: true })) { if (e.name === 'node_modules') continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p, out); else out.push(p); } return out; };
const freePort = () => new Promise((ok) => { const s = netServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

test('AT-01 app ngoài monorepo trên tarball: cài offline, migrate, cài module, chạy production; không vendor lõi', { skip, timeout: 900_000 }, async () => {
  const tmp = realpathSync(mkdtempSync(path.join(tmpdir(), 'oc-at01-')));
  assert.ok(!within(tmp, REPO), 'thư mục thử phải nằm ngoài repo');
  const tgz = path.join(tmp, 'tgz');
  const goc = `file:${tgz.split(path.sep).join('/')}/`;
  const pack = spawnSync(process.execPath, [path.join(REPO, 'tools', 'dong-goi.mjs'), VER, tgz, '--goc', goc], { cwd: REPO, encoding: 'utf8', timeout: 400_000 });
  assert.equal(pack.status, 0, `đóng gói lõi hỏng: ${(pack.stdout + pack.stderr).slice(-1500)}`);

  // ── app: chép template (bỏ test/), đổi phụ thuộc sang tệp tarball vừa đóng
  const app = path.join(tmp, 'app');
  cpSync(TPL, app, { recursive: true, filter: (src) => !within(src, HERE) && !src.split(path.sep).includes('node_modules') });
  const pj = JSON.parse(readFileSync(path.join(app, 'package.json'), 'utf8'));
  // [2026-12-10 08:21 PM Johnny Chu - Chu Hoàng Anh] DK-080 D4 — lõi: chỉ server + module-sdk; cộng bốn thư viện dùng chung (peer của lõi, app cấp một bản)
  assert.deepEqual(Object.keys(pj.dependencies).filter((d) => d.startsWith('@bizcity/')).sort(), ['@bizcity/module-sdk', '@bizcity/server'], 'app chỉ khai server + module-sdk của lõi');
  assert.deepEqual(Object.keys(pj.dependencies).filter((d) => !d.startsWith('@bizcity/')).sort(), ['fastify', 'kysely', 'pg', 'zod'], 'app khai bốn thư viện dùng chung (peer của lõi)');
  // [2026-12-10 08:21 PM Johnny Chu - Chu Hoàng Anh] DK-080 D4 — chỉ gói lõi trỏ sang tarball; fastify / kysely / zod / pg là peer, app khai bản thật
  for (const k of Object.keys(pj.dependencies).filter((d) => d.startsWith('@bizcity/'))) pj.dependencies[k] = `${goc}${k.replace('@bizcity/', 'bizcity-')}-${VER}.tgz`;
  writeFileSync(path.join(app, 'package.json'), JSON.stringify(pj, null, 2));
  const inst = spawnSync('pnpm', ['install', '--offline', '--ignore-workspace', '--reporter=append-only'], { cwd: app, encoding: 'utf8', timeout: 400_000, shell: win });
  assert.equal(inst.status, 0, `pnpm install --offline hỏng (kho pnpm cục bộ thiếu gói?): ${(inst.stdout + inst.stderr).slice(-1500)}`);

  // ── không vendor lõi
  const files = walk(app);
  for (const f of files) {
    const s = readFileSync(f, 'utf8');
    assert.doesNotMatch(s, /\.\.\/\.\.\/|packages\/(platform|server|module-sdk)\//, `${path.relative(app, f)} trỏ ra ngoài app / vào mã lõi`);
    for (const m of s.matchAll(/from '(@bizcity\/[^']+)'/g)) assert.ok(['@bizcity/server', '@bizcity/module-sdk'].includes(m[1]), `${path.relative(app, f)} import ${m[1]} — app chỉ dùng mặt tiền server + module-sdk`);
  }
  for (const k of ['server', 'module-sdk']) {
    const real = realpathSync(path.join(app, 'node_modules', '@bizcity', k));
    assert.ok(within(real, app) && !within(real, REPO), `@bizcity/${k} phải được cài vào app (đang ở ${real})`);
  }
  const mainLines = readFileSync(path.join(app, 'main.mjs'), 'utf8').split('\n').filter((l) => l.trim() && !l.trim().startsWith('//'));
  assert.ok(mainLines.length <= 30, `main.mjs ${mainLines.length} dòng mã (đích ≤ 30)`);

  // ── chạy trên CSDL trống
  const url = await csdlTrong('oc_t_at01_tarball');
  const env = { ...process.env, DATABASE_URL: url, NODE_ENV: 'production', OTEL_SDK_DISABLED: 'true', JWT_SECRET: 'at01-'.padEnd(48, 'x') };
  delete env.DB_SET_ROLE;
  const op = (args, extra = {}) => spawnSync(process.execPath, ['ops.mjs', ...args], { cwd: app, env: { ...env, ...extra }, encoding: 'utf8', timeout: 300_000 });

  const noJwt = op(['migrate'], { JWT_SECRET: '' });
  assert.notEqual(noJwt.status, 0);
  // [2026-12-10 09:17 PM Johnny Chu - Chu Hoàng Anh] L-182 — env lõi nạp lười: một dòng UAR_CONFIG_MISSING nêu tên biến, không vết ngăn xếp
  assert.match(noJwt.stderr, /^UAR_CONFIG_MISSING: core configuration is invalid .*JWT_SECRET/m, noJwt.stderr.slice(-800));
  assert.doesNotMatch(noJwt.stderr, /\n\s+at |EnvError/, noJwt.stderr.slice(-800));

  const mig = op(['migrate']);
  assert.equal(mig.status, 0, mig.stdout + mig.stderr);
  assert.ok(Number(/APPLIED (\d+)/.exec(mig.stdout)?.[1]) > 1, `migrate áp lõi + app: ${mig.stdout}`);

  const start = async () => {
    const port = await freePort();
    const child = spawn(process.execPath, ['main.mjs'], { cwd: app, env: { ...env, PORT: String(port) } });
    let out = '';
    child.stdout.on('data', (b) => { out += b; }); child.stderr.on('data', (b) => { out += b; });
    const done = new Promise((ok) => child.on('exit', (code) => ok(code)));
    for (let i = 0; i < 300 && !/READY/.test(out) && child.exitCode === null; i += 1) await new Promise((ok) => setTimeout(ok, 200));
    return { port, child, done, out: () => out };
  };
  const refused = await start();
  const code = await Promise.race([refused.done, new Promise((ok) => setTimeout(() => ok('still running'), 30_000))]);
  if (code === 'still running') { refused.child.kill(); await refused.done; }
  assert.ok(code !== 0 && code !== 'still running', `start trước khi cài module phải dừng (được: ${code}): ${refused.out().slice(-800)}`);
  assert.match(refused.out(), /UAR_MODULE_NOT_INSTALLED/);

  const i1 = op(['install']);
  assert.equal(i1.status, 0, i1.stdout + i1.stderr);
  assert.deepEqual(JSON.parse(/INSTALLED (.*)/.exec(i1.stdout)[1]), { installed: ['hello'], unchanged: [] });

  const s = await start();
  try {
    assert.match(s.out(), /READY/, s.out().slice(-1200));
    const ping = await fetch(`http://127.0.0.1:${s.port}/api/v1/hello/ping`);
    assert.equal(ping.status, 200);
    assert.deepEqual((await ping.json()).data ?? null, { ok: true, module: 'hello' });
    const ready = await (await fetch(`http://127.0.0.1:${s.port}/api/v1/system/health/ready`)).json().then((b) => b.data ?? b.error?.details);
    for (const k of ['database', 'schema', 'modules']) assert.equal(ready.checks[k], 'pass', `readiness ${k}: ${JSON.stringify(ready)}`);
    // ready.checks.role: CSDL thử đăng nhập bằng superuser ⇒ production báo fail (AT-17) — không so ở đây
  } finally { s.child.kill(); await s.done; }

  const i2 = op(['install']);
  assert.deepEqual(JSON.parse(/INSTALLED (.*)/.exec(i2.stdout)[1]), { installed: [], unchanged: ['hello'] }, 'cài lại cùng mã ⇒ unchanged');
});
