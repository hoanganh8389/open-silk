// @bizcity-layer P data
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-22 12:06 PM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B6a (ADR-0036, D039-13, R-SITE-10): Backup Manager theo site — sao lưu đã kiểm, khôi phục vào database tạm rồi đổi tên
/**
 * BACKUP MANAGER THEO SITE (PHASE-039 B6a; lệnh `bizcity site backup`, `bizcity site restore`).
 *
 *   backupSite(site)    pg_dump -Fc database của site → `<thư mục>/<slug>/<slug>-<giờ UTC>.dump` → tự kiểm (pg_restore --list:
 *                       đọc được, có dữ liệu `ledger_entries`, đếm bảng) → ghi `site_backups`. Hỏng: tệp đổi đuôi `.hong`, ném lỗi.
 *                       `keep`: giữ N bản mới nhất của site, xoá tệp + dòng cũ hơn.
 *   importBackup(site, file) tệp .dump làm ngoài lệnh (vd pg_dump từ cụm PITR tạm) → tự kiểm → ghi  lý do 
 *   restoreSite(site, backupId)
 *                       kiểm lại tệp → database tạm `kt_<slug>_kp_<giờ>` (template0) → pg_restore → đối chiếu số bảng, có sổ cái
 *                       → site `upgrading` (503, việc nền dừng), đợi bộ đệm → ngắt kết nối → đổi tên: database đang chạy thành
 *                       `kt_<slug>_cu_<giờ>` (giữ để lùi), database tạm thành tên của site → trả trạng thái cũ. Site khác không bị chạm.
 *
 * Lược đồ của bản khôi phục cũ hơn ứng dụng → cổng lược đồ chặn (SITE_UPGRADING) tới khi chạy `site migrate` (kết quả báo).
 * Công cụ pg_dump / pg_restore thay được (`setPgToolsForTest`: ca kiểm chạy công cụ trong container của database).
 */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { chmod, mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { pgConnArgs, runTool } from './pg-tools.js';
import { guardClient } from './site.js'; // [2026-12-10 07:37 PM Johnny Chu - Chu Hoàng Anh] L-204
import { appliedSchemaVersion } from './migrate.js';
import { schemaFingerprint, schemaSnapshot } from './schema-snapshot.js';
import { adminUrlFor, newSiteId, provisionerConfig } from './site-provisioner.js';
import { controlPool, ensureControlSchema, invalidateSiteCache } from './site-registry.js';

/**
 * Ba thao tác cần của bộ công cụ PostgreSQL. `connectionString` có mật khẩu — không ghi vào nhật ký.
 * @bizcity-role CTR INT
 */
export interface PgTools {
  available(): Promise<boolean>;
  dump(connectionString: string, file: string): Promise<void>;
  /** UAR-AT-20 — pg_dump đọc đúng ảnh chụp đã xuất (`pg_export_snapshot`, `--snapshot`). Không có ⇒ backupSite không ghi manifest (drillRestore không đối soát được bản đó). */
  dumpAt?(connectionString: string, file: string, snapshot: string): Promise<void>;
  /** Mục lục của bản sao lưu (pg_restore --list). */
  list(file: string): Promise<string>;
  restore(connectionString: string, file: string): Promise<void>;
}

// [2026-12-11 05:43 PM Johnny Chu - Chu Hoàng Anh] T09-NO — runTool / tham số kết nối chuyển sang db/pg-tools (dùng chung với instance-transfer); runTool vẫn xuất ở đây như trước
export { runTool };
const connArgs = pgConnArgs;
const fail = (what: string, r: { code: number; err: string }) => new Error(`${what} lỗi (mã ${r.code}): ${r.err.trim().slice(0, 300)}`);

/**
 * pg_dump / pg_restore trên máy chạy lệnh (ảnh api có bản 16). Mật khẩu qua PGPASSWORD, không nằm trên dòng lệnh.
 * @bizcity-role INT TRS
 */
export const localPgTools: PgTools = {
  async available() { return (await runTool('pg_dump', ['--version'])).code === 0 && (await runTool('pg_restore', ['--version'])).code === 0; },
  async dump(connectionString, file) {
    const c = connArgs(connectionString);
    const r = await runTool('pg_dump', ['--format=custom', `--file=${file}`, ...c.args, c.db], { env: c.env });
    if (r.code !== 0) throw fail('pg_dump', r);
  },
  async dumpAt(connectionString, file, snapshot) {
    const c = connArgs(connectionString);
    const r = await runTool('pg_dump', ['--format=custom', `--file=${file}`, `--snapshot=${snapshot}`, ...c.args, c.db], { env: c.env });
    if (r.code !== 0) throw fail('pg_dump', r);
  },
  async list(file) {
    const r = await runTool('pg_restore', ['--list', file]);
    if (r.code !== 0) throw fail('pg_restore --list', r);
    return r.out;
  },
  async restore(connectionString, file) {
    const c = connArgs(connectionString);
    const r = await runTool('pg_restore', ['--exit-on-error', `--dbname=${c.db}`, ...c.args, file], { env: c.env });
    if (r.code !== 0) throw fail('pg_restore', r);
  },
};

let tools: PgTools = localPgTools;
/**
 * Đổi bộ công cụ (trống = công cụ trên máy). Chỉ cho test.
 * @bizcity-role TST
 */
export function setPgToolsForTest(t: PgTools | undefined): void { tools = t ?? localPgTools; }
/**
 * Resolve true when the active `PgTools` (pg_dump / pg_restore) are available on this machine.
 * @bizcity-role TRS
 */
export const pgToolsAvailable = (): Promise<boolean> => tools.available();

/**
 * Error code of a site backup operation: unknown site, tools unavailable, backup failed, backup not found or restore failed.
 * @bizcity-role CTR TRS
 */
export type SiteBackupCode = 'SITE_UNKNOWN' | 'SITE_BACKUP_UNAVAILABLE' | 'SITE_BACKUP_FAILED' | 'SITE_BACKUP_NOT_FOUND' | 'SITE_RESTORE_FAILED';

/**
 * Error thrown by site backup / restore functions, carrying a `SiteBackupCode`.
 * @bizcity-role TRS
 */
export class SiteBackupError extends Error {
  constructor(readonly code: SiteBackupCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'SiteBackupError';
  }
}

interface SiteRow { id: string; slug: string; status: string; db_name: string; db_app_role: string | null; schema_version: string | null }
/**
 * Recorded site backup: id, site id and slug, file path, size, table count, schema version, reason and creation time.
 * @bizcity-role CTR TRS
 */
export interface BackupRecord { id: string; siteId: string; slug: string; file: string; bytes: number; tables: number; schemaVersion: string | null; reason: string; createdAt: string }

const stampUtc = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace(/\..+$/, '');
const shortError = (err: unknown): string => String((err as Error)?.message ?? err).replace(/postgres(ql)?:\/\/\S+/g, '<kết nối>').slice(0, 500);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Mã site hoặc slug → dòng registry (site chưa xoá, không đang tạo). */
async function findSite(ref: string): Promise<SiteRow> {
  await ensureControlSchema();
  const r = await controlPool().query<SiteRow>(
    `SELECT id, slug, status, db_name, db_app_role, schema_version FROM sites
      WHERE (id = $1 OR slug = $1) AND status NOT IN ('deleted', 'provisioning')`,
    [ref],
  );
  if (!r.rows[0]) throw new SiteBackupError('SITE_UNKNOWN', `Không có site đang chạy: ${ref}`);
  return r.rows[0];
}

// [2026-11-29 01:09 AM Johnny Chu - Chu Hoàng Anh] S004-W2-10 (B-15) — bảng BẮT BUỘC có trong bản sao lưu do app khai (kế toán: ledger_entries — sổ cái); lõi không biết bảng nghiệp vụ.
/**
 * Table an app requires to have data in every backup, with a human label for missing-table reports.
 * @bizcity-role CTR TRS
 */
export interface BackupRequiredTable { table: string; label: string }
const requiredTables: BackupRequiredTable[] = [];
/**
 * Register tables that every backup must contain data for; throws on an invalid table name and ignores duplicates.
 * @bizcity-role TRS RNT
 */
export function registerBackupRequiredTables(list: BackupRequiredTable[]): void {
  for (const t of list) {
    if (!/^[a-z_][a-z0-9_]*$/.test(t.table)) throw new Error(`registerBackupRequiredTables: tên bảng "${t.table}" sai khuôn`);
    if (!requiredTables.some((x) => x.table === t.table)) requiredTables.push(t);
  }
}
const missingText = (missing: string[]) => missing.map((t) => `${requiredTables.find((x) => x.table === t)?.label ?? t} (${t})`).join(', ');

/**
 * Đọc mục lục bản sao lưu: số bảng, bảng bắt buộc thiếu dữ liệu. Không đọc được → ném. `ledger` (cũ) = đủ mọi bảng bắt buộc.
 * @bizcity-role TRS
 */
export async function inspectBackup(file: string): Promise<{ tables: number; ledger: boolean; missing: string[] }> {
  const toc = await tools.list(file);
  const lines = toc.split(/\r?\n/);
  const missing = requiredTables.map((t) => t.table).filter((t) => !lines.some((l) => new RegExp(`^\\d+; \\d+ \\d+ TABLE DATA public ${t} `).test(l)));
  return {
    // mục "TABLE <schema> <tên>" = định nghĩa bảng; "TABLE DATA" / "TABLE ATTACH" là dữ liệu / gắn phân vùng — không đếm
    tables: lines.filter((l) => /^\d+; \d+ \d+ TABLE (?!DATA |ATTACH )\S+ \S+/.test(l)).length,
    ledger: missing.length === 0,
    missing,
  };
}

// [2026-12-07 03:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-20 — VÂN DỮ LIỆU của bản sao lưu: mỗi bảng (số dòng + tổng băm từng dòng, bộ nhớ hằng) + vân lược đồ,
//   đo TRONG CÙNG ảnh chụp với pg_dump (pg_export_snapshot ⇒ pg_dump --snapshot) ⇒ đúng nội dung tệp, kể cả khi site đang ghi. Ghi cạnh tệp: `<tệp>.manifest.json`
//   (kèm sha256 tệp). Diễn tập khôi phục CÁCH LY (drillRestore) đối soát bản khôi phục với vân này.
/**
 * Backup manifest (`bizcity_backup_manifest@1`) written beside a dump: snapshot time, dump SHA-256, schema fingerprint and per-table row count and content hash.
 * @bizcity-role CTR TRS
 */
export interface BackupManifest {
  schema: 'bizcity_backup_manifest@1';
  /** Thời điểm của ảnh chụp (now() của giao dịch xuất ảnh) — mốc RPO. */
  snapshotAt: string;
  dumpSha256: string;
  schemaFingerprint: string;
  /** `<lược đồ>.<bảng>` → số dòng + tổng (numeric, chuỗi) của 60 bit đầu md5 từng dòng — không phụ thuộc thứ tự dòng. */
  tables: Record<string, { rows: number; sum: string }>;
}
/**
 * Return the manifest file path for a dump file (`<file>.manifest.json`).
 * @bizcity-role TRS
 */
export const manifestPath = (file: string): string => `${file}.manifest.json`;

/**
 * Vân dữ liệu của database đang nối (mọi bảng ngoài lược đồ hệ thống) + vân lược đồ. Chạy trong giao dịch của người gọi nếu có.
 * @bizcity-role TRS DAT
 */
export async function fingerprintDatabase(c: pg.Client): Promise<Pick<BackupManifest, 'tables' | 'schemaFingerprint'>> {
  const list = await c.query<{ s: string; t: string }>(
    `SELECT s.nspname AS s, k.relname AS t FROM pg_class k JOIN pg_namespace s ON s.oid = k.relnamespace
      WHERE k.relkind IN ('r', 'p') AND s.nspname NOT IN ('pg_catalog', 'information_schema') AND s.nspname NOT LIKE 'pg\\_toast%' AND s.nspname NOT LIKE 'pg\\_temp%'
      ORDER BY 1, 2`);
  const tables: BackupManifest['tables'] = {};
  for (const { s, t } of list.rows) {
    const q = (await c.query<{ q: string }>(
      `SELECT format('SELECT count(*)::bigint AS n, coalesce(sum((''x'' || substr(md5(x::text), 1, 15))::bit(60)::bigint::numeric), 0)::text AS sum FROM %I.%I x', $1::text, $2::text) AS q`, [s, t])).rows[0]!.q;
    const r = (await c.query<{ n: string; sum: string }>(q)).rows[0]!;
    tables[`${s}.${t}`] = { rows: Number(r.n), sum: r.sum };
  }
  return { tables, schemaFingerprint: schemaFingerprint(await schemaSnapshot(c)) };
}

async function sha256File(file: string): Promise<string> {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(file)) h.update(chunk as Buffer);
  return h.digest('hex');
}

/**
 * So vân của bản khôi phục với manifest; trả danh sách lệch (rỗng = khớp).
 * @bizcity-role TRS
 */
export function compareFingerprints(want: Pick<BackupManifest, 'tables' | 'schemaFingerprint'>, got: Pick<BackupManifest, 'tables' | 'schemaFingerprint'>): string[] {
  const out: string[] = [];
  if (want.schemaFingerprint !== got.schemaFingerprint) out.push(`lược đồ: vân ${got.schemaFingerprint.slice(0, 12)} ≠ bản sao lưu ${want.schemaFingerprint.slice(0, 12)}`);
  for (const [k, w] of Object.entries(want.tables)) {
    const g = got.tables[k];
    if (!g) out.push(`${k}: bảng thiếu sau khôi phục`);
    else if (g.rows !== w.rows) out.push(`${k}: ${g.rows} dòng, bản sao lưu ${w.rows}`);
    else if (g.sum !== w.sum) out.push(`${k}: cùng ${w.rows} dòng nhưng nội dung khác`);
  }
  for (const k of Object.keys(got.tables)) if (!(k in want.tables)) out.push(`${k}: bảng lạ sau khôi phục`);
  return out;
}

/**
 * Options for `backupSite`: root directory, reason (manual / schedule / migrate), how many recent backups to keep and whether to write a data fingerprint manifest.
 * @bizcity-role CTR TRS
 */
export interface BackupSiteOptions {
  /** Thư mục gốc; tệp ở `<dir>/<slug>/`. Trống = backups/sites. */
  dir?: string;
  reason?: 'manual' | 'schedule' | 'migrate';
  /** Giữ N bản mới nhất của site (đếm cả bản vừa tạo); trống = giữ hết. */
  keep?: number;
  /** Đo vân dữ liệu trong cùng ảnh chụp và ghi `<tệp>.manifest.json` (mặc định có — cần cho drillRestore). Tắt khi database quá lớn để quét thêm một lượt. */
  fingerprint?: boolean;
}

/**
 * Sao lưu một site (mã hoặc slug), tự kiểm, ghi `site_backups`.
 * @bizcity-role TRS DAT
 */
export async function backupSite(ref: string, opts: BackupSiteOptions = {}): Promise<BackupRecord & { pruned: string[] }> {
  const site = await findSite(ref);
  if (!(await tools.available())) throw new SiteBackupError('SITE_BACKUP_UNAVAILABLE', 'Không có pg_dump / pg_restore trên máy chạy lệnh (ảnh api có sẵn bản 16)');
  const dir = path.resolve(opts.dir ?? path.join('backups', 'sites'), site.slug);
  // [2026-12-12 03:27 PM Johnny Chu - Chu Hoàng Anh] LCL-ASSET — tệp sao lưu chứa cả CSDL: chỉ tài khoản chạy dịch vụ đọc được. Thư mục MỚI tạo 0700 (thư mục đã có giữ quyền người vận hành đặt); tệp tạo sẵn 0600 trước khi pg_dump ghi ⇒ không có lúc nào đọc được rộng.
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `${site.slug}-${stampUtc()}.dump`);
  await writeFile(file, '', { mode: 0o600 });
  await chmod(file, 0o600); // tên trùng tệp cũ (cùng giây) ⇒ mode của writeFile không áp dụng
  let info: { tables: number; ledger: boolean; missing: string[] };
  let manifest: BackupManifest | null = null;
  // [2026-12-07 03:35 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-20 — giao dịch REPEATABLE READ giữ ảnh chụp mở suốt pg_dump; vân đo trong cùng ảnh ⇒ khớp đúng nội dung tệp
  const snap = opts.fingerprint === false || !tools.dumpAt ? null : guardClient(new pg.Client({ connectionString: adminUrlFor(site.db_name) }));
  try {
    if (snap) {
      await snap.connect();
      await snap.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const x = (await snap.query<{ id: string; at: Date }>('SELECT pg_export_snapshot() AS id, now() AS at')).rows[0]!;
      await tools.dumpAt!(adminUrlFor(site.db_name), file, x.id);
      const fp = await fingerprintDatabase(snap);
      await snap.query('COMMIT');
      manifest = { schema: 'bizcity_backup_manifest@1', snapshotAt: x.at.toISOString(), dumpSha256: await sha256File(file), ...fp };
    } else await tools.dump(adminUrlFor(site.db_name), file);
    await chmod(file, 0o600); // công cụ dump có thể thay tệp bằng tệp mới theo umask
    info = await inspectBackup(file);
    if (info.missing.length) throw new Error(`bản sao lưu thiếu dữ liệu bảng bắt buộc: ${missingText(info.missing)}`);
    if (info.tables === 0) throw new Error('bản sao lưu không có bảng nào');
    if (manifest) await writeFile(manifestPath(file), `${JSON.stringify(manifest, null, 2)}
`, { mode: 0o600 });
  } catch (err) {
    await rename(file, `${file}.hong`).catch(() => undefined);
    throw new SiteBackupError('SITE_BACKUP_FAILED', `Sao lưu ${site.slug} hỏng: ${shortError(err)}`, { cause: err });
  } finally {
    await snap?.end().catch(() => undefined); // nuot-loi: đóng kết nối giữ ảnh chụp; lỗi (nếu có) đã ném ở trên
  }
  const bytes = (await stat(file)).size;
  const id = newSiteId();
  const reason = opts.reason ?? 'manual';
  const ins = await controlPool().query<{ created_at: Date }>(
    `INSERT INTO site_backups (id, site_id, file, bytes, tables, schema_version, reason, verified)
     VALUES ($1, $2, $3, $4, $5, $6, $7, true) RETURNING created_at`,
    [id, site.id, file, bytes, info.tables, site.schema_version, reason],
  );
  // [2026-11-22 03:26 PM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B5c: bản sao lưu mới là một thay đổi của site — phía gọi đồng bộ theo updatedAfter thấy được
  await controlPool().query('UPDATE sites SET updated_at = now() WHERE id = $1', [site.id]);
  const pruned: string[] = [];
  if (opts.keep !== undefined && opts.keep >= 1) {
    const old = await controlPool().query<{ id: string; file: string }>(
      'SELECT id, file FROM site_backups WHERE site_id = $1 ORDER BY created_at DESC, id DESC OFFSET $2',
      [site.id, opts.keep],
    );
    for (const b of old.rows) {
      await unlink(b.file).catch(() => undefined);
      await unlink(manifestPath(b.file)).catch(() => undefined);
      await controlPool().query('DELETE FROM site_backups WHERE id = $1', [b.id]);
      pruned.push(b.file);
    }
  }
  return { id, siteId: site.id, slug: site.slug, file, bytes, tables: info.tables, schemaVersion: site.schema_version, reason, createdAt: ins.rows[0]!.created_at.toISOString(), pruned };
}

// [2026-11-22 12:35 PM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B6a: nhận tệp sao lưu làm ngoài lệnh (sổ tay lấy một site từ PITR)
/**
 * Ghi một tệp .dump có sẵn làm bản sao lưu của site (tự kiểm như backupSite). Tệp giữ nguyên chỗ; lược đồ đọc lúc khôi phục.
 * @bizcity-role TRS DAT
 */
export async function importBackup(ref: string, file: string): Promise<BackupRecord> {
  const site = await findSite(ref);
  if (!(await tools.available())) throw new SiteBackupError('SITE_BACKUP_UNAVAILABLE', 'Không có pg_dump / pg_restore trên máy chạy lệnh');
  const abs = path.resolve(file);
  let info: { tables: number; ledger: boolean; missing: string[] };
  try {
    info = await inspectBackup(abs);
  } catch (err) {
    throw new SiteBackupError('SITE_BACKUP_FAILED', `Không đọc được tệp ${abs}: ${shortError(err)}`, { cause: err });
  }
  if (info.missing.length || info.tables === 0) throw new SiteBackupError('SITE_BACKUP_FAILED', `Tệp ${abs} không phải bản sao lưu đủ của app (${info.tables === 0 ? 'không có bảng' : `thiếu ${missingText(info.missing)}`})`);
  const bytes = (await stat(abs)).size;
  const id = newSiteId();
  const ins = await controlPool().query<{ created_at: Date }>(
    `INSERT INTO site_backups (id, site_id, file, bytes, tables, schema_version, reason, verified)
     VALUES ($1, $2, $3, $4, $5, NULL, 'import', true) RETURNING created_at`,
    [id, site.id, abs, bytes, info.tables],
  );
  await controlPool().query('UPDATE sites SET updated_at = now() WHERE id = $1', [site.id]);
  return { id, siteId: site.id, slug: site.slug, file: abs, bytes, tables: info.tables, schemaVersion: null, reason: 'import', createdAt: ins.rows[0]!.created_at.toISOString() };
}

/**
 * Các bản sao lưu đã ghi (mới trước); `ref` = mã hoặc slug của site, trống = mọi site.
 * @bizcity-role TRS DAT
 */
export async function listBackups(ref?: string): Promise<BackupRecord[]> {
  await ensureControlSchema();
  const r = await controlPool().query<{ id: string; site_id: string; slug: string; file: string; bytes: string; tables: number; schema_version: string | null; reason: string; created_at: Date }>(
    `SELECT b.id, b.site_id, s.slug, b.file, b.bytes, b.tables, b.schema_version, b.reason, b.created_at
       FROM site_backups b JOIN sites s ON s.id = b.site_id
      WHERE $1::text IS NULL OR s.id = $1 OR s.slug = $1
      ORDER BY b.created_at DESC, b.id DESC`,
    [ref ?? null],
  );
  return r.rows.map((b) => ({ id: b.id, siteId: b.site_id, slug: b.slug, file: b.file, bytes: Number(b.bytes), tables: b.tables, schemaVersion: b.schema_version, reason: b.reason, createdAt: b.created_at.toISOString() }));
}

// [2026-12-07 08:10 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-28 — so database đang chạy với manifest của tệp sao lưu (vân dữ liệu + lược đồ, cùng hàm đo của diễn tập). Trả mục lệch; rỗng = không có gì mới.
async function newerThanBackup(dbName: string, file: string): Promise<string[]> {
  let manifest: BackupManifest;
  try { manifest = JSON.parse(await readFile(manifestPath(file), 'utf8')) as BackupManifest; } catch { return ['(không đối chiếu được: thiếu manifest)']; }
  const c = guardClient(new pg.Client({ connectionString: adminUrlFor(dbName) }));
  await c.connect();
  try { return compareFingerprints(manifest, await fingerprintDatabase(c)); } finally { await c.end(); }
}

async function ddl(c: pg.Client, template: string, ...args: string[]): Promise<void> {
  const r = await c.query<{ q: string }>('SELECT format($1, VARIADIC $2::text[]) AS q', [template, args]);
  await c.query(r.rows[0]!.q);
}

/**
 * Options for `restoreSite`: domain-cache drain wait (default 35 s) and `discardNewer` to accept losing data written after the backup.
 * @bizcity-role CTR TRS
 */
export interface RestoreSiteOptions {
  /** Đợi bộ đệm tên miền của ứng dụng hết hạn sau khi chặn site (mặc định 35 giây). */
  drainMs?: number;
  // [2026-12-07 08:10 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-28 — KHÔNG khôi phục đè giao dịch mới: sau khi chặn ghi, đo vân database đang chạy và so với manifest của bản sao lưu.
  //   Lệch (có ghi sau sao lưu) hoặc bản không có manifest ⇒ từ chối (SiteRestoreNewerDataError), site mở lại nguyên trạng — trừ khi người vận hành
  //   xác nhận bỏ phần mới bằng `discardNewer: true` (vd lùi sau một nâng cấp lỗi). Database cũ vẫn giữ ở `previousDb` như trước.
  /** Xác nhận bỏ dữ liệu ghi sau bản sao lưu (bảng lệch nằm ở `discarded` của kết quả). Mặc định false ⇒ lệch thì từ chối. */
  discardNewer?: boolean;
  log?: (m: string) => void;
}

/**
 * Result of `restoreSite`: site and backup ids, previous database kept for rollback, restored schema version, whether it changed and any discarded newer tables.
 * @bizcity-role CTR TRS
 */
export interface RestoreResult {
  siteId: string;
  slug: string;
  backupId: string;
  /** Database trước khi khôi phục, giữ để lùi. */
  previousDb: string;
  schemaVersion: string | null;
  /** Lược đồ của bản khôi phục khác bản ghi trong registry trước đó → chạy `site migrate` nếu ứng dụng mới hơn. */
  schemaChanged: boolean;
  /** UAR-AT-28 — bảng có dữ liệu ghi sau bản sao lưu đã bị bỏ (chỉ khi `discardNewer: true`; rỗng = không mất gì). Bản không manifest ⇒ `['(không đối chiếu được: thiếu manifest)']`. */
  discarded?: string[];
}

/**
 * UAR-AT-28 — khôi phục bị từ chối vì database đang chạy có dữ liệu mới hơn bản sao lưu (hoặc không đối chiếu được). `code` vẫn là SITE_RESTORE_FAILED.
 * @bizcity-role TRS GRD
 */
export class SiteRestoreNewerDataError extends SiteBackupError {
  constructor(readonly newerData: string[], message: string) { super('SITE_RESTORE_FAILED', message); this.name = 'SiteRestoreNewerDataError'; }
}

/**
 * Khôi phục một site từ một bản sao lưu của chính nó (xem đầu tệp). Site khác không bị chạm.
 * @bizcity-role TRS DAT
 */
export async function restoreSite(ref: string, backupId: string, opts: RestoreSiteOptions = {}): Promise<RestoreResult> {
  const log = opts.log ?? (() => {});
  const site = await findSite(ref);
  const ctl = controlPool();
  const b = (await ctl.query<{ id: string; file: string; tables: number; verified: boolean }>(
    'SELECT id, file, tables, verified FROM site_backups WHERE id = $1 AND site_id = $2', [backupId, site.id])).rows[0];
  if (!b || !b.verified) throw new SiteBackupError('SITE_BACKUP_NOT_FOUND', `Site ${site.slug} không có bản sao lưu đã kiểm mã ${backupId}`);
  if (!(await tools.available())) throw new SiteBackupError('SITE_BACKUP_UNAVAILABLE', 'Không có pg_dump / pg_restore trên máy chạy lệnh');
  const info = await inspectBackup(b.file).catch((err: unknown) => {
    throw new SiteBackupError('SITE_BACKUP_NOT_FOUND', `Không đọc được tệp sao lưu ${b.file}: ${shortError(err)}`, { cause: err });
  });
  if (!info.ledger || info.tables !== b.tables) throw new SiteBackupError('SITE_RESTORE_FAILED', `Tệp ${b.file} không khớp bản đã kiểm (bảng ${info.tables}/${b.tables})`);

  const stamp = stampUtc().toLowerCase();
  const tmpDb = `${site.db_name}_kp_${stamp}`;
  const oldDb = `${site.db_name}_cu_${stamp}`;
  const { parentRole } = provisionerConfig();
  const admin = guardClient(new pg.Client({ connectionString: adminUrlFor('postgres') }));
  await admin.connect();
  let blocked = false;
  let swapped = false;
  try {
    // 1. database tạm, quyền CONNECT như database của site
    await ddl(admin, 'CREATE DATABASE %I TEMPLATE template0', tmpDb);
    await ddl(admin, 'REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC', tmpDb);
    await ddl(admin, 'REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM %I', tmpDb, parentRole);
    log(`  ${site.slug}: khôi phục vào ${tmpDb}…`);
    await tools.restore(adminUrlFor(tmpDb), b.file);

    // 2. đối chiếu
    const c = guardClient(new pg.Client({ connectionString: adminUrlFor(tmpDb) }));
    await c.connect();
    let schemaVersion: string | null;
    try {
      const n = Number((await c.query<{ n: string }>(
        `SELECT count(*) AS n FROM pg_class k JOIN pg_namespace s ON s.oid = k.relnamespace
          WHERE k.relkind IN ('r', 'p') AND s.nspname NOT IN ('pg_catalog', 'information_schema') AND s.nspname NOT LIKE 'pg\\_toast%'`)).rows[0]!.n);
      if (n !== b.tables) throw new Error(`số bảng sau khôi phục ${n}, bản sao lưu có ${b.tables}`);
      for (const t of requiredTables) if (!(await c.query('SELECT to_regclass($1) AS t', [`public.${t.table}`])).rows[0]?.t) throw new Error(`thiếu bảng ${t.label} (${t.table})`);
      schemaVersion = await appliedSchemaVersion(c);
    } finally {
      await c.end();
    }

    // 3. chặn site (503 + việc nền dừng), đợi bộ đệm
    await ctl.query(
      `UPDATE sites SET resume_status = CASE WHEN status IN ('active', 'suspended') THEN status ELSE coalesce(resume_status, 'active') END,
                        status = 'upgrading', updated_at = now() WHERE id = $1`, [site.id]);
    blocked = true;
    invalidateSiteCache();
    const drain = opts.drainMs ?? 35_000;
    if (drain > 0) { log(`  ${site.slug}: chặn site, đợi ${Math.round(drain / 1000)} giây…`); await sleep(drain); }

    // 3b. [2026-12-07 08:10 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-28 — ghi đã dừng: database đang chạy còn đúng bằng bản sao lưu không? Lệch = có giao dịch mới ⇒ không đè nếu chưa xác nhận.
    const newer = await newerThanBackup(site.db_name, b.file);
    if (newer.length && !opts.discardNewer) {
      throw new SiteRestoreNewerDataError(newer, `Không khôi phục đè ${site.slug}: database đang chạy khác bản ${b.id} (${newer.slice(0, 5).join('; ')}${newer.length > 5 ? `; … ${newer.length - 5} mục nữa` : ''}) — dữ liệu ghi sau sao lưu sẽ mất. Sao lưu lại rồi khôi phục bản mới, hoặc xác nhận bỏ phần mới bằng discardNewer`);
    }
    if (newer.length) log(`  ${site.slug}: bỏ dữ liệu mới hơn bản sao lưu theo xác nhận (${newer.length} mục) — database cũ giữ ở ${oldDb}`);

    // 4. ngắt kết nối, đổi tên hai database (thử lại khi còn kết nối mới chen vào)
    for (let attempt = 1; ; attempt++) {
      await admin.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()', [site.db_name]);
      try { await ddl(admin, 'ALTER DATABASE %I RENAME TO %I', site.db_name, oldDb); break; } catch (err) {
        if ((err as { code?: string }).code !== '55006' || attempt >= 5) throw err;
        await sleep(200);
      }
    }
    try {
      await ddl(admin, 'ALTER DATABASE %I RENAME TO %I', tmpDb, site.db_name);
    } catch (err) {
      await ddl(admin, 'ALTER DATABASE %I RENAME TO %I', oldDb, site.db_name).catch(() => undefined);
      throw err;
    }
    swapped = true;
    if (site.db_app_role) {
      await ddl(admin, 'GRANT CONNECT ON DATABASE %I TO %I', site.db_name, site.db_app_role);
      await ddl(admin, 'REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM %I', oldDb, site.db_app_role);
    }

    // 5. mở lại site
    await ctl.query(
      `UPDATE sites SET status = coalesce(resume_status, 'active'), resume_status = NULL, schema_version = $2,
                        restored_at = now(), restored_from = $3, previous_db = $4, updated_at = now() WHERE id = $1`,
      [site.id, schemaVersion, b.id, oldDb]);
    invalidateSiteCache();
    log(`  ${site.slug}: xong — database cũ giữ ở ${oldDb}`);
    return { siteId: site.id, slug: site.slug, backupId: b.id, previousDb: oldDb, schemaVersion, schemaChanged: schemaVersion !== site.schema_version, discarded: newer };
  } catch (err) {
    if (!swapped) {
      await ddl(admin, 'DROP DATABASE IF EXISTS %I WITH (FORCE)', tmpDb).catch(() => undefined);
      if (blocked) {
        await ctl.query(`UPDATE sites SET status = coalesce(resume_status, 'active'), resume_status = NULL, updated_at = now() WHERE id = $1`, [site.id]).catch(() => undefined);
        invalidateSiteCache();
      }
    }
    if (err instanceof SiteBackupError) throw err;
    throw new SiteBackupError('SITE_RESTORE_FAILED', `Khôi phục ${site.slug} lỗi, site giữ nguyên database cũ: ${shortError(err)}`, { cause: err });
  } finally {
    await admin.end().catch(() => undefined);
  }
}

// [2026-12-07 03:40 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-20 — DIỄN TẬP KHÔI PHỤC CÁCH LY: khôi phục một bản sao lưu vào database RIÊNG (không ai nối được ngoài quản trị),
//   đối soát với manifest (vân dữ liệu + lược đồ đo trong cùng ảnh chụp với pg_dump), đo RTO (khôi phục + đối soát) và RPO (tuổi ảnh chụp lúc diễn tập), rồi xoá database đó.
//   Site đang chạy KHÔNG bị chạm: không đổi trạng thái, không đổi tên database, không ngắt kết nối. Khác restoreSite (thay database của site).
/**
 * Options for `drillRestore`: backup id to test (default latest verified), whether to keep the isolated database, and a log callback.
 * @bizcity-role CTR TRS
 */
export interface DrillRestoreOptions {
  /** Bản cần diễn tập; trống = bản đã kiểm mới nhất của site. */
  backupId?: string;
  /** Giữ database cách ly sau diễn tập (để xem tay); mặc định xoá. */
  keep?: boolean;
  log?: (m: string) => void;
}
/**
 * Result of an isolated restore drill: ok flag, site and backup ids, isolated database name, snapshot time, measured RPO / RTO, table and row counts and manifest mismatches.
 * @bizcity-role CTR TRS
 */
export interface DrillRestoreResult {
  ok: boolean;
  siteId: string;
  slug: string;
  backupId: string;
  isolatedDb: string;
  kept: boolean;
  snapshotAt: string;
  /** Tuổi của ảnh chụp lúc bắt đầu diễn tập (ms): dữ liệu sẽ mất nếu sự cố xảy ra bây giờ và khôi phục từ bản này. */
  rpoMs: number;
  /** Thời gian khôi phục + đối soát tới khi bản khôi phục được xác nhận (ms). */
  rtoMs: number;
  tables: number;
  rows: number;
  /** Lệch giữa bản khôi phục và manifest (rỗng ⇔ ok). */
  mismatches: string[];
}

/**
 * Diễn tập khôi phục cách ly một bản sao lưu của site (xem chú thích trên). Lỗi hạ tầng ⇒ ném; lệch dữ liệu ⇒ `ok: false` + `mismatches`.
 * @bizcity-role TRS
 */
export async function drillRestore(ref: string, opts: DrillRestoreOptions = {}): Promise<DrillRestoreResult> {
  const log = opts.log ?? (() => {});
  const site = await findSite(ref);
  const ctl = controlPool();
  const b = (await ctl.query<{ id: string; file: string }>(
    `SELECT id, file FROM site_backups WHERE site_id = $1 AND verified AND ($2::text IS NULL OR id = $2) ORDER BY created_at DESC, id DESC LIMIT 1`,
    [site.id, opts.backupId ?? null])).rows[0];
  if (!b) throw new SiteBackupError('SITE_BACKUP_NOT_FOUND', `Site ${site.slug} không có bản sao lưu đã kiểm${opts.backupId ? ` mã ${opts.backupId}` : ''}`);
  if (!(await tools.available())) throw new SiteBackupError('SITE_BACKUP_UNAVAILABLE', 'Không có pg_dump / pg_restore trên máy chạy lệnh');
  let manifest: BackupManifest;
  try { manifest = JSON.parse(await readFile(manifestPath(b.file), 'utf8')) as BackupManifest; } catch (err) {
    throw new SiteBackupError('SITE_BACKUP_NOT_FOUND', `Bản ${b.id} không có manifest (${manifestPath(b.file)}) — sao lưu trước UAR-AT-20 hoặc backupSite({ fingerprint: false }); sao lưu lại để diễn tập được`, { cause: err });
  }
  const startedAt = Date.now();
  const base = { siteId: site.id, slug: site.slug, backupId: b.id, snapshotAt: manifest.snapshotAt, rpoMs: startedAt - Date.parse(manifest.snapshotAt), tables: Object.keys(manifest.tables).length, rows: Object.values(manifest.tables).reduce((s, t) => s + t.rows, 0) };
  const sha = await sha256File(b.file);
  if (sha !== manifest.dumpSha256) return { ...base, ok: false, isolatedDb: '', kept: false, rtoMs: Date.now() - startedAt, mismatches: [`tệp sao lưu đổi sau khi ghi manifest (sha256 ${sha.slice(0, 12)} ≠ ${manifest.dumpSha256.slice(0, 12)})`] };

  const isolatedDb = `${site.db_name}_dt_${stampUtc().toLowerCase()}`;
  const { parentRole } = provisionerConfig();
  const admin = guardClient(new pg.Client({ connectionString: adminUrlFor('postgres') }));
  await admin.connect();
  let kept = false;
  try {
    await ddl(admin, 'CREATE DATABASE %I TEMPLATE template0', isolatedDb);
    // cách ly: chỉ vai quản trị nối được (không PUBLIC, không vai cha của các site, không vai app của site)
    await ddl(admin, 'REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC', isolatedDb);
    await ddl(admin, 'REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM %I', isolatedDb, parentRole);
    log(`  ${site.slug}: diễn tập khôi phục ${b.id} vào ${isolatedDb}…`);
    await tools.restore(adminUrlFor(isolatedDb), b.file);
    const c = guardClient(new pg.Client({ connectionString: adminUrlFor(isolatedDb) }));
    await c.connect();
    let got: Pick<BackupManifest, 'tables' | 'schemaFingerprint'>;
    try { got = await fingerprintDatabase(c); } finally { await c.end(); }
    const mismatches = compareFingerprints(manifest, got);
    const rtoMs = Date.now() - startedAt;
    kept = !!opts.keep;
    log(`  ${site.slug}: ${mismatches.length ? `LỆCH ${mismatches.length}` : 'khớp'} — RTO ${rtoMs} ms, RPO ${base.rpoMs} ms`);
    return { ...base, ok: mismatches.length === 0, isolatedDb, kept, rtoMs, mismatches };
  } catch (err) {
    throw new SiteBackupError('SITE_RESTORE_FAILED', `Diễn tập khôi phục ${site.slug} lỗi (site đang chạy không bị chạm): ${shortError(err)}`, { cause: err });
  } finally {
    if (!kept) await ddl(admin, 'DROP DATABASE IF EXISTS %I WITH (FORCE)', isolatedDb).catch(() => undefined); // nuot-loi: dọn database cách ly; lỗi xoá không che kết quả diễn tập
    await admin.end().catch(() => undefined);
  }
}
