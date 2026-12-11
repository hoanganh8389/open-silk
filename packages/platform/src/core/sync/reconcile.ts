// @bizcity-layer P master-data
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-02 07:37 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 Đối chiếu ngay — đối chiếu digest một trục giữa bản chiếu ở đây và chủ (R-SPINE-8, RC-SPINE-<trục>).
/**
 * ĐỐI CHIẾU (reconcile) — "Đối chiếu ngay" ở sheet liên kết (docs/ui/KHUNG-DASHBOARD-CHAN-TRANG.md R-UX-15). Chủ chọn làm 2026-12-02.
 *
 *   registerDigestSource({ peer, axis, digest })  app khai cách lấy digest của CHỦ cho một trục (cùng chỗ app đang kéo feed: lõi không biết
 *                                                  địa chỉ / khoá API của chủ). `httpDigest(url, opts)` là hàm gọi sẵn cho chủ mở
 *                                                  `GET …/sync/:axis/digest` (bizcity_master_data@1 §3.1).
 *   reconcileAxis(tx, …)                           digest bên này = bản chiếu đã áp (`sync_inbox`), digest bên kia = chủ ⇒ diffDigest (hàm thuần,
 *                                                  vector chung) ⇒ thiếu · thừa · cũ hơn · mới hơn · lệch bia mộ. Lệch ⇒ chỉ ra, KHÔNG ghi đè bên nào.
 *
 * Không bảng mới: kết quả là bằng chứng của action `core.sync.reconcile.run` (audit_logs, đối tượng `sync-reconcile` `<peer>:<axis>`);
 * `core.sync.reconcile.list` đọc lần chạy cuối từ đó. Lỗi lấy digest KHÔNG phải lỗi action: trả `status: 'error'` + `stage` + câu hướng dẫn.
 * "Khớp" chỉ nói digest hai bên bằng nhau tại lúc chạy; feed còn gói chưa kéo thì lần sau có thể lệch lại (ADR-P5 §11: mốc chung là việc 0.2).
 */
import { diffDigest, type DigestDiff, type DigestRow } from '@bizcity/contracts';
import { sql, type Kysely } from 'kysely';
import { BUCKET_RE, bucketExpr, bucketOf, bucketsQuery, type BucketHash } from './buckets.js';
import { z } from 'zod';
import type { Db } from '../../db/client.js';

const any = (tx: unknown) => tx as Kysely<any>;
const PEER_RE = /^[a-z0-9][a-z0-9._-]{0,119}$/;
const AXIS_RE = /^[a-z][a-z0-9_-]{0,39}$/;
/**
 * Trần số dòng digest một lần (bizcity_master_data@1 §3.1: tối đa 50 000 dòng).
 * @bizcity-role EVT
 */
export const DIGEST_MAX_ROWS = 50_000;
/**
 * Số mã mẫu trả về cho mỗi loại lệch (đủ để người vận hành tra, không đổ cả danh sách).
 * @bizcity-role EVT
 */
export const RECONCILE_SAMPLE = 20;

/**
 * Source of a master install's digest for one peer and axis: `digest` fetches `{ id, version, deleted? }` rows (optionally per bucket) and optional `buckets` fetches per-bucket hashes.
 * @bizcity-role CTR EVT
 */
export interface DigestSourceDef {
  /** Bản cài chủ (khớp `peer_instance` của sổ nhận bản chiếu). */
  peer: string;
  axis: string;
  /** Lấy digest của chủ cho đơn vị này. Trả mảng `{ id, version, deleted? }` hoặc `{ data: [...] }`. Ném lỗi ⇒ `stage: 'fetch'`. */
  // [2026-12-04 10:25 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — §5c: digest một vùng (`opts.bucket`) + mã băm từng vùng (tuỳ chọn). Có `buckets` ⇒ đối chiếu theo vùng.
  digest(ctx: { tenantId: string; tenantCode: string }, opts?: { bucket?: string }): Promise<unknown>;
  /** Mã băm từng vùng của chủ: `{ data: [{ bucket, count, hash }], meta: { bits } }` (DigestBuckets) hoặc mảng. Ném lỗi ⇒ `stage: 'fetch'`. */
  buckets?(ctx: { tenantId: string; tenantCode: string }, bits: 4 | 8 | 12): Promise<unknown>;
}
const sources = new Map<string, DigestSourceDef>();
const keyOf = (peer: string, axis: string) => `${peer}|${axis}`;

/**
 * Register the digest source for a peer/axis pair; throws on a malformed peer or axis code or a duplicate registration.
 * @bizcity-role EVT RNT
 */
export function registerDigestSource(def: DigestSourceDef): void {
  if (!PEER_RE.test(def.peer)) throw new Error(`Nguồn digest "${def.peer}": mã bản cài sai khuôn`);
  if (!AXIS_RE.test(def.axis)) throw new Error(`Nguồn digest ${def.peer}: trục "${def.axis}" sai khuôn`);
  const k = keyOf(def.peer, def.axis);
  if (sources.has(k)) throw new Error(`Nguồn digest ${def.peer}/${def.axis} khai hai lần`);
  sources.set(k, def);
}
/**
 * Return all registered digest sources sorted by peer and axis.
 * @bizcity-role EVT
 */
export const listDigestSources = (): DigestSourceDef[] => [...sources.values()].sort((a, b) => keyOf(a.peer, a.axis).localeCompare(keyOf(b.peer, b.axis)));
/**
 * Return the registered `DigestSourceDef` for a peer and axis, or `undefined`.
 * @bizcity-role EVT
 */
export const digestSourceOf = (peer: string, axis: string): DigestSourceDef | undefined => sources.get(keyOf(peer, axis));
/**
 * Chỉ cho test.
 * @bizcity-role TST
 */
export function resetDigestSourcesForTest(): void { sources.clear(); }

/**
 * Lỗi lấy digest có lý do đọc được (không mang thân phản hồi của bên kia).
 * @bizcity-role EVT
 */
export class DigestFetchError extends Error {
  constructor(readonly reason: string, message: string) { super(message); this.name = 'DigestFetchError'; }
}

/**
 * Gọi `GET` digest của chủ: hết giờ, không theo chuyển hướng, chỉ nhận JSON 2xx, có trần cỡ thân. Không ghi nhật ký thân phản hồi.
 * @bizcity-role EVT INT
 */
export async function httpDigest(url: string, opts: { headers?: Record<string, string>; timeoutMs?: number; maxBytes?: number } = {}): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000), headers: { accept: 'application/json', ...opts.headers } });
  } catch (err) {
    const e = err as Error & { cause?: { code?: string } };
    if (e.name === 'TimeoutError') throw new DigestFetchError('network:timeout', `Quá ${opts.timeoutMs ?? 10_000} ms không có trả lời`);
    if (e.cause?.code === 'ECONNREFUSED') throw new DigestFetchError('network:refused', 'Máy chủ bên kia từ chối kết nối');
    throw new DigestFetchError('network:error', 'Lỗi mạng khi lấy digest');
  }
  if (res.status < 200 || res.status >= 300) {
    await res.body?.cancel().catch(() => undefined);
    const why = res.status === 401 || res.status === 403 ? 'khoá / quyền đọc ở bên kia không hợp lệ' : res.status === 404 ? 'bên kia không mở digest cho trục này' : `bên kia trả HTTP ${res.status}`;
    throw new DigestFetchError(`http:${res.status}`, `Không lấy được digest: ${why}`);
  }
  const text = await res.text();
  if (text.length > (opts.maxBytes ?? 16 * 1024 * 1024)) throw new DigestFetchError('too_large', 'Digest quá lớn');
  try { return JSON.parse(text); } catch { throw new DigestFetchError('shape', 'Digest không phải JSON'); }
}

const digestRows = z.array(z.object({ id: z.string().min(1).max(64), version: z.number().int().nonnegative(), deleted: z.boolean().optional() }).passthrough());

/**
 * Overall reconciliation outcome: `match`, `mismatch` or `error`.
 * @bizcity-role CTR EVT
 */
export type ReconcileStatus = 'match' | 'mismatch' | 'error';
/**
 * Stage a reconciliation reached: `done`, `fetch` (digest fetch failed), `shape` (bad digest shape) or `too_large`.
 * @bizcity-role CTR EVT
 */
export type ReconcileStage = 'done' | 'fetch' | 'shape' | 'too_large';
/**
 * Result of reconciling one axis with a peer: check code, status, stage, reason, message, local/remote and diff counts, sample ids and open quarantine count.
 * @bizcity-role CTR EVT TRS
 */
export interface ReconcileResult {
  peer: string;
  axis: string;
  /** mã phép đối chiếu (R-SPINE-8) */
  check: string;
  status: ReconcileStatus;
  stage: ReconcileStage;
  reason: string | null;
  message: string;
  counts: { local: number; remote: number } & { [K in keyof DigestDiff]: number };
  samples: DigestDiff;
  /** dòng còn trong cách ly (chưa xử lý) của cặp này — thường giải thích phần "thiếu" / "cũ hơn" */
  quarantinedOpen: number;
  /** dòng áp khi trang chưa mang chủ (cần soát chủ) */
  ownerUnverified: number;
  cursor: string | null;
  at: string;
  durationMs: number;
  // [2026-12-04 10:25 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — đối chiếu theo vùng: số bit, số vùng (hợp hai bên), vùng lệch, số digest vùng đã kéo; null = đối chiếu cả trục
  buckets: { bits: 4 | 8 | 12; total: number; mismatched: number; fetched: number } | null;
}

const emptyDiff = (): DigestDiff => ({ missing: [], extra: [], stale: [], ahead: [], deletedMismatch: [] });
const countOf = (d: DigestDiff) => ({ missing: d.missing.length, extra: d.extra.length, stale: d.stale.length, ahead: d.ahead.length, deletedMismatch: d.deletedMismatch.length });
const sampleOf = (d: DigestDiff): DigestDiff => ({
  missing: d.missing.slice(0, RECONCILE_SAMPLE), extra: d.extra.slice(0, RECONCILE_SAMPLE), stale: d.stale.slice(0, RECONCILE_SAMPLE),
  ahead: d.ahead.slice(0, RECONCILE_SAMPLE), deletedMismatch: d.deletedMismatch.slice(0, RECONCILE_SAMPLE),
});

/** Câu cho người vận hành theo kết quả (không có mã nội bộ nào ngoài mã đối chiếu). */
function mismatchMessage(c: ReturnType<typeof countOf>): string {
  const parts: string[] = [];
  if (c.missing) parts.push(`${c.missing} dòng chủ có mà bản chiếu chưa có`);
  if (c.stale) parts.push(`${c.stale} dòng bản chiếu cũ hơn chủ`);
  if (c.extra) parts.push(`${c.extra} dòng bản chiếu có mà chủ không còn`);
  if (c.ahead) parts.push(`${c.ahead} dòng bản chiếu MỚI hơn chủ (bất thường)`);
  if (c.deletedMismatch) parts.push(`${c.deletedMismatch} dòng lệch trạng thái ngừng`);
  return `Lệch: ${parts.join('; ')}. Kéo tiếp feed từ chủ rồi đối chiếu lại; không sửa tay bên nào.`;
}

/**
 * Đối chiếu digest một trục. Không ghi gì (bằng chứng do action ghi).
 * @bizcity-role EVT TRS
 */
export async function reconcileAxis(tx: Db, a: { tenantId: string; tenantCode: string; peer: string; axis: string }): Promise<ReconcileResult | null> {
  const src = digestSourceOf(a.peer, a.axis);
  if (!src) return null;
  const t0 = performance.now();
  const at = new Date().toISOString();
  // [2026-12-04 10:25 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — nguồn có `buckets` ⇒ không nạp cả sổ nhận vào JS: đếm trước, dòng chỉ đọc theo vùng lệch
  const localCount = await localTotal(tx, a);
  const side = await any(tx).selectFrom('sync_inbox').select((eb: any) => eb.fn.countAll().as('n'))
    .where('tenant_id', '=', a.tenantId).where('peer_instance', '=', a.peer).where('axis', '=', a.axis).where('owner_unverified', '=', true).executeTakeFirst();
  const q = await any(tx).selectFrom('sync_quarantine').select((eb: any) => eb.fn.countAll().as('n'))
    .where('tenant_id', '=', a.tenantId).where('peer_instance', '=', a.peer).where('axis', '=', a.axis).where('resolved_at', 'is', null).executeTakeFirst();
  const cur = await any(tx).selectFrom('sync_cursors').select('cursor')
    .where('tenant_id', '=', a.tenantId).where('peer_instance', '=', a.peer).where('axis', '=', a.axis).executeTakeFirst();
  const base = {
    peer: a.peer, axis: a.axis, check: `RC-SPINE-${a.axis}`, quarantinedOpen: Number((q as { n?: unknown } | undefined)?.n ?? 0), ownerUnverified: Number((side as { n?: unknown } | undefined)?.n ?? 0),
    cursor: cur ? String(cur.cursor) : null, at, buckets: null as ReconcileResult['buckets'],
  };
  const fail = (stage: ReconcileStage, reason: string, message: string): ReconcileResult => ({
    ...base, status: 'error', stage, reason, message, counts: { local: localCount, remote: 0, ...countOf(emptyDiff()) }, samples: emptyDiff(),
    durationMs: Math.round(performance.now() - t0),
  });
  const fetchFail = (err: unknown): ReconcileResult => {
    // DigestFetchError (httpDigest) hoặc PullError (peerDigestSource) — cả hai mang `reason` đọc được
    const e = err as { name?: unknown; reason?: unknown; message?: unknown };
    if (err instanceof DigestFetchError || (e?.name === 'PullError' && typeof e.reason === 'string')) {
      const reason = String(e.reason);
      return fail(reason === 'too_large' || reason === 'SYNC_TOO_LARGE' ? 'too_large' : reason === 'shape' ? 'shape' : 'fetch', reason, String(e.message));
    }
    return fail('fetch', 'source_error', 'Không lấy được digest của chủ');
  };
  const done = (diff: DigestDiff, remoteCount: number, buckets: ReconcileResult['buckets']): ReconcileResult => {
    const c = countOf(diff);
    const lech = c.missing + c.extra + c.stale + c.ahead + c.deletedMismatch;
    return {
      ...base, buckets, status: lech ? 'mismatch' : 'match', stage: 'done', reason: lech ? 'DIGEST_MISMATCH' : null,
      message: lech ? mismatchMessage(c) : `Khớp: ${remoteCount} dòng, bản chiếu và chủ cùng phiên bản`,
      counts: { local: localCount, remote: remoteCount, ...c }, samples: sampleOf(diff), durationMs: Math.round(performance.now() - t0),
    };
  };

  // [2026-12-04 10:25 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — §5c: mã băm vùng hai bên (bits 8; vùng nào > trần ⇒ 12; vẫn quá ⇒ too_large),
  //   chỉ kéo digest của vùng lệch (vùng chỉ bên chủ có ⇒ kéo; chỉ bản chiếu có ⇒ dòng bên này, không kéo), so từng dòng bằng diffDigest
  //   chủ chưa mở /digest/buckets (bản 0.2, hoặc trục không có `buckets`) ⇒ 404 ở lần hỏi đầu ⇒ lùi về đối chiếu cả trục
  theoVung: if (src.buckets) {
    let bits: 8 | 12 = 8;
    let remoteB: BucketHash[] = [];
    for (;;) {
      let rawB: unknown;
      try { rawB = await src.buckets({ tenantId: a.tenantId, tenantCode: a.tenantCode }, bits); } catch (err) {
        if (bits === 8 && (err as { httpStatus?: unknown } | null)?.httpStatus === 404) break theoVung;
        return fetchFail(err);
      }
      const arrB = Array.isArray(rawB) ? rawB : (rawB as { data?: unknown } | null)?.data;
      const metaBits = Array.isArray(rawB) ? undefined : (rawB as { meta?: { bits?: unknown } } | null)?.meta?.bits;
      const pb = bucketRows.safeParse(arrB);
      if (!pb.success || (metaBits !== undefined && metaBits !== bits) || pb.data.some((x) => x.bucket.length !== bits / 4)) {
        return fail('shape', 'shape', 'Mã băm vùng của chủ sai khuôn (cần { data: [{ bucket, count, hash }], meta: { bits } })');
      }
      remoteB = pb.data;
      if (!remoteB.some((x) => x.count > DIGEST_MAX_ROWS)) break;
      if (bits === 12) return fail('too_large', 'too_large', `Có vùng vượt ${DIGEST_MAX_ROWS} dòng ngay cả khi chia 4 096 vùng`);
      bits = 12;
    }
    const localB = (await bucketsQuery(inboxFrom(a), bits).execute(tx)).rows.map((x) => ({ bucket: x.bucket, count: Number(x.count), hash: x.hash }));
    const R = new Map(remoteB.map((x) => [x.bucket, x]));
    const L = new Map(localB.map((x) => [x.bucket, x]));
    const all = [...new Set([...R.keys(), ...L.keys()])].sort();
    const lechB = all.filter((b) => R.get(b)?.hash !== L.get(b)?.hash);
    const diff = emptyDiff();
    let fetched = 0;
    for (const b of lechB) {
      let remote: DigestRow[] = [];
      if (R.has(b)) {
        let raw: unknown;
        try { raw = await src.digest({ tenantId: a.tenantId, tenantCode: a.tenantCode }, { bucket: b }); } catch (err) { return fetchFail(err); }
        fetched++;
        const arr = Array.isArray(raw) ? raw : (raw as { data?: unknown } | null)?.data;
        if (Array.isArray(arr) && arr.length > DIGEST_MAX_ROWS) return fail('too_large', 'too_large', `Vùng ${b} vượt ${DIGEST_MAX_ROWS} dòng`);
        const parsed = digestRows.safeParse(arr);
        if (!parsed.success) return fail('shape', 'shape', 'Digest của chủ sai khuôn (cần mảng { id, version, deleted })');
        remote = parsed.data.map((r) => ({ id: r.id, version: r.version, deleted: r.deleted ?? false }));
        if (remote.some((r) => bucketOf(r.id, bits) !== b)) return fail('shape', 'shape', `Digest vùng ${b} của chủ lẫn dòng của vùng khác`);
      }
      const mine = L.has(b) ? await localRows(tx, a, b) : [];
      const d = diffDigest(mine, remote);
      for (const k of Object.keys(diff) as (keyof DigestDiff)[]) diff[k].push(...d[k]);
    }
    for (const k of Object.keys(diff) as (keyof DigestDiff)[]) diff[k].sort();
    const remoteCount = remoteB.reduce((s, x) => s + x.count, 0);
    return done(diff, remoteCount, { bits, total: all.length, mismatched: lechB.length, fetched });
  }

  let raw: unknown;
  try { raw = await src.digest({ tenantId: a.tenantId, tenantCode: a.tenantCode }); }
  catch (err) { return fetchFail(err); }
  const arr = Array.isArray(raw) ? raw : (raw as { data?: unknown } | null)?.data;
  if (Array.isArray(arr) && arr.length > DIGEST_MAX_ROWS) return fail('too_large', 'too_large', `Digest vượt ${DIGEST_MAX_ROWS} dòng: chủ cần mở đối chiếu theo vùng (/digest/buckets)`);
  const parsed = digestRows.safeParse(arr);
  if (!parsed.success) return fail('shape', 'shape', 'Digest của chủ sai khuôn (cần mảng { id, version, deleted })');
  const remote: DigestRow[] = parsed.data.map((r) => ({ id: r.id, version: r.version, deleted: r.deleted ?? false }));
  const local = await localRows(tx, a, null);
  return done(diffDigest(local, remote), remote.length, null);
}

// [2026-12-04 10:25 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — phía bản chiếu: digest sổ nhận (toàn trục hoặc một vùng) + số dòng, cùng phép tính vùng với chủ
type Pair = { tenantId: string; peer: string; axis: string };
const bucketRows = z.array(z.object({ bucket: z.string().regex(BUCKET_RE), count: z.number().int().min(1), hash: z.string().regex(/^sha256:[0-9a-f]{64}$/) }).passthrough());
const inboxFrom = (a: Pair) => sql`SELECT remote_id AS _id, version::text AS _v, deleted AS _d FROM sync_inbox WHERE tenant_id = ${a.tenantId} AND peer_instance = ${a.peer} AND axis = ${a.axis}`;
async function localRows(tx: Db, a: Pair, bucket: string | null): Promise<DigestRow[]> {
  const r = await sql<{ id: string; v: string; d: boolean }>`SELECT remote_id AS id, version::text AS v, deleted AS d FROM sync_inbox
     WHERE tenant_id = ${a.tenantId} AND peer_instance = ${a.peer} AND axis = ${a.axis}
     ${bucket !== null ? sql`AND ${bucketExpr(sql`remote_id`, bucket.length * 4)} = ${bucket}` : sql``}`.execute(tx);
  return r.rows.map((x) => ({ id: String(x.id), version: Number(x.v), deleted: Boolean(x.d) }));
}
async function localTotal(tx: Db, a: Pair): Promise<number> {
  const r = await sql<{ n: number }>`SELECT count(*)::int AS n FROM sync_inbox WHERE tenant_id = ${a.tenantId} AND peer_instance = ${a.peer} AND axis = ${a.axis}`.execute(tx);
  return Number(r.rows[0]?.n ?? 0);
}
