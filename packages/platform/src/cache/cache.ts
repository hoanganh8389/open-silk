// @bizcity-layer P core
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-1 — lớp cache chung (ADR-0007, FND-11): defineCache — lõi tự ghép site / đơn vị vào khoá, hạn + phiên bản, LRU, chống dồn nạp, số đo theo vùng tên
/**
 * LỚP CACHE CHUNG (ADR-0007; PHASE-006 · 20). Chỉ trong bộ nhớ của tiến trình (L1). Không là nguồn sự thật: không cho ghi dựa trên đệm.
 *
 *   defineCache<T>({ name, scope, ttlMs, max })   một vùng tên; trùng tên ⇒ ném (như trùng mã action)
 *   cache.get(key, { version }, load)             trúng ⇒ trả; trượt / hết hạn / khác phiên bản ⇒ nạp; nhiều lời gọi cùng khoá ⇒ nạp một lần
 *   cache.wrapSync(key, opts, loadSync)           [2026-12-02 08:24 PM Johnny Chu - Chu Hoàng Anh] S006-C2-4 — như get có hàm nạp, nhưng hàm nạp đồng bộ (tệp manifest / workflow)
 *   cache.peek(key, { version })                  chỉ đọc đệm, không nạp, không đếm
 *   cache.set(key, value, { version })            ghi thẳng (vd vừa đọc xong ở chỗ khác)
 *   cache.forget(key) / forgetScope() / forgetAll()   xoá một khoá / mọi khoá của site (+ đơn vị) đang chạy / cả vùng tên
 *   listCaches()                                  số đếm từng vùng tên (Bàn soi, số đo) — không khoá, không giá trị
 *   listCaches({ tenantId })                      [2026-12-02 03:22 PM Johnny Chu - Chu Hoàng Anh] Q-I-6 — chỉ số đếm của MỘT đơn vị (Bàn soi của người dev đơn vị đó); không truyền ⇒ cả tiến trình (cổng Vận hành)
 *
 * [2026-11-29 04:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 — khớp chuẩn bizcity_cache@1 (bizcity-platform docs/standard/BIZCITY-CACHE-v1.md, chủ duyệt 2026-11-25):
 *   R-CACHE-3        hạn mặc định 5 phút; khai hạn dài hơn ⇒ ném lúc khai. Không có mục "không hết hạn".
 *   R-STD-CACHE-1    tên theo chuẩn: get / set / del / wrap. wrap = get có hàm nạp; get không hàm nạp = chỉ đọc đệm; del = forget.
 *   R-STD-CACHE-4    mỗi vùng tên khai `invalidatedBy`: cái gì làm đệm cũ (bắt buộc, hiện ở listCaches).
 *   SC-CACHE-P2      CACHE=off ⇒ mọi lần đọc gọi thẳng hàm nạp, không đọc / ghi đệm; kết quả số đo ghi 'bypass'.
 *   Chưa có: lớp adapter redis (chủ chốt Q-C-5: không cho 1.0 — chỉ trong bộ nhớ). Xoá sau commit đã có (S006-C1-4).
 *
 * Phạm vi khoá do LÕI ghép từ ngữ cảnh yêu cầu, người gọi không tự ghép:
 *   'site'   (mặc định) site ⨯ khoá — SITE_MODE=multi mà thiếu site ⇒ currentSiteId() ném (đóng an toàn)
 *   'tenant' site ⨯ đơn vị ⨯ khoá — thiếu đơn vị trong ngữ cảnh ⇒ ném CacheScopeError, không lặng lẽ dùng khoá chung
 *   'global' chỉ khoá — CHỈ cho dữ liệu không thuộc site nào (manifest, tệp workflow). Dữ liệu từ CSDL không được dùng 'global'.
 *
 * Lỗi lúc nạp: không ghi vào đệm, ném lại nguyên lỗi; lời gọi đang chờ cùng khoá nhận cùng lỗi.
 * Số đo (R-OBS-4): bizcity_cache_requests_total{cache,result=hit|miss|stale}, bizcity_cache_evictions_total{cache,reason=lru|forget}
 *   — nhãn là tên vùng (tập nhỏ, khai ở mã), không đơn vị, không khoá.
 */
import { env } from '../config/env.js';
import { Counter } from '../core/metrics.js';
import { currentRequest } from '../core/request-context.js';
import { currentSiteId } from '../db/site.js';
// [2026-11-29 04:11 PM Johnny Chu - Chu Hoàng Anh] S006-I7-1 — Bàn soi thấy từng lần đọc đệm trong yêu cầu (tắt ⇒ trả về ngay)
import { inspectCacheRead } from '../inspect/collector.js';

/**
 * Cache partitioning scope: `site`, `tenant` (keys isolated per tenant) or `global`.
 * @bizcity-role CTR DAT
 */
export type CacheScope = 'site' | 'tenant' | 'global';
/**
 * Version stamp (string or number) an entry must match to be served, e.g. a tenant's authz version.
 * @bizcity-role CTR DAT
 */
export type CacheVersion = string | number;

/**
 * Options for `defineCache`: dotted lowercase `name`, `scope`, `ttlMs` (max 5 minutes), required `invalidatedBy` list and LRU `max` entry count.
 * @bizcity-role CTR DAT
 */
export interface CacheOptions {
  /** Vùng tên: chữ thường, số, chấm, gạch ngang (vd core.authz.extra-roles). Là nhãn số đo. */
  name: string;
  scope?: CacheScope;
  // [2026-11-29 04:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 — R-CACHE-3: hạn ≤ 5 phút, mặc định 5 phút
  /** Hạn mỗi mục (ms), 1 … 300 000. Mặc định 300 000 (5 phút, trần của bizcity_cache@1 R-CACHE-3). */
  ttlMs?: number;
  /** Cái gì làm mục đệm cũ (R-STD-CACHE-4) — vd ['tenants.authz_version đổi', 'forgetRoles']. Bắt buộc, ít nhất một dòng. */
  invalidatedBy: readonly string[];
  /** Trần số mục của vùng tên; vượt ⇒ bỏ mục dùng lâu nhất. Mặc định 1 000. */
  max?: number;
  /** Đồng hồ (ms) — chỉ để test. */
  now?: () => number;
}

/**
 * Per-call cache options: explicit `tenantId` for tenant-scoped caches (mismatch with the request context throws `CacheScopeError`) and an entry `version` to match.
 * @bizcity-role CTR DAT GRD
 */
export interface CacheReadOptions {
  // [2026-11-29 04:14 PM Johnny Chu - Chu Hoàng Anh] S006-C1-2 — scope tenant nhận đơn vị tường minh (ctx.tenant.id của action): runAction gọi thẳng (MCP / CLI) không có đơn vị trong ngữ cảnh yêu cầu
  /** Đơn vị cho scope 'tenant' khi ngữ cảnh yêu cầu không có (action: truyền ctx.tenant.id). Có cả hai mà khác nhau ⇒ ném CacheScopeError. */
  tenantId?: string;
  /** Mục chỉ hợp lệ khi cùng phiên bản (vd tenants.authz_version). Không truyền ⇒ không xét phiên bản. */
  version?: CacheVersion;
}

/**
 * Counters and configuration of one cache namespace (size, max, TTL, invalidation sources, hit/miss/load stats); `size` is null for shared scopes in a tenant view.
 * @bizcity-role CTR TRS
 */
export interface CacheStats {
  name: string;
  scope: CacheScope;
  // [2026-12-02 03:22 PM Johnny Chu - Chu Hoàng Anh] Q-I-6 — xem theo đơn vị: vùng 'tenant' = số mục của đơn vị đó; vùng 'site' / 'global' dùng chung mọi đơn vị ⇒ null (không lộ cỡ của bên khác)
  size: number | null;
  /** Số đếm này chỉ của một đơn vị (listCaches({ tenantId })). */
  tenantView?: boolean;
  max: number;
  ttlMs: number;
  invalidatedBy: readonly string[];
  /** CACHE=off: lần đọc đi thẳng nguồn. */
  bypass: number;
  hits: number;
  misses: number;
  stale: number;
  loads: number;
  loadErrors: number;
  loadMs: number;
  evictions: { lru: number; forget: number };
}

/**
 * Error thrown when a tenant-scoped cache is read or written without a resolvable tenant, or with a `tenantId` that conflicts with the request context.
 * @bizcity-role GRD
 */
export class CacheScopeError extends Error {
  constructor(name: string, why = "phạm vi 'tenant' cần đơn vị (ngữ cảnh yêu cầu hoặc { tenantId }) — không có đơn vị thì không đọc / ghi đệm") {
    super(`defineCache(${name}): ${why}`);
    this.name = 'CacheScopeError';
  }
}

/**
 * In-process cache namespace returned by `defineCache`: `get`/`wrap`/`wrapSync` with a loader, `set`/`del`/`peek`, scoped `forget*` and per-tenant `stats`.
 * @bizcity-role CTR DAT
 */
export interface Cache<T> {
  readonly name: string;
  // [2026-11-29 04:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 — R-STD-CACHE-1: get / set / del / wrap
  /** Có hàm nạp ⇒ như wrap. Không hàm nạp ⇒ chỉ đọc đệm (không nạp, không đếm). */
  get(key: string, opts: CacheReadOptions, load: () => Promise<T>): Promise<T>;
  get(key: string, opts?: CacheReadOptions): T | undefined;
  wrap(key: string, opts: CacheReadOptions, load: () => Promise<T>): Promise<T>;
  // [2026-12-02 08:24 PM Johnny Chu - Chu Hoàng Anh] S006-C2-4 — wrap cho hàm nạp ĐỒNG BỘ (đọc tệp manifest / workflow): cùng phạm vi, hạn, số đếm, CACHE=off; không chống dồn (không có chờ)
  /** Như wrap nhưng hàm nạp đồng bộ. Lỗi nạp: không vào đệm, ném lại nguyên lỗi. */
  wrapSync(key: string, opts: CacheReadOptions, load: () => T): T;
  del(key: string, opts?: Pick<CacheReadOptions, 'tenantId'>): void;
  peek(key: string, opts?: CacheReadOptions): T | undefined;
  set(key: string, value: T, opts?: CacheReadOptions): void;
  forget(key: string, opts?: Pick<CacheReadOptions, 'tenantId'>): void;
  forgetScope(opts?: Pick<CacheReadOptions, 'tenantId'>): void;
  forgetAll(): void;
  /** Không truyền ⇒ cả tiến trình; truyền đơn vị ⇒ chỉ số của đơn vị đó (Q-I-6). */
  stats(tenantId?: string): CacheStats;
}

const NAME = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$/;
const SEP = '\u0001';
const registry = new Map<string, CacheImpl<unknown>>();
const requests = new Counter('bizcity_cache_requests_total', 'Lần đọc lớp cache chung theo vùng tên và kết quả (hit / miss / stale)');
const evictions = new Counter('bizcity_cache_evictions_total', 'Mục bị bỏ khỏi lớp cache chung theo vùng tên và lý do (lru / forget)');
// [2026-11-29 04:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 — R-CACHE-3
/**
 * Upper bound (300 000 ms, five minutes) for a cache entry TTL; `defineCache` rejects any `ttlMs` above it and uses it as the default.
 * @bizcity-role POL DAT
 */
export const CACHE_TTL_MAX_MS = 300_000;
/**
 * CACHE=off (đọc lúc gọi, không lúc nạp tệp — test bật / tắt được).
 * @bizcity-role FND DAT
 */
export const cacheOff = (): boolean => env.CACHE === 'off';

// [2026-12-02 03:22 PM Johnny Chu - Chu Hoàng Anh] Q-I-6 — `t`: đơn vị sở hữu mục (vùng 'tenant'); vùng dùng chung ⇒ không có
interface Entry<T> { value: T; at: number; version?: CacheVersion; t?: string }
type Counts = { bypass: number; hits: number; misses: number; stale: number; loads: number; loadErrors: number; loadMs: number; lru: number; forget: number };
const zero = (): Counts => ({ bypass: 0, hits: 0, misses: 0, stale: 0, loads: 0, loadErrors: 0, loadMs: 0, lru: 0, forget: 0 });

class CacheImpl<T> implements Cache<T> {
  readonly name: string;
  private readonly scope: CacheScope;
  private readonly ttlMs: number;
  private readonly invalidatedBy: readonly string[];
  private readonly max: number;
  private readonly now: () => number;
  private readonly entries = new Map<string, Entry<T>>();
  private readonly inflight = new Map<string, Promise<T>>();
  private readonly c: Counts = zero();
  // [2026-12-02 03:22 PM Johnny Chu - Chu Hoàng Anh] Q-I-6 — số đếm theo đơn vị: lần đọc tính cho đơn vị của lời gọi (vùng 'tenant': đơn vị của khoá; vùng dùng chung: đơn vị đang chạy, không có ⇒ '' hệ thống)
  private readonly byTenant = new Map<string, Counts>();
  private tc(t: string | undefined): Counts { const k = t ?? ''; let x = this.byTenant.get(k); if (!x) { x = zero(); this.byTenant.set(k, x); } return x; }
  /** Cộng một số đếm vào cả tiến trình và đơn vị `t`. */
  private bump(t: string | undefined, k: keyof Counts, by = 1): void { this.c[k] += by; this.tc(t)[k] += by; }
  /** Đơn vị của lời gọi để tính số đếm (không ném: vùng dùng chung không bắt buộc có đơn vị). */
  private who(explicitTenant?: string): string | undefined {
    return explicitTenant ?? currentRequest()?.tenantId;
  }

  constructor(o: CacheOptions) {
    this.name = o.name;
    this.scope = o.scope ?? 'site';
    this.ttlMs = o.ttlMs ?? CACHE_TTL_MAX_MS;
    this.invalidatedBy = [...o.invalidatedBy];
    this.max = o.max ?? 1_000;
    this.now = o.now ?? Date.now;
  }

  /** Tiền tố phạm vi của ngữ cảnh đang chạy ('' cho global). */
  private prefix(explicitTenant?: string): string {
    if (this.scope === 'global') return '';
    const site = currentSiteId();
    if (this.scope === 'site') return `${site}${SEP}`;
    // [2026-11-29 04:14 PM Johnny Chu - Chu Hoàng Anh] S006-C1-2 — scope tenant nhận đơn vị tường minh (ctx.tenant.id của action): runAction gọi thẳng (MCP / CLI) không có đơn vị trong ngữ cảnh yêu cầu
    const fromCtx = currentRequest()?.tenantId;
    if (explicitTenant && fromCtx && explicitTenant !== fromCtx) throw new CacheScopeError(this.name, 'đơn vị truyền vào khác đơn vị của ngữ cảnh yêu cầu');
    const tenant = explicitTenant ?? fromCtx;
    if (!tenant) throw new CacheScopeError(this.name);
    return `${site}${SEP}${tenant}${SEP}`;
  }

  private fresh(e: Entry<T>, opts?: CacheReadOptions): boolean {
    if (opts?.version !== undefined && e.version !== opts.version) return false;
    return this.now() - e.at < this.ttlMs;
  }

  private store(full: string, value: T, version?: CacheVersion, t?: string): void {
    this.entries.delete(full);
    this.entries.set(full, { value, at: this.now(), ...(version !== undefined ? { version } : {}), ...(this.scope === 'tenant' && t ? { t } : {}) });
    while (this.entries.size > this.max) {
      const oldest = this.entries.keys().next().value!;
      const owner = this.entries.get(oldest)?.t;
      this.entries.delete(oldest);
      this.bump(owner, 'lru');
      evictions.inc({ cache: this.name, reason: 'lru' });
    }
  }

  get(key: string, opts: CacheReadOptions, load: () => Promise<T>): Promise<T>;
  get(key: string, opts?: CacheReadOptions): T | undefined;
  get(key: string, opts: CacheReadOptions = {}, load?: () => Promise<T>): Promise<T> | T | undefined {
    return load ? this.wrap(key, opts, load) : this.peek(key, opts);
  }

  async wrap(key: string, opts: CacheReadOptions, load: () => Promise<T>): Promise<T> {
    // [2026-11-29 04:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 — SC-CACHE-P2: CACHE=off ⇒ đi thẳng nguồn (vẫn kiểm phạm vi để lỗi thiếu đơn vị lộ ra cả khi tắt đệm)
    const full = this.prefix(opts.tenantId) + key;
    const t = this.who(opts.tenantId);
    if (cacheOff()) {
      this.bump(t, 'bypass');
      requests.inc({ cache: this.name, result: 'bypass' });
      return load();
    }
    const e = this.entries.get(full);
    if (e && this.fresh(e, opts)) {
      this.bump(t, 'hits');
      requests.inc({ cache: this.name, result: 'hit' });
      this.entries.delete(full);
      this.entries.set(full, e); // LRU: vừa dùng ⇒ cuối hàng
      inspectCacheRead(this.name, 'hit', 0, full);
      return e.value;
    }
    const result = e ? 'stale' : 'miss';
    this.bump(t, result === 'stale' ? 'stale' : 'misses');
    requests.inc({ cache: this.name, result });
    const pending = this.inflight.get(full);
    if (pending) return pending;
    const started = this.now();
    const p = (async () => {
      try {
        const v = await load();
        this.store(full, v, opts.version, t);
        inspectCacheRead(this.name, result, this.now() - started, full);
        return v;
      } catch (err) {
        this.bump(t, 'loadErrors');
        inspectCacheRead(this.name, 'error', this.now() - started, full);
        throw err;
      } finally {
        this.bump(t, 'loads');
        this.bump(t, 'loadMs', this.now() - started);
        this.inflight.delete(full);
      }
    })();
    this.inflight.set(full, p);
    return p;
  }

  // [2026-12-02 08:24 PM Johnny Chu - Chu Hoàng Anh] S006-C2-4 — wrapSync: như wrap, hàm nạp đồng bộ (tệp manifest / workflow đọc bằng readFileSync)
  wrapSync(key: string, opts: CacheReadOptions, load: () => T): T {
    const full = this.prefix(opts.tenantId) + key;
    const t = this.who(opts.tenantId);
    if (cacheOff()) {
      this.bump(t, 'bypass');
      requests.inc({ cache: this.name, result: 'bypass' });
      return load();
    }
    const e = this.entries.get(full);
    if (e && this.fresh(e, opts)) {
      this.bump(t, 'hits');
      requests.inc({ cache: this.name, result: 'hit' });
      this.entries.delete(full);
      this.entries.set(full, e);
      inspectCacheRead(this.name, 'hit', 0, full);
      return e.value;
    }
    const result = e ? 'stale' : 'miss';
    this.bump(t, result === 'stale' ? 'stale' : 'misses');
    requests.inc({ cache: this.name, result });
    const started = this.now();
    try {
      const v = load();
      this.store(full, v, opts.version, t);
      inspectCacheRead(this.name, result, this.now() - started, full);
      return v;
    } catch (err) {
      this.bump(t, 'loadErrors');
      inspectCacheRead(this.name, 'error', this.now() - started, full);
      throw err;
    } finally {
      this.bump(t, 'loads');
      this.bump(t, 'loadMs', this.now() - started);
    }
  }

  peek(key: string, opts?: CacheReadOptions): T | undefined {
    const full = this.prefix(opts?.tenantId) + key;
    if (cacheOff()) return undefined;
    const e = this.entries.get(full);
    return e && this.fresh(e, opts) ? e.value : undefined;
  }

  set(key: string, value: T, opts: CacheReadOptions = {}): void {
    const full = this.prefix(opts.tenantId) + key;
    if (cacheOff()) return;
    this.store(full, value, opts.version, this.who(opts.tenantId));
  }

  private drop(pred: (k: string) => boolean): void {
    for (const k of [...this.entries.keys()]) {
      if (!pred(k)) continue;
      const owner = this.entries.get(k)?.t;
      this.entries.delete(k);
      this.bump(owner, 'forget');
      evictions.inc({ cache: this.name, reason: 'forget' });
    }
  }

  forget(key: string, opts: Pick<CacheReadOptions, 'tenantId'> = {}): void {
    const full = this.prefix(opts.tenantId) + key;
    this.drop((k) => k === full);
  }

  del(key: string, opts: Pick<CacheReadOptions, 'tenantId'> = {}): void {
    this.forget(key, opts);
  }

  forgetScope(opts: Pick<CacheReadOptions, 'tenantId'> = {}): void {
    const p = this.prefix(opts.tenantId);
    this.drop((k) => k.startsWith(p));
  }

  forgetAll(): void {
    this.drop(() => true);
  }

  // [2026-12-02 03:22 PM Johnny Chu - Chu Hoàng Anh] Q-I-6 — không truyền đơn vị ⇒ cả tiến trình (như cũ); truyền ⇒ chỉ số của đơn vị đó, cỡ chỉ đếm mục của đơn vị ở vùng 'tenant'
  stats(tenantId?: string): CacheStats {
    const view = tenantId !== undefined;
    const c = view ? (this.byTenant.get(tenantId) ?? zero()) : this.c;
    let size: number | null = this.entries.size;
    if (view) { if (this.scope === 'tenant') { size = 0; for (const e of this.entries.values()) if (e.t === tenantId) size++; } else size = null; }
    return {
      name: this.name, scope: this.scope, size, max: this.max, ttlMs: this.ttlMs, invalidatedBy: this.invalidatedBy,
      bypass: c.bypass, hits: c.hits, misses: c.misses, stale: c.stale, loads: c.loads, loadErrors: c.loadErrors,
      loadMs: Math.round(c.loadMs * 1000) / 1000, evictions: { lru: c.lru, forget: c.forget }, ...(view ? { tenantView: true } : {}),
    };
  }
}

/**
 * Register and return a named in-process LRU `Cache<T>`; throws on an invalid or duplicate name, bad `max`, `ttlMs` outside 1…300 000 or empty `invalidatedBy`.
 * @bizcity-role DAT
 */
export function defineCache<T>(opts: CacheOptions): Cache<T> {
  if (!NAME.test(opts.name)) throw new Error(`defineCache: tên "${opts.name}" phải là chữ thường, số, chấm, gạch ngang (vd core.authz.extra-roles)`);
  if (registry.has(opts.name)) throw new Error(`defineCache: trùng vùng tên ${opts.name}`);
  if (opts.max !== undefined && (!Number.isInteger(opts.max) || opts.max < 1)) throw new Error(`defineCache(${opts.name}): max phải là số nguyên ≥ 1`);
  // [2026-11-29 04:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 — R-CACHE-3 + R-STD-CACHE-4 kiểm lúc khai
  if (opts.ttlMs !== undefined && !(opts.ttlMs > 0 && opts.ttlMs <= CACHE_TTL_MAX_MS)) throw new Error(`defineCache(${opts.name}): ttlMs phải trong 1 … ${CACHE_TTL_MAX_MS} (≤ 5 phút, bizcity_cache@1 R-CACHE-3)`);
  if (!Array.isArray(opts.invalidatedBy) || opts.invalidatedBy.length === 0 || opts.invalidatedBy.some((s) => typeof s !== 'string' || s.trim().length < 3))
    throw new Error(`defineCache(${opts.name}): khai invalidatedBy — cái gì làm đệm cũ (bizcity_cache@1 R-STD-CACHE-4)`);
  const c = new CacheImpl<T>(opts);
  registry.set(opts.name, c as CacheImpl<unknown>);
  return c;
}

/**
 * Số đếm mọi vùng tên (Bàn soi I-7, màn vận hành). Không khoá, không giá trị. `tenantId` ⇒ chỉ số của đơn vị đó (Q-I-6).
 * @bizcity-role TRS DAT
 */
// [2026-12-02 03:22 PM Johnny Chu - Chu Hoàng Anh] Q-I-6 — Bàn soi của người dev một đơn vị không thấy mức hoạt động của đơn vị khác
export function listCaches(opts: { tenantId?: string } = {}): CacheStats[] {
  return [...registry.values()].map((c) => c.stats(opts.tenantId)).sort((a, b) => a.name.localeCompare(b.name));
}
