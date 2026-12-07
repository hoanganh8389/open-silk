// [2026-12-01 10:55 PM Johnny Chu - Chu Hoàng Anh] S003-2 — tuỳ chọn cá nhân (≈ wp_usermeta) ở lõi, chạy thật:
//   sổ khoá chặn khai sai · kiểm giá trị theo từng kiểu · ctx.userMeta trong action của app ghi / đọc của CHÍNH người gọi · core.me.meta.* list / set / delete
//   · người khác / đơn vị khác không thấy · khoá API ⇒ UNAUTHORIZED · khoá chưa đăng ký / sai kiểu / quá 16 KB ⇒ VALIDATION · trợ lý không gọi được.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_user_meta');
const { registerUserMetaKeys, checkUserMetaValue, listUserMetaKeys } = await import('../dist/core/user-meta.js');
const UM = await import('../dist/core/user-meta-actions.js');
const { defineAction, runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

registerUserMetaKeys('thu', [
  { key: 'thu.ds.cot', label: 'Cột hiện', type: 'string[]' },
  { key: 'thu.ds.loc', label: 'Bộ lọc đã lưu', type: 'json' },
  { key: 'thu.in.kho', label: 'Khổ giấy', type: 'enum', values: ['a4', 'a5', 'k80'] },
  { key: 'thu.ds.trang', label: 'Số dòng mỗi trang', type: 'int' },
]);

test('sổ khoá: sai tiền tố app, sai khuôn, enum rỗng, khoá của app khác ⇒ chặn lúc nạp', () => {
  assert.throws(() => registerUserMetaKeys('thu', [{ key: 'kho.ds.cot', label: 'x', type: 'string' }]), /phải bắt đầu bằng "thu\."/);
  assert.throws(() => registerUserMetaKeys('thu', [{ key: 'thu', label: 'x', type: 'string' }]), /sai khuôn/);
  assert.throws(() => registerUserMetaKeys('thu', [{ key: 'thu.x.y', label: 'x', type: 'enum', values: [] }]), /enum cần values/);
  assert.throws(() => registerUserMetaKeys('khac', [{ key: 'thu.ds.cot', label: 'x', type: 'string' }]), /phải bắt đầu bằng "khac\."/);
  assert.ok(listUserMetaKeys().some((k) => k.key === 'thu.in.kho' && k.app === 'thu'));
});

test('kiểm giá trị theo từng kiểu (hàm thuần)', () => {
  const d = (type, values) => ({ key: 'k', label: 'Ô', type, values });
  const ok = [['string', 'a'], ['text', 'dòng 1\ndòng 2'], ['int', 20], ['bool', false], ['date', '2026-02-28'], ['enum', 'a4', ['a4']], ['string[]', ['a', 'b']], ['json', { a: 1 }], ['json', [1]]];
  for (const [t, v, vs] of ok) assert.equal(checkUserMetaValue(d(t, vs), v), null, `${t} ${JSON.stringify(v)}`);
  const bad = [['string', 'a\nb'], ['string', 'x'.repeat(501)], ['int', 1.5], ['int', '20'], ['bool', 'true'], ['date', '2026-02-30'], ['date', '2026-2-1'], ['enum', 'a3', ['a4']], ['string[]', [1]], ['json', 'chuỗi'], ['json', null]];
  for (const [t, v, vs] of bad) assert.notEqual(checkUserMetaValue(d(t, vs), v), null, `${t} ${JSON.stringify(v)} phải sai`);
  assert.match(checkUserMetaValue(d('text'), 'x'.repeat(17_000)), /quá 16384 byte/);
});

let t1, t2, c;
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 'um-1'); t2 = await themDonVi(url, 'um-2');
  c = new pg.Client({ connectionString: url }); await c.connect();
  for (const [id, t] of [[901, t1], [902, t1], [903, t2]]) await c.query("INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, is_active) VALUES ($1, $2, $3, $3, 'x', 'staff', true)", [id, t, `u${id}@um.vn`]);
});
after(async () => { await c?.end(); await db.destroy(); });
let k = 0;
const goi = (def, input, auth, extra = {}) => runAction(def, input, { auth, requestId: `r-um-${++k}`, ...extra });
const u = (t, id) => nguoi(t, id, 'documents:read');

// action của app dùng ctx.userMeta (đường mà app sẽ dùng thật)
const nhoTrang = defineAction({
  id: 'thu.ds.nho-trang', title: 'Nhớ số dòng', permission: 'documents:read', effect: 'write', idempotency: 'natural', sideEffects: ['settings'],
  input: z.object({ n: z.number().int() }), output: z.object({ truoc: z.unknown(), sau: z.unknown() }), expose: { mcp: false, ai: 'deny' },
  async handler(ctx, { n }) { const truoc = await ctx.userMeta.get('thu.ds.trang'); await ctx.userMeta.set('thu.ds.trang', n); return { truoc: truoc ?? null, sau: await ctx.userMeta.get('thu.ds.trang') }; },
});

test('ctx.userMeta trong action của app: ghi / đọc của chính người gọi', { skip }, async () => {
  assert.deepEqual((await goi(nhoTrang, { n: 50 }, u(t1, 901))).data, { truoc: null, sau: 50 });
  assert.deepEqual((await goi(nhoTrang, { n: 100 }, u(t1, 901))).data, { truoc: 50, sau: 100 });
  assert.deepEqual((await goi(nhoTrang, { n: 20 }, u(t1, 902))).data, { truoc: null, sau: 20 }, 'người khác: giá trị riêng');
  assert.equal(await ma(goi(nhoTrang, { n: 1 }, { ...u(t1, 901), kind: 'apikey', actor: 'apikey:k1' })), 'UNAUTHORIZED', 'khoá API không có tuỳ chọn cá nhân');
});

test('core.me.meta.*: list / set / delete; người khác và đơn vị khác không thấy; lỗi rõ', { skip }, async () => {
  await goi(UM.meMetaSetAction, { key: 'thu.ds.cot', value: ['ma', 'ten'] }, u(t1, 901));
  await goi(UM.meMetaSetAction, { key: 'thu.ds.loc', value: { trang_thai: 'mo' } }, u(t1, 901));
  await goi(UM.meMetaSetAction, { key: 'thu.ds.cot', value: ['ma', 'ten', 'gia'] }, u(t1, 901)); // ghi đè
  assert.deepEqual((await goi(UM.meMetaListAction, { prefix: 'thu.ds' }, u(t1, 901))).data.values, { 'thu.ds.cot': ['ma', 'ten', 'gia'], 'thu.ds.loc': { trang_thai: 'mo' }, 'thu.ds.trang': 100 });
  assert.deepEqual((await goi(UM.meMetaListAction, {}, u(t1, 902))).data.values, { 'thu.ds.trang': 20 }, 'người khác chỉ thấy của mình');
  assert.deepEqual((await goi(UM.meMetaListAction, {}, u(t2, 903))).data.values, {}, 'đơn vị khác không thấy');
  assert.deepEqual((await goi(UM.meMetaDeleteAction, { key: 'thu.ds.loc' }, u(t1, 901))).data, { key: 'thu.ds.loc', deleted: true });
  assert.deepEqual((await goi(UM.meMetaDeleteAction, { key: 'thu.ds.loc' }, u(t1, 901))).data, { key: 'thu.ds.loc', deleted: false });
  assert.equal(await ma(goi(UM.meMetaSetAction, { key: 'thu.chua.khai', value: 1 }, u(t1, 901))), 'VALIDATION_ERROR', 'khoá chưa đăng ký');
  assert.equal(await ma(goi(UM.meMetaSetAction, { key: 'thu.in.kho', value: 'a3' }, u(t1, 901))), 'VALIDATION_ERROR', 'enum ngoài danh sách');
  assert.equal(await ma(goi(UM.meMetaSetAction, { key: 'thu.ds.loc', value: { x: 'y'.repeat(17_000) } }, u(t1, 901))), 'VALIDATION_ERROR', 'quá 16 KB');
  assert.equal(await ma(goi(UM.meMetaListAction, {}, { tenantId: t1, actor: 'public', kind: 'public', permissions: new Set() })), 'FORBIDDEN', 'chưa đăng nhập ⇒ chặn ở cổng quyền');
  assert.equal(await ma(goi(UM.meMetaSetAction, { key: 'thu.ds.cot', value: [] }, u(t1, 901), { via: 'mcp:thu' })), 'FORBIDDEN', 'trợ lý không ghi tuỳ chọn của người');
  const r = (await c.query("SELECT key, updated_by FROM user_meta_values WHERE tenant_id = $1 AND user_id = 901 ORDER BY key", [t1])).rows;
  assert.deepEqual(r, [{ key: 'thu.ds.cot', updated_by: 'user:901' }, { key: 'thu.ds.trang', updated_by: 'user:901' }]);
});
