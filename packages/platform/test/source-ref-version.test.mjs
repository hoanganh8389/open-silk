// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-19 11:05 PM Johnny Chu - Chu Hoàng Anh] S048-8 (#843) — sourceRef.version ở khuôn nạp: tuỳ chọn, số nguyên ≥ 1, giữ nguyên qua khuôn; nguồn cũ không gửi vẫn qua.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const C = await import('../../contracts/dist/documents.js');
const ref = { type: 'app.doc', id: '7', label: 'D-7' };

for (const name of ['saleDocumentSchema', 'payrollDocumentSchema']) {
  const pick = C[name].pick({ sourceRef: true });
  test(`${name}: sourceRef.version giữ nguyên; không gửi thì không tự điền`, () => {
    assert.deepEqual(pick.parse({ sourceRef: { ...ref, version: 3 } }).sourceRef, { ...ref, version: 3 });
    assert.deepEqual(pick.parse({ sourceRef: ref }).sourceRef, ref);
    assert.deepEqual(pick.parse({}), {});
  });
  test(`${name}: version sai (0, số lẻ, chuỗi, null) ⇒ từ chối`, () => {
    for (const version of [0, -1, 1.5, '2', null]) assert.equal(pick.safeParse({ sourceRef: { ...ref, version } }).success, false, String(version));
  });
}
