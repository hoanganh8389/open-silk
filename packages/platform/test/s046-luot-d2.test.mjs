// [2026-12-09 12:20 AM Johnny Chu - Chu Hoàng Anh] S046-15 — lượt D2: tạo site + Provisioning API /_sites/v1 + lệnh `site` trong lõi, trên Postgres thật.
//   Lõi đóng kèm migration điều khiển 0001…0007 (cùng tên với open-ketoan); app không có thư mục riêng ⇒ lõi dùng bản của mình.
//   Bước khởi tạo site là MÓC của app (registerSiteSeeder): chưa có móc ⇒ từ chối trước khi tạo database.
//   Đường thật: khoá prov_… → POST /sites (202) → việc chạy nền → GET /jobs (mật khẩu chủ site trả MỘT lần) → site active, database thật,
//   Idempotency-Key (cùng thân ⇒ cùng việc, khác thân ⇒ 422), tên miền điều hành, đặt lại mật khẩu chủ site (users đổi, session_version + 1),
//   khoá site + điều kiện xoá mềm, tên miền thêm / bỏ, lệnh `site list / key-create`.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { base, csdlMoi, csdlTrong, HAU_TO, tenCsdl } from './_csdl.mjs';

const pg = createRequire(import.meta.url)('pg');
const ADMIN_HOST = 'quan-tri.d2.test';
const PARENT = `oc_t_d2_cha_${HAU_TO}`;
const SLUG = `d2-${HAU_TO || 'x'}`;
const DOMAIN = `${SLUG}.d2.test`;
const SITE_DB = `kt_${SLUG.replace(/-/g, '_')}`;

// Cấu hình nhiều site TRƯỚC khi nạp dist (env đọc lúc nạp).
// csdlMoi kiểm thứ tự nạp env ⇒ biến nhiều site phải đặt TRƯỚC nó.
delete process.env.CONTROL_MIGRATIONS_DIR;
const ctlName = tenCsdl('oc_t_d2_ctl');
Object.assign(process.env, {
  SITE_MODE: 'multi', SITE_ADMIN_HOST: ADMIN_HOST, SITE_SECRET_KEY: 'k'.repeat(40), SITE_APP_PARENT_ROLE: PARENT, SITE_TEMPLATE_DB: tenCsdl('oc_t_d2_tpl'),
  ...(base ? { CONTROL_DATABASE_URL: Object.assign(new URL(base), { pathname: `/${ctlName}` }).toString(), PROVISION_DATABASE_URL: base } : {}),
});
const appUrl = await csdlMoi('oc_t_d2_app'); // DATABASE_URL của bản cài (lõi cấm trỏ vào database mẫu)
const tplUrl = await csdlMoi('oc_t_d2_tpl'); // database mẫu đã áp migration lõi
if (appUrl) process.env.DATABASE_URL = appUrl;
const ctlUrl = await csdlTrong('oc_t_d2_ctl');

const Fastify = (await import('fastify')).default;
const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
const paths = await import('../dist/db/paths.js');
const Reg = await import('../dist/db/site-registry.js');
const P = await import('../dist/db/site-provisioner.js');
const SC = await import('../dist/db/site-create.js');
const { provisioningRoutes } = await import('../dist/core/sites/provisioning-routes.js');
const { siteCommand } = await import('../dist/core/sites/site-cli.js');
const { hashPassword, verifyPassword } = await import('../dist/core/security/password.js');
const { setSiteModeForTest } = await import('../dist/db/site.js');

const q1 = async (url, sql, args) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(sql, args)).rows; } finally { await c.end(); } };
const urlOf = (db) => { const u = new URL(base); u.pathname = `/${db}`; return u.toString(); };
const cleanup = [];
after(async () => { for (const f of cleanup.reverse()) await f().catch(() => undefined); });

test('lõi đóng kèm migration điều khiển 0001…0007 (cùng tên open-ketoan); app không có thư mục riêng ⇒ dùng bản của lõi', () => {
  assert.deepEqual(readdirSync(paths.PLATFORM_CONTROL_MIGRATIONS_DIR).sort(), [
    '0001_site_registry.sql', '0002_site_app_role.sql', '0003_provisioning.sql', '0004_site_upgrade.sql', '0005_site_backups.sql', '0006_site_lifecycle.sql', '0007_owner_reset.sql',
  ]);
  assert.equal(Reg.CONTROL_MIGRATIONS_DIR, paths.PLATFORM_CONTROL_MIGRATIONS_DIR);
  assert.match(fileURLToPath(new URL('../db/control-migrations', import.meta.url)).replace(/\\/g, '/'), /packages\/platform\/db\/control-migrations$/);
});

test('chưa có móc khởi tạo của app ⇒ SITE_PROVISION_FAILED trước khi tạo database', async () => {
  SC.registerSiteSeeder(undefined);
  await assert.rejects(SC.createSiteWithOwner({ slug: 'khong-chu', domain: 'khong-chu.d2.test' }), (e) => e.code === 'SITE_PROVISION_FAILED' && /registerSiteSeeder/.test(e.message));
});

test('Provisioning API trên Postgres thật: tạo site, việc, Idempotency-Key, mật khẩu một lần, đặt lại mật khẩu, khoá, xoá mềm, tên miền, lệnh site', { skip: !base && 'không có TEST_DATABASE_URL', timeout: 180_000 }, async () => {
  await q1(base, `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${PARENT}') THEN CREATE ROLE ${PARENT} NOLOGIN; END IF; END $$`).catch((e) => { if (e.code !== '23505' && e.code !== '42710') throw e; });
  // lần chạy trước bỏ dở
  await q1(base, `SELECT 1 FROM pg_database WHERE datname = $1`, [SITE_DB]).then(async (r) => { if (r.length) await q1(base, `DROP DATABASE "${SITE_DB}" WITH (FORCE)`); });
  await q1(base, `DROP ROLE IF EXISTS ${SITE_DB}_app`);
  await Reg.configureSiteRegistryForTest(ctlUrl, 'k'.repeat(40));
  P.configureProvisionerForTest({ adminUrl: base, parentRole: PARENT, templateDb: tenCsdl('oc_t_d2_tpl') });
  setSiteModeForTest('multi');
  // Lõi không có db/migrations của app ở máy thử: lược đồ cần = lược đồ của database mẫu.
  Reg.setRequiredSchemaVersionForTest((await q1(tplUrl, "SELECT max(name) AS v FROM schema_migrations WHERE name ~ '^[0-9]{4}_'"))[0].v);
  cleanup.push(async () => Reg.setRequiredSchemaVersionForTest(undefined));
  cleanup.push(async () => {
    const left = await q1(base, `SELECT datname FROM pg_database WHERE datname = $1 OR datname LIKE $2`, [SITE_DB, `${SITE_DB}\\_%`]);
    for (const { datname } of left) await q1(base, `DROP DATABASE IF EXISTS "${datname}" WITH (FORCE)`);
    await q1(base, `DROP ROLE IF EXISTS ${SITE_DB}_app`);
    await Reg.closeSiteRegistry();
    await q1(base, `DROP DATABASE IF EXISTS "${new URL(ctlUrl).pathname.slice(1)}" WITH (FORCE)`);
    await q1(base, `DROP DATABASE IF EXISTS "${new URL(tplUrl).pathname.slice(1)}" WITH (FORCE)`);
    await q1(base, `DROP DATABASE IF EXISTS "${new URL(appUrl).pathname.slice(1)}" WITH (FORCE)`);
    await q1(base, `DROP ROLE IF EXISTS ${PARENT}`);
  });

  // Móc của app: đơn vị đầu + chủ site (như seed() của Kernel ở open-ketoan); dữ liệu mẫu báo bước load_sample.
  const seeded = [];
  SC.registerSiteSeeder(async (s) => {
    seeded.push({ slug: s.slug, dbName: s.dbName, ownerEmail: s.ownerEmail, sample: s.sample, hasPassword: s.ownerPassword.length >= 16 });
    await q1(urlOf(s.dbName), `INSERT INTO tenants (id, code, name) VALUES (1, $1, $2)`, [s.slug, s.name]);
    await q1(urlOf(s.dbName), `INSERT INTO users (id, tenant_id, email, full_name, password_hash, role) VALUES (1, 1, $1, 'Chủ site', $2, 'owner')`, [s.ownerEmail, await hashPassword(s.ownerPassword)]);
    if (s.sample) { await s.onStep?.('load_sample', 'running'); await s.onStep?.('load_sample', 'done'); }
    return { tenantId: '1', ...(s.sample ? { sample: { status: 'loaded', tenantCode: 'mau', presetId: 'thu' } } : {}) };
  });
  cleanup.push(async () => SC.registerSiteSeeder(undefined));

  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler);
  await app.register(provisioningRoutes);
  await app.ready();
  cleanup.push(() => app.close());

  // khoá prov_… qua lệnh site key-create (in một lần)
  const out = [];
  const log = console.log;
  console.log = (m) => out.push(String(m));
  let code;
  try { code = await siteCommand(['key-create', '--label', 'Hub thử', '--json']); } finally { console.log = log; }
  assert.equal(code, 0);
  const key = JSON.parse(out.at(-1));
  assert.match(key.key, /^prov_/);
  const call = (method, url, { payload, idem, host = ADMIN_HOST, auth = `Bearer ${key.key}` } = {}) => app.inject({
    method, url, headers: { host, ...(auth ? { authorization: auth } : {}), ...(idem ? { 'idempotency-key': idem } : {}) }, ...(payload !== undefined ? { payload } : {}),
  });

  // cổng: tên miền khác ⇒ 404 như đường không có; thiếu khoá ⇒ 401; lệnh ghi thiếu Idempotency-Key ⇒ 400
  assert.equal((await call('GET', '/_sites/v1/health', { host: DOMAIN })).statusCode, 404);
  const noKey = await call('GET', '/_sites/v1/health', { auth: null });
  assert.equal(noKey.statusCode, 401, noKey.body);
  assert.equal(noKey.json().error.code, 'PROVISION_KEY_INVALID');
  const body = { slug: SLUG, domain: DOMAIN, displayName: 'Công ty D2', owner: { email: 'Chu@D2.test' }, sample: true, externalRef: 'hub-42' };
  assert.equal((await call('POST', '/_sites/v1/sites', { payload: body })).json().error.code, 'IDEMPOTENCY_KEY_REQUIRED');

  // tạo site → 202; gửi lại cùng khoá + cùng thân ⇒ cùng việc; khác thân ⇒ 422
  const created = await call('POST', '/_sites/v1/sites', { payload: body, idem: 'tao-site-0001' });
  assert.equal(created.statusCode, 202);
  const { jobId, siteId } = created.json();
  assert.match(siteId, /^[0-9A-HJKMNP-TV-Z]{26}$/);
  assert.deepEqual((await call('POST', '/_sites/v1/sites', { payload: body, idem: 'tao-site-0001' })).json(), { jobId, siteId });
  const reused = await call('POST', '/_sites/v1/sites', { payload: { ...body, displayName: 'Khác' }, idem: 'tao-site-0001' });
  assert.equal(reused.statusCode, 422);
  assert.equal(reused.json().error.code, 'IDEMPOTENCY_KEY_REUSED');

  const waitJob = async (id) => {
    for (let i = 0; i < 240; i++) {
      const r = await call('GET', `/_sites/v1/jobs/${id}`);
      const j = r.json();
      if (j.status === 'done' || j.status === 'failed') return j;
      await new Promise((ok) => setTimeout(ok, 250));
    }
    throw new Error('việc không xong: ' + JSON.stringify((await call('GET', `/_sites/v1/jobs/${id}`)).json()));
  };
  const job = await waitJob(jobId);
  assert.equal(job.status, 'done', JSON.stringify(job));
  assert.deepEqual(job.steps, ['validate', 'create_database', 'seed_owner', 'load_sample', 'activate'].map((k) => ({ key: k, status: 'done' })));
  assert.equal(job.owner.email, 'chu@d2.test');
  const firstPassword = job.owner.initialPassword;
  assert.ok(firstPassword.length >= 16);
  assert.equal((await call('GET', `/_sites/v1/jobs/${jobId}`)).json().owner, undefined, 'mật khẩu chỉ trả một lần');
  assert.deepEqual(seeded, [{ slug: SLUG, dbName: SITE_DB, ownerEmail: 'chu@d2.test', sample: true, hasPassword: true }]);
  const u0 = (await q1(urlOf(SITE_DB), 'SELECT password_hash, session_version FROM users WHERE id = 1'))[0];
  assert.ok(await verifyPassword(firstPassword, u0.password_hash));

  // site: active, database thật, tên miền, externalRef; danh sách + sức khoẻ
  const siteR = await call('GET', `/_sites/v1/sites/${siteId}`);
  const site = siteR.json();
  assert.equal(siteR.statusCode, 200, siteR.body);
  assert.equal(site.status, 'active');
  assert.equal(site.externalRef, 'hub-42');
  assert.deepEqual(site.domains, [{ domain: DOMAIN, primary: true }]);
  assert.equal(site.database.reachable, true);
  assert.ok(site.attention.includes('backup_missing'));
  const list = (await call('GET', '/_sites/v1/sites?limit=10')).json();
  assert.ok(list.items.some((s) => s.siteId === siteId));
  const h = (await call('GET', '/_sites/v1/health')).json();
  assert.equal(h.contract, 'bizcity_site_provisioning@1');
  assert.equal(h.sites.active, 1);

  // đặt lại mật khẩu chủ site: mật khẩu mới một lần, users đổi, phiên cũ bị thu
  const rs = await call('POST', `/_sites/v1/sites/${siteId}/owner/reset-password`, { idem: 'dat-lai-0001' });
  assert.equal(rs.statusCode, 202);
  const rj = await waitJob(rs.json().jobId);
  assert.equal(rj.status, 'done', JSON.stringify(rj.error));
  assert.notEqual(rj.owner.initialPassword, firstPassword);
  const u1 = (await q1(urlOf(SITE_DB), 'SELECT password_hash, session_version FROM users WHERE id = 1'))[0];
  assert.ok(await verifyPassword(rj.owner.initialPassword, u1.password_hash));
  assert.equal(u1.session_version, u0.session_version + 1);

  // tên miền phụ thêm / bỏ (trả Site)
  const add = await call('POST', `/_sites/v1/sites/${siteId}/domains`, { payload: { domain: `phu.${DOMAIN}` }, idem: 'ten-mien-0001' });
  assert.equal(add.statusCode, 200);
  assert.equal(add.json().domains.length, 2);
  const rm = await call('DELETE', `/_sites/v1/sites/${siteId}/domains/phu.${DOMAIN}`, { idem: 'ten-mien-0002' });
  assert.deepEqual(rm.json().domains, [{ domain: DOMAIN, primary: true }]);

  // xoá mềm: chưa khoá ⇒ 409 SITE_NOT_SUSPENDED; khoá rồi mà chưa sao lưu ⇒ 409 SITE_BACKUP_REQUIRED; mở lại
  assert.equal((await call('DELETE', `/_sites/v1/sites/${siteId}`, { idem: 'xoa-0001' })).json().error.code, 'SITE_NOT_SUSPENDED');
  const sp = await call('POST', `/_sites/v1/sites/${siteId}/suspend`, { payload: { reason: 'thử' }, idem: 'khoa-0001' });
  assert.equal(sp.statusCode, 202, sp.body);
  assert.equal((await waitJob(sp.json().jobId)).status, 'done');
  assert.equal((await call('GET', `/_sites/v1/sites/${siteId}`)).json().status, 'suspended');
  assert.equal((await call('DELETE', `/_sites/v1/sites/${siteId}`, { idem: 'xoa-0002' })).json().error.code, 'SITE_BACKUP_REQUIRED');
  const re = await call('POST', `/_sites/v1/sites/${siteId}/resume`, { idem: 'mo-lai-0001' });
  assert.equal(re.statusCode, 202, re.body);
  assert.equal((await waitJob(re.json().jobId)).status, 'done');

  // lệnh site: list --json thấy site; create thiếu tham số ⇒ 2
  out.length = 0;
  console.log = (m) => out.push(String(m));
  const err = console.error;
  console.error = () => {};
  try {
    assert.equal(await siteCommand(['list', '--json']), 0);
    assert.equal(await siteCommand(['create', '--slug', 'thieu']), 2);
  } finally { console.log = log; console.error = err; }
  const rows = JSON.parse(out[0]);
  assert.deepEqual(rows.map((r) => [r.slug, r.status, r.db_name, r.domains]), [[SLUG, 'active', SITE_DB, DOMAIN]]);
});
