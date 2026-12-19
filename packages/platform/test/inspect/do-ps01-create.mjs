// [2026-12-19 05:03 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01 — đo bước TẠO của hồ sơ PS-01: mỗi lần createNhomKhach chạy bao nhiêu câu SQL,
//   câu nào, mỗi câu bao lâu (tính ở phía Node, gồm vòng mạng), và CPU của tiến trình Node mỗi lần tạo (process.cpuUsage). Một luồng, không tải song song:
//   mục đích là biết lần tạo tốn gì, không phải đo SLO. Không phải test.
//   Chạy (cần Postgres thử như pnpm test):
//     TEST_DATABASE_URL=postgres://… node packages/platform/test/inspect/do-ps01-create.mjs [số lần, mặc định 300]
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { csdlMoi, nguoi } from '../_csdl.mjs';
import { donViTai } from '../_stab-load.mjs';

const N = Number(process.argv[2] ?? 300);
const url = await csdlMoi('oc_t_do_ps01_create');
if (!url) { console.error('cần TEST_DATABASE_URL'); process.exit(2); }
const c0 = new pg.Client({ connectionString: url }); await c0.connect();
try { await c0.query(readFileSync(new URL('../golden/0001_golden.sql', import.meta.url), 'utf8')); } finally { await c0.end(); }
const tenant = await donViTai(url, 'ps01c', 0);

// Đếm câu: bọc Client.prototype.query của pg (cùng bản pg mà dist dùng) — chỉ ghi khi đang đo.
let ghi = null;
const goc = pg.Client.prototype.query;
pg.Client.prototype.query = function (q, ...rest) {
  if (!ghi) return goc.call(this, q, ...rest);
  const text = typeof q === 'string' ? q : q?.text ?? '?';
  const key = text.replace(/\s+/g, ' ').replace(/\$\d+/g, '?').slice(0, 110);
  const s = performance.now();
  const p = goc.call(this, q, ...rest);
  const xong = () => { const e = ghi?.get(key) ?? { n: 0, ms: 0 }; e.n++; e.ms += performance.now() - s; ghi?.set(key, e); };
  if (p && typeof p.then === 'function') p.then(xong, xong);
  return p;
};

const { runAction } = await import('../../dist/core/actions.js');
const { db } = await import('../../dist/db/client.js');
const nk = await import('../golden/nhom-khach.mjs');
const ai = nguoi(tenant, 1, 'documents:read', 'documents:write');
const tao = (i) => runAction(nk.createNhomKhach, { code: `C${i}`, name: `Nhóm ${i}`, discount: String(i % 100) }, { auth: ai, requestId: `r-c${i}`, idempotencyKey: `ps01-create-${i}` });

for (let i = 0; i < 50; i++) await tao(100000 + i); // làm nóng
ghi = new Map();
const cpu0 = process.cpuUsage(); const t0 = performance.now();
for (let i = 0; i < N; i++) await tao(i);
const wall = performance.now() - t0; const cpu = process.cpuUsage(cpu0);
const bang = [...ghi.entries()].sort((a, b) => b[1].ms - a[1].ms);
ghi = null;
await db.destroy();

const f = (x) => x.toFixed(2).replace('.', ',');
const tong = bang.reduce((s, [, e]) => s + e.n, 0);
console.log(`PS-01 bước tạo · ${N} lần · Node ${process.version} · ${process.platform} · máy ${process.env.STAB_MACHINE ?? 'không khai'}\n`);
console.log(`- mỗi lần tạo: ${f(wall / N)} ms tường · CPU Node ${f((cpu.user + cpu.system) / 1000 / N)} ms (user ${f(cpu.user / 1000 / N)}, system ${f(cpu.system / 1000 / N)}) · ${f(tong / N)} câu SQL`);
console.log(`- thời gian chờ câu SQL (tổng / lần): ${f(bang.reduce((s, [, e]) => s + e.ms, 0) / N)} ms\n`);
console.log('| câu (rút gọn) | số / lần | ms / lần |');
console.log('|---|---|---|');
for (const [k, e] of bang) console.log(`| \`${k.replace(/\|/g, '¦')}\` | ${f(e.n / N)} | ${f(e.ms / N)} |`);
