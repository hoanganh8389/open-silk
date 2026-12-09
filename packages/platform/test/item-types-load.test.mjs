// [2026-12-10 12:28 AM Johnny Chu - Chu Hoàng Anh] DU-I1 — bộ nạp khai báo loại vật phẩm ở lõi (`loadItemTypes` / `loadItemTypesFile`):
//   nạp đủ sáu hồ sơ của khuôn, cha trước con dù khai ngược thứ tự, nạp lại vô hại (khởi động lại / nạp lại module), cùng phiên bản khác nội dung ⇒ CONFLICT,
//   vòng / thiếu cha ⇒ VALIDATION không đăng ký nửa chừng của vòng, khai sự kiện bước của module. Thuần (không CSDL).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const T = await import('../dist/core/item-types.js');
const E = await import('../dist/core/item-events.js');
const DECL = fileURLToPath(new URL('../../../templates/item-business-app/bizcity.item-lifecycle.json', import.meta.url));
beforeEach(() => { T.clearItemTypes(); E.clearItemStepEvents(); });
const code = (c) => (e) => { assert.equal(e?.code, c, e?.message); return true; };
const prof = (id) => T.listItemProfiles().find((p) => p.id === id);
const base = (key, ext, over = {}) => { const p = prof(ext) ?? prof('tool'); return { key, extends: ext, capabilities: [...p.required], transitions: p.transitions.filter((x) => !x.optional).map((x) => x.id), ...over }; };

test('nạp tệp khai của khuôn: đủ sáu hồ sơ vàng, khai sự kiện bước của module', () => {
  const keys = T.loadItemTypesFile(DECL, { module: 'mine' });
  assert.equal(keys.length, 6);
  assert.deepEqual(new Set(keys.map((k) => T.getItemType(k).profileId)), new Set(['goods', 'raw_material', 'consumable', 'tool', 'fixed_asset', 'service']));
  assert.deepEqual(E.listItemStepEventTypes(), ['mine.item.stepped']);
});

test('nạp lại cùng khai báo là vô hại (khởi động lại, nạp lại module) — không nhân phiên bản', () => {
  const a = T.loadItemTypesFile(DECL, { module: 'mine' });
  const b = T.loadItemTypesFile(DECL, { module: 'mine' });
  assert.deepEqual(b, a);
  assert.equal(T.listItemTypes().length, 6);
});

test('cha trước con dù khai ngược thứ tự; con kế thừa loại đã nạp', () => {
  const cha = base('app.cong_cu', 'tool');
  const con = { ...base('app.may_quet', 'app.cong_cu'), capabilities: cha.capabilities, transitions: cha.transitions };
  assert.deepEqual(T.loadItemTypes({ types: [con, cha] }), ['app.cong_cu', 'app.may_quet']);
  assert.equal(T.getItemType('app.may_quet').depth, 2);
});

test('cùng khoá + cùng phiên bản mà nội dung khác ⇒ CONFLICT; tăng version thì nạp được, bản cũ giữ', () => {
  T.loadItemTypes({ types: [base('app.hang', 'goods')] });
  const p = prof('goods'); const opt = p.transitions.find((x) => x.optional);
  const doi = base('app.hang', 'goods', { transitions: [...base('app.hang', 'goods').transitions, opt.id], capabilities: [...new Set([...p.required, ...(p.optional ?? [])])] });
  assert.throws(() => T.loadItemTypes({ types: [doi] }), code('CONFLICT'));
  T.loadItemTypes({ types: [{ ...doi, version: 2 }] });
  assert.equal(T.getItemType('app.hang').def.version, 2);
  assert.equal(T.getItemType('app.hang', 1).def.version, 1, 'chứng từ cũ ghim v1 vẫn đọc được');
});

test('vòng kế thừa / thiếu cha ⇒ VALIDATION; khai báo thiếu types ⇒ VALIDATION; tệp hỏng ⇒ VALIDATION', () => {
  assert.throws(() => T.loadItemTypes({ types: [base('app.a', 'app.b'), base('app.b', 'app.a')] }), code('VALIDATION_ERROR'));
  assert.equal(T.getItemType('app.a'), undefined);
  assert.throws(() => T.loadItemTypes({ types: [base('app.c', 'app.khong_co')] }), code('VALIDATION_ERROR'));
  assert.throws(() => T.loadItemTypes({}), code('VALIDATION_ERROR'));
  assert.throws(() => T.loadItemTypesFile(fileURLToPath(new URL('./khong-co.json', import.meta.url))), code('VALIDATION_ERROR'));
});
