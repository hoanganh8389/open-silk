// [2026-12-04 06:40 PM Johnny Chu - Chu Hoàng Anh] TPL-0.1 — minimal-app page shell: menu from core.meta.menu, screens from core.meta.screens, every read / write through `call`.
//   Location lives in the URL: #/<screen>/<view>/<id>?<list filters>.
import { createElement as h, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createHttpCall } from '@bizcity/web-shell/action-client.js';
import { ScreenRenderer } from '@bizcity/web-shell/components.js';
import { ScreenStyles } from '@bizcity/web-shell/screen-css.js';
import { UiKitStyles } from '@bizcity/web-shell/ui-kit.js';
import { OpenSilkFooter } from '@bizcity/web-shell/footer.js';

const key = document.querySelector('meta[name="app-key"]').content;
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, ''); const at = raw.indexOf('?');
  const p = at < 0 ? raw : raw.slice(0, at); const search = at < 0 ? '' : raw.slice(at + 1);
  const [screen = '', view = 'list', id] = p.split('/').map(decodeURIComponent);
  return { screen, route: { view: ['list', 'form', 'detail'].includes(view) ? view : 'list', ...(id ? { id } : {}), search } };
}
const hashOf = (screen, r) => `#/${encodeURIComponent(screen)}/${r.view}${r.id ? `/${encodeURIComponent(r.id)}` : ''}${r.search ? `?${r.search}` : ''}`;

function App({ call }) {
  const [menu, setMenu] = useState(null);
  const [err, setErr] = useState(null);
  const [loc, setLoc] = useState(parseHash());
  const [screens, setScreens] = useState({});
  useEffect(() => { const on = () => setLoc(parseHash()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  useEffect(() => { call('core.meta.menu', {}).then((m) => setMenu(m.groups), setErr); }, []);
  const screen = loc.screen || menu?.[0]?.items[0]?.screen || '';
  useEffect(() => {
    if (!screen || screens[screen] !== undefined) return;
    call('core.meta.screens', { key: screen }).then((r) => setScreens((s) => ({ ...s, [screen]: r.screens[0] ?? null })), setErr);
  }, [screen]);
  const meta = screens[screen];
  const go = (r) => { history.pushState(null, '', hashOf(screen, r)); setLoc(parseHash()); };
  return h('div', { className: 'vd-app' }, h(UiKitStyles), h(ScreenStyles),
    h('header', { className: 'vd-top' }, h('b', null, '{{appName}}'), h('span', { className: 'vd-sub' }, 'OpenSilk · dev')),
    h('nav', { className: 'vd-nav', 'aria-label': 'Menu' },
      menu === null ? h('span', { className: 'bz-hint' }, 'Đang tải…')
        : menu.map((g) => h('div', { key: g.group }, g.items.map((it) => h('a', { key: it.screen, href: hashOf(it.screen, { view: 'list' }), className: it.screen === screen ? 'vd-on' : undefined }, it.label))))),
    h('main', { className: 'vd-main' },
      err ? h('div', { className: 'bz-state bz-error', role: 'alert' }, `${err.message}${err.code ? ` (${err.code})` : ''}`)
        : !screen || meta === undefined ? h('div', { className: 'bz-state bz-loading', role: 'status' }, 'Đang tải màn…')
        : meta === null ? h('div', { className: 'bz-state bz-forbidden', role: 'alert' }, 'Bạn chưa có quyền xem màn này.')
        : h(ScreenRenderer, { key: screen, meta, call, route: loc.route, onRoute: go })),
    h(OpenSilkFooter, { call }));
}

const call = createHttpCall(await fetch('/app/routes').then((r) => r.json()), { headers: () => ({ 'x-api-key': key }) });
createRoot(document.getElementById('app')).render(h(App, { call }));
