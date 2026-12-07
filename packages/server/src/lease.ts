// @bizcity-layer S server
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-06 03:00 AM Johnny Chu - Chu Hoàng Anh] UAR-01c (ADR-0012, docs/uar/20 §5 bước 10) — LEASE nhẹ cho vòng nền: tại một thời điểm, chỉ MỘT tiến trình (trên cùng CSDL) chạy thân vòng cùng tên.
//   Không dựng bộ hẹn giờ mới: lõi đã có registerEventLoop / startEventRuntime (chỗ hẹn giờ duy nhất, SC-EVT-1). Lease chỉ lo phần "hai bản API cùng chạy" cho vòng chưa tự claim dòng.
//   Vòng đã claim bằng FOR UPDATE SKIP LOCKED (vd open-cake retryChannelCommands, peer-delivery của lõi) KHÔNG cần lease.
//   Cơ chế: pg_try_advisory_lock(LEASE_CLASS, hashtext(tên)) trên MỘT kết nối giữ suốt lượt chạy. Không lấy được ⇒ bỏ lượt (không chờ, không xếp hàng). Nhả ở finally;
//   nhả lỗi ⇒ huỷ kết nối (đóng phiên là Postgres tự nhả khoá). Tiến trình chết ⇒ phiên đóng ⇒ khoá tự nhả: không có lease "mồ côi" phải dọn.
//   Khoá theo CSDL của pool ngầm định: một lease cho mọi site của vòng (vòng tự lặp site bằng eachSite).

/** Lớp khoá tư vấn của lease vòng nền (727001 là của migrate — db/migrate.ts). */
export const LEASE_CLASS = 727002;

export interface LeaseClient { query(text: string, values?: unknown[]): Promise<{ rows: { ok?: boolean }[] }>; release(destroy?: boolean): void }
export interface LeasePool { connect(): Promise<LeaseClient> }

export type LeaseResult<T> = { ran: true; value: T } | { ran: false };

/** Chạy `fn` nếu lấy được lease `name`; không thì trả `{ ran: false }` ngay. Lỗi của `fn` ném tiếp (lease vẫn được nhả). */
export async function withLease<T>(pool: LeasePool, name: string, fn: () => Promise<T>): Promise<LeaseResult<T>> {
  const c = await pool.connect();
  let held = false;
  let destroy = false;
  try {
    const r = await c.query('SELECT pg_try_advisory_lock($1::int, hashtext($2)) AS ok', [LEASE_CLASS, name]);
    held = r.rows[0]?.ok === true;
    if (!held) return { ran: false };
    return { ran: true, value: await fn() };
  } finally {
    if (held) {
      try { await c.query('SELECT pg_advisory_unlock($1::int, hashtext($2))', [LEASE_CLASS, name]); } catch { destroy = true; } // nuot-loi: nhả lỗi ⇒ huỷ phiên, Postgres tự nhả
    }
    c.release(destroy);
  }
}

/** Vòng của app, cùng hình với `EventLoop` của lõi (`core/events.ts`). */
export interface AppLoop {
  name: string;
  everyMs: number;
  run(onSiteError: (siteId: string, err: unknown) => void): Promise<void>;
  setLogger?(log: { warn: (o: object, m?: string) => void; error: (o: object, m?: string) => void } | null): void;
}

/**
 * Bọc thân vòng bằng lease cùng tên: nhiều bản API cùng chạy thì mỗi lượt chỉ một bản làm. Pool lấy lúc chạy (sau khi server đã kiểm config).
 *   loops: [{ name: 'cake.reconcile-orders', everyMs: 300_000, run: leased('cake.reconcile-orders', (onSiteError) => reconcileSentOrders()) }]
 * Mỗi lượt giữ một kết nối của pool tới hết lượt (pool mặc định 10).
 */
export function leased(name: string, run: AppLoop['run']): AppLoop['run'] {
  return async (onSiteError) => {
    const { pool } = await import('@bizcity/platform/db/client');
    await withLease(pool as unknown as LeasePool, name, () => run(onSiteError));
  };
}
