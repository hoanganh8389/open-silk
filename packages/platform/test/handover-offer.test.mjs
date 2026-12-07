// [2026-12-01 05:52 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2 — mã ghép 4 số + bắt tay chuyển chủ: chạy vector chung (packages/contracts/vectors/handover-offer.vectors.json)
//   và mô hình docs/models/bat-tay-chuyen-chu.model.mjs: hai biến thể duyệt HẾT trạng thái giữ mọi bất biến; các trạng thái quan trọng thật sự TỚI ĐƯỢC
//   (không giữ bất biến một cách rỗng); biến thể bỏ kiểm mã bị bắt kèm vết.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const C = await import('@bizcity/contracts');
const V = JSON.parse(readFileSync(new URL('../../contracts/vectors/handover-offer.vectors.json', import.meta.url), 'utf8'));
const { explore } = await import('../../../tools/kiem-mo-hinh.mjs');
const M = (await import('../../../docs/models/bat-tay-chuyen-chu.model.mjs')).default;

test('vector chung: mã ghép, bên giao, bên nhận', () => {
  for (const c of V.pairing.cases) assert.deepEqual(C.decidePairingAttempt(c.state, c.input), c.expect, c.name);
  for (const c of V.giver.cases) assert.deepEqual(C.decideGiverOffer(c.offer, c.event), c.expect, c.name);
  for (const c of V.receiver.cases) assert.deepEqual(C.decideReceiverOffer(c.offer ?? undefined, c.event), c.expect, c.name);
  assert.ok(V.pairing.cases.length + V.giver.cases.length + V.receiver.cases.length >= 30);
  assert.deepEqual([C.PAIRING.digits, C.PAIRING.ttlMs, C.PAIRING.maxAttempts], [4, 600000, 5]);
  assert.ok(C.PAIRING_CODE_RE.test('0429') && !C.PAIRING_CODE_RE.test('429') && !C.PAIRING_CODE_RE.test('04a9'));
});

/** BFS riêng để biết các trạng thái nào tới được (explore chỉ trả số đếm). */
function reach(variant, pred, cap = 200_000) {
  const seen = new Set(); const q = [...M.init(variant)];
  for (const s of q) seen.add(JSON.stringify(s));
  for (let i = 0; i < q.length && seen.size < cap; i++) {
    if (pred(q[i])) return true;
    for (const { state } of M.next(q[i], variant)) { const k = JSON.stringify(state); if (!seen.has(k)) { seen.add(k); q.push(state); } }
  }
  return false;
}

test('mô hình bắt tay: mac_dinh (sai thứ tự, giao lặp, mời lại) và khoa_ma (năm lần sai) giữ mọi bất biến', async () => {
  for (const v of ['mac_dinh', 'khoa_ma']) {
    const r = await explore(M, M.variants[v]);
    assert.equal(r.violation, undefined, `${v}: ${r.violation?.invariant} — ${r.violation?.reason}`);
    assert.ok(r.states > 10_000, v);
  }
});

test('mô hình bắt tay: các trạng thái quan trọng tới được (bất biến không giữ một cách rỗng)', () => {
  const d = M.variants.mac_dinh, k = M.variants.khoa_ma;
  assert.ok(reach(d, (s) => s.a.state === 'replica' && s.ko?.status === 'accepted'), 'chuyển chủ trọn vẹn');
  assert.ok(reach(d, (s) => s.ao?.status === 'declined'), 'bên nhận từ chối');
  assert.ok(reach(d, (s) => s.ao?.id === 'o2' && s.ko?.status === 'accepted'), 'huỷ rồi mời lại thành công');
  assert.ok(reach(k, (s) => s.ao?.status === 'locked' && s.ko?.status === 'code_dead'), 'năm lần sai ⇒ khoá ở cả hai bên');
  assert.ok(reach(k, (s) => s.ao?.status === 'open' && s.ao.code.attempts === 0 && s.consents === 6), 'cấp mã mới sau khi khoá');
});

test('kiểm ngược: bên mời bỏ qua kiểm mã ⇒ mô hình bắt "xác nhận cần mã đúng"', async () => {
  const r = await explore(M, M.variants.bo_qua_ma);
  assert.equal(r.violation?.invariant, 'xác nhận cần mã đúng');
  assert.deepEqual(r.violation.trace.map((t) => t.action), ['khởi đầu', 'A.moi(o1)', 'K.nhan(offered,o1)', 'K.dongY(sai)', 'A.nhan(consent#1,sai)']);
});
