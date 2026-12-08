// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 11:36 PM Johnny Chu - Chu Hoàng Anh] S003-20b — ô Ctrl K: khớp đúng mã / số chứng từ / tên lên đầu (trong nhóm và giữa các nhóm), so không dấu / hoa thường /
//   khoảng trắng / gạch; bằng điểm giữ thứ tự lõi; không bỏ kết quả. Ca HTTP thật: lõi trả "Hoa Lan" trước "Lan" (sắp theo mã), màn đưa "Lan" lên đầu.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_khop_dung');
const R = await import('../dist/record-search-model.js');
const { shellT: t } = await import('../dist/i18n-core.js');
const hit = (title, subtitle = null) => ({ title, subtitle });

test('matchRank: 3 khớp đúng (tên hoặc dòng phụ), 2 bắt đầu bằng, 1 còn lại; không dấu, không hoa thường, bỏ khoảng trắng / gạch / chấm / gạch chéo', () => {
  assert.equal(R.matchRank(hit('PT-0012', 'Thu tiền'), 'pt 0012'), 3);
  assert.equal(R.matchRank(hit('Thu tiền', 'PT-0012'), 'PT0012'), 3, 'dòng phụ cũng tính');
  assert.equal(R.matchRank(hit('Đặng Lan'), 'dang lan'), 3, 'không dấu, đ ⇒ d');
  assert.equal(R.matchRank(hit('HĐ/2026.07'), 'hd 2026 07'), 3);
  assert.equal(R.matchRank(hit('PT-00120'), 'PT-0012'), 2);
  assert.equal(R.matchRank(hit('Thu', 'PT-00120'), 'pt0012'), 2);
  assert.equal(R.matchRank(hit('Hoa Lan'), 'lan'), 1);
  assert.equal(R.matchRank(hit('Lan'), '  '), 1, 'chữ tìm rỗng ⇒ không xếp');
  assert.equal(R.matchRank(hit('', null), 'x'), 1);
});

const G = (source, titles) => ({ source, label: source, more: false, hits: titles.map((x, i) => ({ key: `${source}#${i}`, source, id: String(i), title: x, subtitle: null, href: `/${source}/${i}` })) });

test('rankGroups: trong nhóm khớp đúng ⇒ bắt đầu bằng ⇒ còn lại, bằng điểm giữ thứ tự lõi; nhóm có khớp cao hơn lên trước; không bỏ, không đổi gì khác', () => {
  const groups = [G('kh', ['Hoa Lan', 'Lan Anh', 'Mai Lan']), G('nv', ['Hoa Lan', 'Lan'])];
  const out = R.rankGroups(groups, 'Lan');
  assert.deepEqual(out.map((g) => g.source), ['nv', 'kh'], 'nhóm có khớp đúng lên đầu');
  assert.deepEqual(out[0].hits.map((h) => h.title), ['Lan', 'Hoa Lan']);
  assert.deepEqual(out[1].hits.map((h) => h.title), ['Lan Anh', 'Hoa Lan', 'Mai Lan'], 'bắt đầu bằng lên trước, hai dòng còn lại giữ thứ tự lõi');
  assert.deepEqual(groups[0].hits.map((h) => h.title), ['Hoa Lan', 'Lan Anh', 'Mai Lan'], 'không sửa đầu vào');
  const same = R.rankGroups([G('a', ['x1', 'x2']), G('b', ['y1'])], 'zz');
  assert.deepEqual(same.map((g) => [g.source, g.hits.map((h) => h.title)]), [['a', ['x1', 'x2']], ['b', ['y1']]], 'không ai khớp ⇒ giữ nguyên thứ tự');
  assert.deepEqual(R.rankGroups([G('a', ['x']), G('b', ['xy'])], 'xy').map((g) => g.source), ['b', 'a']);
  assert.deepEqual(R.rankGroups([], 'x'), []);
  const tie = R.rankGroups([G('a', ['lan']), G('b', ['Lan'])], 'LAN');
  assert.deepEqual(tie.map((g) => g.source), ['a', 'b'], 'bằng điểm giữ thứ tự nhóm của lõi');
});

test('runRecordSearch xếp hạng theo đúng chữ đã gõ', async () => {
  const r = await R.runRecordSearch(async () => ({ groups: [
    { source: 'kh', label: 'Khách', more: false, items: [{ id: '1', title: 'Hoa Lan', subtitle: null, route: '/k/1' }] },
    { source: 'ct', label: 'Chứng từ', more: false, items: [{ id: '9', title: 'PT-00120', subtitle: 'Thu', route: '/c/9' }, { id: '8', title: 'PT-0012', subtitle: 'Thu', route: '/c/8' }] },
  ] }), ' pt-0012 ', t);
  assert.deepEqual(r.groups.map((g) => g.source), ['ct', 'kh']);
  assert.deepEqual(r.groups[0].hits.map((h) => h.id), ['8', '9']);
  assert.deepEqual(R.navOrder([], r.groups)[0], '/c/8', 'Enter ngay ⇒ mở đúng số chứng từ đã gõ');
});

const { SEARCH_ACTIONS } = url ? await import('../../platform/dist/core/search.js') : {};
const { buildViDuApp } = url ? await import('../../../examples/app.mjs') : {};
const { createHttpCall } = await import('../dist/action-client.js');
const built = url ? await buildViDuApp({ extraActions: [...SEARCH_ACTIONS] }) : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP (app mẫu): lõi trả theo mã ("Hoa Lan" NV-821 trước "Lan" NV-822); màn đưa "Lan" khớp đúng lên đầu; gõ mã có khoảng trắng vẫn khớp đúng', { skip }, async () => {
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  await call('vidu.nhan-vien.create', { code: 'NV-821', name: 'Hoa Lan' });
  const lan = await call('vidu.nhan-vien.create', { code: 'NV-822', name: 'Lan' });
  const raw = await call('core.search.query', { q: 'Lan', limit: 5 });
  assert.deepEqual(raw.groups.find((g) => g.source === 'vidu.nhan-vien.list').items.map((x) => x.title), ['Hoa Lan', 'Lan'], 'thứ tự của lõi (theo mã)');
  const r = await R.runRecordSearch(call, 'Lan', t);
  assert.deepEqual(r.groups.find((g) => g.source === 'vidu.nhan-vien.list').hits.map((x) => [x.title, x.id]), [['Lan', String(lan.id)], ['Hoa Lan', r.groups.find((g) => g.source === 'vidu.nhan-vien.list').hits[1].id]]);
  const byCode = await R.runRecordSearch(call, 'NV-822', t);
  const g = byCode.groups.find((x) => x.source === 'vidu.nhan-vien.list');
  assert.equal(g.hits[0].subtitle, 'NV-822');
  assert.equal(R.matchRank(g.hits[0], 'nv 822'), 3);
});
