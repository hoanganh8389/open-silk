// @bizcity-layer P module-sdk
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 03:28 PM Johnny Chu - Chu Hoàng Anh] S005-ML-2 (PHASE-005 · 50 §2, §4, §6; S004-W3-1) — chạy VÒNG ĐỜI module:
//   cài / nâng (bản cài: migration riêng của module + module_registry + onInstall / onUpgrade, theo thứ tự phụ thuộc),
//   bật / tắt theo đơn vị (tenant_modules + onEnable / onDisable; bật cần module phụ thuộc đang bật; tắt bị chặn khi module khác cần),
//   sức khoẻ (health, có giới hạn thời gian), action cho màn Phân hệ (core.module.list / enable / disable).
//   Hook phải IDEMPOTENT: cài lại cùng bản không gọi onInstall lần nữa; bật lại module đang bật vẫn gọi onEnable (hook tự an toàn).
//   Không nạp mã từ ngoài (ADR-0011 D3): app đăng ký danh sách module đã import tĩnh bằng registerModules().
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { sql } from 'kysely';
import { z } from 'zod';
import { db, type Db } from '../db/client.js';
import { runModuleMigrations } from '../db/module-db.js';
import { defineAction } from './actions.js';
import { Errors } from './errors.js';
import { dependentsOf, planModules, type LifecycleCtx, type ModuleLifecycle, type ModuleRequires } from './module-plan.js';
import { disabledModules, forgetTenantModules, gateModule, hashModuleDir, moduleDirEscapes, resetGatedModules } from './module-registry.js';

/**
 * Module chạy được vòng đời: khoá + phiên bản + (tuỳ chọn) phụ thuộc, migration, hook, thư mục mã (để băm — decideLoad so băm này lúc khởi động). ModuleDef của @bizcity/module-sdk thoả kiểu này.
 * @bizcity-role CTR RNT
 */
export interface LifecycleModule {
  manifest: { key: string; version: string; label?: string };
  requires?: ModuleRequires;
  // [2026-12-26 10:35 PM Johnny Chu - Chu Hoàng Anh] LANES 142 — một hay nhiều thư mục migration (một dãy).
  migrations?: URL | string | readonly (URL | string)[];
  /** Khung nhìn bizcity_read.* module được đọc (cấp cho mod_<khoá>_rw). */
  reads?: string[];
  lifecycle?: ModuleLifecycle;
  /** Thư mục mã của module — băm bằng hashModuleDir (cùng phép băm decideLoad dùng lúc khởi động). */
  dir?: string;
  // [2026-12-08 07:42 PM Johnny Chu - Chu Hoàng Anh] S046-4 — module bắt buộc (open-ketoan PHASE-046: app giữ core.module.* riêng chỉ vì lõi chưa có cờ này)
  /** Module bắt buộc của app (vd sổ kế toán, hệ thống): không tắt được ở đơn vị (`core.module.disable`), không gỡ được khỏi bản cài. */
  required?: boolean;
}

const registered = new Map<string, LifecycleModule>();
/**
 * App đăng ký module đã import tĩnh (một lần lúc khởi động). Khoá trùng ⇒ lỗi.
 * @bizcity-role RNT
 */
export function registerModules(mods: readonly LifecycleModule[]): void {
  for (const m of mods) {
    if (registered.has(m.manifest.key) && registered.get(m.manifest.key) !== m) throw new Error(`registerModules: module "${m.manifest.key}" đăng ký hai lần`);
    registered.set(m.manifest.key, m); gateModule(m.manifest.key); // [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — action / màn của module theo bật / tắt ở đơn vị (runAction, core.meta.*)
  }
}
/**
 * Return all modules registered at startup via `registerModules`.
 * @bizcity-role RNT
 */
export const registeredModules = (): LifecycleModule[] => [...registered.values()];
/**
 * Chỉ cho test.
 * @bizcity-role TST
 */
export function resetModules(): void { registered.clear(); resetGatedModules(); }

const ctxOf = (m: LifecycleModule, conn: Db, log: (s: string) => void): LifecycleCtx => ({ moduleKey: m.manifest.key, db: conn, log });
const dirOf = (x: URL | string): string => (x instanceof URL || x.startsWith('file:') ? fileURLToPath(x) : x);

/**
 * Options for `installModules`: installer id, code-hash function, connection string, logger, dry-run and install policy.
 * @bizcity-role CTR RNT
 */
export interface InstallOptions {
  /** Ai cài (ghi vào history). */
  by: string;
  /** Băm thư mục mã khi module không khai `dir` (bắt buộc một trong hai — không ghi băm giả: decideLoad sẽ bỏ module ở bản thật). */
  hashOf?: (m: LifecycleModule) => string;
  connectionString?: string;
  log?: (s: string) => void;
  /**
   * [2026-12-05 04:20 PM Johnny Chu - Chu Hoàng Anh] UAR-03 L-UAR-3 — chính sách cùng phiên bản khác băm: 'production' từ chối (MODULE_IMMUTABLE — đổi mã phải nâng phiên bản),
   * 'dev' ghi băm mới (rehash) như trước. Mặc định theo NODE_ENV (giống dev-loader).
   */
  policy?: 'dev' | 'production';
  // [2026-12-08 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 — `bizcity module install --dry-run`: cùng kế hoạch + cùng quyết định từng module (decideInstall), KHÔNG chạy migration / hook / ghi sổ
  /** Chỉ lập kế hoạch: `planned` nêu bước của từng module (install / reinstall / upgrade / unchanged / rehash); không ghi gì. */
  dryRun?: boolean;
}
/**
 * `blocked`: module không cài vì module nó cần (requires.modules) vừa lỗi ở lượt này — `by` là các module đó. Mỗi module bị chặn vẫn có một dòng `errors` mở đầu bằng `<khoá>: `.
 * @bizcity-role CTR RNT
 */
export interface InstallReport { /** UAR-AT-35: chỉ có khi `dryRun` — bước sẽ làm cho từng module. */ planned?: { key: string; step: InstallStep }[]; order: string[]; installed: string[]; /** UAR-AT-15: dòng đã gỡ được cài lại. */ reinstalled?: string[]; upgraded: { key: string; from: string; to: string }[]; unchanged: string[]; errors: string[]; blocked: { key: string; by: string[] }[] }

// [2026-12-05 04:20 PM Johnny Chu - Chu Hoàng Anh] UAR-03 (R-PLAT-6) — luật chọn bước cài là hàm thuần có vector (test module-lifecycle-uar); trước đây rải if trong vòng lặp.
/**
 * Step chosen for a module during install: `install`, `reinstall`, `upgrade`, `unchanged`, `rehash` or `immutable`.
 * @bizcity-role CTR RNT
 */
export type InstallStep = 'install' | 'reinstall' | 'upgrade' | 'unchanged' | 'rehash' | 'immutable';
/**
 * Chọn bước cho một module từ dòng sổ hiện có (hoặc không có), phiên bản + băm mới, chính sách.
 * @bizcity-role RNT POL
 */
export function decideInstall(row: { version: string; build_hash: string | null; status?: string } | undefined, ver: string, hash: string, policy: 'dev' | 'production'): InstallStep {
  if (!row) return 'install';
  // [2026-12-07 03:10 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-15 Q-UAR-7 — dòng đã GỠ (status 'disabled') ⇒ cài lại: về 'active', chạy onInstall lần nữa, dữ liệu cũ còn nguyên (bản / băm theo mã hiện tại).
  if (row.status === 'disabled') return 'reinstall';
  if (row.version !== ver) return 'upgrade';
  if (row.build_hash === hash) return 'unchanged';
  return policy === 'production' ? 'immutable' : 'rehash';
}

/**
 * Cài / nâng các module theo thứ tự phụ thuộc (planModules). Mỗi module: chạy migration riêng (schema `mod_<khoá>`, RLS bắt buộc — runModuleMigrations), chạy hook
 * (lần đầu: onInstall; đổi phiên bản: onUpgrade { from, to }) rồi MỚI ghi module_registry (history chỉ thêm). Cùng bản khác băm: dev ghi băm mới, production từ chối.
 * Module lỗi kế hoạch (thiếu / sai bản / vòng) không cài; module lỗi lúc chạy (băm, migration, hook, băm đổi ở production) ⇒ module cần nó (trực tiếp hay gián tiếp) bị chặn.
 * Lỗi của một module được báo trong `errors`, không ném — các module độc lập vẫn cài.
 * @bizcity-role RNT
 */
export async function installModules(mods: readonly LifecycleModule[], opts: InstallOptions): Promise<InstallReport> {
  const log = opts.log ?? (() => {});
  const policy = opts.policy ?? (process.env.NODE_ENV === 'production' ? 'production' : 'dev');
  const { order, errors } = planModules(mods);
  const rep: InstallReport = { order: order.map((m) => m.manifest.key), installed: [], reinstalled: [], upgraded: [], unchanged: [], errors: [...errors], blocked: [] };
  // [2026-12-05 04:20 PM Johnny Chu - Chu Hoàng Anh] UAR-03 L-UAR-2 — tập module hỏng ở lượt này; trước đây `continue` chỉ bỏ module lỗi, module cần nó phía sau vẫn cài.
  const failed = new Set<string>();
  const fail = (key: string, msg: string): void => { failed.add(key); rep.errors.push(`${key}: ${msg}`); };
  const msgOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));
  for (const m of order) {
    const key = m.manifest.key, ver = m.manifest.version;
    const by = Object.keys(m.requires?.modules ?? {}).filter((k) => failed.has(k));
    if (by.length) { rep.blocked.push({ key, by }); fail(key, `bị chặn — module cần nó lỗi ở lượt cài này: ${by.join(', ')} (UAR_MODULE_BLOCKED)`); continue; }
    // [2026-12-07 09:35 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-05 L-181 — băm không phủ mã ngoài thư mục (symlink thoát) ⇒ không ghi băm đó vào sổ
    const esc = m.dir ? moduleDirEscapes(m.dir) : [];
    if (esc.length) { fail(key, `mã module thoát khỏi thư mục được băm — ${esc.join("; ")} (UAR_MODULE_ESCAPE). Chép tệp vào thư mục module thay vì symlink.`); continue; }
    const hash = m.dir ? hashModuleDir(m.dir) : opts.hashOf?.(m);
    if (!hash || !/^sha256:[0-9a-f]{64}$/.test(hash)) { fail(key, 'thiếu băm thư mục mã (khai `dir` hoặc truyền hashOf) — không ghi băm giả'); continue; }
    const row = await db.selectFrom('module_registry').select(['version', 'build_hash', 'status']).where('key', '=', key).executeTakeFirst();
    const step = decideInstall(row, ver, hash, policy);
    if (step === 'immutable') { fail(key, `cùng phiên bản ${ver} nhưng mã đã đổi (băm khác bản đã cài) — production không nhận; nâng phiên bản module (MODULE_IMMUTABLE)`); continue; }
    if (opts.dryRun) { (rep.planned ??= []).push({ key, step }); continue; } // [2026-12-08 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 — dừng trước migration / hook / sổ
    if (m.migrations) {
      // [2026-11-29 04:22 PM Johnny Chu - Chu Hoàng Anh] S005-ML-2 (G-3, PHASE-004 · 40) — đi ĐƯỜNG CÓ SẴN của lõi (db/module-db.ts, ADR-0011 D4): schema mod_<khoá>,
      //   vai trò mod_<khoá>_owner / _rw, mọi bảng phải có tenant_id + RLS + FORCE + chính sách (thiếu ⇒ quay lui cả tệp), sổ `<khoá>/<tệp>`.
      //   Trước đây chạy vào public bằng runMigrations — bỏ qua lớp cách ly, khác cách ghi sổ module của open-ketoan.
      try { await runModuleMigrations(key, (Array.isArray(m.migrations) ? m.migrations : [m.migrations]).map(dirOf), { log, connectionString: opts.connectionString, reads: m.reads }); }
      catch (e) { fail(key, msgOf(e)); continue; }
    }
    const at = new Date().toISOString();
    // [2026-12-05 04:20 PM Johnny Chu - Chu Hoàng Anh] UAR-03 L-UAR-1 — hook chạy TRƯỚC khi ghi sổ: hook ném ⇒ sổ giữ nguyên ⇒ lần sau chạy lại hook (hook phải idempotent,
    //   PHASE-005 · 50). Trước đây ghi sổ trước ⇒ hook lỗi để lại "đã cài" giả và không bao giờ chạy lại.
    try {
      if (step === 'install') {
        await m.lifecycle?.onInstall?.(ctxOf(m, db, log));
        await db.insertInto('module_registry').values({ key, kind: 'module', version: ver, build_hash: hash, history: JSON.stringify([{ at, by: opts.by, action: 'install', to: ver }]) }).execute();
        rep.installed.push(key);
      } else if (step === 'reinstall') {
        // [2026-12-07 03:10 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-15 Q-UAR-7 — cài lại module đã gỡ: hook trước, sổ sau (như install)
        await m.lifecycle?.onInstall?.(ctxOf(m, db, log));
        await sql`UPDATE module_registry SET status = 'active', version = ${ver}, build_hash = ${hash}, updated_at = now(),
          history = history || ${JSON.stringify([{ at, by: opts.by, action: 'reinstall', from: row!.version, to: ver }])}::jsonb WHERE key = ${key}`.execute(db);
        rep.reinstalled!.push(key);
      } else if (step === 'upgrade') {
        const from = row!.version;
        await m.lifecycle?.onUpgrade?.(ctxOf(m, db, log), { from, to: ver });
        await sql`UPDATE module_registry SET version = ${ver}, build_hash = ${hash}, updated_at = now(),
          history = history || ${JSON.stringify([{ at, by: opts.by, action: 'upgrade', from, to: ver }])}::jsonb WHERE key = ${key}`.execute(db);
        rep.upgraded.push({ key, from, to: ver });
      } else {
        if (step === 'rehash') await sql`UPDATE module_registry SET build_hash = ${hash}, updated_at = now(),
          history = history || ${JSON.stringify([{ at, by: opts.by, action: 'rehash' }])}::jsonb WHERE key = ${key}`.execute(db);
        rep.unchanged.push(key);
      }
    } catch (e) { fail(key, `hook vòng đời lỗi — sổ chưa ghi, lần cài sau chạy lại hook: ${msgOf(e)}`); }
  }
  return rep;
}

// [2026-12-07 03:10 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-15 Q-UAR-7 (ADR-0012 §6, chủ duyệt 2026-12-07) — GỠ MỀM: không DROP schema / bảng / vai / dữ liệu; không có purge ở lõi.
/**
 * Result of `uninstallModules`: modules uninstalled, already uninstalled, blocked by dependants (with the blockers) and errors.
 * @bizcity-role CTR RNT
 */
export interface UninstallReport {
  uninstalled: string[];
  /** Đã gỡ từ trước ⇒ không làm gì (gỡ lại an toàn). */
  unchanged: string[];
  /** Module đang cài khác cần nó (requires.modules) và không gỡ cùng lượt ⇒ không gỡ. */
  blocked: { key: string; by: string[] }[];
  errors: string[];
  /** Số đơn vị đang BẬT module lúc gỡ (chỉ báo — gỡ không đòi tắt trước, R-GATE-9). */
  enabledTenants: Record<string, number>;
  /** UAR-AT-35: chỉ có khi `dryRun` — module sẽ gỡ (theo thứ tự). */
  planned?: string[];
}
/**
 * Gỡ các module `keys` khỏi bản cài. `mods` = mọi module có trong mã (để biết ai cần ai). Thứ tự: module cần nó gỡ trước.
 * Mỗi module: chưa cài ⇒ lỗi; đã gỡ ⇒ unchanged; module ĐANG CÀI khác cần nó mà không gỡ cùng lượt ⇒ blocked (nêu tên);
 * onUninstall (ném ⇒ sổ giữ nguyên) rồi ghi `status = 'disabled'` + history. Lần start sau Runner không nạp module (decideLoad), mọi mặt ẩn nó (L-179).
 * Chạy bằng vai migration như installModules, không chạy lúc start. Không ném — lỗi nằm trong `errors`.
 * @bizcity-role RNT
 */
export async function uninstallModules(mods: readonly LifecycleModule[], keys: readonly string[], opts: { by: string; log?: (s: string) => void; /** UAR-AT-35: chỉ lập kế hoạch, không chạy hook / ghi sổ. */ dryRun?: boolean }): Promise<UninstallReport> {
  const log = opts.log ?? (() => {});
  const rep: UninstallReport = { uninstalled: [], unchanged: [], blocked: [], errors: [], enabledTenants: {} };
  const want = new Set(keys);
  const byKey = new Map(mods.map((m) => [m.manifest.key, m]));
  for (const k of want) if (!byKey.has(k)) rep.errors.push(`${k}: không có trong mã — không biết module nào cần nó, không gỡ`);
  const rows = new Map((await db.selectFrom('module_registry').select(['key', 'version', 'status']).execute()).map((r) => [r.key, r]));
  const active = (k: string) => rows.get(k)?.status === 'active' || rows.get(k)?.status === 'installed';
  // thứ tự theo kế hoạch của CẢ bộ mã (lập kế hoạch riêng tập gỡ sẽ báo thiếu phụ thuộc và bỏ module), đảo ngược: module cần nó gỡ trước
  const planned = planModules(mods).order.filter((m) => want.has(m.manifest.key));
  const order = [...planned, ...mods.filter((m) => want.has(m.manifest.key) && !planned.includes(m))]; // module lỗi kế hoạch vẫn gỡ được
  for (const m of [...order].reverse()) {
    const key = m.manifest.key;
    const row = rows.get(key);
    if (!row) { rep.errors.push(`${key}: chưa cài — không có gì để gỡ`); continue; }
    if (row.status === 'disabled') { rep.unchanged.push(key); continue; }
    const by = dependentsOf(key, mods.filter((x) => active(x.manifest.key))); // module gỡ trước trong lượt này đã thành 'disabled' ⇒ không còn chặn
    if (m.required) { rep.errors.push(`${key}: module bắt buộc của app — không gỡ được (UAR_MODULE_REQUIRED)`); continue; } // [2026-12-08 07:42 PM Johnny Chu - Chu Hoàng Anh] S046-4 — module bắt buộc
    if (by.length) { rep.blocked.push({ key, by }); rep.errors.push(`${key}: ${by.join(', ')} đang cài và cần nó — gỡ các module đó trước hoặc cùng lượt (UAR_MODULE_BLOCKED)`); continue; }
    if (opts.dryRun) { rows.set(key, { ...row, status: 'disabled' }); (rep.planned ??= []).push(key); continue; } // [2026-12-08 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 — như gỡ thật (module sau không còn bị nó chặn), không ghi
    try {
      await m.lifecycle?.onUninstall?.(ctxOf(m, db, log));
      const at = new Date().toISOString();
      await sql`UPDATE module_registry SET status = 'disabled', updated_at = now(),
        history = history || ${JSON.stringify([{ at, by: opts.by, action: 'uninstall', from: row.version }])}::jsonb WHERE key = ${key}`.execute(db);
      rows.set(key, { ...row, status: 'disabled' });
      rep.uninstalled.push(key);
      rep.enabledTenants[key] = Number((await sql<{ n: string }>`SELECT count(*) AS n FROM tenants t WHERE NOT EXISTS
        (SELECT 1 FROM tenant_modules x WHERE x.tenant_id = t.id AND x.module_key = ${key} AND x.enabled = false)`.execute(db)).rows[0]?.n ?? 0);
    } catch (e) { rep.errors.push(`${key}: hook gỡ lỗi — sổ chưa ghi, lần gỡ sau chạy lại hook: ${e instanceof Error ? e.message : String(e)}`); }
  }
  return rep;
}

/**
 * Băm cho module không có thư mục (test / module ảo): sha256 của khoá@phiên bản. CHỈ dùng khi không có mã trên đĩa.
 * @bizcity-role RNT FND
 */
export const hashOfIdentity = (m: LifecycleModule): string => `sha256:${createHash('sha256').update(`${m.manifest.key}@${m.manifest.version}`).digest('hex')}`;

/**
 * Bật / tắt module cho đơn vị (tenant_modules; không có dòng = bật). Bật: mọi module trong requires.modules phải đang bật ở đơn vị.
 * Tắt: module đang bật khác cần nó ⇒ chặn, nêu tên (đặc tả 50 §4). Gọi onEnable / onDisable sau khi ghi (tắt KHÔNG xoá dữ liệu).
 * @bizcity-role RNT GRD
 */
export async function setModuleEnabled(trx: Db, input: { tenantId: string; key: string; enabled: boolean; by: string; reason?: string }, mods: readonly LifecycleModule[] = registeredModules(), after?: { afterCommit(fn: () => void | Promise<void>): void }): Promise<void> { // [2026-12-02 08:48 PM Johnny Chu - Chu Hoàng Anh] S006-C2-3 — `after` (ctx của action) ⇒ xoá đệm phân hệ tắt lại SAU commit (trước: chỉ xoá trong giao dịch — cùng loại lỗi S006-C1-4); dấu đặt cuối dòng để không xê dòng sổ nợ kiem-bao-mat
  const m = mods.find((x) => x.manifest.key === input.key);
  if (!m) throw Errors.notFound(`module ${input.key}`);
  const off = await disabledModules(input.tenantId, trx);
  if (input.enabled) {
    const thieu = Object.keys(m.requires?.modules ?? {}).filter((k) => off.has(k) || !mods.some((x) => x.manifest.key === k));
    if (thieu.length) throw Errors.validation(`Không bật được ${input.key}: cần bật trước ${thieu.join(', ')}`);
  } else {
    if (m.required) throw Errors.validation(`Không tắt được ${input.key}: module bắt buộc của app`); // [2026-12-08 07:42 PM Johnny Chu - Chu Hoàng Anh] S046-4 — module bắt buộc
    const can = dependentsOf(input.key, mods.filter((x) => !off.has(x.manifest.key)));
    if (can.length) throw Errors.validation(`Không tắt được ${input.key}: ${can.join(', ')} đang bật và cần nó — tắt các module đó trước`);
  }
  await sql`INSERT INTO tenant_modules (tenant_id, module_key, enabled, changed_by, reason) VALUES (${input.tenantId}, ${input.key}, ${input.enabled}, ${input.by}, ${input.reason ?? null})
    ON CONFLICT (tenant_id, module_key) DO UPDATE SET enabled = EXCLUDED.enabled, changed_at = now(), changed_by = EXCLUDED.changed_by, reason = EXCLUDED.reason`.execute(trx);
  forgetTenantModules(input.tenantId, after);
  const hook = input.enabled ? m.lifecycle?.onEnable : m.lifecycle?.onDisable;
  await hook?.(ctxOf(m, trx, () => {}), input.tenantId);
}

/**
 * Sức khoẻ từng module (health): quá `timeoutMs` hoặc lỗi ⇒ { ok: false, detail }. Module không khai health ⇒ không có dòng.
 * @bizcity-role TRS RNT
 */
export async function moduleHealth(mods: readonly LifecycleModule[] = registeredModules(), timeoutMs = 3000): Promise<Record<string, { ok: boolean; detail?: string }>> {
  const out: Record<string, { ok: boolean; detail?: string }> = {};
  await Promise.all(mods.filter((m) => m.lifecycle?.health).map(async (m) => {
    let t: NodeJS.Timeout | undefined;
    try {
      out[m.manifest.key] = await Promise.race([
        Promise.resolve(m.lifecycle!.health!(ctxOf(m, db, () => {}))),
        new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error(`quá ${timeoutMs} ms`)), timeoutMs); }),
      ]);
    } catch (e) { out[m.manifest.key] = { ok: false, detail: e instanceof Error ? e.message : String(e) }; } finally { if (t) clearTimeout(t); }
  }));
  return out;
}

// ── Màn Phân hệ (đặc tả 50 §6): đọc trạng thái + bật / tắt theo đơn vị ─────────────────
// [2026-12-08 07:42 PM Johnny Chu - Chu Hoàng Anh] S046-4 — `required`: màn Phân hệ khoá công tắc của module bắt buộc
const ModuleRow = z.object({
  key: z.string(), label: z.string(), version: z.string(), installed: z.string().nullable(), registryStatus: z.string().nullable(),
  enabled: z.boolean(), required: z.boolean(), requires: z.record(z.string(), z.string()), requiredBy: z.array(z.string()), health: z.object({ ok: z.boolean(), detail: z.string().optional() }).nullable(),
});
/**
 * Action `core.module.list` (`GET /api/v1/modules`) listing registered modules with installed version, registry status and whether each is enabled for the tenant.
 * @bizcity-role RNT TRS
 */
export const moduleListAction = defineAction({
  id: 'core.module.list', title: 'Phân hệ', permission: 'conformance:read', effect: 'read', idempotency: 'natural',
  input: z.object({}), output: z.object({ modules: z.array(ModuleRow) }), expose: { http: { method: 'GET', path: '/api/v1/modules' }, mcp: true, ai: 'read' },
  async handler(ctx) {
    const mods = registeredModules();
    const reg = new Map((await ctx.data.tx.selectFrom('module_registry').select(['key', 'version', 'status']).execute()).map((r) => [r.key, r]));
    const off = await disabledModules(ctx.tenant.id, ctx.data.tx);
    const health = await moduleHealth(mods);
    const on = mods.filter((m) => !off.has(m.manifest.key));
    return { modules: mods.map((m) => ({
      key: m.manifest.key, label: m.manifest.label ?? m.manifest.key, version: m.manifest.version,
      installed: reg.get(m.manifest.key)?.version ?? null, registryStatus: reg.get(m.manifest.key)?.status ?? null,
      enabled: !off.has(m.manifest.key), required: m.required === true, requires: m.requires?.modules ?? {}, requiredBy: dependentsOf(m.manifest.key, on), health: health[m.manifest.key] ?? null,
    })).sort((a, b) => a.key.localeCompare(b.key)) };
  },
});
const Toggle = z.object({ key: z.string().regex(/^[a-z][a-z0-9-]*$/), reason: z.string().trim().min(3).max(500) });
const toggle = (enabled: boolean) => defineAction({
  id: enabled ? 'core.module.enable' : 'core.module.disable', title: enabled ? 'Bật phân hệ' : 'Tắt phân hệ', permission: 'settings:write',
  effect: 'write', idempotency: 'natural', sideEffects: ['settings'], input: Toggle, output: z.object({ key: z.string(), enabled: z.boolean() }),
  // [2026-12-05 04:40 PM Johnny Chu - Chu Hoàng Anh] UAR-03 — SEC-6: trợ lý chỉ ĐỀ XUẤT bật / tắt phân hệ (người duyệt), không tự đổi
  expose: { http: { method: 'POST', path: `/api/v1/modules/:key/${enabled ? 'enable' : 'disable'}` }, mcp: true, ai: 'propose' },
  async handler(ctx, { key, reason }) {
    // [2026-12-02 08:48 PM Johnny Chu - Chu Hoàng Anh] S006-C2-3 — truyền ctx ⇒ xoá đệm lại sau commit
    await setModuleEnabled(ctx.data.tx, { tenantId: ctx.tenant.id, key, enabled, by: ctx.actor.id, reason }, registeredModules(), ctx);
    return { key, enabled };
  },
});
/**
 * Action `core.module.enable` (`POST /api/v1/modules/:key/enable`) turning a module on for the current tenant; AI may only propose it.
 * @bizcity-role RNT
 */
export const moduleEnableAction = toggle(true);
/**
 * Action `core.module.disable` (`POST /api/v1/modules/:key/disable`) turning a module off for the current tenant; AI may only propose it.
 * @bizcity-role RNT
 */
export const moduleDisableAction = toggle(false);
/**
 * Action của màn Phân hệ — app gắn cùng action lõi khác (mountActions).
 * @bizcity-role RNT
 */
export const MODULE_ACTIONS = [moduleListAction, moduleEnableAction, moduleDisableAction];
