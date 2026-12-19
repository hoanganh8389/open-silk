// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-19 02:07 AM Võ Hoàng] PHASE-008 VFER-015 — đổi ngôn ngữ ngay trên màn: lưu tuỳ chọn cá nhân rồi nạp bộ chuỗi, <html lang>, LocaleSwitch, useLocale (đóng góp)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const W = await import('../dist/index.js');
const text = (s) => s.replace(/<!-- -->/g, '');

const fakeCall = (opts = {}) => {
  const calls = [];
  const call = async (id, input) => {
    calls.push([id, input]);
    if (id === 'core.me.meta.set') { if (opts.saveFails) throw new Error('khoá API không có người'); return { key: input.key }; }
    if (id === 'core.i18n.catalog') { if (opts.loadFails) throw new Error('mất mạng'); return { locale: input.locale, messages: { app: { 'x.y': input.locale === 'en' ? 'Hello' : 'Xin chào' } } }; }
    throw new Error(`không mong đợi ${id}`);
  };
  return { call, calls };
};

test('switchLocale: lưu bizcity.ui.locale của người rồi nạp bộ chuỗi đúng ngôn ngữ', async () => {
  const { call, calls } = fakeCall();
  const r = await W.switchLocale(call, 'en');
  assert.deepEqual(calls, [['core.me.meta.set', { key: 'bizcity.ui.locale', value: 'en' }], ['core.i18n.catalog', { locale: 'en' }]]);
  assert.equal(r.locale, 'en');
  assert.equal(W.makeT(r.locale, r.catalogs)('app:x.y'), 'Hello');
  assert.equal(W.makeT(r.locale, r.catalogs)('common.cancel'), 'Cancel', 'chữ khung shell vẫn còn sau khi nạp');
});

test('switchLocale: không lưu được vẫn nạp; không nạp được ⇒ null; ngôn ngữ lạ ⇒ null, không gọi gì', async () => {
  const a = fakeCall({ saveFails: true });
  assert.equal((await W.switchLocale(a.call, 'en')).locale, 'en');
  const b = fakeCall({ loadFails: true });
  assert.equal(await W.switchLocale(b.call, 'en'), null);
  const c = fakeCall();
  assert.equal(await W.switchLocale(c.call, 'fr'), null);
  assert.equal(c.calls.length, 0);
});

test('applyHtmlLang: đặt lang của <html>; không có document thì không làm gì', () => {
  const doc = { documentElement: { lang: 'vi' } };
  W.applyHtmlLang('en', doc);
  assert.equal(doc.documentElement.lang, 'en');
  assert.doesNotThrow(() => W.applyHtmlLang('en', undefined));
});

test('LocaleSwitch: chọn đúng ngôn ngữ đang dùng, nhãn theo ngôn ngữ, tên ngôn ngữ viết bằng chính nó', () => {
  const vi = text(renderToStaticMarkup(h(W.I18nProvider, {}, h(W.LocaleSwitch))));
  assert.match(vi, /<select class="bz-locale-switch" aria-label="Ngôn ngữ">/);
  assert.match(vi, /<option value="vi" lang="vi" selected="">Tiếng Việt<\/option><option value="en" lang="en">English<\/option>/);
  const en = text(renderToStaticMarkup(h(W.I18nProvider, { locale: 'en' }, h(W.LocaleSwitch, { className: 'x' }))));
  assert.match(en, /<select class="bz-locale-switch x" aria-label="Language">/);
  assert.match(en, /<option value="en" lang="en" selected="">English<\/option>/);
});

test('useLocale: không có provider ⇒ tiếng Việt, setLocale không làm gì; có provider ⇒ ngôn ngữ của provider', async () => {
  let got;
  const Probe = () => { got = W.useLocale(); return null; };
  renderToStaticMarkup(h(Probe));
  assert.equal(got.locale, 'vi');
  await got.setLocale('en');
  renderToStaticMarkup(h(W.I18nProvider, { locale: 'en' }, h(Probe)));
  assert.equal(got.locale, 'en');
  assert.equal(typeof got.setLocale, 'function');
});
