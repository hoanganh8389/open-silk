// [2026-12-04 10:30 AM Johnny Chu - Chu Hoàng Anh] S005-F8-3 — chụp sheet "Nhập từ tệp" THẬT (React render máy chủ + CSS của gói) từng khung để so với mockup n1…n7.
//   Không phải test (pnpm test không chạy). Dữ liệu minh hoạ.
//   pnpm --filter @bizcity/web-shell build && node packages/web-shell/test/chup/chup-nhap-tu-tep.mjs   (EDGE=… nếu Edge ở chỗ khác)
// Ra: docs/ui/mockup-shots/that-n1…n7-nhap-*.png
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const M = await import('../../dist/import-model.js');
const { ImportSheet } = await import('../../dist/import-sheet.js');
const { ScreenStyles } = await import('../../dist/screen-css.js');
const { UiKitStyles } = await import('../../dist/ui-kit.js');

const F = (name, label, required = true) => ({ name, label, kind: 'text', required });
const meta = { key: 'vidu.tai-san', entity: 'vidu.tai-san', class: 'record', label: 'Tài sản', views: ['list', 'form'], list: null, detail: null, actions: [], bulk: [], export: null,
  form: { fields: [F('code', 'Mã tài sản'), F('name', 'Tên tài sản'), F('loai', 'Loại'), F('ngay_mua', 'Ngày mua'), F('nguyen_gia', 'Nguyên giá'), F('vi_tri', 'Vị trí', false)] },
  import: { verb: 'import', id: 'vidu.tai-san.import', label: 'Nhập', effect: 'write', permission: 'documents:write' } };
const file = { name: 'tai-san-2026.xlsx', format: 'xlsx', content: 'x', size: 1 };
const cols = [['code', 'Mã tài sản', 'Số hiệu', 'mapping'], ['name', 'Tên tài sản', 'Tên tài sản', 'auto'], ['loai', 'Loại', 'Loại', 'auto'], ['ngay_mua', 'Ngày mua', 'Ngày mua', 'auto'],
  ['nguyen_gia', 'Nguyên giá', 'Nguyên giá', 'auto'], ['vi_tri', 'Vị trí', null, 'none']].map(([field, label, header, source]) => ({ field, label, header, source, required: field !== 'vi_tri' }));
const headers = ['Số hiệu', 'Tên tài sản', 'Loại', 'Ngày mua', 'Nguyên giá', 'Ghi chú'];
const preview = [['TS-0101', 'Máy chiếu Epson', 'Máy tính', '2026-01-05', '15000000'], ['TS-0102', 'Bàn họp 12 chỗ', 'Nội thất', '2026-01-06', '9800000']]
  .map(([code, name, loai, ngay_mua, nguyen_gia]) => ({ code, name, loai, ngay_mua, nguyen_gia }));
const missing = M.importErrorView({ code: 'VALIDATION_ERROR', message: 'Tệp thiếu cột: Mã tài sản — đổi tiêu đề cột trong tệp hoặc ghép cột tay', details: { field: 'mapping', missing: ['code'], headers } });
const job = (p) => ({ id: '42', status: 'checking', autoWrite: true, writeRequested: false, total: 12480, checked: 7350, written: 0, errorCount: 0, errorsTruncated: false, message: '', fileName: 'tai-san-lon.xlsx', ...p });

const KHUNG = [
  ['that-n1-nhap-chon-tep', {}],
  ['that-n2-nhap-ghep-cot', { step: 2, file, headers, err: missing, rows: M.mapRows({ fields: meta.form.fields, missing: ['code'], headers }) }],
  ['that-n3-nhap-chay-thu', { step: 3, file, headers, rows: M.mapRows({ columns: cols }), result: { ok: 246, written: false, columns: cols, unmatched: ['Ghi chú'], preview,
    errors: [{ row: 14, field: 'code', message: 'Mã dạng TS-0001' }, { row: 37, field: 'nguyen_gia', message: 'Nguyên giá không được âm' }, { row: 52, field: 'code', message: 'Mã tài sản TS-0040 đã có — chọn giá trị khác' }] } }],
  ['that-n4-nhap-ket-qua', { step: 4, written: 249 }],
  ['that-n5-nhap-tep-hong', { err: M.importErrorView({ code: 'VALIDATION_ERROR', message: 'Tệp Excel có mật khẩu — không đọc được', details: { reason: 'encrypted', field: 'file' } }) }],
  ['that-n7a-nhap-nen-de-nghi', { step: 2, mode: 'bg', file, bgRows: 12480, headers, rows: M.mapRows({ columns: cols }) }],
  ['that-n7b-nhap-nen-dang-chay', { step: 3, mode: 'bg', file, job: job({}) }],
  ['that-n7c-nhap-nen-co-loi', { step: 3, mode: 'bg', file, job: job({ status: 'checked', checked: 12480, errorCount: 37 }) }],
];
const css = `body{margin:0;background:var(--background);color:var(--foreground);font:var(--fs-md)/1.5 var(--font-sans)}.wrap{padding:24px;display:flex;justify-content:center}.bz-imp{width:860px}`;
const trang = (inner) => `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${renderToStaticMarkup(h(UiKitStyles, {}))}${renderToStaticMarkup(h(ScreenStyles, {}))}<style>${css}</style></head><body><div class="wrap">${inner}</div></body></html>`;
const out = mkdtempSync(path.join(tmpdir(), 'nhap-'));
const shots = path.join(root, 'docs/ui/mockup-shots');
const edge = process.env.EDGE || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
let chup = 0;
for (const [ten, initial] of KHUNG) {
  const f = path.join(out, `${ten}.html`);
  writeFileSync(f, trang(renderToStaticMarkup(h(ImportSheet, { meta, call: async () => ({}), onClose: () => {}, initial }))));
  if (!edge) continue;
  const r = spawnSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(out, 'p')}`, '--window-size=1000,900', `--screenshot=${path.join(shots, `${ten}.png`)}`, pathToFileURL(f).href]);
  if (r.status === 0) chup++;
}
// điện thoại (n6): bước ② trên màn hẹp — 520 px (Edge headless không thu cửa sổ dưới ~500 px; vẫn dưới mốc 640 px của CSS điện thoại)
const fm = path.join(out, 'that-n6.html');
writeFileSync(fm, trang(renderToStaticMarkup(h(ImportSheet, { meta, call: async () => ({}), onClose: () => {}, initial: KHUNG[1][1] }))).replace('.bz-imp{width:860px}', '.wrap{padding:0}.bz-imp{width:100%}'));
if (edge && spawnSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(out, 'p')}`, '--window-size=520,1400', `--screenshot=${path.join(shots, 'that-n6-nhap-dien-thoai.png')}`, pathToFileURL(fm).href]).status === 0) chup++;
// [2026-12-04 07:19 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 đợt 2 — chuông (mockup n7 khung chuông): bảng mở, hai mục chưa đọc + một mục đã đọc
const { NotificationBell } = await import('../../dist/notify-bell.js');
const fb = path.join(out, 'that-n7d.html');
const it = (id, title, read, body) => ({ id, source: 'bizcity', title, body, link: `/imports/${id}`, createdAt: '2026-12-04T22:58:00', read });
writeFileSync(fb, trang(`<div style="position:relative;width:420px;height:420px;display:flex;justify-content:flex-end">${renderToStaticMarkup(h(NotificationBell, { call: async () => ({}), initialOpen: true,
  initial: { unread: 2, items: [it('43', 'Nhập tài sản: chạy thử xong, 17 dòng lỗi', false, 'tai-san-ca-nam.xlsx · không ghi dòng nào'), it('44', 'Nhập tài sản: đã ghi 12 480 dòng', false, 'tai-san-ca-nam-sua.xlsx'), it('42', 'Nhập tài sản: đang chạy thử 6 200 / 12 480', true, 'mở lại để xem tiến độ')] } }))}</div>`));
if (edge && spawnSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(out, 'p')}`, '--window-size=1000,520', `--screenshot=${path.join(shots, 'that-n7d-nhap-chuong.png')}`, pathToFileURL(fb).href]).status === 0) chup++;
console.log(edge ? `ĐẠT: chụp ${chup} / ${KHUNG.length + 2} ảnh vào docs/ui/mockup-shots/that-n*-nhap-*.png (HTML tạm: ${out})` : `SKIP: không có Edge (đặt EDGE=…) — HTML ở ${out}`);
