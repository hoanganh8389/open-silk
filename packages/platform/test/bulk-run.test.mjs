// [2026-12-04 07:25 PM Johnny Chu - Chu Hoàng Anh] S005-F8-2 — core.bulk.run chạy thật trên Postgres: chỉ action đã khai ở `bulk` của màn, mỗi dòng đủ quyền + kiểm
// trong giao dịch riêng (dòng lỗi không huỷ dòng đã xong), kết quả theo dòng kèm mã + remedy; gửi lặp cùng khoá ⇒ phản hồi lần đầu; khoá dòng ổn định.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_bulk_run');
if (url) {
  const c0 = new pg.Client({ connectionString: url }); await c0.connect();
  try {
    await c0.query(readFileSync(new URL('./golden/0001_golden.sql', import.meta.url), 'utf8'));
    await c0.query('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO oc_app');
  } finally { await c0.end(); }
}
const { sql } = await import('kysely');
const { defineAction, runAction } = await import('../dist/core/actions.js');
const { Errors } = await import('../dist/core/errors.js');
const { defineScreen } = await import('../dist/entity/screen.js');
const { bulkRunAction, bulkRowKey, BULK_ACTIONS, BULK_MAX_IDS, BULK_CONCURRENCY } = await import('../dist/entity/bulk.js');
const { NhomKhach } = await import('./golden/nhom-khach.mjs');
const { db } = await import('../dist/db/client.js');

const A = NhomKhach.actions;
const W = { permission: 'documents:write', effect: 'write', sideEffects: ['documents'], output: z.object({ id: z.string(), discount: z.number() }), expose: {} };
const upd = async (ctx, id, set) => {
  const r = await sql`UPDATE golden_nhom_khach SET discount = ${set} WHERE tenant_id = ${ctx.tenant.id} AND id = ${id} RETURNING id, discount`.execute(ctx.data.tx);
  if (!r.rows[0]) throw Errors.notFound(`nhóm khách ${id}`);
  return { id: String(r.rows[0].id), discount: Number(r.rows[0].discount) };
};
/** Tăng chiết khấu 1 — KHÔNG tự idempotent ⇒ chứng minh khoá dòng chống nhân đôi. */
const tang = defineAction({ ...W, id: 'golden.nhom-khach.tang-ck', title: 'Tăng chiết khấu', idempotency: 'required', input: z.object({ id: z.string() }),
  async handler(ctx, { id }) { return upd(ctx, id, sql`discount + 1`); } });
/** Đặt chiết khấu theo input chung; mã "LOI" ghi xong rồi ném ⇒ chỉ dòng đó huỷ. */
const datCk = defineAction({ ...W, id: 'golden.nhom-khach.dat-ck', title: 'Đặt chiết khấu', idempotency: 'natural', input: z.object({ id: z.string(), discount: z.number().min(0).max(100) }),
  async handler(ctx, { id, discount }) {
    const out = await upd(ctx, id, discount);
    const code = (await sql`SELECT code FROM golden_nhom_khach WHERE id = ${id}`.execute(ctx.data.tx)).rows[0].code;
    if (code === 'LOI') throw Errors.conflict('Nhóm LOI không đổi được chiết khấu', { remedy: { steps: [{ text: 'Mở khoá nhóm trước.' }], owner: 'creator', verify: {} } });
    return out;
  } });
/** Theo chi nhánh: mã bắt đầu bằng "CN1" thuộc chi nhánh CN1, còn lại CN2 (runAction so với phạm vi người gọi). */
const theoCn = defineAction({ ...W, id: 'golden.nhom-khach.cn-ck', title: 'Chiết khấu theo chi nhánh', idempotency: 'natural', input: z.object({ id: z.string() }),
  async branchOf(ctx, { id }) { const r = (await sql`SELECT code FROM golden_nhom_khach WHERE id = ${id}`.execute(ctx.data.tx)).rows[0]; return r ? (r.code.startsWith('CN1') ? 'CN1' : 'CN2') : null; },
  async handler(ctx, { id }) { return upd(ctx, id, 7); } });
/** Chờ cổng ⇒ giữ lượt chạy để thử giới hạn đồng thời. */
let mo = () => {};
let cong = Promise.resolve();
const cho = defineAction({ ...W, id: 'golden.nhom-khach.cho', title: 'Chờ', idempotency: 'natural', input: z.object({ id: z.string() }),
  async handler(ctx, { id }) { await cong; return upd(ctx, id, sql`discount`); } });
const duyet = defineAction({ ...W, id: 'golden.nhom-khach.duyet', title: 'Duyệt', permission: 'payments:approve', idempotency: 'natural', input: z.object({ id: z.string() }),
  async handler(ctx, { id }) { return upd(ctx, id, sql`discount`); } });

defineScreen({ entity: 'golden.nhom-khach', views: ['list', 'form', 'detail'], actions: ['create', 'update'], bulk: ['archive', 'get', tang, datCk, theoCn, cho, duyet] });
defineScreen({ key: 'golden.nk-khong-bulk', entity: 'golden.nhom-khach', views: ['list'] });

let t1, t2, c;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'bulk-1'); t2 = await themDonVi(url, 'bulk-2'); c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { await c?.end(); await db.destroy(); });
const ghi = (t = t1, ...more) => nguoi(t, 1, 'documents:read', 'documents:write', ...more);
let k = 0;
const bulk = (input, auth = ghi(), key = `bulk-khoa-${String(++k).padStart(4, '0')}`) => runAction(bulkRunAction, input, { auth, requestId: `r-bulk-${k}`, idempotencyKey: key });
const tao = async (code, t = t1) => (await runAction(A.create, { code, name: `Nhóm ${code}`, discount: 10 }, { auth: ghi(t), requestId: `r-tao-${code}`, idempotencyKey: `tao-khoa-${code}-${t}` })).data.id;
const dong = async (id) => (await c.query('SELECT discount, archived_at FROM golden_nhom_khach WHERE id = $1', [id])).rows[0];

test('lưu trữ 5 ID: 1 không có, 1 của đơn vị khác ⇒ 3 xong, 2 lỗi theo dòng; dòng xong lưu trữ thật, dòng lỗi nguyên', { skip }, async () => {
  const [a, b, d] = [await tao('AA'), await tao('BB'), await tao('DD')];
  const khac = await tao('KHAC', t2);
  const r = (await bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.archive', ids: [a, '999999', b, khac, d] })).data;
  assert.deepEqual([r.action, r.total, r.done, r.failed], ['golden.nhom-khach.archive', 5, 3, 2]);
  assert.deepEqual(r.results.map((x) => [x.id, x.ok, x.code ?? null]), [[a, true, null], ['999999', false, 'NOT_FOUND'], [b, true, null], [khac, false, 'NOT_FOUND'], [d, true, null]]);
  assert.ok(r.results.find((x) => x.id === a).data.archived, 'dòng xong mang kết quả của action');
  for (const id of [a, b, d]) assert.ok((await dong(id)).archived_at, `${id} đã lưu trữ`);
  assert.equal((await dong(khac)).archived_at, null, 'bản ghi đơn vị khác không bị đụng');
  const ev = (await c.query("SELECT count(*)::int n FROM audit_logs WHERE action = 'golden.nhom-khach.archive' AND result_ok AND tenant_id = $1", [t1])).rows[0].n;
  assert.equal(ev, 3, 'mỗi dòng xong một bằng chứng riêng của action đích');
  const tong = (await c.query("SELECT after_data FROM audit_logs WHERE action = 'core.bulk.run' AND tenant_id = $1 ORDER BY id DESC LIMIT 1", [t1])).rows[0].after_data;
  assert.deepEqual([tong.notes.action, tong.notes.total, tong.notes.done, tong.notes.failed], ['golden.nhom-khach.archive', 5, 3, 2]);
});

test('dòng lỗi giữa chừng chỉ huỷ phần của nó; dòng sau vẫn chạy; input chung tới từng dòng; lỗi mang remedy', { skip }, async () => {
  const [a, loi, b] = [await tao('DA'), await tao('LOI'), await tao('DB')];
  const r = (await bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.dat-ck', ids: [a, loi, b], input: { discount: 42 } })).data;
  assert.deepEqual([r.done, r.failed], [2, 1]);
  const f = r.results[1];
  assert.deepEqual([f.id, f.ok, f.code], [loi, false, 'CONFLICT']);
  assert.match(f.message, /LOI không đổi/);
  assert.equal(f.remedy.steps[0].text, 'Mở khoá nhóm trước.');
  assert.deepEqual([Number((await dong(a)).discount), Number((await dong(loi)).discount), Number((await dong(b)).discount)], [42, 10, 42], 'LOI đã UPDATE rồi ném ⇒ chỉ giao dịch của nó huỷ');
  const v = (await bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.dat-ck', ids: [a], input: { discount: 500 } })).data.results[0];
  assert.deepEqual([v.ok, v.code], [false, 'VALIDATION_ERROR'], 'input sai của dòng ⇒ lỗi kiểm của dòng');
  assert.match(v.message, /discount/);
});

test('cổng: màn lạ / không khai bulk / action chưa khai / action đọc / input.id / ID trùng / quá 500 / thiếu quyền', { skip }, async () => {
  const a = await tao('CG');
  assert.equal(await ma(bulk({ screen: 'golden.khong-co', action: 'golden.nhom-khach.archive', ids: [a] })), 'NOT_FOUND');
  assert.equal(await ma(bulk({ screen: 'golden.nk-khong-bulk', action: 'golden.nhom-khach.archive', ids: [a] })), 'VALIDATION_ERROR');
  const chuaKhai = await bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.update', ids: [a] }).catch((e) => e);
  assert.equal(chuaKhai.code, 'VALIDATION_ERROR', 'update có trên màn nhưng KHÔNG khai ở bulk ⇒ từ chối');
  assert.match(chuaKhai.message, /không khai thao tác hàng loạt/);
  assert.ok(chuaKhai.details.declared.includes('golden.nhom-khach.archive'));
  assert.ok(chuaKhai.details.remedy.steps[0].text);
  const doc = await bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.get', ids: [a] }).catch((e) => e);
  assert.deepEqual([doc.code, /action đọc/.test(doc.message)], ['VALIDATION_ERROR', true]);
  assert.equal(await ma(bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.archive', ids: [a], input: { id: '1' } })), 'VALIDATION_ERROR');
  const trung = await bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.archive', ids: [a, a] }).catch((e) => e);
  assert.deepEqual([trung.code, trung.details.duplicates], ['VALIDATION_ERROR', [a]]);
  assert.equal(await ma(bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.archive', ids: Array.from({ length: BULK_MAX_IDS + 1 }, (_, i) => String(i + 1)) })), 'ZOD');
  assert.equal(await ma(bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.archive', ids: [] })), 'ZOD');
  assert.equal(await ma(bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.archive', ids: [' '] })), 'ZOD');
  // chỉ xem: đọc được màn nhưng không thấy nút lưu trữ ⇒ FORBIDDEN, không dòng nào chạy
  assert.equal(await ma(bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.archive', ids: [a] }, nguoi(t1, 2, 'documents:read'))), 'FORBIDDEN');
  assert.equal(await ma(bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.duyet', ids: [a] })), 'FORBIDDEN', 'thiếu payments:approve ⇒ nút duyệt không có trong metadata');
  assert.equal((await dong(a)).archived_at, null);
  assert.equal(await ma(runAction(bulkRunAction, { screen: 'golden.nhom-khach', action: 'golden.nhom-khach.archive', ids: [a] }, { auth: ghi(), requestId: 'r-nokey' })), 'VALIDATION_ERROR', 'thiếu Idempotency-Key');
  assert.equal(await ma(runAction(bulkRunAction, { screen: 'golden.nhom-khach', action: 'golden.nhom-khach.archive', ids: [a] }, { auth: ghi(), requestId: 'r-ai', idempotencyKey: 'bulk-ai-0001', via: 'mcp:test' })), 'FORBIDDEN', 'không mở cho trợ lý AI');
});

test('quyền theo dòng: phạm vi chi nhánh của người gọi so từng bản ghi', { skip }, async () => {
  const [x, y] = [await tao('CN1A'), await tao('CN2A')];
  const r = (await bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.cn-ck', ids: [x, y] }, { ...ghi(), branchScope: ['CN1'] })).data;
  assert.deepEqual(r.results.map((z) => [z.ok, z.code ?? null]), [[true, null], [false, 'FORBIDDEN']]);
  assert.deepEqual([Number((await dong(x)).discount), Number((await dong(y)).discount)], [7, 10]);
});

test('gửi lặp cùng khoá ⇒ phản hồi lần đầu, không làm lại; khoá dòng ổn định ⇒ chạy lại một dòng không nhân đôi', { skip }, async () => {
  const [a, b] = [await tao('TA'), await tao('TB')];
  const key = 'bulk-lap-0001';
  const r1 = await bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.tang-ck', ids: [a, b] }, ghi(), key);
  assert.deepEqual([r1.data.done, Number((await dong(a)).discount)], [2, 11]);
  const r2 = await bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.tang-ck', ids: [a, b] }, ghi(), key);
  assert.equal(r2.meta.idempotency, 'replayed');
  assert.deepEqual(r2.data, r1.data);
  assert.deepEqual(r2.meta.receipt, r1.meta.receipt, 'biên nhận lần đầu');
  assert.equal(await ma(bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.tang-ck', ids: [a] }, ghi(), key)), 'IDEMPOTENCY_CONFLICT', 'cùng khoá, khác nội dung');
  const lai = await runAction(tang, { id: a }, { auth: ghi(), requestId: 'r-dong-lai', idempotencyKey: bulkRowKey(key, a) });
  assert.equal(lai.meta.idempotency, 'replayed');
  assert.deepEqual([Number((await dong(a)).discount), Number((await dong(b)).discount)], [11, 11], 'mỗi dòng tăng đúng một lần');
  const moi = await bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.tang-ck', ids: [a] });
  assert.equal(moi.data.done, 1);
  assert.equal(Number((await dong(a)).discount), 12, 'khoá mới = ý định mới ⇒ chạy');
  assert.equal(bulkRowKey('k'.repeat(128), a).length <= 128, true, 'khoá dài ⇒ băm, vẫn trong 8–128');
  assert.equal(bulkRowKey('k'.repeat(128), a), bulkRowKey('k'.repeat(128), a));
  assert.notEqual(bulkRowKey('k'.repeat(128), a), bulkRowKey('k'.repeat(128), b));
});

test('giới hạn lượt chạy đồng thời: lượt vượt bị từ chối ngay RATE_LIMITED (không chờ giữ kết nối), sau đó gửi lại được', { skip }, async () => {
  const a = await tao('CH');
  cong = new Promise((ok) => { mo = ok; });
  const dang = Array.from({ length: BULK_CONCURRENCY }, () => bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.cho', ids: [a] }));
  await new Promise((ok) => setTimeout(ok, 300));
  const key = 'bulk-vuot-0001';
  const vuot = ma(bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.cho', ids: [a] }, ghi(), key));
  const kq = await Promise.race([vuot, new Promise((ok) => setTimeout(() => ok('TREO (lượt vượt không bị từ chối, đang chờ)'), 3000))]);
  mo();
  await vuot;
  assert.equal(kq, 'RATE_LIMITED');
  for (const p of dang) assert.equal((await p).data.done, 1);
  assert.equal((await bulk({ screen: 'golden.nhom-khach', action: 'golden.nhom-khach.cho', ids: [a] }, ghi(), key)).data.done, 1, 'lượt bị từ chối không lưu khoá ⇒ gửi lại chạy');
});

test('gắn HTTP được (L-138: input .omit không vỡ) + xuất BULK_ACTIONS', () => {
  assert.doesNotThrow(() => bulkRunAction.input.omit({ screen: true }));
  assert.deepEqual(BULK_ACTIONS.map((d) => d.id), ['core.bulk.run']);
  assert.deepEqual([bulkRunAction.expose.http, bulkRunAction.expose.mcp, bulkRunAction.expose.ai, bulkRunAction.idempotency], [{ method: 'POST', path: '/api/v1/bulk' }, false, 'deny', 'required']);
});
