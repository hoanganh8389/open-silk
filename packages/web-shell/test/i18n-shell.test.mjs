// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — i18n của khung web-shell: bộ chuỗi vi / en khớp khoá + tham số, makeT lùi đúng bậc,
//   thành phần không provider ra đúng tiếng Việt cũ, provider tiếng Anh ra tiếng Anh, máy chủ lỗi ⇒ vẫn tiếng Việt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const W = await import('../dist/index.js');
const ui = await import('../dist/ui-kit.js');
const dash = await import('../dist/dashboard.js');
const foot = await import('../dist/footer.js');
const html = (el) => renderToStaticMarkup(el);
const text = (s) => s.replace(/<!-- -->/g, '');

const KEY_RE = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/;
const params = (s) => [...new Set([...s.matchAll(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g)].map((m) => m[1]))].sort().join(',');

const meta = {
  key: 'thu.nhom', entity: 'thu.nhom', class: 'config', label: 'Nhóm khách', views: ['list', 'form', 'detail'],
  list: { action: 'thu.nhom.list', columns: [{ name: 'code', label: 'Mã nhóm', type: 'code', sort: true }, { name: 'vip', label: 'VIP', type: 'bool' }],
    search: ['code'], filters: [{ name: 'vip', label: 'VIP', type: 'bool', ops: ['eq'] }], defaultSort: [], archived: false },
  form: { fields: [{ name: 'code', kind: 'code', label: 'Mã nhóm', required: true, max: 20 }] },
  detail: null, actions: [{ verb: 'create', id: 'thu.nhom.create', label: 'Thêm nhóm', effect: 'write', permission: 'w' }],
  bulk: [], import: null, export: { action: 'thu.nhom.export', formats: ['csv'] },
};
const call = async () => ({ data: [] });
const rows = [{ id: '1', code: 'VIP', vip: true }];
const list = (extra = {}) => h(W.ListScreen, { meta, call, search: '?f.vip.eq=true', onSearch() {}, initial: { rows }, ...extra });

test('bộ chuỗi shell: vi và en có đúng một bộ khoá, khoá đúng khuôn, cùng bộ tham số {tên} cho mỗi khoá', () => {
  const vi = W.SHELL_MESSAGES.vi, en = W.SHELL_MESSAGES.en;
  assert.deepEqual(Object.keys(en).sort(), Object.keys(vi).sort());
  assert.ok(Object.keys(vi).length >= 150, `chỉ có ${Object.keys(vi).length} khoá`);
  for (const k of Object.keys(vi)) {
    assert.match(k, KEY_RE, `khoá ${k} sai khuôn`);
    assert.ok(vi[k].trim() && en[k].trim(), `khoá ${k} rỗng`);
    assert.equal(params(en[k]), params(vi[k]), `khoá ${k}: tham số en {${params(en[k])}} khác vi {${params(vi[k])}}`);
  }
});

test('makeT: ngôn ngữ ⇒ tiếng Việt ⇒ chính khoá; tham số thiếu giữ {tên}; vùng tên máy chủ qua "ns:khoá"', () => {
  const cat = { vi: { shell: { a: 'Á {x}', b: 'Bê' }, core: { 'action.save': 'Lưu' } }, en: { shell: { a: 'A {x}' }, core: { 'action.save': 'Save' } } };
  const en = W.makeT('en', cat), vi = W.makeT('vi', cat);
  assert.equal(en('a', { x: 1 }), 'A 1');
  assert.equal(en('b'), 'Bê', 'thiếu bản en ⇒ tiếng Việt');
  assert.equal(en('khong.co'), 'khong.co', 'thiếu cả hai ⇒ chính khoá');
  assert.equal(en('a'), 'A {x}', 'tham số thiếu giữ nguyên');
  assert.equal(en('core:action.save'), 'Save');
  assert.equal(vi('core:action.save'), 'Lưu');
  assert.equal(W.makeT('fr', cat)('a', { x: 2 }), 'Á 2', 'ngôn ngữ lạ ⇒ tiếng Việt');
  assert.equal(W.shellT('list.export', { format: 'CSV' }), 'Xuất CSV');
  assert.equal(W.makeT('en')('list.export', { format: 'CSV' }), 'Export CSV');
});

test('không provider ⇒ tiếng Việt như trước (chữ trên màn giữ nguyên từng ký tự); provider "vi" ra đúng cùng HTML', () => {
  const out = html(list());
  for (const s of ['placeholder="Tìm mã nhóm…"', '>Xuất CSV</button>', '>+ Thêm nhóm</button>', 'aria-label="Bỏ lọc VIP = true"', '＋ Thêm lọc', '<td class="bz-col-bool" data-l="VIP">Có</td>'])
    assert.ok(text(out).includes(s), `thiếu ${s}`);
  assert.equal(html(h(W.I18nProvider, { locale: 'vi' }, list())), out);
  assert.match(html(h(W.ListScreen, { meta, call, search: '', onSearch() {}, initial: { rows: [] } })), /Chưa có nhóm khách/);
  assert.match(html(h(W.ListScreen, { meta, call, search: '', onSearch() {}, initial: { error: { code: 'FORBIDDEN' } } })), /Bạn chưa có quyền xem mục này — nhờ quản trị cấp quyền\./);
  assert.match(text(html(h(W.FormSheet, { meta, call, mode: 'create' }))), /Thêm nhóm khách.*Esc để đóng.*Huỷ/);
  assert.match(html(h(ui.State, { kind: 'denied' })), /Bạn chưa có quyền/);
  assert.match(html(h(ui.Pager, { page: 2, total: 5, onPage() {} })), /aria-label="Trang 2 \/ 5".*aria-label="Trang trước"/);
  assert.match(html(h(foot.OpenSilkFooter, { call, initial: { openSilk: { version: '0.7.8' } } })), /Open Silk phiên bản 0\.7\.8/);
  assert.equal(foot.openSilkLabel({ openSilk: { version: '1' } }), 'Open Silk phiên bản 1');
  // module thuần: lời gọi cũ (không `t`) ra câu cũ
  assert.equal(W.validateForm(meta.form.fields, {}).code, 'Mã nhóm bắt buộc — Cách sửa: nhập mã nhóm');
  assert.equal(W.bulkSummary([{ id: '1', ok: true }, { id: '2', ok: false, code: 'CONFLICT', message: 'x' }]).text, '1 xong · 1 lỗi (CONFLICT: x) — các dòng lỗi vẫn được chọn để làm lại');
  assert.equal(W.OP_LABEL.between, 'trong khoảng');
});

test('provider tiếng Anh (bộ chuỗi máy chủ trả locale "en") ⇒ chữ khung bằng tiếng Anh, cả ui-kit, Tổng quan, chân trang', async () => {
  let asked;
  const enCall = async (id, input) => { asked = { id, input }; return { locale: 'en', source: 'requested', messages: { core: { 'action.save': 'Save' } } }; };
  const st = await W.loadShellCatalog(enCall, 'en');
  assert.deepEqual(asked, { id: 'core.i18n.catalog', input: { locale: 'en' } });
  assert.equal(st.locale, 'en');
  const wrap = (el) => html(h(W.I18nProvider, { call: enCall, initial: st }, el));
  const out = text(wrap(list()));
  for (const s of ['placeholder="Search mã nhóm…"', '>Export CSV</button>', 'aria-label="Remove filter VIP = true"', '＋ Add filter', 'data-l="VIP">Yes</td>'])
    assert.ok(out.includes(s), `thiếu ${s}`);
  assert.ok(!/Xuất|Thêm lọc|Bỏ lọc/.test(out), 'còn chữ tiếng Việt của khung');
  assert.match(text(wrap(h(W.FormSheet, { meta, call, mode: 'create' }))), /Add nhóm khách.*Press Esc to close.*Cancel/);
  assert.match(wrap(h(ui.State, { kind: 'denied' })), /You do not have permission/);
  assert.match(wrap(h(dash.DashboardScreen, { title: 'Hi', call, cards: [], initial: {} })), /⟳ Reload/);
  assert.match(text(wrap(h(foot.OpenSilkFooter, { call, initial: { openSilk: { version: '0.7.8' } } }))), /Open Silk version 0\.7\.8/);
  // vùng tên của máy chủ dùng được qua "ns:khoá"
  const T = () => { const { t } = W.useT(); return h('b', null, t('core:action.save')); };
  assert.equal(wrap(h(T)), '<b>Save</b>');
  // locale chọn sẵn không cần máy chủ
  assert.match(text(html(h(W.I18nProvider, { locale: 'en' }, list()))), /Export CSV/);
});

test('máy chủ lỗi / phong bì lạ ⇒ giữ tiếng Việt, không ném', async () => {
  const bad = async () => { throw Object.assign(new Error('x'), { code: 'NOT_FOUND' }); };
  assert.equal(await W.loadShellCatalog(bad, 'en'), null);
  assert.equal(await W.loadShellCatalog(async () => ({ locale: 'fr', messages: {} }), 'en'), null);
  assert.equal(await W.loadShellCatalog(async () => null), null);
  // provider có call lỗi: render đầu là tiếng Việt (giống hệt không provider)
  assert.equal(html(h(W.I18nProvider, { call: bad, locale: undefined }, list())), html(list()));
  // phong bì { data } của action-client cũng nhận
  const env = await W.loadShellCatalog(async () => ({ data: { locale: 'en', source: 'user', messages: {} } }));
  assert.equal(env.locale, 'en');
});

// [2026-12-03 08:21 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 — màn Cài đặt chung + menu ★ Bộ lọc (dùng chung): khoá có trong bộ chuỗi, lời gọi cũ ra tiếng Việt cũ, provider "en" ra tiếng Anh
const S = await import('../dist/settings-screen.js');
const SM = await import('../dist/settings-model.js');
const SV = await import('../dist/saved-views-model.js');
const { SavedViews } = await import('../dist/components.js');

test('KHUNG-I18N-3: khoá settings.* và views.* (dùng chung) có ở cả vi và en', () => {
  const keys = Object.keys(W.SHELL_MESSAGES.vi);
  assert.ok(keys.filter((k) => k.startsWith('settings.')).length >= 110, 'thiếu khoá settings.*');
  for (const k of ['views.button_shared', 'views.mine', 'views.shared_title', 'views.confirm_body', 'views.audience_tenant', 'views.overwrite', 'views.shared_err', 'views.write_lock', 'views.branch_lock'])
    assert.ok(k in W.SHELL_MESSAGES.vi && k in W.SHELL_MESSAGES.en, `thiếu ${k}`);
});

test('KHUNG-I18N-3: không truyền `t` ⇒ tiếng Việt như trước; hằng khoá giữ giá trị cũ', () => {
  assert.equal(SV.BRANCH_LOCK, 'chưa chọn được: chưa có danh sách chi nhánh');
  assert.equal(SV.SHARED_WRITE_LOCK, 'cần quyền settings:write');
  assert.equal(SV.sharedViewsError({}, 'xoá'), 'Không xoá được bộ lọc dùng chung — Cách sửa: thử lại; vẫn lỗi thì báo quản trị kèm mã. (INTERNAL_ERROR)');
  assert.equal(SM.settingSourceLabel({ scope: 'tenant', scopeId: '', validFrom: '2026-12-01', version: 2 }, 'user'), 'kế thừa từ đơn vị · phiên bản 2 từ 01/12/2026');
  assert.equal(SM.parseSettingInput('integer[1..9]', '10').error, 'Nhập số trong khoảng 1 … 9.');
});

test('KHUNG-I18N-3: provider "en" ⇒ màn Cài đặt, sheet sửa / lịch sử, nút ★ Bộ lọc bằng tiếng Anh; hàm thuần nhận t tiếng Anh', () => {
  const en = W.makeT('en');
  const wrap = (el) => text(html(h(W.I18nProvider, { locale: 'en' }, el)));
  const item = { key: 'bizcity.core.currency', label: 'Tiền tệ', group: 'core', owner: 'core', class: 'A', scopes: ['tenant', 'branch'], valueType: 'enum(VND|USD)', default: '"VND"',
    permission: 'settings:write', basis: null, usedBy: [], value: 'VND', source: { scope: 'tenant', scopeId: '', validFrom: '2026-12-01', version: 2 }, canWrite: false };
  const scr = wrap(h(S.SettingsScreen, { call, initial: { items: [item] } }));
  for (const s of ['General settings', 'Viewing level', '>Organization<', '>General<', 'class A · branch can override', 'set at organization level · version 2 from 01/12/2026', 'title="Requires settings:write"', '>History<'])
    assert.ok(scr.includes(s), `thiếu ${s}`);
  assert.ok(!/Cài đặt chung|Đang xem|Lịch sử|Sửa…/.test(scr), 'còn chữ tiếng Việt của màn Cài đặt');
  const ed = wrap(h(S.SettingEditSheet, { call, item, onClose() {}, onSaved() {}, today: '2026-12-03' }));
  assert.match(ed, /Edit setting · Tiền tệ.*Class.*A — affects the books.*Apply to.*Whole organization.*Legal basis \*.*Save new version…/);
  const hi = wrap(h(S.SettingHistorySheet, { call, item, onClose() {}, today: '2026-12-03', initial: [] }));
  assert.match(hi, /History · Tiền tệ.*No versions yet.*Using the register default: VND\..*Close/);
  assert.match(wrap(h(SavedViews, { meta, call: () => new Promise(() => {}), viewsKey: 'k', search: '', onSearch() {} })), />★ Filters … ▾</);
  assert.equal(SV.sharedViewsError({ code: 'FORBIDDEN', requestId: 'r' }, 'lưu', en), 'You do not have permission to save shared filters — How to fix: ask the organization owner to grant settings:write. (FORBIDDEN · r)');
  assert.equal(SV.sharedViewLine({ by: 'user:7', at: '2026-11-28T03:00:00Z' }, en), 'user #7 · 28/11');
  assert.equal(SM.settingsError({ code: 'FORBIDDEN' }, en).message, 'You do not have permission to view settings');
  assert.equal(SM.editProblems({ valueType: 'boolean', class: 'B' }, { raw: 'x', validFrom: '2026-12-03', reason: '', basis: { doc: '', article: '', clause: '', url: '' } }, '2026-12-03', en).reason, 'Class B keys need a reason (at least 3 characters).');
});
