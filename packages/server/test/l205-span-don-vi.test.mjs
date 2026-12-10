// [2026-12-11 12:48 AM Johnny Chu - Chu Hoàng Anh] L-205 — mã đơn vị phải vào span TRƯỚC bước kiểm dữ liệu: lượt bị từ chối ở preValidation (400) dừng trước preHandler,
//   span không có `bizcity.tenant` ⇒ Bàn soi của đơn vị lọc mất, "Mở Bàn soi" từ mã tra cứu của lỗi trả NOT_FOUND (open-ketoan B4a lần 3: `ban-soi-loi` đỏ trên đường UAR).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const req = createRequire(new URL('../../platform/package.json', import.meta.url));
const pg = req('pg');
import { csdlMoi, themDonVi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_l205');
process.env.LOG_LEVEL = 'error';
const { env } = await import('@bizcity/platform/config/env');
env.OTEL_SDK_DISABLED = ''; // cần span thật; không bộ xuất nào — span chỉ tới chỗ nghe tại chỗ
const { initTracing, disableTracing } = await import('@bizcity/platform/core/tracing');
const { enableInspector, disableInspector } = await import('@bizcity/platform/inspect/collector');
initTracing();
enableInspector();
const S = await import('../dist/index.js');

const handles = [];
after(async () => { for (const h of handles) await h.close().catch(() => {}); disableInspector(); await disableTracing(); });
const TRACES = '/api/v1/system/inspect/traces';

async function owner() {
  const tid = await themDonVi(url, `l205-${Date.now()}`);
  const c = new pg.Client({ connectionString: url }); await c.connect();
  let uid;
  try { uid = String((await c.query("INSERT INTO users (tenant_id, email, full_name, password_hash, role) VALUES ($1, $2, 'Chủ', 'x', 'owner') RETURNING id", [tid, `o${Date.now()}@l205.vn`])).rows[0].id); } finally { await c.end(); }
  const { signSession } = await import('@bizcity/platform/core/security/tokens');
  return { authorization: `Bearer ${await signSession({ sub: uid, tid, role: 'owner', name: 'Chủ' })}` };
}

test('L-205 lượt bị từ chối ở preValidation vẫn soi được trong Bàn soi của đơn vị', { skip }, async () => {
  const s = await S.createServer({
    profile: 'dev', logger: false,
    extend: async (app) => {
      // Route của app dừng ở bước kiểm dữ liệu (như khuôn input sai ⇒ 400 VALIDATION_ERROR), không tới preHandler.
      app.post('/api/v1/l205/tu-choi', { preValidation: async () => { const e = new Error('thiếu trường bắt buộc'); e.statusCode = 400; throw e; } }, async () => ({ ok: true }));
    },
  });
  handles.push(s);
  const h = await owner();
  assert.equal((await s.app.inject({ method: 'GET', url: `${TRACES}?limit=1`, headers: h })).json().data.enabled, true, 'Bàn soi đang bật');
  const bad = await s.app.inject({ method: 'POST', url: '/api/v1/l205/tu-choi', headers: h, payload: {} });
  assert.equal(bad.statusCode, 400, bad.body);
  const tid = bad.json().error?.traceId;
  assert.match(String(tid), /^[0-9a-f]{32}$/, bad.body);
  const r = await s.app.inject({ method: 'GET', url: `${TRACES}/${tid}`, headers: h });
  assert.equal(r.statusCode, 200, r.body);
});
