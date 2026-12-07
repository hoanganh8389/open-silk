// [2026-12-04 10:31 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — đối chiếu theo vùng (bizcity_sync@1 0.3.0-draft §5c) trên Postgres thật.
//   Một tiến trình hai vai như sync-pull.test.mjs: đơn vị "chu" làm chủ trục thu_vung (sổ chủ: local), đơn vị "chieu" là bản chiếu; điểm phục vụ THẬT
//   (servePull) sau máy chủ HTTP cục bộ. Kiểm: mã băm vùng tính trong SQL ≡ hàm thuần JS (chữ có dấu, ngoài BMP, hoa / thường — CSDL thử là en_US.utf8
//   nên thiếu COLLATE "C" là lộ); digest một vùng chỉ gồm vùng đó; bits / bucket sai ⇒ 400; chữ ký phủ cả query; đối chiếu chỉ kéo vùng lệch.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

process.env.BIZCITY_INSTANCE = 'oc-thu-vung';
const url = await csdlMoi('oc_t_sync_buckets');
const P = await import('../dist/core/peer-delivery.js');
const S = await import('../dist/core/sync-inbound.js');
const W = await import('../dist/core/sync-wire.js');
const A = await import('../dist/core/axes.js');
const L = await import('../dist/core/sync/pull.js');
const R = await import('../dist/core/sync/reconcile.js');
const RA = await import('../dist/core/sync/reconcile-actions.js');
const B = await import('../dist/core/sync/buckets.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

const KHOA = 'khoa-cap-vung-0001';
const server = http.createServer(async (req, res) => {
  const tra = (st, body) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  try { tra(200, await L.servePull({ headers: req.headers, url: req.url })); }
  catch (err) { tra(err.httpStatus ?? 500, { ok: false, error: { code: err.code, message: err.message, details: err.details } }); }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;

A.defineAxis({ axis: 'thu_vung', label: 'Vùng thử', module: 'thu', entityType: 'thu_vung', eventPrefix: null,
  serve: L.tableAxisServe({ axis: 'thu_vung', table: 'thu_vung', deleted: 'archived_at', columns: ['name'] }) });
// trục phục vụ digest / feed nhưng KHÔNG có buckets (bản 0.2) ⇒ đường theo vùng 404
A.defineAxis({ axis: 'thu_cu', label: 'Trục cũ', module: 'thu', entityType: 'thu_cu', eventPrefix: null,
  serve: { digest: async () => [{ id: 'c1', version: 1, deleted: false }], changes: async () => ({ rows: [], cursor: 'x', hasMore: false }) } });
// trục có một vùng quá trần
const TO = [];
for (let i = 0; TO.length <= 50_000; i++) { const id = `T${i}`; if (B.bucketOf(id, 4) === '0') TO.push({ id, version: 1, deleted: false }); }
A.defineAxis({ axis: 'thu_to', label: 'Trục to', module: 'thu', entityType: 'thu_to', eventPrefix: null,
  serve: { digest: async () => TO, buckets: async () => [], changes: async () => ({ rows: [], cursor: 'x', hasMore: false }) } });
P.registerPeer({ instance: 'oc-thu-vung', url: `${base}/api/v1/sync/inbound`, on: [], key: async () => ({ keyId: 'kv1', secret: KHOA }), targetTenant: (t) => (t === 'chieu' ? 'chu' : t) });
S.registerPeerSource({ instance: 'oc-thu-vung', on: [], reads: ['thu_vung', 'thu_cu', 'thu_to'], keys: async () => ({ active: { kv1: KHOA } }) });
L.peerDigestSource('oc-thu-vung', 'thu_vung');
L.peerDigestSource('oc-thu-vung', 'thu_cu');

// id: số (vector), chữ có dấu, ngoài BMP, cặp UTF-16 ≠ UTF-8, hoa / thường lẫn nhau (en_US ≠ byte), và một loạt X-/x-
const IDS = ['10', '11', '17', '18', 'Đ-01', 'a-1', 'K22-！', 'K22-😀', 'a1', 'Z1', 'b', 'B', 'aa', 'AB', 'éclair', 'Ä-9',
  ...Array.from({ length: 30 }, (_, i) => `X-${String(i).padStart(3, '0')}`), ...Array.from({ length: 30 }, (_, i) => `x-${String(i).padStart(3, '0')}`)];

let c, chu, chieu;
before(async () => {
  if (!url) return;
  chu = await themDonVi(url, 'chu'); chieu = await themDonVi(url, 'chieu');
  c = new pg.Client({ connectionString: url }); await c.connect();
  await c.query(`CREATE TABLE thu_vung (id text PRIMARY KEY, tenant_id bigint NOT NULL, name text NOT NULL, archived_at timestamptz,
                 updated_at timestamptz NOT NULL DEFAULT clock_timestamp())`);
  for (const ax of ['thu_vung', 'thu_cu', 'thu_to']) {
    await c.query("INSERT INTO data_authority (tenant_id, axis, owner_instance, epoch, state) VALUES ($1, $2, 'oc-thu-vung', 1, 'local')", [chu, ax]);
    await c.query("INSERT INTO data_authority (tenant_id, axis, owner_instance, epoch, state) VALUES ($1, $2, 'oc-thu-vung', 1, 'replica')", [chieu, ax]);
  }
  for (const id of IDS) await c.query('INSERT INTO thu_vung (id, tenant_id, name, archived_at) VALUES ($1, $2, $3, $4)', [id, chu, `Hàng ${id}`, id === '11' ? new Date() : null]);
  await c.query("INSERT INTO thu_vung (id, tenant_id, name) VALUES ('khac-1', $1, 'dòng của đơn vị khác')", [chieu]);
});
after(async () => { await c?.end(); await db.destroy(); await new Promise((ok) => server.close(ok)); });

const goi = async (path, { ky = path } = {}) => {
  const r = await fetch(base + path, { headers: { 'bizcity-signature': W.signHmac(KHOA, `GET ${ky}`), 'bizcity-key-id': 'kv1', 'bizcity-source-instance': 'oc-thu-vung' } });
  return [r.status, await r.json()];
};
const xem = async (...a) => { const [st, b] = await goi(...a); return [st, b.error?.details?.reason ?? b.error?.code, b.error?.details?.field]; };
const digestChu = async () => (await goi('/api/v1/sync/thu_vung/digest?tenant=chu'))[1].data;
/** chép digest của chủ vào sổ nhận của bản chiếu (như sau một lần kéo feed đủ) */
async function chepVaoBanChieu() {
  await c.query("DELETE FROM sync_inbox WHERE tenant_id = $1 AND axis = 'thu_vung'", [chieu]);
  for (const r of await digestChu()) {
    await c.query(`INSERT INTO sync_inbox (tenant_id, peer_instance, axis, remote_id, version, deleted, remote_updated_at) VALUES ($1, 'oc-thu-vung', 'thu_vung', $2, $3, $4, now())`, [chieu, r.id, r.version, r.deleted]);
  }
}
const doiChieu = (peer = 'oc-thu-vung', axis = 'thu_vung') => db.transaction().execute((tx) => R.reconcileAxis(tx, { tenantId: chieu, tenantCode: 'chieu', peer, axis }));
/** id mới (theo tiền tố) mà vùng 8 bit của nó chưa có trong `taken` */
const idVungMoi = (prefix, taken) => { for (let i = 0; ; i++) { const id = `${prefix}${i}`; if (!taken.has(B.bucketOf(id, 8))) return id; } };

test('mã băm vùng của chủ (SQL) ≡ hàm thuần JS trên digest của chủ, ở cả 4 / 8 / 12 bit; chỉ vùng có dòng, xếp tăng; meta đủ', { skip }, async () => {
  const rows = await digestChu();
  assert.equal(rows.length, IDS.length, 'không lẫn đơn vị khác');
  assert.equal(B.bucketOf('K22-！', 4), B.bucketOf('K22-😀', 4), 'cặp UTF-16 ≠ UTF-8 chung một vùng 4 bit');
  for (const bits of [4, 8, 12]) {
    const [st, b] = await goi(`/api/v1/sync/thu_vung/digest/buckets?tenant=chu&bits=${bits}`);
    assert.equal(st, 200, JSON.stringify(b));
    assert.deepEqual(b.data, B.bucketHashes(rows, bits), `bits ${bits}: SQL ≡ JS`);
    assert.deepEqual([b.meta.bits, b.meta.count, b.meta.owner], [bits, IDS.length, { instance: 'oc-thu-vung', epoch: 1 }]);
    assert.deepEqual(Object.keys(b.meta).sort(), ['as_of', 'bits', 'count', 'owner']);
    assert.deepEqual(b.data.map((x) => x.bucket), [...b.data.map((x) => x.bucket)].sort());
    assert.ok(b.data.every((x) => x.count >= 1 && x.bucket.length === bits / 4));
  }
  const [, d] = await goi('/api/v1/sync/thu_vung/digest/buckets?tenant=chu');
  assert.equal(d.meta.bits, 8, 'bits mặc định 8');
  // ca vùng có cặp K22 cũng đúng khi đứng một mình (không chỉ đúng nhờ mọi vùng khác)
  const vk = B.bucketOf('K22-😀', 4);
  const [, b4] = await goi('/api/v1/sync/thu_vung/digest/buckets?tenant=chu&bits=4');
  assert.equal(b4.data.find((x) => x.bucket === vk).hash, B.bucketHashes(rows.filter((r) => B.bucketOf(r.id, 4) === vk), 4)[0].hash);
});

test('digest một vùng: chỉ dòng của vùng đó (1 / 2 / 3 ký tự hex), đúng bằng lọc digest cả trục', { skip }, async () => {
  const rows = await digestChu();
  for (const bits of [4, 8, 12]) {
    const vung = B.bucketOf('Đ-01', bits);
    const [st, b] = await goi(`/api/v1/sync/thu_vung/digest?tenant=chu&bucket=${vung}`);
    assert.equal(st, 200, JSON.stringify(b));
    const want = rows.filter((r) => B.bucketOf(r.id, bits) === vung);
    assert.deepEqual([...b.data].sort((x, y) => B.compareUtf8(x.id, y.id)), [...want].sort((x, y) => B.compareUtf8(x.id, y.id)));
    assert.equal(b.meta.count, want.length);
    assert.ok(b.data.length < rows.length || bits === 4 && want.length === rows.length);
  }
});

test('bits / bucket sai ⇒ 400 VALIDATION_ERROR (field); trục không có buckets ⇒ 404; chữ ký phủ cả bits / bucket', { skip }, async () => {
  for (const q of ['bits=6', 'bits=abc', 'bits=', 'bits=08', 'bits=16']) assert.deepEqual(await xem(`/api/v1/sync/thu_vung/digest/buckets?tenant=chu&${q}`), [400, 'VALIDATION_ERROR', 'bits'], q);
  for (const q of ['bucket=', 'bucket=B', 'bucket=abcd', 'bucket=g', 'bucket=%20a']) assert.deepEqual(await xem(`/api/v1/sync/thu_vung/digest?tenant=chu&${q}`), [400, 'VALIDATION_ERROR', 'bucket'], q);
  assert.deepEqual((await xem('/api/v1/sync/thu_cu/digest/buckets?tenant=chu&bits=8')).slice(0, 2), [404, 'SYNC_TARGET_UNKNOWN']);
  assert.deepEqual((await xem('/api/v1/sync/thu_cu/digest?tenant=chu&bucket=a')).slice(0, 2), [404, 'SYNC_TARGET_UNKNOWN'], 'không lặng lẽ trả cả trục thay cho một vùng');
  assert.equal((await goi('/api/v1/sync/thu_cu/digest?tenant=chu'))[0], 200, 'digest cả trục của trục cũ vẫn chạy');
  assert.deepEqual((await xem('/api/v1/sync/thu_vung/digest/buckets?tenant=chu&bits=4', { ky: '/api/v1/sync/thu_vung/digest/buckets?tenant=chu&bits=8' })).slice(0, 2), [401, 'SYNC_SIGNATURE_INVALID']);
  assert.deepEqual((await xem('/api/v1/sync/thu_vung/digest?tenant=chu&bucket=a', { ky: '/api/v1/sync/thu_vung/digest?tenant=chu&bucket=b' })).slice(0, 2), [401, 'SYNC_SIGNATURE_INVALID']);
  assert.deepEqual((await xem('/api/v1/sync/thu_vung/digest/buckets?tenant=chieu&bits=8')).slice(0, 2), [409, 'SYNC_NOT_OWNER'], 'bản chiếu không phát mã băm vùng');
});

test('vùng quá 50 000 dòng ⇒ 400 SYNC_TOO_LARGE (dùng bits lớn hơn)', { skip }, async () => {
  assert.deepEqual((await xem('/api/v1/sync/thu_to/digest?tenant=chu&bucket=0')).slice(0, 2), [400, 'SYNC_TOO_LARGE']);
  const [st, b] = await goi('/api/v1/sync/thu_to/digest?tenant=chu&bucket=1');
  assert.deepEqual([st, b.data.length], [200, 0], 'vùng khác của cùng trục: lọc theo vùng ở chủ, không trả dòng vùng 0');
});

test('đối chiếu theo vùng: khớp ⇒ không kéo vùng nào; sửa một dòng ⇒ đúng vùng đó được kéo; vùng chỉ bên chủ / chỉ bên bản chiếu; lệch bia mộ', { skip }, async () => {
  await chepVaoBanChieu();
  const r0 = await doiChieu();
  assert.deepEqual([r0.status, r0.counts.local, r0.counts.remote, r0.buckets.bits, r0.buckets.mismatched, r0.buckets.fetched], ['match', IDS.length, IDS.length, 8, 0, 0], JSON.stringify(r0));
  assert.equal(r0.buckets.total, new Set(IDS.map((id) => B.bucketOf(id, 8))).size);
  // bản chiếu cũ hơn ở MỘT dòng ⇒ một vùng lệch, kéo đúng một vùng
  await c.query("UPDATE sync_inbox SET version = version - 1 WHERE tenant_id = $1 AND axis = 'thu_vung' AND remote_id = 'K22-😀'", [chieu]);
  const r1 = await doiChieu();
  assert.deepEqual([r1.status, r1.buckets.mismatched, r1.buckets.fetched, r1.samples.stale, r1.counts.stale, r1.counts.missing + r1.counts.extra + r1.counts.ahead], ['mismatch', 1, 1, ['K22-😀'], 1, 0], JSON.stringify(r1));
  await chepVaoBanChieu();
  // cùng version, khác cờ ngừng ⇒ dòng mã băm khác ⇒ bắt được
  await c.query("UPDATE sync_inbox SET deleted = NOT deleted WHERE tenant_id = $1 AND axis = 'thu_vung' AND remote_id = '11'", [chieu]);
  const r2 = await doiChieu();
  assert.deepEqual([r2.status, r2.buckets.fetched, r2.samples.deletedMismatch], ['mismatch', 1, ['11']], JSON.stringify(r2));
  await chepVaoBanChieu();
  // vùng chỉ chủ có ⇒ kéo vùng đó, dòng "thiếu"; vùng chỉ bản chiếu có ⇒ không kéo, dòng "thừa"
  const taken = new Set(IDS.map((id) => B.bucketOf(id, 8)));
  const moiChu = idVungMoi('CHU-', taken); taken.add(B.bucketOf(moiChu, 8));
  const moiChieu = idVungMoi('CHIEU-', taken);
  await c.query("INSERT INTO thu_vung (id, tenant_id, name) VALUES ($1, $2, 'chỉ ở chủ')", [moiChu, chu]);
  await c.query(`INSERT INTO sync_inbox (tenant_id, peer_instance, axis, remote_id, version, deleted, remote_updated_at) VALUES ($1, 'oc-thu-vung', 'thu_vung', $2, 7, false, now())`, [chieu, moiChieu]);
  const r3 = await doiChieu();
  assert.deepEqual([r3.status, r3.buckets.mismatched, r3.buckets.fetched, r3.samples.missing, r3.samples.extra, r3.counts.local, r3.counts.remote],
    ['mismatch', 2, 1, [moiChu], [moiChieu], IDS.length + 1, IDS.length + 1], JSON.stringify(r3));
  assert.equal(r3.buckets.total, taken.size + 1);
  await c.query('DELETE FROM thu_vung WHERE id = $1', [moiChu]);
  await chepVaoBanChieu();
});

test('đối chiếu: vùng 8 bit quá trần ⇒ hỏi lại 12 bit; vẫn quá ⇒ too_large; chủ chưa mở /digest/buckets (404) ⇒ lùi về cả trục', { skip }, async () => {
  let goiBits = [];
  let o000 = null;
  for (let i = 0; !o000; i++) if (B.bucketOf(`V${i}`, 12) === '000') o000 = `V${i}`;
  let to12 = false;
  R.registerDigestSource({ peer: 'gia-vung', axis: 'thu_vung',
    buckets: async (_ctx, bits) => { goiBits.push(bits); return { data: bits === 8 || to12 ? [{ bucket: bits === 8 ? '00' : '000', count: 50_001, hash: `sha256:${'0'.repeat(64)}` }] : B.bucketHashes([{ id: o000, version: 3, deleted: false }], 12), meta: { bits } }; },
    digest: async (_ctx, opts) => (opts?.bucket === '000' ? { data: [{ id: o000, version: 3, deleted: false }] } : { data: [] }) });
  const r1 = await doiChieu('gia-vung');
  assert.deepEqual([goiBits, r1.status, r1.buckets.bits, r1.buckets.fetched, r1.samples.missing], [[8, 12], 'mismatch', 12, 1, [o000]], JSON.stringify(r1));
  goiBits = []; to12 = true;
  const r2 = await doiChieu('gia-vung');
  assert.deepEqual([goiBits, r2.status, r2.stage], [[8, 12], 'error', 'too_large'], JSON.stringify(r2));
  // chủ bản 0.2: trục không có buckets ⇒ 404 ⇒ đối chiếu cả trục như trước
  await c.query(`INSERT INTO sync_inbox (tenant_id, peer_instance, axis, remote_id, version, deleted, remote_updated_at) VALUES ($1, 'oc-thu-vung', 'thu_cu', 'c1', 1, false, now())`, [chieu]);
  const r3 = await doiChieu('oc-thu-vung', 'thu_cu');
  assert.deepEqual([r3.status, r3.buckets, r3.counts.remote, r3.counts.local], ['match', null, 1, 1], JSON.stringify(r3));
});

test('action đối chiếu trả kèm buckets (khuôn đầu ra nhận được)', { skip }, async () => {
  const r = await runAction(RA.syncReconcileRunAction, { peer: 'oc-thu-vung', axis: 'thu_vung' }, { auth: nguoi(chieu, 1, 'sync:manage'), requestId: 'r-bk-1' });
  assert.deepEqual([r.data.status, r.data.buckets?.bits, r.data.buckets?.fetched], ['match', 8, 0], JSON.stringify(r.data));
});
