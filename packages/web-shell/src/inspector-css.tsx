// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-30 05:47 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 — kiểu thanh + bảng Bàn soi theo mockup ban-soi.html #i1…#i5
/**
 * CSS của Bàn soi, xuất dạng CHUỖI (như dashboard-css: gói xuất `./* → dist/*.js`).
 *
 *   import { InspectorStyles } from '@bizcity/web-shell/inspector-css';
 *   <InspectorStyles />   // một lần, gần gốc app — chỉ khi app gắn InspectorBar
 *
 * Màu CHỈ dùng token `var(--…)` (bizcity_ux@1 §1, SC-UX-1): thanh nền `--foreground`, chữ `--card`; vàng / đỏ dùng bản `-soft` để đọc được trên nền tối.
 * Thanh nằm trong luồng trang (app đặt ngay trên chân trang); bảng mở ĐÈ lên màn, neo vào đáy thanh.
 * Điện thoại (≤ 640 px, Q-I5-4): thanh cao 44 px, bảng thành sheet đáy bo góc, bảng biểu thành thẻ (mỗi ô một dòng có nhãn `data-l`).
 */
import { type ReactElement } from 'react';
import { styleEl } from './style-el.js';

const v = (name: string, fallback?: string) => (fallback ? `var(--${name}, ${fallback})` : `var(--${name})`);
const card = v('card'), border = v('border'), muted = v('muted'), fg = v('foreground'), mfg = v('muted-foreground');
const warn = v('warning'), warnSoft = v('warning-soft'), bad = v('destructive'), badSoft = v('destructive-soft'), ok = v('success'), okSoft = v('success-soft');
const primary = v('primary'), primarySoft = v('primary-soft');
const mono = v('font-mono', '"IBM Plex Mono", ui-monospace, monospace');

// [2026-12-01 02:24 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-99 — .bz-chip · .bz-btn trong phạm vi .bz-ins (lớp của ui-kit). Trước: nút của Bàn soi mượn kiểu .bz-btn của dashboard-css — app không nạp DashboardStyles thì nút không có kiểu.
/**
 * CSS for the inspector bar and its panels (`.bz-ins*`), with chip and button styles scoped under `.bz-ins`.
 * @bizcity-role UIX TRS
 */
export const INSPECTOR_CSS = `
.bz-ins{position:relative;font-family:${v('font-sans', 'Manrope, "Segoe UI", sans-serif')};color:${fg};z-index:30}
.bz-ins .bz-mono{font-family:${mono}}
.bz-ins-bar{height:40px;background:${fg};color:${card};display:flex;align-items:center;gap:4px;padding:0 12px;font-size:14px;white-space:nowrap;overflow:hidden}
.bz-ins-it{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border-radius:6px;background:none;border:0;color:inherit;font:inherit;cursor:default}
button.bz-ins-it{cursor:pointer}
button.bz-ins-it:hover,.bz-ins-it.bz-on{background:color-mix(in srgb,${card} 14%,transparent)}
.bz-ins-lbl{opacity:.72}
.bz-ins-bar b{font-weight:700}
.bz-ins-bar .bz-warn b{color:${warnSoft}}
.bz-ins-bar .bz-bad b{color:${badSoft}}
.bz-ins-sp{flex:1}
.bz-ins-tid{opacity:.85}
.bz-ins-nav{background:none;border:0;color:inherit;font:inherit;cursor:pointer;padding:0 2px}
.bz-ins-mode{font-size:12px;padding:1px 8px;border-radius:10px;background:${warnSoft};color:${fg};font-weight:700}
.bz-ins-st{display:inline-flex;height:18px;align-items:center;padding:0 7px;border-radius:9px;font-size:12px;font-weight:600;background:${muted};color:${mfg}}
.bz-ins-st.bz-ok{background:${okSoft};color:${ok}}
.bz-ins-st.bz-warn{background:${warnSoft};color:${warn}}
.bz-ins-st.bz-bad{background:${badSoft};color:${bad}}
.bz-ins-panel{position:absolute;left:0;right:0;bottom:100%;height:min(560px,70vh);background:${card};border-top:1px solid ${v('border-strong')};box-shadow:0 -12px 32px color-mix(in srgb,${fg} 14%,transparent);display:grid;grid-template-rows:48px 1fr}
.bz-ins-grab{display:none}
.bz-ins-tabs{display:flex;align-items:center;gap:4px;padding:0 14px;border-bottom:1px solid ${border};overflow:hidden}
.bz-ins-tabs button[role=tab]{padding:7px 12px;border-radius:6px;font:inherit;font-size:14px;color:${mfg};background:none;border:0;cursor:pointer;white-space:nowrap}
.bz-ins-tabs button[role=tab].bz-on{background:${muted};color:${fg};font-weight:700}
.bz-ins-tabs button[role=tab]:disabled{opacity:.5;cursor:default}
.bz-ins-tabs em{font-style:normal;font-size:12px;margin-left:4px;padding:0 6px;border-radius:8px;background:${muted}}
.bz-ins-tabs em.bz-warn{background:${warnSoft};color:${warn}}
.bz-ins-tabs em.bz-bad{background:${badSoft};color:${bad}}
.bz-ins-x{background:none;border:0;font:inherit;color:${mfg};cursor:pointer;padding:4px 8px}
.bz-ins-note{font-size:13px;color:${mfg}}
.bz-ins-body{padding:14px 18px;overflow:auto;display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start;min-height:0}
.bz-ins-body>*{min-width:0}
.bz-ins-c{display:none}
.bz-ins-row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.bz-ins .bz-chip{height:30px;padding:0 11px;border:1px solid ${border};border-radius:15px;display:inline-flex;align-items:center;gap:6px;font:inherit;font-size:13px;background:${card};color:${fg};cursor:pointer}
.bz-ins .bz-chip.bz-on{background:${primarySoft};border-color:${primary};color:${primary};font-weight:600}
.bz-ins-kpis{display:grid;grid-template-columns:repeat(6,1fr);gap:10px}
.bz-ins-kpi{border:1px solid ${border};border-radius:10px;padding:10px 12px}
.bz-ins-kpi small{color:${mfg};font-size:13px}
.bz-ins-kpi div{font-size:22px;font-weight:800;margin-top:2px}
.bz-ins-kpi.bz-warn{border-color:${warn};background:${warnSoft}}
.bz-ins-kpi.bz-bad{border-color:${bad};background:${badSoft}}
.bz-ins-box{border:1px solid ${border};border-radius:10px;padding:12px 14px}
.bz-ins-box h4{margin:0 0 8px;font-size:14px}
.bz-ins-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,520px);gap:16px;align-items:start}
.bz-ins-two>:only-child{grid-column:1 / -1}
.bz-ins-env{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;margin:0;font-size:13px}
.bz-ins-env dt{color:${mfg}}
.bz-ins-env dd{margin:0;overflow-wrap:anywhere}
.bz-ins-tree{list-style:none;margin:0;padding:0;display:grid;gap:3px;font-size:13px}
.bz-ins-tree li.bz-bad{color:${bad}}
.bz-ins-hint{font-size:13px;color:${mfg};border-left:3px solid ${primary};padding:4px 10px;background:${primarySoft};border-radius:0 6px 6px 0}
.bz-ins-table{width:100%;border-collapse:collapse;font-size:14px}
.bz-ins-table th,.bz-ins-table td{padding:8px 10px;text-align:left;border-bottom:1px solid ${border};white-space:nowrap}
.bz-ins-table th{font-size:12px;color:${mfg};font-weight:600;background:${muted}}
.bz-ins-table .bz-num{text-align:right;font-family:${mono}}
.bz-ins-table td.bz-ins-sql{font-size:13px;white-space:normal;max-width:760px}
.bz-ins-table tr.bz-warn td{background:${warnSoft}}
.bz-ins-table tr.bz-bad td{background:${badSoft}}
.bz-ins-center{display:grid;place-items:center;text-align:center;padding:20px;gap:10px;align-content:center}
.bz-ins-center h4{margin:0;font-size:17px}
.bz-ins-center p{margin:0;color:${mfg};font-size:14px;max-width:560px}
.bz-ins-err{border:1px solid ${bad};background:${badSoft};border-radius:10px;padding:12px 14px;text-align:left;font-size:14px;display:grid;gap:4px;max-width:640px}
.bz-ins-err.bz-ins-forbidden{border-color:${border};background:${muted}}
.bz-ins-err code{font-size:12px;color:${bad}}
.bz-ins .bz-btn{display:inline-flex;align-items:center;height:36px;padding:0 14px;border-radius:8px;border:1px solid ${border};background:${card};color:${fg};font:inherit;font-size:14px;font-weight:600;cursor:pointer}
.bz-ins .bz-btn:hover{background:${muted}}
.bz-ins .bz-btn.bz-pri{background:${primary};border-color:${primary};color:${v('primary-foreground')}}
@media (max-width:640px){
  .bz-ins-bar{height:44px;font-size:13px;gap:2px;padding:0 8px}
  .bz-ins-it{padding:0 7px}
  .bz-ins-f,.bz-ins-bar .bz-ins-mode,.bz-ins-tabs .bz-ins-note{display:none}
  .bz-ins-c{display:inline-flex}
  .bz-ins-panel{height:min(610px,75vh);border-radius:18px 18px 0 0;border-top:0;grid-template-rows:22px 46px 1fr}
  .bz-ins-grab{display:block;width:44px;height:5px;border-radius:3px;background:${v('border-strong')};margin:9px auto 0}
  .bz-ins-tabs{gap:2px;padding:0 8px;overflow-x:auto}
  .bz-ins-tabs button[role=tab]{padding:6px 8px;font-size:13px}
  .bz-ins-body{padding:12px}
  .bz-ins-kpis{grid-template-columns:repeat(2,1fr)}
  .bz-ins-two{grid-template-columns:minmax(0,1fr)}
  .bz-ins-table thead{display:none}
  .bz-ins-table,.bz-ins-table tbody,.bz-ins-table tr,.bz-ins-table td{display:block;width:auto}
  .bz-ins-table tr{border:1px solid ${border};border-radius:10px;padding:8px 10px;margin-bottom:8px}
  .bz-ins-table td{border:0;padding:2px 0;white-space:normal;text-align:left;word-break:break-all}
  .bz-ins-table td::before{content:attr(data-l) ": ";color:${mfg};font-size:12px;font-family:${v('font-sans', 'Manrope, "Segoe UI", sans-serif')}}
  .bz-ins-table .bz-num{text-align:left}
}
`;

/**
 * Chèn INSPECTOR_CSS một lần.
 * @bizcity-role UIX
 */
export function InspectorStyles(): ReactElement {
  // [2026-12-01 09:04 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-99 — qua styleEl (một chỗ chèn <style>, không thoát ký tự khi render máy chủ)
  return styleEl('inspector', INSPECTOR_CSS);
}
