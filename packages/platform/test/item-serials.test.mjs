// [2026-12-10 12:12 AM Johnny Chu - Chu Hoàng Anh] DU-I5 — Item Serial Framework CHẠY THẬT trên PostgreSQL (ADR-0017; đặc tả chuyển giao v1.1 §I5.5):
//   (1) một mặt hàng 100 đơn vị, không thêm master · (2) hàng theo số lượng / lô không sinh serial · (3) trùng số hãng trong vùng bị chặn, khác vùng không chặn nhầm
//   (4) thiếu / trùng / sai mặt hàng / sai đơn vị bị từ chối nguyên khối · (5) truy hai chiều đơn vị ↔ dòng chứng từ · (6) gửi lại, đồng thời, huỷ giao dịch không sinh đôi,
//   không bán hai lần · (8) đổi mục đích không sinh ID mới · bất biến CSDL (không xoá, không đổi mặt hàng, dòng truy vết chỉ thêm) · cô lập đơn vị.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_item_serials');
const { runAction, defineAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');
const T = await import('../dist/core/item-types.js');
const S = await import('../dist/core/item-serials.js');
const { providePort, clearPorts } = await import('../dist/core/ports.js');
const { Errors } = await import('../dist/core/errors.js');
const C = await import('@bizcity/contracts');

const base = { permission: 'documents:write', effect: 'write', idempotency: 'required', sideEffects: ['documents'], output: z.any(), expose: {} };
const regAction = defineAction({ ...base, id: 'uifdemo.serial.register', title: 'Đăng ký đơn vị (thử)', input: z.object({ units: z.array(z.any()), opts: z.any().optional() }),
  async handler(ctx, { units, opts }) { return { units: await S.itemSerials.register(ctx, units, opts ?? {}) }; } });
const stepAction = defineAction({ ...base, id: 'uifdemo.serial.step', title: 'Ghi bước từng đơn vị (thử)', input: z.object({ entries: z.array(z.any()), hong: z.boolean().optional(), units: z.array(z.any()).optional() }),
  async handler(ctx, { entries, hong, units }) {
    const made = units ? await S.itemSerials.register(ctx, units) : [];
    const results = entries.length ? await S.recordSerialSteps(ctx, entries) : [];
    if (hong) throw Errors.conflict('app ghi bản ghi của mình hỏng có chủ ý');
    return { results, made };
  } });
const readAction = defineAction({ id: 'uifdemo.serial.read', title: 'Đọc đơn vị (thử)', permission: 'documents:read', effect: 'read', output: z.any(), expose: {},
  input: z.object({ op: z.string(), a: z.any().optional(), b: z.any().optional() }),
  async handler(ctx, { op, a, b }) {
    const r = await S.itemSerials[op](ctx, a, b);
    return { r: r instanceof Map ? Object.fromEntries(r) : r };
  } });

let t1, t2, c;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'is-1'); t2 = await themDonVi(url, 'is-2'); c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { await c?.end(); await db.destroy(); });
beforeEach(() => { T.clearItemTypes(); clearPorts(); });
let k = 0;
const call = (action, input, t = t1) => runAction(action, input, { auth: nguoi(t, 1, 'documents:read', 'documents:write'), requestId: `r-is-${++k}`, ...(action.effect === 'write' ? { idempotencyKey: `is-khoa-${String(k).padStart(5, '0')}` } : {}) });
const register = (units, opts, t) => call(regAction, { units, ...(opts ? { opts } : {}) }, t).then((r) => r.data.units);
const steps = (entries, extra = {}, t) => call(stepAction, { entries, ...extra }, t).then((r) => r.data);
const read = (op, a, b, t) => call(readAction, { op, a, b }, t).then((r) => r.data.r);
const dem = async (q, p = []) => Number((await c.query(q, p)).rows[0].n);
const reason = (re) => (e) => { assert.equal(e?.details?.reason ?? e?.reason, re, `${e?.code} ${e?.message}`); return true; };
const code = (cd) => (e) => { assert.equal(e?.code, cd, e?.message); return true; };
const prof = (id) => T.listItemProfiles().find((p) => p.id === id);
const regType = (id) => { const p = prof(id); return T.defineItemType({ key: `std.${id}`, extends: id, capabilities: [...p.required, ...(p.optional ?? []).filter((x) => x === 'serial_tracking')], transitions: p.transitions.filter((x) => !x.optional).map((x) => x.id), keys: [...p.keys] }); };
const tr = (id, name) => prof(id).transitions.find((x) => x.id === name);
const step = (type, name, item, seri, doc, prev, purpose = 'ban-le') => { const t = tr(type, name); return {
  typeKey: `std.${type}`, typeVersion: 1, transition: t.id, fromState: t.from, doc, ...(prev ? { prev } : {}),
  keys: { item_id: item, qty: '1', uom: 'cai', purpose, serial: seri },
}; };

test('I5.5-1: một mặt hàng 100 đơn vị = 100 seri_item_id riêng, một item_id; gửi lại cùng nguồn trả lại, không sinh đôi', { skip }, async () => {
  const item = C.newId('item');
  const units = Array.from({ length: 100 }, (_, i) => ({ item_id: item, source: { doc_ref: 'uifdemo.nhap:N1', line_key: 'L1', ordinal: i + 1 } }));
  const a = await register(units);
  assert.equal(a.length, 100); assert.equal(new Set(a.map((x) => x.seriItemId)).size, 100);
  assert.ok(a.every((x) => x.itemId === item && x.created && /^[0-9A-HJKMNP-TV-Z]{26}$/.test(x.seriItemId)));
  assert.ok(a.every((x) => x.itemVerified === false), 'không có cổng ITEM_MASTER ⇒ itemVerified:false, không coi là đã kiểm');
  const b = await register(units);
  assert.deepEqual(b.map((x) => x.seriItemId), a.map((x) => x.seriItemId)); assert.ok(b.every((x) => !x.created));
  assert.equal(await dem('SELECT count(*) n FROM item_serials WHERE item_id = $1', [item]), 100);
  assert.equal((await read('ofItem', item, { limit: 1000 })).length, 100);
});

test('I5.5-2: theo số lượng / theo lô không kèm mã từng chiếc; từng chiếc đòi đủ đúng số mã, không lặp, số lượng nguyên', () => {
  assert.deepEqual(C.validateUnitTracking('none', '100', []), []);
  assert.deepEqual(C.validateUnitTracking('lot', '100', []), []);
  assert.equal(C.validateUnitTracking('lot', '2', ['A', 'B'])[0].reason, 'UNIT_NOT_TRACKED');
  assert.deepEqual(C.validateUnitTracking('unit', '3', ['A', 'B', 'C']), []);
  assert.deepEqual(C.validateUnitTracking('lot_unit', '2.0000', ['A', 'B']), []);
  assert.equal(C.validateUnitTracking('unit', '10', ['A'])[0].reason, 'UNIT_COUNT_MISMATCH');
  assert.deepEqual(C.validateUnitTracking('unit', '2', ['A', 'A']).map((x) => x.reason), ['UNIT_DUPLICATE', 'UNIT_COUNT_MISMATCH']);
  assert.equal(C.validateUnitTracking('unit', '1.5', ['A'])[0].reason, 'UNIT_QTY_NOT_INTEGER');
  assert.equal(C.normalizeSerialNo(' ab-12 3. '), 'AB123'); assert.equal(C.normalizeSerialNo(' - '), null);
});

test('I5.5-3: trùng số hãng trong vùng bị chặn (sau chuẩn hoá); vùng khác / mặt hàng khác không chặn nhầm; mã tem duy nhất', { skip }, async () => {
  const m1 = C.newId('item'); const m2 = C.newId('item');
  await register([{ item_id: m1, serial_no: 'SN-001' }]);
  await assert.rejects(register([{ item_id: m1, serial_no: 'sn 001' }]), reason('SERIAL_NO_TAKEN'));
  await register([{ item_id: m2, serial_no: 'SN-001' }]); // vùng '' = theo mặt hàng ⇒ mặt hàng khác được
  await register([{ item_id: m1, serial_no: '356938035643809', serial_ns: 'imei' }]);
  await assert.rejects(register([{ item_id: m2, serial_no: '356938035643809', serial_ns: 'imei' }]), reason('SERIAL_NO_TAKEN'), 'IMEI duy nhất trong cả đơn vị');
  await register([{ item_id: m1, serial_no: 'SN-001' }], undefined, t2); // đơn vị khác không chặn
  await register([{ item_id: m1, code: 'TEM-0001' }]);
  await assert.rejects(register([{ item_id: m2, code: 'TEM-0001' }]), reason('SERIAL_CODE_TAKEN'));
  const f = await read('find', { serial_no: 'sn001', item_id: m1 });
  assert.equal(f.serialNo, 'SN-001');
  assert.equal(await read('find', { code: 'TEM-0001' }).then((x) => x.itemId), m1);
});

test('I5.5-4: lô có một đơn vị sai ⇒ từ chối cả lô, không ghi gì; cổng ITEM_MASTER chặn mặt hàng lạ; ID cũ chỉ qua adoptExisting', { skip }, async () => {
  const item = C.newId('item');
  await register([{ item_id: item, serial_no: 'X-1' }]);
  const before = await dem('SELECT count(*) n FROM item_serials');
  await assert.rejects(register([{ item_id: item, serial_no: 'X-2' }, { item_id: item, serial_no: 'X-1' }]), reason('SERIAL_NO_TAKEN'));
  await assert.rejects(register([{ item_id: item, serial_no: 'Y-1' }, { item_id: item, serial_no: 'y 1' }]), reason('SERIAL_DUPLICATE_IN_BATCH'));
  await assert.rejects(register([{ item_id: 'khong-phai-ulid' }]), reason('SERIAL_INPUT_INVALID'));
  await assert.rejects(register([{ item_id: item, seri_item_id: C.newId('item') }]), reason('SERIAL_ID_NOT_ALLOWED'));
  assert.equal(await dem('SELECT count(*) n FROM item_serials'), before, 'không ghi nửa chừng');
  const known = C.newId('item');
  providePort(S.ITEM_MASTER, () => ({ async existing(ids) { return ids.filter((x) => x === known); } }));
  await assert.rejects(register([{ item_id: C.newId('item') }]), code('NOT_FOUND'));
  const ok = await register([{ item_id: known }]);
  assert.equal(ok[0].itemVerified, true);
  const old = C.newId('item');
  const kept = await register([{ seri_item_id: old }], { adoptExisting: true, allowMissingItem: true });
  assert.equal(kept[0].seriItemId, old, 'dữ liệu cũ giữ ID đã cấp'); assert.equal(kept[0].itemId, null);
});

test('I5.5-5/8: một đơn vị TSCĐ đi bảy bước — truy hai chiều; đổi mục đích giữ ID; dòng truy vết chỉ thêm', { skip }, async () => {
  regType('fixed_asset');
  const item = C.newId('item');
  const [u] = await register([{ item_id: item, serial_no: 'MAY-01', source: { doc_ref: 'uifdemo.mua:M1', line_key: '1', ordinal: 1 } }]);
  const path = prof('fixed_asset').golden_path;
  const docs = path.map((_, i) => `uifdemo.ts:B${i + 1}`);
  for (const [i, name] of path.entries()) {
    const [r] = (await steps([{ lineKey: '1', step: step('fixed_asset', name, item, u.seriItemId, docs[i], i ? docs[i - 1] : undefined, i < 3 ? 'ban-le' : 'noi-bo') }])).results;
    assert.equal(r.seriItemId, u.seriItemId); assert.equal(r.replay, false);
  }
  const h = await read('history', u.seriItemId);
  assert.deepEqual(h.map((x) => x.transition), path); assert.equal(h.at(-1).toState, 'disposed');
  assert.deepEqual(h.map((x) => x.docRef), docs);
  const back = await read('ofDocument', docs[3], '1');
  assert.deepEqual(back.map((x) => x.seriItemId), [u.seriItemId], 'từ dòng chứng từ ra đơn vị');
  assert.equal(await dem('SELECT count(DISTINCT seri_item_id) n FROM item_serial_lines WHERE item_id = $1', [item]), 1, 'đổi mục đích không sinh ID mới');
  assert.equal((await read('states', [u.seriItemId]))[u.seriItemId], 'disposed');
  await assert.rejects(c.query('UPDATE item_serial_lines SET to_state = $1 WHERE seri_item_id = $2', ['in_use', u.seriItemId]), /chỉ thêm/);
  await assert.rejects(c.query('DELETE FROM item_serials WHERE seri_item_id = $1', [u.seriItemId]), /không xoá/);
  await assert.rejects(c.query('UPDATE item_serials SET item_id = $1 WHERE seri_item_id = $2', [C.newId('item'), u.seriItemId]), /điều chỉnh có duyệt/);
  await c.query('UPDATE item_serials SET code = $1 WHERE seri_item_id = $2', ['TEM-MAY-01', u.seriItemId]); // gắn mã tem sau: được
});

test('I5.5-6: gửi lại không ghi đôi; bán hai lần bị chặn; hai phiên đồng thời chỉ một qua; huỷ giao dịch không để lại gì', { skip }, async () => {
  regType('goods');
  const item = C.newId('item');
  const us = await register([1, 2].map((n) => ({ item_id: item, source: { doc_ref: 'uifdemo.nhap:G1', line_key: 'L1', ordinal: n } })));
  const s1 = us[0].seriItemId; const s2 = us[1].seriItemId;
  const flow = async (seri, sfx) => {
    await steps([{ lineKey: 'L1', step: step('goods', 'mua', item, seri, `uifdemo.dh:${sfx}`) }]);
    await steps([{ lineKey: 'L1', step: step('goods', 'nhap_kho', item, seri, `uifdemo.pn:${sfx}`, `uifdemo.dh:${sfx}`) }]);
    await steps([{ lineKey: 'L1', step: step('goods', 'ton_kho', item, seri, `uifdemo.tk:${sfx}`, `uifdemo.pn:${sfx}`) }]);
  };
  await flow(s1, 'A'); await flow(s2, 'B');
  const ban = (seri, doc, prev = 'uifdemo.tk:A') => ({ lineKey: 'L1', step: step('goods', 'ban', item, seri, doc, prev) });
  const r1 = await steps([ban(s1, 'uifdemo.hd:H1')]);
  const r2 = await steps([ban(s1, 'uifdemo.hd:H1')]);
  assert.equal(r2.results[0].replay, true, 'gửi lại đúng (đơn vị, chứng từ, dòng, chuyển) ⇒ không ghi đôi');
  assert.equal(r1.results[0].replay, false);
  assert.equal(await dem("SELECT count(*) n FROM item_serial_lines WHERE seri_item_id = $1 AND transition = 'ban'", [s1]), 1);
  await assert.rejects(steps([ban(s1, 'uifdemo.hd:H2')]), reason('SERIAL_STATE_MISMATCH'), 'đơn vị đã bán không bán lần hai');
  // đồng thời: hai hoá đơn cùng bán s2
  const both = await Promise.allSettled([steps([ban(s2, 'uifdemo.hd:H3', 'uifdemo.tk:B')]), steps([ban(s2, 'uifdemo.hd:H4', 'uifdemo.tk:B')])]);
  assert.equal(both.filter((x) => x.status === 'fulfilled').length, 1, 'chỉ một phiên bán được');
  assert.equal(both.find((x) => x.status === 'rejected').reason?.details?.reason, 'SERIAL_STATE_MISMATCH');
  assert.equal(await dem("SELECT count(*) n FROM item_serial_lines WHERE seri_item_id = $1 AND transition = 'ban'", [s2]), 1);
  // huỷ: app lỗi sau cổng ⇒ cả đăng ký + bước + liên kết đều huỷ
  const nBefore = await dem('SELECT count(*) n FROM item_serials');
  const lBefore = await dem('SELECT count(*) n FROM item_serial_lines');
  const fresh = { item_id: item, source: { doc_ref: 'uifdemo.nhap:G9', line_key: 'L1', ordinal: 1 } };
  await assert.rejects(call(stepAction, { entries: [], units: [fresh], hong: true }), code('CONFLICT'));
  assert.equal(await dem('SELECT count(*) n FROM item_serials'), nBefore); assert.equal(await dem('SELECT count(*) n FROM item_serial_lines'), lBefore);
});

test('I5.5-4b: sai mặt hàng, sai đơn vị, đơn vị chưa gắn mặt hàng, số lượng ≠ 1, thiếu serial ⇒ từ chối, không ghi', { skip }, async () => {
  regType('goods');
  const item = C.newId('item'); const other = C.newId('item');
  const [u] = await register([{ item_id: item }]);
  const [x2] = await register([{ item_id: item }], undefined, t2);
  const lBefore = await dem('SELECT count(*) n FROM item_serial_lines');
  await assert.rejects(steps([{ lineKey: 'L1', step: step('goods', 'mua', other, u.seriItemId, 'uifdemo.dh:E1') }]), reason('SERIAL_ITEM_MISMATCH'));
  await assert.rejects(steps([{ lineKey: 'L1', step: step('goods', 'mua', item, x2.seriItemId, 'uifdemo.dh:E2') }]), code('NOT_FOUND'), 'đơn vị của đơn vị khác không thấy (RLS + tenant)');
  const bad = step('goods', 'mua', item, u.seriItemId, 'uifdemo.dh:E3'); bad.keys.qty = '2';
  await assert.rejects(steps([{ lineKey: 'L1', step: bad }]), reason('UNIT_QTY_NOT_ONE'));
  const noSer = step('goods', 'mua', item, u.seriItemId, 'uifdemo.dh:E4'); delete noSer.keys.serial;
  await assert.rejects(steps([{ lineKey: 'L1', step: noSer }]), reason('SERIAL_KEY_MISSING'));
  await assert.rejects(steps([{ lineKey: 'dòng 1', step: step('goods', 'mua', item, u.seriItemId, 'uifdemo.dh:E5') }]), reason('LINE_KEY_INVALID'));
  const [legacy] = await register([{ seri_item_id: C.newId('item') }], { adoptExisting: true, allowMissingItem: true });
  await assert.rejects(steps([{ lineKey: 'L1', step: step('goods', 'mua', item, legacy.seriItemId, 'uifdemo.dh:E6') }]), reason('SERIAL_ITEM_MISSING'), 'dữ liệu cũ cách ly');
  // lô hai bước, bước sau sai ⇒ bước trước cũng không ghi
  await assert.rejects(steps([{ lineKey: 'L1', step: step('goods', 'mua', item, u.seriItemId, 'uifdemo.dh:E7') }, { lineKey: 'L2', step: step('goods', 'mua', other, u.seriItemId, 'uifdemo.dh:E7') }]));
  assert.equal(await dem('SELECT count(*) n FROM item_serial_lines'), lBefore);
  assert.equal(await dem("SELECT count(*) n FROM document_versions WHERE doc_ref LIKE 'uifdemo.dh:E%'"), 0);
});

// [2026-12-10 03:48 PM Johnny Chu - Chu Hoàng Anh] DU-I5b — gắn / đổi / bỏ mặt hàng của đơn vị đã đăng ký (assignSerialItemTx; ADR-0017 D4, §3 bản sửa)
const assignAction = defineAction({ ...base, id: 'uifdemo.serial.assign', title: 'Gắn mặt hàng cho đơn vị (thử)', input: z.object({ id: z.string(), item: z.string().nullable(), opts: z.any().optional() }),
  async handler(ctx, { id, item, opts }) { return S.itemSerials.assign(ctx, id, item, opts ?? {}); } });
const assign = (id, item, opts, t) => call(assignAction, { id, item, ...(opts ? { opts } : {}) }, t).then((r) => r.data);

test('I5b: gắn mặt hàng cho đơn vị cách ly; cùng mặt hàng không ghi; đổi / bỏ chỉ với reassign; cờ không lọt ra ngoài; cổng, đơn vị khác, trùng số hãng', { skip }, async () => {
  const [x, y] = [C.newId('item'), C.newId('item')];
  const id = C.newId('item');
  await register([{ seri_item_id: id }], { adoptExisting: true, allowMissingItem: true });
  const a = await assign(id, x);
  assert.equal(a.changed, true); assert.equal(a.previousItemId, null); assert.equal(a.serial.itemId, x);
  assert.equal((await assign(id, x)).changed, false, 'cùng mặt hàng ⇒ không ghi');
  await assert.rejects(assign(id, y), reason('SERIAL_ITEM_REASSIGN_REQUIRED'));
  await assert.rejects(assign(id, null), reason('SERIAL_ITEM_REASSIGN_REQUIRED'));
  const b = await assign(id, y, { reassign: true });
  assert.equal(b.changed, true); assert.equal(b.previousItemId, x);
  assert.equal((await c.query('SELECT item_id FROM item_serials WHERE seri_item_id = $1', [id])).rows[0].item_id, y);
  await assert.rejects(c.query('UPDATE item_serials SET item_id = $2 WHERE seri_item_id = $1', [id, x]), /điều chỉnh có duyệt/, 'cờ reassign chỉ sống trong giao dịch của lệnh gán');
  const n = await assign(id, null, { reassign: true });
  assert.equal(n.serial.itemId, null); assert.equal(n.previousItemId, y);
  // ID lạ, khuôn sai, đơn vị khác
  await assert.rejects(assign(C.newId('item'), x), code('NOT_FOUND'));
  await assert.rejects(assign('khong-phai-ulid', x), reason('SERIAL_ID_INVALID'));
  await assert.rejects(assign(id, 'khong-phai-ulid'), reason('SERIAL_ITEM_INVALID'));
  await assert.rejects(assign(id, x, undefined, t2), code('NOT_FOUND'), 'đơn vị khác không thấy, không gán được');
  // trùng số hãng trong vùng của mặt hàng mới
  const [p] = await register([{ item_id: x, serial_no: 'SN-77' }]);
  await register([{ item_id: y, serial_no: 'sn 77' }]);
  await assert.rejects(assign(p.seriItemId, y, { reassign: true }), reason('SERIAL_NO_TAKEN'));
  assert.equal((await c.query('SELECT item_id FROM item_serials WHERE seri_item_id = $1', [p.seriItemId])).rows[0].item_id, x, 'hỏng thì không đổi gì');
  // cổng ITEM_MASTER
  const known = C.newId('item');
  providePort(S.ITEM_MASTER, () => ({ async existing(ids) { return ids.filter((v) => v === known); } }));
  await assert.rejects(assign(id, C.newId('item')), code('NOT_FOUND'));
  assert.equal((await assign(id, known)).serial.itemId, known);
  // tra theo ID không báo thiếu
  const m = await read('byIds', [id, C.newId('item')]);
  assert.deepEqual(Object.keys(m), [id]);
});
