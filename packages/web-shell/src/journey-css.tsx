// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 — kiểu màn Hành trình (mockup j1…j11). Màu chỉ token (SC-UX-1); trạng thái bằng CHỮ + ký hiệu, không chỉ màu.
/**
 *   import { JourneyStyles } from '@bizcity/web-shell/journey-css';
 *   <JourneyStyles />   // một lần, gần gốc app (cần tokens của bizcity_ux@1 + UiKitStyles cho Sheet / State)
 * Điện thoại (≤ 640 px): một cột, nút cao 44 px, chuỗi + bộ lọc mở bằng sheet đáy (j10).
 */
import { type ReactElement } from 'react';
import { styleEl } from './style-el.js';

const v = (name: string, fallback?: string) => (fallback ? `var(--${name}, ${fallback})` : `var(--${name})`);

/**
 * CSS string for the item journey screen: header tags, notes, summary tiles, timeline and lifecycle map.
 * @bizcity-role UIX
 */
export const JOURNEY_CSS = `
.bz-jr{display:grid;gap:14px;font-family:${v('font-sans', 'Manrope, "Segoe UI", sans-serif')};color:${v('foreground')}}
.bz-jr-head{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.bz-jr-head h2{margin:0 auto 0 0;font-size:20px}
.bz-jr-tag{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:2px 10px;font-size:13px;font-weight:600;border:1px solid ${v('border')};background:${v('muted')}}
.bz-jr-tag[data-tone=ok]{background:${v('success-soft')};color:${v('success')};border-color:transparent}
.bz-jr-tag[data-tone=warn]{background:${v('warning-soft')};color:${v('warning')};border-color:transparent}
.bz-jr-tag[data-tone=bad]{background:${v('destructive-soft')};color:${v('destructive')};border-color:transparent}
.bz-jr-note{margin:0;padding:10px 12px;border-radius:8px;border:1px solid ${v('border')};background:${v('muted')};font-size:14px}
.bz-jr-note[data-tone=warn]{background:${v('warning-soft')}}
.bz-jr-tiles{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}
.bz-jr-tile{padding:10px 12px;border:1px solid ${v('border')};border-radius:10px;background:${v('card')};display:grid;gap:2px;min-width:0}
.bz-jr-tile small{color:${v('muted-foreground')};font-size:12px}
.bz-jr-tile b{font-size:20px;overflow-wrap:anywhere}
.bz-jr-tile span{font-size:12px;color:${v('muted-foreground')}}
.bz-jr-cols{display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:14px;align-items:start}
.bz-jr-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.bz-jr-bar input,.bz-jr-bar select{height:36px;border:1px solid ${v('border')};border-radius:8px;padding:0 10px;font:inherit;background:${v('card')};color:inherit;min-width:0}
.bz-jr-list{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.bz-jr-grp{border:1px solid ${v('border')};border-radius:10px;background:${v('card')};overflow:hidden}
.bz-jr-grp[data-sel=true]{outline:2px solid ${v('primary')}}
.bz-jr-grp>header{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 12px;border-bottom:1px solid ${v('border')};background:${v('muted')}}
.bz-jr-grp>header button{margin-left:auto}
.bz-jr-step{display:grid;grid-template-columns:132px minmax(0,1fr);gap:8px;padding:8px 12px;border-bottom:1px solid ${v('border')};font-size:14px}
.bz-jr-step:last-child{border-bottom:0}
.bz-jr-step[data-known=false],.bz-jr-step[data-broken=true]{border:1px dashed ${v('destructive')};border-radius:8px;margin:4px 8px}
.bz-jr-step time{color:${v('muted-foreground')};font-variant-numeric:tabular-nums}
.bz-jr-flow{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.bz-jr-mono{font-family:${v('font-mono', 'ui-monospace, Menlo, monospace')};font-size:12px}
.bz-jr-chip{display:inline-block;border:1px solid ${v('border')};border-radius:6px;padding:0 6px;font-size:12px;background:${v('card')}}
.bz-jr-more{display:flex;gap:10px;align-items:center;justify-content:center;padding:10px;color:${v('muted-foreground')};font-size:14px}
.bz-jr-side{border:1px solid ${v('border')};border-radius:10px;background:${v('card')};padding:12px;display:grid;gap:8px}
.bz-jr-side h3{margin:0;font-size:15px}
.bz-jr-dl{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:0;font-size:14px}
.bz-jr-dl dt{color:${v('muted-foreground')}}
.bz-jr-dl dd{margin:0;overflow-wrap:anywhere}
.bz-jr-chain{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.bz-jr-chain li{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.bz-jr-chain li[data-v=hidden],.bz-jr-chain li[data-v=outside]{color:${v('muted-foreground')}}
.bz-jr-map{display:flex;flex-wrap:wrap;gap:6px}
.bz-jr-map span{border:1px solid ${v('border')};border-radius:999px;padding:2px 10px;font-size:13px}
.bz-jr-map span[data-visited=false]{opacity:.55;border-style:dashed}
.bz-jr-map span[data-current=true]{background:${v('primary-soft')};border-color:${v('primary')};font-weight:700}
.bz-jr button,.bz-jr a.bz-jr-btn{font:inherit;min-height:36px;padding:0 12px;border-radius:8px;border:1px solid ${v('border')};background:${v('card')};color:inherit;cursor:pointer}
.bz-jr button:focus-visible,.bz-jr input:focus-visible,.bz-jr select:focus-visible{outline:3px solid ${v('primary')};outline-offset:2px}
.bz-jr button:disabled{opacity:.55;cursor:default}
@media (max-width:900px){.bz-jr-cols{grid-template-columns:minmax(0,1fr)}.bz-jr-tiles{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:640px){.bz-jr-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.bz-jr-step{grid-template-columns:minmax(0,1fr)}.bz-jr button,.bz-jr-bar input,.bz-jr-bar select{min-height:44px;height:44px}}
@media (prefers-reduced-motion:reduce){.bz-jr *{transition:none!important;animation:none!important}}
`;

/**
 * Inject the journey screen CSS (`JOURNEY_CSS`) once per page via `styleEl`.
 * @bizcity-role UIX
 */
export function JourneyStyles(): ReactElement { return styleEl('journey', JOURNEY_CSS); }
