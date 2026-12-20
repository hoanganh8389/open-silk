// [2026-12-20 09:18 PM Johnny Chu - Chu Hoàng Anh] L1-06 — L1-C05: người không có quyền xem giá gọi API, đọc dòng tổng hay tải tệp xuất đều không có giá;
//   cũng không suy ra được giá qua lọc, sắp xếp, tìm hay con trỏ trang. Postgres thật.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_l1_06');
const { defineListAction } = await import('../dist/core/list.js');
const { defineReport } = await import('../dist/core/report.js');
const { maskFields } = await import('../dist/core/field-mask.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

const GIA = 'kho:xem-gia';
const list = defineListAction({
  id: 'thu.gia.list', title: 'Phiếu', permission: 'documents:read', exportPermission: 'documents:read', from: 'business_documents', idSql: 'id',
  columns: [
    { field: 'doc_no', type: 'text', label: 'Số', sql: 'doc_no', ops: ['eq'], sort: true, search: true },
    { field: 'total', type: 'money', label: 'Giá trị', sql: 'total', ops: ['eq', 'gte'], sort: true, sum: true, permission: GIA },
    { field: 'partner_ref', type: 'text', label: 'Đối tác', sql: 'partner_ref', search: true, permission: GIA },
  ],
  defaultSort: [{ field: 'total', dir: 'desc' }], exportFormats: ['csv', 'json'],
});
const report = defineReport({
  key: 'thu.ton', label: 'Tồn', permission: 'documents:read', params: z.object({}),
  source: async () => [{ kho: 'K1', qty: 2, value: '777777' }, { kho: 'K2', qty: 3, value: '888888' }],
  dimensions: ['kho'], measures: { qty: 'sum', value: 'sum' }, measurePermissions: { value: GIA },
});

let t, c;
before(async () => {
  if (!url) return;
  t = await themDonVi(url, 'gia-1');
  c = new pg.Client({ connectionString: url }); await c.connect();
  for (const [no, total] of [['A1', 111111], ['A2', 333333], ['A3', 222222]]) {
    await c.query(`INSERT INTO business_documents (tenant_id, doc_ref, module, doc_type, doc_no, status_raw, status, total, partner_ref) VALUES ($1, $2, 'thu', 'thu.hoa_don', $3, 'moi', 'draft', $4, '0912345678')`, [t, `thu.hoa_don:${no}`, no, total]);
  }
});
after(async () => { await c?.end(); await db.destroy(); });
const run = async (def, input, ...perms) => (await runAction(def, input, { auth: nguoi(t, 1, 'documents:read', ...perms), requestId: 'r-gia' })).data;
const KHONG_GIA = /111111|333333|222222|777777|888888|666666|1666665/;

test('L1-C05 danh sách: không quyền ⇒ dòng, dòng tổng, con trỏ và tệp xuất đều không có giá', { skip }, async () => {
  const r = await run(list.list, { sums: 'true', limit: '2' });
  assert.equal(r.data.length, 2);
  assert.ok(r.data.every((x) => x.total === null));
  assert.equal(r.meta.sums?.total, undefined, 'dòng tổng không lộ');
  assert.doesNotMatch(Buffer.from(r.meta.nextCursor, 'base64url').toString(), KHONG_GIA);
  const p2 = await run(list.list, { limit: '2', cursor: r.meta.nextCursor });
  assert.equal(p2.data.length, 1);
  for (const format of ['csv', 'json']) assert.doesNotMatch((await run(list.export, { format })).content, KHONG_GIA);
  const ok = await run(list.list, { sums: 'true' }, GIA);
  assert.equal(ok.meta.sums.total, 666666);
  assert.deepEqual(ok.data.map((x) => x.doc_no), ['A2', 'A3', 'A1']);
});

test('L1-C05 không suy ra được giá: lọc / sắp xếp theo cột che ⇒ 403; ô tìm không dò cột che', { skip }, async () => {
  for (const input of [{ 'f.total.gte': '200000' }, { sort: '-total' }]) {
    await assert.rejects(() => run(list.list, input), (e) => e.code === 'FORBIDDEN');
    await assert.rejects(() => run(list.export, { format: 'csv', ...input }), (e) => e.code === 'FORBIDDEN');
    await run(list.list, input, GIA);
  }
  assert.equal((await run(list.list, { q: '0912345678' })).data.length, 0);
  assert.equal((await run(list.list, { q: '0912345678' }, GIA)).data.length, 3);
});

test('L1-C05 báo cáo: số đo che biến mất khỏi cột, dòng, tổng và tệp xuất', { skip }, async () => {
  const r = await run(report.run, {});
  assert.deepEqual(r.columns.map((x) => x.field), ['kho', 'qty']);
  assert.doesNotMatch(JSON.stringify([r.rows, r.totals]), KHONG_GIA);
  for (const format of ['csv', 'html']) assert.doesNotMatch((await run(report.export, { format })).content, KHONG_GIA);
  const ok = await run(report.run, {}, GIA);
  assert.match(JSON.stringify(ok.totals), /1666665/);
});

test('maskFields: che theo đường dẫn lồng nhau, không sửa bản gốc, không người xem ⇒ giữ nguyên', () => {
  const doc = { no: 'P1', total: 111111, lines: [{ sku: 'x', qty: 1, price: '111111.00' }], partner: null };
  const rules = { total: GIA, 'lines.*.price': GIA, 'partner.debt': GIA };
  const r = maskFields(doc, rules, { can: () => false });
  assert.deepEqual(r.value, { no: 'P1', total: null, lines: [{ sku: 'x', qty: 1, price: null }], partner: null });
  assert.deepEqual(r.masked, ['total', 'lines.*.price', 'partner.debt']);
  assert.equal(doc.lines[0].price, '111111.00');
  assert.deepEqual(maskFields(doc, rules, { can: () => true }).value, doc);
  assert.deepEqual(maskFields([doc], { 'total': GIA }, { can: () => false }).value[0].total, null);
});
