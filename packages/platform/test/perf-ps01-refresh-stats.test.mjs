// [2026-12-19 03:24 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01-R (ADR-0020) — làm mới thống kê bảng sau lần nhập lớn, chạy thật trên Postgres dưới vai không phải
//   superuser (oc_app, như vai chạy của app ở bản thật). Dấu hiệu "đã ANALYZE": pg_class.reltuples (-1 = chưa bao giờ phân tích; ANALYZE ghi trong giao dịch),
//   không dùng pg_stat_user_tables.last_analyze (số liệu thống kê đẩy trễ). Autovacuum tắt trên bảng thử để không có ca đạt nhờ máy chạy nền.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';

process.env.DB_SET_ROLE = 'oc_app';
const { csdlMoi, themDonVi, nguoi, skip } = await import('./_csdl.mjs');
const url = await csdlMoi('oc_t_refresh_stats');
if (url) {
  const c0 = new pg.Client({ connectionString: url }); await c0.connect();
  try {
    await c0.query(readFileSync(new URL('./golden/0001_golden.sql', import.meta.url), 'utf8'));
    await c0.query('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO oc_app; GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO oc_app');
    await c0.query('ALTER TABLE golden_nhom_khach SET (autovacuum_enabled = false)');
  } finally { await c0.end(); }
}
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');
const { refreshTableStats, REFRESH_STATS_MIN_ROWS } = await import('../dist/db/refresh-stats.js');
const nk = await import('./golden/nhom-khach.mjs');

let c, k = 0;
before(async () => { if (!url) return; c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { await c?.end(); await db.destroy(); });

const reltuples = async () => Number((await c.query("SELECT reltuples FROM pg_class WHERE oid = 'golden_nhom_khach'::regclass")).rows[0].reltuples);
const datLai = async () => { await c.query('TRUNCATE golden_nhom_khach'); await c.query("DELETE FROM pg_statistic WHERE starelid = 'golden_nhom_khach'::regclass"); await c.query("UPDATE pg_class SET reltuples = -1 WHERE oid = 'golden_nhom_khach'::regclass"); };
const tep = (n, tien) => [['Mã nhóm', 'Tên nhóm', 'Chiết khấu %'], ...Array.from({ length: n }, (_, i) => [`${tien}${String(i).padStart(6, '0')}`, `Nhóm ${i}`, String(i % 100)])];
const nhap = (t, rows) => runAction(nk.importNhomKhach, { rows, dryRun: false }, { auth: nguoi(t, 1, 'documents:read', 'documents:write'), requestId: `r-rs-${++k}`, idempotencyKey: `rs-khoa-${String(k).padStart(4, '0')}` });
const canhBao = async (fn) => { const got = []; const on = (w) => { if (w.code === 'BIZCITY_REFRESH_STATS') got.push(w.message); }; process.on('warning', on); try { const r = await fn(); await new Promise((ok) => setImmediate(ok)); return { r, got }; } finally { process.off('warning', on); } };

test('vai chạy của app gọi ANALYZE thẳng thì Postgres bỏ qua âm thầm (lý do có hàm 0027)', { skip }, async () => {
  await datLai();
  await c.query('BEGIN'); await c.query('SET LOCAL ROLE oc_app');
  try { await c.query('ANALYZE golden_nhom_khach'); } finally { await c.query('ROLLBACK'); }
  assert.equal(await reltuples(), -1, 'ANALYZE của vai không phải chủ bảng không được làm gì trên PG 16 — nếu bản Postgres đổi hành vi, xem lại ADR-0020');
});

test('nhập ≥ 1 000 dòng ⇒ thống kê được làm mới trong cùng lần nhập, danh sách dùng index', { skip }, async () => {
  await datLai();
  const t = await themDonVi(url, 'rs-lon');
  const { r, got } = await canhBao(() => nhap(t, tep(REFRESH_STATS_MIN_ROWS, 'A')));
  assert.equal(r.data.written, true);
  assert.deepEqual(got, [], 'không có cảnh báo làm mới thống kê');
  assert.ok(Math.abs(await reltuples() - REFRESH_STATS_MIN_ROWS) <= 1, `reltuples ≈ ${REFRESH_STATS_MIN_ROWS} sau lần nhập (được ${await reltuples()})`);
  const plan = (await c.query(`EXPLAIN SELECT id FROM golden_nhom_khach WHERE tenant_id = ${Number(t)} AND archived_at IS NULL ORDER BY code ASC NULLS LAST, id ASC LIMIT 51`)).rows.map((x) => x['QUERY PLAN']).join('\n');
  assert.match(plan, /Index Scan using golden_nhom_khach_tenant_id_code_key/, plan);
});

test('nhập dưới ngưỡng ⇒ không làm mới (để autovacuum)', { skip }, async () => {
  await datLai();
  const t = await themDonVi(url, 'rs-nho');
  assert.equal((await nhap(t, tep(REFRESH_STATS_MIN_ROWS - 1, 'B'))).data.written, true);
  assert.equal(await reltuples(), -1);
  assert.equal(await refreshTableStats(db, 'golden_nhom_khach', REFRESH_STATS_MIN_ROWS - 1), 'below_threshold');
});

test('hàm từ chối thứ không phải bảng của app (catalog, view)', { skip }, async () => {
  await c.query('CREATE OR REPLACE VIEW golden_v AS SELECT id FROM golden_nhom_khach');
  for (const rel of ['pg_catalog.pg_class', 'golden_v']) {
    await c.query('BEGIN'); await c.query('SET LOCAL ROLE oc_app');
    try { await assert.rejects(c.query('SELECT bizcity_refresh_stats($1::regclass)', [rel]), (e) => e.code === '42501', rel); } finally { await c.query('ROLLBACK'); }
  }
});

test('làm mới không được (vai mất EXECUTE) ⇒ lần nhập vẫn ghi, có một cảnh báo, không giả vờ đã làm', { skip }, async () => {
  await datLai();
  await c.query('REVOKE EXECUTE ON FUNCTION bizcity_refresh_stats(regclass) FROM oc_app');
  try {
    const t = await themDonVi(url, 'rs-mat-quyen');
    const { r, got } = await canhBao(() => nhap(t, tep(REFRESH_STATS_MIN_ROWS, 'C')));
    assert.equal(r.data.written, true);
    assert.equal(r.data.ok, REFRESH_STATS_MIN_ROWS);
    assert.equal((await c.query('SELECT count(*)::int n FROM golden_nhom_khach WHERE tenant_id = $1', [t])).rows[0].n, REFRESH_STATS_MIN_ROWS);
    assert.equal(got.length, 1, got.join('\n'));
    assert.match(got[0], /42501/);
    assert.equal(await reltuples(), -1);
  } finally { await c.query('GRANT EXECUTE ON FUNCTION bizcity_refresh_stats(regclass) TO oc_app'); }
});
