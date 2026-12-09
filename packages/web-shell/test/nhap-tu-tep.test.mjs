// [2026-12-04 10:25 AM Johnny Chu - Chu Hoàng Anh] S005-F8-3 màn "Nhập từ tệp" (mockup n1…n7, chủ duyệt 2026-12-03; bàn giao lane T #288):
//   (1) phần thuần import-model; (2) vẽ từng khung từ trạng thái sẵn (n1 · n2 thiếu cột · n3 có lỗi / không lỗi · n4 · n5 tệp hỏng · n7 nền);
//   (3) QUA HTTP THẬT trên app mẫu (action-client ⇒ Fastify ⇒ Postgres): tệp mẫu giải base64 ra xlsx, chạy thử → ghi, thiếu cột ⇒ ghép tay qua,
//   có lỗi ⇒ không ghi dòng nào, tệp rỗng, cách ghép đã nhớ (Q-N-1) có tiêu đề cũ ⇒ tự bỏ, tệp > 5 000 dòng ⇒ chuyển nền ⇒ việc nhập ⇒ huỷ.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_nhap_tu_tep');
const M = await import('../dist/import-model.js');
const { ImportSheet } = await import('../dist/import-sheet.js');
const { ListScreen } = await import('../dist/components.js');

const F = (name, label, kind = 'text', required = true) => ({ name, label, kind, required });
const meta = { key: 'vidu.tai-san', entity: 'vidu.tai-san', class: 'record', label: 'Tài sản', views: ['list', 'form'],
  list: { action: 'vidu.tai-san.list', columns: [{ name: 'code', label: 'Mã tài sản', type: 'code' }], search: [], filters: [], defaultSort: [], archived: false },
  form: { fields: [F('code', 'Mã tài sản', 'code'), F('name', 'Tên tài sản'), F('vi_tri', 'Vị trí', 'text', false)] }, detail: null,
  actions: [], bulk: [], import: { verb: 'import', id: 'vidu.tai-san.import', label: 'Nhập', effect: 'write', permission: 'documents:write' }, export: null };

test('thuần: kiểu tệp, kiểm trước, mã hoá / giải mã, mã action suy từ meta.import', () => {
  assert.deepEqual(M.importActions(meta), { run: 'vidu.tai-san.import', start: 'vidu.tai-san.import-start', template: 'vidu.tai-san.import-template' });
  assert.equal(M.importActions({ ...meta, import: null }), null);
  assert.deepEqual(['a.XLSX', 'b.csv', 'c.xls', 'd'].map(M.formatOf), ['xlsx', 'csv', null, null]);
  assert.deepEqual(M.precheckFile({ name: 'x.pdf', size: 1 }), { ok: false, reason: 'bad_type' });
  assert.deepEqual(M.precheckFile({ name: 'x.csv', size: 51 * 1024 * 1024 }), { ok: false, reason: 'too_large' });
  assert.deepEqual(M.precheckFile({ name: 'x.csv', size: 10 * 1024 * 1024 }), { ok: true, format: 'csv' }, '8–50 MB không bị từ chối (đi nền)');
  const bytes = new Uint8Array(70000).map((_, i) => i % 251);
  const b64 = M.encodeFile('xlsx', bytes);
  assert.deepEqual(M.decodeDownload({ content: b64, encoding: 'base64' }).bytes, bytes, 'base64 khứ hồi, tệp lớn hơn một khúc');
  assert.equal(M.encodeFile('csv', new TextEncoder().encode('Mã,Tên\nA,Bàn')), 'Mã,Tên\nA,Bàn');
  assert.equal(new TextDecoder().decode(M.decodeDownload({ content: 'Dòng', encoding: 'utf8', filename: 'a.csv', contentType: 'text/csv' }).bytes), 'Dòng');
});

test('thuần: bảng ghép cột — theo lõi, theo thiếu cột, chọn tay, bỏ qua, khoá Tiếp, cột không dùng, cách ghép đã nhớ', () => {
  const columns = [{ field: 'code', label: 'Mã tài sản', header: 'Ma', source: 'mapping', required: true }, { field: 'name', label: 'Tên tài sản', header: 'Tên tài sản', source: 'auto', required: true },
    { field: 'vi_tri', label: 'Vị trí', header: null, source: 'none', required: false }];
  const rows = M.mapRows({ columns });
  assert.deepEqual(rows.map((r) => r.how), ['manual', 'auto', 'skip']);
  assert.deepEqual(M.buildMapping(rows), { code: 'Ma', vi_tri: '' }, 'tự khớp để lõi tự khớp; chỉ gửi ghép tay / bỏ qua');
  const thieu = M.mapRows({ fields: meta.form.fields, missing: ['code'] });
  assert.deepEqual(thieu.map((r) => `${r.field}:${r.how}`), ['code:missing', 'name:auto', 'vi_tri:auto']);
  assert.deepEqual(M.mappingBlocked(thieu).map((r) => r.field), ['code']);
  const chon = thieu.map((r) => (r.field === 'code' ? M.chooseColumn(r, 'Số hiệu') : r));
  assert.deepEqual(M.mappingBlocked(chon), []);
  assert.equal(M.chooseColumn(chon[0], '').how, 'missing', 'bắt buộc không bỏ qua được');
  assert.deepEqual(M.unusedHeaders(['Số hiệu', 'Tên tài sản', 'Ghi chú', ' '], [{ ...chon[0] }, { ...chon[1], header: 'tên tài sản *' }]), ['Ghi chú']);
  assert.deepEqual(M.headersOf({ columns, unmatched: ['Ghi chú'] }), ['Ma', 'Tên tài sản', 'Ghi chú']);
  const nho = { 'vidu.tai-san': { code: 'Ma', name: 'Cũ', vi_tri: '' }, khac: { code: 'X' } };
  assert.deepEqual(M.rememberedMapping(nho, 'vidu.tai-san'), { code: 'Ma', name: 'Cũ', vi_tri: '' });
  assert.deepEqual(M.rememberedMapping(nho, 'vidu.tai-san', ['MA', 'Tên']), { code: 'Ma', vi_tri: '' }, 'tiêu đề không còn ⇒ bỏ, về tự khớp');
  assert.deepEqual(M.rememberedMapping(null, 'vidu.tai-san'), {});
});

test('thuần: lỗi của lõi ⇒ loại trạng thái (n2 / n5 / n7); csv lỗi chống công thức; việc nền ⇒ pha', () => {
  const v = (details, code = 'VALIDATION_ERROR', message = 'x') => M.importErrorView({ code, message, details });
  assert.equal(v({ background: true, rows: 6000, reason: 'too_many_rows' }).kind, 'background');
  assert.equal(v({ background: true, rows: 6000 }).rows, 6000);
  const hong = v({ reason: 'encrypted', field: 'file' });
  assert.deepEqual([hong.kind, hong.reason], ['broken', 'encrypted']); assert.match(hong.hint, /mật khẩu/);
  assert.match(v({ reason: 'too_many_rows', fix: 'split' }).hint, /tách thành nhiều tệp/);
  const thieu = v({ field: 'mapping', missing: ['code'], headers: ['Ma'] });
  assert.deepEqual([thieu.kind, thieu.missing, thieu.headers], ['missing', ['code'], ['Ma']]);
  assert.equal(v({ field: 'mapping', headers: ['Ma'] }).kind, 'mapping');
  assert.equal(v({ field: 'file' }).kind, 'empty');
  assert.equal(v({}, 'FORBIDDEN').kind, 'forbidden');
  assert.equal(v(undefined, 'INTERNAL_ERROR').kind, 'other');
  const csv = M.errorsCsv([{ row: 3, field: 'code', message: '=HYPERLINK("x")' }], { code: 'Mã tài sản' });
  assert.ok(csv.startsWith('﻿Dòng,Trường,Lỗi\r\n3,Mã tài sản,'));
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/, 'ô bắt đầu bằng = không thành công thức trong Excel');
  const j = (p) => M.jobView({ id: '1', status: 'checking', autoWrite: true, writeRequested: false, total: 200, checked: 50, written: 0, errorCount: 0, errorsTruncated: false, message: '', fileName: 'a.csv', ...p });
  assert.deepEqual(j({}), { phase: 'checking', percent: 25, poll: true, canCancel: true });
  assert.equal(j({ status: 'checked', errorCount: 3 }).phase, 'errors');
  assert.deepEqual(j({ status: 'checked', autoWrite: false }), { phase: 'waiting', percent: 25, poll: false, canCancel: true });
  assert.equal(j({ status: 'checked', writeRequested: true }).phase, 'writing');
  assert.deepEqual(j({ status: 'done', written: 200 }), { phase: 'done', percent: 25, poll: false, canCancel: false });
});

const ve = (initial) => renderToStaticMarkup(h(ImportSheet, { meta, call: async () => ({}), onClose: () => {}, initial }));
const file = { name: 'tai-san.csv', format: 'csv', content: 'x', size: 1 };

test('vẽ n1 / n5: bước ① nêu sổ, vùng chọn tệp, ba giới hạn, tệp mẫu; tệp hỏng ⇒ câu + cách sửa + mã; thanh bốn bước khoá bước sau', () => {
  const n1 = ve({});
  assert.match(n1, /role="dialog" aria-label="Nhập tài sản từ tệp" data-step="1" data-mode="now"/);
  assert.match(n1, /Nhập vào sổ: Tài sản/);
  assert.match(n1, /<input type="file" accept="\.xlsx,\.csv"\/>/);
  assert.match(n1, /Tới 5\.000 dòng · 8 MB: chạy ngay.*Lớn hơn: chạy ở nền, tới 200\.000 dòng · 50 MB.*Tối đa 200 cột/s);
  assert.match(n1, /Tải tệp mẫu/);
  assert.match(n1, /<li aria-current="step">1\. Chọn tệp<\/li><li aria-disabled="true">2\. Ghép cột/);
  const n5 = ve({ err: M.importErrorView({ code: 'VALIDATION_ERROR', message: 'Tệp có mật khẩu', details: { reason: 'encrypted', field: 'file' } }) });
  assert.match(n5, /data-kind="broken">Tệp có mật khẩu — Cách sửa: bỏ mật khẩu của tệp .*<code class="bz-code">VALIDATION_ERROR · encrypted<\/code>/);
  assert.match(ve({ busy: 'reading' }), /Đang đọc tệp… Chưa ghi gì\./);
});

test('vẽ n2: thiếu cột bắt buộc ⇒ nhãn "thiếu", có *, ô chọn liệt kê tiêu đề của tệp, cột không dùng, Tiếp khoá', () => {
  const err = M.importErrorView({ code: 'VALIDATION_ERROR', message: 'Tệp thiếu cột: Mã tài sản — đổi tiêu đề cột trong tệp hoặc ghép cột tay', details: { field: 'mapping', missing: ['code'], headers: ['Số hiệu', 'Tên tài sản'] } });
  const html = ve({ step: 2, file, err, headers: err.headers, rows: M.mapRows({ fields: meta.form.fields, missing: ['code'], headers: err.headers }) });
  assert.match(html, /data-step="2"/);
  assert.match(html, /<tr data-how="missing"><td data-l="Trường của sổ">Mã tài sản<span class="bz-req" aria-label="bắt buộc"> \*<\/span>/);
  assert.match(html, /<select aria-label="Cột trong tệp cho Mã tài sản"><option value="" selected="">— chọn cột —<\/option><option value="Số hiệu">Số hiệu<\/option><option value="Tên tài sản">Tên tài sản<\/option><\/select>/);
  assert.match(html, /<select aria-label="Cột trong tệp cho Tên tài sản"><option value="">— chọn cột —<\/option><option value="Tên tài sản" selected="">Tên tài sản<\/option>/,
    'cột khớp tên của lõi được đoán sẵn (lỗi thiếu cột không gửi cách khớp các trường khác)');
  assert.match(html, /<select aria-label="Cột trong tệp cho Vị trí"><option value="\u0000auto" selected="">\(tự khớp khi chạy thử\)<\/option><option value="">Bỏ qua<\/option>/,
    'trường chưa đoán được cột ⇒ "tự khớp" được chọn (không hiện nhầm "Bỏ qua"); trường không bắt buộc có Bỏ qua');
  assert.match(html, /Cột trong tệp không dùng<\/b><ul><li>Số hiệu<\/li><\/ul>/, 'cột đã khớp không nằm trong "không dùng"');
  assert.ok(html.indexOf('data-kind="missing"') < html.indexOf('bz-imp-map'), 'lỗi đứng trên bảng (mockup n2)');
  assert.match(html, /Ô chọn liệt kê đúng tiêu đề dòng đầu của tệp\. Bước này chưa ghi gì\./);
  assert.match(html, /Tệp thiếu cột: Mã tài sản .* — Cách sửa: chọn cột cho các trường còn thiếu/);
  // [2026-12-09 09:51 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 bước 2b — nút chân sheet Nhập là ui-kit Btn (aria-busy chỉ khi đang chạy)
  assert.match(html, /<button type="button" disabled="" class="bz-btn bz-btn-primary bz-primary">Tiếp: chạy thử<\/button>/);
});

test('vẽ n3 / n4: có lỗi ⇒ ba số, bảng lỗi theo dòng + trường, câu "không ghi dòng nào", nút ghi khoá; không lỗi ⇒ Ghi N; xong ⇒ Đã ghi N', () => {
  const result = { ok: 2, errors: [{ row: 4, field: 'code', message: 'Mã dạng TS-0001' }], written: false, columns: [], unmatched: [], preview: [{ code: 'TS-0001', name: 'Bàn' }] };
  const rows = M.mapRows({ columns: [{ field: 'code', label: 'Mã tài sản', header: 'Mã tài sản', source: 'auto', required: true }, { field: 'name', label: 'Tên tài sản', header: 'Tên', source: 'mapping', required: true }] });
  const loi = ve({ step: 3, file, result, rows });
  assert.match(loi, /<span data-k="ok"><b>2<\/b> dòng hợp lệ<\/span><span data-k="bad"><b>1<\/b> dòng lỗi<\/span><span data-k="written"><b>0<\/b> đã ghi<\/span>/);
  assert.match(loi, /Có lỗi thì không ghi dòng nào/);
  assert.match(loi, /<td data-l="Dòng">4<\/td><td data-l="Trường">Mã tài sản<\/td><td data-l="Lỗi">Mã dạng TS-0001<\/td>/);
  assert.match(loi, /Tải danh sách lỗi \(\.csv\)/);
  assert.match(loi, /disabled="" class="bz-btn bz-btn-primary bz-primary">Ghi 2 dòng — sửa 1 lỗi trước<\/button>/);
  const tot = ve({ step: 3, file, result: { ...result, errors: [] }, rows });
  assert.match(tot, /<button type="button" class="bz-btn bz-btn-primary bz-primary">Ghi 2 dòng<\/button>/);
  assert.match(tot, /<details class="bz-imp-preview" open=""><summary>Xem trước 1 dòng đầu<\/summary>.*<td data-l="Tên tài sản">Bàn<\/td>/s);
  const xong = ve({ step: 4, written: 2 });
  assert.match(xong, /Đã ghi 2 tài sản\..*Nhập tệp khác.*Xem 2 dòng vừa nhập/s);
  assert.match(xong, /data-done="true">3\. Chạy thử<\/li><li aria-current="step">4\. Ghi/);
});

test('vẽ n7: tệp lớn ⇒ câu chạy nền + ô ghi luôn (mặc định chọn) + "Chạy ở nền"; bốn trạng thái của việc', () => {
  const bg = ve({ step: 2, mode: 'bg', file, bgRows: 12480, rows: M.mapRows({ fields: meta.form.fields }) });
  assert.match(bg, /data-mode="bg"/);
  assert.match(bg, /Tệp lớn \(12\.480 dòng\) sẽ chạy thử và ghi ở nền\..*Bạn nhận chuông khi xong; đóng sheet được\./s);
  assert.match(bg, /<input type="checkbox" checked=""\/> Chạy thử xong mà không lỗi thì ghi luôn/);
  assert.match(bg, />Chạy ở nền<\/button>/);
  const job = (p) => ve({ step: 3, mode: 'bg', file, job: { id: '7', status: 'queued', autoWrite: true, writeRequested: false, total: 12480, checked: 0, written: 0, errorCount: 0, errorsTruncated: false, message: '', fileName: 'lon.csv', ...p } });
  assert.match(job({}), /data-phase="queued".*Đang xếp hàng.*Huỷ việc.*Đóng — chạy tiếp ở nền/s);
  assert.match(job({ status: 'checking', checked: 6240 }), /<progress max="100" value="50"/);
  assert.match(job({ status: 'checking', checked: 6240 }), /6\.240 \/ 12\.480 dòng/);
  const loi = job({ status: 'checked', checked: 12480, errorCount: 37 });
  assert.match(loi, /data-phase="errors".*Chạy thử xong: 37 lỗi — chưa ghi dòng nào\..*Tải danh sách lỗi \(\.csv\)/s);
  assert.doesNotMatch(loi, /<progress/);
  assert.match(job({ status: 'checked', checked: 12480, autoWrite: false }), /Ghi 12\.480 dòng/);
  assert.match(job({ status: 'done', written: 12480 }), /data-step="4".*Đã ghi 12\.480 tài sản\./s);
});

test('vẽ danh sách: có meta.import ⇒ nút "Nhập…"; không có ⇒ không có nút', () => {
  const ds = (m) => renderToStaticMarkup(h(ListScreen, { meta: m, call: async () => ({ data: [] }), search: '', onSearch: () => {}, initial: { rows: [] } }));
  assert.match(ds(meta), /<button type="button" class="bz-import">Nhập…<\/button>/);
  assert.doesNotMatch(ds({ ...meta, import: null }), /bz-import/);
});

// ── QUA HTTP THẬT trên app mẫu ───────────────────────────────────────────────
const { buildViDuApp } = url ? await import('../../../examples/app.mjs') : {};
const { createHttpCall } = await import('../dist/action-client.js');
const built = url ? await buildViDuApp() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => { const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body }); return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() }; };
const csv = (lines) => ({ name: 'tai-san.csv', format: 'csv', content: lines.join('\n'), size: 1 });
const HEAD = 'Mã tài sản,Tên tài sản,Loại,Ngày mua,Nguyên giá';

test('HTTP: màn có import; tệp mẫu giải base64 ra xlsx; chạy thử → ghi; có lỗi ⇒ không ghi; tệp rỗng', { skip }, async () => {
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const man = (await call('core.meta.screens', { key: 'vidu.tai-san' })).screens[0];
  const ids = M.importActions(man);
  assert.equal(ids?.run, 'vidu.tai-san.import');
  const mau = M.decodeDownload(await call(ids.template, {}));
  assert.match(mau.filename, /\.xlsx$/);
  assert.deepEqual([...mau.bytes.slice(0, 2)], [0x50, 0x4b], 'tệp mẫu là zip (xlsx)');

  const tot = csv([HEAD, 'TS-7001,Bàn họp,noi-that,2026-01-05,3000000', 'TS-7002,Ghế xoay,noi-that,2026-01-06,900000']);
  const thu = await M.runImport(call, ids.run, tot, {}, true);
  assert.equal(thu.kind, 'result'); assert.equal(thu.result.ok, 2); assert.deepEqual(thu.result.errors, []); assert.equal(thu.result.written, false);
  assert.deepEqual(M.mapRows({ columns: thu.result.columns }).filter((r) => r.header).map((r) => r.how), ['auto', 'auto', 'auto', 'auto', 'auto']);
  assert.equal((await call('vidu.tai-san.list', { q: 'TS-700' })).data.length, 0, 'chạy thử không ghi');
  const ghi = await M.runImport(call, ids.run, tot, {}, false);
  assert.equal(ghi.result.written, true);
  assert.deepEqual((await call('vidu.tai-san.list', { q: 'TS-700' })).data.map((r) => r.code).sort(), ['TS-7001', 'TS-7002']);

  const loi = await M.runImport(call, ids.run, csv([HEAD, 'TS-7003,Tủ,noi-that,2026-01-07,100', 'SAI,Kệ,noi-that,2026-01-07,100']), {}, false);
  assert.equal(loi.result.written, false); assert.equal(loi.result.errors[0].row, 3); assert.equal(loi.result.errors[0].field, 'code');
  assert.equal((await call('vidu.tai-san.list', { q: 'TS-7003' })).data.length, 0, 'có lỗi ⇒ không ghi dòng nào (Q-N-2)');

  const rong = await M.runImport(call, ids.run, csv([HEAD]), {}, true);
  assert.equal(rong.kind, 'error'); assert.equal(rong.view.kind, 'empty');
});

test('HTTP: thiếu cột ⇒ tiêu đề của tệp ⇒ ghép tay qua; ghi xong lõi nhớ cách ghép (Q-N-1); tiêu đề cũ không còn ⇒ tự bỏ, chạy lại một lần', { skip }, async () => {
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const lech = csv(['Số hiệu,Tên tài sản,Loại,Ngày mua,Nguyên giá', 'TS-7101,Máy in,may-tinh,2026-02-01,4000000']);
  const a = await M.runImport(call, 'vidu.tai-san.import', lech, {}, true);
  assert.equal(a.kind, 'error'); assert.equal(a.view.kind, 'missing');
  assert.deepEqual(a.view.missing, ['code']); assert.deepEqual(a.view.headers, ['Số hiệu', 'Tên tài sản', 'Loại', 'Ngày mua', 'Nguyên giá']);
  const rows = M.mapRows({ fields: (await call('core.meta.screens', { key: 'vidu.tai-san' })).screens[0].form.fields, missing: a.view.missing })
    .map((r) => (r.field === 'code' ? M.chooseColumn(r, 'Số hiệu') : r));
  assert.deepEqual(M.mappingBlocked(rows), []);
  const choice = M.buildMapping(rows);
  assert.deepEqual(choice, { code: 'Số hiệu' });
  const b = await M.runImport(call, 'vidu.tai-san.import', lech, choice, false);
  assert.equal(b.result.written, true);
  assert.deepEqual(await M.loadRemembered(call, 'vidu.tai-san'), { code: 'Số hiệu' }, 'lõi nhớ cách ghép của người này');
  // lần sau tệp không còn cột "Số hiệu" ⇒ cách ghép cũ bị lõi từ chối ⇒ màn bỏ mục cũ, chạy lại một lần với tự khớp
  const c = await M.runImport(call, 'vidu.tai-san.import', csv([HEAD, 'TS-7102,Máy quét,may-tinh,2026-02-02,2000000']), { code: 'Số hiệu' }, true);
  assert.equal(c.kind, 'result'); assert.deepEqual(c.choice, {}); assert.equal(c.result.ok, 1);
});

test('HTTP: tệp hơn 5 000 dòng ⇒ chuyển nền (n7) ⇒ việc nhập xếp hàng ⇒ đọc được ⇒ huỷ', { skip }, async () => {
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const lines = [HEAD]; for (let i = 0; i < 5001; i++) lines.push(`TS-${String(80000 + i)},Hàng ${i},khac,2026-03-01,1000`);
  const lon = csv(lines);
  const a = await M.runImport(call, 'vidu.tai-san.import', lon, {}, true);
  assert.equal(a.kind, 'error'); assert.equal(a.view.kind, 'background'); assert.equal(a.view.rows, 5001);
  const s = await M.startBackground(call, 'vidu.tai-san.import-start', lon, {}, true);
  assert.equal(s.kind, 'job', JSON.stringify(s.view ?? {}));
  assert.equal(s.job.status, 'queued'); assert.equal(s.job.fileName, 'tai-san.csv');
  assert.equal(M.jobView(s.job).phase, 'queued');
  const g = await call('core.imports.get', { id: s.job.id });
  assert.equal(g.id, s.job.id);
  const huy = await call('core.imports.cancel', { id: s.job.id });
  assert.equal(M.jobView(huy).phase, 'cancelled');
});
