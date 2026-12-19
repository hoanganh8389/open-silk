// @bizcity-layer P data
// [2026-12-19 03:21 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01-R (ADR-0020) — làm mới thống kê bảng sau lần nhập lớn qua hàm lõi bizcity_refresh_stats (migration 0027).
//   Vai chạy của app không ANALYZE được (PG 16 bỏ qua âm thầm) ⇒ gọi hàm SECURITY DEFINER. Không bao giờ ném: lần nhập đã ghi không hỏng vì bước này;
//   kết quả khác 'analyzed' ⇒ một dòng cảnh báo (bảng, số dòng, mã lỗi — không dữ liệu). Nội bộ lõi, không xuất ra API công khai.
// [2026-12-19 03:40 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01-R — tách gọi / lùi / cảnh báo thành hàm nhỏ (độ phức tạp ≤ ngưỡng R-STD-LCQ-1); hành vi không đổi.
// [2026-12-19 03:49 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01-R — SAVEPOINT bằng câu cố định sql`…` (không sql.raw — SEC-1).
import { sql } from 'kysely';
import type { Db } from './client.js';

/** Lần nhập ghi ít nhất ngần này dòng thì làm mới thống kê (ADR-0020 D1); ít hơn ⇒ để autovacuum. */
export const REFRESH_STATS_MIN_ROWS = 1000;

/** Kết quả: đã ANALYZE · chủ hàm cũng không có quyền (bảng module của vai khác) · dưới ngưỡng · lỗi (hàm thiếu, không được EXECUTE…). */
export type RefreshStatsResult = 'analyzed' | 'not_owner' | 'below_threshold' | 'failed';

const warn = (msg: string) => process.emitWarning(msg, { code: 'BIZCITY_REFRESH_STATS' });
const errCode = (e: unknown) => String((e as { code?: unknown }).code ?? (e as Error)?.name ?? 'Error').slice(0, 40);

async function call(q: Db, table: string): Promise<'analyzed' | 'not_owner'> {
  const r = await sql<{ r: string }>`SELECT bizcity_refresh_stats(${table}::regclass) AS r`.execute(q);
  return r.rows[0]?.r === 'analyzed' ? 'analyzed' : 'not_owner';
}

async function undo(q: Db): Promise<void> {
  await sql`ROLLBACK TO SAVEPOINT bizcity_refresh_stats`.execute(q);
  await sql`RELEASE SAVEPOINT bizcity_refresh_stats`.execute(q);
}

/**
 * Làm mới thống kê `table` sau khi ghi `rows` dòng. `inTransaction`: đang ở trong giao dịch còn mở ⇒ bọc SAVEPOINT để lỗi chỉ lùi bước này;
 * ANALYZE trong giao dịch vẫn đếm các dòng chính giao dịch đó vừa ghi. Ngoài giao dịch ⇒ gọi thẳng.
 */
export async function refreshTableStats(q: Db, table: string, rows: number, opts: { inTransaction?: boolean } = {}): Promise<RefreshStatsResult> {
  if (rows < REFRESH_STATS_MIN_ROWS) return 'below_threshold';
  const sp = opts.inTransaction === true;
  try {
    if (sp) await sql`SAVEPOINT bizcity_refresh_stats`.execute(q);
    const out = await call(q, table);
    if (sp) await sql`RELEASE SAVEPOINT bizcity_refresh_stats`.execute(q);
    if (out === 'not_owner') warn(`Làm mới thống kê ${table} sau ${rows} dòng: bỏ qua (not_owner — chủ hàm bizcity_refresh_stats không có quyền ANALYZE bảng này)`);
    return out;
  } catch (e) {
    if (sp) await undo(q).catch(() => undefined); // nuot-loi: giao dịch đã hỏng thì lỗi gốc tự lộ ở bước sau
    warn(`Làm mới thống kê ${table} sau ${rows} dòng không được (${errCode(e)}) — lần nhập vẫn giữ; autovacuum sẽ làm sau`);
    return 'failed';
  }
}
