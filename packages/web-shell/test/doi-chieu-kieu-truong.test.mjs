// [2026-12-02 03:31 PM Johnny Chu - Chu Hoàng Anh] S007-V-1 — đối chiếu kiểu trường lõi × web-shell (docs/ui/DOI-CHIEU-WEB-SHELL.md):
//   đọc danh sách kiểu TỪ MÃ LÕI (field.* chạy thật; ColType đọc từ nguồn vì là kiểu TypeScript) rồi so với kiểu web-shell có cách vẽ.
//   Kiểu lõi mới mà web-shell chưa vẽ và chưa nằm trong CON_THIEU ⇒ trượt. Đóng một chỗ thiếu ⇒ bỏ khỏi CON_THIEU (test trượt nếu quên).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgres://x@localhost/x';
const { field } = await import('../../platform/dist/entity/entity.js');
const { knownFieldKinds, fieldKind } = await import('../dist/field-kinds.js');

/** Kiểu lõi có mà web-shell CHƯA có cách vẽ riêng — mỗi dòng ứng với một việc ở §4 của tài liệu đối chiếu. */
const CON_THIEU = {
  partner: 'V2-7', branch: 'V2-7', user: 'V2-7', qty: 'chưa có màn dùng', item: 'chưa có màn dùng', contact: 'chưa có màn dùng',
};

const kieuForm = Object.keys(field).map((k) => field[k]('x', ...(k === 'enum' ? [['a']] : k === 'ref' ? ['m.e'] : [])).kind);
const src = readFileSync(new URL('../../platform/src/core/list.ts', import.meta.url), 'utf8');
const kieuCot = [...(/export type ColType = ([^;]+);/.exec(src)?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((m) => m[1]);

test('mọi kiểu trường form của lõi (field.*) đều có cách vẽ ở web-shell', () => {
  assert.ok(kieuForm.length >= 8, `đọc được kiểu form: ${kieuForm}`);
  const known = new Set(knownFieldKinds());
  assert.deepEqual(kieuForm.filter((k) => !known.has(k)), [], 'kiểu form lõi mới ⇒ thêm vào field-kinds.ts (hoặc registerFieldKind)');
});

test('mọi kiểu cột danh sách của lõi (ColType) hoặc có cách vẽ, hoặc nằm trong danh sách còn thiếu (có việc ở tài liệu)', () => {
  assert.ok(kieuCot.length >= 10, `đọc được ColType từ nguồn: ${kieuCot}`);
  const known = new Set(knownFieldKinds());
  const thieu = kieuCot.filter((k) => !known.has(k));
  assert.deepEqual(thieu.filter((k) => !(k in CON_THIEU)), [], 'kiểu cột mới chưa có cách vẽ ⇒ vẽ, hoặc ghi vào CON_THIEU + tài liệu §2 / §4');
  assert.deepEqual(Object.keys(CON_THIEU).filter((k) => known.has(k) || !kieuCot.includes(k)), [], 'đã vẽ (hoặc lõi đã bỏ) ⇒ bỏ khỏi CON_THIEU và cập nhật tài liệu');
});

// [2026-12-02 03:33 PM Johnny Chu - Chu Hoàng Anh] S007-V2-1…3 — datetime hiện giờ địa phương; cột tiền theo scale của trường form; cột trạng thái hiện nhãn của màn
test('V2-1…3: datetime hiện HH:MM dd/mm/yyyy; cột tiền danh sách = chi tiết (scale từ form); cột trạng thái hiện nhãn', async () => {
  const d = new Date(2026, 11, 2, 8, 5);
  assert.equal(fieldKind('datetime').display(d.toISOString()), '08:05 02/12/2026');
  assert.equal(fieldKind('datetime').display('không-phải-ngày'), 'không-phải-ngày', 'chuỗi lạ giữ nguyên, không vỡ');
  const { createElement: h } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { ListScreen } = await import('../dist/components.js');
  const meta = { key: 'm', entity: 'e', class: 'record', label: 'Thử', views: ['list'],
    list: { action: 'e.list', columns: [{ name: 'gia', label: 'Giá', type: 'money' }, { name: 'tt', label: 'Trạng thái', type: 'status' }, { name: 'luc', label: 'Lúc', type: 'datetime' }], search: [], filters: [], defaultSort: [], archived: false },
    form: { fields: [{ name: 'gia', kind: 'money', label: 'Giá', required: true, scale: 2 }] },
    detail: { action: 'e.get', activities: false, document: { transition: 't', note: '', states: { cho: { label: 'Chờ duyệt', group: 'mo' } } } },
    actions: [], bulk: [], import: null, export: null };
  const html = renderToStaticMarkup(h(ListScreen, { meta, call: async () => ({}), search: '', onSearch: () => {}, initial: { rows: [{ id: '1', gia: '15000000', tt: 'cho', luc: d.toISOString() }] } }));
  assert.ok(html.includes('>15.000.000,00<'), 'tiền có ,00 như chi tiết');
  assert.ok(html.includes('>Chờ duyệt<'));
  assert.ok(html.includes('>08:05 02/12/2026<'));
});

test('tài liệu đối chiếu nêu đủ mọi kiểu còn thiếu', () => {
  const doc = readFileSync(new URL('../../../docs/ui/DOI-CHIEU-WEB-SHELL.md', import.meta.url), 'utf8');
  for (const k of Object.keys(CON_THIEU)) assert.match(doc, new RegExp('`' + k + '`'), `tài liệu thiếu kiểu ${k}`);
  for (const v of new Set(Object.values(CON_THIEU).filter((x) => x.startsWith('V2-')))) assert.match(doc, new RegExp(`\\| ${v} \\|`), `tài liệu thiếu việc ${v}`);
});
