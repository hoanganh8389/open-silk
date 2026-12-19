// @bizcity-layer S server
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:07 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — thêm nhãn lớp @bizcity-layer còn thiếu; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-11 11:39 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-11 10:38 PM Johnny Chu - Chu Hoàng Anh] S046-8 lát 3c-1 (open-ketoan PHASE-046 DOT-3C, Q046-21…24) — sao lưu dùng chung trên instance export / restore
// [2026-12-19 06:04 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — thư mục tệp này quét (cho bộ phân tích ảnh hưởng test, không đổi hành vi): @bizcity-impact scans runtime
/**
 * Sao lưu định kỳ của một app trên lõi — thay `sao-luu.sh` / `khoi-phuc-thu.sh` / `kiem-khoi-phuc.sh` riêng của từng app:
 *  - `createBackupAt`  xuất (instance export: dump + manifest) vào thư mục, tên theo giờ UTC, giữ `keep` bản mới nhất;
 *  - `checkBackupFile` kiểm một bản KHÔNG cần CSDL (manifest đọc được, đúng định dạng, dump đủ byte + đúng sha256);
 *  - `verifyBackupAt`  khôi phục vào một CSDL TẠM (tạo bằng `adminUrl`), chạy móc `verify` của app trên đó (vd. open-ketoan:
 *                      Nợ = Có, số dư ngày, chuỗi bằng chứng), rồi XOÁ CSDL tạm — bản sao lưu chỉ có giá trị khi khôi phục được.
 * Không bao giờ ghi vào CSDL đang chạy.
 */
import { spawn } from 'node:child_process';
import { mkdir, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UarError } from './errors.js';
import { exportInstanceAt, readExportManifest, type InstanceExportManifest, type InstancePgTools } from './instance-transfer.js';
import type { AppLock } from './lock.js';

const STAMP = /^\d{8}-\d{6}$/;

/**
 * Tiền tố tên tệp: chữ thường, số, `-` `_` (tên app).
 * @bizcity-role TRS
 */
export function backupPrefixOf(name: string | undefined): string {
  const p = String(name ?? 'instance').toLowerCase().replace(/^@[^/]+\//, '').replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return p || 'instance';
}

const stampOf = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

/**
 * Các bản sao lưu của tiền tố trong thư mục, cũ → mới.
 * @bizcity-role TRS
 */
export async function listInstanceBackups(dir: string, prefix: string): Promise<string[]> {
  const names = await readdir(dir).catch(() => [] as string[]);
  const re = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d{8}-\\d{6})\\.dump$`);
  return names.filter((n) => re.test(n) && STAMP.test(re.exec(n)![1]!)).sort().map((n) => path.join(dir, n));
}

/**
 * Bản mới nhất, hoặc lỗi rõ khi thư mục chưa có bản nào.
 * @bizcity-role TRS
 */
export async function latestInstanceBackup(dir: string, prefix: string): Promise<string> {
  const all = await listInstanceBackups(dir, prefix);
  if (!all.length) throw new UarError('UAR_STATE', `no backup ${prefix}-*.dump in ${dir}`, [], 'Run bizcity backup create first, or pass the file.');
  return all[all.length - 1]!;
}

/**
 * Options for `createBackup`: target folder, file name prefix, how many backups to keep, the app lock and replaceable pg tools.
 * @bizcity-role TRS
 */
export interface CreateBackupOptions {
  dir: string;
  prefix?: string;
  /** Giữ bao nhiêu bản mới nhất (mặc định 14); bản cũ hơn bị xoá cùng manifest. */
  keep?: number;
  lock?: AppLock | null;
  tools?: InstancePgTools;
  now?: () => Date;
}
/**
 * Result of `createBackup`: the new dump file, its manifest and the older backups that were removed.
 * @bizcity-role TRS
 */
export interface CreateBackupReport { file: string; manifest: InstanceExportManifest; removed: string[] }

export async function createBackupAt(o: CreateBackupOptions): Promise<CreateBackupReport> {
  const keep = o.keep ?? 14;
  if (!Number.isInteger(keep) || keep < 1) throw new UarError('UAR_STATE', `keep must be a whole number ≥ 1 (got ${String(o.keep)})`, [], 'Pass --keep 14 or set bizcity.backup.keep.');
  const prefix = backupPrefixOf(o.prefix);
  await mkdir(o.dir, { recursive: true });
  const now = o.now ?? (() => new Date());
  const file = path.join(o.dir, `${prefix}-${stampOf(now())}.dump`);
  const manifest = await exportInstanceAt({ file, ...(o.lock !== undefined ? { lock: o.lock } : {}), ...(o.tools ? { tools: o.tools } : {}), now });
  const all = await listInstanceBackups(o.dir, prefix);
  const removed = all.slice(0, Math.max(0, all.length - keep));
  for (const f of removed) { await unlink(f).catch(() => {}); await unlink(`${f}.manifest.json`).catch(() => {}); }
  return { file, manifest, removed };
}

/**
 * What `checkBackup` found in a backup: creation time, table and row counts, size and schema version.
 * @bizcity-role TRS
 */
export interface CheckBackupReport { file: string; createdAt: string; tables: number; rows: number; bytes: number; schemaVersion: string | null }

/** Kiểm một bản sao lưu không cần CSDL: manifest + kích thước + sha256 (lỗi: UAR_BACKUP_INVALID). */
export async function checkBackupFile(file: string): Promise<CheckBackupReport> {
  const m = await readExportManifest(file);
  return {
    file, createdAt: m.createdAt, tables: Object.keys(m.rows).length, rows: Object.values(m.rows).reduce((a, n) => a + n, 0),
    bytes: m.dump.bytes, schemaVersion: m.schemaVersion ?? null,
  };
}

/**
 * The app's own verify command, run through the shell against the scratch database (`DATABASE_URL` points to it); exit code 0 means it passed.
 * @bizcity-role TRS
 */
export interface VerifyHook {
  /** Lệnh chạy qua shell trên CSDL tạm (DATABASE_URL trỏ vào nó); mã thoát 0 = đạt. */
  command: string;
  cwd?: string;
}
/**
 * Options for `verifyBackup`: the backup file, an admin connection that can create the scratch database, the app's verify hook, and whether to keep the scratch database.
 * @bizcity-role TRS
 */
export interface VerifyBackupOptions {
  file: string;
  /** Kết nối có quyền CREATE DATABASE (thường là vai quản trị) — chỉ dùng để tạo / xoá CSDL tạm. */
  adminUrl: string;
  verify?: VerifyHook | null;
  lock?: AppLock | null;
  allowOtherArtifact?: boolean;
  /** Mô-đun xuất `default` là InstancePgTools (test / máy không cài công cụ PostgreSQL). */
  toolsModule?: string;
  /** Giữ CSDL tạm để soi (mặc định xoá). */
  keepDatabase?: boolean;
}
/**
 * Result of `verifyBackup`: the scratch database used, and what was restored and checked.
 * @bizcity-role TRS
 */
export interface VerifyBackupReport {
  file: string;
  database: string;
  restoredTables: number;
  restoredRows: number;
  artifactDiff: string[];
  verify: { ran: boolean; exitCode: number | null; tail: string[] };
  dropped: boolean;
}

const CHILD = fileURLToPath(new URL('./backup-restore-child.js', import.meta.url));

// [2026-12-11 10:38 PM Johnny Chu - Chu Hoàng Anh] S046-8 lát 3c-1 / T09 — một hàm chạy tiến trình (gộp stdout + stderr) cho cả node con và lệnh shell của app
function runProc(cmd: string, args: string[], opts: { env: NodeJS.ProcessEnv; cwd?: string; shell?: boolean }): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { ...opts, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const take = (b: Buffer) => { out += b; };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('close', (code) => resolve({ code: code ?? 1, out }));
  });
}
const runNode = (args: string[], env: NodeJS.ProcessEnv) => runProc(process.execPath, args, { env });
const runShell = (command: string, cwd: string | undefined, env: NodeJS.ProcessEnv) => runProc(command, [], { env, shell: true, ...(cwd ? { cwd } : {}) });

const tailOf = (s: string, n = 20) => s.split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean).slice(-n);

/** Chạy khôi phục ở tiến trình con (lõi đọc DATABASE_URL lúc nạp ⇒ một tiến trình cho một CSDL). */
async function restoreInChild(o: VerifyBackupOptions, tempUrl: string): Promise<{ restoredTables: number; restoredRows: number; artifactDiff: string[] }> {
  const arg = JSON.stringify({ file: o.file, lock: o.lock ?? null, allowOtherArtifact: !!o.allowOtherArtifact, toolsModule: o.toolsModule ?? null });
  // vai chạy app không dùng ở đây: khôi phục bằng vai của adminUrl vào CSDL tạm (DB_SET_ROLE của app có thể không có quyền trên đó)
  const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: tempUrl };
  delete env.DB_SET_ROLE;
  return childResult(await runNode([CHILD, arg], env));
}

type ChildLine = { ok: boolean; data?: { restoredTables: number; restoredRows: number; artifactDiff: string[] }; error?: { code: string; message: string; details?: string[]; remedy?: string } };
/** Dòng JSON cuối của tiến trình con ⇒ kết quả, hoặc lỗi UAR đúng mã con báo. */
function childResult(r: { out: string }): NonNullable<ChildLine['data']> {
  const line = r.out.split(/\r?\n/).reverse().find((l) => l.startsWith('{"ok"'));
  if (!line) throw new UarError('UAR_STATE', 'restore of the backup did not report a result', tailOf(r.out, 10), 'Run bizcity instance restore on an empty database to see the error.');
  const res = JSON.parse(line) as ChildLine;
  if (res.ok) return res.data!;
  const e = res.error ?? { code: 'UAR_STATE', message: 'restore failed' };
  throw new UarError(e.code as never, e.message, e.details ?? [], e.remedy ?? '');
}

export async function verifyBackupAt(o: VerifyBackupOptions): Promise<VerifyBackupReport> {
  await readExportManifest(o.file); // hỏng thì dừng trước khi tạo gì
  // [2026-12-12 12:31 AM Johnny Chu - Chu Hoàng Anh] S046-8 lát 3c-1 sửa — nạp LƯỜI: scratch-db kéo cấu hình lõi (config/env chụp process.env lúc import);
  //   import tĩnh làm @bizcity/server đọc DATABASE_URL trước khi app / test kịp đặt (server.test hỏng: 'cấu hình lõi đã nạp TRƯỚC khi dựng CSDL thử')
  const { createScratchDatabase } = await import('@bizcity/platform/db/scratch-db');
  const scratch = await createScratchDatabase(o.adminUrl);
  let report: Omit<VerifyBackupReport, 'dropped'>;
  try {
    const restored = await restoreInChild(o, scratch.url);
    const v = o.verify?.command ? await runShell(o.verify.command, o.verify.cwd, { ...process.env, DATABASE_URL: scratch.url }) : null;
    report = { file: o.file, database: scratch.name, ...restored, verify: v ? { ran: true, exitCode: v.code, tail: tailOf(v.out) } : { ran: false, exitCode: null, tail: [] } };
  } catch (e) {
    if (!o.keepDatabase) await scratch.drop();
    throw e;
  }
  const dropped = o.keepDatabase ? false : await scratch.drop();
  return { ...report, dropped };
}
