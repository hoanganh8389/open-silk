// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 06:48 PM Johnny Chu - Chu Hoàng Anh] DT-UI-1 — kiểu cho thành phần Dual Trust UI (mockup t01, t03, t06). Màu chỉ token (SC-UX-1); xanh (--success) chỉ cho lớp bz-trust-ok.
/**
 *   import { TrustStyles } from '@bizcity/web-shell/trust-css';
 *   <TrustStyles />            // một lần, gần gốc app (cần tokens của bizcity_ux@1 + UiKitStyles cho Sheet)
 */
import { type ReactElement } from 'react';
import { styleEl } from './style-el.js';

const v = (name: string, fallback?: string) => (fallback ? `var(--${name}, ${fallback})` : `var(--${name})`);

/**
 * CSS string for trust UI: status badges by tone, the trust entry button and the trust center layout.
 * @bizcity-role UIX TRS
 */
export const TRUST_CSS = `
.bz-trust-badge{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:3px 10px;font-size:13px;font-weight:600;white-space:nowrap;border:1px solid transparent}
.bz-trust-icon{flex:none}
.bz-trust-ok{background:${v('success-soft')};color:${v('success')}}
.bz-trust-bad{background:${v('destructive-soft')};color:${v('destructive')}}
.bz-trust-warn{background:${v('warning-soft')};color:${v('warning')}}
.bz-trust-neutral{background:${v('muted')};color:${v('foreground')}}
.bz-trust-muted{background:${v('accent')};color:${v('muted-foreground')}}
.bz-trust-entry{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 12px;border-radius:999px;border:1px solid ${v('border')};font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.bz-trust-entry:focus-visible{outline:2px solid ${v('primary')};outline-offset:2px}
.bz-trust-more{font-weight:500}
.bz-trust-center{display:grid;gap:16px;font-family:${v('font-sans', 'Manrope, "Segoe UI", sans-serif')};color:${v('foreground')}}
.bz-trust-intro{margin:0;color:${v('muted-foreground')};font-size:14px}
.bz-trust-reload{justify-self:start;min-height:40px;padding:0 14px;border-radius:8px;border:1px solid ${v('border')};background:${v('card')};color:${v('foreground')};font:inherit;font-size:14px;font-weight:600;cursor:pointer}
.bz-trust-reload:disabled{cursor:progress;color:${v('muted-foreground')}}
.bz-trust-layer{background:${v('card')};border:1px solid ${v('border')};border-radius:12px;padding:14px 16px;display:grid;gap:10px}
.bz-trust-layer header{display:flex;align-items:center;gap:10px}
.bz-trust-layer h4{margin:0;font-size:15px;flex:1}
.bz-trust-table{width:100%;border-collapse:collapse;font-size:14px}
.bz-trust-table th{text-align:left;font-size:12px;color:${v('muted-foreground')};font-weight:600;padding:6px 8px;border-bottom:1px solid ${v('border')}}
.bz-trust-table td{padding:8px;border-bottom:1px solid ${v('muted')};vertical-align:top}
.bz-trust-check{display:block;font-weight:500}
.bz-trust-note{display:block;color:${v('muted-foreground')};font-size:12px;margin:2px 0 0}
.bz-trust-src{color:${v('muted-foreground')};font-family:${v('font-mono', '"IBM Plex Mono", monospace')};font-size:12px}
.bz-trust-empty{margin:0;color:${v('muted-foreground')};font-size:14px}
.bz-trust-acc{display:grid;gap:4px;padding:10px 12px;border-radius:8px;background:${v('muted')};font-size:14px}
.bz-trust-acc small{color:${v('muted-foreground')};font-size:13px}
.bz-kpi-evidence{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;font-size:13px}
.bz-kpi-semantic{display:block;color:${v('muted-foreground')};font-size:13px}
.bz-kpi-evidence a{color:${v('primary')}}
.bz-ev-link{background:none;border:0;padding:0;color:${v('primary')};font:inherit;font-size:13px;text-decoration:underline;cursor:pointer;min-height:24px}
.bz-ev-link:focus-visible{outline:2px solid ${v('primary')};outline-offset:2px}
.bz-ev{display:grid;gap:14px;font-family:${v('font-sans', 'Manrope, "Segoe UI", sans-serif')};color:${v('foreground')}}
.bz-ev-head{display:flex;align-items:baseline;flex-wrap:wrap;gap:8px 12px}
.bz-ev-value{font-size:28px;font-weight:800;font-family:${v('font-mono', '"IBM Plex Mono", monospace')}}
.bz-ev-list{margin:0;display:grid}
.bz-ev-row{display:grid;grid-template-columns:140px minmax(0,1fr);gap:12px;padding:10px 0;border-bottom:1px solid ${v('muted')};font-size:14px}
.bz-ev-row dt{color:${v('muted-foreground')}}
.bz-ev-row dd{margin:0;overflow-wrap:anywhere}
.bz-ev-none{color:${v('muted-foreground')}}
.bz-ev-hash{font-size:12px}
.bz-ev-missing{background:${v('warning-soft')};color:${v('warning')};border-radius:10px;padding:12px 14px;font-size:14px}
.bz-ev-missing ul{margin:6px 0 0;padding-left:18px;display:grid;gap:4px}
.bz-ev-counts{margin:0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:8px}
.bz-ev-counts li{display:inline-flex;align-items:center;gap:6px}
.bz-ev-note{margin:0;color:${v('muted-foreground')};font-size:13px}
.bz-ev-h{margin:16px 0 4px;font-size:15px}
.bz-ev-h + p,.bz-ev-h + dl,.bz-ev-h + ul{margin-top:4px}
.bz-ev-list-plain{margin:0;padding-left:18px;display:grid;gap:4px;font-size:14px}
.bz-ev-error{color:${v('destructive')};margin:0}
@media (max-width:640px){.bz-trust-more{display:none}.bz-trust-table th:nth-child(3),.bz-trust-table td:nth-child(3){display:none}}
`;

/**
 * Inject the trust UI CSS (`TRUST_CSS`) once per page via `styleEl`.
 * @bizcity-role UIX TRS
 */
export function TrustStyles(): ReactElement {
  return styleEl('trust', TRUST_CSS);
}
