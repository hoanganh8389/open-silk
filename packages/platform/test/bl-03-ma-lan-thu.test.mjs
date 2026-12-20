// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-20 11:26 PM Johnny Chu - Chu Hoàng Anh] BL-03 (open-ketoan) — phần hợp đồng: mã lần thu đi qua khuôn nạp nguyên vẹn; chứng từ cũ không đổi.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { ingestDocumentSchema } = await import('../../contracts/dist/documents.js');
const head = { branchCode: 'CH01', docNo: 'HD1', docDate: '2026-12-20' };
const sale = (pay) => ({ ...head, docType: 'sale', docKey: 'pos:HD-1', lines: [], payments: [{ methodCode: 'TM', amount: 400000, ...pay }], totals: { beforeTax: 0, tax: 0, total: 0 } });
const receipt = (extra) => ({ ...head, docType: 'customer_payment', docKey: 'pos:PT-1', methodCode: 'TM', totals: { total: 400000 }, ...extra });

test('BL-03 không có mã lần thu ⇒ vẫn nhận, không tự điền', () => {
  assert.equal(Object.hasOwn(ingestDocumentSchema.parse(sale({})).payments[0], 'collectionId'), false);
  assert.equal(Object.hasOwn(ingestDocumentSchema.parse(receipt({})), 'collectionId'), false);
});

test('BL-03 có mã lần thu ⇒ giữ ở khoản thanh toán và ở phiếu thu khách', () => {
  assert.equal(ingestDocumentSchema.parse(sale({ collectionId: ' CH01-T1 ' })).payments[0].collectionId, 'CH01-T1');
  assert.equal(ingestDocumentSchema.parse(receipt({ collectionId: 'CH01-T1' })).collectionId, 'CH01-T1');
});

test('BL-03 mã rỗng, quá 64 ký tự, hoặc không phải chuỗi ⇒ từ chối', () => {
  for (const collectionId of ['', '   ', 'x'.repeat(65), 7, null]) {
    assert.equal(ingestDocumentSchema.safeParse(sale({ collectionId })).success, false, String(collectionId));
    assert.equal(ingestDocumentSchema.safeParse(receipt({ collectionId })).success, false, String(collectionId));
  }
});
