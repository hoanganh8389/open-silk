// [2026-12-01 05:38 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-03 — STD-EVD-5: def.evidenceInput 'full' | 'hash' | 'none'; bằng chứng của action có dữ liệu cá nhân không chứa chuỗi đầu vào.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_bang_chung_vao');
const { runAction, defineAction, requestHash } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

let t, c;
before(async () => { if (!url) return; t = await themDonVi(url, 'bc-vao'); c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { await c?.end(); await db.destroy(); });
const ghi = () => nguoi(t, 1, 'documents:read', 'documents:write');

// Đầu vào có dữ liệu cá nhân: mã xác minh, số điện thoại, nội dung tin.
const PII = { otp: '482913', phone: '0912345678', message: 'Chào chị Lan, đơn của chị đã giao', id: 'tin-1' };
const PII_CHUOI = ['482913', '0912345678', 'Chào chị Lan'];

const tao = (mode, hong = false) => defineAction({
  id: `thu.tin.${mode}${hong ? '-hong' : ''}`, title: `Gửi tin (${mode})`, permission: 'documents:write', effect: 'write', idempotency: 'required', sideEffects: ['documents'], expose: {},
  ...(mode === 'mac-dinh' ? {} : { evidenceInput: mode }),
  input: z.object({ otp: z.string(), phone: z.string(), message: z.string(), id: z.string() }), output: z.object({ id: z.string() }),
  async handler(ctx, input) { ctx.evidence.note('kenh', 'zalo'); if (hong) throw new Error('gửi tin hỏng'); return { id: input.id }; },
});

let k = 0;
const chay = (def) => runAction(def, PII, { auth: ghi(), requestId: `r-l03-${++k}`, idempotencyKey: `l03-bang-chung-${String(k).padStart(6, '0')}` });
const bangChung = async (action) => (await c.query('SELECT object_id, result_ok, after_data FROM audit_logs WHERE action = $1 ORDER BY id DESC LIMIT 1', [action])).rows[0];
const khongChuaPii = (after, nhan) => { const s = JSON.stringify(after); for (const p of PII_CHUOI) assert.ok(!s.includes(p), `${nhan}: bằng chứng còn "${p}"`); };

test('L-03 mặc định (không khai) giữ như cũ: bằng chứng có nguyên đầu vào', { skip }, async () => {
  await chay(tao('mac-dinh'));
  const ev = await bangChung('thu.tin.mac-dinh');
  assert.deepEqual(ev.after_data.input, PII);
  assert.equal(ev.after_data.notes.kenh, 'zalo');
});

test("L-03 evidenceInput 'full' = như mặc định", { skip }, async () => {
  await chay(tao('full'));
  assert.deepEqual((await bangChung('thu.tin.full')).after_data.input, PII);
});

test("L-03 evidenceInput 'hash': chỉ còn chỗ giữ băm (cùng băm với inputHash), không còn chuỗi đầu vào; ghi chú và đối tượng giữ nguyên", { skip }, async () => {
  await chay(tao('hash'));
  const ev = await bangChung('thu.tin.hash');
  assert.deepEqual(ev.after_data.input, { ref: `in:sha256:${requestHash(PII)}` });
  assert.equal(ev.after_data.notes.kenh, 'zalo');
  assert.equal(ev.object_id, 'tin-1');
  khongChuaPii(ev.after_data, 'hash');
});

test("L-03 evidenceInput 'none': bỏ hẳn đầu vào", { skip }, async () => {
  await chay(tao('none'));
  const ev = await bangChung('thu.tin.none');
  assert.ok(!('input' in ev.after_data));
  assert.equal(ev.after_data.notes.kenh, 'zalo');
  khongChuaPii(ev.after_data, 'none');
});

test("L-03 nhánh lỗi (bằng chứng result_ok = false) cũng theo evidenceInput", { skip }, async () => {
  await assert.rejects(chay(tao('hash', true)), /gửi tin hỏng/);
  const ev = await bangChung('thu.tin.hash-hong');
  assert.equal(ev.result_ok, false);
  assert.deepEqual(ev.after_data.input, { ref: `in:sha256:${requestHash(PII)}` });
  assert.equal(ev.after_data.message, 'gửi tin hỏng');
  khongChuaPii(ev.after_data, 'hash lỗi');
  await assert.rejects(chay(tao('none', true)), /gửi tin hỏng/);
  const ev2 = await bangChung('thu.tin.none-hong');
  assert.ok(!('input' in ev2.after_data));
  khongChuaPii(ev2.after_data, 'none lỗi');
});
