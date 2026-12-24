// [2026-12-24 10:40 PM Johnny Chu - Chu Hoàng Anh] L1-C23 — câu từ chối nêu quyền còn thiếu; defineDuty kiểm khoá chữ ngay lúc khai (open-ketoan BL-30-HOI-TU-LANE-2 OS-H1, chỗ hở 10)
// Trước: action thiếu quyền ⇒ 403 "Bạn không có quyền truy cập chức năng này", không nói thiếu quyền gì (người dùng, quản trị không biết cấp quyền nào).
// Trước: defineDuty nhận titleKey sai khuôn; lỗi chỉ hiện lúc core.duty.check trả output (500 "Lỗi hệ thống"), không nói trường nào.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_l1c23');
const { defineAction, runAction } = await import('../dist/core/actions.js');
const { defineDuty, findDuty } = await import('../dist/core/workspace/registry.js');
const { db } = await import('../dist/db/client.js');

let t1;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'thu-l1c23'); });
after(async () => { await db.destroy(); });

const ghi = defineAction({
  id: 'thu.l1c23.ghi', title: 'Ghi thử', permission: 'documents:write', effect: 'write', idempotency: 'natural', sideEffects: ['documents'],
  input: z.object({}), output: z.object({ ok: z.boolean() }), expose: {}, async handler() { return { ok: true }; },
});

test('L1-C23: thiếu quyền của action ⇒ 403 nêu đúng quyền còn thiếu (câu và details.permission)', { skip }, async () => {
  const err = await runAction(ghi, {}, { auth: nguoi(t1, 2, 'documents:read'), requestId: 'req-l1c23' }).then(() => null, (e) => e);
  assert.ok(err, 'phải bị từ chối');
  assert.equal(err.code, 'FORBIDDEN');
  assert.equal(err.httpStatus, 403);
  assert.equal(err.details?.permission, 'documents:write');
  assert.equal(err.details?.action, 'thu.l1c23.ghi');
  assert.match(err.message, /documents:write/);
});

test('L1-C23: có quyền thì chạy bình thường', { skip }, async () => {
  assert.deepEqual((await runAction(ghi, {}, { auth: nguoi(t1, 1, 'documents:write'), requestId: 'req-l1c23-ok' })).data, { ok: true });
});

const duty = (type, titleKey) => ({
  type, ruleVersion: 1, titleKey, seatRole: 'owner', permission: 'documents:read', signPermission: 'documents:write',
  expected: async () => [], check: async () => ({ result: 'match', sources: [] }),
});

test('defineDuty: titleKey sai khuôn <module>:<khoá> ⇒ lỗi ngay lúc khai, nêu trường và giá trị', () => {
  for (const bad of ['thu.close-day', 'thu:close-day', 'Thu:dong_ngay', 'dong_ngay']) {
    assert.throws(() => defineDuty(duty('thu.l1c23-sai', bad)), (e) => e.message.includes('titleKey') && e.message.includes(bad), bad);
  }
  assert.equal(findDuty('thu.l1c23-sai'), undefined, 'khai sai không được đăng ký');
});

test('defineDuty: type sai khuôn <module>.<tên> ⇒ lỗi ngay lúc khai', () => {
  assert.throws(() => defineDuty(duty('thu', 'thu:dong_ngay')), /type/);
  assert.throws(() => defineDuty(duty('Thu.Dong', 'thu:dong_ngay')), /type/);
});

test('defineDuty: khai đúng khuôn thì đăng ký được', () => {
  defineDuty(duty('thu.l1c23-dung', 'thu:dong_ngay'));
  assert.ok(findDuty('thu.l1c23-dung'));
});
