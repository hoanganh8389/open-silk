// [2026-12-18 09:00 PM Johnny Chu - Chu Hoàng Anh] STAB PS-01 (Q-STAB-2 A, chủ duyệt 2026-12-18) — độ trễ / tỉ lệ lỗi trong SLO đã duyệt cho tải, máy và cỡ dữ liệu đã khai.
//   Tải: lượt module golden của inspect/do-moc.mjs, nhiều luồng song song, trên đơn vị đã có seed_rows dòng sẵn; tiến trình con riêng (fixtures/stab-load-worker.mjs).
//   SLO đọc từ approved_budget của PS-01 trong docs/trust/stability-properties.json — verifier không tự đặt số.
//   Oracle viết tay (_stab-load.mjs viPhamDoTre): p95 ≤ p95_ms_max khi ≥ min_samples_p95 mẫu (thiếu mẫu ⇒ vi phạm); p99 ≤ p99_ms_max khi ≥ min_samples_p99 mẫu;
//   tỉ lệ lỗi ≤ error_rate_max, lượt hỏng nằm trong mẫu số. positive / systematic chỉ tính trên máy linux-ref (ngoài linux-ref ⇒ bỏ qua ⇒ BLOCKED, không PASS).
//   Đột biến (negative): 10 % lượt chờ thêm 80 ms ⇒ p95 vượt; một lượt ném lỗi ⇒ tỉ lệ lỗi vượt. Cả hai phải bị oracle bắt trên mọi máy.
//   Chạy lại: STAB_SEED=<seed> node --test packages/platform/test/stab-ps01-latency-slo.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { csdlMoi, skip } from './_csdl.mjs';
import { nganSach, boQua, donViTai, chayTai, viPhamDoTre, phanVi, rng } from './_stab-load.mjs';

const SEED = Number(process.env.STAB_SEED ?? 20261218);
const B = nganSach('PS-01');
const url = await csdlMoi('oc_t_stab_ps01');
if (url) { const pg = (await import('pg')).default; const c = new pg.Client({ connectionString: url }); await c.connect(); try { await c.query(readFileSync(new URL('./golden/0001_golden.sql', import.meta.url), 'utf8')); } finally { await c.end(); } }
// [2026-12-19 03:26 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01-R (ADR-0020 D4) — dòng sẵn nạp qua đường nhập của lõi (napQuaNhap); đóng pool của tiến trình này cuối tệp.
after(async () => { if (url) await (await import('../dist/db/client.js')).db.destroy(); });
const base = { warmup: 100, heapPoints: 1, getEvery: 1, listEvery: 1, mutant: null };
const tom = (r) => `mẫu ${r.n} · p95 ${phanVi(r.ms, 95)?.toFixed(1)} ms · p99 ${phanVi(r.ms, 99)?.toFixed(1)} ms · lỗi ${r.errors}`;

test('STAB PS-01 positive: hồ sơ tải đã duyệt (số lượt, số luồng, cỡ dữ liệu) nằm trong SLO p95 / p99 / tỉ lệ lỗi', { skip: boQua(skip, true) }, async (t) => {
  const r = chayTai({ ...base, tenant: await donViTai(url, `ps01p${SEED % 1000}`, B.seed_rows, { quaNhap: true }), rounds: B.rounds, concurrency: B.concurrency, seed: SEED });
  t.diagnostic(tom(r));
  assert.equal(r.n, B.rounds);
  assert.deepEqual(viPhamDoTre(r, B), []);
});

test(`STAB PS-01 systematic: 3 biến thể tải sinh từ seed ${SEED} (song song 1–${B.concurrency}, tỉ lệ đọc / danh sách) giữ SLO`, { skip: boQua(skip, true) }, async (t) => {
  const r0 = rng(SEED); const n = Math.max(B.min_samples_p99, Math.round(B.rounds * 0.3));
  const tenant = await donViTai(url, `ps01s${SEED % 1000}`, B.seed_rows, { quaNhap: true });
  for (let i = 0; i < 3; i++) {
    const v = { concurrency: 1 + Math.floor(r0() * B.concurrency), getEvery: 1 + Math.floor(r0() * 3), listEvery: 1 + Math.floor(r0() * 5) };
    const r = chayTai({ ...base, ...v, tenant, rounds: n, seed: SEED + i });
    t.diagnostic(`biến thể ${JSON.stringify(v)} · ${tom(r)}`);
    assert.deepEqual(viPhamDoTre(r, B), [], `biến thể ${JSON.stringify(v)}`);
  }
});

test('STAB PS-01 negative: đột biến chậm 10 % lượt và đột biến một lượt hỏng đều bị oracle bắt', { skip: boQua(skip) }, async () => {
  const tenant = await donViTai(url, `ps01n${SEED % 1000}`);
  const cham = chayTai({ ...base, tenant, rounds: 200, warmup: 20, concurrency: 2, seed: SEED, mutant: 'slow' });
  assert.ok(viPhamDoTre(cham, B).some((x) => x.startsWith('p95')), `p95 phải vượt: ${tom(cham)}`);
  const hong = chayTai({ ...base, tenant: await donViTai(url, `ps01e${SEED % 1000}`), rounds: 200, warmup: 20, concurrency: 1, seed: SEED, mutant: 'error' });
  assert.equal(hong.errors, 1);
  assert.ok(viPhamDoTre(hong, B).some((x) => x.startsWith('tỉ lệ lỗi')), `lỗi phải bị bắt: ${tom(hong)}`);
  const it = { ...hong, ms: hong.ms.slice(0, 5), n: 5, errors: 0 };
  assert.ok(viPhamDoTre(it, B).some((x) => /mẫu/.test(x)), 'thiếu mẫu không được PASS');
});
