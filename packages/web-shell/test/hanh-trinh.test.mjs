// [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 — màn Hành trình mặt hàng (mockup j0…j11 chủ duyệt 2026-12-06): mô hình thuần + hiển thị từ dữ liệu đọc sẵn.
//   Luật được khoá: docs-only KHÔNG vẽ dòng thời gian; partial chỉ khi máy chủ nói; không tiền; bước lạ / chuỗi đứt có CHỮ; lọc ở máy khách nói rõ còn trang chưa tải;
//   URL là nguồn vị trí (khuôn cố định, giá trị sai bị bỏ); chuỗi chứng từ ẩn / ngoài app không nói vì sao, không đếm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GOLDEN_PROFILES } from '../../contracts/dist/item-lifecycle-golden.js';

const J = await import('../dist/journey-model.js');
const { ItemJourneyScreen } = await import('../dist/journey.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');

const asset = GOLDEN_PROFILES.profiles.find((p) => p.id === 'fixed_asset');
const ID = '01JXYZ0000000000000000ABCD';
const E = (o) => ({ qty: '1', uom: 'cái', known: true, typeKey: 'fixed_asset', typeVersion: 1, ...o });
const T = (id) => asset.transitions.find((t) => t.id === id);
const ENTRIES = [
  E({ doc_ref: 'ketoan.asset_recognition:GT-1', transition: 'su_dung', from: T('su_dung').from, to: T('su_dung').to, at: '2026-11-03T09:05:00+07:00', stateVerified: true, actor: 'u1' }),
  E({ doc_ref: 'ketoan.asset_handover:BG-2', transition: 'dieu_chuyen', from: 'in_use', to: 'in_use', at: '2026-11-10T08:00:00+07:00', holder: 'NV-014', location: 'KHO-A' }),
  E({ doc_ref: 'ketoan.asset_handover:BG-2', transition: 'dieu_chuyen', from: 'in_use', to: 'in_use', at: '2026-11-10T08:01:00+07:00', holder: 'NV-014', stateVerified: false }),
];
const R = (o = {}) => ({ item_id: ID, coverage: 'by-item', entries: ENTRIES, nextCursor: null, ...o });
const call = async () => ({});
const show = (props) => html(h(ItemJourneyScreen, { call, itemId: ID, resolveProfile: () => asset, ...props }));

test('journeyViewKind: đúng MỘT trong sáu trạng thái; FORBIDDEN ⇒ không quyền; docs-only không bao giờ là timeline', () => {
  assert.equal(J.journeyViewKind(null), 'loading');
  assert.equal(J.journeyViewKind(null, { code: 'FORBIDDEN' }), 'denied');
  assert.equal(J.journeyViewKind(null, { code: 'INTERNAL' }), 'error');
  assert.equal(J.journeyViewKind(R({ entries: [] })), 'empty');
  assert.equal(J.journeyViewKind(R()), 'timeline');
  assert.equal(J.journeyViewKind(R({ coverage: 'docs-only', entries: [ENTRIES[0]] })), 'docs-only', 'docs-only thắng dù (sai) có mục');
  assert.equal(J.journeyViewKind(R(), { code: 'X' }), 'error', 'lỗi thắng dữ liệu cũ');
});

test('URL: khuôn cố định, vòng đi-về giữ nguyên; giá trị sai bị bỏ; không giữ rác', () => {
  const q = '?nhom=a_b,c_d&tu=2026-11-20&den=2026-12-06&giu=NV-014&noi=KHO-A&ct=GT&dao=1&la=1&chon=ketoan.asset_recall:TH-1&chuoi=1';
  const f = J.parseJourneyQuery(q);
  assert.deepEqual([f.groups, f.from, f.to, f.holder, f.place, f.doc, f.reversalOnly, f.unknownOnly, f.select, f.chain], [['a_b', 'c_d'], '2026-11-20', '2026-12-06', 'NV-014', 'KHO-A', 'GT', true, true, 'ketoan.asset_recall:TH-1', true]);
  assert.equal(J.formatJourneyQuery(f), q, 'vòng đi-về');
  const bad = J.parseJourneyQuery('?tu=20/11/2026&den=hôm-nay&giu=<script>&nhom=A,b&chon=%20&dao=0');
  assert.equal(J.formatJourneyQuery(bad), '', 'sai khuôn ⇒ bỏ hết');
  assert.equal(J.formatJourneyQuery(J.EMPTY_FILTER), '');
  assert.equal(J.activeFilterCount(f), 7); assert.equal(J.activeFilterCount(J.parseJourneyQuery('?chon=x&chuoi=1')), 0, 'chọn / chuỗi không phải bộ lọc');
});

test('lọc máy khách: theo nhóm, ngày (cả hai đầu), người giữ, nơi, mã chứng từ, bước đảo, bước lạ; giữ thứ tự', () => {
  const t1 = 'dieu_chuyen';
  const A = (f) => J.applyJourneyFilter(ENTRIES, { ...J.EMPTY_FILTER, ...f }, asset).length;
  assert.equal(A({}), 3); assert.equal(A({ groups: [t1] }), 2); assert.equal(A({ from: '2026-11-10' }), 2); assert.equal(A({ to: '2026-11-03' }), 1);
  assert.equal(A({ holder: 'NV-014' }), 2); assert.equal(A({ place: 'KHO-A' }), 1); assert.equal(A({ doc: 'bg-2' }), 2, 'không phân biệt hoa thường');
  assert.equal(A({ unknownOnly: true }), 0);
  const withUnknown = [...ENTRIES, E({ doc_ref: 'x:1', transition: 'lạ', at: '2026-11-11T00:00:00+07:00', known: false })];
  assert.deepEqual(J.applyJourneyFilter(withUnknown, { ...J.EMPTY_FILTER, unknownOnly: true }, asset).map((e) => e.doc_ref), ['x:1']);
  const rev = asset.transitions.find((t) => t.link === 'reverses' || t.link === 'adjusts');
  if (rev) assert.equal(J.applyJourneyFilter([E({ doc_ref: 'r:1', transition: rev.id, at: '2026-11-12T00:00:00+07:00' })], { ...J.EMPTY_FILTER, reversalOnly: true }, asset).length, 1);
});

test('nhóm theo chứng từ: chỉ gộp mục LIỀN NHAU; chuỗi đứt chỉ khi cả hai đầu khai và khác nhau; trạng thái hiện tại nói rõ còn trang chưa tải', () => {
  const g = J.groupByDocument(ENTRIES); assert.deepEqual(g.map((x) => [x.docRef, x.entries.length]), [['ketoan.asset_recognition:GT-1', 1], ['ketoan.asset_handover:BG-2', 2]]);
  const sandwich = [ENTRIES[1], ENTRIES[0], ENTRIES[1]]; assert.equal(J.groupByDocument(sandwich).length, 3, 'cách quãng ⇒ không gộp');
  assert.equal(J.brokenChainAt(ENTRIES).size, 0, 'chuỗi liền ⇒ không đứt');
  const gap = [ENTRIES[0], E({ ...ENTRIES[1], from: 'trạng_thái_khác' })]; assert.deepEqual([...J.brokenChainAt(gap)], [1]);
  assert.equal(J.brokenChainAt([ENTRIES[0], E({ ...ENTRIES[1], from: undefined })]).size, 0, 'không khai from ⇒ không kết luận đứt');
  assert.deepEqual(J.currentState(ENTRIES, true), { state: ENTRIES[2].to, final: false }); assert.equal(J.currentState([], false).state, null);
});

test('tóm tắt + nhãn: nhãn tiếng Việt từ hồ sơ vàng, thiếu ⇒ mã; "đã kiểm" chỉ đếm mục máy chủ KHAI; không có ô nào mang tiền', () => {
  const s = J.summarizeJourney({ entries: ENTRIES, nextCursor: null }, asset);
  assert.deepEqual([s.steps, s.documents, s.verified, s.unverifiedKnown, s.unknown, s.broken], [3, 2, 1, 1, 0, 0]);
  assert.equal(s.current.label, J.stateLabel(asset, ENTRIES[2].to)); assert.notEqual(s.current.label, ENTRIES[2].to, 'có nhãn Việt');
  assert.equal(J.stateLabel(asset, 'khong_co'), 'khong_co'); assert.equal(J.stateLabel(null, undefined), '—');
  for (const k of Object.keys(s)) assert.ok(!/price|cost|amount|money|gia|tien/i.test(k), `không khoá tiền: ${k}`);
  assert.equal(J.atLabel('2026-11-03T09:05:00+07:00'), '2026-11-03 09:05', 'giữ múi giờ của dữ liệu');
});

test('chuỗi chứng từ: ẩn / ngoài app chỉ là "không xem được" — không lộ mã, không nói vì sao; nút lạ khuôn bị bỏ', () => {
  const n = J.chainNodes([{ docRef: 'a:1' }, { docRef: 'b:2', hidden: true }, { id: 'c:3', outside: true }, { x: 1 }, { docRef: 5 }]);
  assert.deepEqual(n, [{ docRef: 'a:1', visibility: 'shown' }, { docRef: 'b:2', visibility: 'hidden' }, { docRef: 'c:3', visibility: 'outside' }]);
});

test('bản đồ vòng đời: trạng thái đã qua / hiện tại / cuối; chuyển tuỳ chọn giữ cờ optional', () => {
  const m = J.lifecycleMap(asset, ENTRIES, false);
  assert.equal(m.states.filter((s) => s.current).length, 1); assert.ok(m.states.find((s) => s.initial).visited);
  assert.equal(m.transitions.length, asset.transitions.length); assert.ok(m.transitions.some((t) => t.taken)); assert.ok(m.states.some((s) => !s.visited), 'có nhánh chưa đi');
});

test('màn: dòng thời gian từ dữ liệu — coverage, sáu ô, nhóm theo chứng từ, bước đã kiểm / chưa kiểm, hết trang, KHÔNG nút ghi', () => {
  const out = show({ initial: R() });
  assert.match(out, /Theo mặt hàng/); assert.match(out, /Hành trình mặt hàng/);
  assert.match(out, /2026-11-03 09:05/); assert.match(out, /2 dòng cùng chứng từ/); assert.match(out, /đã kiểm số lượng/); assert.match(out, /chưa kiểm số lượng/);
  assert.match(out, /Đã hết — 3 bước/); assert.match(out, /aria-label="Bản đồ vòng đời"/);
  assert.doesNotMatch(out, />(Thêm|Sửa|Xoá|Xóa)\b/, 'màn chỉ đọc'); assert.doesNotMatch(out, /Tải thêm/);
  assert.doesNotMatch(out, /\b(giá|đơn giá|thành tiền|VND|₫)\b/i, 'không tiền');
});

test('màn: docs-only KHÔNG vẽ dòng thời gian và nói thật; partial chỉ khi máy chủ nói', () => {
  const d = show({ initial: R({ coverage: 'docs-only', entries: [], note: 'Chưa có cổng.' }) });
  assert.match(d, /Chỉ theo chứng từ/); assert.match(d, /Chưa có cổng\./); assert.doesNotMatch(d, /bz-jr-list|bz-jr-tiles|Bản đồ vòng đời/);
  assert.doesNotMatch(show({ initial: R() }), /phạm vi chi nhánh/, 'không nói khi máy chủ không nói');
  assert.doesNotMatch(show({ initial: R({ partial: false }) }), /phạm vi chi nhánh/);
  const p = show({ initial: R({ partial: true }) });
  assert.match(p, /phạm vi chi nhánh/); assert.doesNotMatch(p, /chưa thanh lý|bị ẩn \d/, 'không suy diễn, không đếm mục ẩn');
});

test('màn: bước lạ và chuỗi đứt có CHỮ (không chỉ màu); còn trang ⇒ "Tải thêm" + nói trạng thái theo mục đã tải', () => {
  const bad = [ENTRIES[0], E({ ...ENTRIES[1], from: 'trạng_thái_khác', known: false })];
  const out = show({ initial: R({ entries: bad, nextCursor: 'c2' }) });
  assert.match(out, /Bước lạ — không có trong loại đã ghim/); assert.match(out, /Chuỗi trạng thái đứt/); assert.match(out, /data-known="false"/);
  assert.match(out, /Tải thêm/); assert.match(out, /theo các mục đã tải/); assert.match(out, /còn trang chưa tải/);
});

test('màn: bộ lọc từ URL — lọc đúng, nói rõ "chỉ thấy mục đã tải" khi còn trang; không khớp ⇒ trạng thái rỗng có nút xoá; chọn chứng từ mở ngăn chi tiết', () => {
  const f = show({ initial: R({ nextCursor: 'c2' }), search: '?giu=NV-014' });
  assert.match(f, /Lọc ở máy khách chỉ thấy các mục/); assert.doesNotMatch(f, /GT-1/); assert.match(f, /BG-2/);
  const none = show({ initial: R(), search: '?giu=KHONG-AI' });
  assert.match(none, /Không có bước nào khớp bộ lọc/); assert.match(none, /Xoá bộ lọc/);
  const sel = show({ initial: R(), search: '?chon=ketoan.asset_handover:BG-2' });
  assert.match(sel, /aria-label="Chi tiết chứng từ"/); assert.match(sel, /Chuỗi chứng từ/); assert.match(sel, /data-sel="true"/);
});

test('màn: đang tải và rỗng — mỗi cái đúng một trạng thái; ngăn chuỗi hiện nút ẩn / ngoài app đúng chữ', () => {
  assert.match(show({}), /Đang đọc hành trình/);
  assert.match(show({ initial: R({ entries: [] }) }), /Mặt hàng chưa có bước nào/);
  const chain = show({ initial: R(), search: '?chon=ketoan.asset_handover:BG-2&chuoi=1', initialChain: { 'ketoan.asset_handover:BG-2': [{ docRef: 'a:1', visibility: 'shown' }, { docRef: 'secret:9', visibility: 'hidden' }, { docRef: 'o:3', visibility: 'outside' }] } });
  assert.match(chain, /Không xem được/); assert.match(chain, /Ngoài app này/); assert.doesNotMatch(chain, /secret:9/, 'mã bị ẩn không lộ');
});
