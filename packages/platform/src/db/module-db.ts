// @bizcity-layer P data
// [2026-11-02 04:55 PM Johnny Chu - Chu Hoàng Anh] PHASE-011 — 3.10 (ADR-0011 D4): CSDL theo module — schema mod_<key>, vai trò mod_<key>_owner (chạy migration) / mod_<key>_rw (đọc ghi lúc chạy), trình chạy migration module bằng SET LOCAL ROLE, kiểm RLS sau migration
// [2026-11-22 09:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-038 — B5 (R-LOG-2): chú thích lý do cho chỗ bỏ qua lỗi có chủ ý
/**
 * CSDL THEO MODULE (ADR-0011 D4; PHASES 3.10). Chặn bằng QUYỀN PostgreSQL, không bằng phân tích SQL.
 *
 *   ensureModuleDb()       (vai trò sở hữu, trong giao dịch cài) tạo nếu chưa có:
 *                            mod_<key>_owner  NOLOGIN, sở hữu schema mod_<key>; USAGE bizcity_read; KHÔNG quyền trên bảng public
 *                            mod_<key>_rw     NOLOGIN, USAGE schema mod_<key> + SELECT/INSERT/UPDATE/DELETE bảng của schema
 *                                             (default privileges của owner), SELECT khung nhìn bizcity_read khai trong manifest
 *                            vai ứng dụng (SITE_APP_PARENT_ROLE, DB_SET_ROLE — DX-P1) được SET ROLE sang mod_<key>_rw nhưng KHÔNG thừa hưởng quyền (INHERIT FALSE)
 *   runModuleMigrations()  mỗi tệp một giao dịch: SET LOCAL ROLE mod_<key>_owner + search_path mod_<key> → chạy SQL → về vai trò
 *                          sở hữu → kiểm danh mục (mọi bảng mod_<key> có tenant_id, RLS bật + FORCE, có chính sách) → ghi
 *                          schema_migrations (name `<key>/<tệp>`, module = key). Lỗi / thiếu RLS → ROLLBACK cả tệp.
 *   moduleRoles()          tên schema / vai trò; runtime dùng ở ctx.data.module (core/actions.ts).
 *
 * Module đi kèm (phân hệ trong apps/api/src/phan-he) chưa có schema riêng — dùng bảng public qua migration Core, có waiver
 * STD-MOD-2 (A-17); module local (modules/<key>, PR-5) dùng đường này.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { guardClient } from './site.js'; // [2026-12-10 07:37 PM Johnny Chu - Chu Hoàng Anh] L-204
import { env } from '../config/env.js';
import { sql } from 'kysely';
import type { Db } from './client.js';
import { Errors } from '../core/errors.js';

const KEY_RE = /^[a-z][a-z0-9-]{1,31}$/;

// [2026-11-02 10:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W4 (G3/G6): chạy fn bằng vai trò mod_<key>_rw trong giao dịch đang mở — dùng chung cho action (ctx.data.module), subscriber, hook
/** Chạy `fn` bằng vai trò mod_<key>_rw (bảng của module + khung nhìn đọc khai trong manifest), xong trả vai trò cũ. Chưa cài CSDL module → NOT_READY. */
export async function asModuleRole<T>(trx: Db, key: string, fn: (tx: Db) => Promise<T>): Promise<T> {
  const { rw } = moduleRoles(key);
  const has = await sql<{ ok: boolean }>`SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ${rw}) AS ok`.execute(trx);
  if (!has.rows[0]?.ok) throw Errors.notReady(`Module ${key} chưa có CSDL riêng (vai trò ${rw}): chạy "module migrate" khi cài module`);
  const prev = (await sql<{ u: string }>`SELECT current_user AS u`.execute(trx)).rows[0]!.u;
  await sql`SET LOCAL ROLE ${sql.id(rw)}`.execute(trx);
  try {
    return await fn(trx);
  } finally {
    // nuot-loi: trả vai trò trong finally — giao dịch đã hỏng thì SET LOCAL cũng hỏng, lỗi gốc vẫn được ném
    await sql`SET LOCAL ROLE ${sql.id(prev)}`.execute(trx).catch(() => {});
  }
}

export function moduleRoles(key: string): { schema: string; owner: string; rw: string } {
  if (!KEY_RE.test(key)) throw new Error(`Khoá module "${key}" sai khuôn`);
  const k = key.replace(/-/g, '_');
  return { schema: `mod_${k}`, owner: `mod_${k}_owner`, rw: `mod_${k}_rw` };
}

type Q = Pick<pg.ClientBase, 'query'>;

/**
 * DDL với tên vai trò / schema / khung nhìn (không truyền được bằng tham số): mẫu là HẰNG SỐ trong mã, tên đi qua
 * format('%I' / '%L') của PostgreSQL — máy chủ tự trích dẫn (như db/setup.ts), không ghép chuỗi ở Node (R-SEC-3).
 */
async function ddl(c: Q, template: string, ...names: string[]): Promise<void> {
  const q = await c.query<{ q: string }>('SELECT format($1, VARIADIC $2::text[]) AS q', [template, names]);
  await c.query(q.rows[0]!.q);
}

/** Tạo vai trò + schema + quyền cho module (idempotent). Chạy bằng vai trò sở hữu (cần CREATEROLE). */
export async function ensureModuleDb(c: Q, key: string, reads: string[] = []): Promise<void> {
  const r = moduleRoles(key);
  for (const role of [r.owner, r.rw]) {
    // [2026-11-30 08:05 PM Johnny Chu - Chu Hoàng Anh] PHASE-039 — vai mod_<khoá>_* là của cả MÁY CHỦ, còn khoá advisory 727002 chỉ trong MỘT CSDL ⇒ nhiều site (nhiều CSDL)
    //   cùng máy chủ cài cùng module một lúc thì đua: cùng qua IF NOT EXISTS, một bên lỗi trùng vai (đo: 3 CSDL × 10 lượt ⇒ 20 / 30 lỗi 23505). Bắt trong khối PL/pgSQL
    //   (không làm hỏng giao dịch của người gọi): vai đã có = đúng ý.
    await ddl(c, 'DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = %L) THEN BEGIN CREATE ROLE %I NOLOGIN; EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL; END; END IF; END $$', role, role);
  }
  // Vai trò đang chạy trình cài được SET ROLE sang owner (siêu người dùng thì vốn được).
  await ddl(c, 'GRANT %I TO CURRENT_USER WITH INHERIT FALSE, SET TRUE', r.owner);
  await ddl(c, 'CREATE SCHEMA IF NOT EXISTS %I AUTHORIZATION %I', r.schema, r.owner);
  await ddl(c, 'REVOKE ALL ON SCHEMA %I FROM PUBLIC', r.schema);
  await ddl(c, 'GRANT USAGE ON SCHEMA %I TO %I', r.schema, r.rw);
  await ddl(c, 'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA %I GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', r.owner, r.schema, r.rw);
  await ddl(c, 'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA %I GRANT USAGE, SELECT ON SEQUENCES TO %I', r.owner, r.schema, r.rw);
  const hasRead = (await c.query(`SELECT 1 FROM pg_namespace WHERE nspname = 'bizcity_read'`)).rowCount;
  if (hasRead) {
    await ddl(c, 'GRANT USAGE ON SCHEMA bizcity_read TO %I, %I', r.owner, r.rw);
    for (const v of reads) {
      const [, name] = /^bizcity_read\.([a-z_]+)$/.exec(v) ?? [];
      if (!name) continue;
      await ddl(c, 'GRANT SELECT ON bizcity_read.%I TO %I', name, r.rw);
      // [2026-11-02 10:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W4 (G7): khung nhìn security_invoker chạy bằng quyền người gọi →
      // cấp SELECT đúng các cột khung nhìn dùng trên bảng gốc (không thêm cột nào); RLS của bảng gốc vẫn lọc theo đơn vị.
      // Trước đây chỉ cấp trên khung nhìn: đọc báo "permission denied for table …" — data.reads không dùng được.
      const used = await c.query<{ s: string; t: string; cols: string[] }>(
        `SELECT table_schema AS s, table_name AS t, array_agg(DISTINCT column_name::text) AS cols FROM information_schema.view_column_usage
          WHERE view_schema = 'bizcity_read' AND view_name = $1 AND table_schema <> 'bizcity_read' GROUP BY 1, 2`, [name]);
      for (const u of used.rows) {
        const q = await c.query<{ q: string }>(`SELECT format('GRANT SELECT (%s) ON %I.%I TO %I', (SELECT string_agg(quote_ident(x), ', ') FROM unnest($1::text[]) x), $2::text, $3::text, $4::text) AS q`, [u.cols, u.s, u.t, r.rw]);
        await c.query(q.rows[0]!.q);
      }
    }
  }
  // [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — vai ứng dụng lấy từ cấu hình, không viết cứng 'ketoan_app' (R-PLAT-1): SITE_APP_PARENT_ROLE (mặc định ketoan_app ⇒ open-ketoan
  //   như cũ) + DB_SET_ROLE khi app chạy dưới vai đó. Vai chưa có trên máy chủ ⇒ bỏ qua như trước.
  for (const appRole of new Set([env.SITE_APP_PARENT_ROLE, env.DB_SET_ROLE].filter((x): x is string => !!x))) {
    const has = (await c.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [appRole])).rowCount;
    if (has) await ddl(c, 'GRANT %I TO %I WITH INHERIT FALSE, SET TRUE', r.rw, appRole);
  }
}

export interface TableProblem { table: string; problem: string }

/** Bảng trong mod_<key> thiếu tenant_id / RLS / FORCE / chính sách (D4: thiếu → không cho bật). */
export async function moduleTableProblems(c: Q, key: string): Promise<TableProblem[]> {
  const { schema } = moduleRoles(key);
  const rows = (await c.query<{ table: string; tenant: boolean; rls: boolean; force: boolean; policies: number }>(`
    SELECT c.relname AS "table",
           EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped) AS tenant,
           c.relrowsecurity AS rls, c.relforcerowsecurity AS force,
           (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS policies
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = $1 AND c.relkind IN ('r', 'p')`, [schema])).rows;
  const out: TableProblem[] = [];
  for (const t of rows) {
    if (!t.tenant) out.push({ table: t.table, problem: 'thiếu cột tenant_id' });
    if (!t.rls) out.push({ table: t.table, problem: 'chưa ENABLE ROW LEVEL SECURITY' });
    if (!t.force) out.push({ table: t.table, problem: 'chưa FORCE ROW LEVEL SECURITY' });
    if (!t.policies) out.push({ table: t.table, problem: 'chưa có chính sách (CREATE POLICY … bizcity_tenant_visible(tenant_id))' });
  }
  return out;
}

/**
 * Chạy migration chưa áp của một module (thư mục `dir`, tệp NNNN_*.sql). Kết nối RIÊNG bằng DATABASE_URL (vai trò sở hữu),
 * như runMigrations của Core. Trả tên tệp đã áp.
 */
// [2026-11-22 11:16 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B3: nhận chuỗi kết nối (migration module trên database site); trống = DATABASE_URL
export async function runModuleMigrations(key: string, dir: string, opts: { reads?: string[]; log?: (m: string) => void; connectionString?: string } = {}): Promise<string[]> {
  const r = moduleRoles(key);
  const log = opts.log ?? (() => {});
  const client = guardClient(new pg.Client({ connectionString: opts.connectionString ?? env.DATABASE_URL }));
  await client.connect();
  const applied: string[] = [];
  try {
    await client.query('SELECT pg_advisory_lock(727002)');
    await client.query('BEGIN');
    await ensureModuleDb(client, key, opts.reads);
    await client.query('COMMIT');
    // [2026-11-28 05:15 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 S001-4 — app nào cũng có bảng / cột theo dõi (không chỉ open-ketoan 0053); nguồn = mod_<key>
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    await client.query('ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS module text');
    await client.query("ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'app'");
    const done = new Set((await client.query<{ name: string }>('SELECT name FROM schema_migrations WHERE module = $1', [key])).rows.map((x) => x.name));
    const files = (await readdir(dir)).filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f)).sort();
    for (const file of files) {
      const name = `${key}/${file}`;
      if (done.has(name)) continue;
      const sql = await readFile(path.join(dir, file), 'utf8');
      log(`→ Module ${key}: áp ${file} bằng vai trò ${r.owner}`);
      await client.query('BEGIN');
      try {
        await ddl(client, 'SET LOCAL ROLE %I', r.owner);
        await ddl(client, 'SET LOCAL search_path TO %I, public', r.schema);
        await client.query(sql);
        await client.query('SET LOCAL ROLE NONE');
        const problems = await moduleTableProblems(client, key);
        if (problems.length) throw new Error(`bảng của module chưa đủ cô lập đơn vị: ${problems.map((p) => `${p.table} ${p.problem}`).join('; ')}`);
        await client.query('INSERT INTO schema_migrations (name, module, source) VALUES ($1, $2, $3)', [name, key, `mod_${key}`]);
        await client.query('COMMIT');
        applied.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration module ${key}/${file} lỗi: ${(err as Error).message}`);
      }
    }
    return applied;
  } finally {
    // nuot-loi: nhả khoá trong finally — kết nối đóng ngay sau cũng nhả khoá; lỗi gốc vẫn được ném
    await client.query('SELECT pg_advisory_unlock(727002)').catch(() => {});
    await client.end();
  }
}
