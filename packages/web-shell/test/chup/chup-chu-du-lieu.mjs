// [2026-12-01 05:29 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — trang thử: vẽ DataAuthorityScreen THẬT (React, render máy chủ) với dữ liệu minh hoạ như mockup c1,
//   cộng sheet Đóng băng và hộp xác nhận (c2) mở sẵn; chụp bằng Edge headless (máy tính + điện thoại). Không phải test (pnpm test không chạy).
//
//   pnpm --filter @bizcity/web-shell build && node packages/web-shell/test/chup/chup-chu-du-lieu.mjs
// Ra: docs/ui/mockup-shots/that-c1-chu-du-lieu.png, that-c2-dong-bang.png, that-c8-dien-thoai.png, that-c8-theo-chu-moi.png
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const { UiKitStyles, Confirm, Sheet, Btn, UI_TEXT } = await import('../../dist/ui-kit.js');
const { DataAuthorityScreen, AuthorityStyles } = await import('../../dist/authority-screen.js');
// [2026-12-01 07:50 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2 — c3: sheet bên giao (mã ghép) + sheet bên nhận (gõ mã), mở sẵn để chụp
const { GiverHandover, ReceiverHandover } = await import('../../dist/authority-handover.js');
// [2026-12-01 08:14 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3 — c4 duyệt ánh xạ với proposeMapping thật của lõi
const { MappingStep } = await import('../../dist/authority-mapping.js');
const { proposeMapping } = await import('../../../contracts/dist/index.js');
const noop = () => {};

const SELF = 'cake-tiem-banh-a';
const g = (state, owner, epoch, since, history = []) => ({ data: { self: SELF, authority: { axis: 'x', ownerInstance: owner, epoch, state, since }, history } });
const axes = [{ axis: 'item', label: 'Mặt hàng', count: 418 }, { axis: 'uom', label: 'Đơn vị tính', count: 14 }, { axis: 'partner', label: 'Khách', count: 1240 }, { axis: 'supplier', label: 'Nhà cung cấp', count: 37 }];
const initial = {
  item: g('local', SELF, 3, '2026-11-12T09:40:00Z', [
    { op: 'freeze', to: 'kt-tiem-banh-a', at: '2026-11-08T14:05:00Z', actor: 'Lan' },
    { op: 'cancel', at: '2026-11-08T16:30:00Z', actor: 'Lan', reason: 'chưa đối soát xong', from: { owner: SELF, state: 'transferring', epoch: 3 } }]),
  uom: g('transferring', SELF, 2, '2026-12-01T10:02:00Z', [{ op: 'freeze', to: 'kt-tiem-banh-a', at: '2026-12-01T10:02:00Z', actor: 'Lan', reason: 'kế toán giữ danh mục đơn vị', from: { owner: SELF, state: 'local', epoch: 2 } }]),
  partner: g('replica', 'kt-tiem-banh-a', 6, '2026-11-02T15:21:00Z'),
  supplier: g('replica', 'kiot-q1', 4, '2026-10-20T08:00:00Z'),
};
const peers = [{ instance: 'kt-tiem-banh-a', label: 'Open Kế Toán' }, { instance: 'kiot-q1', label: 'Open Kiot' }];
// [2026-12-01 05:51 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 1b — Nhà cung cấp bị cách ly (gói mang chủ kt-tiem-banh-a, epoch 5) ⇒ băng cảnh báo + Theo chủ mới
const qr = (id, at) => ({ id, peer: 'kiot-q1', remoteId: id, version: 1, reason: 'NOT_OWNER', pageOwner: { instance: 'kt-tiem-banh-a', epoch: 5 }, at });
const man = h(DataAuthorityScreen, { axes, peers, canWrite: true, call: async () => ({}), initial, initialQuarantine: { supplier: Array.from({ length: 18 }, (_, i) => qr('S' + i, '2026-12-01T10:' + String(12 + i).padStart(2, '0') + ':00Z')) } });

// c2: sheet Đóng băng + hộp xác nhận gõ mã trục (dựng bằng chính thành phần ui-kit mà màn dùng, mở sẵn để chụp)
const c2 = h('div', { className: 'grid2' },
  h(Sheet, { open: true, title: 'Chuyển chủ Mặt hàng', onClose: noop, footer: [h(Btn, { key: 1 }, 'Huỷ'), h(Btn, { key: 2, tone: 'primary' }, 'Đóng băng Mặt hàng…')] },
    h('div', { className: 'bz-auth-form' },
      h('label', null, 'Bản cài nhận ', h('small', null, 'chỉ ứng dụng đang nối'), h('select', { defaultValue: 'kt-tiem-banh-a' }, h('option', { value: 'kt-tiem-banh-a' }, 'Open Kế Toán · kt-tiem-banh-a'))),
      h('label', null, 'Lý do ', h('small', null, 'ghi vào lịch sử trục, ≤ 500 ký tự'), h('textarea', { defaultValue: 'Kế toán quản lý danh mục mặt hàng từ tháng 12' })))),
  h(Confirm, { open: true, title: 'Đóng băng Mặt hàng?', consequence: 'Từ bây giờ Mặt hàng tạm dừng sửa cho tới khi kích hoạt chủ mới hoặc huỷ chuyển. Bản cài nhận: Open Kế Toán (kt-tiem-banh-a).',
    confirmLabel: 'Đóng băng', typeToConfirm: 'item', text: { ...UI_TEXT, typeToConfirm: (w) => `Gõ mã trục "${w}" để xác nhận (Mặt hàng)` }, onConfirm: noop, onCancel: noop }));

const KHUNG = `body{margin:0;background:var(--background);color:var(--foreground);font:var(--fs-md)/1.5 var(--font-sans)}
.wrap{max-width:1500px;margin:0 auto;padding:24px;display:grid;gap:24px}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:16px;align-items:start}
.grid2 .bz-overlay{position:static;background:none;display:block}.grid2 .bz-panel{width:100%;border:1px solid var(--border);border-radius:var(--radius)}`;
const trang = (inner) => `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Chủ dữ liệu</title>${renderToStaticMarkup(h(UiKitStyles))}${renderToStaticMarkup(h(AuthorityStyles))}<style>${KHUNG}</style></head><body><main class="wrap">${inner}</main></body></html>`;

const gO = { role: 'giver', id: 'o1', seq: 1, to: 'kt-tiem-banh-a', fromEpoch: 3, status: 'open', attemptsLeft: 5, expiresAt: '2026-12-01T10:12:00Z', peerEpoch: null, declineReason: null, at: '2026-12-01T10:02:00Z' };
const rO = { role: 'receiver', id: 'o1', seq: 1, from: 'cake-tiem-banh-a', fromEpoch: 3, status: 'offered', attemptsLeft: 4, note: null, at: '2026-12-01T10:02:00Z' };
const c3 = h('div', { className: 'grid2' },
  // [2026-12-02 11:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 — kèm dòng giao lời mời (đang thử lại) như delivery của lõi (#214)
  h(GiverHandover, { def: { axis: 'item', label: 'Mặt hàng' }, offer: gO, call: async () => ({}), onChanged: noop, onCancel: noop, onClose: noop, initialCode: '4729', now: Date.parse('2026-12-01T10:02:19Z'),
    delivery: { kind: 'offered', eventId: 'ev-1', at: '2026-12-01T10:02:00Z', state: 'retrying', attempts: 2, lastError: 'ECONNREFUSED', nextAt: '2026-12-01T10:03:00Z', deliveredAt: null }, onOpenMailbox: noop }),
  h(ReceiverHandover, { def: { axis: 'item', label: 'Mặt hàng' }, offer: rO, call: async () => ({}), onChanged: noop, onClose: noop }));
const rec = (id, code, name) => ({ id, code, kind: null, name });
const LOC = { axis: 'item', instance: 'cake-tiem-banh-a', at: '2026-12-01T10:20:00Z', items: [rec('12', 'BM-001', 'Bánh mì bơ tỏi'), rec('13', 'BM-002', 'Bánh mì hoa cúc'), rec('188', 'BM-TIRA', 'Tiramisu'), rec('191', 'BM-TIRA', 'Tiramisu (ngưng bán)'), rec('400', 'CU-01', 'Bánh quy cũ')] };
const REM = { axis: 'item', instance: 'kt-tiem-banh-a', at: '2026-12-01T10:30:00Z', items: [rec('5104', 'BM-001', 'Bánh mì bơ tỏi'), rec('5105', 'BM-002', 'Bánh mì hoa cúc 300 g'), rec('5521', 'BM-TIRA', 'Tiramisu'), rec('6000', 'MOI-01', 'Bánh mới')] };
const c4 = h(GiverHandover, { def: { axis: 'item', label: 'Mặt hàng', entityType: 'catalog.item' }, offer: { ...gO, status: 'confirmed', peerEpoch: 4 }, call: async () => ({}), onChanged: noop, onCancel: noop, onClose: noop, propose: proposeMapping });
const c4b = h(MappingStep, { def: { axis: 'item', label: 'Mặt hàng', entityType: 'catalog.item' }, offer: { ...gO, status: 'confirmed', peerEpoch: 4 }, call: async () => ({}), propose: proposeMapping, onDone: noop, local: LOC, remote: REM });
// [2026-12-02 10:48 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c8 — màn thật mở sẵn sheet Theo chủ mới (Nhà cung cấp), chụp khung hẹp 500 px (Edge headless không mở cửa sổ hẹp hơn ~500 px; CSS điện thoại bật từ 640 px)
const c8 = h(DataAuthorityScreen, { axes, peers, canWrite: true, call: async () => ({}), initial, initialQuarantine: { supplier: Array.from({ length: 18 }, (_, i) => qr('S' + i, '2026-12-01T10:' + String(12 + i).padStart(2, '0') + ':00Z')) }, initialFollow: 'supplier' });
const out = mkdtempSync(path.join(tmpdir(), 'chu-du-lieu-'));
const f1 = path.join(out, 'c1.html'); writeFileSync(f1, trang(renderToStaticMarkup(man)));
const f2 = path.join(out, 'c2.html'); writeFileSync(f2, trang(renderToStaticMarkup(c2)));
const f3 = path.join(out, 'c3.html'); writeFileSync(f3, trang(renderToStaticMarkup(c3)));
const f8 = path.join(out, 'c8.html'); writeFileSync(f8, trang(renderToStaticMarkup(c8)));
const f4 = path.join(out, 'c4.html'); writeFileSync(f4, trang(renderToStaticMarkup(h('div', { className: 'grid2' }, c4, h('div', { className: 'bz-card' }, c4b)))));
const shots = path.join(root, 'docs/ui/mockup-shots');
const edge = process.env.EDGE || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
let chup = 0;
if (edge) for (const [ten, f, w, hgt] of [['that-c1-chu-du-lieu', f1, 1500, 760], ['that-c2-dong-bang', f2, 1100, 640], ['that-c3-ben-kia-dong-y', f3, 1200, 720], ['that-c4-duyet-anh-xa', f4, 1300, 760], ['that-c8-dien-thoai', f1, 520, 1500], ['that-c8-theo-chu-moi', f8, 500, 900]]) {
  const r = spawnSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(out, 'p')}`, `--window-size=${w},${hgt}`, `--screenshot=${path.join(shots, `${ten}.png`)}`, pathToFileURL(f).href]);
  if (r.status === 0) chup++;
}
console.log(edge ? `ĐẠT: chụp ${chup} / 6 ảnh vào docs/ui/mockup-shots/that-c*.png · HTML: ${out}` : `SKIP: không có Edge (đặt EDGE=…) · HTML: ${out}`);
