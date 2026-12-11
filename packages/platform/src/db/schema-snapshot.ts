// @bizcity-layer P data
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-03 10:38 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 3 (Trust Engine DB Doctor — DB-01 kiểm kê lược đồ, DB-02 lệch lược đồ, TE-AT-08) — lane I theo lệnh chủ.
/**
 * Ảnh chụp lược đồ THEO TỪNG MỤC (không chỉ một mã băm gộp như S-1 của tools/dien-tap/do-bat-bien.mjs — S-1 giữ định dạng cũ vì biên bản diễn tập so theo nó).
 * Chỉ đọc catalog của Postgres. Mỗi mục: loại · bảng · tên · định nghĩa chuẩn hoá do Postgres in ra (pg_get_*), để hai CSDL so được từng dòng và nói rõ lệch ở đâu.
 *
 *   column      kiểu kèm độ chính xác (format_type), NULL / NOT NULL, mặc định (pg_get_expr)
 *   constraint  pg_get_constraintdef
 *   index       pg_get_indexdef (gồm điều kiện, biểu thức, opclass, INCLUDE)
 *   trigger     pg_get_triggerdef (không trigger nội bộ)
 *   policy      lệnh · permissive/restrictive · vai · USING · WITH CHECK
 *   rls         bật / FORCE
 *   view        pg_get_viewdef
 * Chưa chụp: quyền (grant — tên vai khác nhau giữa bản cài), thân hàm (xem S-1), thống kê dùng chỉ mục (DB-08, cần cửa sổ quan sát).
 */
import { createHash } from 'node:crypto';

/**
 * Kind of captured schema object: column, constraint, index, trigger, policy, RLS flag or view.
 * @bizcity-role CTR DAT
 */
export type SchemaItemKind = 'column' | 'constraint' | 'index' | 'trigger' | 'policy' | 'rls' | 'view';
/**
 * One captured schema object: kind, table, name and normalized SQL definition.
 * @bizcity-role CTR DAT TRS
 */
export interface SchemaItem { kind: SchemaItemKind; table: string; name: string; def: string }
interface Q { query<R = Record<string, unknown>>(text: string, values?: unknown[]): Promise<{ rows: R[] }> }

/**
 * Chụp lược đồ `schema` (mặc định public). `tables` ⇒ chỉ các bảng đó (view vẫn theo tên). Kết quả đã sắp, chạy lại cho cùng kết quả.
 * @bizcity-role TRS DAT
 */
export async function schemaSnapshot(q: Q, opts: { schema?: string; tables?: readonly string[] } = {}): Promise<SchemaItem[]> {
  const ns = opts.schema ?? 'public';
  const only = opts.tables ? [...opts.tables] : null;
  const rel = `c.relnamespace = (SELECT oid FROM pg_namespace WHERE nspname = $1) AND ($2::text[] IS NULL OR c.relname = ANY($2))`;
  const args = [ns, only];
  const out: SchemaItem[] = [];
  // pg_get_indexdef / triggerdef in tên lược đồ ("ON goc.hang", "goc.chan()") ⇒ bỏ tiền tố của CHÍNH lược đồ đang chụp, để hai CSDL / hai lược đồ giống nhau so ra bằng nhau
  const qual = new RegExp(`(^|[^\\w$"])("?${ns.replace(/[^a-z0-9_]/gi, '')}"?)\\.`, 'g');
  const add = (kind: SchemaItemKind, rows: { t: string; n: string; d: string | null }[]) => { for (const r of rows) out.push({ kind, table: r.t, name: r.n, def: (r.d ?? '').replace(qual, '$1').replace(/\s+/g, ' ').trim() }); };
  add('column', (await q.query<{ t: string; n: string; d: string }>(`
    SELECT c.relname t, a.attname n,
           format_type(a.atttypid, a.atttypmod) || CASE WHEN a.attnotnull THEN ' not null' ELSE ' null' END
             || coalesce(' default ' || pg_get_expr(d.adbin, d.adrelid), '') || CASE WHEN a.attidentity <> '' THEN ' identity ' || a.attidentity::text ELSE '' END
             || CASE WHEN a.attgenerated <> '' THEN ' generated' ELSE '' END d
      FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
     WHERE ${rel} AND c.relkind IN ('r', 'p') AND a.attnum > 0 AND NOT a.attisdropped`, args)).rows);
  add('constraint', (await q.query<{ t: string; n: string; d: string }>(`
    SELECT c.relname t, k.conname n, pg_get_constraintdef(k.oid) d FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid WHERE ${rel}`, args)).rows);
  add('index', (await q.query<{ t: string; n: string; d: string }>(`
    SELECT c.relname t, i.relname n, pg_get_indexdef(x.indexrelid) d FROM pg_index x JOIN pg_class c ON c.oid = x.indrelid JOIN pg_class i ON i.oid = x.indexrelid WHERE ${rel}`, args)).rows);
  add('trigger', (await q.query<{ t: string; n: string; d: string }>(`
    SELECT c.relname t, g.tgname n, pg_get_triggerdef(g.oid) d FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid WHERE ${rel} AND NOT g.tgisinternal`, args)).rows);
  add('policy', (await q.query<{ t: string; n: string; d: string }>(`
    SELECT c.relname t, p.polname n,
           p.polcmd::text || CASE WHEN p.polpermissive THEN ' permissive' ELSE ' restrictive' END
             || ' roles=' || coalesce((SELECT string_agg(CASE WHEN r = 0 THEN 'public' ELSE pg_get_userbyid(r) END, ',' ORDER BY 1) FROM unnest(p.polroles) r), '')
             || ' using=' || coalesce(pg_get_expr(p.polqual, p.polrelid), '-') || ' check=' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-') d
      FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid WHERE ${rel}`, args)).rows);
  add('rls', (await q.query<{ t: string; n: string; d: string }>(`
    SELECT c.relname t, 'rls' n, CASE WHEN c.relrowsecurity THEN 'on' ELSE 'off' END || '/' || CASE WHEN c.relforcerowsecurity THEN 'force' ELSE 'no-force' END d
      FROM pg_class c WHERE ${rel} AND c.relkind IN ('r', 'p')`, args)).rows);
  add('view', (await q.query<{ t: string; n: string; d: string }>(`
    SELECT c.relname t, c.relname n, pg_get_viewdef(c.oid) d FROM pg_class c WHERE ${rel} AND c.relkind IN ('v', 'm')`, args)).rows);
  return out.sort((a, b) => schemaKey(a).localeCompare(schemaKey(b)));
}

/**
 * Khoá so của một mục: loại · bảng · tên (định nghĩa là phần được so).
 * @bizcity-role TRS FND
 */
export const schemaKey = (i: Pick<SchemaItem, 'kind' | 'table' | 'name'>): string => `${i.kind} ${i.table} ${i.name}`;

/**
 * Difference between two schema snapshots: items only in A, only in B, and same key with different definitions.
 * @bizcity-role CTR TRS DAT
 */
export interface SchemaDiff { onlyA: SchemaItem[]; onlyB: SchemaItem[]; changed: { key: string; a: string; b: string }[] }
/**
 * So hai ảnh chụp theo từng mục: chỉ có ở A · chỉ có ở B · cùng tên khác định nghĩa.
 * @bizcity-role TRS DAT
 */
export function diffSchemas(a: readonly SchemaItem[], b: readonly SchemaItem[]): SchemaDiff {
  const A = new Map(a.map((i) => [schemaKey(i), i])); const B = new Map(b.map((i) => [schemaKey(i), i]));
  const out: SchemaDiff = { onlyA: [], onlyB: [], changed: [] };
  for (const [k, i] of A) { const j = B.get(k); if (!j) out.onlyA.push(i); else if (j.def !== i.def) out.changed.push({ key: k, a: i.def, b: j.def }); }
  for (const [k, j] of B) if (!A.has(k)) out.onlyB.push(j);
  return out;
}

/**
 * Dấu vân (sha256) của ảnh chụp — để ghi vào bằng chứng và so nhanh.
 * @bizcity-role TRS
 */
export function schemaFingerprint(items: readonly SchemaItem[]): string {
  return createHash('sha256').update(items.map((i) => `${schemaKey(i)}|${i.def}`).sort().join('\n')).digest('hex');
}
/**
 * Dấu vân của MỘT mục (để danh sách khác biệt có chủ ý khớp theo định nghĩa, không chỉ theo tên — §6.4).
 * @bizcity-role TRS FND
 */
export const itemFingerprint = (i: Pick<SchemaItem, 'def'>): string => createHash('sha256').update(i.def).digest('hex').slice(0, 12);
