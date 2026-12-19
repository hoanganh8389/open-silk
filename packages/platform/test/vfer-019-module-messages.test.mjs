// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-19 01:09 AM Võ Hoàng] PHASE-008 VFER-019 — defineModule khai `messages` (vùng tên = khoá module), kiểm trước khi đăng ký; menu web có labelKey thuộc module (đóng góp)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_vfer019');
const S = await import('../../module-sdk/dist/index.js');
const W = await import('../../module-sdk/dist/web.js');
const I = await import('../dist/core/i18n.js');
const ST = await import('../dist/core/settings.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');
after(async () => { await db.destroy(); });

const manifest = (key) => ({ contract: 'bizcity_module@1', id: `bizcity.${key}`, key, kind: 'module', version: '1.0.0', label: key, requires: { capabilities: [] }, actions: [] });
const loi = (def) => { try { S.defineModule(def); return 'OK'; } catch (e) { return e.message; } };

test('defineModule `messages`: đăng ký vùng tên = khoá module; t() và translateLabel dùng được; ModuleDef giữ messages', () => {
  const messages = { vi: { 'menu.kho': 'Kho của tôi', 'chao': 'Chào {ten}' }, en: { 'menu.kho': 'My warehouse', 'chao': 'Hello {ten}' } };
  const m = S.defineModule({ manifest: manifest('vfer19-a'), messages });
  assert.deepEqual(m.messages, messages);
  assert.equal(I.t('en', 'vfer19-a:chao', { ten: 'An' }), 'Hello An');
  assert.equal(I.t('vi', 'vfer19-a:menu.kho'), 'Kho của tôi');
  assert.equal(I.translateLabel('en', 'vfer19-a:menu.kho', 'Kho'), 'My warehouse');
  assert.equal(S.defineModule({ manifest: manifest('vfer19-khong') }).messages, undefined, 'không khai ⇒ không có trường');
});

test('defineModule `messages` sai ⇒ không nạp module, không đăng ký chữ nào', () => {
  assert.match(loi({ manifest: manifest('vfer19-b'), messages: { vi: { a: 'A' }, en: { b: 'B' } } }), /messages: en:b không có trong bản tiếng Việt/);
  assert.match(loi({ manifest: manifest('vfer19-b'), messages: { vi: { a: 'Có {x}' }, en: { a: 'Has {y}' } } }), /messages: en:a tham số \{y\} khác bản tiếng Việt \{x\}/);
  assert.match(loi({ manifest: manifest('vfer19-b'), messages: { en: { a: 'A' } } }), /messages: thiếu bản tiếng Việt/);
  assert.match(loi({ manifest: manifest('vfer19-b'), messages: { vi: { a: 'A' }, fr: { a: 'A' } } }), /messages: ngôn ngữ "fr" chưa hỗ trợ/);
  assert.equal(I.t('vi', 'vfer19-b:a'), 'vfer19-b:a', 'không đăng ký khi sai');
  assert.deepEqual(I.messageErrors('vfer19-c', { vi: { a: 'A' } }), []);
});

test('SDK xuất lại defineMessages / isMessageId / messageErrors cho module', () => {
  assert.equal(S.defineMessages, I.defineMessages);
  assert.equal(S.isMessageId('vfer19-a:menu.kho'), true);
  assert.equal(typeof S.messageErrors, 'function');
});

test('defineWebModule: menu labelKey phải thuộc vùng tên của chính module', () => {
  const web = (labelKey) => { try { W.defineWebModule({ key: 'vfer19-a', label: 'A', menu: [{ key: 'kho', label: 'Kho', path: '/app/vfer19-a/kho', labelKey }] }); return 'OK'; } catch (e) { return e.message; } };
  assert.equal(web('vfer19-a:menu.kho'), 'OK');
  assert.equal(web(undefined), 'OK');
  assert.match(web('khac:menu.kho'), /labelKey "khac:menu.kho" phải dạng vfer19-a:<khoá chữ>/);
  assert.match(web('vfer19-a:Menu'), /labelKey/);
});

test('core.i18n.catalog trả chữ của module theo ngôn ngữ đơn vị', { skip }, async () => {
  const t = await themDonVi(url, 'vfer19-1');
  const xem = nguoi(t, 1, 'documents:read');
  const goi = async (ns, id) => (await runAction(I.i18nCatalogAction, { ns }, { auth: xem, requestId: id })).data;
  assert.equal((await goi('vfer19-a', 'r-19-1')).messages['vfer19-a']['menu.kho'], 'Kho của tôi');
  await ST.setSetting(db, { tenantId: t, actor: 'user:9', can: () => true }, I.LOCALE_KEY, { value: 'en' });
  assert.equal((await goi('vfer19-a', 'r-19-2')).messages['vfer19-a']['menu.kho'], 'My warehouse');
});
