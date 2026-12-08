// [2026-11-29 02:12 PM Johnny Chu - Chu Hoàng Anh] S005-F3-2 — web-shell: model (URL ↔ trạng thái danh sách, chip, kiểm form, lỗi máy chủ ⇒ ô) và vẽ HTML
// (react-dom/server, không trình duyệt) từ metadata THẬT của defineEntity + defineScreen (platform dist) ⇒ khuôn metadata hai bên khớp nhau.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

process.env.DATABASE_URL ??= 'postgres://x@localhost/x';
process.env.NODE_ENV = 'test';
const { defineEntity, field } = await import('../../platform/dist/entity/entity.js');
const { defineScreen, screenMeta } = await import('../../platform/dist/entity/screen.js');
const W = await import('../dist/index.js');

defineEntity({
  key: 'thu.nhom', label: 'Nhóm khách', class: 'config', storage: { table: 'thu_nhom' }, lifecycle: 'archive',
  permissions: { read: 'documents:read', write: 'documents:write' },
  fields: {
    code: field.code('Mã nhóm', { upper: true, unique: true, max: 20 }), name: field.text('Tên nhóm', { max: 120, search: true }),
    discount: field.number('Chiết khấu %', { min: 0, max: 100, default: 0 }), kenh: field.enum('Kênh', ['fanpage', 'zalo']),
  },
});
const screen = defineScreen({ entity: 'thu.nhom', views: ['list', 'form', 'detail'], searchable: ['code', 'name'], filters: ['discount', 'kenh'],
  actions: ['create', 'update', 'archive'], bulk: ['archive'], import: true, export: true, activities: true, menu: { group: 'ban-hang' } });
const full = screenMeta(screen, () => true);
const readOnly = screenMeta(screen, (p) => p === 'documents:read');
const call = async () => ({ data: [] });
const html = (el) => renderToStaticMarkup(el);

test('URL ↔ trạng thái danh sách: chỉ nhận trường / phép / cột sắp có trong metadata; chuỗi chuẩn; chip + bỏ chip', () => {
  const st = W.parseListUrl('?q=vip&f.discount.gte=10&f.kenh.in=fanpage,zalo&f.gia.eq=1&f.discount.like=1&sort=-discount&x=1', full);
  assert.deepEqual(st.filters, [{ field: 'discount', op: 'gte', value: '10' }, { field: 'kenh', op: 'in', value: 'fanpage,zalo' }]);
  assert.deepEqual(st.dropped, ['f.gia.eq', 'f.discount.like', 'x']);
  assert.deepEqual(st.sort, [{ field: 'discount', dir: 'desc' }]);
  assert.equal(W.listUrl(st), '?q=vip&f.discount.gte=10&f.kenh.in=fanpage%2Czalo&sort=-discount');
  assert.deepEqual(W.parseListUrl(W.listUrl(st), full).filters, st.filters, 'đọc lại đúng (F5 về đúng chỗ)');
  const chips = W.filterChips(full, st);
  assert.deepEqual(chips.map((c) => c.text), ['Chiết khấu % ≥ 10', 'Kênh là fanpage, zalo']);
  assert.equal(W.listUrl(chips[0].without), '?q=vip&f.kenh.in=fanpage%2Czalo&sort=-discount');
});

test('kiểm form theo metadata (cùng luật máy chủ, có cách sửa); lỗi máy chủ về đúng ô', () => {
  const e = W.validateForm(full.form.fields, { code: '', name: 'x'.repeat(121), discount: '150', kenh: 'tiktok' });
  assert.deepEqual(Object.keys(e).sort(), ['code', 'discount', 'kenh', 'name']);
  assert.match(e.code, /bắt buộc — Cách sửa/);
  assert.match(e.discount, /lớn nhất là 100/);
  assert.deepEqual(W.validateForm(full.form.fields, { code: 'VIP', name: 'Khách VIP', kenh: 'zalo' }), {}, 'discount có mặc định ⇒ không bắt buộc');
  assert.deepEqual(W.serverErrors({ code: 'CONFLICT', message: 'Mã nhóm VIP đã có', details: { field: 'code' } }), { code: 'Mã nhóm VIP đã có' });
  assert.deepEqual(W.serverErrors({ message: 'lỗi chung' }), { _form: 'lỗi chung' });
});

test('ListScreen vẽ từ metadata thật: cột, tìm, chip, nút theo quyền, xuất, hàng loạt; bốn trạng thái', () => {
  const rows = [{ id: '1', code: 'VIP', name: 'Khách VIP', discount: 12.5, kenh: 'zalo' }];
  const out = html(h(W.ListScreen, { meta: full, call, search: '?f.discount.gte=10', onSearch() {}, initial: { rows } }));
  for (const s of ['Mã nhóm', 'Tên nhóm', 'Chiết khấu %', 'Khách VIP', '12,5', 'Chiết khấu % ≥ 10', 'Xuất CSV', 'Xuất NDJSON', '+ Thêm nhóm khách', 'Chọn 1']) assert.ok(out.includes(s), s);
  assert.match(out, /placeholder="Tìm mã nhóm, tên nhóm…"/);
  const ro = html(h(W.ListScreen, { meta: readOnly, call, search: '', onSearch() {}, initial: { rows } }));
  assert.equal(ro.includes('+ Thêm'), false, 'không quyền ghi ⇒ không có nút thêm');
  assert.equal(ro.includes('Chọn 1'), false, 'không quyền ghi ⇒ không có chọn hàng loạt');
  assert.match(html(h(W.ListScreen, { meta: full, call, search: '', onSearch() {}, initial: { rows: [] } })), /Chưa có nhóm khách/);
  assert.match(html(h(W.ListScreen, { meta: full, call, search: '', onSearch() {}, initial: { error: { code: 'FORBIDDEN' } } })), /chưa có quyền xem/);
  assert.match(html(h(W.ListScreen, { meta: full, call, search: '', onSearch() {}, initial: { error: { code: 'X', message: 'Máy chủ lỗi', details: { remedy: { hint: 'Thử lại sau' } } } } })), /Máy chủ lỗi — Cách sửa: Thử lại sau/);
  assert.match(html(h(W.ListScreen, { meta: full, call, search: '', onSearch() {} })), /Đang tải/);
});

test('FormSheet: ô theo kiểu, bắt buộc *, mặc định, enum; không quyền ⇒ báo, nút khoá', () => {
  const out = html(h(W.FormSheet, { meta: full, call, mode: 'create' }));
  for (const s of ['Thêm nhóm khách', 'Mã nhóm *', 'Tên nhóm *', 'maxLength="120"', 'inputMode="decimal"' /* [2026-11-30 06:58 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — ô số là ô chữ thập phân, không type=number */, 'value="0"', '<option value="zalo">', 'Esc để đóng']) assert.ok(out.includes(s), s);
  const ro = html(h(W.FormSheet, { meta: readOnly, call, mode: 'create' }));
  assert.match(ro, /chưa có quyền thêm/);
  assert.match(ro, /disabled=""/);
});

test('DetailScreen: thông tin, nút sửa / lưu trữ theo quyền, nhãn lưu trữ, khối hoạt động', () => {
  const row = { id: '1', code: 'VIP', name: 'Khách VIP', discount: 10, kenh: 'zalo', archived: false };
  const out = html(h(W.DetailScreen, { meta: full, call, id: '1', initial: row }));
  // [2026-12-08 10:04 PM Johnny Chu - Chu Hoàng Anh] S003-15a — nút thô "Lưu trữ / khôi phục …" (gọi thẳng, không hỏi) thay bằng "Lưu trữ…" có hộp xác nhận (test/luu-tru.test.mjs)
  for (const s of ['<h1>VIP</h1>', 'Tên nhóm', 'Khách VIP', 'Sửa nhóm khách', 'data-act="archive">Lưu trữ…', 'aria-label="Hoạt động"']) assert.ok(out.includes(s), s);
  assert.equal(out.includes('Lưu trữ / khôi phục nhóm khách'), false);
  const ro = html(h(W.DetailScreen, { meta: readOnly, call, id: '1', initial: { ...row, archived: true } }));
  assert.equal(ro.includes('Sửa nhóm khách'), false);
  assert.match(ro, /Đã lưu trữ/);
  assert.equal(/data-act="(archive|restore)"/.test(ro), false, 'không quyền ghi ⇒ không có nút lưu trữ / khôi phục');
});

test('ScreenRenderer chọn màn theo tuyến (view + id + lọc trên URL)', () => {
  assert.match(html(h(W.ScreenRenderer, { meta: full, call, route: { view: 'form' }, onRoute() {} })), /Thêm nhóm khách/);
  assert.match(html(h(W.ScreenRenderer, { meta: full, call, route: { view: 'list', search: '' }, onRoute() {} })), /Đang tải/);
});

test('module mẫu golden: một defineScreen + appMount vẽ đủ màn Nhóm khách (thay ≈ 108–118 dòng React mỗi thực thể)', async () => {
  const g = await import('../../platform/test/golden/man-hinh.mjs');
  const meta = screenMeta(g.NhomKhachScreen, () => true);
  const list = html(g.appMount(h, W.ScreenRenderer, meta, async () => ({ data: [] }), { view: 'list', search: '' }, () => {}));
  assert.match(list, /Nhóm khách/);
  const form = html(g.appMount(h, W.ScreenRenderer, meta, call, { view: 'form' }, () => {}));
  for (const s of ['Thêm nhóm khách', 'Mã nhóm *', 'Tên nhóm *', 'Chiết khấu %', 'Ghi chú']) assert.ok(form.includes(s), s);
});

// [2026-11-29 02:28 PM Johnny Chu - Chu Hoàng Anh] S005-F3-3 — chi tiết chứng từ vẽ từ metadata thật (documentScreenMeta) + dữ liệu đúng khuôn core.document.detail.
test('DocumentDetail: số, nhãn trạng thái, phiên bản, nút workflow, Thông tin, Chuỗi chứng từ, Hoạt động + ô ghi chú theo quyền', async () => {
  const g = await import('../../platform/test/golden/man-hinh.mjs');
  const { documentScreenMeta } = await import('../../platform/dist/entity/document-screen.js');
  const meta = documentScreenMeta(g.PhieuYeuCauScreen, () => true);
  assert.deepEqual(meta.list.fixed, { 'f.doc_type.eq': 'golden.phieu-yeu-cau' });
  const data = {
    header: { docRef: 'golden.phieu-yeu-cau:YC-2026-0142', docNo: 'YC-2026-0142', date: '2026-11-28', title: 'Chị Thu đặt hàng', partnerRef: '0909•••567', status: 'pending', version: 2, total: 1250000, currency: 'VND', createdBy: 'user:1', archived: false },
    statusLabel: 'Chờ duyệt',
    transitions: [{ verb: 'reject', title: 'Trả lại người lập', requiresReason: true }, { verb: 'approve', title: 'Duyệt', requiresReason: false }],
    activities: [
      { kind: 'create', from: null, to: 'draft', reason: '', body: '', actor: 'Hệ thống', at: '2026-11-28T09:30:00Z' },
      { kind: 'transition', from: 'draft', to: 'pending', reason: '', body: '', actor: 'Lan', at: '2026-11-28T09:41:00Z' },
      { kind: 'note', from: null, to: null, reason: '', body: 'Khách hẹn nhận chiều mai, xuất kho trước 12h.', actor: 'Lan', at: '2026-11-28T09:58:00Z' },
    ],
    chain: [{ from: 'cake.order_request:01JD', to: 'golden.phieu-yeu-cau:YC-2026-0142', role: 'source' }],
    canNote: true,
  };
  const out = html(h(W.DocumentDetail, { meta, call, docRef: data.header.docRef, initial: data }));
  const txt = out.replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, '');
  for (const s of ['Chuyển trạng thái Nháp ⇒ Chờ duyệt', 'Ghi chú: Khách hẹn nhận chiều mai', 'Lập phiếu', 'Phiên bản @2', '1.250.000 VND']) assert.ok(txt.includes(s), s);
  for (const s of ['<h1>YC-2026-0142</h1>', 'Chờ duyệt', 'Trả lại người lập', '>Duyệt</button>', 'Chuỗi chứng từ', 'cake.order_request:01JD', 'source →',
    'Hoạt động', 'Viết ghi chú']) assert.ok(out.includes(s), s);
  assert.equal(out.includes('Lý do (bắt buộc)'), false, 'ô lý do chỉ mở khi bấm nút cần lý do');
  const ro = html(h(W.DocumentDetail, { meta, call, docRef: data.header.docRef, initial: { ...data, transitions: [], canNote: false } }));
  assert.equal(ro.includes('Viết ghi chú'), false);
  assert.equal(ro.includes('Duyệt</button>'), false, 'không quyền ⇒ không nút');
  assert.match(html(h(W.ScreenRenderer, { meta, call, route: { view: 'detail', id: data.header.docRef }, onRoute() {} })), /Đang tải/);
});

// [2026-11-29 02:48 PM Johnny Chu - Chu Hoàng Anh] S005-F7-1 — khối Hoạt động trên màn chi tiết thực thể: dòng sửa ghi trường đổi theo nhãn, ghi chú, nhập từ tệp; ô ghi chú theo quyền.
test('DetailScreen + EntityActivities: tạo, sửa (nhãn trường, trước ⇒ sau), ghi chú, nhập; ô ghi chú chỉ khi có quyền', async () => {
  const g = await import('../../platform/test/golden/man-hinh.mjs');
  const full = screenMeta(g.NhomKhachScreen, () => true);
  const ro = screenMeta(g.NhomKhachScreen, (p) => p === 'documents:read');
  const row = { id: '1', code: 'VIP', name: 'Khách VIP', discount: 12, note: '', archived: false };
  const acts = [
    { kind: 'create', body: '', data: {}, actor: 'user:1', actorName: 'Nguyễn Thị Thử', at: '2026-11-29T02:00:00Z' },
    { kind: 'update', body: '', data: { changed: { discount: [10, 12] } }, actor: 'user:1', actorName: 'Nguyễn Thị Thử', at: '2026-11-29T03:00:00Z' },
    { kind: 'note', body: 'Áp cho khách mua dưới 5 triệu', data: {}, actor: 'user:2', at: '2026-11-29T04:00:00Z' },
  ];
  const txt = (el) => html(el).replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, '');
  const t = txt(h(W.DetailScreen, { meta: full, call, id: '1', initial: row, initialActivities: acts }));
  // [2026-12-04 06:09 PM Johnny Chu - Chu Hoàng Anh] DX-UI-DETAIL — tên người (actorName) thay mã thô; không tên ⇒ "Người dùng #2"; giờ địa phương dd/mm/yyyy HH:mm
  const at4 = W.activityTime('2026-11-29T04:00:00Z');
  assert.match(at4, /^\d{2}\/\d{2}\/2026 \d{2}:00$/);
  for (const s of ['Hoạt động', 'Sửa: Chiết khấu % 10 ⇒ 12', 'Ghi chú: Áp cho khách mua dưới 5 triệu', 'Tạo', 'Nguyễn Thị Thử · ', `Người dùng #2 · ${at4}`]) assert.ok(t.includes(s), s);
  assert.equal(t.includes('user:'), false, 'không hiện mã thô user:<số>');
  assert.equal(html(h(W.DetailScreen, { meta: full, call, id: '1', initial: row, initialActivities: acts })).includes('<ol'), false, 'dòng thời gian không đánh số');
  assert.equal(W.actorLabel('system', null), 'Hệ thống');
  assert.equal(W.actorLabel('key:abc', null), 'key:abc');
  assert.equal(W.activityTime('không phải ngày'), 'không phải ngày');
  assert.match(html(h(W.DetailScreen, { meta: full, call, id: '1', initial: row, initialActivities: acts })), /Viết ghi chú/);
  assert.equal(html(h(W.DetailScreen, { meta: ro, call, id: '1', initial: row, initialActivities: acts })).includes('Viết ghi chú'), false);
  assert.match(txt(h(W.DetailScreen, { meta: full, call, id: '1', initial: row, initialActivities: [] })), /Chưa có hoạt động/);
});

// [2026-11-29 03:13 PM Johnny Chu - Chu Hoàng Anh] S005-F7-2 — dòng việc trong Hoạt động + "Việc của tôi" (quá hạn đánh dấu, rỗng có câu).
test('Việc: dòng việc trong Hoạt động; MyTasks quá hạn + rỗng', async () => {
  const g = await import('../../platform/test/golden/man-hinh.mjs');
  const full = screenMeta(g.NhomKhachScreen, () => true);
  const row = { id: '1', code: 'VIP', name: 'Khách VIP', discount: 12, note: '', archived: false };
  const acts = [
    { kind: 'system', body: '', data: { event: 'task.created', title: 'Gọi xác nhận', assignee: '2', due: '2026-11-30' }, actor: 'user:1', at: '2026-11-29T02:00:00Z' },
    { kind: 'system', body: '', data: { event: 'task.done', title: 'Gọi xác nhận' }, actor: 'user:2', at: '2026-11-29T03:00:00Z' },
  ];
  const txt = (el) => html(el).replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, '');
  const t = txt(h(W.DetailScreen, { meta: full, call, id: '1', initial: row, initialActivities: acts }));
  for (const s of ['Việc: Gọi xác nhận — giao user:2 · hạn 2026-11-30', 'Việc xong: Gọi xác nhận']) assert.ok(t.includes(s), s);
  const tasks = [
    { id: '7', ref: 'golden.nhom-khach:1', title: 'Việc quá hạn', assignee: '2', due: '2020-01-01', status: 'open', createdBy: 'user:1', overdue: true },
    { id: '8', ref: 'golden.nhom-khach:1', title: 'Việc mới', assignee: '2', due: null, status: 'open', createdBy: 'user:1', overdue: false },
  ];
  const m = html(h(W.MyTasks, { call, initial: tasks }));
  assert.match(m, /Việc của tôi/);
  assert.equal((m.match(/bz-overdue/g) ?? []).length, 1);
  assert.ok(txt(h(W.MyTasks, { call, initial: tasks })).includes('Quá hạn'));
  assert.match(txt(h(W.MyTasks, { call, initial: [] })), /Không có việc đang mở/);
});

// [2026-11-29 06:36 PM Johnny Chu - Chu Hoàng Anh] S005-F7-3 — chuông: số chưa đọc trên nút, danh sách khi mở, dòng chưa đọc, nút đọc tất cả, rỗng.
test('Chuông: số chưa đọc, danh sách, đọc tất cả, rỗng', () => {
  const txt = (el) => html(el).replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, '');
  const items = [
    { id: '2', source: 'thu', title: 'Đơn DH-7 chờ duyệt', body: null, link: '/app/thu/don/7', createdAt: '2026-11-29T11:00:00Z', read: false },
    { id: '1', source: 'core.task', title: 'Việc mới: Gọi khách', body: 'Khách VIP', link: null, createdAt: '2026-11-29T10:00:00Z', read: true },
  ];
  const dong = html(h(W.NotificationBell, { call, initial: { items, unread: 1 } }));
  assert.match(dong, /aria-label="Thông báo, 1 chưa đọc"/);
  assert.match(dong, /bz-badge">1</);
  assert.ok(!dong.includes('Đơn DH-7'), 'đóng thì chưa hiện danh sách');
  const mo = html(h(W.NotificationBell, { call, initial: { items, unread: 1 }, open: true }));
  assert.equal((mo.match(/bz-unread/g) ?? []).length, 1);
  const t = txt(h(W.NotificationBell, { call, initial: { items, unread: 1 }, open: true }));
  for (const s of ['Đơn DH-7 chờ duyệt', 'Việc mới: Gọi khách', 'Khách VIP', 'Đánh dấu đã đọc tất cả']) assert.ok(t.includes(s), s);
  assert.match(txt(h(W.NotificationBell, { call, initial: { items: [], unread: 0 }, open: true })), /Chưa có thông báo/);
  assert.ok(!txt(h(W.NotificationBell, { call, initial: { items: [items[1]], unread: 0 }, open: true })).includes('Đánh dấu đã đọc tất cả'), 'không còn chưa đọc ⇒ không có nút');
});
