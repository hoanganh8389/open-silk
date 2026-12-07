// [2026-12-03 07:38 PM Johnny Chu - Chu Hoàng Anh] DX-P0 — page shell of personal-assets: menu from core.meta.menu, screens from core.meta.screens, every read / write through `call`.
//   mode=preview ⇒ `call` goes to the in-memory mockup (POST /preview/call); mode=app ⇒ `call` is web-shell's createHttpCall on the real REST routes.
//   Location lives in the URL: #/<screen>/<view>/<id>?<list filters>.
import { createElement as h, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createHttpCall } from '@bizcity/web-shell/action-client.js';
import { ScreenRenderer } from '@bizcity/web-shell/components.js';
import { ScreenStyles } from '@bizcity/web-shell/screen-css.js';
import { DashboardScreen } from '@bizcity/web-shell/dashboard.js';
import { DashboardStyles } from '@bizcity/web-shell/dashboard-css.js';
// [2026-12-04 12:11 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 — token một nguồn (bizcity_ux@1, có --overlay cho lớp phủ sheet) + kiểu ui-kit
import { UiKitStyles } from '@bizcity/web-shell/ui-kit.js';
import { OpenSilkFooter } from '@bizcity/web-shell/footer.js';
import { CARDS, DASHBOARD } from '/cards.mjs';
// [2026-12-05 07:04 PM Johnny Chu - Chu Hoàng Anh] DT-UI-1 — nút Tin cậy + Trung tâm tin cậy dùng chung (web-shell trust); nguồn: core.trust.summary (DT-UI-2: máy chủ chạy phép kiểm của lõi và lưu lượt có mã bằng chứng; lưu lỗi ⇒ không mã ⇒ không xanh). Phạm vi kế toán: chưa xác định.
import { SetupReceiptDrawer } from '@bizcity/web-shell/setup-receipt.js';
import { AppTrustEntry, TrustPanel, useTrustChecks } from '@bizcity/web-shell/trust.js';
import { TrustStyles } from '@bizcity/web-shell/trust-css.js';
// [2026-12-06 04:50 AM Johnny Chu - Chu Hoàng Anh] DT-UI-3 — ngăn bằng chứng của thẻ số + biên nhận của một lượt kiểm (đọc lại bằng runId)
import { RunReceiptDrawer } from '@bizcity/web-shell/evidence.js';
import { ACCOUNTING } from '/cards.mjs';

const mode = document.querySelector('meta[name="pa-mode"]').content;
const key = document.querySelector('meta[name="pa-key"]').content;

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, ''); const at = raw.indexOf('?');
  const p = at < 0 ? raw : raw.slice(0, at); const search = at < 0 ? '' : raw.slice(at + 1).replace(/^\?+/, '');
  const [screen = '', view = 'list', id] = p.split('/').map(decodeURIComponent);
  return { screen, route: { view: ['list', 'form', 'detail'].includes(view) ? view : 'list', ...(id ? { id } : {}), search } };
}
const hashOf = (screen, r) => `#/${encodeURIComponent(screen)}/${r.view}${r.id ? `/${encodeURIComponent(r.id)}` : ''}${r.search ? `?${r.search}` : ''}`;

function Banner() {
  return mode === 'preview'
    ? h('div', { className: 'pa-banner pa-preview', role: 'note' }, h('b', null, 'BẢN XEM THỬ (MOCKUP)'),
        ' · dữ liệu giả · không lưu vào CSDL, tải lại trang là mất · chưa kiểm luật nghiệp vụ, quyền, bảo mật. Duyệt trong terminal: ',
        h('code', null, 'node examples/personal-assets/run.mjs approve --by "<tên bạn>"'))
    : h('div', { className: 'pa-banner pa-app', role: 'note' }, h('b', null, 'APP CHẠY THẬT · DEMO (dev)'),
        ' · PostgreSQL · workspace "demo" · chưa phải bản vận hành (production).');
}

function App({ call }) {
  const trust = useTrustChecks(loadTrust, ACCOUNTING);
  // ?trust=1 mở thẳng Trung tâm tin cậy (liên kết chia sẻ, ảnh chụp thật)
  const [trustOpen, setTrustOpen] = useState(() => new URLSearchParams(location.search).has("trust"));
  const [receiptId, setReceiptId] = useState(() => new URLSearchParams(location.search).get('receipt')); // ?receipt=<mã lượt> mở thẳng biên nhận (ảnh chụp thật)
  const [setupOpen, setSetupOpen] = useState(() => new URLSearchParams(location.search).has('setup')); // ?setup=1 mở thẳng biên nhận thiết lập (ảnh chụp thật)
  const [menu, setMenu] = useState(null);
  const [err, setErr] = useState(null);
  const [loc, setLoc] = useState(parseHash());
  const [screens, setScreens] = useState({});
  useEffect(() => { const on = () => setLoc(parseHash()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  useEffect(() => { call('core.meta.menu', {}).then((m) => setMenu(m.groups), setErr); }, []);
  const screen = loc.screen || DASHBOARD;
  useEffect(() => {
    if (screen === DASHBOARD || screens[screen] !== undefined) return;
    // [2026-12-04 10:20 AM Johnny Chu - Chu Hoàng Anh] DX-P1 — mục 4: màn ẩn vì phân hệ TẮT (core trả `disabled`) ⇒ báo đúng lý do, không báo "chưa có quyền"
    call('core.meta.screens', { key: screen }).then((r) => setScreens((s) => ({ ...s, [screen]: r.screens[0] ?? (r.disabled?.[0] ? { offModule: r.disabled[0].module } : null) })), setErr);
  }, [screen]);
  const meta = screens[screen];
  const go = (r) => {
    const next = hashOf(screen, r);
    if (r.view === 'list' && loc.route.view === 'list' && loc.screen === screen) history.replaceState(null, '', next); else history.pushState(null, '', next);
    setLoc(parseHash());
  };
  return h('div', { className: 'vd-app' }, h(UiKitStyles), h(ScreenStyles), h(DashboardStyles), h(TrustStyles), h(Banner),
    h('header', { className: 'vd-top' }, h('b', null, 'Tài sản cá nhân'), h('span', { className: 'vd-sub' }, 'một yêu cầu → một app · OpenSilk'),
      h('span', { className: 'vd-trust' }, h(AppTrustEntry, { status: trust.overall, onOpen: () => setTrustOpen(true) }))),
    h(TrustPanel, { open: trustOpen, onClose: () => setTrustOpen(false), trust, applicability: ACCOUNTING, onOpenReceipt: setReceiptId, onOpenSetup: () => setSetupOpen(true) }),
    h(SetupReceiptDrawer, { open: setupOpen, onClose: () => setSetupOpen(false), load: loadSetup, accounting: ACCOUNTING }),
    h(RunReceiptDrawer, { runId: receiptId, onClose: () => setReceiptId(null), load: loadRun }),
    h('nav', { className: 'vd-nav', 'aria-label': 'Menu' },
      h('a', { href: `#/${DASHBOARD}`, className: screen === DASHBOARD ? 'vd-on' : undefined }, 'Tổng quan'),
      menu === null ? h('span', { className: 'bz-hint' }, 'Đang tải…')
        : menu.map((g) => h('div', { key: g.group }, g.items.map((it) => h('a', { key: it.screen, href: hashOf(it.screen, { view: 'list' }), className: it.screen === screen ? 'vd-on' : undefined }, it.label))))),
    h('main', { className: 'vd-main' },
      err ? h('div', { className: 'bz-state bz-error', role: 'alert' }, `${err.message}${err.code ? ` (${err.code})` : ''}`)
        : screen === DASHBOARD ? h(DashboardScreen, { title: 'Tổng quan', cards: CARDS, call, accounting: ACCOUNTING, onOpenTrust: () => setTrustOpen(true), onOpenReceipt: setReceiptId, openEvidence: new URLSearchParams(location.search).get('evidence') ?? undefined, trustChecks: trust.checks, trustAt: trust.at })
        : meta === undefined ? h('div', { className: 'bz-state bz-loading', role: 'status' }, 'Đang tải màn…')
        : meta === null ? h('div', { className: 'bz-state bz-forbidden', role: 'alert' }, 'Bạn chưa có quyền xem màn này.')
        : meta.offModule ? h('div', { className: 'bz-state bz-empty', role: 'status' }, `Phân hệ "${meta.offModule}" đang tắt cho workspace này — dữ liệu vẫn được giữ. Bật lại: node examples/personal-assets/run.mjs modules enable ${meta.offModule} --note "<lý do>"`)
        : h(ScreenRenderer, { key: screen, meta, call, route: loc.screen ? loc.route : { view: 'list' }, onRoute: go })),
    mode === 'app' ? h(OpenSilkFooter, { call }) : null);
}

/** Đọc lại một lượt kiểm đã lưu (biên nhận): cùng action, tham số runId. Bản xem thử không có máy chủ thật ⇒ lỗi. */
async function loadRun(runId) {
  if (mode === 'preview') throw new Error('bản xem thử (mockup) không có biên nhận thật');
  return call('core.trust.summary', { runId });
}

/** Biên nhận thiết lập: action chỉ đọc core.setup.receipt (máy chủ đọc approval.json, modules.lock.json, khoá khuôn). Bản xem thử không có máy chủ thật ⇒ lỗi. */
async function loadSetup() {
  if (mode === 'preview') throw new Error('bản xem thử (mockup) không có biên nhận thiết lập thật');
  return call('core.setup.receipt', {});
}

/** Nguồn phép kiểm của app: action core.trust.summary (máy chủ chạy phép kiểm của lõi, LƯU lượt, trả mã bằng chứng). Bản xem thử không có máy chủ thật ⇒ lỗi ⇒ "Không có nguồn" (không giả xanh). */
async function loadTrust() {
  if (mode === 'preview') throw new Error('bản xem thử (mockup) không có phép kiểm thật');
  const r = await call('core.trust.summary', {});
  return { checks: r.checks, serverTime: r.serverTime }; // mốc thời gian của MÁY CHỦ (L-169): không so với đồng hồ trình duyệt
}

const previewCall = async (id, input) => {
  const r = await fetch('/preview/call', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, input }) }).then((x) => x.json());
  if (!r.ok) throw Object.assign(new Error(r.error.message), r.error);
  return r.data;
};
const call = mode === 'preview' ? previewCall
  : createHttpCall(await fetch('/pa/routes').then((r) => r.json()), { headers: () => ({ 'x-api-key': key }) });
createRoot(document.getElementById('app')).render(h(App, { call }));
