// [2026-12-26 06:18 PM Johnny Chu - Chu Hoàng Anh] LANES 132/134 (ADR-0008 G1) — mã site là ULID chung của @bizcity/contracts: đúng khuôn ULID_RE, giải ngược ra đúng thời điểm, 80 bit ngẫu nhiên; mã cấp trước sai khuôn bị từ chối trước khi chạm CSDL.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ??= 'postgres://u:p@127.0.0.1:1/khong_dung';
const P = await import('../dist/db/site-provisioner.js');
const { ULID_RE, ulidTime } = await import('@bizcity/contracts');

test('newSiteId: khuôn ULID_RE, thời điểm giải ngược đúng, không trùng', () => {
  const at = Date.UTC(2026, 11, 26, 10, 0, 0);
  const ids = new Set();
  for (let i = 0; i < 200; i++) {
    const id = P.newSiteId(at);
    assert.match(id, ULID_RE);
    assert.equal(ulidTime(id), at);
    ids.add(id);
  }
  assert.equal(ids.size, 200);
});

test('newSiteId: phần ngẫu nhiên dùng đủ 32 ký tự Crockford', () => {
  const seen = new Set();
  for (let i = 0; i < 2000; i++) for (const ch of P.newSiteId().slice(10)) seen.add(ch);
  assert.equal(seen.size, 32);
});

test('createSite: mã cấp trước sai khuôn ULID (ký tự đầu ngoài 0–7, sai độ dài) ⇒ SITE_PROVISION_FAILED, không chạm CSDL', async () => {
  for (const siteId of ['8' + '0'.repeat(25), 'Z'.repeat(26), '0'.repeat(25), '0'.repeat(25) + 'I']) {
    await assert.rejects(P.createSite({ slug: 'abc-site', domain: 'abc.site.test', siteId }), (e) => e.code === 'SITE_PROVISION_FAILED');
  }
});
