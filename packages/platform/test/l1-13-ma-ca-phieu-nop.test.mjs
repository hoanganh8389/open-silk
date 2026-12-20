// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-20 09:42 PM Johnny Chu - Chu Hoàng Anh] L1-13 — L1-C14 (phần hợp đồng): phiếu nộp tiền cũ không có mã ca vẫn nhận; có mã ca thì giữ đúng mã, không tự sửa.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { cashTransferDocumentSchema, ingestDocumentSchema } = await import('../../contracts/dist/documents.js');
const phieu = { docType: 'cash_transfer', docKey: 'pos:CT-1', branchCode: 'CH01', toBranchCode: 'HO', docNo: 'CT1', docDate: '2026-12-20', totals: { total: 500000 } };

test('L1-C14 không có mã ca ⇒ vẫn nhận, không tự điền', () => {
  const r = cashTransferDocumentSchema.parse(phieu);
  assert.equal(Object.hasOwn(r, 'shiftCode'), false);
});

test('L1-C14 có mã ca ⇒ giữ đúng mã qua cả khuôn nạp chung', () => {
  assert.equal(cashTransferDocumentSchema.parse({ ...phieu, shiftCode: 'CA-2026-12-20-01' }).shiftCode, 'CA-2026-12-20-01');
  assert.equal(ingestDocumentSchema.parse({ ...phieu, shiftCode: ' CA01 ' }).shiftCode, 'CA01');
});

test('L1-C14 mã ca rỗng, quá 64 ký tự, hoặc không phải chuỗi ⇒ từ chối', () => {
  for (const shiftCode of ['', '   ', 'x'.repeat(65), 7, null]) assert.equal(cashTransferDocumentSchema.safeParse({ ...phieu, shiftCode }).success, false, String(shiftCode));
});
