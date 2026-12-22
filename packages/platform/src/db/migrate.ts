// @bizcity-layer P+A data
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-08 11:33 AM Johnny Chu - Chu Hoàng Anh] PHASE-029 — sửa trùng số migration 0080 (W2a và gói K3 cùng merge): RENAMED thêm 0081_nguoi_tao_su_viec_bat_buoc, 0082_khoa_ky_o_csdl (R-DB-3)
// [2026-10-29 10:24 PM Johnny Chu - Chu Hoàng Anh] INIT — khởi tạo Bizcity Core Framework: sổ cái chỉ thêm, cửa nạp sự việc, CANON, hợp đồng, bộ kiểm chuẩn.
// [2026-10-30 12:37 AM Johnny Chu - Chu Hoàng Anh] PHASE-001 — migration đúng chuẩn, vai trò CSDL thường cho API, bộ test xanh.
// [2026-10-30 09:58 AM Johnny Chu - Chu Hoàng Anh] PHASE-002 — nhãn lớp @bizcity-layer, đồ thị phụ thuộc mốc, bản nháp API module-sdk.
// [2026-10-30 09:23 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 — cô lập đơn vị bằng RLS.
// [2026-11-01 04:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-010 — dời từ apps/api/src/db/migrate.ts sang packages/platform (@bizcity/platform, D010-7 chặng 2); import tương đối viết lại theo chỗ mới
// [2026-11-22 11:16 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B3 (D039-11/12, R-SITE-9): chuỗi kết nối + thư mục theo tham số; phiên bản lược đồ = tên migration cuối.
// [2026-11-24 06:03 PM Johnny Chu - Chu Hoàng Anh] P2b-1 — trình chạy CHUNG mọi app: nhiều nguồn (sources: nền 00xx + app 01xx…, trùng tên ⇒ dừng, D-PLAT-5);
//   phần riêng của open-ketoan (gộp file gốc, đổi tên, xuất nhật ký cũ) ra cổng `hooks` (R-PLAT-2) — xem migrate-ketoan-legacy.ts.
// [2026-12-06 03:26 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 — 0.8.0-beta.6: migrate-ketoan-legacy.ts đã rời lõi — open-ketoan giữ ketoanLegacyHooks ở @ketoan/legacy (packages/ketoan-legacy/src/migrate-hooks.ts) và gắn qua registerMigrationDefaults({ hooks }).
// [2026-12-19 06:04 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — thư mục tệp này quét (cho bộ phân tích ảnh hưởng test, không đổi hành vi): @bizcity-impact scans sql caller
/**
 * Chạy migration: áp lần lượt các file NNNN_ten.sql chưa chạy, gộp từ một hoặc nhiều thư mục nguồn, theo thứ tự tên.
 *
 * - Mỗi file chạy trong một giao dịch; lỗi thì dừng, không ghi nhận.
 * - Đã chạy thì ghi vào bảng schema_migrations (tên tệp), lần sau bỏ qua.
 * - Hai nguồn có cùng tên tệp ⇒ dừng trước khi chạm DB (mỗi app một dải số).
 * - Không sửa file đã chạy ở môi trường thật; muốn đổi thì thêm file mới.
 * - [2026-12-03 09:05 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine, TE-AT-23) — mỗi tệp đã áp có DẤU VÂN (sha256, bỏ khác biệt CRLF/LF):
 *   tệp đã áp bị sửa ⇒ dừng TRƯỚC khi áp bất cứ gì (MIGRATION_CHECKSUM_MISMATCH), nêu tên tệp. Dòng cũ chưa có dấu vân ⇒ ghi lần đầu, không chặn.
 *   Lối ra duy nhất: app khai hook `acceptChecksumChange` trả lý do (có review trong mã) — không có cờ bỏ qua.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { guardClient } from './site.js'; // [2026-12-10 07:37 PM Johnny Chu - Chu Hoàng Anh] L-204
import { env } from '../config/env.js';
import { MIGRATIONS_DIR } from './paths.js';

const FILE_RE = /^\d{4}_.+\.sql$/;

/**
 * Một thư mục migration có tên (vd `platform`, `cake`).
 * @bizcity-role CTR DAT
 */
export interface MigrationSource { name: string; dir: string }

/**
 * Phần client tối thiểu trình chạy cần — hook nhận cùng kiểu.
 * @bizcity-role CTR DAT
 */
export interface MigrationClient { query<R extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values?: unknown[]): Promise<pg.QueryResult<R>> }

/**
 * Cổng cho phần riêng của từng app (R-PLAT-2). Mặc định không có gì.
 * @bizcity-role CTR DAT RNT
 */
export interface MigrationHooks {
  /** Trước khi áp: ghi nhận file đã có bằng đường khác (gộp gốc, đổi tên…), thêm vào `done`. */
  beforeApply?(c: MigrationClient, done: Set<string>, log: (m: string) => void): Promise<void>;
  /** Sau khi áp xong (vẫn giữ khoá). */
  afterApply?(c: MigrationClient, log: (m: string) => void): Promise<void>;
  /** Cho pendingMigrations: file này coi như đã áp dù chưa có trong schema_migrations. */
  isApplied?(file: string, done: Set<string>): boolean;
  // [2026-11-28 05:08 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 S001-3 — app có sẵn nội dung của một migration nguồn khác (vd migration LÕI đã nằm trong dãy của app: open-ketoan 0183 ≡ lõi 0003).
  /** Trả lý do (chuỗi) ⇒ ghi nhận file là đã áp, KHÔNG chạy SQL; null / undefined ⇒ chạy như thường. Gọi cho mọi file chưa có trong schema_migrations. */
  coveredBy?(file: string, source: string): string | null | undefined;
  // [2026-11-29 03:58 PM Johnny Chu - Chu Hoàng Anh] S004-W1-8 (G-1) — "chờ" khác "đã có": coveredBy ghi sổ ⇒ bỏ mục đó sau này tệp cũng KHÔNG BAO GIỜ chạy.
  /** Trả lý do ⇒ HOÃN: lần này không chạy, KHÔNG ghi sổ, không tính là chưa áp. App bỏ hoãn ⇒ lần chạy sau áp như thường.
   *  Tệp khai `after` (migrations.meta.json) một tệp đang hoãn ⇒ cũng hoãn theo, không cần app khai thêm (MIG-AFTER, L-236). */
  deferred?(file: string, source: string): string | null | undefined;
  // [2026-12-01 07:56 PM Johnny Chu - Chu Hoàng Anh] K-12b (0.7.7) — tệp lõi cần bảng do APP tạo ở số lớn hơn (open-ketoan: 0012 lõi sửa event_deliveries, bảng sinh ở migration app sau đó)
  /** true ⇒ áp SAU mọi tệp còn lại của lần chạy này (giữ thứ tự cũ giữa chúng), trước afterApply. Ghi sổ và pendingMigrations như thường. */
  runLast?(file: string, source: string): boolean;
  // [2026-12-03 09:05 PM Johnny Chu - Chu Hoàng Anh] TE-1 (TE-AT-23) — chấp nhận CÓ CHỦ Ý một tệp đã áp bị đổi nội dung (vd sửa chú thích). Trả lý do ⇒ ghi dấu vân mới + nhật ký; không khai ⇒ dừng.
  /** Tệp đã áp có dấu vân khác: trả lý do ⇒ chấp nhận và ghi dấu vân mới; null / undefined ⇒ runMigrations dừng (MIGRATION_CHECKSUM_MISMATCH). */
  acceptChecksumChange?(file: string, source: string): string | null | undefined;
}

// [2026-12-03 09:05 PM Johnny Chu - Chu Hoàng Anh] TE-1 (TE-AT-23) — dấu vân tệp migration: nội dung chuẩn hoá xuống dòng (L-46: CRLF / LF không phải "sửa")
/**
 * sha256 (hex) của nội dung migration, CRLF ⇒ LF trước khi băm.
 * @bizcity-role DAT FND
 */
export function migrationChecksum(sqlText: string): string {
  return createHash('sha256').update(sqlText.replace(/\r\n/g, '\n')).digest('hex');
}

/**
 * Result of `checkMigrationChecksums`: number of applied migrations checked, files whose content no longer matches the recorded checksum, and files with no checksum yet.
 * @bizcity-role CTR DAT TRS
 */
export interface ChecksumReport {
  /** Số tệp đã áp có trong kế hoạch và đã đối chiếu (có dấu vân). */
  checked: number;
  /** Tệp đã áp mà nội dung hiện tại khác dấu vân đã ghi. */
  mismatched: { file: string; source: string }[];
  /** Tệp đã áp nhưng chưa có dấu vân (bản cài trước TE-1) — runMigrations sẽ ghi lần đầu. */
  unrecorded: string[];
}

/**
 * So dấu vân đã ghi với tệp hiện có. CHỈ ĐỌC — dùng cho phép kiểm MIGRATION_CHECKSUM và trước khi áp. Chưa có bảng / cột ⇒ báo rỗng.
 * @bizcity-role DAT TRS
 */
export async function checkMigrationChecksums(q: MigrationClient, given: MigrationSet = {}): Promise<ChecksumReport> {
  const out: ChecksumReport = { checked: 0, mismatched: [], unrecorded: [] };
  const col = await q.query<{ ok: boolean }>("SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'schema_migrations' AND column_name = 'checksum') AS ok");
  if (!col.rows[0]?.ok) return out;
  const byName = new Map(planMigrations(withDefaults(given)).map((m) => [m.file, m]));
  for (const r of (await q.query<{ name: string; checksum: string | null }>('SELECT name, checksum FROM schema_migrations ORDER BY name')).rows) {
    const m = byName.get(r.name); if (!m) continue;
    if (r.checksum == null) { out.unrecorded.push(r.name); continue; }
    out.checked++;
    if (r.checksum !== migrationChecksum(await readFile(m.full, 'utf8'))) out.mismatched.push({ file: m.file, source: m.source });
  }
  return out;
}

// [2026-11-29 03:58 PM Johnny Chu - Chu Hoàng Anh] S004-W1-8 (G-1) — cấu hình migration MẶC ĐỊNH của app: lời gọi không tham số (`runMigrations()`, `pendingMigrations()`,
//   `requiredSchemaVersion()`) của app cũ dùng cấu hình app đăng ký lúc nạp (vd installKetoanLegacy). Không đăng ký ⇒ hành vi cũ (một nguồn db/migrations, không hook).
let defaults: { sources?: MigrationSource[]; hooks?: MigrationHooks } = {};
/**
 * App đăng ký nguồn + hook dùng khi lời gọi không truyền `sources` / `dir` / `hooks`. Gọi lại ⇒ thay.
 * @bizcity-role DAT RNT
 */
export function registerMigrationDefaults(d: { sources?: MigrationSource[]; hooks?: MigrationHooks }): void { defaults = { ...d }; }
// [2026-12-06 02:10 AM Johnny Chu - Chu Hoàng Anh] L-169 — chẩn đoán L1 (MIGRATIONS_PENDING, MIGRATION_CHECKSUM) gọi pendingMigrations / checkMigrationChecksums KHÔNG truyền nguồn ⇒ dùng nguồn mặc định; app UAR (createServer, personal-assets, minimal-app) truyền nguồn trực tiếp cho runMigrations mà không đăng ký ⇒ hai phép kiểm đọc thư mục không tồn tại (ENOENT) và "không chạy được".
//   Hàm này chỉ đăng ký NGUỒN (giữ nguyên hook đã đăng ký, khác registerMigrationDefaults thay cả hai). Gọi lại ⇒ thay nguồn.
/**
 * App đăng ký nguồn migration mà nó chạy, để chẩn đoán và lời gọi không tham số dùng ĐÚNG nguồn đó. Không đổi hook đã đăng ký.
 * @bizcity-role DAT RNT
 */
export function registerMigrationSources(sources: readonly MigrationSource[]): void { defaults = { ...defaults, sources: sources.map((s) => ({ ...s })) }; }
/**
 * Cho test.
 * @bizcity-role TST DAT
 */
export function resetMigrationDefaults(): void { defaults = {}; }
const withDefaults = <T extends MigrationSet & { hooks?: MigrationHooks }>(o: T): T => ({
  ...o,
  ...(o.sources?.length || o.dir ? {} : defaults.sources?.length ? { sources: defaults.sources } : {}),
  ...(o.hooks ? {} : defaults.hooks ? { hooks: defaults.hooks } : {}),
});

/**
 * Which migrations to use: a single `dir` (default db/migrations) or several named `sources` merged by file name.
 * @bizcity-role CTR DAT
 */
export interface MigrationSet {
  /** Một thư mục (cách cũ); trống = db/migrations. Bỏ qua khi có `sources`. */
  dir?: string;
  /** Nhiều thư mục — gộp theo tên tệp. */
  sources?: MigrationSource[];
}

/**
 * Options for `runMigrations`: a `MigrationSet` plus optional target connection string (default `DATABASE_URL`) and app hooks.
 * @bizcity-role CTR DAT
 */
export interface RunMigrationsOptions extends MigrationSet {
  /** Database cần nâng; trống = DATABASE_URL. */
  connectionString?: string;
  hooks?: MigrationHooks;
}

/**
 * One migration in the plan: file name, owning source name and absolute path.
 * @bizcity-role CTR DAT
 */
export type PlannedMigration = { file: string; source: string; full: string };

const sourcesOf = (o: MigrationSet): MigrationSource[] => (o.sources?.length ? o.sources : [{ name: 'app', dir: o.dir ?? MIGRATIONS_DIR }]);

/**
 * Danh sách tệp của mọi nguồn, theo tên. Trùng tên giữa hai nguồn ⇒ lỗi (D-PLAT-5: mỗi app một dải số).
 * @bizcity-role DAT
 */
export function planMigrations(o: MigrationSet = {}): PlannedMigration[] {
  const seen = new Map<string, string>();
  const out: PlannedMigration[] = [];
  for (const s of sourcesOf(o)) {
    // [2026-11-30 07:58 PM Johnny Chu - Chu Hoàng Anh] R-DB-3 — trùng SỐ trong MỘT nguồn (hai nhánh song song cùng lấy 0012, khác tên) ⇒ dừng trước khi chạm DB.
    //   Trước đây chỉ chặn trùng tên ⇒ hai tệp cùng số đều chạy, theo thứ tự chữ cái, lệch sổ giữ số. Giữa các nguồn trùng số là bình thường (lõi 0001… cạnh app 0001_goc…).
    const soCua = new Map<string, string>();
    for (const file of readdirSync(s.dir).filter((f) => FILE_RE.test(f))) {
      const so = file.slice(0, 4), truoc = soCua.get(so);
      if (truoc !== undefined) throw new Error(`Nguồn "${s.name}" có hai migration cùng số ${so}: ${truoc} và ${file} — đổi số tệp mới hơn (R-DB-3).`);
      soCua.set(so, file);
      const other = seen.get(file);
      if (other !== undefined) throw new Error(`Migration ${file} có ở cả nguồn "${other}" và "${s.name}" — mỗi app một dải số (D-PLAT-5).`);
      seen.set(file, s.name);
      out.push({ file, source: s.name, full: path.join(s.dir, file) });
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file));
}

// [2026-12-22 09:36 PM Johnny Chu - Chu Hoàng Anh] MIG-AFTER (L-236, lặp L-203) — app hoãn một tệp (hook `deferred`) nhưng tệp MỚI của lõi sửa cùng bảng vẫn chạy
//   ⇒ CSDL mới vỡ (0.9.10: 0034 thêm cột vào entity_tasks của 0010 mà open-ketoan hoãn). Tệp khai trong `migrations.meta.json` cạnh nó: `"after": ["0010_….sql"]`
//   (khai ở meta, KHÔNG ở đầu tệp SQL: sửa tệp đã áp làm lệch dấu vân). Tệp nó cần đang hoãn (và chưa áp) ⇒ tệp này hoãn theo, nêu lý do; bắc cầu theo thứ tự tên.
/** `after` của từng tệp, đọc từ migrations.meta.json của thư mục chứa nó; không có meta / meta hỏng ⇒ không khai gì. */
function afterLists(plan: readonly PlannedMigration[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const dir of new Set(plan.map((m) => path.dirname(m.full)))) {
    let meta: { files?: Array<{ file?: unknown; after?: unknown }> };
    try { meta = JSON.parse(readFileSync(path.join(dir, 'migrations.meta.json'), 'utf8')); } catch { continue; } // nuot-loi: thư mục app chưa có meta là bình thường
    for (const e of meta.files ?? []) {
      if (typeof e.file === 'string' && Array.isArray(e.after)) out.set(e.file, e.after.filter((x): x is string => typeof x === 'string'));
    }
  }
  return out;
}
/** Lý do hoãn theo tệp: hook `deferred` của app, hoặc một tệp trong `after` đang hoãn mà chưa áp. Tệp đã áp (`done`) không bao giờ hoãn. */
function deferralsOf(plan: readonly PlannedMigration[], hooks: MigrationHooks | undefined, done: ReadonlySet<string>): Map<string, string> {
  const after = afterLists(plan);
  const out = new Map<string, string>();
  for (const m of plan) {
    if (done.has(m.file)) continue;
    const own = hooks?.deferred?.(m.file, m.source);
    if (own) { out.set(m.file, own); continue; }
    const dep = (after.get(m.file) ?? []).find((d) => out.has(d));
    if (dep) out.set(m.file, `theo ${dep} đang hoãn (${out.get(dep)})`);
  }
  return out;
}

/**
 * Apply pending migrations on a dedicated connection under an advisory lock, recording name, source and checksum; throws `MIGRATION_CHECKSUM_MISMATCH` if an applied file was edited. Returns applied file names.
 * @bizcity-role DAT RNT
 */
export async function runMigrations(log: (msg: string) => void = console.log, given: RunMigrationsOptions = {}): Promise<string[]> {
  const opts = withDefaults(given);
  // Kết nối RIÊNG bằng vai trò của DATABASE_URL (chủ sở hữu bảng), không mượn pool của API: kết nối trong pool có thể đã chuyển
  // sang vai trò ứng dụng (DB_SET_ROLE) hoặc gắn đơn vị (RLS) — migration cần quyền DDL và thấy đủ mọi đơn vị.
  const plan = planMigrations(opts);
  const client = guardClient(new pg.Client({ connectionString: opts.connectionString ?? env.DATABASE_URL }));
  await client.connect();
  const applied: string[] = [];
  try {
    // [2026-12-06 01:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-19 (LOI-DA-GAP L-173) — job migrate chết giữa một câu lệnh dài ⇒ Postgres mặc định KHÔNG dò khách đã chết tới khi
    //   câu lệnh xong (client_connection_check_interval = 0) ⇒ phiên mồ côi giữ khoá 727001 + giao dịch dở (đo được ~30 s với pg_sleep(30)) ⇒ job chạy lại phải chờ. Bật dò 2 s
    //   cho RIÊNG phiên migrate. PG < 14 không có cài đặt / nền tảng không hỗ trợ ⇒ bỏ qua (hành vi cũ, vẫn an toàn — chỉ chậm).
    await client.query("SET client_connection_check_interval = '2s'").catch(() => undefined); // nuot-loi: tuỳ chọn tăng tốc, không bắt buộc
    // [2026-12-06 12:10 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-19 (LOI-DA-GAP L-172) — khoá TRƯỚC mọi DDL của sổ migration. Trước đây CREATE TABLE IF NOT EXISTS / ALTER chạy
    //   trước khi khoá ⇒ CSDL trống + hai job migrate cùng lúc (lần triển khai đầu, hai bản cùng chạy job) ⇒ một job hỏng "duplicate key value violates unique
    //   constraint pg_type_typname_nsp_index" (IF NOT EXISTS không chống được tạo đồng thời). DDL dưới đây lỗi ⇒ finally ngoài đóng kết nối ⇒ Postgres tự nhả khoá phiên.
    // Khoá để hai tiến trình khởi động cùng lúc không chạy migration hai lần.
    await client.query('SELECT pg_advisory_lock(727001)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    // [2026-11-28 05:15 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 S001-4 — nguồn của từng migration (core / app / mod_<key>; D-PLAT-5) + cột module (module-db.ts dùng; open-ketoan có từ 0053, app khác chưa có).
    //   Khoá chính GIỮ là name: planMigrations đã chặn trùng tên giữa các nguồn. Chạy lại vô hại; bản cài cũ: dòng cũ nhận source = 'app'.
    await client.query("ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'app'");
    await client.query('ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS module text');
    // [2026-12-03 09:05 PM Johnny Chu - Chu Hoàng Anh] TE-1 (TE-AT-23) — cột dấu vân; chạy lại vô hại, dòng cũ NULL ⇒ ghi lần đầu bên dưới
    await client.query('ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS checksum text');
    try {
      const done = new Set((await client.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
      // [2026-12-03 09:05 PM Johnny Chu - Chu Hoàng Anh] TE-1 (TE-AT-23) — đối chiếu dấu vân TRƯỚC khi áp bất cứ tệp nào: tệp đã áp bị sửa ⇒ dừng, không đổi gì
      const sums = await checkMigrationChecksums(client, opts);
      const refused: string[] = [];
      for (const m of sums.mismatched) {
        const why = opts.hooks?.acceptChecksumChange?.(m.file, m.source);
        if (!why) { refused.push(m.file); continue; }
        const full = plan.find((p) => p.file === m.file)!.full;
        await client.query('UPDATE schema_migrations SET checksum = $2 WHERE name = $1', [m.file, migrationChecksum(await readFile(full, 'utf8'))]);
        log(`→ ${m.file} (${m.source}) đổi nội dung sau khi áp — chấp nhận: ${why}`);
      }
      if (refused.length) {
        throw Object.assign(new Error(`Migration đã áp bị sửa nội dung: ${refused.join(', ')} — không sửa tệp đã chạy; muốn đổi lược đồ thì thêm tệp mới (hoặc app khai acceptChecksumChange có lý do).`),
          { code: 'MIGRATION_CHECKSUM_MISMATCH', files: refused });
      }
      for (const name of sums.unrecorded) {
        const full = plan.find((p) => p.file === name)!.full;
        await client.query('UPDATE schema_migrations SET checksum = $2 WHERE name = $1 AND checksum IS NULL', [name, migrationChecksum(await readFile(full, 'utf8'))]);
      }
      if (sums.unrecorded.length) log(`→ Ghi dấu vân lần đầu cho ${sums.unrecorded.length} migration đã áp trước đây`);
      const applyOne = async (m: (typeof plan)[number]) => {
        const sql = await readFile(m.full, 'utf8');
        log(`→ Áp migration ${m.file}${m.source === 'app' ? '' : ` (${m.source})`}`);
        await client.query('BEGIN');
        try {
          await client.query(sql);
          await client.query('INSERT INTO schema_migrations (name, source, checksum) VALUES ($1, $2, $3)', [m.file, m.source, migrationChecksum(sql)]);
          await client.query('COMMIT');
          applied.push(m.file);
        } catch (err) {
          await client.query('ROLLBACK');
          // [2026-11-22 01:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-038 — B1b (G12): giữ lỗi gốc của Postgres (mã PG, bảng, ràng buộc, stack) trong cause
          throw new Error(`Migration ${m.file} lỗi: ${(err as Error).message}`, { cause: err });
        }
      };
      await opts.hooks?.beforeApply?.(client, done, log);
      const last: typeof plan = []; // [2026-12-01 07:56 PM Johnny Chu - Chu Hoàng Anh] K-12b — tệp runLast: áp sau dãy chính
      const waits = deferralsOf(plan, opts.hooks, done); // [2026-12-22 09:36 PM Johnny Chu - Chu Hoàng Anh] MIG-AFTER — hoãn của app + hoãn theo `after`
      for (const m of plan) {
        if (done.has(m.file)) continue;
        if (opts.hooks?.runLast?.(m.file, m.source)) { last.push(m); continue; }
        // [2026-11-28 05:08 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 S001-3 — nội dung đã có ở nguồn khác ⇒ ghi nhận, không chạy lại (chống tạo trùng bảng)
        const wait = waits.get(m.file);
        if (wait) { log(`→ ${m.file} (${m.source}) hoãn: ${wait} — không chạy, không ghi nhận`); continue; }
        const cover = opts.hooks?.coveredBy?.(m.file, m.source);
        if (cover) {
          await client.query('INSERT INTO schema_migrations (name, source, checksum) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [m.file, m.source, migrationChecksum(await readFile(m.full, 'utf8'))]); // [2026-12-03 09:05 PM Johnny Chu - Chu Hoàng Anh] TE-1 — dấu vân cả khi chỉ ghi nhận
          done.add(m.file);
          log(`→ ${m.file} (${m.source}) đã có ở ${cover} — ghi nhận, không chạy`);
          continue;
        }
        await applyOne(m);
      }
      for (const m of last) await applyOne(m);
      await opts.hooks?.afterApply?.(client, log);
    } finally {
      await client.query('SELECT pg_advisory_unlock(727001)');
    }
    return applied;
  } finally {
    await client.end();
  }
}

/**
 * Phiên bản lược đồ bản ứng dụng này cần: tên tệp migration cuối cùng của mọi nguồn (cổng lược đồ, R-SITE-9).
 * @bizcity-role DAT GRD
 */
export function requiredSchemaVersion(set: string | MigrationSet = {}): string {
  const plan = planMigrations(typeof set === 'string' ? { dir: set } : withDefaults(set));
  return plan[plan.length - 1]?.file ?? '';
}

/**
 * Phiên bản lược đồ của một database: tên migration lớn nhất đã áp (không tính migration module `key/…`). Chưa có bảng schema_migrations → null.
 * @bizcity-role DAT TRS
 */
export async function appliedSchemaVersion(c: { query: (q: string) => Promise<{ rows: Array<{ v: string | null }> }> }): Promise<string | null> {
  if (!(await c.query("SELECT to_regclass('public.schema_migrations')::text AS v")).rows[0]?.v) return null;
  const r = await c.query("SELECT max(name) AS v FROM schema_migrations WHERE name ~ '^[0-9]{4}_'");
  return r.rows[0]?.v ?? null;
}

/**
 * Các file migration CHƯA áp (API dùng khi khởi động: thiếu thì không chạy, báo chạy job db-migrate).
 * [2026-11-29 12:45 AM Johnny Chu - Chu Hoàng Anh] S004-W1-7a (E-1…E-4) — `q` tuỳ chọn như `runMigrations`: không truyền ⇒ mở kết nối riêng tới DATABASE_URL
 *   (hoặc `opts.connectionString`) rồi đóng — chỗ gọi cũ `pendingMigrations()` của open-ketoan chạy nguyên trên lõi.
 * @bizcity-role DAT RNT
 */
export async function pendingMigrations(q?: MigrationClient, given: MigrationSet & { hooks?: MigrationHooks; connectionString?: string } = {}): Promise<string[]> {
  const opts = withDefaults(given);
  if (!q) {
    const client = guardClient(new pg.Client({ connectionString: opts.connectionString ?? env.DATABASE_URL }));
    await client.connect();
    try { return await pendingMigrations(client, opts); } finally { await client.end(); }
  }
  // [2026-11-28 05:08 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 S001-3 — bỏ file nguồn khác đã có nội dung (coveredBy)
  // [2026-12-22 09:36 PM Johnny Chu - Chu Hoàng Anh] MIG-AFTER — cùng luật hoãn với runMigrations (kể cả hoãn theo `after`), nếu không cổng lược đồ báo "chưa áp" mãi tệp bộ chạy cố ý hoãn
  const all = planMigrations(opts);
  const has = await q.query<{ ok: boolean }>("SELECT to_regclass('schema_migrations') IS NOT NULL AS ok");
  const done = has.rows[0]?.ok ? new Set((await q.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name)) : new Set<string>();
  const waits = deferralsOf(all, opts.hooks, done);
  const files = all.filter((m) => !opts.hooks?.coveredBy?.(m.file, m.source) && !waits.has(m.file)).map((m) => m.file);
  if (!has.rows[0]?.ok) return files;
  return files.filter((f) => !done.has(f) && !opts.hooks?.isApplied?.(f, done));
}

// Chạy trực tiếp bằng dòng lệnh: cấu hình mặc định đã đăng ký (không có ⇒ một thư mục DB_DIR/migrations, không hook).
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  runMigrations()
    .then((list) => console.log(list.length ? `Đã áp ${list.length} migration.` : 'Cơ sở dữ liệu đã mới nhất.'))
    .catch((err) => { console.error(err.message); process.exit(1); });
}
