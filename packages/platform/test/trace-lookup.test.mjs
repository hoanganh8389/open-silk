// [2026-12-04 06:45 PM Johnny Chu - Chu Hoàng Anh] S002-5 — core.trace.lookup trên Postgres thật: chuỗi document_links hai chiều có trần độ sâu / số nút (truncated),
//   nút ngoài phạm vi chi nhánh ⇒ "Không xem được" không lộ dữ liệu và không duyệt tiếp (Q-DD-4), gợi ý app kế từ gói gửi đi / gói nhận về / chưa biết,
//   tra theo requestId / traceId, "đúng một trong ba" kiểm ở handler (L-138: input.omit được), ref không có ⇒ NOT_FOUND.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'oc-trace-'));
const url = await csdlMoi('oc_t_trace_lookup');
const { traceLookupAction, TRACE_ACTIONS, nextAppHint, TRACE_LIMITS } = await import('../dist/core/trace-lookup.js');
const { defineDocumentType, documentSpine } = await import('../dist/core/document-spine.js');
const { documents } = await import('../dist/core/documents.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

const A = 'thu.don:A', B = 'thu.don:B', C = 'thu.don:C', D = 'thu.don:D', X = 'thu.don:X';
const P1 = 'pos.order:P1', K1 = 'kho.phieu:K1', N1 = 'ngoai.x:1';
const TID = 'ab'.repeat(16);
let t1, c;
const tx = (fn) => db.transaction().execute(fn);
let k = 0;
const goi = (input, auth) => runAction(traceLookupAction, input, { auth, requestId: `r-tl-${++k}` });
const doc = (input, extra = {}) => goi(input, { ...nguoi(t1, 1, 'documents:read'), ...extra });
const byKey = (r) => Object.fromEntries(r.nodes.map((n) => [n.key, n]));
const ev = async (subject, data, consumer, status = 'done', trace = null) => {
  const id = randomUUID();
  await c.query(`INSERT INTO event_outbox (id, tenant_id, type, subject, source_module, actor_kind, actor_id, data, trace_parent) VALUES ($1, $2, 'thu.don.da-gui', $3, 'thu', 'system', 'thu', $4, $5)`,
    [id, t1, subject, JSON.stringify(data), trace]);
  if (consumer) await c.query(`INSERT INTO event_deliveries (tenant_id, consumer, event_id, status) VALUES ($1, $2, $3, $4)`, [t1, consumer, id, status]);
  return id;
};
const inbox = async (source, subject, event = {}, trace = null) => {
  const id = randomUUID();
  await c.query(`INSERT INTO event_inbox (tenant_id, source_instance, event_id, type, version, subject, body_hash, event, key_id, receipt, state, trace_parent)
    VALUES ($1, $2, $3, 'pos.order.da-tao', 1, $4, $5, $6, 'k', '{}', 'processed', $7)`, [t1, source, id, subject, `sha256:${'0'.repeat(64)}`, JSON.stringify({ id, subject, ...event }), trace]);
  return id;
};

before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 'truy-1');
  c = new pg.Client({ connectionString: url }); await c.connect();
  defineDocumentType({ type: 'thu.don', label: 'Đơn thử', mirror: { statuses: { moi: 'draft', xong: 'done' } } });
  await tx(async (trx) => {
    for (const [key, cn] of [['A', 'CN01'], ['B', 'CN01'], ['C', 'CN02'], ['D', 'CN01'], ['X', 'CN01']]) {
      await documentSpine.mirror(trx, t1, 'thu.don', { key, status: key === 'D' ? 'xong' : 'moi', orgUnitCode: cn, title: `Đơn ${key}`, total: 100000 }, 'user:1');
    }
    // A → B ← D (hai chiều), B → C (C ngoài phạm vi CN01), C → X (chỉ tới được qua C), D → P1, A → K1, B → N1 (ngoài CSDL)
    for (const [f, t, role] of [[A, B, 'source'], [D, B, 'applies'], [B, C, 'uses'], [C, X, 'source'], [D, P1, 'source'], [A, K1, 'settles'], [B, N1, 'uses']]) {
      await documents.link(trx, t1, f, t, role, 'user:1');
    }
    await documents.saveVersion(trx, t1, A, { v: 1 }, 'user:1');
    await documents.saveVersion(trx, t1, A, { v: 2 }, 'user:1');
    await documents.attach(trx, t1, A, { fileName: 'a.txt', contentType: 'text/plain', data: Buffer.from('noi dung') }, {}, 'user:1');
  });
  await ev(A, {}, 'peer.kho-b');                              // A đã gửi sang kho-b
  await ev('thu.phieu-gui:1', { docRef: K1 }, 'peer.kho-b', 'pending');     // gói gắn K1 (data.docRef) đi kho-b
  await inbox('pos-a', P1);                                    // pos-a gửi P1 tới đây (subject)
  await ev(A, {}, null, 'done', `00-${TID}-${'1'.repeat(16)}-01`);       // gói phát trong trace TID (không giao ngoài)
  await inbox('pos-a', 'pos.order:P9', { docRef: P1 }, `00-${TID}-${'2'.repeat(16)}-01`);
  await c.query(`INSERT INTO audit_logs (tenant_id, actor, action, object_type, object_id, request_id, after_data) VALUES ($1, 'user:1', 'thu.don.sua', 'don', $2, 'req-tl-1', $3)`,
    [t1, D, JSON.stringify({ input: { ghiChu: 'ngoai.y:9', khac: B } })]);
});
after(async () => { await c?.end(); await db.destroy(); });

test('chuỗi hai chiều theo document_links: nút có loại / số / trạng thái / phiên bản / đính kèm / lần gửi; cạnh theo vai', { skip }, async () => {
  const r = (await doc({ docRef: A })).data;
  const n = byKey(r);
  assert.deepEqual(r.query, { by: 'docRef', value: A });
  assert.deepEqual(r.start, [A]);
  assert.deepEqual(Object.keys(n).sort(), [A, B, C, D, X, K1, N1, P1].sort(), 'không giới hạn chi nhánh ⇒ thấy cả C và X sau C');
  assert.equal(n[A].depth, 0); assert.equal(n[B].depth, 1); assert.equal(n[D].depth, 2, 'D tới qua liên kết ĐI VÀO B'); assert.equal(n[P1].depth, 3);
  assert.equal(n[A].visibility, 'visible');
  assert.equal(n[A].type, 'thu.don'); assert.equal(n[A].docNo, 'A'); assert.equal(n[A].orgUnitCode, 'CN01'); assert.equal(n[D].status, 'xong'); assert.equal(n[D].statusGroup, 'done');
  assert.equal(n[A].latestVersion, 2); assert.equal(n[A].versions, 2); assert.equal(n[A].attachments, 1);
  assert.deepEqual(n[A].deliveries.map((d) => [d.instance, d.status]), [['kho-b', 'done']]);
  assert.ok(r.edges.some((e) => e.from === D && e.to === B && e.role === 'applies'));
  assert.equal(r.edges.length, 7);
  assert.equal(r.truncated, false); assert.equal(r.truncatedBy, null);
  assert.deepEqual(r.limits, { depth: TRACE_LIMITS.depth, maxNodes: TRACE_LIMITS.maxNodes });
});

test('trần độ sâu / số nút ⇒ truncated, nêu lý do; cạnh tới nút vượt trần không trả', { skip }, async () => {
  const d1 = (await doc({ docRef: A, depth: '1' })).data;
  assert.deepEqual(d1.nodes.map((x) => x.key).sort(), [A, B, K1].sort());
  assert.equal(d1.truncated, true); assert.equal(d1.truncatedBy, 'depth');
  assert.ok(d1.edges.every((e) => [A, B, K1].includes(e.from) && [A, B, K1].includes(e.to)));
  const d0 = (await doc({ docRef: A, depth: '0' })).data;
  assert.deepEqual(d0.nodes.map((x) => x.key), [A]); assert.equal(d0.truncatedBy, 'depth');
  const full = (await doc({ docRef: A, depth: '10' })).data;
  assert.equal(full.truncated, false, 'đủ sâu ⇒ không cắt');
  const m2 = (await doc({ docRef: A, maxNodes: '2' })).data;
  assert.equal(m2.nodes.length, 2); assert.equal(m2.truncated, true); assert.equal(m2.truncatedBy, 'nodes');
});

test('phạm vi vai (Q-DD-4): nút ngoài chi nhánh ⇒ "Không xem được", không doc_ref / dữ liệu, không duyệt tiếp; điểm bắt đầu ngoài phạm vi cũng vậy', { skip }, async () => {
  const r = (await doc({ docRef: A }, { branchScope: ['CN01'] })).data;
  const hidden = r.nodes.filter((x) => x.visibility === 'hidden');
  assert.equal(hidden.length, 1);
  assert.deepEqual(hidden[0], { key: 'hidden-1', docRef: null, depth: 2, visibility: 'hidden', label: 'Không xem được' });
  assert.ok(!r.nodes.some((x) => x.key === X), 'X chỉ tới được qua C ⇒ không hiện');
  assert.ok(!JSON.stringify(r).includes(C), 'không lộ doc_ref của C');
  assert.ok(r.edges.some((e) => e.from === B && e.to === 'hidden-1'), 'vẫn thấy B nối tới một chứng từ không xem được');
  const s = (await doc({ docRef: C }, { branchScope: ['CN01'] })).data;
  assert.deepEqual(s.start, ['hidden-1']); assert.equal(s.nodes.length, 1); assert.equal(s.edges.length, 0);
  assert.ok(!JSON.stringify(s.nodes).includes('CN02') && !JSON.stringify(s.nodes).includes('Đơn C'));
  const none = (await doc({ docRef: A }, { branchScope: [] })).data;
  assert.ok(none.nodes.filter((x) => x.docRef && x.visibility !== 'external').length === 0, 'phạm vi rỗng ⇒ không thấy chứng từ nào của CSDL');
  assert.equal(await ma(goi({ docRef: A }, nguoi(t1, 1, 'settings:write'))), 'FORBIDDEN');
});

test('gợi ý app kế: từ gói nhận về (inbox) · gói gửi đi (delivery) · chưa biết ⇒ askAny là các bản cài đã nối', { skip }, async () => {
  const n = byKey((await doc({ docRef: A })).data);
  assert.equal(n[P1].visibility, 'external');
  assert.deepEqual(n[P1].nextApp.instances, [{ instance: 'pos-a', via: 'inbox' }]); assert.equal(n[P1].nextApp.known, true);
  assert.deepEqual(n[K1].nextApp.instances, [{ instance: 'kho-b', via: 'delivery' }]);
  assert.equal(n[N1].nextApp.known, false); assert.deepEqual(n[N1].nextApp.instances, []);
  assert.deepEqual(n[N1].nextApp.askAny, ['kho-b', 'pos-a']); assert.match(n[N1].nextApp.note, /Chưa biết/);
  // hàm thuần: không có bản cài nào ⇒ nói rõ CSDL chưa nối
  assert.match(nextAppHint([], [], []).note, /chưa nối/);
  // tra thẳng một ref ngoài CSDL mà có gói gắn ⇒ không NOT_FOUND, là nút external
  const p = (await doc({ docRef: P1 })).data;
  assert.equal(byKey(p)[P1].visibility, 'external'); assert.ok(byKey(p)[D], 'P1 ← D trong CSDL này');
});

test('tra theo requestId / traceId: điểm bắt đầu từ audit_logs và gói gửi / nhận của trace', { skip }, async () => {
  const q = (await doc({ requestId: 'req-tl-1' })).data;
  assert.deepEqual(q.query, { by: 'requestId', value: 'req-tl-1' });
  assert.deepEqual(q.start, [D, B], 'object_id + ref trong after_data mà CSDL này biết; ngoai.y:9 không có ⇒ bỏ');
  const t = (await doc({ traceId: TID })).data;
  assert.deepEqual(t.start.sort(), [A, P1, 'pos.order:P9'].sort(), 'gói phát (subject A) + gói nhận (subject P9, docRef P1) cùng trace');
  assert.equal(byKey(t)['pos.order:P9'].nextApp.instances[0].instance, 'pos-a', 'P9 ngoài CSDL ⇒ gợi ý bản cài đã gửi');
  assert.equal(await ma(doc({ requestId: 'khong-co' })), 'NOT_FOUND');
  assert.equal(await ma(doc({ traceId: 'cd'.repeat(16) })), 'NOT_FOUND');
});

test('đúng một trong docRef / traceId / requestId (kiểm ở handler); input.omit được (L-138); ref không có ⇒ NOT_FOUND', { skip }, async () => {
  assert.equal(await ma(doc({})), 'VALIDATION_ERROR');
  assert.equal(await ma(doc({ docRef: A, requestId: 'req-tl-1' })), 'VALIDATION_ERROR');
  assert.equal(await ma(doc({ docRef: 'khong-phai-ref' })), 'VALIDATION_ERROR');
  assert.equal(await ma(doc({ docRef: 'thu.don:KHONG' })), 'NOT_FOUND');
  assert.notEqual(await ma(doc({ traceId: 'XYZ' })), 'OK');
  assert.notEqual(await ma(doc({ docRef: A, depth: '11' })), 'OK');
});

test('khai báo: GET /api/v1/trace, quyền documents:read, đọc, MCP + trợ lý chỉ đọc; TRACE_ACTIONS; input.omit chạy được', () => {
  assert.equal(traceLookupAction.id, 'core.trace.lookup');
  assert.deepEqual(traceLookupAction.expose.http, { method: 'GET', path: '/api/v1/trace' });
  assert.equal(traceLookupAction.permission, 'documents:read'); assert.equal(traceLookupAction.effect, 'read');
  assert.equal(traceLookupAction.expose.mcp, true); assert.equal(traceLookupAction.expose.ai, 'read');
  assert.deepEqual(TRACE_ACTIONS, [traceLookupAction]);
  assert.doesNotThrow(() => traceLookupAction.input.omit({ docRef: true }));
});
