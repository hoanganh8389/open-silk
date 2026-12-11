// @bizcity-layer P+A data
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-10-29 10:24 PM Johnny Chu - Chu Hoàng Anh] INIT — khởi tạo Bizcity Core Framework: sổ cái chỉ thêm, cửa nạp sự việc, CANON, hợp đồng, bộ kiểm chuẩn.
// [2026-10-30 09:58 AM Johnny Chu - Chu Hoàng Anh] PHASE-002 — nhãn lớp @bizcity-layer, đồ thị phụ thuộc mốc, bản nháp API module-sdk.
// [2026-10-30 12:10 PM Johnny Chu - Chu Hoàng Anh] ADR-0007 — chuẩn hoá mã lỗi, quan sát, bộ giám sát, cài nhanh, kiến trúc, đóng góp.
// [2026-10-30 09:23 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 — cô lập đơn vị bằng RLS.
// [2026-11-01 12:04 AM Johnny Chu - Chu Hoàng Anh] PHASE-018 — readWithTimeout: giao dịch chỉ đọc có statement_timeout cho bộ thu số đo (trần thời gian ở CSDL, không hẹn giờ — SC-EVT-1)
// [2026-11-01 04:13 PM Johnny Chu - Chu Hoàng Anh] ADR-0010 — OpenTelemetry từ lõi (PHASE-018 W5): span ở khớp nối Platform + cổng Kernel, lọc thuộc tính, traceparent qua outbox
// [2026-11-01 04:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-010 — dời từ apps/api/src/db/client.ts sang packages/platform (@bizcity/platform, D010-7 chặng 2); import tương đối viết lại theo chỗ mới
// [2026-11-21 09:23 PM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B1 (ADR-0036): `pool` là pool của site ngầm định, đăng ký vào bộ định tuyến db/site.ts; mỗi lần mượn kết nối lấy pool của site đang chạy (poolOf); đóng db = đóng mọi pool site
/**
 * Kết nối PostgreSQL dùng chung cho toàn ứng dụng.
 *
 * - `db`   : đối tượng Kysely để viết truy vấn có kiểm tra kiểu.
 * - `Db`   : kiểu của db HOẶC một giao dịch (Transaction) — các repository nhận
 *            tham số kiểu này để chạy được cả trong và ngoài giao dịch.
 */
import { Kysely, PostgresDialect, sql, type Transaction } from 'kysely';
import pg from 'pg';
import { env } from '../config/env.js';
import type { Database } from './types.js';
import { observeDbQuery } from '../core/metrics.js';
import { currentRequest } from '../core/request-context.js';
import { traceDbQuery } from '../core/tracing.js';
// [2026-11-29 02:49 PM Johnny Chu - Chu Hoàng Anh] S006-I1-2 — Bàn soi (ADR-0006): câu SQL theo nơi gọi, chỉ trong bộ nhớ; tắt ⇒ trả về ngay
import { inspectDbQuery } from '../inspect/collector.js';
import { DEFAULT_SITE_ID, endAllSitePools, guardPoolClient, LAZY_POOL, poolOf, registerSitePool, watchPoolErrors } from './site.js';

// numeric (1700) và int8 (20): giữ dạng chuỗi để không mất chính xác; date (1082): giữ chuỗi YYYY-MM-DD.
pg.types.setTypeParser(1082, (v) => v);

/**
 * Pool của site ngầm định (DATABASE_URL). Chế độ một site (PHASE-039 B1) chỉ có site này; mã cũ dùng thẳng `pool` (migration,
 * script cài đặt, số đo) vẫn chạy như trước. Truy vấn nghiệp vụ đi qua `db`, mượn kết nối theo site đang chạy (db/site.ts).
 */
// [2026-12-10 09:13 PM Johnny Chu - Chu Hoàng Anh] L-182 — tạo pool LƯỜI ở lần dùng đầu: nạp module không đọc env (env sai ⇒ điểm vào báo UAR_CONFIG_MISSING một dòng)
let realPool: pg.Pool | undefined;
function defaultPool(): pg.Pool {
  if (!realPool) {
    realPool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 10 });
    watchPoolErrors(realPool);
  }
  return realPool;
}
/**
 * Lazily created `pg.Pool` for the default site (`DATABASE_URL`, max 10), exposed through a proxy for legacy direct use; business queries should go through `db`.
 * @bizcity-role DAT ADP
 */
export const pool: pg.Pool = new Proxy({} as pg.Pool, {
  get(_t, k) {
    if (k === LAZY_POOL) return true;
    const p = defaultPool();
    const v = Reflect.get(p, k, p);
    return typeof v === 'function' ? v.bind(p) : v;
  },
  set: (_t, k, v) => Reflect.set(defaultPool(), k, v),
  has: (_t, k) => Reflect.has(defaultPool(), k),
});
registerSitePool(DEFAULT_SITE_ID, pool);

/**
 * Cô lập đơn vị ở tầng CSDL (RLS, migration 0041, PHASE-007): mỗi lần mượn kết nối, đặt bizcity.tenant_id = đơn vị của yêu cầu
 * đang chạy (core/request-context.ts), hoặc rỗng khi không có (migration, seed, dispatcher, đăng nhập). Ghi nhớ giá trị theo kết
 * nối nên chỉ tốn thêm một câu khi đơn vị đổi. Đặt ngoài giao dịch (set_config(..., false)) nên giữ qua BEGIN / ROLLBACK.
 */
const tenantOf = new WeakMap<pg.PoolClient, string>();
const tenantPool = {
  async connect(): Promise<pg.PoolClient> {
    // Site trước, đơn vị sau (ADR-0036): pool chọn database của site; RLS bên trong database đó chọn đơn vị như trước.
    const client = guardPoolClient(await poolOf().connect()); // [2026-12-10 08:55 AM Johnny Chu - Chu Hoàng Anh] L-202 — kết nối đang mượn rơi không làm sập tiến trình
    const want = currentRequest()?.tenantId ?? '';
    // [2026-11-21 Nguyễn Văn Thủy] kèm chi nhánh đang làm việc của yêu cầu (sổ chứng từ chung ghi nơi lập, 0177) (đóng góp)
    const wb = currentRequest()?.workBranch ?? '';
    const key = `${want}|${wb}`;
    const fresh = !tenantOf.has(client);
    if (fresh || tenantOf.get(client) !== key) {
      try {
        // DB_SET_ROLE (test / CI): chuyển sang vai trò không superuser một lần mỗi kết nối — superuser luôn vượt RLS.
        // set_config('role', …) tương đương SET ROLE nhưng nhận tham số (không ghép chuỗi vào SQL — R-SEC).
        if (fresh && env.DB_SET_ROLE) await client.query(`SELECT set_config('role', $1, false)`, [env.DB_SET_ROLE]);
        await client.query(`SELECT set_config('bizcity.tenant_id', $1, false), set_config('bizcity.chi_nhanh_lam_viec', $2, false)`, [want, wb]);
      } catch (err) {
        client.release(err as Error);
        throw err;
      }
      tenantOf.set(client, key);
    }
    return client;
  },
  end: () => endAllSitePools(),
};

/**
 * Shared Kysely instance whose pool picks the current site's database and sets `bizcity.tenant_id` (RLS) per connection from the request context; logs query metrics and spans.
 * @bizcity-role DAT GRD
 */
export const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: tenantPool }),
  // Số đo thời gian / lỗi truy vấn cho Prometheus (bizcity_db_query_duration_seconds) — chỉ loại câu, không nội dung SQL.
  // Span CSDL (S5, ADR-0010): loại câu + bảng, chỉ khi đang có span cha; không câu SQL, không tham số.
  log: (e) => {
    observeDbQuery(e.query.sql, e.queryDurationMillis, e.level === 'error');
    traceDbQuery(e.query.sql, e.queryDurationMillis, e.level === 'error');
    inspectDbQuery(e.query.sql, e.queryDurationMillis, e.level === 'error');
  },
});

/**
 * Kysely handle accepted by data functions: either the root `Kysely<Database>` or an open `Transaction<Database>`.
 * @bizcity-role CTR DAT
 */
export type Db = Kysely<Database> | Transaction<Database>;

/**
 * Giao dịch CHỈ ĐỌC có trần thời gian ở CSDL (statement_timeout cục bộ của giao dịch): câu quá giờ bị PostgreSQL huỷ, kết nối
 * trả về pool. Bộ thu số đo dùng để một câu đếm chậm không treo lượt đọc /metrics, không giữ kết nối của đường ghi sổ.
 * @bizcity-role DAT
 */
export async function readWithTimeout<T>(ms: number, fn: (tx: Transaction<Database>) => Promise<T>): Promise<T> {
  return db.transaction().execute(async (trx) => {
    await sql`SET TRANSACTION READ ONLY`.execute(trx);
    await sql`SELECT set_config('statement_timeout', ${String(ms)}, true)`.execute(trx);
    return fn(trx);
  });
}

/**
 * Đổi giá trị numeric (chuỗi) sang number. Dùng ở tầng repository.
 * @bizcity-role FND DAT
 */
export function toNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === 'number' ? value : Number(value);
}

/**
 * Destroy the shared `db` instance, ending all site connection pools; call on shutdown.
 * @bizcity-role DAT RNT
 */
export async function closeDb(): Promise<void> {
  await db.destroy();
}
