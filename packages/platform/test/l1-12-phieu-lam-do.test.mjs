// [2026-12-21 11:46 AM Johnny Chu - Chu Hoàng Anh] L1-12 (ADR-0023) — phiếu làm dở lưu trên máy chủ theo người (FR68–FR72, FR75, FR82); L1-C13: phiếu làm dở không đọc được từ đơn vị khác hoặc người khác, không xuất hiện trong bảng sổ.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_l112');
if (url) {
  const c0 = new pg.Client({ connectionString: url }); await c0.connect();
  try { await c0.query(readFileSync(new URL('./golden/0001_golden.sql', import.meta.url), 'utf8')); } finally { await c0.end(); }
}
const { runAction } = await import('../dist/core/actions.js');
const D = await import('../dist/core/draft-actions.js');
const { registerRoles } = await import('../dist/core/roles.js');
const { db } = await import('../dist/db/client.js');
registerRoles('thu-l112', [
  { key: 'staff', label: 'Nhân viên', permissions: ['documents:read', 'documents:write'] },
  { key: 'viewer', label: 'Người xem', permissions: ['documents:read'] },
]);

let t1, t2, c;
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 'l112-a'); t2 = await themDonVi(url, 'l112-b'); c = new pg.Client({ connectionString: url }); await c.connect();
  const role = { 1: 'staff', 2: 'staff', 3: 'staff', 4: 'viewer', 5: 'viewer', 6: 'viewer' };
  for (let id = 1; id <= 6; id++) await c.query("INSERT INTO users (id, tenant_id, email, full_name, password_hash, role) VALUES ($1,$2,$3,$3,'x',$4)", [id, t1, `u${id}@l112.vn`, role[id]]);
  await c.query("INSERT INTO users (id, tenant_id, email, full_name, password_hash, role) VALUES (11, $1, 'u1@l112b.vn', 'u1@l112b.vn', 'x', 'staff')", [t2]);
  const ura = (u, scopeId) => c.query("INSERT INTO user_role_assignments (tenant_id, user_id, role, scope_type, scope_id, reason, granted_by) VALUES ($1,$2,'staff','branch',$3,'thử L1-12','user:1')", [t1, u, scopeId]);
  await ura(5, 8); await ura(6, 7); // user 5 chỉ ở chi nhánh 8; user 6 ở chi nhánh 7
});
after(async () => { await c?.end(); await db.destroy(); });
let k = 0;
const goi = (def, input, auth) => runAction(def, input, { auth, requestId: `r-l112-${++k}`, idempotencyKey: `l112-khoa-${String(k).padStart(4, '0')}` });
const ai = (id, t = t1) => nguoi(t, id, 'documents:read', 'documents:write');
const luu = (id, extra = {}, t = t1) => goi(D.draftSaveAction, { docType: 'kho.chuyen-kho', title: 'Chuyển kho CN7 → CN8', payload: { lines: [{ item: 'HH01', qty: 100 }] }, branchId: '7', ...extra }, ai(id, t));
let A;

test('lưu rồi mở lại đúng nội dung; danh sách chỉ có đầu phiếu, không có nội dung', { skip }, async () => {
  A = (await luu(1, { baseRev: 'r5' })).data;
  assert.equal(A.status, 'draft'); assert.equal(A.version, 1); assert.equal(A.branchId, '7');
  const mine = (await goi(D.draftMineAction, {}, ai(1))).data;
  assert.deepEqual(mine.drafts.map((d) => d.title), ['Chuyển kho CN7 → CN8']);
  assert.equal('payload' in mine.drafts[0], false);
  const got = (await goi(D.draftGetAction, { id: A.id }, ai(1))).data;
  assert.deepEqual(got.draft.payload, { lines: [{ item: 'HH01', qty: 100 }] });
  assert.equal(got.sourceChanged, false);
});

test('L1-C13 người khác và đơn vị khác không thấy, không mở, không xoá được', { skip }, async () => {
  assert.deepEqual((await goi(D.draftMineAction, {}, ai(2))).data, { drafts: [], incoming: [] });
  assert.deepEqual((await goi(D.draftMineAction, {}, ai(11, t2))).data, { drafts: [], incoming: [] }, 'đơn vị khác, cùng mã người dùng');
  assert.equal(await ma(goi(D.draftGetAction, { id: A.id }, ai(2))), 'NOT_FOUND');
  assert.equal(await ma(goi(D.draftGetAction, { id: A.id }, ai(11, t2))), 'NOT_FOUND');
  assert.equal(await ma(goi(D.draftDiscardAction, { id: A.id }, ai(2))), 'NOT_FOUND');
  assert.equal(await ma(luu(2, { id: A.id, expectedVersion: 1 })), 'NOT_FOUND', 'không ghi đè phiếu của người khác');
});

test('L1-C13 phiếu làm dở không sinh chứng từ: không số, không dòng ở bảng sổ', { skip }, async () => {
  assert.equal((await c.query('SELECT count(*)::int n FROM business_documents WHERE tenant_id = $1', [t1])).rows[0].n, 0);
  assert.equal((await c.query('SELECT count(*)::int n FROM document_drafts WHERE tenant_id = $1', [t1])).rows[0].n, 1);
});

test('FR68 đổi ghế / nơi không đổi nơi của phiếu; FR70 mở ở máy khác cùng nội dung', { skip }, async () => {
  assert.equal(await ma(luu(1, { id: A.id, expectedVersion: 1, branchId: '8' })), 'VALIDATION_ERROR');
  assert.equal(await ma(luu(1, { id: A.id, expectedVersion: 1, docType: 'kho.nhap-kho' })), 'VALIDATION_ERROR');
  const B = (await luu(1, { id: A.id, expectedVersion: 1, payload: { lines: [{ item: 'HH01', qty: 98 }] } })).data;
  assert.equal(B.version, 2);
  assert.equal((await goi(D.draftGetAction, { id: A.id }, ai(1))).data.draft.payload.lines[0].qty, 98);
});

test('hai máy cùng sửa: bản cũ bị từ chối, thiếu phiên bản thì không cho ghi đè', { skip }, async () => {
  assert.equal(await ma(luu(1, { id: A.id, expectedVersion: 1 })), 'CONFLICT');
  assert.equal(await ma(luu(1, { id: A.id })), 'VALIDATION_ERROR');
});

test('FR71 chứng từ gốc đã đổi thì báo để so sánh', { skip }, async () => {
  assert.equal((await goi(D.draftGetAction, { id: A.id, currentRev: 'r5' }, ai(1))).data.sourceChanged, false);
  assert.equal((await goi(D.draftGetAction, { id: A.id, currentRev: 'r6' }, ai(1))).data.sourceChanged, true);
});

// [2026-12-25 07:52 PM Johnny Chu - Chu Hoàng Anh] YC-L1-BL24-3 — danh sách người nhận đã lọc theo quyền ở nơi của phiếu (UAT82); cùng kết quả với phép kiểm của bàn giao
test('YC-L1-BL24-3 người nhận: chỉ người làm được bước ở nơi của phiếu, không có chủ phiếu, không có đơn vị khác', { skip }, async () => {
  const cand = (input, who = 1) => goi(D.draftCandidatesAction, { id: A.id, permission: 'documents:write', ...input }, ai(who));
  const ids = async (input = {}) => (await cand(input)).data.items.map((x) => x.id).sort();
  assert.deepEqual(await ids(), ['2', '3', '6'], 'người 4 chỉ xem, người 5 có quyền ở chi nhánh 8 không phải 7, người 11 ở đơn vị khác');
  assert.deepEqual((await cand({})).data.items.find((x) => x.id === '6'), { id: '6', name: 'u6@l112.vn' }, 'chỉ id và tên');
  assert.deepEqual(await ids({ permission: 'documents:read' }), ['2', '3', '4', '5', '6'], 'quyền xem: ai trong đơn vị cũng có');
  assert.deepEqual(await ids({ q: 'u6' }), ['6']);
  assert.deepEqual(await ids({ q: '%' }), [], 'ký tự đại diện trong ô tìm là chữ thường');
  const mot = (await cand({ limit: 1 })).data;
  assert.equal(mot.items.length, 1); assert.equal(mot.truncated, true);
  assert.equal((await cand({})).data.truncated, false);
  assert.equal(await ma(cand({}, 2)), 'NOT_FOUND', 'người không phải chủ phiếu');
  assert.equal(await ma(goi(D.draftCandidatesAction, { id: A.id, permission: 'documents:write' }, ai(11, t2))), 'NOT_FOUND', 'đơn vị khác');
});

test('FR82 bàn giao: chỉ cho người làm được bước đó ở nơi của phiếu; người nhận bấm nhận thì phiếu mới chuyển', { skip }, async () => {
  const h = (to, permission = 'documents:write') => goi(D.draftHandoverAction, { id: A.id, to, permission }, ai(1));
  assert.equal(await ma(h('1')), 'VALIDATION_ERROR', 'không giao cho chính mình');
  assert.equal(await ma(h('4')), 'VALIDATION_ERROR', 'người chỉ xem');
  assert.equal(await ma(h('5')), 'VALIDATION_ERROR', 'có quyền ở chi nhánh 8, không phải 7');
  assert.equal(await ma(h('999')), 'VALIDATION_ERROR', 'người lạ');
  assert.equal((await h('6')).data.status, 'handover');
  // trước khi nhận: người nhận thấy ở "đến tôi" và đọc được; chủ cũ vẫn là chủ
  assert.deepEqual((await goi(D.draftMineAction, {}, ai(6))).data.incoming.map((d) => d.id), [A.id]);
  assert.equal((await goi(D.draftGetAction, { id: A.id }, ai(6))).data.draft.id, A.id);
  assert.equal((await goi(D.draftMineAction, {}, ai(1))).data.drafts.length, 1);
  assert.equal(await ma(goi(D.draftGetAction, { id: A.id }, ai(2))), 'NOT_FOUND');
  assert.equal(await ma(goi(D.draftAcceptAction, { id: A.id }, ai(2))), 'NOT_FOUND', 'người khác không nhận được');
  const got = (await goi(D.draftAcceptAction, { id: A.id }, ai(6))).data;
  assert.equal(got.status, 'draft');
  assert.deepEqual((await goi(D.draftMineAction, {}, ai(6))).data.drafts.map((d) => d.id), [A.id]);
  assert.equal(await ma(goi(D.draftGetAction, { id: A.id }, ai(1))), 'NOT_FOUND', 'chủ cũ không còn thấy');
  assert.equal(await ma(goi(D.draftAcceptAction, { id: A.id }, ai(6))), 'CONFLICT', 'đã nhận rồi');
});

test('giới hạn: nội dung ≤ 256 KB, mỗi người ≤ 50 phiếu dở; huỷ phiếu thì hết', { skip }, async () => {
  assert.equal(await ma(luu(3, { payload: { big: 'x'.repeat(262_200) } })), 'VALIDATION_ERROR');
  for (let i = 0; i < 50; i++) await luu(3, { title: `P${i}` });
  assert.equal(await ma(luu(3, { title: 'P51' })), 'CONFLICT');
  const first = (await goi(D.draftMineAction, {}, ai(3))).data.drafts[0];
  assert.equal((await goi(D.draftDiscardAction, { id: first.id }, ai(3))).data.discarded, true);
  assert.equal(await ma(goi(D.draftGetAction, { id: first.id }, ai(3))), 'NOT_FOUND');
  await luu(3, { title: 'P51' });
});
