// [2026-11-30 07:54 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — khung trang của app mẫu: menu từ core.meta.menu, màn từ core.meta.screens, mọi đọc / ghi qua action-client
// Vị trí nằm trên URL (R-ROUTE): #/<màn>/<view>/<id>?<lọc danh sách>. Mở một chỗ ⇒ thêm lịch sử; đổi lọc ⇒ thay lịch sử. F5 về đúng chỗ.
import { createElement as h, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createHttpCall } from '@bizcity/web-shell/action-client.js';
import { ScreenRenderer, MyTasks } from '@bizcity/web-shell/components.js';
import { OpenSilkFooter } from '@bizcity/web-shell/footer.js';
// [2026-12-04 07:19 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 đợt 2 — 🔔 chuông trên thanh trên; đường dẫn chuông /imports/<id> ⇒ #/imports/<id> mở lại sheet của việc nhập nền
import { NotificationBell, ImportJobView, importLink, refTarget } from '@bizcity/web-shell/notify-bell.js';
// [2026-12-10 12:04 AM Johnny Chu - Chu Hoàng Anh] S003-9 — màn "Việc của tôi" + mở bản ghi từ việc / chuông
const VIEC = 'viec-cua-toi';
// [2026-11-30 08:37 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-30 — kiểu các màn lấy từ web-shell
import { ScreenStyles } from '@bizcity/web-shell/screen-css.js';
// [2026-12-02 02:18 PM Johnny Chu - Chu Hoàng Anh] S006-I5-2 / S007-I-4 — thanh Bàn soi cắm vào khe shell:footer:before; chỉ đăng ký khi máy chủ có gắn core.inspect.* (Bàn soi bật)
import { Slot } from '@bizcity/web-shell/slots.js';
import { registerInspectorBar } from '@bizcity/web-shell/inspector-bar.js';
import { InspectorStyles } from '@bizcity/web-shell/inspector-css.js';
// [2026-12-02 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-③ — màn Tổng quan (DashboardScreen, mockup d1 / d3): trang mặc định của app mẫu; thẻ khai ở examples/tong-quan.mjs
import { DashboardScreen } from '@bizcity/web-shell/dashboard.js';
import { DashboardStyles } from '@bizcity/web-shell/dashboard-css.js';
import { CARDS, TONG_QUAN } from '/tong-quan.mjs';
// [2026-12-02 08:08 PM Johnny Chu - Chu Hoàng Anh] S007-④ K5 — Kết nối + Chủ dữ liệu (chỉ khi máy chủ gắn core.sync.peers.list); đường dẫn riêng, xem ket-noi-view.mjs
import { KetNoiView, KN_SCREENS } from '/ket-noi-view.mjs';
// [2026-12-03 12:00 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G5 — màn Cài đặt chung (mockup f9); bậc đang xem nằm trên URL: #/cai-dat?bac=tenant|user (đổi bậc ⇒ thay lịch sử)
import { SettingsScreen, SettingsStyles } from '@bizcity/web-shell/settings-screen.js';
import { UiKitStyles } from '@bizcity/web-shell/ui-kit.js';
// [2026-12-09 11:38 PM Johnny Chu - Chu Hoàng Anh] S003-13 — Cài đặt hệ thống › Tình trạng nền tảng (mockup f5): app đưa dữ liệu (tệp scoreboard.json), màn không tự gọi mạng
import { PlatformStatus, PlatformStatusStyles } from '@bizcity/web-shell/platform-status.js';
const TINH_TRANG = 'tinh-trang';
const loadScoreboard = () => fetch('/scoreboard.json').then((r) => { if (!r.ok) throw Object.assign(new Error(`Không tải được scoreboard (HTTP ${r.status})`), { code: 'NOT_FOUND' }); return r.json(); });

const key = document.querySelector('meta[name="vi-du-key"]').content;

/** #/vidu.tai-san/detail/7?q=x ⇒ { screen, view, id, search } */
function parseHash() {
  // [2026-12-02 04:16 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-115 — tách ở dấu "?" ĐẦU TIÊN (split('?') làm rơi phần sau khi chuỗi có "??"); bỏ "?" thừa
  const raw = location.hash.replace(/^#\/?/, ''); const at = raw.indexOf('?');
  const p = at < 0 ? raw : raw.slice(0, at); const search = at < 0 ? '' : raw.slice(at + 1).replace(/^\?+/, '');
  const [screen = '', view = 'list', id] = p.split('/').map(decodeURIComponent);
  return { screen, route: { view: ['list', 'form', 'detail'].includes(view) ? view : 'list', ...(id ? { id } : {}), search } };
}
function hashOf(screen, r) {
  return `#/${encodeURIComponent(screen)}/${r.view}${r.id ? `/${encodeURIComponent(r.id)}` : ''}${r.search ? `?${r.search.replace(/^\?+/, '')}` : ''}`;
}

/** ref của lõi / refLink ⇒ màn chi tiết của bản ghi (màn của app mẫu đặt tên theo thực thể). */
function openRef(r) { const x = refTarget(r); if (x) location.hash = hashOf(x.entity, { view: 'detail', id: x.id }); }

function Loi({ e }) {
  return h('div', { className: 'bz-state bz-error', role: 'alert' }, `${e.message}${e.code ? ` (${e.code})` : ''}`);
}

/** #/ket-noi/hop-thu?folder=sent ⇒ { parts: ['ket-noi','hop-thu'], search: 'folder=sent' } — màn Kết nối dùng phần đường dẫn riêng, không qua list/form/detail */
function rawHash() {
  const raw = location.hash.replace(/^#\/?/, ''); const at = raw.indexOf('?');
  return { parts: (at < 0 ? raw : raw.slice(0, at)).split('/').filter(Boolean).map(decodeURIComponent), search: at < 0 ? '' : raw.slice(at + 1).replace(/^\?+/, '') };
}

function App({ call, ketNoi, caiDat }) {
  const [menu, setMenu] = useState(null);
  const [err, setErr] = useState(null);
  const [loc, setLoc] = useState(parseHash());
  const [screens, setScreens] = useState({});
  useEffect(() => { const on = () => setLoc(parseHash()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  useEffect(() => { call('core.meta.menu', {}).then((m) => setMenu(m.groups), setErr); }, []);
  const screen = loc.screen || TONG_QUAN;
  useEffect(() => {
    if (!screen || screen === TONG_QUAN || KN_SCREENS.includes(screen) || screen === 'cai-dat' || screen === TINH_TRANG || screen === VIEC || screens[screen] !== undefined) return;
    call('core.meta.screens', { key: screen }).then((r) => setScreens((s) => ({ ...s, [screen]: r.screens[0] ?? null })), setErr);
  }, [screen]);
  const meta = screen ? screens[screen] : undefined;
  const go = (r) => {
    const next = hashOf(screen, r);
    // đổi lọc / trang của cùng danh sách ⇒ thay; mở chỗ khác ⇒ thêm lịch sử
    if (r.view === 'list' && loc.route.view === 'list' && loc.screen === screen) history.replaceState(null, '', next); else history.pushState(null, '', next);
    setLoc(parseHash());
  };
  // [2026-12-04 12:11 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 — UiKitStyles ở gốc: token --overlay cho lớp phủ sheet của view framework
  return h('div', { className: 'vd-app' }, h(UiKitStyles), h(ScreenStyles), h(InspectorStyles), h(DashboardStyles),
    h('header', { className: 'vd-top' }, h('b', null, 'App mẫu'), h('span', { className: 'vd-sub' }, 'viết bằng khung OpenSilk · dữ liệu thử'),
      h('span', { style: { flex: 1 } }), h(NotificationBell, { call, onOpenLink: (l) => { if (importLink(l)) location.hash = `#${l}`; else openRef(l); } })),
    h('nav', { className: 'vd-nav', 'aria-label': 'Menu' },
      h('a', { href: `#/${TONG_QUAN}`, className: screen === TONG_QUAN ? 'vd-on' : undefined }, 'Tổng quan'),
      menu === null ? h('span', { className: 'bz-hint' }, 'Đang tải…')
        : menu.map((g) => h('div', { key: g.group }, g.items.map((it) => h('a', { key: it.screen, href: hashOf(it.screen, { view: 'list' }), className: it.screen === screen ? 'vd-on' : undefined }, it.label)))),
      ketNoi && h('div', { key: 'ket-noi' },
        h('a', { href: '#/ket-noi', className: screen === 'ket-noi' && rawHash().parts[1] !== 'hop-thu' ? 'vd-on' : undefined }, 'Kết nối'),
        h('a', { href: '#/ket-noi/hop-thu', className: screen === 'ket-noi' && rawHash().parts[1] === 'hop-thu' ? 'vd-on' : undefined }, 'Hộp thư kết nối'),
        h('a', { href: '#/chu-du-lieu', className: screen === 'chu-du-lieu' ? 'vd-on' : undefined }, 'Chủ dữ liệu')),
      h('div', { key: 'viec' }, h('a', { href: `#/${VIEC}`, className: screen === VIEC ? 'vd-on' : undefined }, 'Việc của tôi')),
      h('div', { key: 'he-thong' }, caiDat && h('a', { href: '#/cai-dat', className: screen === 'cai-dat' ? 'vd-on' : undefined }, 'Cài đặt'),
        h('a', { href: `#/${TINH_TRANG}`, className: screen === TINH_TRANG ? 'vd-on' : undefined }, 'Tình trạng nền tảng'))),
    h('main', { className: 'vd-main' },
      err ? h(Loi, { e: err })
        : screen === 'imports' && rawHash().parts[1] ? h(ImportJobView, { key: rawHash().parts[1], call, id: rawHash().parts[1], onClose: () => { if (history.length > 1) history.back(); else location.hash = `#/${TONG_QUAN}`; } })
        : screen === TONG_QUAN ? h(DashboardScreen, { title: 'Tổng quan', cards: CARDS, call })
        : screen === VIEC ? h(MyTasks, { call, onOpen: openRef })
        : screen === TINH_TRANG ? h('div', null, h(PlatformStatusStyles), h(PlatformStatus, { load: loadScoreboard }))
        : screen === 'cai-dat' ? (caiDat ? h('div', null, h(UiKitStyles), h(SettingsStyles), h(SettingsScreen, { call, view: new URLSearchParams(rawHash().search).get('bac') === 'user' ? 'user' : 'tenant',
            onView: (v) => { history.replaceState(null, '', v === 'tenant' ? '#/cai-dat' : `#/cai-dat?bac=${v}`); setLoc(parseHash()); } }))
          : h('div', { className: 'bz-state bz-empty', role: 'status' }, 'Máy chủ chưa gắn Cài đặt — chạy với VI_DU_DEV=1.'))
        : KN_SCREENS.includes(screen) ? (ketNoi ? h(KetNoiView, { call, ...rawHash() }) : h('div', { className: 'bz-state bz-empty', role: 'status' }, 'Máy chủ chưa gắn Kết nối — chạy với VI_DU_DEV=1.'))
        : meta === undefined ? h('div', { className: 'bz-state bz-loading', role: 'status' }, 'Đang tải màn…')
        : meta === null ? h('div', { className: 'bz-state bz-forbidden', role: 'alert' }, 'Bạn chưa có quyền xem màn này.')
        // [2026-12-02 06:44 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 — khoá tuỳ chọn cá nhân app mẫu khai (examples/app.mjs VIEWS_KEY) cho "★ Bộ lọc của tôi"
        : h(ScreenRenderer, { key: screen, meta, call, route: loc.screen ? loc.route : { view: 'list' }, onRoute: go, viewsKey: 'vidu.bo_loc', columnsKey: 'vidu.cot_an' })),
    h(Slot, { name: 'shell:footer:before', ctx: { call } }),
    h(OpenSilkFooter, { call }));
}

const routes = await fetch('/vi-du/tuyen').then((r) => r.json());
const call = createHttpCall(routes, { headers: () => ({ 'x-api-key': key }) });
if (routes['core.inspect.traces']) registerInspectorBar();
createRoot(document.getElementById('app')).render(h(App, { call, ketNoi: !!routes['core.sync.peers.list'], caiDat: !!routes['core.settings.values'] }));
