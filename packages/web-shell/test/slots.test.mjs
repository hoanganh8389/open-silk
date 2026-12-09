// [2026-11-30 06:50 PM Johnny Chu - Chu Hoàng Anh] S007-V-6 + V-4 — khe mở rộng: ổn định qua phiên bản, thứ tự xác định, xung đột báo lỗi, không lách cổng kiểm, không chèn HTML thô
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const S = await import('../dist/slots.js');
const { ListScreen, DetailScreen, FormSheet } = await import('../dist/components.js');
const { registerInspectorBar } = await import('../dist/inspector-bar.js');
const lock = JSON.parse(readFileSync(new URL('../slots.lock.json', import.meta.url), 'utf8'));
const moi = () => new S.SlotRegistry();
const ma = (fn) => { try { fn(); } catch (e) { return e.code; } return 'không lỗi'; };

test('nâng bản vẫn còn khe: mọi khe đã công bố (slots.lock.json) vẫn công khai; khe lạ không công khai', () => {
  for (const s of lock.shell) assert.ok(S.isPublicSlot(s.slot), s.slot);
  for (const s of lock.screen) assert.ok(S.isPublicSlot(S.slotId(s.view, 'san-pham', s.position)), `${s.view}:${s.position}`);
  // khe hiện có mà chưa ghi khoá ⇒ phải ghi (khoá = danh sách công bố đầy đủ)
  assert.deepEqual([...S.SHELL_SLOTS].sort(), lock.shell.map((s) => s.slot).sort());
  assert.deepEqual(Object.entries(S.SCREEN_SLOT_POSITIONS).flatMap(([v, ps]) => ps.map((p) => `${v}:${p}`)).sort(), lock.screen.map((s) => `${s.view}:${s.position}`).sort());
  for (const bad of ['list:san-pham:giua', 'shell:sidebar', 'grid:san-pham:toolbar-trailing', 'list:San_Pham:before-table', 'list:a:before-table:x']) assert.equal(S.isPublicSlot(bad), false, bad);
  assert.deepEqual(S.screenSlots({ key: 'don-nghi', views: ['list', 'detail'] }), ['list:don-nghi:toolbar-trailing', 'list:don-nghi:before-table', 'detail:don-nghi:header-trailing', 'detail:don-nghi:after-info']);
});

test('thứ tự xác định: priority tăng dần, bằng nhau theo mã — không phụ thuộc thứ tự đăng ký', () => {
  const mk = (order) => {
    const r = moi();
    const w = { b: { id: 'm.b', priority: 50 }, a: { id: 'm.a', priority: 50 }, z: { id: 'm.z', priority: 10 }, d: { id: 'm.d' } };
    for (const k of order) r.register({ ...w[k], slot: 'shell:footer:before', render: () => k });
    return r.widgetsFor('shell:footer:before').map((x) => x.id);
  };
  assert.deepEqual(mk(['a', 'b', 'z', 'd']), ['m.z', 'm.a', 'm.b', 'm.d']);
  assert.deepEqual(mk(['d', 'z', 'b', 'a']), ['m.z', 'm.a', 'm.b', 'm.d']);
});

test('xung đột báo lỗi: mã sai khuôn, khe lạ, trùng mã, hai khối cùng thay một khối, thay khối không cho thay', () => {
  const r = moi();
  assert.equal(ma(() => r.register({ id: 'khong-module', slot: 'shell:footer:before', render: () => null })), 'SLOT_ID');
  assert.equal(ma(() => r.register({ id: 'm.x', slot: 'list:a:giua', render: () => null })), 'SLOT_UNKNOWN');
  r.register({ id: 'm.goc', slot: 'shell:header:trailing', overridable: true, render: () => 'gốc' });
  assert.equal(ma(() => r.register({ id: 'm.goc', slot: 'shell:header:trailing', render: () => null })), 'SLOT_DUPLICATE');
  r.register({ id: 'n.thay1', slot: 'shell:header:trailing', replaces: 'm.goc', render: () => 'thay 1' });
  r.register({ id: 'p.thay2', slot: 'shell:header:trailing', replaces: 'm.goc', render: () => 'thay 2' });
  assert.equal(ma(() => r.widgetsFor('shell:header:trailing')), 'SLOT_CONFLICT');
  assert.equal(ma(() => r.check()), 'SLOT_CONFLICT');
  // khe xung đột ⇒ ô lỗi có mã, KHÔNG chọn bừa một khối
  const out = renderToStaticMarkup(h(S.Slot, { name: 'shell:header:trailing', registry: r }));
  assert.match(out, /SLOT_CONFLICT/);
  assert.ok(!out.includes('thay 1') && !out.includes('thay 2'));

  const r2 = moi();
  r2.register({ id: 'm.cung', slot: 'shell:header:trailing', render: () => 'cứng' });
  r2.register({ id: 'n.thay', slot: 'shell:header:trailing', replaces: 'm.cung', render: () => 'thay' });
  assert.equal(ma(() => r2.check()), 'SLOT_REPLACE');
});

test('lớp phủ có giới hạn (V-4): thay được khối cho thay; KHÔNG thay / tắt được khối cổng kiểm', () => {
  const r = moi();
  r.register({ id: 'm.goc', slot: 'shell:header:trailing', overridable: true, render: () => 'gốc' });
  r.register({ id: 'n.thay', slot: 'shell:header:trailing', replaces: 'm.goc', render: () => 'mới' });
  assert.deepEqual(r.widgetsFor('shell:header:trailing').map((w) => w.id), ['n.thay']);

  const g = moi();
  g.register({ id: 'core.xac-nhan', slot: 'detail:don-nghi:header-trailing', guard: true, overridable: true, render: () => 'cổng' });
  g.register({ id: 'x.lach', slot: 'detail:don-nghi:header-trailing', replaces: 'core.xac-nhan', render: () => 'lách' });
  assert.equal(ma(() => g.check()), 'SLOT_GUARD', 'guard thắng cả khi khai overridable');
  assert.equal(ma(() => g.disable('core.xac-nhan')), 'SLOT_GUARD');
  assert.equal(ma(() => g.register({ id: 'x.guard-thay', slot: 'shell:footer:before', guard: true, replaces: 'core.xac-nhan', render: () => null })), 'SLOT_REPLACE');
  const t = moi();
  t.register({ id: 'm.tat', slot: 'shell:footer:before', render: () => 'tắt được' });
  t.disable('m.tat');
  assert.equal(renderToStaticMarkup(h(S.Slot, { name: 'shell:footer:before', registry: t })), '');
});

test('không chèn HTML thô; khối lỗi chỉ hỏng khối đó; khe rỗng không thêm thẻ', () => {
  const r = moi();
  r.register({ id: 'm.chuoi', slot: 'shell:footer:before', render: () => '<img src=x onerror=alert(1)>' });
  r.register({ id: 'm.hong', slot: 'shell:footer:before', priority: 200, render: () => { throw new Error('vỡ'); } });
  r.register({ id: 'm.tot', slot: 'shell:footer:before', priority: 300, render: () => h('b', null, 'vẫn hiện') });
  const out = renderToStaticMarkup(h(S.Slot, { name: 'shell:footer:before', registry: r }));
  assert.ok(out.includes('&lt;img') && !out.includes('<img'), 'chuỗi được thoát ký tự');
  assert.match(out, /Khối m\.hong lỗi: vỡ/);
  assert.ok(out.includes('<b>vẫn hiện</b>'));
  assert.equal(renderToStaticMarkup(h(S.Slot, { name: 'shell:header:trailing', registry: r })), '');
  for (const f of ['slots.tsx', 'components.tsx', 'inspector-bar.tsx']) assert.equal(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8').match(/dangerouslySetInnerHTML\s*[=:]/), null, f); // dạng dùng thật (chú thích nhắc tên thì không tính)
});

test('màn có khe ở đúng chỗ; khối nhận call + màn + bản ghi; không gỡ được nút có sẵn', () => {
  const meta = { key: 'don-nghi', entity: 'x', class: 'x', label: 'Đơn nghỉ', views: ['list', 'form', 'detail'],
    list: { action: 'x.list', columns: [{ name: 'code', label: 'Mã', type: 'string' }], search: [], filters: [], defaultSort: [], archived: false },
    form: { fields: [{ name: 'code', label: 'Mã', kind: 'string', required: true }] }, detail: { action: 'x.get', activities: false },
    actions: [{ id: 'x.create', verb: 'create', label: 'Tạo đơn' }, { id: 'x.update', verb: 'update', label: 'Sửa' }], bulk: [], import: null, export: null };
  const call = async () => ({});
  S.slots.register({ id: 'thu.list-toolbar', slot: 'list:don-nghi:toolbar-trailing', render: ({ screen }) => h('i', null, `TB ${screen.label}`) });
  S.slots.register({ id: 'thu.detail-info', slot: 'detail:don-nghi:after-info', render: ({ record, call: c }) => h('i', null, `INFO ${record.code} ${typeof c}`) });
  S.slots.register({ id: 'thu.form', slot: 'form:don-nghi:after-fields', render: ({ record }) => h('i', null, `FORM ${record.code ?? ''}`) });
  const list = renderToStaticMarkup(h(ListScreen, { meta, call, search: '', onSearch() {}, initial: { rows: [{ id: '1', code: 'DN-1' }] } }));
  // [2026-12-09 08:04 PM Johnny Chu - Chu Hoàng Anh] S003-15b — thanh công cụ f15: khe "toolbar-trailing" vẫn đứng CUỐI nhóm nút (sau Thêm | Nạp · Xuất · Nhập), không còn liền sau nút Thêm
  assert.match(list, /\+ Tạo đơn<\/button>.*<div class="bz-slot" data-slot="list:don-nghi:toolbar-trailing"><i>TB Đơn nghỉ<\/i><\/div><\/div><\/header>/);
  const det = renderToStaticMarkup(h(DetailScreen, { meta, call, id: '1', initial: { id: '1', code: 'DN-1' } }));
  assert.match(det, /<\/dl><div class="bz-slot" data-slot="detail:don-nghi:after-info"><i>INFO DN-1 function<\/i>/);
  assert.ok(det.includes('>Sửa</button>'), 'nút có sẵn vẫn còn');
  const form = renderToStaticMarkup(h(FormSheet, { meta, call, mode: 'edit', id: '1', initialValues: { code: 'DN-1' } }));
  assert.ok(form.includes('FORM DN-1'));
});

test('thanh Bàn soi cắm vào khe shell:footer:before', () => {
  const r = moi();
  registerInspectorBar(r);
  assert.deepEqual(r.widgetsFor('shell:footer:before').map((w) => [w.id, w.priority]), [['core.inspector-bar', 0]]);
  assert.equal(renderToStaticMarkup(h(S.Slot, { name: 'shell:footer:before', registry: r })), '<div class="bz-slot" data-slot="shell:footer:before"></div>', 'không có call ⇒ không vẽ thanh');
});
