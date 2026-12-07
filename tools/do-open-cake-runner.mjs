#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-AT-26 — đo open-cake trên Universal App Runner từ PHÍA LÕI, không sửa repo open-cake (chủ chọn 2026-12-07):
//   chép open-cake (git clone, mặc định main trên GitHub) vào thư mục TẠM, trỏ @bizcity/* về các .tgz lõi, rồi chạy NGUYÊN bộ test của open-cake ở ba chế độ:
//     legacy  đường hôm nay: Fastify + runtime.ts của cake
//     core    mọi action qua runAction của lõi (công tắc sẵn có của cake: CAKE_CORE_RUNTIME=all)
//     runner  app dựng bằng createServer của @bizcity/server: lõi lo Fastify, request-context, lỗi, quan sát, health / ready, xác thực, action lõi
//             (meta, Bàn soi, module, repair); phần riêng của cake (route REST của action, đăng nhập, cổng nhận Hub, tệp, luồng SSE, POS, chẩn đoán)
//             gắn qua `extend`. Vỏ này chỉ nằm trong bản chép tạm (VO_RUNNER bên dưới) — là bản nháp main.ts cho maintainer open-cake.
//   Kèm một phép ĐỘT BIẾN: vỏ Runner ném lỗi ⇒ test tầng HTTP phải không đạt (chứng minh chế độ runner thật sự đi qua createServer).
//   Dùng:
//     node tools/do-open-cake-runner.mjs --tgz <thư mục .tgz lõi> [--cake <git url | thư mục>] [--ref main] [--json] [--giu]
//   .tgz lõi: `pnpm run build && node tools/dong-goi.mjs <phiên bản> <thư mục> --goc file:<thư mục>/` (bản đang sửa) hoặc tải từ GitHub Release.
//   Cần TEST_DATABASE_URL (vai tạo được database); bộ test open-cake tạo / xoá database có chữ "test" (R-STD-SEC-5 của open-cake).
//   Thoát 0 = core và runner NGANG BẰNG đường cũ (không hỏng thêm test nào; test hỏng sẵn ở đường cũ là của app, liệt kê riêng) và đột biến bị bắt;
//   1 = có chỗ lệch (in tên test); 2 = dùng sai / không dựng được.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const JSON_OUT = process.argv.includes('--json');
const KEEP = process.argv.includes('--giu');
const say = (msg) => { if (JSON_OUT) console.log(JSON.stringify({ ok: false, error: msg })); else console.error(`do-open-cake-runner: ${msg}`); };
const die = (code, msg) => { say(msg); process.exit(code); };
class Stop extends Error { constructor(code, msg) { super(msg); this.exit = code; } }
/** Trong lúc đã có bản chép tạm: dừng qua `finally` (dọn thư mục). */
const stop = (code, msg) => { throw new Stop(code, msg); };
const TGZ = arg('--tgz'); const CAKE = arg('--cake', 'https://github.com/hoanganh8389/open-cake.git'); const REF = arg('--ref', 'main');
const BASE = process.env.TEST_DATABASE_URL;
if (!TGZ || !existsSync(TGZ)) die(2, 'cần --tgz <thư mục chứa bizcity-*.tgz>');
if (!BASE) die(2, 'cần TEST_DATABASE_URL (vai tạo được database)');
const tgz = Object.fromEntries(readdirSync(TGZ).map((f) => /^bizcity-(.+)-\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\.tgz$/.exec(f)).filter(Boolean).map((m) => [`@bizcity/${m[1]}`, path.resolve(TGZ, m[0])]));
for (const need of ['@bizcity/platform', '@bizcity/server', '@bizcity/contracts']) if (!tgz[need]) die(2, `thiếu ${need} trong ${TGZ}`);
/** package.json bên trong một .tgz (đọc tar thuần, không gọi `tar`). */
function packageJsonIn(file) {
  const buf = gunzipSync(readFileSync(file));
  for (let o = 0; o + 512 <= buf.length;) {
    const name = buf.toString('utf8', o, o + 100).replace(/\0.*$/s, '');
    if (!name) break;
    const size = parseInt(buf.toString('utf8', o + 124, o + 136).replace(/\0.*$/s, '').trim() || '0', 8);
    if (name === 'package/package.json') return JSON.parse(buf.toString('utf8', o + 512, o + 512 + size));
    o += 512 + Math.ceil(size / 512) * 512;
  }
  return null;
}
// App phải trỏ @bizcity/* ĐÚNG KIỂU các gói lõi trỏ nhau (URL Release, hay `file:<thư mục>/` khi đóng bằng --goc) — khác kiểu ⇒ hai bản lõi trong một app
//   (server dùng bản platform này, app dùng bản kia: xác thực, sổ action lệch nhau).
const platformSpec = packageJsonIn(tgz['@bizcity/server'])?.dependencies?.['@bizcity/platform'];
const platformFile = path.basename(tgz['@bizcity/platform']);
if (!platformSpec?.endsWith(platformFile)) die(2, `@bizcity/server trong ${TGZ} trỏ @bizcity/platform = "${platformSpec}", không phải ${platformFile} cùng bộ`);
const PREFIX = platformSpec.slice(0, -platformFile.length);
const specOf = (name) => `${PREFIX}${path.basename(tgz[name])}`;

const VO_RUNNER = `// UAR-AT-26 — vỏ đo (chỉ trong bản chép tạm, không thuộc open-cake): cùng các phần của buildApp(), do createServer của @bizcity/server dựng.
import type { FastifyInstance } from 'fastify';
import { createServer } from '@bizcity/server';
import { authOf, requirePermission } from '@bizcity/platform/core/auth';
import { db } from '@bizcity/platform/db/client';
import { ALL_ACTIONS } from '@open-cake/contracts';
import { catalogHandlers } from './catalog.js';
import { careCommandHandlers } from './care/commands.js';
import { memberHandlers } from './care/members.js';
import { inboxHandlers } from './care/inbox.js';
import { registerIngress } from './care/ingress.js';
import { CAKE_MIGRATIONS_DIR } from './migrate.js';
import { recordHandlers } from './records.js';
import { registerClientErrors } from './client-errors.js';
import { registerStream } from './stream.js';
import { registerCakeAuthz } from './auth/authz.js';
import { registerAuthRoutes } from './auth/routes.js';
import { staffHandlers } from './auth/staff.js';
import { apiKeyHandlers } from './auth/apikeys.js';
import { failure, registerActions } from './runtime.js';
import { orderHandlers } from './orders/service.js';
import { linkHandlers } from './orders/link.js';
import { partnerHandlers } from './orders/partner.js';
import { sendHandlers } from './care/send.js';
import { channelOpHandlers } from './care/channel-ops.js';
import { channelLinkHandlers } from './care/channel-link.js';
import { registerPosEvents } from './orders/pos-events.js';
import { fileHandlers, registerFileRoutes } from './storage/routes.js';
import { registerDiagnostics } from './care/diagnose.js';
import { coreRoutes } from './core-reads.js';

export async function buildRunnerApp(opts: { tenant?: string; logger?: boolean; hub?: { key: string; secret: string; now?: () => number }; stream?: { maxMs?: number; pingMs?: number } } = {}): Promise<FastifyInstance> {
  if (process.env.AT26_MUTANT) throw new Error('AT26 mutant: harness disabled');
  registerCakeAuthz();
  const handlers = { ...catalogHandlers, ...inboxHandlers, ...careCommandHandlers, ...memberHandlers, ...staffHandlers, ...apiKeyHandlers, ...recordHandlers, ...orderHandlers, ...linkHandlers, ...partnerHandlers, ...sendHandlers, ...channelOpHandlers, ...channelLinkHandlers };
  const srv = await createServer({
    migrations: [{ name: 'cake', dir: CAKE_MIGRATIONS_DIR }], service: 'open-cake-api', version: '0.1.0', profile: 'dev', logger: false, tracing: false,
    extend: async (app) => {
      registerAuthRoutes(app, { devTenant: opts.tenant });
      registerFileRoutes(app);
      registerActions(app, ALL_ACTIONS, { ...handlers, ...fileHandlers });
      app.get<{ Params: { id: string } }>('/api/v1/evidence/:id', { preHandler: requirePermission('reports:read') }, async (req) => {
        if (!/^[1-9][0-9]{0,18}$/.test(req.params.id)) throw failure('VALIDATION_ERROR', 'Mã bằng chứng không hợp lệ.', { field: 'id' });
        const r = await db.selectFrom('audit_logs').select(['id', 'created_at', 'actor', 'actor_kind', 'action', 'object_type', 'object_id', 'result_ok', 'result_code', 'request_id', 'idempotency_key', 'input_hash', 'chain_seq', 'prev_hash', 'hash'] as never)
          .where('tenant_id', '=', authOf(req).tenantId).where('id', '=', req.params.id).executeTakeFirst() as Record<string, unknown> | undefined;
        if (!r) throw failure('NOT_FOUND', 'Không tìm thấy bằng chứng.');
        return { ok: true, data: { ...r, id: String(r.id), created_at: new Date(r.created_at as string).toISOString() } };
      });
      app.get('/api/v1/system/actions', { config: { public: true } }, async () => ({ ok: true, data: { implemented: Object.keys(handlers).sort(), total: ALL_ACTIONS.length } }));
      app.get('/api/v1/system/core-routes', { config: { public: true } }, async () => ({ ok: true, data: coreRoutes() }));
      registerIngress(app, opts.hub);
      registerClientErrors(app);
      registerPosEvents(app);
      registerDiagnostics(app);
      registerStream(app, opts.stream);
    },
  });
  await srv.app.ready();
  return srv.app;
}
`;

const work = mkdtempSync(path.join(tmpdir(), 'at26-cake-'));
// pnpm / npx là .cmd trên Windows ⇒ cần shell: truyền MỘT chuỗi lệnh (tham số ở đây không chứa dấu cách / ký tự shell). node gọi thẳng, không shell.
const sh = (line, opts = {}) => spawnSync(line, { cwd: work, encoding: 'utf8', shell: true, maxBuffer: 64 << 20, ...opts });
const node = (args, opts = {}) => spawnSync(process.execPath, args, { cwd: work, encoding: 'utf8', maxBuffer: 64 << 20, ...opts });
try {
  // 1. bản chép tạm của open-cake
  if (existsSync(CAKE)) execFileSync('git', ['clone', '-q', '--depth', '1', '--branch', REF, `file://${path.resolve(CAKE).replace(/\\/g, '/')}`, work]);
  else execFileSync('git', ['clone', '-q', '--depth', '1', '--branch', REF, CAKE, work]);
  const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: work, encoding: 'utf8' }).trim();
  // 2. @bizcity/* ⇒ .tgz đã cho; api thêm @bizcity/server
  for (const pj of ['apps/api/package.json', 'apps/web/package.json']) {
    const f = path.join(work, pj); if (!existsSync(f)) continue;
    const j = JSON.parse(readFileSync(f, 'utf8'));
    for (const sec of ['dependencies', 'devDependencies']) for (const k of Object.keys(j[sec] ?? {})) if (tgz[k]) j[sec][k] = specOf(k);
    if (pj === 'apps/api/package.json') j.dependencies['@bizcity/server'] = specOf('@bizcity/server');
    writeFileSync(f, JSON.stringify(j, null, 2));
  }
  // 3. vỏ Runner + móc vào buildApp (chỉ khi AT26_RUNNER)
  writeFileSync(path.join(work, 'apps/api/src/runner-main.ts'), VO_RUNNER);
  const sf = path.join(work, 'apps/api/src/server.ts'); const src = readFileSync(sf, 'utf8');
  const hooked = src.replace(/(export async function buildApp\([^\n]*\{\r?\n)/, `$1  if (process.env.AT26_RUNNER) return (await import('./runner-main.js')).buildRunnerApp(opts);\n`);
  if (hooked === src) stop(2, `không tìm thấy "export async function buildApp(" trong apps/api/src/server.ts của open-cake ${commit} — vỏ đo cần cập nhật`);
  writeFileSync(sf, hooked);
  const inst = sh('pnpm install --no-frozen-lockfile');
  if (inst.status !== 0) stop(2, `pnpm install lỗi:\n${(inst.stdout + inst.stderr).slice(-2000)}`);
  // 4. CSDL gốc cho bộ test (tên có chữ test)
  const dbName = `at26cake_${process.pid}_test`;
  const admin = (sql) => node(['-e', `const pg=require('pg');const c=new pg.Client({connectionString:process.env.B});c.connect().then(()=>c.query(process.env.Q)).then(()=>c.end()).catch(e=>{console.error(e.message);process.exit(1)})`], { cwd: path.join(work, 'apps/api'), env: { ...process.env, B: BASE, Q: sql } });
  admin(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  if (admin(`CREATE DATABASE ${dbName}`).status !== 0) stop(2, 'không tạo được database thử');
  const u = new URL(BASE); u.pathname = `/${dbName}`;
  const vitest = (extra) => {
    const out = path.join(work, `vitest-${Date.now()}.json`);
    sh(`npx vitest run --reporter=json --outputFile="${out}"`, { env: { ...process.env, TEST_DATABASE_URL: u.toString(), ...extra } });
    if (!existsSync(out)) return { total: 0, passed: 0, failed: [], error: 'vitest không ghi báo cáo' };
    const j = JSON.parse(readFileSync(out, 'utf8'));
    const failed = j.testResults.flatMap((f) => f.assertionResults.filter((a) => a.status === 'failed').map((a) => `${path.relative(work, f.name).replace(/\\/g, '/')} › ${a.fullName}`));
    const broken = j.testResults.filter((f) => f.status === 'failed' && !f.assertionResults.some((a) => a.status === 'failed')).map((f) => `${path.relative(work, f.name).replace(/\\/g, '/')} (${(f.message || 'lỗi tệp').split('\n')[0].slice(0, 160)})`);
    return { total: j.numTotalTests, passed: j.numPassedTests, failed: [...failed, ...broken] };
  };
  const modes = {
    legacy: vitest({}),
    core: vitest({ CAKE_CORE_RUNTIME: 'all' }),
    runner: vitest({ AT26_RUNNER: '1', CAKE_CORE_RUNTIME: 'all' }),
  };
  const mutant = vitest({ AT26_RUNNER: '1', CAKE_CORE_RUNTIME: 'all', AT26_MUTANT: '1' });
  admin(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  // Ngang bằng (parity): core / runner không được hỏng THÊM test nào so với đường cũ, và không đạt ít hơn. Test đã hỏng sẵn ở đường cũ là của app
  //   (vd lỗi chỉ có trên Windows) — liệt kê riêng, không tính cho lõi.
  const L = modes.legacy;
  const gaps = Object.fromEntries(['core', 'runner'].map((k) => [k, modes[k].failed.filter((f) => !L.failed.includes(f))]));
  const parity = L.total > 0 && ['core', 'runner'].every((k) => !gaps[k].length && modes[k].passed >= L.passed && modes[k].total === L.total);
  const caught = mutant.passed < modes.runner.passed;
  const report = { ok: parity && caught, openCake: commit, coreSpec: PREFIX, core: Object.fromEntries(Object.entries(tgz).map(([k, v]) => [k, path.basename(v)])), modes,
    appBaselineFailures: L.failed, parityGaps: gaps,
    mutant: { passed: mutant.passed, total: mutant.total, httpTestsThroughRunner: modes.runner.passed - mutant.passed, caught } };
  if (JSON_OUT) console.log(JSON.stringify(report));
  else {
    console.log(`open-cake ${commit} trên lõi ${path.basename(tgz['@bizcity/server'])} (${PREFIX.startsWith('file:') ? 'tệp cục bộ' : PREFIX})`);
    for (const [k, m] of Object.entries(modes)) console.log(`  ${k.padEnd(7)} ${m.passed} / ${m.total}${m.failed.length ? ` — hỏng: ${m.failed.length}` : ''}`);
    if (L.failed.length) { console.log('  hỏng sẵn ở đường cũ (của app, không tính cho lõi):'); for (const f of L.failed) console.log(`      · ${f}`); }
    for (const k of ['core', 'runner']) for (const f of gaps[k]) console.log(`  ✗ ${k}: ${f}`);
    console.log(`  đột biến (vỏ Runner tắt): ${report.mutant.passed} / ${report.mutant.total} — ${report.mutant.httpTestsThroughRunner} test tầng HTTP đi qua createServer — ${caught ? 'bị bắt' : 'KHÔNG bị bắt'}`);
    console.log(report.ok ? 'ĐẠT — core và runner ngang bằng đường cũ' : 'KHÔNG ĐẠT');
  }
  process.exitCode = report.ok ? 0 : 1;
} catch (e) {
  if (!(e instanceof Stop)) throw e;
  say(e.message); process.exitCode = e.exit;
} finally {
  if (KEEP) console.error(`giữ bản chép: ${work}`); else rmSync(work, { recursive: true, force: true });
}
