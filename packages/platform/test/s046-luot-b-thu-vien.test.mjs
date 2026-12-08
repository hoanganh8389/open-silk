// [2026-12-08 07:40 PM Johnny Chu - Chu Hoàng Anh] S046-13 — lượt B app mỏng: libraryActions(o) giữ đúng 13 mã / đường của open-ketoan, phần theo app đi qua tuỳ chọn
//   (quyền đọc / ghi, nguồn module, thư viện căn cứ); kết luận module (moduleVerdict) chép nguyên bộ ca của open-ketoan; đọc / kiểm / cấu hình / đề xuất trên Postgres thật.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

// Gốc app tạm có hai thư viện: một danh mục mã + một thư viện căn cứ. Đặt TRƯỚC mọi import dist (appRoot đọc một lần).
const ROOT = mkdtempSync(join(tmpdir(), 'oc-s046b-'));
process.env.BIZCITY_APP_ROOT = ROOT;
process.env.DATA_DIR = join(ROOT, 'data');
const url = await csdlMoi('oc_t_s046_luot_b_tv');
const { hashItems } = await import('../dist/core/libraries/engine.js');
const lib = (id, items, extra = {}) => {
  const body = {
    contract: 'bizcity_library@1', id, kind: 'code-list', title: `Thư viện ${id}`, description: 'thử', version: '1.0.0', released: '2026-12-01',
    contentHash: hashItems(items), owner: 'thử', sources: [{ title: 'thử', kind: 'internal' }], itemSchema: { type: 'object' },
    selector: { value: 'code', label: 'name', search: ['code', 'name'] }, changelog: [{ version: '1.0.0', date: '2026-12-01', hash: hashItems(items), notes: 'đầu' }], items, ...extra,
  };
  mkdirSync(join(ROOT, 'libraries', id), { recursive: true });
  writeFileSync(join(ROOT, 'libraries', id, 'library.json'), JSON.stringify(body));
};
lib('thu.mau', [
  { code: 'A1', name: 'Mục A1', aliases: ['a-mot'], status: 'active', since: '2026-01-01', verified: true },
  { code: 'B2', name: 'Mục B2', status: 'deprecated', since: '2026-01-01', verified: false, replacedBy: 'A1' },
], { optional: true });
lib('thu.can-cu', [{ code: 'CC-1', name: 'Căn cứ 1', aliases: ['cc1'], status: 'active', since: '2026-01-01', verified: true }]);

const { libraryActions, moduleVerdict} = await import('../dist/core/library-actions.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

// Hợp đồng open-ketoan (apps/api/src/modules/system/libraries.routes.ts trên main 08/12) với quyền app truyền vào.
const R = 'catalog:read', W = 'catalog:write', S = 'settings:write';
const HOP_DONG = [
  ['core.library.list', 'GET', '/api/v1/libraries', R], ['core.library.get', 'GET', '/api/v1/libraries/:id', R],
  ['core.library.items', 'GET', '/api/v1/libraries/:id/items', R], ['core.library.validate', 'POST', '/api/v1/libraries/:id/validate', R],
  ['core.library.usage', 'GET', '/api/v1/libraries/usage', R], ['core.library.modules', 'GET', '/api/v1/libraries/modules', R],
  ['core.library.attest', 'POST', '/api/v1/libraries/:id/attest', S], ['core.library.attestations', 'GET', '/api/v1/libraries/:id/attestations', R],
  ['core.library.config', 'GET', '/api/v1/libraries/:id/config', R], ['core.library.configure', 'POST', '/api/v1/libraries/:id/config', S],
  ['core.library.propose', 'POST', '/api/v1/libraries/:id/proposals', W], ['core.library.proposals', 'GET', '/api/v1/libraries/proposals', R],
  ['core.library.proposal.update', 'POST', '/api/v1/libraries/proposals/:pid/status', W],
];
const A = libraryActions({ read: R, write: W, basisLibrary: 'thu.can-cu', modules: () => [{ key: 'luong', label: 'Lương', libraries: [{ id: 'thu.mau', required: true }, { id: 'thu.khong-co' }] }] });
const act = Object.fromEntries(A.map((a) => [a.id, a]));

test('13 mã action, đường, quyền giữ đúng bản open-ketoan khi app truyền quyền của mình; mặc định lõi không viết cứng quyền danh mục', () => {
  assert.deepEqual(A.map((a) => [a.id, a.expose.http.method, a.expose.http.path, a.permission]), HOP_DONG);
  const macDinh = libraryActions().map((a) => a.permission);
  assert.ok(macDinh.every((p) => p === 'documents:read' || p === 'settings:write'), macDinh.join());
  assert.deepEqual(A.filter((a) => a.effect === 'write').map((a) => [a.id, a.expose.ai]), [
    ['core.library.attest', 'deny'], ['core.library.configure', 'deny'], ['core.library.propose', 'deny'], ['core.library.proposal.update', 'deny']]);
});

test('moduleVerdict: cùng bộ ca của open-ketoan (26 §9)', () => {
  const l = (o = {}) => ({ id: 'x.y', required: false, exists: true, enabled: true, deprecatedOnly: false, calls: 5, ...o });
  const base = { total: 1000, block: 0, deprecated: 0, undeclaredUse: [] };
  assert.deepEqual(moduleVerdict({ ...base, decls: [l({ required: true })] }), { status: 'dat', reasons: [] });
  assert.equal(moduleVerdict({ ...base, decls: [l({ required: true, exists: false })] }).status, 'khong-dat');
  assert.equal(moduleVerdict({ ...base, decls: [l({ required: true, enabled: false })] }).status, 'khong-dat');
  assert.equal(moduleVerdict({ ...base, decls: [l({ required: true, deprecatedOnly: true })] }).status, 'khong-dat');
  assert.match(moduleVerdict({ ...base, block: 10, decls: [l()] }).reasons.join(), /tỉ lệ chặn 1\.0 %/);
  assert.match(moduleVerdict({ ...base, deprecated: 3, decls: [l()] }).reasons.join(), /3 lượt dùng mã ngừng/);
  assert.equal(moduleVerdict({ ...base, total: 0, block: 0, decls: [l({ calls: 0 })] }).status, 'co-dieu-kien');
  assert.match(moduleVerdict({ ...base, decls: [l()], undeclaredUse: ['x.z'] }).reasons.join(), /chưa khai libraries\[\]/);
  assert.equal(moduleVerdict({ ...base, decls: [l({ exists: false })] }).status, 'co-dieu-kien');
});

let t1;
before(async () => { if (url) t1 = await themDonVi(url, 's046b-tv'); });
after(async () => { await db.destroy(); });
let k = 0;
const goi = (id, input, ...perms) => runAction(act[id], input, { auth: nguoi(t1, 1, ...perms), requestId: `r-s046b-${++k}`, idempotencyKey: `idem-s046b-${k}-x` });

test('đọc: list / get / items / validate (bí danh, mã ngừng); thiếu quyền app ⇒ FORBIDDEN', { skip }, async () => {
  const ids = (await goi('core.library.list', {}, R)).data.items.map((x) => x.id);
  assert.deepEqual(ids, ['thu.can-cu', 'thu.mau']);
  assert.equal(await ma(goi('core.library.list', {}, 'documents:read')), 'FORBIDDEN', 'quyền đọc là quyền app truyền vào');
  const g = (await goi('core.library.get', { id: 'thu.mau' }, R)).data;
  assert.equal(g.library.id, 'thu.mau'); assert.equal(g.library.items, undefined, 'phong bì không kèm mục');
  const it = (await goi('core.library.items', { id: 'thu.mau', status: 'all' }, R)).data;
  assert.equal(it.total, 2);
  const v = (await goi('core.library.validate', { id: 'thu.mau', inputs: ['a-mot', 'B2', 'ZZ'], source: 'modules/luong' }, R)).data.results;
  assert.equal(v[0].ok, true); assert.equal(v[0].resolved, 'A1', 'bí danh ⇒ mã chuẩn');
  assert.ok(v[1].findings.length > 0, 'mã ngừng có phát hiện'); assert.equal(v[2].ok, false, 'mã lạ bị chặn');
  assert.equal(await ma(goi('core.library.validate', { id: 'thu.mau' }, R)), 'VALIDATION_ERROR', 'phải gửi đúng một trong input / inputs');
  assert.equal(await ma(goi('core.library.get', { id: 'thu.khong-co' }, R)), 'NOT_FOUND');
});

test('core.library.modules dùng nguồn module app khai + lượt dùng theo modules/<key>', { skip }, async () => {
  const r = (await goi('core.library.modules', {}, R)).data;
  const m = r.items.find((x) => x.module === 'luong');
  assert.equal(m.label, 'Lương');
  assert.deepEqual(m.libraries.map((l) => [l.id, l.exists, l.required]), [['thu.mau', true, true], ['thu.khong-co', false, false]]);
  assert.equal(m.libraries[0].calls, 3, 'ba lượt validate từ modules/luong');
  assert.equal(m.verdict.status, 'co-dieu-kien');
});

test('cấu hình đơn vị: tắt thư viện tuỳ chọn ⇒ get / items NOT_FOUND; lịch sử chỉ thêm', { skip }, async () => {
  const v1 = (await goi('core.library.configure', { id: 'thu.mau', config: { enabled: false }, reason: 'đơn vị không dùng' }, S)).data;
  assert.equal(v1.version, 1);
  assert.equal(await ma(goi('core.library.items', { id: 'thu.mau' }, R)), 'NOT_FOUND');
  assert.equal((await goi('core.library.list', {}, R)).data.items.find((x) => x.id === 'thu.mau').enabled, false);
  await goi('core.library.configure', { id: 'thu.mau', config: { enabled: true }, reason: 'bật lại để dùng' }, S);
  const c = (await goi('core.library.config', { id: 'thu.mau' }, R)).data;
  assert.deepEqual(c.history.map((h) => h.version), [2, 1]);
});

test('đề xuất: basisKey kiểm theo thư viện căn cứ app khai; mã mục phải có; rút phiếu bằng quyền ghi của app', { skip }, async () => {
  assert.equal(await ma(goi('core.library.propose', { id: 'thu.mau', kind: 'sua-gia-tri', itemCode: 'A1', content: 'sửa giá trị mục', basisKey: 'khong-co' }, W)), 'VALIDATION_ERROR');
  assert.equal(await ma(goi('core.library.propose', { id: 'thu.mau', kind: 'sua-gia-tri', itemCode: 'ZZ', content: 'sửa giá trị mục' }, W)), 'VALIDATION_ERROR');
  const p = (await goi('core.library.propose', { id: 'thu.mau', kind: 'sua-gia-tri', itemCode: 'A1', content: 'sửa giá trị mục', basisKey: 'cc1' }, W)).data;
  assert.equal(p.status, 'gui');
  const r = (await goi('core.library.proposal.update', { pid: p.id, status: 'rut' }, W)).data;
  assert.equal(r.status, 'rut');
  assert.equal((await goi('core.library.proposals', { library: 'thu.mau' }, R)).data.items.length, 1);
});

test('xác nhận mục: bằng chứng, đọc lại thấy còn hiệu lực; mã lạ ⇒ NOT_FOUND', { skip }, async () => {
  await goi('core.library.attest', { id: 'thu.mau', code: 'A1', reason: 'đã đối chiếu văn bản' }, S);
  const a = (await goi('core.library.attestations', { id: 'thu.mau' }, R)).data.items;
  assert.deepEqual(a.map((x) => [x.code, x.attested, x.valid]), [['A1', true, true]]);
  assert.equal(await ma(goi('core.library.attest', { id: 'thu.mau', code: 'ZZ', reason: 'đã đối chiếu văn bản' }, S)), 'NOT_FOUND');
});
