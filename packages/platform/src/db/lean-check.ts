// @bizcity-layer P data
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 02:14 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 8 (Trust T02 — DB Lean v0, chủ duyệt "theo đề xuất" 2026-12-05) — kiểm lược đồ TĨNH, chỉ đọc catalog.
/**
 * DB Lean v0 — những thứ làm CSDL nặng hoặc dễ hỏng mà không cần quan sát tải (bản có tải thật — chỉ mục không ai dùng, DB-08 — để sau):
 *   LEAN-1.trung        hai chỉ mục giống hệt (cùng bảng, cột / biểu thức, opclass, điều kiện) — một cái thừa, ghi chậm gấp đôi
 *   LEAN-2.tien-to      chỉ mục btree thường là TIỀN TỐ của một chỉ mục btree khác cùng điều kiện — cái ngắn thừa (trừ khi là khoá chính / duy nhất)
 *   LEAN-3.fk-khong-cm  khoá ngoại mà cột của nó không là cột đầu của chỉ mục nào ⇒ xoá / sửa dòng cha quét cả bảng con
 *   LEAN-4.khong-pk     bảng không có khoá chính ⇒ không định danh được dòng (đồng bộ, sửa, chống trùng)
 *   LEAN-5.tenant-null  cột tenant_id cho phép NULL ⇒ dòng không thuộc đơn vị nào (RLS bỏ qua / lọt)
 * Không kiểm RLS: phép kiểm TENANT_ISOLATION (system/diagnostics.ts) đã làm — không lập bộ kiểm song song.
 * Mỗi phát hiện có `key` ổn định (quy tắc · bảng · tên) để danh sách chấp nhận có chủ ý khớp được; định nghĩa đổi ⇒ dấu vân đổi.
 */
import { createHash } from 'node:crypto';

/**
 * Schema leanness rule ids: duplicate index, prefix-redundant index, unindexed foreign key, table without primary key, nullable `tenant_id`.
 * @bizcity-role CTR DEV
 */
export type LeanRule = 'LEAN-1.trung' | 'LEAN-2.tien-to' | 'LEAN-3.fk-khong-cm' | 'LEAN-4.khong-pk' | 'LEAN-5.tenant-null';
/**
 * One schema leanness finding: rule, table, object name, detail, stable key and a short fingerprint of the detail.
 * @bizcity-role CTR DEV
 */
export interface LeanFinding { rule: LeanRule; table: string; name: string; detail: string; key: string; fp: string }
interface Q { query<R = Record<string, unknown>>(text: string, values?: unknown[]): Promise<{ rows: R[] }> }

const fpOf = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 12);
const mk = (rule: LeanRule, table: string, name: string, detail: string): LeanFinding => ({ rule, table, name, detail, key: `${rule} ${table} ${name}`, fp: fpOf(detail) });

/**
 * Kiểm lược đồ `schema` (mặc định public). Kết quả đã sắp theo key.
 * @bizcity-role DEV TRS
 */
export async function leanCheck(q: Q, opts: { schema?: string } = {}): Promise<LeanFinding[]> {
  const ns = opts.schema ?? 'public';
  const out: LeanFinding[] = [];
  // chỉ mục: cột (attnum, 0 = biểu thức), opclass, biểu thức, điều kiện, loại, duy nhất / khoá chính
  const idx = (await q.query<{ t: string; n: string; keys: string; cls: string; expr: string | null; pred: string | null; am: string; uniq: boolean; pk: boolean; def: string }>(`
    SELECT c.relname t, i.relname n, x.indkey::text keys, x.indclass::text cls, pg_get_expr(x.indexprs, x.indrelid) expr, pg_get_expr(x.indpred, x.indrelid) pred,
           a.amname am, x.indisunique uniq, x.indisprimary pk, pg_get_indexdef(x.indexrelid) def
      FROM pg_index x JOIN pg_class c ON c.oid = x.indrelid JOIN pg_class i ON i.oid = x.indexrelid JOIN pg_am a ON a.oid = i.relam
     WHERE c.relnamespace = (SELECT oid FROM pg_namespace WHERE nspname = $1) AND c.relkind IN ('r', 'p')
     ORDER BY c.relname, i.relname`, [ns])).rows;
  const byTable = new Map<string, typeof idx>();
  for (const r of idx) byTable.set(r.t, [...(byTable.get(r.t) ?? []), r]);
  for (const [t, list] of byTable) {
    const sig = (r: (typeof idx)[number]) => `${r.am}|${r.keys}|${r.cls}|${r.expr ?? ''}|${r.pred ?? ''}`;
    const seen = new Map<string, string>();
    for (const r of list) {
      const s = sig(r);
      const twin = seen.get(s);
      if (twin) out.push(mk('LEAN-1.trung', t, r.n, `trùng hệt ${twin}: ${r.def}`)); else seen.set(s, r.n);
    }
    for (const a of list) {
      if (a.am !== 'btree' || a.uniq || a.pk || a.expr) continue;
      const ak = a.keys.split(' '); const ac = a.cls.split(' ');
      const longer = list.find((b) => b !== a && b.am === 'btree' && !b.expr && (b.pred ?? '') === (a.pred ?? '') && b.keys.split(' ').length > ak.length
        && ak.every((k, i) => b.keys.split(' ')[i] === k && b.cls.split(' ')[i] === ac[i]));
      if (longer) out.push(mk('LEAN-2.tien-to', t, a.n, `là tiền tố của ${longer.n}: ${a.def}`));
    }
  }
  // khoá ngoại không có chỉ mục mà cột khoá ngoại là cột đầu (theo đúng thứ tự)
  const fks = (await q.query<{ t: string; n: string; cols: string; def: string }>(`
    SELECT c.relname t, k.conname n, array_to_string(k.conkey, ' ') cols, pg_get_constraintdef(k.oid) def
      FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
     WHERE k.contype = 'f' AND c.relnamespace = (SELECT oid FROM pg_namespace WHERE nspname = $1) ORDER BY 1, 2`, [ns])).rows;
  for (const f of fks) {
    const cols = f.cols.split(' ');
    const ok = (byTable.get(f.t) ?? []).some((r) => !r.pred && cols.every((c, i) => r.keys.split(' ')[i] === c));
    if (!ok) out.push(mk('LEAN-3.fk-khong-cm', f.t, f.n, f.def));
  }
  // bảng không khoá chính · tenant_id nullable
  const tabs = (await q.query<{ t: string; pk: boolean; tnull: boolean | null }>(`
    SELECT c.relname t, EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'p') pk,
           (SELECT NOT a.attnotnull FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped) tnull
      FROM pg_class c WHERE c.relnamespace = (SELECT oid FROM pg_namespace WHERE nspname = $1) AND c.relkind IN ('r', 'p') AND NOT c.relispartition ORDER BY 1`, [ns])).rows;
  for (const r of tabs) {
    if (!r.pk) out.push(mk('LEAN-4.khong-pk', r.t, 'pk', 'bảng không có khoá chính'));
    if (r.tnull) out.push(mk('LEAN-5.tenant-null', r.t, 'tenant_id', 'tenant_id cho phép NULL'));
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}
