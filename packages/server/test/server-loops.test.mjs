// [2026-12-06 03:30 AM Johnny Chu - Chu Hoàng Anh] UAR-01c — lease vòng nền + `loops` của createServer trên Postgres thật:
//   withLease: một lượt tại một thời điểm (lượt thứ hai bỏ qua, không chờ), tên khác chạy song song, lỗi vẫn nhả, tiến trình chết (phiên đóng) tự nhả;
//   validateLoops (tên, chu kỳ, cần events) trước khi nạp lõi; vòng của app chạy trong runtime sự kiện; vòng bị bản khác giữ lease thì KHÔNG chạy, nhả ra thì chạy; close() dừng vòng.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_server_loops');
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg'); // pg là phụ thuộc của lõi, không của server
const S = await import('../dist/index.js');
const { pool } = await import('@bizcity/platform/db/client');

const handles = [];
after(async () => { for (const h of handles) await h.close().catch(() => {}); });
const wait = async (cond, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await cond()) return true; await new Promise((r) => setTimeout(r, 50)); } return false; };
const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };

test('withLease: lượt thứ hai cùng tên bỏ qua ngay (không chờ); tên khác chạy song song; xong thì lượt sau chạy lại', { skip, timeout: 30_000 }, async () => {
  const g = gate(); let inside = 0;
  const first = S.withLease(pool, 'lease.a', async () => { inside += 1; await g.p; return 'a1'; });
  try {
    assert.ok(await wait(() => inside === 1), 'lượt đầu đã vào');
    const t0 = Date.now();
    assert.deepEqual(await S.withLease(pool, 'lease.a', async () => 'a2'), { ran: false }, 'cùng tên ⇒ bỏ qua');
    assert.ok(Date.now() - t0 < 1500, 'không chờ');
    assert.deepEqual(await S.withLease(pool, 'lease.b', async () => 'b1'), { ran: true, value: 'b1' }, 'tên khác ⇒ chạy song song');
  } finally { g.open(); } // khẳng định trượt cũng phải mở cổng: không để lượt đầu treo giữ kết nối và tiến trình
  assert.deepEqual(await first, { ran: true, value: 'a1' });
  assert.deepEqual(await S.withLease(pool, 'lease.a', async () => 'a3'), { ran: true, value: 'a3' }, 'nhả rồi ⇒ chạy lại');
});

test('withLease: fn ném lỗi ⇒ lỗi ném tiếp NHƯNG lease vẫn được nhả, kết nối trả về pool', { skip, timeout: 30_000 }, async () => {
  await assert.rejects(S.withLease(pool, 'lease.err', async () => { throw new Error('thân vòng hỏng'); }), /thân vòng hỏng/);
  assert.deepEqual(await S.withLease(pool, 'lease.err', async () => 'ok'), { ran: true, value: 'ok' }, 'lease đã nhả sau lỗi');
  assert.equal(pool.waitingCount, 0, 'không ai chờ kết nối: kết nối đã trả về pool');
});

test('lease do PHIÊN KHÁC giữ (một bản API khác) ⇒ bỏ lượt; phiên đó đóng (tiến trình chết) ⇒ khoá tự nhả', { skip, timeout: 30_000 }, async () => {
  const other = new pg.Client({ connectionString: url }); await other.connect();
  try {
    assert.equal((await other.query('SELECT pg_try_advisory_lock($1::int, hashtext($2)) AS ok', [S.LEASE_CLASS, 'lease.x'])).rows[0].ok, true);
    assert.deepEqual(await S.withLease(pool, 'lease.x', async () => 1), { ran: false });
  } finally { await other.end(); } // đóng phiên = "tiến trình chết": không ai gọi unlock
  assert.ok(await wait(async () => (await S.withLease(pool, 'lease.x', async () => 1)).ran === true), 'phiên đóng ⇒ khoá tự nhả, không có lease mồ côi');
});

test('loops không hợp lệ ⇒ UAR_LOOP_INVALID trước khi nạp lõi, nêu từng lỗi', { skip, timeout: 30_000 }, async () => {
  const ok = { name: 'app.tick', everyMs: 500, async run() {} };
  const cases = [
    [{ loops: [ok] }, /loops need `events: true`/],
    [{ events: true, loops: [{ ...ok, name: 'KhongHopLe' }] }, /must look like <module>\.<name>/],
    [{ events: true, loops: [{ ...ok, name: 'app' }] }, /must look like <module>\.<name>/],
    [{ events: true, loops: [ok, ok] }, /used twice/],
    [{ events: true, loops: [{ ...ok, everyMs: 10 }] }, /everyMs must be an integer >= 100/],
    [{ events: true, loops: [{ ...ok, everyMs: 1.5 }] }, /everyMs must be an integer >= 100/],
    [{ events: true, loops: [{ ...ok, run: 'x' }] }, /run must be a function/],
  ];
  for (const [o, re] of cases) await assert.rejects(S.createServer({ profile: 'dev', ...o }), (e) => e.code === 'UAR_LOOP_INVALID' && e.details.some((d) => re.test(d)), String(re));
});

test('vòng của app chạy trong runtime sự kiện; vòng bị bản khác giữ lease KHÔNG chạy, nhả ra thì chạy; close() dừng vòng', { skip, timeout: 60_000 }, async () => {
  let a = 0, b = 0;
  const loops = [
    { name: 'app.free', everyMs: 150, run: S.leased('app.free', async () => { a += 1; }) },
    { name: 'app.held', everyMs: 150, run: S.leased('app.held', async () => { b += 1; }) },
  ];
  const other = new pg.Client({ connectionString: url }); await other.connect();
  await other.query('SELECT pg_advisory_lock($1::int, hashtext($2))', [S.LEASE_CLASS, 'app.held']); // "bản API khác" giữ lease app.held
  const s = await S.createServer({ profile: 'dev', events: true, loops });
  handles.push(s);
  await s.start({ port: 0, host: '127.0.0.1' });
  try {
    assert.ok(await wait(() => a >= 3), 'vòng tự do chạy lặp lại');
    assert.equal(b, 0, 'vòng bị giữ lease không chạy dù chu kỳ đã qua nhiều lần');
    await other.query('SELECT pg_advisory_unlock($1::int, hashtext($2))', [S.LEASE_CLASS, 'app.held']);
    assert.ok(await wait(() => b >= 1), 'bản kia nhả ⇒ vòng này chạy');
  } finally { await other.end(); }
  await s.close();
  const [a1, b1] = [a, b];
  await new Promise((r) => setTimeout(r, 700));
  assert.deepEqual([a, b], [a1, b1], 'close() dừng mọi vòng');
});
