// @bizcity-layer P module-sdk
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-03 12:40 AM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W5 (SC-LAYER-2): cổng của Platform — Kernel / adapter / phân hệ gắn bản thật ở gốc lắp ráp (app.ts), Platform không import chúng
/**
 * CỔNG (đảo phụ thuộc, TARGET-LAYOUT §2 / LAYOUT-1, LAYOUT-4). Route của Platform / danh mục cần một việc thuộc lớp khác
 * (Kernel đọc sổ, adapter WordPress / kết nối / tra MST) thì gọi corePort(tên); app.ts gắn bản thật bằng
 * provideCorePorts. Phụ thuộc giữa hai phân hệ không đi qua đây: phân hệ dùng tự khai cổng của mình (vd phan-he/ke-toan/ports.ts).
 * Kiểu dữ liệu tối thiểu ở đây — chi tiết ở bên cung cấp.
 */
import type { Db } from '../db/client.js';
import type { AuthContext } from './auth.js';
import { Errors } from './errors.js';

/**
 * Fixed core ports wired by the app: used dimension codes from the ledger, WordPress SSO login, a tenant's primary connection and tax-code lookup.
 * @bizcity-role CTR INT
 */
export interface CorePorts {
  /** Kernel: trong `codes`, mã phân tích nào đã dùng trên sổ (không xoá được). */
  usedDimensionCodes(trx: Db, tenantId: string, kind: string, codes: string[]): Promise<Set<string>>;
  /** Adapter WordPress: đăng nhập bằng vé SSO của trang quản trị bán hàng. */
  wpLogin(ticket: string): Promise<unknown>;
  /** Adapter kết nối: kết nối chính của đơn vị (hệ thống bán hàng). */
  primaryConnection(tenantId: string): Promise<{ url: string; apiKey?: string | null } | null>;
  /** Adapter tra cứu mã số thuế. */
  lookupTaxCode(tenantId: string, taxCode: string): Promise<unknown>;
}

let core: Partial<CorePorts> = {};

/**
 * Gốc lắp ráp (app.ts) gắn bản thật. Gắn lại cùng tên thì thay.
 * @bizcity-role INT RNT
 */
export function provideCorePorts(p: Partial<CorePorts>): void {
  core = { ...core, ...p };
}

/**
 * Cổng bắt buộc: chưa gắn → lỗi rõ (bản cài lắp thiếu).
 * @bizcity-role INT RNT
 */
export function corePort<K extends keyof CorePorts>(name: K): CorePorts[K] {
  const f = core[name];
  if (!f) throw new Error(`Cổng ${String(name)} chưa gắn (app.ts provideCorePorts)`);
  return f;
}


// [2026-11-28 09:41 PM Johnny Chu - Chu Hoàng Anh] S004-W2-3 (PHASE-004 Q-P4-1, R-CORE-8) — CỔNG MỞ CÓ KIỂU: lõi chỉ có cơ chế, nội dung do app cấp. Thay dần `ctx.ledger` (cổng sổ cứng của lõi) và `CorePorts`
// (kiểu đóng, còn lẫn `usedDimensionCodes` / `lookupTaxCode` của kế toán). Nhà cung cấp nhận `PortCall` (giao dịch, người gọi, mã action, effect) để TỰ kiểm luật của nó:
// vd cổng sổ của kế toán kiểm "action đọc không được nộp / huỷ" và "docKey mang tiền tố module" — lõi không biết các luật ấy.

/**
 * Khoá cổng có kiểu: `ctx.port(KEY)` trả đúng kiểu T. Tạo bằng `definePort<T>(tên)` ở gói của bên cấp (vd @bizcity/ledger-port của kế toán).
 * @bizcity-role CTR INT
 */
export interface PortKey<T> { readonly name: string; readonly __type?: T }
/**
 * Ngữ cảnh lời gọi cổng — giao dịch của action đang chạy.
 * @bizcity-role CTR INT
 */
export interface PortCall {
  tx: Db;
  auth: AuthContext | undefined;
  tenantId: string;
  /** Mã action đang gọi cổng (`<module>.<thực thể>.<việc>`) — bên cấp suy ra module gọi. */
  actionId: string;
  effect: 'read' | 'write';
  dryRun: boolean;
}

const PORT_NAME_RE = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$/;
const providers = new Map<string, (c: PortCall) => unknown>();

/**
 * Create a typed `PortKey` for a port name; throws if the name is not lowercase letters, digits and hyphens.
 * @bizcity-role INT CTR
 */
export function definePort<T>(name: string): PortKey<T> {
  if (!PORT_NAME_RE.test(name)) throw new Error(`Tên cổng chữ thường, số, gạch nối: "${name}"`);
  return { name };
}
// [2026-12-06 08:10 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-08 L-176 — trước đây gắn lại cùng tên thì THAY IM LẶNG: hai module cùng cấp một cổng ⇒ bên nạp sau thắng,
//   không dấu vết. Nay theo đúng luật của registerDiagnostics: nạp lại cùng nhà cung cấp (cùng hàm / cùng mã nguồn — buildApp chạy nhiều lần trong test) ⇒ im lặng;
//   nhà cung cấp KHÁC ⇒ vẫn thay nhưng ghi lại (portOverrides) và cảnh báo khi không khai `replaces`. Runner (@bizcity/server) đọc qua checkRegistry().
const overrides: { port: string; reason: string | null }[] = [];
/**
 * Bên cấp gắn bản thật lúc khởi động. Gắn lại cùng tên: cùng nhà cung cấp ⇒ bỏ qua; nhà cung cấp khác ⇒ thay, ghi vào `portOverrides()`.
 * Thay CÓ CHỦ Ý (kiểm thử, nâng cấp nóng, app thay cổng mặc định) thì khai `{ replaces: '<lý do>' }`.
 * @bizcity-role INT RNT
 */
export function providePort<T>(key: PortKey<T>, make: (c: PortCall) => T, opts: { replaces?: string } = {}): void {
  const old = providers.get(key.name);
  if (old && old !== make && String(old) !== String(make)) {
    overrides.push({ port: key.name, reason: opts.replaces ?? null });
    if (!opts.replaces) console.warn(`[ports] cổng ${key.name} bị thay bởi một nhà cung cấp khác mà không khai replaces — xem portOverrides()`);
  }
  providers.set(key.name, make as (c: PortCall) => unknown);
}
/**
 * Các lần một nhà cung cấp KHÁC thay cổng cùng tên (kể từ khi tiến trình chạy; clearPorts xoá).
 * @bizcity-role INT TRS
 */
export function portOverrides(): readonly { port: string; reason: string | null }[] { return overrides; }
/**
 * Return whether a provider is registered for the given port key or name.
 * @bizcity-role INT RNT
 */
export function hasPort(key: PortKey<unknown> | string): boolean { return providers.has(typeof key === 'string' ? key : key.name); }
/**
 * Cổng bắt buộc: chưa có nhà cung cấp ⇒ CAPABILITY_MISSING (501) nêu tên cổng — module cần cổng mà app chưa lắp.
 * @bizcity-role INT RNT
 */
export function resolvePort<T>(key: PortKey<T>, call: PortCall): T {
  const make = providers.get(key.name);
  if (!make) throw Errors.capabilityMissing(`port:${key.name}`);
  return make(call) as T;
}
/**
 * Cổng tuỳ chọn: chưa có ⇒ undefined (cầu nối `ctx.ledger` → cổng `ledger`).
 * @bizcity-role INT RNT
 */
export function findPort<T = unknown>(name: string, call: PortCall): T | undefined {
  const make = providers.get(name);
  return make ? (make(call) as T) : undefined;
}
/**
 * Chỉ cho kiểm thử: bỏ mọi nhà cung cấp.
 * @bizcity-role INT TRS
 */
// [2026-12-05 08:10 PM Johnny Chu - Chu Hoàng Anh] UAR-02b — liệt kê cho facade registry (registry-index.ts), chỉ đọc
export const listPorts = (): string[] => [...providers.keys()].sort();
/**
 * Remove all port providers and recorded overrides (test helper).
 * @bizcity-role TST
 */
export function clearPorts(): void { providers.clear(); overrides.length = 0; }
