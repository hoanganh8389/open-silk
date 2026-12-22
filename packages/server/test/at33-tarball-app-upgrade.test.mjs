// [2026-12-07 10:40 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-33 — CÀI MỚI từ bản ĐÃ PHÁT HÀNH (GitHub Release) rồi NÂNG CẤP lên bộ phát hành vừa đóng từ nguồn hiện tại,
//   app ngoài monorepo (templates/tarball-app), Postgres thật, production. Đi đúng đường của người dùng:
//   ① đóng gói nguồn hiện tại (dong-goi: SHA256SUMS + release-manifest.json + SBOM, tự kiểm) và `kiem-ban-phat-hanh` ĐẠT;
//   ② tải các .tgz của bản đã phát hành, đối chiếu SHA256SUMS đã đăng; cài app bằng URL Release (mạng), migrate, cài module, chạy, ghi dữ liệu;
//   ③ đổi phụ thuộc sang bộ mới (file:, `pnpm install --offline`), migrate lại, cài module (unchanged), chạy: READY, action trả lời, dữ liệu cũ còn,
//      mã lõi đang chạy là bản mới (có export chỉ bản mới có).
//   Không có mạng / không tải được bản đã phát hành ⇒ SKIP (không phải PASS).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { csdlTrong, skip as skipDb } from '../../platform/test/_csdl.mjs';

const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const TPL = path.join(REPO, 'templates', 'tarball-app'); // [2026-12-16 01:00 PM Johnny Chu - Chu Hoàng Anh] UIU-08 — test của monorepo dời ra khỏi mẫu: chép mẫu sang repo riêng không mang theo test chỉ chạy trong monorepo
const VER = JSON.parse(readFileSync(path.join(REPO, 'packages', 'server', 'package.json'), 'utf8')).version;
/** Bản đã phát hành gần nhất (điểm xuất phát của lần nâng cấp). */
const PREV = '0.8.0-beta.7';
const REL = `https://github.com/hoanganh8389/open-silk/releases/download/v${PREV}/`;
const win = process.platform === 'win32';
const within = (p, base) => { const r = path.relative(base, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
const freePort = () => new Promise((ok) => { const s = netServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

/** Tải có thử lại (mạng tới GitHub có lúc rớt giữa chừng). */
async function download(u, tries = 4) {
  for (let i = 1; ; i += 1) {
    try { const r = await fetch(u, { signal: AbortSignal.timeout(120_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); }
    catch (e) { if (i >= tries) throw e; await new Promise((ok) => setTimeout(ok, 1500 * i)); }
  }
}
let sums = null;
try { const r = await fetch(`${REL}SHA256SUMS`, { signal: AbortSignal.timeout(20_000) }); if (r.ok) sums = await r.text(); } catch { sums = null; }
const skip = skipDb || (sums ? false : `không tải được ${REL}SHA256SUMS (không có mạng?)`);

test('AT-33 cài mới từ bản đã phát hành → nâng cấp lên bộ phát hành mới (đã kiểm checksum / SBOM): dữ liệu còn, module unchanged, chạy production', { skip, timeout: 1_200_000 }, async () => {
  const tmp = realpathSync(mkdtempSync(path.join(tmpdir(), 'oc-at33-')));
  assert.ok(!within(tmp, REPO));

  // ① bộ phát hành mới từ nguồn hiện tại + kiểm
  const tgz = path.join(tmp, 'tgz');
  const goc = `file:${tgz.split(path.sep).join('/')}/`;
  const pack = spawnSync(process.execPath, [path.join(REPO, 'tools', 'dong-goi.mjs'), VER, tgz, '--goc', goc], { cwd: REPO, encoding: 'utf8', timeout: 400_000 });
  assert.equal(pack.status, 0, (pack.stdout + pack.stderr).slice(-1500));
  // [2026-12-16 03:47 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-01b — bộ vừa đóng chưa ký (chữ ký do chủ dự án thêm khi phát hành) ⇒ kiểm trước khi ký
  const chk = spawnSync(process.execPath, [path.join(REPO, 'tools', 'kiem-ban-phat-hanh.mjs'), tgz, '--json', '--chua-ky', '--chua-mig'], { encoding: 'utf8' }); // [2026-12-22 09:52 PM Johnny Chu - Chu Hoàng Anh] BIEN-NHAN-MIG — chưa chạy cổng migration app
  assert.equal(chk.status, 0, chk.stdout + chk.stderr);
  const got = JSON.parse(chk.stdout);
  assert.deepEqual({ ok: got.ok, errors: got.errors, state: got.signature.state }, { ok: true, errors: [], state: 'UNSIGNED' });

  // ② bản đã phát hành: tải + đối chiếu SHA256SUMS đã đăng
  const prevDir = path.join(tmp, 'prev'); mkdirSync(prevDir);
  const want = new Map(sums.trim().split('\n').map((l) => { const [h, f] = l.trim().split(/\s+\*?/); return [f.replace(/^\*/, ''), h]; }));
  for (const name of ['server', 'module-sdk', 'platform', 'contracts']) {
    const file = `bizcity-${name}-${PREV}.tgz`;
    const buf = await download(REL + file);
    assert.equal(createHash('sha256').update(buf).digest('hex'), want.get(file), `${file} khớp SHA256SUMS đã đăng`);
    writeFileSync(path.join(prevDir, file), buf);
  }
  const app = path.join(tmp, 'app');
  cpSync(TPL, app, { recursive: true, filter: (src) => !within(src, HERE) && !src.split(path.sep).includes('node_modules') });
  const setDeps = (spec) => {
    const pj = JSON.parse(readFileSync(path.join(app, 'package.json'), 'utf8'));
    // [2026-12-10 08:21 PM Johnny Chu - Chu Hoàng Anh] DK-080 D4 — chỉ gói lõi trỏ sang tarball; fastify / kysely / zod / pg là peer, app khai bản thật
  for (const k of Object.keys(pj.dependencies).filter((d) => d.startsWith('@bizcity/'))) pj.dependencies[k] = spec(k.replace('@bizcity/', 'bizcity-'));
    writeFileSync(path.join(app, 'package.json'), JSON.stringify(pj, null, 2));
  };
  const pnpm = (...a) => spawnSync('pnpm', ['install', '--reporter=append-only', ...a], { cwd: app, encoding: 'utf8', timeout: 600_000, shell: win });
  setDeps((f) => `${REL}${f}-${PREV}.tgz`);
  const i0 = pnpm();
  assert.equal(i0.status, 0, `cài từ Release hỏng: ${(i0.stdout + i0.stderr).slice(-1500)}`);

  const url = await csdlTrong('oc_t_at33_upgrade');
  const env = { ...process.env, DATABASE_URL: url, NODE_ENV: 'production', OTEL_SDK_DISABLED: 'true', JWT_SECRET: 'at33-'.padEnd(48, 'x') };
  delete env.DB_SET_ROLE;
  const op = (a) => spawnSync(process.execPath, ['ops.mjs', ...a], { cwd: app, env, encoding: 'utf8', timeout: 300_000 });
  const probe = () => spawnSync(process.execPath, ['--input-type=module', '-e', "const s = await import('@bizcity/server'); console.log(JSON.stringify({ egress: typeof s.assertEgress }))"], { cwd: app, env, encoding: 'utf8' });
  const start = async () => {
    const port = await freePort();
    const child = spawn(process.execPath, ['main.mjs'], { cwd: app, env: { ...env, PORT: String(port) } });
    let out = '';
    child.stdout.on('data', (b) => { out += b; }); child.stderr.on('data', (b) => { out += b; });
    const done = new Promise((ok) => child.on('exit', (code) => ok(code)));
    for (let i = 0; i < 300 && !/READY/.test(out) && child.exitCode === null; i += 1) await new Promise((ok) => setTimeout(ok, 200));
    return { port, child, done, out: () => out };
  };
  const q = async (sql, args) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(sql, args)).rows; } finally { await c.end(); } };
  const ping = async (s) => { const r = await fetch(`http://127.0.0.1:${s.port}/api/v1/hello/ping`); return { status: r.status, body: await r.json() }; };

  assert.equal(JSON.parse(probe().stdout).egress, 'undefined', `bản ${PREV} chưa có assertEgress (điểm xuất phát đúng là bản cũ)`);
  const m1 = op(['migrate']); assert.equal(m1.status, 0, m1.stdout + m1.stderr);
  const i1 = op(['install']); assert.equal(i1.status, 0, i1.stdout + i1.stderr);
  assert.deepEqual(JSON.parse(/INSTALLED (.*)/.exec(i1.stdout)[1]), { installed: ['hello'], unchanged: [] });
  const s1 = await start();
  try { assert.match(s1.out(), /READY/, s1.out().slice(-1200)); assert.equal((await ping(s1)).status, 200); } finally { s1.child.kill(); await s1.done; }
  await q("INSERT INTO tenants (id, code, name) VALUES (1, 'at33', 'AT33') ON CONFLICT DO NOTHING; INSERT INTO tarball_app_notes (tenant_id, body) VALUES (1, 'ghi trước nâng cấp')");
  const migBefore = await q('SELECT count(*)::int n FROM schema_migrations');

  // ③ nâng cấp lên bộ mới (offline, chỉ tệp đã kiểm)
  setDeps((f) => `${goc}${f}-${VER}.tgz`);
  const i2 = pnpm('--offline');
  assert.equal(i2.status, 0, `nâng cấp (pnpm install --offline) hỏng: ${(i2.stdout + i2.stderr).slice(-1500)}`);
  assert.equal(JSON.parse(probe().stdout).egress, 'function', 'sau nâng cấp, mã lõi đang dùng là bộ mới');
  const m2 = op(['migrate']); assert.equal(m2.status, 0, m2.stdout + m2.stderr);
  const i3 = op(['install']); assert.equal(i3.status, 0, i3.stdout + i3.stderr);
  assert.deepEqual(JSON.parse(/INSTALLED (.*)/.exec(i3.stdout)[1]), { installed: [], unchanged: ['hello'] }, 'module của app không đổi ⇒ unchanged');
  const s2 = await start();
  try {
    assert.match(s2.out(), /READY/, s2.out().slice(-1200));
    assert.equal((await ping(s2)).status, 200);
    const ready = await (await fetch(`http://127.0.0.1:${s2.port}/api/v1/system/health/ready`)).json().then((b) => b.data ?? b.error?.details);
    for (const k of ['database', 'schema', 'modules']) assert.equal(ready.checks[k], 'pass', JSON.stringify(ready));
  } finally { s2.child.kill(); await s2.done; }
  assert.deepEqual((await q('SELECT body FROM tarball_app_notes ORDER BY id')).map((x) => x.body), ['ghi trước nâng cấp'], 'dữ liệu trước nâng cấp còn nguyên');
  assert.ok((await q('SELECT count(*)::int n FROM schema_migrations'))[0].n >= migBefore[0].n);
});
