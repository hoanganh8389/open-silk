// [2026-11-30 07:18 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 phần 1 — chạy vector chung phía nhận bizcity_sync@1 (packages/contracts/vectors/sync.vectors.json)
// trên hiện thực TS: khuôn trang, quyết định áp từng dòng (lặp / sai thứ tự / bia mộ / sai chủ / sai epoch), con trỏ, so digest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const C = await import('@bizcity/contracts');
const V = JSON.parse(readFileSync(new URL('../../contracts/vectors/sync.vectors.json', import.meta.url), 'utf8'));

test('vector: đúng tên khuôn và đủ bốn phần', () => {
  assert.equal(V.schema, 'bizcity_sync_vectors@1');
  for (const k of ['page', 'apply', 'cursor', 'digest']) assert.ok(V[k].cases.length > 0, k);
});

test('vector page: khuôn một trang feed', () => {
  for (const c of V.page.cases) {
    const r = C.changePageSchema.safeParse(c.value);
    assert.equal(r.success, c.ok, c.name);
    if (!c.ok) assert.equal(r.error.issues[0].path.join('.'), c.path, `${c.name}: trường bị báo`);
  }
});

test('vector apply: lặp không áp hai lần, dòng cũ không hồi sinh bia mộ, sai chủ / epoch ⇒ cách ly', () => {
  for (const c of V.apply.cases) {
    const a = c.authority === 'replica' ? V.apply.replica : c.authority ?? undefined;
    assert.deepEqual(C.decideApply(a, c.owner ?? undefined, c.local, c.row), c.expect, c.name);
  }
});

test('vector cursor + digest', () => {
  for (const c of V.cursor.cases) {
    const page = { data: Array.from({ length: c.rows }, () => ({})), meta: c.meta };
    assert.deepEqual(C.nextCursor(c.prev, page), c.expect, c.name);
  }
  for (const c of V.digest.cases) assert.deepEqual(C.diffDigest(c.local, c.remote), c.expect, c.name);
});

// [2026-12-04 10:28 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — vector §5c (packages/contracts/vectors/buckets.vectors.json, chép từ bizcity-platform schema/sync/vectors/):
//   vùng của một dòng, mã băm từng vùng, thứ tự byte UTF-8 (chữ có dấu, ký tự ngoài BMP), không trả vùng rỗng.
const B = await import('../dist/core/sync/buckets.js');
const VB = JSON.parse(readFileSync(new URL('../../contracts/vectors/buckets.vectors.json', import.meta.url), 'utf8'));
const { createHash } = await import('node:crypto');

test('vector buckets: bucketOf + bucketHashes ra đúng đáp án chuẩn; bits ngoài 4 / 8 / 12 bị từ chối', () => {
  assert.ok(VB.bucketOf.length >= 9 && VB.bucketHash.length >= 4);
  for (const c of VB.bucketOf) assert.equal(B.bucketOf(c.id, c.bits), c.bucket, `${c.id} / ${c.bits}`);
  for (const c of VB.bucketHash) {
    assert.deepEqual(B.bucketHashes(c.rows, c.bits), c.buckets, c.$comment);
    // dòng văn bản đem băm (nếu vector có) đúng là chuỗi đã băm ra hash chuẩn
    if (c.text !== undefined) assert.equal(`sha256:${createHash('sha256').update(c.text, 'utf8').digest('hex')}`, c.buckets[0].hash, c.$comment);
  }
  for (const bad of [0, 6, 16, '8']) assert.throws(() => B.bucketOf('1', bad), /bits phải là 4, 8 hoặc 12/);
});

test('vector buckets: ca UTF-16 ≠ UTF-8 thật sự phân biệt — sắp mặc định của JS ra mã băm khác chuẩn', () => {
  const c = VB.bucketHash.find((x) => x.rows.some((r) => r.id === 'K22-😀'));
  assert.ok(c, 'vector có ca ký tự ngoài BMP');
  const ids = c.rows.map((r) => r.id);
  assert.notDeepEqual([...ids].sort(), [...ids].sort(B.compareUtf8), 'hai cách sắp ra thứ tự khác nhau');
  const sai = [...c.rows].sort((x, y) => (x.id < y.id ? -1 : 1)).map((r) => `${r.id}\t${r.version}\t${r.deleted ? 1 : 0}`).join('\n');
  assert.notEqual(`sha256:${createHash('sha256').update(sai, 'utf8').digest('hex')}`, c.buckets[0].hash);
});
