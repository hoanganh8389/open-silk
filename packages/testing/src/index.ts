// @bizcity-layer T testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:07 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 10:05 PM Johnny Chu - Chu Hoàng Anh] UAR-03 (S005-ML-4, ADR-0012 D1) — @bizcity/testing: bộ thử cho app chạy trên Runner. CHỈ devDependencies, không vào runtime.
//   Rút từ hai bản đang trùng: platform/test/_csdl.mjs (csdlMoi) và open-cake apps/api/test/fresh-db.ts (R-CORE-10 đường A).
//   freshDb: một CSDL sạch mỗi tệp test (xoá nếu còn), migration lõi + app qua migrate() của @bizcity/server, vai app KHÔNG đặc quyền được cấp DML,
//   đặt DATABASE_URL và kiểm lõi CHƯA nạp config trước đó (L-159 TEST-ENV-ORDER: nạp sớm ⇒ truy vấn đi vào CSDL mặc định của lõi).
import { createHash } from 'node:crypto';
import pg from 'pg';
import type { CreateServerOptions, ServerHandle } from '@bizcity/server';

/**
 * Lý do bỏ qua test cần CSDL (không có máy chủ thử), hoặc false. Dùng: `test('…', { skip: testDbSkip() }, …)`.
 * @bizcity-role TST
 */
export const testDbSkip = (source: NodeJS.ProcessEnv = process.env): string | false => (source.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set');

const NAME_RE = /^[a-z][a-z0-9_]{0,40}$/;
const ROLE_RE = /^[a-z_][a-z0-9_]*$/;

/**
 * Tên CSDL thử thật: `<name>_<6 hex>` — hậu tố theo thư mục làm việc (hai worktree / hai lane dùng chung một máy Postgres thử không xoá CSDL của nhau).
 * TEST_DB_SUFFIX ghi đè (rỗng = không hậu tố).
 * @bizcity-role TST
 */
export function testDbName(name: string, cwd = process.cwd(), source: NodeJS.ProcessEnv = process.env): string {
  if (!NAME_RE.test(name)) throw new Error(`testDbName: "${name}" — use lowercase letters, digits and _ (max 41 chars)`);
  const suffix = (source.TEST_DB_SUFFIX ?? createHash('sha256').update(cwd.toLowerCase()).digest('hex').slice(0, 6)).replace(/[^a-z0-9_]/g, '');
  return suffix ? `${name}_${suffix}` : name;
}

// [2026-12-05 11:05 PM Johnny Chu - Chu Hoàng Anh] UAR-03 — SEC-5: tên đối tượng DDL không truyền tham số được ⇒ trích dẫn phía Postgres bằng format(%I) như ddl() của lõi (db/module-db.ts, site-backup.ts)
async function ddl(c: pg.Client, template: string, ...names: string[]): Promise<void> {
  const q = await c.query<{ q: string }>('SELECT format($1, VARIADIC $2::text[]) AS q', [template, names]);
  await c.query(q.rows[0]!.q);
}

async function createDatabase(admin: pg.Client, name: string, tries = 40): Promise<void> {
  for (let n = 0; ; n += 1) {
    try { await ddl(admin, 'CREATE DATABASE %I', name); return; } catch (e) {
      // 55006: template1 đang bị phiên khác dùng (nhiều lane cùng CREATE DATABASE) — thử lại có giãn nhịp
      if ((e as { code?: string }).code !== '55006' || n >= tries - 1) throw e;
      await new Promise((ok) => setTimeout(ok, Math.min(1500, 50 * 2 ** n) * (0.5 + Math.random() / 2)));
    }
  }
}

/**
 * Options for `freshDb`: extra app migration sources and the app role granted DML.
 * @bizcity-role TST CTR
 */
export interface FreshDbOptions {
  /** Nguồn migration của app (ngoài lõi). */
  migrations?: readonly { name: string; dir: string }[];
  /** Vai app (NOLOGIN, không superuser, không BYPASSRLS) được cấp DML; đặt DB_SET_ROLE = vai này. Mặc định `app_test`. */
  appRole?: string;
}
/**
 * A fresh test database returned by `freshDb`: its URL, name, app role and the migrations applied.
 * @bizcity-role TST CTR
 */
export interface FreshDb { url: string; name: string; appRole: string; applied: string[] }

/**
 * Dựng CSDL thử sạch cho MỘT tệp test và trỏ lõi vào đó. Gọi TRƯỚC mọi import lõi / app trong tệp test (lõi đọc DATABASE_URL một lần lúc nạp).
 * Không có TEST_DATABASE_URL ⇒ `undefined` (test tự bỏ qua bằng testDbSkip()).
 * @bizcity-role TST
 */
export async function freshDb(name: string, opts: FreshDbOptions = {}): Promise<FreshDb | undefined> {
  process.env.NODE_ENV ??= 'test';
  process.env.OTEL_SDK_DISABLED ??= 'true';
  const base = process.env.TEST_DATABASE_URL;
  if (!base) return undefined;
  const role = opts.appRole ?? 'app_test';
  if (!ROLE_RE.test(role)) throw new Error(`freshDb: role "${role}" is not a valid role name`);
  const db = testDbName(name);
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  try {
    await ddl(admin, 'DROP DATABASE IF EXISTS %I WITH (FORCE)', db);
    await createDatabase(admin, db);
    // vai là của cả máy chủ: hai tệp tạo cùng lúc ⇒ một bên lỗi trùng (23505 / 42710) — đã có là đủ
    const has = (await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role])).rowCount;
    if (!has) await ddl(admin, 'CREATE ROLE %I NOLOGIN NOSUPERUSER NOBYPASSRLS', role)
      .catch((e: { code?: string }) => { if (e.code !== '23505' && e.code !== '42710') throw e; });
  } finally { await admin.end(); }
  const u = new URL(base); u.pathname = `/${db}`;
  const url = u.toString();
  process.env.DATABASE_URL = url;
  process.env.DB_SET_ROLE = role;

  const { env } = await import('@bizcity/platform/config/env');
  if (env.DATABASE_URL !== url) {
    throw new Error(`freshDb('${name}'): the core configuration was loaded BEFORE the test database was created (env.DATABASE_URL points elsewhere). `
      + 'Queries through `db` would hit that database. Call freshDb(...) before importing the core or your app in this test file.');
  }
  const { migrate } = await import('@bizcity/server');
  const applied = await migrate({ migrations: opts.migrations });
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    await ddl(c, 'GRANT %I TO CURRENT_USER', role).catch(() => {}); // superuser: thừa; chủ bảng thường: cho phép SET ROLE
    for (const t of ['GRANT USAGE ON SCHEMA public TO %I', 'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', 'GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO %I']) await ddl(c, t, role);
  } finally { await c.end(); }
  return { url, name: db, appRole: role, applied };
}

/**
 * Thêm một đơn vị (tenant) bằng kết nối chủ bảng; trả id dạng chuỗi.
 * @bizcity-role TST
 */
export async function addTenant(url: string, code: string, name = code): Promise<string> {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    const r = await c.query('INSERT INTO tenants (id, code, name) VALUES ((SELECT coalesce(max(id), 0) + 1 FROM tenants), $1, $2) RETURNING id', [code, name]);
    return String(r.rows[0].id);
  } finally { await c.end(); }
}

/**
 * createServer hồ sơ dev cho test (inject, không listen). Nhớ `await server.close()` ở after().
 * @bizcity-role TST
 */
export async function testServer(opts: CreateServerOptions = {}): Promise<ServerHandle> {
  const { createServer } = await import('@bizcity/server');
  return createServer({ profile: 'dev', ...opts });
}

// [2026-12-05 11:55 PM Johnny Chu - Chu Hoàng Anh] UAR-03 (Q-UAR-2 chủ duyệt, UAR-AT-15) — hook vòng đời PHẢI chạy lại được: #317 chạy hook TRƯỚC khi ghi sổ, nên tiến trình chết giữa
//   hook xong và ghi sổ ⇒ lần sau hook chạy lại. Hôm nay chưa có máy kiểm "chạy hai lần = một lần"; đây là máy đó.
/**
 * Options for `assertHookIdempotent`: extra tables outside the module schema to watch, and the user the hook runs as.
 * @bizcity-role TST CTR
 */
export interface HookIdempotentOptions {
  /** Bảng ngoài schema mod_<khoá> mà hook có thể ghi (dạng `schema.bảng`, vd `public.t_items`). */
  watch?: readonly string[];
  /** Khoá chủ ở lần gọi hook (mặc định theo module). */
  by?: string;
}
/**
 * Result of `assertHookIdempotent`: whether running `onInstall` twice left the same state, the tables compared and their differences.
 * @bizcity-role TST CTR
 */
export interface HookIdempotentResult { ok: boolean; hook: 'onInstall'; tables: string[]; diff: string[] }

type SnapshotConn = pg.Client;
async function snapshotTables(c: SnapshotConn, tables: readonly string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const t of [...tables].sort()) {
    const [schema, name] = t.split('.');
    if (!schema || !name) throw new Error(`assertHookIdempotent: watch "${t}" must look like schema.table`);
    const q = await c.query<{ q: string }>("SELECT format('SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), ''[]''::jsonb)::text AS s FROM %I.%I t', $1::text, $2::text) AS q", [schema, name]);
    out[t] = (await c.query<{ s: string }>(q.rows[0]!.q)).rows[0]!.s;
  }
  return out;
}

/**
 * Chạy `onInstall` của module HAI LẦN trên CSDL của freshDb và so trạng thái các bảng trước / sau lần hai. Khác ⇒ hook không idempotent ⇒ ném lỗi nêu bảng và dòng lệch.
 * Cần `freshDb` đã gọi (CSDL + DATABASE_URL), và vai kết nối TEST_DATABASE_URL đọc được các bảng (thường là chủ / superuser của máy chủ thử).
 * Module được cài đủ (migration riêng, sổ) bằng installModules lần đầu; lần đầu đã gọi onInstall, lần hai gọi thẳng `lifecycle.onInstall` — đúng trường hợp "chết giữa hook và sổ".
 * @bizcity-role TST
 */
export async function assertHookIdempotent(mod: { manifest: { key: string; version: string }; lifecycle?: { onInstall?: (ctx: never) => unknown }; migrations?: URL | string; requires?: { modules?: Record<string, string> } },
  opts: HookIdempotentOptions = {}): Promise<HookIdempotentResult> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('assertHookIdempotent: call freshDb(...) first (DATABASE_URL is not set)');
  if (!mod.lifecycle?.onInstall) return { ok: true, hook: 'onInstall', tables: [], diff: [] };
  const [{ installModules, hashOfIdentity }, { db }] = await Promise.all([import('@bizcity/platform/core/module-lifecycle'), import('@bizcity/platform/db/client')]);
  const rep = await installModules([mod as never], { by: opts.by ?? 'assertHookIdempotent', hashOf: hashOfIdentity as never, connectionString: url });
  if (rep.errors.length) throw new Error(`assertHookIdempotent: install failed: ${rep.errors.join('; ')}`);
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    const key = mod.manifest.key;
    const schema = 'mod_' + key.replace(/-/g, '_');
    const own = (await c.query<{ t: string }>("SELECT table_schema || '.' || table_name AS t FROM information_schema.tables WHERE table_schema = $1 AND table_type = 'BASE TABLE'", [schema])).rows.map((r) => r.t);
    const tables = [...own, ...(opts.watch ?? [])];
    const before = await snapshotTables(c, tables);
    await (mod.lifecycle.onInstall as (ctx: unknown) => unknown)({ moduleKey: key, db, log: () => {} });
    const after = await snapshotTables(c, tables);
    const diff = tables.filter((t) => before[t] !== after[t]).map((t) => `${t}: ${JSON.parse(before[t]!).length} row(s) before the second onInstall, ${JSON.parse(after[t]!).length} after`);
    if (diff.length) throw new Error(`assertHookIdempotent: onInstall of "${key}" is not idempotent — running it twice changed: ${diff.join('; ')}. Make the hook check before it writes (INSERT … ON CONFLICT DO NOTHING).`);
    return { ok: true, hook: 'onInstall', tables, diff };
  } finally { await c.end(); }
}
