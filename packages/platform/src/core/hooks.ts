// @bizcity-layer P module-sdk
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-02 10:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W4 (G3): điểm móc của Core cho module (BIZCITY-EXTENSION §4) — masterdata.referenceCheck
/**
 * ĐIỂM MÓC (hook) — Core hỏi module trước một thao tác của Core. Danh sách đóng (HOOKS); module khai bằng defineHook, chạy trong
 * giao dịch của thao tác, bằng vai trò mod_<key>_rw (đọc bảng của chính module). Module tắt ở đơn vị → không hỏi.
 *
 *   masterdata.referenceCheck   trước khi xoá đối tượng / mặt hàng: module trả câu "đang dùng ở …" (hoặc null) — có câu thì Core
 *                               từ chối xoá (CONFLICT), người dùng bỏ "Theo dõi" để khoá thay vì xoá.
 *   user.beforeDeactivate       trước khi khoá người dùng (core.users.lock): module trả câu chặn (vd "còn ca bán đang mở") hoặc null
 *                               — có câu thì Core từ chối khoá (CONFLICT). "Sau khi khoá" dùng sự kiện core.user.locked, không dùng hook.
 *
 * Hook chỉ được TRẢ LỜI (đọc), không ghi: handler nhận giao dịch đọc của module, lỗi trong hook → thao tác của Core huỷ (an toàn).
 */
import type { Db } from '../db/client.js';
import { asModuleRole } from '../db/module-db.js';
import { disabledModules } from './module-registry.js';

// [2026-12-05 05:30 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B — thêm hook đọc đóng `user.beforeDeactivate` (bizcity_users@1 1.2.0 §16.4): app được chặn khoá người dùng
/**
 * Closed list of hook names modules may implement: `masterdata.referenceCheck` and `user.beforeDeactivate`.
 * @bizcity-role CTR RNT
 */
export const HOOKS = ['masterdata.referenceCheck', 'user.beforeDeactivate'] as const;
/**
 * Name of a supported hook, one of `HOOKS`.
 * @bizcity-role CTR RNT
 */
export type HookName = (typeof HOOKS)[number];

/**
 * Input of the `masterdata.referenceCheck` hook: the partner or product `code` being checked for use.
 * @bizcity-role CTR GRD
 */
export interface ReferenceCheckInput { kind: 'partner' | 'product'; code: string }
/**
 * Người sắp bị khoá (core.users.lock). `reason` là lý do quản trị nhập (không bí mật).
 * @bizcity-role CTR GRD
 */
export interface DeactivateInput { userId: string; role: string; reason: string }

/**
 * Context passed to a hook handler: tenant id and `module()` to read the module's own tables under its module role.
 * @bizcity-role CTR RNT
 */
export interface HookContext {
  tenantId: string;
  /** Đọc bảng của chính module (mod_<key>.*) bằng vai trò mod_<key>_rw. */
  module<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}

interface HookBase { id: string; module: string }
/**
 * Hook a module provides to report where a partner or product is still used: handler returns `null` or a message naming the referencing record.
 * @bizcity-role CTR GRD
 */
export interface ReferenceCheckHookDef extends HookBase {
  hook: 'masterdata.referenceCheck';
  /** null = không dùng; chuỗi = câu báo cho người dùng (vd "hợp đồng HD-2026-0001"). */
  handle(ctx: HookContext, input: ReferenceCheckInput): Promise<string | null>;
}
/**
 * Hook a module provides to veto locking a user: handler returns `null` to allow or a blocking message that makes `core.users.lock` fail with CONFLICT.
 * @bizcity-role CTR GRD
 */
export interface BeforeDeactivateHookDef extends HookBase {
  hook: 'user.beforeDeactivate';
  /** null = cho khoá; chuỗi = câu chặn (vd "còn ca bán đang mở") ⇒ core.users.lock từ chối (CONFLICT). */
  handle(ctx: HookContext, input: DeactivateInput): Promise<string | null>;
}
/**
 * Union of supported hook definitions (`ReferenceCheckHookDef` | `BeforeDeactivateHookDef`).
 * @bizcity-role CTR RNT
 */
export type HookDef = ReferenceCheckHookDef | BeforeDeactivateHookDef;

const hooks = new Map<string, HookDef>();

/**
 * Validate a hook definition (known hook name, id prefixed by its module) and return it; throws otherwise.
 * @bizcity-role RNT GRD
 */
export function defineHook(def: HookDef): HookDef {
  if (!(HOOKS as readonly string[]).includes(def.hook)) throw new Error(`Hook "${def.hook}" không có trong danh sách (${HOOKS.join(', ')})`);
  if (!def.id.startsWith(`${def.module}.`)) throw new Error(`Hook ${def.id} phải bắt đầu "${def.module}."`);
  return def;
}

/**
 * Add hook definitions to the registry; throws if a different hook already uses the same id.
 * @bizcity-role RNT
 */
export function registerHooks(defs: readonly HookDef[]): void {
  for (const d of defs) {
    const cur = hooks.get(d.id);
    if (cur && cur !== d) throw new Error(`Trùng mã hook: ${d.id}`);
    hooks.set(d.id, d);
  }
}

/**
 * Hỏi mọi module bật ở đơn vị: đối tượng / mặt hàng này còn dùng ở đâu. Trả các câu "đang dùng ở …" (rỗng = xoá được).
 * @bizcity-role RNT
 */
// [2026-12-05 08:10 PM Johnny Chu - Chu Hoàng Anh] UAR-02b — liệt kê cho facade registry (registry-index.ts), chỉ đọc
export const listHooks = (): HookDef[] => [...hooks.values()].sort((a, b) => a.id.localeCompare(b.id));

/**
 * Run every `masterdata.referenceCheck` hook of modules enabled for the tenant and return their `<module>: <message>` usages (empty = safe to delete).
 * @bizcity-role GRD
 */
export async function referenceChecks(trx: Db, tenantId: string, input: ReferenceCheckInput): Promise<string[]> {
  const list = [...hooks.values()].filter((h): h is ReferenceCheckHookDef => h.hook === 'masterdata.referenceCheck');
  if (!list.length) return [];
  const off = await disabledModules(tenantId, trx);
  const out: string[] = [];
  for (const h of list) {
    if (off.has(h.module)) continue;
    const r = await h.handle({ tenantId, module: (fn) => asModuleRole(trx, h.module, fn) }, input);
    if (r) out.push(`${h.module}: ${r}`);
  }
  return out;
}

// [2026-12-05 05:30 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B — hỏi mọi module bật trước khi khoá người dùng (hook đọc đóng, như referenceChecks)
/**
 * Hỏi mọi module bật ở đơn vị: có chặn việc khoá người này không. Trả các câu "<module>: …" (rỗng = khoá được). Lỗi trong hook ⇒ ném (thao tác huỷ, an toàn).
 * @bizcity-role GRD
 */
export async function deactivationBlocks(trx: Db, tenantId: string, input: DeactivateInput): Promise<string[]> {
  const list = [...hooks.values()].filter((h): h is BeforeDeactivateHookDef => h.hook === 'user.beforeDeactivate');
  if (!list.length) return [];
  const off = await disabledModules(tenantId, trx);
  const out: string[] = [];
  for (const h of list) {
    if (off.has(h.module)) continue;
    const r = await h.handle({ tenantId, module: (fn) => asModuleRole(trx, h.module, fn) }, input);
    if (r) out.push(`${h.module}: ${r}`);
  }
  return out;
}
