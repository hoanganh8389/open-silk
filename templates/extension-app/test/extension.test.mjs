// [2026-12-08 09:45 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-30 — repo khách (templates/extension-app = computer-shop-extension, 10-KIEN-TRUC §5) chỉ THÊM thuộc tính / action /
//   bảng của mình, không trùng lõi. Chạy thật, ngoài monorepo, trên bộ phát hành đóng từ nguồn hiện tại:
//   ① băm: `kiem-repo-khach` so mọi tệp của repo với mọi tệp trong các .tgz phát hành ⇒ ĐẠT (CLI thoát 0); repo chỉ import server + module-sdk;
//   ② cài offline từ tgz, CSDL trống: CSDL A chỉ migrate lõi, CSDL B migrate lõi + repo ⇒ vân lược đồ của MỌI đối tượng lõi (cột, ràng buộc, chỉ mục,
//      trigger, policy, hàm) ở B = A; B có thêm đúng schema mod_computer_specs; cài module, chạy production: 2 action trả lời, lõi READY;
//   ③ đột biến (mỗi cái phải bị bắt): chép một tệp lõi (CRLF) vào repo · migration ALTER bảng lõi (và chạy thật: vân lõi đổi) · INSERT vào bảng lõi ·
//      khoá module của lõi · action ngoài tiền tố · defineEntity thực thể lõi · migration đánh số 0001_ (xếp trước lõi, L-187); giấy phép trùng lõi và tệp tí hon KHÔNG tính; dùng sai thoát 2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { csdlTrong, skip } from '../../../packages/platform/test/_csdl.mjs';

const pg = createRequire(new URL('../../../packages/platform/package.json', import.meta.url))('pg');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const TPL = path.resolve(HERE, '..');
const REPO = path.resolve(TPL, '..', '..');
const VER = JSON.parse(readFileSync(path.join(REPO, 'packages', 'server', 'package.json'), 'utf8')).version;
const CLI = path.join(REPO, 'tools', 'kiem-repo-khach.mjs');
const { tgzEntries } = await import(new URL('../../../tools/ban-phat-hanh.mjs', import.meta.url).href);
const win = process.platform === 'win32';
const within = (p, base) => { const r = path.relative(base, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
const walk = (d, out = []) => { for (const e of readdirSync(d, { withFileTypes: true })) { if (e.name === 'node_modules') continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p, out); else out.push(p); } return out; };
const freePort = () => new Promise((ok) => { const s = netServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const kiem = (dir, ...loi) => spawnSync(process.execPath, [CLI, dir, ...loi.flatMap((l) => ['--loi', l]), '--json'], { encoding: 'utf8' });

/** Vân lược đồ của các bảng / hàm trong `public` (đối tượng của lõi): một dòng mỗi cột, ràng buộc, chỉ mục, trigger, policy, hàm. */
const FINGERPRINT = `
  SELECT 'col ' || table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '') AS l FROM information_schema.columns WHERE table_schema = 'public'
  UNION ALL SELECT 'con ' || conrelid::regclass::text || ' ' || conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace = 'public'::regnamespace
  UNION ALL SELECT 'idx ' || indexdef FROM pg_indexes WHERE schemaname = 'public'
  UNION ALL SELECT 'trg ' || tgrelid::regclass::text || ' ' || tgname FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE c.relnamespace = 'public'::regnamespace AND NOT tgisinternal
  UNION ALL SELECT 'pol ' || tablename || ' ' || policyname || ' ' || coalesce(qual, '') || ' ' || coalesce(with_check, '') FROM pg_policies WHERE schemaname = 'public'
  UNION ALL SELECT 'fn ' || p.oid::regprocedure::text || ' ' || md5(p.prosrc) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
  UNION ALL SELECT 'acl ' || relname || ' ' || coalesce(relacl::text, '') FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
  ORDER BY 1`;

test('AT-30 repo khách chỉ thêm thuộc tính / action / bảng của mình; không tệp nào trùng băm lõi; lõi không đổi', { skip, timeout: 1_200_000 }, async () => {
  const tmp = realpathSync(mkdtempSync(path.join(tmpdir(), 'oc-at30-')));
  assert.ok(!within(tmp, REPO));
  const tgz = path.join(tmp, 'tgz');
  const goc = `file:${tgz.split(path.sep).join('/')}/`;
  const pack = spawnSync(process.execPath, [path.join(REPO, 'tools', 'dong-goi.mjs'), VER, tgz, '--goc', goc], { cwd: REPO, encoding: 'utf8', timeout: 400_000 });
  assert.equal(pack.status, 0, `đóng gói lõi hỏng: ${(pack.stdout + pack.stderr).slice(-1500)}`);

  // ① băm + chỉ dùng mặt tiền
  const app = path.join(tmp, 'app');
  cpSync(TPL, app, { recursive: true, filter: (src) => !within(src, HERE) && !src.split(path.sep).includes('node_modules') });
  const ok = kiem(app, tgz);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  const r = JSON.parse(ok.stdout);
  assert.equal(r.ok, true);
  assert.equal(r.stats.compared, walk(app).length, 'mọi tệp của repo đều được so (không tệp nào nhỏ / giấy phép trong mẫu)');
  assert.ok(r.stats.coreFiles > 300 && r.stats.coreTables > 30, `so với đủ bộ phát hành: ${JSON.stringify(r.stats)}`);
  assert.deepEqual(r.stats.modules, ['computer-specs']);
  for (const f of walk(app)) {
    for (const m of readFileSync(f, 'utf8').matchAll(/from '(@bizcity\/[^']+)'/g)) assert.ok(['@bizcity/server', '@bizcity/module-sdk'].includes(m[1]), `${path.relative(app, f)} import ${m[1]}`);
  }

  // ② chạy thật: lõi không đổi, repo chỉ thêm
  const pj = JSON.parse(readFileSync(path.join(app, 'package.json'), 'utf8'));
  // [2026-12-10 08:21 PM Johnny Chu - Chu Hoàng Anh] DK-080 D4 — chỉ gói lõi trỏ sang tarball; fastify / kysely / zod / pg là peer, app khai bản thật
  for (const k of Object.keys(pj.dependencies).filter((d) => d.startsWith('@bizcity/'))) pj.dependencies[k] = `${goc}${k.replace('@bizcity/', 'bizcity-')}-${VER}.tgz`;
  writeFileSync(path.join(app, 'package.json'), JSON.stringify(pj, null, 2));
  const inst = spawnSync('pnpm', ['install', '--offline', '--ignore-workspace', '--reporter=append-only'], { cwd: app, encoding: 'utf8', timeout: 400_000, shell: win });
  assert.equal(inst.status, 0, `pnpm install --offline hỏng: ${(inst.stdout + inst.stderr).slice(-1500)}`);

  const envOf = (url) => { const e = { ...process.env, DATABASE_URL: url, NODE_ENV: 'production', OTEL_SDK_DISABLED: 'true', JWT_SECRET: 'at30-'.padEnd(48, 'x') }; delete e.DB_SET_ROLE; return e; };
  const run = (url, args) => spawnSync(process.execPath, args, { cwd: app, env: envOf(url), encoding: 'utf8', timeout: 300_000 });
  const q = async (url, sql) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(sql)).rows; } finally { await c.end(); } };
  const fp = async (url) => (await q(url, FINGERPRINT)).map((x) => x.l);

  const coreOnly = await csdlTrong('oc_t_at30_core');
  const m0 = run(coreOnly, ['--input-type=module', '-e', "import { migrate } from '@bizcity/server'; console.log(`APPLIED ${(await migrate({ migrations: [], log: () => {} })).length}`); process.exit(0)"]);
  assert.equal(m0.status, 0, m0.stdout + m0.stderr);
  const full = await csdlTrong('oc_t_at30_full');
  const m1 = run(full, ['ops.mjs', 'migrate']);
  assert.equal(m1.status, 0, m1.stdout + m1.stderr);
  assert.equal(Number(/APPLIED (\d+)/.exec(m1.stdout)[1]), Number(/APPLIED (\d+)/.exec(m0.stdout)[1]) + 1, 'repo thêm đúng một migration của mình');
  const fpCore = await fp(coreOnly);
  const fpFull = await fp(full);
  assert.ok(fpCore.length > 200, `vân lõi đủ lớn (${fpCore.length})`);
  const changed = fpFull.filter((l) => !fpCore.includes(l)).filter((l) => !/^con schema_migrations|^col schema_migrations/.test(l));
  const lost = fpCore.filter((l) => !fpFull.includes(l));
  assert.deepEqual({ changed, lost }, { changed: [], lost: [] }, 'mọi đối tượng lõi ở public giữ nguyên; repo không thêm gì vào public');
  assert.deepEqual((await q(full, "SELECT table_schema || '.' || table_name AS t FROM information_schema.tables WHERE table_schema = 'mod_computer_specs'")).map((x) => x.t), ['mod_computer_specs.item_specs']);
  assert.deepEqual((await q(full, "SELECT relrowsecurity AS rls, relforcerowsecurity AS frc FROM pg_class WHERE oid = 'mod_computer_specs.item_specs'::regclass"))[0], { rls: true, frc: true });

  const i1 = run(full, ['ops.mjs', 'install']);
  assert.equal(i1.status, 0, i1.stdout + i1.stderr);
  assert.deepEqual(JSON.parse(/INSTALLED (.*)/.exec(i1.stdout)[1]), { installed: ['computer-specs'], unchanged: [] });
  const port = await freePort();
  const child = spawn(process.execPath, ['main.mjs'], { cwd: app, env: { ...envOf(full), PORT: String(port) } });
  let out = '';
  child.stdout.on('data', (b) => { out += b; }); child.stderr.on('data', (b) => { out += b; });
  const done = new Promise((res) => child.on('exit', res));
  try {
    for (let i = 0; i < 300 && !/READY/.test(out) && child.exitCode === null; i += 1) await new Promise((res) => setTimeout(res, 200));
    assert.match(out, /READY/, out.slice(-1200));
    const get = async (p) => { const x = await fetch(`http://127.0.0.1:${port}${p}`); return { status: x.status, body: await x.json() }; };
    const a = await get('/api/v1/computer-specs/attributes');
    assert.equal(a.status, 200, JSON.stringify(a.body));
    assert.deepEqual(a.body.data?.attributes?.map((x) => x.name) ?? a.body.attributes.map((x) => x.name), ['cpu', 'ram_gb', 'ssd_gb', 'serial_tracking']);
    assert.equal((await get('/api/v1/computer-specs/storage')).status, 200);
    const ready = await get('/api/v1/system/health/ready');
    for (const k of ['database', 'schema', 'modules']) assert.equal((ready.body.data ?? ready.body.error?.details).checks[k], 'pass', JSON.stringify(ready.body));
  } finally { child.kill(); await done; }

  // ③ đột biến — mỗi cái phải bị bắt, nêu đúng tệp
  const variant = (name, mutate) => { const d = path.join(tmp, name); cpSync(app, d, { recursive: true, filter: (src) => !src.split(path.sep).includes('node_modules') }); mutate(d); return d; };
  const errs = (d) => { const x = kiem(d, tgz); return { status: x.status, errors: JSON.parse(x.stdout).errors }; };
  const plat = path.join(tgz, `bizcity-platform-${VER}.tgz`);
  const egress = tgzEntries(plat).find((e) => e.name === 'package/dist/core/egress.js');
  assert.ok(egress, 'bộ phát hành có dist/core/egress.js');

  const v1 = errs(variant('chep', (d) => { mkdirSync(path.join(d, 'vendor')); writeFileSync(path.join(d, 'vendor', 'egress.js'), egress.body.toString('utf8').replace(/\n/g, '\r\n')); }));
  assert.equal(v1.status, 1);
  assert.deepEqual(v1.errors, [`vendor/egress.js: trùng băm với lõi bizcity-platform-${VER}.tgz:package/dist/core/egress.js — chép lõi vào repo; dùng gói phát hành thay vì chép`]);

  const bad = 'ALTER TABLE users ADD COLUMN cpu text;\n';
  const v2 = errs(variant('alter', (d) => writeFileSync(path.join(d, 'migrations', '0101_bad.sql'), bad)));
  assert.equal(v2.status, 1);
  assert.deepEqual(v2.errors, ['migrations/0101_bad.sql: ALTER TABLE users — đối tượng của lõi; repo khách chỉ thêm bảng / cột của mình']);
  // cùng migration đó chạy thật ⇒ vân lõi đổi (bộ kiểm tĩnh bắt đúng điều xảy ra trong CSDL)
  writeFileSync(path.join(app, 'migrations', '0101_bad.sql'), bad);
  try {
    const dirty = await csdlTrong('oc_t_at30_dirty');
    const m2 = run(dirty, ['ops.mjs', 'migrate']);
    assert.equal(m2.status, 0, m2.stdout + m2.stderr);
    assert.ok((await fp(dirty)).some((l) => /^col users\.cpu /.test(l)), 'ALTER bảng lõi làm đổi vân lõi');
  } finally { rmSync(path.join(app, 'migrations', '0101_bad.sql')); }

  const v3 = errs(variant('insert', (d) => writeFileSync(path.join(d, 'migrations', '0101_seed.sql'), "INSERT INTO public.tenants (id, code, name) VALUES (9, 'x', 'x');\n")));
  assert.deepEqual(v3.errors, ['migrations/0101_seed.sql: INSERT INTO tenants — đối tượng của lõi; repo khách chỉ thêm bảng / cột của mình']);

  const man = (d, fn) => { const f = path.join(d, 'modules', 'computer-specs', 'bizcity.module.json'); const m = JSON.parse(readFileSync(f, 'utf8')); fn(m); writeFileSync(f, JSON.stringify(m)); };
  const v4 = errs(variant('khoa', (d) => man(d, (m) => { m.key = 'catalog'; })));
  assert.ok(v4.errors.includes('modules/computer-specs/bizcity.module.json: khoá module "catalog" là của lõi — đặt khoá riêng của repo'), v4.errors.join('\n'));
  const v5 = errs(variant('action', (d) => man(d, (m) => { m.actions.push('core.users.list'); })));
  assert.deepEqual(v5.errors, ['modules/computer-specs/bizcity.module.json: action "core.users.list" không dưới "computer-specs." — không khai action của lõi / module khác']);
  const v6 = errs(variant('entity', (d) => writeFileSync(path.join(d, 'modules', 'computer-specs', 'item.mjs'), `import { defineEntity } from '@bizcity/module-sdk';\nexport const Item = ${'define'}Entity({ key: 'catalog.item', label: 'Mặt hàng', fields: {} });\n`))); // ghép chuỗi: chính tệp test không bị bộ kiểm bắt khi chạy trên thư mục mẫu
  assert.deepEqual(v6.errors, ['modules/computer-specs/item.mjs: defineEntity "catalog.item" — thực thể không thuộc module của repo; thực thể lõi chỉ được mở rộng bằng extendEntity']);

  // L-187: trình chạy xếp chung theo tên ⇒ 0001_ của repo chạy trước / xen giữa migration lõi
  const v8 = errs(variant('thu-tu', (d) => cpSync(path.join(d, 'migrations', '0100_computer_specs.sql'), path.join(d, 'migrations', '0001_computer_specs.sql'))));
  assert.equal(v8.errors.length, 1, v8.errors.join('\n'));
  assert.match(v8.errors[0], /^migrations\/0001_computer_specs\.sql: tên xếp trước migration cuối của lõi 00\d\d_.*\.sql — .*đánh số từ 0100$/);

  // không phải bản chép: giấy phép trùng lõi, tệp tí hon
  //   (gói phát hành không kèm LICENSE ⇒ nguồn thứ hai là thư mục chỉ có LICENSE của lõi: cũng là cách dùng nhiều --loi)
  const licDir = path.join(tmp, 'loi-lic'); mkdirSync(licDir); cpSync(path.join(REPO, 'LICENSE'), path.join(licDir, 'LICENSE'));
  const v7 = kiem(variant('lic', (d) => { cpSync(path.join(REPO, 'LICENSE'), path.join(d, 'LICENSE')); writeFileSync(path.join(d, 'empty.json'), '{}\n'); }), tgz, licDir);
  assert.equal(v7.status, 0, v7.stdout);
  assert.equal(spawnSync(process.execPath, [CLI, app], { encoding: 'utf8' }).status, 2, 'thiếu --loi ⇒ thoát 2');
});
