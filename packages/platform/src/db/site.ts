// @bizcity-layer P data
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-21 09:23 PM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B1 (ADR-0036, R-SITE-3, R-SITE-5): bộ định tuyến CSDL theo site ở chế độ một site — mã site trong ngữ cảnh yêu cầu, pool theo site, forEachSite cho việc nền; hành vi không đổi
/**
 * BỘ ĐỊNH TUYẾN CSDL THEO SITE (ADR-0036; PHASE-039 B1).
 *
 * Site = một tên miền + một database PostgreSQL riêng (R-SITE-1). Mỗi site có một pool kết nối; `db` (db/client.ts) mượn kết nối
 * từ pool của site trong ngữ cảnh yêu cầu đang chạy. Kernel, module, Rulepack không gọi tệp này (R-SITE-5).
 *
 *   currentSiteId()        site của yêu cầu đang chạy (RequestContext.siteId); chưa gắn thì là site ngầm định
 *   poolOf(siteId?)        pool của site; site không có trong bộ định tuyến → SITE_NOT_FOUND, KHÔNG rơi về site khác
 *   withSite(siteId, fn)   chạy fn trong ngữ cảnh của một site (giữ mã yêu cầu / mã tương quan đang có)
 *   forEachSite(fn)        việc nền lặp từng site; lỗi của site này không chặn site sau khi có onError
 *
 * B1 — CHỈ CHẾ ĐỘ MỘT SITE: bộ định tuyến có đúng một site `default` (pool của DATABASE_URL, đăng ký ở db/client.ts); hành vi như
 * trước PHASE-039. Việc của B2 (chưa làm ở đây): Site Registry trong database điều khiển, nhận site theo tên miền, SITE_MODE=multi
 * và luật "đóng khi thiếu" (R-SITE-3): ở chế độ nhiều site, thiếu mã site trong ngữ cảnh phải báo SITE_CONTEXT_MISSING thay cho
 * việc dùng site ngầm định như dưới đây.
 */
// [2026-11-22 12:37 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B2a (R-SITE-3): chế độ multi đóng khi thiếu — không có site trong ngữ cảnh thì SITE_CONTEXT_MISSING, không dùng site ngầm định
import type pg from 'pg';
import { env } from '../config/env.js';
import { currentRequest, withRequestContext } from '../core/request-context.js';

/**
 * Site ngầm định của bản cài một công ty (SITE_MODE=single): database của DATABASE_URL.
 * @bizcity-role RNT DAT
 */
export const DEFAULT_SITE_ID = 'default';

/**
 * Deployment site mode: `single` (one company database) or `multi` (one database per site).
 * @bizcity-role CTR RNT
 */
export type SiteMode = 'single' | 'multi';
// [2026-12-10 09:10 PM Johnny Chu - Chu Hoàng Anh] L-182 — đọc SITE_MODE lúc dùng, không lúc import (env nạp lười); test vẫn đặt được bằng setSiteModeForTest
let modeSet: SiteMode | undefined;
const mode = (): SiteMode => modeSet ?? env.SITE_MODE;

/**
 * Chế độ site đang chạy (SITE_MODE).
 * @bizcity-role RNT
 */
export function siteMode(): SiteMode {
  return mode();
}

/**
 * Đổi chế độ lúc chạy. Chỉ cho test: bản cài đọc SITE_MODE một lần lúc khởi động.
 * @bizcity-role TST
 */
export function setSiteModeForTest(next: SiteMode): void {
  modeSet = next;
}

/**
 * Site routing error code: `SITE_NOT_FOUND` or `SITE_CONTEXT_MISSING`.
 * @bizcity-role CTR GRD
 */
export type SiteErrorCode = 'SITE_NOT_FOUND' | 'SITE_CONTEXT_MISSING';

/**
 * Lỗi định tuyến site. Không mang tên database, chuỗi kết nối hay danh sách site khác.
 * @bizcity-role GRD RNT
 */
export class SiteRoutingError extends Error {
  constructor(readonly code: SiteErrorCode, message: string) {
    super(message);
    this.name = 'SiteRoutingError';
  }
}

const pools = new Map<string, pg.Pool>();

// [2026-12-10 08:55 AM Johnny Chu - Chu Hoàng Anh] L-202 — nghe lỗi mất kết nối CSDL ở pool và ở kết nối đang mượn (open-ketoan B4c-2)
/**
 * Kết nối CSDL rơi (CSDL khởi động lại, `pg_terminate_backend`, mạng đứt) phát sự kiện `error` trên client pg. pg-pool chỉ nghe khi
 * kết nối RẢNH (và chuyển tiếp lên `pool.on('error')`), gỡ trình nghe khi cho mượn — không ai nghe thì Node ném `uncaughtException`
 * và tiến trình API thoát (installProcessHandlers, R-LOG-3), kéo theo mọi yêu cầu đang chạy. Câu đang chạy trên kết nối đó đã nhận lỗi
 * qua promise (giao dịch huỷ, yêu cầu báo lỗi); pool tự bỏ kết nối hỏng. Ở đây chỉ ghi một dòng warn (R-LOG-7: thử lại được).
 */
function connectionLost(err: unknown): void {
  void import('../core/logger.js').then(
    (l) => { l.writeSync('warn', { evt: 'bizcity.db.connection_lost', msg: 'Mất kết nối CSDL — pool bỏ kết nối này; câu đang chạy trên nó báo lỗi', errFp: l.errFp(err), err: l.serializeError(err) }, { service: 'api' }); },
    () => undefined,
  );
}
const guarded = new WeakSet<object>();

/**
 * Gắn trình nghe `error` (một lần) cho kết nối vừa mượn từ pool của site — xem connectionLost (L-202). Trả lại chính kết nối.
 * @bizcity-role DAT TRS
 */
export function guardPoolClient<C extends pg.PoolClient>(client: C): C {
  return guardClient(client);
}

// [2026-12-10 07:37 PM Johnny Chu - Chu Hoàng Anh] L-204 — cùng trình nghe cho `pg.Client` thô và pool ngoài bộ định tuyến site
/**
 * `pg.Client` thô (migrate, module-db, vai chạy, sao lưu / khôi phục / tạo / xoá site) và pool điều khiển cũng phát `error` khi
 * CSDL ngắt kết nối lúc chúng rảnh — vd khôi phục site gọi `pg_terminate_backend` mọi kết nối vào CSDL site. Không ai nghe ⇒
 * `uncaughtException`, tiến trình thoát (L-202 mới phủ pool site và kết nối mượn từ đó). Bọc lúc tạo: `guardClient(new pg.Client(…))`.
 * Đối tượng không có `.on` (giả trong test) ⇒ bỏ qua. Trả lại chính đối tượng.
 * @bizcity-role DAT TRS
 */
export function guardClient<C extends object>(client: C): C {
  const c = client as C & { on?: (ev: 'error', fn: (e: unknown) => void) => unknown };
  if (!guarded.has(client) && typeof c.on === 'function') {
    guarded.add(client);
    c.on('error', connectionLost);
  }
  return client;
}

/**
 * Đăng ký pool của một site. Một mã site chỉ có một pool; đăng ký lại cùng pool thì bỏ qua.
 * @bizcity-role DAT RNT
 */
// [2026-12-10 09:13 PM Johnny Chu - Chu Hoàng Anh] L-182 — dấu của pool lười: registerSitePool không chạm vào nó (chạm ⇒ tạo pool ⇒ đọc env)
export const LAZY_POOL: unique symbol = Symbol('bizcity.lazyPool');

/**
 * Gắn trình nghe `error` (một lần) cho pool — xem connectionLost (L-202). Đối tượng pool giả (test) không có .on ⇒ bỏ qua.
 * @bizcity-role DAT TRS
 */
export function watchPoolErrors(pool: pg.Pool): void {
  if (!guarded.has(pool) && typeof pool.on === 'function') {
    guarded.add(pool);
    pool.on('error', connectionLost); // L-202: kết nối rảnh rơi
  }
}

/**
 * Register the connection pool for a site and watch it for connection errors; throws if a different pool is already registered for that site.
 * @bizcity-role DAT RNT
 */
export function registerSitePool(siteId: string, pool: pg.Pool): void {
  const cur = pools.get(siteId);
  if (cur && cur !== pool) throw new Error(`Site "${siteId}" đã có pool: không đăng ký pool thứ hai cho cùng một site`);
  // [2026-12-10 09:13 PM Johnny Chu - Chu Hoàng Anh] L-182 — pool lười (db/client.ts) tự gắn trình nghe lúc được tạo; chạm .on ở đây sẽ tạo pool (đọc env) ngay lúc nạp module
  if (!(pool as unknown as Record<symbol, unknown>)[LAZY_POOL]) watchPoolErrors(pool);
  pools.set(siteId, pool);
}

/**
 * Mã các site đang có trong bộ định tuyến, theo thứ tự đăng ký.
 * @bizcity-role RNT
 */
export function listSiteIds(): string[] {
  return [...pools.keys()];
}

/**
 * Site của yêu cầu đang chạy. Chế độ single: chưa gắn site thì là site ngầm định. Chế độ multi: chưa gắn site thì ném
 * SITE_CONTEXT_MISSING — không truy vấn nào chạy, không rơi về site ngầm định (R-SITE-3).
 * @bizcity-role RNT GRD
 */
export function currentSiteId(): string {
  const id = currentRequest()?.siteId;
  if (id) return id;
  if (mode() === 'multi') throw new SiteRoutingError('SITE_CONTEXT_MISSING', 'Chưa xác định site của yêu cầu: không chạy truy vấn (SITE_MODE=multi)');
  return DEFAULT_SITE_ID;
}

/**
 * Pool của một site (mặc định: site đang chạy). Không có thì ném SITE_NOT_FOUND, không bao giờ trả pool của site khác.
 * @bizcity-role DAT RNT
 */
export function poolOf(siteId: string = currentSiteId()): pg.Pool {
  const pool = pools.get(siteId);
  if (!pool) throw new SiteRoutingError('SITE_NOT_FOUND', `Không có site "${siteId}" trong bộ định tuyến CSDL`);
  return pool;
}

/**
 * Chạy fn trong ngữ cảnh của một site. Giữ mã yêu cầu, mã tương quan, đơn vị của ngữ cảnh đang có; ngoài yêu cầu thì tạo mã riêng.
 * @bizcity-role RNT GRD
 */
export function withSite<T>(siteId: string, fn: () => T): T {
  const cur = currentRequest();
  const base = cur ?? { requestId: `site:${siteId}`, correlationId: `site:${siteId}` };
  return withRequestContext({ ...base, siteId }, fn);
}

/**
 * Việc nền chạy lần lượt trên từng site, mỗi lượt trong ngữ cảnh của site đó (D039-8).
 * Có onError: lỗi của một site được báo và bỏ qua, các site sau vẫn chạy. Không có onError: lỗi đầu tiên dừng vòng lặp.
 * @bizcity-role RNT
 */
// [2026-11-22 11:04 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B2c (D039-8): việc nền bỏ pool tạm của Site Provisioner (prov:…) và, ở chế độ multi, site ngầm định
export async function forEachSite(
  fn: (siteId: string) => Promise<void>,
  onError?: (siteId: string, err: unknown) => void,
): Promise<void> {
  for (const siteId of backgroundSiteIds()) {
    try {
      await withSite(siteId, () => fn(siteId));
    } catch (err) {
      if (!onError) throw err;
      onError(siteId, err);
    }
  }
}

/**
 * Đóng mọi pool đã đăng ký (tắt ứng dụng). Gỡ khỏi bộ định tuyến trước khi đóng để không đóng một pool hai lần.
 * @bizcity-role DAT RNT
 */
export async function endAllSitePools(): Promise<void> {
  const all = [...pools.values()];
  pools.clear();
  await Promise.all(all.map((p) => p.end()));
}

// [2026-11-22 12:47 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B2b (D039-5, R-SITE-4): mã site trong vé đăng nhập / vé ứng dụng
/**
 * Claim `sid` của một vé có được nhận ở yêu cầu đang chạy không (R-SITE-4).
 * - Có `sid`: phải đúng site của yêu cầu; ngoài ngữ cảnh site ở chế độ multi thì không nhận.
 * - Không có `sid` (vé cấp trước PHASE-039 B2b): chỉ nhận ở chế độ single — vé của bản cài một công ty vẫn dùng được tới hết hạn.
 * @bizcity-role GRD
 */
export function ticketSiteAccepted(sid: unknown): boolean {
  if (sid === undefined) return mode() === 'single';
  if (typeof sid !== 'string' || !sid) return false;
  try {
    return sid === currentSiteId();
  } catch {
    return false;
  }
}

// [2026-11-22 10:16 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B2d (R-SITE-6): khoá bộ đệm có mã site
/**
 * Khoá bộ đệm trong bộ nhớ có mã site (R-SITE-6): `tenant_id`, `user_id` là số tự tăng của từng database nên trùng nhau giữa
 * các site. Chế độ multi ngoài ngữ cảnh site → SITE_CONTEXT_MISSING (không đọc nhầm bộ đệm của site khác).
 * @bizcity-role GRD FND
 */
export function siteScopedKey(key: string): string {
  return `${currentSiteId()}\u0001${key}`;
}

// [2026-11-22 10:36 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B4b: gỡ pool tạm của Site Provisioner
/**
 * Gỡ một site khỏi bộ định tuyến và đóng pool của nó (pool tạm lúc khởi tạo site). Không có thì bỏ qua.
 * @bizcity-role DAT RNT
 */
export async function unregisterSitePool(siteId: string): Promise<void> {
  const pool = pools.get(siteId);
  if (!pool) return;
  pools.delete(siteId);
  await pool.end();
}

// [2026-11-22 11:04 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B2c (D039-8): các site việc nền chạy qua
/**
 * Site mà việc nền (dispatcher sự kiện, đồng hồ) chạy qua: mọi site đã đăng ký, trừ pool tạm của Site Provisioner (`prov:…` —
 * database đang tạo dở) và, ở chế độ multi, site ngầm định (DATABASE_URL chỉ dùng cho kiểm sống / số đo, không phải site của khách).
 * @bizcity-role RNT
 */
export function backgroundSiteIds(): string[] {
  return listSiteIds().filter((id) => !id.startsWith('prov:') && !(mode() === 'multi' && id === DEFAULT_SITE_ID));
}
