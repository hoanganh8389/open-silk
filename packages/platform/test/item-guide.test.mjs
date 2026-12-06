// [2026-12-06 01:20 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4d — VÍ DỤ CHẠY ĐƯỢC của docs/guides/ITEM-LIFECYCLE.md: ba mẫu dev app sao chép (hàng hoá có đảo · CCDC có người giữ · một dòng mua nhiều thẻ serial) trên PostgreSQL thật.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_item_guide');
const { runAction, defineAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');
const T = await import('../dist/core/item-types.js');
const R = await import('../dist/core/item-record.js');
const Q = await import('@bizcity/contracts');
const { clearPorts } = await import('../dist/core/ports.js');
const { newId } = await import('@bizcity/contracts');

/* ── MẪU (đây là đoạn dev app sao chép): action ghi của app = cổng TRƯỚC, bảng của app SAU, trong cùng giao dịch ── */
const stepAction = defineAction({
  id: 'guide.item.step', title: 'Ghi bước vòng đời (ví dụ)', permission: 'documents:write', effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ steps: z.array(z.any()) }), output: z.object({ to: z.array(z.string()) }), expose: {},
  async handler(ctx, { steps }) {
    const res = await R.recordItemSteps(ctx, steps);      // 1) cổng: kiểm khuôn, loại + phiên bản, năng lực, chuyển, định danh, liên kết chứng từ bước trước
    // 2) ... ở đây app ghi DÒNG của mình (bảng của app) — cùng giao dịch, SAU cổng
    return { to: res.map((r) => r.to) };
  },
});

let t1, c; let k = 0;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'gd-1'); c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { await c?.end(); await db.destroy(); });
beforeEach(() => { T.clearItemTypes(); clearPorts(); });
const ghi = (steps) => runAction(stepAction, { steps }, { auth: nguoi(t1, 1, 'documents:read', 'documents:write'), requestId: `r-gd-${++k}`, idempotencyKey: `gd-khoa-${String(k).padStart(5, '0')}` });
const prof = (id) => T.listItemProfiles().find((p) => p.id === id);
const reg = (id) => { const p = prof(id); T.defineItemType({ key: `std.${id}`, extends: id, capabilities: [...p.required], transitions: p.transitions.filter((x) => !x.optional).map((x) => x.id), keys: [...p.keys] }); };
const tr = (id, name) => prof(id).transitions.find((x) => x.id === name);
const mk = (profile, name, doc, prev, keys = {}) => { const t = tr(profile, name); return { typeKey: `std.${profile}`, typeVersion: 1, transition: name, fromState: t.from, doc, ...(prev ? { prev } : {}), keys: { item_id: ITEM, qty: '1', uom: 'cai', purpose: 'ban-le', ...keys } }; };
const ITEM = newId('item');

test('Mẫu 1 — hàng hoá: mua → nhập kho → tồn → bán, rồi KHÁCH TRẢ đảo bước bán (link reverses): bước cũ nguyên vẹn, bước mới nối về chứng từ bán', { skip }, async () => {
  reg('goods'); const loc = { location: 'KHO1' };
  assert.deepEqual((await ghi([mk('goods', 'mua', 'guide.po:P1', undefined, loc)])).data.to, ['ordered']);
  await ghi([mk('goods', 'nhap_kho', 'guide.gr:G1', 'guide.po:P1', loc)]);
  await ghi([mk('goods', 'ton_kho', 'guide.st:S1', 'guide.gr:G1', loc)]);
  await ghi([mk('goods', 'ban', 'guide.so:B1', 'guide.st:S1', loc)]);
  const back = (await ghi([mk('goods', 'khach_tra', 'guide.rt:R1', 'guide.so:B1', loc)])).data;
  assert.deepEqual(back.to, ['returned_inspect']);
  // đảo mà KHÔNG nói đảo chứng từ nào ⇒ bị chặn (trace được, R-STD-UIF-16)
  await assert.rejects(ghi([mk('goods', 'khach_tra', 'guide.rt:R2', undefined, loc)]), /thiếu prev/);
});

test('Mẫu 2 — CCDC có người giữ + serial: cấp phát rồi bàn giao; mặt hàng theo dõi serial mà thiếu serial ⇒ bị chặn; khoá không thuộc loại (lệnh sản xuất) ⇒ bị chặn', { skip }, async () => {
  reg('tool'); const base = { location: 'CN01', serial: 'SN-1' };
  await ghi([mk('tool', 'mua', 'guide.po:T1', undefined, base)]);
  await ghi([mk('tool', 'nhan', 'guide.gr:T1', 'guide.po:T1', base)]);
  await ghi([mk('tool', 'cap_phat', 'guide.is:T1', 'guide.gr:T1', { ...base, holder: 'NV-014' })]);
  assert.deepEqual((await ghi([mk('tool', 'ban_giao', 'guide.ho:T1', 'guide.is:T1', { ...base, holder: 'NV-022' })])).data.to, ['in_use']);
  const noSerial = { ...mk('tool', 'dieu_chuyen', 'guide.mv:T1', 'guide.ho:T1', { location: 'CN01', holder: 'NV-022' }), tracking: ['serial'] };
  await assert.rejects(ghi([noSerial]), /serial/i);
  await assert.rejects(ghi([mk('tool', 'dieu_chuyen', 'guide.mv:T2', 'guide.ho:T1', { ...base, production_order: 'LSX-1' })]), /production_order|không thuộc|lạ/i);
});

test('Mẫu 3 — một dòng mua 3 cái tách ba thẻ serial: tổng các phần PHẢI bằng tổng (assertQtyConserved); lệch thì app dừng trước khi ghi', () => {
  const ok = Q.itemStepKeysSchema.shape.qty; assert.ok(ok);
  const S = import.meta.resolve('@bizcity/contracts');
  return import('@bizcity/contracts').then((m) => {
    const good = m.assertQtyConserved('3', ['1', '1', '1']); assert.deepEqual([good.ok, good.sum, good.diff], [true, '3', '0']);
    const bad = m.assertQtyConserved('3', ['1', '1', '0.5']); assert.deepEqual([bad.ok, bad.sum, bad.diff], [false, '2.5', '0.5']);
    assert.ok(S);
  });
});

// [2026-12-06 01:32 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-4e — Mẫu 4: một dòng mua nhiều đơn vị, chia GIÁ TRỊ cho từng thẻ bằng `allocate` (R-MONEY-3, MỘT hàm; không tự viết "thẻ cuối nhận phần dư").
//   Lõi KHÔNG giữ tiền (UIF-R07): app chia bằng allocate rồi ghi vào bảng của mình; lõi chỉ giữ số lượng / định danh từng đơn vị. Phần dư (đơn vị nhỏ nhất) vào các thẻ ĐỨNG TRƯỚC.
test('Mẫu 4 — chia giá trị một dòng cho N thẻ bằng allocate: tổng khớp tuyệt đối, dư vào thẻ đứng trước; số lượng giữ bằng assertQtyConserved', async () => {
  const m = await import('@bizcity/contracts');
  const dong = m.allocate(10000000, [1, 1, 1]);                           // đồng, bước 1
  assert.deepEqual(dong, [3333334, 3333333, 3333333]); assert.equal(dong.reduce((a, b) => a + b, 0), 10000000);
  const xu = m.allocate(1000000000, [1, 1, 1]);                           // 10.000.000,00 tính bằng xu
  assert.deepEqual(xu, [333333334, 333333333, 333333333]); assert.equal(xu.reduce((a, b) => a + b, 0), 1000000000);
  assert.deepEqual(m.allocate(5000, [1]), [5000], 'một đơn vị nhận cả dòng (hành vi cũ giữ nguyên)');
  for (const n of [2, 3, 7, 11, 200]) { const p = m.allocate(99999999, Array(n).fill(1)); assert.equal(p.reduce((a, b) => a + b, 0), 99999999, `n=${n} bảo toàn`); assert.ok(Math.max(...p) - Math.min(...p) <= 1, `n=${n} chênh tối đa 1 đơn vị nhỏ nhất`); }
  assert.throws(() => m.allocate(100.5, [1, 1]), RangeError, 'tổng không nguyên bị từ chối, không đoán');
  const q = m.assertQtyConserved('3', ['1', '1', '1']); assert.equal(q.ok, true);
});
