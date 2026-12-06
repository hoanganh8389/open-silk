// [2026-12-06 05:20 PM Johnny Chu - Chu Hoàng Anh] UAR AT-17 — tiến trình con: createServer (AT17_PROFILE) với DATABASE_URL / DB_SET_ROLE do cha đặt, in kết quả readiness,
//   rồi THỬ THẬT bằng pool của lõi (đúng kết nối runtime dùng): tạo bảng, xoá bảng lõi, đọc bảng FORCE RLS khi gắn đơn vị KHÁC, RESET ROLE.
//   In: `READY <json>`, `PROBE <tên> <ok | mã lỗi SQLSTATE>`, `ROWS <số dòng audit_logs thấy>`, `AFTER_RESET <current_user sau RESET ROLE>`.
process.env.OTEL_SDK_DISABLED = 'true';
const S = await import('../../dist/index.js');
const out = (s) => process.stdout.write(`${s}\n`);
const server = await S.createServer({ profile: process.env.AT17_PROFILE ?? 'production' });
try {
  out(`READY ${JSON.stringify(await server.readiness())}`);
  const { pool } = await import('@bizcity/platform/db/client');
  const c = await pool.connect(); // kết nối của pool lõi: đã áp DB_SET_ROLE như runtime
  const probe = async (name, text) => {
    try { await c.query('BEGIN'); await c.query(text); out(`PROBE ${name} ok`); } catch (e) { out(`PROBE ${name} ${e.code ?? e.message}`); } finally { await c.query('ROLLBACK'); }
  };
  try {
    await probe('create', 'CREATE TABLE at17_moi (x int)');
    await probe('drop', 'DROP TABLE audit_logs');
    await probe('alter', 'ALTER TABLE audit_logs DISABLE ROW LEVEL SECURITY');
    await c.query('BEGIN'); // gắn đơn vị KHÁC (1) — RLS lõi: chưa gắn đơn vị = ngữ cảnh hệ thống, thấy hết (bizcity_tenant_visible)
    try { await c.query("SELECT set_config('bizcity.tenant_id', '1', true)"); out(`ROWS ${(await c.query('SELECT count(*)::int AS n FROM audit_logs')).rows[0].n}`); } finally { await c.query('ROLLBACK'); }
    await c.query('BEGIN');
    try { await c.query('RESET ROLE'); out(`AFTER_RESET ${(await c.query('SELECT current_user AS u')).rows[0].u}`); } finally { await c.query('ROLLBACK'); }
  } finally { c.release(true); }
} catch (e) { out(`ERR ${e.code ?? ''} ${e.message}`); }
await server.close();
out('END');
