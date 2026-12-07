// [2026-12-02 08:48 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 — đường HTTP màn Cài đặt (bizcity_settings@1 1.2 §2.4) trên Postgres thật, sổ thử ở gốc app tạm:
//   values chỉ khoá có valueType (không bao giờ khoá bí mật / lưu riêng), nhãn + nhóm, giá trị + nguồn, ghi được không theo quyền · set qua setSetting
//   (loại A cần lý do, quyền riêng của khoá, khuôn giá trị, trợ lý không ghi) · get theo bậc người (chính mình / người khác cần settings:write) · lịch sử
//   · khoá lõi bizcity.list.saved_views cho bộ lọc đã lưu (json, mọi app có ngay).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const root = mkdtempSync(path.join(tmpdir(), 'st-'));
mkdirSync(path.join(root, 'docs/contracts'), { recursive: true });
writeFileSync(path.join(root, 'docs/contracts/bizcity-settings.registry.json'), JSON.stringify({ settings: [
  { key: 'bizcity.thu.so', label: 'Số thử', owner: 'thu', scopes: ['tenant', 'user'], storage: 'setting_values', class: 'B', valueType: 'integer', default: '1', usedBy: [{ kind: 'form', ref: 'thu.form' }] },
  { key: 'bizcity.thu.loai_a', owner: 'thu', scopes: ['tenant'], storage: 'setting_values', class: 'A', valueType: 'enum(a|b)', default: 'a', permission: 'thu:quyen', basis: { doc: 'TT 99/2025', article: '5' } },
  { key: 'bizcity.thu.bi_mat', owner: 'thu', scopes: ['tenant'], storage: 'tenants.settings.biMat', class: 'B' },
  // [2026-12-02 09:54 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 overview — khoá tên kiểu bí mật CÓ valueType: không bao giờ lộ giá trị
  { key: 'bizcity.thu.api_key', owner: 'thu', scopes: ['tenant'], storage: 'setting_values', class: 'B', valueType: 'string', default: '' },
] }));
process.env.BIZCITY_APP_ROOT = root;

const url = await csdlMoi('oc_t_settings_actions');
const A = await import('../dist/core/settings-actions.js');
const U = await import('../dist/core/user-meta.js');
const M = await import('../dist/core/user-meta-actions.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

let t1;
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 'cai-dat');
  const c = new pg.Client({ connectionString: url }); await c.connect();
  for (const id of [1, 2, 3, 4, 9]) await c.query("INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, is_active) VALUES ($1, $2, $3, $3, 'x', 'staff', true)", [id, t1, `u${id}@st.vn`]);
  await c.end();
});
after(async () => { await db.destroy(); });
let k = 0;
const goi = (def, input, auth, via) => runAction(def, input, { auth, requestId: `r-st-${++k}`, idempotencyKey: `khoa-st-${String(k).padStart(4, '0')}`, ...(via ? { via } : {}) });
const doc = (id = 1) => nguoi(t1, id, 'documents:read');
const ql = (id = 9, ...p) => nguoi(t1, id, 'documents:read', 'settings:write', ...p);

test('khai action: ba đường đọc (đăng nhập), một đường ghi settings:write không cho trợ lý / MCP; đúng route chuẩn §2.4', () => {
  assert.deepEqual(A.SETTINGS_ACTIONS.map((a) => [a.id, a.permission, a.effect, a.expose.http.method, a.expose.http.path]), [
    ['core.settings.values', 'documents:read', 'read', 'GET', '/api/v1/settings/values'],
    ['core.settings.get', 'documents:read', 'read', 'GET', '/api/v1/settings/values/:key'],
    ['core.settings.history', 'documents:read', 'read', 'GET', '/api/v1/settings/values/:key/history'],
    ['core.settings.set', 'settings:write', 'write', 'PUT', '/api/v1/settings/values/:key'],
    ['core.settings.overview', 'documents:read', 'read', 'GET', '/api/v1/settings/overview'],
  ]);
  assert.deepEqual([A.settingsSetAction.expose.mcp, A.settingsSetAction.expose.ai, A.settingsSetAction.sideEffects], [false, 'deny', ['settings']]);
});

test('values: chỉ khoá có valueType, nhãn (thiếu ⇒ khoá), nhóm, mặc định + nguồn, căn cứ, nơi dùng, ghi được không theo quyền', { skip }, async () => {
  const r = (await goi(A.settingsValuesAction, {}, doc())).data;
  assert.deepEqual(r.items.map((x) => x.key), ['bizcity.thu.loai_a', 'bizcity.thu.so'], 'khoá bí mật / lưu riêng không hiện');
  const so = r.items.find((x) => x.key === 'bizcity.thu.so');
  assert.deepEqual([so.label, so.group, so.class, so.valueType, so.value, so.source, so.canWrite, so.usedBy], ['Số thử', 'thu', 'B', 'integer', 1, 'default', false, [{ kind: 'form', ref: 'thu.form' }]]);
  const a = r.items.find((x) => x.key === 'bizcity.thu.loai_a');
  assert.deepEqual([a.label, a.permission, a.basis, a.value], ['bizcity.thu.loai_a', 'thu:quyen', { doc: 'TT 99/2025', article: '5' }, 'a']);
  const q = (await goi(A.settingsValuesAction, {}, ql())).data.items;
  assert.deepEqual(q.map((x) => [x.key, x.canWrite]), [['bizcity.thu.loai_a', false], ['bizcity.thu.so', true]], 'loại A cần thêm quyền riêng của khoá');
  assert.equal((await goi(A.settingsValuesAction, {}, ql(9, 'thu:quyen'))).data.items[0].canWrite, true);
});

test('set: ghi phiên bản + trước / sau; loại A cần lý do và quyền riêng; sai khuôn; thiếu quyền / trợ lý ⇒ FORBIDDEN', { skip }, async () => {
  const r = await goi(A.settingsSetAction, { key: 'bizcity.thu.so', value: 5, reason: 'thử' }, ql());
  assert.deepEqual([r.data.value, r.data.before, r.data.source.scope, r.data.source.version], [5, 1, 'tenant', 1]);
  assert.ok(r.meta?.receipt?.evidenceId, 'có bằng chứng');
  assert.equal(await ma(goi(A.settingsSetAction, { key: 'bizcity.thu.so', value: 'năm' }, ql())), 'VALIDATION_ERROR');
  assert.equal(await ma(goi(A.settingsSetAction, { key: 'bizcity.thu.loai_a', value: 'b', reason: 'đổi chế độ' }, ql())), 'FORBIDDEN', 'thiếu quyền riêng thu:quyen');
  assert.equal(await ma(goi(A.settingsSetAction, { key: 'bizcity.thu.loai_a', value: 'b' }, ql(9, 'thu:quyen'))), 'VALIDATION_ERROR', 'loại A cần lý do');
  assert.equal((await goi(A.settingsSetAction, { key: 'bizcity.thu.loai_a', value: 'b', reason: 'đổi chế độ' }, ql(9, 'thu:quyen'))).data.value, 'b');
  assert.equal(await ma(goi(A.settingsSetAction, { key: 'bizcity.thu.so', value: 6 }, doc())), 'FORBIDDEN');
  assert.equal(await ma(goi(A.settingsSetAction, { key: 'bizcity.thu.so', value: 6 }, ql(), 'mcp:thu')), 'FORBIDDEN');
  assert.equal(await ma(goi(A.settingsSetAction, { key: 'bizcity.thu.bi_mat', value: 'x' }, ql())), 'VALIDATION_ERROR', 'khoá chưa có valueType không ghi qua đường chung');
  assert.equal((await goi(A.settingsValuesAction, {}, doc())).data.items.find((x) => x.key === 'bizcity.thu.so').value, 5);
});

test('get theo bậc người: chính mình thấy bản của mình; người khác thấy bản đơn vị; xem của người khác cần settings:write', { skip }, async () => {
  await goi(A.settingsSetAction, { key: 'bizcity.thu.so', value: 42, scope: 'user', scopeId: '1' }, ql());
  const mine = (await goi(A.settingsGetAction, { key: 'bizcity.thu.so' }, doc(1))).data;
  assert.deepEqual([mine.value, mine.source.scope, mine.source.scopeId], [42, 'user', '1']);
  assert.equal((await goi(A.settingsGetAction, { key: 'bizcity.thu.so' }, doc(2))).data.value, 5);
  assert.equal(await ma(goi(A.settingsGetAction, { key: 'bizcity.thu.so', userId: '1' }, doc(2))), 'FORBIDDEN');
  assert.equal((await goi(A.settingsGetAction, { key: 'bizcity.thu.so', userId: '1' }, ql())).data.value, 42);
  assert.equal(await ma(goi(A.settingsGetAction, { key: 'bizcity.thu.bi_mat' }, doc())), 'NOT_FOUND');
  assert.equal(await ma(goi(A.settingsGetAction, { key: 'bizcity.thu.khong_co' }, doc())), 'NOT_FOUND');
});

test('lịch sử: mọi phiên bản mới trước, có người, lý do, phạm vi; khoá không đọc được ⇒ NOT_FOUND', { skip }, async () => {
  const h = (await goi(A.settingsHistoryAction, { key: 'bizcity.thu.so' }, doc())).data.items;
  assert.deepEqual(h.map((x) => [x.scope, x.scopeId, x.value, x.by]), [['user', '1', 42, 'user:9'], ['tenant', '', 5, 'user:9']]);
  assert.equal(h[1].reason, 'thử');
  assert.equal(await ma(goi(A.settingsHistoryAction, { key: 'bizcity.thu.bi_mat' }, doc())), 'NOT_FOUND');
});

test('khoá lõi bizcity.list.saved_views: có sẵn (json), mọi người lưu / đọc bộ lọc của mình qua core.me.meta', { skip }, async () => {
  assert.deepEqual([U.SAVED_VIEWS_KEY, U.userMetaKeyOf(U.SAVED_VIEWS_KEY)?.type, U.userMetaKeyOf(U.SAVED_VIEWS_KEY)?.app], ['bizcity.list.saved_views', 'json', 'bizcity']);
  const v = { 'vidu.don': [{ name: 'Chờ duyệt', search: 'trang_thai=cho' }] };
  await goi(M.meMetaSetAction, { key: 'bizcity.list.saved_views', value: v }, doc(3));
  assert.deepEqual((await goi(M.meMetaListAction, { prefix: 'bizcity.list' }, doc(3))).data.values['bizcity.list.saved_views'], v);
  assert.deepEqual((await goi(M.meMetaListAction, { prefix: 'bizcity.list' }, doc(4))).data.values, {}, 'theo người');
});

// [2026-12-02 09:54 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 overview — tổng quan mọi khoá + sức khoẻ; khoá bí mật chỉ hiện trạng thái
test('khoá tên kiểu bí mật có valueType: không ở values, get / history ⇒ NOT_FOUND; ghi vẫn được (giá trị không bao giờ đọc ra)', { skip }, async () => {
  assert.equal(A.isSecretSettingKey('bizcity.thu.api_key'), true);
  assert.equal(A.isSecretSettingKey('bizcity.thu.token_ttl'), false, 'chỉ khi cả một đoạn của khoá là từ bí mật');
  await goi(A.settingsSetAction, { key: 'bizcity.thu.api_key', value: 'sk-thu-khong-duoc-lo' }, ql());
  assert.ok(!(await goi(A.settingsValuesAction, {}, doc())).data.items.some((x) => x.key === 'bizcity.thu.api_key'));
  assert.equal(await ma(goi(A.settingsGetAction, { key: 'bizcity.thu.api_key' }, doc())), 'NOT_FOUND');
  assert.equal(await ma(goi(A.settingsHistoryAction, { key: 'bizcity.thu.api_key' }, ql())), 'NOT_FOUND');
});

test('overview: mọi khoá của sổ; bí mật / chưa có valueType chỉ trạng thái; số phiên bản, đổi gần nhất, bản sắp hiệu lực, căn cứ, sức khoẻ', { skip }, async () => {
  const mai = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  await goi(A.settingsSetAction, { key: 'bizcity.thu.so', value: 7, validFrom: mai }, ql());
  const r = (await goi(A.settingsOverviewAction, {}, doc())).data;
  assert.deepEqual(r.items.map((x) => x.key), ['bizcity.thu.api_key', 'bizcity.thu.bi_mat', 'bizcity.thu.loai_a', 'bizcity.thu.so']);
  const by = Object.fromEntries(r.items.map((x) => [x.key, x]));
  assert.deepEqual([by['bizcity.thu.api_key'].secret, by['bizcity.thu.api_key'].current, by['bizcity.thu.api_key'].versions], [true, null, 1], 'có phiên bản nhưng không lộ giá trị');
  assert.ok(!JSON.stringify(r).includes('sk-thu-khong-duoc-lo'));
  assert.deepEqual([by['bizcity.thu.bi_mat'].versioned, by['bizcity.thu.bi_mat'].current, by['bizcity.thu.bi_mat'].storage], [false, null, 'tenants.settings.biMat']);
  const so = by['bizcity.thu.so'];
  assert.deepEqual([so.current.value, so.versions, so.upcoming?.validFrom, so.lastChange?.by, so.label, so.group], [5, 3, mai, 'user:9', 'Số thử', 'thu']);
  const a = by['bizcity.thu.loai_a'];
  assert.deepEqual([a.basisFrom, a.basis?.doc, a.current.value], ['registry', 'TT 99/2025', 'b']);
  assert.deepEqual([r.health.total, r.health.versioned, r.health.upcoming, r.health.missingBasis, r.health.recentDays], [4, 3, 1, 3, 30]);
  assert.equal(r.health.changedRecentlyClassA, 1);
  assert.ok(r.health.sealMissing === null || Number.isInteger(r.health.sealMissing));
});
