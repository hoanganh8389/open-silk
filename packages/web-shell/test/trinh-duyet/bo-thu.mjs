// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 03:34 PM Võ Hoàng] VFER-024 (ADR-0025 D2) — dựng chung cho một tệp test trình duyệt: máy chủ trang + một trình duyệt, đóng khi xong.
//   Không có trình duyệt ⇒ trả null và in SKIP, tệp không đăng ký ca nào. Lệnh ghi sổ (chay.mjs) khi đó không chạy node --test mà ghi lượt SKIPPED (bo-qua.mjs).
//   Chưa build dist ⇒ ném lỗi (thiếu bước dựng không phải SKIP).
import { after } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { moTrinhDuyet, timTrinhDuyet } from './cdp.mjs';
import { coDist, moMayChu } from './trang.mjs';

/**
 * Chuẩn bị môi trường cho một tệp test. `kichBan` = { tên: mã ES module của trang }.
 * Trả { mo(tên) → Trang, loiTrang, trinhDuyet } hoặc null (không có trình duyệt).
 */
export async function chuanBi(fileUrl, kichBan, { width = 1280, height = 800 } = {}) {
  const ten = path.basename(fileURLToPath(fileUrl));
  const duong = timTrinhDuyet();
  if (!duong) { console.log(`SKIP ${ten}: không có Edge / Chrome (đặt BIZCITY_BROWSER=<đường>) — chưa thử thao tác thật`); return null; }
  if (!coDist()) throw new Error('chưa build packages/web-shell/dist — chạy build của @bizcity/web-shell trước');
  const mayChu = await moMayChu(kichBan);
  const td = await moTrinhDuyet({ duong, width, height });
  after(async () => { await td.dong(); await mayChu.dong(); });
  return {
    trinhDuyet: path.basename(duong),
    loiTrang: td.loiTrang,
    /** Mở một trang kịch bản trong thẻ mới, chờ `window.__san`. */
    async mo(tenKichBan) {
      const t = await td.trangMoi();
      await t.mo(mayChu.url(tenKichBan));
      await t.cho('window.__san === true', 10_000);
      return t;
    },
    /**
     * Chạy một kịch bản tự kiểm trong trang (kiểu test/chup/thu-*.mjs) với thao tác thật qua cầu nối; trả [{ name, kq, got }].
     * Kịch bản ghép CAU_NOI (click / key / type thật) và đặt window.__kq = out khi xong.
     */
    async chayKichBan(tenKichBan, ms = 60_000) {
      const t = await td.trangMoi();
      await t.moCauNoi();
      await t.mo(mayChu.url(tenKichBan));
      await t.cho('Array.isArray(window.__kq)', ms);
      return t.eval('window.__kq');
    },
  };
}

/** Mã đầu trang dùng chung (ghép vào đầu kịch bản): `h`, và `ve(el)` vẽ vào #app rồi báo sẵn sàng. */
export const VE = `const h = React.createElement;
const ve = (el) => { ReactDOM.createRoot(document.getElementById('app')).render(el); setTimeout(() => { window.__san = true; }, 50); };`;

/** Mã đầu kịch bản tự kiểm: thao tác THẬT qua cầu nối CDP (không dispatchEvent). `phim` trả sự kiện keydown thật vừa xảy ra. */
export const CAU_NOI = `window.__cho = {}; let __seq = 0; let __phimCuoi = null;
window.addEventListener('keydown', (e) => { __phimCuoi = e; }, true);
const __that = (c) => new Promise((ok, loi) => { const id = ++__seq; window.__cho[id] = (e) => (e ? loi(new Error(e)) : ok()); window.__that(JSON.stringify({ id, ...c })); });
const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const click = async (el) => { el.scrollIntoView({ block: 'center', inline: 'center' }); const b = el.getBoundingClientRect(); await __that({ lam: 'bam', x: b.left + b.width / 2, y: b.top + b.height / 2 }); await wait(); };
const key = async (k, mod = {}) => { __phimCuoi = null; await __that({ lam: 'phim', key: k, mod }); await wait(); return __phimCuoi; };
const type = async (el, v) => { el.focus(); el.select?.(); await __that({ lam: 'go', text: v }); await wait(); };`;
