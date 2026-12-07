// [2026-12-05 07:34 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-2/3 — Item Type Registry + cổng năng lực (bizcity_item_lifecycle@1 1.0.0): sáu hồ sơ vàng đăng ký được, loại thứ N từ cấu hình, ca âm UIF-AT03.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const c = await import('@bizcity/contracts');
const t = await import('@bizcity/platform/core/item-types');
const clone = (x) => JSON.parse(JSON.stringify(x));
beforeEach(() => t.clearItemTypes());

const fromProfile = (p, over = {}) => ({
  key: `std.${p.id}`, extends: p.id, capabilities: [...p.required], transitions: p.transitions.filter((x) => !x.optional).map((x) => x.id), keys: [...p.keys], ...over,
});
const code = (e) => e?.code;
const rejects = (fn, re) => assert.throws(fn, (e) => { assert.ok(re.test(e.message), `message: ${e.message}`); return true; });

const PLATFORM = process.env.BIZCITY_PLATFORM_DIR ?? fileURLToPath(new URL('../../../../bizcity-platform', import.meta.url));
const MASTER = join(PLATFORM, 'schema/item-lifecycle/golden-profiles.json');
test('hồ sơ vàng trong mã khớp bản chủ của open-platform (sha256)', { skip: !existsSync(MASTER) && `không thấy ${MASTER} (đặt BIZCITY_PLATFORM_DIR)` }, () => {
  const { $comment, ...g } = JSON.parse(readFileSync(MASTER, 'utf8'));
  assert.equal(createHash('sha256').update(JSON.stringify(g)).digest('hex'), c.GOLDEN_SHA256, 'chạy node tools/uif-sync-golden.mjs');
});

test('sáu hồ sơ vàng: loại chuẩn khai đúng đều đăng ký được', () => {
  assert.deepEqual(t.listItemProfiles().map((p) => p.id), ['goods', 'service', 'consumable', 'raw_material', 'tool', 'fixed_asset']);
  for (const p of t.listItemProfiles()) {
    const r = t.defineItemType(fromProfile(p));
    assert.equal(r.profileId, p.id); assert.equal(r.depth, 1); assert.deepEqual(r.warnings, []);
  }
  assert.equal(t.listItemTypes().length, 6);
});

test('UIF-AT01: loại thứ N từ cấu hình, 0 mã, kế thừa hồ sơ tool', () => {
  const tool = t.listItemProfiles().find((p) => p.id === 'tool');
  const r = t.defineItemType(fromProfile(tool, { key: 'retail.display_equipment', label: 'Thiết bị trưng bày', capabilities: [...tool.required, 'serial_tracking'] }));
  assert.equal(r.def.key, 'retail.display_equipment');
  t.assertItemCapability('retail.display_equipment', 'recall');
});

test('UIF-AT03: dịch vụ bật stock, năng lực lạ, xung đột bị chặn', () => {
  const p = (id) => t.listItemProfiles().find((x) => x.id === id);
  rejects(() => t.defineItemType(fromProfile(p('service'), { capabilities: [...p('service').required, 'receive', 'stock'] })), /trái bản chất/);
  rejects(() => t.defineItemType(fromProfile(p('goods'), { key: 'jewelry.gold', capabilities: [...p('goods').required, 'melt_gold'] })), /chưa đăng ký/);
  rejects(() => t.defineItemType(fromProfile(p('fixed_asset'), { key: 'fa.xx', capabilities: [...p('fixed_asset').required, 'allocate_cost'] })), /xung đột/);
  rejects(() => t.defineItemType(fromProfile(p('goods'), { key: 'goods.thieu', capabilities: p('goods').required.filter((x) => x !== 'sell') })), /thiếu năng lực bắt buộc sell/);
  rejects(() => t.defineItemType(fromProfile(p('goods'), { key: 'goods.tt', transitions: ['mua'] })), /thiếu chuyển bắt buộc/);
  assert.equal(t.listItemTypes().length, 0, 'loại sai không được vào sổ');
});

test('R-STD-UIF-4: khai báo không chứa SQL / bảng / mã chạy', () => {
  const g = t.listItemProfiles().find((x) => x.id === 'goods');
  for (const extra of [{ table: 'gold_items' }, { sql: 'DROP TABLE x' }, { handler: 'eval(1)' }]) {
    assert.throws(() => t.defineItemType({ ...fromProfile(g), ...extra }), (e) => code(e) === 'VALIDATION' || /sai/.test(e.message));
  }
  assert.throws(() => t.defineItemType({ ...fromProfile(g), key: 'Gold Item' }), /sai/);
});

test('trace được + bóc tách được: chuyển thêm cần link; keys đủ theo năng lực', () => {
  const tool = t.listItemProfiles().find((x) => x.id === 'tool');
  const base = fromProfile(tool, { key: 'tool.xx' });
  rejects(() => t.defineItemType({ ...base, extra_transitions: [{ id: 'doi', from: 'in_use', to: 'recalled', capability: 'recall' }] }), /thiếu link/);
  t.defineItemType({ ...base, extra_transitions: [{ id: 'doi', from: 'in_use', to: 'recalled', capability: 'recall', link: 'reverses' }] });
  rejects(() => t.defineItemType({ ...fromProfile(tool, { key: 'tool.yy' }), extra_transitions: [{ id: 'hoi_sinh', from: 'disposed', to: 'in_use', capability: 'issue', link: 'source' }] }), /trạng thái cuối/);
  rejects(() => t.defineItemType({ ...fromProfile(tool, { key: 'tool.zz' }), keys: tool.keys.filter((k) => k !== 'holder') }), /thiếu định danh holder/);
  const w = t.defineItemType({ ...fromProfile(tool, { key: 'tool.kk' }), keys: undefined });
  assert.ok(w.warnings.some((m) => /keys/.test(m)), 'thiếu keys chỉ cảnh báo');
});

test('kế thừa loại: ≤ 3 tầng, không bỏ bớt của cha, không vòng', () => {
  const g = t.listItemProfiles().find((x) => x.id === 'goods');
  t.defineItemType(fromProfile(g, { key: 'aa' }));
  const a = t.getItemType('aa').def;
  t.defineItemType({ ...a, key: 'bb', extends: 'aa', version: 1, capabilities: [...a.capabilities, 'reserve', 'release'] });
  const b = t.getItemType('bb').def;
  t.defineItemType({ ...b, key: 'cc', extends: 'bb', capabilities: [...b.capabilities, 'lot_tracking'] });
  assert.equal(t.getItemType('cc').depth, 3);
  const cdef = t.getItemType('cc').def;
  rejects(() => t.defineItemType({ ...cdef, key: 'dd', extends: 'cc' }), /quá 3 tầng/);
  rejects(() => t.defineItemType({ ...a, key: 'ee', extends: 'aa', capabilities: a.capabilities.filter((x) => x !== 'transfer') }), /bỏ bớt/);
  rejects(() => t.defineItemType({ ...a, key: 'ff', extends: 'ff' }), /chính nó/);
  rejects(() => t.defineItemType({ ...a, key: 'gg', extends: 'khong_co' }), /chưa đăng ký loại đó/);
});

test('R-STD-UIF-8: phiên bản — tăng mới đăng ký lại, bản cũ vẫn đọc được', () => {
  const g = t.listItemProfiles().find((x) => x.id === 'goods');
  t.defineItemType(fromProfile(g, { key: 'vv.xx' }));
  rejects(() => t.defineItemType(fromProfile(g, { key: 'vv.xx' })), /phải tăng version/);
  const v2 = t.defineItemType(fromProfile(g, { key: 'vv.xx', version: 2, capabilities: [...g.required, 'reserve', 'release'] }));
  assert.equal(t.getItemType('vv.xx').def.version, 2);
  assert.equal(t.getItemType('vv.xx', 1).def.capabilities.includes('reserve'), false);
  assert.equal(v2.def.capabilities.includes('reserve'), true);
  rejects(() => t.defineItemType(fromProfile(g, { key: 'vv.xx', version: 3, extends: 'tool' })), /không đổi được nơi kế thừa/);
});

test('cổng năng lực và chuyển ở server (R-STD-UIF-12, R-STD-UIF-6)', () => {
  const tool = t.listItemProfiles().find((x) => x.id === 'tool');
  const g = t.listItemProfiles().find((x) => x.id === 'goods');
  t.defineItemType(fromProfile(tool, { key: 'ccdc' }));
  t.defineItemType(fromProfile(g, { key: 'hang' }));
  assert.throws(() => t.assertItemCapability('hang', 'recall'), (e) => code(e) === 'FORBIDDEN');
  assert.throws(() => t.assertItemCapability('khong-co', 'recall'), (e) => code(e) === 'NOT_FOUND');
  assert.deepEqual(t.availableItemTransitions('ccdc', 'received').map((x) => x.id), ['cap_phat']);
  assert.equal(t.itemTransition('ccdc', 'recalled', 'thanh_ly').to, 'disposed');
  assert.throws(() => t.itemTransition('ccdc', 'disposed', 'cap_phat'), (e) => code(e) === 'CONFLICT');
  assert.throws(() => t.itemTransition('ccdc', 'recalled', 'cap_phat'), (e) => code(e) === 'CONFLICT', 'không đi tắt thu hồi → cấp phát qua chuyển không khai');
});

test('uifTraceKeys suy định danh theo năng lực (§2b)', () => {
  assert.deepEqual(c.uifTraceKeys(['purchase'], [], 'service'), ['tenant', 'item_id', 'type_version', 'purpose', 'doc_ref', 'qty', 'uom', 'acceptance_ref']);
  const k = c.uifTraceKeys(['assign_holder', 'recognize_asset', 'produce', 'serial_tracking'], ['lot']);
  for (const x of ['location', 'lot', 'serial', 'holder', 'asset_id', 'production_order']) assert.ok(k.includes(x), x);
});
