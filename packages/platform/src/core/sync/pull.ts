// @bizcity-layer P master-data
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-03 12:07 AM Johnny Chu - Chu Hoàng Anh] SYNC-PULL — kéo từ chủ giữa các bản cài (bizcity_sync@1 0.2.0-draft §5b, S002-4 phía chủ).
/**
 * PHÍA CHỦ — phục vụ digest / feed của một trục cho bản chiếu đã ghép cặp:
 *   servePull(req)          kiểm theo thứ tự: chữ ký cặp bản cài trên `GET <đường dẫn + query>` ⇒ nguồn được đọc trục (`registerPeerSource({ reads })`)
 *                           ⇒ trục có `serve` + đơn vị có thật (và được phép) ⇒ bản cài này là CHỦ hiện hành (sổ chủ dữ liệu) ⇒ trả DigestPage / ChangePage
 *                           kèm meta.owner. Không phải chủ ⇒ 409 SYNC_NOT_OWNER (bản chiếu không phát lại bản sao). Chỉ đọc, không ghi gì.
 *   mountSyncPull(app)      `GET /api/v1/sync/:axis/digest?tenant=` + `GET /api/v1/sync/:axis?tenant=&since=&limit=` (route công khai về phiên người dùng).
 *   tableAxisServe(opts)    dựng `serve` cho trục nằm trong một bảng có tenant_id + updated_at + trigger nhật ký (changelogTriggerDdl, migration 0018):
 *                           version = epoch ms updated_at; feed = chụp toàn trục rồi theo nhật ký thay đổi có xid — con trỏ không phải mốc thời gian.
 *
 * PHÍA BẢN CHIẾU — kéo bằng khoá ghép cặp của kênh gửi (registerPeer: url ⇒ gốc máy chủ, key(tenantId), targetTenant):
 *   peerDigestSource(peer, axis)   nguồn digest cho đối chiếu (registerDigestSource) gọi digest có ký của chủ.
 *   pullAxis({ … })                kéo feed theo con trỏ, mỗi trang một giao dịch syncReceiver.applyPage; lỗi mạng / chủ từ chối ⇒ trả stage + lý do, không ném.
 *
 * Giới hạn đã biết: hai lần sửa cùng một mili giây cùng version (bên nhận bỏ lần sau là DUPLICATE) — app tăng updated_at mỗi lần sửa.
 * [2026-12-04 10:23 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — đối chiếu theo vùng (§5c): `GET /api/v1/sync/:axis/digest/buckets?tenant=&bits=` ⇒ DigestBuckets;
 *   `GET /api/v1/sync/:axis/digest?tenant=&bucket=<hex>` ⇒ DigestPage của một vùng. tableAxisServe tính cả hai trong SQL; peerDigestSource gọi cả hai có ký.
 */
import { sql } from 'kysely';
import type { FastifyInstance } from 'fastify';
import { ERROR_CATALOG, ERROR_CODES, type ChangeRow, type ErrorCode } from '@bizcity/contracts';
import { db, type Db } from '../../db/client.js';
import { AppError, Errors } from '../errors.js';
import { getAxis, type AxisServe } from '../axes.js';
import { selfInstance } from '../instance.js';
import { dataAuthority } from '../master-data.js';
import { listPeers } from '../peer-delivery.js';
import { currentRequest, withRequestContext } from '../request-context.js';
import { peerSourceOf } from '../sync-inbound.js';
import { signHmac, verifySignature } from '../sync-wire.js';
import { DIGEST_MAX_ROWS, registerDigestSource } from './reconcile.js';
import { BUCKET_RE, bucketExpr, bucketOf, bucketsQuery, type BucketBits } from './buckets.js';
import { syncReceiver, type ApplyPageResult, type OnApply } from './receiver.js';
import { z } from 'zod';
import { defineAction, type AnyActionDef } from '../actions.js';
import { defineSchedule } from '../jobs.js';
import { getSetting, registerCoreSetting, setSetting } from '../settings.js';

const AXIS_RE = /^[a-z][a-z0-9_]{0,39}$/;
const TENANT_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
/**
 * Default number of change rows per sync feed page (500).
 * @bizcity-role EVT
 */
export const FEED_LIMIT_DEFAULT = 500;
/**
 * Maximum `limit` accepted for one sync feed page (1000).
 * @bizcity-role EVT GRD
 */
export const FEED_LIMIT_MAX = 1000;

const fail = (code: ErrorCode, reason: string, message: string, extra: Record<string, unknown> = {}) =>
  new AppError(code, message, ERROR_CATALOG[code].http, { reason, ...extra });

/**
 * Incoming signed pull request for `servePull`: headers, exact path + query, optional clock override and request id.
 * @bizcity-role CTR EVT
 */
export interface PullRequest { headers: Record<string, string | string[] | undefined>; /** đường dẫn + query đúng như gửi */ url: string; now?: number; requestId?: string }
/**
 * Digest response of a sync axis: `(id, version, deleted)` for every row, plus as-of time, count and owner instance / epoch.
 * @bizcity-role CTR EVT
 */
export interface DigestPage { data: { id: string; version: number; deleted: boolean }[]; meta: { as_of: string; count: number; owner: { instance: string; epoch: number } } }
/**
 * Bucketed digest response of a sync axis: per-bucket row count and hash, plus as-of time, bucket bits, total count and owner instance / epoch.
 * @bizcity-role CTR EVT
 */
export interface DigestBuckets { data: { bucket: string; count: number; hash: string }[]; meta: { as_of: string; bits: BucketBits; count: number; owner: { instance: string; epoch: number } } }
/**
 * One sync feed page: change rows plus next cursor, as-of time, `has_more` flag and owner instance / epoch.
 * @bizcity-role CTR EVT
 */
export interface FeedPage { data: ChangeRow[]; meta: { cursor: string; as_of: string; has_more: boolean; owner: { instance: string; epoch: number } } }

const h = (headers: PullRequest['headers'], k: string) => { const v = headers[k]; return Array.isArray(v) ? v[0] : v; };

/**
 * Tách `/api/v1/sync/<axis>[/digest[/buckets]]?…` ⇒ loại + trục + query. Không khớp ⇒ null.
 * @bizcity-role EVT
 */
// [2026-12-04 10:23 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — thêm loại 'buckets' (/digest/buckets)
export function parsePullUrl(url: string): { kind: 'digest' | 'buckets' | 'feed'; axis: string; query: URLSearchParams } | null {
  const u = new URL(url, 'http://x');
  const m = /^\/api\/v1\/sync\/([^/]+)(\/digest(\/buckets)?)?$/.exec(u.pathname);
  if (!m) return null;
  return { kind: m[3] ? 'buckets' : m[2] ? 'digest' : 'feed', axis: decodeURIComponent(m[1]!), query: u.searchParams };
}

/**
 * Phục vụ một lần kéo. Lỗi kiểm ⇒ ném AppError (code + details.reason theo BIZCITY-SYNC §5b / §5c / §6).
 * @bizcity-role EVT GRD
 */
export async function servePull(req: PullRequest): Promise<DigestPage | DigestBuckets | FeedPage> {
  // ① chữ ký trên `GET <đường dẫn + query>`; nguồn lạ cũng trả SYNC_SIGNATURE_INVALID (không cho biết bản cài nào có ở đây)
  const from = h(req.headers, 'bizcity-source-instance') ?? '';
  const src = peerSourceOf(from);
  const keys = src ? await src.keys() : { active: {} };
  const why = verifySignature({ header: h(req.headers, 'bizcity-signature'), keyId: h(req.headers, 'bizcity-key-id'), rawBody: `GET ${req.url}`, now: req.now ?? Math.floor(Date.now() / 1000), keys: keys.active, revoked: keys.revoked });
  if (why || !src) throw fail(ERROR_CODES.UNAUTHORIZED, why ?? 'SYNC_SIGNATURE_INVALID', 'Chữ ký giữa hai bản cài không hợp lệ');
  const p = parsePullUrl(req.url);
  if (!p || !AXIS_RE.test(p.axis)) throw fail(ERROR_CODES.NOT_FOUND, 'SYNC_TARGET_UNKNOWN', 'Trục không có ở đây');
  // ② nguồn được đọc trục này
  if (!(src.reads ?? []).includes(p.axis)) throw fail(ERROR_CODES.FORBIDDEN, 'SYNC_PEER_NOT_ALLOWED', 'Bản cài kéo chưa được phép đọc trục này');
  // ③ trục phục vụ được + đơn vị có thật (và được phép)
  const serve: AxisServe | undefined = getAxis(p.axis)?.serve;
  if (!serve) throw fail(ERROR_CODES.NOT_FOUND, 'SYNC_TARGET_UNKNOWN', 'Trục không có ở đây');
  const tenant = p.query.get('tenant') ?? '';
  if (!TENANT_RE.test(tenant) || (src.tenants && !src.tenants.includes(tenant))) throw fail(ERROR_CODES.NOT_FOUND, 'SYNC_TARGET_UNKNOWN', 'Đơn vị không có ở đây');
  const t = await db.selectFrom('tenants').select('id').where('code', '=', tenant).where('is_active', '=', true).executeTakeFirst();
  if (!t) throw fail(ERROR_CODES.NOT_FOUND, 'SYNC_TARGET_UNKNOWN', 'Đơn vị không có ở đây');
  let since: string | null = null;
  let limit = FEED_LIMIT_DEFAULT;
  // [2026-12-04 10:23 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — bits (4 | 8 | 12, mặc định 8) cho /digest/buckets; bucket (1–3 hex thường) cho /digest;
  //   trục không có `buckets` ⇒ không phục vụ theo vùng (404) — không lặng lẽ trả cả trục thay cho một vùng
  let bits: BucketBits = 8;
  let bucket: string | null = null;
  if (p.kind === 'buckets') {
    if (!serve.buckets) throw fail(ERROR_CODES.NOT_FOUND, 'SYNC_TARGET_UNKNOWN', 'Trục này không phục vụ đối chiếu theo vùng');
    const b = p.query.get('bits');
    if (b !== null) {
      if (b !== '4' && b !== '8' && b !== '12') throw Errors.validation('bits phải là 4, 8 hoặc 12', { field: 'bits' });
      bits = Number(b) as BucketBits;
    }
  }
  if (p.kind === 'digest' && p.query.has('bucket')) {
    bucket = p.query.get('bucket')!;
    if (!BUCKET_RE.test(bucket)) throw Errors.validation('bucket phải là 1 tới 3 ký tự hex thường', { field: 'bucket' });
    if (!serve.buckets) throw fail(ERROR_CODES.NOT_FOUND, 'SYNC_TARGET_UNKNOWN', 'Trục này không phục vụ đối chiếu theo vùng');
  }
  if (p.kind === 'feed') {
    since = p.query.get('since') || null;
    if (since !== null && !/^[^\x00-\x1f\x7f]{1,200}$/.test(since)) throw Errors.validation('Con trỏ không phải con trỏ do bản cài này cấp', { field: 'since' });
    const l = p.query.get('limit');
    if (l !== null) {
      limit = Number(l);
      if (!/^\d{1,4}$/.test(l) || limit < 1 || limit > FEED_LIMIT_MAX) throw Errors.validation(`limit phải từ 1 tới ${FEED_LIMIT_MAX}`, { field: 'limit' });
    }
  }
  const tenantId = String(t.id);
  return withRequestContext({ requestId: req.requestId ?? `sync-pull-${from}`, correlationId: req.requestId ?? `sync-pull-${from}`, tenantId, ...(currentRequest()?.siteId ? { siteId: currentRequest()!.siteId } : {}) },
    () => db.transaction().execute(async (trx) => {
      // ④ chỉ chủ hiện hành phục vụ
      const a = await dataAuthority.get(trx, tenantId, p.axis);
      const me = selfInstance();
      if (!a || a.state === 'replica' || a.ownerInstance !== me) {
        throw fail(ERROR_CODES.CONFLICT, 'SYNC_NOT_OWNER', 'Bản cài này không phải chủ của trục — kéo từ chủ hiện hành', a && a.ownerInstance !== me ? { owner: a.ownerInstance } : {});
      }
      const owner = { instance: me, epoch: a.epoch };
      const asOf = new Date().toISOString();
      // [2026-12-04 10:23 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — mã băm từng vùng; digest một vùng (lọc lại bằng bucketOf: serve tự viết bỏ qua opts vẫn không trả dòng vùng khác)
      if (p.kind === 'buckets') {
        const data = await serve.buckets!(trx, tenantId, bits);
        return { data: data.map((b) => ({ bucket: b.bucket, count: Number(b.count), hash: b.hash })), meta: { as_of: asOf, bits, count: data.reduce((s, b) => s + Number(b.count), 0), owner } };
      }
      if (p.kind === 'digest') {
        const all = await serve.digest(trx, tenantId, bucket !== null ? { bucket } : undefined);
        const rows = bucket !== null ? all.filter((r) => bucketOf(r.id, bucket!.length * 4) === bucket) : all;
        if (rows.length > DIGEST_MAX_ROWS) {
          throw fail(ERROR_CODES.VALIDATION, 'SYNC_TOO_LARGE', bucket !== null ? `Vùng ${bucket} quá ${DIGEST_MAX_ROWS} dòng — dùng bits lớn hơn` : `Trục quá ${DIGEST_MAX_ROWS} dòng — đối chiếu theo vùng (/digest/buckets)`);
        }
        return { data: rows.map((r) => ({ id: r.id, version: r.version, deleted: r.deleted })), meta: { as_of: asOf, count: rows.length, owner } };
      }
      const c = await serve.changes(trx, tenantId, { since, limit });
      return { data: c.rows, meta: { cursor: c.cursor, as_of: asOf, has_more: c.hasMore, owner } };
    }));
}

/**
 * Gắn hai đường kéo. App gọi khi có trục do mình làm chủ và bản chiếu cần kéo.
 * @bizcity-role EVT RNT
 */
export async function mountSyncPull(app: FastifyInstance): Promise<void> {
  const handle = async (req: { headers: PullRequest['headers']; url: string; id: unknown }) => servePull({ headers: req.headers, url: req.url, requestId: String(req.id) });
  app.get('/api/v1/sync/:axis/digest', { config: { public: true } }, async (req, reply) => reply.send(await handle(req)));
  // [2026-12-04 10:23 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — đường mã băm từng vùng (§5c)
  app.get('/api/v1/sync/:axis/digest/buckets', { config: { public: true } }, async (req, reply) => reply.send(await handle(req)));
  app.get('/api/v1/sync/:axis',{ config: { public: true } }, async (req, reply) => reply.send(await handle(req)));
}

// ── dựng serve cho trục trong một bảng ─────────────────────────────────────────────────────────────────────────────────────
// [2026-12-03 08:00 PM Johnny Chu - Chu Hoàng Anh] SYNC-PULL-2 — feed theo VỊ TRÍ GIAO DỊCH (xid, id) của nhật ký thay đổi (migration 0018, ADR-0003 §2.6, NC-008 ADR-P5 "con trỏ mang snapshot"):
//   chỉ phát dòng có xid < xmin của snapshot hiện tại (mọi giao dịch có xid nhỏ hơn đã kết thúc ⇒ không dòng nào chen vào sau con trỏ được nữa),
//   xếp theo (xid, id). Bản #264 xếp theo id ⇒ một giao dịch xid nhỏ hơn ghi id lớn hơn rồi commit trước thì con trỏ vượt qua dòng của giao dịch dài
//   (đang chạy, id nhỏ hơn) ⇒ mất dòng đó. Con trỏ mờ với bản chiếu:
//     s2.<xid>.<id>.<id dòng bảng cuối>   đang chụp toàn trục (since rỗng); <xid>.<id> = vị trí đã chốt lúc bắt đầu chụp
//     c2.<xid>.<id>                       đang theo thay đổi từ vị trí đó
//   Con trỏ s1 / c1 (bản #264) ⇒ hết hạn ⇒ bản chiếu chụp lại. Vị trí cũ hơn mốc đã dọn (hạn giữ) hoặc trỏ vào dòng không có (CSDL khác / khôi phục) ⇒ SYNC_CURSOR_EXPIRED.
//   xmin tính trên CẢ cụm Postgres ⇒ một giao dịch dài (kể cả ở CSDL khác) làm feed chậm lại cho tới khi nó xong — chậm, không mất.
const IDENT = /^[a-z_][a-z0-9_]{0,62}$/;
const SNAP_RE = /^s2\.(\d{1,20})\.(\d{1,19})\.(.{0,64})$/s;
const CHG_RE = /^c2\.(\d{1,20})\.(\d{1,19})$/;
const OLD_RE = /^[sc]1\./;
type Pos = { t: bigint; i: bigint };
const ZERO: Pos = { t: 0n, i: 0n };
const posOf = (s: string): Pos => { const [t, i] = s.split('.'); return { t: BigInt(t!), i: BigInt(i!) }; };
const posStr = (p: Pos) => `${p.t}.${p.i}`;
const posCmp = (a: Pos, b: Pos) => (a.t !== b.t ? (a.t < b.t ? -1 : 1) : a.i === b.i ? 0 : a.i < b.i ? -1 : 1);
/**
 * Options for `tableAxisServe`: axis code, tenant table with the changelog trigger, id / updated-at / deleted columns and the columns sent in feed rows.
 * @bizcity-role CTR EVT
 */
export interface TableAxisServeOpts {
  /** mã trục (khớp tham số thứ nhất của trigger bizcity_sync_log trên bảng) */
  axis: string;
  /** bảng có `tenant_id` (đọc trong ngữ cảnh đơn vị, RLS vẫn chạy) và trigger changelogTriggerDdl() */
  table: string;
  /** cột khoá gửi đi làm `id` (mặc định `id`) */
  id?: string;
  /** cột thời điểm sửa (mặc định `updated_at`) — PHẢI đổi mỗi lần sửa dòng: version = epoch ms của cột này */
  updatedAt?: string;
  /** cột đánh dấu ngừng / lưu trữ (boolean hoặc thời điểm): khác null và khác false ⇒ `deleted` */
  deleted?: string;
  /** các cột đưa vào `data` của dòng feed */
  columns: string[];
}

/**
 * Câu SQL gắn trigger nhật ký thay đổi vào bảng trục — app ghi vào migration của CHÍNH app (lõi không tạo trigger lúc chạy). Chạy lại vô hại.
 * @bizcity-role EVT DAT
 */
export function changelogTriggerDdl(o: { table: string; axis: string; id?: string }): string {
  const id = o.id ?? 'id';
  for (const c of [o.table, id]) if (!IDENT.test(c)) throw new Error(`changelogTriggerDdl: tên "${c}" phải dạng chữ thường, số, _`);
  if (!AXIS_RE.test(o.axis)) throw new Error(`changelogTriggerDdl: trục "${o.axis}" sai khuôn`);
  const trg = `${o.table}_sync_log`.slice(0, 63);
  return [
    `-- Sinh bởi changelogTriggerDdl (SYNC-PULL): mỗi thêm / sửa / xoá dòng của ${o.table} ⇒ một dòng sync_changelog (trục ${o.axis}) cùng giao dịch.`,
    `DROP TRIGGER IF EXISTS ${trg} ON ${o.table};`,
    `CREATE TRIGGER ${trg} AFTER INSERT OR UPDATE OR DELETE ON ${o.table} FOR EACH ROW EXECUTE FUNCTION bizcity_sync_log('${o.axis}', '${id}');`,
  ].join('\n');
}

/**
 * Build a CONFLICT `AppError` with reason `SYNC_CURSOR_EXPIRED`, telling the replica its cursor is no longer valid and it must pull from the start.
 * @bizcity-role EVT GRD
 */
export const cursorExpired = (message = 'Con trỏ không còn dùng được ở chủ (CSDL khác hoặc đã khôi phục) — kéo lại từ đầu') =>
  fail(ERROR_CODES.CONFLICT, 'SYNC_CURSOR_EXPIRED', message);

/**
 * `serve` cho trục nằm trong một bảng có trigger nhật ký thay đổi. digest = (id, version, deleted) mọi dòng; feed = chụp toàn trục rồi theo nhật ký.
 * @bizcity-role EVT DAT
 */
export function tableAxisServe(o: TableAxisServeOpts): AxisServe {
  const id = o.id ?? 'id';
  const up = o.updatedAt ?? 'updated_at';
  if (!AXIS_RE.test(o.axis)) throw new Error(`tableAxisServe: trục "${o.axis}" sai khuôn`);
  for (const c of [o.table, id, up, ...(o.deleted ? [o.deleted] : []), ...o.columns]) {
    if (!IDENT.test(c)) throw new Error(`tableAxisServe: tên "${c}" phải dạng chữ thường, số, _`);
  }
  const T = sql.ref(o.table);
  const ID = sql.ref(id);
  const UP = sql.ref(up);
  const DEL = o.deleted ? sql`(${sql.ref(o.deleted)} IS NOT NULL AND ${sql.ref(o.deleted)}::text <> 'false')` : sql`false`;
  // version = epoch ms (bigint ⇒ chuỗi ⇒ số nguyên an toàn)
  const VER = sql`(floor(extract(epoch FROM ${UP}) * 1000))::bigint::text`;
  const TS = sql`to_char(${UP} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
  const cols = o.columns.map((c) => sql`${sql.ref(c)}`);
  type Row = { _id: string; _v: string; _d: boolean; _ts: string; [k: string]: unknown };
  const toChange = (x: Row): ChangeRow => ({
    id: x._id, version: Number(x._v), updated_at: x._ts, deleted: !!x._d,
    data: JSON.parse(JSON.stringify(Object.fromEntries(o.columns.map((c) => [c, x[c] ?? null])))) as Record<string, unknown>,
  });
  const select = sql`SELECT ${ID}::text AS _id, ${VER} AS _v, ${DEL} AS _d, ${TS} AS _ts${cols.length ? sql`, ${sql.join(cols)}` : sql``} FROM ${T}`;
  const SETTLED = sql`txid < pg_snapshot_xmin(pg_current_snapshot())`;
  /** Vị trí đã chốt cao nhất của trục (không thấp hơn mốc đã dọn). */
  const settledHigh = async (tx: Db, tenantId: string): Promise<Pos> => {
    const r = await sql<{ t: string; i: string }>`SELECT txid::text AS t, id::text AS i FROM sync_changelog
      WHERE tenant_id = ${tenantId} AND axis = ${o.axis} AND ${SETTLED} ORDER BY txid DESC, id DESC LIMIT 1`.execute(tx);
    const top = r.rows[0] ? posOf(`${r.rows[0].t}.${r.rows[0].i}`) : ZERO;
    const mark = await prunedThrough(tx, tenantId, o.axis);
    return posCmp(top, mark) >= 0 ? top : mark;
  };
  return {
    // [2026-12-04 10:23 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — digest một vùng (lọc trong SQL) + mã băm từng vùng tính trong SQL (không nạp dòng vào JS)
    async digest(tx, tenantId, opts) {
      const b = opts?.bucket;
      if (b !== undefined && !BUCKET_RE.test(b)) throw Errors.validation('bucket phải là 1 tới 3 ký tự hex thường', { field: 'bucket' });
      const r = await sql<{ id: string; v: string; d: boolean }>`SELECT ${ID}::text AS id, ${VER} AS v, ${DEL} AS d FROM ${T} WHERE tenant_id = ${tenantId}
        ${b !== undefined ? sql`AND ${bucketExpr(sql`${ID}::text`, b.length * 4)} = ${b}` : sql``} ORDER BY ${ID}`.execute(tx);
      return r.rows.map((x) => ({ id: x.id, version: Number(x.v), deleted: !!x.d }));
    },
    async buckets(tx, tenantId, bits) {
      const r = await bucketsQuery(sql`SELECT ${ID}::text AS _id, ${VER} AS _v, ${DEL} AS _d FROM ${T} WHERE tenant_id = ${tenantId}`, bits).execute(tx);
      return r.rows.map((x) => ({ bucket: x.bucket, count: Number(x.count), hash: x.hash }));
    },
    async changes(tx, tenantId, page) {
      if (page.since !== null && OLD_RE.test(page.since)) throw cursorExpired('Con trỏ của bản trước (theo id nhật ký) — kéo lại từ đầu');
      // ① chụp toàn trục: since rỗng ⇒ vị trí đã chốt H mới; s2.H.last ⇒ trang tiếp theo id dòng bảng
      const snap = page.since === null ? null : SNAP_RE.exec(page.since);
      if (page.since === null || snap) {
        const H = snap ? posStr({ t: BigInt(snap[1]!), i: BigInt(snap[2]!) }) : posStr(await settledHigh(tx, tenantId));
        const last = snap ? snap[3]! : null;
        const r = await sql<Row>`${select} WHERE tenant_id = ${tenantId} ${last !== null ? sql`AND ${ID}::text > ${last}` : sql``} ORDER BY ${ID}::text LIMIT ${page.limit + 1}`.execute(tx);
        const more = r.rows.length > page.limit;
        const rows = more ? r.rows.slice(0, page.limit) : r.rows;
        // chụp xong ⇒ chuyển sang theo nhật ký từ H; còn trang ⇒ has_more để bên nhận kéo tiếp
        return { rows: rows.map(toChange), cursor: more ? `s2.${H}.${rows[rows.length - 1]!._id}` : `c2.${H}`, hasMore: true };
      }
      const chg = CHG_RE.exec(page.since);
      if (!chg) throw Errors.validation('Con trỏ không phải con trỏ do bản cài này cấp', { field: 'since' });
      const from: Pos = { t: BigInt(chg[1]!), i: BigInt(chg[2]!) };
      // ② con trỏ cũ hơn mốc đã dọn ⇒ phần giữa đã mất; mới hơn mốc mà không trỏ vào dòng có thật ⇒ CSDL khác / khôi phục
      const mark = await prunedThrough(tx, tenantId, o.axis);
      if (posCmp(from, mark) < 0) throw cursorExpired('Con trỏ cũ hơn phần nhật ký đã dọn theo hạn giữ — kéo lại từ đầu');
      if (posCmp(from, mark) > 0) {
        const at = await sql<{ n: number }>`SELECT count(*)::int AS n FROM sync_changelog WHERE tenant_id = ${tenantId} AND axis = ${o.axis}
          AND txid = ${String(from.t)}::xid8 AND id = ${String(from.i)}::bigint`.execute(tx);
        if (!at.rows[0]!.n) throw cursorExpired();
      }
      // ③ nhật ký sau vị trí con trỏ, chỉ phần đã chốt; gộp theo dòng (giữ lần đổi cuối), đọc trạng thái HIỆN TẠI của dòng
      const log = await sql<{ t: string; id: string; row_id: string; at: string }>`
        SELECT txid::text AS t, id::text, row_id, (floor(extract(epoch FROM at) * 1000))::bigint::text AS at FROM sync_changelog
         WHERE tenant_id = ${tenantId} AND axis = ${o.axis} AND (txid, id) > (${String(from.t)}::xid8, ${String(from.i)}::bigint) AND ${SETTLED}
         ORDER BY txid, id LIMIT ${page.limit + 1}`.execute(tx);
      const more = log.rows.length > page.limit;
      const entries = more ? log.rows.slice(0, page.limit) : log.rows;
      if (!entries.length) return { rows: [], cursor: page.since, hasMore: false };
      const lastAt = new Map<string, string>();
      for (const e of entries) { lastAt.delete(e.row_id); lastAt.set(e.row_id, e.at); }
      const ids = [...lastAt.keys()];
      const cur = await sql<Row>`${select} WHERE tenant_id = ${tenantId} AND ${ID}::text IN (${sql.join(ids)})`.execute(tx);
      const byId = new Map(cur.rows.map((x) => [x._id, x]));
      const rows = ids.map((rid): ChangeRow => {
        const x = byId.get(rid);
        if (x) return toChange(x);
        // dòng đã xoá hẳn ở chủ ⇒ bia mộ; version = lúc ghi nhật ký xoá (sau mọi lần sửa trước đó)
        const at = lastAt.get(rid)!;
        return { id: rid, version: Number(at), updated_at: new Date(Number(at)).toISOString(), deleted: true, data: {} };
      });
      const e = entries[entries.length - 1]!;
      return { rows, cursor: `c2.${e.t}.${e.id}`, hasMore: more };
    },
  };
}

// ── phía bản chiếu ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Lỗi khi kéo: lý do đọc được (mã chuẩn của bên kia nếu có), không mang thân phản hồi.
 * @bizcity-role EVT TRS
 */
export class PullError extends Error {
  constructor(readonly reason: string, message: string, readonly httpStatus: number | null = null) { super(message); this.name = 'PullError'; }
}
const PULL_REASON: Record<string, string> = {
  SYNC_SIGNATURE_INVALID: 'Chủ không nhận khoá của bản cài này: kiểm lại khoá đã dán ở hai bên',
  SYNC_SIGNATURE_EXPIRED: 'Đồng hồ hai máy lệch quá cửa sổ chữ ký: chỉnh giờ máy',
  SYNC_KEY_REVOKED: 'Khoá đang dùng đã bị thu hồi ở chủ: dán khoá mới',
  SYNC_PEER_NOT_ALLOWED: 'Chủ chưa cho bản cài này đọc trục: khai reads ở chủ',
  SYNC_TARGET_UNKNOWN: 'Chủ không có trục hoặc đơn vị này',
  SYNC_NOT_OWNER: 'Bản cài được hỏi không còn là chủ của trục: theo chủ mới rồi kéo lại',
  SYNC_TOO_LARGE: 'Trục quá lớn để lấy digest một lần',
};

/**
 * `GET` có ký tới chủ: hết giờ, không theo chuyển hướng, trần cỡ thân; lỗi ⇒ PullError (lý do lấy từ details.reason nếu bên kia trả).
 * @bizcity-role INT EVT
 */
export async function pullGet(peer: string, tenantId: string, path: (remoteTenant: string) => string, opts: { tenantCode: string; timeoutMs?: number; maxBytes?: number }): Promise<unknown> {
  const def = listPeers().find((d) => d.instance === peer);
  if (!def) throw new PullError('SYNC_PEER_UNKNOWN', `Chưa ghép cặp với bản cài ${peer}`);
  const remoteTenant = def.targetTenant ? def.targetTenant(opts.tenantCode) : opts.tenantCode;
  const rel = path(remoteTenant);
  let k: { keyId: string; secret: string };
  try { k = await def.key(tenantId); } catch { throw new PullError('SYNC_KEY_UNAVAILABLE', 'Không đọc được khoá kết nối ở kho bí mật'); }
  const timeoutMs = opts.timeoutMs ?? 15_000;
  let res: Response;
  try {
    res = await fetch(new URL(def.url).origin + rel, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(timeoutMs), headers: {
      accept: 'application/json', 'user-agent': 'bizcity-sync/1',
      'bizcity-signature': signHmac(k.secret, `GET ${rel}`), 'bizcity-key-id': k.keyId, 'bizcity-source-instance': def.from ?? selfInstance(),
    } });
  } catch (err) {
    const e = err as Error & { cause?: { code?: string } };
    if (e.name === 'TimeoutError') throw new PullError('network:timeout', `Quá ${timeoutMs} ms không có trả lời`);
    if (e.cause?.code === 'ECONNREFUSED') throw new PullError('network:refused', 'Máy chủ bên kia từ chối kết nối');
    throw new PullError('network:error', 'Lỗi mạng khi kéo từ chủ');
  }
  const text = await res.text();
  if (text.length > (opts.maxBytes ?? 16 * 1024 * 1024)) throw new PullError('too_large', 'Trả lời của chủ quá lớn', res.status);
  let body: unknown;
  try { body = JSON.parse(text); } catch { body = undefined; }
  if (res.status < 200 || res.status >= 300) {
    const why = (body as { error?: { details?: { reason?: unknown } } } | undefined)?.error?.details?.reason;
    const reason = typeof why === 'string' && /^[A-Z_]{3,60}$/.test(why) ? why : `http:${res.status}`;
    throw new PullError(reason, PULL_REASON[reason] ?? `Chủ trả HTTP ${res.status}`, res.status);
  }
  if (body === undefined) throw new PullError('shape', 'Chủ trả lời không phải JSON', res.status);
  return body;
}

/**
 * Khai nguồn digest (đối chiếu) cho cặp (chủ, trục) bằng đường digest có ký của chủ.
 * @bizcity-role EVT INT
 */
export function peerDigestSource(peer: string, axis: string): void {
  registerDigestSource({
    peer, axis,
    // [2026-12-04 10:25 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — digest một vùng + mã băm từng vùng, cùng chữ ký GET <đường dẫn + query> (query gồm bits / bucket)
    digest: ({ tenantId, tenantCode }, opts) => pullGet(peer, tenantId, (rt) => `/api/v1/sync/${axis}/digest?tenant=${encodeURIComponent(rt)}${opts?.bucket ? `&bucket=${encodeURIComponent(opts.bucket)}` : ''}`, { tenantCode }),
    buckets: ({ tenantId, tenantCode }, bits) => pullGet(peer, tenantId, (rt) => `/api/v1/sync/${axis}/digest/buckets?tenant=${encodeURIComponent(rt)}&bits=${bits}`, { tenantCode }),
  });
}

/**
 * Where a pull run stopped: `done`, `fetch` (transport error), `shape` (invalid page), `blocked` (row quarantined) or `limit` (max pages reached).
 * @bizcity-role CTR EVT
 */
export type PullStage = 'done' | 'fetch' | 'shape' | 'blocked' | 'limit';
/**
 * Outcome of `pullAxis`: peer, axis, stop stage and reason, pages pulled, applied / skipped / quarantined counts, blocked row, last cursor and done flag.
 * @bizcity-role CTR EVT
 */
export interface PullResult {
  peer: string; axis: string; stage: PullStage; reason: string | null; message: string; pages: number;
  applied: ApplyPageResult['applied']; skipped: ApplyPageResult['skipped']; quarantined: number; blockedAt: string | null; cursor: string | null; done: boolean;
}

/**
 * Kéo feed của một trục từ chủ tới hết (hoặc `maxPages`). Mỗi trang một giao dịch trong ngữ cảnh đơn vị; trang lỗi ⇒ huỷ trang đó, con trỏ đứng yên.
 * @bizcity-role EVT INT
 */
export async function pullAxis(a: { tenantId: string; tenantCode: string; peer: string; axis: string; limit?: number; maxPages?: number; onApply?: OnApply }): Promise<PullResult> {
  const out: PullResult = { peer: a.peer, axis: a.axis, stage: 'done', reason: null, message: '', pages: 0, applied: { insert: 0, update: 0, tombstone: 0 }, skipped: { STALE: 0, DUPLICATE: 0 }, quarantined: 0, blockedAt: null, cursor: null, done: false };
  // số đếm, không phải tiền: chỉ nhận số nguyên dương, còn lại dùng mặc định (không làm tròn)
  const posInt = (v: number | undefined, dflt: number) => (Number.isInteger(v) && v! >= 1 ? v! : dflt);
  const limit = Math.min(posInt(a.limit, FEED_LIMIT_DEFAULT), FEED_LIMIT_MAX);
  const maxPages = posInt(a.maxPages, 50);
  const inTenant = <T>(fn: (trx: Db) => Promise<T>) => withRequestContext({ requestId: currentRequest()?.requestId ?? `sync-pull-${a.peer}-${a.axis}`, correlationId: currentRequest()?.correlationId ?? `sync-pull-${a.peer}-${a.axis}`, tenantId: a.tenantId, ...(currentRequest()?.siteId ? { siteId: currentRequest()!.siteId } : {}) },
    () => db.transaction().execute(fn));
  for (;;) {
    const since = await inTenant((trx) => syncReceiver.cursor(trx, a.tenantId, a));
    let page: unknown;
    try {
      page = await pullGet(a.peer, a.tenantId, (rt) => `/api/v1/sync/${a.axis}?tenant=${encodeURIComponent(rt)}${since ? `&since=${encodeURIComponent(since)}` : ''}&limit=${limit}`, { tenantCode: a.tenantCode });
    } catch (err) {
      if (!(err instanceof PullError)) throw err;
      return { ...out, cursor: since, stage: 'fetch', reason: err.reason, message: err.message };
    }
    let r: ApplyPageResult;
    try {
      r = await inTenant((trx) => syncReceiver.applyPage(trx, a.tenantId, a, page, a.onApply ? { onApply: a.onApply } : {}));
    } catch (err) {
      if (err instanceof AppError && err.code === ERROR_CODES.VALIDATION) return { ...out, cursor: since, stage: 'shape', reason: 'SYNC_PAGE_INVALID', message: err.message };
      throw err;
    }
    out.pages++;
    for (const k of ['insert', 'update', 'tombstone'] as const) out.applied[k] += r.applied[k];
    out.skipped.STALE += r.skipped.STALE; out.skipped.DUPLICATE += r.skipped.DUPLICATE;
    out.quarantined += r.quarantined;
    out.cursor = r.cursor; out.done = r.done;
    if (r.blockedAt !== null) {
      return { ...out, stage: 'blocked', blockedAt: r.blockedAt, reason: 'SYNC_QUARANTINED', message: `Dừng ở dòng ${r.blockedAt} (vào cách ly): xử lý cách ly rồi kéo lại` };
    }
    if (r.done) return { ...out, message: `Đã kéo ${out.pages} trang: thêm ${out.applied.insert}, sửa ${out.applied.update}, ngừng ${out.applied.tombstone}` };
    if (out.pages >= maxPages) return { ...out, stage: 'limit', message: `Đã kéo ${out.pages} trang, còn nữa — chạy lại để kéo tiếp` };
  }
}

// ── hạn giữ nhật ký + "kéo ngay" ─────────────────────────────────────────────────────────────────────────────────────────────
// [2026-12-03 08:01 PM Johnny Chu - Chu Hoàng Anh] SYNC-PULL-2 — dọn nhật ký thay đổi theo hạn giữ (đơn vị chỉnh được) + action kéo ngay cho màn Kết nối.
//   Dọn: xoá dòng (đã chốt) cũ hơn hạn, ghi mốc đã dọn = vị trí (xid.id) lớn nhất đã xoá (bizcity.sync.changelog_pruned: "<trục>:<xid>.<id>").
//   Con trỏ cũ hơn mốc (kể cả c2.0.0) ⇒ SYNC_CURSOR_EXPIRED (không âm thầm bỏ sót); con trỏ đúng bằng mốc ⇒ vẫn kéo tiếp được (không mất gì).
/**
 * Tenant setting key `bizcity.sync.changelog_keep_days` (default 30) for how long sync changelog rows are kept before pruning.
 * @bizcity-role EVT DAT
 */
export const CHANGELOG_KEEP_DAYS_KEY = 'bizcity.sync.changelog_keep_days';
/**
 * Tenant setting key `bizcity.sync.changelog_pruned` where the core records the highest pruned changelog position per axis.
 * @bizcity-role EVT DAT
 */
export const CHANGELOG_PRUNED_KEY = 'bizcity.sync.changelog_pruned';
registerCoreSetting({ key: CHANGELOG_KEEP_DAYS_KEY, owner: 'core', scopes: ['tenant'], storage: 'setting_values', default: '30', class: 'B', permission: 'sync:manage', valueType: 'integer[1..3650]',
  label: 'Giữ nhật ký thay đổi (ngày) — bản chiếu không kéo lâu hơn số ngày này phải chụp lại từ đầu' });
registerCoreSetting({ key: CHANGELOG_PRUNED_KEY, owner: 'core', scopes: ['tenant'], storage: 'setting_values', default: '[]', class: 'B', permission: 'sync:manage', valueType: 'string[]',
  label: 'Mốc nhật ký thay đổi đã dọn theo trục (lõi tự ghi)' });

const MARK_RE = /^(\d{1,20})\.(\d{1,19})$/;
const marksOf = (v: unknown): Map<string, Pos> => {
  const out = new Map<string, Pos>();
  for (const x of Array.isArray(v) ? (v as string[]) : []) {
    const i = x.lastIndexOf(':');
    if (i > 0 && MARK_RE.test(x.slice(i + 1))) out.set(x.slice(0, i), posOf(x.slice(i + 1)));
  }
  return out;
};
/**
 * Mốc đã dọn của trục (vị trí lớn nhất đã xoá); 0.0 = chưa dọn.
 * @bizcity-role EVT DAT
 */
export async function prunedThrough(tx: Db, tenantId: string, axis: string): Promise<Pos> {
  return marksOf((await getSetting(tx, tenantId, CHANGELOG_PRUNED_KEY)).value).get(axis) ?? ZERO;
}

/**
 * Dọn nhật ký của MỘT đơn vị (gọi trong giao dịch của đơn vị). Trả số dòng đã xoá theo trục.
 * @bizcity-role EVT DAT
 */
export async function pruneChangelog(tx: Db, tenantId: string, opts: { keepDays?: number } = {}): Promise<Record<string, number>> {
  const keep = opts.keepDays ?? Number((await getSetting(tx, tenantId, CHANGELOG_KEEP_DAYS_KEY)).value);
  const gone = await sql<{ axis: string; t: string; i: string }>`
    DELETE FROM sync_changelog WHERE tenant_id = ${tenantId} AND at < clock_timestamp() - make_interval(days => ${keep})
       AND txid < pg_snapshot_xmin(pg_current_snapshot())
    RETURNING axis, txid::text AS t, id::text AS i`.execute(tx);
  if (!gone.rows.length) return {};
  const marks = marksOf((await getSetting(tx, tenantId, CHANGELOG_PRUNED_KEY)).value);
  const count: Record<string, number> = {};
  for (const r of gone.rows) {
    count[r.axis] = (count[r.axis] ?? 0) + 1;
    const p = posOf(`${r.t}.${r.i}`);
    if (posCmp(p, marks.get(r.axis) ?? ZERO) > 0) marks.set(r.axis, p);
  }
  await setSetting(tx, { tenantId, actor: 'system:sync-prune', can: () => true }, CHANGELOG_PRUNED_KEY,
    { value: [...marks].sort(([a], [b]) => a.localeCompare(b)).map(([a, p]) => `${a}:${posStr(p)}`), reason: `dọn nhật ký thay đổi cũ hơn ${keep} ngày` });
  return Object.fromEntries(Object.entries(count).sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * Lịch dọn hằng ngày (3 giờ sáng). App gắn bằng registerJobs([syncChangelogPruneSchedule]).
 * @bizcity-role EVT RNT
 */
export const syncChangelogPruneSchedule = defineSchedule({
  id: 'core.sync-changelog-prune', module: 'core', every: { dailyAt: 3 }, label: 'Dọn nhật ký thay đổi theo hạn giữ',
  async handle(ctx) { await pruneChangelog(ctx.tx, ctx.tenantId); },
});

const PullOut = z.object({ peer: z.string(), axis: z.string(), stage: z.enum(['done', 'fetch', 'shape', 'blocked', 'limit']), reason: z.string().nullable(), message: z.string(), pages: z.number(),
  applied: z.object({ insert: z.number(), update: z.number(), tombstone: z.number() }), skipped: z.object({ STALE: z.number(), DUPLICATE: z.number() }),
  quarantined: z.number(), blockedAt: z.string().nullable(), cursor: z.string().nullable(), done: z.boolean() });
/**
 * Action `core.sync.pull.run` (POST /api/v1/sync/pull/:peer/:axis): pull one axis feed from its owner peer now and return the `PullResult`.
 * @bizcity-role EVT INT
 */
export const syncPullRunAction = defineAction({
  id: 'core.sync.pull.run', title: 'Kết nối: kéo ngay một trục từ chủ', permission: 'sync:manage', effect: 'write', idempotency: 'natural', sideEffects: ['external'],
  input: z.object({ peer: z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/, 'mã bản cài dạng chữ thường, số, -'), axis: z.string().regex(AXIS_RE, 'trục dạng chữ thường, số, _'), maxPages: z.number().int().min(1).max(200).optional() }),
  output: PullOut,
  expose: { http: { method: 'POST', path: '/api/v1/sync/pull/:peer/:axis' }, mcp: false, ai: 'deny' },
  evidence: { objectType: 'sync-pull', objectId: (i) => `${i.peer}:${i.axis}` },
  async handler(ctx, { peer, axis, maxPages }) {
    const t = await (ctx.data.tx as Db).selectFrom('tenants').select('code').where('id', '=', ctx.tenant.id as never).executeTakeFirst();
    if (!t) throw Errors.notFound('đơn vị');
    if (!listPeers().some((d) => d.instance === peer)) throw Errors.notFound(`kết nối tới bản cài ${peer}`);
    const r = await pullAxis({ tenantId: ctx.tenant.id, tenantCode: String(t.code), peer, axis, ...(maxPages ? { maxPages } : {}) });
    ctx.evidence.note('pull', { stage: r.stage, reason: r.reason, pages: r.pages, applied: r.applied, quarantined: r.quarantined, cursor: r.cursor });
    return r;
  },
});
/**
 * Sync pull actions an app mounts: currently only `syncPullRunAction` (`core.sync.pull.run`).
 * @bizcity-role EVT RNT
 */
export const SYNC_PULL_ACTIONS: readonly AnyActionDef[] = [syncPullRunAction] as AnyActionDef[];
