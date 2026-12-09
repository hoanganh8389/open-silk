// [2026-12-09 08:24 PM Johnny Chu - Chu Hoàng Anh] S003-15c — ô "Kỳ" của bộ lọc ngày (mockup f16): khoảng ngày của từng kỳ, nhận ra kỳ từ giá trị,
//   vẽ trong sheet "Tất cả bộ lọc", và chạy thật qua HTTP — khoảng của kỳ được lõi nhận và lọc đúng.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_ky_loc');
const P = await import('../dist/period-model.js');
const M = await import('../dist/model.js');
const { FilterSheet } = await import('../dist/components.js');
const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
const d = (s) => { const [y, m, n] = s.split('-').map(Number); return new Date(y, m - 1, n, 15, 30); };
const all = (today) => Object.fromEntries(P.PERIODS.map((p) => [p, P.periodValue(p, d(today))]));

test('khoảng của từng kỳ — thứ Bảy 28/11/2026 (tuần từ thứ Hai, quý theo năm)', () => {
  assert.deepEqual(all('2026-11-28'), {
    today: '2026-11-28..2026-11-28', yesterday: '2026-11-27..2026-11-27', this_week: '2026-11-23..2026-11-28', last_7: '2026-11-22..2026-11-28',
    mtd: '2026-11-01..2026-11-28', last_month: '2026-10-01..2026-10-31', qtd: '2026-10-01..2026-11-28', last_quarter: '2026-07-01..2026-09-30',
    ytd: '2026-01-01..2026-11-28', last_year: '2025-01-01..2025-12-31',
  });
});

test('biên: Chủ nhật thuộc tuần từ thứ Hai trước đó; đầu năm lùi sang năm cũ; tháng trước ngắn / nhuận', () => {
  assert.equal(P.periodValue('this_week', d('2026-11-29')), '2026-11-23..2026-11-29', 'Chủ nhật');
  assert.equal(P.periodValue('this_week', d('2026-11-23')), '2026-11-23..2026-11-23', 'thứ Hai');
  const jan = all('2027-01-01');
  assert.equal(jan.yesterday, '2026-12-31..2026-12-31');
  assert.equal(jan.last_month, '2026-12-01..2026-12-31');
  assert.equal(jan.last_quarter, '2026-10-01..2026-12-31');
  assert.equal(jan.qtd, '2027-01-01..2027-01-01');
  assert.equal(jan.last_7, '2026-12-26..2027-01-01');
  assert.equal(P.periodValue('last_month', d('2027-03-31')), '2027-02-01..2027-02-28');
  assert.equal(P.periodValue('last_month', d('2028-03-31')), '2028-02-01..2028-02-29', 'năm nhuận');
  assert.equal(P.periodValue('last_quarter', d('2026-05-15')), '2026-01-01..2026-03-31');
  assert.equal(P.isoDay(new Date(2026, 0, 5, 23, 59)), '2026-01-05', 'ngày theo giờ máy, không đổi sang UTC');
});

test('nhận ra kỳ: rỗng ⇒ "" · khớp ⇒ mã kỳ (kỳ trước thắng khi trùng) · khác ⇒ custom; chỉ ngày + "trong khoảng"', () => {
  const t = d('2026-11-23'); // thứ Hai: hôm nay = đầu tuần
  assert.equal(P.periodOf('', t), '');
  assert.equal(P.periodOf('..', t), '');
  assert.equal(P.periodOf('2026-11-23..2026-11-23', t), 'today');
  assert.equal(P.periodOf(' 2026-11-01..2026-11-23 ', t), 'mtd');
  assert.equal(P.periodOf('2026-11-01..', t), 'custom');
  assert.equal(P.periodOf('2026-11-02..2026-11-23', t), 'custom');
  assert.deepEqual([['date', 'between'], ['date', 'gte'], ['datetime', 'between'], ['text', 'between']].map(([type, op]) => P.hasPeriod({ type, op })), [true, false, false, false]);
});

test('mọi kỳ có chữ ở cả vi và en', () => {
  for (const lang of ['vi', 'en']) for (const k of [...P.PERIODS, 'custom']) assert.ok(SHELL_MESSAGES[lang][`filter.period.${k}`], `${lang} filter.period.${k}`);
});

const meta = { key: 'm', entity: 'e', class: 'record', label: 'Tài sản', views: ['list'],
  list: { action: 'e.list', columns: [], search: [], defaultSort: [], archived: false, filters: [
    { name: 'ngay', label: 'Ngày mua', type: 'date', ops: ['eq', 'gte', 'lte', 'between', 'null'] },
    { name: 'luu', label: 'Lưu trữ lúc', type: 'datetime', ops: ['between'] },
  ] }, form: null, detail: null, actions: [], bulk: [], import: null, export: null };
const sheet = (filters) => renderToStaticMarkup(h(FilterSheet, { meta, st: { q: '', filters, sort: [], cursor: '' }, onApply: () => {}, onClose: () => {}, today: d('2026-11-28') }));

test('vẽ: ô "Kỳ" đứng trước Từ / Đến của bộ lọc ngày, chọn đúng kỳ đang lọc; datetime không có ô kỳ', () => {
  const html = sheet([{ field: 'ngay', op: 'between', value: '2026-11-01..2026-11-28' }]);
  assert.match(html, /<span class="bz-flt-range"><select class="bz-flt-period" data-period="mtd" aria-label="Kỳ của Ngày mua"><option value="">— Kỳ —<\/option><option value="today">Hôm nay<\/option>/);
  assert.match(html, /<option value="mtd" selected="">Đầu tháng đến nay<\/option>/);
  assert.match(html, /<option value="custom">Tuỳ chọn<\/option><\/select><input id="bz-flt-ngay" type="date" aria-label="Ngày mua từ" value="2026-11-01"/);
  assert.ok(!/Kỳ của Lưu trữ lúc/.test(html), 'datetime: "đến ngày" cắt ngày cuối ⇒ không có ô kỳ');
  assert.match(sheet([]), /data-period="none"/, 'chưa lọc ⇒ "— Kỳ —"');
  assert.match(sheet([{ field: 'ngay', op: 'gte', value: '2026-11-02' }]), /data-period="custom"[^]*<option value="custom" selected="">Tuỳ chọn/, 'một đầu ⇒ Tuỳ chọn');
  assert.ok(!/bz-flt-period/.test(sheet([{ field: 'ngay', op: 'eq', value: '2026-11-02' }])), 'phép "bằng" ⇒ không có ô kỳ');
});

const built = url ? await (async () => { const { buildViDuApp } = await import('../../../examples/app.mjs'); return buildViDuApp(); })() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

test('qua HTTP: chọn "Đầu tháng đến nay" / "Tháng trước" ⇒ lõi nhận khoảng và lọc đúng ngày (gồm hai đầu)', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const fv = async (u, i = {}) => { const r = await built.app.inject({ method: i.method ?? 'GET', url: u, headers: i.headers, payload: i.body }); return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() }; };
  const call = createHttpCall(built.routes, { fetch: fv, headers: () => ({ 'x-api-key': built.key }) });
  for (const [code, tu_ngay] of [['DN-0911', '2026-05-01'], ['DN-0912', '2026-05-15'], ['DN-0913', '2026-04-30'], ['DN-0914', '2026-04-01'], ['DN-0915', '2026-03-31']]) {
    await call('vidu.don-nghi.create', { code, nhan_vien: 'Lan', loai: 'phep-nam', tu_ngay, den_ngay: tu_ngay, so_ngay: '1' });
  }
  const man = (await call('core.meta.screens', { key: 'vidu.don-nghi' })).screens[0];
  const st = M.parseListUrl('', man);
  const row = M.filterDraft(man, st).find((r) => r.name === 'tu_ngay');
  assert.ok(row && P.hasPeriod(row), 'app mẫu: "Từ ngày" là bộ lọc ngày "trong khoảng" ⇒ có ô kỳ');
  const pick = async (p) => {
    const next = M.applyFilterDraft(st, M.filterDraft(man, st).map((r) => (r.name === 'tu_ngay' ? { ...r, value: P.periodValue(p, d('2026-05-15')) } : r)));
    assert.deepEqual(M.parseListUrl(M.listUrl(next), man).dropped, [], 'URL đọc lại không bỏ khoá');
    const r = await call(man.list.action, { ...man.list.fixed, ...M.listInput(next) });
    return r.data.map((x) => x.code).filter((c) => c.startsWith('DN-091')).sort();
  };
  assert.deepEqual(await pick('mtd'), ['DN-0911', 'DN-0912']);
  assert.deepEqual(await pick('last_month'), ['DN-0913', 'DN-0914']);
  assert.deepEqual(await pick('today'), ['DN-0912']);
});

test('đổi ô "Kỳ": chọn kỳ ⇒ điền khoảng; "— Kỳ —" ⇒ bỏ lọc; "Tuỳ chọn" / mã lạ ⇒ giữ ngày đang gõ', () => {
  const t = d('2026-11-28');
  assert.equal(P.periodPick('last_month', t), '2026-10-01..2026-10-31');
  assert.equal(P.periodPick('', t), '');
  assert.equal(P.periodPick('custom', t), null);
  assert.equal(P.periodPick('toString', t), null, 'mã lạ không gọi vào thuộc tính của mảng');
});
