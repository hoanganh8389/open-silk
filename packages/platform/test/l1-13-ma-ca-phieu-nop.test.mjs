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

// [2026-12-20 09:47 PM Johnny Chu - Chu Hoàng Anh] L1-13 — dòng sao kê ngân hàng (chủ đồng ý bộ trường 2026-12-20)
const { bankStatementLineSchema } = await import('../../contracts/dist/documents.js');
const dong = { bankCode: 'VCB01', txnRef: 'FT26354001', bookedOn: '2026-12-20', direction: 'in', amount: 500000 };

test('L1-13 dòng sao kê: đủ trường bắt buộc thì nhận; trường thêm giữ nguyên; không tự điền', () => {
  assert.deepEqual(bankStatementLineSchema.parse(dong), dong);
  const full = { ...dong, direction: 'out', description: 'CK HD12', counterpartyName: 'CH 01', counterpartyAccount: '0011' };
  assert.deepEqual(bankStatementLineSchema.parse(full), full);
});

test('L1-13 dòng sao kê: thiếu trường bắt buộc, số tiền không dương, ngày / chiều sai, trường lạ ⇒ từ chối', () => {
  for (const k of Object.keys(dong)) assert.equal(bankStatementLineSchema.safeParse({ ...dong, [k]: undefined }).success, false, k);
  for (const bad of [{ amount: 0 }, { amount: -1 }, { bookedOn: '20/12/2026' }, { direction: 'IN' }, { txnRef: '  ' }, { soDu: 1 }]) {
    assert.equal(bankStatementLineSchema.safeParse({ ...dong, ...bad }).success, false, JSON.stringify(bad));
  }
});

// [2026-12-25 10:37 AM Johnny Chu - Chu Hoàng Anh] L1-13 — phí ngân hàng giữ lại khi tiền về (gỡ lỗ (b) của BL-18 / UAT43 bên open-ketoan)
test('L1-13 phiếu nộp tiền không có phí ⇒ vẫn nhận, không tự điền phí', () => {
  assert.equal(Object.hasOwn(cashTransferDocumentSchema.parse(phieu), 'fee'), false);
  assert.equal(Object.hasOwn(ingestDocumentSchema.parse(phieu), 'fee'), false);
});

test('L1-13 phí ngân hàng: giữ đúng số qua cả khuôn nạp chung; tổng vẫn là số tiền về', () => {
  const r = ingestDocumentSchema.parse({ ...phieu, totals: { total: 995000 }, fee: 5000 });
  assert.equal(r.fee, 5000);
  assert.equal(r.totals.total, 995000);
});

test('L1-13 phí bằng 0, âm, không hữu hạn hoặc không phải số ⇒ từ chối', () => {
  for (const fee of [0, -1, Infinity, NaN, '5000', null]) assert.equal(cashTransferDocumentSchema.safeParse({ ...phieu, fee }).success, false, String(fee));
});
