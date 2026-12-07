// [2026-11-30 05:47 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 — thanh + bảng Bàn soi: hàm thuần, bốn trạng thái, tắt ⇒ không vẽ, chỉ token màu
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const M = await import('../dist/inspector-model.js');
const { InspectorBar } = await import('../dist/inspector-bar.js');
const { INSPECTOR_CSS } = await import('../dist/inspector-css.js');

// dữ liệu minh hoạ đúng hình đầu ra core.inspect.trace (TraceDetail của collector)
const T = 'df9de1e0aaaabbbbccccddddeeeeffff';
const span = (id, name, parent, extra = {}) => ({ spanId: id, parentSpanId: parent, name, startMs: Number(id), durationMs: 2, error: false, attributes: {}, ...extra });
const detail = {
  traceId: T, root: 'HTTP POST /api/v1/actions/ban-hang.don.duyet', durationMs: 184, sqlCount: 23, sqlMs: 61, errors: 0, rejected: 0,
  duplicateGroups: 1, n1Groups: 1, cacheReads: 5, cacheHits: 4,
  spans: [
    span('1', 'HTTP POST /api/v1/actions/ban-hang.don.duyet', undefined, { attributes: { 'http.response.status_code': 200 } }),
    span('2', 'action ban-hang.don.duyet', '1'),
    ...Array.from({ length: 12 }, (_, i) => span(String(10 + i), 'db SELECT document_lines', '2')),
    span('30', 'db UPDATE documents', '2'),
  ],
  groups: [
    { fingerprint: '7b02aa', op: 'SELECT', table: 'documents', text: 'select * from "documents" where "id" = ?', count: 1, totalMs: 6.2, callers: [{ caller: 'core/document/repo.ts:112', count: 1 }], flags: [] },
    { fingerprint: 'a3f1bb', op: 'SELECT', table: 'document_lines', text: 'select * from "document_lines" where "document_id" = ?', count: 12, totalMs: 31.4, callers: [{ caller: 'modules/ban-hang/src/duyet.ts:48', count: 12 }], flags: ['duplicate', 'n1'] },
  ],
  actions: [{ spanId: '2', action: 'ban-hang.don.duyet', outcome: 'ok', authz: 'allowed', idempotency: 'new', durationMs: 180, sql: { count: 23, ms: 61 } }],
  cacheGroups: [{ cache: 'core.authz.extra-roles', hits: 4, misses: 1, stale: 0, errors: 0, loadMs: 3, keys: 1 }],
};
const summary = { traceId: T, root: detail.root, durationMs: 184, sqlCount: 23, sqlMs: 61, errors: 0, duplicateGroups: 1, n1Groups: 1, cacheReads: 5, cacheHits: 4 };

test('thanh: action · thời gian · SQL · trùng · đệm · lỗi; ô trùng chỉ khi có câu lặp', () => {
  const items = M.barItems(detail);
  assert.deepEqual(items.map((i) => i.key), ['root', 'time', 'sql', 'dup', 'cache', 'err']);
  assert.equal(items[0].value, 'ban-hang.don.duyet');
  assert.equal(items.find((i) => i.key === 'dup').value, '1 nhóm ×12');
  assert.equal(items.find((i) => i.key === 'cache').value, '4 trúng / 1 trượt');
  assert.equal(items.find((i) => i.key === 'err').tone, undefined);
  const clean = M.barItems({ ...detail, groups: [detail.groups[0]], duplicateGroups: 0, n1Groups: 0, errors: 2 });
  assert.ok(!clean.some((i) => i.key === 'dup'));
  assert.equal(clean.find((i) => i.key === 'err').tone, 'bad');
  assert.equal(M.httpStatus(detail), 200);
  assert.equal(M.fmtMs(4.8), '4,8 ms');
});

test('cây span gộp con cùng tên thành ×N; SQL câu lặp lên đầu; "Chỉ câu trùng" lọc đúng', () => {
  const tree = M.spanTree(detail.spans);
  assert.ok(tree.some((r) => r.name === 'db SELECT document_lines' && r.count === 12 && r.depth === 2));
  assert.equal(M.sqlRows(detail)[0].fingerprint, 'a3f1bb');
  assert.deepEqual(M.sqlRows(detail, true).map((g) => g.fingerprint), ['a3f1bb']);
  assert.deepEqual(M.tabBadges(detail).sql, { text: '23 · 1 trùng', tone: 'warn' });
});

test('◀ ▶: ◀ sang lượt cũ hơn, ▶ mới hơn, không vượt hai đầu', () => {
  const ids = ['c', 'b', 'a']; // mới nhất trước
  assert.equal(M.stepTrace(ids, 'c', -1), 'b');
  assert.equal(M.stepTrace(ids, 'a', -1), 'a');
  assert.equal(M.stepTrace(ids, 'b', 1), 'c');
  assert.equal(M.stepTrace(ids, 'c', 1), 'c');
  assert.equal(M.stepTrace(ids, 'gone', 1), 'c');
  assert.equal(M.stepTrace([], undefined, 1), undefined);
});

test('lỗi ⇒ trạng thái: NOT_READY = tắt (không vẽ), FORBIDDEN = không quyền, NOT_FOUND = lượt đã bị đẩy; luôn có mã + cách sửa + mục trợ giúp', () => {
  assert.equal(M.errorView({ code: 'NOT_READY' }).state, 'off');
  const f = M.errorView({ code: 'FORBIDDEN' });
  assert.equal(f.state, 'forbidden'); assert.equal(f.help, 'quyen.devtools');
  const g = M.errorView({ code: 'NOT_FOUND', message: 'trace x đã quá hạn' });
  assert.equal(g.state, 'error'); assert.equal(g.help, 'ban-soi.bo-dem'); assert.match(g.hint, /◀ ▶/);
  for (const e of [f, g, M.errorView({ code: 'INTERNAL_ERROR', requestId: 'req-1' })]) assert.ok(e.code && e.message && e.hint && e.help);
  assert.equal(M.panelState({ loading: true }), 'loading');
  assert.equal(M.panelState({ loading: false, traces: [] }), 'empty');
  assert.equal(M.panelState({ loading: false, error: { code: 'NOT_READY' } }), 'off');
});

test('vẽ: Bàn soi tắt ⇒ không có gì; có lượt ⇒ thanh đủ mục; bảng SQL tô vàng câu lặp; không quyền ⇒ khung không quyền', () => {
  const call = async () => { throw new Error('không gọi khi có initial'); };
  assert.equal(renderToStaticMarkup(h(InspectorBar, { call, initial: { enabled: false, traces: [] } })), '');
  assert.equal(renderToStaticMarkup(h(InspectorBar, { call, initial: { error: { code: 'NOT_READY' } } })), '');

  const bar = renderToStaticMarkup(h(InspectorBar, { call, initial: { traces: [summary], detail, mode: 'dev' } }));
  for (const s of ['Bàn soi', 'ban-hang.don.duyet', '184 ms', '23 câu', '1 nhóm ×12', '4 trúng / 1 trượt', 'df9de1e0…', '1 lượt gần nhất', 'INSPECTOR=dev']) assert.ok(bar.includes(s), s);
  assert.ok(!bar.includes('bz-ins-panel'), 'bảng đóng mặc định');

  const sqlTab = renderToStaticMarkup(h(InspectorBar, { call, initial: { traces: [summary], detail, open: true, tab: 'sql' } }));
  assert.match(sqlTab, /<tr class="bz-warn"><td data-l="Dấu câu" class="bz-mono">a3f1…/);
  assert.ok(sqlTab.includes('modules/ban-hang/src/duyet.ts:48'));

  const forbidden = renderToStaticMarkup(h(InspectorBar, { call, initial: { error: { code: 'FORBIDDEN' }, open: true } }));
  assert.ok(forbidden.includes('không có quyền') && forbidden.includes('Cần quyền devtools:read') && forbidden.includes('help=quyen.devtools'));

  const empty = renderToStaticMarkup(h(InspectorBar, { call, initial: { traces: [], open: true } }));
  assert.ok(empty.includes('Chưa có lượt nào') && empty.includes('Đọc lại'));

  // [2026-11-30 06:14 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 — ô Môi trường (#i1)
  const env = { openSilk: '0.7.1', app: 'open-cake 0.1.0', modules: [{ key: 'ban-hang', version: '0.3.1' }], lastMigration: '0011_platform_quy_tac_thong_bao.sql', tenant: 't-•••42' };
  const ov = renderToStaticMarkup(h(InspectorBar, { call, initial: { traces: [summary], detail, env, open: true, tab: 'overview' } }));
  for (const s of ['Môi trường', '@bizcity/platform 0.7.1', 'ban-hang 0.3.1', '0011_platform_quy_tac_thong_bao.sql', 't-•••42', 'devtools:read']) assert.ok(ov.includes(s), s);
  assert.ok(!renderToStaticMarkup(h(InspectorBar, { call, initial: { traces: [summary], detail, open: true } })).includes('Môi trường'), 'không có env ⇒ không có ô');

  const collapsed = renderToStaticMarkup(h(InspectorBar, { call, initial: { traces: [summary], detail, collapsed: true } }));
  assert.ok(collapsed.includes('bz-ins-collapsed') && collapsed.includes('⚠ 1') && !collapsed.includes('lượt gần nhất'));
});

test('CSS chỉ token, không mã hex (SC-UX-1); có bản điện thoại (Q-I5-4); khối chỉ gọi core.inspect.*', () => {
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(INSPECTOR_CSS));
  assert.match(INSPECTOR_CSS, /@media \(max-width:640px\)/);
  const src = readFileSync(new URL('../src/inspector-bar.tsx', import.meta.url), 'utf8');
  const ids = [...src.matchAll(/call\('([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(ids)].sort(), ['core.inspect.caches', 'core.inspect.links', 'core.inspect.trace', 'core.inspect.traces']);
  assert.ok(!/\bfetch\(/.test(src), 'không fetch riêng — chỉ qua call của app');
});

// [2026-12-02 03:22 PM Johnny Chu - Chu Hoàng Anh] Q-I-6 — thẻ Đệm: số của đơn vị này (lõi lọc), vùng dùng chung hiện "dùng chung" thay cỡ
test('thẻ Đệm: tiêu đề "Của đơn vị này"; vùng dùng chung (size null) ⇒ "dùng chung", vùng đơn vị ⇒ cỡ / trần', () => {
  const caches = [
    { name: 'core.authz.extra-roles', scope: 'tenant', size: 2, max: 1000, ttlMs: 300000, hits: 4, misses: 1, invalidatedBy: ['forgetRoles'], tenantView: true },
    { name: 'core.workflow.defs', scope: 'global', size: null, max: 1000, ttlMs: 300000, hits: 9, misses: 1, invalidatedBy: ['nạp lại tệp'], tenantView: true },
  ];
  const html = renderToStaticMarkup(h(InspectorBar, { call: async () => ({}), initial: { traces: [{ traceId: T, root: detail.root }], enabled: true, detail, open: true, tab: 'cache', caches } }));
  assert.match(html, /Của đơn vị này \(core\.inspect\.caches\)/);
  assert.ok(!/Toàn tiến trình/.test(html));
  assert.match(html, /core\.workflow\.defs<\/td><td[^>]*>global<\/td><td[^>]*><span title="[^"]*Vận hành">dùng chung<\/span>/);
  assert.match(html, /core\.authz\.extra-roles<\/td><td[^>]*>tenant<\/td><td[^>]*>2 \/ 1000<\/td>/);
});
