// [2026-12-18 10:38 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01 — đo PHÂN RÃ độ trễ của hồ sơ PS-01 (Q-STAB-2 A) để biết tối ưu chỗ nào; không phải test, không chấm PASS / FAIL.
//   Mỗi cấu hình: một đơn vị mới (có hoặc không 10 000 dòng sẵn), fixtures/stab-load-worker.mjs với split ⇒ p50 / p95 / p99 cả lượt và p95 từng bước
//   (tạo / đọc lại / danh sách), số yêu cầu chờ pool lớn nhất (pool max). Cấu hình đầu là hồ sơ đã duyệt; các cấu hình sau đổi MỘT yếu tố.
//   Chạy (cần Postgres thử như pnpm test; số chỉ có nghĩa trên máy linux-ref — sh tools/stab-linux-ref.sh --script packages/platform/test/inspect/do-ps01.mjs):
//     TEST_DATABASE_URL=postgres://… node packages/platform/test/inspect/do-ps01.mjs
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { csdlMoi } from '../_csdl.mjs';
import { nganSach, donViTai, chayTai, phanVi } from '../_stab-load.mjs';

const BANG_TAO = ['golden_nhom_khach', 'audit_logs', 'event_outbox', 'action_requests', 'entity_activities'];
async function nenPg(u) {
  const c = new pg.Client({ connectionString: u }); await c.connect();
  try {
    const t = (await c.query('SELECT coalesce(sum(autovacuum_count),0)::int av, coalesce(sum(autoanalyze_count),0)::int aa FROM pg_stat_user_tables WHERE relname = ANY($1)', [BANG_TAO])).rows[0];
    const k = (await c.query('SELECT checkpoints_timed + checkpoints_req AS ck FROM pg_stat_bgwriter')).rows[0];
    return { av: t.av, aa: t.aa, ck: Number(k.ck) };
  } finally { await c.end(); }
}
async function datSync(u, v) {
  const c = new pg.Client({ connectionString: u }); await c.connect();
  try { const ten = (await c.query('SELECT current_database() AS d')).rows[0].d; await c.query(v ? `ALTER DATABASE "${ten}" SET synchronous_commit = ${v}` : `ALTER DATABASE "${ten}" RESET synchronous_commit`); } finally { await c.end(); }
}
const hieu = (a, b) => ({ av: a.av - b.av, aa: a.aa - b.aa, ck: a.ck - b.ck });

const B = nganSach('PS-01');
const url = await csdlMoi('oc_t_do_ps01');
if (!url) { console.error('cần TEST_DATABASE_URL'); process.exit(2); }
const c0 = new pg.Client({ connectionString: url }); await c0.connect();
try { await c0.query(readFileSync(new URL('../golden/0001_golden.sql', import.meta.url), 'utf8')); } finally { await c0.end(); }

const HO_SO = { rounds: B.rounds, concurrency: B.concurrency, seedRows: B.seed_rows, getEvery: 1, listEvery: 1 };
// [2026-12-19 05:22 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01 — DEEP 2c0334c0 lệch 37–81 ms giữa các seed khi tải máy ảo thấp ⇒ thử phân biệt: xen kẽ hồ sơ đã duyệt
//   với cùng hồ sơ mà synchronous_commit = off (chỉ trong lượt đo này, ALTER DATABASE của CSDL thử). Nhiễu mất khi tắt ⇒ nguồn nhiễu là độ trễ ghi đĩa (fsync) của máy đo.
const CAU_HINH = [
  ['hồ sơ đã duyệt · 1', {}],
  ['synchronous_commit off · 1', { syncOff: true }],
  ['hồ sơ đã duyệt · 2', {}],
  ['synchronous_commit off · 2', { syncOff: true }],
  ['hồ sơ đã duyệt · 3', {}],
  ['synchronous_commit off · 3', { syncOff: true }],
];
const f = (x) => (x == null ? '—' : x.toFixed(1).replace('.', ','));
console.log(`PS-01 phân rã · ${B.rounds} lượt · Node ${process.version} · ${process.platform} · máy ${process.env.STAB_MACHINE ?? 'không khai'}\n`);
console.log('| Cấu hình | p50 | p95 | p99 | p95 tạo | p95 đọc lại | p95 danh sách | chờ pool lớn nhất | lỗi | autovacuum · autoanalyze · checkpoint trong lượt |');
console.log('|---|---|---|---|---|---|---|---|---|---|');
for (const [i, [ten, doi]] of CAU_HINH.entries()) {
  const h = { ...HO_SO, ...doi };
  // [2026-12-19 05:11 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01 — seed qua đường nhập (như verifier PS-01 sau ADR-0020) + đếm việc nền của Postgres trong lượt
  //   (autovacuum / autoanalyze trên bảng của lượt tạo, checkpoint) để biết nhiễu giữa các lượt cùng mã đến từ đâu.
  const tenant = await donViTai(url, `ps01d${i}`, h.seedRows, { quaNhap: h.seedRows > 0 });
  await datSync(url, h.syncOff ? 'off' : null);
  const nen0 = await nenPg(url);
  if (h.analyze) { const c = new pg.Client({ connectionString: url }); await c.connect(); try { await c.query('ANALYZE golden_nhom_khach'); } finally { await c.end(); } }
  const r = chayTai({ tenant, rounds: h.rounds, warmup: 100, concurrency: h.concurrency, heapPoints: 1, seed: 20261218 + i, getEvery: h.getEvery, listEvery: h.listEvery, mutant: null, split: true });
  const nen = hieu(await nenPg(url), nen0);
  const b = r.buocMs;
  console.log(`| ${ten} | ${f(phanVi(r.ms, 50))} | ${f(phanVi(r.ms, 95))} | ${f(phanVi(r.ms, 99))} | ${f(phanVi(b.create, 95))} | ${f(phanVi(b.get, 95))} | ${f(phanVi(b.list, 95))} | ${r.poolChoMax} / ${r.poolMax} | ${r.errors} | ${nen.av} · ${nen.aa} · ${nen.ck} |`);
}
console.log(`\nSLO đã duyệt: p95 ≤ ${B.p95_ms_max} ms, p99 ≤ ${B.p99_ms_max} ms (đơn vị bảng: ms).`);
