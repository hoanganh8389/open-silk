// [2026-12-06 07:00 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-4g — UIF-AT14 "gọn CSDL và hiệu năng" của LÕI, chạy THẬT trên PostgreSQL, số đo thật theo tải CÔNG BỐ (không số giả):
//   tải công bố = 1 tenant, 30 chuỗi TSCĐ × 7 bước = 210 lần gọi (đổi bằng UIF_AT14_CHAINS; ~1 phút trên máy thử) cổng ghi `recordItemSteps`, mỗi lần một bước (đường nóng của app).
//   (1) N+1: số truy vấn CSDL của một lệnh gọi KHÔNG tỉ lệ thuận số bước trong lô.  (2) trễ: p95 tuyệt đối có trần rộng, và KHÔNG xấu đi khi bảng lớn lên (đầu vs cuối).
//   (3) chỉ mục: bốn truy vấn truy vết / đọc lại CÓ chỉ mục dùng được (EXPLAIN với enable_seqscan=off không còn Seq Scan; bảng nhỏ thì planner tự chọn quét tuần tự là đúng, nên phải ép).  (4) meta: ghi 210 bước không tạo thêm bảng nào (R-STD-UIF-4).
//   Ngoài phạm vi (nói thật): máy thử dùng chung, không phải máy chủ sản xuất ⇒ số tuyệt đối chỉ là MỐC, không phải cam kết SLA; đọc hành trình `core.item.journey` do app giữ dòng ⇒ đo ở app.
//   Đặt UIF_AT14_OUT=<tệp> để ghi số đo dạng JSON (kiem-uif đọc lại và in vào bảng phủ).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import pg from 'pg';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_item_perf');
const { runAction, defineAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');
const T = await import('../dist/core/item-types.js');
const R = await import('../dist/core/item-record.js');
const { clearPorts } = await import('../dist/core/ports.js');
const { newId } = await import('@bizcity/contracts');

const stepAction = defineAction({
  id: 'uifdemo.item.step', title: 'Ghi bước vòng đời (đo)', permission: 'documents:write', effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ steps: z.array(z.any()) }), output: z.object({ results: z.array(z.any()) }), expose: {},
  async handler(ctx, { steps }) { return { results: await R.recordItemSteps(ctx, steps) }; },
});

// đếm truy vấn thật gửi tới PostgreSQL (mọi kết nối của tiến trình này)
let queries = 0; const realQuery = pg.Client.prototype.query;
pg.Client.prototype.query = function (...a) { queries += 1; return realQuery.apply(this, a); };

let t1, c;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'perf-1'); c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { pg.Client.prototype.query = realQuery; await c?.end(); await db.destroy(); });
beforeEach(() => { T.clearItemTypes(); clearPorts(); });
let k = 0;
const chu = () => nguoi(t1, 1, 'documents:read', 'documents:write');
const goi = (steps) => runAction(stepAction, { steps }, { auth: chu(), requestId: `r-pf-${++k}`, idempotencyKey: `pf-khoa-${String(k).padStart(6, '0')}` });
const prof = (id) => T.listItemProfiles().find((p) => p.id === id);
const reg = (id) => { const p = prof(id); return T.defineItemType({ key: `std.${id}`, extends: id, capabilities: [...p.required], transitions: p.transitions.filter((x) => !x.optional).map((x) => x.id), keys: [...p.keys] }); };
const step = (type, t, doc, prev, item) => ({ typeKey: `std.${type}`, typeVersion: 1, transition: t.id, fromState: t.from, doc, ...(prev ? { prev } : {}), keys: { item_id: item, qty: '1', uom: 'cai', purpose: 'noi-bo' } });
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const tables = async () => (await c.query("SELECT count(*)::int n FROM information_schema.tables WHERE table_schema = 'public'")).rows[0].n;
const plan = async (sql, params) => { await c.query('SET enable_seqscan = off'); try { return JSON.stringify((await c.query(`EXPLAIN (FORMAT JSON) ${sql}`, params)).rows[0]['QUERY PLAN']); } finally { await c.query('RESET enable_seqscan'); } };

const CHAINS = Number(process.env.UIF_AT14_CHAINS ?? 30); const out = { load: { tenants: 1, chains: CHAINS, steps_per_chain: 7, calls: CHAINS * 7 } };

test('AT14: tải công bố (30 chuỗi × 7 bước) — không N+1, trễ không xấu đi khi bảng lớn lên, chỉ mục được dùng, 0 bảng mới', { skip, timeout: 600000 }, async () => {
  reg('fixed_asset'); const path = prof('fixed_asset').golden_path; assert.equal(path.length, 7);
  const tr = (n) => prof('fixed_asset').transitions.find((x) => x.id === n);

  // (1) N+1 — cùng chuỗi, lô 1 bước so với lô 7 bước (khác chứng từ): số truy vấn không nhân theo số bước
  const a = newId('item'); const b = newId('item');
  queries = 0; await goi([step('fixed_asset', tr(path[0]), 'uifdemo.step:pfn1A', undefined, a)]); const q1 = queries;
  queries = 0; await goi(Array.from({ length: 7 }, (_, i) => step('fixed_asset', tr(path[0]), `uifdemo.step:pfn7B${i}`, undefined, b))); const q7 = queries;
  out.queries = { batch1: q1, batch7: q7 }; if (process.env.UIF_AT14_OUT) writeFileSync(process.env.UIF_AT14_OUT, JSON.stringify(out, null, 2));
  assert.ok(q7 < q1 * 7, `N+1: lô 7 bước = ${q7} truy vấn, lô 1 bước = ${q1} (phải < ${q1 * 7})`);

  // (2) tải công bố
  const tablesBefore = await tables(); const lat = [];
  for (let i = 0; i < CHAINS; i++) {
    const item = newId('item');
    for (const [j, name] of path.entries()) {
      const t0 = performance.now();
      await goi([step('fixed_asset', tr(name), `uifdemo.step:pf${i}S${j}`, j ? `uifdemo.step:pf${i}S${j - 1}` : undefined, item)]);
      lat.push(performance.now() - t0);
    }
  }
  const first = lat.slice(0, 100); const last = lat.slice(-100);
  out.latency_ms = { p50: Math.round(pct(lat, 0.5)), p95: Math.round(pct(lat, 0.95)), max: Math.round(Math.max(...lat)), first100_p95: Math.round(pct(first, 0.95)), last100_p95: Math.round(pct(last, 0.95)) };
  // mốc tuyệt đối RẤT rộng: bắt lỗi thủng, không phải SLA. Máy thử Windows + Docker mất ~50 ms mỗi lệnh ghi (gói TCP nhỏ, không phải CSDL: insert thuần qua pg ~6 ms) ⇒ số tuyệt đối chỉ là MỐC của máy này.
  assert.ok(pct(lat, 0.95) < 2000, `p95 ${Math.round(pct(lat, 0.95))} ms vượt mốc 2000 ms (máy thử, không phải SLA)`);
  assert.ok(pct(last, 0.95) < Math.max(pct(first, 0.95) * 3, 100), `trễ xấu đi theo kích thước: đầu ${Math.round(pct(first, 0.95))} ms → cuối ${Math.round(pct(last, 0.95))} ms`);

  // (3) chỉ mục ở kích thước đã nạp
  await c.query('ANALYZE document_links'); await c.query('ANALYZE document_versions'); await c.query('ANALYZE event_outbox');
  const tid = t1.id ?? t1.tenantId ?? t1; const doc = `uifdemo.step:pf${CHAINS - 1}S3`;
  const P = {
    'document_links theo from_ref': await plan('SELECT * FROM document_links WHERE tenant_id = $1 AND from_ref = $2', [tid, doc]),
    'document_links theo to_ref': await plan('SELECT * FROM document_links WHERE tenant_id = $1 AND to_ref = $2', [tid, doc]),
    'document_versions theo doc_ref': await plan('SELECT * FROM document_versions WHERE tenant_id = $1 AND doc_ref = $2', [tid, doc]),
    'event_outbox theo subject': await plan('SELECT * FROM event_outbox WHERE tenant_id = $1 AND subject = $2 ORDER BY seq', [tid, doc]),
  };
  const bad = Object.entries(P).filter(([, p]) => /"Node Type": "Seq Scan"/.test(p)).map(([n]) => n);
  out.index = { checked: Object.keys(P).length, seq_scan: bad };
  assert.deepEqual(bad, [], 'không có chỉ mục dùng được cho truy vấn (Seq Scan dù đã tắt seqscan)');

  // (4) meta: không bảng mới
  const tablesAfter = await tables(); out.tables = { before: tablesBefore, after: tablesAfter };
  assert.equal(tablesAfter, tablesBefore, 'ghi cả tải công bố tạo thêm bảng');
  const rows = (await c.query('SELECT count(*)::int n FROM document_versions WHERE tenant_id = $1', [tid])).rows[0].n;
  out.rows = { document_versions: rows };
  assert.ok(rows >= CHAINS * 7, 'chưa nạp đủ tải công bố');
  if (process.env.UIF_AT14_OUT) writeFileSync(process.env.UIF_AT14_OUT, JSON.stringify(out, null, 2));
});
