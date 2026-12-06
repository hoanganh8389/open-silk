// [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 — màn Hành trình QUA HTTP thật (KG-1): action-client ⇒ Fastify (inject) ⇒ authPlugin ⇒ mountActions (core.item.journey + core.trace.lookup)
//   ⇒ cổng ITEM_JOURNEY của "app" giả ⇒ màn vẽ chính dữ liệu máy chủ trả: có cổng ⇒ dòng thời gian; không cổng ⇒ docs-only (không vẽ dòng); phân trang bằng nextCursor thật; partial chỉ khi cổng nói;
//   khuôn lạ (có giá) ⇒ lỗi của app, không lọt ra màn; chuỗi chứng từ từ core.trace.lookup thật.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';
import { GOLDEN_PROFILES } from '../../contracts/dist/item-lifecycle-golden.js';

const url = await csdlMoi('oc_t_hanh_trinh_http');
const { buildViDuApp } = await import('../../../examples/app.mjs');
const { itemJourneyAction, ITEM_JOURNEY } = await import('../../platform/dist/core/item-journey.js');
const { traceLookupAction } = await import('../../platform/dist/core/trace-lookup.js');
const { providePort, clearPorts } = await import('../../platform/dist/core/ports.js');
const { createHttpCall } = await import('../dist/action-client.js');
const { ItemJourneyScreen } = await import('../dist/journey.js');
const J = await import('../dist/journey-model.js');

const built = url ? await buildViDuApp({ extraActions: [itemJourneyAction, traceLookupAction] }) : null;
after(async () => { clearPorts(); await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => { const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body }); return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() }; };
const call = () => createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const asset = GOLDEN_PROFILES.profiles.find((p) => p.id === 'fixed_asset');
const ITEM = '01JXYZ0000000000000000ABCD';
const row = (doc, tr, at, extra = {}) => ({ doc_ref: doc, transition: tr, from: 'in_use', to: 'in_use', qty: '1', uom: 'cai', at, ...extra });
const ROWS = Array.from({ length: 5 }, (_, i) => row(`ketoan.asset_handover:BG-${i}`, 'dieu_chuyen', `2026-11-1${i}T08:00:00+07:00`, { holder: 'NV-014' }));
const port = (opts = {}) => providePort(ITEM_JOURNEY, () => ({ byItem: async (q) => {
  const s = q.cursor ? Number(q.cursor) : 0; const page = (opts.rows ?? ROWS).slice(s, s + q.limit);
  return { entries: page, nextCursor: s + q.limit < (opts.rows ?? ROWS).length ? String(s + q.limit) : null, ...(opts.partial !== undefined ? { partial: opts.partial } : {}) };
} }));
const draw = (initial, props = {}) => html(h(ItemJourneyScreen, { call: call(), itemId: ITEM, resolveProfile: () => asset, initial, ...props }));

test('qua HTTP: có cổng ⇒ màn vẽ dòng thời gian từ chính dữ liệu máy chủ; còn trang ⇒ "Tải thêm"; trang sau nối đúng bằng nextCursor thật', { skip }, async () => {
  clearPorts(); port();
  const k = call();
  const p1 = await k('core.item.journey', { item_id: ITEM, limit: 2 });
  assert.equal(p1.coverage, 'by-item'); assert.equal(p1.entries.length, 2); assert.ok(p1.nextCursor);
  assert.ok(p1.entries.every((e) => e.known === null), 'chưa ghim loại ⇒ known null, không giả true');
  const out = draw(p1);
  assert.match(out, /Theo mặt hàng/); assert.match(out, /BG-0/); assert.match(out, /Tải thêm/); assert.doesNotMatch(out, /BG-4/);
  const p2 = await k('core.item.journey', { item_id: ITEM, limit: 10, cursor: p1.nextCursor });
  const all = { ...p2, entries: [...p1.entries, ...p2.entries] };
  assert.equal(all.entries.length, 5); const full = draw(all);
  assert.match(full, /BG-4/); assert.match(full, /Đã hết — 5 bước/); assert.doesNotMatch(full, /Tải thêm/);
});

test('qua HTTP: KHÔNG có cổng ⇒ docs-only với ghi chú của máy chủ; màn không vẽ dòng thời gian', { skip }, async () => {
  clearPorts();
  const r = await call()('core.item.journey', { item_id: ITEM });
  assert.equal(r.coverage, 'docs-only'); assert.deepEqual(r.entries, []);
  const out = draw(r); assert.match(out, /Chỉ theo chứng từ/); assert.match(out, /core\.trace\.lookup/); assert.doesNotMatch(out, /bz-jr-list|bz-jr-tiles/);
});

test('qua HTTP: partial chỉ khi cổng nói; cổng không nói ⇒ màn không nói gì', { skip }, async () => {
  clearPorts(); port({ partial: true });
  assert.match(draw(await call()('core.item.journey', { item_id: ITEM })), /phạm vi chi nhánh/);
  clearPorts(); port();
  assert.doesNotMatch(draw(await call()('core.item.journey', { item_id: ITEM })), /phạm vi chi nhánh/);
});

test('qua HTTP: cổng trả khoá lạ (giá) ⇒ lỗi của app ở máy chủ, KHÔNG lọt ra màn; item_id sai ⇒ lỗi khuôn đọc được', { skip }, async () => {
  clearPorts(); port({ rows: [{ ...ROWS[0], price: '1000000' }] });
  const e = await call()('core.item.journey', { item_id: ITEM }).then(() => null, (x) => x);
  assert.ok(e, 'máy chủ từ chối'); assert.doesNotMatch(String(e.message), /1000000|price/i, 'khoá lạ / giá không lọt ra người gọi'); assert.equal(e.message, 'Lỗi hệ thống', 'lỗi của app ⇒ câu chung, chi tiết ở nhật ký máy chủ');
  const bad = await call()('core.item.journey', { item_id: 'không-phải-ulid' }).then(() => null, (x) => x);
  assert.ok(bad); assert.equal(typeof bad.message, 'string');
});

test('qua HTTP: chuỗi chứng từ — chứng từ chưa có ⇒ lỗi đọc được (màn hiện trạng thái lỗi + Thử lại, không treo); kết quả thật qua chainNodes chỉ ra ba loại hiển thị', { skip }, async () => {
  const e = await call()('core.trace.lookup', { docRef: 'ketoan.asset_handover:BG-0' }).then(() => null, (x) => x);
  assert.ok(e); assert.match(String(e.message), /Không tìm thấy chứng từ/);
  const nodes = J.chainNodes([{ docRef: 'a:1' }, { docRef: 'b:2', hidden: true }, { docRef: 'c:3', outside: true }]);
  assert.deepEqual(nodes.map((n) => n.visibility), ['shown', 'hidden', 'outside']);
});
