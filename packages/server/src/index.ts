// @bizcity-layer S server
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-11 11:39 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 05:05 PM Johnny Chu - Chu Hoàng Anh] UAR-01 (S004-W3-1, ADR-0012, docs/uar/20 §4–§5) — @bizcity/server: lối vào DUY NHẤT để chạy app trên lõi.
//   Lắp từ mảnh lõi đã có (mountActions, request-context, error handler, authPlugin, planModules, registerModules, readRegistry / decideLoad, pendingMigrations,
//   core.meta.*), không viết lại engine. App không còn tự dựng Fastify, health, thứ tự shutdown.
//   Luật: start KHÔNG migrate, KHÔNG cài module (thao tác riêng, vai riêng); config được kiểm TRƯỚC khi nạp phần lõi có side effect lúc import (env, pool).
/**
 *   import { createServer } from '@bizcity/server';
 *   const server = await createServer({ modules, actions, migrations: [{ name: 'my-app', dir: '…/migrations' }] });
 *   await server.start({ port: 4100 });          // listen; trạng thái READY / DEGRADED; GET /api/v1/system/health(/ready)
 *   …
 *   await server.close();                        // DRAINING → đóng HTTP → đóng pool → STOPPED
 */
import type { FastifyInstance } from 'fastify';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { UarError } from './errors.js';
import { computeLock, verifyLock, type AppLock } from './lock.js';
import { genReqId, registerObservability } from './observability.js';
import type { AppLoop } from './lease.js';
import type { InstallOptions, InstallReport, UninstallReport } from '@bizcity/platform/core/module-lifecycle';
import { acceptsTraffic, decideInstance, type InstanceEvent, type InstanceState } from './state.js';
import { egressConfig, installEgressGuard, type EgressConfig, type EgressMode } from '@bizcity/platform/core/egress';

export { UarError, type UarCode } from './errors.js';
export { computeLock, verifyLock, lockDigest, canonicalJson, type AppLock, type LockInput } from './lock.js';
// [2026-12-10 11:51 PM Johnny Chu - Chu Hoàng Anh] UAR-06a (AT-32)
export { INSTANCE_EXPORT_FORMAT, instanceArtifact, localInstancePgTools, type InstanceArtifact, type InstanceExportManifest, type InstancePgTools, type ExportInstanceOptions, type RestoreInstanceOptions, type RestoreInstanceReport } from './instance-transfer.js';
export { genReqId, metricsTokenOk } from './observability.js';
export { leased, withLease, LEASE_CLASS, type AppLoop, type LeasePool, type LeaseResult } from './lease.js';
export { decideInstance, acceptsTraffic, type InstanceState, type InstanceEvent } from './state.js';
// [2026-12-07 06:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-21 — module gửi ra ngoài bằng socket riêng (không fetch / http) gọi assertEgress trước khi gửi
export { assertEgress, egressMode, egressStats, EgressConfigError, EgressNeutralizedError, type EgressKind, type EgressMode } from '@bizcity/platform/core/egress';

/**
 * Module chạy trên Runner — ModuleDef của `@bizcity/module-sdk` thoả kiểu này.
 * @bizcity-role RNT CTR
 */
export interface ServerModule {
  manifest: { key: string; version: string; label?: string };
  requires?: { core?: string; modules?: Record<string, string> };
  actions?: readonly unknown[];
  lifecycle?: { health?: (ctx: never) => unknown };
  migrations?: URL | string;
  dir?: string;
}

/**
 * Options for `createServer`: statically imported modules, extra actions, app migration sources, an extension hook, the profile, the artifact root and the logger.
 * @bizcity-role RNT CTR
 */
export interface CreateServerOptions {
  /** Module đã import TĨNH (không quét thư mục). Đã cài bằng thao tác riêng (`installModules`) — start chỉ kiểm, không cài. */
  modules?: readonly ServerModule[];
  /** Action ngoài module (của app, hoặc action lõi app muốn mở). `core.meta.*` + `core.module.*` server tự gắn. */
  actions?: readonly unknown[];
  /** Nguồn migration của app (ngoài lõi). Readiness báo chưa sẵn sàng khi còn tệp chưa áp — start không tự áp. */
  migrations?: readonly { name: string; dir: string }[];
  /** Lối mở rộng có kiểm: route ngoài action (HMAC ingress, octet-stream…). Chạy sau khi gắn context / auth / error, trước listen. */
  extend?: (app: FastifyInstance) => void | Promise<void>;
  /** Hồ sơ: 'production' bắt băm module khớp sổ, cấm module chưa cài. Mặc định theo NODE_ENV. */
  profile?: 'production' | 'dev';
  // [2026-12-07 09:40 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-05 — gốc artifact: có ⇒ thư mục mã / migration của module (sau khi giải symlink) phải nằm trong gốc. Mặc định OPENSILK_ROOT; không có ⇒ chỉ chặn symlink thoát.
  /** Gốc artifact (thư mục đã triển khai). Module có `dir` / `migrations` ngoài gốc ⇒ production từ chối (UAR_MODULE_ESCAPE). Mặc định `OPENSILK_ROOT`. */
  root?: string;
  /** Logger của Fastify. `true` ⇒ logger của lõi (loggerOptions: service / version / commit, che dữ liệu, tệp lỗi theo ngày nếu có LOG_DIR); object ⇒ dùng nguyên; mặc định tắt. */
  logger?: boolean | object;
  // [2026-12-06 01:10 AM Johnny Chu - Chu Hoàng Anh] UAR-01b — tên dịch vụ trong log / truy vết (mặc định: id app trong lock, không thì 'app') và phiên bản app ghi đè version đọc từ package (lõi cài làm gói đọc sai chỗ).
  service?: string;
  version?: string;
  // [2026-12-06 01:10 AM Johnny Chu - Chu Hoàng Anh] UAR-01b — quan sát mọi yêu cầu (X-Request-Id, traceparent, log 'xong yêu cầu', bizcity_http_*, GET /metrics). Mặc định bật; false ⇒ app tự lo. `metricsRoute: false` bỏ riêng /metrics.
  observability?: boolean | { metricsRoute?: boolean };
  // [2026-12-06 01:10 AM Johnny Chu - Chu Hoàng Anh] UAR-01b — bật truy vết OpenTelemetry của lõi (initTracing; vô hiệu khi OTEL_SDK_DISABLED=true) và gửi nốt span khi đóng. Mặc định bật.
  tracing?: boolean;
  // [2026-12-06 01:10 AM Johnny Chu - Chu Hoàng Anh] UAR-01b — chạy runtime sự kiện của lõi (dispatcher 1 giây + đồng hồ 1 phút, từng site, SKIP LOCKED) sau khi listen; dừng và chờ việc đang chạy ở close(). Mặc định tắt: chỉ app dùng sự kiện / outbox mới bật.
  events?: boolean;
  // [2026-12-06 03:10 AM Johnny Chu - Chu Hoàng Anh] UAR-01c — vòng nền của app (thay setInterval): đăng ký vào runtime sự kiện của lõi (registerEventLoop), cần `events: true`.
  //   Vòng chưa tự claim dòng thì bọc `leased(tên, run)` để nhiều bản API không chạy trùng lượt.
  loops?: readonly AppLoop[];
  // [2026-12-05 09:10 PM Johnny Chu - Chu Hoàng Anh] UAR-02a — lockfile đã khoá (nội dung bizcity.lock.json). Có ⇒ tính lại và so: lệch ở production ⇒ UAR_LOCK_DRIFT (không chạy), ở dev ⇒ cảnh báo trong readiness.
  lock?: AppLock;
  // [2026-12-08 01:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-31 — Distribution app dựng trên (id, phiên bản, thư mục gói đã cài): vào lock tính lại lúc start để so với khối distribution đã khoá.
  distribution?: { id: string; version: string; dir?: string } | null;
  // [2026-12-06 12:37 AM Johnny Chu - Chu Hoàng Anh] UAR-05B V1 — app góp kiểm vào readiness của lõi (vd open-ketoan: trigger bảo vệ sổ còn, CSDL ghi được) thay vì tự gắn route health thứ hai
  /** Kiểm sẵn sàng riêng của app, chạy mỗi lần readiness. Kết quả nằm ở `checks['app:<name>']`; `level: 'fail'` (mặc định) ⇒ 503. */
  readinessChecks?: readonly AppReadinessCheck[];
  // [2026-12-06 12:37 AM Johnny Chu - Chu Hoàng Anh] UAR-05B V2 — app tự giữ `core.module.*` (chính sách riêng, vd module bắt buộc không tắt được) ⇒ `false`: lõi không gắn MODULE_ACTIONS
  /** Gắn action màn Phân hệ của lõi (`core.module.list / enable / disable`). Mặc định `true`; `false` khi app có bản riêng cùng mã. */
  moduleActions?: boolean;
  // [2026-12-07 Johnny Chu - Chu Hoàng Anh] ADR-0015 (UAR-AT-23) — SelfFix: lõi gắn core.repair.list / plan / apply (quyền conformance:run); `false` ⇒ không gắn
  repairActions?: boolean;
  // [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-AT-26 — 30-TUONG-THICH §2 "server tự mount core.meta.* + inspector": lõi gắn action ĐỌC của Bàn soi (`core.inspect.*`, quyền devtools:read;
  //   INSPECTOR tắt ⇒ lõi trả enabled:false). Không gắn `core.inspect.sample` (action ghi — công cụ vận hành). Thiếu ⇒ open-cake trên Runner hỏng test Bàn soi.
  /** Gắn action đọc của Bàn soi (`core.inspect.traces / trace / caches / links / pack`). Mặc định `true`; `false` khi app tự gắn route cùng đường dẫn (vd `mountCoreReads` cũ của open-cake). */
  inspectorActions?: boolean;
  // [2026-12-21 07:48 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — off by default: an app gains no route it did not ask for
  /** Mount the workspace actions (`core.workspace.*`, `core.duty.*` under `/api/v1/workspace`). Default `false`. */
  workspace?: boolean;
  // [2026-12-09 07:46 PM Johnny Chu - Chu Hoàng Anh] S045-13 H1/H2 — chủ dự án chọn: health của lõi theo khuôn BIZCITY-API-v1 (vỏ data / error); app góp trường thông tin bản cài
  /** Trường thêm vào `data` của `/system/health` và `/system/health/ready` (vd phiên bản app, chuẩn, chế độ sổ). Không chạm CSDL; gọi mỗi lần hỏi. */
  healthInfo?: () => Record<string, unknown>;
}

/**
 * Một kiểm sẵn sàng của app. `run` lỗi hoặc quá `timeoutMs` (mặc định 3000) ⇒ coi như không đạt.
 * @bizcity-role TRS
 */
export interface AppReadinessCheck {
  /** Tên dạng `<module>.<tên>` hoặc một chữ thường, duy nhất. */
  name: string;
  /** `fail` (mặc định): không đạt ⇒ readiness 503. `warn`: chỉ cảnh báo, instance DEGRADED. */
  level?: 'fail' | 'warn';
  timeoutMs?: number;
  run: () => Promise<{ ok: boolean; detail?: string }> | { ok: boolean; detail?: string };
}

/**
 * Status of a running server: instance state, start time, module versions, readiness checks, registry digest and egress mode.
 * @bizcity-role RNT TRS
 */
export interface ServerStatus {
  state: InstanceState;
  startedAt: string | null;
  modules: Record<string, string>;
  checks: Record<string, string>;
  // [2026-12-05 11:30 PM Johnny Chu - Chu Hoàng Anh] UAR-02c — digest snapshot registry của bản đã lắp (đưa vào computeLock({ registry }) để khoá).
  registry: string | null;
  // [2026-12-07 06:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-21 — `neutral` (OPENSILK_ENV=staging hoặc OPENSILK_EGRESS=neutral): thư, thông báo ngoài, giao peer, fetch / http(s) bị chặn trừ OPENSILK_EGRESS_ALLOW
  egress?: EgressMode;
}

/**
 * A server assembled by `createServer`: start it, read its status, run the readiness check, close it.
 * @bizcity-role RNT
 */
export interface ServerHandle {
  /** Fastify đã lắp — cho test (`inject`); không phải API ổn định. */
  readonly app: FastifyInstance;
  start(opts?: { port?: number; host?: string }): Promise<void>;
  status(): ServerStatus;
  /** Kiểm sẵn sàng ngay bây giờ (DB, migration, vai, module) — cùng dữ liệu với GET /api/v1/system/health/ready. */
  readiness(): Promise<{ ok: boolean; checks: Record<string, string> }>;
  close(): Promise<void>;
}

const resolveProfile = (p?: 'production' | 'dev'): 'production' | 'dev' => p ?? (process.env.NODE_ENV === 'production' ? 'production' : 'dev');

/**
 * Bước 2 (config) — chạy TRƯỚC khi nạp mã lõi đọc env lúc import. Lõi có `DATABASE_URL` mặc định (một CSDL dev cục bộ) ⇒ Runner bắt buộc khai rõ,
 * để không bao giờ chạm một CSDL ngoài ý muốn (UAR-AT-06).
 * @bizcity-role GRD RNT
 */
export function preflightConfig(source: NodeJS.ProcessEnv = process.env): void {
  const missing = ['DATABASE_URL'].filter((k) => !source[k]?.trim());
  if (missing.length) throw new UarError('UAR_CONFIG_MISSING', 'required environment variables are not set', missing,
    'Set DATABASE_URL to the database of this app. The runner never falls back to a default database.');
}

// [2026-12-10 09:15 PM Johnny Chu - Chu Hoàng Anh] L-182 — env của lõi nạp LƯỜI (không ném lúc import): mọi điểm vào kiểm cấu hình lõi ngay sau preflightConfig, sai ⇒ một mã UAR_CONFIG_MISSING nêu tên biến
async function preflightCore(): Promise<void> {
  preflightConfig();
  const { assertEnv } = await import('@bizcity/platform/config/env');
  try { assertEnv(); } catch (e) {
    if (e instanceof Error && e.name === 'EnvError') throw new UarError('UAR_CONFIG_MISSING', 'core configuration is invalid', [e.message], 'Fix the environment variables listed above.');
    throw e;
  }
}

/**
 * Lắp app trên lõi: bước 1–9 của docs/uar/20 §5 (không listen). Lỗi ⇒ UarError có mã, tài nguyên đã mở được đóng.
 * @bizcity-role RNT
 */
export async function createServer(opts: CreateServerOptions = {}): Promise<ServerHandle> {
  const profile = resolveProfile(opts.profile);
  const root = opts.root ?? process.env.OPENSILK_ROOT ?? undefined; // UAR-AT-05
  let state: InstanceState = 'CREATED';
  let startedAt: string | null = null;
  const move = (ev: InstanceEvent): void => {
    const next = decideInstance(state, ev);
    if (!next) throw new UarError('UAR_STATE', `invalid transition ${state} --${ev}-->`);
    state = next;
  };

  await preflightCore();
  // [2026-12-07 06:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-21 — trung hoà staging: đọc cấu hình TRƯỚC khi nạp mã nào có thể gửi ra ngoài; neutral ⇒ gắn chặn fetch / http(s)
  //   ở mức tiến trình ngay (module nạp sau cũng bị chặn). Không gỡ ở close(): tiến trình staging vẫn là staging.
  //   Cấu hình sai ⇒ EgressConfigError (code UAR_EGRESS_STAGING_LIVE | UAR_EGRESS_INVALID) — không mở rộng UarCode (bề mặt API của 0.8 betas).
  const egress: EgressConfig = egressConfig();
  if (egress.mode === 'neutral') installEgressGuard();
  // [2026-12-06 03:10 AM Johnny Chu - Chu Hoàng Anh] UAR-01c — vòng nền hợp lệ: tên duy nhất dạng <module>.<tên>, chu kỳ ≥ 100 ms, có `events: true`. Kiểm trước khi nạp lõi.
  validateLoops(opts);
  validateReadinessChecks(opts); // [2026-12-06 12:37 AM Johnny Chu - Chu Hoàng Anh] UAR-05B V1 — kiểm khai báo trước khi nạp lõi
  // Bước 2b — từ đây mới nạp lõi (env + pool tạo lúc import). Lỗi cấu hình của lõi (EnvError) ⇒ mã UAR.
  let core: Awaited<ReturnType<typeof loadCore>>;
  try { core = await loadCore(); } catch (e) {
    if (e instanceof Error && e.name === 'EnvError') throw new UarError('UAR_CONFIG_MISSING', 'core configuration is invalid', [e.message], 'Fix the environment variables listed above.');
    throw e;
  }
  const { Fastify, validatorCompiler, serializerCompiler, sql, db, closeDb, pendingMigrations, registerMigrationSources, PLATFORM_MIGRATIONS_DIR,
    registerRequestContext, registerErrorHandler, authPlugin, mountActions, aboutMetaAction, screensMetaAction, menuMetaAction, entitiesMetaAction,
    planModules, registerModules, MODULE_ACTIONS, moduleHealth, readRegistry, decideLoad, hashModuleDir, moduleDirEscapes } = core;

  // Bước 3 — kế hoạch module (thiếu / sai bản / vòng / trùng) ⇒ dừng, không đoán.
  const mods = [...(opts.modules ?? [])];
  const plan = planModules(mods as never);
  if (plan.errors.length) throw new UarError('UAR_MODULE_PLAN', 'module plan has errors', plan.errors, 'Fix requires / versions in the listed modules.');

  // [2026-12-05 09:10 PM Johnny Chu - Chu Hoàng Anh] UAR-02a — bước 1b: so lockfile (mã module, dấu vân migration, bản lõi) trước khi chạm sổ module.
  let lockDrift: string[] = [];
  if (opts.lock) {
    const actual = await computeLock({ app: opts.lock.app, modules: mods as never, migrations: opts.migrations, ...(opts.distribution !== undefined ? { distribution: opts.distribution } : {}) });
    lockDrift = verifyLock(opts.lock, actual);
    if (lockDrift.length && profile === 'production') {
      await closeDb().catch(() => {});
      throw new UarError('UAR_LOCK_DRIFT', 'the running code does not match bizcity.lock.json', lockDrift, 'Rebuild the lock (computeLock) from reviewed sources, or deploy the artifact that matches the lock.');
    }
  }

  // Bước 6 — module phải ĐÃ CÀI (sổ module_registry) và đúng băm ở production; start không cài.
  const registry = await readRegistry();
  const moduleState: Record<string, string> = {};
  const refused: string[] = [];
  for (const m of plan.order as ServerModule[]) {
    const key = m.manifest.key;
    if (!registry?.get(key)) { moduleState[key] = 'not installed'; refused.push(`${key}: not installed`); continue; }
    // [2026-12-07 03:20 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-15 Q-UAR-7 — module đã GỠ (status 'disabled', uninstallModules) là ý định của bản cài: không nạp, không phải lỗi
    //   ⇒ production vẫn khởi động. Trước đây trạng thái chỉ được xét khi module khai `dir` (decideLoad); module không `dir` nạp dù đã tắt ở sổ.
    const st = registry.get(key)!.status;
    if (st === 'disabled') { moduleState[key] = 'uninstalled'; continue; }
    if (st !== 'active') { moduleState[key] = `refused: status ${st}`; refused.push(`${key}: status ${st}`); continue; }
    // [2026-12-07 09:40 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-05 L-181 — mã module phải nằm trọn trong phần được băm (và trong gốc artifact nếu khai): symlink thoát / thư mục ngoài gốc
    //   ⇒ production từ chối module đó (băm + lock không phủ phần mã ấy), dev nạp kèm cảnh báo.
    // [2026-12-26 10:35 PM Johnny Chu - Chu Hoàng Anh] LANES 142 — mọi thư mục migration khai đều phải nằm trong gốc (không chỉ thư mục đầu).
    const migDirs = (Array.isArray(m.migrations) ? m.migrations : m.migrations === undefined ? [] : [m.migrations]).map((x: URL | string) => (typeof x === 'string' ? x : fileURLToPath(x)));
    const esc = [...(m.dir ? moduleDirEscapes(m.dir, root) : []), ...migDirs.flatMap((d: string) => (existsSync(d) ? moduleDirEscapes(d, root) : []))];
    const escWhy = esc.length ? `UAR_MODULE_ESCAPE ${esc.join('; ')}` : null;
    if (escWhy && profile === 'production') { moduleState[key] = `refused: ${escWhy}`; refused.push(`${key}: ${escWhy}`); continue; }
    if (m.dir) {
      const d = decideLoad(key, hashModuleDir(m.dir), registry, profile === 'production');
      const warn = [d.warning, escWhy].filter(Boolean).join('; ');
      moduleState[key] = d.load ? (warn ? `loaded (warning: ${warn})` : 'loaded') : `refused: ${d.warning ?? d.result}`;
      if (!d.load) refused.push(`${key}: ${d.warning ?? d.result}`);
    } else moduleState[key] = escWhy ? `loaded (warning: ${escWhy})` : 'loaded';
  }
  if (refused.length && profile === 'production') {
    await closeDb().catch(() => {});
    throw new UarError('UAR_MODULE_NOT_INSTALLED', 'modules are not installed, their code changed since install, or their code reaches outside the hashed folder', refused,
      'Run the module install operation (installModules) with the migration role, then start again.');
  }
  const okMods = (plan.order as ServerModule[]).filter((m) => moduleState[m.manifest.key]?.startsWith('loaded'));
  registerModules(okMods as never);
  // [2026-12-07 12:50 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-09 L-179 — module có mã nhưng không nạp ⇒ lõi coi như tắt ở mọi đơn vị: màn / menu / thực thể / tìm / snapshot không nêu nó.
  core.markModulesUnloaded((plan.order as ServerModule[]).map((m) => m.manifest.key).filter((k) => !okMods.some((m) => m.manifest.key === k)));

  // Bước 7–8 — lắp Fastify từ mảnh lõi.
  // [2026-12-06 01:10 AM Johnny Chu - Chu Hoàng Anh] UAR-01b — truy vết bật TRƯỚC khi tạo Fastify (undici gắn lúc initTracing); lỗi ở đây thì pool chưa mở thêm gì ngoài pool của lõi.
  for (const l of opts.loops ?? []) core.registerEventLoop(l); // trước start: startEventRuntime chụp danh sách vòng lúc khởi động
  if (opts.tracing !== false) core.initTracing();
  const service = opts.service ?? opts.lock?.app.id ?? 'app';
  const loggerOpt = opts.logger === true
    ? (() => { const lo = core.loggerOptions({ service, level: process.env.LOG_LEVEL ?? 'info', dir: process.env.LOG_DIR }); return opts.version && 'base' in lo && lo.base ? { ...lo, base: { ...lo.base, version: opts.version } } : lo; })()
    : (opts.logger ?? false);
  const app: FastifyInstance = Fastify({ logger: loggerOpt, genReqId, ...(opts.observability === false ? {} : { disableRequestLogging: true }) });
  // [2026-12-08 11:55 PM Johnny Chu - Chu Hoàng Anh] S046-15 — lượt D1b: SDK OpenTelemetry là phụ thuộc tuỳ chọn; thiếu gói thì truy vết tắt êm — báo một dòng cảnh báo lúc khởi động (log app, hoặc cảnh báo tiến trình khi log tắt).
  const tracingOff = opts.tracing !== false ? core.tracingSdkMissing() : null;
  if (tracingOff) { if (loggerOpt) app.log.warn({ tracing: 'off' }, tracingOff); else process.emitWarning(tracingOff, 'BizcityTracing'); }
  try {
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    registerRequestContext(app);
    registerErrorHandler(app);
    if (opts.observability !== false) registerObservability(app, core as never, { metricsRoute: typeof opts.observability === 'object' ? opts.observability.metricsRoute : undefined });
    await app.register(authPlugin);
    // [2026-12-21 10:17 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024) — an app that already mounts one of the workspace's actions itself keeps its own (core.task.escalate existed before the workspace)
    const own = new Set([...(opts.actions ?? []), ...okMods.flatMap((m) => m.actions ?? [])].map((a) => (a as { id: string }).id));
    const actions = [aboutMetaAction, screensMetaAction, menuMetaAction, entitiesMetaAction, core.registryMetaAction, ...(opts.moduleActions === false ? [] : MODULE_ACTIONS), ...(opts.repairActions === false ? [] : core.REPAIR_ACTIONS),
      ...(opts.inspectorActions === false ? [] : core.INSPECTOR_ACTIONS.filter((a: { effect: string }) => a.effect === 'read')),
      ...(opts.workspace ? (await import('@bizcity/platform/entity/workspace')).WORKSPACE_ACTIONS.filter((a) => !own.has(a.id)) : []),
      ...(opts.actions ?? []), ...okMods.flatMap((m) => m.actions ?? [])];
    mountActions(app, actions as never);
  } catch (e) { await app.close().catch(() => {}); await closeDb().catch(() => {}); throw e; }

  const sources = [{ name: 'core', dir: PLATFORM_MIGRATIONS_DIR }, ...(opts.migrations ?? [])];
  // [2026-12-06 02:10 AM Johnny Chu - Chu Hoàng Anh] L-169 — chẩn đoán L1 của lõi (core.trust.summary…) phải kiểm ĐÚNG nguồn migration mà app này chạy, không phải thư mục mặc định của lõi
  registerMigrationSources(sources);
  let lastChecks: Record<string, string> = {};
  let registryFindings: string[] = []; // UAR-AT-08 — điền ở bước 7 (sau extend)
  async function readiness(): Promise<{ ok: boolean; checks: Record<string, string> }> {
    const checks: Record<string, string> = {};
    try {
      const r = (await sql<{ rolsuper: boolean; rolbypassrls: boolean; rolcreaterole: boolean; role: string }>`SELECT r.rolsuper, r.rolbypassrls, r.rolcreaterole, current_user AS role
        FROM pg_roles r WHERE r.rolname = current_user`.execute(db)).rows[0];
      checks.database = 'pass';
      const priv = r && [r.rolsuper && 'superuser', r.rolbypassrls && 'bypassrls', r.rolcreaterole && 'createrole'].filter(Boolean);
      checks.role = !priv?.length ? 'pass' : `${profile === 'production' ? 'fail' : 'warn'}: UAR_ROLE_PRIVILEGED role ${r!.role} is ${priv.join(', ')} — set DB_SET_ROLE to a non-privileged role`;
      // [2026-12-06 05:10 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-17 — vai runtime còn quyền DDL (chủ bảng / CREATE trên schema / CREATEDB) hoặc vai ĐĂNG NHẬP đặc quyền
      //   (SET ROLE xuống vẫn RESET ROLE lên lại được) trước đây không bị báo. Chỉ cảnh báo (mặc định cho phép, báo khi sai) — app cũ chạy bằng chủ bảng không bị chặn deploy.
      if (r && !priv?.length) {
        const d = (await sql<{ owns: string | null; creates: string | null; createdb: boolean; sess: string; sess_priv: boolean }>`SELECT
            (SELECT n.nspname || '.' || c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE c.relkind IN ('r', 'p', 'v', 'm', 'S') AND left(n.nspname, 3) <> 'pg_' AND n.nspname <> 'information_schema'
                AND pg_has_role(current_user, c.relowner, 'USAGE') ORDER BY 1 LIMIT 1) AS owns,
            (SELECT n.nspname FROM pg_namespace n WHERE left(n.nspname, 3) <> 'pg_' AND n.nspname <> 'information_schema'
                AND has_schema_privilege(current_user, n.oid, 'CREATE') ORDER BY 1 LIMIT 1) AS creates,
            (SELECT rolcreatedb FROM pg_roles WHERE rolname = current_user) AS createdb,
            session_user AS sess,
            (SELECT rolsuper OR rolbypassrls OR rolcreaterole FROM pg_roles WHERE rolname = session_user) AS sess_priv`.execute(db)).rows[0];
        const ddlRights = d ? [d.owns && `owns ${d.owns}`, d.creates && `CREATE on schema ${d.creates}`, d.createdb && 'CREATEDB'].filter(Boolean) : [];
        const issues = [
          ddlRights.length > 0 && `UAR_ROLE_DDL role ${r.role} can change the schema (${ddlRights.join(', ')}) — run migrations with a separate owner role and grant the runtime role DML only`,
          // vai đăng nhập: chỉ production — test / CI cố ý đăng nhập quản trị rồi DB_SET_ROLE xuống (freshDb của @bizcity/testing)
          profile === 'production' && d && d.sess !== r.role && d.sess_priv && `UAR_ROLE_PRIVILEGED login role ${d.sess} is privileged — RESET ROLE leaves ${r.role}; log in as a non-privileged role`,
        ].filter(Boolean);
        if (issues.length) checks.role = `warn: ${issues.join('; ')}`;
      }
    } catch (e) { checks.database = `fail: ${(e as { code?: string }).code ?? (e as Error).message}`; }
    if (checks.database === 'pass') {
      try {
        const pending = await pendingMigrations(undefined, { sources });
        checks.schema = pending.length ? `fail: UAR_SCHEMA_PENDING ${pending.length} migration(s) not applied (${pending.slice(0, 3).join(', ')}${pending.length > 3 ? ', …' : ''}) — run the migrate operation` : 'pass';
      } catch (e) { checks.schema = `fail: ${(e as { code?: string }).code ?? (e as Error).message}`; }
    }
    if (egress.mode === 'neutral') checks.egress = `pass: neutral${egress.staging ? ' (staging)' : ''} — outbound mail, notifications, peer deliveries and HTTP are blocked; allowed: ${egress.allow.join(', ') || 'none'}`;
    if (opts.lock) checks.lock = lockDrift.length ? `warn: UAR_LOCK_DRIFT ${lockDrift.join('; ')}` : 'pass';
    checks.modules = refused.length ? `warn: ${refused.join('; ')}` : 'pass';
    if (registryFindings.length) checks.registry = `warn: ${registryFindings.join('; ')}`; // UAR-AT-08 — chỉ có khoá khi có phát hiện
    const health = await moduleHealth(okMods as never);
    for (const [k, h] of Object.entries(health as Record<string, { ok: boolean; detail?: string }>)) if (!h.ok) checks[`module:${k}`] = `warn: unhealthy ${h.detail ?? ''}`.trim();
    // [2026-12-06 12:37 AM Johnny Chu - Chu Hoàng Anh] UAR-05B V1 — kiểm của app chạy song song, có hạn giờ; lỗi / quá hạn = không đạt
    await Promise.all((opts.readinessChecks ?? []).map(async (c) => {
      let t: NodeJS.Timeout | undefined;
      let r: { ok: boolean; detail?: string };
      try {
        r = await Promise.race([
          Promise.resolve(c.run()),
          new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error(`timeout ${c.timeoutMs ?? 3000} ms`)), c.timeoutMs ?? 3000); }),
        ]);
      } catch (e) { r = { ok: false, detail: e instanceof Error ? e.message : String(e) }; } finally { if (t) clearTimeout(t); }
      checks[`app:${c.name}`] = r.ok ? 'pass' : `${c.level ?? 'fail'}: ${r.detail ?? 'not ready'}`.trim();
    }));
    lastChecks = checks;
    return { ok: Object.values(checks).every((v) => !v.startsWith('fail')), checks };
  }

  // Health lõi (TE0-7): liveness không chạm CSDL; readiness công khai chỉ trả mã + đạt / không.
  // [2026-12-09 07:46 PM Johnny Chu - Chu Hoàng Anh] S045-13 H1/H2 — khuôn BIZCITY-API-v1: thành công { ok: true, data: { status, state, time, kernel, …healthInfo } };
  //   chưa sẵn sàng 503 { ok: false, error: { code: 'NOT_READY', message, requestId, details: { state, checks } } } qua bộ xử lý lỗi của lõi.
  const info = () => opts.healthInfo?.() ?? {};
  app.get('/api/v1/system/health', { config: { public: true } }, async () => core.ok({ status: 'up', state, time: new Date().toISOString(), kernel: core.BUILD_VERSION.kernel, ...info() }));
  app.get('/api/v1/system/health/ready', { config: { public: true } }, async () => {
    if (!acceptsTraffic(state)) throw core.Errors.notReady(`instance is not accepting traffic (${state})`, { state });
    const r = await readiness();
    const checks = Object.fromEntries(Object.entries(r.checks).map(([k, v]) => [k, v.split(':')[0]]));
    if (!r.ok) throw core.Errors.notReady(`not ready: ${Object.entries(checks).filter(([, v]) => v === 'fail').map(([k]) => k).join(', ')}`, { state, checks });
    return core.ok({ status: 'ready', state, time: new Date().toISOString(), checks, ...info() });
  });

  if (opts.extend) {
    try { await opts.extend(app); } catch (e) { await app.close().catch(() => {}); await closeDb().catch(() => {}); throw e; }
  }

  // [2026-12-05 11:30 PM Johnny Chu - Chu Hoàng Anh] UAR-02c — sau extend: chụp registry; lock có `registry` mà lệch ⇒ production dừng, dev cảnh báo.
  const registryDigest = core.registrySnapshot().digest;
  if (opts.lock?.registry && opts.lock.registry !== registryDigest) {
    const d = `registry ${opts.lock.registry.slice(0, 19)}… locked, ${registryDigest.slice(0, 19)}… running (actions / entities / permissions changed)`;
    if (profile === 'production') {
      await app.close().catch(() => {}); await closeDb().catch(() => {});
      throw new UarError('UAR_LOCK_DRIFT', 'the running code does not match bizcity.lock.json', [d], 'Rebuild the lock with computeLock({ registry: server.status().registry }) from reviewed sources.');
    }
    lockDrift.push(d);
  }
  // [2026-12-06 08:15 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-08 L-176 — bước 7 (docs/uar/20 §6): trùng khoá registry. Phần lớn registry đã NÉM lúc đăng ký (khác đối tượng
  //   cùng khoá); cổng và phép kiểm thì thay. Thay không khai `replaces` ⇒ UAR_REGISTRY_COLLISION: production dừng, dev cảnh báo ở readiness.
  //   Phát hiện khác của facade (UAR_REGISTRY_FOREIGN / UNMOUNTED) chỉ cảnh báo.
  registryFindings = core.checkRegistry();
  const collisions = registryFindings.filter((f) => f.startsWith('UAR_REGISTRY_COLLISION'));
  if (collisions.length && profile === 'production') {
    await app.close().catch(() => {}); await closeDb().catch(() => {});
    throw new UarError('UAR_REGISTRY_COLLISION', 'two providers claim the same registry key', collisions,
      'Remove one of them, or declare { replaces: "<reason>" } on the one that replaces the other on purpose.');
  }

  let closed = false;
  let stopEvents: (() => Promise<void>) | null = null;
  const handle: ServerHandle = {
    app,
    async start({ port = Number(process.env.PORT ?? 4100), host = process.env.HOST ?? '127.0.0.1' } = {}) {
      move('start');
      try {
        await app.listen({ port, host });
        if (opts.events) stopEvents = core.startEventRuntime(app.log as never);
      } catch (e) { await stopEvents?.().catch(() => {}); stopEvents = null; move('start_failed'); throw e; }
      startedAt = new Date().toISOString();
      move('started');
      const r = await readiness();
      if (!r.ok || Object.values(r.checks).some((v) => v.startsWith('warn'))) move('degrade');
    },
    status: () => ({ state, startedAt, modules: { ...moduleState }, checks: { ...lastChecks }, registry: registryDigest, egress: egress.mode }),
    readiness,
    async close() {
      if (closed) return;
      closed = true;
      if (state === 'READY' || state === 'DEGRADED') move('drain');
      // [2026-12-06 01:10 AM Johnny Chu - Chu Hoàng Anh] UAR-01b — thứ tự đóng (rút từ open-ketoan main.ts): thôi nhận việc ⇒ dừng sự kiện và chờ việc đang chạy ⇒ đóng HTTP ⇒ gửi nốt span ⇒ đóng pool.
      await stopEvents?.().catch(() => {}); stopEvents = null;
      await app.close();
      if (opts.tracing !== false) await core.shutdownTracing();
      await closeDb().catch(() => {});
      if (state === 'DRAINING' || state === 'START_FAILED') move('stopped');
      else state = 'STOPPED';
    },
  };
  return handle;
}

// [2026-12-06 12:37 AM Johnny Chu - Chu Hoàng Anh] UAR-05B V1 — kiểm sẵn sàng của app: tên hợp lệ, duy nhất, có run, level / timeoutMs đúng kiểu.
function validateReadinessChecks(opts: CreateServerOptions): void {
  const bad: string[] = [];
  const seen = new Set<string>();
  for (const c of opts.readinessChecks ?? []) {
    if (!c || typeof c.name !== 'string' || !/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(c.name)) bad.push(`readiness check name ${JSON.stringify(c?.name)} must be lowercase, like <module>.<name>`);
    else if (seen.has(c.name)) bad.push(`readiness check ${c.name} is declared twice`);
    else seen.add(c.name);
    if (typeof c?.run !== 'function') bad.push(`readiness check ${c?.name}: run must be a function`);
    if (c?.level !== undefined && c.level !== 'fail' && c.level !== 'warn') bad.push(`readiness check ${c?.name}: level must be 'fail' or 'warn'`);
    if (c?.timeoutMs !== undefined && (!Number.isInteger(c.timeoutMs) || c.timeoutMs < 1)) bad.push(`readiness check ${c?.name}: timeoutMs must be a positive integer`);
  }
  if (bad.length) throw new UarError('UAR_READINESS_INVALID', 'invalid readiness checks', bad, 'Give each check a unique lowercase name and a run function; level is fail or warn.');
}

// [2026-12-06 03:10 AM Johnny Chu - Chu Hoàng Anh] UAR-01c — kiểm vòng nền của app trước khi nạp lõi (tên, chu kỳ, `events: true`).
function validateLoops(opts: CreateServerOptions): void {
  const loops = opts.loops ?? [];
  if (!loops.length) return;
  const bad: string[] = [];
  if (!opts.events) bad.push('loops need `events: true` (they run inside the core event runtime)');
  const seen = new Set<string>();
  for (const l of loops) {
    if (!l || typeof l.name !== 'string' || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(l.name)) bad.push(`loop name ${JSON.stringify(l?.name)} must look like <module>.<name>`);
    else if (seen.has(l.name)) bad.push(`loop name ${l.name} is used twice`);
    else seen.add(l.name);
    if (!Number.isInteger(l?.everyMs) || l.everyMs < 100) bad.push(`loop ${l?.name}: everyMs must be an integer >= 100`);
    if (typeof l?.run !== 'function') bad.push(`loop ${l?.name}: run must be a function`);
  }
  if (bad.length) throw new UarError('UAR_LOOP_INVALID', 'invalid background loops', bad, 'Name loops <module>.<name>, give a period of at least 100 ms, and set events: true.');
}

/**
 * Apply pending core and app migrations under an advisory lock with checksums, then grant data privileges to the runtime role. Run it from the CLI or a deploy job with the migration role; `createServer` never calls it.
 * [2026-12-05 06:10 PM Johnny Chu - Chu Hoàng Anh] UAR-01 (ADR-0012 D5) — thao tác MIGRATE riêng: lõi + nguồn của app, khoá advisory + checksum của runMigrations.
 * `createServer` / `start` không bao giờ gọi hàm này; CLI (`bizcity migrate apply`, UAR-03) và job triển khai gọi, bằng vai migration (DATABASE_URL chủ bảng).
 * Có hàm này để app ngoài monorepo không phải khai `@bizcity/platform` chỉ để migrate (phép thử UAR-AT-01 bắt được).
 * [2026-12-06 10:14 PM Johnny Chu - Chu Hoàng Anh] ADR-0013 (cll:0001) — `runtimeRole` (mặc định env APP_RUNTIME_ROLE; tham số thắng env): sau khi áp migration, tạo vai chạy NOLOGIN NOSUPERUSER NOBYPASSRLS nếu chưa có
 *   và cấp quyền dữ liệu (ensureRuntimeRole). Tên sai ⇒ lỗi TRƯỚC khi kết nối. Chạy lại được. Chỉ ở đây — createServer / start không tạo vai (D2).
 * @bizcity-role DAT RNT
 */
export async function migrate(opts: { migrations?: readonly { name: string; dir: string }[]; log?: (msg: string) => void; runtimeRole?: string } = {}): Promise<string[]> {
  await preflightCore();
  const role = opts.runtimeRole ?? (process.env.APP_RUNTIME_ROLE?.trim() || undefined);
  const rr = role ? await import('@bizcity/platform/db/runtime-role') : undefined;
  if (role) rr!.assertRuntimeRoleName(role); // D3: trước mọi kết nối
  const [{ runMigrations }, { PLATFORM_MIGRATIONS_DIR }] = await Promise.all([import('@bizcity/platform/db/migrate'), import('@bizcity/platform/db/paths')]);
  const log = opts.log ?? (() => {});
  const applied = await runMigrations(log, { sources: [{ name: 'core', dir: PLATFORM_MIGRATIONS_DIR }, ...(opts.migrations ?? [])] });
  if (role) await rr!.ensureRuntimeRole(process.env.DATABASE_URL!, role, log);
  return applied;
}

// [2026-12-08 11:55 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 2 — CLI / job triển khai đóng pool CSDL của lõi trước khi thoát: process.exit khi pool còn kết nối đang mở
//   làm Node trên Windows sập 0xC0000409 (thấy ở test doctor, 1 / 4 lượt). createServer tự đóng ở close(); hàm này cho thao tác không qua createServer.
// [2026-12-10 11:51 PM Johnny Chu - Chu Hoàng Anh] UAR-06a (AT-32) — xuất CSDL của app (dump + manifest bộ phát hành / lược đồ / số dòng) và khôi phục vào CSDL TRỐNG ở nơi chạy cùng bộ phát hành.
/**
 * Xuất app sang `file` + `file.manifest.json`. Ghi chen giữa lúc xuất ⇒ UAR_STATE (dừng ghi rồi xuất lại). Đóng pool bằng closeDatabase().
 * @bizcity-role TRS
 */
export async function exportInstance(opts: import('./instance-transfer.js').ExportInstanceOptions): Promise<import('./instance-transfer.js').InstanceExportManifest> {
  await preflightCore();
  const { exportInstanceAt } = await import('./instance-transfer.js');
  return exportInstanceAt(opts);
}
// [2026-12-11 10:38 PM Johnny Chu - Chu Hoàng Anh] S046-8 lát 3c-1 — sao lưu dùng chung (thay sao-luu / khoi-phuc-thu / kiem-khoi-phuc riêng của app)
/**
 * Sao lưu vào thư mục (instance export, tên theo giờ UTC), giữ `keep` bản mới nhất. Đóng pool bằng closeDatabase().
 * @bizcity-role TRS
 */
export async function createBackup(opts: import('./backup.js').CreateBackupOptions): Promise<import('./backup.js').CreateBackupReport> {
  await preflightCore();
  const { createBackupAt } = await import('./backup.js');
  return createBackupAt(opts);
}
/**
 * Kiểm một bản sao lưu không cần CSDL: manifest + kích thước + sha256.
 * @bizcity-role TRS
 */
export async function checkBackup(file: string): Promise<import('./backup.js').CheckBackupReport> {
  const { checkBackupFile } = await import('./backup.js');
  return checkBackupFile(file);
}
/**
 * Khôi phục vào CSDL TẠM (tạo bằng adminUrl), chạy móc verify của app, rồi xoá CSDL tạm. Không đụng CSDL đang chạy.
 * @bizcity-role TRS
 */
export async function verifyBackup(opts: import('./backup.js').VerifyBackupOptions): Promise<import('./backup.js').VerifyBackupReport> {
  const { verifyBackupAt } = await import('./backup.js');
  return verifyBackupAt(opts);
}
export { backupPrefixOf, latestInstanceBackup, listInstanceBackups, type CheckBackupReport, type CreateBackupOptions, type CreateBackupReport, type VerifyBackupOptions, type VerifyBackupReport, type VerifyHook } from './backup.js';
/**
 * Khôi phục vào CSDL TRỐNG của DATABASE_URL: kiểm sha256, cùng bộ phát hành (UAR_ARTIFACT_MISMATCH), rồi đối soát lược đồ + số dòng.
 * @bizcity-role TRS
 */
export async function restoreInstance(opts: import('./instance-transfer.js').RestoreInstanceOptions): Promise<import('./instance-transfer.js').RestoreInstanceReport> {
  await preflightCore();
  const { restoreInstanceFrom } = await import('./instance-transfer.js');
  return restoreInstanceFrom(opts);
}

/**
 * Đóng pool CSDL của lõi (sau migrate / installModules / pendingMigrationFiles). Gọi lại được.
 * @bizcity-role RNT
 */
export async function closeDatabase(): Promise<void> {
  const { closeDb } = await import('@bizcity/platform/db/client');
  await closeDb();
}

/**
 * List the core and app migration files that are not applied yet (`bizcity migrate plan`). Reads the migration ledger only; an applied file that was edited fails with a checksum error.
 * [2026-12-08 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 — `bizcity migrate plan` (và `migrate apply --dry-run`): tệp migration CHƯA áp của lõi + nguồn app, cùng danh sách
 *   readiness dùng (UAR_SCHEMA_PENDING). Chỉ đọc sổ; tệp đã áp bị sửa ⇒ ném lỗi checksum như migrate.
 * @bizcity-role DAT
 */
export async function pendingMigrationFiles(opts: { migrations?: readonly { name: string; dir: string }[] } = {}): Promise<string[]> {
  await preflightCore();
  const [{ pendingMigrations }, { PLATFORM_MIGRATIONS_DIR }] = await Promise.all([import('@bizcity/platform/db/migrate'), import('@bizcity/platform/db/paths')]);
  return pendingMigrations(undefined, { sources: [{ name: 'core', dir: PLATFORM_MIGRATIONS_DIR }, ...(opts.migrations ?? [])] });
}

/**
 * Install modules in dependency order: hash each module folder, record it in `module_registry` and run its lifecycle hooks. Run it from a deploy job or the CLI with the migration role; `createServer` never calls it.
 * [2026-12-07 11:40 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-01 — thao tác CÀI / GỠ module riêng, cạnh `migrate`: app ngoài monorepo (chỉ khai @bizcity/server + module-sdk)
 * không phải import `@bizcity/platform/core/module-lifecycle`. Chạy bằng vai migration từ job triển khai / CLI; `createServer` không bao giờ gọi.
 * Cùng hàm lõi (installModules / uninstallModules, ADR-0011 D1, Q-UAR-7): thứ tự theo phụ thuộc, băm thư mục, sổ module_registry, hook vòng đời.
 * @bizcity-role RNT
 */
export async function installModules(modules: readonly ServerModule[], opts: Omit<InstallOptions, 'connectionString'> & { connectionString?: string }): Promise<InstallReport> {
  await preflightCore();
  const { installModules: run } = await import('@bizcity/platform/core/module-lifecycle');
  return run(modules as never, opts);
}
/**
 * Gỡ mềm (Q-UAR-7): dữ liệu + schema còn nguyên, cài lại ⇒ reinstall. Bị chặn khi module khác đang cài cần nó.
 * @bizcity-role RNT
 */
export async function uninstallModules(modules: readonly ServerModule[], keys: readonly string[], opts: { by: string; log?: (s: string) => void }): Promise<UninstallReport> {
  await preflightCore();
  const { uninstallModules: run } = await import('@bizcity/platform/core/module-lifecycle');
  return run(modules as never, keys, opts);
}
// [2026-12-08 10:45 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 — `bizcity module uninstall --dry-run`: hàm riêng (không đổi chữ ký uninstallModules đã phát hành — api-surface coi đổi kiểu tham số là phá vỡ)
/**
 * Kế hoạch gỡ: cùng luật chặn của uninstallModules, không chạy hook, không ghi sổ. `planned` = module sẽ gỡ theo thứ tự.
 * @bizcity-role RNT
 */
export async function planUninstallModules(modules: readonly ServerModule[], keys: readonly string[]): Promise<UninstallReport> {
  await preflightCore();
  const { uninstallModules: run } = await import('@bizcity/platform/core/module-lifecycle');
  return run(modules as never, keys, { by: 'dry-run', dryRun: true });
}

async function loadCore() {
  const [{ default: Fastify }, zp, kysely, client, migrate, paths, rc, http, auth, actions, about, screen, entity, plan, life, reg, version, ri, met, tr, err, lg, ev, rep, insp] = await Promise.all([
    import('fastify'), import('fastify-type-provider-zod'), import('kysely'),
    import('@bizcity/platform/db/client'), import('@bizcity/platform/db/migrate'), import('@bizcity/platform/db/paths'),
    import('@bizcity/platform/core/request-context'), import('@bizcity/platform/core/http'), import('@bizcity/platform/core/auth'),
    import('@bizcity/platform/core/actions'), import('@bizcity/platform/core/about'), import('@bizcity/platform/entity/screen'),
    import('@bizcity/platform/entity/entity'), import('@bizcity/platform/core/module-plan'), import('@bizcity/platform/core/module-lifecycle'),
    import('@bizcity/platform/core/module-registry'), import('@bizcity/platform/core/version'),
    import('@bizcity/platform/core/registry-index'),
    import('@bizcity/platform/core/metrics'), import('@bizcity/platform/core/tracing'), import('@bizcity/platform/core/errors'),
    import('@bizcity/platform/core/logger'), import('@bizcity/platform/core/events'),
    import('@bizcity/platform/inspect/repair-actions'),
    import('@bizcity/platform/inspect/actions'),
  ]);
  return {
    Fastify, validatorCompiler: zp.validatorCompiler, serializerCompiler: zp.serializerCompiler, sql: kysely.sql,
    db: client.db, closeDb: client.closeDb, pendingMigrations: migrate.pendingMigrations, registerMigrationSources: migrate.registerMigrationSources, PLATFORM_MIGRATIONS_DIR: paths.PLATFORM_MIGRATIONS_DIR,
    registerRequestContext: rc.registerRequestContext, registerErrorHandler: http.registerErrorHandler, ok: http.ok, authPlugin: auth.authPlugin,
    mountActions: actions.mountActions, aboutMetaAction: about.aboutMetaAction, screensMetaAction: screen.screensMetaAction, menuMetaAction: screen.menuMetaAction,
    entitiesMetaAction: entity.entitiesMetaAction, registrySnapshot: ri.registrySnapshot, checkRegistry: ri.checkRegistry, registryMetaAction: ri.registryMetaAction, planModules: plan.planModules, registerModules: life.registerModules, MODULE_ACTIONS: life.MODULE_ACTIONS, REPAIR_ACTIONS: rep.REPAIR_ACTIONS, INSPECTOR_ACTIONS: insp.INSPECTOR_ACTIONS,
    moduleHealth: life.moduleHealth, readRegistry: reg.readRegistry, markModulesUnloaded: reg.markModulesUnloaded, decideLoad: reg.decideLoad, hashModuleDir: reg.hashModuleDir, moduleDirEscapes: reg.moduleDirEscapes, BUILD_VERSION: version.BUILD_VERSION,
    pool: client.pool, metrics: met.metrics, renderMetrics: met.renderMetrics, collect: met.collect,
    initTracing: tr.initTracing, tracingSdkMissing: tr.tracingSdkMissing, shutdownTracing: tr.shutdownTracing, startServerSpan: tr.startServerSpan, runInScope: tr.runInScope,
    endServerSpan: tr.endServerSpan, currentTraceId: tr.currentTraceId, Errors: err.Errors, loggerOptions: lg.loggerOptions,
    startEventRuntime: ev.startEventRuntime, registerEventLoop: ev.registerEventLoop,
  };
}
