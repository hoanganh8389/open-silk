// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-01 12:00 AM Johnny Chu - Chu Hoàng Anh] M2 S003-12 — ui-kit: token một nguồn (SC-UX-1), bốn trạng thái + lỗi có cách sửa (R-UX-5/6),
//   xác nhận nói hậu quả + gõ lại (R-UX-7), nút khoá nói vì sao + cách mở (R-UX-8), thành phần chỉ đọc var(--tên).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const ui = await import('../dist/ui-kit.js');
const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const r = (el) => renderToStaticMarkup(el);

test('SC-UX-1: mã màu chỉ ở ui-kit-tokens.ts; thành phần và CSS chỉ đọc var(--tên)', () => {
  const color = /#[0-9a-fA-F]{3,8}\b|rgba?\(/;
  for (const f of ['ui-kit.tsx', 'ui-kit-css.ts']) assert.ok(!color.test(src(f).replace(/^\s*\/\/.*$/gm, '')), `${f} có mã màu`);
  const used = new Set([...ui.UI_KIT_CSS.matchAll(/var\(--([a-z0-9-]+)\)/g)].map((m) => m[1]));
  const missing = [...used].filter((n) => !ui.TOKEN_NAMES.includes(n));
  assert.deepEqual(missing, [], 'CSS đọc token chưa khai');
  for (const n of ui.TOKEN_NAMES) assert.match(ui.TOKENS_CSS, new RegExp(`--${n}:`), `token --${n} chưa có giá trị`);
});

test('token: giá trị đã duyệt + brand Open Silk; màu nhấn theo data-accent', () => {
  assert.match(ui.TOKENS_CSS, /--primary:#235da7/);
  assert.match(ui.TOKENS_CSS, /--brand:#E6040E;--brand-ink:#13171A/);
  for (const a of ui.ACCENTS.filter((x) => x !== 'blue')) assert.match(ui.TOKENS_CSS, new RegExp(`data-accent="${a}"`));
  assert.ok(!/data-theme="dark"/.test(ui.TOKENS_CSS), 'chế độ tối chưa có giá trị duyệt (Q-UX-3) — không tự chọn');
});

test('R-UX-5/6: bốn trạng thái; lỗi có message + "Cách sửa" + mã', () => {
  assert.match(r(h(ui.State, { kind: 'loading' })), /aria-busy="true".*bz-skeleton/);
  const empty = r(h(ui.State, { kind: 'empty', desc: 'Chưa có nhóm khách nào.', action: h(ui.Btn, { tone: 'primary' }, 'Thêm nhóm') }));
  assert.match(empty, /Chưa có dữ liệu.*Chưa có nhóm khách nào.*Thêm nhóm/);
  const err = r(h(ui.State, { kind: 'error', error: { message: 'Mã đã tồn tại.', hint: 'Đổi mã khác rồi lưu lại.', help_code: 'duplicate_code', requestId: 'req-1' } }));
  assert.match(err, /role="alert"/);
  assert.match(err, /Mã đã tồn tại\..*Cách sửa: Đổi mã khác rồi lưu lại\..*duplicate_code · Mã yêu cầu req-1/);
  assert.match(r(h(ui.State, { kind: 'denied' })), /Bạn chưa có quyền/);
});

test('R-UX-7: xác nhận nói hậu quả; rủi ro cao ⇒ nút tắt tới khi gõ lại', () => {
  const p = { open: true, title: 'Huỷ phiếu PX-0012', consequence: 'Phiếu đã duyệt sẽ bị huỷ và ghi đảo sổ.', onConfirm() {}, onCancel() {} };
  const high = r(h(ui.Confirm, { ...p, typeToConfirm: 'PX-0012' }));
  assert.match(high, /role="alertdialog"/);
  assert.match(high, /ghi đảo sổ/);
  assert.match(high, /Gõ &quot;PX-0012&quot; để xác nhận/);
  const danger = (html) => html.match(/<button[^>]*bz-btn-danger[^>]*>/)[0];
  assert.match(danger(high), /disabled=""/);
  const low = r(h(ui.Confirm, p));
  assert.ok(!/disabled=""/.test(danger(low)), 'rủi ro thường ⇒ nút bật');
  assert.match(low, /bz-btn-danger">Đồng ý/);
  assert.equal(r(h(ui.Confirm, { ...p, open: false })), '');
});

test('R-UX-8: nút khoá nói vì sao và cách mở', () => {
  const out = r(h(ui.Locked, { label: 'Ghi sổ', why: 'Kỳ 11/2026 đã khoá.', how: 'Mở kỳ ở Cài đặt › Kỳ kế toán.' }));
  assert.match(out, /disabled=""/);
  assert.match(out, /<small>Kỳ 11\/2026 đã khoá\. Mở kỳ ở Cài đặt › Kỳ kế toán\.<\/small>/);
});

test('Sheet: tiêu đề, lỗi trong sheet, đang lưu khoá nút đóng; Pager / Tabs / Chip có thuộc tính truy cập', () => {
  const s = r(h(ui.Sheet, { open: true, title: 'Thêm nhóm khách', onClose() {}, error: 'Thiếu tên nhóm.', busy: true }, 'thân'));
  assert.match(s, /role="dialog" aria-modal="true" aria-label="Thêm nhóm khách" aria-busy="true"/);
  assert.match(s, /aria-label="Đóng" disabled=""/);
  assert.match(s, /role="alert">Thiếu tên nhóm\./);
  assert.match(r(h(ui.Pager, { page: 1, total: 3, onPage() {} })), /Trang 1 \/ 3/);
  assert.equal(r(h(ui.Pager, { page: 1, total: 1, onPage() {} })), '');
  assert.match(r(h(ui.Tabs, { items: [{ id: 'a', label: 'Tất cả', count: 4 }], value: 'a', onChange() {} })), /role="tab" aria-selected="true">Tất cả<span class="bz-n">4/);
  assert.match(r(h(ui.Chip, { on: true }, 'Khách sỉ')), /aria-pressed="true"/);
  const styles = r(h(ui.UiKitStyles, {}));
  assert.match(styles, /--primary:#235da7.*\.bz-btn\{/s);
  assert.ok(styles.includes('"Segoe UI"') && !styles.includes('&quot;'), 'CSS không bị thoát ký tự (font-family hỏng ⇒ chữ có chân)');
  assert.ok(!r(h(ui.UiKitStyles, { tokens: false })).includes('--primary:#'), 'app đã có tokens.css ⇒ chỉ gắn CSS thành phần');
});

// [2026-12-01 02:24 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-99 — một lớp bz-* chỉ được định kiểu TRẦN (không tổ tiên, không lớp kèm) ở MỘT tệp CSS:
//   app nạp UiKitStyles cùng ScreenStyles / DashboardStyles / InspectorStyles thì hai định nghĩa trần đè nhau theo thứ tự thẻ <style> (ô lọc, nhãn, khối trạng thái đổi dạng).
test('L-99: không lớp bz-* nào có định nghĩa trần ở hai tệp CSS', async () => {
  const sheets = {
    'ui-kit': ui.UI_KIT_CSS,
    screen: (await import('../dist/screen-css.js')).SCREEN_CSS,
    dashboard: (await import('../dist/dashboard-css.js')).DASHBOARD_CSS,
    inspector: (await import('../dist/inspector-css.js')).INSPECTOR_CSS,
    // [2026-12-08 12:36 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3c — CSS bảng DataGrid gắn cùng ScreenStyles
    'data-grid': (await import('../dist/data-grid.js')).DATA_GRID_CSS,
    'form-kit': (await import('../dist/form-kit.js')).FORM_KIT_CSS, // [2026-12-08 12:49 AM Johnny Chu - Chu Hoàng Anh] lát 4
    'filter-kit': (await import('../dist/filter-kit.js')).FILTER_KIT_CSS, // [2026-12-08 12:58 AM Johnny Chu - Chu Hoàng Anh] lát 5a
    'picker-kit': (await import('../dist/picker-kit.js')).PICKER_KIT_CSS, // [2026-12-08 01:06 AM Johnny Chu - Chu Hoàng Anh] lát 5b
    'nav-kit': (await import('../dist/nav-kit.js')).NAV_KIT_CSS, // [2026-12-08 01:11 AM Johnny Chu - Chu Hoàng Anh] lát 6a
    'dock-kit': (await import('../dist/dock-kit.js')).DOCK_KIT_CSS, // [2026-12-08 01:21 AM Johnny Chu - Chu Hoàng Anh] lát 6b
    users: (await import('../dist/users-screen.js')).USERS_CSS, // [2026-12-08 05:51 PM Johnny Chu - Chu Hoàng Anh] S003-21 u2
    invite: (await import('../dist/invite-sheet.js')).INVITE_CSS, // [2026-12-08 06:02 PM Johnny Chu - Chu Hoàng Anh] S003-21 u3
    'user-detail': (await import('../dist/user-detail.js')).USER_DETAIL_CSS, // [2026-12-08 06:24 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4a
    roles: (await import('../dist/roles-screen.js')).ROLES_CSS, // [2026-12-08 06:54 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5a
    'role-history': (await import('../dist/role-history.js')).ROLE_HISTORY_CSS, // [2026-12-08 07:39 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6a
  };
  const tran = (css) => {
    const out = new Set();
    const flat = css.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^}]*\})*\s*\}/g, '').replace(/@media[^{]*\{/g, '');
    for (const m of flat.matchAll(/([^{}]+)\{[^}]*\}/g)) for (const sel of m[1].split(',')) {
      const one = /^\.(bz-[a-z0-9-]+)(?:\[[^\]]*\]|:(?:hover|focus|focus-visible|active|disabled|first-child|last-child|not\(:disabled\)))*$/.exec(sel.trim());
      if (one) out.add(one[1]);
    }
    return out;
  };
  assert.ok(tran(sheets['ui-kit']).has('bz-btn') && tran(sheets.screen).has('bz-table'), 'máy đọc bộ chọn có bắt được lớp trần');
  const chu = {};
  for (const [ten, css] of Object.entries(sheets)) for (const c of tran(css)) (chu[c] ??= []).push(ten);
  assert.deepEqual(Object.entries(chu).filter(([, l]) => l.length > 1).map(([c, l]) => `${c}: ${l.join(' + ')}`), []);
  for (const c of ['bz-btn', 'bz-chip', 'bz-badge', 'bz-state', 'bz-search']) assert.deepEqual(chu[c], ['ui-kit'], `${c} do ui-kit làm chủ`);
  assert.match(sheets.inspector, /\.bz-ins \.bz-btn\{/, 'Bàn soi tự có kiểu nút, không mượn dashboard-css');
});

// [2026-12-01 06:21 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — mã ghép 4 chữ số (chủ 2026-12-01): PinDisplay bên mời, PinInput bên kia
test('mã ghép: chỉ chữ số, tối đa 4; đếm ngược m:ss; hiện mã to có nhãn đọc màn hình; hết hạn ⇒ báo hết hạn', () => {
  assert.equal(ui.normalizePin('4-7 2x9 1'), '4729');
  assert.equal(ui.normalizePin('ab'), '');
  assert.equal(ui.pinCountdown(1_000_000 + 581_000, 1_000_000), '9:41');
  assert.equal(ui.pinCountdown('2026-12-01T10:00:00Z', Date.parse('2026-12-01T10:05:00Z')), '0:00');
  const d = r(h(ui.PinDisplay, { code: '4729', expiresAt: 1_000_000 + 600_000, now: 1_000_000, onRenew: () => {} }));
  assert.match(d, /aria-label="Mã ghép — đọc cho người quản trị bên kia: 4 7 2 9"/);
  assert.equal((d.match(/<b aria-hidden="true">\d<\/b>/g) ?? []).length, 4);
  assert.match(d, /Hết hạn sau <b>10:00<\/b>/); assert.match(d, /Cấp mã mới/);
  assert.match(r(h(ui.PinDisplay, { code: '4729', expiresAt: 0, now: 5 })), /Mã đã hết hạn\.[^]*bz-pin-dead|bz-pin-dead[^]*Mã đã hết hạn\./);
});

test('PinInput: 4 ô số (bàn phím số, mã điện thoại tự điền ở ô đầu), ô đang chờ được đánh dấu, lỗi hiện dưới ô', () => {
  const html = r(h(ui.PinInput, { value: '47', onChange: () => {}, error: 'Sai mã — còn 4 lần.' }));
  assert.equal((html.match(/<input /g) ?? []).length, 4);
  assert.equal((html.match(/inputMode="numeric"/g) ?? []).length, 4);
  assert.match(html, /autoComplete="one-time-code"/);
  assert.match(html, /id="bz-pin-0"[^>]*value="4"/); assert.match(html, /id="bz-pin-1"[^>]*value="7"/);
  assert.match(html, /class="bz-pin-cur"[^>]*value=""|value=""[^>]*class="bz-pin-cur"/, 'ô thứ ba đang chờ');
  assert.match(html, /aria-invalid="true"/); assert.match(html, /role="alert">Sai mã — còn 4 lần\./);
  assert.match(ui.UI_KIT_CSS, /\.bz-pin-box\{/); assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(ui.PIN_CSS));
});

test('pinEdit: gõ sang ô sau, không để lỗ, đủ 4 thì dừng; Xoá ở ô trống về ô trước; dán "47 29" điền cả 4', () => {
  assert.deepEqual(ui.pinEdit('', 0, { type: 'digit', d: '4' }), { value: '4', focus: 1 });
  assert.deepEqual(ui.pinEdit('47', 3, { type: 'digit', d: '2' }), { value: '472', focus: 3 }, 'gõ ở ô xa ⇒ điền ô trống đầu tiên');
  assert.deepEqual(ui.pinEdit('472', 3, { type: 'digit', d: '9' }), { value: '4729', focus: 3 });
  assert.deepEqual(ui.pinEdit('4729', 3, { type: 'digit', d: '1' }), { value: '4721', focus: 3 }, 'ô đã có số ⇒ thay, không thêm ô thứ năm');
  assert.deepEqual(ui.pinEdit('4729', 1, { type: 'digit', d: '0' }), { value: '4029', focus: 2 }, 'sửa một số ở giữa');
  assert.deepEqual(ui.pinEdit('47', 1, { type: 'digit', d: 'a' }), { value: '47', focus: 1 }, 'chữ cái bỏ qua');
  assert.deepEqual(ui.pinEdit('47', 2, { type: 'back' }), { value: '4', focus: 1 }, 'ô trống ⇒ xoá ô trước');
  assert.deepEqual(ui.pinEdit('47', 1, { type: 'back' }), { value: '4', focus: 1 }, 'ô có số ⇒ xoá chính nó');
  assert.deepEqual(ui.pinEdit('', 0, { type: 'back' }), { value: '', focus: 0 });
  assert.deepEqual(ui.pinEdit('', 0, { type: 'paste', text: 'Mã: 47 29' }), { value: '4729', focus: 3 });
  assert.deepEqual(ui.pinEdit('1', 0, { type: 'paste', text: '8' }), { value: '8', focus: 1 });
});

// [2026-12-01 09:04 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-99 — mọi thẻ <style> của gói đi qua styleEl: render máy chủ giữ nguyên " và ' (font-family, content:'…')
test('L-99: năm thẻ <style> của gói render máy chủ không thoát ký tự; chỉ một chỗ chèn HTML thô (style-el.ts)', async () => {
  const cases = [['ui-kit.js', 'UiKitStyles', 'ui-kit'], ['screen-css.js', 'ScreenStyles', 'screens'], ['inspector-css.js', 'InspectorStyles', 'inspector'], ['dashboard-css.js', 'DashboardStyles', 'dashboard'], ['authority-screen.js', 'AuthorityStyles', 'authority']];
  for (const [f, C, name] of cases) {
    const html = r(h((await import(`../dist/${f}`))[C]));
    assert.match(html, new RegExp(`^<style data-bz="${name}">`), `${C}: thẻ đúng tên`);
    assert.ok(!/&quot;|&#x27;|&#39;/.test(html), `${C}: không thoát dấu nháy`);
  }
  assert.ok(r(h(ui.UiKitStyles)).includes('"Segoe UI"'), 'font-family nguyên vẹn');
  const { readdirSync } = await import('node:fs');
  const tho = readdirSync(new URL('../src/', import.meta.url)).filter((f) => /\.tsx?$/.test(f) && /dangerouslySetInnerHTML\s*[:=]/.test(src(f)));
  assert.deepEqual(tho, ['style-el.ts'], 'chèn HTML thô chỉ ở style-el.ts (chủ duyệt 2026-12-01)');
});
