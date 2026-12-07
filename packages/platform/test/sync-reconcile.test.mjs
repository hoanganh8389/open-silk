// [2026-12-02 07:37 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 Đối chiếu ngay — core.sync.reconcile.run / .list trên Postgres thật:
//   digest bản chiếu (sync_inbox) so với digest của chủ (hàm nguồn trong tiến trình + httpDigest qua máy chủ HTTP cục bộ, *fixture*):
//   khớp · thiếu / thừa / cũ hơn / mới hơn / lệch bia mộ (mẫu sắp theo id) · không ghi gì vào sổ nhận · đếm cách ly + chưa kiểm chủ
//   · lỗi lấy digest (401, máy tắt, không phải JSON, sai khuôn, quá trần) là kết quả `error`, không phải lỗi action · đơn vị khác không lẫn
//   · lần cuối đọc lại từ bằng chứng · thiếu quyền / trợ lý / chưa khai nguồn ⇒ lỗi rõ.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

process.env.BIZCITY_INSTANCE = 'oc-thu-doi-chieu';
const url = await csdlMoi('oc_t_sync_reconcile');
const R = await import('../dist/core/sync/reconcile.js');
const A = await import('../dist/core/sync/reconcile-actions.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

let chuDigest = [];
const tenantCodes = [];
R.registerDigestSource({ peer: 'ke-toan', axis: 'item', digest: async ({ tenantCode }) => { tenantCodes.push(tenantCode); return chuDigest; } });
const server = http.createServer((req, res) => {
  if (req.url === '/401') { res.writeHead(401); res.end('{"ok":false}'); return; }
  if (req.url === '/khong-json') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html>'); return; }
  if (req.url === '/sai-khuon') { res.writeHead(200, { 'content-type': 'application/json' }); res.end('[{"id":"a"}]'); return; }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ data: [{ id: 'p1', version: 5, deleted: false }] }));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;
const dong = http.createServer(); await new Promise((ok) => dong.listen(0, '127.0.0.1', ok)); const cong = dong.address().port; await new Promise((ok) => dong.close(ok));
R.registerDigestSource({ peer: 'ke-toan', axis: 'partner', digest: () => R.httpDigest(`${base}/ok`, { headers: { authorization: 'Bearer thu' } }) });
R.registerDigestSource({ peer: 'kho-401', axis: 'item', digest: () => R.httpDigest(`${base}/401`) });
R.registerDigestSource({ peer: 'kho-tat', axis: 'item', digest: () => R.httpDigest(`http://127.0.0.1:${cong}/x`, { timeoutMs: 2000 }) });
R.registerDigestSource({ peer: 'kho-html', axis: 'item', digest: () => R.httpDigest(`${base}/khong-json`) });
R.registerDigestSource({ peer: 'kho-sai', axis: 'item', digest: () => R.httpDigest(`${base}/sai-khuon`) });
R.registerDigestSource({ peer: 'kho-to', axis: 'item', digest: async () => Array.from({ length: R.DIGEST_MAX_ROWS + 1 }, (_, i) => ({ id: `x${i}`, version: 1 })) });
R.registerDigestSource({ peer: 'kho-nem', axis: 'item', digest: async () => { throw new Error('vault://bi-mat tắt'); } });

let c, t1, t2;
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 'cong-ty'); t2 = await themDonVi(url, 'cong-ty-khac');
  c = new pg.Client({ connectionString: url }); await c.connect();
});
after(async () => { await c?.end(); await db.destroy(); await new Promise((ok) => server.close(ok)); });

const chieu = async (t, peer, axis, rows) => {
  for (const [id, version, deleted, unverified = false] of rows) {
    await c.query(`INSERT INTO sync_inbox (tenant_id, peer_instance, axis, remote_id, version, deleted, remote_updated_at, owner_unverified) VALUES ($1, $2, $3, $4, $5, $6, now(), $7)`, [t, peer, axis, id, version, deleted, unverified]);
  }
};
let k = 0;
const chay = (peer, axis, auth = nguoi(t1, 1, 'sync:manage'), via) => runAction(A.syncReconcileRunAction, { peer, axis }, { auth, requestId: `r-rc-${++k}`, ...(via ? { via } : {}) });
const ds = (auth = nguoi(t1, 1, 'sync:manage')) => runAction(A.syncReconcileListAction, {}, { auth, requestId: `r-rcl-${++k}` });

test('khai action: chạy = sync:manage, gọi ra ngoài, có bằng chứng; danh sách = đọc; cả hai không cho trợ lý / MCP', () => {
  const r = A.syncReconcileRunAction; const l = A.syncReconcileListAction;
  assert.deepEqual([r.id, r.permission, r.effect, r.sideEffects, r.expose.http, r.expose.mcp, r.expose.ai], ['core.sync.reconcile.run', 'sync:manage', 'write', ['external'], { method: 'POST', path: '/api/v1/sync/reconcile/:peer/:axis' }, false, 'deny']);
  assert.deepEqual([l.id, l.permission, l.effect, l.expose.mcp, l.expose.ai], ['core.sync.reconcile.list', 'sync:manage', 'read', false, 'deny']);
  assert.deepEqual(A.SYNC_RECONCILE_ACTIONS, [l, r]);
  assert.throws(() => R.registerDigestSource({ peer: 'ke-toan', axis: 'item', digest: async () => [] }), /hai lần/);
});

test('khớp: cùng id + phiên bản ⇒ match, không ghi sổ nhận; mã đối chiếu RC-SPINE-<trục>; đơn vị khác không lẫn', { skip }, async () => {
  await chieu(t1, 'ke-toan', 'item', [['a', 3, false], ['b', 7, true]]);
  await chieu(t2, 'ke-toan', 'item', [['z', 1, false]]);
  chuDigest = [{ id: 'a', version: 3, deleted: false }, { id: 'b', version: 7, deleted: true }];
  const truoc = (await c.query('SELECT count(*)::int n FROM sync_inbox')).rows[0].n;
  const r = await chay('ke-toan', 'item');
  assert.deepEqual([r.data.status, r.data.stage, r.data.check, r.data.counts.local, r.data.counts.remote, r.data.reason], ['match', 'done', 'RC-SPINE-item', 2, 2, null], JSON.stringify(r.data));
  assert.deepEqual(tenantCodes.at(-1), 'cong-ty', 'nguồn nhận mã đơn vị (slug) để hỏi chủ đúng đơn vị');
  assert.equal((await c.query('SELECT count(*)::int n FROM sync_inbox')).rows[0].n, truoc, 'đối chiếu không ghi đè gì');
  assert.ok(r.meta?.receipt?.evidenceId);
});

test('lệch: thiếu · cũ hơn · thừa · mới hơn · lệch bia mộ, mẫu sắp theo id; bia mộ chủ mà bản chiếu chưa có thì không tính thiếu; đếm cách ly + chưa kiểm chủ', { skip }, async () => {
  await chieu(t1, 'ke-toan', 'item', [['c', 5, false, true], ['d', 9, false], ['e', 2, false], ['f', 4, false]]);
  await c.query(`INSERT INTO sync_quarantine (tenant_id, peer_instance, axis, remote_id, version, reason, row_data) VALUES ($1, 'ke-toan', 'item', 'g', 8, 'NOT_OWNER', '{}')`, [t1]);
  chuDigest = [
    { id: 'a', version: 3, deleted: false }, { id: 'b', version: 7, deleted: true },
    { id: 'c', version: 6, deleted: false }, // bản chiếu 5 < 6 ⇒ cũ hơn
    { id: 'd', version: 8 }, // bản chiếu 9 > 8 ⇒ mới hơn (bất thường); thiếu deleted ⇒ false
    { id: 'e', version: 2, deleted: true }, // cùng phiên bản khác bia mộ
    { id: 'h', version: 1, deleted: false }, { id: 'g', version: 8, deleted: false }, // thiếu
    { id: 'k', version: 1, deleted: true }, // bia mộ chưa có ⇒ không tính
  ]; // f: bản chiếu có, chủ không ⇒ thừa
  const r = (await chay('ke-toan', 'item')).data;
  assert.equal(r.status, 'mismatch');
  assert.deepEqual(r.counts, { local: 6, remote: 8, missing: 2, extra: 1, stale: 1, ahead: 1, deletedMismatch: 1 });
  assert.deepEqual(r.samples, { missing: ['g', 'h'], extra: ['f'], stale: ['c'], ahead: ['d'], deletedMismatch: ['e'] });
  assert.deepEqual([r.reason, r.quarantinedOpen, r.ownerUnverified], ['DIGEST_MISMATCH', 1, 1]);
  assert.match(r.message, /2 dòng chủ có mà bản chiếu chưa có/);
  assert.match(r.message, /không sửa tay/);
});

test('lấy digest hỏng là kết quả error (không phải lỗi action), có lý do + câu; không lộ chi tiết nguồn', { skip }, async () => {
  const xem = async (peer) => { const d = (await chay(peer, 'item')).data; return [d.status, d.stage, d.reason]; };
  assert.deepEqual(await xem('kho-401'), ['error', 'fetch', 'http:401']);
  assert.match((await chay('kho-401', 'item')).data.message, /khoá \/ quyền/);
  assert.deepEqual(await xem('kho-tat'), ['error', 'fetch', 'network:refused']);
  assert.deepEqual(await xem('kho-html'), ['error', 'shape', 'shape']);
  assert.deepEqual(await xem('kho-sai'), ['error', 'shape', 'shape']);
  assert.deepEqual(await xem('kho-to'), ['error', 'too_large', 'too_large']);
  const n = (await chay('kho-nem', 'item')).data;
  assert.deepEqual([n.status, n.reason], ['error', 'source_error']);
  assert.ok(!JSON.stringify(n).includes('vault://'));
  const p = (await chay('ke-toan', 'partner')).data;
  assert.deepEqual([p.status, p.counts.remote, p.counts.missing], ['mismatch', 1, 1], 'httpDigest nhận cả khuôn { data: [...] }');
});

test('danh sách: mọi cặp đã khai + lần cuối từ bằng chứng (ai, lúc nào, kết quả); đơn vị khác chưa chạy ⇒ last null', { skip }, async () => {
  const l = (await ds()).data.items;
  assert.deepEqual(l.map((x) => `${x.peer}/${x.axis}`), ['ke-toan/item', 'ke-toan/partner', 'kho-401/item', 'kho-html/item', 'kho-nem/item', 'kho-sai/item', 'kho-tat/item', 'kho-to/item']);
  const it = l.find((x) => x.peer === 'ke-toan' && x.axis === 'item');
  assert.deepEqual([it.check, it.last?.status, it.last?.by, it.last?.counts.missing], ['RC-SPINE-item', 'mismatch', 'user:1', 2], 'lần cuối là lần lệch, không phải lần khớp trước đó');
  assert.equal(l.find((x) => x.peer === 'kho-401').last.status, 'error');
  assert.ok((await ds(nguoi(t2, 3, 'sync:manage'))).data.items.every((x) => x.last === null), 'bằng chứng theo đơn vị');
});

test('lỗi rõ: chưa khai nguồn ⇒ NOT_FOUND; thiếu quyền ⇒ FORBIDDEN; trợ lý ⇒ FORBIDDEN; mã trục sai ⇒ ZOD', { skip }, async () => {
  assert.equal(await ma(chay('ke-toan', 'warehouse')), 'NOT_FOUND');
  assert.equal(await ma(chay('ke-toan', 'item', nguoi(t1, 2, 'documents:read'))), 'FORBIDDEN');
  assert.equal(await ma(chay('ke-toan', 'item', nguoi(t1, 1, 'sync:manage'), 'mcp:thu')), 'FORBIDDEN');
  assert.equal(await ma(ds(nguoi(t1, 2, 'documents:read'))), 'FORBIDDEN');
  assert.equal(await ma(chay('ke-toan', 'Item')), 'ZOD');
});
