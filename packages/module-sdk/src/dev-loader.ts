// @bizcity-layer P module-sdk
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-11 11:39 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-04 08:18 PM Johnny Chu - Chu Hoàng Anh] DX-LOADER — bộ nạp module "drop-in" KHI DEV, một chỗ cho mọi app (PHASE-005 · 50 §7, chủ chốt 2026-12-04):
//   gom hai bản modules.mjs của personal-assets + minimal-app. Hành vi giữ nguyên (L-3): chỉ thư mục có trong lock, chỉ từ `dir`, băm khớp TRƯỚC khi import,
//   module nhận SDK công khai; install cần người duyệt, dry-run không ghi; chặn khi NODE_ENV=production (L-4). Lõi không đổi (L-5).
/**
 *   import { createDropInLoader } from '@bizcity/module-sdk/dev-loader';      // KHÔNG xuất từ '@bizcity/module-sdk' (mặt tiền của module — L-1)
 *   const L = createDropInLoader({ dir: './modules', lockFile: './modules.lock.json' });
 *   L.inspect('insurance', appActionIds)                          // = inspectModuleDir + ngữ cảnh từ lock; chỉ đọc tệp
 *   L.install('insurance', { by: 'Tên người duyệt', appActionIds, dryRun })   // ghi MỘT dòng lock: id, key, version, băm mã, ai, khi nào
 *   const { loaded, skipped } = await L.load({ log })             // → registerModules(loaded) + installModules(loaded) của lõi
 */
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { hashModuleDir, moduleDirEscapes } from '@bizcity/platform/core/module-registry';
import { Errors } from '@bizcity/platform/core/errors';
import { defineAction } from '@bizcity/platform/core/actions';
import { defineEntity, field } from '@bizcity/platform/entity/entity';
import { defineScreen } from '@bizcity/platform/entity/screen';
import { z } from 'zod';
import { defineModule, type ModuleDef } from './index.js';
import { ENTRY_FILE, MANIFEST_FILE, inspectModuleDir, type InspectReport } from './discover.js';

/**
 * Một dòng của sổ cài (modules.lock.json). Khuôn giữ nguyên như hai app mẫu đã ghi (L-3).
 * @bizcity-role DEV
 */
export interface DropInLockEntry {
  key: string; id: string; version: string; dir: string; hash: string;
  installedBy: string; installedAt: string; migrations?: string[];
  previous?: { version: string; hash: string };
}
/**
 * Content of `modules.lock.json`: the drop-in modules a person approved, each with its code hash.
 * @bizcity-role DEV
 */
export interface DropInLock { modules: DropInLockEntry[]; [k: string]: unknown }
/**
 * Module đã nạp: định nghĩa (defineModule) + thư mục + dòng lock — đưa thẳng cho registerModules / installModules của lõi.
 * @bizcity-role DEV RNT
 */
export type LoadedDropIn = ModuleDef & { dir: string; lock: DropInLockEntry };
/**
 * Outcome of installing a drop-in module: the inspection report, and whether the lock was written, only planned (dry run) or already up to date.
 * @bizcity-role DEV
 */
export interface InstallResult {
  report: InspectReport;
  /** 'written' = đã ghi lock; 'dry-run' = chỉ kế hoạch; 'unchanged' = cùng bản + cùng băm đã cài. */
  outcome: 'written' | 'dry-run' | 'unchanged';
  entry?: DropInLockEntry;
}

/**
 * SDK công khai đưa cho mỗi module (`export default (sdk) => defineModule(…)`): module không import gì từ lõi.
 * @bizcity-role RNT
 */
export const DROP_IN_SDK = Object.freeze({ defineEntity, field, defineScreen, defineModule, defineAction, z, Errors });

/** L-4: bộ nạp thư mục thả chỉ dùng khi dev. Production nạp module đã khai trong mã đã build (ADR-0011 D3). */
function assertDev(what: string): void {
  if (process.env.NODE_ENV === 'production') {
    throw Errors.forbidden(`${what}: bộ nạp module drop-in chỉ dùng khi dev (NODE_ENV=production). Production cài module đã khai trong mã đã build qua installModules của lõi — không nạp từ thư mục thả.`);
  }
}

/**
 * Create a loader for drop-in modules during development. Only folders listed in the lock are loaded, and only when their code hash matches; it refuses to run when `NODE_ENV=production`.
 * @bizcity-role DEV RNT
 */
export function createDropInLoader(opts: { dir: string; lockFile: string }) {
  const dir = path.resolve(opts.dir);
  const lockFile = path.resolve(opts.lockFile);

  const readLock = (): DropInLock => (existsSync(lockFile) ? JSON.parse(readFileSync(lockFile, 'utf8')) as DropInLock : { modules: [] });
  const writeLock = (lock: DropInLock): void =>
    writeFileSync(lockFile, `${JSON.stringify({ ...lock, modules: [...lock.modules].sort((a, b) => a.key.localeCompare(b.key)) }, null, 2)}\n`);
  /** Thư mục con của `dir` (bỏ tệp và thư mục ẩn). */
  const folders = (): string[] => (existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => path.join(dir, e.name))
    : []);
  const inside = (p: string): boolean => { const r = realpathSync(p); const root = realpathSync(dir); return r.startsWith(root + path.sep); };
  const manifestOf = (e: DropInLockEntry): { actions?: string[]; permissions?: { key: string }[] } => {
    try { return JSON.parse(readFileSync(path.join(dir, e.dir, MANIFEST_FILE), 'utf8')); } catch { return {}; } // nuot-loi: module khác hỏng manifest ⇒ không góp mã đã chiếm, chính nó sẽ bị báo khi khám
  };

  /** Khám một thư mục (theo khoá = tên thư mục, hoặc đường dẫn). Chỉ đọc tệp. Ngữ cảnh: đã cài = lock; đã chiếm = action của app + của module KHÁC trong lock. */
  function inspect(keyOrDir: string, appActionIds: Iterable<string> = []): InspectReport {
    const target = path.isAbsolute(keyOrDir) || keyOrDir.includes('/') || keyOrDir.includes('\\') ? path.resolve(keyOrDir) : path.join(dir, keyOrDir);
    const lock = readLock();
    const others = lock.modules.filter((m) => m.key !== path.basename(target));
    return inspectModuleDir(target, {
      root: dir,
      installed: lock.modules.map(({ id, key, version }) => ({ id, key, version })),
      takenActions: [...appActionIds, ...others.flatMap((m) => manifestOf(m).actions ?? [])],
      takenPermissions: others.flatMap((m) => (manifestOf(m).permissions ?? []).map((p) => p.key)),
    });
  }

  /** Ghi module vào lock sau khi khám đạt. Cần người duyệt (`by`); dryRun không ghi gì; cùng bản + cùng băm ⇒ không ghi lại. */
  function install(key: string, o: { by?: string; appActionIds?: Iterable<string>; dryRun?: boolean; now?: Date } = {}): InstallResult {
    assertDev('install');
    const report = inspect(key, o.appActionIds);
    if (!report.ok) throw Errors.validation(`${key}: không cài được — ${report.errors.join('; ')}`, { errors: report.errors });
    if (report.manifest!.key !== key) throw Errors.validation(`thư mục "${key}" chứa module khoá "${report.manifest!.key}" — đổi tên thư mục cho khớp khoá`);
    if (o.dryRun) return { report, outcome: 'dry-run' };
    const by = o.by?.trim();
    if (!by) throw Errors.validation('cài module cần tên người đã xem và duyệt mã (by / --by "<tên>")');
    const lock = readLock();
    const prev = lock.modules.find((x) => x.key === key);
    if (prev && prev.hash === report.hash && prev.version === report.manifest!.version) return { report, outcome: 'unchanged', entry: prev };
    const entry: DropInLockEntry = { key, id: report.manifest!.id, version: report.manifest!.version, dir: key, hash: report.hash!,
      installedBy: by, installedAt: (o.now ?? new Date()).toISOString(), migrations: report.plan?.migrations ?? [],
      ...(prev ? { previous: { version: prev.version, hash: prev.hash } } : {}) };
    lock.modules = [...lock.modules.filter((x) => x.key !== key), entry];
    writeLock(lock);
    return { report, outcome: 'written', entry };
  }

  /** Nạp các module trong lock. Băm khớp TRƯỚC khi import; lệch / hỏng ⇒ bỏ qua module đó kèm lý do, không ném (app vẫn chạy). */
  async function load(o: { log?: (line: string) => void } = {}): Promise<{ loaded: LoadedDropIn[]; skipped: { key: string; reason: string }[] }> {
    assertDev('load');
    const log = o.log ?? (() => {});
    const loaded: LoadedDropIn[] = []; const skipped: { key: string; reason: string }[] = [];
    for (const e of readLock().modules) {
      const mdir = path.join(dir, e.dir);
      const skip = (reason: string) => { skipped.push({ key: e.key, reason }); log(`module ${e.key}: SKIPPED — ${reason}`); };
      if (!existsSync(mdir)) { skip(`folder ${e.dir} is gone — put it back or remove the lock entry`); continue; }
      if (!inside(mdir)) { skip(`folder ${e.dir} resolves outside ${dir}`); continue; }
      // [2026-12-07 09:50 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-05 L-181 — symlink trỏ ra ngoài thư mục module (vd index.mjs → ../../ngoài.mjs) không nằm trong băm ⇒ không nạp
      const esc = moduleDirEscapes(mdir, dir);
      if (esc.length) { skip(`code reaches outside the module folder — ${esc.join("; ")} (UAR_MODULE_ESCAPE); copy the files in instead of linking them`); continue; }
      const hash = hashModuleDir(mdir);
      if (hash !== e.hash) { skip(`code changed since install (hash ${hash.slice(7, 19)} ≠ ${e.hash.slice(7, 19)}) — review it, then run "modules install ${e.key}" again`); continue; }
      try {
        const entry = (await import(pathToFileURL(path.join(mdir, ENTRY_FILE)).href) as { default?: unknown }).default;
        if (typeof entry !== 'function') { skip(`${ENTRY_FILE} must export default (sdk) => defineModule({ … })`); continue; }
        const def = (entry as (sdk: typeof DROP_IN_SDK) => ModuleDef)(DROP_IN_SDK);
        if (def?.manifest?.key !== e.key || def.manifest.version !== e.version) { skip(`${ENTRY_FILE} declares ${def?.manifest?.key}@${def?.manifest?.version}, lock says ${e.key}@${e.version}`); continue; }
        loaded.push({ ...def, dir: mdir, lock: e });
        log(`module ${e.key}@${e.version}: loaded`);
      } catch (err) { skip(`load failed: ${(err as Error).message}`); }
    }
    return { loaded, skipped };
  }

  return { dir, lockFile, readLock, writeLock, folders, inspect, install, load };
}
/**
 * The drop-in module loader returned by `createDropInLoader`: inspect, install and load modules from a folder during development.
 * @bizcity-role DEV RNT
 */
export type DropInLoader = ReturnType<typeof createDropInLoader>;
