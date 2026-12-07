// [2026-11-30 08:35 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-62 — app mẫu QUA HTTP thật: action-client của web-shell ⇒ Fastify (inject) ⇒ authPlugin ⇒ mountActions ⇒ Postgres.
//   Bắt được loại lỗi mà test gọi thẳng runAction bỏ sót (L-01 route công khai, L-06 thứ tự migration, L-10 quyền không có trong lõi).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_app_mau_http');
const { buildViDuApp } = await import('../../../examples/app.mjs');
const { createHttpCall } = await import('../dist/action-client.js');
const built = url ? await buildViDuApp() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

/** fetch ⇒ app.inject: action-client đi đúng đường HTTP của app, không mở cổng. */
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};
const callWith = (headers) => createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => headers });
const ma = async (p) => { try { await p; return 'OK'; } catch (e) { return e.code; } };

test('qua HTTP: menu + màn từ máy chủ (vai owner thật thấy nút Duyệt); không khoá ⇒ UNAUTHORIZED', { skip }, async () => {
  const call = callWith({ 'x-api-key': built.key });
  const menu = await call('core.meta.menu', {});
  // [2026-12-02 07:40 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — thêm màn vidu.tai-san-kt (Tài sản kèm phần mở rộng của app kế toán mẫu)
  assert.deepEqual(menu.groups.flatMap((g) => g.items.map((i) => i.screen)), ['vidu.tai-san', 'vidu.tai-san-kt', 'vidu.don-nghi', 'vidu.nhan-vien']);
  const man = (await call('core.meta.screens', { key: 'vidu.don-nghi' })).screens[0];
  assert.ok(man.actions.some((a) => a.id === 'vidu.don-nghi.duyet'), 'quyền module vidu:duyet-nghi có trong vai owner');
  assert.ok(man.bulk.some((a) => a.id === 'vidu.don-nghi.duyet'));
  assert.equal(await ma(callWith({})('vidu.tai-san.list', {})), 'UNAUTHORIZED');
});

test('qua HTTP: thêm / danh sách / sửa / Duyệt bằng action-client; lỗi về đúng phong bì lõi (mã, trường)', { skip }, async () => {
  const call = callWith({ 'x-api-key': built.key });
  const ts = await call('vidu.tai-san.create', { code: 'ts-0100', name: 'Máy chiếu', loai: 'may-tinh', ngay_mua: '2026-05-01', nguyen_gia: '15000000' });
  assert.equal(ts.code, 'TS-0100');
  const ds = await call('vidu.tai-san.list', { 'f.loai.eq': 'may-tinh' });
  assert.deepEqual(ds.data.map((r) => r.code), ['TS-0100']);
  assert.ok('nextCursor' in ds.meta || ds.meta, 'list trả { data, meta } — quy ước Call');
  await call('vidu.tai-san.update', { id: ts.id, trang_thai: 'sua-chua' });
  assert.equal((await call('vidu.tai-san.get', { id: ts.id })).trang_thai, 'sua-chua');
  await assert.rejects(call('vidu.tai-san.create', { code: 'TS-0100', name: 'Trùng', loai: 'xe', ngay_mua: '2026-05-01', nguyen_gia: '1' }), (e) => e.code === 'CONFLICT' && e.status === 409);
  await assert.rejects(call('vidu.tai-san.create', { code: 'TS-0101', name: 'Lẻ', loai: 'xe', ngay_mua: '2026-05-01', nguyen_gia: '1.5' }), (e) => e.code === 'VALIDATION_ERROR');

  const dn = await call('vidu.don-nghi.create', { code: 'DN-0100', nhan_vien: 'Lan', loai: 'phep-nam', tu_ngay: '2026-12-01', den_ngay: '2026-12-01', so_ngay: '1' });
  assert.deepEqual(await call('vidu.don-nghi.duyet', { id: dn.id }), { id: dn.id, trang_thai: 'da-duyet' });
  // L-34: đầu ra Duyệt KHÔNG phải bản ghi — chi tiết phải đọc lại (web-shell làm vậy); bản ghi đọc lại có đủ trường
  const sau = await call('vidu.don-nghi.get', { id: dn.id });
  assert.deepEqual([sau.trang_thai, sau.nguoi_duyet, sau.nhan_vien], ['da-duyet', 'Chủ thử', 'Lan']);
  await assert.rejects(call('vidu.don-nghi.duyet', { id: dn.id }), (e) => e.code === 'CONFLICT');
});

// [2026-12-01 12:15 AM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-01 — đã sửa ở lõi (authPlugin đọc phiên tuỳ chọn trên route công khai): bỏ skip, thêm ca khoá sai / không khoá
test('L-01: route lõi tự gắn cho action public đọc phiên khi có khoá; khoá sai / không khoá ⇒ như khách, không 401', { skip }, async () => {
  const goi = (url, headers) => built.app.inject({ method: 'GET', url, headers }); // app mẫu nay gắn đúng như lõi tự gắn (không còn đường vòng)
  const co = await goi('/api/v1/meta/menu', { 'x-api-key': built.key });
  assert.ok(co.json().data.groups.length > 0, 'có khoá ⇒ menu theo quyền');
  assert.ok((await goi('/api/v1/meta/screens', { 'x-api-key': built.key })).json().data.screens.length > 0);
  for (const h of [{}, { 'x-api-key': 'vidu_khoa-sai-khong-ton-tai-0000' }, { authorization: 'Bearer khong-phai-jwt' }]) {
    const r = await goi('/api/v1/meta/menu', h);
    assert.equal(r.statusCode, 200, 'route công khai không bao giờ 401');
    assert.equal(r.json().data.groups.length, 0, 'khách ⇒ menu rỗng');
  }
});

// [2026-11-30 10:23 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-33 — trường tham chiếu QUA HTTP: metadata có ref, ô chọn gọi đúng list (q + cursor),
//   nhãn đọc bằng get, tham chiếu sai bị máy chủ từ chối (giao diện không tự kiểm)
test('L-33: tham chiếu "Người giữ" qua HTTP — metadata ref, ô chọn tìm + phân trang, nhãn qua get, tham chiếu sai bị từ chối', { skip }, async () => {
  const call = callWith({ 'x-api-key': built.key });
  const ids = [];
  for (let i = 1; i <= 3; i++) ids.push((await call('vidu.nhan-vien.create', { code: `NV-00${i}`, name: ['Lan', 'Minh', 'Hùng'][i - 1], phong_ban: 'Kho' })).id);
  const man = (await call('core.meta.screens', { key: 'vidu.tai-san' })).screens[0];
  const f = man.form.fields.find((x) => x.name === 'nguoi_giu');
  assert.equal(f.kind, 'ref');
  assert.deepEqual({ list: f.ref.list, get: f.ref.get, value: f.ref.value }, { list: 'vidu.nhan-vien.list', get: 'vidu.nhan-vien.get', value: 'id' });
  // ô chọn: đúng lời gọi RefPicker làm (q, rồi cursor của trang sau)
  const timLan = await call(f.ref.list, { q: 'Lan' });
  assert.deepEqual(timLan.data.map((r) => r[f.ref.display]), ['Lan']);
  const trang1 = await call(f.ref.list, { limit: 2 });
  assert.equal(trang1.data.length, 2);
  assert.ok(trang1.meta.nextCursor, 'có trang sau');
  const trang2 = await call(f.ref.list, { limit: 2, cursor: trang1.meta.nextCursor });
  assert.equal(trang2.data.length, 1, 'trang sau đọc tiếp bằng cursor');
  // ghi tham chiếu thật, đọc nhãn như RefLabel
  const ts = await call('vidu.tai-san.create', { code: 'TS-0200', name: 'Máy quét', loai: 'may-tinh', ngay_mua: '2026-06-01', nguyen_gia: '9000000', nguoi_giu: ids[1] });
  const lai = await call('vidu.tai-san.get', { id: ts.id });
  assert.equal(lai.nguoi_giu, ids[1]);
  assert.equal((await call(f.ref.get, { id: lai.nguoi_giu }))[f.ref.display], 'Minh');
  // máy chủ chặn khi giao diện bị lách
  await assert.rejects(call('vidu.tai-san.create', { code: 'TS-0201', name: 'Lách', loai: 'xe', ngay_mua: '2026-06-01', nguyen_gia: '1', nguoi_giu: '999999' }), (e) => e.code === 'VALIDATION_ERROR' && e.details?.field === 'nguoi_giu');
});

// [2026-12-03 08:37 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP KG (L-62) — VẼ màn chi tiết từ đúng dữ liệu máy chủ trả qua HTTP (kiem-man KG-1: mỗi màn có test HTTP)
test('qua HTTP ⇒ VẼ DetailScreen: đơn nghỉ đọc bằng detail.action thật; trường, nhãn trạng thái, nút Duyệt theo quyền vai owner', { skip }, async () => {
  const { createElement: h } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { DetailScreen } = await import('../dist/components.js');
  const call = callWith({ 'x-api-key': built.key });
  const man = (await call('core.meta.screens', { key: 'vidu.don-nghi' })).screens[0];
  const dn = await call('vidu.don-nghi.create', { code: 'DN-0200', nhan_vien: 'Hùng', loai: 'phep-nam', tu_ngay: '2026-12-03', den_ngay: '2026-12-04', so_ngay: '2' });
  const rec = await call(man.detail.action, { id: dn.id });
  const html = renderToStaticMarkup(h(DetailScreen, { meta: man, call, id: String(dn.id), initial: rec }));
  assert.match(html, /DN-0200/); assert.match(html, /Hùng/);
  assert.ok(!/cho-duyet/.test(html), 'trạng thái hiện nhãn, không hiện mã enum (L-13)');
  assert.ok(man.actions.some((a) => a.id === 'vidu.don-nghi.duyet') && /Duyệt/.test(html), 'nút Duyệt có trên màn vì vai owner thật có quyền vidu:duyet-nghi');
});
