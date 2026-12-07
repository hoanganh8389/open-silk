// [2026-12-02 08:24 PM Johnny Chu - Chu Hoàng Anh] S006-C2-4 — wrapSync (hàm nạp đồng bộ) + hai đệm dời sang defineCache: khai báo thư viện của module và tệp workflow.
//   wrapSync phải giữ đúng các luật của wrap: phạm vi do lõi ghép, hạn, số đếm (Bàn soi), lỗi nạp không vào đệm, CACHE=off đi thẳng nguồn. Không cần CSDL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgres://x@localhost/x';
const goc = mkdtempSync(path.join(tmpdir(), 'oc-cache-dong-bo-'));
process.env.BIZCITY_MODULES_DIR = goc; // trước khi nạp lõi (env đọc lúc nạp)
const { defineCache, listCaches, CacheScopeError } = await import('../dist/cache/cache.js');
const { env } = await import('../dist/config/env.js');
const { withRequestContext } = await import('../dist/core/request-context.js');
const { moduleLibraryDecls, resetModuleLibraryDecls } = await import('../dist/core/libraries/context.js');
const { loadWorkflow } = await import('../dist/core/workflow.js');

const IV = ['ca kiểm'];
const BAT = process.env.CACHE === 'off' ? { skip: 'CACHE=off: ca này kiểm chính cơ chế đệm' } : {};
let n = 0;
const ten = () => `thu.dong-bo-${++n}`;

test('wrapSync: trượt ⇒ nạp một lần, trúng ⇒ không nạp lại; số đếm như wrap', BAT, () => {
  const c = defineCache({ invalidatedBy: IV, name: ten() });
  let k = 0;
  const nap = () => `v${++k}`;
  assert.equal(c.wrapSync('a', {}, nap), 'v1');
  assert.equal(c.wrapSync('a', {}, nap), 'v1');
  assert.equal(k, 1);
  const s = c.stats();
  assert.deepEqual([s.misses, s.hits, s.loads, s.size], [1, 1, 1, 1]);
});

test('wrapSync: hết hạn ⇒ stale và nạp lại; khác phiên bản ⇒ nạp lại', BAT, () => {
  let now = 1_000;
  const c = defineCache({ invalidatedBy: IV, name: ten(), ttlMs: 100, now: () => now });
  let k = 0;
  c.wrapSync('a', {}, () => ++k);
  now += 150;
  assert.equal(c.wrapSync('a', {}, () => ++k), 2);
  assert.equal(c.stats().stale, 1);
  assert.equal(c.wrapSync('a', { version: 7 }, () => ++k), 3);
  assert.equal(c.wrapSync('a', { version: 7 }, () => ++k), 3);
});

test('wrapSync: lỗi nạp ⇒ ném nguyên lỗi, không vào đệm, đếm loadErrors; lần sau nạp lại', BAT, () => {
  const c = defineCache({ invalidatedBy: IV, name: ten() });
  assert.throws(() => c.wrapSync('a', {}, () => { throw new Error('hỏng có chủ ý'); }), /hỏng có chủ ý/);
  assert.equal(c.peek('a'), undefined);
  assert.equal(c.wrapSync('a', {}, () => 'ok'), 'ok');
  assert.equal(c.stats().loadErrors, 1);
});

test('wrapSync: phạm vi tenant do lõi ghép — thiếu đơn vị ⇒ CacheScopeError; hai đơn vị ⇒ hai mục', BAT, () => {
  const c = defineCache({ invalidatedBy: IV, name: ten(), scope: 'tenant' });
  assert.throws(() => c.wrapSync('a', {}, () => 1), CacheScopeError);
  const trong = (t, fn) => withRequestContext({ requestId: 'r-dong-bo-01', correlationId: 'c-dong-bo-01', tenantId: t }, fn);
  assert.equal(trong('t1', () => c.wrapSync('a', {}, () => 'của t1')), 'của t1');
  assert.equal(trong('t2', () => c.wrapSync('a', {}, () => 'của t2')), 'của t2');
  assert.equal(trong('t1', () => c.wrapSync('a', {}, () => 'sai')), 'của t1');
});

test('wrapSync: CACHE=off ⇒ mọi lần gọi hàm nạp, không ghi đệm, đếm bypass', () => {
  const c = defineCache({ invalidatedBy: IV, name: ten() });
  const truoc = env.CACHE; env.CACHE = 'off';
  try {
    let k = 0;
    for (let i = 1; i <= 3; i++) assert.equal(c.wrapSync('a', {}, () => ++k), i);
    assert.equal(c.stats().size, 0);
    assert.equal(c.stats().bypass, 3);
  } finally { env.CACHE = truoc; }
});

test('khai báo thư viện của module: qua defineCache "core.libraries.module-decls" (global) — đọc tệp một lần, reset ⇒ đọc lại', BAT, () => {
  mkdirSync(path.join(goc, 'kho'), { recursive: true });
  const tep = path.join(goc, 'kho', 'bizcity.module.json');
  writeFileSync(tep, JSON.stringify({ libraries: [{ id: 'vn.don-vi-tinh' }] }));
  resetModuleLibraryDecls();
  const v = listCaches().find((x) => x.name === 'core.libraries.module-decls');
  assert.ok(v, 'có trong listCaches (Bàn soi thấy)');
  assert.equal(v.scope, 'global');
  const truoc = v.misses;
  assert.deepEqual(moduleLibraryDecls('kho').map((d) => d.id), ['vn.don-vi-tinh']);
  writeFileSync(tep, JSON.stringify({ libraries: [{ id: 'khac' }] }));
  assert.deepEqual(moduleLibraryDecls('kho').map((d) => d.id), ['vn.don-vi-tinh'], 'trong hạn ⇒ trả đệm');
  const sau = listCaches().find((x) => x.name === 'core.libraries.module-decls');
  assert.equal(sau.misses - truoc, 1); assert.ok(sau.hits >= 1);
  resetModuleLibraryDecls();
  assert.deepEqual(moduleLibraryDecls('kho').map((d) => d.id), ['khac'], 'reset ⇒ đọc lại tệp');
  assert.deepEqual(moduleLibraryDecls('khong-co'), [], 'không có manifest ⇒ []');
});

test('tệp workflow: qua defineCache "core.workflow.files" (global) — cùng URL trả cùng đối tượng; tệp hỏng ⇒ ném, không vào đệm', BAT, () => {
  const tot = path.join(goc, 'tot.workflow.yaml');
  writeFileSync(tot, 'type: thu.toi-gian\nstates:\n  draft: { group: draft }\n  sent: { group: pending }\ntransitions:\n  send: { from: [draft], to: sent, permission: documents:write }\n');
  const a = loadWorkflow(pathToFileURL(tot));
  assert.equal(loadWorkflow(pathToFileURL(tot)), a, 'trúng đệm ⇒ cùng đối tượng');
  const v = listCaches().find((x) => x.name === 'core.workflow.files');
  assert.equal(v.scope, 'global'); assert.ok(v.hits >= 1);
  const hong = path.join(goc, 'hong.workflow.yaml');
  writeFileSync(hong, 'states: [');
  const loiTruoc = v.loadErrors;
  assert.throws(() => loadWorkflow(pathToFileURL(hong)));
  assert.throws(() => loadWorkflow(pathToFileURL(hong)), undefined, 'lỗi không vào đệm ⇒ lần sau vẫn ném (đọc lại tệp)');
  assert.equal(listCaches().find((x) => x.name === 'core.workflow.files').loadErrors - loiTruoc, 2);
});
