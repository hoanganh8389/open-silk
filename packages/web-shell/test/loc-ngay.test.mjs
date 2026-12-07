// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 12:58 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 5a — date-model (đọc / viết / chèn dấu / giới hạn / lịch / kỳ / nhớ kỳ) và filter-kit
//   (ô ngày, lịch tháng, DateRange, FilterLayout, CollapsibleFilter). Đã đối chiếu 766 ca với open-ketoan `lib/ngayNhap.ts` + `PERIOD_PRESETS` (0 khác, PR lát 5a).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const D = await import('../dist/date-model.js');
const K = await import('../dist/filter-kit.js');
const W = await import('../dist/index.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const noop = () => {};

test('đọc ngày: gõ đủ mới nhận khi đang gõ; rời ô nhận dạng gọn (năm 2 số, thiếu năm); lỗi là MÃ + tham số', () => {
  assert.deepEqual(D.parseDate('01122026'), { ok: true, value: '2026-12-01' });
  assert.deepEqual(D.parseDate('1.12.2026'), { ok: true, value: '2026-12-01' });
  assert.deepEqual(D.parseDate('1/12/26'), { ok: false, code: 'year_4' }, 'đang gõ: chưa nhận năm 2 số');
  assert.deepEqual(D.parseDate('1/12/26', { final: true }), { ok: true, value: '2026-12-01' });
  assert.deepEqual(D.parseDate('1/12', { final: true, today: '2027-03-03' }), { ok: true, value: '2027-12-01' });
  assert.deepEqual(D.parseDate('29/02/2023'), { ok: false, code: 'day_range', params: { month: '02', year: 2023, days: 28 } });
  assert.deepEqual(D.parseTime('8h30'), { ok: true, value: '08:30' });
  assert.deepEqual(D.parseTime('830', { final: true }), { ok: true, value: '08:30' });
  assert.deepEqual(D.parseTime('24:00'), { ok: false, code: 'hour_range' });
  assert.deepEqual(D.parseDateTime('011220260830'), { ok: true, value: '2026-12-01T08:30' }, 'gõ liền ddmmyyyyHHmm');
  assert.deepEqual(D.parseDateTime('01/12/2026', { final: true }), { ok: true, value: '2026-12-01T00:00' });
  assert.deepEqual(D.checkLimits('date', '2026-01-05', '2026-01-06'), { code: 'min', params: { v: '06/01/2026' } });
  assert.equal(D.checkLimits('datetime-local', '2026-01-05T10:00', '2026-01-05'), null, 'min chỉ có ngày ⇒ so phần ngày');
});

test('gõ tự chèn dấu, không chèn khi xoá; đủ hình; lịch 42 ô bắt đầu thứ Hai; cộng tháng giữ cuối tháng', () => {
  assert.equal(D.autoInsert('date', '0112202', '01122026'), '01/12/2026');
  assert.equal(D.autoInsert('date', '', '01'), '01/');
  assert.equal(D.autoInsert('date', '01/', '01'), '01', 'đang xoá ⇒ để nguyên');
  assert.equal(D.autoInsert('time', '', '0830'), '08:30');
  assert.equal(D.autoInsert('datetime-local', '', '01122026'), '01/12/2026 ');
  assert.equal(D.isComplete('date', '1/12/2026'), true);
  assert.equal(D.isComplete('date', '1/12/26'), false);
  const g = D.monthGrid(2026, 12);
  assert.equal(g.length, 42);
  assert.deepEqual(g[0], { iso: '2026-11-30', d: 30, inMonth: false }, '01/12/2026 là thứ Ba ⇒ ô đầu là thứ Hai 30/11');
  assert.equal(D.addMonths('2024-01-31', 1), '2024-02-29');
  assert.equal(D.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(K.stepTime('23:30', true, 1), '00:30', 'qua nửa đêm');
  assert.equal(K.stepTime('00:00', false, -1), '23:59');
  assert.equal(K.stepTime('', true, 1), '01:00');
});

test('kỳ chọn nhanh theo giờ máy truyền vào; presetOf; câu kỳ; nhớ kỳ trong chỗ nhớ truyền vào (khoá riêng từng app)', () => {
  const now = new Date(2026, 4, 20, 10); // 20/05/2026, thứ Tư
  assert.deepEqual(D.periodRange('this-week', now), ['2026-05-18', '2026-05-20']);
  assert.deepEqual(D.periodRange('last-month', now), ['2026-04-01', '2026-04-30']);
  assert.deepEqual(D.periodRange('full-quarter', now), ['2026-04-01', '2026-06-30']);
  assert.deepEqual(D.periodRange('last-quarter', new Date(2026, 1, 3)), ['2025-10-01', '2025-12-31'], 'quý trước của quý 1 ⇒ năm trước');
  assert.equal(D.presetOf('2026-04-01', '2026-06-30', now), 'full-quarter');
  assert.equal(D.presetOf('2026-04-02', '2026-06-30', now), '');
  assert.deepEqual(D.periodText('2026-11-01', '2026-11-30'), { key: 'month', params: { month: 11, year: 2026 } });
  assert.deepEqual(D.periodText('2026-10-01', '2026-12-31'), { key: 'quarter', params: { quarter: 4, year: 2026 } });
  assert.deepEqual(D.periodText('2026-01-01', '2026-12-31'), { key: 'year', params: { year: 2026 } });
  assert.deepEqual(D.periodText('2026-01-02', '2026-01-31'), { key: 'range', params: { from: '02/01/2026', to: '31/01/2026' } });
  const mem = new Map(); const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  D.rememberPeriod('2026-01-01', '2026-01-31', store, 'ketoan.period');
  assert.deepEqual(D.recallPeriod(store, 'ketoan.period'), { from: '2026-01-01', to: '2026-01-31' });
  assert.equal(D.recallPeriod(store), null, 'khoá mặc định của lõi khác khoá open-ketoan');
  mem.set('bizcity.period', '{"from":"x","to":"2026-01-01"}');
  assert.equal(D.recallPeriod(store), null, 'dữ liệu hỏng ⇒ bỏ qua');
  assert.equal(D.recallPeriod(null), null);
});

test('ô ngày: hiện dd/mm/yyyy, gợi ý dạng gõ, nút lịch (ô giờ không có, ô khoá không có), lớp theo kiểu', () => {
  assert.equal(html(h(K.DateInput, { value: '2026-12-01', name: 'ngay' })),
    '<span class="bz-date bz-date-date"><input name="ngay" type="text" inputMode="numeric" autoComplete="off" data-kind="date" placeholder="dd/mm/yyyy" aria-haspopup="dialog" aria-expanded="false" value="01/12/2026"/><button type="button" class="bz-date-btn" tabindex="-1" aria-label="Mở lịch (↓ / F4)" title="Mở lịch (↓ / F4)"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"></rect><path d="M16 2v4M8 2v4M3 10h18"></path></svg></button></span>');
  assert.equal(html(h(K.TimeInput, { value: '08:30:59' })), '<span class="bz-date bz-date-time"><input type="text" inputMode="numeric" autoComplete="off" data-kind="time" placeholder="hh:mm" value="08:30"/></span>');
  assert.match(html(h(K.DateTimeInput, { value: '2026-12-01T08:30', disabled: true, className: 'w' })), /^<span class="bz-date bz-date-datetime w"><input type="text" inputMode="numeric" autoComplete="off" data-kind="datetime-local" disabled=""[^>]*value="01\/12\/2026 08:30"\/><\/span>$/, 'khoá ⇒ không gợi ý, không nút lịch');
});

test('lịch tháng: tiêu đề tháng, thứ Hai đầu tuần, hôm nay / đang chọn / đang xem, ngày ngoài giới hạn khoá, Hôm nay + Xoá', () => {
  const out = html(h(K.Calendar, { view: '2026-12-10', setView: noop, pick: noop, min: '2026-12-02', selected: '2026-12-05', clearable: true, today: '2026-12-01' }));
  assert.match(out, /<span class="bz-cal-month">Tháng 12 \/ 2026<\/span>/);
  assert.match(out, /<thead><tr><th scope="col">T2<\/th>.*<th scope="col">CN<\/th><\/tr><\/thead>/);
  assert.equal((out.match(/role="gridcell"/g) ?? []).length, 42);
  assert.match(out, /<button type="button" tabindex="-1" disabled="" title="Hôm nay" class="bz-cal-today">1<\/button>/, 'hôm nay trước min ⇒ khoá');
  assert.match(out, /aria-selected="true"><button type="button" tabindex="-1" class="bz-cal-sel">5<\/button>/);
  assert.match(out, /class="bz-cal-view">10<\/button>/);
  assert.match(out, /<button type="button" tabindex="-1" disabled="" title="Hôm nay ngoài khoảng ngày cho phép của ô — chọn ngày khác trong lịch">Hôm nay<\/button><button type="button" tabindex="-1">Xoá<\/button>/);
  assert.ok(!/>Xoá</.test(html(h(K.Calendar, { view: '2026-12-10', setView: noop, pick: noop, selected: '', clearable: false, today: '2026-12-01' }))), 'ô bắt buộc ⇒ không Xoá');
});

test('DateRange: ô Kỳ chọn đúng kỳ khớp khoảng ngày, đủ 12 kỳ + Tuỳ chọn, hai ô ngày (đến ngày có min)', () => {
  const now = new Date(2026, 4, 20, 10);
  const out = html(h(K.DateRange, { from: '2026-04-01', to: '2026-04-30', onChange: noop, now, remember: false }));
  assert.match(out, /<label>Kỳ<\/label><select class="bz-period"><option value="">Tuỳ chọn<\/option>/);
  assert.match(out, /<option value="last-month" selected="">Tháng trước<\/option>/);
  assert.equal((out.match(/<option /g) ?? []).length, 13);
  assert.match(out, /<label>Từ ngày<\/label><span class="bz-date bz-date-date"><input[^>]*value="01\/04\/2026"/);
  assert.match(out, /<label>Đến ngày<\/label><span class="bz-date bz-date-date"><input[^>]*value="30\/04\/2026"/);
  assert.match(html(h(K.DateRange, { from: '2026-04-02', to: '2026-04-30', onChange: noop, now, remember: false })), /<option value="" selected="">Tuỳ chọn<\/option>/);
});

test('FilterLayout: bảng lọc + Tìm kiếm + In (mặc định / thay / bỏ), nút thu gọn khi không ghim, đóng sẵn; áp bản nháp dừng ở ô báo lỗi; CollapsibleFilter', () => {
  const out = html(h(K.FilterLayout, { filters: h('div', null, 'Ô LỌC'), side: h('b', null, 'Tổng') }, h('main', null, 'BẢNG')));
  assert.equal(out, '<div class="bz-fpane"><button type="button" class="bz-btn bz-btn-sm bz-fpane-toggle" aria-expanded="true">Ẩn bộ lọc</button><aside class="bz-fpane-panel" aria-label="Bảng lọc"><div class="bz-fpane-fields"><div>Ô LỌC</div></div><div class="bz-fpane-actions"><button type="button" class="bz-btn bz-btn-primary">Tìm kiếm</button><button type="button" class="bz-btn">In</button></div><div class="bz-fpane-side"><b>Tổng</b></div></aside><div class="bz-fpane-main"><main>BẢNG</main></div></div>');
  const pinned = html(h(K.FilterLayout, { filters: 'x', pinned: true, print: false }));
  assert.ok(!/bz-fpane-toggle|>In</.test(pinned));
  assert.match(html(h(K.FilterLayout, { filters: 'x', print: h('button', null, 'In mẫu 2') })), />Tìm kiếm<\/button><button>In mẫu 2<\/button>/);
  assert.match(html(h(K.FilterLayout, { filters: 'x', defaultOpen: false })), /^<div class="bz-fpane bz-fpane-closed"><button[^>]*aria-expanded="false">Bộ lọc<\/button><aside class="bz-fpane-panel" aria-label="Bảng lọc" hidden="">/);
  const ran = [];
  assert.equal(K.applyDrafts([() => { ran.push(1); }, () => { ran.push(2); return false; }, () => { ran.push(3); }]), false);
  assert.deepEqual(ran, [1, 2], 'ô thứ hai báo lỗi ⇒ dừng, không áp tiếp, không tải lại');
  assert.equal(K.applyDrafts([() => true, () => undefined]), true);
  assert.equal(html(h(K.CollapsibleFilter, { label: 'Chi nhánh', summary: 'Tất cả 5 chi nhánh' }, 'CÂY')),
    '<div class="bz-fold"><button type="button" class="bz-fold-row" aria-expanded="false" title="Bấm để chọn chi nhánh"><span class="bz-fold-label">Chi nhánh</span><span class="bz-fold-value">Tất cả 5 chi nhánh</span><span class="bz-fold-mark" aria-hidden="true">▾</span></button><div class="bz-fold-body" hidden="">CÂY</div></div>');
});

test('chữ theo ngôn ngữ (lỗi ngày, kỳ, câu kỳ, lịch); CSS chỉ token, có in + hẹp; ScreenStyles kèm filter-kit', async () => {
  const { shellT } = await import('../dist/i18n-core.js');
  const en = html(h(W.I18nProvider, { locale: 'en' }, h(K.DateRange, { from: '2026-04-01', to: '2026-04-30', onChange: noop, now: new Date(2026, 4, 20), remember: false }),
    h(K.FilterLayout, { filters: 'x' }), h(K.Calendar, { view: '2026-12-10', setView: noop, pick: noop, selected: '', clearable: true, today: '2026-12-01' })));
  for (const w of ['Period', 'Last month', 'From', 'To', 'Hide filters', 'Search', 'Print', '12 / 2026', '>Mo<', '>Su<', 'Today', 'Clear']) assert.ok(en.includes(w), `thiếu ${w}`);
  const p = D.periodText('2026-10-01', '2026-12-31');
  assert.equal(shellT(`period.text_${p.key}`, p.params), 'Quý 4 năm 2026');
  const r = D.parseDate('31/02/2026');
  assert.equal(shellT(`date.err_${r.code}`, r.params), 'Tháng 02/2026 có 28 ngày');
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|url\(/.test(K.FILTER_KIT_CSS), 'không mã màu cứng, không ảnh nhúng');
  const ui = await import('../dist/ui-kit.js');
  const used = new Set([...K.FILTER_KIT_CSS.matchAll(/var\(--([a-z0-9-]+)\)/g)].map((m) => m[1]));
  assert.deepEqual([...used].filter((x) => !ui.TOKEN_NAMES.includes(x)), [], 'token chưa khai');
  assert.match(K.FILTER_KIT_CSS, /@media print\{/);
  assert.match(html(h(K.FilterKitStyles)), /^<style data-bz="filter-kit">/);
  const { ScreenStyles } = await import('../dist/screen-css.js');
  assert.match(html(h(ScreenStyles)), /<style data-bz="filter-kit">/);
});
