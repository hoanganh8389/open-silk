// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-02 07:40 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — "Thông tin thêm" (mockup e1…e4 chủ duyệt 2026-12-02; Q-E-1 một nút Lưu, Q-E-2 hiện bậc nguồn): phần THUẦN.
//   Lõi: screenMeta(…, app) ⇒ form.extension { app, fields }; đọc / ghi qua `<app>.<thực-thể>-ext.get` / `.set` (entity.ts extensionActions);
//   .get trả { <trường>: { value, source } } (source: tenant | org | branch | extension | null), trường sensitive đã che; .set nhận { id, values, scope }.
import type { FieldMeta, ScreenMeta } from './model.js';
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — nhãn nguồn + câu lỗi bước 2 qua khoá `shell` (tham số `t` tuỳ chọn, mặc định tiếng Việt)
import { shellT, type ShellT } from './i18n-core.js';

/**
 * Extension fields of a screen: owning app, field metadata, and the `get` / `set` action ids (`<app>.<entity>-ext.get` / `.set`).
 * @bizcity-role CTR UIX
 */
export interface ExtInfo { app: string; fields: FieldMeta[]; get: string; set: string }
/**
 * Extension field values keyed by field name, each with its value and the source level it came from.
 * @bizcity-role CTR UIX
 */
export type ExtValues = Record<string, { value: unknown; source: string | null }>;

/**
 * Phần mở rộng của màn (null ⇒ màn không khai app / app không có trường). Mã action theo quy ước của lõi: `<app>.<thực-thể>-ext`.
 * @bizcity-role UIX CTR
 */
export function extInfo(meta: ScreenMeta): ExtInfo | null {
  const x = meta.form?.extension;
  if (!x || !x.fields.length) return null;
  const ent = meta.entity.split('.').slice(1).join('.');
  const base = `${x.app}.${ent}-ext`;
  return { app: x.app, fields: x.fields, get: `${base}.get`, set: `${base}.set` };
}

/**
 * Giá trị đã che (lõi thay bằng dấu chấm tròn) ⇒ không gửi lại, ô khoá.
 * @bizcity-role UIX GRD
 */
export const isMasked = (v: unknown): boolean => typeof v === 'string' && v.includes('•');

/**
 * Nhãn nguồn theo bậc (Q-E-2: hiện ngay trên chi tiết). Lưu theo bản ghi / chưa có ⇒ không nhãn.
 * @bizcity-role UIX
 */
export function sourceLabel(source: string | null | undefined, masked = false, t: ShellT = shellT): string | null {
  if (masked) return t('ext.source_masked');
  switch (source) {
    case 'tenant': return t('ext.source_tenant');
    case 'org': return t('ext.source_org');
    case 'branch': return t('ext.source_branch');
    default: return null;
  }
}

/**
 * Giá trị ban đầu cho ô nhập + danh sách ô bị che.
 * @bizcity-role UIX
 */
export function extInitial(v: ExtValues | undefined): { values: Record<string, unknown>; masked: string[] } {
  const values: Record<string, unknown> = {}; const masked: string[] = [];
  for (const [k, x] of Object.entries(v ?? {})) { if (x.value !== null && x.value !== undefined) values[k] = x.value; if (isMasked(x.value)) masked.push(k); }
  return { values, masked };
}

/**
 * Chỉ gửi ô người dùng đã đổi (không gửi lại giá trị cũ, không bao giờ gửi ô bị che). Ô xoá trắng ⇒ null.
 * @bizcity-role UIX
 */
export function extChanged(initial: Record<string, unknown>, now: Record<string, unknown>, masked: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(now)) {
    if (masked.includes(k)) continue;
    const a = initial[k] ?? '', b = now[k] ?? '';
    if (String(a) !== String(b)) out[k] = b === '' ? null : b;
  }
  return out;
}

/**
 * Mọi giá trị trống ⇒ "chưa nhập" (e3).
 * @bizcity-role UIX
 */
export const extEmpty = (v: ExtValues | undefined): boolean => !v || Object.values(v).every((x) => x.value === null || x.value === undefined || x.value === '');

/**
 * Lỗi bước 2 (bản ghi đã lưu, phần mở rộng chưa) — câu nói rõ phần nào đã lưu + cách sửa (e1).
 * @bizcity-role UIX
 */
export function extSaveError(label: string, e: { code?: string; message?: string; details?: { remedy?: { hint?: string } } } | null | undefined, t: ShellT = shellT): string {
  const why = e?.message ?? t('ext.save_why_default');
  const hint = e?.details?.remedy?.hint ?? (e?.code === 'FORBIDDEN' ? t('ext.save_hint_forbidden') : t('ext.save_hint_default'));
  return t('ext.save_step2', { label, why, hint });
}
