// [2026-12-03 12:07 AM Johnny Chu - Chu Hoàng Anh] SYNC-PULL — kéo digest / feed từ chủ (bizcity_sync@1 0.2.0-draft §5b) trên Postgres thật.
//   Một tiến trình đóng hai vai: đơn vị "chu" làm chủ trục thu_hang (sổ chủ: local), đơn vị "chieu" là bản chiếu (replica, chủ = bản cài này);
//   kênh gửi ánh xạ chieu ⇒ chu. Điểm phục vụ THẬT (servePull) sau một máy chủ HTTP cục bộ: chữ ký trên GET <đường dẫn + query>, quyền đọc trục,
//   chỉ chủ phục vụ (409 SYNC_NOT_OWNER), feed theo con trỏ nhiều trang, áp bằng syncReceiver, đối chiếu digest ra "khớp".
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import pg from 'pg';
import { base as csdlGoc, csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

process.env.BIZCITY_INSTANCE = 'oc-thu-pull';
const url = await csdlMoi('oc_t_sync_pull');
const P = await import('../dist/core/peer-delivery.js');
const S = await import('../dist/core/sync-inbound.js');
const W = await import('../dist/core/sync-wire.js');
const A = await import('../dist/core/axes.js');
const L = await import('../dist/core/sync/pull.js');
const R = await import('../dist/core/sync/reconcile.js');
const { db } = await import('../dist/db/client.js');

const KHOA = 'khoa-cap-keo-0001';
// [2026-12-19 10:26 PM Johnny Chu - Chu Hoàng Anh] L-219 — tái hiện tất định: một giao dịch ở CSDL khác mở trước khi ghi nhật ký, nhả ở trang kéo thứ hai (hoặc sau 1 giây) ⇒ không chờ chốt thì ca "feed" ra 6 trang
let trang = 0; let nha = async () => {};
const server = http.createServer(async (req, res) => {
  const tra = (st, body) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (++trang === 2) await nha();
  try { tra(200, await L.servePull({ headers: req.headers, url: req.url })); }
  catch (err) { tra(err.httpStatus ?? 500, { ok: false, error: { code: err.code, message: err.message, details: err.details } }); }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;

A.defineAxis({ axis: 'thu_hang', label: 'Hàng thử', module: 'thu', entityType: 'thu_hang', eventPrefix: null,
  serve: L.tableAxisServe({ axis: 'thu_hang', table: 'thu_hang', deleted: 'archived_at', columns: ['code', 'name', 'gia'] }) });
A.defineAxis({ axis: 'thu_khong_phuc_vu', label: 'Không phục vụ', module: 'thu', entityType: 'thu_kpv', eventPrefix: null });
// bản chiếu "chieu" kéo từ chủ là chính bản cài này, đơn vị đích "chu"
P.registerPeer({ instance: 'oc-thu-pull', url: `${base}/api/v1/sync/inbound`, on: [], key: async () => ({ keyId: 'kk1', secret: KHOA }), targetTenant: (t) => (t === 'chieu' ? 'chu' : t) });
S.registerPeerSource({ instance: 'oc-thu-pull', on: [], reads: ['thu_hang', 'thu_khong_phuc_vu'], keys: async () => ({ active: { kk1: KHOA } }) });
// nguồn đã ghép cặp nhưng không được đọc trục
P.registerPeer({ instance: 'qua-khong-doc', from: 'khong-doc', url: `${base}/x`, on: [], key: async () => ({ keyId: 'kd', secret: 'khoa-d-0001' }), targetTenant: () => 'chu' });
S.registerPeerSource({ instance: 'khong-doc', on: [], keys: async () => ({ active: { kd: 'khoa-d-0001' } }) });
// hỏi trục ở đơn vị bản chiếu (không phải chủ)
P.registerPeer({ instance: 'hoi-ban-chieu', from: 'oc-thu-pull', url: `${base}/x`, on: [], key: async () => ({ keyId: 'kk1', secret: KHOA }) });
// khoá lệch
P.registerPeer({ instance: 'lech-khoa', from: 'oc-thu-pull', url: `${base}/x`, on: [], key: async () => ({ keyId: 'kk1', secret: 'khoa-sai-0009' }), targetTenant: () => 'chu' });
L.peerDigestSource('oc-thu-pull', 'thu_hang');

let c, chu, chieu;
before(async () => {
  if (!url) return;
  chu = await themDonVi(url, 'chu'); chieu = await themDonVi(url, 'chieu');
  c = new pg.Client({ connectionString: url }); await c.connect();
  await c.query(`CREATE TABLE thu_hang (id bigserial PRIMARY KEY, tenant_id bigint NOT NULL, code text NOT NULL, name text NOT NULL, gia numeric, archived_at timestamptz,
                 updated_at timestamptz NOT NULL DEFAULT clock_timestamp())`);
  await c.query(L.changelogTriggerDdl({ table: 'thu_hang', axis: 'thu_hang' }));
  await c.query(L.changelogTriggerDdl({ table: 'thu_hang', axis: 'thu_hang' })); // chạy lại vô hại
  await c.query("INSERT INTO data_authority (tenant_id, axis, owner_instance, epoch, state) VALUES ($1, 'thu_hang', 'oc-thu-pull', 1, 'local')", [chu]);
  await c.query("INSERT INTO data_authority (tenant_id, axis, owner_instance, epoch, state) VALUES ($1, 'thu_hang', 'oc-thu-pull', 1, 'replica'), ($1, 'thu_khong_phuc_vu', 'oc-thu-pull', 1, 'replica')", [chieu]);
  const giu = new pg.Client({ connectionString: csdlGoc }); await giu.connect(); await giu.query('BEGIN'); await giu.query('SELECT pg_current_xact_id()');
  let xong; nha = () => (xong ??= giu.query('COMMIT').then(() => giu.end()));
  for (let i = 1; i <= 5; i++) await c.query('INSERT INTO thu_hang (tenant_id, code, name, gia) VALUES ($1, $2, $3, $4)', [chu, `H${i}`, `Hàng ${i}`, `${i}0000.50`]);
  await c.query("INSERT INTO thu_hang (tenant_id, code, name) VALUES ($1, 'KHAC', 'dòng của đơn vị khác')", [chieu]);
});
after(async () => { await nha(); await c?.end(); await db.destroy(); await new Promise((ok) => server.close(ok)); });

const keo = (extra = {}) => L.pullAxis({ tenantId: chieu, tenantCode: 'chieu', peer: 'oc-thu-pull', axis: 'thu_hang', ...extra });
// [2026-12-03 08:02 PM Johnny Chu - Chu Hoàng Anh] SYNC-PULL-2 — xmin tính trên cả cụm Postgres: giao dịch của tệp test khác (CSDL khác) làm feed CHẬM (không mất) ⇒ kéo tới khi đủ số dòng chờ, có trần thời gian
async function keoDu(want, extra = {}) {
  const sum = { stage: 'done', reason: null, applied: { insert: 0, update: 0, tombstone: 0 }, cursor: null, pages: 0 };
  for (const t0 = Date.now(); Date.now() - t0 < 15_000;) {
    const x = await keo(extra);
    for (const k of ['insert', 'update', 'tombstone']) sum.applied[k] += x.applied[k];
    Object.assign(sum, { stage: x.stage, reason: x.reason, cursor: x.cursor, pages: sum.pages + x.pages });
    if (x.stage !== 'done' || sum.applied.insert + sum.applied.update + sum.applied.tombstone >= want) return sum;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  return sum;
}
// [2026-12-19 10:24 PM Johnny Chu - Chu Hoàng Anh] L-219 — ca nào so ĐÚNG số trang / con trỏ phải chờ dòng đã ghi được chốt (txid < xmin của cả cụm) trước; giao dịch của tệp test khác làm feed chậm, không phải lỗi feed
async function choChot() {
  for (const t0 = Date.now(); Date.now() - t0 < 15_000;) {
    const { rows: [x] } = await c.query('SELECT count(*)::int AS n FROM sync_changelog WHERE txid >= pg_snapshot_xmin(pg_current_snapshot())');
    if (!x.n) return;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  assert.fail('L-219: sau 15 giây vẫn còn giao dịch khác trên máy chủ Postgres giữ nhật ký chưa chốt');
}
const goi = async (path, { secret = KHOA, keyId = 'kk1', from = 'oc-thu-pull', ky = path } = {}) => {
  const r = await fetch(base + path, { headers: { 'bizcity-signature': W.signHmac(secret, `GET ${ky}`), 'bizcity-key-id': keyId, 'bizcity-source-instance': from } });
  return [r.status, await r.json()];
};
const inbox = async () => (await c.query(`SELECT remote_id, version, deleted, data FROM sync_inbox WHERE tenant_id = $1 AND axis = 'thu_hang' ORDER BY remote_id::bigint`, [chieu])).rows;

test('khai báo: reads sai khuôn bị từ chối; hai đường kéo gắn vào app', async () => {
  assert.throws(() => S.registerPeerSource({ instance: 'sai-truc', on: [], reads: ['Thu-Hang'], keys: async () => ({ active: {} }) }), /trục đọc "Thu-Hang" sai khuôn/);
  const routes = [];
  const fake = { get: (p, o) => routes.push([p, o.config.public]) };
  await L.mountSyncPull(fake);
  // [2026-12-04 10:31 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — thêm đường mã băm từng vùng (§5c)
  assert.deepEqual(routes, [['/api/v1/sync/:axis/digest', true], ['/api/v1/sync/:axis/digest/buckets', true], ['/api/v1/sync/:axis', true]]);
  assert.deepEqual(L.parsePullUrl('/api/v1/sync/thu_hang/digest?tenant=chu').kind, 'digest');
  assert.deepEqual(L.parsePullUrl('/api/v1/sync/thu_hang/digest/buckets?tenant=chu&bits=4').kind, 'buckets');
  assert.equal(L.parsePullUrl('/api/v1/sync/a/b/c'), null);
});

test('digest của chủ: mọi dòng của đúng đơn vị, version = epoch ms updated_at, ngừng ⇒ deleted, meta.owner', { skip }, async () => {
  const [st, b] = await goi('/api/v1/sync/thu_hang/digest?tenant=chu');
  assert.equal(st, 200, JSON.stringify(b));
  assert.equal(b.meta.count, 5);
  assert.deepEqual(b.meta.owner, { instance: 'oc-thu-pull', epoch: 1 });
  const db5 = (await c.query(`SELECT id::text, (floor(extract(epoch FROM updated_at) * 1000))::bigint::text v FROM thu_hang WHERE tenant_id = $1 ORDER BY id`, [chu])).rows;
  assert.deepEqual(b.data.map((r) => [r.id, String(r.version), r.deleted]), db5.map((r) => [r.id, r.v, false]));
  assert.ok(!b.data.some((r) => r.id === undefined) && Object.keys(b).sort().join() === 'data,meta');
});

test('feed: chụp toàn trục nhiều trang rồi theo nhật ký; lượt sau không áp lại; sửa + ngừng ở chủ ⇒ update + tombstone; đối chiếu ra khớp', { skip }, async () => {
  trang = 0; const hen = setTimeout(nha, 1000);
  await choChot();
  const r1 = await keo({ limit: 2 });
  clearTimeout(hen);
  // 3 trang chụp (2 + 2 + 1) + 1 trang nhật ký rỗng (hết)
  assert.deepEqual([r1.stage, r1.pages, r1.applied, r1.done, r1.quarantined], ['done', 4, { insert: 5, update: 0, tombstone: 0 }, true, 0], JSON.stringify(r1));
  assert.match(r1.cursor, /^c2\.\d+\.\d+$/, 'chụp xong ⇒ con trỏ nhật ký (không mốc thời gian)');
  const rows = await inbox();
  assert.equal(rows.length, 5);
  assert.deepEqual(rows[0].data, { code: 'H1', name: 'Hàng 1', gia: '10000.50' }, 'tiền đi dạng chuỗi, không Number');
  assert.ok(!rows.some((r) => r.data.code === 'KHAC'), 'không lẫn dòng của đơn vị khác');
  const r2 = await keo();
  assert.deepEqual([r2.stage, r2.pages, r2.applied, r2.cursor], ['done', 1, { insert: 0, update: 0, tombstone: 0 }, r1.cursor], 'con trỏ ở cuối: trang rỗng, con trỏ giữ nguyên');
  await c.query("UPDATE thu_hang SET name = 'Hàng 2 mới', updated_at = clock_timestamp() + interval '1 second' WHERE tenant_id = $1 AND code = 'H2'", [chu]);
  await c.query("UPDATE thu_hang SET archived_at = now(), updated_at = clock_timestamp() + interval '2 second' WHERE tenant_id = $1 AND code = 'H4'", [chu]);
  const r3 = await keoDu(2);
  assert.deepEqual([r3.stage, r3.applied], ['done', { insert: 0, update: 1, tombstone: 1 }], JSON.stringify(r3));
  const after3 = await inbox();
  assert.equal(after3[1].data.name, 'Hàng 2 mới');
  assert.equal(after3[3].deleted, true);
  const rc = await db.transaction().execute((tx) => R.reconcileAxis(tx, { tenantId: chieu, tenantCode: 'chieu', peer: 'oc-thu-pull', axis: 'thu_hang' }));
  assert.deepEqual([rc.status, rc.counts.remote, rc.counts.local], ['match', 5, 5], JSON.stringify(rc));
});

test('không sót: dòng có updated_at lùi vẫn vào feed; giao dịch đang chạy giữ feed lại tới khi xong (không vượt qua id của nó)', { skip }, async () => {
  await c.query("INSERT INTO thu_hang (tenant_id, code, name, updated_at) VALUES ($1, 'LUI', 'updated_at lùi một ngày', now() - interval '1 day')", [chu]);
  assert.equal((await keoDu(1)).applied.insert, 1, 'feed theo nhật ký, không theo mốc thời gian');
  // T1 ghi trước (id nhật ký nhỏ hơn) nhưng chưa commit; T2 ghi sau và commit ngay
  const t1 = new pg.Client({ connectionString: url }); await t1.connect();
  try {
    await t1.query('BEGIN');
    await t1.query("INSERT INTO thu_hang (tenant_id, code, name) VALUES ($1, 'T1', 'giao dịch dài')", [chu]);
    await c.query("INSERT INTO thu_hang (tenant_id, code, name) VALUES ($1, 'T2', 'giao dịch ngắn')", [chu]);
    const giua = await keo();
    assert.deepEqual([giua.stage, giua.applied.insert], ['done', 0], 'chưa phát T2 khi T1 (id nhỏ hơn) còn chạy');
    await t1.query('COMMIT');
  } finally { await t1.end(); }
  const sau = await keoDu(2);
  assert.equal(sau.applied.insert, 2, 'T1 xong ⇒ cả hai vào, không mất dòng nào');
  // xoá hẳn ở chủ ⇒ bia mộ
  await c.query("DELETE FROM thu_hang WHERE tenant_id = $1 AND code = 'T2'", [chu]);
  const xoa = await keoDu(1);
  assert.deepEqual(xoa.applied, { insert: 0, update: 0, tombstone: 1 });
  const rc = await db.transaction().execute((tx) => R.reconcileAxis(tx, { tenantId: chieu, tenantCode: 'chieu', peer: 'oc-thu-pull', axis: 'thu_hang' }));
  assert.deepEqual([rc.counts.missing, rc.counts.stale, rc.counts.ahead], [0, 0, 0], JSON.stringify(rc.counts));
});

test('thứ tự giao dịch: giao dịch xid NHỎ ghi id LỚN rồi commit trước, giao dịch xid lớn (id nhỏ) còn chạy ⇒ phát dòng đã chốt, KHÔNG vượt mất dòng của giao dịch còn chạy', { skip }, async () => {
  // [2026-12-03 08:02 PM Johnny Chu - Chu Hoàng Anh] SYNC-PULL-2 — ca làm hỏng bản #264 (xếp theo id nhật ký)
  const a = new pg.Client({ connectionString: url }); const b = new pg.Client({ connectionString: url });
  await a.connect(); await b.connect();
  try {
    await a.query('BEGIN'); await a.query('SELECT pg_current_xact_id()');            // A nhận xid trước (nhỏ hơn)
    await b.query('BEGIN');
    await b.query("INSERT INTO thu_hang (tenant_id, code, name) VALUES ($1, 'B', 'xid lớn, id nhỏ')", [chu]);   // B: xid lớn, id nhật ký nhỏ
    await a.query("INSERT INTO thu_hang (tenant_id, code, name) VALUES ($1, 'A', 'xid nhỏ, id lớn')", [chu]);   // A: id nhật ký lớn
    await a.query('COMMIT');
    const giua = await keoDu(1);
    assert.deepEqual([giua.stage, giua.applied.insert], ['done', 1], 'A đã chốt ⇒ phát');
    await b.query('COMMIT');
  } finally { await a.end(); await b.end(); }
  const sau = await keoDu(1);
  assert.deepEqual([sau.stage, sau.applied.insert], ['done', 1], 'B vào sau khi xong — không bị con trỏ vượt mất');
  const ma2 = (await c.query("SELECT data->>'code' AS code FROM sync_inbox WHERE tenant_id = $1 AND axis = 'thu_hang' AND data->>'code' IN ('A', 'B') ORDER BY 1", [chieu])).rows.map((x) => x.code);
  assert.deepEqual(ma2, ['A', 'B']);
  // cùng kiểu lệch, cả hai đã commit, mỗi trang MỘT dòng ⇒ thứ tự trong trang phải theo (xid, id), không thì con trỏ nhảy qua dòng xid nhỏ
  const a2 = new pg.Client({ connectionString: url }); const b2 = new pg.Client({ connectionString: url });
  await a2.connect(); await b2.connect();
  try {
    await a2.query('BEGIN'); await a2.query('SELECT pg_current_xact_id()');
    await b2.query('BEGIN'); await b2.query("INSERT INTO thu_hang (tenant_id, code, name) VALUES ($1, 'B2', 'xid lớn, id nhỏ')", [chu]);
    await a2.query("INSERT INTO thu_hang (tenant_id, code, name) VALUES ($1, 'A2', 'xid nhỏ, id lớn')", [chu]);
    await a2.query('COMMIT'); await b2.query('COMMIT');
  } finally { await a2.end(); await b2.end(); }
  const hai = await keoDu(2, { limit: 1 });
  assert.deepEqual([hai.stage, hai.applied.insert], ['done', 2], JSON.stringify(hai));
});

test('con trỏ bản trước (c1 / s1) ⇒ SYNC_CURSOR_EXPIRED (chụp lại)', { skip }, async () => {
  const [st, b] = await goi('/api/v1/sync/thu_hang?tenant=chu&since=c1.5');
  assert.deepEqual([st, b.error.details.reason], [409, 'SYNC_CURSOR_EXPIRED']);
});

test('con trỏ vượt nhật ký (CSDL khác / khôi phục) ⇒ 409 SYNC_CURSOR_EXPIRED; con trỏ lạ ⇒ 400', { skip }, async () => {
  const [st, b] = await goi('/api/v1/sync/thu_hang?tenant=chu&since=c2.999999999.999999999');
  assert.deepEqual([st, b.error.details.reason], [409, 'SYNC_CURSOR_EXPIRED']);
  const [st2] = await goi('/api/v1/sync/thu_hang?tenant=chu&since=x1.5');
  assert.equal(st2, 400);
});

test('từ chối đúng lý do: chữ ký · khoá lệch · sửa query sau khi ký · chưa được đọc trục · trục / đơn vị không có · không phải chủ · con trỏ / limit sai', { skip }, async () => {
  const xem = async (...a) => { const [st, b] = await goi(...a); return [st, b.error?.details?.reason ?? b.error?.code]; };
  assert.deepEqual(await xem('/api/v1/sync/thu_hang?tenant=chu', { secret: 'khoa-sai-0009' }), [401, 'SYNC_SIGNATURE_INVALID']);
  assert.deepEqual(await xem('/api/v1/sync/thu_hang?tenant=chu', { from: 'la-hoac' }), [401, 'SYNC_SIGNATURE_INVALID'], 'nguồn lạ không lộ có hay không');
  assert.deepEqual(await xem('/api/v1/sync/thu_hang?tenant=chieu', { ky: '/api/v1/sync/thu_hang?tenant=chu' }), [401, 'SYNC_SIGNATURE_INVALID'], 'đổi đơn vị sau khi ký');
  assert.deepEqual(await xem('/api/v1/sync/thu_hang?tenant=chu', { from: 'khong-doc', keyId: 'kd', secret: 'khoa-d-0001' }), [403, 'SYNC_PEER_NOT_ALLOWED']);
  assert.deepEqual(await xem('/api/v1/sync/thu_khong_phuc_vu?tenant=chu'), [404, 'SYNC_TARGET_UNKNOWN']);
  assert.deepEqual(await xem('/api/v1/sync/thu_hang?tenant=khong-co'), [404, 'SYNC_TARGET_UNKNOWN']);
  assert.deepEqual(await xem('/api/v1/sync/thu_hang?tenant=chieu'), [409, 'SYNC_NOT_OWNER'], 'bản chiếu không phát lại bản sao');
  assert.deepEqual(await xem('/api/v1/sync/thu_hang?tenant=chu&since=abc'), [400, 'VALIDATION_ERROR']);
  assert.deepEqual(await xem('/api/v1/sync/thu_hang?tenant=chu&limit=0'), [400, 'VALIDATION_ERROR']);
  assert.deepEqual(await xem('/api/v1/sync/thu_hang?tenant=chu&limit=1001'), [400, 'VALIDATION_ERROR']);
  // chủ đổi ⇒ 409 kèm chủ mới (ca cuối của tệp đọc trục này: epoch không giảm lại được — trigger 0007)
  await c.query("UPDATE data_authority SET owner_instance = 'ban-cai-khac', epoch = 2 WHERE tenant_id = $1 AND axis = 'thu_hang'", [chu]);
  const [st, b] = await goi('/api/v1/sync/thu_hang/digest?tenant=chu');
  assert.deepEqual([st, b.error.details.reason, b.error.details.owner], [409, 'SYNC_NOT_OWNER', 'ban-cai-khac']);
});

test('pullAxis không ném khi chủ từ chối / mạng hỏng: trả stage fetch + lý do + câu hướng dẫn; con trỏ đứng yên', { skip }, async () => {
  const truoc = (await c.query(`SELECT cursor FROM sync_cursors WHERE tenant_id = $1 AND axis = 'thu_hang'`, [chieu])).rows[0].cursor;
  const r1 = await L.pullAxis({ tenantId: chieu, tenantCode: 'chieu', peer: 'lech-khoa', axis: 'thu_hang' });
  assert.deepEqual([r1.stage, r1.reason, r1.pages], ['fetch', 'SYNC_SIGNATURE_INVALID', 0]);
  assert.match(r1.message, /khoá đã dán/);
  const r2 = await L.pullAxis({ tenantId: chieu, tenantCode: 'chieu', peer: 'qua-khong-doc', axis: 'thu_hang' });
  assert.deepEqual([r2.stage, r2.reason], ['fetch', 'SYNC_PEER_NOT_ALLOWED']);
  const r3 = await L.pullAxis({ tenantId: chieu, tenantCode: 'chieu', peer: 'chua-ghep', axis: 'thu_hang' });
  assert.deepEqual([r3.stage, r3.reason], ['fetch', 'SYNC_PEER_UNKNOWN']);
  assert.equal((await c.query(`SELECT cursor FROM sync_cursors WHERE tenant_id = $1 AND axis = 'thu_hang'`, [chieu])).rows[0].cursor, truoc);
});

test('trang lỗi khuôn ⇒ stage shape, không áp gì, con trỏ đứng yên', { skip }, async () => {
  // chủ trả dòng có version âm (khuôn sai) qua một trục serve tự viết
  const hong = { digest: async () => [], changes: async () => ({ rows: [{ id: '1', version: -1, updated_at: new Date().toISOString(), deleted: false, data: {} }], cursor: 'x|1', hasMore: false }) };
  A.defineAxis({ axis: 'thu_hong', label: 'Hỏng', module: 'thu', entityType: 'thu_hong', eventPrefix: null, serve: hong });
  await c.query("INSERT INTO data_authority (tenant_id, axis, owner_instance, epoch, state) VALUES ($1, 'thu_hong', 'oc-thu-pull', 1, 'local'), ($2, 'thu_hong', 'oc-thu-pull', 1, 'replica')", [chu, chieu]);
  S.listPeerSources().find((s) => s.instance === 'oc-thu-pull').reads.push('thu_hong');
  const r = await L.pullAxis({ tenantId: chieu, tenantCode: 'chieu', peer: 'oc-thu-pull', axis: 'thu_hong' });
  assert.deepEqual([r.stage, r.reason, r.pages, r.cursor], ['shape', 'SYNC_PAGE_INVALID', 0, null]);
  assert.equal((await c.query(`SELECT count(*)::int n FROM sync_inbox WHERE axis = 'thu_hong'`)).rows[0].n, 0);
});

// [2026-12-03 07:51 PM Johnny Chu - Chu Hoàng Anh] SYNC-PULL-2 — hạn giữ nhật ký + action kéo ngay
test('kéo ngay (action): sync:manage, ghi ra ngoài, không cho trợ lý; bằng chứng; bản cài chưa ghép ⇒ NOT_FOUND; thiếu quyền ⇒ FORBIDDEN', { skip }, async () => {
  const { runAction } = await import('../dist/core/actions.js');
  // ca 'không phải chủ' ở trên đã chuyển chủ sang ban-cai-khac (epoch 2, không giảm lại được) ⇒ trả chủ về bản cài này ở epoch 3, bản chiếu theo epoch 3
  await c.query("UPDATE data_authority SET owner_instance = 'oc-thu-pull', epoch = 3 WHERE tenant_id = $1 AND axis = 'thu_hang'", [chu]);
  await c.query("UPDATE data_authority SET epoch = 3 WHERE tenant_id = $1 AND axis = 'thu_hang'", [chieu]);
  const a = L.syncPullRunAction;
  assert.deepEqual([a.id, a.permission, a.effect, a.sideEffects, a.expose.mcp, a.expose.ai], ['core.sync.pull.run', 'sync:manage', 'write', ['external'], false, 'deny']);
  let k = 0;
  const goiA = (input, auth) => runAction(a, input, { auth, requestId: `r-pull-${++k}`, idempotencyKey: `pull-khoa-${String(k).padStart(4, '0')}` });
  await c.query("INSERT INTO thu_hang (tenant_id, code, name) VALUES ($1, 'KN', 'kéo ngay')", [chu]);
  let r;
  for (const t0 = Date.now(); Date.now() - t0 < 15_000;) { r = await goiA({ peer: 'oc-thu-pull', axis: 'thu_hang' }, nguoi(chieu, 1, 'sync:manage')); if (r.data.stage !== 'done' || r.data.applied.insert) break; await new Promise((ok) => setTimeout(ok, 100)); }
  assert.deepEqual([r.data.stage, r.data.applied.insert], ['done', 1], JSON.stringify(r.data));
  assert.ok(r.meta?.receipt?.evidenceId, 'có bằng chứng');
  assert.equal(await ma(goiA({ peer: 'chua-ghep', axis: 'thu_hang' }, nguoi(chieu, 1, 'sync:manage'))), 'NOT_FOUND');
  assert.equal(await ma(goiA({ peer: 'oc-thu-pull', axis: 'thu_hang' }, nguoi(chieu, 2, 'documents:read'))), 'FORBIDDEN');
});

test('dọn nhật ký theo hạn giữ: xoá dòng cũ hơn hạn, ghi mốc; con trỏ cũ hơn mốc ⇒ SYNC_CURSOR_EXPIRED (không âm thầm sót); chụp lại thì đủ; con trỏ đúng bằng mốc vẫn kéo tiếp được', { skip }, async () => {
  // [2026-12-03 08:02 PM Johnny Chu - Chu Hoàng Anh] SYNC-PULL-2 — dọn chỉ xoá dòng đã chốt ⇒ cụm bận thì dọn dần; lặp tới khi đủ (có trần)
  const don = async (want) => { const sum = {}; for (const t0 = Date.now(); Date.now() - t0 < 15_000;) {
    const x = await db.transaction().execute((tx) => L.pruneChangelog(tx, chu));
    for (const [k, v] of Object.entries(x)) sum[k] = (sum[k] ?? 0) + v;
    if ((sum.thu_hang ?? 0) >= want) break; await new Promise((ok) => setTimeout(ok, 100)); } return sum; };
  const moc = async () => db.transaction().execute((tx) => L.prunedThrough(tx, chu, 'thu_hang'));
  // bản chiếu đang ở con trỏ cũ; chủ có thêm hai thay đổi rồi cả nhật ký lùi 40 ngày
  await c.query("INSERT INTO thu_hang (tenant_id, code, name) VALUES ($1, 'D1', 'sau con trỏ 1'), ($1, 'D2', 'sau con trỏ 2')", [chu]);
  await c.query("UPDATE sync_changelog SET at = at - interval '40 days' WHERE tenant_id = $1", [chu]);
  const n = (await c.query("SELECT count(*)::int n FROM sync_changelog WHERE tenant_id = $1 AND axis = 'thu_hang'", [chu])).rows[0].n;
  assert.deepEqual(await don(n), { thu_hang: n }, 'mặc định giữ 30 ngày ⇒ xoá hết dòng cũ hơn');
  const m1 = await moc();
  assert.ok(m1.t > 0n && m1.i > 0n, 'đã ghi mốc (xid.id)');
  const r1 = await keo();
  assert.deepEqual([r1.stage, r1.reason], ['fetch', 'SYNC_CURSOR_EXPIRED'], 'không âm thầm bỏ D1 / D2');
  // chụp lại từ đầu: bỏ con trỏ ⇒ đủ dòng; con trỏ sau chụp = mốc ⇒ dùng được
  await c.query("DELETE FROM sync_cursors WHERE tenant_id = $1 AND axis = 'thu_hang'", [chieu]);
  const r2 = await keo();
  assert.equal(r2.stage, 'done', JSON.stringify(r2));
  assert.ok(r2.applied.insert >= 2, 'D1, D2 vào qua lượt chụp');
  assert.equal(r2.cursor, `c2.${m1.t}.${m1.i}`, 'chụp xong bắt đầu từ mốc đã dọn');
  // thay đổi mới vào bình thường
  await c.query("INSERT INTO thu_hang (tenant_id, code, name) VALUES ($1, 'D3', 'sau khi dọn')", [chu]);
  const r3 = await keoDu(1);
  assert.deepEqual([r3.stage, r3.applied.insert], ['done', 1], JSON.stringify(r3));
  // dọn đúng dòng mà con trỏ đang trỏ vào ⇒ con trỏ = mốc ⇒ vẫn kéo được (không mất gì)
  await c.query("UPDATE sync_changelog SET at = at - interval '40 days' WHERE tenant_id = $1", [chu]);
  assert.deepEqual(await don(1), { thu_hang: 1 });
  const m2 = await moc();
  assert.equal(r3.cursor, `c2.${m2.t}.${m2.i}`);
  const r4 = await keo();
  assert.deepEqual([r4.stage, r4.reason], ['done', null], JSON.stringify(r4));
  // không còn gì để xoá ⇒ không ghi thêm phiên bản cài đặt
  const ver = async () => (await c.query("SELECT count(*)::int n FROM setting_values WHERE tenant_id = $1 AND key = 'bizcity.sync.changelog_pruned'", [chu])).rows[0].n;
  const v0 = await ver();
  assert.deepEqual(await db.transaction().execute((tx) => L.pruneChangelog(tx, chu)), {});
  assert.equal(await ver(), v0);
});

// [2026-12-03 10:35 PM Johnny Chu - Chu Hoàng Anh] SYNC-PULL-3 — chỉ mục 0019 dùng được cho ba câu của feed (EXPLAIN khi tắt quét tuần tự; bảng nhỏ thì bộ lập kế hoạch vốn chọn quét)
test('chỉ mục (tenant_id, axis, txid, id): câu đọc tiếp feed, vị trí đã chốt cao nhất, kiểm con trỏ đều dùng được', { skip }, async () => {
  const ke = async (q, p) => {
    await c.query('BEGIN'); await c.query('SET LOCAL enable_seqscan = off'); await c.query('SET LOCAL enable_bitmapscan = off');
    try { return (await c.query(`EXPLAIN ${q}`, p)).rows.map((r) => r['QUERY PLAN']).join('\n'); } finally { await c.query('ROLLBACK'); }
  };
  const feed = await ke("SELECT id FROM sync_changelog WHERE tenant_id = $1 AND axis = 'thu_hang' AND (txid, id) > ('1'::xid8, 1::bigint) AND txid < pg_snapshot_xmin(pg_current_snapshot()) ORDER BY txid, id LIMIT 10", [chu]);
  const cao = await ke("SELECT txid, id FROM sync_changelog WHERE tenant_id = $1 AND axis = 'thu_hang' AND txid < pg_snapshot_xmin(pg_current_snapshot()) ORDER BY txid DESC, id DESC LIMIT 1", [chu]);
  const tro = await ke("SELECT count(*) FROM sync_changelog WHERE tenant_id = $1 AND axis = 'thu_hang' AND txid = '1'::xid8 AND id = 1", [chu]);
  for (const [ten, p] of [['feed', feed], ['cao nhất', cao], ['con trỏ', tro]]) assert.match(p, /sync_changelog_pos_idx/, `${ten}: ${p}`);
  assert.doesNotMatch(feed, /Sort/, 'feed không phải sắp lại (thứ tự lấy từ chỉ mục)');
  const idx = (await c.query("SELECT indexname FROM pg_indexes WHERE tablename = 'sync_changelog' ORDER BY 1")).rows.map((r) => r.indexname);
  assert.deepEqual(idx, ['sync_changelog_pkey', 'sync_changelog_pos_idx'], 'chỉ mục cũ của 0018 đã bỏ');
});
