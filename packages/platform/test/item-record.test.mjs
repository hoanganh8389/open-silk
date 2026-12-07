// [2026-12-05 11:55 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-4b — cổng ghi bước vòng đời vật phẩm CHẠY THẬT trên PostgreSQL (PHASE-005 · 32 §11): module giả `uifdemo`, action thật qua runAction.
//   UIF-AT04 (chuỗi bảy bước TSCĐ), AT05/AT08 (ITEM_STATE tuỳ chọn), AT06 (một chứng từ nhiều đơn vị + gửi lại), AT07 (dịch vụ), AT10 (ghim phiên bản), AT11 (cô lập),
//   AT12 (idempotency), AT15 (core.trace.lookup truy ngược), dry-run, huỷ cả giao dịch, tách lô sự kiện (đo kích thước thật cho Q-UIF-11).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_item_record');
const { runAction, defineAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');
const T = await import('../dist/core/item-types.js');
const R = await import('../dist/core/item-record.js');
const { providePort, clearPorts } = await import('../dist/core/ports.js');
const { traceLookupAction } = await import('../dist/core/trace-lookup.js');
const { newId } = await import('@bizcity/contracts');
const { Errors } = await import('../dist/core/errors.js');

const stepAction = defineAction({
  id: 'uifdemo.item.step', title: 'Ghi bước vòng đời (thử)', permission: 'documents:write', effect: 'write', idempotency: 'required', sideEffects: ['documents'], dryRun: true,
  input: z.object({ steps: z.array(z.any()), hong: z.boolean().optional() }), output: z.object({ results: z.array(z.any()) }), expose: {},
  async handler(ctx, { steps, hong }) {
    const results = await R.recordItemSteps(ctx, steps);          // cổng TRƯỚC (Q-UIF-13)
    if (hong) throw Errors.conflict('app ghi bản ghi của mình hỏng có chủ ý');  // …app ghi SAU: lỗi ⇒ huỷ cả cổng
    return { results };
  },
});

let t1, t2, c;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'ir-1'); t2 = await themDonVi(url, 'ir-2'); c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { await c?.end(); await db.destroy(); });
beforeEach(() => { T.clearItemTypes(); clearPorts(); });
let k = 0;
const goi = (steps, auth, extra = {}, hong) => runAction(stepAction, { steps, ...(hong ? { hong } : {}) }, { auth, requestId: `r-ir-${++k}`, idempotencyKey: `ir-khoa-${String(k).padStart(5, '0')}`, ...extra });
const chu = (t = t1) => nguoi(t, 1, 'documents:read', 'documents:write');
const dem = async (q, p = []) => Number((await c.query(q, p)).rows[0].n);
const prof = (id) => T.listItemProfiles().find((p) => p.id === id);
const reg = (id, over = {}) => { const p = prof(id); return T.defineItemType({ key: `std.${id}`, extends: id, capabilities: [...p.required], transitions: p.transitions.filter((x) => !x.optional).map((x) => x.id), keys: [...p.keys], ...over }); };
const tr = (id, name) => prof(id).transitions.find((x) => x.id === name);
const ITEM = newId('item');
const step = (type, t, doc, prev, keys = {}, over = {}) => ({
  typeKey: `std.${type}`, typeVersion: 1, transition: t.id, fromState: t.from, doc, ...(prev ? { prev } : {}),
  keys: { item_id: ITEM, qty: '1', uom: 'cai', purpose: 'noi-bo', ...keys }, ...over,
});
const rows = async (doc) => ({
  links: await dem('SELECT count(*) n FROM document_links WHERE from_ref = $1', [doc]),
  versions: await dem('SELECT count(*) n FROM document_versions WHERE doc_ref = $1', [doc]),
  events: await dem("SELECT count(*) n FROM event_outbox WHERE subject = $1 AND type = 'uifdemo.item.stepped'", [doc]),
});
const none = { links: 0, versions: 0, events: 0 };

test('AT04 + AT15: chuỗi TSCĐ bảy bước — liên kết đúng vai, phiên bản chụp loại + khoá, sự kiện một / chứng từ; trace.lookup truy ngược thanh lý → mua', { skip }, async () => {
  reg('fixed_asset');
  const path = prof('fixed_asset').golden_path; assert.equal(path.length, 7);
  const docs = path.map((_, i) => `uifdemo.step:TS${i + 1}`);
  for (const [i, name] of path.entries()) {
    const t = tr('fixed_asset', name);
    const r = (await goi([step('fixed_asset', t, docs[i], i ? docs[i - 1] : undefined)], chu())).data.results[0];
    assert.equal(r.to, t.to); assert.equal(r.linked, Boolean(t.link)); assert.equal(r.stateVerified, false, 'không có cổng ⇒ chưa kiểm, KHÔNG coi là đúng');
    assert.equal(r.version, 1); assert.ok(r.eventId);
  }
  for (const [i, d] of docs.entries()) assert.deepEqual(await rows(d), { links: i ? 1 : 0, versions: 1, events: 1 }, d);
  const link = (await c.query('SELECT role FROM document_links WHERE from_ref = $1 AND to_ref = $2', [docs[2], docs[1]])).rows[0];
  assert.equal(link.role, 'ledger', 'ghi_tang mang vai ledger theo hồ sơ vàng');
  const snap = (await c.query('SELECT snapshot FROM document_versions WHERE doc_ref = $1', [docs[6]])).rows[0].snapshot;
  assert.deepEqual([snap.steps[0].typeKey, snap.steps[0].typeVersion, snap.steps[0].transition, snap.steps[0].to], ['std.fixed_asset', 1, 'thanh_ly', 'disposed']);
  const ev = (await c.query("SELECT data FROM event_outbox WHERE subject = $1", [docs[6]])).rows[0].data;
  assert.equal(ev.stateVerified, false); assert.equal(ev.items.length, 1); assert.equal(ev.items[0].typeKey, 'std.fixed_asset');
  const tl = (await runAction(traceLookupAction, { docRef: docs[6], depth: 10 }, { auth: nguoi(t1, 1, 'documents:read'), requestId: 'r-ir-trace' })).data;
  assert.deepEqual(tl.nodes.map((n) => n.key).sort(), [...docs].sort(), 'truy ngược thanh lý → mua đủ bảy chứng từ (UIF-AT15)');
});

test('AT12 + AT06: gửi lại cả action không ghi lần hai; gọi lại cổng cùng nội dung không nhân đôi liên kết / sự kiện / phiên bản', { skip }, async () => {
  reg('goods');
  const mua = step('goods', tr('goods', 'mua'), 'uifdemo.step:H1');
  await goi([mua], chu());
  const nhap = step('goods', tr('goods', 'nhap_kho'), 'uifdemo.step:H2', 'uifdemo.step:H1');
  const key = 'ir-khoa-replay-0001';
  const a = await runAction(stepAction, { steps: [nhap] }, { auth: chu(), requestId: 'r-ir-a', idempotencyKey: key });
  const b = await runAction(stepAction, { steps: [nhap] }, { auth: chu(), requestId: 'r-ir-b', idempotencyKey: key });
  assert.equal(b.meta.idempotency, 'replayed'); assert.deepEqual(b.data, a.data);
  assert.deepEqual(await rows('uifdemo.step:H2'), { links: 1, versions: 1, events: 1 });
  // khoá KHÁC, cùng nội dung (lớp thấp hơn: ON CONFLICT + saveVersion trùng hash + dedupeKey)
  const c2 = (await goi([nhap], chu())).data.results[0];
  assert.deepEqual(await rows('uifdemo.step:H2'), { links: 1, versions: 1, events: 1 });
  assert.equal(c2.eventId, null, 'đã phát trước đó ⇒ không phát lại'); assert.equal(c2.version, 1);
});

test('AT06: một chứng từ nhiều đơn vị (3 serial) ⇒ một liên kết, một phiên bản, MỘT sự kiện 3 mục', { skip }, async () => {
  reg('fixed_asset');
  await goi([step('fixed_asset', tr('fixed_asset', 'mua'), 'uifdemo.step:M1')], chu());
  await goi([step('fixed_asset', tr('fixed_asset', 'nghiem_thu'), 'uifdemo.step:M2', 'uifdemo.step:M1')], chu());
  const ghiTang = tr('fixed_asset', 'ghi_tang');
  const lines = ['SN1', 'SN2', 'SN3'].map((sn) => step('fixed_asset', ghiTang, 'uifdemo.step:M3', 'uifdemo.step:M2', { item_id: newId('item'), serial: `${sn}`, asset_id: `TS-${sn}` }, { tracking: ['serial', 'asset'] }));
  const r = (await goi(lines, chu())).data.results;
  assert.equal(r.length, 3); assert.equal(new Set(r.map((x) => x.eventId)).size, 1, 'một sự kiện cho cả chứng từ (Q-UIF-11 = B)');
  assert.deepEqual(await rows('uifdemo.step:M3'), { links: 1, versions: 1, events: 1 });
  const data = (await c.query("SELECT data FROM event_outbox WHERE subject = 'uifdemo.step:M3'")).rows[0].data;
  assert.equal(data.items.length, 3);
});

test('AT07: dịch vụ — chuỗi mua → nghiệm thu → sử dụng, không có vị trí kho; khoá vật lý bị chặn', { skip }, async () => {
  reg('service');
  const a = await goi([step('service', tr('service', 'mua'), 'uifdemo.step:D1')], chu());
  assert.equal(a.data.results[0].to, 'ordered');
  await goi([step('service', tr('service', 'nghiem_thu'), 'uifdemo.step:D2', 'uifdemo.step:D1', { acceptance_ref: 'NT-01' })], chu());
  await goi([step('service', tr('service', 'su_dung'), 'uifdemo.step:D3', 'uifdemo.step:D2')], chu());
  assert.equal(await ma(goi([step('service', tr('service', 'nghiem_thu'), 'uifdemo.step:D9', 'uifdemo.step:D1', { location: 'KHO1' })], chu())), 'VALIDATION_ERROR');
  assert.deepEqual(await rows('uifdemo.step:D9'), none);
});

test('AT11: năng lực tắt, prev không có / ở đơn vị khác, doc ngoài module ⇒ chặn và KHÔNG ghi gì', { skip }, async () => {
  reg('goods');
  assert.equal(await ma(goi([step('goods', tr('goods', 'xuat_huy'), 'uifdemo.step:X1', 'uifdemo.step:X0')], chu())), 'FORBIDDEN');
  assert.equal(await ma(goi([step('goods', tr('goods', 'nhap_kho'), 'uifdemo.step:X2', 'uifdemo.step:khong-co')], chu())), 'NOT_FOUND');
  await goi([step('goods', tr('goods', 'mua'), 'uifdemo.step:X3')], chu(t2)); // chứng từ prev chỉ có ở đơn vị 2
  assert.equal(await ma(goi([step('goods', tr('goods', 'nhap_kho'), 'uifdemo.step:X4', 'uifdemo.step:X3')], chu(t1))), 'NOT_FOUND', 'không thấy chứng từ của đơn vị khác');
  assert.equal(await ma(goi([step('goods', tr('goods', 'mua'), 'khac.step:X5')], chu())), 'VALIDATION_ERROR', 'ctx.documents chỉ ghi chứng từ của module mình');
  for (const d of ['uifdemo.step:X1', 'uifdemo.step:X2', 'uifdemo.step:X4', 'khac.step:X5']) assert.deepEqual(await rows(d), none, d);
});

test('AT05: ITEM_STATE TUỲ CHỌN — có cổng thì đối chiếu từng ô (cộng dồn các dòng cùng ô); ô app không theo dõi (null) không chặn; thiếu số ⇒ STATE_INSUFFICIENT, không ghi gì', { skip }, async () => {
  reg('goods');
  providePort(R.ITEM_STATE, () => ({ qtyIn: async (q) => (q.state === 'in_stock' ? (q.item_id === ITEM ? '100' : '0') : null) })); // chỉ theo dõi kho; ordered / received = null
  const ban = tr('goods', 'ban');
  await goi([step('goods', tr('goods', 'mua'), 'uifdemo.step:S0')], chu());
  const nhap = (await goi([step('goods', tr('goods', 'nhap_kho'), 'uifdemo.step:S1', 'uifdemo.step:S0')], chu())).data.results[0];
  assert.equal(nhap.stateVerified, false, 'ô ordered app không theo dõi ⇒ chạy, nhưng KHÔNG đánh dấu đã kiểm');
  await goi([step('goods', tr('goods', 'ton_kho'), 'uifdemo.step:S2', 'uifdemo.step:S1', {}, { fromState: 'received' })], chu());
  const ok = (await goi([step('goods', ban, 'uifdemo.step:S3', 'uifdemo.step:S2', { qty: '30' })], chu())).data.results[0];
  assert.equal(ok.stateVerified, true, 'ô in_stock có theo dõi ⇒ đã đối chiếu thật');
  const over = await goi([step('goods', ban, 'uifdemo.step:S4', 'uifdemo.step:S2', { qty: '100.0001' })], chu()).catch((e) => e);
  assert.equal(over.code, 'CONFLICT'); assert.equal(over.details.reason, 'STATE_INSUFFICIENT'); assert.equal(over.details.have, '100');
  assert.deepEqual(await rows('uifdemo.step:S4'), none, 'không đủ ⇒ không ghi liên kết / phiên bản / sự kiện');
  const two = [60, 60].map((q) => step('goods', ban, 'uifdemo.step:S5', 'uifdemo.step:S2', { qty: String(q) }));
  assert.equal((await goi(two, chu()).catch((e) => e)).details.reason, 'STATE_INSUFFICIENT', 'hai dòng cùng ô 60 + 60 > 100');
  assert.equal((await goi([60, 40].map((q) => step('goods', ban, 'uifdemo.step:S6', 'uifdemo.step:S2', { qty: String(q) })), chu())).data.results.length, 2, '60 + 40 = 100 vừa đủ');
  // qtyInMany: một lần gọi cho cả lô, cùng kết quả
  let calls = 0;
  providePort(R.ITEM_STATE, () => ({ qtyIn: async () => { throw new Error('không được gọi từng ô'); }, qtyInMany: async (qs) => { calls += 1; return qs.map(() => '100'); } }));
  await goi([step('goods', ban, 'uifdemo.step:S8', 'uifdemo.step:S2', { qty: '10' }), step('goods', ban, 'uifdemo.step:S8', 'uifdemo.step:S2', { item_id: newId('item'), qty: '10' })], chu());
  assert.equal(calls, 1, 'qtyInMany gọi đúng một lần cho cả chứng từ nhiều dòng (không N+1)');
});

test('AT08: CCDC — cấp phát một serial chỉ một lần (ô received/serial hết sau khi cấp); thu hồi vượt số đang giữ bị chặn', { skip }, async () => {
  reg('tool');
  const held = new Map([['received|S1', 1]]); // app theo dõi: serial S1 còn 1 ở "received"; chưa ai giữ
  providePort(R.ITEM_STATE, () => ({ qtyIn: async (q) => (q.state === 'received' || q.state === 'in_use' ? String(held.get(q.state + '|' + (q.serial ?? q.holder)) ?? 0) : null) }));
  const capPhat = tr('tool', 'cap_phat'); const thuHoi = tr('tool', 'thu_hoi');
  await goi([step('tool', tr('tool', 'mua'), 'uifdemo.step:C0')], chu());
  await goi([step('tool', tr('tool', 'nhan'), 'uifdemo.step:C1', 'uifdemo.step:C0')], chu());
  const cap = step('tool', capPhat, 'uifdemo.step:C2', 'uifdemo.step:C1', { holder: 'NV01', serial: 'S1' }, { tracking: ['serial'] });
  const r1 = (await goi([cap], chu())).data.results[0]; assert.equal(r1.stateVerified, true);
  held.set('received|S1', 0); held.set('in_use|NV01', 1); // app ghi bản ghi của mình SAU cổng
  const again = await goi([{ ...cap, doc: 'uifdemo.step:C3' }], chu()).catch((e) => e);
  assert.equal(again.details.reason, 'STATE_INSUFFICIENT', 'cấp phát lần hai cùng serial: không còn ở received (UIF-NEG-TOOL-1)');
  assert.deepEqual(await rows('uifdemo.step:C3'), none);
  const thu = (qty, doc) => step('tool', thuHoi, doc, 'uifdemo.step:C2', { holder: 'NV01', qty });
  assert.equal((await goi([thu('2', 'uifdemo.step:C4')], chu()).catch((e) => e)).details.reason, 'STATE_INSUFFICIENT', 'thu hồi 2 khi chỉ giữ 1');
  assert.equal((await goi([thu('1', 'uifdemo.step:C5')], chu())).data.results[0].to, 'recalled');
});

test('Q-UIF-9: requireState do lớp nghiệp vụ bật — thiếu cổng ⇒ STATE_PORT_MISSING; không bật ⇒ chạy, stateVerified:false; bước đầu không đòi', { skip }, async () => {
  reg('goods');
  const ban = tr('goods', 'ban');
  await goi([step('goods', tr('goods', 'mua'), 'uifdemo.step:Q0', undefined, {}, { requireState: true })], chu()); // bước đầu: không có ô để đối chiếu
  const e = await goi([step('goods', ban, 'uifdemo.step:Q1', 'uifdemo.step:Q0', {}, { requireState: true })], chu()).catch((x) => x);
  assert.equal(e.code, 'CONFLICT'); assert.equal(e.details.reason, 'STATE_PORT_MISSING'); assert.deepEqual(await rows('uifdemo.step:Q1'), none);
  const free = (await goi([step('goods', ban, 'uifdemo.step:Q2', 'uifdemo.step:Q0')], chu())).data.results[0];
  assert.equal(free.stateVerified, false);
});

test('AT10: loại nâng phiên bản giữa chuỗi — bước ghim v1 vẫn kiểm theo v1, bước v2 theo v2; phiên bản chụp đúng loại cũ', { skip }, async () => {
  const g = prof('goods'); reg('goods');
  const reserve = { id: 'giu_hang', from: 'in_stock', to: 'in_stock', capability: 'reserve', link: 'source' };
  T.defineItemType({ key: 'std.goods', extends: 'goods', version: 2, capabilities: [...g.required, 'reserve', 'release'], transitions: g.transitions.filter((x) => !x.optional).map((x) => x.id), keys: [...g.keys], extra_transitions: [reserve] });
  await goi([step('goods', tr('goods', 'mua'), 'uifdemo.step:V0')], chu());
  await goi([step('goods', tr('goods', 'nhap_kho'), 'uifdemo.step:V1', 'uifdemo.step:V0')], chu());
  await goi([step('goods', tr('goods', 'ton_kho'), 'uifdemo.step:V2', 'uifdemo.step:V1', {}, { fromState: 'received' })], chu());
  const g2 = { ...step('goods', reserve, 'uifdemo.step:V3', 'uifdemo.step:V2'), typeVersion: 2 };
  assert.equal(await ma(goi([g2], chu())), 'OK', 'v2 có chuyển giữ hàng');
  assert.equal(await ma(goi([{ ...g2, doc: 'uifdemo.step:V4', typeVersion: 1 }], chu())), 'CONFLICT', 'v1 không có');
  const snap = (await c.query('SELECT snapshot FROM document_versions WHERE doc_ref = $1', ['uifdemo.step:V3'])).rows[0].snapshot;
  assert.equal(snap.steps[0].typeVersion, 2);
});

test('dry-run không ghi gì; lỗi SAU cổng (app ghi hỏng) huỷ cả liên kết / phiên bản / sự kiện cùng giao dịch (Q-UIF-13)', { skip }, async () => {
  reg('goods');
  await goi([step('goods', tr('goods', 'mua'), 'uifdemo.step:Y0')], chu());
  const nhap = step('goods', tr('goods', 'nhap_kho'), 'uifdemo.step:Y1', 'uifdemo.step:Y0');
  const dry = await goi([nhap], chu(), { dryRun: true });
  assert.equal(dry.meta.dryRun, true); assert.deepEqual(await rows('uifdemo.step:Y1'), none);
  assert.equal(await ma(goi([nhap], chu(), {}, true)), 'CONFLICT');
  assert.deepEqual(await rows('uifdemo.step:Y1'), none, 'giao dịch huỷ ⇒ cổng không để lại dấu vết');
  assert.equal(await ma(goi([nhap], chu())), 'OK', 'sau đó ghi lại bình thường');
  assert.deepEqual(await rows('uifdemo.step:Y1'), { links: 1, versions: 1, events: 1 });
});

test('nguyên tử: một bước sai trong lô ⇒ KHÔNG bước nào được ghi', { skip }, async () => {
  reg('goods');
  await goi([step('goods', tr('goods', 'mua'), 'uifdemo.step:Z0')], chu());
  const tot = step('goods', tr('goods', 'nhap_kho'), 'uifdemo.step:Z1', 'uifdemo.step:Z0');
  const sai = step('goods', tr('goods', 'ban'), 'uifdemo.step:Z1', 'uifdemo.step:Z0', {}, { fromState: 'received' });
  assert.equal(await ma(goi([tot, sai], chu())), 'CONFLICT');
  assert.deepEqual(await rows('uifdemo.step:Z1'), none);
});

test('Q-UIF-11: 450 dòng ⇒ 3 sự kiện 200 / 200 / 50 (dedupeKey theo lô), MỘT liên kết, MỘT phiên bản; ĐO kích thước sự kiện thật', { skip }, async () => {
  reg('goods');
  await goi([step('goods', tr('goods', 'mua'), 'uifdemo.step:B0')], chu());
  const nhap = tr('goods', 'nhap_kho');
  const lines = Array.from({ length: 450 }, () => step('goods', nhap, 'uifdemo.step:B1', 'uifdemo.step:B0', { item_id: newId('item'), qty: '12345.6789', purpose: 'mua-de-ban' }));
  await goi(lines, chu());
  const ev = (await c.query("SELECT dedupe_key, octet_length(data::text) AS bytes, jsonb_array_length(data->'items') AS n FROM event_outbox WHERE subject = 'uifdemo.step:B1' ORDER BY dedupe_key")).rows;
  assert.deepEqual(ev.map((e) => Number(e.n)), [200, 200, 50]);
  assert.deepEqual(ev.map((e) => e.dedupe_key), ['item-step:uifdemo.step:B1:nhap_kho:0', 'item-step:uifdemo.step:B1:nhap_kho:1', 'item-step:uifdemo.step:B1:nhap_kho:2']);
  assert.deepEqual(await rows('uifdemo.step:B1'), { links: 1, versions: 1, events: 3 });
  const max = Math.max(...ev.map((e) => Number(e.bytes)));
  console.log(`# ĐO Q-UIF-11: sự kiện 200 mục = ${max} byte (${(max / 1024).toFixed(1)} KiB, ~${Math.round(max / 200)} byte / mục)`);
  assert.ok(max < 100 * 1024, `sự kiện 200 mục ${max} byte vượt 100 KiB — cần giảm trần mục`);
});
