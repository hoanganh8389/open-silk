// [2026-12-02 11:41 PM Johnny Chu - Chu Hoàng Anh] KHUNG-JOB-2 — hẹn giờ một việc (runAt / delayMs) + huỷ việc chưa chạy, trên Postgres thật:
//   việc hẹn chưa tới giờ ⇒ dispatcher bỏ qua; tới giờ (theo đồng hồ CSDL) ⇒ chạy đúng một lần; runAt quá khứ ⇒ chạy ngay; huỷ trước giờ ⇒ skipped, không chạy;
//   đã chạy rồi thì huỷ không được; hẹn sai khuôn / quá 366 ngày / cả hai cách ⇒ lỗi lúc xếp; việc hẹn không chặn việc khác cùng loại.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlMoi, themDonVi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_jobs_run_at');
const J = await import('../dist/core/jobs.js');
const EV = await import('../dist/core/events.js');
const { db } = await import('../dist/db/client.js');

const lam = [];
const nhac = J.defineJob({ id: 'thu.nhac-khach', module: 'thu', handle: async (ctx, d) => { lam.push([ctx.tenantId, d.ma]); } });
J.registerJobs([nhac]);

let c, t1;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'hen-1'); c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { await c?.end(); await db.destroy(); });
const giao = async () => { for (let i = 0; i < 10; i++) { const r = await EV.dispatchOnce({ limit: 100 }); if (!r.done && !r.failed && !r.skipped) return; } };
const xep = (input) => db.transaction().execute((trx) => nhac.enqueue(trx, { tenantId: t1, ...input }));
const toiGio = (id) => c.query(`UPDATE event_deliveries SET next_at = now() WHERE event_id = $1`, [id]);
const ma = () => lam.map((x) => x[1]);

test('delayMs: chưa tới giờ ⇒ không chạy; việc thường cùng loại vẫn chạy (không bị chặn); tới giờ ⇒ chạy đúng một lần', { skip }, async () => {
  const hen = await xep({ data: { ma: 'hen-1-gio' }, delayMs: 3_600_000 });
  await xep({ data: { ma: 'ngay' } });
  await giao();
  assert.deepEqual(ma(), ['ngay'], 'việc hẹn chưa chạy, việc thường chạy');
  const next = (await c.query(`SELECT next_at > now() + interval '59 minutes' AS xa FROM event_deliveries WHERE event_id = $1`, [hen])).rows[0];
  assert.equal(next.xa, true, 'next_at theo đồng hồ CSDL ≈ +1 giờ');
  await toiGio(hen); await giao(); await giao();
  assert.deepEqual(ma(), ['ngay', 'hen-1-gio']);
});

test('runAt: mốc tương lai ⇒ chờ; mốc quá khứ ⇒ chạy ngay; chuỗi ISO hay Date đều nhận', { skip }, async () => {
  const xa = await xep({ data: { ma: 'mai' }, runAt: new Date(Date.now() + 86_400_000).toISOString() });
  await xep({ data: { ma: 'qua-khu' }, runAt: new Date(Date.now() - 60_000) });
  await giao();
  assert.ok(ma().includes('qua-khu') && !ma().includes('mai'));
  await toiGio(xa); await giao();
  assert.ok(ma().includes('mai'));
});

test('cancel: huỷ trước giờ ⇒ skipped + lý do, không bao giờ chạy; đã chạy rồi ⇒ không huỷ được; mã lạ ⇒ false', { skip }, async () => {
  const id = await xep({ data: { ma: 'huy-don' }, delayMs: 1_800_000 });
  assert.equal(await db.transaction().execute((trx) => nhac.cancel(trx, t1, id, 'khách đã thanh toán')), true);
  const d = (await c.query(`SELECT status, last_error FROM event_deliveries WHERE event_id = $1`, [id])).rows[0];
  assert.deepEqual(d, { status: 'skipped', last_error: 'huỷ: khách đã thanh toán' });
  await toiGio(id); await giao();
  assert.ok(!ma().includes('huy-don'), 'đã huỷ thì không chạy dù tới giờ');
  const chay = await xep({ data: { ma: 'da-chay' } }); await giao();
  assert.equal(await db.transaction().execute((trx) => nhac.cancel(trx, t1, chay)), false, 'đã chạy ⇒ không huỷ');
  assert.equal(await db.transaction().execute((trx) => nhac.cancel(trx, t1, '00000000-0000-7000-8000-000000000000')), false);
});

test('kiểm lúc xếp: cả runAt lẫn delayMs, runAt sai, quá 366 ngày, delayMs âm / không nguyên ⇒ lỗi; giao dịch huỷ ⇒ không có việc hẹn', { skip }, async () => {
  await assert.rejects(xep({ data: { ma: 'x' }, runAt: new Date(), delayMs: 1 }), /không cả hai/);
  await assert.rejects(xep({ data: { ma: 'x' }, runAt: 'không-phải-ngày' }), /không phải thời điểm/);
  await assert.rejects(xep({ data: { ma: 'x' }, runAt: new Date(Date.now() + 400 * 86_400_000) }), /366 ngày/);
  await assert.rejects(xep({ data: { ma: 'x' }, delayMs: -5 }), /0 – 366 ngày/);
  await assert.rejects(xep({ data: { ma: 'x' }, delayMs: 1.5 }), /0 – 366 ngày/);
  const truoc = (await c.query(`SELECT count(*)::int n FROM event_deliveries WHERE consumer = 'thu.nhac-khach'`)).rows[0].n;
  await assert.rejects(db.transaction().execute(async (trx) => { await nhac.enqueue(trx, { tenantId: t1, data: { ma: 'rollback' }, delayMs: 1000 }); throw new Error('huỷ giao dịch'); }));
  assert.equal((await c.query(`SELECT count(*)::int n FROM event_deliveries WHERE consumer = 'thu.nhac-khach'`)).rows[0].n, truoc);
});
