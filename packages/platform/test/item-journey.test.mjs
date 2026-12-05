// [2026-12-06 01:00 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4c — hành trình theo mặt hàng (core.item.journey) chạy THẬT trên PostgreSQL, ghép với cổng ghi 4b (PHASE-005 · 32 §9, Q-UIF-12 = C).
//   "App" giả giữ dòng của mình SAU cổng (Q-UIF-13) và cấp cổng ITEM_JOURNEY đọc lại; lõi kiểm khuôn, gắn known, trả coverage THẬT (docs-only khi không có cổng).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_item_journey');
const { runAction, defineAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');
const T = await import('../dist/core/item-types.js');
const R = await import('../dist/core/item-record.js');
const J = await import('../dist/core/item-journey.js');
const { providePort, clearPorts } = await import('../dist/core/ports.js');
const { traceLookupAction } = await import('../dist/core/trace-lookup.js');
const { newId } = await import('@bizcity/contracts');

/** "Kho dòng" của app giả: tenant → các dòng. App ghi SAU cổng (Q-UIF-13). */
const store = new Map();
const stepAction = defineAction({
  id: 'uifdemo.item.step', title: 'Ghi bước + dòng của app (thử)', permission: 'documents:write', effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ steps: z.array(z.any()), at: z.string() }), output: z.object({ n: z.number() }), expose: {},
  async handler(ctx, { steps, at }) {
    const res = await R.recordItemSteps(ctx, steps);                       // cổng TRƯỚC
    const rows = store.get(ctx.tenant.id) ?? [];
    steps.forEach((s, i) => rows.push({ entry: { doc_ref: s.doc, transition: s.transition, from: s.fromState, to: res[i].to, qty: s.keys.qty, uom: s.keys.uom, at, purpose: s.keys.purpose, typeKey: s.typeKey, typeVersion: s.typeVersion, ...(s.keys.location ? { location: s.keys.location } : {}) }, item_id: s.keys.item_id, branch: s.keys.location ?? 'CN01' }));
    store.set(ctx.tenant.id, rows);                                        // app ghi dòng của mình SAU
    return { n: res.length };
  },
});

let t1, t2, c;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'jr-1'); t2 = await themDonVi(url, 'jr-2'); c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { await c?.end(); await db.destroy(); });
beforeEach(() => { T.clearItemTypes(); clearPorts(); store.clear(); });
let k = 0;
const chu = (t = t1, ...more) => nguoi(t, 1, 'documents:read', 'documents:write', ...more);
const ghi = (steps, at, t = t1) => runAction(stepAction, { steps, at }, { auth: chu(t), requestId: `r-jr-${++k}`, idempotencyKey: `jr-khoa-${String(k).padStart(5, '0')}` });
const xem = (input, auth = chu(), extra = {}) => runAction(J.itemJourneyAction, input, { auth: { ...auth, ...extra }, requestId: `r-jr-v-${++k}` });
const prof = (id) => T.listItemProfiles().find((p) => p.id === id);
const reg = (id) => { const p = prof(id); return T.defineItemType({ key: `std.${id}`, extends: id, capabilities: [...p.required], transitions: p.transitions.filter((x) => !x.optional).map((x) => x.id), keys: [...p.keys] }); };
const tr = (id, name) => prof(id).transitions.find((x) => x.id === name);
const ITEM = newId('item'); const OTHER = newId('item');
const step = (t, doc, prev, keys = {}, over = {}) => ({ typeKey: 'std.fixed_asset', typeVersion: 1, transition: t.id, fromState: t.from, doc, ...(prev ? { prev } : {}), keys: { item_id: ITEM, qty: '1', uom: 'cai', purpose: 'noi-bo', ...keys }, ...over });
const portFromStore = (spy) => providePort(J.ITEM_JOURNEY, (call) => ({
  byItem: async (q) => {
    spy?.push(q);
    const rows = (store.get(call.tenantId) ?? []).filter((r) => r.item_id === q.item_id && (!q.branchScope || q.branchScope.includes(r.branch)));
    const start = q.cursor ? Number(q.cursor) : 0;
    const page = rows.slice(start, start + q.limit);
    return { entries: page.map((r) => r.entry), nextCursor: start + q.limit < rows.length ? String(start + q.limit) : null };
  },
}));

test('Q-UIF-12 = C: KHÔNG có cổng ⇒ coverage "docs-only" + ghi chú, entries rỗng — không giả vờ đầy đủ', { skip }, async () => {
  const r = (await xem({ item_id: ITEM })).data;
  assert.equal(r.coverage, 'docs-only'); assert.deepEqual(r.entries, []); assert.equal(r.nextCursor, null); assert.equal(r.note, J.NO_PORT_NOTE);
  assert.match(r.note, /core\.trace\.lookup/);
});

test('đầu-cuối với cổng ghi 4b: app ghi dòng SAU cổng, cổng journey đọc lại — cũ → mới, known:true, doc_ref dẫn sang core.trace.lookup', { skip }, async () => {
  reg('fixed_asset'); portFromStore();
  const docs = ['uifdemo.step:J1', 'uifdemo.step:J2', 'uifdemo.step:J3'];
  const path = prof('fixed_asset').golden_path.slice(0, 3);
  await ghi([step(tr('fixed_asset', path[0]), docs[0])], '2026-12-01T09:00:00+07:00');
  await ghi([step(tr('fixed_asset', path[1]), docs[1], docs[0])], '2026-12-02T09:00:00+07:00');
  await ghi([step(tr('fixed_asset', path[2]), docs[2], docs[1])], '2026-12-03T09:00:00+07:00');
  await ghi([step(tr('fixed_asset', path[0]), 'uifdemo.step:J9', undefined, { item_id: OTHER })], '2026-12-01T10:00:00+07:00'); // mặt hàng khác
  const r = (await xem({ item_id: ITEM })).data;
  assert.equal(r.coverage, 'by-item'); assert.equal(r.note, undefined);
  assert.deepEqual(r.entries.map((e) => e.doc_ref), docs, 'đúng mặt hàng, cũ → mới');
  assert.deepEqual(r.entries.map((e) => e.transition), path);
  assert.ok(r.entries.every((e) => e.known === true && e.typeKey === 'std.fixed_asset' && e.typeVersion === 1));
  const tl = (await runAction(traceLookupAction, { docRef: r.entries.at(-1).doc_ref, depth: 5 }, { auth: chu(), requestId: 'r-jr-trace' })).data;
  assert.deepEqual(tl.nodes.map((n) => n.key).sort(), [...docs].sort(), 'doc_ref của mục dẫn sang chuỗi chứng từ (trace.lookup)');
});

test('khuôn: app trả khoá tiền / giá ⇒ cổng bị coi là hỏng; known = false khi chuyển không thuộc loại + phiên bản; null khi không nêu loại', { skip }, async () => {
  reg('fixed_asset');
  const good = { doc_ref: 'uifdemo.step:K1', transition: 'thanh_ly', qty: '1', uom: 'cai', at: '2026-12-01T00:00:00Z', typeKey: 'std.fixed_asset', typeVersion: 1 };
  providePort(J.ITEM_JOURNEY, () => ({ byItem: async () => ({ entries: [{ ...good, price: '1000000' }], nextCursor: null }) }));
  assert.match(String(await ma(xem({ item_id: ITEM }))), /sai khuôn|ITEM_JOURNEY/, 'khoá lạ (giá) ⇒ lỗi của app, không lọt ra người gọi');
  assert.match((await xem({ item_id: ITEM }).catch((e) => e)).message, /ITEM_JOURNEY trả dữ liệu sai khuôn/);
  providePort(J.ITEM_JOURNEY, () => ({ byItem: async () => ({ entries: [{ ...good }, { ...good, doc_ref: 'uifdemo.step:K2', transition: 'bay_boi' }, { ...good, doc_ref: 'uifdemo.step:K3', typeKey: undefined, typeVersion: undefined }, { ...good, doc_ref: 'uifdemo.step:K4', typeVersion: 7 }], nextCursor: null }) }));
  const r = (await xem({ item_id: ITEM })).data;
  assert.deepEqual(Object.fromEntries(r.entries.map((e) => [e.doc_ref, e.known])), { 'uifdemo.step:K1': true, 'uifdemo.step:K2': false, 'uifdemo.step:K3': null, 'uifdemo.step:K4': false });
});

test('phân trang: mặc định 50, trần 200, cursor chuyển nguyên; cổng trả quá limit ⇒ lỗi', { skip }, async () => {
  reg('fixed_asset'); const spy = []; portFromStore(spy);
  const mua = tr('fixed_asset', 'mua');
  for (let i = 0; i < 5; i += 1) await ghi([step(mua, `uifdemo.step:P${i}`)], `2026-12-0${i + 1}T00:00:00Z`);
  const p1 = (await xem({ item_id: ITEM, limit: 2 })).data;
  assert.equal(p1.entries.length, 2); assert.equal(p1.nextCursor, '2');
  const p2 = (await xem({ item_id: ITEM, limit: 2, cursor: p1.nextCursor })).data;
  assert.deepEqual(p2.entries.map((e) => e.doc_ref), ['uifdemo.step:P2', 'uifdemo.step:P3']);
  const p3 = (await xem({ item_id: ITEM, limit: 2, cursor: p2.nextCursor })).data;
  assert.equal(p3.entries.length, 1); assert.equal(p3.nextCursor, null);
  assert.equal(spy.at(-1).cursor, '4');
  await xem({ item_id: ITEM }); assert.equal(spy.at(-1).limit, 50, 'mặc định 50');
  assert.equal(await ma(xem({ item_id: ITEM, limit: 201 })), 'ZOD', 'trần 200');
  providePort(J.ITEM_JOURNEY, () => ({ byItem: async () => ({ entries: Array.from({ length: 3 }, (_, i) => ({ doc_ref: `uifdemo.step:Q${i}`, transition: 'mua', qty: '1', uom: 'cai', at: '2026-12-01T00:00:00Z' })), nextCursor: null }) }));
  assert.match((await xem({ item_id: ITEM, limit: 2 }).catch((e) => e)).message, /ITEM_JOURNEY trả dữ liệu sai khuôn/, 'cổng trả vượt limit');
});

test('cô lập và phạm vi: đơn vị khác không thấy; branchScope của người gọi được CHUYỂN cho cổng; thiếu quyền ⇒ FORBIDDEN; item_id sai ⇒ ZOD', { skip }, async () => {
  reg('fixed_asset'); const spy = []; portFromStore(spy);
  await ghi([step(tr('fixed_asset', 'mua'), 'uifdemo.step:T1', undefined, { location: 'CN01' })], '2026-12-01T00:00:00Z');
  await ghi([step(tr('fixed_asset', 'mua'), 'uifdemo.step:T2', undefined, { location: 'CN02' })], '2026-12-02T00:00:00Z');
  assert.equal((await xem({ item_id: ITEM })).data.entries.length, 2);
  assert.equal(spy.at(-1).branchScope, null, 'không giới hạn chi nhánh ⇒ null');
  const cn1 = (await xem({ item_id: ITEM }, chu(), { branchScope: ['CN01'] })).data;
  assert.deepEqual(spy.at(-1).branchScope, ['CN01']); assert.deepEqual(cn1.entries.map((e) => e.doc_ref), ['uifdemo.step:T1']);
  assert.equal((await xem({ item_id: ITEM }, chu(), { branchScope: [] })).data.entries.length, 0, 'phạm vi rỗng ⇒ không thấy gì');
  assert.equal((await xem({ item_id: ITEM }, chu(t2))).data.entries.length, 0, 'đơn vị 2 không thấy dòng của đơn vị 1');
  assert.equal(await ma(xem({ item_id: ITEM }, nguoi(t1, 7, 'documents:write'))), 'FORBIDDEN');
  assert.equal(await ma(xem({ item_id: 'sku-001' })), 'ZOD');
});

test('khai báo: GET /api/v1/item-journey, quyền documents:read, chỉ đọc, MCP + trợ lý chỉ đọc; ITEM_JOURNEY_ACTIONS', () => {
  assert.equal(J.itemJourneyAction.id, 'core.item.journey');
  assert.deepEqual(J.itemJourneyAction.expose.http, { method: 'GET', path: '/api/v1/item-journey' });
  assert.equal(J.itemJourneyAction.permission, 'documents:read'); assert.equal(J.itemJourneyAction.effect, 'read');
  assert.equal(J.itemJourneyAction.expose.mcp, true); assert.equal(J.itemJourneyAction.expose.ai, 'read');
  assert.deepEqual(J.ITEM_JOURNEY_ACTIONS, [J.itemJourneyAction]);
});

test('thứ tự do LÕI bảo đảm: cổng trả lộn xộn ⇒ cũ → mới theo `at` (so theo thời điểm thật, không theo chuỗi), hoà thì theo doc_ref', { skip }, async () => {
  const e = (doc, at) => ({ doc_ref: doc, transition: 'mua', qty: '1', uom: 'cai', at });
  providePort(J.ITEM_JOURNEY, () => ({ byItem: async () => ({ entries: [
    e('uifdemo.step:O3', '2026-12-02T00:00:00Z'),
    e('uifdemo.step:O2', '2026-12-01T20:00:00+07:00'),   // = 13:00Z ngày 1, sớm hơn O3 dù chuỗi "2026-12-01T20…" > "2026-12-02…"? (so chuỗi sẽ sai nếu lệch múi giờ)
    e('uifdemo.step:O1', '2026-12-01T13:00:00Z'),        // cùng thời điểm với O2 ⇒ hoà ⇒ theo doc_ref
  ], nextCursor: null }) }));
  const r = (await xem({ item_id: ITEM })).data;
  assert.deepEqual(r.entries.map((x) => x.doc_ref), ['uifdemo.step:O1', 'uifdemo.step:O2', 'uifdemo.step:O3']);
});

test('Q-UIF-15/16: actor + stateVerified đi qua nguyên vẹn; partial chỉ có khi cổng báo (lõi không tự đoán); actor/stateVerified sai khuôn ⇒ cổng hỏng', { skip }, async () => {
  reg('fixed_asset');
  let partial; let extra = {};
  providePort(J.ITEM_JOURNEY, () => ({ byItem: async () => ({ entries: [{ doc_ref: 'uifdemo.doc:D1', transition: 'mua', qty: '1', uom: 'cai', at: '2026-11-03T08:00:00+07:00', actor: 'NV-014', stateVerified: false, ...extra }], nextCursor: null, ...(partial === undefined ? {} : { partial }) }) }));
  const a = (await xem({ item_id: ITEM }, chu(), { branchScope: ['CN01'] })).data;
  assert.equal(a.entries[0].actor, 'NV-014'); assert.equal(a.entries[0].stateVerified, false);
  assert.equal('partial' in a, false, 'cổng không nói ⇒ không có partial, dù branchScope có giá trị');
  partial = true; assert.equal((await xem({ item_id: ITEM }, chu(), { branchScope: ['CN01'] })).data.partial, true);
  partial = false; assert.equal((await xem({ item_id: ITEM })).data.partial, false);
  extra = { stateVerified: 'co' }; await assert.rejects(xem({ item_id: ITEM }), /sai khuôn/);
  extra = { actor: 'Nguyễn Văn A (0909 123 456)' }; await assert.rejects(xem({ item_id: ITEM }), /sai khuôn/);
});
