// [2026-12-01 07:27 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2b — đối chiếu khoá kết nối bằng mã 4 số (kiểu "so số" của Bluetooth):
//   vector chung (kết quả tính bằng openssl, cài đặt độc lập) · hai bản cài cùng khoá ⇒ cùng mã · dán sai một ký tự ⇒ không khớp · đối chiếu cả chiều gửi và chiều nhận
//   · action: quyền settings:write, không mở cho trợ lý, bên gõ không nhận lại mã.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const V = JSON.parse(readFileSync(new URL('../../contracts/vectors/pair-check.vectors.json', import.meta.url), 'utf8'));
const url = await csdlMoi('oc_t_pair_check');
const { pairCheckCode, keyFingerprint } = await import('../dist/core/pair-check.js');
const PA = await import('../dist/core/pair-check-actions.js');
const S = await import('../dist/core/sync-inbound.js');
const P = await import('../dist/core/peer-delivery.js');
const { configureInstance } = await import('../dist/core/instance.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

test('vector chung: mã đối chiếu + vân tay khớp cài đặt độc lập (openssl), kể cả bí mật có dấu + emoji', () => {
  assert.ok(V.cases.length >= 5);
  for (const c of V.cases) assert.deepEqual([pairCheckCode(c.secret, c.keyId), keyFingerprint(c.secret)], [c.checkCode, c.fingerprint], `${c.secret} / ${c.keyId}`);
});

test('dán sai một ký tự ⇒ mã khác (bắt dán sai); cùng bí mật khác Key-Id ⇒ mã khác', () => {
  const s = 'khoa-ket-noi-cake-hrm-2026-12-01-abcdef';
  let same = 0;
  for (let i = 0; i < s.length; i++) for (const ch of 'xyz0') { const bad = s.slice(0, i) + ch + s.slice(i + 1); if (bad !== s && pairCheckCode(bad, 'k') === pairCheckCode(s, 'k')) same++; }
  assert.ok(same <= 1, `số lần trùng mã do dán sai: ${same}`); // xác suất trùng 1/10 000 mỗi lần
  assert.notEqual(pairCheckCode(s, 'k-a'), pairCheckCode(s, 'k-b'));
});

let t1;
before(async () => {
  if (!url) return;
  configureInstance('oc-cake');
  t1 = await themDonVi(url, 'pair-check');
  // khoá đã DÁN ở bản cài này cho kết nối với oc-hrm: chiều nhận (khoá đang hiệu lực + khoá cũ còn nhận khi xoay) và chiều gửi
  S.registerPeerSource({ instance: 'oc-hrm', on: ['hrm.nhan-vien.da-tao'], keys: async () => ({ active: { 'k-moi': 'khoa-moi-dan-dung', 'k-cu': 'khoa-cu-con-nhan' } }) });
  P.registerPeer({ instance: 'oc-hrm', url: 'http://127.0.0.1:9/api/v1/sync/inbound', on: ['cake.don.da-tao'], key: async () => ({ keyId: 'k-moi', secret: 'khoa-moi-dan-dung' }) });
});
after(async () => { await db.destroy(); });
const goi = (def, input, auth, extra = {}) => runAction(def, input, { auth, requestId: `r-pc-${Math.random()}`, ...extra });
const qtri = () => nguoi(t1, 1, 'documents:read', 'settings:write');

test('action: bên đọc thấy mã + vân tay từng khoá; bên gõ đúng mã ⇒ khớp (nêu Key-Id), sai ⇒ không khớp; không bao giờ trả mã cho bên gõ', { skip }, async () => {
  const code = (await goi(PA.pairCodeAction, { peer: 'oc-hrm' }, qtri())).data.keys;
  assert.deepEqual(code.map((k) => [k.keyId, k.direction]).sort(), [['k-cu', 'nhan'], ['k-moi', 'gui'], ['k-moi', 'nhan']]);
  const moi = code.find((k) => k.keyId === 'k-moi' && k.direction === 'gui');
  assert.deepEqual([moi.checkCode, moi.fingerprint], [pairCheckCode('khoa-moi-dan-dung', 'k-moi'), keyFingerprint('khoa-moi-dan-dung')]);
  // bên kia (oc-hrm) dán đúng khoá thì tính ra cùng mã: mô phỏng bằng chính hàm chung
  const ok = (await goi(PA.pairCheckAction, { peer: 'oc-hrm', code: pairCheckCode('khoa-moi-dan-dung', 'k-moi') }, qtri())).data;
  assert.deepEqual([ok.match, ok.keyId], [true, 'k-moi']);
  assert.ok(ok.keys.every((k) => !('checkCode' in k)), 'bên gõ không nhận lại mã');
  const dansai = pairCheckCode('khoa-moi-dan-dunG', 'k-moi'); // bên kia dán sai một ký tự
  const bad = (await goi(PA.pairCheckAction, { peer: 'oc-hrm', code: dansai === moi.checkCode ? '0000' : dansai }, qtri())).data;
  assert.deepEqual([bad.match, bad.keyId], [false, null]);
  assert.equal(await ma(goi(PA.pairCheckAction, { peer: 'oc-hrm', code: '12a4' }, qtri())), 'ZOD');
  assert.equal((await goi(PA.pairCodeAction, { peer: 'oc-chua-khai' }, qtri())).data.keys.length, 0, 'chưa khai kết nối ⇒ không có khoá');
});

test('action: chỉ settings:write; trợ lý không gọi được', { skip }, async () => {
  for (const [def, input] of [[PA.pairCodeAction, { peer: 'oc-hrm' }], [PA.pairCheckAction, { peer: 'oc-hrm', code: '1234' }]]) {
    assert.equal(await ma(goi(def, input, nguoi(t1, 2, 'documents:read'))), 'FORBIDDEN', def.id);
    assert.equal(await ma(goi(def, input, qtri(), { via: 'mcp:thu' })), 'FORBIDDEN', `${def.id} qua trợ lý`);
    assert.deepEqual([def.expose.mcp, def.expose.ai], [false, 'deny']);
  }
});
