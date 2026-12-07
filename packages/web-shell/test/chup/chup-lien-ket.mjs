// [2026-12-02 09:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 / k3 — trang thử: vẽ LinkedAppsScreen + PeerSettingsView THẬT (render máy chủ) với dữ liệu minh hoạ
//   như mockup k1 / k3, trên khuôn core.sync.peers.list lane T chốt 2026-12-02; chụp bằng Edge headless. Không phải test (pnpm test không chạy).
//
//   pnpm --filter @bizcity/web-shell build && node packages/web-shell/test/chup/chup-lien-ket.mjs
// Ra: docs/ui/mockup-shots/that-k1-lien-ket.png, that-k3-thong-so.png
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const { UiKitStyles } = await import('../../dist/ui-kit.js');
const { LinkedAppsScreen, PeerSettingsView, SyncPeersStyles } = await import('../../dist/sync-peers.js');
const noop = () => {};
const NOW = Date.parse('2026-11-30T03:41:00Z');
const lane = { timeoutMs: 30000, maxAttempts: 12, baseDelayMs: 5000, maxDelayMs: 3600000, breakerAfter: 5, breakerBaseMs: 30000, breakerMaxMs: 900000 };
const P = (o) => ({ url: null, sends: [], receives: [], keys: [], circuit: null, deliveries: { pending: 0, retry: 0, dead: 0, oldestPendingAt: null }, lastReceiptAt: null, lastSentAt: null, paused: null, lane, ...o });
const peers = [
  P({ instance: 'kt-tiem-banh-a', url: 'ketoan.tiembanha.vn', sends: ['a', 'b', 'c'], receives: ['d', 'e'], keys: [{ keyId: 'k-2026-09-01-a', direction: 'gui', fingerprint: '03BE 11AF 5C20 9E44' }, { keyId: 'k-kt-01', direction: 'nhan', fingerprint: '7F2A 91C0 4E13 B8D2' }],
    circuit: { state: 'closed', fails: 0, openUntil: null }, lastSentAt: '2026-11-30T03:39:00Z', lastReceiptAt: '2026-11-30T03:39:00Z' }),
  P({ instance: 'kiot-q1', url: 'kiot.tiembanha.vn', sends: ['a', 'b'], receives: ['d'], keys: [{ keyId: 'k-kiot-01', direction: 'gui', fingerprint: '11AA 22BB 33CC 44DD' }],
    circuit: { state: 'open', fails: 5, openUntil: '2026-11-30T03:42:00Z' }, deliveries: { pending: 14, retry: 3, dead: 0, oldestPendingAt: '2026-11-30T03:35:00Z' }, lastSentAt: '2026-11-30T03:21:00Z', lastReceiptAt: '2026-11-30T03:05:00Z' }),
  P({ instance: 'mrp-xuong-1', url: 'mrp.tiembanha.vn', sends: ['a'], keys: [{ keyId: 'k-mrp-01', direction: 'gui', fingerprint: '9C1D 0E2F 3A4B 5C6D' }], paused: { by: 'Lan', at: '2026-11-30T01:15:00Z', reason: 'bảo trì xưởng' }, lastSentAt: '2026-11-29T10:02:00Z', lastReceiptAt: '2026-11-29T10:02:00Z' }),
  P({ instance: 'hrm-tiem-banh-a' }),
];
const labels = [{ instance: 'kt-tiem-banh-a', label: 'Open Kế Toán' }, { instance: 'kiot-q1', label: 'Open Kiot' }, { instance: 'mrp-xuong-1', label: 'Open MRP' }, { instance: 'hrm-tiem-banh-a', label: 'Open HRM' }];
const auth = [{ axis: 'item', ownerInstance: 'kt-tiem-banh-a' }, { axis: 'uom', ownerInstance: 'kt-tiem-banh-a' }, { axis: 'supplier', ownerInstance: 'kiot-q1' }];
const axisLabels = { item: 'Mặt hàng', uom: 'Đơn vị tính', supplier: 'Nhà cung cấp' };

const KHUNG = `body{margin:0;background:var(--background);color:var(--foreground);font:var(--fs-md)/1.5 var(--font-sans)}.wrap{max-width:1500px;margin:0 auto;padding:24px}`;
const trang = (inner) => `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Liên kết ứng dụng</title>${renderToStaticMarkup(h(UiKitStyles))}${renderToStaticMarkup(h(SyncPeersStyles))}<style>${KHUNG}</style></head><body><main class="wrap">${inner}</main></body></html>`;
const out = mkdtempSync(path.join(tmpdir(), 'lien-ket-'));
const f1 = path.join(out, 'k1.html'); writeFileSync(f1, trang(renderToStaticMarkup(h(LinkedAppsScreen, { call: async () => ({}), initial: { peers }, initialAuthority: auth, axisLabels, labels, self: 'cake-tiem-banh-a', quarantined: 1, onOpenMailbox: noop, onSettings: noop, onAdd: noop, now: NOW }))));
const f3 = path.join(out, 'k3.html'); writeFileSync(f3, trang(renderToStaticMarkup(h(PeerSettingsView, { peer: peers[0], label: 'Open Kế Toán', self: 'cake-tiem-banh-a', onBack: noop }))));
const shots = path.join(root, 'docs/ui/mockup-shots');
const edge = process.env.EDGE || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
let chup = 0;
if (edge) for (const [ten, f, w, hgt] of [['that-k1-lien-ket', f1, 1500, 640], ['that-k3-thong-so', f3, 1300, 760]]) {
  const r = spawnSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(out, 'p')}`, `--window-size=${w},${hgt}`, `--screenshot=${path.join(shots, `${ten}.png`)}`, pathToFileURL(f).href]);
  if (r.status === 0) chup++;
}
console.log(edge ? `ĐẠT: chụp ${chup} / 2 ảnh vào docs/ui/mockup-shots/that-k1-*.png, that-k3-*.png · HTML: ${out}` : `SKIP: không có Edge (đặt EDGE=…) · HTML: ${out}`);
