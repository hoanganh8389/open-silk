// @bizcity-layer P module-sdk
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-11 11:39 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 02:28 PM Johnny Chu - Chu Hoàng Anh] S005-ML-1 (PHASE-005 · 50 §3–§4, lane R) — phần mở rộng của defineModule:
//   requires (bản lõi + module khác theo khoảng semver), vòng đời (onInstall / onUpgrade / onEnable / onDisable / health), kiểm khai báo
//   entities / screens / settings / permissions theo tiền tố khoá module, và planModules() — thứ tự cài theo đồ thị phụ thuộc.
//   Không thêm phụ thuộc (R-PLAT-5): bộ so semver tối giản ở đây (^ ~ >= > <= < =, khoảng trắng = và, || = hoặc, * / x).
import { createRequire } from 'node:module';

/**
 * Phiên bản lõi mà gói này đi cùng (module-sdk phát hành lockstep với @bizcity/platform).
 * @bizcity-role CTR
 */
export const CORE_VERSION: string = (createRequire(import.meta.url)('../package.json') as { version: string }).version;

// [2026-11-29 03:28 PM Johnny Chu - Chu Hoàng Anh] S005-ML-2 — semver, kiểu phụ thuộc / vòng đời, planModules, dependentsOf dời xuống @bizcity/platform/core/module-plan
import { satisfies, validRange, type ModuleLifecycle, type ModuleRequires } from '@bizcity/platform/core/module-plan';
export { satisfies, validRange, planModules, dependentsOf } from '@bizcity/platform/core/module-plan';
export type { ModuleRequires, LifecycleCtx, ModuleLifecycle, PlannableModule } from '@bizcity/platform/core/module-plan';

const LIFECYCLE_KEYS = ['onInstall', 'onUpgrade', 'onEnable', 'onDisable', 'onUninstall', 'health'] as const; // [2026-12-07 03:10 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-15 Q-UAR-7: onUninstall

/**
 * Phần khai báo mở rộng (đặc tả 50 §3). Thực thể / màn nhận đối tượng có `key` (defineEntity / defineScreen của @bizcity/platform/entity).
 * @bizcity-role CTR
 */
export interface ModuleExtension {
  requires?: ModuleRequires;
  entities?: readonly { key: string }[];
  screens?: readonly { key: string }[];
  /** Khoá cài đặt của module: `bizcity.<khoá module, gạch nối → gạch dưới>.<…>` (R-MATRIX-3). */
  settings?: readonly string[];
  /** Quyền của module: `<khoá module>:<việc>`. */
  permissions?: readonly string[];
  // [2026-12-26 10:35 PM Johnny Chu - Chu Hoàng Anh] LANES 142 — nhận nhiều thư mục (vd gói có nhiều phần), vẫn MỘT dãy: tên tệp không trùng, áp theo tên.
  /** Thư mục migration riêng của module — một thư mục, hoặc nhiều thư mục gộp thành một dãy theo tên tệp (R-CORE-3: mỗi module một dãy). */
  migrations?: URL | string | readonly (URL | string)[];
  lifecycle?: ModuleLifecycle;
  // [2026-12-19 01:09 AM Võ Hoàng] PHASE-008 VFER-019 — danh mục chữ của module (đóng góp)
  /** Chữ giao diện của module: `vi` là nguồn (bắt buộc), `en` dịch; vùng tên = khoá module (`t('<khoá>:<khoá chữ>')`, `labelKey`). */
  messages?: ModuleMessages;
}
/**
 * Message catalog a module declares in `defineModule`: Vietnamese source (required) and optional translations, keyed `<key>` (namespace = module key).
 * @bizcity-role CTR UIX
 */
export interface ModuleMessages { vi: Record<string, string>; en?: Record<string, string> }

const MODULE_KEY_RE = /^[a-z][a-z0-9-]*$/;

/**
 * Lỗi khai báo mở rộng (rỗng = đúng). `coreVersion` mặc định = CORE_VERSION.
 * @bizcity-role GRD
 */
export function extensionErrors(key: string, x: ModuleExtension, coreVersion = CORE_VERSION): string[] {
  const bad: string[] = [];
  const under = key.replace(/-/g, '_');
  const dup = (kind: string, keys: readonly string[]) => { const seen = new Set<string>(); for (const k of keys) { if (seen.has(k)) bad.push(`${kind} "${k}" khai hai lần`); seen.add(k); } };
  for (const e of x.entities ?? []) if (!e.key.startsWith(`${key}.`)) bad.push(`thực thể "${e.key}" phải dạng "${key}.<thực thể>" (SC-MOD)`);
  dup('thực thể', (x.entities ?? []).map((e) => e.key));
  for (const s of x.screens ?? []) if (!s.key.startsWith(`${key}.`)) bad.push(`màn "${s.key}" phải dạng "${key}.<màn>" (SC-MOD)`);
  dup('màn', (x.screens ?? []).map((s) => s.key));
  for (const s of x.settings ?? []) if (!s.startsWith(`bizcity.${under}.`)) bad.push(`cài đặt "${s}" phải dưới "bizcity.${under}." (R-MATRIX-3)`);
  dup('cài đặt', x.settings ?? []);
  for (const p of x.permissions ?? []) if (!new RegExp(`^${key}:[a-z0-9][a-z0-9:.-]*$`).test(p)) bad.push(`quyền "${p}" phải dạng "${key}:<việc>"`);
  dup('quyền', x.permissions ?? []);
  const r = x.requires;
  if (r?.core !== undefined) {
    if (!validRange(r.core)) bad.push(`requires.core "${r.core}" không phải khoảng semver`);
    else if (!satisfies(coreVersion, r.core)) bad.push(`requires.core "${r.core}" không khớp bản lõi đang chạy ${coreVersion} — module không nạp`);
  }
  for (const [k, range] of Object.entries(r?.modules ?? {})) {
    if (!MODULE_KEY_RE.test(k)) bad.push(`requires.modules: khoá "${k}" sai khuôn`);
    if (k === key) bad.push(`requires.modules: module không phụ thuộc chính nó`);
    if (!validRange(range)) bad.push(`requires.modules.${k}: "${range}" không phải khoảng semver`);
  }
  for (const [k, fn] of Object.entries(x.lifecycle ?? {})) {
    if (!(LIFECYCLE_KEYS as readonly string[]).includes(k)) bad.push(`lifecycle.${k} không có trong vòng đời (${LIFECYCLE_KEYS.join(', ')})`);
    else if (typeof fn !== 'function') bad.push(`lifecycle.${k} phải là hàm`);
  }
  return bad;
}
