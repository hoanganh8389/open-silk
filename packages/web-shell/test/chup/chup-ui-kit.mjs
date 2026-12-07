// [2026-12-01 12:00 AM Johnny Chu - Chu Hoàng Anh] M2 S003-12 — trang thử: vẽ bộ thành phần ui-kit THẬT (React, render máy chủ) với TOKENS_CSS của chính gói,
// chụp bằng Edge headless (máy tính + điện thoại). Không phải test (pnpm test không chạy). Dữ liệu minh hoạ.
//
//   pnpm --filter @bizcity/web-shell build && node packages/web-shell/test/chup/chup-ui-kit.mjs
//   EDGE="C:/…/msedge.exe" node …     # Edge khác mặc định; không có Edge ⇒ chỉ ghi HTML, báo SKIP phần chụp
// Ra: docs/ui/mockup-shots/that-uk1-bo-thanh-phan.png, that-uk2-dien-thoai.png
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const ui = await import('../../dist/ui-kit.js');
const { Btn, Badge, Chip, Search, Tabs, Card, Pager, State, Locked, Toast, Sheet, Confirm, UiKitStyles, PinDisplay, PinInput } = ui;
const noop = () => {};

const khoi = (ten, ...con) => h('div', { className: 'g' }, h('h5', null, ten), ...con);
const body = h('main', { className: 'wrap' },
  h('h2', null, 'Open Silk ui-kit — bizcity_ux@1'),
  khoi('Nút', h('div', { className: 'row' }, h(Btn, { tone: 'primary' }, 'Lưu'), h(Btn, null, 'Huỷ'), h(Btn, { tone: 'ghost' }, 'Xem thêm'), h(Btn, { tone: 'danger' }, 'Xoá'), h(Btn, { tone: 'primary', busy: true }, 'Đang lưu…'), h(Btn, { size: 'sm' }, 'Nút nhỏ'))),
  khoi('Nút khoá — nói vì sao, cách mở (R-UX-8)', h(Locked, { label: 'Ghi sổ', why: 'Kỳ 11/2026 đã khoá.', how: 'Mở kỳ ở Cài đặt › Kỳ kế toán.' })),
  khoi('Nhãn · chip · tìm · tab', h('div', { className: 'row' }, h(Badge, null, 'Nháp'), h(Badge, { tone: 'info' }, 'Chờ duyệt'), h(Badge, { tone: 'success' }, 'Đã ghi sổ'), h(Badge, { tone: 'warning' }, 'Sắp hết hạn'), h(Badge, { tone: 'danger' }, 'Đã huỷ')),
    h('div', { className: 'row' }, h(Chip, { on: true }, 'Khách sỉ'), h(Chip, null, 'Khách lẻ'), h('div', { style: { flex: 1, minWidth: 200 } }, h(Search, { value: '', onChange: noop, placeholder: 'Mã, tên nhóm…' }))),
    h(Tabs, { items: [{ id: 'all', label: 'Tất cả', count: 128 }, { id: 'draft', label: 'Nháp', count: 4 }, { id: 'done', label: 'Đã ghi sổ' }], value: 'all', onChange: noop }),
    h(Pager, { page: 2, total: 7, onPage: noop })),
  khoi('Bốn trạng thái (R-UX-5 / R-UX-6)', h('div', { className: 'grid' },
    h(Card, null, h(State, { kind: 'loading' })),
    h(Card, null, h(State, { kind: 'empty', desc: 'Chưa có nhóm khách nào.', action: h(Btn, { tone: 'primary' }, 'Thêm nhóm') })),
    h(Card, null, h(State, { kind: 'error', error: { message: 'Mã đã tồn tại.', hint: 'Đổi mã khác rồi lưu lại.', help_code: 'duplicate_code', requestId: 'req-7f3a' } })),
    h(Card, null, h(State, { kind: 'denied', desc: 'Cần quyền documents:write.', action: h(Btn, null, 'Xin quyền') })))),
  khoi('Sheet thêm / sửa · xác nhận rủi ro cao (R-UX-7)', h('div', { className: 'grid2' },
    h(Sheet, { open: true, title: 'Thêm nhóm khách', onClose: noop, error: 'Thiếu tên nhóm.', footer: [h(Btn, { key: 1 }, 'Huỷ'), h(Btn, { key: 2, tone: 'primary' }, 'Lưu')] },
      h('label', null, 'Mã nhóm', h('input', { defaultValue: 'SI' })), h('label', null, 'Tên nhóm', h('input', { defaultValue: '' }))),
    h(Confirm, { open: true, title: 'Huỷ phiếu PX-0012', consequence: 'Phiếu đã duyệt sẽ bị huỷ và ghi đảo sổ. Không hoàn tác được.', confirmLabel: 'Huỷ phiếu', typeToConfirm: 'PX-0012', onConfirm: noop, onCancel: noop }))),
  // [2026-12-01 06:21 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — mã ghép 4 số: bên mời hiện mã, bên kia gõ
  khoi('Mã ghép 4 số — bên mời · bên kia (chuyển chủ c3, ghép cặp k2b)', h('div', { className: 'grid2' },
    h(PinDisplay, { code: '4729', expiresAt: 1_000_000 + 581_000, now: 1_000_000, onRenew: noop }),
    h(PinInput, { value: '472', onChange: noop, error: 'Sai mã — còn 4 lần.' }))),
  h(Toast, null, 'Đã lưu nhóm khách SI.'));

const KHUNG = `body{margin:0;background:var(--background);color:var(--foreground);font:var(--fs-md)/1.5 var(--font-sans)}
.wrap{max-width:1200px;margin:0 auto;padding:24px 24px 96px;display:grid;gap:20px}.wrap h2{margin:0}
.g{display:grid;gap:12px}.g h5{margin:0;color:var(--muted-foreground);font-size:var(--fs-sm);text-transform:uppercase;letter-spacing:.04em}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;align-items:start}
.grid2 .bz-overlay{position:static;background:none;display:block}.grid2 .bz-panel{width:100%;border:1px solid var(--border);border-radius:var(--radius)}
.bz-panel label{display:grid;gap:4px;margin-bottom:12px;font-size:var(--fs-sm)}.bz-panel label input{height:36px;padding:0 10px;border:1px solid var(--input);border-radius:8px;font:inherit}`;
const trang = (inner) => `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ui-kit</title>${renderToStaticMarkup(h(UiKitStyles, {}))}<style>${KHUNG}</style></head><body>${inner}</body></html>`;

const out = mkdtempSync(path.join(tmpdir(), 'uikit-'));
const f = path.join(out, 'ui-kit.html');
writeFileSync(f, trang(renderToStaticMarkup(body)));
const shots = path.join(root, 'docs/ui/mockup-shots');
const edge = process.env.EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
let chup = 0;
if (existsSync(edge)) for (const [ten, w, hgt] of [['that-uk1-bo-thanh-phan', 1280, 1500], ['that-uk2-dien-thoai', 520, 2600]]) {
  const r = spawnSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--window-size=${w},${hgt}`, `--screenshot=${path.join(shots, `${ten}.png`)}`, pathToFileURL(f).href]);
  if (r.status === 0) chup++;
}
console.log(existsSync(edge) ? `ĐẠT: chụp ${chup} / 2 ảnh vào docs/ui/mockup-shots/that-uk*.png · HTML: ${f}` : `SKIP: không có Edge (đặt EDGE=…) · HTML: ${f}`);
