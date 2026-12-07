// [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-1 — defineCache (ADR-0007): phạm vi site / đơn vị / global, hạn, phiên bản, LRU, chống dồn nạp,
// lỗi nạp không vào đệm, xoá, số đếm, tên sai / trùng. Không cần CSDL.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgres://x@localhost/x';
const { defineCache, listCaches, CacheScopeError } = await import('../dist/cache/cache.js');
// [2026-11-29 04:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 — mọi vùng tên khai invalidatedBy (bizcity_cache@1 R-STD-CACHE-4)
const IV = ['ca kiểm'];
// [2026-11-29 04:57 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 — SC-CACHE-P2 (bizcity_cache@1): bộ test phải xanh khi CACHE=off: ca kiểm chính cơ chế đệm bỏ qua khi tắt (có lý do); ca khai báo và ca CACHE=off vẫn chạy
const BAT = process.env.CACHE === 'off' ? { skip: 'CACHE=off: ca này kiểm chính cơ chế đệm' } : {};
const { withRequestContext } = await import('../dist/core/request-context.js');

const ctx = (siteId, tenantId) => (fn) => withRequestContext({ requestId: 'r-cache-0001', correlationId: 'c-cache-0001', ...(siteId ? { siteId } : {}), ...(tenantId ? { tenantId } : {}) }, fn);
let n = 0;
const ten = () => `thu.cache-${++n}`;
const dem = () => { let k = 0; const f = async () => `v${++k}`; f.count = () => k; return f; };

test('phạm vi site: cùng khoá, khác site ⇒ hai mục riêng (lỗi của role-assignments không thể xảy ra)', BAT, async () => {
  const c = defineCache({ invalidatedBy: IV, name: ten() });
  const a = await ctx('site-a')(() => c.get('1', {}, async () => 'của A'));
  const b = await ctx('site-b')(() => c.get('1', {}, async () => 'của B'));
  assert.deepEqual([a, b], ['của A', 'của B']);
  assert.equal(await ctx('site-a')(() => c.get('1', {}, async () => 'không được nạp lại')), 'của A');
});

test('phạm vi tenant: thiếu đơn vị ⇒ CacheScopeError; khác đơn vị ⇒ mục riêng', BAT, async () => {
  const c = defineCache({ invalidatedBy: IV, name: ten(), scope: 'tenant' });
  await assert.rejects(ctx('site-a')(() => c.get('k', {}, async () => 1)), CacheScopeError);
  assert.throws(() => ctx('site-a')(() => c.peek('k')), CacheScopeError);
  assert.equal(await ctx('site-a', '1')(() => c.get('k', {}, async () => 'đv1')), 'đv1');
  assert.equal(await ctx('site-a', '2')(() => c.get('k', {}, async () => 'đv2')), 'đv2');
  assert.equal(await ctx('site-b', '1')(() => c.get('k', {}, async () => 'site b đv1')), 'site b đv1');
});

// [2026-11-29 04:15 PM Johnny Chu - Chu Hoàng Anh] S006-C1-2 — đơn vị tường minh cho scope tenant
test('phạm vi tenant, đơn vị tường minh: chạy không cần ngữ cảnh; khác ngữ cảnh ⇒ ném; forget theo đơn vị', BAT, async () => {
  const c = defineCache({ invalidatedBy: IV, name: ten(), scope: 'tenant' });
  assert.equal(await ctx('site-a')(() => c.get('k', { tenantId: '7' }, async () => 'đv7')), 'đv7');
  assert.equal(ctx('site-a')(() => c.peek('k', { tenantId: '7' })), 'đv7');
  assert.equal(ctx('site-a', '7')(() => c.peek('k')), 'đv7', 'cùng đơn vị qua ngữ cảnh ⇒ cùng mục');
  assert.throws(() => ctx('site-a', '8')(() => c.peek('k', { tenantId: '7' })), /khác đơn vị/);
  ctx('site-a')(() => c.forget('k', { tenantId: '7' }));
  assert.equal(ctx('site-a')(() => c.peek('k', { tenantId: '7' })), undefined);
});

test('phạm vi global: dùng chung mọi site', BAT, async () => {
  const c = defineCache({ invalidatedBy: IV, name: ten(), scope: 'global' });
  await ctx('site-a')(() => c.get('tep', {}, async () => 'nội dung'));
  assert.equal(ctx('site-b')(() => c.peek('tep')), 'nội dung');
});

test('hạn: quá ttlMs ⇒ cũ (stale) và nạp lại', BAT, async () => {
  let t = 1_000;
  const c = defineCache({ invalidatedBy: IV, name: ten(), ttlMs: 100, now: () => t });
  const load = dem();
  assert.equal(await c.get('k', {}, load), 'v1');
  t += 99;
  assert.equal(await c.get('k', {}, load), 'v1');
  t += 2;
  assert.equal(await c.get('k', {}, load), 'v2');
  const s = c.stats();
  assert.deepEqual([s.hits, s.misses, s.stale, s.loads], [1, 1, 1, 2]);
});

test('phiên bản: khác version ⇒ nạp lại; cùng version ⇒ trúng', BAT, async () => {
  const c = defineCache({ invalidatedBy: IV, name: ten() });
  const load = dem();
  assert.equal(await c.get('k', { version: 3 }, load), 'v1');
  assert.equal(await c.get('k', { version: 3 }, load), 'v1');
  assert.equal(await c.get('k', { version: 4 }, load), 'v2');
  assert.equal(c.peek('k', { version: 3 }), undefined);
  assert.equal(c.peek('k', { version: 4 }), 'v2');
});

test('LRU: vượt max ⇒ bỏ mục dùng lâu nhất, đếm lý do lru', BAT, async () => {
  const c = defineCache({ invalidatedBy: IV, name: ten(), max: 2 });
  await c.get('a', {}, async () => 'A');
  await c.get('b', {}, async () => 'B');
  await c.get('a', {}, async () => 'không nạp'); // a vừa dùng ⇒ b là cũ nhất
  await c.get('c', {}, async () => 'C');
  assert.equal(c.peek('b'), undefined);
  assert.equal(c.peek('a'), 'A');
  assert.equal(c.stats().evictions.lru, 1);
  assert.equal(c.stats().size, 2);
});

test('chống dồn nạp: 10 lời gọi đồng thời cùng khoá ⇒ nạp một lần', BAT, async () => {
  const c = defineCache({ invalidatedBy: IV, name: ten() });
  let calls = 0;
  const load = () => new Promise((r) => setTimeout(() => r(`v${++calls}`), 10));
  const out = await Promise.all(Array.from({ length: 10 }, () => c.get('k', {}, load)));
  assert.equal(calls, 1);
  assert.ok(out.every((v) => v === 'v1'));
});

test('lỗi nạp: không vào đệm, ném lại nguyên lỗi, lần sau nạp lại', BAT, async () => {
  const c = defineCache({ invalidatedBy: IV, name: ten() });
  await assert.rejects(c.get('k', {}, async () => { throw new Error('hỏng có chủ ý'); }), /hỏng có chủ ý/);
  assert.equal(c.peek('k'), undefined);
  assert.equal(await c.get('k', {}, async () => 'ok'), 'ok');
  assert.equal(c.stats().loadErrors, 1);
});

test('xoá: forget một khoá của site đang chạy; forgetScope chỉ site đang chạy; forgetAll mọi site', BAT, async () => {
  const c = defineCache({ invalidatedBy: IV, name: ten() });
  for (const s of ['site-a', 'site-b']) for (const k of ['1', '2']) await ctx(s)(() => c.get(k, {}, async () => `${s}:${k}`));
  ctx('site-a')(() => c.forget('1'));
  assert.equal(ctx('site-a')(() => c.peek('1')), undefined);
  assert.equal(ctx('site-b')(() => c.peek('1')), 'site-b:1', 'forget ở site A không xoá site B');
  ctx('site-a')(() => c.forgetScope());
  assert.equal(ctx('site-a')(() => c.peek('2')), undefined);
  assert.equal(ctx('site-b')(() => c.peek('2')), 'site-b:2');
  c.forgetAll();
  assert.equal(c.stats().size, 0);
  assert.equal(c.stats().evictions.forget, 4);
});

test('tên sai / trùng / tham số sai ⇒ ném lúc khai báo; listCaches không có khoá hay giá trị', () => {
  assert.throws(() => defineCache({ invalidatedBy: IV, name: 'Sai Ten' }), /chữ thường/);
  const name = ten();
  defineCache({ name, invalidatedBy: IV });
  assert.throws(() => defineCache({ name, invalidatedBy: IV }), /trùng vùng tên/);
  assert.throws(() => defineCache({ invalidatedBy: IV, name: ten(), max: 0 }), /max/);
  assert.throws(() => defineCache({ invalidatedBy: IV, name: ten(), ttlMs: 0 }), /ttlMs/);
  const s = listCaches().find((x) => x.name === name);
  assert.deepEqual(Object.keys(s).sort(), ['bypass', 'evictions', 'hits', 'invalidatedBy', 'loadErrors', 'loadMs', 'loads', 'max', 'misses', 'name', 'scope', 'size', 'stale', 'ttlMs']);
});

// [2026-11-29 04:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 — khớp chuẩn bizcity_cache@1 (R-CACHE-3, R-STD-CACHE-1, R-STD-CACHE-4, SC-CACHE-P2)
test('R-CACHE-3: hạn mặc định 5 phút; khai quá 5 phút ⇒ ném lúc khai', BAT, async () => {
  let t = 0;
  const c = defineCache({ invalidatedBy: IV, name: ten(), now: () => t });
  assert.equal(c.stats().ttlMs, 300_000);
  await c.get('k', {}, async () => 'v');
  t += 299_999;
  assert.equal(c.get('k'), 'v');
  t += 2;
  assert.equal(c.get('k'), undefined);
  assert.throws(() => defineCache({ invalidatedBy: IV, name: ten(), ttlMs: 300_001 }), /≤ 5 phút/);
});

test('R-STD-CACHE-4: thiếu invalidatedBy (hoặc rỗng / quá ngắn) ⇒ ném lúc khai; có thì hiện ở listCaches', () => {
  assert.throws(() => defineCache({ name: ten() }), /invalidatedBy/);
  assert.throws(() => defineCache({ name: ten(), invalidatedBy: [] }), /invalidatedBy/);
  assert.throws(() => defineCache({ name: ten(), invalidatedBy: ['x'] }), /invalidatedBy/);
  const name = ten();
  defineCache({ name, invalidatedBy: ['tenants.authz_version tăng'] });
  assert.deepEqual(listCaches().find((x) => x.name === name).invalidatedBy, ['tenants.authz_version tăng']);
});

test('R-STD-CACHE-1: get không hàm nạp = chỉ đọc; wrap = get có hàm nạp; del = forget', BAT, async () => {
  const c = defineCache({ invalidatedBy: IV, name: ten() });
  assert.equal(c.get('k'), undefined);
  assert.equal(await c.wrap('k', {}, async () => 'v1'), 'v1');
  assert.equal(c.get('k'), 'v1');
  assert.equal(await c.get('k', {}, async () => 'không nạp'), 'v1');
  c.del('k');
  assert.equal(c.get('k'), undefined);
});

test('SC-CACHE-P2: CACHE=off ⇒ mọi lần đọc gọi hàm nạp, không ghi đệm, đếm bypass; vẫn kiểm phạm vi', async () => {
  const { env } = await import('../dist/config/env.js');
  const c = defineCache({ invalidatedBy: IV, name: ten() });
  const t2 = defineCache({ invalidatedBy: IV, name: ten(), scope: 'tenant' });
  const truoc = env.CACHE;
  env.CACHE = 'off';
  try {
    let n = 0;
    for (let i = 0; i < 3; i++) assert.equal(await c.get('k', {}, async () => `v${++n}`), `v${i + 1}`);
    c.set('k', 'ghi');
    assert.equal(c.get('k'), undefined);
    assert.equal(c.stats().size, 0);
    assert.equal(c.stats().bypass, 3);
    await assert.rejects(ctx('site-a')(() => t2.get('k', {}, async () => 1)), CacheScopeError, 'tắt đệm vẫn bắt lỗi thiếu đơn vị');
  } finally {
    env.CACHE = truoc;
  }
  if (truoc === 'off') return; // cả bộ đang tắt đệm: không kiểm phần bật lại
  assert.equal(await c.get('k', {}, async () => 'bật lại'), 'bật lại');
  assert.equal(c.get('k'), 'bật lại');
});

// [2026-12-02 03:22 PM Johnny Chu - Chu Hoàng Anh] Q-I-6 — số đếm theo từng đơn vị: stats(tenantId) / listCaches({ tenantId }) chỉ có số của đơn vị đó;
//   lần bỏ do LRU / xoá tính cho đơn vị sở hữu mục; vùng dùng chung xem theo đơn vị ⇒ cỡ null; không truyền ⇒ cả tiến trình như cũ.
test('Q-I-6: số đếm theo đơn vị — đọc / nạp / LRU / xoá tính đúng đơn vị; vùng dùng chung không lộ cỡ; cả tiến trình = tổng', BAT, async () => {
  const c = defineCache({ invalidatedBy: IV, name: ten(), scope: 'tenant', max: 3 });
  await ctx('s', '1')(() => c.get('a', {}, async () => 1));
  await ctx('s', '1')(() => c.get('a', {}, async () => 1)); // trúng
  await ctx('s', '2')(() => c.get('a', {}, async () => 2));
  await ctx('s', '2')(() => c.get('b', {}, async () => 2));
  await ctx('s', '2')(() => c.get('c', {}, async () => 2)); // 4 mục > max 3 ⇒ bỏ mục cũ nhất (của đơn vị 1)
  const s1 = c.stats('1'), s2 = c.stats('2'), all = c.stats();
  assert.deepEqual([s1.hits, s1.misses, s1.size, s1.evictions.lru, s1.tenantView], [1, 1, 0, 1, true], 'LRU tính cho đơn vị sở hữu mục bị bỏ');
  assert.deepEqual([s2.hits, s2.misses, s2.size, s2.evictions.lru], [0, 3, 3, 0]);
  assert.deepEqual([all.hits, all.misses, all.size, all.evictions.lru, all.tenantView], [1, 4, 3, 1, undefined], 'cả tiến trình = tổng các đơn vị');
  ctx('s', '2')(() => c.forget('b'));
  assert.deepEqual([c.stats('2').evictions.forget, c.stats('1').evictions.forget], [1, 0]);
  assert.deepEqual(c.stats('9').misses, 0, 'đơn vị chưa đọc ⇒ số 0, không lỗi');
  const g = defineCache({ invalidatedBy: IV, name: ten(), scope: 'site' });
  await ctx('s', '1')(() => g.get('x', {}, async () => 1));
  assert.equal(g.stats('1').size, null, 'vùng dùng chung: cỡ gồm mục của mọi đơn vị ⇒ không hiện theo đơn vị');
  assert.equal(g.stats('1').misses, 1, 'nhưng lần đọc vẫn tính cho đơn vị của lời gọi');
  assert.equal(g.stats('2').misses, 0);
  assert.ok(listCaches({ tenantId: '1' }).every((x) => x.tenantView === true));
});
