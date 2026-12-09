// [2026-12-08 11:48 PM Johnny Chu - Chu Hoàng Anh] S006-I5-4 — mở Bàn soi ở đúng một lượt từ ngoài: ?soi=<traceId>&soi_the=<thẻ>, openInspector, chân trang chung gắn sẵn thanh
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

process.env.DATABASE_URL ??= 'postgres://x@localhost/x';
process.env.NODE_ENV = 'test';
const M = await import('../dist/inspector-model.js');
const B = await import('../dist/inspector-bar.js');
const { OpenSilkFooter } = await import('../dist/footer.js');

const TID = 'df9de1e0a1b2c3d4e5f60718293a4b5c';

test('readSoi: nhận mã lượt hex 8…64 + thẻ hợp lệ; bỏ giá trị lạ (không tin URL)', () => {
  assert.deepEqual(M.readSoi(`?soi=${TID.toUpperCase()}&soi_the=errors`), { traceId: TID, tab: 'errors' });
  assert.deepEqual(M.readSoi('?soi=abc'), {});
  assert.deepEqual(M.readSoi(`?soi=${TID}&soi_the=<script>`), { traceId: TID });
  assert.deepEqual(M.readSoi('?soi=javascript:alert(1)'), {});
  assert.deepEqual(M.readSoi(''), {});
});

test('soiHref: đặt / gỡ tham số, giữ tham số khác và hash; tương đối (không ra domain)', () => {
  assert.equal(M.soiHref('https://app.vn/don?plugin=ban-hang#/x', TID, 'sql'), `/don?plugin=ban-hang&soi=${TID}&soi_the=sql#/x`);
  assert.equal(M.soiHref(`https://app.vn/don?soi=${TID}&soi_the=sql&a=1`), '/don?a=1');
  assert.equal(M.soiHref('https://app.vn/don', 'khong-phai-hex'), '/don');
  assert.equal(M.soiHref('/don?a=1', TID), `/don?a=1&soi=${TID}`);
});

test('autoTab: lượt có lỗi ⇒ thẻ Lỗi (#i3); không ⇒ Tổng quan (#i1)', () => {
  assert.equal(M.autoTab({ traceId: TID, spans: [{ spanId: '1', name: 'db', startMs: 0, durationMs: 1, error: true }] }), 'errors');
  assert.equal(M.autoTab({ traceId: TID, errors: 1 }), 'errors');
  assert.equal(M.autoTab({ traceId: TID, spans: [] }), 'overview');
});

test('openInspector: đẩy lịch sử với ?soi= và báo thanh đọc lại; inspectorHref cho thẻ <a>', () => {
  const pushed = []; const events = [];
  const saved = { location: globalThis.location, history: globalThis.history, dispatchEvent: globalThis.dispatchEvent };
  globalThis.location = { href: 'https://app.vn/chung-tu?plugin=ke-toan', search: '?plugin=ke-toan' };
  globalThis.history = { state: null, pushState: (_s, _t, url) => pushed.push(url) };
  globalThis.dispatchEvent = (e) => { events.push(e.type); return true; };
  try {
    B.openInspector(TID, 'errors');
    assert.deepEqual(pushed, [`/chung-tu?plugin=ke-toan&soi=${TID}&soi_the=errors`]);
    assert.deepEqual(events, [M.SOI_EVENT]);
    assert.equal(B.inspectorHref(TID), `/chung-tu?plugin=ke-toan&soi=${TID}`);
  } finally { Object.assign(globalThis, saved); }
});

test('chân trang chung: vẽ máy chủ vẫn bắt đầu bằng <footer> (thanh chỉ hiện ở trình duyệt, khi có quyền); inspector=false thì không gắn', () => {
  const out = renderToStaticMarkup(h(OpenSilkFooter, { call: async () => ({}), initial: { openSilk: { version: '0.8.0' } } }));
  assert.match(out, /^<footer class="bz-footer"/);
  assert.ok(!out.includes('bz-ins'), 'chưa giữ quyền vẽ ⇒ không có thanh trong HTML máy chủ');
  const off = renderToStaticMarkup(h(OpenSilkFooter, { call: async () => ({}), initial: { openSilk: { version: '0.8.0' } }, inspector: false }));
  assert.match(off, /^<footer class="bz-footer"/);
});
