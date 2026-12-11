// @bizcity-layer P master-data
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-04 10:22 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — đối chiếu theo vùng (bizcity_sync@1 0.3.0-draft §5c): vùng của một dòng + mã băm từng vùng.
/**
 * Hàm thuần, cùng đáp án với bản tham chiếu (bizcity-platform tools/lib/sync-delivery.mjs) và vector `packages/contracts/vectors/buckets.vectors.json`.
 * Đặt ở platform (không ở @bizcity/contracts) vì cần sha256 ĐỒNG BỘ: contracts dùng được ở trình duyệt, chỉ có WebCrypto (bất đồng bộ), không import node:crypto.
 *
 *   bucketOf(id, bits)        bits/4 ký tự hex đầu (chữ thường) của sha256(UTF-8(id)); bits ∈ {4, 8, 12}
 *   bucketHashes(rows, bits)  [{ bucket, count, hash }] chỉ vùng có dòng, xếp theo vùng; hash = "sha256:" + hex(sha256(UTF-8(các dòng nối "\n"))),
 *                             mỗi dòng `id \t version \t 0|1`, dòng xếp theo BYTE UTF-8 của id (Buffer.compare — không phải sort mặc định của JS: UTF-16)
 *   bucketSql(...)            cùng phép tính trong Postgres (phía chủ: bảng trục; phía bản chiếu: sync_inbox) — không nạp dòng vào JS.
 */
import { createHash } from 'node:crypto';
import { sql, type RawBuilder } from 'kysely';

/**
 * Allowed bucket sizes in bits (4, 8 or 12) for hashing rows into reconciliation buckets.
 * @bizcity-role EVT FND
 */
export const BUCKET_BITS = [4, 8, 12] as const;
/**
 * Bucket size in bits, one of `BUCKET_BITS`.
 * @bizcity-role CTR EVT
 */
export type BucketBits = (typeof BUCKET_BITS)[number];
/**
 * Type guard that checks whether a value is an allowed bucket size (4, 8 or 12).
 * @bizcity-role GRD
 */
export const isBucketBits = (n: unknown): n is BucketBits => BUCKET_BITS.includes(n as BucketBits);
/**
 * `bucket` ở đường digest: 1–3 ký tự hex thường; độ dài quyết định bits.
 * @bizcity-role GRD EVT
 */
export const BUCKET_RE = /^[0-9a-f]{1,3}$/;
/**
 * Digest of one reconciliation bucket: bucket hex prefix, row count and hash.
 * @bizcity-role CTR EVT
 */
export interface BucketHash { bucket: string; count: number; hash: string }
/**
 * Row summary used for bucket digests: id, version and deleted flag.
 * @bizcity-role CTR EVT
 */
export interface BucketRow { id: string; version: number; deleted: boolean }

/**
 * Vùng của một dòng.
 * @bizcity-role EVT FND
 */
export function bucketOf(id: string, bits: number): string {
  if (!isBucketBits(bits)) throw new Error('bits phải là 4, 8 hoặc 12');
  return createHash('sha256').update(String(id), 'utf8').digest('hex').slice(0, bits / 4);
}

/**
 * So hai id theo byte UTF-8 (như Postgres COLLATE "C").
 * @bizcity-role FND
 */
export const compareUtf8 = (a: string, b: string): number => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));

/**
 * Mã băm từng vùng (chỉ vùng có dòng, xếp theo vùng).
 * @bizcity-role EVT TRS
 */
export function bucketHashes(rows: readonly BucketRow[], bits: number): BucketHash[] {
  const by = new Map<string, BucketRow[]>();
  for (const r of rows) {
    const b = bucketOf(r.id, bits);
    const list = by.get(b);
    if (list) list.push(r); else by.set(b, [r]);
  }
  return [...by.keys()].sort().map((b) => {
    const rs = by.get(b)!.slice().sort((x, y) => compareUtf8(x.id, y.id));
    const text = rs.map((r) => `${r.id}\t${r.version}\t${r.deleted ? 1 : 0}`).join('\n');
    return { bucket: b, count: rs.length, hash: `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}` };
  });
}

/**
 * Biểu thức SQL: vùng của khoá `idText` (đã ép text).
 * @bizcity-role DAT EVT
 */
export const bucketExpr = (idText: RawBuilder<unknown>, bits: number): RawBuilder<string> =>
  sql<string>`substr(encode(sha256(convert_to(${idText}, 'UTF8')), 'hex'), 1, ${sql.lit(bits / 4)})`;

/**
 * Câu SQL ra [{ bucket, count, hash }] cho một tập dòng `from` có cột `_id` (text), `_v` (text: thập phân không dấu, không số 0 đầu), `_d` (boolean).
 * Xếp dòng trong vùng bằng COLLATE "C" (thứ tự byte UTF-8) — bỏ COLLATE thì đối chiếu với chữ có dấu / ngoài BMP ra mã băm khác bên kia.
 * @bizcity-role DAT EVT
 */
export const bucketsQuery = (from: RawBuilder<unknown>, bits: number) => sql<{ bucket: string; count: number; hash: string }>`
  SELECT b AS bucket, count(*)::int AS count,
         'sha256:' || encode(sha256(convert_to(string_agg(line, E'\\n' ORDER BY k COLLATE "C"), 'UTF8')), 'hex') AS hash
    FROM (SELECT _id AS k, ${bucketExpr(sql`_id`, bits)} AS b,
                 _id || E'\\t' || _v || E'\\t' || CASE WHEN _d THEN '1' ELSE '0' END AS line
            FROM (${from}) AS src) AS s
   GROUP BY b ORDER BY b COLLATE "C"`;
