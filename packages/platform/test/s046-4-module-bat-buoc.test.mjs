// [2026-12-08 07:42 PM Johnny Chu - Chu Hoàng Anh] S046-4 — module bắt buộc (`required: true`) trên Postgres thật:
//   core.module.disable / setModuleEnabled từ chối tắt; bật lại vẫn được (no-op); uninstallModules không gỡ, ghi UAR_MODULE_REQUIRED, module thường cùng lượt
//   vẫn gỡ; core.module.list trả `required` cho màn Phân hệ khoá công tắc. open-ketoan (PHASE-046) bỏ bản `core.module.*` riêng khi có cờ này.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_module_bat_buoc');
const L = await import('../dist/core/module-lifecycle.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

let t;
before(async () => { if (url) t = await themDonVi(url, 'mbb-1'); });
after(async () => { await db.destroy(); });

const goc = { manifest: { key: 'mbb-so', version: '1.0.0', label: 'Sổ' }, required: true };
const thuong = { manifest: { key: 'mbb-phu', version: '1.0.0', label: 'Phụ' } };
const mods = [goc, thuong];
const tx = (fn) => db.transaction().execute(fn);

test('S046-4 module bắt buộc: không tắt ở đơn vị, không gỡ khỏi bản cài; list trả required', { skip }, async () => {
  L.registerModules(mods);
  assert.deepEqual((await L.installModules(mods, { by: 'test', hashOf: L.hashOfIdentity, connectionString: url })).errors, []);

  // tắt ở đơn vị: hàm và action cùng chặn; module thường tắt được
  await assert.rejects(tx((x) => L.setModuleEnabled(x, { tenantId: t, key: 'mbb-so', enabled: false, by: 'user:1' }, mods)), /mbb-so: module bắt buộc/);
  const qt = nguoi(t, 1, 'settings:write');
  await assert.rejects(runAction(L.moduleDisableAction, { key: 'mbb-so', reason: 'thử tắt' }, { auth: qt, requestId: 'mbb-1', idempotencyKey: 'mbb-key-0001' }), /module bắt buộc/);
  await tx((x) => L.setModuleEnabled(x, { tenantId: t, key: 'mbb-so', enabled: true, by: 'user:1' }, mods));
  await tx((x) => L.setModuleEnabled(x, { tenantId: t, key: 'mbb-phu', enabled: false, by: 'user:1' }, mods));
  const off = (await db.selectFrom('tenant_modules').select(['module_key', 'enabled']).where('tenant_id', '=', t).execute()).filter((r) => !r.enabled).map((r) => r.module_key);
  assert.deepEqual(off, ['mbb-phu']);

  // màn Phân hệ
  const r = await runAction(L.moduleListAction, {}, { auth: nguoi(t, 1, 'conformance:read'), requestId: 'mbb-2' });
  const by = Object.fromEntries(r.data.modules.map((m) => [m.key, m.required]));
  assert.deepEqual(by, { 'mbb-phu': false, 'mbb-so': true });

  // gỡ khỏi bản cài: bắt buộc bị từ chối, module thường cùng lượt vẫn gỡ
  const rep = await L.uninstallModules(mods, ['mbb-so', 'mbb-phu'], { by: 'test' });
  assert.deepEqual(rep.uninstalled, ['mbb-phu']);
  assert.equal(rep.errors.length, 1);
  assert.match(rep.errors[0], /^mbb-so: .*UAR_MODULE_REQUIRED/);
  const st = Object.fromEntries((await db.selectFrom('module_registry').select(['key', 'status']).execute()).map((x) => [x.key, x.status]));
  assert.equal(st['mbb-so'], 'active');
  assert.equal(st['mbb-phu'], 'disabled');
});
