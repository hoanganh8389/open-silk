// [2026-12-09 08:24 PM Johnny Chu - Chu Hoàng Anh] S003-15c — ô "Kỳ" của bộ lọc ngày (mockup f16): khoảng ngày của từng kỳ, nhận ra kỳ từ giá trị,
//   vẽ trong sheet "Tất cả bộ lọc", và chạy thật qua HTTP — khoảng của kỳ được lõi nhận và lọc đúng.
// [2026-12-09 08:59 PM Johnny Chu - Chu Hoàng Anh] S003-15e — ô Kỳ dùng bộ kỳ của lõi (date-model, cùng bộ open-ketoan, cùng chữ period.* với DateRange);
//   khoảng của từng kỳ đã có test ở loc-ngay.test.mjs ⇒ ở đây chỉ kiểm phần nháp "từ..đến", vẽ và HTTP.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_ky_loc');
const M = await import('../dist/model.js');
const D = await import('../dist/date-model.js');
const W = await import('../dist/index.js');
const { FilterSheet } = await import('../dist/components.js');
const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
const d = (s) => { const [y, m, n] = s.split('-').map(Number); return new Date(y, m - 1, n, 15, 30); };

test('nháp "từ..đến" ⇄ kỳ của lõi: khớp đủ hai đầu ⇒ mã kỳ; rỗng / thiếu đầu / gõ tay ⇒ "" (Tuỳ chọn)', () => {
  const t = d('2026-11-28');
  assert.equal(M.draftPreset('2026-11-01..2026-11-28', t), 'this-month');
  assert.equal(M.draftPreset(' 2026-10-01 .. 2026-10-31 ', t), 'last-month', 'cắt khoảng trắng');
  assert.equal(M.draftPreset('2026-11-28..2026-11-28', t), 'today');
  for (const v of ['', '..', '2026-11-01..', '..2026-11-28', '2026-11-02..2026-11-28']) assert.equal(M.draftPreset(v, t), '', v);
  for (const k of D.PERIOD_KEYS) assert.equal(M.draftPreset(M.draftOfPreset(k, t), t) !== '', true, `${k} đọc lại được`);
  assert.equal(M.draftOfPreset('full-quarter', t), '2026-10-01..2026-12-31');
  assert.equal(M.draftOfPreset('', t), null, '"Tuỳ chọn" ⇒ giữ ngày đang gõ');
  assert.equal(M.draftOfPreset('toString', t), null, 'mã lạ không gọi vào thuộc tính của mảng');
  assert.deepEqual([['date', 'between'], ['date', 'gte'], ['datetime', 'between'], ['text', 'between']].map(([type, op]) => M.hasPeriod({ type, op })), [true, false, false, false]);
});

test('một bộ kỳ: không còn period-model / chữ filter.period.* trùng; mọi kỳ có chữ period.* ở vi và en', () => {
  for (const n of ['PERIODS', 'periodPick', 'periodOf', 'periodValue']) assert.equal(n in W, false, `${n} đã bỏ`);
  for (const lang of ['vi', 'en']) {
    assert.deepEqual(Object.keys(SHELL_MESSAGES[lang]).filter((k) => k.startsWith('filter.period')), ['filter.period_of']);
    for (const k of [...D.PERIOD_KEYS.map((x) => x.replace(/-/g, '_')), 'custom']) assert.ok(SHELL_MESSAGES[lang][`period.${k}`], `${lang} period.${k}`);
  }
});

const meta = { key: 'm', entity: 'e', class: 'record', label: 'Tài sản', views: ['list'],
  list: { action: 'e.list', columns: [], search: [], defaultSort: [], archived: false, filters: [
    { name: 'ngay', label: 'Ngày mua', type: 'date', ops: ['eq', 'gte', 'lte', 'between', 'null'] },
    { name: 'luu', label: 'Lưu trữ lúc', type: 'datetime', ops: ['between'] },
  ] }, form: null, detail: null, actions: [], bulk: [], import: null, export: null };
const sheet = (filters) => renderToStaticMarkup(h(FilterSheet, { meta, st: { q: '', filters, sort: [], cursor: '' }, onApply: () => {}, onClose: () => {}, today: d('2026-11-28') }));

test('vẽ: ô "Kỳ" đứng trước Từ / Đến của bộ lọc ngày, chọn đúng kỳ đang lọc, đủ 12 kỳ của lõi; datetime không có ô kỳ', () => {
  const html = sheet([{ field: 'ngay', op: 'between', value: '2026-11-01..2026-11-28' }]);
  assert.match(html, /<span class="bz-flt-range"><select class="bz-flt-period" data-period="this-month" aria-label="Kỳ của Ngày mua"><option value="">Tuỳ chọn<\/option><option value="today">Hôm nay<\/option>/);
  assert.match(html, /<option value="this-month" selected="">Đầu tháng đến nay<\/option><option value="full-month">Cả tháng này<\/option>/);
  assert.equal((html.match(/class="bz-flt-period"[^]*?<\/select>/)[0].match(/<option /g) || []).length, 13, 'Tuỳ chọn + 12 kỳ');
  assert.match(html, /<option value="last-year">Năm trước<\/option><\/select><input id="bz-flt-ngay" type="date" aria-label="Ngày mua từ" value="2026-11-01"/);
  assert.ok(!/Kỳ của Lưu trữ lúc/.test(html), 'datetime: "đến ngày" cắt ngày cuối ⇒ không có ô kỳ');
  assert.match(sheet([]), /data-period="custom"[^>]*><option value="" selected="">Tuỳ chọn/, 'chưa lọc ⇒ Tuỳ chọn');
  assert.match(sheet([{ field: 'ngay', op: 'gte', value: '2026-11-02' }]), /data-period="custom"/, 'một đầu ⇒ Tuỳ chọn');
  assert.ok(!/bz-flt-period/.test(sheet([{ field: 'ngay', op: 'eq', value: '2026-11-02' }])), 'phép "bằng" ⇒ không có ô kỳ');
});

const built = url ? await (async () => { const { buildViDuApp } = await import('../../../examples/app.mjs'); return buildViDuApp(); })() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

test('qua HTTP: chọn "Đầu tháng đến nay" / "Tháng trước" / "Hôm nay" ⇒ lõi nhận khoảng và lọc đúng ngày (gồm hai đầu)', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const fv = async (u, i = {}) => { const r = await built.app.inject({ method: i.method ?? 'GET', url: u, headers: i.headers, payload: i.body }); return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() }; };
  const call = createHttpCall(built.routes, { fetch: fv, headers: () => ({ 'x-api-key': built.key }) });
  for (const [code, tu_ngay] of [['DN-0911', '2026-05-01'], ['DN-0912', '2026-05-15'], ['DN-0913', '2026-04-30'], ['DN-0914', '2026-04-01'], ['DN-0915', '2026-03-31']]) {
    await call('vidu.don-nghi.create', { code, nhan_vien: 'Lan', loai: 'phep-nam', tu_ngay, den_ngay: tu_ngay, so_ngay: '1' });
  }
  const man = (await call('core.meta.screens', { key: 'vidu.don-nghi' })).screens[0];
  const st = M.parseListUrl('', man);
  const row = M.filterDraft(man, st).find((r) => r.name === 'tu_ngay');
  assert.ok(row && M.hasPeriod(row), 'app mẫu: "Từ ngày" là bộ lọc ngày "trong khoảng" ⇒ có ô kỳ');
  const pick = async (k) => {
    const next = M.applyFilterDraft(st, M.filterDraft(man, st).map((r) => (r.name === 'tu_ngay' ? { ...r, value: M.draftOfPreset(k, d('2026-05-15')) } : r)));
    assert.deepEqual(M.parseListUrl(M.listUrl(next), man).dropped, [], 'URL đọc lại không bỏ khoá');
    const r = await call(man.list.action, { ...man.list.fixed, ...M.listInput(next) });
    return r.data.map((x) => x.code).filter((c) => c.startsWith('DN-091')).sort();
  };
  assert.deepEqual(await pick('this-month'), ['DN-0911', 'DN-0912']);
  assert.deepEqual(await pick('last-month'), ['DN-0913', 'DN-0914']);
  assert.deepEqual(await pick('today'), ['DN-0912']);
});
