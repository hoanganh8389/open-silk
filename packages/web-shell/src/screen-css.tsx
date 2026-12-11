// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-30 08:37 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-30 — CSS dùng chung cho màn danh sách / form / chi tiết của web-shell (trước: mỗi app tự viết)
/**
 * Kiểu cho các lớp `bz-*` của ListScreen / FormSheet / DetailScreen / RefPicker / trạng thái, xuất dạng CHUỖI (như dashboard-css).
 *
 *   import { ScreenStyles } from '@bizcity/web-shell/screen-css';
 *   <ScreenStyles />   // một lần, gần gốc app; app nạp tokens.css của bizcity_ux@1
 *
 * Màu CHỈ token `var(--…)` (SC-UX-1). Không định kiểu khung trang của app (menu, thanh trên) — đó là việc của app.
 * Điện thoại (≤ 640 px): bảng thành thẻ theo nhãn cột (`data-l` nếu có), form một cột, nút đủ rộng để chạm.
 */
import { createElement, Fragment, type ReactElement } from 'react';
import { styleEl } from './style-el.js';
// [2026-12-08 12:36 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3c — danh sách vẽ bằng DataGrid ⇒ ScreenStyles gắn kèm CSS bảng (một thẻ riêng, không trùng lớp với SCREEN_CSS)
import { DATA_GRID_CSS } from './data-grid.js';
// [2026-12-10 06:26 PM Johnny Chu - Chu Hoàng Anh] S046-9 #597 — ScreenStyles gắn kèm CSS KpiStrip (dải số liệu đầu màn danh sách)
import { KPI_STRIP_CSS } from './kpi-strip.js';
// [2026-12-08 12:49 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 4 — ScreenStyles kèm CSS form-kit (Modal / NumInput)
import { FORM_KIT_CSS } from './form-kit.js';
// [2026-12-08 12:58 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 5a — ScreenStyles kèm CSS filter-kit (ô ngày, lịch, khung lọc)
import { FILTER_KIT_CSS } from './filter-kit.js';
// [2026-12-08 01:06 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 5b — ScreenStyles kèm CSS picker-kit
import { PICKER_KIT_CSS } from './picker-kit.js';
// [2026-12-08 01:11 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 6a — ScreenStyles kèm CSS nav-kit (khung app, menu)
import { NAV_KIT_CSS } from './nav-kit.js';
// [2026-12-08 01:21 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 6b — ScreenStyles kèm CSS dock-kit (thẻ màn, thanh cửa sổ)
import { DOCK_KIT_CSS } from './dock-kit.js';
// [2026-12-08 05:51 PM Johnny Chu - Chu Hoàng Anh] S003-21 u2 — ScreenStyles kèm CSS màn Người dùng
import { USERS_CSS } from './users-screen.js';
// [2026-12-08 06:02 PM Johnny Chu - Chu Hoàng Anh] S003-21 u3 — ScreenStyles kèm CSS sheet mời / tạo
import { INVITE_CSS } from './invite-sheet.js';
// [2026-12-08 06:24 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4a — CSS màn Chi tiết người dùng (L-99)
import { USER_DETAIL_CSS } from './user-detail.js';
// [2026-12-08 06:54 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5a — CSS màn Vai & quyền (L-99)
import { ROLES_CSS } from './roles-screen.js';
// [2026-12-08 07:39 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6a — CSS màn Lịch sử vai vào ScreenStyles (L-99)
import { ROLE_HISTORY_CSS } from './role-history.js';

const v = (name: string, fallback?: string) => (fallback ? `var(--${name}, ${fallback})` : `var(--${name})`);
const card = v('card'), border = v('border'), muted = v('muted'), fg = v('foreground'), mfg = v('muted-foreground');
const primary = v('primary'), primarySoft = v('primary-soft'), primaryFg = v('primary-foreground');
const bad = v('destructive'), badSoft = v('destructive-soft'), ok = v('success'), okSoft = v('success-soft');

// [2026-12-01 02:24 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-99 — lớp do ui-kit làm chủ (bz-search · bz-chip · bz-badge · bz-state · bz-btn) KHÔNG định kiểu trần ở đây: nạp cùng UiKitStyles thì hai định nghĩa đè nhau theo thứ tự thẻ <style>.
//   Mỗi lớp đó được định kiểu trong phạm vi màn (tổ tiên / lớp kèm) và tự đặt lại display · padding · viền, nên kết quả như nhau dù có ui-kit hay không.
// [2026-12-04 12:11 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 — .bz-sheet-overlay: mọi sheet của view framework mở thành lớp phủ (panel phải; điện thoại từ dưới lên). Màu nền phủ = token --overlay (ui-kit).
// [2026-12-04 10:47 AM Johnny Chu - Chu Hoàng Anh] DX-UI — chủ báo nút chính "+ Thêm …" nhạt khi rê chuột: `.bz-list button:hover` (0,2,1) mạnh hơn `.bz-list .bz-primary` (0,2,0) ⇒ nền
//   muted + chữ trắng. Hover chung bỏ qua .bz-primary; nút chính hover = --primary-hover (mọi app dùng web-shell).
/**
 * CSS for the generic list, detail, form sheet and filter screens (`.bz-list`, `.bz-detail`, `.bz-sheet` and related classes), scoped so it works with or without the UI kit.
 * @bizcity-role UIX
 */
export const SCREEN_CSS = `
.bz-list,.bz-detail,.bz-sheet{color:${fg};font-family:${v('font-sans', 'Manrope, "Segoe UI", sans-serif')}}
.bz-toolbar,.bz-detail>header{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px}
.bz-toolbar h1,.bz-detail h1{margin:0 auto 0 0;font-size:24px}
.bz-list button,.bz-detail button,.bz-sheet button,.bz-ref button{font:inherit;height:36px;padding:0 14px;border-radius:8px;border:1px solid ${border};background:${card};color:${fg};cursor:pointer}
.bz-list button:not(.bz-primary):hover,.bz-detail button:not(.bz-primary):hover,.bz-sheet button:not(.bz-primary):hover{background:${muted}}
.bz-list button:disabled,.bz-detail button:disabled,.bz-sheet button:disabled{opacity:.55;cursor:default}
.bz-list .bz-primary,.bz-detail .bz-primary,.bz-sheet .bz-primary{background:${primary};border-color:${primary};color:${primaryFg}}
.bz-list .bz-primary:hover:not(:disabled),.bz-detail .bz-primary:hover:not(:disabled),.bz-sheet .bz-primary:hover:not(:disabled){background:${v('primary-hover', 'var(--primary)')};border-color:${v('primary-hover', 'var(--primary)')}}
.bz-list input,.bz-list select,.bz-sheet input,.bz-sheet select,.bz-ref input{font:inherit;height:36px;padding:0 10px;border-radius:8px;border:1px solid ${v('input')};background:${card};color:${fg};box-sizing:border-box}
.bz-toolbar .bz-search,.bz-ref-pop .bz-search{display:inline-block;min-width:260px}
/* [2026-12-09 07:48 PM Johnny Chu - Chu Hoàng Anh] S003-15b — thanh công cụ f15: nhóm nút, vạch ngăn, menu Xuất (details/summary) */
.bz-tb-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.bz-tb-sep{width:1px;align-self:stretch;min-height:24px;background:${border}}
.bz-tb-menu{position:relative}
.bz-tb-menu>summary{display:inline-flex;align-items:center;height:36px;padding:0 14px;border-radius:8px;border:1px solid ${border};background:${card};color:${fg};cursor:pointer;list-style:none}
.bz-tb-menu>summary::-webkit-details-marker{display:none}
.bz-tb-menu>summary:hover{background:${muted}}
.bz-tb-pop{position:absolute;right:0;top:calc(100% + 4px);z-index:20;min-width:160px;display:grid;gap:2px;padding:6px;background:${card};border:1px solid ${border};border-radius:10px;box-shadow:${v('shadow')}}
.bz-tb-pop button{border:0;text-align:left}
@media (max-width:640px){.bz-tb-actions button,.bz-tb-menu>summary{min-height:var(--control)}}
.bz-ref-pop .bz-search{min-width:0;width:100%}
.bz-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}
.bz-chips .bz-chip{display:inline-flex;align-items:center;gap:4px;box-sizing:border-box;height:auto;padding:2px 4px 2px 10px;border:0;border-radius:14px;cursor:default;background:${primarySoft};color:${primary};font-size:13px}
.bz-chips .bz-chip button{height:22px;padding:0 6px;border:0;background:none;color:inherit}
/* [2026-12-02 04:13 PM Johnny Chu - Chu Hoàng Anh] S007-V2-4 — chip "＋ Thêm lọc" (viền đứt như f1) + hàng trong sheet Tất cả bộ lọc */
.bz-chips .bz-chip-add{height:26px;padding:0 10px;border:1px dashed ${primary};background:none;color:${primary};cursor:pointer;font-size:13px}
/* [2026-12-08 09:52 PM Johnny Chu - Chu Hoàng Anh] S003-15a — phạm vi "Đang dùng / Đã lưu trữ" (hai nút dính nhau, nút đang chọn tô màu chính); điện thoại 44 px */
.bz-chips .bz-scope{display:inline-flex;border:1px solid ${border};border-radius:14px;overflow:hidden}
.bz-chips .bz-scope button{height:26px;padding:0 12px;border:0;border-radius:0;background:${card};color:${mfg};font-size:13px}
.bz-chips .bz-scope button[aria-pressed=true]{background:${primarySoft};color:${primary};font-weight:600}
@media (max-width:640px){.bz-chips .bz-scope button{min-height:var(--control)}}
.bz-flt .bz-flt-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.bz-flt .bz-flt-range{display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap}
/* [2026-12-09 08:17 PM Johnny Chu - Chu Hoàng Anh] S003-15c — ô "Kỳ" trước Từ / Đến; điện thoại: một dòng riêng, cao 44 px */
.bz-flt .bz-flt-range .bz-flt-period{width:auto}
/* [2026-12-09 08:33 PM Johnny Chu - Chu Hoàng Anh] S003-15d — ngăn bộ lọc ghim bên trái danh sách (rộng 300 px, cuộn riêng, không lớp phủ); nút ghim trên đầu sheet; điện thoại: không ghim */
.bz-flt header .bz-flt-pin{margin-left:auto;height:28px;padding:0 10px;font-size:13px}
.bz-list.bz-has-pin{position:relative;padding-left:316px;min-height:420px}
.bz-list .bz-flt.bz-flt-pinned{position:absolute;left:0;top:0;bottom:0;width:300px;max-height:none;margin:0;border:1px solid ${border};border-radius:10px;box-shadow:none;transform:none;display:flex;flex-direction:column}
.bz-list .bz-flt.bz-flt-pinned .bz-fields{overflow:auto;flex:1}
@media (max-width:640px){.bz-list.bz-has-pin{padding-left:0;min-height:0}.bz-list .bz-flt.bz-flt-pinned,.bz-flt header .bz-flt-pin{display:none}}
@media (max-width:640px){.bz-flt .bz-flt-range .bz-flt-period{flex:1 1 100%;min-height:var(--control)}}
.bz-flt .bz-flt-checks{display:flex;gap:6px 14px;flex-wrap:wrap}.bz-flt .bz-flt-checks label{display:inline-flex;gap:6px;align-items:center;font-weight:400}
.bz-flt .bz-flt-checks input{height:auto}
.bz-flt .bz-flt-checks label{white-space:nowrap}.bz-flt .bz-flt-checks input,.bz-flt .bz-flt-row>select,.bz-flt .bz-flt-range input{width:auto}
.bz-flt .bz-flt-row>input,.bz-flt .bz-flt-row>select:only-child{flex:1 1 220px}
/* [2026-12-02 06:42 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 — "★ Bộ lọc của tôi ▾" bên phải hàng chip + khung chọn / lưu (mockup f1, f16) */
.bz-chips .bz-views{margin-left:auto;position:relative}
.bz-chips .bz-views-btn{height:28px;padding:0 10px;font-size:13px;font-weight:600}
.bz-views-pop{position:absolute;right:0;top:calc(100% + 4px);z-index:20;min-width:280px;max-width:360px;background:${card};border:1px solid ${border};border-radius:10px;box-shadow:${v('shadow')};padding:8px;display:grid;gap:6px}
.bz-views-pop ul{list-style:none;margin:0;padding:0;display:grid;gap:2px}
.bz-views-pop li{display:flex;gap:4px;align-items:center}
.bz-views-pop li>button:first-child{flex:1;text-align:left;border:0;height:32px}
.bz-views-pop li[aria-current=true]>button:first-child{background:${primarySoft};color:${primary};font-weight:600}
.bz-views-pop .bz-views-del{border:0;height:28px;padding:0 8px;color:${mfg}}
.bz-views-pop .bz-views-save{justify-self:start;height:32px}
.bz-views-form{display:grid;gap:6px}.bz-views-form label{font-size:13px;font-weight:600}.bz-views-form span{display:flex;gap:6px;justify-content:flex-end}
/* [2026-12-03 07:19 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G4 — hai phần "Của tôi" / "Dùng chung · đơn vị", khung "Ai thấy", báo thay, xác nhận xoá, sheet đáy trên điện thoại (mockup bo-loc-dung-chung v1…v4) */
.bz-views-sec{display:grid;gap:2px}.bz-views-sec+.bz-views-sec{border-top:1px solid ${border};padding-top:6px}
.bz-views-sec>b{font-size:12px;color:${mfg};text-transform:uppercase;letter-spacing:.03em}.bz-views-sec>small{font-size:12px}
.bz-views-pop .bz-views-sec li>button:first-child{height:auto;min-height:32px;padding:4px 10px;display:grid;justify-items:start}
.bz-views-sec li small{font-size:11px;color:${mfg};font-weight:400;display:flex;gap:6px;align-items:center}
.bz-views-br{display:inline-flex;height:18px;padding:0 6px;border-radius:6px;background:${v('warning-soft')};color:${v('warning')};font-weight:600}
.bz-views-pop .bz-views-retry{justify-self:start;height:28px}
.bz-views-aud{border:1px solid ${border};border-radius:8px;margin:0;padding:6px 10px;display:grid;gap:4px}.bz-views-aud legend{font-size:13px;font-weight:600;padding:0 4px}
.bz-views-form .bz-views-aud label{font-weight:400;display:flex;gap:6px;align-items:baseline;flex-wrap:wrap}.bz-views-aud input{height:auto;margin:0}
.bz-views-aud .bz-off{color:${mfg}}.bz-views-aud small{font-size:12px}
.bz-views-warn{margin:0;padding:6px 8px;border-radius:6px;font-size:13px;background:${v('warning-soft')};color:${v('warning')}}
.bz-views-confirm{display:grid;gap:6px;padding:8px;border:1px solid ${bad};border-radius:8px}.bz-views-confirm p{margin:0;font-size:13px;color:${mfg}}
.bz-views-confirm span{display:flex;gap:6px;justify-content:flex-end}.bz-list .bz-views-confirm .bz-danger{background:${bad};border-color:${bad};color:${primaryFg}}
@media (max-width:640px){
  .bz-views-pop{position:fixed;left:0;right:0;bottom:0;top:auto;max-width:none;min-width:0;border-radius:16px 16px 0 0;max-height:80vh;overflow:auto;padding:12px 14px 16px}
  .bz-views-pop button{min-height:44px}
}
/* [2026-12-02 07:40 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — "Thông tin thêm" (mockup e1…e4): nhóm trong sheet, mục trên chi tiết, nhãn nguồn theo bậc, "Áp cho" */
.bz-ext{border-top:1px solid ${border};margin:0 20px;padding:12px 0 4px;display:grid;gap:8px}.bz-ext .bz-fields{padding:0}
.bz-ext h3,.bz-ext-sec h3{margin:0;font-size:14px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}.bz-ext h3 small{font-weight:500;color:${mfg};font-size:12px}
.bz-ext-app{display:inline-flex;height:20px;padding:0 8px;border-radius:10px;background:${primarySoft};color:${primary};font-size:12px;font-weight:700;align-items:center}
.bz-ext-sec{background:${card};border:1px solid ${border};border-radius:10px;margin-top:12px;display:grid}
.bz-ext-sec>header{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid ${border}}.bz-ext-sec>header h3{flex:1}
.bz-ext-sec>.bz-info,.bz-ext-sec>.bz-hint,.bz-ext-sec>.bz-state{margin:10px 14px}
.bz-src{display:inline-flex;height:20px;padding:0 7px;border-radius:6px;font-size:11px;font-weight:600;background:${muted};color:${mfg};margin-left:8px;align-items:center}
.bz-src[data-src=org],.bz-src[data-src=branch]{background:${v('warning-soft')};color:${v('warning')}}
.bz-ext-sheet{margin:10px 14px}.bz-scope{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;font-weight:400}.bz-scope.bz-locked{color:${mfg}}
/* [2026-12-02 07:53 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — ô chọn "Áp cho" bị kéo giãn (.bz-field input{width:100%} đứng sau thắng): tăng độ đặc hiệu, lý do khoá xuống dòng */
.bz-field .bz-scope input{width:auto;height:auto;padding:0;margin:0;flex:none}.bz-scope small{flex-basis:100%;padding-left:22px}
@media (max-width:640px){.bz-ext-sheet{margin:10px 0}.bz-ext-sheet footer button{flex:1;height:44px}}
.bz-table{width:100%;border-collapse:collapse;background:${card};border:1px solid ${border};border-radius:10px;overflow:hidden}
.bz-table th,.bz-table td{padding:9px 12px;text-align:left;border-bottom:1px solid ${border}}
.bz-table th{font-size:12px;color:${mfg};background:${muted}}
.bz-table th button{height:auto;padding:0;border:0;background:none;font-size:12px;color:inherit}
.bz-table tbody tr{cursor:pointer}
.bz-table tbody tr:hover td{background:${v('selected')}}
.bz-table tfoot td{font-weight:700;background:${muted};border-top:2px solid ${border};border-bottom:0}
.bz-table th[aria-sort] button{color:${fg};font-weight:700}
.bz-col-money,.bz-col-number{text-align:right;font-variant-numeric:tabular-nums}
.bz-more{margin-top:10px}
/* [2026-12-09 09:17 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-1 — chân danh sách: Đang xem · Đếm tổng · Tải thêm · Mỗi lần tải · Về đầu; điện thoại 44 px, xuống dòng */
.bz-list-foot{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin-top:10px;font-size:13px}
.bz-list-foot .bz-more{margin-top:0}
.bz-list-foot .bz-page-size{display:inline-flex;gap:6px;align-items:center;margin-left:auto}
.bz-list-foot .bz-page-size select{width:auto}
.bz-list-foot .bz-count-err{color:${bad}}
@media (max-width:640px){.bz-list-foot button,.bz-list-foot select{min-height:var(--control)}.bz-list-foot .bz-page-size{margin-left:0}}
.bz-bulk{display:flex;align-items:center;gap:8px;padding:8px 12px;margin-bottom:8px;border-radius:8px;background:${primarySoft}}
.bz-state:is(.bz-loading,.bz-empty,.bz-error,.bz-ok,.bz-forbidden):not(.bz-dash-card *){display:block;text-align:left;justify-items:normal;padding:14px;border-radius:10px;margin:8px 0}
.bz-loading,.bz-empty{color:${mfg};background:${card};border:1px dashed ${border}}
.bz-error{background:${badSoft};color:${bad}}
.bz-ok{background:${okSoft};color:${ok}}
.bz-forbidden{background:${muted};color:${mfg}}
.bz-state:is(.bz-loading,.bz-empty,.bz-forbidden):not(.bz-dash-card *){color:${mfg}}
.bz-state.bz-error:not(.bz-dash-card *){color:${bad}}
.bz-state.bz-ok:not(.bz-dash-card *){color:${ok}}
/* [2026-12-09 10:54 PM Johnny Chu - Chu Hoàng Anh] DX-UI xuất theo cột (doc 43 §4) — câu báo vàng sau khi xuất; gợi ý "N / M cột đang hiện" trong menu Xuất */
.bz-state.bz-warn:not(.bz-dash-card *){display:block;padding:10px 14px;border-radius:10px;margin:8px 0;background:${v('warning-soft')};color:${v('warning')}}
.bz-export-cols{display:block;padding:2px 8px 4px;color:${mfg};font-size:12px}
.bz-tasks ul{list-style:none;margin:0;padding:0}
.bz-task{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid ${border}}
.bz-task .bz-meta{flex:1;color:${mfg};font-size:12px}
.bz-task.bz-overdue .bz-meta{color:${v('warning')}}
.bz-hint{color:${mfg};font-size:13px}
.bz-detail .bz-badge,.bz-bell .bz-badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;background:${muted};color:${mfg};font-size:12px;font-weight:600}
.bz-info{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px 20px;background:${card};border:1px solid ${border};border-radius:10px;padding:16px 18px;margin:0}
.bz-info dt{font-size:12px;color:${mfg}}
.bz-info dd{margin:2px 0 0;font-weight:600}
/* [2026-12-04 06:09 PM Johnny Chu - Chu Hoàng Anh] DX-UI-DETAIL — khối Hoạt động / Chuỗi chứng từ là thẻ như .bz-info; ô ghi chú kiểu ô nhập chuẩn, nút Gửi bên phải;
   dòng thời gian không đánh số (chấm theo loại: tạo = xanh lá, sửa / chuyển = màu chính, ghi chú = viền, lưu trữ = xám); chỉ token. */
.bz-activities,.bz-chain{background:${card};border:1px solid ${border};border-radius:10px;padding:14px 18px 16px;margin:16px 0 0}
.bz-activities h2,.bz-chain h2{display:flex;align-items:center;gap:8px;margin:0 0 12px;font-size:16px}
.bz-activities h2 .bz-count{display:inline-flex;align-items:center;padding:1px 8px;border-radius:999px;background:${muted};color:${mfg};font-size:12px;font-weight:600}
.bz-activities .bz-note{display:grid;gap:8px;margin:0 0 14px}
.bz-activities .bz-note textarea{box-sizing:border-box;width:100%;min-height:76px;resize:vertical;font:inherit;padding:10px 12px;border:1px solid ${v('input', 'var(--border)')};border-radius:8px;background:${card};color:${fg}}
.bz-activities .bz-note textarea::placeholder{color:${v('subtle-foreground', 'var(--muted-foreground)')}}
.bz-activities .bz-note textarea:focus{outline:none;border-color:${primary};box-shadow:0 0 0 3px ${primarySoft}}
.bz-note-bar{display:flex;align-items:center;justify-content:space-between;gap:10px}
.bz-timeline{list-style:none;margin:0;padding:0;position:relative}
.bz-timeline::before{content:"";position:absolute;left:5px;top:6px;bottom:6px;width:2px;background:${border}}
.bz-timeline .bz-act{position:relative;display:grid;grid-template-columns:12px minmax(0,1fr);gap:12px;padding:0 0 14px}
.bz-timeline .bz-act:last-child{padding-bottom:0}
.bz-act-dot{width:12px;height:12px;margin-top:4px;border-radius:50%;background:${primary};box-shadow:0 0 0 3px ${card};position:relative}
.bz-act-create .bz-act-dot{background:${ok}}
.bz-act-note .bz-act-dot{background:${card};border:2px solid ${primary};box-sizing:border-box}
.bz-act-archive .bz-act-dot,.bz-act-system .bz-act-dot{background:${v('subtle-foreground', 'var(--muted-foreground)')}}
.bz-act-line{overflow-wrap:anywhere;white-space:pre-wrap}
.bz-info dd:empty::before{content:"—";color:${v('subtle-foreground', 'var(--muted-foreground)')};font-weight:400}
.bz-activities .bz-meta{margin-top:2px;font-size:12px;color:${mfg}}
.bz-act-who{font-weight:600;color:${fg}}
.bz-chain ol{margin:0;padding-left:20px}
.bz-sheet{max-width:640px;background:${card};border:1px solid ${border};border-radius:12px;box-shadow:${v('shadow')};display:grid}
.bz-sheet-overlay{position:fixed;inset:0;z-index:50;display:flex;justify-content:flex-end;background:${v('overlay')}}
.bz-sheet-overlay>.bz-sheet{width:min(640px,100%);max-width:none;height:100%;margin:0;border-radius:0;border-width:0 0 0 1px;display:flex;flex-direction:column;overflow-y:auto;box-sizing:border-box}
.bz-sheet-overlay>.bz-sheet>footer{margin-top:auto;position:sticky;bottom:0;background:${card}}
@media (prefers-reduced-motion:no-preference){.bz-sheet-overlay>.bz-sheet{animation:bz-sheet-in .16s ease-out}}
@keyframes bz-sheet-in{from{transform:translateX(24px);opacity:.6}to{transform:none;opacity:1}}
@media (max-width:640px){.bz-sheet-overlay{align-items:flex-end}.bz-sheet-overlay>.bz-sheet{width:100%;height:auto;max-height:92vh;border-radius:16px 16px 0 0;border-width:1px 0 0}}
.bz-sheet>header{display:flex;align-items:baseline;gap:10px;padding:16px 20px;border-bottom:1px solid ${border}}
.bz-sheet h2{margin:0;font-size:19px;flex:1}
.bz-fields{padding:16px 20px;display:grid;gap:14px}
.bz-field{display:grid;gap:4px}
.bz-field label{font-size:13px;font-weight:600}
.bz-field input,.bz-field select{width:100%}
.bz-field input[readonly],.bz-field select:disabled{background:${muted};color:${mfg}}
.bz-invalid input,.bz-invalid select{border-color:${bad}}
.bz-field-error{margin:0;font-size:13px;color:${bad}}
.bz-sheet>footer{display:flex;justify-content:flex-end;gap:8px;padding:14px 20px;border-top:1px solid ${border}}
.bz-ref{position:relative}
.bz-ref-value{display:flex;align-items:center;gap:10px;justify-content:space-between;min-height:36px;padding:0 4px 0 10px;border:1px solid ${v('input')};border-radius:8px;background:${card}}
.bz-ref-pop{position:absolute;z-index:20;left:0;right:0;top:calc(100% + 4px);background:${card};border:1px solid ${border};border-radius:10px;box-shadow:${v('shadow')};padding:8px;display:grid;gap:6px;max-height:320px;overflow:auto}
.bz-ref-pop ul{list-style:none;margin:0;padding:0;display:grid}
.bz-ref-pop li button{width:100%;text-align:left;border:0;border-radius:6px}
.bz-ref-pop li[aria-selected=true] button{background:${primarySoft};color:${primary};font-weight:600}
.bz-slot{display:contents}
/* [2026-12-04 10:24 AM Johnny Chu - Chu Hoàng Anh] S005-F8-3 — sheet "Nhập từ tệp" (mockup n1…n7): thanh bốn bước, vùng thả tệp, bảng ghép cột + cột không dùng, ba số, việc nền */
.bz-imp{max-width:860px}
.bz-imp-steps{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;list-style:none;margin:0;padding:0 20px 12px}
.bz-imp-steps li{border-top:4px solid ${border};padding-top:6px;font-size:13px;color:${mfg}}
.bz-imp-steps li[data-done]{border-color:${primary};color:${fg}}
.bz-imp-steps li[aria-current=step]{border-color:${primary};color:${primary};font-weight:600}
.bz-imp-target{margin:0;font-weight:600}
.bz-imp-drop{display:grid;place-items:center;gap:4px;padding:28px 16px;border:2px dashed ${border};border-radius:12px;background:${muted};cursor:pointer;text-align:center}
.bz-imp-drop input{margin-top:8px}
.bz-imp-limits{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;list-style:none;margin:0;padding:0}
.bz-imp-limits li{border:1px solid ${border};border-radius:8px;padding:8px 10px;font-size:13px}
.bz-imp-map{display:grid;grid-template-columns:minmax(0,1fr) 220px;gap:12px;align-items:start}
.bz-imp-map select{width:100%;height:34px;border:1px solid ${v('input')};border-radius:8px;background:${card};color:${fg};font:inherit}
.bz-imp-map tr[data-how=missing] td:first-child{color:${bad};font-weight:600}
.bz-imp .bz-badge[data-how]{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;background:${muted};color:${mfg}}
.bz-imp .bz-badge[data-how=auto]{background:${okSoft};color:${ok}}
.bz-imp .bz-badge[data-how=manual]{background:${primarySoft};color:${primary}}
.bz-imp .bz-badge[data-how=missing]{background:${badSoft};color:${bad}}
.bz-imp-unused{border:1px solid ${border};border-radius:8px;padding:10px;font-size:13px}
.bz-imp-unused ul{margin:6px 0 0;padding-left:18px}
.bz-req{color:${bad}}
.bz-imp-bg{display:grid;gap:6px;padding:10px 12px;border-radius:8px;background:${primarySoft}}
.bz-imp-nums{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.bz-imp-nums span{display:grid;border:1px solid ${border};border-radius:8px;padding:8px 12px;color:${mfg};font-size:13px}
.bz-imp-nums b{font-size:22px;color:${fg}}
.bz-imp-nums span[data-k=bad] b{color:${bad}}
.bz-imp-job{display:grid;gap:8px}
.bz-imp-job progress{width:100%;height:10px;accent-color:${primary}}
.bz-imp footer .bz-imp-foot{margin-right:auto;align-self:center;font-size:13px}
.bz-imp-preview{overflow:auto}
.bz-imp-preview summary{cursor:pointer;font-weight:600;margin-bottom:6px}
/* [2026-12-04 07:19 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 đợt 2 — chuông thông báo (mockup n7 khung chuông) */
.bz-bell{position:relative;display:inline-flex;align-items:center;align-self:center;height:auto}
.bz-bell .bz-bell-btn{position:relative;height:36px;min-width:40px;padding:0 10px;border:1px solid ${border};border-radius:8px;background:${card};color:${fg};font:inherit;cursor:pointer}
.bz-bell .bz-bell-n{position:absolute;top:-6px;right:-6px;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:${bad};color:${card};font-size:11px;line-height:18px}
.bz-bell-pop{position:absolute;z-index:30;right:0;top:calc(100% + 6px);width:360px;max-height:70vh;overflow:auto;background:${card};color:${fg};border:1px solid ${border};border-radius:12px;box-shadow:${v('shadow')}}
.bz-bell-pop header{display:flex;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid ${border}}
.bz-bell-pop header b{flex:1}
.bz-bell-pop .bz-bell-all{height:30px;padding:0 10px;border:0;background:none;color:${primary};font:inherit;cursor:pointer}
.bz-bell-pop ul{list-style:none;margin:0;padding:0}
.bz-bell-pop li button{display:flex;gap:10px;width:100%;text-align:left;padding:10px 14px;border:0;border-bottom:1px solid ${border};background:none;color:${fg};font:inherit;cursor:pointer}
.bz-bell-pop li button:hover{background:${muted}}
.bz-bell-pop li small{display:block}
.bz-bell-pop p{margin:0;padding:12px 14px}
.bz-bell-dot{flex:none;width:8px;height:8px;margin-top:7px;border-radius:50%;background:${primary}}
.bz-bell-dot.bz-off{background:${border}}
@media (max-width:640px){.bz-bell-pop{position:fixed;left:8px;right:8px;top:56px;width:auto}}
@media (max-width:640px){
  .bz-imp-map,.bz-imp-limits,.bz-imp-nums{grid-template-columns:1fr}
  .bz-imp-steps{padding:0 12px 10px}
  .bz-imp footer{flex-direction:column-reverse}
  .bz-imp footer button{width:100%}
}
@media (max-width:640px){
  .bz-toolbar .bz-search{min-width:0;flex:1 1 100%}
  .bz-table thead{display:none}
  .bz-table,.bz-table tbody,.bz-table tfoot,.bz-table tr,.bz-table td{display:block;width:auto}
  .bz-table tfoot td:not([data-l]):empty{display:none}
  .bz-table tr{border-bottom:1px solid ${border};padding:8px 12px}
  .bz-table td{border:0;padding:2px 0;text-align:left}
  .bz-table td[data-l]::before{content:attr(data-l) ": ";color:${mfg};font-size:12px}
  .bz-info{grid-template-columns:1fr}
  .bz-sheet{max-width:none;border-radius:16px 16px 0 0}
  .bz-list button,.bz-detail button,.bz-sheet button{min-height:44px}
}
`;

/**
 * Chèn SCREEN_CSS một lần.
 * @bizcity-role UIX
 */
export function ScreenStyles(): ReactElement {
  // [2026-12-01 09:04 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-99 — qua styleEl (một chỗ chèn <style>, không thoát ký tự khi render máy chủ)
  return createElement(Fragment, null, styleEl('screens', SCREEN_CSS), styleEl('data-grid', DATA_GRID_CSS), styleEl('kpi-strip', KPI_STRIP_CSS), styleEl('form-kit', FORM_KIT_CSS), styleEl('filter-kit', FILTER_KIT_CSS), styleEl('picker-kit', PICKER_KIT_CSS), styleEl('nav-kit', NAV_KIT_CSS), styleEl('dock-kit', DOCK_KIT_CSS), styleEl('users', USERS_CSS), styleEl('invite', INVITE_CSS), styleEl('user-detail', USER_DETAIL_CSS), styleEl('roles', ROLES_CSS), styleEl('role-history', ROLE_HISTORY_CSS));
}
