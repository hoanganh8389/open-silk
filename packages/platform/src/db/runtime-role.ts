// @bizcity-layer P data
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-06 10:14 PM Johnny Chu - Chu Hoàng Anh] ADR-0013 (cll:0001) — vai chạy của app: tạo vai NOLOGIN NOSUPERUSER NOBYPASSRLS nếu chưa có, cấp DML + dùng sequence + gọi hàm; chỉ ở bước migrate (D2), tên kiểm trước khi kết nối (D3), chạy lại được (D4).
// [2026-12-07 08:57 AM Johnny Chu - Chu Hoàng Anh] ADR-0013 phụ lục A (cll:0001) — cấp quyền MỘT LẦN, đánh dấu bằng quyền mặc định (pg_default_acl); đã có ⇒ không GRANT lại (không trả quyền app đã thu: bảng sổ, cột tiền, hàm SECURITY DEFINER); bảng không có quyền nào ⇒ cảnh báo.
/**
 * VAI CHẠY CỦA APP (ADR-0013). Một app một CSDL chạy API dưới `DB_SET_ROLE` để RLS có hiệu lực; vai đó phải tồn tại và có quyền dữ liệu.
 * Trước ADR-0013 mỗi app tự viết `ensureAppRole` (open-cake, open-kiot — ca CLL cll:0001); nay lõi làm ở bước migrate.
 *
 * - Tên vai kiểm bằng biểu thức TRƯỚC khi mở kết nối; câu lệnh dựng bằng `format('%I')` của Postgres, không ghép chuỗi.
 * - Vai chưa có ⇒ tạo `NOLOGIN NOSUPERUSER NOBYPASSRLS` (hai tiến trình cùng tạo ⇒ một bên gặp trùng, bỏ qua).
 * - Vai đã có mà là superuser / BYPASSRLS ⇒ dừng (RUNTIME_ROLE_PRIVILEGED): cấp quyền cho vai đó vô nghĩa, RLS không giữ được nó.
 * - `GRANT <vai> TO CURRENT_USER` để vai đăng nhập SET ROLE sang được (superuser: thừa, bỏ qua lỗi).
 * - Quyền: USAGE schema public; SELECT/INSERT/UPDATE/DELETE mọi bảng; USAGE/SELECT mọi sequence; EXECUTE mọi hàm. Không quyền DDL, không làm chủ bảng.
 * - Phụ lục A: chỉ cấp khi CURRENT_USER CHƯA đặt quyền mặc định trên bảng cho vai (vai mới, hoặc bản cài cũ) — cấp mọi đối tượng + ALTER DEFAULT PRIVILEGES
 *   trong một giao dịch, dấu (quyền mặc định) đặt cuối. Đã có dấu ⇒ không GRANT gì: bảng migration sau tạo có quyền nhờ quyền mặc định; quyền app đã thu giữ nguyên.
 *   App tự đặt quyền mặc định trong migration (vd open-ketoan 0032) ⇒ lõi không bao giờ cấp. Bảng vai không có quyền nào ⇒ log cảnh báo, không tự cấp.
 */
import pg from 'pg';
import { guardClient } from './site.js'; // [2026-12-10 07:37 PM Johnny Chu - Chu Hoàng Anh] L-204

/**
 * Pattern a runtime database role name must match: lowercase letter or underscore, then 1-62 lowercase letters, digits or underscores.
 * @bizcity-role GRD
 */
export const RUNTIME_ROLE_RE = /^[a-z_][a-z0-9_]{1,62}$/;

/**
 * Error raised for an invalid (`RUNTIME_ROLE_INVALID`) or over-privileged (`RUNTIME_ROLE_PRIVILEGED`) runtime database role; the code prefixes the message.
 * @bizcity-role GRD
 */
export class RuntimeRoleError extends Error {
  constructor(readonly code: 'RUNTIME_ROLE_INVALID' | 'RUNTIME_ROLE_PRIVILEGED', message: string) { super(`${code}: ${message}`); this.name = 'RuntimeRoleError'; }
}

/**
 * Kiểm tên vai (không chạm CSDL). Sai ⇒ RuntimeRoleError RUNTIME_ROLE_INVALID.
 * @bizcity-role GRD
 */
export function assertRuntimeRoleName(role: string): void {
  if (!RUNTIME_ROLE_RE.test(role)) throw new RuntimeRoleError('RUNTIME_ROLE_INVALID', `runtime role "${role}" must match ${RUNTIME_ROLE_RE}`);
}

type Q = Pick<pg.Client, 'query'>;
async function ddl(c: Q, template: string, ...names: string[]): Promise<void> {
  const q = await c.query<{ q: string }>('SELECT format($1, VARIADIC $2::text[]) AS q', [template, names]);
  await c.query(q.rows[0]!.q);
}

/**
 * SQL grant templates (with `%I` for the role) giving the app runtime role usage on `public` and DML, sequence and function execute rights on all its objects.
 * @bizcity-role GRD DAT
 */
export const RUNTIME_ROLE_GRANTS = [
  'GRANT USAGE ON SCHEMA public TO %I',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I',
  'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I',
  'GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO %I',
] as const;

/**
 * Quyền mặc định cho đối tượng CURRENT_USER tạo sau này — cùng tập với RUNTIME_ROLE_GRANTS. Mục trên bảng là dấu "đã cấp" (phụ lục A).
 * @bizcity-role GRD DAT
 */
export const RUNTIME_ROLE_DEFAULT_GRANTS = [
  'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO %I',
  'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO %I',
  'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', // cuối: dấu
] as const;

/** CURRENT_USER đã đặt quyền mặc định trên bảng (schema public hoặc toàn CSDL) trao cho vai chưa? */
async function hasDefaultTableAcl(c: Q, role: string): Promise<boolean> {
  const r = await c.query<{ ok: boolean }>(`SELECT EXISTS (
      SELECT 1 FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace, aclexplode(d.defaclacl) a
       WHERE d.defaclrole = (SELECT oid FROM pg_roles WHERE rolname = current_user) AND d.defaclobjtype = 'r'
         AND (d.defaclnamespace = 0 OR n.nspname = 'public') AND a.grantee = (SELECT oid FROM pg_roles WHERE rolname = $1)) AS ok`, [role]);
  return r.rows[0]!.ok;
}

/** Bảng trong public mà vai không có quyền nào (cả bảng lẫn cột) — để cảnh báo (A-D3). */
async function uncoveredTables(c: Q, role: string): Promise<string[]> {
  const r = await c.query<{ t: string }>(`SELECT c.relname AS t FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
       AND NOT has_table_privilege($1, c.oid, 'SELECT, INSERT, UPDATE, DELETE') AND NOT has_any_column_privilege($1, c.oid, 'SELECT, INSERT, UPDATE')
     ORDER BY 1`, [role]);
  return r.rows.map((x) => x.t);
}

/**
 * Tạo (nếu chưa có) và cấp quyền cho vai chạy của app. Gọi SAU khi áp migration, bằng kết nối chủ bảng. Trả `created` = vai mới tạo lần này, `granted` = lần này có cấp quyền (phụ lục A).
 * @bizcity-role GRD DAT RNT
 */
export async function ensureRuntimeRole(connectionString: string, role: string, log: (msg: string) => void = () => {}): Promise<{ role: string; created: boolean; granted: boolean }> {
  assertRuntimeRoleName(role);
  const c = guardClient(new pg.Client({ connectionString }));
  await c.connect();
  try {
    const cur = await c.query<{ rolsuper: boolean; rolbypassrls: boolean }>('SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = $1', [role]);
    let created = false;
    if (!cur.rowCount) {
      try { await ddl(c, 'CREATE ROLE %I NOLOGIN NOSUPERUSER NOBYPASSRLS', role); created = true; }
      catch (e) { if ((e as { code?: string }).code !== '42710' && (e as { code?: string }).code !== '23505') throw e; } // nuot-loi: tiến trình khác vừa tạo — đã có là đủ
    } else {
      const r = cur.rows[0]!;
      const bad = [r.rolsuper && 'superuser', r.rolbypassrls && 'bypassrls'].filter(Boolean);
      if (bad.length) throw new RuntimeRoleError('RUNTIME_ROLE_PRIVILEGED', `role "${role}" is ${bad.join(', ')} — RLS cannot hold it; use a plain role`);
    }
    await ddl(c, 'GRANT %I TO CURRENT_USER', role).catch(() => undefined); // nuot-loi: superuser không cần (và có thể báo vòng thành viên) — SET ROLE vẫn được
    const granted = !(await hasDefaultTableAcl(c, role));
    if (granted) {
      await c.query('BEGIN');
      try {
        for (const g of RUNTIME_ROLE_GRANTS) await ddl(c, g, role);
        for (const g of RUNTIME_ROLE_DEFAULT_GRANTS) await ddl(c, g, role);
        await c.query('COMMIT');
      } catch (e) { await c.query('ROLLBACK').catch(() => undefined); throw e; } // nuot-loi: rollback hỏng thì lỗi gốc vẫn ném
      log(`Vai chạy ${role}: ${created ? 'đã tạo, ' : ''}đã cấp quyền dữ liệu + quyền mặc định (một lần)`);
    } else {
      log(`Vai chạy ${role}: đã có quyền mặc định — không cấp lại (giữ quyền app đã thu)`);
    }
    const bare = await uncoveredTables(c, role);
    if (bare.length) log(`CẢNH BÁO vai chạy ${role} không có quyền nào trên ${bare.length} bảng: ${bare.slice(0, 20).join(', ')}${bare.length > 20 ? ', …' : ''} — migration chạy bằng tài khoản khác, hoặc app cố ý thu hết (ADR-0013 A-D3)`);
    return { role, created, granted };
  } finally { await c.end(); }
}
