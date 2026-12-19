// @bizcity-layer P data
// [2026-12-19 03:21 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01-R (ADR-0020) — làm mới thống kê bảng sau lần nhập lớn qua hàm lõi bizcity_refresh_stats (migration 0027).
//   Vai chạy của app không ANALYZE được (PG 16 bỏ qua âm thầm) ⇒ gọi hàm SECURITY DEFINER. Không bao giờ ném: lần nhập đã ghi không hỏng vì bước này;
//   kết quả khác 'analyzed' ⇒ một dòng cảnh báo (bảng, số dòng, mã lỗi — không dữ liệu). Nội bộ lõi, không xuất ra API công khai.
import { sql } from 'kysely';
import type { Db } from './client.js';

/** Lần nhập ghi ít nhất ngần này dòng thì làm mới thống kê (ADR-0020 D1); ít hơn ⇒ để autovacuum. */
export const REFRESH_STATS_MIN_ROWS = 1000;

/** Kết quả: đã ANALYZE · chủ hàm cũng không có quyền (bảng module của vai khác) · dưới ngưỡng · lỗi (hàm thiếu, không được EXECUTE…). */
export type RefreshStatsResult = 'analyzed' | 'not_owner' | 'below_threshold' | 'failed';

/**
 * Làm mới thống kê `table` sau khi ghi `rows` dòng. `inTransaction`: đang ở trong giao dịch còn mở (nhập nền) ⇒ bọc SAVEPOINT để lỗi chỉ lùi bước này;
 * ANALYZE trong giao dịch vẫn đếm các dòng chính giao dịch đó vừa ghi. Ngoài giao dịch (sau commit) ⇒ gọi thẳng.
 */
export async function refreshTableStats(q: Db, table: string, rows: number, opts: { inTransaction?: boolean } = {}): Promise<RefreshStatsResult> {
  if (rows < REFRESH_STATS_MIN_ROWS) return 'below_threshold';
  const sp = opts.inTransaction === true;
  try {
    if (sp) await sql`SAVEPOINT bizcity_refresh_stats`.execute(q);
    const r = await sql<{ r: string }>`SELECT bizcity_refresh_stats(${table}::regclass) AS r`.execute(q);
    if (sp) await sql`RELEASE SAVEPOINT bizcity_refresh_stats`.execute(q);
    const out = r.rows[0]?.r === 'analyzed' ? 'analyzed' : 'not_owner';
    if (out !== 'analyzed') process.emitWarning(`Làm mới thống kê ${table} sau ${rows} dòng: bỏ qua (not_owner — chủ hàm bizcity_refresh_stats không có quyền ANALYZE bảng này)`, { code: 'BIZCITY_REFRESH_STATS' });
    return out;
  } catch (e) {
    if (sp) await sql`ROLLBACK TO SAVEPOINT bizcity_refresh_stats`.execute(q).then(() => sql`RELEASE SAVEPOINT bizcity_refresh_stats`.execute(q)).catch(() => undefined); // nuot-loi: giao dịch đã hỏng thì lỗi gốc tự lộ ở bước sau
    const code = String((e as { code?: unknown }).code ?? (e as Error)?.name ?? 'Error').slice(0, 40);
    process.emitWarning(`Làm mới thống kê ${table} sau ${rows} dòng không được (${code}) — lần nhập vẫn giữ; autovacuum sẽ làm sau`, { code: 'BIZCITY_REFRESH_STATS' });
    return 'failed';
  }
}
