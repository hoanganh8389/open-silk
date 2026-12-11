// @bizcity-layer P module-sdk
// [2026-12-11 11:39 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 02:28 PM Johnny Chu - Chu Hoàng Anh] S005-ML-1 — rút nguyên văn từ open-ketoan packages/module-sdk/src/manifest.ts @ 0237a4d (R-CORE-10, đường A).
// [2026-11-02 12:45 AM Johnny Chu - Chu Hoàng Anh] PHASE-011 — kiểu manifest tối thiểu cho defineModule (bizcity_module@1; schema đầy đủ ở docs/contracts/BIZCITY-MODULE-v1.schema.json)
import { secretDeclErrors, type SecretDecl } from '@bizcity/platform/core/secrets';
/**
 * Phần manifest `bizcity.module.json` mà SDK đọc. Các trường khác giữ nguyên (bộ kiểm SC-CON-2 kiểm theo schema đầy đủ).
 * @bizcity-role CTR
 */
export interface ModuleManifestLike {
  contract: string;
  id: string;
  key: string;
  kind: string;
  version: string;
  label: string;
  requires: { capabilities: string[] };
  actions?: string[];
  waivers?: { rule: string; reason?: string; adr?: string; expires?: string }[];
  // [2026-11-25 08:55 PM Võ Hoàng] FLOW — platform.secrets: bí mật module khai (BIZCITY-SECRETS-v1 §3) (đóng góp)
  /** Bí mật module dùng qua ctx.secrets: `{ name: '<key>.<tên>', scope: 'tenant' | 'book' | 'branch', label }`. Tên không khai bị chặn. */
  secrets?: SecretDecl[];
  [field: string]: unknown;
}

// [2026-11-17 05:30 PM khanhtd] NT-HT-003 — GĐ4 (§14, H13): màn × thao tác của module khai ở manifest extensions.screens[] — Core tự đăng ký (HT12, GET /api/v1/man-hinh)
/**
 * Loại thao tác: xem / ghi (thêm, sửa, duyệt…) / huy (xoá, huỷ) / xuat (xuất Excel).
 * @bizcity-role CTR GRD
 */
export type ModuleScreenKind = 'xem' | 'ghi' | 'huy' | 'xuat';
/**
 * One button on a module screen, guarded by one permission: its label and kind (view, write, cancel or export).
 * @bizcity-role CTR GRD
 */
export interface ModuleScreenOperation { permission: string; label: string; kind: ModuleScreenKind }
/**
 * Một màn của module: `key` = `<module>.<màn>`, mỗi nút (Xem, Thêm, Sửa, Xoá, Duyệt, Xuất, nút riêng) là một thao tác gác bằng một quyền
 * khai ở `permissions[]`. Bắt buộc có thao tác `xem`. Quyền của màn module KHÔNG được quyền Core kéo theo (mặc định cấm, ADR-0027).
 * @bizcity-role CTR GRD
 */
export interface ModuleScreen { key: string; code?: string; group?: string; label: string; path?: string; operations: Record<string, ModuleScreenOperation> }

const SCREEN_KINDS: readonly string[] = ['xem', 'ghi', 'huy', 'xuat'];

/**
 * Màn module khai trong manifest (rỗng khi không khai).
 * @bizcity-role CTR
 */
export const moduleScreens = (m: ModuleManifestLike): ModuleScreen[] =>
  ((m.extensions as { screens?: ModuleScreen[] } | undefined)?.screens ?? []);

/**
 * Lỗi khai màn của module (rỗng = đúng). defineModule dừng nạp khi có lỗi; bộ kiểm module dùng lại.
 * @bizcity-role GRD
 */
export function screenErrors(m: ModuleManifestLike): string[] {
  const bad: string[] = [];
  const declared = new Set(((m.permissions as { key: string }[] | undefined) ?? []).map((p) => p.key));
  const keyRe = new RegExp(`^${m.key.replace(/[-]/g, '\-')}\.[a-z0-9][a-z0-9.-]*$`);
  const seen = new Set<string>();
  for (const s of moduleScreens(m)) {
    const at = `màn ${s.key}`;
    if (!keyRe.test(s.key)) bad.push(`${at}: khoá phải dạng "${m.key}.<màn>"`);
    if (seen.has(s.key)) bad.push(`${at}: khoá trùng`);
    seen.add(s.key);
    if (!s.label?.trim()) bad.push(`${at}: thiếu label`);
    if (s.path !== undefined && s.path !== `/app/${m.key}` && !s.path.startsWith(`/app/${m.key}/`)) bad.push(`${at}: path "${s.path}" phải nằm dưới /app/${m.key}/`);
    if (!s.operations?.xem) bad.push(`${at}: thiếu thao tác "xem"`);
    for (const [k, o] of Object.entries(s.operations ?? {})) {
      if (!SCREEN_KINDS.includes(o.kind)) bad.push(`${at}.${k}: kind "${o.kind}" (cần ${SCREEN_KINDS.join(' / ')})`);
      if (!o.permission?.startsWith(`${m.key}:`)) bad.push(`${at}.${k}: quyền "${o.permission}" phải dạng "${m.key}:<việc>"`);
      else if (!declared.has(o.permission)) bad.push(`${at}.${k}: quyền "${o.permission}" chưa khai ở permissions[]`);
      if (!o.label?.trim()) bad.push(`${at}.${k}: thiếu label`);
    }
  }
  return bad;
}

// [2026-11-25 08:55 PM Võ Hoàng] FLOW — platform.secrets: kiểm khai secrets[] (tên <key>.<tên>, phạm vi tenant / book / branch, nhãn, không trùng) (đóng góp)
/**
 * Bí mật module khai trong manifest (rỗng khi không khai).
 * @bizcity-role CTR
 */
export const moduleSecrets = (m: ModuleManifestLike): SecretDecl[] => (Array.isArray(m.secrets) ? m.secrets : []);
/**
 * Lỗi khai bí mật của module (rỗng = đúng). defineModule dừng nạp khi có lỗi.
 * @bizcity-role GRD
 */
export const secretsErrors = (m: ModuleManifestLike): string[] =>
  m.secrets !== undefined && !Array.isArray(m.secrets) ? ['secrets phải là mảng'] : secretDeclErrors(m.key, moduleSecrets(m));
