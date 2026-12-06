// [2026-12-06 08:40 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-08 — trùng action / menu (màn) / port / check bị PHÁT HIỆN.
//   Phần 1 (ma trận, trong tiến trình): mỗi registry của lõi — đăng ký hai đối tượng KHÁC nhau cùng khoá ⇒ ném (nêu khoá); nạp lại CÙNG đối tượng
//   (buildApp chạy nhiều lần trong test) ⇒ không ném, nơi registry hứa điều đó.
//   Phần 2 (tiến trình thật, mỗi kịch bản một tiến trình vì registry cộng dồn theo tiến trình): hai registry còn THAY thay vì ném — cổng (providePort) và
//   phép kiểm (registerDiagnostics). Thay không khai `replaces` ⇒ production: createServer dừng UAR_REGISTRY_COLLISION, dọn sạch kết nối; dev: readiness
//   `registry: warn`. Khai `replaces` / nạp lại cùng nhà cung cấp ⇒ sạch. Hai action khác mã cùng đường HTTP ⇒ dừng (FST_ERR_DUPLICATED_ROUTE).
//   Kiểm (2026-12-06): trước bản sửa L-176, ca "port" ra CODE ok + REGISTRY none (thay im lặng, không dấu vết).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_at08');
const { z } = createRequire(new URL('../../platform/package.json', import.meta.url))('zod');
const BOOT = fileURLToPath(new URL('./fixtures/at08-boot.mjs', import.meta.url));
const children = new Set();
after(() => { for (const c of children) c.kill('SIGKILL'); });

const throwsKey = (fn, re) => assert.throws(fn, re);
const noThrow = (fn) => assert.doesNotThrow(fn);

test('AT-08 phần 1: ma trận registry — khác đối tượng cùng khoá ⇒ ném nêu khoá; nạp lại cùng đối tượng ⇒ được', { skip, timeout: 30_000 }, async () => {
  const A = await import('@bizcity/platform/core/actions');
  const H = await import('@bizcity/platform/core/hooks');
  const E = await import('@bizcity/platform/core/events');
  const J = await import('@bizcity/platform/core/jobs');
  const SC = await import('@bizcity/platform/entity/screen');
  const EN = await import('@bizcity/platform/entity/entity');
  const C = await import('@bizcity/platform/cache/cache');
  const AX = await import('@bizcity/platform/core/axes');
  const DS = await import('@bizcity/platform/core/document-spine');
  const L = await import('@bizcity/platform/core/module-lifecycle');
  const AU = await import('@bizcity/platform/core/auth');
  const R = await import('@bizcity/platform/core/roles');

  // action
  const act = (title) => A.defineAction({ id: 'at08m.thu.doc', title, permission: 'public', effect: 'read', idempotency: 'natural', input: z.object({}), output: z.object({}), expose: {}, async handler() { return {}; } });
  const a1 = act('một');
  noThrow(() => A.registerActions([a1])); noThrow(() => A.registerActions([a1]));
  throwsKey(() => A.registerActions([act('hai')]), /Trùng mã action: at08m\.thu\.doc/);
  // hook
  const hk = () => H.defineHook({ id: 'at08m.ref', module: 'at08m', hook: 'masterdata.referenceCheck', async handle() { return null; } });
  const h1 = hk();
  noThrow(() => H.registerHooks([h1])); noThrow(() => H.registerHooks([h1]));
  throwsKey(() => H.registerHooks([hk()]), /Trùng mã hook: at08m\.ref/);
  // subscriber + job (job đi qua registerSubscribers)
  const sub = () => E.defineSubscriber({ id: 'at08m.nghe', module: 'at08m', on: ['at08m.thing.created'], async handle() {} });
  const s1 = sub();
  noThrow(() => E.registerSubscribers([s1])); noThrow(() => E.registerSubscribers([s1]));
  throwsKey(() => E.registerSubscribers([sub()]), /Subscriber at08m\.nghe đăng ký hai lần/);
  const lich = () => J.defineSchedule({ id: 'at08m.gio', module: 'at08m', every: 'hourly', async handle() {} });
  const j1 = lich();
  noThrow(() => J.registerJobs([j1]));
  throwsKey(() => J.registerJobs([lich()]), /at08m\.gio đăng ký hai lần/);
  // màn (menu đi theo màn: khoá màn duy nhất)
  const man = { key: 'at08m.so', kind: 'document', type: 'at08m.so', label: 'Sổ', menu: { group: 'ban-hang', label: 'Sổ', order: 1 } };
  noThrow(() => SC.registerScreenDef(man));
  throwsKey(() => SC.registerScreenDef({ ...man, label: 'Sổ khác' }), /màn at08m\.so: đã khai/);
  // thực thể
  const ent = () => EN.defineEntity({ key: 'at08m.kho', label: 'Kho', class: 'master', storage: { table: 'at08m_kho' }, permissions: { read: 'documents:read' }, fields: { code: EN.field.code('Mã kho') } });
  noThrow(ent);
  throwsKey(ent, /thực thể at08m\.kho đã khai/);
  // vùng đệm
  noThrow(() => C.defineCache({ name: 'at08m.dem', invalidatedBy: ['at08m.thing.updated'] }));
  throwsKey(() => C.defineCache({ name: 'at08m.dem', invalidatedBy: ['at08m.thing.updated'] }), /trùng vùng tên at08m\.dem/);
  // trục đồng bộ
  const truc = () => AX.defineAxis({ axis: 'at08m_truc', label: 'Trục', module: 'at08m', entityType: 'thing', eventPrefix: 'at08m.thing.', async records() { return { items: [], nextCursor: null }; }, async count() { return 0; } });
  const x1 = truc();
  noThrow(() => AX.defineAxis(x1));
  throwsKey(truc, /trục đã do module at08m khai/);
  // loại chứng từ
  const loai = () => DS.defineDocumentType({ type: 'at08m.phieu', label: 'Phiếu', mirror: { statuses: { moi: 'draft' } } });
  const d1 = loai();
  noThrow(() => DS.defineDocumentType(d1));
  throwsKey(loai, /Loại chứng từ at08m\.phieu đã khai/);
  // module
  const mod = () => ({ manifest: { key: 'at08m', version: '1.0.0' } });
  const m1 = mod();
  noThrow(() => L.registerModules([m1])); noThrow(() => L.registerModules([m1]));
  throwsKey(() => L.registerModules([mod()]), /module "at08m" đăng ký hai lần/);
  // quyền: khoá mang tiền tố module chủ ⇒ module khác không khai được khoá của nó (trùng không thể xảy ra giữa hai module)
  noThrow(() => AU.registerModulePermissions('at08m', [{ key: 'at08m:xem', label: 'Xem' }]));
  noThrow(() => AU.registerModulePermissions('at08m', [{ key: 'at08m:xem', label: 'Xem' }]));
  throwsKey(() => AU.registerModulePermissions('at08n', [{ key: 'at08m:xem', label: 'Xem' }]), /Quyền "at08m:xem" của module at08n phải dạng "at08n:<việc>"/);
  // vai: cùng khoá, khác app
  noThrow(() => R.registerRoles('at08-app-a', [{ key: 'at08_vai', label: 'Vai', permissions: ['documents:read'] }]));
  throwsKey(() => R.registerRoles('at08-app-b', [{ key: 'at08_vai', label: 'Vai', permissions: ['documents:read'] }]), /Vai "at08_vai" đã thuộc at08-app-a/);
  // tiền tố khoá API chồng nhau
  AU.resetApiKeyResolvers();
  noThrow(() => AU.registerApiKeyResolver({ prefix: 'atm_', resolve: async () => null }));
  throwsKey(() => AU.registerApiKeyResolver({ prefix: 'atm_', resolve: async () => null }), /trùng/);
  AU.resetApiKeyResolvers();
});

function boot(mode, profile = 'production') {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [BOOT], { env: { ...process.env, DATABASE_URL: url, AT08_MODE: mode, AT08_PROFILE: profile }, stdio: ['ignore', 'pipe', 'pipe'] });
    children.add(child);
    let out = '';
    child.stdout.on('data', (b) => { out += b; });
    child.stderr.on('data', (b) => { out += b; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 30_000);
    child.on('exit', (code, sig) => {
      clearTimeout(timer); children.delete(child);
      const f = (k) => out.split('\n').find((l) => l.startsWith(`${k} `))?.slice(k.length + 1);
      resolve({ exited: sig !== 'SIGKILL', code: f('CODE'), msg: f('MSG') ?? '', registry: f('REGISTRY'), conn: f('CONN'), out });
    });
  });
}

test('AT-08 phần 2: mốc — server sạch không có phát hiện registry (production)', { skip, timeout: 60_000 }, async () => {
  const r = await boot('clean');
  assert.ok(r.exited, r.out.slice(-600));
  assert.equal(r.code, 'ok', r.out);
  assert.equal(r.registry, 'none', 'lõi tự nó không có trùng khoá');
  assert.equal(r.conn, '0');
});

for (const [mode, re] of [['port', /UAR_REGISTRY_COLLISION port at08\.kho: provided again by a different provider without \{ replaces \}/], ['diag', /UAR_REGISTRY_COLLISION diagnostic AT08_KIEM: "Kiểm B" replaced "Kiểm A"/]]) {
  test(`AT-08 phần 2: ${mode} bị thay bởi nhà cung cấp khác, không khai replaces ⇒ production dừng UAR_REGISTRY_COLLISION (dọn sạch); dev cảnh báo`, { skip, timeout: 60_000 }, async () => {
    const prod = await boot(mode);
    assert.ok(prod.exited, prod.out.slice(-600));
    assert.equal(prod.code, 'UAR_REGISTRY_COLLISION', prod.out);
    assert.match(prod.msg, re);
    assert.equal(prod.conn, '0', 'dừng thì đóng pool');
    const dev = await boot(mode, 'dev');
    assert.equal(dev.code, 'ok', dev.out);
    assert.match(dev.registry ?? '', new RegExp(`^warn: .*${re.source}`));
  });
}

test('AT-08 phần 2: thay CÓ khai replaces, hoặc nạp lại cùng nhà cung cấp ⇒ không phải trùng', { skip, timeout: 60_000 }, async () => {
  for (const mode of ['port-replaces', 'port-reload']) {
    const r = await boot(mode);
    assert.equal(r.code, 'ok', `${mode}: ${r.out}`);
    assert.equal(r.registry, 'none', mode);
  }
});

test('AT-08 phần 2: hai action KHÁC mã cùng đường HTTP ⇒ createServer dừng, nêu đường; dọn sạch', { skip, timeout: 60_000 }, async () => {
  const r = await boot('route', 'dev');
  assert.ok(r.exited, r.out.slice(-600));
  assert.equal(r.code, 'FST_ERR_DUPLICATED_ROUTE', r.out);
  assert.match(r.msg, /GET.*\/at08\/cung/);
  assert.equal(r.conn, '0');
});
