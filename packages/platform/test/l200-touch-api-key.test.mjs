// [2026-12-09 10:31 PM Johnny Chu - Chu Hoàng Anh] L-200 — ghi last_used_at của khoá API chạy nền không được thành unhandled rejection khi CSDL
//   đã đóng (open-ketoan B4-PARITY: self-service.test trên UAR báo "driver has already been destroyed" sau closeDb()).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csdlMoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_l200');
const A = await import('../dist/core/auth.js');
const { db } = await import('../dist/db/client.js');

test('touchApiKeyLastUsed: CSDL còn mở ⇒ xong; CSDL đã đóng ⇒ vẫn resolve, không unhandled rejection', { skip }, async () => {
  const rejected = [];
  const onRej = (e) => rejected.push(e);
  process.on('unhandledRejection', onRej);
  try {
    await A.touchApiKeyLastUsed('0');
    await db.destroy();
    await assert.doesNotReject(A.touchApiKeyLastUsed('0'));
    await new Promise((ok) => setTimeout(ok, 50));
    assert.deepEqual(rejected, []);
  } finally {
    process.off('unhandledRejection', onRej);
  }
});
