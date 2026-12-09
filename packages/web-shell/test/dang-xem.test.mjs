// [2026-12-09 09:17 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-1 — "Đang xem X / Y" + cỡ trang + Về đầu (PHASE-005 · 42, chủ chốt 2026-12-04: giữ con trỏ, không số trang):
//   cỡ trang trên URL, đếm tổng chỉ khi bấm (count=exact), vẽ chân danh sách, và chạy thật qua HTTP — lõi nhận limit và trả đúng tổng.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_dang_xem');
const M = await import('../dist/model.js');
const V = await import('../dist/saved-views-model.js');
const { ListScreen } = await import('../dist/components.js');
const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
const strip = (s) => s.replace(/<!-- -->/g, '');

const meta = { key: 'm', entity: 'e', class: 'record', label: 'Tài sản', views: ['list'],
  list: { action: 'e.list', fixed: { kind: 'x' }, columns: [{ name: 'ten', label: 'Tên', type: 'text', sort: true }], search: ['ten'], defaultSort: [], archived: false,
    filters: [{ name: 'ten', label: 'Tên', type: 'text', ops: ['like'] }] },
  form: null, detail: null, actions: [], bulk: [], import: null, export: null };

test('cỡ trang trên URL: chỉ 25 / 50 / 100 / 200; 50 = mặc định không ghi; số lạ ⇒ dropped; thứ tự cố định trước con trỏ', () => {
  assert.deepEqual(M.PAGE_SIZES, [25, 50, 100, 200]);
  const p = M.parseListUrl('?limit=100&q=a', meta);
  assert.equal(p.limit, 100);
  assert.deepEqual(p.dropped, []);
  assert.equal(M.pageSizeOf(p), 100);
  const d = M.parseListUrl('?limit=50', meta);
  assert.equal(d.limit, undefined);
  assert.deepEqual(d.dropped, [], '50 hợp lệ, chỉ không ghi');
  assert.equal(M.pageSizeOf(d), 50);
  for (const bad of ['30', '0', '1000', '100.0', '0100', 'x', '']) assert.deepEqual(M.parseListUrl(`?limit=${bad}`, meta).dropped, ['limit'], bad);
  assert.equal(M.listUrl({ q: 'a', filters: [], sort: [{ field: 'ten', dir: 'desc' }], cursor: 'c1', limit: 25 }), '?q=a&sort=-ten&limit=25&cursor=c1');
  assert.equal(M.listUrl({ q: '', filters: [], sort: [], cursor: '', limit: 50 }), '');
  assert.deepEqual(M.listInput({ q: '', filters: [], sort: [], cursor: '', limit: 200 }), { limit: '200' });
  assert.equal(V.normSearch('?q=a&limit=200', meta), 'q=a', 'bộ lọc đã lưu không mang cỡ trang');
});

test('đếm tổng: cùng bộ lọc + phần cố định, count=exact, một dòng, không con trỏ / cỡ trang; lỗi ⇒ mã + câu; tổng hỏng ⇒ lỗi', async () => {
  const sent = [];
  const call = async (a, i) => { sent.push([a, i]); return { data: [{}], meta: { nextCursor: null, total: 1234 } }; };
  const st = M.parseListUrl('?f.ten.like=máy&limit=200&cursor=abc', meta);
  assert.deepEqual(await M.countTotal(call, 'e.list', meta.list.fixed, st), { ok: true, total: 1234 });
  assert.deepEqual(sent, [['e.list', { kind: 'x', 'f.ten.like': 'máy', count: 'exact', limit: '1' }]]);
  assert.deepEqual(await M.countTotal(async () => ({ meta: { total: 0 } }), 'e.list', undefined, st), { ok: true, total: 0 }, 'tổng 0 là hợp lệ');
  const no = await M.countTotal(async () => ({ meta: {} }), 'e.list', undefined, st);
  assert.equal(no.ok, false); assert.equal(no.error.code, 'INTERNAL_ERROR');
  const neg = await M.countTotal(async () => ({ meta: { total: -1 } }), 'e.list', undefined, st);
  assert.equal(neg.ok, false);
  const err = await M.countTotal(async () => { throw Object.assign(new Error('Không có quyền'), { code: 'FORBIDDEN' }); }, 'e.list', undefined, st);
  assert.deepEqual(err, { ok: false, error: { code: 'FORBIDDEN', message: 'Không có quyền' } });
});

const rows = (n) => Array.from({ length: n }, (_, i) => ({ id: String(i + 1), ten: `TS ${i + 1}` }));
const list = (p) => strip(renderToStaticMarkup(h(ListScreen, { meta, call: async () => ({}), search: '', onSearch: () => {}, ...p })));
const foot = (html) => { const i = html.indexOf('<div class="bz-list-foot"'); return i < 0 ? '' : html.slice(i, html.indexOf('</section>', i)); };

test('vẽ chân danh sách: Đang xem X + Đếm tổng · Tải thêm · Mỗi lần tải (chọn đúng cỡ) — chưa đếm, chưa có Về đầu', () => {
  const f = foot(list({ initial: { rows: rows(3), next: 'c2' } }));
  assert.match(f, /^<div class="bz-list-foot" role="group" aria-label="Phân trang"><span class="bz-viewing" role="status" data-total="">Đang xem 3 dòng<\/span><button type="button" class="bz-count-btn" data-act="count" aria-busy="false">Đếm tổng<\/button><button type="button" class="bz-more" aria-busy="false">Tải thêm<\/button><label class="bz-page-size">Mỗi lần tải<select>/);
  assert.match(f, /<option value="25">25<\/option><option value="50" selected="">50<\/option><option value="100">100<\/option><option value="200">200<\/option>/);
  assert.ok(!/bz-top/.test(f), 'mới một trang ⇒ không Về đầu');
  assert.ok(!/bz-top/.test(foot(list({ initial: { rows: rows(25), next: 'c2' }, search: '?limit=25' }))), 'đúng một trang đầy (25 / 25) ⇒ chưa Về đầu');
});

test('vẽ: đã có tổng ⇒ "Đang xem X / Y" (số theo ngôn ngữ), không nút Đếm; quá một trang ⇒ Về đầu; hết trang ⇒ không Tải thêm; rỗng ⇒ không chân', () => {
  const f = foot(list({ initial: { rows: rows(30), next: null, total: 12345 }, search: '?limit=25' }));
  assert.match(f, /<span class="bz-viewing" role="status" data-total="12345">Đang xem 30 \/ 12\.345 dòng<\/span>/);
  assert.ok(!/bz-count-btn|bz-more/.test(f));
  assert.match(f, /<option value="25" selected="">25<\/option>/);
  assert.match(f, /<button type="button" class="bz-top" data-act="top">↑ Về đầu<\/button><\/div>$/);
  assert.equal(foot(list({ initial: { rows: [] } })), '', 'danh sách rỗng ⇒ câu trống, không chân');
  for (const lang of ['vi', 'en']) for (const k of ['list.paging', 'list.viewing', 'list.viewing_of', 'list.count_total', 'list.counting', 'list.count_failed', 'list.page_size', 'list.to_top']) assert.ok(SHELL_MESSAGES[lang][k], `${lang} ${k}`);
  assert.equal(SHELL_MESSAGES.en['list.viewing_of'], 'Showing {n} of {total} rows');
});

const built = url ? await (async () => { const { buildViDuApp } = await import('../../../examples/app.mjs'); return buildViDuApp(); })() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

test('qua HTTP: lõi nhận limit 25 (trang đúng cỡ + con trỏ) và đếm tổng đúng theo bộ lọc', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const fv = async (u, i = {}) => { const r = await built.app.inject({ method: i.method ?? 'GET', url: u, headers: i.headers, payload: i.body }); return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() }; };
  const call = createHttpCall(built.routes, { fetch: fv, headers: () => ({ 'x-api-key': built.key }) });
  for (let i = 1; i <= 30; i++) await call('vidu.nhan-vien.create', { code: `NV-9${String(i).padStart(2, '0')}`, name: `Người thử ${i}`, phong_ban: i % 3 ? 'Kho' : 'Bán' });
  const man = (await call('core.meta.screens', { key: 'vidu.nhan-vien' })).screens[0];
  const st = M.parseListUrl('?q=Người thử&limit=25', man);
  assert.deepEqual(st.dropped, []);
  const page = await call(man.list.action, { ...man.list.fixed, ...M.listInput(st) });
  assert.equal(page.data.length, 25, 'trang đúng cỡ đã chọn');
  assert.ok(page.meta.nextCursor, 'còn trang sau');
  const all = await M.countTotal(call, man.list.action, man.list.fixed, st);
  assert.deepEqual(all, { ok: true, total: 30 });
  const page2 = await call(man.list.action, { ...man.list.fixed, ...M.listInput({ ...st, cursor: page.meta.nextCursor }) });
  assert.equal(page.data.length + page2.data.length, all.total, 'tải thêm đủ tới tổng');
});
