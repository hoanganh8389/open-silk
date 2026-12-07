// [2026-12-01 05:29 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — màn Chủ dữ liệu lát 1 (mockup c1 · c2 · c7): loại dòng, nút theo quyền, lịch sử,
//   câu lỗi theo lý do CONFLICT, xác nhận bằng mã trục, bốn trạng thái, một trục lỗi không làm trắng trục khác.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const m = await import('../dist/authority-model.js');
const { DataAuthorityScreen, AuthorityStyles, AUTHORITY_CSS } = await import('../dist/authority-screen.js');

const SELF = 'cake-tiem-banh-a';
const g = (state, owner, epoch, history = []) => ({ self: SELF, authority: { axis: 'x', ownerInstance: owner, epoch, state, since: '2026-11-12T09:40:00.000Z' }, history });
const axes = [{ axis: 'item', label: 'Mặt hàng', count: 418 }, { axis: 'uom', label: 'Đơn vị tính' }, { axis: 'partner', label: 'Khách' }, { axis: 'supplier', label: 'Nhà cung cấp' }];
const peers = [{ instance: 'kt-tiem-banh-a', label: 'Open Kế Toán' }];
const ve = (initial, canWrite = true) => renderToStaticMarkup(h(DataAuthorityScreen, { axes, peers, canWrite, call: async () => ({}), initial }));
const row = (html, axis) => { const r = new RegExp(`<tr[^>]*data-axis="${axis}"[^>]*>([^]*?)</tr>`).exec(html); assert.ok(r, `có dòng ${axis}`); return r[0]; };

test('rowKind: chủ · đang chuyển · bản chiếu · chủ khác · chưa khai', () => {
  assert.equal(m.rowKind(g('local', SELF, 3)), 'own');
  assert.equal(m.rowKind(g('transferring', SELF, 2)), 'transferring');
  assert.equal(m.rowKind(g('replica', 'kt-tiem-banh-a', 6)), 'replica');
  assert.equal(m.rowKind(g('local', 'kiot-q1', 4)), 'other-owner');
  assert.equal(m.rowKind({ self: SELF, authority: null, history: [] }), 'none');
  assert.equal(m.rowKind(undefined), 'none');
});

test('rowActions: chủ ⇒ Chuyển chủ; đang chuyển ⇒ Huỷ chuyển; thiếu settings:write ⇒ nút khoá nói vì sao; bản chiếu ⇒ không nút ghi', () => {
  assert.deepEqual(m.rowActions('own', true), { freeze: true, cancel: false });
  assert.deepEqual(m.rowActions('transferring', true), { freeze: false, cancel: true });
  assert.match(m.rowActions('own', false).locked, /settings:write/);
  assert.deepEqual(m.rowActions('replica', true), { freeze: false, cancel: false });
});

test('transferTarget + historyLines: đích lấy từ bước đóng băng gần nhất; huỷ ⇒ không còn đích; mới nhất trước', () => {
  const h1 = [{ op: 'freeze', to: 'kt-tiem-banh-a', at: '2026-11-08T14:05:00Z', actor: 'user:1' }, { op: 'cancel', at: '2026-11-08T16:30:00Z', actor: 'user:1', reason: 'chưa đối soát xong', from: { owner: SELF, state: 'transferring', epoch: 2 } }];
  assert.equal(m.transferTarget(h1), null);
  assert.equal(m.transferTarget([...h1, { op: 'freeze', to: 'kt-b' }]), 'kt-b');
  const l = m.historyLines(h1);
  assert.equal(l[0].title, 'Huỷ chuyển');
  assert.match(l[0].detail, /2026-11-08 16:30 · user:1 · "chưa đối soát xong"/);
  assert.equal(l[0].from, 'từ: đang chuyển · epoch 2');
  assert.equal(l[1].title, 'Đóng băng → kt-tiem-banh-a');
});

test('authorityError: lý do CONFLICT ⇒ câu + cách sửa + mã; lý do lạ ⇒ câu của máy chủ', () => {
  const e = m.authorityError({ code: 'CONFLICT', message: 'Không kích hoạt trục item được: OUTBOX_NOT_DRAINED', requestId: 'r-8c21', details: { reason: 'OUTBOX_NOT_DRAINED' } });
  assert.deepEqual(e, { message: 'Còn sự kiện của trục chưa giao xong.', hint: 'Mở Hộp thư kết nối, chờ gửi hết hoặc xử lý gói lỗi, rồi thử lại.', code: 'CONFLICT · OUTBOX_NOT_DRAINED', requestId: 'r-8c21' });
  assert.equal(m.authorityError({ code: 'CONFLICT', message: 'lạ', details: { reason: 'MOI_LA' } }).message, 'lạ');
  assert.equal(m.authorityError({}).code, 'INTERNAL_ERROR');
});

test('confirmMatches: chủ chốt xác nhận bằng MÃ TRỤC (xuyên suốt) — tên trục không thay được mã', () => {
  assert.equal(m.confirmMatches(' item ', 'item'), true);
  assert.equal(m.confirmMatches('Mặt hàng', 'item'), false);
  assert.equal(m.confirmMatches('ITEM', 'item'), false);
});

test('c1: mỗi dòng đúng loại, chủ, epoch, nút; trục đang chuyển hiện đích; lịch sử trục đầu tiên', () => {
  const html = ve({
    item: { data: g('local', SELF, 3, [{ op: 'freeze', to: 'kt-tiem-banh-a', at: '2026-11-08T14:05:00Z', actor: 'Lan' }, { op: 'cancel', at: '2026-11-08T16:30:00Z', actor: 'Lan' }]) },
    uom: { data: g('transferring', SELF, 2, [{ op: 'freeze', to: 'kt-tiem-banh-a', at: '2026-12-01T10:02:00Z', actor: 'Lan' }]) },
    partner: { data: g('replica', 'kt-tiem-banh-a', 6) },
    supplier: { data: g('replica', 'kiot-q1', 4) },
  });
  const it = row(html, 'item');
  assert.match(it, /data-kind="own"/); assert.match(it, /Chủ/); assert.match(it, /Chuyển chủ…/); assert.match(it, /\(bản cài này\)/); assert.match(it, /418 bản ghi/);
  const u = row(html, 'uom');
  assert.match(u, /data-kind="transferring"/); assert.match(u, /cake-tiem-banh-a → kt-tiem-banh-a/); assert.match(u, /Huỷ chuyển…/);
  const p = row(html, 'partner');
  assert.match(p, /Bản chiếu/); assert.ok(!/Chuyển chủ…|Huỷ chuyển…/.test(p), 'bản chiếu không có nút ghi');
  assert.match(html, /Lịch sử · Mặt hàng/); assert.match(html, /Huỷ chuyển<\/b><small>2026-11-08 16:30 · Lan/);
});

test('không có settings:write ⇒ nút khoá nói vì sao + cách mở (R-UX-8)', () => {
  const html = ve({ item: { data: g('local', SELF, 3) }, uom: { data: g('transferring', SELF, 2) }, partner: { data: g('replica', 'k', 1) }, supplier: { data: g('replica', 'k', 1) } }, false);
  const it = row(html, 'item');
  assert.match(it, /bz-locked/); assert.match(it, /disabled/); assert.match(it, /Cần quyền settings:write/);
});

test('bốn trạng thái + một trục lỗi không làm trắng trục khác (c7)', () => {
  assert.match(renderToStaticMarkup(h(DataAuthorityScreen, { axes: [], peers, canWrite: true, call: async () => ({}), initial: {} })), /Chưa có trục danh mục nào/);
  assert.match(ve({}), /Đang tải chủ dữ liệu…/);
  const deny = { error: { code: 'FORBIDDEN', message: 'x' } };
  assert.match(ve({ item: deny, uom: deny, partner: deny, supplier: deny }), /Bạn chưa có quyền xem chủ dữ liệu/);
  const down = { error: { code: 'INTERNAL_ERROR', message: 'hỏng', requestId: 'r-41f0' } };
  const err = ve({ item: down, uom: down, partner: down, supplier: down });
  assert.match(err, /Không đọc được chủ dữ liệu/); assert.match(err, /r-41f0/); assert.match(err, /Thử lại/);
  const mix = ve({ item: { data: g('local', SELF, 3) }, uom: { error: { code: 'CONFLICT', message: 'x', details: { reason: 'NO_AUTHORITY' } } }, partner: { data: g('replica', 'k', 1) }, supplier: { data: g('replica', 'k', 1) } });
  assert.match(row(mix, 'item'), /data-kind="own"/, 'trục khác vẫn hiện');
  assert.match(row(mix, 'uom'), /Trục chưa có chủ ở bản cài này\. Cách sửa: Khai trục trong ứng dụng trước\./);
});

test('CSS của màn: chỉ token, có bản điện thoại, chèn không cần HTML thô', () => {
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(AUTHORITY_CSS) && !/\brgba?\(/.test(AUTHORITY_CSS));
  assert.match(AUTHORITY_CSS, /@media \(max-width:640px\)/);
  assert.ok(!/["']/.test(AUTHORITY_CSS), 'không có dấu nháy đơn / kép ⇒ render máy chủ không thoát ký tự (số bước, nhãn ô điện thoại từng mất vì vậy)');
  assert.match(renderToStaticMarkup(h(AuthorityStyles)), /^<style data-bz="authority">\s*\.bz-auth\{/);
});

// [2026-12-01 05:51 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 1b — Theo chủ mới (c6, L-98) từ core.sync.quarantine; trục lõi biết mà app chưa khai vẫn hiện
const q = (owner, epoch, at = '2026-12-01T10:12:00Z', reason = 'NOT_OWNER') => ({ id: at + owner + epoch, peer: 'kiot-q1', remoteId: '7781', version: 1, reason, pageOwner: owner ? { instance: owner, epoch } : null, at });

test('followSuggestion: chỉ NOT_OWNER mang chủ khác với epoch lớn hơn; nhiều chủ ⇒ epoch cao nhất; trang không có chủ ⇒ không đoán', () => {
  const rep = g('replica', 'kiot-q1', 4);
  assert.deepEqual(m.followSuggestion(rep, [q('kt-tiem-banh-a', 5, '2026-12-01T10:31:00Z'), q('kt-tiem-banh-a', 5, '2026-12-01T10:12:00Z')]), { to: 'kt-tiem-banh-a', ownerEpoch: 5, count: 2, since: '2026-12-01T10:12:00Z' });
  assert.equal(m.followSuggestion(rep, [q('kt-tiem-banh-a', 4)]), null, 'epoch không vượt ⇒ lõi sẽ trả EPOCH_NOT_AHEAD, không đề xuất');
  assert.equal(m.followSuggestion(rep, [q('kiot-q1', 9)]), null, 'cùng chủ đang tin');
  assert.equal(m.followSuggestion(rep, [q(null, 0)]), null, 'trang không mang meta.owner');
  assert.equal(m.followSuggestion(rep, [q('kt-tiem-banh-a', 5, undefined, 'STALE_EPOCH')]), null);
  assert.equal(m.followSuggestion(g('local', SELF, 3), [q('kt-tiem-banh-a', 5)]), null, 'chỉ bản chiếu theo chủ mới');
  assert.equal(m.followSuggestion(rep, [q('a', 5), q('b', 7)]).to, 'b');
});

test('mergeAxes: trục app khai giữ tên; trục lõi biết mà app chưa khai ⇒ thêm dòng, tên = mã', () => {
  assert.deepEqual(m.mergeAxes([{ axis: 'item', label: 'Mặt hàng' }], [{ axis: 'item' }, { axis: 'warehouse' }]), [{ axis: 'item', label: 'Mặt hàng' }, { axis: 'warehouse', label: 'warehouse' }]);
  assert.deepEqual(m.mergeAxes([{ axis: 'item', label: 'Mặt hàng' }], undefined), [{ axis: 'item', label: 'Mặt hàng' }]);
});

test('c1 + c6: bản chiếu bị cách ly ⇒ băng cảnh báo + nhãn "đã đổi chủ?" + nút Theo chủ mới; thiếu quyền ⇒ nút khoá; trục chỉ lõi biết vẫn hiện', () => {
  const init = { item: { data: g('local', SELF, 3) }, uom: { data: g('local', SELF, 2) }, partner: { data: g('replica', 'kt-tiem-banh-a', 6) }, supplier: { data: g('replica', 'kiot-q1', 4) }, warehouse: { data: g('replica', 'kiot-q1', 1) } };
  const iq = { supplier: [q('kt-tiem-banh-a', 5), q('kt-tiem-banh-a', 5, '2026-12-01T10:31:00Z')] };
  const vh = (canWrite) => renderToStaticMarkup(h(DataAuthorityScreen, { axes, peers, canWrite, call: async () => ({}), initial: init, initialQuarantine: iq, initialListed: [{ axis: 'warehouse' }] }));
  const html = vh(true);
  assert.match(html, /data-banner="supplier"[^>]*>[^]*?Nhà cung cấp đã đổi chủ\?[^]*?kt-tiem-banh-a[^]*?epoch 5[^]*?2 thay đổi đang bị cách ly/);
  assert.ok(!/data-banner="partner"/.test(html), 'bản chiếu không bị cách ly ⇒ không băng');
  const sup = row(html, 'supplier');
  assert.match(sup, /đã đổi chủ\?/); assert.match(sup, /Theo chủ mới…/);
  assert.match(row(html, 'warehouse'), /<b>warehouse<\/b>/);
  const ro = row(vh(false), 'supplier');
  assert.match(ro, /bz-locked/); assert.match(ro, /settings:write/);
});

// [2026-12-01 07:50 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2 — bắt tay chuyển chủ (#174): câu cho người theo trạng thái hai phía, sheet bên giao / bên nhận
const { GiverHandover, ReceiverHandover } = await import('../dist/authority-handover.js');
const gOffer = (status, extra = {}) => ({ role: 'giver', id: 'o1', seq: 1, to: 'kt-tiem-banh-a', fromEpoch: 3, status, attemptsLeft: 5, expiresAt: '2026-12-01T10:12:00Z', peerEpoch: null, declineReason: null, at: '2026-12-01T10:02:00Z', ...extra });
const rOffer = (status, extra = {}) => ({ role: 'receiver', id: 'o1', seq: 1, from: 'cake-tiem-banh-a', fromEpoch: 3, status, attemptsLeft: 5, note: null, at: '2026-12-01T10:02:00Z', ...extra });

test('giverView: mở ⇒ bước 2 có mã; sai mã ⇒ còn N lần; đồng ý chờ báo ⇒ vẫn bước 2; nhận xong ⇒ bước 3; từ chối nói lý do; khoá ⇒ cấp mã mới', () => {
  assert.deepEqual([m.giverView(gOffer('open')).step, m.giverView(gOffer('open')).showCode, m.giverView(gOffer('open')).canReissue], [2, true, true]);
  assert.match(m.giverView(gOffer('open', { attemptsLeft: 3 })).detail, /còn 3 lần/);
  assert.equal(m.giverView(gOffer('confirmed')).step, 2);
  assert.deepEqual([m.giverView(gOffer('confirmed', { peerEpoch: 4 })).step, m.giverView(gOffer('confirmed', { peerEpoch: 4 })).title], [3, 'kt-tiem-banh-a đã nhận chủ · epoch 4']);
  const d = m.giverView(gOffer('declined', { declineReason: 'chưa sẵn sàng' }));
  assert.equal(d.tone, 'bad'); assert.match(d.detail, /"chưa sẵn sàng"[^]*Huỷ chuyển/);
  assert.deepEqual([m.giverView(gOffer('locked')).canReissue, m.giverView(gOffer('locked')).showCode], [true, false]);
  assert.equal(m.giverView(gOffer('withdrawn')).canCancel, false);
});

test('receiverView: được mời ⇒ gõ mã / từ chối; sai ⇒ còn N lần; đã gửi ⇒ chờ xác nhận; mã chết ⇒ nhờ cấp mã mới; receiverNeedsAction', () => {
  assert.deepEqual([m.receiverView(rOffer('offered')).canAccept, m.receiverView(rOffer('offered')).canDecline, m.receiverView(rOffer('offered')).codeError], [true, true, null]);
  assert.equal(m.receiverView(rOffer('offered', { attemptsLeft: 2 })).codeError, 'Sai mã — còn 2 lần.');
  assert.match(m.receiverView(rOffer('consent_sent')).title, /chờ bên giao xác nhận/);
  assert.match(m.receiverView(rOffer('code_dead')).detail, /cấp mã mới/);
  assert.equal(m.receiverNeedsAction(rOffer('offered')), true);
  assert.equal(m.receiverNeedsAction(rOffer('code_dead')), true);
  assert.equal(m.receiverNeedsAction(rOffer('consent_sent')), false);
  assert.equal(m.receiverNeedsAction(gOffer('open')), false);
  assert.equal(m.authorityError({ code: 'CONFLICT', details: { reason: 'PEER_EPOCH_UNKNOWN' } }).message, 'Bên nhận đã đồng ý nhưng chưa báo nhận xong.');
  assert.equal(m.authorityError({ code: 'CONFLICT', details: { reason: 'PAIRING_CODE_LOCKED' } }).hint, 'Nhờ bên giao bấm Cấp mã mới.');
});

test('c3 bên giao: bốn bước (bước 2 đang làm), mã ghép to + hạn + cấp mã mới, huỷ chuyển; khoá ⇒ không hiện mã', () => {
  const noop = () => {};
  const html = renderToStaticMarkup(h(GiverHandover, { def: { axis: 'item', label: 'Mặt hàng' }, offer: gOffer('open'), call: async () => ({}), onChanged: noop, onCancel: noop, onClose: noop, initialCode: '4729', now: Date.parse('2026-12-01T10:02:19Z') }));
  assert.match(html, /Chuyển chủ Mặt hàng → kt-tiem-banh-a/);
  assert.match(html, /<li class="bz-done">1\. Đóng băng ở đây<\/li><li class="bz-cur">2\. Bên kia đồng ý · mã 4 số<\/li>/);
  assert.match(html, /aria-label="Mã ghép — đọc cho người quản trị bên kia: 4 7 2 9"/);
  assert.match(html, /Hết hạn sau <b>9:41<\/b>/); assert.match(html, /Cấp mã mới/); assert.match(html, /Huỷ chuyển…/);
  const locked = renderToStaticMarkup(h(GiverHandover, { def: { axis: 'item', label: 'Mặt hàng' }, offer: gOffer('locked'), call: async () => ({}), onChanged: noop, onCancel: noop, onClose: noop }));
  assert.ok(!/bz-pin-box/.test(locked)); assert.match(locked, /Mã ghép đã khoá/); assert.match(locked, /Cấp mã mới/);
});

test('c3 bên nhận: thông tin lời mời + 4 ô mã; Nhận chủ tắt tới khi đủ 4 số; sai mã nói còn mấy lần; đã gửi ⇒ không còn ô mã', () => {
  const noop = () => {};
  const html = renderToStaticMarkup(h(ReceiverHandover, { def: { axis: 'item', label: 'Mặt hàng' }, offer: rOffer('offered', { attemptsLeft: 4 }), call: async () => ({}), onChanged: noop, onClose: noop }));
  assert.match(html, /cake-tiem-banh-a đang chuyển chủ trục cho bạn/);
  assert.equal((html.match(/inputMode="numeric"/g) ?? []).length, 4);
  assert.match(html, /Sai mã — còn 4 lần\./);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Nhận chủ<\/button>/);
  assert.match(html, /Từ chối…/);
  const sent = renderToStaticMarkup(h(ReceiverHandover, { def: { axis: 'item', label: 'Mặt hàng' }, offer: rOffer('consent_sent'), call: async () => ({}), onChanged: noop, onClose: noop }));
  assert.ok(!/inputMode/.test(sent)); assert.match(sent, /chờ bên giao xác nhận mã/);
});

test('danh sách: lời mời cần làm ⇒ băng + nhãn "được mời nhận chủ" + Xem lời mời; bên giao đang chuyển ⇒ Tiếp tục', () => {
  const init = { item: { data: { ...g('local', SELF, 3), offer: null } }, uom: { data: { ...g('transferring', SELF, 2), offer: gOffer('open') } }, partner: { data: { ...g('replica', 'cake-khac', 1), offer: rOffer('offered') } }, supplier: { data: g('replica', 'k', 1) } };
  const html = renderToStaticMarkup(h(DataAuthorityScreen, { axes, peers, canWrite: true, call: async () => ({}), initial: init }));
  assert.match(html, /data-invite="partner"[^>]*>[^]*?cake-tiem-banh-a đang chuyển chủ Khách cho bạn/);
  assert.match(row(html, 'partner'), /được mời nhận chủ/); assert.match(row(html, 'partner'), /Xem lời mời…/);
  assert.match(row(html, 'uom'), /Tiếp tục…/); assert.match(row(html, 'uom'), /Huỷ chuyển…/);
});

test('canh trôi: mọi bước lịch sử lõi ghi (op trong core/handover.ts, core/master-data.ts) đều có câu đọc được ở màn', async () => {
  const { readFileSync } = await import('node:fs');
  const src = ['handover.ts', 'master-data.ts'].map((f) => readFileSync(new URL(`../../platform/src/core/${f}`, import.meta.url), 'utf8')).join('\n');
  const ops = [...new Set([...src.matchAll(/op: (?:d\.ok \? )?'([a-z_]+)'(?: : '([a-z_]+)')?/g)].flatMap((x) => [x[1], x[2]]).filter(Boolean))];
  assert.ok(ops.length >= 10, `đọc được các op (${ops.length})`);
  const thieu = ops.filter((op) => m.historyLines([{ op }])[0].title === op);
  assert.deepEqual(thieu, [], 'op chưa có câu — thêm vào OP trong authority-model.ts');
});

// [2026-12-01 08:14 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3 — bước 3 duyệt ánh xạ: kiểm tệp bên kia, bốn nhóm từ proposeMapping THẬT, cặp đã duyệt
const { proposeMapping } = await import('../../contracts/dist/index.js');
const { MappingStep } = await import('../dist/authority-mapping.js');
const rec = (id, code, name) => ({ id, code, kind: null, name });
const LOCAL = { axis: 'item', instance: 'cake-tiem-banh-a', at: '2026-12-01T10:20:00Z', items: [rec('12', 'BM-001', 'Bánh mì bơ tỏi'), rec('13', 'BM-002', 'Bánh mì hoa cúc'), rec('188', 'BM-TIRA', 'Tiramisu'), rec('191', 'BM-TIRA', 'Tiramisu (ngưng)'), rec('400', 'CU-01', 'Chỉ ở đây')] };
const REMOTE = { axis: 'item', instance: 'kt-tiem-banh-a', at: '2026-12-01T10:30:00Z', items: [rec('5104', 'BM-001', 'Bánh mì bơ tỏi'), rec('5105', 'BM-002', 'Bánh mì hoa cúc 300 g'), rec('5521', 'BM-TIRA', 'Tiramisu'), rec('6000', 'MOI-01', 'Chỉ bên kia')] };

test('checkRecordsFile: đúng khuôn ⇒ nhận; sai trục / sai bản cài / cũ hơn lời mời / không phải danh sách ⇒ câu + cách sửa', () => {
  const w = { axis: 'item', instance: 'kt-tiem-banh-a', notBefore: '2026-12-01T10:02:00Z' };
  assert.equal(m.checkRecordsFile(REMOTE, w).ok, true);
  assert.match(m.checkRecordsFile({ ...REMOTE, axis: 'uom' }, w).message, /trục uom/);
  assert.match(m.checkRecordsFile({ ...REMOTE, instance: 'kiot-q1' }, w).message, /kiot-q1/);
  assert.match(m.checkRecordsFile({ ...REMOTE, at: '2026-12-01T09:00:00Z' }, w).message, /cũ hơn lời mời/);
  assert.equal(m.checkRecordsFile({ x: 1 }, w).ok, false);
  assert.equal(m.checkRecordsFile({ ...REMOTE, items: [{ id: 1 }] }, w).ok, false);
});

test('mappingResult (proposeMapping thật): khớp mã ⇒ cặp sẵn; trùng mã chờ chọn ⇒ chưa sẵn sàng; chọn cặp / không ghép; bỏ chọn cặp khớp ⇒ giữ riêng', () => {
  const p = proposeMapping(LOCAL.items, REMOTE.items);
  assert.equal(p.exact.length, 2); assert.equal(p.ambiguous.length, 1); assert.deepEqual(p.localOnly, ['400']); assert.deepEqual(p.remoteOnly, ['6000']);
  const k = m.ambiguousKey(p.ambiguous[0]);
  assert.deepEqual(m.mappingResult(p, {}), { pairs: [{ localId: '12', remoteId: '5104' }, { localId: '13', remoteId: '5105' }], pending: 1, keptApart: 1, ready: false });
  const chon = m.mappingResult(p, { [k]: { localId: '188', remoteId: '5521' } });
  assert.deepEqual([chon.pairs.length, chon.pending, chon.keptApart, chon.ready], [3, 0, 2, true]);
  const khong = m.mappingResult(p, { [k]: null }, new Set(['13']));
  assert.deepEqual([khong.pairs.map((x) => x.localId), khong.keptApart, khong.ready], [['12'], 4, true]);
});

test('c4 vẽ: bốn thẻ có số, thẻ Trùng mã mở trước với các cặp để chọn + "không ghép"; nút kích hoạt khoá nói vì sao; thiếu proposeMapping / trục không có records ⇒ khoá', () => {
  const offer = { role: 'giver', id: 'o1', seq: 1, to: 'kt-tiem-banh-a', fromEpoch: 3, status: 'confirmed', attemptsLeft: 5, expiresAt: '2026-12-01T10:12:00Z', peerEpoch: 4, declineReason: null, at: '2026-12-01T10:02:00Z' };
  const def = { axis: 'item', label: 'Mặt hàng', entityType: 'catalog.item', eventPrefix: 'catalog.item.' };
  const html = renderToStaticMarkup(h(MappingStep, { def, offer, call: async () => ({}), propose: proposeMapping, onDone: () => {}, local: LOCAL, remote: REMOTE }));
  for (const [t, n] of [['Trùng mã — cần chọn', 1], ['Khớp mã', 2], ['Chỉ ở đây', 1], ['Chỉ ở bên kia', 1]]) assert.match(html, new RegExp(`${t}<span class="bz-n">${n}</span>`));
  assert.match(html, /data-amb="BM-TIRA"/); assert.match(html, /Tiramisu #188 ↔ Tiramisu #5521/); assert.match(html, /Tiramisu \(ngưng\) #191 ↔ Tiramisu #5521/); assert.match(html, /không ghép/);
  assert.match(html, /<b>2 cặp<\/b> sẽ ghép/); assert.match(html, /1 mã trùng chưa chọn/);
  assert.match(html, /bz-locked[^]*Sang bước 4 — kích hoạt…[^]*Còn 1 mã trùng chưa chọn\./);
  assert.match(renderToStaticMarkup(h(MappingStep, { def, offer, call: async () => ({}), propose: undefined, onDone: () => {} })), /chưa truyền hàm proposeMapping/);
  // [2026-12-01 09:47 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3b — lõi tự lấy entityType (#189); chỉ khoá khi trục không khai cách đọc bản ghi
  assert.match(renderToStaticMarkup(h(MappingStep, { def: { axis: 'item', label: 'Mặt hàng', hasRecords: false }, offer, call: async () => ({}), propose: proposeMapping, onDone: () => {} })), /chưa khai cách đọc bản ghi/);
});

test('bên giao ở bước 3 ⇒ sheet có duyệt ánh xạ; bên nhận đã gửi đồng ý ⇒ có nút tải danh sách cho bên giao', () => {
  const noop = () => {};
  const g3 = renderToStaticMarkup(h(GiverHandover, { def: { axis: 'item', label: 'Mặt hàng', entityType: 'catalog.item' }, offer: gOffer('confirmed', { peerEpoch: 4 }), call: async () => ({}), onChanged: noop, onCancel: noop, onClose: noop, propose: proposeMapping }));
  assert.match(g3, /<li class="bz-cur">3\. Duyệt ánh xạ<\/li>/); assert.match(g3, /Tệp bản ghi của <code>kt-tiem-banh-a<\/code>/);
  assert.match(renderToStaticMarkup(h(ReceiverHandover, { def: { axis: 'item', label: 'Mặt hàng' }, offer: rOffer('consent_sent'), call: async () => ({}), onChanged: noop, onClose: noop })), /Tải danh sách cho bên giao/);
});

// [2026-12-02 11:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 — lời mời đã tới bên kia chưa (delivery của core.authority.get / list, lane T #214)
const dl = (state, extra = {}) => ({ kind: 'offered', eventId: 'ev-9', at: '2026-12-01T10:02:00Z', state, attempts: 0, lastError: null, nextAt: null, deliveredAt: null, ...extra });
test('deliveryView: đã tới · đang gửi · thử lại (số lần, lỗi) · hỏng ⇒ Hộp thư · không đường ⇒ Kết nối; bên nhận gọi đúng tên thông điệp', () => {
  assert.equal(m.deliveryView(null, 'giver', 'kt'), null);
  assert.deepEqual([m.deliveryView(dl('delivered', { deliveredAt: '2026-12-01T10:02:05Z' }), 'giver', 'kt').tone, m.deliveryView(dl('delivered'), 'giver', 'kt').title], ['ok', 'Lời mời đã tới kt']);
  assert.equal(m.deliveryView(dl('sending'), 'giver', 'kt').tone, 'mute');
  const r = m.deliveryView(dl('retrying', { attempts: 3, lastError: 'ECONNREFUSED', nextAt: '2026-12-01T10:05:00Z' }), 'giver', 'kt');
  assert.equal(r.tone, 'warn'); assert.match(r.detail, /đã thử 3 lần · lỗi: ECONNREFUSED · thử lại lúc/);
  assert.deepEqual([m.deliveryView(dl('failed'), 'giver', 'kt').go, m.deliveryView(dl('no_route'), 'giver', 'kt').go], ['mailbox', 'connect']);
  assert.match(m.deliveryView(dl('no_route'), 'giver', 'kt').detail, /chưa có kết nối gửi tới kt/);
  assert.equal(m.deliveryView(dl('delivered', { kind: 'consent' }), 'receiver', 'cake').title, 'Lời đồng ý đã tới cake');
  assert.equal(m.deliveryView(dl('failed', { kind: 'declined' }), 'receiver', 'cake').title, 'Lời từ chối không gửi được tới cake');
});

test('c3 vẽ: sheet bên giao có dòng giao + nút tới Kết nối / Hộp thư khi app truyền; bên nhận chưa trả lời ⇒ không dòng; danh sách gắn nhãn khi kẹt', () => {
  const { GiverHandover: G, ReceiverHandover: R } = { GiverHandover, ReceiverHandover };
  const go = (delivery, extra = {}) => renderToStaticMarkup(h(G, { def: { axis: 'item', label: 'Mặt hàng' }, offer: gOffer('open'), call: async () => ({}), onChanged: () => {}, onCancel: () => {}, onClose: () => {}, initialCode: '4729', delivery, ...extra }));
  assert.match(go(dl('no_route'), { onOpenConnections: () => {} }), /data-delivery="no_route"[^]*?Lời mời sẽ không tới kt-tiem-banh-a[^]*?>Mở Kết nối<\/button>/);
  assert.ok(!/Mở Kết nối/.test(go(dl('no_route'))), 'app không truyền đường ⇒ chỉ có câu');
  assert.match(go(dl('failed'), { onOpenMailbox: () => {} }), />Mở trong Hộp thư<\/button>/);
  assert.match(go(dl('delivered')), /data-delivery="delivered"/);
  assert.ok(!/data-delivery/.test(go(null)));
  const rv = (status) => renderToStaticMarkup(h(R, { def: { axis: 'item', label: 'Mặt hàng' }, offer: rOffer(status), call: async () => ({}), onChanged: () => {}, onClose: () => {}, delivery: dl('retrying', { kind: 'consent', attempts: 2 }) }));
  assert.ok(!/data-delivery/.test(rv('offered')), 'chưa trả lời ⇒ chưa có gì để giao');
  assert.match(rv('consent_sent'), /Lời đồng ý chưa tới cake-tiem-banh-a — đang thử lại/);
  const init = { item: { data: { ...g('transferring', SELF, 3), offer: gOffer('open'), delivery: dl('no_route') } }, uom: { data: { ...g('transferring', SELF, 2), offer: gOffer('open'), delivery: dl('delivered') } } };
  const html = renderToStaticMarkup(h(DataAuthorityScreen, { axes, peers, canWrite: true, call: async () => ({}), initial: init }));
  assert.match(row(html, 'item'), /lời mời chưa tới bên kia/); assert.ok(!/chưa tới bên kia/.test(row(html, 'uom')));
});

// [2026-12-02 10:48 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c8 — sheet Theo chủ mới trên điện thoại: mở sẵn được, trước → sau đủ, sheet đáy + nút 44 px ở màn hẹp
test('c8: initialFollow mở sheet Theo chủ mới (trước → sau, cảnh báo, lý do, Theo …); trục không có đề xuất ⇒ không mở; CSS điện thoại = sheet đáy, nút --control', () => {
  const init = { item: { data: g('local', SELF, 3) }, supplier: { data: g('replica', 'kiot-q1', 4) } };
  const iq = { supplier: [q('kt-tiem-banh-a', 5)] };
  const ve2 = (initialFollow) => renderToStaticMarkup(h(DataAuthorityScreen, { axes, peers, canWrite: true, call: async () => ({}), initial: init, initialQuarantine: iq, initialFollow }));
  const html = ve2('supplier');
  assert.match(html, /role="dialog"[^>]*aria-label="Theo chủ mới: Nhà cung cấp"/);
  assert.match(html, /bz-auth-ba[^]*?kiot-q1[^]*?epoch 4[^]*?→[^]*?kt-tiem-banh-a[^]*?epoch 5/);
  assert.match(html, /gói của <code>kiot-q1<\/code> cho Nhà cung cấp sẽ bị cách ly/);
  assert.match(html, /<textarea maxLength="500"/); assert.match(html, />Theo kt-tiem-banh-a…<\/button>/);
  assert.ok(!/role="dialog"/.test(ve2('item')), 'trục chủ, không cách ly ⇒ không mở');
  assert.ok(!/role="dialog"/.test(ve2('khong-co')));
  const phone = /@media \(max-width:640px\)\{([^]*?)\n\}/.exec(AUTHORITY_CSS)[1];
  assert.match(phone, /\.bz-auth \.bz-overlay\{align-items:flex-end\}/);
  assert.match(phone, /\.bz-overlay>\.bz-panel\{width:100%;[^}]*border-radius:var\(--radius-lg\) var\(--radius-lg\) 0 0/);
  assert.match(phone, /footer\{flex-direction:column-reverse;[^}]*\}\.bz-auth \.bz-panel footer \.bz-btn\{height:var\(--control\)\}/);
});
test('c8: đoạn cảnh báo trong sheet là chữ liền (p.bz-auth-warn không flex)', () => { assert.match(AUTHORITY_CSS, /p\.bz-auth-warn\{display:block\}/); });
