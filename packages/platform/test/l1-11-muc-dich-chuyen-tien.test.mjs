// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-20 08:25 PM Johnny Chu - Chu Hoàng Anh] L1-11 (#849) — L1-C11: chứng từ chuyển tiền cũ không có mục đích vẫn nộp được; giá trị lạ bị từ chối.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { cashTransferDocumentSchema } = await import('../../contracts/dist/documents.js');
const pick = cashTransferDocumentSchema.pick({ internalPurpose: true });

test('L1-C11 cash_transfer.internalPurpose: hai giá trị giữ nguyên; không gửi thì không tự điền', () => {
  for (const internalPurpose of ['funding', 'settlement']) assert.deepEqual(pick.parse({ internalPurpose }), { internalPurpose });
  assert.deepEqual(pick.parse({}), {});
});

test('L1-C11 giá trị lạ (chuỗi khác, rỗng, null, số) ⇒ từ chối', () => {
  for (const internalPurpose of ['loan', '', 'FUNDING', null, 1]) assert.equal(pick.safeParse({ internalPurpose }).success, false, String(internalPurpose));
});
