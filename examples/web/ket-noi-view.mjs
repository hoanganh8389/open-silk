// [2026-12-02 08:08 PM Johnny Chu - Chu Hoàng Anh] S007-④ K5 — Kết nối (k1 · k3 · k4 · k5) + Chủ dữ liệu trên app mẫu. Vị trí nằm trên URL (R-ROUTE):
//   #/ket-noi                              k1 Liên kết ứng dụng
//   #/ket-noi/cai-dat/<bản cài>            k3 Thông số kết nối (chỉ đọc — Q-K-3)
//   #/ket-noi/hop-thu?folder=&peer=&q=&dir=&transport=&business=   k4 Hộp thư (đổi thư mục ⇒ thêm lịch sử; đổi lọc ⇒ thay)
//   #/ket-noi/goi/<in|out>/<mã gói>        k5 Mở một gói
//   #/chu-du-lieu                          Chủ dữ liệu
import { createElement as h, useEffect, useState } from 'react';
import { LinkedAppsScreen, PeerSettingsView, SyncPeersStyles } from '@bizcity/web-shell/sync-peers.js';
import { SyncMailboxScreen, SyncPackageView, SyncMailboxStyles } from '@bizcity/web-shell/sync-mailbox.js';
import { DataAuthorityScreen, AuthorityStyles } from '@bizcity/web-shell/authority-screen.js';
import { PeerPairStyles } from '@bizcity/web-shell/peer-pair.js';
// nút / thẻ / sheet chung của bốn màn (ui-kit) + token của ui-kit (tokens.css của trang không có token khoảng cách màn Kết nối dùng)
import { UiKitStyles } from '@bizcity/web-shell/ui-kit.js';
import { KET_NOI } from '/ket-noi.mjs';

export const KN_SCREENS = ['ket-noi', 'chu-du-lieu'];
const FILTER_KEYS = ['q', 'dir', 'transport', 'business'];

/** Điều hướng: mở chỗ khác ⇒ pushState; đổi lọc cùng chỗ ⇒ replaceState. */
function nav(hash, replace = false) {
  if (replace) history.replaceState(null, '', hash); else history.pushState(null, '', hash);
  dispatchEvent(new HashChangeEvent('hashchange'));
}
const enc = encodeURIComponent;
const hopThu = (p) => { const s = new URLSearchParams(Object.entries(p).filter(([, v]) => v !== null && v !== undefined && v !== '')).toString(); return `#/ket-noi/hop-thu${s ? `?${s}` : ''}`; };

function CaiDat({ call, peer }) {
  const [res, setRes] = useState(null);
  // [2026-12-02 10:56 PM Johnny Chu - Chu Hoàng Anh] S007-④ K2 — k3 có Thử kết nối / Tạm dừng / Chạy lại: truyền call, đọc lại sau khi đổi
  const [tick, setTick] = useState(0);
  useEffect(() => { call('core.sync.peers.list', {}).then((r) => setRes({ p: r.peers.find((x) => x.instance === peer) ?? null }), (e) => setRes({ e })); }, [peer, tick]);
  if (!res) return h('div', { className: 'bz-state bz-loading', role: 'status' }, 'Đang đọc thông số kết nối…');
  if (res.e) return h('div', { className: 'bz-state bz-error', role: 'alert' }, `${res.e.message} — Cách sửa: tải lại trang; vẫn lỗi thì xem nhật ký máy chủ.`);
  if (!res.p) return h('div', { className: 'bz-state bz-empty', role: 'status' }, `Không có bản cài "${peer}" trong danh sách liên kết.`, ' ', h('a', { href: '#/ket-noi' }, 'Về Liên kết ứng dụng'));
  return h(PeerSettingsView, { peer: res.p, label: KET_NOI.peers.find((x) => x.instance === peer)?.label, self: KET_NOI.self, onBack: () => nav('#/ket-noi'), call, onChanged: () => setTick((t) => t + 1) });
}

/** parts = phần đường dẫn sau "#/" (đã giải mã), search = chuỗi sau "?". */
export function KetNoiView({ call, parts, search }) {
  const [screen, sub, a, b] = parts;
  const q = new URLSearchParams(search);
  const peers = KET_NOI.peers;
  let body;
  if (screen === 'chu-du-lieu') {
    body = h(DataAuthorityScreen, { axes: KET_NOI.axes, peers, canWrite: true, call, onOpenConnections: () => nav('#/ket-noi'), onOpenMailbox: (eventId) => nav(`#/ket-noi/goi/out/${enc(eventId)}`) });
  } else if (sub === 'cai-dat' && a) {
    body = h(CaiDat, { call, peer: a });
  } else if (sub === 'goi' && (a === 'in' || a === 'out') && b) {
    body = h(SyncPackageView, { key: `${a}/${b}`, call, dir: a, pkgRef: b, peers, onBack: () => history.back() });
  } else if (sub === 'hop-thu') {
    const filter = Object.fromEntries(FILTER_KEYS.filter((k) => q.get(k)).map((k) => [k, q.get(k)]));
    const cur = { folder: q.get('folder'), peer: q.get('peer'), ...filter };
    body = h(SyncMailboxScreen, {
      key: `${cur.folder}|${cur.peer}`, call, peers, folder: q.get('folder') ?? 'inbox', peer: q.get('peer'), filter,
      onFolder: (folder) => nav(hopThu({ ...cur, folder })),
      onPeer: (peer) => nav(hopThu({ ...cur, peer })),
      onFilter: (f) => nav(hopThu({ folder: cur.folder, peer: cur.peer, ...f }), true),
      onOpen: (dir, ref) => nav(`#/ket-noi/goi/${dir}/${enc(ref)}`),
    });
  } else {
    // [2026-12-02 11:44 PM Johnny Chu - Chu Hoàng Anh] S007-④ K2 Đối soát — thêm tên trục đối soát thử
    body = h(LinkedAppsScreen, { call, labels: peers, self: KET_NOI.self, axisLabels: { ...Object.fromEntries(KET_NOI.axes.map((x) => [x.axis, x.label])), [KET_NOI.doiSoat.axis]: KET_NOI.doiSoat.label },
      onOpenMailbox: (peer) => nav(hopThu({ peer })), onSettings: (peer) => nav(`#/ket-noi/cai-dat/${enc(peer)}`) });
  }
  return h('div', { className: 'vd-ket-noi' }, h(UiKitStyles), h(SyncPeersStyles), h(SyncMailboxStyles), h(AuthorityStyles), h(PeerPairStyles), body);
}
