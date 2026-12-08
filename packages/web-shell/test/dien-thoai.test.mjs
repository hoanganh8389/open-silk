// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 08:52 PM Johnny Chu - Chu Hoàng Anh] S003-21 u8a — điện thoại 390 px (mockup u8): Sheet thành sheet đáy (hộp xác nhận giữa màn không đổi), nút ở chân chia đều,
//   nút / ô 44 px ở màn đăng nhập, Người dùng, Chi tiết người dùng, Vai & quyền (cả ô Cho / Cấm), Lịch sử vai. Kiểm trên CSS (đúng điểm gãy 640 px, chỉ token)
//   và trên HTML (Sheet không mang lớp giữa màn, Confirm mang). Bằng chứng trình duyệt: docs/tools/dien-thoai-nguoi-dung.selfcheck.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const UI = await import('../dist/ui-kit.js');
const CSS = {
  ui: UI.UI_KIT_CSS,
  auth: (await import('../dist/auth-screen.js')).AUTH_CSS,
  users: (await import('../dist/users-screen.js')).USERS_CSS,
  detail: (await import('../dist/user-detail.js')).USER_DETAIL_CSS,
  roles: (await import('../dist/roles-screen.js')).ROLES_CSS,
  hist: (await import('../dist/role-history.js')).ROLE_HISTORY_CSS,
};

/** Nội dung các khối @media (max-width:640px){…} (đếm ngoặc), nối lại. */
function phone(css) {
  const out = []; const head = '@media (max-width:640px){';
  for (let i = css.indexOf(head); i >= 0; i = css.indexOf(head, i + 1)) {
    let d = 1, j = i + head.length;
    for (; j < css.length && d > 0; j++) { if (css[j] === '{') d++; else if (css[j] === '}') d--; }
    out.push(css.slice(i + head.length, j - 1));
  }
  return out.join('\n');
}
/** Khai báo của quy tắc có `sel` là một bộ chọn trong danh sách (khối điện thoại chỉ có quy tắc phẳng). */
const rule = (block, sel) => block.split('}').map((s) => s.trim()).filter(Boolean)
  .map((s) => ({ sels: s.slice(0, s.indexOf('{')).split(',').map((x) => x.trim()), decl: s.slice(s.indexOf('{') + 1) }))
  .find((r) => r.sels.includes(sel))?.decl ?? null;

test('Sheet thành sheet đáy trên điện thoại; hộp xác nhận (giữa màn) không đổi; nút ở chân chia đều 44 px, nút đóng 44 px, ô nhập 44 px', () => {
  const p = phone(CSS.ui);
  assert.match(rule(p, '.bz-overlay:not(.bz-overlay-center)') ?? '', /align-items:flex-end/);
  assert.match(rule(p, '.bz-overlay:not(.bz-overlay-center)>.bz-panel') ?? '', /max-height:92vh/);
  assert.match(rule(p, '.bz-overlay:not(.bz-overlay-center)>.bz-panel') ?? '', /border-radius:var\(--radius\) var\(--radius\) 0 0/);
  assert.match(rule(p, '.bz-panel footer .bz-btn') ?? '', /flex:1 1 0;min-height:var\(--control\)/);
  assert.match(rule(p, '.bz-panel header .bz-btn') ?? '', /min-width:var\(--control\);min-height:var\(--control\)/);
  assert.match(rule(p, '.bz-panel .bz-body input') ?? '', /min-height:var\(--control\)/);
  assert.doesNotMatch(p, /\.bz-overlay-center[^)]/, 'không có quy tắc điện thoại nào đụng hộp giữa màn');
  const sheet = html(h(UI.Sheet, { open: true, title: 'Gán vai', onClose: () => {}, footer: h(UI.Btn, {}, 'Gán') }));
  assert.match(sheet, /^<div class="bz-overlay"><section class="bz-panel" role="dialog"/);
  const confirm = html(h(UI.Confirm, { open: true, title: 'Bỏ?', consequence: 'x', onConfirm: () => {}, onCancel: () => {} }));
  assert.match(confirm, /^<div class="bz-overlay bz-overlay-center">/);
});

test('nút / ô chạm 44 px ở các màn người dùng và vai (chỉ trong khối điện thoại, chỉ token)', () => {
  const want = [
    ['auth', '.bz-signin-wide'], ['users', '.bz-users .bz-btn'], ['detail', '.bz-udetail .bz-btn'],
    ['roles', '.bz-roles .bz-btn'], ['roles', '.bz-roles-facts input'], ['hist', '.bz-rhist-screen .bz-btn'], ['hist', '.bz-rhist-filters select'],
  ];
  for (const [k, sel] of want) assert.match(rule(phone(CSS[k]), sel) ?? '', /min-height:var\(--control\)/, `${k}: ${sel}`);
  assert.match(rule(phone(CSS.roles), '.bz-roles-tg') ?? '', /min-width:var\(--control\);min-height:var\(--control\)/, 'ô Cho / Cấm đủ lớn để bấm');
  assert.match(rule(phone(CSS.roles), '.bz-roles-bar') ?? '', /flex-wrap:wrap/);
  assert.match(rule(phone(CSS.hist), '.bz-rhist-filters .bz-field') ?? '', /flex:1 1 100%/);
  for (const [k, css] of Object.entries(CSS)) {
    assert.doesNotMatch(phone(css), /#[0-9a-f]{3,8}\b|\b(?!1px)\d+px\b/i, `${k}: khối điện thoại chỉ dùng token (không mã màu, không px ngoài đường viền 1px)`);
    assert.doesNotMatch(css, /@media \(max-width:(390|400|480)px\)/, `${k}: dùng điểm gãy chung 640 px`);
  }
  assert.ok(!/min-height:44px/.test(Object.values(CSS).join('')), '44 px đi qua token --control, không viết số');
});
