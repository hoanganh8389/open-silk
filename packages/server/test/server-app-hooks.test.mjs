// [2026-12-06 12:37 AM Johnny Chu - Chu Hoàng Anh] UAR-05B V1 / V2 — app góp kiểm sẵn sàng vào readiness của lõi; app tự giữ core.module.* (moduleActions: false).
//   Bắt nguồn từ chạy thử open-ketoan qua createServer (PHASE-045 B3): trùng route /api/v1/system/health và trùng action core.module.enable.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const S = await import('../dist/index.js');

await csdlMoi('oc_t_server_hooks');

test('readinessChecks khai sai ⇒ UAR_READINESS_INVALID trước khi nạp lõi', async () => {
  process.env.DATABASE_URL ||= 'postgres://u@h/khong-noi'; // kiểm khai báo chạy trước khi nạp lõi: không mở kết nối
  const run = () => ({ ok: true });
  const cases = [
    [{ name: 'Viet Hoa', run }, /lowercase/],
    [{ name: 'app.a', run: 'x' }, /run must be a function/],
    [{ name: 'app.a', run, level: 'error' }, /level must be/],
    [{ name: 'app.a', run, timeoutMs: 0 }, /timeoutMs/],
  ];
  for (const [c, re] of cases) {
    await assert.rejects(S.createServer({ profile: 'dev', readinessChecks: [c] }), (e) => e.code === 'UAR_READINESS_INVALID' && e.details.some((d) => re.test(d)), JSON.stringify(c));
  }
  await assert.rejects(S.createServer({ profile: 'dev', readinessChecks: [{ name: 'app.a', run }, { name: 'app.a', run }] }),
    (e) => e.code === 'UAR_READINESS_INVALID' && e.details.some((d) => /declared twice/.test(d)));
});

const handles = [];
after(async () => { for (const h of handles) await h.close().catch(() => {}); });

test('V1: kiểm của app vào checks["app:<tên>"]; fail ⇒ ok=false; warn ⇒ vẫn ok; lỗi / quá hạn ⇒ không đạt', { skip }, async () => {
  let ledgerOk = true;
  const s = await S.createServer({
    profile: 'dev',
    readinessChecks: [
      { name: 'ketoan.ledger-trigger', run: async () => (ledgerOk ? { ok: true } : { ok: false, detail: 'trigger missing' }) },
      { name: 'ketoan.soft', level: 'warn', run: () => ({ ok: false, detail: 'slow' }) },
      { name: 'ketoan.throws', level: 'warn', run: () => { throw new Error('boom'); } },
      { name: 'ketoan.hang', level: 'warn', timeoutMs: 50, run: () => new Promise(() => {}) },
    ],
  });
  handles.push(s);
  let r = await s.readiness();
  assert.equal(r.checks['app:ketoan.ledger-trigger'], 'pass');
  assert.equal(r.checks['app:ketoan.soft'], 'warn: slow');
  assert.equal(r.checks['app:ketoan.throws'], 'warn: boom');
  assert.match(r.checks['app:ketoan.hang'], /^warn: timeout 50 ms/);
  assert.ok(!Object.entries(r.checks).some(([k, v]) => k.startsWith('app:') && v.startsWith('fail')), JSON.stringify(r.checks));
  ledgerOk = false;
  r = await s.readiness();
  assert.equal(r.checks['app:ketoan.ledger-trigger'], 'fail: trigger missing');
  assert.equal(r.ok, false, 'kiểm mức fail không đạt ⇒ readiness không đạt');
});

test('V2: moduleActions:false ⇒ lõi không gắn core.module.*; app gắn bản riêng cùng mã không trùng', { skip }, async () => {
  const withCore = await S.createServer({ profile: 'dev' });
  handles.push(withCore);
  const a = await withCore.app.inject({ method: 'GET', url: '/api/v1/modules' });
  assert.notEqual(a.statusCode, 404, 'mặc định: lõi có màn Phân hệ');

  const own = await S.createServer({
    profile: 'dev',
    moduleActions: false,
    extend: (app) => { app.get('/api/v1/modules', { config: { public: true } }, async () => ({ owner: 'app' })); },
  });
  handles.push(own);
  const b = await own.app.inject({ method: 'GET', url: '/api/v1/modules' });
  assert.equal(b.statusCode, 200);
  assert.deepEqual(b.json(), { owner: 'app' }, 'route cùng đường của app, không trùng với lõi');
});
