// [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-AT-26 — Runner gắn action ĐỌC của Bàn soi (`core.inspect.*`) như 30-TUONG-THICH §2 ("server tự mount core.meta.* + inspector"),
//   Postgres thật: không phiên ⇒ 401; chủ đơn vị (devtools:read) ⇒ 200; action GHI `core.inspect.sample` KHÔNG gắn; `inspectorActions: false` ⇒ không gắn;
//   Thiếu phần này, bộ test open-cake dựng trên createServer hỏng 1 / 209 (Bàn soi 404) — docs/uar/AT-26-OPEN-CAKE-TREN-RUNNER.md.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const req = createRequire(new URL('../../platform/package.json', import.meta.url));
const pg = req('pg');
import { csdlMoi, themDonVi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_at26_inspector');
process.env.LOG_LEVEL = 'error';
const S = await import('../dist/index.js');

const handles = [];
after(async () => { for (const h of handles) await h.close().catch(() => {}); });
const TRACES = '/api/v1/system/inspect/traces';

async function owner() {
  const tid = await themDonVi(url, `at26-${Date.now()}`);
  const c = new pg.Client({ connectionString: url }); await c.connect();
  let uid;
  try { uid = String((await c.query("INSERT INTO users (tenant_id, email, full_name, password_hash, role) VALUES ($1, $2, 'Chủ', 'x', 'owner') RETURNING id", [tid, `o${Date.now()}@at26.vn`])).rows[0].id); } finally { await c.end(); }
  const { signSession } = await import('@bizcity/platform/core/security/tokens');
  return { authorization: `Bearer ${await signSession({ sub: uid, tid, role: 'owner', name: 'Chủ' })}` };
}

test('AT-26 Runner gắn Bàn soi (đọc): không phiên ⇒ 401; chủ đơn vị ⇒ 200; action ghi sample không gắn', { skip }, async () => {
  const s = await S.createServer({ profile: 'dev', logger: false });
  handles.push(s);
  const h = await owner();
  assert.equal((await s.app.inject({ method: 'GET', url: TRACES })).statusCode, 401);
  const r = await s.app.inject({ method: 'GET', url: TRACES, headers: h });
  assert.equal(r.statusCode, 200, r.body);
  assert.equal(typeof r.json().data.enabled, 'boolean', 'INSPECTOR tắt ⇒ lõi trả enabled:false, không lỗi');
  assert.equal((await s.app.inject({ method: 'GET', url: '/api/v1/system/inspect/caches', headers: h })).statusCode, 200, 'caches');
  assert.equal((await s.app.inject({ method: 'POST', url: '/api/v1/system/inspect/sample', headers: h, payload: { off: true } })).statusCode, 404, 'action ghi lấy mẫu không gắn');
});

test('AT-26 inspectorActions:false ⇒ không gắn (app tự gắn route cùng đường dẫn)', { skip }, async () => {
  const off = await S.createServer({ profile: 'dev', logger: false, inspectorActions: false });
  handles.push(off);
  const h = await owner();
  assert.equal((await off.app.inject({ method: 'GET', url: TRACES, headers: h })).statusCode, 404);
});
