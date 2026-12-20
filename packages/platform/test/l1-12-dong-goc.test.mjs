// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-20 09:21 PM Johnny Chu - Chu Hoàng Anh] L1-12 (#815) — originalLineRef tuỳ chọn ở dòng hàng và dòng kho; thiếu một nửa thì từ chối.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { documentLineSchema, stockLineSchema } = await import('../../contracts/dist/documents.js');

for (const [name, schema] of [['documentLineSchema', documentLineSchema], ['stockLineSchema', stockLineSchema]]) {
  const pick = schema.pick({ originalLineRef: true });
  test(`L1-12 ${name}: originalLineRef giữ nguyên; không gửi thì không tự điền`, () => {
    const originalLineRef = { docKey: 'erp:ck:1:out', lineKey: 'a' };
    assert.deepEqual(pick.parse({ originalLineRef }), { originalLineRef });
    assert.deepEqual(pick.parse({}), {});
  });
  test(`L1-12 ${name}: thiếu docKey / lineKey, chuỗi rỗng, sai kiểu ⇒ từ chối`, () => {
    for (const originalLineRef of [{ docKey: 'x' }, { lineKey: 'a' }, { docKey: '', lineKey: 'a' }, { docKey: 'x', lineKey: ' ' }, 'x:a', null]) {
      assert.equal(pick.safeParse({ originalLineRef }).success, false, JSON.stringify(originalLineRef));
    }
  });
}
