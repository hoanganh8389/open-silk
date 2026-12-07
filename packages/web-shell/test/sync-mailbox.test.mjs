// [2026-12-01 10:31 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k4 / k5 — Hộp thư kết nối: phần thuần (đếm thư mục, nhãn hai cột, lọc, nút của một gói, lỗi),
//   vẽ (SSR) và chạy thật qua HTTP (action-client ⇒ Fastify ⇒ authPlugin ⇒ mountActions(SYNC_MAILBOX_ACTIONS)) với gói KÝ THẬT vào sổ nhận.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

process.env.BIZCITY_INSTANCE = 'oc-nhan';
const url = await csdlMoi('oc_t_hop_thu_ui');
const M = await import('../dist/sync-mailbox-model.js');
const V = await import('../dist/sync-mailbox.js');
const r = (el) => renderToStaticMarkup(el);

const ROW = (o) => ({ dir: 'in', ref: '1', eventId: 'e1', peer: 'oc-kiot', type: 'kiot.sale.posted', subject: 'kiot.sale:Q1', docRef: 'kiot.sale:Q1', transport: 'received', business: null, reason: null, at: '2026-11-30T03:12:04Z', attempts: 1, ...o });

test('folderCounts theo đúng quy tắc chọn dòng của lõi; nhãn Vận chuyển ≠ Nghiệp vụ; lý do đọc được; lọc tìm', () => {
  assert.deepEqual(M.folderCounts({ 'in:received': 2, 'in:processed': 3, 'in:buffered': 1, 'in:quarantined': 1, 'in:failed': 1, 'out:done': 4, 'out:pending': 2, 'out:dead': 1 }),
    { inbox: 8, sent: 7, outbox: 2, buffered: 1, quarantined: 1, failed: 2 });
  assert.deepEqual(M.folderCounts({}), { inbox: 0, sent: 0, outbox: 0, buffered: 0, quarantined: 0, failed: 0 });
  assert.deepEqual([M.transportView({ transport: 'received' }).label, M.transportView({ transport: 'retrying' }).tone, M.transportView({ transport: 'dead' }).label], ['Đã nhận', 'warning', 'Gửi không được']);
  assert.equal(M.businessView({ dir: 'in', business: null }).label, 'Chờ xử lý', 'gói đến đã nhận chưa xử lý — KHÔNG phải "đã ghi sổ"');
  assert.equal(M.businessView({ dir: 'out', business: null }).label, '—');
  assert.deepEqual([M.businessView({ dir: 'in', business: 'posted' }).label, M.businessView({ dir: 'out', business: 'pending_approval' }).label, M.businessView({ dir: 'in', business: 'quarantined' }).tone], ['Đã ghi sổ', 'Chờ duyệt', 'danger']);
  assert.match(M.reasonLine('SYNC_CONTENT_MISMATCH'), /nội dung khác/);
  assert.equal(M.reasonLine('MA_LA_X'), 'MA_LA_X', 'mã lạ giữ nguyên, không đoán');
  assert.equal(M.reasonLine(null), null);
  const rows = [ROW({ ref: '1' }), ROW({ ref: '2', type: 'cake.payment.received', docRef: 'cake.payment:01JD5K', peer: 'oc-ketoan' })];
  assert.deepEqual(M.filterRows(rows, 'PAYMENT').map((x) => x.ref), ['2']);
  assert.deepEqual(M.filterRows(rows, '  ').map((x) => x.ref), ['1', '2']);
  assert.deepEqual(M.filterRows(rows, 'oc-kiot').map((x) => x.ref), ['1']);
});

test('packageActions: thử lại / mở lại theo cờ của lõi; mở lại cần sync:quarantine (khoá nói vì sao); không nút ⇒ nói vì sao; lỗi ⇒ câu + gợi ý', () => {
  const q = { dir: 'in', state: 'quarantined', reason: 'POLICY_VIOLATION', canRetry: false, canReopen: true };
  assert.deepEqual(M.packageActions(q, true), { retry: false, reopen: true, reopenLocked: null, why: null });
  const k = M.packageActions(q, false); assert.equal(k.reopen, false); assert.match(k.reopenLocked, /sync:quarantine/);
  assert.match(M.packageActions({ ...q, reason: 'SYNC_CONTENT_MISMATCH', canReopen: false }, true).why, /mã gói mới/);
  assert.match(M.packageActions({ dir: 'out', state: 'dead', errorClass: 'permanent', canRetry: false, canReopen: false }, true).why, /sửa ở nguồn/);
  assert.equal(M.packageActions({ dir: 'in', state: 'failed', canRetry: true, canReopen: false }, false).retry, true);
  const e = M.mailboxError({ code: 'CONFLICT', message: 'x', requestId: 'req-1', details: { reason: 'SYNC_NOT_RETRYABLE' } });
  assert.deepEqual([e.code, e.requestId], ['SYNC_NOT_RETRYABLE', 'req-1']); assert.match(e.hint, /Lỗi vĩnh viễn/);
  assert.match(M.mailboxError({ code: 'FORBIDDEN' }).hint, /sync:manage/);
  assert.equal(M.mailboxError({ code: 'LA', message: 'thông báo gốc' }).message, 'thông báo gốc');
});

const LIST = { folder: 'inbox', counts: { 'in:processed': 3, 'in:quarantined': 1, 'out:pending': 2 }, rows: [
  ROW({ ref: '7', business: 'posted' }),
  ROW({ ref: '8', business: 'quarantined', reason: 'SYNC_CONTENT_MISMATCH' }),
  ROW({ dir: 'out', ref: 'oc-kiot/0193a4b2-7c1e-7b4a-9d2e-000000000001', peer: 'oc-kiot', transport: 'retrying', business: null, reason: 'transient', attempts: 3 }),
] };

test('vẽ k4: thư mục + số, nhóm "Cần người xem", theo ứng dụng, hai cột tách, lý do dưới đúng cột; rỗng / từ chối có lý do', () => {
  const doc = r(h(V.SyncMailboxScreen, { call: async () => ({}), initial: LIST, peers: [{ instance: 'oc-kiot', label: 'Open Kiot' }] }));
  assert.match(doc, /aria-current="page"[^>]*>.*Hộp đến<em[^>]*>4<\/em>/);
  assert.match(doc, /Chờ gửi<em class="w">2<\/em>/);
  assert.match(doc, /<h6>Cần người xem<\/h6>/); assert.match(doc, /Cách ly<em class="r">1<\/em>/);
  assert.match(doc, /<h6>Theo ứng dụng<\/h6>.*Open Kiot/);
  assert.match(doc, /<th>Vận chuyển<\/th><th>Nghiệp vụ<\/th>/);
  assert.match(doc, /data-ref="8".*Đã nhận<\/span><\/td><td><span class="bz-badge bz-badge-danger">Cách ly<\/span><small>cùng mã gói, nội dung khác/);
  assert.match(doc, /Thử lại<\/span><small>lỗi tạm/, 'lý do gói đi nằm dưới cột Vận chuyển');
  assert.ok(!/sửa nội dung|Sửa gói/i.test(doc.replace(/Không có nút sửa[^<]*/g, '')));
  const rong = r(h(V.SyncMailboxScreen, { call: async () => ({}), initial: { folder: 'quarantined', counts: {}, rows: [] } }));
  assert.match(rong, /Cách ly: chưa có gói nào/); assert.match(rong, /Không có gói nào cần người xem/);
  assert.ok(!/["']/.test(V.SYNC_MAILBOX_CSS) && !/#[0-9a-fA-F]{3,8}\b/.test(V.SYNC_MAILBOX_CSS));
});

const PKG = { dir: 'in', ref: '8', header: { from: 'oc-kiot', eventId: 'e-8', idempotencyKey: 'e-8', type: 'kiot.sale.posted', version: 1, subject: 'kiot.sale:Q1', docRef: 'kiot.sale:Q1', bodyHash: 'sha256:9d39', keyId: 'k-1', traceparent: null, conflictOf: '7' },
  state: 'quarantined', reason: 'POLICY_VIOLATION', content: { type: 'kiot.sale.posted', data: { total: '1250000.00', customer: { name: '•••' } } },
  deliveryReceipt: { status: 202 }, businessReceipt: { outcome: 'quarantined', reason: 'POLICY_VIOLATION' }, timeline: { receivedAt: '2026-11-30T03:12:04Z', processedAt: null, attempts: 2 },
  conflicts: [{ ref: '7', bodyHash: 'sha256:41c0aaaaaaaaaaaaaaaaaaaa', receivedAt: '2026-11-30T03:05:00Z' }, { ref: '8', bodyHash: 'sha256:9d39bbbbbbbbbbbbbbbbbbb', receivedAt: '2026-11-30T03:12:04Z' }],
  canRetry: false, canReopen: true };

test('vẽ k5: đầu thư, nội dung đã che chỉ đọc, hai biên nhận, dòng thời gian, các bản cùng mã; mở lại có / khoá theo quyền', () => {
  const doc = r(h(V.SyncPackageView, { call: async () => ({}), dir: 'in', pkgRef: '8', initial: PKG, canQuarantine: true, peers: [{ instance: 'oc-kiot', label: 'Open Kiot' }], onBack: () => {}, onTrace: () => {} }));
  assert.match(doc, /<h3>kiot.sale.posted · kiot.sale:Q1<\/h3>/);
  assert.match(doc, /Vận chuyển: Đã nhận.*Nghiệp vụ: Cách ly/);
  assert.match(doc, /<td>Từ<\/td><td><b>Open Kiot<\/b>/);
  assert.match(doc, /&quot;name&quot;: &quot;•••&quot;/, 'nội dung đã che, React tự thoát ký tự');
  assert.match(doc, /&quot;total&quot;: &quot;1250000.00&quot;/);
  assert.match(doc, /📬 Biên nhận giao nhận/); assert.match(doc, /📒 Biên nhận nghiệp vụ.*Lý do:<\/b> trái quy tắc nhận/);
  assert.match(doc, /Các bản cùng mã gói.*#8 · sha256:9d39b+… · [0-9:]+ · [0-9/]+ \(bản này\)/);
  assert.match(doc, /Nhận lúc/); assert.ok(!/Xử lý xong/.test(doc), 'mốc chưa có không hiện');
  assert.match(doc, />Mở lại từ cách ly<\/button>/); assert.match(doc, /Lần theo sợi chỉ/);
  const khoa = r(h(V.SyncPackageView, { call: async () => ({}), dir: 'in', pkgRef: '8', initial: PKG, canQuarantine: false }));
  assert.match(khoa, /<button[^>]*disabled=""[^>]*>Mở lại từ cách ly<\/button><small>Cần quyền sync:quarantine/);
  assert.ok(!/Lần theo sợi chỉ/.test(khoa), 'app chưa nối ⇒ không có nút');
});

const built = url ? await (async () => {
  const { buildViDuApp } = await import('../../../examples/app.mjs');
  const { SYNC_MAILBOX_ACTIONS } = await import('../../platform/dist/core/sync-mailbox.js');
  return buildViDuApp({ extraActions: [...SYNC_MAILBOX_ACTIONS] });
})() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

test('qua HTTP: gói ký thật vào sổ nhận ⇒ hộp đến / cách ly / lỗi đúng thư mục ⇒ mở gói (đã che) ⇒ mở lại từ cách ly có lý do ⇒ xử lý lại gói lỗi; lý do ngắn bị từ chối', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const S = await import('../../platform/dist/core/sync-inbound.js');
  const X = await import('../../platform/dist/core/sync-inbox.js');
  const W = await import('../../platform/dist/core/sync-wire.js');
  const K = 'khoa-cap-ui-0001';
  S.registerPeerSource({ instance: 'oc-gui', on: ['ui.don.da-tao', 'ui.cach-ly.da-tao', 'ui.hong.da-tao'], keys: async () => ({ active: { k: K } }) });
  let qua = false;
  X.registerInboxHandler({ type: 'ui.don.da-tao', module: 'ui', async handle() { return { outcome: 'posted' }; } });
  X.registerInboxHandler({ type: 'ui.cach-ly.da-tao', module: 'ui', async handle() { return qua ? { outcome: 'processed' } : { outcome: 'quarantined', reason: 'POLICY_VIOLATION' }; } });
  X.registerInboxHandler({ type: 'ui.hong.da-tao', module: 'ui', maxAttempts: 1, async handle() { if (!qua) throw new Error('hỏng có chủ ý'); return { outcome: 'processed' }; } });
  let n = 0;
  const ev = (type) => ({ id: `0193a4b2-7c1e-7b4a-9d2e-${String(++n).padStart(12, '0')}`, type, version: 1, tenant: 'vi-du', occurredAt: '2026-11-30T10:15:00Z',
    source: { module: 'ui', instance: 'oc-gui' }, subject: `ui.doc:${n}`, actor: { kind: 'system', id: 'ui' }, correlationId: null, causationId: null,
    docRef: `pos.sale:${n}`, data: { total: '1250000.00', customer: { name: 'Nguyễn Văn A', phone: '0909123456' } } });
  const nhan = (e) => { const raw = JSON.stringify({ contract: 'bizcity_sync@1', event: e, target: { instance: 'oc-nhan', tenant: 'vi-du' } });
    return S.receiveDelivery({ headers: { 'bizcity-source-instance': 'oc-gui', 'bizcity-key-id': 'k', 'bizcity-signature': W.signHmac(K, raw) }, rawBody: raw }); };
  const a = ev('ui.don.da-tao'); const b = ev('ui.cach-ly.da-tao'); const c = ev('ui.hong.da-tao');
  for (const e of [a, b, c]) assert.equal((await nhan(e)).status, 202);
  await X.processInboxOnce({ tenantId: built.tenantId });

  const app = built.app;
  const fetchVia = async (u, init = {}) => { const x = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body }); return { status: x.statusCode, ok: x.statusCode < 400, json: async () => x.json() }; };
  const call = createHttpCall(built.routes, { fetch: fetchVia, headers: () => ({ 'x-api-key': built.key }) });

  const den = await call('core.sync.mailbox.list', { folder: 'inbox' });
  const n0 = M.folderCounts(den.counts); assert.deepEqual([n0.inbox, n0.quarantined, n0.failed], [3, 1, 1]);
  const dong = (id) => den.rows.find((x) => x.eventId === id);
  assert.equal(M.businessView(dong(a.id)).label, 'Đã ghi sổ');
  assert.equal(M.businessView(dong(b.id)).label, 'Cách ly');
  const html = r(h(V.SyncMailboxScreen, { call, initial: den }));
  assert.match(html, new RegExp(`data-ref="${dong(b.id).ref}"`));

  const g = await call('core.sync.mailbox.open', { dir: 'in', ref: dong(b.id).ref });
  assert.deepEqual(g.content.data.customer, { name: '•••', phone: '•••' }); assert.equal(g.content.data.total, '1250000.00');
  assert.deepEqual(M.packageActions(g, true), { retry: false, reopen: true, reopenLocked: null, why: null });
  const doc = r(h(V.SyncPackageView, { call, dir: 'in', pkgRef: g.ref, initial: g, canQuarantine: true }));
  assert.ok(!/Nguyễn Văn A|0909123456/.test(doc), 'trang gói không lộ dữ liệu nhạy cảm');

  await assert.rejects(call('core.sync.mailbox.reopen', { ref: g.ref, reason: 'ok' }), (e) => M.mailboxError(e).code === 'VALIDATION_ERROR');
  qua = true;
  assert.deepEqual(await call('core.sync.mailbox.reopen', { ref: g.ref, reason: 'Đã kiểm với bên gửi, nội dung đúng' }), { ok: true, state: 'received' });
  await assert.rejects(call('core.sync.mailbox.reopen', { ref: g.ref, reason: 'Bấm lần hai' }), (e) => M.mailboxError(e).code === 'SYNC_NOT_QUARANTINED');

  const loi = (await call('core.sync.mailbox.list', { folder: 'failed' })).rows.find((x) => x.eventId === c.id);
  assert.equal(M.packageActions(await call('core.sync.mailbox.open', { dir: 'in', ref: loi.ref }), false).retry, true);
  assert.deepEqual(await call('core.sync.mailbox.retry', { dir: 'in', ref: loi.ref, reason: 'Đã sửa bộ xử lý' }), { ok: true, state: 'received' });
  await assert.rejects(call('core.sync.mailbox.retry', { dir: 'in', ref: loi.ref, reason: 'Lần hai' }), (e) => M.mailboxError(e).code === 'SYNC_NOT_RETRYABLE');
  await X.processInboxOnce({ tenantId: built.tenantId });
  const sau = M.folderCounts((await call('core.sync.mailbox.list', { folder: 'inbox' })).counts);
  assert.deepEqual([sau.quarantined, sau.failed], [0, 0], 'sau khi mở lại / xử lý lại, không còn gói cần người xem');
});

// [2026-12-02 09:21 AM Johnny Chu - Chu Hoàng Anh] S007-I-5 k4 — lọc Chiều / Vận chuyển / Nghiệp vụ theo nhãn đang hiện; lựa chọn lấy từ dòng đã nạp; bộ lọc do app giữ (URL)
test('lọc k4: chiều, vận chuyển, nghiệp vụ, kết hợp ô tìm; lựa chọn từ dòng đã nạp; rỗng vì lọc ⇒ nút Bỏ lọc', () => {
  const rows = LIST.rows;
  assert.deepEqual(M.filterOptions(rows), { transport: ['Đã nhận', 'Thử lại'], business: ['Đã ghi sổ', 'Cách ly', '—'] });
  assert.deepEqual(M.filterRows(rows, { dir: 'out' }).map((x) => x.dir), ['out']);
  assert.deepEqual(M.filterRows(rows, { business: 'Cách ly' }).map((x) => x.ref), ['8']);
  assert.deepEqual(M.filterRows(rows, { transport: 'Đã nhận', q: 'Q1' }).map((x) => x.ref), ['7', '8']);
  assert.deepEqual(M.filterRows(rows, { dir: 'in', transport: 'Thử lại' }), []);
  const doc = r(h(V.SyncMailboxScreen, { call: async () => ({}), initial: LIST, filter: { business: 'Cách ly' }, onFilter: () => {} }));
  assert.match(doc, /<option value="Cách ly" selected="">Cách ly<\/option>/);
  assert.match(doc, /data-ref="8"/); assert.ok(!/data-ref="7"/.test(doc), 'dòng không khớp bị ẩn');
  assert.match(doc, />Bỏ lọc<\/button>/);
  const rong = r(h(V.SyncMailboxScreen, { call: async () => ({}), initial: LIST, filter: { dir: 'in', transport: 'Thử lại' }, onFilter: () => {} }));
  assert.match(rong, /Không gói nào khớp bộ lọc/);
});
