// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 12:00 AM Johnny Chu - Chu Hoàng Anh] M2 S003-12 — token một nguồn của bizcity_ux@1 (chuẩn §1): giá trị chép từ token open-cake đã duyệt
//   (docs/ui/mockup-src/tokens.css) + --brand của BRAND.md + phông / thang khoảng cách của chuẩn (Q-UX-2, §1). ĐÂY là nơi DUY NHẤT có mã màu (SC-UX-1);
//   thành phần chỉ đọc var(--tên). Chế độ tối: chuẩn chưa có giá trị đã duyệt (Q-UX-3 "bật sau") ⇒ chưa khai, không tự chọn màu.
// [2026-12-04 05:36 PM Johnny Chu - Chu Hoàng Anh] UX-0.3 — chủ chốt 2026-12-04 "chuẩn hoá style màu sắc theo như open-ketoan" (bizcity_ux@1 0.3.0-draft, bizcity-platform #59):
//   MÀU đổi sang bộ "Sáng" của open-ketoan (lib/giaoDien.ts MAU_GOC[0]: base #235da7, nav #1c2b45; sắc độ theo color-mix của styles/giao-dien-xanh.css + màu trạng thái
//   của styles/theme.css, chép ra mã cố định). Tên token, phông, bán kính, khoảng cách KHÔNG đổi. Tương phản (WCAG): chữ trắng / màu chính 6,57; chữ xám / nền 5,04.

/**
 * Tên token mà thành phần của ui-kit và web-shell đọc. App có thể đè giá trị, không đổi tên.
 * @bizcity-role CTR UIX
 */
export const TOKEN_NAMES = [
  'background', 'card', 'popover', 'muted', 'accent',
  'border', 'input', 'border-strong',
  'foreground', 'muted-foreground', 'subtle-foreground',
  'primary', 'primary-hover', 'primary-soft', 'primary-foreground',
  'brand', 'brand-ink',
  'success', 'success-soft', 'warning', 'warning-soft', 'destructive', 'destructive-soft', 'info',
  'selected', 'overlay', 'shadow',
  'font-sans', 'font-mono',
  'fs-xs', 'fs-sm', 'fs-md', 'fs-lg', 'fs-xl', 'fs-2xl',
  'radius', 'radius-sm', 'radius-lg', 'control', 'control-sm',
  'space-1', 'space-2', 'space-3', 'space-4', 'space-5', 'space-6', 'space-7', 'space-8',
] as const;

/**
 * Màu nhấn theo app (chuẩn Q-UX-1, `<html data-accent="…">`). Chỉ các bản đã duyệt trong mockup.
 * @bizcity-role CTR UIX
 */
export const ACCENTS = ['blue', 'red', 'ink'] as const;

/**
 * Default design-token CSS: `:root` custom properties for colours, spacing, type and radius, plus `html[data-accent]` overrides for the red and ink accents.
 * @bizcity-role UIX
 */
export const TOKENS_CSS = `:root{color-scheme:light;
--background:#e9edf4;--card:#ffffff;--popover:#ffffff;--muted:#e7ecf2;--accent:#dee6ef;
--border:#c9d1de;--input:#b6c1d0;--border-strong:#a4afc1;
--foreground:#1c273b;--muted-foreground:#5a6574;--subtle-foreground:#838c9b;
--primary:#235da7;--primary-hover:#1f5293;--primary-soft:#dce5f1;--primary-foreground:#ffffff;
--brand:#E6040E;--brand-ink:#13171A;
--success:#1e8a52;--success-soft:#e5f5ec;--warning:#a86a00;--warning-soft:#fdf3dc;--destructive:#c0392b;--destructive-soft:#fbe9e7;--info:#235da7;
--selected:var(--primary-soft);--overlay:rgba(28,43,69,.28);--shadow:0 1px 2px rgba(28,43,69,.08);
--font-sans:Manrope,"Segoe UI",Roboto,sans-serif;--font-mono:"IBM Plex Mono",ui-monospace,Consolas,monospace;
--fs-xs:12px;--fs-sm:14px;--fs-md:15px;--fs-lg:17px;--fs-xl:20px;--fs-2xl:26px;
--radius:12px;--radius-sm:8px;--radius-lg:16px;--control:44px;--control-sm:36px;
--space-1:4px;--space-2:8px;--space-3:12px;--space-4:16px;--space-5:20px;--space-6:24px;--space-7:28px;--space-8:32px}
html[data-accent="red"]{--primary:#d0021b;--primary-hover:#a80116;--primary-soft:#fff1f2}
html[data-accent="ink"]{--primary:#1a1a1a;--primary-hover:#000000;--primary-soft:#ececec}`;
