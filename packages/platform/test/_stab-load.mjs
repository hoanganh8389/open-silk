// [2026-12-18 09:00 PM Johnny Chu - Chu Hoàng Anh] STAB RS-01 / PS-01 — phần dùng chung của hai verifier tải: ngân sách chủ duyệt (approved_budget trong catalog),
//   nhận diện máy linux-ref, chạy fixtures/stab-load-worker.mjs, và hai oracle viết tay (bộ nhớ, độ trễ). Oracle thuần: trả danh sách vi phạm, rỗng = trong ngân sách.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const CATALOG = new URL('../../../docs/trust/stability-properties.json', import.meta.url);
/** Ngân sách chủ đã duyệt của một thuộc tính (Q-STAB-n A). Thiếu ⇒ ném lỗi: verifier không tự đặt số. */
export function nganSach(id) {
  const p = JSON.parse(readFileSync(CATALOG, 'utf8')).properties.find((x) => x.id === id);
  if (!p?.approved_budget) throw new Error(`${id}: chưa có approved_budget — verifier không tự đặt ngân sách`);
  return p.approved_budget;
}

/** Máy linux-ref (docs/trust/STABILITY-BLOCKED-DECISIONS.md): Linux, STAB_MACHINE=linux-ref, cgroup v2 giới hạn 2 CPU + 4 GiB. Trả null nếu đúng, ngược lại lý do. */
export const LINUX_REF = Object.freeze({ cpuMax: '200000 100000', memoryMax: '4294967296' });
export function laLinuxRef(doc = (f) => readFileSync(f, 'utf8').trim()) {
  if (process.env.STAB_MACHINE !== 'linux-ref') return 'chưa đặt STAB_MACHINE=linux-ref — số đo trên máy khác không tính (Q-STAB-1…3 A)';
  if (process.platform !== 'linux') return `STAB_MACHINE=linux-ref nhưng hệ điều hành là ${process.platform}`;
  try {
    const cpu = doc('/sys/fs/cgroup/cpu.max'); const mem = doc('/sys/fs/cgroup/memory.max');
    if (cpu !== LINUX_REF.cpuMax || mem !== LINUX_REF.memoryMax) return `cgroup khác linux-ref: cpu.max=${cpu}, memory.max=${mem}`;
  } catch (e) { return `không đọc được cgroup v2: ${e.code ?? e.message}`; }
  return null;
}

// [2026-12-18 09:24 PM Johnny Chu - Chu Hoàng Anh] STAB L-214 — node:test coi `skip: null` là "bỏ qua" trong báo cáo (TAP `# SKIP`, JUnit <skipped>) dù VẪN CHẠY thân test
//   ⇒ ca dương đo thật bị chấm SKIPPED. Mọi điều kiện bỏ qua của verifier tải đi qua đây: chỉ trả chuỗi lý do hoặc undefined, không bao giờ null / false.
/** Giá trị `skip` cho node:test: lý do (chuỗi) hoặc undefined. `linuxRef`: ca chỉ tính trên máy linux-ref. */
export function boQua(skipCsdl, linuxRef = false, kiem = laLinuxRef) {
  if (skipCsdl) return String(skipCsdl);
  const may = linuxRef ? kiem() : null;
  return may ? String(may) : undefined;
}

/** Thêm một đơn vị mới và `seedRows` dòng có sẵn (một câu generate_series, vai chủ CSDL). */
// [2026-12-19 03:26 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01-R (ADR-0020 D4) — `quaNhap`: nạp dòng sẵn qua đường nhập thật của lõi (golden import, lô ≤ 5 000 dòng
//   chạy ngay) thay vì INSERT thô — đo đúng điều người dùng gặp ngay sau khi nhập tệp (gồm làm mới thống kê của lõi). Người gọi tự `db.destroy()` cuối tệp.
/** Nạp `n` dòng cho đơn vị `tenant` qua action nhập của module golden. */
export async function napQuaNhap(tenant, n, code) {
  const { runAction } = await import('../dist/core/actions.js');
  const nk = await import('./golden/nhom-khach.mjs');
  const { nguoi } = await import('./_csdl.mjs');
  const LO = 5000;
  for (let from = 0, k = 0; from < n; from += LO, k++) {
    const rows = [['Mã nhóm', 'Tên nhóm', 'Chiết khấu %'], ...Array.from({ length: Math.min(LO, n - from) }, (_, i) => [`S${String(from + i + 1).padStart(7, '0')}`, `Sẵn ${from + i + 1}`, String((from + i + 1) % 100)])];
    const r = await runAction(nk.importNhomKhach, { rows, dryRun: false }, { auth: nguoi(String(tenant), 'stab', 'documents:read', 'documents:write'), requestId: `r-nap-${code}-${k}`, idempotencyKey: `nap-${code}-${String(k).padStart(4, '0')}` });
    if (!r.data.written || r.data.ok !== rows.length - 1) throw new Error(`napQuaNhap: lô ${k} không ghi đủ (${r.data.ok}/${rows.length - 1}, ${r.data.errors.length} lỗi)`);
  }
}
export async function donViTai(url, code, seedRows = 0, { quaNhap = false } = {}) {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    const t = (await c.query('INSERT INTO tenants (id, code, name) VALUES ((SELECT coalesce(max(id), 0) + 1 FROM tenants), $1, $1) RETURNING id', [code])).rows[0].id;
    if (seedRows && !quaNhap) await c.query(`INSERT INTO golden_nhom_khach (tenant_id, code, name, discount, created_by) SELECT $1, 'S' || lpad(g::text, 7, '0'), 'Sẵn ' || g, g % 100, 'stab' FROM generate_series(1, $2) g`, [t, seedRows]);
    if (seedRows && quaNhap) await napQuaNhap(t, seedRows, code);
    return String(t);
  } finally { await c.end(); }
}

const WORKER = fileURLToPath(new URL('./fixtures/stab-load-worker.mjs', import.meta.url));
/** Chạy tải trong tiến trình con (--expose-gc). Trả kết quả JSON của worker. */
export function chayTai(cfg) {
  const r = spawnSync(process.execPath, ['--expose-gc', WORKER], { encoding: 'utf8', env: { ...process.env, STAB_LOAD: JSON.stringify(cfg) }, maxBuffer: 64 * 1024 * 1024 });
  const line = (r.stdout || '').trim().split('\n').pop();
  if (r.status !== 0 || !line?.startsWith('{')) throw new Error(`worker tải hỏng (mã ${r.status}): ${(r.stderr || '').slice(-800)}`);
  return JSON.parse(line);
}

/** Phân vị hạng gần nhất (như tools/do-slo-dx.mjs): không nội suy. */
export function phanVi(xs, p) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}

/** Độ dốc heap (MB / 1000 lượt) theo bình phương tối thiểu trên các điểm đo cách đều. */
export function doDoc(heap, rounds) {
  const n = heap.length; if (n < 2) return 0;
  const x = heap.map((_, i) => ((i + 1) * rounds) / n / 1000); const mx = x.reduce((a, b) => a + b) / n; const my = heap.reduce((a, b) => a + b) / n;
  const sxy = x.reduce((a, xi, i) => a + (xi - mx) * (heap[i] - my), 0); const sxx = x.reduce((a, xi) => a + (xi - mx) ** 2, 0);
  return sxy / sxx;
}

/** Oracle RS-01: heap cuối − đầu, độ dốc heap, RSS cuối − đầu so với ngân sách đã duyệt. */
export function viPhamBoNho(r, b, rounds) {
  const v = [];
  if (r.heap1 - r.heap0 > b.heap_growth_mb_max) v.push(`heap tăng ${(r.heap1 - r.heap0).toFixed(2)} MB > ${b.heap_growth_mb_max}`);
  const d = doDoc(r.heap, rounds); if (d > b.heap_slope_mb_per_1000_max) v.push(`độ dốc heap ${d.toFixed(3)} MB/1000 lượt > ${b.heap_slope_mb_per_1000_max}`);
  if (r.rss1 - r.rss0 > b.rss_growth_mb_max) v.push(`RSS tăng ${(r.rss1 - r.rss0).toFixed(1)} MB > ${b.rss_growth_mb_max}`);
  return v;
}

/** Oracle PS-01: p95 / p99 (chỉ khi đủ mẫu), tỉ lệ lỗi (lượt hỏng nằm trong mẫu số) so với SLO đã duyệt. Thiếu mẫu ⇒ vi phạm, không PASS. */
export function viPhamDoTre(r, b) {
  const v = [];
  if (r.n < b.min_samples_p95) v.push(`chỉ ${r.n} mẫu < ${b.min_samples_p95} — không công bố p95`);
  else { const p95 = phanVi(r.ms, 95); if (p95 > b.p95_ms_max) v.push(`p95 ${p95.toFixed(1)} ms > ${b.p95_ms_max}`); }
  if (r.n >= b.min_samples_p99) { const p99 = phanVi(r.ms, 99); if (p99 > b.p99_ms_max) v.push(`p99 ${p99.toFixed(1)} ms > ${b.p99_ms_max}`); }
  const tiLe = r.n ? r.errors / r.n : 1; if (tiLe > b.error_rate_max) v.push(`tỉ lệ lỗi ${(tiLe * 100).toFixed(2)} % > ${b.error_rate_max * 100} %`);
  return v;
}

/** Bộ sinh số tất định (mulberry32), như các verifier STAB khác. */
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
