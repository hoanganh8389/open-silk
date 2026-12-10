// [2026-12-07 10:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-34 — không suy giảm bootstrap / latency / bộ nhớ vượt ngân sách. App mẫu ngoài monorepo, production, Postgres thật:
//   app A = templates/tarball-app trên bản lõi ĐÃ PHÁT HÀNH (GitHub Release, đối chiếu SHA256SUMS); app B = cùng app trên bộ đóng từ nguồn hiện tại.
//   ① `do-hieu-nang --app B --so-voi A`: B không chậm / nặng hơn A quá hệ số (cùng máy, cùng CSDL) ⇒ ĐẠT; `--write` ghi ngân sách đúng khuôn; đo lại theo ngân sách ⇒ ĐẠT;
//   ② suy giảm giả trên B (chỉ đổi tệp khởi động, không đụng module): khởi động chậm thêm bằng giới hạn ngân sách · mỗi yêu cầu chậm 25 ms · rò 1 MB mỗi yêu cầu
//      ⇒ KHÔNG ĐẠT, nêu ĐÚNG chỉ số (bootstrapMs / p95Ms / rssGrowthMb), các chỉ số khác không bị nêu oan; thiếu --app ⇒ thoát 2.
//   Không tải được bản đã phát hành ⇒ SKIP (không phải PASS).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { csdlTrong, skip as skipDb } from '../../../packages/platform/test/_csdl.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TPL = path.resolve(HERE, '..');
const REPO = path.resolve(TPL, '..', '..');
const VER = JSON.parse(readFileSync(path.join(REPO, 'packages', 'server', 'package.json'), 'utf8')).version;
const TOOL = path.join(REPO, 'tools', 'do-hieu-nang.mjs');
/** Bản đã phát hành gần nhất — mốc so "không suy giảm". */
const PREV = '0.8.0-beta.8';
const REL = `https://github.com/hoanganh8389/open-silk/releases/download/v${PREV}/`;
const win = process.platform === 'win32';
const within = (p, base) => { const r = path.relative(base, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
async function download(u, tries = 4) {
  for (let i = 1; ; i += 1) {
    try { const r = await fetch(u, { signal: AbortSignal.timeout(120_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); }
    catch (e) { if (i >= tries) throw e; await new Promise((ok) => setTimeout(ok, 1500 * i)); }
  }
}
let sums = null;
try { const r = await fetch(`${REL}SHA256SUMS`, { signal: AbortSignal.timeout(20_000) }); if (r.ok) sums = await r.text(); } catch { sums = null; }
const skip = skipDb || (sums ? false : `không tải được ${REL}SHA256SUMS (không có mạng?)`);

// Khởi động chậm thêm ĐÚNG bằng giới hạn ngân sách ⇒ chắc chắn vượt dù khởi động dao động (máy bận ±50 %): 2,5 s cố định từng lọt khi mốc đo lúc máy bận.
const SLOW_BOOT = (ms) => `await new Promise((ok) => setTimeout(ok, ${ms})); // suy giảm giả: khởi động chậm\n`;
const SLOW_REQ = `extend: (app) => { app.addHook('onRequest', async () => { await new Promise((ok) => setTimeout(ok, 25)); }); }, // suy giảm giả: mỗi yêu cầu +25 ms\n  `;
const LEAK = `extend: (app) => { const keep = []; globalThis.__leak = keep; app.addHook('onRequest', async () => { keep.push(Buffer.alloc(1 << 20, 1)); }); }, // suy giảm giả: rò 1 MB mỗi yêu cầu\n  `;

test('AT-34 không suy giảm bootstrap / latency / bộ nhớ: lõi hiện tại so với bản đã phát hành + ngân sách; suy giảm giả ⇒ nêu đúng chỉ số', { skip, timeout: 1_800_000 }, async () => {
  const tmp = realpathSync(mkdtempSync(path.join(tmpdir(), 'oc-at34-')));
  assert.ok(!within(tmp, REPO));
  const tgz = path.join(tmp, 'tgz');
  const goc = `file:${tgz.split(path.sep).join('/')}/`;
  const pack = spawnSync(process.execPath, [path.join(REPO, 'tools', 'dong-goi.mjs'), VER, tgz, '--goc', goc], { cwd: REPO, encoding: 'utf8', timeout: 400_000 });
  assert.equal(pack.status, 0, (pack.stdout + pack.stderr).slice(-1500));
  const want = new Map(sums.trim().split('\n').map((l) => { const [h, f] = l.trim().split(/\s+\*?/); return [f.replace(/^\*/, ''), h]; }));
  for (const name of ['server', 'module-sdk', 'platform', 'contracts']) {
    const file = `bizcity-${name}-${PREV}.tgz`;
    const buf = await download(REL + file);
    assert.equal(createHash('sha256').update(buf).digest('hex'), want.get(file), `${file} khớp SHA256SUMS đã đăng`);
  }

  const appOf = (name, spec) => {
    const app = path.join(tmp, name);
    cpSync(TPL, app, { recursive: true, filter: (src) => !within(src, HERE) && !src.split(path.sep).includes('node_modules') });
    const pj = JSON.parse(readFileSync(path.join(app, 'package.json'), 'utf8'));
    // [2026-12-10 08:21 PM Johnny Chu - Chu Hoàng Anh] DK-080 D4 — chỉ gói lõi trỏ sang tarball; fastify / kysely / zod / pg là peer, app khai bản thật
  for (const k of Object.keys(pj.dependencies).filter((d) => d.startsWith('@bizcity/'))) pj.dependencies[k] = spec(k.replace('@bizcity/', 'bizcity-'));
    writeFileSync(path.join(app, 'package.json'), JSON.stringify(pj, null, 2));
    const r = spawnSync('pnpm', ['install', '--reporter=append-only'], { cwd: app, encoding: 'utf8', timeout: 600_000, shell: win });
    assert.equal(r.status, 0, `${name}: pnpm install hỏng: ${(r.stdout + r.stderr).slice(-1500)}`);
    return app;
  };
  const A = appOf('a-prev', (f) => `${REL}${f}-${PREV}.tgz`);
  const B = appOf('b-cur', (f) => `${goc}${f}-${VER}.tgz`);

  const url = await csdlTrong('oc_t_at34_perf');
  const env = { ...process.env, DATABASE_URL: url, NODE_ENV: 'production', OTEL_SDK_DISABLED: 'true', JWT_SECRET: 'at34-'.padEnd(48, 'x') };
  delete env.DB_SET_ROLE; delete env.METRICS_TOKEN;
  for (const a of ['migrate', 'install']) { const r = spawnSync(process.execPath, ['ops.mjs', a], { cwd: B, env, encoding: 'utf8', timeout: 300_000 }); assert.equal(r.status, 0, r.stdout + r.stderr); }
  const budget = path.join(tmp, 'perf-budget.json');
  const PATHS = '/api/v1/system/health,/api/v1/hello/ping';
  const tool = (...a) => {
    const r = spawnSync(process.execPath, [TOOL, ...a, '--paths', PATHS, '--json'], { env, encoding: 'utf8', timeout: 900_000 });
    return { status: r.status, res: r.stdout.trim() ? JSON.parse(r.stdout) : null, err: r.stderr };
  };

  // ① lõi hiện tại không suy giảm so với bản đã phát hành; ghi + đo lại theo ngân sách
  const cmp = tool('--app', B, '--so-voi', A, '--ngan-sach', budget, '--write');
  assert.equal(cmp.status, 0, JSON.stringify(cmp.res ?? cmp.err));
  assert.equal(cmp.res.core, VER); assert.equal(cmp.res.previous.core, PREV);
  for (const m of [cmp.res.measured, cmp.res.previous.measured]) {
    assert.ok(m.bootstrapMs > 0 && m.rssMb > 10, JSON.stringify(m));
    assert.deepEqual(Object.keys(m.p95Ms), PATHS.split(','));
  }
  const doc = JSON.parse(readFileSync(budget, 'utf8'));
  assert.equal(doc.schema, 'bizcity_perf_budget@1');
  assert.deepEqual(doc.paths, PATHS.split(','));
  assert.equal(doc.measuredOn.core, VER);
  assert.ok(doc.limits.bootstrapMs > doc.baseline.bootstrapMs && doc.limits.rssGrowthMb >= 20);
  const again = tool('--app', B, '--ngan-sach', budget);
  assert.equal(again.status, 0, `đo lại theo ngân sách vừa ghi: ${JSON.stringify(again.res ?? again.err)}`);

  // ② suy giảm giả — chỉ đổi tệp khởi động (không băm, không đụng module)
  const mainSrc = readFileSync(path.join(B, 'main.mjs'), 'utf8');
  const variant = (file, src) => { writeFileSync(path.join(B, file), src); return file; };
  const cases = [
    [['bootstrapMs'], variant('main-cham.mjs', mainSrc.replace('const server = await createServer({', `${SLOW_BOOT(Math.ceil(doc.limits.bootstrapMs))}const server = await createServer({`))],
    [['p95Ms'], variant('main-tre.mjs', mainSrc.replace('  modules,\n', `  ${SLOW_REQ}modules,\n`))],
    [['rssGrowthMb', 'rssMb'], variant( // rò cả lúc làm nóng ⇒ RSS sau làm nóng cũng có thể vượt
     'main-ro.mjs', mainSrc.replace('  modules,\n', `  ${LEAK}modules,\n`))],
  ];
  for (const [metrics, main] of cases) {
    assert.notEqual(readFileSync(path.join(B, main), 'utf8'), mainSrc, `${main} phải khác main.mjs`);
    const r = tool('--app', B, '--main', main, '--ngan-sach', budget, '--runs', '2', '--requests', '200');
    assert.equal(r.status, 1, `${main}: phải KHÔNG ĐẠT — ${JSON.stringify(r.res ?? r.err)}`);
    assert.ok(r.res.problems.some((p) => p.startsWith(`${metrics[0]} `)), `${main}: phải nêu ${metrics[0]} — ${r.res.problems.join(' | ')}`);
    assert.ok(r.res.problems.every((p) => metrics.some((m) => p.startsWith(`${m} `))), `${main}: không nêu oan chỉ số khác — ${r.res.problems.join(' | ')}`);
  }
  assert.equal(spawnSync(process.execPath, [TOOL], { encoding: 'utf8' }).status, 2, 'thiếu --app ⇒ thoát 2');
});
