// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 12:00 AM Johnny Chu - Chu Hoàng Anh] M2 S003-12 — CSS thành phần ui-kit: tiền tố bz-, chỉ var(--tên) (SC-UX-1 — không mã màu ở đây),
//   thẻ không đổ bóng (viền 1 px, chuẩn §1), điện thoại ≥ 360 px: sheet toàn màn (R-UX-12).
const BASE_CSS = `
.bz-panel,.bz-panel *,.bz-search,.bz-search *,.bz-btn,.bz-chip{box-sizing:border-box}
.bz-btn{display:inline-flex;align-items:center;justify-content:center;gap:var(--space-2);height:var(--control-sm);padding:0 var(--space-4);border-radius:var(--radius-sm);border:1px solid var(--border);background:var(--card);color:var(--foreground);font:inherit;font-weight:600;cursor:pointer;white-space:nowrap}
.bz-btn:hover:not(:disabled){background:var(--muted)}
.bz-btn:disabled{opacity:.55;cursor:not-allowed}
.bz-btn-primary{background:var(--primary);border-color:var(--primary);color:var(--primary-foreground)}
.bz-btn-primary:hover:not(:disabled){background:var(--primary-hover)}
.bz-btn-danger{background:var(--destructive);border-color:var(--destructive);color:var(--primary-foreground)}
.bz-btn-ghost{background:none;border-color:transparent}
.bz-btn-sm{height:30px;padding:0 var(--space-3);font-size:var(--fs-sm)}
.bz-badge{display:inline-flex;align-items:center;gap:var(--space-1);padding:2px var(--space-2);border-radius:999px;font-size:var(--fs-xs);font-weight:600;background:var(--muted);color:var(--muted-foreground)}
.bz-badge-success{background:var(--success-soft);color:var(--success)}
.bz-badge-warning{background:var(--warning-soft);color:var(--warning)}
.bz-badge-danger{background:var(--destructive-soft);color:var(--destructive)}
.bz-badge-info{background:var(--primary-soft);color:var(--primary)}
.bz-chip{height:30px;padding:0 var(--space-3);border-radius:999px;border:1px solid var(--border);background:var(--card);color:var(--foreground);font:inherit;font-size:var(--fs-sm);cursor:pointer}
.bz-chip[aria-pressed="true"]{background:var(--primary-soft);border-color:var(--primary);color:var(--primary)}
.bz-search{display:flex;align-items:center;gap:var(--space-2);height:var(--control-sm);padding:0 var(--space-3);border:1px solid var(--input);border-radius:var(--radius-sm);background:var(--card)}
.bz-search input{flex:1;min-width:0;border:0;outline:0;background:none;font:inherit;color:var(--foreground)}
.bz-tabs{display:flex;gap:var(--space-1);border-bottom:1px solid var(--border)}
.bz-tabs button{padding:var(--space-2) var(--space-3);border:0;border-bottom:2px solid transparent;background:none;font:inherit;color:var(--muted-foreground);cursor:pointer}
.bz-tabs button[aria-selected="true"]{color:var(--foreground);border-bottom-color:var(--primary);font-weight:600}
.bz-tabs .bz-n{margin-left:var(--space-1);color:var(--subtle-foreground);font-size:var(--fs-xs)}
.bz-card{background:var(--card);border:1px solid var(--border);border-radius:var(--radius);padding:var(--space-4)}
.bz-pager{display:flex;align-items:center;gap:var(--space-2);justify-content:flex-end;color:var(--muted-foreground);font-size:var(--fs-sm)}
.bz-state{display:grid;justify-items:center;gap:var(--space-2);padding:var(--space-8) var(--space-4);text-align:center;color:var(--muted-foreground)}
.bz-state h4{margin:0;color:var(--foreground);font-size:var(--fs-lg)}
.bz-state p{margin:0;max-width:52ch}
.bz-state-error h4{color:var(--destructive)}
.bz-state .bz-hint{color:var(--foreground)}
.bz-state code{font-family:var(--font-mono);font-size:var(--fs-xs);color:var(--subtle-foreground)}
.bz-empty-art .bz-ea-box{fill:var(--primary-soft);stroke:var(--primary);stroke-width:1.5}.bz-empty-art .bz-ea-line{stroke:var(--primary);stroke-width:1.5}.bz-empty-art .bz-ea-bar{fill:var(--border)}.bz-empty-art .bz-ea-dot{fill:var(--card);stroke:var(--primary);stroke-width:1.5}.bz-empty-art .bz-ea-plus{stroke:var(--primary-hover);stroke-width:1.8;stroke-linecap:round}
.bz-empty-actions{display:flex;flex-wrap:wrap;gap:var(--space-2);justify-content:center}
.bz-page-head{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:var(--space-3);padding:var(--space-3) 0}
.bz-page-title{display:flex;flex-wrap:wrap;align-items:baseline;gap:var(--space-2);min-width:0}
.bz-page-title h1{margin:0;font-size:var(--fs-xl);color:var(--foreground)}
.bz-page-code{font-family:var(--font-mono);font-size:var(--fs-xs);color:var(--muted-foreground);background:var(--muted);border-radius:var(--radius-sm);padding:0 var(--space-1)}
.bz-page-info{display:inline-grid;place-items:center;width:16px;height:16px;border-radius:50%;border:1px solid var(--border-strong);color:var(--muted-foreground);font-size:var(--fs-xs);font-style:italic;cursor:help}
.bz-page-note{flex-basis:100%;margin:0;color:var(--muted-foreground);font-size:var(--fs-sm)}
.bz-page-actions{display:flex;flex-wrap:wrap;gap:var(--space-2);align-items:center}
.bz-page-extra{display:contents}
.bz-page-ico{display:inline-block}
.bz-spin{animation:bz-spin 1s linear infinite}@keyframes bz-spin{to{transform:rotate(360deg)}}
.bz-print-org{display:none}
@media print{.bz-print-org{display:block;flex-basis:100%;font-weight:600}.bz-page-actions,.bz-page-info{display:none}}
.bz-skeleton{display:block;width:min(420px,80%);height:12px;border-radius:6px;background:var(--muted)}
.bz-locked{display:inline-grid;gap:2px;justify-items:start;justify-self:start}
.bz-locked small{color:var(--muted-foreground);font-size:var(--fs-xs)}
.bz-toast{position:fixed;right:var(--space-4);bottom:var(--space-4);z-index:60;padding:var(--space-3) var(--space-4);border-radius:var(--radius-sm);background:var(--card);border:1px solid var(--border);border-left:4px solid var(--success)}
.bz-toast-err{border-left-color:var(--destructive)}
.bz-overlay{position:fixed;inset:0;z-index:50;background:var(--overlay);display:flex;justify-content:flex-end}
.bz-overlay-center{align-items:center;justify-content:center}
.bz-panel{background:var(--card);display:grid;grid-template-rows:auto 1fr auto;max-height:100%;width:min(560px,100%);border-left:1px solid var(--border)}
.bz-panel header,.bz-panel footer{display:flex;align-items:center;gap:var(--space-2);padding:var(--space-3) var(--space-4);border-bottom:1px solid var(--border)}
.bz-panel footer{border-bottom:0;border-top:1px solid var(--border);justify-content:flex-end}
.bz-panel header h3{margin:0;flex:1;font-size:var(--fs-lg)}
.bz-panel .bz-body{overflow:auto;padding:var(--space-4)}
.bz-panel .bz-err{color:var(--destructive);font-size:var(--fs-sm);margin-right:auto}
.bz-dialog{width:min(460px,calc(100% - 32px));border:1px solid var(--border);border-radius:var(--radius)}
.bz-dialog .bz-body input{width:100%;height:var(--control-sm);margin-top:var(--space-2);padding:0 var(--space-3);border:1px solid var(--input);border-radius:var(--radius-sm);font:inherit}
@media (max-width:640px){.bz-panel{width:100%;border-left:0}}
/* [2026-12-08 08:50 PM Johnny Chu - Chu Hoàng Anh] S003-21 u8a — điện thoại: Sheet thành sheet đáy (hộp xác nhận giữa màn giữ nguyên), nút / ô 44 px, nút ở chân chia đều */
@media (max-width:640px){.bz-overlay:not(.bz-overlay-center){align-items:flex-end}.bz-overlay:not(.bz-overlay-center)>.bz-panel{max-height:92vh;border-top:1px solid var(--border);border-radius:var(--radius) var(--radius) 0 0}.bz-panel footer{flex-wrap:wrap}.bz-panel footer .bz-btn{flex:1 1 0;min-height:var(--control)}.bz-panel header .bz-btn{min-width:var(--control);min-height:var(--control)}.bz-panel .bz-body input,.bz-panel .bz-body select,.bz-panel .bz-body textarea{min-height:var(--control)}}
`;
// [2026-12-01 06:21 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — mã ghép 4 số (PinDisplay / PinInput); chỉ var(--tên)
/**
 * Token-only CSS for the 4-digit pairing code display and input (`.bz-pin*` classes).
 * @bizcity-role UIX
 */
export const PIN_CSS = `
.bz-pin-box{display:flex;align-items:center;gap:var(--space-5);flex-wrap:wrap;border:1px solid var(--border);border-radius:var(--radius);padding:var(--space-3) var(--space-4);background:var(--background)}
.bz-pin-box small,.bz-pin-in small{color:var(--muted-foreground);font-size:var(--fs-xs)}
.bz-pin{display:flex;gap:var(--space-2);margin-top:var(--space-1)}
.bz-pin b,.bz-pin input{box-sizing:border-box;width:52px;height:62px;border-radius:var(--radius-sm);border:1px solid var(--border-strong);background:var(--card);color:var(--foreground);display:grid;place-items:center;text-align:center;font:800 30px var(--font-mono);padding:0}
.bz-pin input{width:46px;height:54px;font-size:24px}
.bz-pin input:focus,.bz-pin input.bz-pin-cur{outline:none;border:2px solid var(--primary)}
.bz-pin input[aria-invalid=true]{border-color:var(--destructive)}
.bz-pin-meta{display:grid;gap:var(--space-1);justify-items:start;font-size:var(--fs-sm);color:var(--muted-foreground)}
.bz-pin-dead .bz-pin b{color:var(--subtle-foreground);text-decoration:line-through}
.bz-pin-in{display:grid;gap:var(--space-1)}.bz-pin-in .bz-err{color:var(--destructive);font-size:var(--fs-sm)}
`;

/**
 * CSS thành phần ui-kit (gồm mã ghép).
 * @bizcity-role UIX
 */
export const UI_KIT_CSS = BASE_CSS + PIN_CSS;
