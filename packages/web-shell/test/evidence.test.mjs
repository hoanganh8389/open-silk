// [2026-12-06 05:05 AM Johnny Chu - Chu Hoàng Anh] DT-UI-3 — ngăn bằng chứng (mockup t02) và biên nhận của một lượt kiểm: thẻ số KHÔNG BAO GIỜ xanh khi thiếu mã bằng chứng dù người gọi truyền gì; cái còn thiếu được liệt kê;
//   mã bằng chứng lạ không mở biên nhận; biên nhận đếm theo giờ máy chủ; lỗi đọc biên nhận không chép thông báo của máy chủ ra màn. Không cần CSDL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const E = await import('../dist/evidence-model.js');
const M = await import('../dist/trust-model.js');
const { EvidenceDrawer, RunReceiptDrawer, RunReceiptBody } = await import('../dist/evidence.js');
const { TrustCenter, summarize } = await import('../dist/trust.js');
const { DashboardScreen } = await import('../dist/dashboard.js');

const REF = 'trust-run:1764900000000000012';

test('parseRunRef: chỉ nhận đúng khuôn trust-run:<số>; mọi chuỗi khác ⇒ null (không bao giờ gửi chuỗi lạ lên máy chủ)', () => {
  assert.equal(E.parseRunRef(REF), '1764900000000000012');
  for (const bad of [undefined, null, '', 'trust-run:', 'trust-run:abc', 'trust-run:12', 'trust-run:1764900000000000012/../x', 'run:1764900000000000012', ' trust-run:1764900000000000012', 'trust-run:1764900000000000012\n', '../../etc/passwd', 42])
    assert.equal(E.parseRunRef(bad), null, String(bad));
});

test('kpiStatus: "Đã kiểm chứng" chỉ khi có mã bằng chứng — trên mọi trạng thái người gọi có thể truyền', () => {
  for (const s of [...M.TRUST_STATUSES, undefined]) {
    assert.notEqual(E.kpiStatus({}, s), 'verified', `không mã ⇒ không xanh (${s})`);
    assert.notEqual(E.kpiStatus(undefined, s), 'verified');
    assert.equal(E.kpiStatus({ evidenceRef: REF }, s), s ?? 'not_verified', `có mã: giữ nguyên (${s})`);
  }
  assert.equal(E.kpiStatus({}, 'verified'), 'not_verified');
  assert.equal(E.kpiStatus({}, 'failed'), 'failed', 'thất bại không bị che');
});

test('metricEvidenceView: liệt kê cái còn thiếu; đủ thì không liệt kê; phạm vi kế toán chưa khai ⇒ chưa xác định', () => {
  const none = E.metricEvidenceView({ evidence: { source: 'danh sách' } });
  assert.deepEqual(none.missing, ['no_receipt', 'no_calc', 'accounting_undetermined']);
  assert.deepEqual([none.status, none.accounting, none.runId], ['not_verified', 'undetermined', null]);
  const full = E.metricEvidenceView({ evidence: { source: 's', calc: 'cộng', evidenceRef: REF, semantic: 'Giá mua' }, status: 'verified', accounting: 'not_applicable' });
  assert.deepEqual([full.missing, full.status, full.runId, full.semantic], [[], 'verified', '1764900000000000012', 'Giá mua']);
  const spoof = E.metricEvidenceView({ evidence: { source: 's', calc: 'c' }, status: 'verified', accounting: 'required' });
  assert.deepEqual([spoof.status, spoof.missing], ['not_verified', ['no_receipt']], 'tự khai verified mà không mã ⇒ hạ xuống');
  assert.equal(E.metricEvidenceView({ evidence: { source: 's', evidenceRef: 'rác' } }).runId, null, 'mã lạ không có runId');
});

test('runReceiptView: không có lượt ⇒ null; đếm trạng thái theo giờ MÁY CHỦ (máy khách lệch giờ không đổi kết quả)', () => {
  const at = '2026-12-05T13:00:00.000Z';
  const checks = [{ id: 'a', layer: 'technical', label: 'A', outcome: 'pass', evidenceRef: REF, observedAt: at, expiresAt: '2026-12-06T13:00:00.000Z' }, { id: 'b', layer: 'technical', label: 'B', outcome: 'fail' }, { id: 'c', layer: 'technical', label: 'C', outcome: 'unknown' }];
  assert.equal(E.runReceiptView({ run: null, serverTime: at, checks }, 0), null);
  const r = E.runReceiptView({ run: { id: '1', at, hash: 'sha256:' + 'a'.repeat(64), reused: false }, serverTime: '2026-12-05T13:00:05.000Z', checks }, Date.parse(at) - 3600000);
  assert.deepEqual([r.total, r.counts.verified, r.counts.failed, r.counts.not_verified], [3, 1, 1, 1], 'máy khách chậm 1 giờ vẫn đếm đúng');
  const stale = E.runReceiptView({ run: { id: '1', at, hash: 'h', reused: true }, serverTime: '2026-12-07T00:00:00.000Z', checks }, 0);
  assert.equal(stale.counts.stale, 1, 'quá hạn tính theo giờ máy chủ');
});

test('EvidenceDrawer: hiện nghĩa / nguồn / cách tính / mã bằng chứng; thiếu thì ghi "Chưa có" và liệt kê vì sao; không có lớp xanh khi không có mã', () => {
  const view = E.metricEvidenceView({ evidence: { semantic: 'Giá mua đã nhập — không phải giá trị hiện tại', source: 'danh sách tài sản', href: '#/ds', calc: 'PostgreSQL cộng' }, accounting: 'undetermined' });
  const html = renderToStaticMarkup(h(EvidenceDrawer, { open: true, onClose() {}, title: 'Tổng giá mua', value: '123.140.000 ₫', view, fetchedAt: '08:30:00', onOpenTrust() {} }));
  assert.ok(html.includes('Bằng chứng của số liệu: Tổng giá mua') && html.includes('123.140.000 ₫'));
  assert.ok(html.includes('Giá mua đã nhập — không phải giá trị hiện tại') && html.includes('PostgreSQL cộng') && html.includes('danh sách tài sản'));
  assert.ok(html.includes('href="#/ds"') && html.includes('Mở nguồn'));
  assert.ok(html.includes('Lấy lúc') && html.includes('08:30:00'));
  assert.match(html, /Mã bằng chứng<\/dt><dd><span class="bz-ev-none">Chưa có<\/span>/);
  assert.ok(html.includes('data-missing="no_receipt"') && html.includes('data-missing="accounting_undetermined"') && !html.includes('data-missing="no_calc"'));
  assert.ok(html.includes('Mở Trung tâm tin cậy') && html.includes('Phạm vi kế toán') && html.includes('Chưa xác định'));
  assert.ok(!html.includes('bz-trust-ok'), 'không mã bằng chứng ⇒ không xanh');
  assert.match(html, /role="dialog"[^>]*aria-modal="true"/);
  assert.equal(renderToStaticMarkup(h(EvidenceDrawer, { open: false, onClose() {}, title: 'T', value: '1', view })), '', 'đóng ⇒ không vẽ');
});

test('EvidenceDrawer có mã bằng chứng đúng khuôn: hiện mã + nút Xem biên nhận; mã lạ ⇒ chỉ hiện mã, không nút', () => {
  const ok = E.metricEvidenceView({ evidence: { source: 's', calc: 'c', evidenceRef: REF }, status: 'verified', accounting: 'not_applicable' });
  const html = renderToStaticMarkup(h(EvidenceDrawer, { open: true, onClose() {}, title: 'T', value: '1', view: ok, onOpenReceipt() {} }));
  assert.ok(html.includes(REF) && html.includes('Xem biên nhận') && html.includes('bz-trust-ok') && !html.includes('bz-ev-missing'));
  const odd = E.metricEvidenceView({ evidence: { source: 's', calc: 'c', evidenceRef: 'rác' }, status: 'verified', accounting: 'not_applicable' });
  const html2 = renderToStaticMarkup(h(EvidenceDrawer, { open: true, onClose() {}, title: 'T', value: '1', view: odd, onOpenReceipt() {} }));
  assert.ok(!html2.includes('Xem biên nhận'));
});

test('RunReceiptBody: mã lượt, thời điểm, băm, số phép kiểm và đếm theo trạng thái (chỉ trạng thái có số > 0)', () => {
  const v = E.runReceiptView({ run: { id: '1764900000000000012', at: '2026-12-05T13:00:00.000Z', hash: 'sha256:' + 'b'.repeat(64), reused: true }, serverTime: '2026-12-05T13:00:01.000Z',
    checks: [{ id: 'a', layer: 'technical', label: 'A', outcome: 'pass', evidenceRef: REF, observedAt: '2026-12-05T13:00:00.000Z', expiresAt: '2026-12-06T13:00:00.000Z' }, { id: 'b', layer: 'technical', label: 'B', outcome: 'unavailable' }] }, 0);
  const html = renderToStaticMarkup(h(RunReceiptBody, { v }));
  assert.ok(html.includes('1764900000000000012') && html.includes('sha256:' + 'b'.repeat(64)) && html.includes('2026-12-05T13:00:00.000Z'));
  assert.ok(html.includes('data-status="verified"') && html.includes('data-status="unavailable"') && !html.includes('data-status="failed"'));
  assert.match(html, /Số phép kiểm<\/dt><dd>2<\/dd>/);
  assert.ok(html.includes('Lượt dùng lại') && html.includes('Có'));
});

test('RunReceiptDrawer: đóng khi runId null; mở ⇒ đang đọc (hộp thoại có tiêu đề)', () => {
  assert.equal(renderToStaticMarkup(h(RunReceiptDrawer, { runId: null, onClose() {}, load: async () => ({}) })), '');
  const html = renderToStaticMarkup(h(RunReceiptDrawer, { runId: '1764900000000000012', onClose() {}, load: async () => ({}) }));
  assert.ok(html.includes('Biên nhận của lượt kiểm') && html.includes('Đang đọc biên nhận') && html.includes('aria-busy="true"'));
});

test('Trung tâm tin cậy: phép kiểm có mã đúng khuôn có nút Xem biên nhận (khi app cấp onOpenReceipt); mã lạ / không có callback ⇒ không nút', () => {
  const now = Date.parse('2026-12-05T13:00:05.000Z');
  const checks = [
    { id: 'ok', layer: 'technical', label: 'Có biên nhận', outcome: 'pass', evidenceRef: REF, observedAt: '2026-12-05T13:00:00.000Z', expiresAt: '2026-12-06T13:00:00.000Z' },
    { id: 'odd', layer: 'technical', label: 'Mã lạ', outcome: 'pass', evidenceRef: 'rác', observedAt: '2026-12-05T13:00:00.000Z' },
  ];
  const trust = { checks, at: now, loading: false, ...summarize(checks, 'undetermined', now) };
  const withCb = renderToStaticMarkup(h(TrustCenter, { trust, now, onOpenReceipt() {} }));
  assert.equal((withCb.match(/Xem biên nhận/g) ?? []).length, 1, 'chỉ phép kiểm có mã đúng khuôn');
  assert.ok(/data-check="ok"[^]*?Xem biên nhận[^]*?data-check="odd"/.test(withCb));
  assert.ok(!renderToStaticMarkup(h(TrustCenter, { trust, now })).includes('Xem biên nhận'), 'không callback ⇒ không nút');
});

test('thẻ số: nút Xem nguồn mở ngăn bằng chứng (không còn liên kết thẳng); trạng thái tự khai "verified" không mã vẫn là Chưa kiểm chứng', () => {
  const cards = [{ key: 'g', title: 'Tổng giá mua', kind: 'kpi', action: 'a', value: () => '131.120.000 ₫', evidence: { semantic: 'Giá mua đã nhập', source: 'danh sách', href: '#/ds', calc: 'cộng' } }];
  const html = renderToStaticMarkup(h(DashboardScreen, { title: 'T', cards, call: async () => ({}), initial: { g: { data: {} } }, trust: { g: 'verified' } }));
  assert.match(html, /<button type="button" class="bz-ev-link" aria-haspopup="dialog">Xem nguồn<\/button>/);
  assert.ok(!html.includes('href="#/ds"'), 'liên kết nguồn nằm trong ngăn bằng chứng');
  assert.ok(html.includes('data-status="not_verified"') && !html.includes('bz-trust-ok'), 'không mã bằng chứng ⇒ hạ xuống Chưa kiểm chứng');
  const withRef = renderToStaticMarkup(h(DashboardScreen, { title: 'T', cards: [{ ...cards[0], evidence: { ...cards[0].evidence, evidenceRef: REF } }], call: async () => ({}), initial: { g: { data: {} } }, trust: { g: 'verified' } }));
  assert.ok(withRef.includes('bz-trust-ok'), 'có mã bằng chứng + trạng thái từ nguồn phép kiểm ⇒ xanh');
});

// [2026-12-06 07:40 AM Johnny Chu - Chu Hoàng Anh] DT-UI-4 — (1) lớp nghiệp vụ chỉ "Đã kiểm chứng" khi phạm vi kế toán là "không áp dụng" (DTUI-06); (2) thẻ số khai evidence.check lấy trạng thái + mã bằng chứng TỪ PHÉP KIỂM đó,
//   không từ `trust` tự khai; phép kiểm thiếu / chưa mã / quá hạn / hỏng ⇒ không xanh.
test('summarize: lớp nghiệp vụ có phép kiểm đã kiểm chứng chỉ xanh khi kế toán "không áp dụng"; chưa xác định / cần / có điều kiện ⇒ tối đa Chưa kiểm chứng; thất bại vẫn hiện', () => {
  const now = Date.parse('2026-12-05T13:00:10.000Z');
  const good = (o) => ({ id: 'b', layer: 'business', label: 'B', outcome: 'pass', evidenceRef: REF, observedAt: '2026-12-05T13:00:00.000Z', expiresAt: '2026-12-06T13:00:00.000Z', ...o });
  const tech = { id: 't', layer: 'technical', label: 'T', outcome: 'pass', evidenceRef: REF, observedAt: '2026-12-05T13:00:00.000Z', expiresAt: '2026-12-06T13:00:00.000Z' };
  assert.deepEqual(summarize([tech, good()], 'not_applicable', now), { technical: 'verified', business: 'verified', overall: 'verified' });
  for (const a of ['undetermined', 'required', 'conditional', undefined]) {
    const s = summarize([tech, good()], a, now);
    assert.deepEqual([s.business, s.overall], ['not_verified', 'not_verified'], `kế toán ${a}: phép kiểm nghiệp vụ đạt nhưng chưa có bằng chứng kế toán`);
  }
  assert.equal(summarize([tech, good({ outcome: 'fail', evidenceRef: undefined })], 'undetermined', now).business, 'failed', 'thất bại không bị chặn trần che');
  assert.equal(summarize([tech, good({ expiresAt: '2026-12-05T13:00:05.000Z' })], 'not_applicable', now).business, 'stale');
});

test('thẻ số khai evidence.check: trạng thái và mã bằng chứng lấy từ phép kiểm; `trust` tự khai không thắng; không tìm thấy / thiếu mã / quá hạn / hỏng ⇒ không xanh', () => {
  const now = Date.parse('2026-12-05T13:00:10.000Z');
  const chk = (o) => ({ id: 'personal.totals', layer: 'business', label: 'Khớp', outcome: 'pass', evidenceRef: REF, observedAt: '2026-12-05T13:00:00.000Z', expiresAt: '2026-12-06T13:00:00.000Z', ...o });
  const cards = [{ key: 'g', title: 'Tổng giá mua', kind: 'kpi', action: 'a', value: () => '1 ₫', evidence: { source: 's', calc: 'c', check: 'personal.totals' } }];
  const render = (trustChecks, extra = {}) => renderToStaticMarkup(h(DashboardScreen, { title: 'T', cards, call: async () => ({}), initial: { g: { data: {} } }, trustChecks, trustAt: now, accounting: 'not_applicable', openEvidence: 'g', ...extra }));
  const ok = render([chk()]);
  assert.ok(ok.includes('bz-trust-ok') && ok.includes(REF) && ok.includes('Xem biên nhận') === false, 'xanh + mã trong ngăn (nút biên nhận cần onOpenReceipt)');
  assert.ok(render([chk()], { onOpenReceipt() {} }).includes('Xem biên nhận'));
  assert.ok(!ok.includes('data-missing="no_receipt"'), 'có mã ⇒ không liệt kê thiếu biên nhận');
  const none = render([]);
  assert.ok(!none.includes('bz-trust-ok') && none.includes('data-missing="no_receipt"'), 'không có phép kiểm ⇒ Chưa kiểm chứng');
  assert.ok(!render([chk({ id: 'khac' })]).includes('bz-trust-ok'), 'phép kiểm khác mã không dùng');
  assert.ok(!render([chk({ evidenceRef: undefined })]).includes('bz-trust-ok'), 'đạt nhưng không có biên nhận');
  assert.ok(!render([chk({ expiresAt: '2026-12-05T13:00:05.000Z' })]).includes('bz-trust-ok'), 'quá hạn');
  const failed = render([chk({ outcome: 'fail', evidenceRef: undefined })]);
  assert.ok(!failed.includes('bz-trust-ok') && failed.includes('data-status="failed"'), 'hỏng hiện thất bại');
  const spoof = render([], { trust: { g: 'verified' } });
  assert.ok(!spoof.includes('bz-trust-ok'), '`trust` tự khai không thắng phép kiểm đã khai');
});
