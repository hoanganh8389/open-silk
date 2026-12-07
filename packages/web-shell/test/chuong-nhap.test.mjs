// [2026-12-04 07:19 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 đợt 2 — chuông thông báo + mở lại việc nhập nền từ /imports/<id> (mockup n7 khung chuông, chủ duyệt 2026-12-03):
//   (1) phần thuần; (2) vẽ chuông (số chưa đọc, chấm, dòng phụ, "Đánh dấu đã đọc"; rỗng) và màn mở lại việc (đã ghi / có lỗi / không còn);
//   (3) QUA HTTP THẬT trên app mẫu: nhập nền 5 001 dòng ⇒ dispatcher thật chạy việc ⇒ chuông có mục "/imports/<id>" của người nhập ⇒ mở lại việc ⇒ đánh dấu đã đọc.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_chuong_nhap');
const B = await import('../dist/notify-bell.js');
const M = await import('../dist/import-model.js');

test('thuần: /imports/<id> ⇒ mã việc; đường dẫn khác ⇒ null; mục chưa đọc; giờ', () => {
  assert.deepEqual(['/imports/42', '/imports/x', '/imports/42/errors', '/documents/1', null, undefined].map(B.importLink), ['42', null, null, null, null, null]);
  assert.deepEqual(B.unreadIds([{ id: '1', read: false }, { id: '2', read: true }, { id: '3', read: false }]), ['1', '3']);
  assert.match(B.timeOf('2026-12-04T15:21:00'), /^\d{2}:\d{2}$/);
  assert.equal(B.timeOf('khong-phai-ngay'), '');
});

const item = (id, title, read = false, body = null, link = `/imports/${id}`) => ({ id, source: 'bizcity', title, body, link, createdAt: '2026-12-04T22:58:00', read });
test('vẽ chuông: số chưa đọc, bảng có chấm chưa đọc / đã đọc, dòng phụ, "Đánh dấu đã đọc"; rỗng; không có lõi ⇒ không vẽ', () => {
  const ve = (initial, initialOpen = true) => renderToStaticMarkup(h(B.NotificationBell, { call: async () => ({}), initial, initialOpen }));
  const html = ve({ unread: 2, items: [item('7', 'Nhập tài sản: chạy thử xong, 17 dòng lỗi', false, 'tai-san.xlsx · không ghi dòng nào'), item('8', 'Nhập tài sản: đã ghi 12 480 dòng'), item('5', 'Cũ', true)] });
  assert.match(html, /aria-label="Thông báo — 2 chưa đọc">🔔<b class="bz-bell-n">2<\/b><\/button>/);
  assert.match(html, /<b>🔔 Thông báo<\/b><button type="button" class="bz-bell-all">Đánh dấu đã đọc<\/button>/);
  assert.match(html, /<span class="bz-bell-dot" aria-hidden="true"><\/span><span><b>Nhập tài sản: chạy thử xong, 17 dòng lỗi<\/b><small class="bz-hint">tai-san\.xlsx · không ghi dòng nào · \d{2}:\d{2}<\/small>/);
  assert.match(html, /<li data-read="true"><button type="button"><span class="bz-bell-dot bz-off"/);
  assert.match(ve({ unread: 0, items: [] }), /Chưa có thông báo\./);
  assert.doesNotMatch(ve({ unread: 0, items: [] }), /bz-bell-n|bz-bell-all/, 'không có chưa đọc ⇒ không số, không nút đánh dấu');
  assert.doesNotMatch(ve({ unread: 120, items: [] }, false), /bz-bell-pop/, 'đóng ⇒ không bảng');
  assert.match(ve({ unread: 120, items: [] }, false), /<b class="bz-bell-n">99\+<\/b>/);
});

const meta = { key: 'vidu.tai-san', entity: 'vidu.tai-san', class: 'record', label: 'Tài sản', views: ['list'], list: null, form: { fields: [] }, detail: null, actions: [], bulk: [], export: null,
  import: { verb: 'import', id: 'vidu.tai-san.import', label: 'Nhập', effect: 'write', permission: 'documents:write' } };
const job = (p) => ({ id: '42', entity: 'vidu.tai-san', status: 'done', autoWrite: true, writeRequested: false, total: 5001, checked: 5001, written: 5001, errorCount: 0, errorsTruncated: false, message: '', fileName: 'lon.csv', ...p });
test('vẽ màn mở lại việc nhập: đã ghi ⇒ bước ④ "Đã ghi N"; có lỗi ⇒ khung n7 có lỗi + tải .csv; không còn ⇒ câu 7 ngày; thiếu quyền ⇒ câu + mã', () => {
  const ve = (initial) => renderToStaticMarkup(h(B.ImportJobView, { call: async () => ({}), id: '42', onClose: () => {}, initial }));
  assert.match(ve({ job: job({}), meta }), /data-step="4" data-mode="bg".*Đã ghi 5\.001 tài sản\./s);
  const loi = ve({ job: job({ status: 'checked', written: 0, errorCount: 37 }), meta });
  assert.match(loi, /data-phase="errors".*Chạy thử xong: 37 lỗi — chưa ghi dòng nào\..*Tải danh sách lỗi \(\.csv\)/s);
  assert.match(ve({ error: { code: 'NOT_FOUND', message: 'x' } }), /role="status">Việc nhập này không còn — kết quả và danh sách lỗi chỉ giữ 7 ngày\./);
  assert.match(ve({ error: { code: 'FORBIDDEN', message: 'Chưa có quyền' } }), /role="alert">Chưa có quyền<code class="bz-code"> FORBIDDEN<\/code>/);
});

// ── QUA HTTP THẬT trên app mẫu ───────────────────────────────────────────────
const { buildViDuApp } = url ? await import('../../../examples/app.mjs') : {};
const { createHttpCall } = await import('../dist/action-client.js');
const built = url ? await buildViDuApp() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => { const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body }); return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() }; };

test('HTTP: nhập nền ⇒ việc chạy xong ⇒ chuông của người nhập có /imports/<id> ⇒ mở lại đúng việc (đã ghi) ⇒ đánh dấu đã đọc', { skip }, async () => {
  const EV = await import('../../platform/dist/core/events.js');
  const IJ = await import('../../platform/dist/entity/import-jobs.js');
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const truoc = await call('core.notify.mine', {});
  const lines = ['Mã tài sản,Tên tài sản,Loại,Ngày mua,Nguyên giá']; for (let i = 0; i < 5001; i++) lines.push(`TS-${String(90000 + i)},Hàng ${i},khac,2026-03-01,1000`);
  const s = await M.startBackground(call, 'vidu.tai-san.import-start', { name: 'lon.csv', format: 'csv', content: lines.join('\n'), size: 1 }, {}, true);
  assert.equal(s.kind, 'job', JSON.stringify(s.view ?? {}));
  for (let i = 0; i < 50; i++) { const r = await EV.dispatchOnce({ consumers: [IJ.importJob.id], limit: 50 }); if (!r.done && !r.failed && !r.dead && !r.duplicate && !r.skipped) break; }
  const sau = await call('core.notify.mine', {});
  const moi = sau.items.find((i) => B.importLink(i.link) === s.job.id);
  assert.ok(moi, `chuông có mục /imports/${s.job.id}`);
  assert.equal(moi.read, false); assert.equal(sau.unread, truoc.unread + 1);
  assert.match(moi.title, /5\s?001|5\.001/);
  const lai = await call('core.imports.get', { id: B.importLink(moi.link) });
  assert.equal(lai.status, 'done'); assert.equal(lai.written, 5001); assert.equal(M.jobView(lai).phase, 'done');
  const man = (await call('core.meta.screens', {})).screens.find((m) => m.entity === lai.entity && m.import);
  assert.equal(man?.key, 'vidu.tai-san', 'tìm được màn có nhập của thực thể (ImportJobView)');
  await call('core.notify.read', { ids: B.unreadIds(sau.items) });
  assert.equal((await call('core.notify.mine', {})).unread, 0);
});
