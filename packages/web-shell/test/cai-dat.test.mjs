// [2026-12-02 11:57 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G5 — màn "Cài đặt chung" (mockup f9): phần thuần, vẽ bốn trạng thái + nhóm + nguồn giá trị,
//   và QUA HTTP thật với SETTINGS_ACTIONS của lõi (ghi ở bậc đơn vị ⇒ "đặt ở đơn vị"; bậc cá nhân ⇒ "kế thừa từ đơn vị").
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_cai_dat_ui');
const M = await import('../dist/settings-model.js');
const V = await import('../dist/settings-screen.js');
const r = (el) => renderToStaticMarkup(el);
const I = (o) => ({ key: 'bizcity.ui.locale', label: 'Ngôn ngữ mặc định của đơn vị', group: 'ui', owner: 'core', class: 'C', scopes: ['tenant'], valueType: 'enum(vi|en)', default: '"vi"',
  permission: 'settings:write', basis: null, usedBy: [], value: 'vi', source: 'default', canWrite: true, ...o });

test('settingValueText / settingSourceLabel / settingNote / groupSettings', () => {
  assert.equal(M.settingValueText('boolean', true), 'Bật'); assert.equal(M.settingValueText('boolean', false), 'Tắt');
  assert.equal(M.settingValueText('string', ''), '(trống)'); assert.equal(M.settingValueText('integer[0..100000]', 12500), '12.500');
  assert.equal(M.settingValueText('string[]', ['a', 'b', 'c', 'd', 'e', 'f']), 'a, b, c, d … (+2)'); assert.equal(M.settingValueText('string[]', []), '(trống)');
  assert.equal(M.settingValueText('saved-views', { 'vidu.tai-san': { views: [{ name: 'x', search: '' }, { name: 'y', search: '' }] } }), '2 bộ lọc ở 1 màn');
  assert.equal(M.settingValueText('saved-views', {}), 'chưa có bộ lọc dùng chung'); assert.equal(M.settingValueText('enum(vi|en)', null), '—');
  const s = { scope: 'tenant', scopeId: '', validFrom: '2026-12-02', version: 3 };
  assert.equal(M.settingSourceLabel(s, 'tenant'), 'đặt ở đơn vị · phiên bản 3 từ 02/12/2026');
  assert.equal(M.settingSourceLabel(s, 'user'), 'kế thừa từ đơn vị · phiên bản 3 từ 02/12/2026');
  assert.equal(M.settingSourceLabel('default'), 'mặc định'); assert.match(M.settingSourceLabel('legacy'), /giá trị cũ/);
  assert.equal(M.settingNote(I()), 'bizcity.ui.locale · lớp C · chỉ bậc đơn vị');
  assert.equal(M.settingNote(I({ class: 'B', scopes: ['tenant', 'branch'], basis: { doc: 'TT 99/2025' } })), 'bizcity.ui.locale · lớp B · chi nhánh ghi đè được · có căn cứ pháp lý');
  const g = M.groupSettings([I(), I({ key: 'bizcity.sync.peers_paused', group: 'sync' }), I({ key: 'bizcity.ui.x', group: 'ui' }), I({ key: 'app.la.x', group: 'la' })]);
  assert.deepEqual(g.map((x) => [x.label, x.items.length]), [['Giao diện', 2], ['Kết nối', 1], ['la', 1]]);
  assert.match(M.settingsError({ code: 'NOT_FOUND' }).hint, /SETTINGS_ACTIONS/);
});

test('vẽ f9: tiêu đề, "Đang xem ở bậc" (Chi nhánh khoá kèm lý do), nhóm, dòng khoá, giá trị + nguồn; bốn trạng thái', () => {
  const doc = r(h(V.SettingsScreen, { call: async () => ({}), initial: { items: [I(), I({ key: 'bizcity.sync.peers_paused', label: 'bizcity.sync.peers_paused', group: 'sync', class: 'B', valueType: 'string[]', value: ['kt-a'], source: { scope: 'tenant', scopeId: '', validFrom: '2026-12-01', version: 2 } })] } }));
  assert.match(doc, /<h3>Cài đặt chung<\/h3>/);
  assert.match(doc, /aria-label="Đang xem ở bậc"><small>Đang xem ở bậc<\/small><button type="button" role="tab" aria-selected="true"[^>]*>Đơn vị<\/button>/);
  assert.match(doc, /aria-selected="false" disabled="" title="Chưa chọn được chi nhánh[^"]*"[^>]*>Chi nhánh<\/button>/);
  assert.match(doc, /<h4>Giao diện<\/h4>/); assert.match(doc, /<h4>Kết nối<\/h4>/);
  assert.match(doc, /data-key="bizcity.ui.locale"><dt><b>Ngôn ngữ mặc định của đơn vị<\/b><small class="bz-mono">bizcity.ui.locale · lớp C · chỉ bậc đơn vị<\/small><\/dt><dd><span class="bz-set-val">vi<\/span><small data-src="default">mặc định<\/small>/);
  assert.match(doc, /<span class="bz-set-val">kt-a<\/span><small data-src="tenant">đặt ở đơn vị · phiên bản 2 từ 01\/12\/2026<\/small>/);
  // [2026-12-03 12:21 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 — mockup s1 đã duyệt: "Sửa…" theo canWrite (thiếu quyền ⇒ khoá kèm quyền cần) + "Lịch sử"
  assert.match(doc, /data-key="bizcity.ui.locale">[\s\S]*?<span class="bz-set-acts"><button type="button" class="bz-btn bz-btn-sm">Sửa…<\/button><button type="button" class="bz-btn bz-btn-sm">Lịch sử<\/button>/);
  const khongQuyen = r(h(V.SettingsScreen, { call: async () => ({}), initial: { items: [I({ canWrite: false, permission: 'sync:manage' })] } }));
  assert.match(khongQuyen, /title="Cần quyền settings:write \+ sync:manage" disabled=""[^>]*>Sửa…<\/button>/);
  assert.match(r(h(V.SettingsScreen, { call: async () => ({}), initial: { items: [] } })), /Chưa có khoá cài đặt nào/);
  assert.match(r(h(V.SettingsScreen, { call: () => new Promise(() => {}) })), /Đang đọc cài đặt/);
  assert.ok(!/["']/.test(V.SETTINGS_CSS) && !/#[0-9a-fA-F]{3,8}\b/.test(V.SETTINGS_CSS));
  const caNhan = r(h(V.SettingsScreen, { call: async () => ({}), view: 'user', initial: { items: [I({ value: 'en', source: { scope: 'tenant', scopeId: '', validFrom: '2026-12-02', version: 1 } })] },
    initialPersonal: { 'bizcity.ui.locale': { value: 'en', source: { scope: 'tenant', scopeId: '', validFrom: '2026-12-02', version: 1 } } } }));
  assert.match(caNhan, /kế thừa từ đơn vị · phiên bản 1/);
});

const built = url ? await (async () => {
  await import('../../platform/dist/core/i18n.js'); await import('../../platform/dist/core/shared-views.js'); // khoá lõi có valueType
  const { SETTINGS_ACTIONS } = await import('../../platform/dist/core/settings-actions.js');
  const { buildViDuApp } = await import('../../../examples/app.mjs');
  return buildViDuApp({ extraActions: [...SETTINGS_ACTIONS] });
})() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

test('qua HTTP: core.settings.values ⇒ màn vẽ được; ghi bậc đơn vị ⇒ "đặt ở đơn vị"; bậc cá nhân đọc core.settings.get ⇒ "kế thừa từ đơn vị"', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const fetchVia = async (u, init = {}) => { const x = await built.app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body }); return { status: x.statusCode, ok: x.statusCode < 400, json: async () => x.json() }; };
  const call = createHttpCall(built.routes, { fetch: fetchVia, headers: () => ({ 'x-api-key': built.key }) });
  const truoc = await call('core.settings.values', {});
  const lc = truoc.items.find((i) => i.key === 'bizcity.ui.locale');
  assert.ok(lc, 'khoá lõi có valueType hiện ở màn'); assert.equal(lc.source, 'default');
  assert.ok(!truoc.items.some((i) => /secret|token|password/i.test(i.key)), 'không có khoá kiểu bí mật');
  await call('core.settings.set', { key: 'bizcity.ui.locale', value: 'en', reason: 'thử màn cài đặt' });
  const sau = await call('core.settings.values', {});
  const doc = r(h(V.SettingsScreen, { call, initial: sau }));
  assert.match(doc, /data-key="bizcity.ui.locale">[\s\S]*?<span class="bz-set-val">en<\/span><small data-src="tenant">đặt ở đơn vị · phiên bản 1/);
  const mine = await call('core.settings.get', { key: 'bizcity.ui.locale' });
  assert.equal(M.settingSourceLabel(mine.source, 'user').split(' · ')[0], 'kế thừa từ đơn vị');
  await assert.rejects(call('core.settings.set', { key: 'bizcity.ui.locale', value: 'fr' }), (e) => e.code === 'VALIDATION_ERROR', 'giá trị ngoài enum bị lõi chặn');
});

// [2026-12-03 12:21 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 — sửa / lịch sử (mockup s1…s4, Q-S-1…3): phần thuần, vẽ sheet, và QUA HTTP thật (lớp C + một khoá lớp A đăng ký cho test)
test('settingInput / parseSettingInput / editRules / editProblems / editInput / setError / historyRows', () => {
  assert.deepEqual(M.settingInput('enum(vi|en)'), { kind: 'enum', options: ['vi', 'en'] });
  assert.deepEqual(M.settingInput('integer[1..12]'), { kind: 'int', min: 1, max: 12 });
  assert.equal(M.settingInput('saved-views').kind, 'readonly');
  assert.deepEqual(M.parseSettingInput('integer[1..12]', '1.2'), { value: 12 }); assert.match(M.parseSettingInput('integer[1..12]', '13').error, /1 … 12/);
  assert.deepEqual(M.parseSettingInput('string[]', 'a\n\n b \n'), { value: ['a', 'b'] }); assert.match(M.parseSettingInput('enum(vi|en)', 'fr').error, /vi, en/);
  assert.deepEqual(M.parseSettingInput('boolean', true), { value: true });
  const T = '2026-12-03';
  assert.deepEqual(M.editRules('A', T, T), { reasonRequired: true, basisRequired: true, confirmKey: true });
  assert.deepEqual(M.editRules('B', T, T), { reasonRequired: true, basisRequired: false, confirmKey: false }, 'Q-S-1: lớp B cũng cần lý do');
  assert.deepEqual(M.editRules('C', T, T), { reasonRequired: false, basisRequired: false, confirmKey: false });
  assert.equal(M.editRules('C', '2026-12-01', T).reasonRequired, true, 'lùi ngày ⇒ lõi đòi lý do');
  const D = (o) => ({ raw: 'en', validFrom: T, reason: '', basis: { doc: '', article: '', clause: '', url: '' }, ...o });
  assert.deepEqual(M.editProblems({ valueType: 'enum(vi|en)', class: 'C' }, D(), T), {});
  assert.deepEqual(Object.keys(M.editProblems({ valueType: 'integer[1..12]', class: 'A' }, D({ raw: '4' }), T)).sort(), ['basis', 'reason']);
  assert.equal(M.editProblems({ valueType: 'enum(vi|en)', class: 'C' }, D({ validFrom: '2026-12-31' }), T).reason, undefined, 'Q-S-3: ngày tương lai không cần lý do với lớp C');
  assert.deepEqual(M.editInput('k.a.b', { valueType: 'integer[1..12]' }, D({ raw: '4', reason: ' đổi kỳ ', basis: { doc: 'TT 99/2025', article: '4', clause: '', url: '' } })),
    { key: 'k.a.b', value: 4, scope: 'tenant', validFrom: T, reason: 'đổi kỳ', basis: { doc: 'TT 99/2025', article: '4' } });
  assert.deepEqual(M.setError({ code: 'PERIOD_LOCKED', message: 'Ngày hiệu lực rơi vào kỳ 11/2026 đã khoá', requestId: 'r-1' }), { field: 'validFrom', message: 'Ngày hiệu lực rơi vào kỳ 11/2026 đã khoá (PERIOD_LOCKED · r-1)' });
  const vs = [{ scope: 'tenant', scopeId: '', value: 1, validFrom: '2025-01-01', version: 1, reason: null, basis: null, by: 'user:1', at: '2025-01-01T00:00:00Z' },
    { scope: 'tenant', scopeId: '', value: 4, validFrom: '2027-01-01', version: 3, reason: 'x', basis: null, by: 'user:1', at: '2026-12-02T00:00:00Z' },
    { scope: 'tenant', scopeId: '', value: 2, validFrom: '2026-01-01', version: 2, reason: 'y', basis: { doc: 'TT 99/2025', article: '4', clause: '1' }, by: 'user:1', at: '2025-12-28T00:00:00Z' }];
  assert.deepEqual(M.historyRows(vs, T).map((v) => [v.version, v.mark]), [[3, 'upcoming'], [2, 'current'], [1, null]]);
  assert.equal(M.basisText(vs[2].basis), 'TT 99/2025 · Đ4 · K1');
});

test('vẽ sheet sửa (lớp C: không có căn cứ; lớp A: căn cứ bắt buộc, nút "Lưu phiên bản mới…") + sheet lịch sử (đang áp / sắp hiệu lực; rỗng; lỗi)', () => {
  const c = r(h(V.SettingEditSheet, { call: async () => ({}), item: I({ usedBy: [{ kind: 'module', ref: 'core.i18n' }] }), onClose() {}, onSaved() {}, today: '2026-12-03' }));
  assert.match(c, /Sửa cài đặt · Ngôn ngữ mặc định của đơn vị/); assert.match(c, /<select[^>]*><option value="vi"[^>]*>vi<\/option><option value="en">en<\/option><\/select>/);
  assert.match(c, /Lý do <small>\(không bắt buộc với lớp C\)/); assert.ok(!/Căn cứ pháp lý/.test(c));
  assert.match(c, /khoá này được đọc ở: <span class="bz-mono">core.i18n <\/span>/); assert.match(c, />Lưu phiên bản mới<\/button>/);
  const a = r(h(V.SettingEditSheet, { call: async () => ({}), item: I({ key: 'bizcity.ketoan.thang_bat_dau', label: 'Tháng bắt đầu năm tài chính', class: 'A', valueType: 'integer[1..12]', value: 1 }), onClose() {}, onSaved() {}, today: '2026-12-03' }));
  assert.match(a, /Căn cứ pháp lý \* <small>\(lớp A\)/); assert.match(a, /Lý do \*/); assert.match(a, />Lưu phiên bản mới…<\/button>/);
  const hs = r(h(V.SettingHistorySheet, { call: async () => ({}), item: I(), onClose() {}, today: '2026-12-03', initial: [
    { scope: 'tenant', scopeId: '', value: 'en', validFrom: '2026-12-03', version: 1, reason: 'thử', basis: null, by: 'user:1', at: '2026-12-02T17:00:00Z' },
    { scope: 'tenant', scopeId: '', value: 'vi', validFrom: '2027-01-01', version: 2, reason: null, basis: null, by: 'user:1', at: '2026-12-02T17:05:00Z' }] }));
  assert.match(hs, /data-mark="upcoming"><td>2<span class="bz-badge bz-badge-warning">sắp hiệu lực<\/span>/);
  assert.match(hs, /data-mark="current"><td>1<span class="bz-badge bz-badge-success">đang áp<\/span>/);
  assert.match(r(h(V.SettingHistorySheet, { call: async () => ({}), item: I(), onClose() {}, initial: [] })), /Chưa có phiên bản nào[\s\S]*Đang dùng giá trị mặc định của sổ: vi/);
  assert.match(r(h(V.SettingHistorySheet, { call: async () => ({}), item: I(), onClose() {}, initial: { error: { code: 'INTERNAL_ERROR', message: 'Hỏng' } } })), /Hỏng[\s\S]*Thử lại/);
});

test('qua HTTP: lưu lớp C qua editInput ⇒ phiên bản mới; lớp A thiếu lý do ⇒ lõi chặn, đủ ⇒ ghi + căn cứ; lịch sử khớp historyRows', { skip }, async () => {
  const S = await import('../../platform/dist/core/settings.js');
  try { S.registerCoreSetting({ key: 'bizcity.thu.thang_bat_dau', owner: 'core', scopes: ['tenant'], storage: 'setting_values', default: '1', class: 'A', permission: 'settings:write', valueType: 'integer[1..12]', label: 'Tháng bắt đầu năm tài chính (thử)' }); } catch { /* đã khai ở lượt trước */ }
  const { createHttpCall } = await import('../dist/action-client.js');
  const fetchVia = async (u, init = {}) => { const x = await built.app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body }); return { status: x.statusCode, ok: x.statusCode < 400, json: async () => x.json() }; };
  const call = createHttpCall(built.routes, { fetch: fetchVia, headers: () => ({ 'x-api-key': built.key }) });
  const today = M.vnToday();
  const items = (await call('core.settings.values', {})).items;
  const lopA = items.find((i) => i.key === 'bizcity.thu.thang_bat_dau'); assert.ok(lopA && lopA.canWrite);
  const D = (o) => ({ raw: '4', validFrom: today, reason: '', basis: { doc: '', article: '', clause: '', url: '' }, ...o });
  assert.deepEqual(Object.keys(M.editProblems(lopA, D(), today)).sort(), ['basis', 'reason'], 'màn chặn trước');
  await assert.rejects(call('core.settings.set', M.editInput(lopA.key, lopA, D())), (e) => e.code === 'VALIDATION_ERROR' && /lý do/.test(e.message), 'lõi cũng chặn khi thiếu lý do');
  const ok = await call('core.settings.set', M.editInput(lopA.key, lopA, D({ reason: 'đổi kỳ kế toán', basis: { doc: 'Thông tư 99/2025/TT-BTC', article: '4', clause: '1', url: '' } })));
  assert.equal(ok.value, 4);
  const hist = (await call('core.settings.history', { key: lopA.key })).items;
  const rows = M.historyRows(hist, today);
  assert.equal(rows[0].mark, 'current'); assert.equal(M.basisText(rows[0].basis), 'Thông tư 99/2025/TT-BTC · Đ4 · K1'); assert.equal(rows[0].reason, 'đổi kỳ kế toán');
  const sau = (await call('core.settings.values', {})).items.find((i) => i.key === lopA.key);
  assert.equal(sau.value, 4); assert.equal(M.settingSourceLabel(sau.source, 'tenant').split(' · ')[0], 'đặt ở đơn vị');
});
