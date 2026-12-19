// [2026-12-02 10:56 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-1 — nền đa ngôn ngữ: khai bộ chuỗi có kiểm (tiếng Việt là nguồn, bản dịch đúng tham số),
//   t() lùi về tiếng Việt / khoá, chọn ngôn ngữ (tham số ⇒ người ⇒ đơn vị ⇒ Accept-Language ⇒ vi), định dạng số bằng chuỗi (không Number) và ngày;
//   core.i18n.catalog trên Postgres thật đọc tuỳ chọn người + cài đặt đơn vị.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_i18n');
const I = await import('../dist/core/i18n.js');
const ST = await import('../dist/core/settings.js');
const M = await import('../dist/core/user-meta-actions.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

I.defineMessages('thu', { vi: { 'don.tao': 'Đã tạo đơn {so} cho {khach}', 'don.huy': 'Đã huỷ đơn' }, en: { 'don.tao': 'Order {so} created for {khach}' } });
let t1, t2;
before(async () => {
  if (!url) return; t1 = await themDonVi(url, 'nn-1'); t2 = await themDonVi(url, 'nn-2');
  const c = new pg.Client({ connectionString: url }); await c.connect();
  await c.query("INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, is_active) VALUES (1, $1, 'u1@nn.vn', 'u1', 'x', 'staff', true)", [t1]); await c.end();
});
after(async () => { await db.destroy(); });
let k = 0;
const goi = (def, input, auth) => runAction(def, input, { auth, requestId: `r-nn-${++k}`, idempotencyKey: `nn-khoa-${String(k).padStart(4, '0')}` });

test('defineMessages: thiếu tiếng Việt, ngôn ngữ lạ, khoá sai khuôn, bản dịch có khoá thừa hoặc sai tham số ⇒ lỗi gộp', () => {
  assert.throws(() => I.defineMessages('x', { en: { a: 'A' } }), /thiếu bản tiếng Việt/);
  assert.throws(() => I.defineMessages('x', { vi: { 'Sai Khoa': 'a' }, fr: { a: 'b' } }), (e) => /khoá sai khuôn/.test(e.message) && /ngôn ngữ "fr"/.test(e.message));
  assert.throws(() => I.defineMessages('x', { vi: { a: 'Chào {ten}' }, en: { a: 'Hi {name}', b: 'thừa' } }),
    (e) => /en:a tham số \{name\} khác bản tiếng Việt \{ten\}/.test(e.message) && /en:b không có trong bản tiếng Việt/.test(e.message));
});

test('t(): đúng ngôn ngữ + tham số; thiếu bản dịch ⇒ tiếng Việt; khoá lạ ⇒ chính khoá; thiếu tham số ⇒ giữ {tên}', () => {
  assert.equal(I.t('en', 'thu:don.tao', { so: 'DH-1', khach: 'An' }), 'Order DH-1 created for An');
  assert.equal(I.t('vi', 'thu:don.tao', { so: 'DH-1', khach: 'An' }), 'Đã tạo đơn DH-1 cho An');
  assert.equal(I.t('en', 'thu:don.huy'), 'Đã huỷ đơn', 'chưa dịch ⇒ tiếng Việt');
  assert.equal(I.t('en', 'thu:khong.co'), 'thu:khong.co');
  assert.equal(I.t('vi', 'thu:don.tao', { so: 'DH-2' }), 'Đã tạo đơn DH-2 cho {khach}');
  assert.equal(I.t('en', 'core:state.loading'), 'Loading…');
});

test('resolveLocale: tham số ⇒ người ⇒ đơn vị ⇒ Accept-Language (theo q) ⇒ vi; bỏ qua ngôn ngữ chưa hỗ trợ', () => {
  assert.equal(I.resolveLocale({ requested: 'en', user: 'vi', tenant: 'vi' }), 'en');
  assert.equal(I.resolveLocale({ user: 'en', tenant: 'vi' }), 'en');
  assert.equal(I.resolveLocale({ requested: 'fr', tenant: 'en' }), 'en');
  assert.equal(I.resolveLocale({ acceptLanguage: 'fr-FR,en;q=0.5,vi;q=0.9' }), 'vi');
  assert.equal(I.resolveLocale({ acceptLanguage: 'en-US,en;q=0.9' }), 'en');
  assert.equal(I.resolveLocale({}), 'vi');
});

test('định dạng: số bằng chuỗi (vi 1.234.567,5 · en 1,234,567.5), số lớn không trôi, Number có phần lẻ bị từ chối; ngày vi DD/MM/YYYY, en ISO', () => {
  assert.equal(I.formatDecimal('vi', '1234567.5'), '1.234.567,5');
  assert.equal(I.formatDecimal('en', '-1234567.50'), '-1,234,567.50');
  assert.equal(I.formatDecimal('vi', '9007199254740993'), '9.007.199.254.740.993', 'vượt 2^53 vẫn đúng');
  assert.equal(I.formatDecimal('vi', 1000), '1.000');
  assert.equal(I.formatDecimal('vi', 'không phải số'), 'không phải số');
  assert.throws(() => I.formatDecimal('vi', 0.1), /R-MONEY/);
// [2026-12-19 12:30 AM Võ Hoàng] PHASE-008 VFER-017 — Q-I18N-2: formatDate en cũng DD/MM/YYYY (đóng góp)
  assert.deepEqual([I.formatDate('vi', '2026-12-02'), I.formatDate('en', '2026-12-02'), I.formatDate('vi', '02/12')], ['02/12/2026', '02/12/2026', '02/12']);
});

test('core.i18n.catalog: mặc định vi; đơn vị đặt en ⇒ en; người đặt vi ⇒ vi (thắng đơn vị); tham số thắng; khoá chưa dịch lùi tiếng Việt; lọc vùng tên', { skip }, async () => {
  const xem = (id = 1, t = t1) => nguoi(t, id, 'documents:read');
  const r0 = (await goi(I.i18nCatalogAction, { ns: 'thu' }, xem())).data;
  assert.deepEqual([r0.locale, r0.source, Object.keys(r0.messages)], ['vi', 'default', ['thu']]);
  await ST.setSetting(db, { tenantId: t1, actor: 'user:9', can: () => true }, I.LOCALE_KEY, { value: 'en' });
  const r1 = (await goi(I.i18nCatalogAction, { ns: ['thu', 'core'] }, xem())).data;
  assert.deepEqual([r1.locale, r1.source, r1.messages.thu['don.tao'], r1.messages.thu['don.huy'], r1.messages.core['action.save']], ['en', 'tenant', 'Order {so} created for {khach}', 'Đã huỷ đơn', 'Save']);
  await goi(M.meMetaSetAction, { key: I.LOCALE_KEY, value: 'vi' }, xem(1));
  const r2 = (await goi(I.i18nCatalogAction, { ns: 'core' }, xem(1))).data;
  assert.deepEqual([r2.locale, r2.source], ['vi', 'user']);
  assert.deepEqual([(await goi(I.i18nCatalogAction, { ns: 'core', locale: 'en' }, xem(1))).data.source], ['requested']);
  assert.equal((await goi(I.i18nCatalogAction, {}, xem(1, t2))).data.locale, 'vi', 'đơn vị khác không theo cài đặt của đơn vị 1');
  assert.equal(await ma(goi(M.meMetaSetAction, { key: I.LOCALE_KEY, value: 'fr' }, xem(1))), 'VALIDATION_ERROR', 'chỉ ngôn ngữ đã hỗ trợ');
});
