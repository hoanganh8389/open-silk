// [2026-12-06 12:15 AM Johnny Chu - Chu Hoàng Anh] DT-UI-5 — biên nhận thiết lập (mockup t05): chỉ nói điều tệp ghi; không dấu xanh; thiếu tệp ⇒ nói thẳng; test nghiệm thu / khôi phục chưa có nguồn đo ⇒ không ghi "đạt"; lỗi không chép thông báo máy chủ. Không cần CSDL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const M = await import('../dist/setup-model.js');
const { SetupReceiptBody, SetupReceiptDrawer } = await import('../dist/setup-receipt.js');
const { TrustCenter } = await import('../dist/trust.js');

const FULL = {
  approval: { state: 'recorded', count: 1, revision: 1, approvedBy: 'Chủ app', approvedAt: '2026-12-03T12:56:26.197Z', specHash: 'f20df8a7', note: 'duyệt trên mockup' },
  modules: { state: 'recorded', items: [{ key: 'insurance', id: 'personal.insurance', version: '1.0.1', hash: 'sha256:85a95d' }] },
  template: { state: 'recorded', template: 'minimal-app', version: '0.2.0', core: '^0.8.0', digest: 'sha256:d' },
};
const EMPTY = { approval: { state: 'none', count: 0 }, modules: { state: 'none', items: [] }, template: { state: 'none' } };

test('setupReceiptView: điều kiện theo tệp; test nghiệm thu và khôi phục luôn "chưa có nguồn đo", kể cả khi mọi tệp đủ', () => {
  const v = M.setupReceiptView(FULL, 'not_applicable');
  assert.deepEqual(v.conditions.map((c) => [c.key, c.state]), [['approval', 'recorded'], ['modules', 'recorded'], ['template', 'recorded'], ['tests', 'no_source'], ['backup', 'no_source']]);
  const e = M.setupReceiptView(EMPTY);
  assert.deepEqual(e.conditions.slice(0, 3).map((c) => c.state), ['missing', 'missing', 'missing']);
  assert.equal(e.accounting, 'undetermined', 'mặc định chưa xác định');
  const u = M.setupReceiptView({ ...EMPTY, approval: { state: 'unavailable', count: 0 } });
  assert.equal(u.conditions[0].state, 'unavailable');
});

test('SetupReceiptBody: hiện người duyệt, thành phần, khuôn, phạm vi kế toán; không có dấu "Đã kiểm chứng"', () => {
  const html = renderToStaticMarkup(h(SetupReceiptBody, { v: M.setupReceiptView(FULL, 'not_applicable') }));
  for (const s of ['Chủ app', 'personal.insurance', '1.0.1', 'minimal-app', 'Không áp dụng: app không ghi sổ kế toán', 'Chưa có nguồn đo']) assert.ok(html.includes(s), s);
  assert.ok(!html.includes('Đã kiểm chứng'), '"đã ghi" không được thành "đã kiểm chứng"');
});

test('SetupReceiptBody: thiếu tệp ⇒ nói thẳng (không tự sinh lần duyệt); phạm vi kế toán chưa xác định nói đúng', () => {
  const html = renderToStaticMarkup(h(SetupReceiptBody, { v: M.setupReceiptView(EMPTY) }));
  assert.ok(html.includes('Chưa có lần duyệt nào'));
  assert.ok(html.includes('Không có tệp khoá khuôn'));
  assert.ok(html.includes('Chưa xác định: cần chủ app khai'));
  assert.ok(!html.includes('Chủ app'));
});

test('SetupReceiptDrawer đóng ⇒ không gọi máy chủ; TrustCenter chỉ có liên kết khi app truyền onOpenSetup', () => {
  let called = 0;
  renderToStaticMarkup(h(SetupReceiptDrawer, { open: false, onClose() {}, load: async () => { called++; return FULL; } }));
  assert.equal(called, 0);
  const trust = { checks: [], technical: 'not_verified', business: 'not_verified', overall: 'not_verified', loading: false, at: 0 };
  assert.ok(!renderToStaticMarkup(h(TrustCenter, { trust })).includes('Xem biên nhận thiết lập'));
  assert.ok(renderToStaticMarkup(h(TrustCenter, { trust, onOpenSetup() {} })).includes('Xem biên nhận thiết lập'));
});
