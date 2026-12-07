// [2026-12-02 10:30 PM Johnny Chu - Chu Hoàng Anh] KHUNG-JOB-1 — việc nền + việc định kỳ trên Postgres thật: mốc giờ Việt Nam cố định (UTC+7),
//   đồng hồ thật của lõi (tickClock) ⇒ dispatcher thật (dispatchOnce). Không setInterval, không bảng mới.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_jobs');
const J = await import('../dist/core/jobs.js');
const A = await import('../dist/core/jobs-actions.js');
const EV = await import('../dist/core/events.js');
const { forgetTenantModules } = await import('../dist/core/module-registry.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

const chay = []; // [id, tenant, kind, date, hour]
const ghi = (id) => async (ctx, run) => { chay.push([id, ctx.tenantId, run.kind, run.date, run.hour]); };
let hong = 1;
const S = {
  gio: J.defineSchedule({ id: 'thu.gio', module: 'thu', every: 'hourly', handle: ghi('thu.gio') }),
  ngay: J.defineSchedule({ id: 'thu.ngay', module: 'thu', every: 'daily', label: 'Mỗi ngày', handle: ghi('thu.ngay') }),
  chin: J.defineSchedule({ id: 'thu.chin-gio', module: 'thu', every: { dailyAt: 9 }, handle: ghi('thu.chin-gio') }),
  thu2: J.defineSchedule({ id: 'thu.thu-hai', module: 'thu', every: { weekly: 1, at: 8 }, handle: ghi('thu.thu-hai') }),
  ram: J.defineSchedule({ id: 'thu.ngay-15', module: 'thu', every: { monthly: 15 }, handle: ghi('thu.ngay-15') }),
  tat: J.defineSchedule({ id: 'thu-tat.ngay', module: 'thu-tat', every: 'daily', handle: ghi('thu-tat.ngay') }),
  loi: J.defineSchedule({ id: 'thu.loi-mot-lan', module: 'thu', every: 'daily', retry: { baseDelayMs: 60_000 }, handle: async (ctx, run) => { if (hong-- > 0) throw new Error('lỗi lần đầu'); chay.push(['thu.loi-mot-lan', ctx.tenantId, run.kind]); } }),
};
const daLam = [];
const viec = J.defineJob({ id: 'thu.gui-mail', module: 'thu', input: z.object({ to: z.string().email(), n: z.number().int() }), handle: async (ctx, d) => { daLam.push([ctx.tenantId, d.to, d.n]); } });
J.registerJobs([...Object.values(S), viec]);

let c, t1, t2;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'job-1'); t2 = await themDonVi(url, 'job-2'); c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { await c?.end(); await db.destroy(); });
const giao = async () => { for (let i = 0; i < 20; i++) { const r = await EV.dispatchOnce({ limit: 200 }); if (!r.done && !r.failed && !r.skipped && !r.duplicate) return; } };
const dongHo = async (isoUtc) => { await EV.tickClock(new Date(isoUtc), { tenantIds: [t1, t2] }); await giao(); };
const cua = (id, t) => chay.filter((x) => x[0] === id && x[1] === t);

test('scheduleDue (hàm thuần): giờ / ngày / đúng giờ / thứ / ngày trong tháng theo ngày Việt Nam', () => {
  const H = (date, hour) => ({ type: 'bizcity.clock.hourly', date, hour }); const D = (date) => ({ type: 'bizcity.clock.daily', date, hour: 1 });
  assert.equal(J.scheduleDue('hourly', H('2026-12-07', 3)), true);
  assert.equal(J.scheduleDue('hourly', D('2026-12-07')), false);
  assert.equal(J.scheduleDue('daily', D('2026-12-07')), true);
  assert.deepEqual([J.scheduleDue({ dailyAt: 9 }, H('2026-12-07', 9)), J.scheduleDue({ dailyAt: 9 }, H('2026-12-07', 8)), J.scheduleDue({ dailyAt: 9 }, D('2026-12-07'))], [true, false, false]);
  assert.deepEqual([J.scheduleDue({ weekly: 1, at: 8 }, H('2026-12-07', 8)), J.scheduleDue({ weekly: 1, at: 8 }, H('2026-12-08', 8))], [true, false], '2026-12-07 là thứ Hai');
  assert.deepEqual([J.scheduleDue({ weekly: 7 }, D('2026-12-06')), J.scheduleDue({ monthly: 15 }, D('2026-12-15')), J.scheduleDue({ monthly: 15 }, D('2026-12-14'))], [true, true, false]);
});

test('khai báo: mã <module>.<tên> theo module, nhịp trong khung, giờ 0–23, ngày tháng 1–28, thứ 1–7', () => {
  const h = async () => {};
  assert.throws(() => J.defineSchedule({ id: 'khac.x', module: 'thu', every: 'daily', handle: h }), /phải bắt đầu "thu\."/);
  assert.throws(() => J.defineSchedule({ id: 'thu.x', module: 'thu', every: { dailyAt: 24 }, handle: h }), /0–23/);
  assert.throws(() => J.defineSchedule({ id: 'thu.x', module: 'thu', every: { monthly: 31 }, handle: h }), /1–28/);
  assert.throws(() => J.defineSchedule({ id: 'thu.x', module: 'thu', every: { weekly: 0 }, handle: h }), /1–7/);
  assert.throws(() => J.defineSchedule({ id: 'thu.x', module: 'thu', every: 'monthly', handle: h }), /every/);
  assert.throws(() => J.defineJob({ id: 'Thu.x', module: 'Thu', handle: h }), /<module>\.<tên>/);
  assert.deepEqual(J.listJobDefs().map((x) => [x.id, x.kind]).slice(0, 3), [['thu-tat.ngay', 'schedule'], ['thu.chin-gio', 'schedule'], ['thu.gio', 'schedule']]);
});

test('đồng hồ thật: thứ Hai 08:00 / 09:00 và thứ Ba 15/12 10:00 giờ VN — mỗi lịch chạy đúng lúc, cho từng đơn vị; đồng hồ lặp (nhiều tiến trình) không chạy trùng', { skip }, async () => {
  await dongHo('2026-12-07T01:00:00Z'); // 08:00 thứ Hai
  await dongHo('2026-12-07T01:00:30Z'); // tiến trình khác cùng giờ ⇒ chống trùng
  await dongHo('2026-12-07T02:00:00Z'); // 09:00
  await dongHo('2026-12-15T03:00:00Z'); // 10:00 thứ Ba 15/12
  for (const t of [t1, t2]) {
    assert.deepEqual(cua('thu.gio', t).map((x) => `${x[3]} ${x[4]}`), ['2026-12-07 8', '2026-12-07 9', '2026-12-15 10']);
    assert.deepEqual(cua('thu.ngay', t).map((x) => x[3]), ['2026-12-07', '2026-12-15'], 'một lần mỗi ngày');
    assert.deepEqual(cua('thu.chin-gio', t).map((x) => `${x[3]} ${x[4]}`), ['2026-12-07 9']);
    assert.deepEqual(cua('thu.thu-hai', t).map((x) => `${x[3]} ${x[4]}`), ['2026-12-07 8']);
    assert.deepEqual(cua('thu.ngay-15', t).map((x) => x[3]), ['2026-12-15']);
  }
  assert.ok(chay.every((x) => x[2] === 'clock' || x[0] === 'thu.loi-mot-lan'));
});

test('lỗi ⇒ thử lại theo outbox (không mất lượt); module tắt ở đơn vị ⇒ không chạy ở đơn vị đó', { skip }, async () => {
  const lan = (t) => chay.filter((x) => x[0] === 'thu.loi-mot-lan' && x[1] === t).length;
  const truoc = lan(t1) + lan(t2);
  assert.ok(truoc >= 1, 'đơn vị còn lại chạy được ngay');
  const cho = (await c.query(`SELECT count(*)::int n FROM event_deliveries WHERE consumer = 'thu.loi-mot-lan' AND status = 'pending' AND attempts > 0`)).rows[0].n;
  assert.equal(cho, 1, 'lượt lỗi chờ thử lại');
  await c.query(`UPDATE event_deliveries SET next_at = now() WHERE consumer = 'thu.loi-mot-lan' AND status = 'pending'`); await giao();
  // cùng subject 'clock' ⇒ giữ thứ tự: lượt ngày 07 lỗi ở một đơn vị thì lượt ngày 15 của đơn vị đó CHỜ (không chạy vượt), thử lại xong ⇒ chạy cả hai
  assert.equal(truoc, 2, 'đơn vị lỗi chưa chạy ngày 15 khi ngày 07 còn chờ thử lại');
  assert.equal(lan(t1) + lan(t2), truoc + 2, 'thử lại xong ⇒ lượt chờ phía sau chạy tiếp');
  await c.query(`INSERT INTO tenant_modules (tenant_id, module_key, enabled, changed_by) VALUES ($1, 'thu-tat', false, 'user:1')`, [t2]); forgetTenantModules();
  await dongHo('2026-12-16T03:00:00Z');
  assert.deepEqual([cua('thu-tat.ngay', t1).at(-1)?.[3], cua('thu-tat.ngay', t2).at(-1)?.[3]], ['2026-12-16', '2026-12-15'], 'đơn vị tắt module không chạy ngày 16');
});

test('defineJob: xếp việc cùng giao dịch (huỷ ⇒ không có việc), khoá chống xếp trùng, dữ liệu sai khuôn bị chặn lúc xếp', { skip }, async () => {
  await assert.rejects(db.transaction().execute(async (trx) => { await viec.enqueue(trx, { tenantId: t1, data: { to: 'a@b.vn', n: 1 } }); throw new Error('huỷ'); }), /huỷ/);
  await giao();
  assert.equal(daLam.length, 0, 'giao dịch huỷ ⇒ không có việc');
  const id1 = await db.transaction().execute((trx) => viec.enqueue(trx, { tenantId: t1, data: { to: 'a@b.vn', n: 2 }, key: 'don-7' }));
  const id2 = await db.transaction().execute((trx) => viec.enqueue(trx, { tenantId: t1, data: { to: 'a@b.vn', n: 3 }, key: 'don-7' }));
  assert.ok(id1); assert.equal(id2, null, 'cùng khoá ⇒ không xếp lại');
  await assert.rejects(db.transaction().execute((trx) => viec.enqueue(trx, { tenantId: t1, data: { to: 'khong-phai-mail', n: 1 } })), /sai khuôn ở to/);
  await giao();
  assert.deepEqual(daLam, [[t1, 'a@b.vn', 2]]);
});

let k = 0;
const goi = (def, input, auth, via) => runAction(def, input, { auth, requestId: `r-job-${++k}`, idempotencyKey: `khoa-job-${String(k).padStart(4, '0')}`, ...(via ? { via } : {}) });
test('core.jobs.list: mọi việc / lịch + chờ / thử lại / dead / lần xong cuối theo đơn vị; core.jobs.run chạy ngay một lịch (bằng chứng, không cho trợ lý)', { skip }, async () => {
  const l = (await goi(A.jobsListAction, {}, nguoi(t1, 1, 'documents:read'))).data.items;
  const ngay = l.find((x) => x.id === 'thu.ngay');
  assert.deepEqual([ngay.kind, ngay.label, ngay.every, ngay.dead, typeof ngay.lastDoneAt], ['schedule', 'Mỗi ngày', 'daily', 0, 'string']);
  assert.deepEqual([l.find((x) => x.id === 'thu.gui-mail').kind, l.find((x) => x.id === 'thu.gui-mail').every], ['job', null]);
  const r = await goi(A.jobsRunAction, { id: 'thu.ngay' }, nguoi(t1, 9, 'documents:read', 'settings:write'));
  assert.ok(r.data.eventId && r.meta?.receipt?.evidenceId);
  await giao();
  assert.deepEqual(cua('thu.ngay', t1).at(-1).slice(2, 3), ['manual']);
  assert.equal(cua('thu.ngay', t2).filter((x) => x[2] === 'manual').length, 0, 'chỉ đơn vị yêu cầu');
  assert.equal(await ma(goi(A.jobsRunAction, { id: 'thu.gui-mail' }, nguoi(t1, 9, 'settings:write'))), 'VALIDATION_ERROR');
  assert.equal(await ma(goi(A.jobsRunAction, { id: 'thu.khong-co' }, nguoi(t1, 9, 'settings:write'))), 'NOT_FOUND');
  assert.equal(await ma(goi(A.jobsRunAction, { id: 'thu.ngay' }, nguoi(t1, 2, 'documents:read'))), 'FORBIDDEN');
  assert.equal(await ma(goi(A.jobsRunAction, { id: 'thu.ngay' }, nguoi(t1, 9, 'settings:write'), 'mcp:thu')), 'FORBIDDEN');
});
