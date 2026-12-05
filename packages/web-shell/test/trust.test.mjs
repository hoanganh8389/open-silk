// [2026-12-05 06:58 PM Johnny Chu - Chu Hoàng Anh] DT-UI-1 — Dual Trust UI: bảng trạng thái (D-DT-2…4), "False Verified State = 0" (không xanh khi thiếu bằng chứng), gộp không phần trăm,
//   phạm vi kế toán chưa xác định không thành "không áp dụng", bộ chuyển /health/ready, render nút Tin cậy / Trung tâm tin cậy / thẻ số có nguồn. Không cần CSDL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const M = await import('../dist/trust-model.js');
const { AppTrustEntry, TrustCenter, TrustBadge, summarize } = await import('../dist/trust.js');
const { DashboardScreen } = await import('../dist/dashboard.js');

const NOW = Date.parse('2026-12-05T12:00:00Z');
const at = (min) => new Date(NOW + min * 60000).toISOString();
const c = (o) => ({ id: 'x', layer: 'technical', label: 'X', ...o });

test('checkStatus: bảy trạng thái; xanh chỉ khi pass + bằng chứng + thời điểm + còn hạn', () => {
  const ok = { outcome: 'pass', evidenceRef: 'ev_1', observedAt: at(-5) };
  assert.equal(M.checkStatus(c(ok), NOW), 'verified');
  assert.equal(M.checkStatus(c({ ...ok, evidenceRef: undefined }), NOW), 'not_verified', 'đạt mà không có biên nhận');
  assert.equal(M.checkStatus(c({ ...ok, observedAt: undefined }), NOW), 'not_verified', 'không có thời điểm');
  assert.equal(M.checkStatus(c({ ...ok, observedAt: 'hôm qua' }), NOW), 'not_verified', 'thời điểm không đọc được');
  assert.equal(M.checkStatus(c({ ...ok, observedAt: at(10) }), NOW), 'not_verified', 'thời điểm ở tương lai');
  assert.equal(M.checkStatus(c({ ...ok, expiresAt: at(-1) }), NOW), 'stale');
  assert.equal(M.checkStatus(c({ ...ok, expiresAt: at(60) }), NOW), 'verified');
  assert.equal(M.checkStatus(c({ outcome: 'fail' }), NOW), 'failed', 'thất bại không cần biên nhận mới được hiện');
  assert.equal(M.checkStatus(c({ outcome: 'forbidden' }), NOW), 'not_authorized');
  assert.equal(M.checkStatus(c({ outcome: 'unavailable' }), NOW), 'unavailable');
  assert.equal(M.checkStatus(c({}), NOW), 'not_verified');
  assert.equal(M.checkStatus(c({ ...ok, applicable: false }), NOW), 'not_applicable');
});

test('False Verified State = 0: trên mọi tổ hợp trường, "verified" chỉ xuất hiện khi đủ bằng chứng còn hạn', () => {
  const outcomes = [undefined, 'pass', 'fail', 'unknown', 'forbidden', 'unavailable'];
  const refs = [undefined, '', 'ev_9'];
  const seen = [undefined, 'rác', at(-30), at(30)];
  const exps = [undefined, 'rác', at(-1), at(120)];
  let verified = 0, total = 0;
  for (const outcome of outcomes) for (const evidenceRef of refs) for (const observedAt of seen) for (const expiresAt of exps) for (const applicable of [undefined, true, false]) {
    const k = c({ outcome, evidenceRef, observedAt, expiresAt, applicable });
    const s = M.checkStatus(k, NOW); total++;
    if (s !== 'verified') continue;
    verified++;
    assert.equal(outcome, 'pass'); assert.ok(evidenceRef); assert.ok(Date.parse(observedAt) <= NOW);
    assert.ok(expiresAt === undefined || expiresAt === 'rác' || Date.parse(expiresAt) > NOW, `hết hạn mà vẫn xanh: ${JSON.stringify(k)}`);
    assert.notEqual(applicable, false);
  }
  assert.ok(total > 800 && verified > 0, `${verified}/${total}`);
});

test('layerStatus: thất bại thắng; thiếu phép kiểm ⇒ chưa kiểm chứng; không phần trăm', () => {
  const v = { outcome: 'pass', evidenceRef: 'e', observedAt: at(-1) };
  assert.equal(M.layerStatus([], NOW), 'not_verified', 'không có gì để tin');
  assert.equal(M.layerStatus([c({ ...v, id: 'a' }), c({ ...v, id: 'b' })], NOW), 'verified');
  assert.equal(M.layerStatus([c({ ...v, id: 'a' }), c({ id: 'b', outcome: 'pass' })], NOW), 'not_verified', 'một phép kiểm chưa có biên nhận kéo cả lớp');
  assert.equal(M.layerStatus([c({ ...v, id: 'a' }), c({ id: 'b', outcome: 'fail', required: false })], NOW), 'failed', 'thất bại ở phép kiểm không bắt buộc vẫn hiện');
  assert.equal(M.layerStatus([c({ id: 'a', outcome: 'unavailable' }), c({ ...v, id: 'b', expiresAt: at(-1) })], NOW), 'unavailable');
  assert.equal(M.layerStatus([c({ ...v, id: 'a', expiresAt: at(-1) }), c({ ...v, id: 'b' })], NOW), 'stale');
  assert.equal(M.layerStatus([c({ id: 'a', applicable: false })], NOW), 'not_applicable');
  assert.equal(M.layerStatus([c({ ...v, id: 'a', required: false })], NOW), 'not_verified', 'chỉ có phép kiểm không bắt buộc: chưa đủ');
});

test('phạm vi kế toán: chưa xác định / cần / có điều kiện không bao giờ thành "không áp dụng"; lớp nghiệp vụ không áp dụng không kéo trạng thái chung', () => {
  for (const a of [undefined, 'undetermined', 'required', 'conditional']) assert.equal(M.applicabilityStatus(a), 'not_verified', String(a));
  assert.equal(M.applicabilityStatus('not_applicable'), 'not_applicable');
  assert.equal(M.overallStatus('verified', 'not_applicable'), 'verified');
  assert.equal(M.overallStatus('verified', 'not_verified'), 'not_verified');
  assert.equal(M.overallStatus('failed', 'verified'), 'failed');
  const s = summarize([c({ outcome: 'pass', evidenceRef: 'e', observedAt: at(-1) })], 'undetermined', NOW);
  assert.deepEqual(s, { technical: 'verified', business: 'not_verified', overall: 'not_verified' });
  assert.deepEqual(summarize([], 'not_applicable', NOW, true), { technical: 'not_verified', business: 'not_applicable', overall: 'not_verified' }, 'đang tải: không xanh');
});

test('checksFromReadiness: "đạt" tức thời không có biên nhận ⇒ chưa kiểm chứng; "fail: …" ⇒ thất bại kèm lý do; module bỏ qua ⇒ chưa kiểm chứng', () => {
  const ready = { ok: false, checks: { database: 'pass', rls: 'fail: role x bypasses RLS' }, modules: { insurance: 'loaded', crm: 'skipped: version', old: 'unhealthy: table missing' } };
  const checks = M.checksFromReadiness(ready, at(-1), { database: 'Kết nối CSDL', rls: 'Tách dữ liệu theo không gian (RLS)' });
  const by = Object.fromEntries(checks.map((k) => [k.id, [M.checkStatus(k, NOW), k.label, k.reason]]));
  assert.deepEqual(by['ready.database'], ['not_verified', 'Kết nối CSDL', undefined]);
  assert.deepEqual(by['ready.rls'], ['failed', 'Tách dữ liệu theo không gian (RLS)', 'role x bypasses RLS']);
  assert.equal(by['module.insurance'][0], 'not_verified');
  assert.equal(by['module.crm'][0], 'not_verified');
  assert.equal(by['module.old'][0], 'failed');
  assert.equal(M.layerStatus(checks, NOW), 'failed');
  assert.deepEqual(M.checksFromReadiness(null, at(0)), []);
});

test('render: nút Tin cậy và Trung tâm tin cậy có chữ cho mọi trạng thái, không lớp xanh khi chưa có bằng chứng', () => {
  for (const s of M.TRUST_STATUSES) {
    const html = renderToStaticMarkup(h(TrustBadge, { status: s }));
    assert.match(html, /<svg[^>]*aria-hidden="true"/); assert.match(html, />[^<>]{3,}<\/span>$/, `có chữ cho ${s}`);
    assert.equal(html.includes('bz-trust-ok'), s === 'verified', `xanh chỉ cho verified (${s})`);
  }
  const entry = renderToStaticMarkup(h(AppTrustEntry, { status: 'not_verified', onOpen: () => {} }));
  assert.match(entry, /<button type="button"[^>]*aria-haspopup="dialog"/);
  assert.ok(entry.includes('Tin cậy: Chưa kiểm chứng') && !entry.includes('bz-trust-ok'));

  const checks = M.checksFromReadiness({ checks: { database: 'pass', schema: 'pass' }, modules: { insurance: 'loaded' } }, at(-2), { database: 'Kết nối CSDL' });
  const trust = { checks, at: NOW, loading: false, ...summarize(checks, 'undetermined', NOW) };
  const center = renderToStaticMarkup(h(TrustCenter, { trust, applicability: 'undetermined', now: NOW }));
  assert.ok(!center.includes('bz-trust-ok'), 'không xanh: chưa có biên nhận');
  assert.match(center, /Quan sát lúc \d\d:\d\d: đạt — chưa có biên nhận lưu lại/);
  assert.ok(center.includes('Kỹ thuật · OpenSilk') && center.includes('Nghiệp vụ · Open-Kế toán'));
  assert.ok(center.includes('Phạm vi kế toán: Chưa xác định') && center.includes('không được coi là'));
  assert.ok(!/%/.test(center.replace(/<[^>]+>/g, '')), 'không phần trăm');
  assert.match(center, /<th scope="col">Phép kiểm<\/th>/);
});

test('thẻ số có nguồn: nghĩa của số + "Chưa kiểm chứng" mặc định + liên kết; thẻ không khai nguồn giữ nguyên; trạng thái chỉ từ `trust`', () => {
  const cards = [
    { key: 'gia', title: 'Tổng giá mua', kind: 'kpi', action: 'a', value: () => '131.120.000 ₫', evidence: { semantic: 'Giá mua đã nhập — không phải giá trị hiện tại', source: 'danh sách tài sản', href: '#/nguon' } },
    { key: 'so', title: 'Số tài sản', kind: 'kpi', action: 'b', value: () => '9' },
  ];
  const initial = { gia: { data: {} }, so: { data: {} } };
  const html = renderToStaticMarkup(h(DashboardScreen, { title: 'Tổng quan', cards, call: async () => ({}), initial }));
  const gia = /data-card="gia"[^]*?<\/section>/.exec(html)[0];
  const so = /data-card="so"[^]*?<\/section>/.exec(html)[0];
  assert.ok(gia.includes('Giá mua đã nhập — không phải giá trị hiện tại') && gia.includes('Chưa kiểm chứng') && gia.includes('Xem nguồn')); // DT-UI-3: liên kết nguồn nằm trong ngăn bằng chứng, nút mở ngăn ở thẻ
  assert.ok(!gia.includes('bz-trust-ok'));
  assert.ok(!so.includes('bz-kpi-evidence'), 'thẻ không khai nguồn không đổi');
  const failed = renderToStaticMarkup(h(DashboardScreen, { title: 'T', cards, call: async () => ({}), initial, trust: { gia: 'failed' } }));
  assert.match(/data-card="gia"[^]*?<\/section>/.exec(failed)[0], /data-status="failed"[^]*Thất bại/);
});

// [2026-12-06 03:10 AM Johnny Chu - Chu Hoàng Anh] L-169 — lệch đồng hồ giữa máy chủ và máy khách: lượt vừa tạo KHÔNG được bị coi là "quan sát ở tương lai" chỉ vì đồng hồ trình duyệt chạy chậm hơn máy chủ.
//   Mốc thời gian lấy từ serverTime của phản hồi; không có serverTime ⇒ rơi về đồng hồ máy khách (hành vi cũ).
const { resolveTrustLoad } = await import('../dist/trust.js');
test('resolveTrustLoad: có serverTime ⇒ mốc là giờ máy chủ; không có / sai ⇒ giờ máy khách; mảng trần giữ nguyên', () => {
  const checks = [c({ outcome: 'pass', evidenceRef: 'trust-run:1', observedAt: '2026-12-05T13:00:00.000Z', expiresAt: '2026-12-06T13:00:00.000Z' })];
  const server = Date.parse('2026-12-05T13:00:00.500Z');
  assert.deepEqual(resolveTrustLoad({ checks, serverTime: '2026-12-05T13:00:00.500Z' }, 1), { checks, at: server });
  assert.equal(resolveTrustLoad({ checks, serverTime: 'rác' }, 77).at, 77);
  assert.equal(resolveTrustLoad({ checks }, 78).at, 78);
  assert.deepEqual(resolveTrustLoad(checks, 79), { checks, at: 79 });
});

test('lệch đồng hồ: máy khách chậm 10 phút ⇒ dùng giờ máy chủ thì Đã kiểm chứng; chỉ dùng giờ máy khách thì Chưa kiểm chứng (đây là lỗi đã gặp)', () => {
  const observedAt = '2026-12-05T13:00:00.000Z';
  const checks = [c({ id: 'a', outcome: 'pass', evidenceRef: 'trust-run:1', observedAt, expiresAt: '2026-12-06T13:00:00.000Z' })];
  const slowClient = Date.parse(observedAt) - 10 * 60000;
  const useServer = resolveTrustLoad({ checks, serverTime: '2026-12-05T13:00:01.000Z' }, slowClient);
  assert.equal(summarize(useServer.checks, 'not_applicable', useServer.at).technical, 'verified');
  const useClient = resolveTrustLoad(checks, slowClient);
  assert.equal(summarize(useClient.checks, 'not_applicable', useClient.at).technical, 'not_verified', 'không có serverTime: giữ luật "quan sát ở tương lai không được tin"');
  // quá hạn vẫn tính theo giờ máy chủ, không theo máy khách chạy nhanh
  const stale = resolveTrustLoad({ checks, serverTime: '2026-12-06T13:00:01.000Z' }, Date.parse(observedAt));
  assert.equal(summarize(stale.checks, 'not_applicable', stale.at).technical, 'stale');
});
