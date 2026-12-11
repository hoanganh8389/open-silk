// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 10:26 PM Johnny Chu - Chu Hoàng Anh] R-UX-14 / R-UX-13 — kiểu cho DashboardScreen + OpenSilkFooter theo mockup d1 / d3 / d4 đã duyệt
/**
 * CSS của phần dashboard và chân trang, xuất dạng CHUỖI (gói xuất `./* → dist/*.js`, tệp .css riêng không có đường import).
 *
 *   import { DashboardStyles } from '@bizcity/web-shell/dashboard-css';
 *   <DashboardStyles />            // một lần, gần gốc app
 *   // hoặc tự chèn: import { DASHBOARD_CSS } … ; <style>{DASHBOARD_CSS}</style>
 *
 * Luật (bizcity_ux@1 §1, SC-UX-1): màu CHỈ dùng token `var(--…)`, không mã hex — app phải nạp tokens.css của bizcity_ux@1. Chỉ định kiểu lớp của dashboard / chân trang / trạng thái thẻ —
 * lớp của ListScreen, FormSheet… thuộc lane T.
 */
import { type ReactElement } from 'react';
import { styleEl } from './style-el.js';

/** Màu: chỉ token, KHÔNG dự phòng hex (SC-UX-1). Phông: có dự phòng tên phông (không phải màu). */
const v = (name: string, fallback?: string) => (fallback ? `var(--${name}, ${fallback})` : `var(--${name})`);
const card = v('card');
const border = v('border');
const muted = v('muted');
const fg = v('foreground');
const mfg = v('muted-foreground');
const primary = v('primary');

// [2026-12-01 02:24 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-99 — .bz-btn trong phạm vi .bz-dashboard (lớp của ui-kit; trước: trần, và `font:600 14px inherit` không hợp lệ nên trình duyệt bỏ cả dòng phông)
/**
 * CSS string for the dashboard layout, KPI, list and bar cards and footer, built on theme CSS variables.
 * @bizcity-role UIX
 */
export const DASHBOARD_CSS = `
.bz-dashboard{display:grid;gap:16px;align-content:start;color:${fg};font-family:${v('font-sans', 'Manrope, "Segoe UI", sans-serif')}}
.bz-dashboard .bz-head{display:flex;align-items:center;gap:12px}
.bz-dashboard .bz-head h1{margin:0;font-size:26px;flex:1}
.bz-dashboard .bz-btn{display:inline-flex;align-items:center;height:36px;padding:0 14px;border-radius:8px;border:1px solid ${border};background:${card};color:${fg};font:inherit;font-size:14px;font-weight:600;cursor:pointer}
.bz-dashboard .bz-btn:hover{background:${muted}}
.bz-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px}
.bz-dash-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:16px}
.bz-card.bz-dash-card{background:${card};border:1px solid ${border};border-radius:12px;padding:16px 18px;display:grid;gap:12px;align-content:start;min-width:0}
.bz-dash-card header{display:flex;align-items:baseline;gap:8px}
.bz-dash-card h3{margin:0;font-size:15px}
.bz-dash-card header small{margin-left:auto;color:${mfg};font-size:13px}
.bz-kpi-card h3{font-weight:500;color:${mfg};font-size:14px}
.bz-kpi-value{font-size:28px;font-weight:800;font-family:${v('font-mono', '"IBM Plex Mono", monospace')}}
.bz-delta{font-size:13px;font-weight:600;color:${mfg}}
.bz-delta.bz-up{color:${v('success')}}
.bz-delta.bz-down{color:${v('destructive')}}
.bz-dash-list{list-style:none;margin:0;padding:0;display:grid}
.bz-dash-list li{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid ${border};font-size:14px;min-width:0}
.bz-dash-list li:last-child{border-bottom:0}
.bz-dash-list a{color:${primary};text-decoration:none}
.bz-dash-list .bz-meta{margin-left:auto;color:${mfg};font-size:13px;white-space:nowrap}
.bz-tag{display:inline-flex;align-items:center;height:22px;padding:0 9px;border-radius:11px;font-size:12px;font-weight:600;white-space:nowrap;background:${muted};color:${mfg}}
.bz-tag.bz-ok{background:${v('success-soft')};color:${v('success')}}
.bz-tag.bz-warn{background:${v('warning-soft')};color:${v('warning')}}
.bz-tag.bz-bad{background:${v('destructive-soft')};color:${v('destructive')}}
.bz-bars{display:flex;gap:10px;height:250px}
.bz-bar{flex:1;display:flex;flex-direction:column;gap:6px;min-width:0}
.bz-bar-fill{flex:1;display:flex;align-items:flex-end;border-bottom:1px solid ${border}}
.bz-bar-fill i{display:block;width:100%;background:${primary};opacity:.85;border-radius:4px 4px 0 0;min-height:2px}
.bz-bar.bz-current .bz-bar-fill i{opacity:1}
.bz-bar small{text-align:center;font-size:12px;color:${mfg};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media (min-width:1100px){.bz-bars-card{grid-column:span 2}}
.bz-dash-card .bz-state{display:grid;justify-items:center;text-align:center;gap:8px;padding:28px 12px;color:${mfg};font-size:14px}
.bz-dash-card .bz-loading .bz-skeleton{display:block;width:100%;height:96px;border-radius:8px;background:linear-gradient(90deg,${muted} 25%,${v('accent')} 50%,${muted} 75%);background-size:200% 100%;animation:bz-sk 1.2s infinite}
@keyframes bz-sk{to{background-position:-200% 0}}
.bz-dash-card .bz-error{justify-items:start;text-align:left;border:1px solid ${v('destructive')};background:${v('destructive-soft')};border-radius:10px;padding:10px 12px;color:${fg}}
.bz-dash-card .bz-error .bz-code{color:${v('destructive')};font-size:12px}
.bz-footer{color:${mfg}}
@media (max-width:640px){
  .bz-kpis{grid-template-columns:1fr 1fr;gap:10px}
  .bz-dash-grid{grid-template-columns:1fr}
  .bz-kpi-value{font-size:20px}
  .bz-footer{font-size:11px !important}
}
`;

/**
 * Chèn CSS của dashboard + chân trang một lần.
 * @bizcity-role UIX
 */
export function DashboardStyles(): ReactElement {
  // [2026-12-01 09:04 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-99 — qua styleEl (một chỗ chèn <style>, không thoát ký tự khi render máy chủ)
  return styleEl('dashboard', DASHBOARD_CSS);
}
