// [2026-12-05 10:55 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-4a — kiểm MỘT bước vòng đời vật phẩm (PHASE-005 · 32 §5 bước 1–5) và số thập phân chính xác. Thuần, không CSDL.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
const c = await import('@bizcity/contracts');
const t = await import('@bizcity/platform/core/item-types');
const s = await import('@bizcity/platform/core/item-step');
beforeEach(() => t.clearItemTypes());

const ITEM = '01JD8K2Q4F3M9R7X5T1V0W6Y8Z';
const fromProfile = (p, over = {}) => ({ key: `std.${p.id}`, extends: p.id, capabilities: [...p.required], transitions: p.transitions.filter((x) => !x.optional).map((x) => x.id), keys: [...p.keys], ...over });
const prof = (id) => t.listItemProfiles().find((p) => p.id === id);
const step = (typeKey, tr, over = {}, keys = {}) => ({
  typeKey, typeVersion: 1, transition: tr.id, fromState: tr.from, doc: 'ketoan.step:2', ...(tr.link ? { prev: 'ketoan.step:1' } : {}),
  keys: { item_id: ITEM, qty: '2', uom: 'cái', purpose: 'dung-noi-bo', ...keys }, ...over,
});
const reasons = (r) => r.issues.map((i) => i.reason);

test('mọi chuyển BẮT BUỘC của sáu hồ sơ vàng (40 chuyển) đều qua khi khai đúng', () => {
  let n = 0;
  for (const p of t.listItemProfiles()) {
    t.defineItemType(fromProfile(p));
    for (const tr of p.transitions.filter((x) => !x.optional)) {
      const r = s.validateItemStep(step(`std.${p.id}`, tr));
      assert.ok(r.ok, `${p.id}.${tr.id}: ${JSON.stringify(r.issues)}`);
      assert.equal(r.to, tr.to); assert.equal(r.link, tr.link); n += 1;
    }
  }
  assert.equal(n, 40);
});

test('loại / phiên bản: không có ⇒ NOT_FOUND; dùng ĐÚNG phiên bản đã ghim, không bản mới nhất (R-STD-UIF-8)', () => {
  assert.deepEqual(reasons(s.validateItemStep(step('khong.co', { id: 'mua', from: 'new' }))), ['TYPE_UNKNOWN']);
  const g = prof('goods');
  t.defineItemType(fromProfile(g));
  const mua = g.transitions.find((x) => x.id === 'mua');
  assert.deepEqual(reasons(s.validateItemStep(step('std.goods', mua, { typeVersion: 9 }))), ['TYPE_VERSION_UNKNOWN']);
  // v2 bật thêm reserve/release + chuyển tuỳ chọn; bước theo v1 không dùng được chuyển của v2
  const reserve = { id: 'giu_hang', from: 'in_stock', to: 'in_stock', capability: 'reserve', link: 'source' };
  t.defineItemType({ ...fromProfile(g), version: 2, capabilities: [...g.required, 'reserve', 'release'], extra_transitions: [reserve] });
  const bước = (v) => step('std.goods', reserve, { typeVersion: v });
  assert.deepEqual(reasons(s.validateItemStep(bước(1))), ['BAD_TRANSITION'], 'v1 không có chuyển này');
  assert.ok(s.validateItemStep(bước(2)).ok, 'v2 có');
});

test('chuyển: không có / sai trạng thái đầu / chưa hiện thực / năng lực tắt', () => {
  const g = prof('goods'); t.defineItemType(fromProfile(g));
  const ban = g.transitions.find((x) => x.id === 'ban');
  assert.deepEqual(reasons(s.validateItemStep(step('std.goods', { id: 'bay_boi', from: 'in_stock' }))), ['BAD_TRANSITION']);
  assert.deepEqual(reasons(s.validateItemStep(step('std.goods', ban, { fromState: 'received' }))), ['BAD_TRANSITION'], 'không đi tắt received → sold');
  const huy = g.transitions.find((x) => x.id === 'xuat_huy');
  const off = s.validateItemStep(step('std.goods', huy));
  assert.deepEqual(reasons(off), ['CAPABILITY_OFF']); assert.equal(off.issues[0].code, 'FORBIDDEN');
  t.clearItemTypes();
  t.defineItemType(fromProfile(g, { capabilities: [...g.required, 'dispose'] }));
  const un = s.validateItemStep(step('std.goods', huy));
  assert.deepEqual(reasons(un), ['BAD_TRANSITION'], 'có năng lực nhưng chưa hiện thực chuyển'); assert.equal(un.issues[0].code, 'CONFLICT');
});

test('định danh: thiếu / thừa / lạc bản chất; theo dõi lô-serial; KHÔNG có tiền / tài khoản', () => {
  const g = prof('goods'); const svc = prof('service'); const tool = prof('tool');
  t.defineItemType(fromProfile(g)); t.defineItemType(fromProfile(svc)); t.defineItemType(fromProfile(tool));
  const ban = g.transitions.find((x) => x.id === 'ban');
  const miss = JSON.parse(JSON.stringify(step('std.goods', ban))); delete miss.keys.purpose;
  assert.deepEqual(reasons(s.validateItemStep(miss)), ['KEYS_MISSING']);
  assert.deepEqual(reasons(s.validateItemStep(step('std.goods', ban, { tracking: ['serial'] }))), ['KEYS_MISSING'], 'theo dõi serial thì phải có serial');
  assert.ok(s.validateItemStep(step('std.goods', ban, { tracking: ['serial'] }, { serial: 'SN-001' })).ok);
  for (const extra of [{ price: '100' }, { total: '5' }, { account_code: '1561' }]) assert.deepEqual(reasons(s.validateItemStep(step('std.goods', ban, {}, extra))), ['KEYS_UNEXPECTED'], `không có ${Object.keys(extra)[0]} (UIF-R07)`);
  assert.deepEqual(reasons(s.validateItemStep(step('std.goods', ban, {}, { holder: 'NV01' }))), ['KEYS_UNEXPECTED'], 'hàng hoá không có người giữ');
  assert.deepEqual(reasons(s.validateItemStep(step('std.goods', ban, {}, { acceptance_ref: 'NT-1' }))), ['KEYS_UNEXPECTED'], 'vật lý không có acceptance_ref');
  const nghiemThu = svc.transitions.find((x) => x.id === 'nghiem_thu');
  assert.deepEqual(reasons(s.validateItemStep(step('std.service', nghiemThu, {}, { location: 'KHO1' }))), ['KEYS_UNEXPECTED'], 'dịch vụ không có vị trí kho');
  assert.ok(s.validateItemStep(step('std.service', nghiemThu, {}, { acceptance_ref: 'NT-1' })).ok);
  assert.deepEqual(reasons(s.validateItemStep(step('std.service', nghiemThu, { tracking: ['lot'] }))), ['KEYS_UNEXPECTED'], 'dịch vụ không theo dõi lô');
  const capPhat = tool.transitions.find((x) => x.id === 'cap_phat');
  assert.ok(s.validateItemStep(step('std.tool', capPhat, {}, { holder: 'NV01', serial: 'S1' })).ok);
  assert.deepEqual(reasons(s.validateItemStep({ ...step('std.goods', ban), sql: 'DROP TABLE x' })), ['KEYS_UNEXPECTED'], 'khoá lạ ở cấp bước');
});

test('kiểu: số lượng > 0, ≤ 4 chữ số lẻ; ULID; doc_ref', () => {
  const g = prof('goods'); t.defineItemType(fromProfile(g));
  const ban = g.transitions.find((x) => x.id === 'ban');
  for (const qty of ['0', '0.0000', '-1', '1.23456', 'abc', '']) {
    const r = s.validateItemStep(step('std.goods', ban, {}, { qty }));
    assert.deepEqual(reasons(r), ['STEP_INVALID'], `qty "${qty}"`); assert.equal(r.issues[0].field, 'keys.qty');
  }
  assert.ok(s.validateItemStep(step('std.goods', ban, {}, { qty: '0.0001' })).ok, 'nhỏ nhất hợp lệ');
  assert.deepEqual(reasons(s.validateItemStep(step('std.goods', ban, {}, { item_id: 'sku-001' }))), ['STEP_INVALID']);
  assert.deepEqual(reasons(s.validateItemStep(step('std.goods', ban, { doc: 'khong-hop-le' }))), ['STEP_INVALID']);
  assert.deepEqual(reasons(s.validateItemStep(null)), ['STEP_INVALID']);
});

test('liên kết: chuyển có link cần prev; bước đầu không có; không tự nối', () => {
  const g = prof('goods'); t.defineItemType(fromProfile(g));
  const mua = g.transitions.find((x) => x.id === 'mua'); const nhap = g.transitions.find((x) => x.id === 'nhap_kho');
  assert.equal(mua.link, undefined); assert.equal(nhap.link, 'source');
  const noPrev = step('std.goods', nhap); delete noPrev.prev;
  assert.deepEqual(reasons(s.validateItemStep(noPrev)), ['LINK_REQUIRED']);
  assert.deepEqual(reasons(s.validateItemStep(step('std.goods', mua, { prev: 'ketoan.step:1' }))), ['LINK_UNEXPECTED']);
  assert.deepEqual(reasons(s.validateItemStep(step('std.goods', nhap, { prev: 'ketoan.step:2' }))), ['LINK_SELF']);
  const khachTra = g.transitions.find((x) => x.id === 'khach_tra');
  assert.equal(s.validateItemStep(step('std.goods', khachTra)).link, 'reverses', 'đảo bằng bước mới, vai reverses (UIF-R06)');
});

test('requireState (Q-UIF-9): lõi chỉ chuyển tiếp cờ — độ chặt do lớp nghiệp vụ quyết', () => {
  const g = prof('goods'); t.defineItemType(fromProfile(g));
  const ban = g.transitions.find((x) => x.id === 'ban');
  assert.equal(s.validateItemStep(step('std.goods', ban)).requireState, false);
  assert.equal(s.validateItemStep(step('std.goods', ban, { requireState: true })).requireState, true);
  assert.ok(s.validateItemStep(step('std.goods', ban, { requireState: true })).ok, '4a không tự chặn vì thiếu cổng (việc của 4b)');
});

test('assertItemStep ném theo Errors.* của lõi, kèm details.reason', () => {
  const g = prof('goods'); t.defineItemType(fromProfile(g));
  const ban = g.transitions.find((x) => x.id === 'ban');
  const code = (fn) => { try { fn(); return null; } catch (e) { return e; } };
  assert.equal(code(() => s.assertItemStep(step('khong.co', ban)))?.code, 'NOT_FOUND');
  assert.equal(code(() => s.assertItemStep(step('std.goods', g.transitions.find((x) => x.id === 'xuat_huy'))))?.code, 'FORBIDDEN');
  const conf = code(() => s.assertItemStep(step('std.goods', ban, { fromState: 'received' })));
  assert.equal(conf?.code, 'CONFLICT'); assert.equal(conf?.details?.reason, 'BAD_TRANSITION');
  const val = code(() => s.assertItemStep(step('std.goods', ban, {}, { qty: '0' })));
  assert.equal(val?.code, 'VALIDATION_ERROR'); assert.equal(val?.details?.reason, 'STEP_INVALID');
  assert.equal(s.assertItemStep(step('std.goods', ban)).ok, true);
});

test('số thập phân chính xác + bảo toàn số lượng (UIF-AT06)', () => {
  assert.equal(c.qtyCmp('0.1', '0.10'), 0); assert.equal(c.qtyCmp('2', '10'), -1); assert.equal(c.qtyCmp('-0.0001', '0'), -1); assert.equal(c.qtyCmp('99999999999999.9999', '99999999999999.9998'), 1);
  assert.equal(c.qtyAdd('0.1', '0.2'), '0.3', 'không sai số nhị phân (0.1 + 0.2 ≠ 0.30000000000000004)');
  assert.deepEqual(c.assertQtyConserved('3', ['1', '1', '1']), { ok: true, sum: '3', diff: '0' });
  assert.deepEqual(c.assertQtyConserved('1', ['0.3333', '0.3333', '0.3333']), { ok: false, sum: '0.9999', diff: '0.0001' });
  assert.equal(c.assertQtyConserved('5', ['2', '2', '2']).ok, false, 'thừa');
  assert.equal(c.assertQtyConserved('5', ['2', '2', '2']).diff, '-1');
  assert.throws(() => c.qtyCmp('1.23456', '1'), /sai khuôn/); assert.throws(() => c.qtyCmp('1x5', '1'), /sai khuôn/, 'dấu chấm phải là dấu chấm thật');
});

test('lô sự kiện và dedupeKey (Q-UIF-11)', () => {
  const lines = Array.from({ length: 450 }, (_, i) => i);
  assert.deepEqual(c.splitItemStepBatches(lines).map((b) => b.length), [200, 200, 50]);
  assert.deepEqual(c.splitItemStepBatches([]), []);
  assert.equal(c.ITEM_STEP_EVENT_MAX_ITEMS, 200);
  assert.equal(c.itemStepDedupeKey('ketoan.step:2', 'ban'), 'item-step:ketoan.step:2:ban:0');
  assert.equal(c.itemStepDedupeKey('ketoan.step:2', 'ban', 3), 'item-step:ketoan.step:2:ban:3');
  assert.throws(() => c.itemStepDedupeKey('sai', 'ban'), /doc_ref/); assert.throws(() => c.itemStepDedupeKey('ketoan.step:2', 'Ban'), /transition/);
  assert.throws(() => c.splitItemStepBatches([1], 0), /≥ 1/);
});
