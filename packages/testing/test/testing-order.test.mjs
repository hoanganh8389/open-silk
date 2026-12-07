// [2026-12-05 10:22 PM Johnny Chu - Chu Hoàng Anh] UAR-03 — lõi đã nạp config TRƯỚC freshDb ⇒ dừng, nêu cách sửa (không để truy vấn đi vào CSDL mặc định của lõi; L-159)
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL = 'postgres://nobody@127.0.0.1:1/not_the_test_db';
process.env.OTEL_SDK_DISABLED = 'true';
await import('@bizcity/platform/config/env'); // nạp sớm — đúng cái sai cần bắt
const T = await import('../dist/index.js');

test('freshDb sau khi lõi đã nạp config ⇒ lỗi nêu cách sửa', { skip: T.testDbSkip() }, async () => {
  await assert.rejects(T.freshDb('oc_t_testing_order'), /loaded BEFORE the test database was created/);
});
