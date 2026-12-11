// @bizcity-layer P sites
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-09 12:20 AM Johnny Chu - Chu Hoàng Anh] S046-15 — lượt D2 app mỏng: lệnh `site` rút từ open-ketoan (apps/api/src/cli/site.ts). Lõi chạy lệnh (runSiteCli);
//   app giữ điểm vào ở đường cũ: đăng ký móc khởi tạo (registerSiteSeeder) và bước thêm của `site migrate` (migrateExtras), rồi gọi runSiteCli.
// [2026-11-22 10:36 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B4b (ADR-0036, D039-9): lệnh site (chỉ đọc tham số, in kết quả; việc tạo ở db/site-create.ts) — tạo site (database từ mẫu, vai trò riêng, đơn vị đầu + chủ site) và liệt kê Site Registry
// [2026-11-22 09:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-038 — B5 (R-LOG-2): chú thích lý do cho chỗ bỏ qua lỗi có chủ ý
/**
 * LỆNH SITE (PHASE-039, docs/ops/NHIEU-SITE.md). Cần CONTROL_DATABASE_URL, SITE_SECRET_KEY; tạo site cần quyền CREATEDB + CREATEROLE
 * (PROVISION_DATABASE_URL, trống = DATABASE_URL) và database mẫu SITE_TEMPLATE_DB đã chạy đủ migration.
 *
 *   bizcity site create --slug <ten> --domain <ten.mien> [--name "Công ty A"] [--email chu@congty.vn] [--json]
 *       tạo site; in MỘT LẦN email + mật khẩu của chủ site (đổi sau khi đăng nhập). Không ghi mật khẩu vào nhật ký.
 *   bizcity site list [--json]
 *       danh sách site trong registry: mã, slug, trạng thái, database, tên miền
 *   bizcity site key-create --label "Site Manager" [--ips 1.2.3.4,5.6.7.8] [--json]
 *       tạo khoá prov_… gọi Provisioning API (in MỘT LẦN; database chỉ giữ băm)
 *   bizcity site migrate (--all | --slug a,b) [--backup-dir backups/sites] [--skip-backup] [--drain-seconds 35] [--json]
 *       nâng lược đồ: database mẫu trước, rồi từng site (sao lưu pg_dump trước mỗi site); site lỗi → migration_failed, đi tiếp;
 *       in bảng tổng kết; mã thoát 1 khi có site lỗi (chạy lại sau khi sửa) — R-SITE-8, R-SITE-10, docs/ops/NHIEU-SITE.md §6
 *   bizcity site backup (--all | --slug a,b) [--dir backups/sites] [--keep 14] [--schedule] [--json]
 *       sao lưu pg_dump từng site, tự kiểm, ghi site_backups; --keep giữ N bản mới nhất mỗi site; --schedule = lượt của lịch đêm
 *   bizcity site backups [--slug a] [--json]        các bản sao lưu đã ghi
 *   bizcity site backup-import --slug a --file x.dump [--json]   ghi tệp làm ngoài lệnh (vd từ PITR) làm bản sao lưu của site
 *   bizcity site restore --slug a --backup <mã> --yes [--drain-seconds 35] [--json]
 *   bizcity site suspend --slug a [--reason "…"] · site resume --slug a        khoá chỉ đọc / mở lại (B6b, Q039-1)
 *   bizcity site delete --slug a --yes · site undelete --slug a               xoá mềm (cần khoá + sao lưu ≤ 24 giờ) / lấy lại trong 30 ngày
 *   bizcity site sweep [--dry-run] [--json]                                    dọn database _cu_ > 7 ngày, _kp_ > 1 ngày, xoá mềm > 30 ngày
 *       khôi phục site từ bản sao lưu của chính nó (database tạm → kiểm → đổi tên; database cũ giữ lại) — NHIEU-SITE.md §8
 *
 * App gọi: `process.exit(await runSiteCli(argv, { migrateExtras, close }))` sau khi registerSiteSeeder(...).
 */
import { SiteProvisionError } from '../../db/site-provisioner.js';
import { closeSiteRegistry } from '../../db/site-registry.js';
import { createSiteWithOwner, listSites } from '../../db/site-create.js';
import { createProvisionKey } from './provisioning.js';
// [2026-11-22 11:19 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B3 (D039-12): lệnh site migrate — migration lõi + module SDK + registry module trên từng database site
import { migrateSites, SiteMigrateError, type SiteMigrateReport } from '../../db/site-migrate.js';
// [2026-11-22 12:06 PM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B6a (D039-13): lệnh site backup / backups / restore
import { backupSite, importBackup, listBackups, restoreSite, SiteBackupError } from '../../db/site-backup.js';
// [2026-11-22 01:18 PM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B6b: khoá / mở / xoá mềm / lấy lại / dọn
import { deleteSite, resumeSite, SiteLifecycleError, suspendSite, sweepSites, undeleteSite } from '../../db/site-lifecycle.js';

/**
 * Bước thêm của `site migrate` trên từng database (migration module, đồng bộ registry module…) — app khai; trả tên migration đã chạy.
 * @bizcity-role CTR DEV
 */
export type SiteMigrateExtras = (connectionString: string, log: (m: string) => void) => Promise<string[]>;
/**
 * Options for the `site` CLI: optional per-database extra migration step supplied by the app.
 * @bizcity-role CTR DEV
 */
export interface SiteCliOptions { migrateExtras?: SiteMigrateExtras }

type Args = { _: string[]; [flag: string]: string | boolean | string[] };

/**
 * Parse CLI arguments into positionals (`_`) and `--flag value` pairs; a flag without a following value is `true`.
 * @bizcity-role DEV FND
 */
export function parseArgs(argv: string[]): Args {
  const out: Args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else { out[key] = next; i++; }
  }
  return out;
}

/**
 * Chạy một lệnh `site …`; trả mã thoát (0 xong, 1 lỗi đã biết, 2 sai tham số). Không tự đóng kết nối — xem runSiteCli.
 * @bizcity-role DEV
 */
export async function siteCommand(argv: string[], o: SiteCliOptions = {}): Promise<number> {
  const args = parseArgs(argv);
  const cmd = args._[0];
  const json = args.json === true;
  if (cmd === 'create') {
    const slug = typeof args.slug === 'string' ? args.slug : '';
    const domain = typeof args.domain === 'string' ? args.domain : '';
    if (!slug || !domain) { console.error('Thiếu --slug hoặc --domain. Dùng: bizcity site create --slug <ten> --domain <ten.mien> [--name …] [--email …]'); return 2; }
    try {
      const r = await createSiteWithOwner({ slug, domain, ...(typeof args.name === 'string' ? { name: args.name } : {}), ...(typeof args.email === 'string' ? { email: args.email } : {}) });
      if (json) console.log(JSON.stringify(r));
      else {
        console.log(`✓ Đã tạo site ${r.slug} (${r.siteId}) — database ${r.dbName}`);
        console.log(`  Mở: https://${r.domain}`);
        console.log(`  Chủ site: ${r.ownerEmail}  ·  mật khẩu (chỉ in lần này, đổi sau khi đăng nhập): ${r.ownerPassword}`);
      }
      return 0;
    } catch (err) {
      if (err instanceof SiteProvisionError) { console.error(`✗ ${err.code}: ${err.message}`); return 1; }
      throw err;
    }
  }
  if (cmd === 'list') {
    const rows = await listSites();
    if (json) console.log(JSON.stringify(rows));
    else if (!rows.length) console.log('(chưa có site nào)');
    else for (const s of rows) console.log(`${s.slug.padEnd(30)} ${s.status.padEnd(17)} ${s.db_name.padEnd(34)} ${s.domains}  [${s.id}]`);
    return 0;
  }
  // [2026-11-22 10:48 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B5a: khoá prov_… cho Provisioning API
  if (cmd === 'key-create') {
    const label = typeof args.label === 'string' ? args.label : '';
    const ips = typeof args.ips === 'string' ? args.ips.split(',').map((x) => x.trim()).filter(Boolean) : [];
    const k = await createProvisionKey(label, ips);
    if (json) console.log(JSON.stringify(k));
    else console.log(`✓ Khoá Provisioning ${k.prefix}… (${k.id})\n  Khoá (chỉ in lần này, lưu vào Site Manager): ${k.key}`);
    return 0;
  }
  if (cmd === 'migrate') {
    const slugs = typeof args.slug === 'string' ? args.slug.split(',').map((x) => x.trim()).filter(Boolean) : [];
    if (!slugs.length && args.all !== true) { console.error('Chọn site: --all (mọi site) hoặc --slug a,b'); return 2; }
    const drain = typeof args['drain-seconds'] === 'string' ? Number(args['drain-seconds']) : undefined;
    if (drain !== undefined && !(Number.isFinite(drain) && drain >= 0)) { console.error('--drain-seconds phải là số giây ≥ 0'); return 2; }
    let report: SiteMigrateReport;
    try {
      report = await migrateSites({
        ...(slugs.length ? { slugs } : {}),
        ...(o.migrateExtras ? { extra: o.migrateExtras } : {}),
        ...(typeof args['backup-dir'] === 'string' ? { backupDir: args['backup-dir'] } : {}),
        skipBackup: args['skip-backup'] === true,
        ...(drain !== undefined ? { drainMs: drain * 1000 } : {}),
        log: json ? () => {} : (m) => console.log(m),
      });
    } catch (err) {
      if (err instanceof SiteMigrateError) { console.error(`✗ ${err.code}: ${err.message}`); return 1; }
      throw err;
    }
    if (json) console.log(JSON.stringify(report));
    else printReport(report);
    return report.failed ? 1 : 0;
  }
  if (cmd === 'backup') {
    const slugs = typeof args.slug === 'string' ? args.slug.split(',').map((x) => x.trim()).filter(Boolean) : [];
    if (!slugs.length && args.all !== true) { console.error('Chọn site: --all (mọi site) hoặc --slug a,b'); return 2; }
    const keep = typeof args.keep === 'string' ? Number(args.keep) : undefined;
    if (keep !== undefined && !(Number.isInteger(keep) && keep >= 1)) { console.error('--keep phải là số nguyên ≥ 1'); return 2; }
    const targets = slugs.length ? slugs : (await listSites()).filter((s) => s.status !== 'deleted' && s.status !== 'provisioning').map((s) => s.slug);
    const out: unknown[] = [];
    let failed = 0;
    for (const slug of targets) {
      try {
        const r = await backupSite(slug, { ...(typeof args.dir === 'string' ? { dir: args.dir } : {}), reason: args.schedule === true ? 'schedule' : 'manual', ...(keep ? { keep } : {}) });
        out.push(r);
        if (!json) console.log(`✓ ${r.slug.padEnd(30)} ${(r.bytes / 1048576).toFixed(1).padStart(7)} MB  ${r.tables} bảng  ${r.file}  [${r.id}]${r.pruned.length ? `  · xoá ${r.pruned.length} bản cũ` : ''}`);
      } catch (err) {
        if (!(err instanceof SiteBackupError)) throw err;
        failed++;
        out.push({ slug, error: err.code, message: err.message });
        if (!json) console.error(`✗ ${slug}: ${err.code} — ${err.message}`);
      }
    }
    if (json) console.log(JSON.stringify(out));
    return failed ? 1 : 0;
  }
  if (cmd === 'backups') {
    const rows = await listBackups(typeof args.slug === 'string' ? args.slug : undefined);
    if (json) console.log(JSON.stringify(rows));
    else if (!rows.length) console.log('(chưa có bản sao lưu nào)');
    else for (const b of rows) console.log(`${b.slug.padEnd(30)} ${b.createdAt.slice(0, 19).replace('T', ' ')}  ${b.reason.padEnd(8)} ${(b.bytes / 1048576).toFixed(1).padStart(7)} MB  ${b.id}  ${b.file}`);
    return 0;
  }
  if (cmd === 'backup-import') {
    const slug = typeof args.slug === 'string' ? args.slug : '';
    const file = typeof args.file === 'string' ? args.file : '';
    if (!slug || !file) { console.error('Thiếu --slug hoặc --file'); return 2; }
    try {
      const r = await importBackup(slug, file);
      if (json) console.log(JSON.stringify(r));
      else console.log(`✓ Đã ghi ${r.file} làm bản sao lưu của ${r.slug} (${r.tables} bảng) [${r.id}]. Khôi phục: bizcity site restore --slug ${r.slug} --backup ${r.id} --yes`);
      return 0;
    } catch (err) {
      if (err instanceof SiteBackupError) { console.error(`✗ ${err.code}: ${err.message}`); return 1; }
      throw err;
    }
  }
  if (cmd === 'suspend' || cmd === 'resume' || cmd === 'delete' || cmd === 'undelete') {
    const slug = typeof args.slug === 'string' ? args.slug : '';
    if (!slug) { console.error(`Thiếu --slug: bizcity site ${cmd} --slug <ten>`); return 2; }
    if (cmd === 'delete' && args.yes !== true) { console.error('Xoá mềm: site tắt hẳn, database đổi tên và giữ 30 ngày (lấy lại bằng site undelete). Chạy lại với --yes để xác nhận.'); return 2; }
    try {
      if (cmd === 'delete') {
        const d = await deleteSite(slug);
        if (json) console.log(JSON.stringify(d));
        else console.log(`✓ Đã xoá mềm ${d.slug}: database giữ ở ${d.deletedDb} tới ${d.purgeAfter.slice(0, 10)} (lấy lại: bizcity site undelete --slug ${d.slug})`);
        return 0;
      }
      const r = cmd === 'suspend' ? await suspendSite(slug, typeof args.reason === 'string' ? args.reason : '')
        : cmd === 'resume' ? await resumeSite(slug)
        : await undeleteSite(slug);
      if (json) console.log(JSON.stringify(r));
      else console.log(`✓ ${r.slug}: ${r.status}${cmd === 'suspend' ? ' (chỉ đọc; mọi tiến trình áp dụng trong ≤ 30 giây)' : ''}`);
      return 0;
    } catch (err) {
      if (err instanceof SiteLifecycleError) { console.error(`✗ ${err.code}: ${err.message}`); return 1; }
      throw err;
    }
  }
  if (cmd === 'sweep') {
    const actions = await sweepSites({ dryRun: args['dry-run'] === true });
    if (json) console.log(JSON.stringify(actions));
    else if (!actions.length) console.log('Không có gì để dọn.');
    else for (const a of actions) console.log(`${args['dry-run'] === true ? '· sẽ' : '✓'} ${a.kind.padEnd(17)} ${a.slug.padEnd(30)} ${a.database}`);
    return 0;
  }
  if (cmd === 'restore') {
    const slug = typeof args.slug === 'string' ? args.slug : '';
    const backup = typeof args.backup === 'string' ? args.backup : '';
    if (!slug || !backup) { console.error('Thiếu --slug hoặc --backup (mã ở "bizcity site backups --slug …")'); return 2; }
    if (args.yes !== true) { console.error('Khôi phục thay database đang chạy của site bằng bản sao lưu (database cũ giữ lại để lùi). Chạy lại với --yes để xác nhận.'); return 2; }
    const drain = typeof args['drain-seconds'] === 'string' ? Number(args['drain-seconds']) : undefined;
    if (drain !== undefined && !(Number.isFinite(drain) && drain >= 0)) { console.error('--drain-seconds phải là số giây ≥ 0'); return 2; }
    try {
      const r = await restoreSite(slug, backup, { ...(drain !== undefined ? { drainMs: drain * 1000 } : {}), log: json ? () => {} : (m) => console.log(m) });
      if (json) console.log(JSON.stringify(r));
      else {
        console.log(`✓ Đã khôi phục ${r.slug} từ bản ${r.backupId}. Database cũ: ${r.previousDb} (giữ để lùi; xoá tay sau 7 ngày).`);
        if (r.schemaChanged) console.log(`  Lược đồ của bản khôi phục: ${r.schemaVersion}. Ứng dụng mới hơn bản này thì chạy: bizcity site migrate --slug ${r.slug}`);
      }
      return 0;
    } catch (err) {
      if (err instanceof SiteBackupError) { console.error(`✗ ${err.code}: ${err.message}`); return 1; }
      throw err;
    }
  }
  console.error('Lệnh: site create --slug <ten> --domain <ten.mien> [--name …] [--email …] [--json] | site list [--json] | site key-create --label … [--ips …] [--json] | site migrate (--all | --slug a,b) [--skip-backup] [--json] | site backup (--all | --slug a,b) [--keep N] [--json] | site backups [--slug a] | site restore --slug a --backup <mã> --yes');
  return 2;
}

function printReport(r: SiteMigrateReport): void {
  const mark = { migrated: '✓ đã nâng', 'up-to-date': '· đã mới', failed: '✗ LỖI' } as const;
  console.log(`\nLược đồ cần: ${r.required}  ·  database mẫu ${r.template.db || '(chưa đặt SITE_TEMPLATE_DB)'}: ${r.template.applied.length} migration`);
  for (const s of r.sites) {
    console.log(`${s.slug.padEnd(30)} ${mark[s.outcome].padEnd(10)} ${String(s.applied.length).padStart(3)} migration  ${s.backup ?? ''}${s.error ? `\n    ${s.error}` : ''}`);
  }
  console.log(r.failed ? `\n✗ ${r.failed} site lỗi: đang bị chặn (503 SITE_MIGRATION_FAILED). Sửa rồi chạy lại cùng lệnh; lùi = khôi phục bản sao lưu ở trên.` : `\n✓ Xong ${r.sites.length} site.`);
}

/**
 * Điểm vào cho app: chạy lệnh, đóng Site Registry và `close` (vd closeDb của app) — kể cả khi lỗi lạ (in câu lỗi, mã 1).
 * App: `process.exit(await runSiteCli(process.argv.slice(2), { migrateExtras, close: closeDb }))`.
 * @bizcity-role DEV
 */
export async function runSiteCli(argv: string[], o: SiteCliOptions & { close?: () => Promise<void> } = {}): Promise<number> {
  let code: number;
  try {
    code = await siteCommand(argv, o);
  } catch (err) {
    console.error((err as Error).message);
    code = 1;
  }
  // nuot-loi: đang thoát — đóng kết nối hỏng không đổi kết quả
  await closeSiteRegistry().catch(() => undefined);
  if (o.close) await o.close().catch(() => undefined);
  return code;
}
