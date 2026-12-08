// [2026-12-08 07:32 PM Johnny Chu - Chu Hoàng Anh] S046-14 — lượt C app mỏng: thẻ hướng dẫn, hồ sơ in, cấu hình mẫu in, soi lược đồ rút từ open-ketoan giữ đúng
//   hợp đồng (mã action, đường, quyền app truyền vào); bảng do lõi 0024 tạo, có RLS; phần theo app (quyền, khuôn hồ sơ, tra chi nhánh, mô tả bảng)
//   đi qua tuỳ chọn / đăng ký. Qua HTTP thật trên Postgres thật.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'oc-s046c-'));
const url = await csdlMoi('oc_t_s046_luot_c');
const Fastify = (await import('fastify')).default;
const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
const { helpActions, mountHelpRoutes } = await import('../dist/core/help.js');
const { printProfileActions, mountPrintRoutes } = await import('../dist/core/print.js');
const { registerSchemaCatalog, readSchema, _resetSchemaCatalog } = await import('../dist/core/schema-inspector.js');
const { registerErrorHandler } = await import('../dist/core/http.js');
const { db } = await import('../dist/db/client.js');

test('hợp đồng: 6 action core.help.* + 2 core.print-profile.* giữ mã / đường; quyền ghi hướng dẫn do app chọn, mặc định settings:write', () => {
  const h = helpActions({ write: 'catalog:read' });
  assert.deepEqual(h.map((a) => [a.id, a.expose.http.method, a.expose.http.path]), [
    ['core.help.card-create', 'POST', '/api/v1/help/cards'], ['core.help.card-update', 'PATCH', '/api/v1/help/cards/:id'],
    ['core.help.card-delete', 'DELETE', '/api/v1/help/cards/:id'], ['core.help.place-bind', 'PUT', '/api/v1/help/place'],
    ['core.help.import', 'POST', '/api/v1/help/import'], ['core.help.package-import', 'POST', '/api/v1/help/package/import'],
  ]);
  assert.ok(h.every((a) => a.permission === 'catalog:read' && a.expose.ai === 'deny' && a.expose.mcp === false));
  assert.ok(helpActions().every((a) => a.permission === 'settings:write'));
  assert.deepEqual(printProfileActions().map((a) => [a.id, a.expose.http.method, a.expose.http.path, a.permission]), [
    ['core.print-profile.save', 'PUT', '/api/v1/print-profile', 'settings:write'], ['core.print-profile.delete', 'DELETE', '/api/v1/print-profile', 'settings:write'],
  ]);
});

let app, t1, t2, c;
// Chi nhánh giả của app: HN (cha) ← HN-1.
const CN = { HN: { code: 'HN', parent: null }, 'HN-1': { code: 'HN-1', parent: 'HN' } };
const profileSchema = z.object({ company: z.object({ name: z.string().optional(), phone: z.string().optional() }).partial().optional(), note: z.string().optional() }).strict();
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 's046c-a');
  t2 = await themDonVi(url, 's046c-b');
  c = new pg.Client({ connectionString: url }); await c.connect();
  await c.query(`INSERT INTO users (id, tenant_id, email, full_name, password_hash, role) VALUES (7, $1, 'b@thu.vn', 'B', 'x', 'staff')`, [t1]);
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);
  app.decorateRequest('auth', undefined);
  // Phiên giả: x-thu = "<đơn vị a|b>|<người>|<quyền,quyền>".
  app.addHook('onRequest', async (req) => {
    const h = req.headers['x-thu'];
    if (h) { const [dv, who, perms] = String(h).split('|'); req.auth = nguoi(dv === 'b' ? t2 : t1, Number(who), ...perms.split(',').filter(Boolean)); }
  });
  await mountHelpRoutes(app, { read: 'catalog:read', write: 'catalog:read' });
  await mountPrintRoutes(app, {
    profile: { schema: profileSchema, merge: (...l) => Object.assign({ company: {} }, ...l.filter(Boolean)), compact: (p) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== '')) },
    branch: async (_trx, _tenant, code) => CN[code] ?? null,
  });
  await app.ready();
});
after(async () => { await c?.end(); await app?.close(); await db.destroy(); });

const ADMIN = 'a|1|catalog:read,settings:write';
const go = async (method, path, payload, who = ADMIN) => {
  const r = await app.inject({ method, url: path, headers: who ? { 'x-thu': who } : {}, ...(payload ? { payload } : {}) });
  return { s: r.statusCode, b: r.json() };
};

test('bảng 0024: bốn bảng có, RLS FORCE bật', { skip }, async () => {
  const r = await c.query(`SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = ANY($1) ORDER BY relname`, [['help_cards', 'help_places', 'print_profiles', 'print_template_settings']]);
  assert.deepEqual(r.rows.map((x) => [x.relname, x.relrowsecurity, x.relforcerowsecurity]), [
    ['help_cards', true, true], ['help_places', true, true], ['print_profiles', true, true], ['print_template_settings', true, true]]);
});

test('hướng dẫn: thêm thẻ kèm nơi gắn, đọc nơi, danh sách; quyền app (catalog:read) chặn người thiếu; đơn vị khác không thấy', { skip }, async () => {
  assert.equal((await go('GET', '/api/v1/help/cards', null, 'a|2|documents:read')).s, 403);
  const t = await go('POST', '/api/v1/help/cards', { title: 'Mặt hàng', body: '<p>x</p>', placeKey: 'mat-hang', placeLabel: 'Màn mặt hàng' });
  assert.equal(t.s, 201, JSON.stringify(t.b));
  const p = (await go('GET', '/api/v1/help/place?key=mat-hang')).b.data;
  assert.equal(p.card.title, 'Mặt hàng'); assert.equal(p.label, 'Màn mặt hàng');
  const l = (await go('GET', '/api/v1/help/cards')).b.data;
  assert.equal(l.length, 1); assert.equal(l[0].body, undefined, 'danh sách không kèm nội dung'); assert.deepEqual(l[0].places, [{ key: 'mat-hang', label: 'Màn mặt hàng' }]);
  assert.equal((await go('GET', '/api/v1/help/cards', null, 'b|1|catalog:read')).b.data.length, 0, 'RLS / lọc đơn vị');
  assert.equal((await go('PATCH', `/api/v1/help/cards/${t.b.data.id}`, { title: 'Mặt hàng (sửa)' })).b.data.title, 'Mặt hàng (sửa)');
});

test('hướng dẫn: xuất gói → xem trước ở đơn vị khác (thêm mới) → nhập → xem trước lại (không đổi); xoá thẻ ⇒ nơi gắn trống', { skip }, async () => {
  await go('POST', '/api/v1/help/import', { docs: [{ key: 'kho', title: 'Kho', body: '# Kho' }] });
  const pkg = (await go('GET', '/api/v1/help/export')).b.data;
  assert.equal(pkg.kind, 'bizcity.help-cards'); assert.equal(pkg.cards.length, 2);
  const B = 'b|1|catalog:read';
  assert.deepEqual((await go('POST', '/api/v1/help/package/preview', { package: pkg }, B)).b.data.counts, { new: 2, update: 0, same: 0, placesChanged: 2 });
  assert.deepEqual((await go('POST', '/api/v1/help/package/import', { package: pkg }, B)).b.data, { added: 2, updated: 0, same: 0, bound: 2 });
  assert.deepEqual((await go('POST', '/api/v1/help/package/preview', { package: pkg }, B)).b.data.counts, { new: 0, update: 0, same: 2, placesChanged: 0 });
  const id = (await go('GET', '/api/v1/help/place?key=kho', null, B)).b.data.card.id;
  assert.equal((await go('DELETE', `/api/v1/help/cards/${id}`, null, B)).s, 200);
  assert.equal((await go('GET', '/api/v1/help/place?key=kho', null, B)).b.data.card, null);
  assert.equal((await go('POST', '/api/v1/help/package/preview', { package: { kind: 'khac', version: 1, cards: [] } }, B)).s, 400);
});

test('hồ sơ in: lớp đơn vị ← chi nhánh cha ← chi nhánh (tra chi nhánh của app); khuôn app chặn trường lạ; chi nhánh lạ ⇒ 400; bỏ lớp chi nhánh', { skip }, async () => {
  assert.equal((await go('PUT', '/api/v1/print-profile', { profile: { company: { name: 'Cty A', phone: '1' } } })).s, 200);
  await go('PUT', '/api/v1/print-profile', { branchCode: 'HN', profile: { company: { phone: '2' }, note: '' } });
  await go('PUT', '/api/v1/print-profile', { branchCode: 'HN-1', profile: { note: 'shop' } });
  const e = (await go('GET', '/api/v1/print-profile?branchCode=HN-1', null, 'a|2|')).b.data;
  assert.deepEqual(e.effective, { company: { phone: '2' }, note: 'shop' }, 'gộp nông theo hàm app: lớp sau thắng');
  assert.deepEqual(e.branch, { note: 'shop' }); assert.deepEqual(e.tenant, { company: { name: 'Cty A', phone: '1' } });
  assert.deepEqual((await go('GET', '/api/v1/print-profile?branchCode=HN')).b.data.branch, { company: { phone: '2' } }, 'compact của app bỏ chuỗi rỗng');
  assert.equal((await go('PUT', '/api/v1/print-profile', { profile: { la: 1 } })).s, 400, 'khuôn strict của app');
  assert.equal((await go('PUT', '/api/v1/print-profile', { branchCode: 'XX', profile: {} })).s, 400);
  assert.equal((await go('PUT', '/api/v1/print-profile', { profile: {} }, 'a|2|catalog:read')).s, 403);
  await go('DELETE', '/api/v1/print-profile?branchCode=HN-1');
  assert.equal((await go('GET', '/api/v1/print-profile?branchCode=HN-1')).b.data.branch, null);
  assert.equal((await go('DELETE', '/api/v1/print-profile?branchCode=')).s, 400, 'không bỏ được lớp cả đơn vị');
});

test('mẫu in: tự đặt cho mình không cần quyền cấu hình; đơn vị cần settings:write; một mặc định mỗi màn; áp theo chi nhánh + người; bỏ cấu hình', { skip }, async () => {
  const U7 = 'a|7|';
  assert.equal((await go('PUT', '/api/v1/print-templates/settings', { templateCode: 'BH10:a5', scope: 'user', scopeRef: '7', isDefault: true }, U7)).s, 200);
  assert.equal((await go('PUT', '/api/v1/print-templates/settings', { templateCode: 'BH10:a5', scope: 'tenant' }, U7)).s, 403);
  assert.equal((await go('PUT', '/api/v1/print-templates/settings', { templateCode: 'BH10:a5', scope: 'user', scopeRef: '99' })).s, 400, 'người dùng lạ');
  assert.equal((await go('PUT', '/api/v1/print-templates/settings', { templateCode: 'BH10:a5', scope: 'user', scopeRef: 'abc' })).s, 400, 'mã sai kiểu ⇒ 400, không lỗi CSDL');
  assert.equal((await go('PUT', '/api/v1/print-templates/settings', { templateCode: 'BH10:a5', scope: 'branch', scopeRef: 'XX' })).s, 400);
  await go('PUT', '/api/v1/print-templates/settings', { templateCode: 'BH10:a5', scope: 'tenant', isDefault: true });
  await go('PUT', '/api/v1/print-templates/settings', { templateCode: 'BH10:a4', scope: 'tenant', isDefault: true, overrides: { title: 'PHIẾU', copies: 2 } });
  await go('PUT', '/api/v1/print-templates/settings', { templateCode: 'BH10:a4', scope: 'branch', scopeRef: 'HN', isEnabled: false });
  const all = (await go('GET', '/api/v1/print-templates/settings?scope=tenant')).b.data;
  assert.deepEqual(all.map((x) => [x.templateCode, x.isDefault]), [['BH10:a4', true], ['BH10:a5', false]], 'một mặc định mỗi màn');
  const eff = (await go('GET', '/api/v1/print-templates/effective?branchCode=HN-1', null, U7)).b.data;
  assert.deepEqual(eff.branches, ['HN-1', 'HN']); assert.equal(eff.userId, '7');
  assert.deepEqual(eff.settings.map((x) => `${x.templateCode}@${x.scope}`).sort(), ['BH10:a4@branch', 'BH10:a4@tenant', 'BH10:a5@tenant', 'BH10:a5@user']);
  assert.equal((await go('GET', '/api/v1/print-templates/settings?scope=user', null, 'a|8|')).b.data.length, 0, 'người khác không thấy cấu hình riêng của 7');
  assert.equal((await go('PUT', '/api/v1/print-templates/settings', { templateCode: 'BH10:a5', scope: 'tenant', isEnabled: false, isDefault: true })).s, 400);
  assert.equal((await go('PUT', '/api/v1/print-templates/settings', { templateCode: 'BH10:a5', scope: 'tenant', overrides: { la: 1 } })).s, 400);
  assert.deepEqual((await go('DELETE', '/api/v1/print-templates/settings?templateCode=BH10:a5&scope=user&scopeRef=7', null, U7)).b.data, { removed: true });
  const audit = await c.query(`SELECT count(*)::int n FROM audit_logs WHERE tenant_id = $1 AND action LIKE 'settings.print-template%'`, [t1]);
  assert.ok(audit.rows[0].n >= 5, 'mỗi lần ghi có nhật ký');
});

test('soi lược đồ: đọc pg_catalog + mô tả app đăng ký (gộp, khoá sau thắng); chưa đăng ký ⇒ nhóm other', { skip }, async () => {
  _resetSchemaCatalog();
  const raw = await readSchema();
  const hc = raw.tables.find((t) => t.name === 'help_cards');
  assert.equal(hc.group, 'other'); assert.equal(hc.label, 'help_cards');
  assert.deepEqual(hc.primaryKey, ['id']);
  assert.deepEqual(raw.tables.find((t) => t.name === 'help_places').columns.find((x) => x.name === 'card_id').references, { table: 'help_cards', column: 'id' }, 'khoá ngoại đánh dấu trên cột');
  assert.ok(raw.tables.find((t) => t.name === 'help_places').foreignKeys.some((f) => f.refTable === 'help_cards'));
  registerSchemaCatalog({ groups: [{ key: 'ht', label: 'Hệ thống', summary: 'a' }], tables: { help_cards: { group: 'ht', label: 'Thẻ hướng dẫn', purpose: 'x' } }, columnNotes: { source_key: 'Khoá nguồn' } });
  registerSchemaCatalog({ groups: [{ key: 'ht', label: 'Hệ thống (2)', summary: 'b' }] });
  const s = await readSchema();
  assert.deepEqual(s.groups, [{ key: 'ht', label: 'Hệ thống (2)', summary: 'b' }]);
  assert.equal(s.tables[0].name, 'help_cards', 'bảng đã khai đứng đầu theo thứ tự khai');
  assert.equal(s.tables[0].label, 'Thẻ hướng dẫn');
  const col = s.tables[0].columns.find((x) => x.name === 'source_key');
  assert.ok(col.comment, 'có COMMENT ⇒ không cần hint'); assert.equal(col.hint, null);
  _resetSchemaCatalog();
});
