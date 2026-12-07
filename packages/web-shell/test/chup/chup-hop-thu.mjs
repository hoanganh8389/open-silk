// [2026-12-01 10:31 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k4 / k5 — trang thử: vẽ SyncMailboxScreen + SyncPackageView THẬT (React, render máy chủ) với dữ liệu
//   minh hoạ như mockup k4 / k5; chụp bằng Edge headless (máy tính + điện thoại). Không phải test (pnpm test không chạy).
//
//   pnpm --filter @bizcity/web-shell build && node packages/web-shell/test/chup/chup-hop-thu.mjs
// Ra: docs/ui/mockup-shots/that-k4-hop-thu.png, that-k5-mo-mot-goi.png, that-k4-dien-thoai.png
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
const { SyncMailboxScreen, SyncPackageView, SyncMailboxStyles } = await import('../../dist/sync-mailbox.js');

const peers = [{ instance: 'kt-tiem-banh-a', label: 'Open Kế Toán' }, { instance: 'kiot-q1', label: 'Open Kiot' }, { instance: 'mrp-a', label: 'Open MRP' }];
const R = (o) => ({ dir: 'in', ref: '1', eventId: 'e', peer: 'kt-tiem-banh-a', type: '', subject: '', docRef: null, transport: 'received', business: null, reason: null, at: '2026-11-30T03:39:00Z', attempts: 1, ...o });
const U = 'oc-kiot/0193a4b2-7c1e-7b4a-9d2e-00000000000';
const list = { folder: 'inbox', counts: { 'in:processed': 2, 'in:buffered': 1, 'in:quarantined': 1, 'out:done': 3, 'out:pending': 14, 'out:dead': 1 }, rows: [
  R({ ref: '41', type: 'bizcity.ledger.entry.posted', docRef: 'cake.order_request:01JD7Z', business: 'posted', at: '2026-11-30T03:39:00Z' }),
  R({ ref: '40', type: 'catalog.item.changed', subject: 'item 01JD7ZK5…0F', business: 'processed', at: '2026-11-30T03:37:00Z' }),
  R({ dir: 'out', ref: `${U}3`, type: 'cake.order-request.submitted', docRef: null, subject: 'cake.order_request:01JD7Z', business: 'pending_approval', attempts: 2, at: '2026-11-30T03:36:00Z' }),
  R({ ref: '39', peer: 'kiot-q1', type: 'kiot.sale.posted', docRef: 'kiot.sale:Q1-8812', business: 'buffered', reason: 'chờ mặt hàng 01JD8A…', at: '2026-11-30T03:33:00Z' }),
  R({ dir: 'out', ref: `${U}2`, peer: 'kiot-q1', type: 'cake.contact.changed', subject: 'contact 01JD7X…Q2', transport: 'retrying', reason: 'transient', attempts: 3, at: '2026-11-30T03:30:00Z' }),
  R({ ref: '38', peer: 'kiot-q1', type: 'kiot.sale.posted', docRef: 'kiot.sale:Q1-8790', business: 'quarantined', reason: 'SYNC_CONTENT_MISMATCH', attempts: 2, at: '2026-11-30T03:12:00Z' }),
  R({ dir: 'out', ref: `${U}1`, peer: 'mrp-a', type: 'cake.order-request.submitted', subject: 'cake.order_request:01JD5M', transport: 'dead', reason: 'transient', attempts: 12, at: '2026-11-30T02:41:00Z' }),
] };
const pkg = { dir: 'in', ref: '38',
  header: { from: 'kiot-q1', eventId: '0193a4b2-7c1e-7b4a-9d2e-5f6a7b8c9d0e', idempotencyKey: '0193a4b2-7c1e-7b4a-9d2e-5f6a7b8c9d0e', type: 'kiot.sale.posted', version: 1, subject: 'kiot.sale:Q1-8790', docRef: 'kiot.sale:Q1-8790',
    bodyHash: 'sha256:9d39…6385', keyId: 'k-2026-09-01-a', traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01', conflictOf: '37' },
  state: 'quarantined', reason: 'SYNC_CONTENT_MISMATCH',
  content: { type: 'kiot.sale.posted', subject: 'kiot.sale:Q1-8790', tenant: 'tiem-banh-a', occurredAt: '2026-11-30T03:12:04Z', data: { lines: [{ itemId: '01JD7ZK5QX3N8M2V4B6C9D1E0F', qty: '24', unit: 'hop' }], total: '1250000.00', customer: { name: '•••', phone: '•••' } } },
  deliveryReceipt: { status: 409, code: 'CONFLICT', reason: 'SYNC_CONTENT_MISMATCH' }, businessReceipt: null,
  timeline: { receivedAt: '2026-11-30T03:12:06Z', processedAt: null, attempts: 3 },
  conflicts: [{ ref: '37', bodyHash: 'sha256:41c0f00d1234567a2e', receivedAt: '2026-11-30T03:05:00Z' }, { ref: '38', bodyHash: 'sha256:9d39abcd98766385', receivedAt: '2026-11-30T03:12:06Z' }],
  canRetry: false, canReopen: false };

const KHUNG = `body{margin:0;background:var(--background);color:var(--foreground);font:var(--fs-md)/1.5 var(--font-sans)}.wrap{max-width:1500px;margin:0 auto;padding:24px}`;
const trang = (inner) => `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hộp thư kết nối</title>${renderToStaticMarkup(h(UiKitStyles))}${renderToStaticMarkup(h(SyncMailboxStyles))}<style>${KHUNG}</style></head><body><main class="wrap">${inner}</main></body></html>`;
const out = mkdtempSync(path.join(tmpdir(), 'hop-thu-'));
const f4 = path.join(out, 'k4.html'); writeFileSync(f4, trang(renderToStaticMarkup(h(SyncMailboxScreen, { call: async () => ({}), peers, initial: list }))));
const f5 = path.join(out, 'k5.html'); writeFileSync(f5, trang(renderToStaticMarkup(h(SyncPackageView, { call: async () => ({}), peers, dir: 'in', pkgRef: '38', initial: pkg, canQuarantine: true, onBack: () => {}, onTrace: () => {} }))));
const shots = path.join(root, 'docs/ui/mockup-shots');
const edge = process.env.EDGE || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
let chup = 0;
if (edge) for (const [ten, f, w, hgt] of [['that-k4-hop-thu', f4, 1500, 720], ['that-k5-mo-mot-goi', f5, 1400, 980], ['that-k4-dien-thoai', f4, 420, 1400]]) {
  const r = spawnSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(out, 'p')}`, `--window-size=${w},${hgt}`, `--screenshot=${path.join(shots, `${ten}.png`)}`, pathToFileURL(f).href]);
  if (r.status === 0) chup++;
}
console.log(edge ? `ĐẠT: chụp ${chup} / 3 ảnh vào docs/ui/mockup-shots/that-k*.png · HTML: ${out}` : `SKIP: không có Edge (đặt EDGE=…) · HTML: ${out}`);
