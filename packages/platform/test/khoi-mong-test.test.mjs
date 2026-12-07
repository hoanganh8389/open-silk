// [2026-12-02 10:26 PM Johnny Chu - Chu Hoàng Anh] KHUNG-TEST-1 — test TRỰC TIẾP cho sáu khối framework có mã chạy thật nhưng chưa có test API
//   (đánh giá độ trưởng thành 2026-12-02, chủ duyệt "làm hoàn thiện"): hook (defineHook / registerHooks / referenceChecks), bí mật module
//   (registerModuleSecrets / defineSecretsReadAction), site pool (registerSitePool / poolOf / withSite / forEachSite), defineWebModule,
//   registerModuleSettings, registerEventLoop (startEventRuntime). Postgres thật cho phần cần CSDL.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { sql } from 'kysely';
import { csdlMoi, themDonVi, nguoi, ma, skip, HAU_TO } from './_csdl.mjs';

process.env.BIZCITY_SECRETS_KEY = 'ab'.repeat(32);
const url = await csdlMoi('oc_t_khoi_mong');
const H = await import('../dist/core/hooks.js');
const SEC = await import('../dist/core/secrets.js');
const SITE = await import('../dist/db/site.js');
const ST = await import('../dist/core/settings.js');
const EV = await import('../dist/core/events.js');
const W = await import('../../module-sdk/dist/web.js');
const { runAction } = await import('../dist/core/actions.js');
const { ensureModuleDb, moduleRoles } = await import('../dist/db/module-db.js');
const { forgetTenantModules } = await import('../dist/core/module-registry.js');
const { db } = await import('../dist/db/client.js');

let c, t1;
const MOD = `hk-${HAU_TO || 'x'}`.slice(0, 30); // vai mod_<khoá>_* là của cả máy chủ ⇒ khoá riêng theo worktree
before(async () => { if (!url) return; t1 = await themDonVi(url, 'khoi-mong'); c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => {
  if (c) {
    const { owner, rw, schema } = moduleRoles(MOD);
    await c.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(() => {});
    await c.query(`DROP OWNED BY ${owner}, ${rw} CASCADE`).catch(() => {});
    await c.query(`DROP ROLE IF EXISTS ${rw}`).catch(() => {}); await c.query(`DROP ROLE IF EXISTS ${owner}`).catch(() => {});
    await c.end();
  }
  await db.destroy();
});
const tx = (fn) => db.transaction().execute(fn);

// ── 1. Hook ──────────────────────────────────────────────────────────────────
test('hook: khai báo — hook ngoài danh sách đóng, mã không theo module, trùng mã ⇒ lỗi; khai lại cùng đối tượng thì bỏ qua', () => {
  assert.throws(() => H.defineHook({ id: 'a.x', module: 'a', hook: 'khong.co', handle: async () => null }), /không có trong danh sách/);
  assert.throws(() => H.defineHook({ id: 'b.x', module: 'a', hook: 'masterdata.referenceCheck', handle: async () => null }), /phải bắt đầu "a\."/);
  const h = H.defineHook({ id: 'thu-a.ref', module: 'thu-a', hook: 'masterdata.referenceCheck', handle: async (_c, i) => (i.code === 'KH01' ? 'hợp đồng HD-1' : null) });
  H.registerHooks([h]); H.registerHooks([h]);
  assert.throws(() => H.registerHooks([{ ...h }]), /Trùng mã hook/);
});

test('hook: hỏi mọi module bật — có câu thì trả "<module>: câu"; module tắt ở đơn vị thì không hỏi', { skip }, async () => {
  H.registerHooks([H.defineHook({ id: 'thu-b.ref', module: 'thu-b', hook: 'masterdata.referenceCheck', handle: async () => 'phiếu PB-9' })]);
  assert.deepEqual(await tx((trx) => H.referenceChecks(trx, t1, { kind: 'partner', code: 'KH01' })), ['thu-a: hợp đồng HD-1', 'thu-b: phiếu PB-9']);
  assert.deepEqual(await tx((trx) => H.referenceChecks(trx, t1, { kind: 'partner', code: 'KH02' })), ['thu-b: phiếu PB-9']);
  await c.query(`INSERT INTO tenant_modules (tenant_id, module_key, enabled, changed_by) VALUES ($1, 'thu-b', false, 'user:1')`, [t1]);
  forgetTenantModules(t1);
  assert.deepEqual(await tx((trx) => H.referenceChecks(trx, t1, { kind: 'partner', code: 'KH02' })), [], 'module tắt ⇒ không hỏi');
});

test('hook: đọc bảng của module bằng vai mod_<khoá>_rw — chưa có vai ⇒ NOT_READY (thao tác huỷ); có vai ⇒ chạy đúng vai rồi trả vai cũ', { skip }, async () => {
  H.registerHooks([H.defineHook({ id: `${MOD}.ref`, module: MOD, hook: 'masterdata.referenceCheck',
    handle: async (ctx) => ctx.module(async (m) => `vai ${(await sql`SELECT current_user AS u`.execute(m)).rows[0].u}`) })]);
  assert.equal(await ma(tx((trx) => H.referenceChecks(trx, t1, { kind: 'product', code: 'X' }))), 'NOT_READY');
  await c.query('BEGIN'); await ensureModuleDb(c, MOD); await c.query('COMMIT');
  const r = await tx(async (trx) => {
    const out = await H.referenceChecks(trx, t1, { kind: 'product', code: 'X' });
    const sau = (await sql`SELECT current_user AS u`.execute(trx)).rows[0].u;
    return { out, sau };
  });
  assert.ok(r.out.includes(`${MOD}: vai ${moduleRoles(MOD).rw}`), JSON.stringify(r.out));
  assert.notEqual(r.sau, moduleRoles(MOD).rw, 'trả vai cũ sau hook');
});

// ── 2. Bí mật module ─────────────────────────────────────────────────────────
test('bí mật module: khai sai (tên ngoài module, phạm vi lạ, thiếu nhãn, trùng) ⇒ lỗi gộp; khai đúng ⇒ sổ khai + quyền secrets:read:<module>', () => {
  assert.throws(() => SEC.registerModuleSecrets('thu-s', [
    { name: 'khac.token', scope: 'tenant', label: 'x' }, { name: 'thu-s.a', scope: 'kho', label: 'x' },
    { name: 'thu-s.b', scope: 'tenant', label: ' ' }, { name: 'thu-s.c', scope: 'tenant', label: 'c' }, { name: 'thu-s.c', scope: 'tenant', label: 'c' }]),
  (e) => ['tên phải dạng', 'scope "kho"', 'thiếu label', 'khai trùng'].every((s) => e.message.includes(s)));
  SEC.registerModuleSecrets('thu-s', [{ name: 'thu-s.token', scope: 'tenant', label: 'Token cổng' }]);
  assert.deepEqual(SEC.moduleSecretDecls('thu-s').map((d) => d.name), ['thu-s.token']);
  assert.deepEqual(SEC.moduleSecretDecls('khong-khai'), []);
  assert.equal(SEC.secretsReadPermission('thu-s'), 'secrets:read:thu-s');
});

test('bí mật module: đọc giá trị chỉ bằng khoá API có quyền; phiên giao diện bị chặn dù có quyền; tên module khác bị chặn; mỗi lần đọc một dòng nhật ký (không giá trị)', { skip }, async () => {
  await tx((trx) => SEC.secretsFor(trx, { tenantId: t1, module: 'thu-s', actor: 'user:1', declared: SEC.moduleSecretDecls('thu-s') }).set('thu-s.token', 'gia-tri-bi-mat-1'));
  const A = SEC.defineSecretsReadAction('thu-s');
  assert.deepEqual([A.id, A.permission, A.expose.mcp, A.expose.ai], ['thu-s.secrets.read', 'secrets:read:thu-s', false, 'deny']);
  const khoa = { tenantId: t1, actor: 'apikey:7', actorName: 'Cầu nối', kind: 'apikey', role: null, permissions: new Set(['secrets:read:thu-s']) };
  let k = 0; const doc = (input, auth) => runAction(A, input, { auth, requestId: `r-sec-${++k}` });
  const r = (await doc({ name: 'thu-s.token' }, khoa)).data;
  assert.deepEqual([r.value, r.scope], ['gia-tri-bi-mat-1', 'tenant']);
  assert.equal((await doc({ name: 'thu-s.khac' }, khoa)).data.value, null, 'chưa đặt ⇒ null');
  assert.equal(await ma(doc({ name: 'thu-s.token' }, nguoi(t1, 1, 'secrets:read:thu-s'))), 'FORBIDDEN', 'giao diện không thấy giá trị');
  assert.equal(await ma(doc({ name: 'other.token' }, khoa)), 'FORBIDDEN');
  assert.equal(await ma(doc({ name: 'thu-s.token' }, { ...khoa, permissions: new Set() })), 'FORBIDDEN');
  const log = (await c.query(`SELECT object_id, after_data FROM audit_logs WHERE action = 'secrets.read' ORDER BY id`)).rows;
  assert.deepEqual(log.map((x) => [x.object_id, x.after_data.found]), [['thu-s.token@tenant:', true], ['thu-s.khac@tenant:', false]]);
  assert.ok(!JSON.stringify(log).includes('gia-tri-bi-mat-1'), 'nhật ký không chứa giá trị');
});

// ── 3. Site pool ─────────────────────────────────────────────────────────────
test('site pool: một site một pool (đăng ký lại cùng pool thì bỏ qua, pool khác ⇒ lỗi); site lạ ⇒ SITE_NOT_FOUND, không rơi về site khác', () => {
  const p1 = { tag: 'p1', end: async () => {} }; const p2 = { tag: 'p2', end: async () => {} };
  SITE.registerSitePool('thu-site-a', p1); SITE.registerSitePool('thu-site-a', p1);
  assert.throws(() => SITE.registerSitePool('thu-site-a', p2), /đã có pool/);
  assert.equal(SITE.poolOf('thu-site-a'), p1);
  assert.throws(() => SITE.poolOf('khong-co'), (e) => e.code === 'SITE_NOT_FOUND' && !e.message.includes('thu-site-a'));
  assert.ok(SITE.listSiteIds().includes('thu-site-a'));
});

test('site pool: chế độ multi thiếu site trong ngữ cảnh ⇒ SITE_CONTEXT_MISSING; withSite gắn site; single ⇒ site ngầm định', async () => {
  SITE.registerSitePool('thu-site-b', { tag: 'pb', end: async () => {} });
  assert.equal(SITE.currentSiteId(), SITE.DEFAULT_SITE_ID);
  SITE.setSiteModeForTest('multi');
  try {
    assert.throws(() => SITE.currentSiteId(), (e) => e.code === 'SITE_CONTEXT_MISSING');
    assert.equal(SITE.withSite('thu-site-b', () => SITE.poolOf()).tag, 'pb');
    assert.ok(!SITE.backgroundSiteIds().includes(SITE.DEFAULT_SITE_ID), 'multi: việc nền không chạy site ngầm định');
  } finally { SITE.setSiteModeForTest('single'); }
});

test('site pool: forEachSite chạy từng site trong ngữ cảnh của nó; có onError ⇒ lỗi một site không chặn site sau; không có ⇒ lỗi đầu tiên dừng', async () => {
  SITE.registerSitePool('prov:tam', { tag: 'prov', end: async () => {} });
  const thay = []; const loi = [];
  await SITE.forEachSite(async (id) => { thay.push([id, SITE.currentSiteId()]); if (id === 'thu-site-a') throw new Error('hỏng a'); }, (id, e) => loi.push([id, e.message]));
  assert.ok(thay.every(([id, cur]) => id === cur), 'mỗi lượt trong ngữ cảnh site đó');
  assert.ok(!thay.some(([id]) => id.startsWith('prov:')), 'pool tạm của Site Provisioner không chạy việc nền');
  assert.ok(thay.some(([id]) => id === 'thu-site-b'), 'site sau site lỗi vẫn chạy');
  assert.deepEqual(loi, [['thu-site-a', 'hỏng a']]);
  await assert.rejects(SITE.forEachSite(async (id) => { if (id === 'thu-site-a') throw new Error('dừng'); }), /dừng/);
});

// ── 4. defineWebModule ──────────────────────────────────────────────────────
test('defineWebModule: khoá, nhãn, đường dẫn dưới /app/<key>/ (cả menu con), khe trong danh sách đóng, quyền <module>:<việc> — gộp mọi lỗi; đúng ⇒ đóng băng + webModuleParts', () => {
  assert.throws(() => W.defineWebModule({ key: 'Sai', label: '', menu: [{ key: 'm', label: 'M', path: '/app/khac/x', children: [{ key: 'c', label: 'C', path: '/app/khac/y', permission: 'SAI' }] }],
    routes: [{ path: '/khong-duoi-app', component: 1 }], slots: [{ slot: 'khe.la', component: 1 }] }),
  (e) => ['key "Sai"', 'thiếu label', 'menu m', 'menu c', 'quyền "SAI"', 'route "/khong-duoi-app"', 'slot "khe.la"'].every((s) => e.message.includes(s)));
  const m = W.defineWebModule({ key: 'hop-dong', label: 'Hợp đồng', menu: [{ key: 'ds', label: 'Danh sách', path: '/app/hop-dong', permission: 'hop-dong:read' }],
    routes: [{ path: '/app/hop-dong/:id', component: 'X' }], slots: [{ slot: 'partner.detail.tab', component: 'T', permission: 'hop-dong:read' }] });
  assert.ok(Object.isFrozen(m));
  const p = W.webModuleParts(m, { icon: 'FileText', order: 10 });
  assert.deepEqual([p.meta.key, p.meta.icon, p.meta.order, p.meta.color, p.group.key, p.routes.length], ['hop-dong', 'FileText', 10, '#475569', 'mod-hop-dong', 1]);
});

// ── 5. registerModuleSettings ────────────────────────────────────────────────
test('registerModuleSettings: chủ, tiền tố bizcity.<module_>., có trong manifest, lưu tenants.settings.*, phạm vi tenant, không trùng khoá người khác, manifest không khai thừa', () => {
  const ok = { key: 'bizcity.thu_mod.han_muc', owner: 'thu-mod', scopes: ['tenant'], storage: 'tenants.settings.thuMod.hanMuc', class: 'B', default: '10' };
  assert.throws(() => ST.registerModuleSettings('thu-mod', [
    { ...ok, owner: 'khac' }, { ...ok, key: 'bizcity.khac.x' }, { ...ok, key: 'bizcity.thu_mod.chua_khai' }, { ...ok, key: 'bizcity.thu_mod.luu_sai', storage: 'setting_values' },
    { ...ok, key: 'bizcity.thu_mod.pham_vi', scopes: ['branch'] }], [ok.key, 'bizcity.khac.x', 'bizcity.thu_mod.luu_sai', 'bizcity.thu_mod.pham_vi', 'bizcity.thu_mod.thieu']),
  (e) => ['owner phải là "thu-mod"', 'phải dưới "bizcity.thu_mod."', 'chưa khai ở settings của manifest', 'storage phải là tenants.settings', 'scopes phải có "tenant"', 'bizcity.thu_mod.thieu: khai ở manifest nhưng thiếu'].every((s) => e.message.includes(s)));
  assert.equal(ST.settingsRegistry().has(ok.key), false, 'lỗi ⇒ không ghi khoá nào');
  ST.registerModuleSettings('thu-mod', [ok], [ok.key]);
  assert.equal(ST.settingsRegistry().get(ok.key).owner, 'thu-mod');
  assert.throws(() => ST.registerModuleSettings('mod-khac', [{ ...ok, owner: 'mod-khac', key: ok.key }], [ok.key]), /trùng khoá của thu-mod|phải dưới/);
});

// ── 6. registerEventLoop ─────────────────────────────────────────────────────
test('registerEventLoop: chạy theo nhịp cùng runtime, không chồng lượt, lỗi ghi nhật ký mà vòng vẫn chạy, dừng thì chờ lượt đang chạy và gỡ logger', { skip }, async () => {
  let lan = 0; let dangChay = 0; let chong = 0; const ghi = [];
  let logger = null;
  EV.registerEventLoop({
    name: 'vòng thử', everyMs: 20,
    setLogger: (l) => { logger = l; },
    async run() { dangChay++; if (dangChay > 1) chong++; lan++; await new Promise((ok) => setTimeout(ok, 45)); dangChay--; if (lan === 2) throw new Error('lỗi lượt 2'); },
  });
  const log = { warn: (o, m) => ghi.push(['warn', m]), error: (o, m) => ghi.push(['error', m]), info: () => {}, fatal: () => {} };
  const stop = EV.startEventRuntime(log);
  assert.equal(logger, log, 'vòng nhận logger của runtime');
  await new Promise((ok) => setTimeout(ok, 400));
  const t0 = Date.now(); await stop(); const cho = Date.now() - t0;
  assert.ok(lan >= 4, `đã chạy ${lan} lượt`);
  assert.equal(chong, 0, 'lượt sau không bắt đầu khi lượt trước chưa xong (nhịp 20 ms < lượt 45 ms)');
  assert.ok(ghi.some(([, m]) => /vòng thử: lỗi/.test(m ?? '')), JSON.stringify(ghi));
  assert.equal(dangChay, 0, 'dừng ⇒ chờ lượt đang chạy xong');
  assert.equal(logger, null, 'dừng ⇒ gỡ logger');
  const sau = lan; await new Promise((ok) => setTimeout(ok, 80));
  assert.equal(lan, sau, 'dừng rồi thì không chạy thêm');
  assert.ok(cho < 2000);
});
