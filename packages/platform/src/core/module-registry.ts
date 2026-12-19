// @bizcity-layer P module-sdk
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-02 04:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-011 — 3.13 (ADR-0011 D1, D2): registry module — hash thư mục module, quyết định nạp (active + hash khớp), ghi kết quả nạp, bật / tắt theo đơn vị (bộ đệm ngắn), cổng MODULE_DISABLED cho route
// [2026-11-22 10:16 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B2d (R-SITE-6): đệm module tắt theo (site, đơn vị)
// [2026-11-22 09:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-038 — B5 (R-LOG-2): chú thích lý do cho chỗ bỏ qua lỗi có chủ ý
// [2026-12-19 06:04 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — thư mục tệp này quét (cho bộ phân tích ảnh hưởng test, không đổi hành vi): @bizcity-impact scans caller
/**
 * REGISTRY MODULE (ADR-0011 D1, D2; PHASES 3.13). Hai mức bật:
 *
 *   Bản cài — module_registry (0052): job cài đặt / lệnh `module` ghi phiên bản, hash, trạng thái. Lúc khởi động API chỉ nạp
 *     module `active` có hash thư mục khớp (`decideLoad`); lệch → bỏ RIÊNG module đó (không sập API), ghi `last_load_result`,
 *     DG-MOD-1 đỏ. Registry trống (bản cài cũ, chưa chạy job) → nạp như cũ + cảnh báo. Ngoài bản thật (NODE_ENV ≠ production)
 *     hoặc BIZCITY_DEV_MODULES=1: hash lệch chỉ cảnh báo (sửa mã khi dev là chuyện thường).
 *   Đơn vị — tenant_modules (0052): không có dòng = bật. `moduleGate(keys)` chặn route của module tắt (MODULE_DISABLED) — route
 *     dùng chung nhiều module chỉ bị chặn khi MỌI module sở hữu đều tắt. Sự kiện tới subscriber của module tắt: events.ts giao
 *     'skipped'. Bộ đệm 30 giây theo đơn vị; đổi trong tiến trình này thì xoá ngay (`forgetTenantModules`).
 *
 * Không có đường nạp mã từ ngoài mã nguồn: module là import tĩnh trong mã đã dựng (ADR-0011 D3, không drop-in).
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { db, type Db } from '../db/client.js';
import { Errors } from './errors.js';
// [2026-12-02 08:48 PM Johnny Chu - Chu Hoàng Anh] S006-C2-3 — siteScopedKey không còn dùng: defineCache tự ghép site
import { defineCache } from '../cache/cache.js';

/**
 * sha256 của thư mục: mỗi tệp `đường-dẫn-tương-đối \0 kích-thước \0 nội-dung`, sắp theo đường dẫn (dấu `/`).
 * @bizcity-role RNT TRS
 */
// [2026-11-02 09:33 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W1: bỏ node_modules (module SDK là gói npm riêng)
export function hashModuleDir(dir: string): string {
  const files: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p); }
      else if (e.isFile()) files.push(p);
    }
  };
  walk(dir);
  const rel = files.map((f) => [path.relative(dir, f).split(path.sep).join('/'), f] as const).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const h = createHash('sha256');
  for (const [r, f] of rel) {
    const buf = readFileSync(f);
    h.update(r).update('\0').update(String(buf.length)).update('\0').update(buf);
  }
  return `sha256:${h.digest('hex')}`;
}

// [2026-12-07 09:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-05 (L-181) — hashModuleDir chỉ băm TỆP THẬT (Dirent.isFile): symlink bị bỏ qua ⇒ `index.mjs` / `.sql` là symlink
//   trỏ ra ngoài thư mục module không nằm trong băm, cũng không nằm trong bizcity.lock.json ⇒ đổi mã ngoài đó không ai thấy, Runner vẫn nạp. Băm giữ nguyên (không lệch sổ
//   của bản cài đang chạy); thay vào đó cổng này liệt kê chỗ thoát, Runner / installModules / bộ nạp dev từ chối module có chỗ thoát.
/**
 * Chỗ mã của module THOÁT khỏi phạm vi được băm: symlink (kể cả junction Windows) trỏ ra ngoài thư mục module, symlink gãy,
 * và — khi có `root` (gốc artifact) — thư mục module (sau khi giải symlink) nằm ngoài gốc. Bỏ node_modules như hashModuleDir.
 * Symlink trỏ VÀO trong thư mục module thì được (đích đã nằm trong băm). Không đi theo symlink thư mục (không lặp vô hạn).
 * Rỗng ⇒ mọi byte mã module dùng đều nằm trong băm.
 * @bizcity-role GRD TRS
 */
export function moduleDirEscapes(dir: string, root?: string): string[] {
  const out: string[] = [];
  let real: string;
  try { real = realpathSync(dir); } catch { return [`${dir}: thư mục không có`]; }
  const within = (p: string, base: string): boolean => { const r = path.relative(base, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
  if (root !== undefined) {
    let realRoot: string;
    try { realRoot = realpathSync(root); } catch { return [`${root}: gốc artifact không có`]; }
    if (!within(real, realRoot)) out.push(`${dir}: thư mục module trỏ tới ${real}, ngoài gốc artifact ${realRoot}`);
  }
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      const rel = path.relative(real, p).split(path.sep).join('/');
      if (e.isSymbolicLink()) {
        let target: string;
        try { target = realpathSync(p); } catch { out.push(`${rel}: symlink gãy`); continue; }
        if (!within(target, real)) out.push(`${rel}: symlink trỏ ra ngoài thư mục module (${target})`);
      } else if (e.isDirectory() && e.name !== 'node_modules') walk(p);
    }
  };
  walk(real);
  return out;
}

/**
 * Installed module registry row: key, kind (`module` / `addin`), version, source, build hash and status (`installed` / `active` / `disabled`).
 * @bizcity-role CTR DAT RNT
 */
export interface RegistryRow {
  key: string;
  kind: 'module' | 'addin';
  version: string;
  source: 'bundled' | 'local';
  build_hash: string;
  status: 'installed' | 'active' | 'disabled';
}

/**
 * Registry của bản cài; `null` khi bảng trống hoặc chưa có (bản cài cũ / chưa chạy job cài đặt).
 * @bizcity-role RNT DAT
 */
export async function readRegistry(): Promise<Map<string, RegistryRow> | null> {
  try {
    const rows = await db.selectFrom('module_registry').select(['key', 'kind', 'version', 'source', 'build_hash', 'status']).execute();
    return rows.length ? new Map(rows.map((r) => [r.key, r as RegistryRow])) : null;
  } catch {
    return null;
  }
}

/**
 * Outcome of a module load decision: `loaded`, or skipped because of status, hash mismatch or missing code.
 * @bizcity-role CTR RNT
 */
export type LoadResult = 'loaded' | 'skipped_status' | 'skipped_hash' | 'skipped_missing';
/**
 * Decision whether to load a module at boot: key, `load` flag, result code, computed build hash and optional warning.
 * @bizcity-role CTR RNT
 */
export interface LoadDecision { key: string; load: boolean; result: LoadResult; hash: string; warning?: string }

/**
 * Nạp module này không? `registry = null` → nạp (bootstrap). Không có dòng → không nạp (chưa cài). Không `active` → không.
 * Hash lệch → không nạp khi `enforceHash`, ngược lại nạp kèm cảnh báo.
 * @bizcity-role RNT GRD
 */
export function decideLoad(key: string, hash: string, registry: Map<string, RegistryRow> | null, enforceHash: boolean): LoadDecision {
  if (!registry) return { key, load: true, result: 'loaded', hash, warning: 'registry module trống — nạp như cũ; chạy job cài đặt (setup) để ghi registry' };
  const row = registry.get(key);
  if (!row) return { key, load: false, result: 'skipped_status', hash, warning: `module ${key} chưa cài vào registry (lệnh: module sync / install)` };
  if (row.status !== 'active') return { key, load: false, result: 'skipped_status', hash, warning: `module ${key} trạng thái ${row.status}` };
  if (row.build_hash !== hash) {
    const warning = `module ${key}: hash thư mục ${hash.slice(0, 19)}… ≠ registry ${row.build_hash.slice(0, 19)}… (mã đổi mà chưa chạy module upgrade)`;
    return enforceHash ? { key, load: false, result: 'skipped_hash', hash, warning } : { key, load: true, result: 'loaded', hash, warning };
  }
  return { key, load: true, result: 'loaded', hash };
}

/**
 * Ghi kết quả lần nạp (API chạy bằng ketoan_app: chỉ được cột last_load_*). Lỗi ghi không chặn khởi động.
 * @bizcity-role RNT TRS
 */
export async function recordLoad(decisions: LoadDecision[], missingInCode: string[] = []): Promise<void> {
  const now = new Date();
  try {
    for (const d of decisions) {
      await db.updateTable('module_registry').set({ last_load_at: now, last_load_result: d.result, last_load_hash: d.hash }).where('key', '=', d.key).execute();
    }
    if (missingInCode.length) {
      await db.updateTable('module_registry').set({ last_load_at: now, last_load_result: 'skipped_missing', last_load_hash: null }).where('key', 'in', missingInCode).execute();
    }
  } catch {
    /* nuot-loi: registry chưa có (bản cài cũ) */
  }
}

// ── Bật / tắt theo đơn vị ──────────────────────────────────────────────────────────────────────────────────────────────────
// [2026-12-02 08:48 PM Johnny Chu - Chu Hoàng Anh] S006-C2-3 — đệm phân hệ tắt dời sang defineCache (ADR-0007, R-STD-CACHE-1): lõi ghép site vào khoá
//   (thay siteScopedKey tự ghép), giữ hạn 30 giây; hiện ở listCaches / Bàn soi; CACHE=off đọc thẳng tenant_modules.
const TTL_MS = 30_000;
const cache = defineCache<Set<string>>({ name: 'core.modules.disabled', scope: 'site', ttlMs: TTL_MS, max: 10_000,
  invalidatedBy: ['setModuleEnabled (bật / tắt phân hệ) — xoá ngay và xoá lại sau commit', 'hết hạn 30 giây'] });

/**
 * Module đang TẮT ở đơn vị (dòng enabled = false). Đọc trong `trx` khi có (giao sự kiện), không thì qua pool.
 * @bizcity-role RNT DAT
 */
export async function disabledModules(tenantId: string, trx: Db = db): Promise<Set<string>> {
  return cache.wrap(tenantId, {}, async () => {
    const rows = await trx.selectFrom('tenant_modules').select('module_key').where('tenant_id', '=', tenantId).where('enabled', '=', false).execute();
    return new Set(rows.map((r) => r.module_key));
  });
}

// [2026-12-03 10:32 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 2 (Trust Engine F1) — CHỈ ĐỌC đệm (không nạp, không đếm) cho phép kiểm MODULES_CACHE_FRESH; undefined = chưa có mục
/**
 * Bản đang nằm trong đệm của đơn vị (không nạp CSDL). undefined ⇒ đệm chưa có mục (lần đọc sau sẽ nạp mới).
 * @bizcity-role RNT
 */
export function peekDisabledModules(tenantId: string): Set<string> | undefined {
  return cache.peek(tenantId);
}
// [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — tắt module chặn MỌI đường vào action, không chỉ route (đặc tả PHASE-005 · 50 dòng 39: route / menu / MCP / màn ẩn).
//   Trước đây chỉ có moduleGate (preHandler route) và không nơi nào ở lõi gắn ⇒ MCP / gọi trong tiến trình lách được. Chỉ áp cho module ĐÃ ĐĂNG KÝ vòng đời
//   (registerModules) — action của thực thể / app khác không đổi hành vi, không tốn truy vấn.
const gated = new Set<string>();
/**
 * registerModules gọi: action `<key>.…` và màn `<key>.…` của module này theo trạng thái bật / tắt ở đơn vị.
 * @bizcity-role RNT GRD
 */
export function gateModule(key: string): void { gated.add(key); }
// [2026-12-07 12:50 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-09 L-179 — module có mã (import, khai thực thể / màn / nguồn tìm lúc import) nhưng Runner KHÔNG nạp
//   (chưa cài / băm lệch ở dev): trước đây màn, menu, thực thể, nguồn tìm, snapshot registry vẫn nêu nó dù API của nó không gắn (404) và bảng có thể chưa có.
//   Coi như TẮT ở MỌI đơn vị (kể cả khi không có đơn vị) ⇒ mọi đường đã theo luật bật / tắt (L-177) tự theo.
const unloaded = new Set<string>();
/**
 * Runner gọi với khoá module có trong mã nhưng không nạp. Gọi lại ⇒ thay tập cũ.
 * @bizcity-role RNT
 */
export function markModulesUnloaded(keys: readonly string[]): void { unloaded.clear(); for (const k of keys) unloaded.add(k); }
/**
 * Module có mã nhưng không nạp ở tiến trình này.
 * @bizcity-role RNT
 */
export const unloadedModules = (): ReadonlySet<string> => unloaded;
/**
 * Chỉ cho test.
 * @bizcity-role TST
 */
export function resetGatedModules(): void { gated.clear(); unloaded.clear(); }
/**
 * Module (đã đăng ký vòng đời) đang TẮT ở đơn vị — rỗng khi không có đơn vị hoặc không module nào được gác.
 * @bizcity-role RNT
 */
export async function disabledGatedModules(tenantId: string | undefined, trx: Db = db): Promise<Set<string>> {
  if (!tenantId || !gated.size) return new Set(unloaded); // UAR-AT-09 L-179: module không nạp ⇒ tắt ở mọi nơi
  const off = await disabledModules(tenantId, trx);
  return new Set([...unloaded, ...[...off].filter((k) => gated.has(k))]);
}
/**
 * Chặn action của module đã tắt ở đơn vị ⇒ MODULE_DISABLED. Mã action dạng `<khoá module>.…` (STD-ACT-6).
 * @bizcity-role GRD RNT
 */
export async function assertModuleEnabled(actionId: string, tenantId: string | undefined): Promise<void> {
  await assertModuleKeyEnabled(actionId.split('.')[0]!, tenantId);
}
// [2026-12-06 10:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-14 L-177 — chặn theo KHOÁ module (không qua mã action): đường của lõi mang dữ liệu của module
//   (core.document.* theo docRef `<module>.<loại>:…`, cổng `<module>.…`) dùng chung luật với runAction.
/**
 * Module `key` (đã đăng ký vòng đời) đang tắt ở đơn vị ⇒ MODULE_DISABLED. Không có đơn vị / module chưa được gác ⇒ cho qua.
 * @bizcity-role GRD RNT
 */
export async function assertModuleKeyEnabled(key: string, tenantId: string | undefined, trx: Db = db): Promise<void> {
  if (unloaded.has(key)) throw Errors.moduleDisabled(key); // UAR-AT-09 L-179
  if (!tenantId || !gated.has(key)) return;
  if ((await disabledModules(tenantId, trx)).has(key)) throw Errors.moduleDisabled(key);
}

/** Nơi đăng ký việc chạy sau commit — ActionContext có sẵn (`ctx`). */
interface AfterCommit { afterCommit(fn: () => void | Promise<void>): void }

// [2026-12-02 08:48 PM Johnny Chu - Chu Hoàng Anh] S006-C2-3 — như S006-C1-4 (#202): xoá ngay VÀ xoá lại sau commit — yêu cầu khác đọc giữa lúc xoá và lúc commit
//   (thấy dòng cũ, nạp lại vào đệm) không còn giữ trạng thái cũ tới hết hạn. Không truyền `after` ⇒ như cũ.
/**
 * Drop the cached disabled-module set for one tenant (or all), immediately and again after the given transaction commits.
 * @bizcity-role RNT
 */
export function forgetTenantModules(tenantId?: string, after?: AfterCommit): void {
  const xoa = () => { if (tenantId) cache.forget(tenantId); else cache.forgetAll(); };
  after?.afterCommit(xoa);
  xoa();
}

/**
 * preHandler cho route của module: đơn vị đã tắt MỌI module trong `owners` → MODULE_DISABLED. Không có đơn vị (route công
 * khai) → cho qua. Đăng ký ở phạm vi bọc route của module (app.ts), chạy sau xác thực.
 * @bizcity-role GRD RNT
 */
export function moduleGate(owners: string[]) {
  return async (req: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) return;
    const off = await disabledModules(tenantId);
    if (owners.length && owners.every((k) => off.has(k))) throw Errors.moduleDisabled(owners[0]!);
  };
}
