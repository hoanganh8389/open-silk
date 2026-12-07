// [2026-11-30 08:35 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-27 / L-28 / L-31 / L-34 — hàng loạt báo từng dòng, chi tiết đọc lại bản ghi, ngày kiểu Việt
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const W = await import('../dist/index.js');

test('L-28: hàng loạt chạy lần lượt, một dòng lỗi không che dòng khác; câu báo có số xong / lỗi + mã', async () => {
  const seen = [];
  const call = async (id, input) => { seen.push(input.id); if (input.id === 'b') throw Object.assign(new Error('Đơn không ở trạng thái chờ'), { code: 'CONFLICT' }); return {}; };
  const res = await W.runBulk(call, 'x.duyet', ['a', 'b', 'c']);
  assert.deepEqual(seen, ['a', 'b', 'c'], 'lần lượt, đủ ba dòng');
  assert.deepEqual(res.map((r) => [r.id, r.ok, r.code ?? null]), [['a', true, null], ['b', false, 'CONFLICT'], ['c', true, null]]);
  const s = W.bulkSummary(res);
  assert.equal(s.done, 2);
  assert.deepEqual(s.failed.map((f) => f.id), ['b']);
  assert.match(s.text, /^2 xong · 1 lỗi \(CONFLICT: Đơn không ở trạng thái chờ\) — các dòng lỗi vẫn được chọn/);
  assert.equal(W.bulkSummary([{ id: 'a', ok: true }]).text, '1 xong');
});

test('L-31: ngày hiện dd/mm/yyyy; giá trị lạ giữ nguyên', () => {
  assert.equal(W.fieldKind('date').display('2026-01-15'), '15/01/2026');
  assert.equal(W.fieldKind('date').display('2026-01-15T00:00:00.000Z'), '15/01/2026');
  assert.equal(W.fieldKind('date').display('hôm qua'), 'hôm qua');
  assert.equal(W.fieldKind('date').display(null), '');
});

test('L-27 / L-34: nút action trên chi tiết không còn ghi đầu ra action vào bản ghi (mã nguồn đọc lại qua detail.action, nút có disabled khi chạy)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/components.tsx', import.meta.url), 'utf8');
  assert.ok(!src.includes('call(a.id, { id }).then(setRow'), 'không setRow bằng đầu ra action');
  assert.match(src, /call\(actionId, \{ id \}\)\.then\(\(\) => call\(meta\.detail!\.action, \{ id \}\)\)/);
  assert.match(src, /disabled=\{busy !== null\}/);
  assert.match(src, /disabled=\{bulkBusy\}/);
  assert.ok(!src.includes('Promise.all(picked'), 'hàng loạt không còn Promise.all');
  // chi tiết vẽ ngày kiểu Việt
  const meta = { key: 'x', entity: 'x', class: 'x', label: 'X', views: ['detail'], list: null, form: { fields: [{ name: 'ngay', kind: 'date', label: 'Ngày', required: true }] }, detail: { action: 'x.get', activities: false }, actions: [], bulk: [], import: null, export: null };
  assert.ok(renderToStaticMarkup(h(W.DetailScreen, { meta, call: async () => ({}), id: '1', initial: { id: '1', ngay: '2026-12-01' } })).includes('<dd>01/12/2026</dd>'));
});

// [2026-11-30 08:38 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-30 — CSS màn dùng chung: chỉ token, có bản điện thoại, có kiểu cho nút đang khoá / câu báo / ô tham chiếu
test('L-30: SCREEN_CSS chỉ token, có bản điện thoại, phủ các lớp màn chính', async () => {
  const { SCREEN_CSS } = await import('../dist/screen-css.js');
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(SCREEN_CSS), 'SC-UX-1: không mã hex');
  assert.match(SCREEN_CSS, /@media \(max-width:640px\)/);
  for (const c of ['.bz-table', '.bz-sheet', '.bz-info', '.bz-bulk', '.bz-ok', '.bz-error', '.bz-ref-pop', 'button:disabled']) assert.ok(SCREEN_CSS.includes(c), c);
});

// [2026-11-30 09:12 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-13 — nhãn giá trị enum: bảng, chi tiết, ô chọn, chip lọc hiện nhãn; gửi lên vẫn là mã; thiếu nhãn ⇒ mã
test('L-13: nhãn enum ở bảng, chi tiết, ô chọn, chip lọc; giá trị gửi lên vẫn là mã', () => {
  const vl = { 'may-tinh': 'Máy tính', xe: 'Xe cộ' };
  const meta = { key: 'ts', entity: 'x', class: 'x', label: 'Tài sản', views: ['list', 'form', 'detail'],
    list: { action: 'x.list', columns: [{ name: 'loai', label: 'Loại', type: 'enum', valueLabels: vl }], search: [], filters: [{ name: 'loai', label: 'Loại', type: 'enum', ops: ['eq', 'in'], values: ['may-tinh', 'xe', 'khac'], valueLabels: vl }], defaultSort: [], archived: false },
    form: { fields: [{ name: 'loai', kind: 'enum', label: 'Loại', required: true, values: ['may-tinh', 'xe', 'khac'], valueLabels: vl }] },
    detail: { action: 'x.get', activities: false }, actions: [{ id: 'x.update', verb: 'update', label: 'Sửa' }], bulk: [], import: null, export: null };
  const call = async () => ({});
  const list = renderToStaticMarkup(h(W.ListScreen, { meta, call, search: 'f.loai.in=xe,khac', onSearch() {}, initial: { rows: [{ id: '1', loai: 'may-tinh' }, { id: '2', loai: 'khac' }] } }));
  assert.ok(list.includes('data-l="Loại">Máy tính</td>') && list.includes('data-l="Loại">khac</td>'), 'bảng: nhãn; thiếu nhãn ⇒ mã');
  assert.match(list, /Loại [^<]*Xe cộ, khac/, 'chip lọc dùng nhãn');
  assert.ok(renderToStaticMarkup(h(W.DetailScreen, { meta, call, id: '1', initial: { id: '1', loai: 'xe' } })).includes('<dd>Xe cộ</dd>'));
  const form = renderToStaticMarkup(h(W.FormSheet, { meta, call, mode: 'edit', id: '1', initialValues: { loai: 'xe' } }));
  assert.ok(form.includes('<option value="xe" selected="">Xe cộ</option>') && form.includes('<option value="khac">khac</option>'), 'ô chọn: value là mã, chữ là nhãn');
  assert.equal(W.labelOf('xe', vl), 'Xe cộ');
});

// [2026-11-30 10:26 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-37 — form sửa nạp giá trị hiện có (trước: trống); ScreenRenderer dùng EditForm khi có id
test('L-37: form sửa điền sẵn giá trị của bản ghi; ScreenRenderer mở EditForm khi route có id', async () => {
  const meta = { key: 'ts', entity: 'x', class: 'x', label: 'Tài sản', views: ['form', 'detail'], list: null,
    form: { fields: [{ name: 'code', kind: 'code', label: 'Mã', required: true }, { name: 'gia', kind: 'money', label: 'Giá', required: true }] },
    detail: { action: 'x.get', activities: false }, actions: [{ id: 'x.update', verb: 'update', label: 'Sửa' }], bulk: [], import: null, export: null };
  const out = renderToStaticMarkup(h(W.EditForm, { meta, call: async () => ({}), id: '7', initial: { id: '7', code: 'TS-0007', gia: 450000000, archived_at: null } }));
  assert.match(out, /id="bz-f-code" type="text" value="TS-0007"/);
  assert.match(out, /id="bz-f-gia" type="text" inputMode="decimal"[^>]*value="450000000"/);
  // [2026-12-04 12:11 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 — trước: so CHUỖI mã nguồn (gãy khi viết lại câu dù hành vi không đổi). Nay kiểm HÀNH VI: route sửa ⇒ EditForm đọc bản ghi
  //   (đang tải), KHÔNG mở FormSheet trống; form nằm trong lớp phủ sheet (chi tiết ở dưới).
  const route = renderToStaticMarkup(h(W.ScreenRenderer, { meta, call: () => new Promise(() => {}), route: { view: 'form', id: '7' }, onRoute() {} }));
  assert.doesNotMatch(route, /id="bz-f-code"[^>]*value=""/, 'never an empty edit form');
  assert.match(route, /bz-loading/);
  // chưa đọc xong ⇒ trạng thái đang tải, không phải form trống
  assert.match(renderToStaticMarkup(h(W.EditForm, { meta, call: () => new Promise(() => {}), id: '7' })), /bz-loading/);
});

// [2026-11-30 10:35 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-36 — cột tham chiếu hiện <trường>__display của lõi (một truy vấn, không N+1); rỗng (không đọc được đích) ⇒ mã
test('L-36: cột tham chiếu hiện nhãn __display; rỗng hoặc chưa có ⇒ mã', () => {
  const meta = { key: 'ts', entity: 'x', class: 'x', label: 'Tài sản', views: ['list'], list: { action: 'x.list', columns: [{ name: 'nguoi_giu', label: 'Người giữ', type: 'ref', ref: { entity: 'vidu.nhan-vien', display: 'name' } }], search: [], filters: [], defaultSort: [], archived: false }, form: null, detail: null, actions: [], bulk: [], import: null, export: null };
  const out = renderToStaticMarkup(h(W.ListScreen, { meta, call: async () => ({}), search: '', onSearch() {}, initial: { rows: [{ id: '1', nguoi_giu: '2', nguoi_giu__display: 'Trần Minh' }, { id: '2', nguoi_giu: '3', nguoi_giu__display: '' }, { id: '3', nguoi_giu: '4' }] } }));
  assert.ok(out.includes('data-l="Người giữ">Trần Minh</td>') && out.includes('data-l="Người giữ">3</td>') && out.includes('data-l="Người giữ">4</td>'));
});

// [2026-12-03 08:06 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-115 — ScreenRoute.search KHÔNG có "?" đầu: ListScreen nhận đúng chuỗi, onSearch("?…") ⇒ tuyến không còn "?"
//   (trước: app ghép thêm "?" ⇒ "#/màn/list??…" ⇒ tìm / lọc / sắp rơi khi đọc lại URL). Trả nợ M3 của sổ lỗi.
test('L-115: ScreenRenderer bỏ "?" đầu khi danh sách đổi lọc; ListScreen nhận chuỗi không "?"', () => {
  const meta = { key: 'ts', entity: 'x', class: 'x', label: 'Tài sản', views: ['list'], list: { action: 'x.list', columns: [], search: [], filters: [], defaultSort: [], archived: false }, form: null, detail: null, actions: [], bulk: [], import: null, export: null };
  const routes = [];
  const el = W.ScreenRenderer({ meta, call: async () => ({}), route: { view: 'list', search: 'q=a' }, onRoute: (r) => routes.push(r) });
  assert.equal(el.props.search, 'q=a');
  el.props.onSearch('?q=b&f.loai.in=xe');
  el.props.onSearch(W.listUrl({ q: 'c', filters: [], sort: [], cursor: '' }));
  assert.deepEqual(routes.map((r) => r.search), ['q=b&f.loai.in=xe', 'q=c'], 'không bao giờ còn "?" đầu ⇒ app ghép một "?" duy nhất');
  assert.ok(routes.every((r) => r.view === 'list'));
});
