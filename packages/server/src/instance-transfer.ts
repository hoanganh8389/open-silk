// @bizcity-layer S server
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-11 11:39 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-10 11:49 PM Johnny Chu - Chu Hoàng Anh] UAR-06a (AT-32) — xuất / khôi phục MỘT app (một CSDL) giữa hai nơi chạy cùng bộ phát hành:
//   self-host ⇄ môi trường thử Open-Setup. Lõi chỉ làm phần di động được và kiểm được; Open-Setup gọi hai thao tác này (runbook docs/uar/AT-32-*).
/**
 * exportInstance  pg_dump -Fc CSDL của app (DATABASE_URL) → `<file>` + `<file>.manifest.json`:
 *                 định dạng · bộ phát hành (digest lock, bản lõi, vân mã lõi) · phiên bản lược đồ · vân lược đồ từng schema · số dòng
 *                 từng bảng · sha256 + kích thước tệp dump.
 * restoreInstance kiểm sha256 → kiểm cùng bộ phát hành (digest lock / bản lõi; khác ⇒ UAR_ARTIFACT_MISMATCH trừ khi cho phép) → CSDL đích
 *                 phải TRỐNG (không ghi đè dữ liệu nào) → pg_restore --no-owner --no-acl (vai / quyền của nơi nhận; vai chạy cấp lại bằng
 *                 `migrate apply` với APP_RUNTIME_ROLE) → đối soát: phiên bản lược đồ, vân lược đồ, số dòng từng bảng phải trùng manifest.
 * Không thao tác nào in chuỗi kết nối (có mật khẩu).
 */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { pgConnArgs, runTool } from '@bizcity/platform/db/pg-tools';
import { UarError } from './errors.js';
import type { AppLock } from './lock.js';

/**
 * Format id written in every instance export manifest (`bizcity-instance-export@1`).
 * @bizcity-role CTR TRS
 */
export const INSTANCE_EXPORT_FORMAT = 'bizcity-instance-export@1';

/**
 * Bộ phát hành của nơi chạy: lấy từ lock của app (bizcity.lock.json) nếu có, không thì chỉ bản lõi.
 * @bizcity-role TRS
 */
export interface InstanceArtifact { lockDigest: string | null; coreVersion: string; coreDigest: string | null; appId: string | null; appVersion: string | null }

/**
 * Manifest written next to an instance dump: release artifact, schema fingerprints, row count per table, and the dump's size and sha256.
 * @bizcity-role TRS CTR
 */
export interface InstanceExportManifest {
  format: typeof INSTANCE_EXPORT_FORMAT;
  createdAt: string;
  artifact: InstanceArtifact;
  schemaVersion: string | null;
  /** schema → vân lược đồ (schemaFingerprint của lõi). Chỉ schema của app (bỏ pg_*, information_schema). */
  schemas: Record<string, string>;
  /** `schema.bảng` → số dòng lúc xuất. */
  rows: Record<string, number>;
  dump: { file: string; bytes: number; sha256: string };
}

/**
 * pg_dump / pg_restore thay được (ca kiểm chạy công cụ trong container của CSDL). Chuỗi kết nối có mật khẩu — không ghi log.
 * @bizcity-role TRS
 */
export interface InstancePgTools {
  dump(connectionString: string, file: string): Promise<void>;
  restore(connectionString: string, file: string): Promise<void>;
}

// [2026-12-11 05:43 PM Johnny Chu - Chu Hoàng Anh] T09-NO — chạy công cụ + tham số kết nối dùng chung với sao lưu site (@bizcity/platform/db/pg-tools), không chép lại
const run = (cmd: string, args: string[], env: NodeJS.ProcessEnv) => runTool(cmd, args, { env });
const conn = pgConnArgs;
const toolFail = (what: string, r: { code: number; err: string }) =>
  new UarError('UAR_STATE', `${what} failed (exit ${r.code})`, [r.err.trim().slice(0, 300)], 'Install the PostgreSQL client tools (same major version as the server) and check DATABASE_URL.');

/**
 * pg_dump / pg_restore trên máy chạy lệnh. Khôi phục bỏ chủ sở hữu và quyền: tên vai khác nhau giữa hai nơi cài.
 * @bizcity-role TRS
 */
export const localInstancePgTools: InstancePgTools = {
  async dump(url, file) {
    const c = conn(url);
    const r = await run('pg_dump', ['--format=custom', `--file=${file}`, ...c.args, c.db], c.env);
    if (r.code !== 0) throw toolFail('pg_dump', r);
  },
  async restore(url, file) {
    const c = conn(url);
    const r = await run('pg_restore', ['--exit-on-error', '--no-owner', '--no-acl', `--dbname=${c.db}`, ...c.args, file], c.env);
    if (r.code !== 0) throw toolFail('pg_restore', r);
  },
};

async function sha256(file: string): Promise<string> {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(file)) h.update(chunk as Buffer);
  return h.digest('hex');
}

async function serverVersion(): Promise<string> {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
  return pkg.version;
}

/**
 * Bộ phát hành của nơi đang chạy lệnh.
 * @bizcity-role TRS
 */
export async function instanceArtifact(lock?: AppLock | null): Promise<InstanceArtifact> {
  if (lock) return { lockDigest: lock.digest, coreVersion: lock.core.version, coreDigest: lock.coreDigest ?? null, appId: lock.app.id, appVersion: lock.app.version };
  return { lockDigest: null, coreVersion: await serverVersion(), coreDigest: null, appId: null, appVersion: null };
}

interface Q { query<R = Record<string, unknown>>(text: string, values?: unknown[]): Promise<{ rows: R[] }> }

/** Trạng thái đối soát được của CSDL: phiên bản lược đồ, vân từng schema của app, số dòng từng bảng. */
async function measure(q: Q): Promise<Pick<InstanceExportManifest, 'schemaVersion' | 'schemas' | 'rows'>> {
  const [{ appliedSchemaVersion }, { schemaSnapshot, schemaFingerprint }] = await Promise.all([
    import('@bizcity/platform/db/migrate'), import('@bizcity/platform/db/schema-snapshot'),
  ]);
  const ns = (await q.query<{ n: string }>(`
    SELECT nspname n FROM pg_namespace
     WHERE nspname NOT IN ('information_schema') AND nspname NOT LIKE 'pg\\_%'
       AND EXISTS (SELECT 1 FROM pg_class c WHERE c.relnamespace = pg_namespace.oid AND c.relkind IN ('r', 'p'))
     ORDER BY 1`)).rows.map((r) => r.n);
  const schemas: Record<string, string> = {};
  for (const n of ns) schemas[n] = schemaFingerprint(await schemaSnapshot(q, { schema: n }));
  const tables = (await q.query<{ s: string; t: string }>(`
    SELECT n.nspname s, c.relname t FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind IN ('r', 'p') AND n.nspname = ANY($1) AND NOT c.relispartition ORDER BY 1, 2`, [ns])).rows;
  const rows: Record<string, number> = {};
  for (const { s, t } of tables) {
    const id = `"${s.replace(/"/g, '""')}"."${t.replace(/"/g, '""')}"`;
    rows[`${s}.${t}`] = Number((await q.query<{ n: string }>(`SELECT count(*)::text n FROM ${id}`)).rows[0]!.n);
  }
  let schemaVersion: string | null = null;
  try { schemaVersion = await appliedSchemaVersion(q as never); } catch { /* nuot-loi: CSDL chưa có sổ migration ⇒ không có phiên bản lược đồ */ }
  return { schemaVersion, schemas, rows };
}

// Pool của lõi (DATABASE_URL, có trình nghe lỗi — L-202): server không khai `pg` riêng. Đọc dưới vai của pool (DB_SET_ROLE nếu có) ⇒ bảng
// bật RLS đếm theo cùng vai ở cả hai đầu; người gọi đóng pool bằng closeDatabase().
async function withClient<T>(fn: (q: Q) => Promise<T>): Promise<T> {
  const { pool } = await import('@bizcity/platform/db/client');
  const c = await pool.connect();
  try { return await fn(c as unknown as Q); } finally { c.release(); }
}

/**
 * Options for `exportInstance`: the dump file path (the manifest is written next to it), the app lock and replaceable pg tools.
 * @bizcity-role TRS
 */
export interface ExportInstanceOptions {
  /** Tệp dump (định dạng custom của pg_dump). Manifest nằm cạnh: `<file>.manifest.json`. */
  file: string;
  lock?: AppLock | null;
  tools?: InstancePgTools;
  now?: () => Date;
}

export async function exportInstanceAt(opts: ExportInstanceOptions): Promise<InstanceExportManifest> {
  const tools = opts.tools ?? localInstancePgTools;
  const before = await withClient(measure);
  await tools.dump(process.env.DATABASE_URL!, opts.file);
  const after = await withClient(measure);
  // Ghi chen giữa lúc xuất ⇒ số dòng đo được không khớp bản dump: báo lỗi thay vì ghi manifest sai (dừng ghi rồi xuất lại).
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    await unlink(opts.file).catch(() => {});
    throw new UarError('UAR_STATE', 'the database changed while it was being exported', [],
      'Stop writes to this app (drain the server), then run the export again.');
  }
  const st = await stat(opts.file);
  const manifest: InstanceExportManifest = {
    format: INSTANCE_EXPORT_FORMAT,
    createdAt: (opts.now ?? (() => new Date()))().toISOString(),
    artifact: await instanceArtifact(opts.lock),
    ...after,
    dump: { file: opts.file.split(/[\\/]/).pop()!, bytes: st.size, sha256: await sha256(opts.file) },
  };
  await writeFile(`${opts.file}.manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

/**
 * Options for `restoreInstance`: the dump file, the app lock, replaceable pg tools, and whether a different release artifact is allowed (upgrade path).
 * @bizcity-role TRS
 */
export interface RestoreInstanceOptions {
  file: string;
  lock?: AppLock | null;
  tools?: InstancePgTools;
  /** Cho phép khôi phục sang bộ phát hành khác (nâng cấp: khôi phục rồi `migrate apply`). Mặc định false. */
  allowOtherArtifact?: boolean;
}

/**
 * Result of `restoreInstance`: the export manifest, how the release artifact differs, and the restored table and row counts.
 * @bizcity-role TRS
 */
export interface RestoreInstanceReport {
  manifest: InstanceExportManifest;
  artifactDiff: string[];
  restoredTables: number;
  restoredRows: number;
}

function artifactDiff(a: InstanceArtifact, b: InstanceArtifact): string[] {
  const out: string[] = [];
  if (a.lockDigest !== b.lockDigest) out.push(`lock digest ${a.lockDigest ?? '(none)'} ≠ ${b.lockDigest ?? '(none)'}`);
  if (a.coreVersion !== b.coreVersion) out.push(`core ${a.coreVersion} ≠ ${b.coreVersion}`);
  if (a.coreDigest && b.coreDigest && a.coreDigest !== b.coreDigest) out.push(`core code ${a.coreDigest.slice(0, 12)} ≠ ${b.coreDigest.slice(0, 12)}`);
  return out;
}

// [2026-12-11 05:43 PM Johnny Chu - Chu Hoàng Anh] T09-NO — restoreInstanceFrom tách bốn bước kiểm (độ phức tạp 18 > 10 ở 0.8.0-beta.19); cùng mã lỗi, cùng câu, cùng thứ tự
export async function readExportManifest(file: string): Promise<InstanceExportManifest> {
  let manifest: InstanceExportManifest;
  try { manifest = JSON.parse(await readFile(`${file}.manifest.json`, 'utf8')) as InstanceExportManifest; } catch {
    throw new UarError('UAR_BACKUP_INVALID', 'the export has no readable manifest', [`${file}.manifest.json`], 'Copy the .manifest.json file that was written next to the dump.');
  }
  if (manifest.format !== INSTANCE_EXPORT_FORMAT) throw new UarError('UAR_BACKUP_INVALID', `unknown export format ${String(manifest.format)}`, [], `Export again with this core (${INSTANCE_EXPORT_FORMAT}).`);
  const st = await stat(file).catch(() => null);
  if (!st || st.size !== manifest.dump.bytes || (await sha256(file)) !== manifest.dump.sha256) {
    throw new UarError('UAR_BACKUP_INVALID', 'the dump does not match its manifest (missing, truncated or modified)', [file], 'Copy the export again from the source; never edit it.');
  }
  return manifest;
}

async function assertEmptyTarget(): Promise<void> {
  const used = await withClient(async (q) => Number((await q.query<{ n: string }>(`
    SELECT count(*)::text n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind IN ('r', 'p') AND n.nspname NOT IN ('information_schema') AND n.nspname NOT LIKE 'pg\\_%'`)).rows[0]!.n));
  if (used > 0) {
    throw new UarError('UAR_RESTORE_TARGET_NOT_EMPTY', `the target database already has ${used} table(s)`, [],
      'Restore into a new, empty database (CREATE DATABASE …), then point DATABASE_URL at it. Restore never overwrites data.');
  }
}

/** Khác nhau giữa hai bảng tên → giá trị (khoá có ở một bên cũng tính). */
function mapDiff<V>(want: Record<string, V>, got: Record<string, V>, line: (k: string) => string): string[] {
  return [...new Set([...Object.keys(want), ...Object.keys(got)])].filter((k) => want[k] !== got[k]).map(line);
}

function restoredMismatch(manifest: InstanceExportManifest, got: { schemaVersion: string | null; schemas: Record<string, string>; rows: Record<string, number> }): string[] {
  return [
    ...(got.schemaVersion !== manifest.schemaVersion ? [`schema version ${got.schemaVersion} ≠ ${manifest.schemaVersion}`] : []),
    ...mapDiff(manifest.schemas, got.schemas, (k) => `schema ${k}: fingerprint differs`),
    ...mapDiff(manifest.rows, got.rows, (k) => `${k}: ${got.rows[k] ?? 'missing'} row(s), export had ${manifest.rows[k] ?? 'none'}`),
  ];
}

export async function restoreInstanceFrom(opts: RestoreInstanceOptions): Promise<RestoreInstanceReport> {
  const tools = opts.tools ?? localInstancePgTools;
  const manifest = await readExportManifest(opts.file);
  const diff = artifactDiff(manifest.artifact, await instanceArtifact(opts.lock));
  if (diff.length && !opts.allowOtherArtifact) {
    throw new UarError('UAR_ARTIFACT_MISMATCH', 'this export was made by a different release artifact', diff,
      'Deploy the same artifact as the source first (AT-32), or restore with --allow-other-artifact and then run migrate apply.');
  }
  await assertEmptyTarget();
  await tools.restore(process.env.DATABASE_URL!, opts.file);
  const got = await withClient(measure);
  const mismatch = restoredMismatch(manifest, got);
  if (mismatch.length) {
    throw new UarError('UAR_BACKUP_INVALID', 'the restored database does not match the export', mismatch.slice(0, 20),
      'Drop the target database, check the PostgreSQL version and extensions, and restore again.');
  }
  return {
    manifest, artifactDiff: diff,
    restoredTables: Object.keys(got.rows).length,
    restoredRows: Object.values(got.rows).reduce((s, n) => s + n, 0),
  };
}
