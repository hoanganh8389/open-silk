#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// @bizcity-layer platform
// [2026-12-05 07:58 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-T — máy kiểm Universal Item Framework của LÕI (bizcity_item_lifecycle@1 1.0.0, open-platform PHASE-002): bằng chứng cho Trust Engine, KHÔNG sửa rubric (thước đo do chủ duyệt).
//   node tools/kiem-uif.mjs [--json]
// Đo phần khung mà lõi chịu trách nhiệm; sáu luồng vàng chạy thật là test của app (open-ketoan, UIF-L1) — ở đây không giả vờ có.
//   UIF-C1 golden       hồ sơ vàng trong mã khớp bản chủ open-platform (sha256). Không có bản chủ (BIZCITY_PLATFORM_DIR / ../bizcity-platform) ⇒ SKIP, KHÔNG PASS.
//   UIF-C2 six          cả sáu hồ sơ vàng khai đúng đều đăng ký được; loại thứ N từ cấu hình đăng ký được (UIF-AT01, mức khai báo, 0 DDL).
//   UIF-C3 negatives    ca âm: dịch vụ bật tồn kho, năng lực lạ, xung đột, thiếu bắt buộc, SQL / bảng / mã trong khai báo, chuyển thêm không link, thiếu keys bắt buộc (UIF-AT03, R-STD-UIF-4, 13…16).
//   UIF-C4 guard        cổng server: năng lực không bật ⇒ FORBIDDEN; đi tắt chuyển ⇒ CONFLICT; loại không có ⇒ NOT_FOUND (R-STD-UIF-12, 6).
//   UIF-C5 version      phiên bản loại: không đăng ký lại cùng version, bản cũ còn đọc được, kế thừa ≤ 3 tầng và không bỏ bớt của cha (R-STD-UIF-8, Q-UIF-2).
//   UIF-C7 step         [UIF-OS-4a] kiểm MỘT bước vòng đời (validateItemStep, thuần): cả 40 chuyển bắt buộc của sáu hồ sơ qua khi khai đúng; 14 ca âm bị chặn đúng `reason` (BAD_TRANSITION, CAPABILITY_OFF, KEYS_MISSING / UNEXPECTED, LINK_*, tiền / tài khoản lọt vào khoá…); số thập phân chính xác + bảo toàn số lượng (UIF-AT06).
//   UIF-C8 record       [UIF-OS-4b] cổng ghi `recordItemStep(s)` chạy THẬT trên PostgreSQL: chạy `packages/platform/test/item-record.test.mjs` (chuỗi TSCĐ bảy bước + trace.lookup, idempotency, ITEM_STATE tuỳ chọn, dry-run, huỷ cả giao dịch, tách lô sự kiện). Không có TEST_DATABASE_URL ⇒ **SKIP**, không PASS.
//   UIF-C10 guide       [UIF-OS-4d] bốn mẫu trong `docs/guides/ITEM-LIFECYCLE.md` chạy THẬT trên PostgreSQL (`item-guide.test.mjs`): tài liệu không được lệch mã. [2026-12-06 01:21 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4d
//   UIF-C11 fields      [UIF-OS-5] trường tuỳ biến THEO LOẠI của mặt hàng chạy THẬT trên PostgreSQL (`packages/catalog/test/item-fields.test.mjs`): khai trong loại, giá trị ở entity_field_values (không bảng mới), phiên bản loại ghim, không tiền / quan hệ. [2026-12-06 01:40 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-5
//   UIF-C13 app-gate    [UIF-CANON-1] cổng canon `tools/kiem-uif-ung-dung.mjs`: tự thử 8 app dựng sẵn + khuôn item-business-app qua --strict.
//   UIF-C14 business    [UIF-CANON-2] `templates/item-business-app`: sáu đường vàng + người nhận ghi sổ + cổng, trên PostgreSQL thật.
//   UIF-C12 template    [UIF-OS-6] `templates/item-lifecycle-app`: sáu loại = DỮ LIỆU (0 mã, 0 DDL — UIF-AT01), mỗi hồ sơ đi hết đường vàng qua cổng ghi THẬT trên PostgreSQL + ca âm. [2026-12-06 01:45 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-6
//   UIF-C9 journey      [UIF-OS-4c] `core.item.journey` chạy THẬT trên PostgreSQL (cùng cách C8): không có cổng ITEM_JOURNEY ⇒ coverage "docs-only" trung thực (Q-UIF-12), khuôn mục không tiền / tài khoản, thứ tự cũ → mới, phân trang, cô lập đơn vị, branchScope chuyển cho cổng. **SKIP** không CSDL.
//   UIF-C16 perf        [UIF-OS-4g] UIF-AT14 của lõi: `item-perf.test.mjs` đo thật trên PostgreSQL theo tải công bố (210 lần gọi cổng ghi): không N+1, trễ không xấu đi, chỉ mục dùng được, 0 bảng mới.
//   UIF-C15 coverage    [UIF-OS-4f] bảng phủ AT01…AT16: bài nào do check nào của lõi chứng minh; AT09 / AT13 / AT14 nêu thẳng là chưa có bằng chứng ở lõi.
//   UIF-C6 no-type-table  không bảng nào theo loại: migration của lõi + catalog không tạo bảng danh mục theo loại; 0912 chỉ ALTER cc_items (R-STD-UIF-4, chủ chốt 2026-12-05).
// Cần `pnpm run build` trước (đọc dist). Mã thoát 1 nếu có FAIL; SKIP không làm đỏ nhưng được in rõ (R-ECP-SCORE).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const CORE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const asJson = process.argv.includes('--json');
const dist = (p) => pathToFileURL(path.join(CORE, p)).href;
const clone = (x) => JSON.parse(JSON.stringify(x));
let C; let T; let S;
try { C = await import(dist('packages/contracts/dist/index.js')); T = await import(dist('packages/platform/dist/core/item-types.js')); S = await import(dist('packages/platform/dist/core/item-step.js')); } catch (e) { console.error(`Chưa build: ${e.message}\nChạy: pnpm run build`); process.exit(2); }

const results = [];
const add = (id, status, summary, findings = []) => results.push({ id, status, summary, findings });
const fresh = () => T.clearItemTypes();
const prof = (id) => T.listItemProfiles().find((p) => p.id === id);
const fromProfile = (p, over = {}) => ({ key: `std.${p.id}`, extends: p.id, capabilities: [...p.required], transitions: p.transitions.filter((x) => !x.optional).map((x) => x.id), keys: [...p.keys], ...over });
const rejected = (fn) => { try { fn(); return null; } catch (e) { return e; } };

/* UIF-C1 */
{
  const dir = process.env.BIZCITY_PLATFORM_DIR ?? path.resolve(CORE, '..', 'bizcity-platform');
  const file = path.join(dir, 'schema/item-lifecycle/golden-profiles.json');
  if (!existsSync(file)) add('UIF-C1.golden', 'SKIP', `không thấy bản chủ ${file} (đặt BIZCITY_PLATFORM_DIR) — chưa chứng minh khớp`);
  else {
    const { $comment, ...g } = JSON.parse(readFileSync(file, 'utf8'));
    const sha = createHash('sha256').update(JSON.stringify(g)).digest('hex');
    add('UIF-C1.golden', sha === C.GOLDEN_SHA256 ? 'PASS' : 'FAIL', sha === C.GOLDEN_SHA256 ? `khớp bản chủ ${g.version} (${sha.slice(0, 12)})` : `LỆCH bản chủ ${g.version}: chạy node tools/uif-sync-golden.mjs`);
  }
}

/* UIF-C2 */
{
  fresh(); const f = [];
  const ids = T.listItemProfiles().map((p) => p.id);
  for (const id of ['goods', 'service', 'consumable', 'raw_material', 'tool', 'fixed_asset']) if (!ids.includes(id)) f.push(`thiếu hồ sơ vàng ${id}`);
  for (const p of T.listItemProfiles()) { const e = rejected(() => T.defineItemType(fromProfile(p))); if (e) f.push(`hồ sơ ${p.id} khai đúng mà bị từ chối: ${e.message}`); }
  const tool = prof('tool');
  const e2 = rejected(() => T.defineItemType(fromProfile(tool, { key: 'retail.display_equipment', capabilities: [...tool.required, 'serial_tracking'] })));
  if (e2) f.push(`loại thứ N từ cấu hình bị từ chối: ${e2.message}`);
  add('UIF-C2.six', f.length ? 'FAIL' : 'PASS', f.length ? `${f.length} lỗi` : 'sáu hồ sơ vàng + loại thứ N đăng ký được bằng cấu hình (0 mã, 0 DDL)', f);
}

/* UIF-C3 */
{
  fresh(); const f = [];
  const must = (name, over, re, base = 'goods') => {
    const e = rejected(() => T.defineItemType(fromProfile(prof(base), { key: `neg.${name}`, ...over })));
    if (!e) f.push(`${name}: lọt`); else if (re && !re.test(e.message)) f.push(`${name}: bị chặn sai lý do (${e.message.slice(0, 120)})`);
  };
  const svc = prof('service'); const tool = prof('tool'); const fa = prof('fixed_asset'); const goods = prof('goods');
  must('service_stock', { capabilities: [...svc.required, 'receive', 'stock'] }, /trái bản chất/, 'service');
  must('unknown_cap', { capabilities: [...goods.required, 'melt_gold'] }, /chưa đăng ký/);
  must('conflict', { capabilities: [...fa.required, 'allocate_cost'] }, /xung đột/, 'fixed_asset');
  must('missing_required', { capabilities: goods.required.filter((x) => x !== 'sell') }, /thiếu năng lực bắt buộc/);
  must('missing_transition', { transitions: ['mua'] }, /thiếu chuyển bắt buộc/);
  must('extra_no_link', { extra_transitions: [{ id: 'doi', from: 'in_use', to: 'recalled', capability: 'recall' }], capabilities: [...tool.required], transitions: tool.transitions.filter((x) => !x.optional).map((x) => x.id), keys: [...tool.keys] }, /thiếu link/, 'tool');
  must('from_terminal', { extra_transitions: [{ id: 'hoi_sinh', from: 'disposed', to: 'in_use', capability: 'issue', link: 'source' }], capabilities: [...tool.required], transitions: tool.transitions.filter((x) => !x.optional).map((x) => x.id), keys: [...tool.keys] }, /trạng thái cuối/, 'tool');
  must('no_holder_key', { capabilities: [...tool.required], transitions: tool.transitions.filter((x) => !x.optional).map((x) => x.id), keys: tool.keys.filter((k) => k !== 'holder') }, /thiếu định danh holder/, 'tool');
  must('no_purpose_key', { keys: goods.keys.filter((k) => k !== 'purpose') }, /thiếu định danh purpose/);
  for (const [name, extra] of [['sql', { sql: 'DROP TABLE x' }], ['table', { table: 'gold_items' }], ['handler', { handler: 'eval(1)' }]]) {
    const e = rejected(() => T.defineItemType({ ...fromProfile(goods, { key: `neg.${name}` }), ...extra }));
    if (!e) f.push(`khai báo có "${name}" lọt (R-STD-UIF-4)`);
  }
  if (T.listItemTypes().length) f.push(`loại sai lọt vào sổ: ${T.listItemTypes().map((t) => t.def.key).join(', ')}`);
  add('UIF-C3.negatives', f.length ? 'FAIL' : 'PASS', f.length ? `${f.length} ca âm không bị chặn đúng` : '13 ca âm đều bị chặn đúng lý do, sổ không nhận loại sai', f);
}

/* UIF-C4 */
{
  fresh(); const f = [];
  T.defineItemType(fromProfile(prof('tool'), { key: 'std.ccdc' })); T.defineItemType(fromProfile(prof('goods'), { key: 'std.hang' }));
  const code = (fn) => rejected(fn)?.code;
  if (code(() => T.assertItemCapability('std.hang', 'recall')) !== 'FORBIDDEN') f.push('hàng hoá gọi năng lực recall không bị FORBIDDEN');
  if (code(() => T.assertItemCapability('khong.co', 'recall')) !== 'NOT_FOUND') f.push('loại không có không bị NOT_FOUND');
  if (code(() => T.itemTransition('std.ccdc', 'recalled', 'cap_phat')) !== 'CONFLICT') f.push('đi tắt thu hồi → cấp phát không bị CONFLICT');
  if (code(() => T.itemTransition('std.ccdc', 'disposed', 'cap_phat')) !== 'CONFLICT') f.push('đi ra từ trạng thái cuối không bị CONFLICT');
  if (T.itemTransition('std.ccdc', 'recalled', 'thanh_ly').to !== 'disposed') f.push('chuyển hợp lệ thanh_ly sai đích');
  add('UIF-C4.guard', f.length ? 'FAIL' : 'PASS', f.length ? `${f.length} lỗi` : 'cổng năng lực / chuyển chặn ở server đúng mã lỗi', f);
}

/* UIF-C5 */
{
  fresh(); const f = [];
  const g = prof('goods');
  T.defineItemType(fromProfile(g, { key: 'ver.aa' }));
  if (!rejected(() => T.defineItemType(fromProfile(g, { key: 'ver.aa' })))) f.push('đăng ký lại cùng version lọt');
  T.defineItemType(fromProfile(g, { key: 'ver.aa', version: 2, capabilities: [...g.required, 'reserve', 'release'] }));
  if (T.getItemType('ver.aa', 1)?.def.capabilities.includes('reserve')) f.push('bản cũ bị đổi theo bản mới');
  const a = T.getItemType('ver.aa').def;
  T.defineItemType({ ...a, key: 'ver.bb', extends: 'ver.aa', version: 1 });
  T.defineItemType({ ...T.getItemType('ver.bb').def, key: 'ver.cc', extends: 'ver.bb' });
  if (!rejected(() => T.defineItemType({ ...T.getItemType('ver.cc').def, key: 'ver.dd', extends: 'ver.cc' }))) f.push('kế thừa tầng thứ 4 lọt (Q-UIF-2)');
  if (!rejected(() => T.defineItemType({ ...a, key: 'ver.ee', extends: 'ver.aa', version: 1, capabilities: a.capabilities.filter((x) => x !== 'transfer') }))) f.push('loại con bỏ bớt năng lực của cha lọt');
  add('UIF-C5.version', f.length ? 'FAIL' : 'PASS', f.length ? `${f.length} lỗi` : 'phiên bản bất biến, bản cũ đọc được, kế thừa ≤ 3 tầng và không bỏ bớt', f);
}

/* UIF-C7 [UIF-OS-4a] */
{
  fresh(); const f = [];
  const ITEM = '01JD8K2Q4F3M9R7X5T1V0W6Y8Z';
  for (const p of T.listItemProfiles()) T.defineItemType(fromProfile(p));
  const mk = (typeKey, tr, over = {}, keys = {}) => ({ typeKey, typeVersion: 1, transition: tr.id, fromState: tr.from, doc: 'kiem.step:2', ...(tr.link ? { prev: 'kiem.step:1' } : {}), keys: { item_id: ITEM, qty: '2', uom: 'cai', purpose: 'noi-bo', ...keys }, ...over });
  let ok = 0;
  for (const p of T.listItemProfiles()) for (const tr of p.transitions.filter((x) => !x.optional)) { const r = S.validateItemStep(mk(`std.${p.id}`, tr)); if (r.ok) ok += 1; else f.push(`${p.id}.${tr.id} khai đúng mà bị chặn: ${r.issues.map((i) => i.reason).join(',')}`); }
  const goods = prof('goods'); const svc = prof('service'); const tool = prof('tool');
  const ban = goods.transitions.find((x) => x.id === 'ban'); const nhap = goods.transitions.find((x) => x.id === 'nhap_kho'); const mua = goods.transitions.find((x) => x.id === 'mua');
  const noPrev = mk('std.goods', nhap); delete noPrev.prev;
  const noPurpose = mk('std.goods', ban); delete noPurpose.keys.purpose;
  const must = (name, input, reason) => { const r = S.validateItemStep(input); if (r.ok) f.push(`${name}: lọt`); else if (!r.issues.some((i) => i.reason === reason)) f.push(`${name}: bị chặn sai lý do (${r.issues.map((i) => i.reason).join(',')}, cần ${reason})`); };
  must('loại không có', mk('khong.co', ban), 'TYPE_UNKNOWN');
  must('phiên bản không có', mk('std.goods', ban, { typeVersion: 9 }), 'TYPE_VERSION_UNKNOWN');
  must('đi tắt received → sold', mk('std.goods', ban, { fromState: 'received' }), 'BAD_TRANSITION');
  must('năng lực tắt', mk('std.goods', goods.transitions.find((x) => x.id === 'xuat_huy')), 'CAPABILITY_OFF');
  must('thiếu purpose', noPurpose, 'KEYS_MISSING');
  must('có giá tiền', mk('std.goods', ban, {}, { price: '100' }), 'KEYS_UNEXPECTED');
  must('có tài khoản', mk('std.goods', ban, {}, { account_code: '1561' }), 'KEYS_UNEXPECTED');
  must('hàng hoá có người giữ', mk('std.goods', ban, {}, { holder: 'NV01' }), 'KEYS_UNEXPECTED');
  must('dịch vụ có vị trí kho', mk('std.service', svc.transitions.find((x) => x.id === 'nghiem_thu'), {}, { location: 'KHO1' }), 'KEYS_UNEXPECTED');
  must('theo dõi serial mà thiếu serial', mk('std.goods', ban, { tracking: ['serial'] }), 'KEYS_MISSING');
  must('thiếu chứng từ bước trước', noPrev, 'LINK_REQUIRED');
  must('bước đầu có prev', mk('std.goods', mua, { prev: 'kiem.step:1' }), 'LINK_UNEXPECTED');
  must('tự nối chính nó', mk('std.goods', nhap, { prev: 'kiem.step:2' }), 'LINK_SELF');
  must('số lượng 0', mk('std.goods', ban, {}, { qty: '0' }), 'STEP_INVALID');
  void tool;
  if (C.qtyAdd('0.1', '0.2') !== '0.3') f.push('qtyAdd 0.1 + 0.2 ≠ 0.3 (sai số nhị phân)');
  if (C.assertQtyConserved('1', ['0.3333', '0.3333', '0.3333']).ok) f.push('assertQtyConserved cho qua tổng lệch 0.0001');
  if (!C.assertQtyConserved('3', ['1', '1', '1']).ok) f.push('assertQtyConserved chặn tổng đúng');
  add('UIF-C7.step', f.length ? 'FAIL' : 'PASS', f.length ? `${f.length} lỗi` : `${ok}/40 chuyển bắt buộc qua; 14 ca âm bị chặn đúng lý do; số thập phân chính xác`, f);
}

/* UIF-C8 [UIF-OS-4b], UIF-C9 [UIF-OS-4c] — cần CSDL: chạy bộ test thật, không tự dựng lại */
function runDbSuite(id, file, minTests, what, { env = {}, timeout = 240000, after } = {}) {
  if (!process.env.TEST_DATABASE_URL) { add(id, 'SKIP', `không có TEST_DATABASE_URL — chưa chứng minh ${what} chạy thật trên PostgreSQL`); return; }
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(CORE, file)], { env: { ...process.env, ...env }, encoding: 'utf8', timeout });
  const n = (k) => Number(new RegExp('^# ' + k + ' ([0-9]+)', 'm').exec(r.stdout ?? '')?.[1] ?? NaN);
  const pass = n('pass'), fail = n('fail'), skip = n('skipped'), tests = n('tests');
  const f = [];
  if (r.status !== 0 || fail !== 0) f.push(`bộ test thoát ${r.status}, fail=${fail}`);
  if (!(tests >= minTests)) f.push(`chỉ chạy ${tests} test (cần ≥ ${minTests})`);
  if (skip) f.push(`${skip} test bị bỏ qua — không tính là PASS`);
  add(id, f.length ? 'FAIL' : 'PASS', f.length ? f.join('; ') : `${pass}/${tests} test PostgreSQL thật qua — ${what}${after ? after() : ''}`, f);
}
runDbSuite('UIF-C8.record', 'packages/platform/test/item-record.test.mjs', 12, 'cổng ghi: AT04/05/06/07/08/10/11/12/15, dry-run, huỷ giao dịch, tách lô');
runDbSuite('UIF-C10.guide', 'packages/platform/test/item-guide.test.mjs', 4, 'bốn mẫu của docs/guides/ITEM-LIFECYCLE.md chạy được: hàng hoá có đảo, CCDC có người giữ + serial, bảo toàn số lượng');
runDbSuite('UIF-C11.fields', 'packages/catalog/test/item-fields.test.mjs', 6, 'trường tuỳ biến theo loại: khai báo, đầu-cuối, ca âm, phiên bản ghim, không bảng mới');
runDbSuite('UIF-C12.template', 'templates/item-lifecycle-app/test/golden-path.test.mjs', 8, 'template item-lifecycle-app: sáu hồ sơ vàng khai thành dữ liệu (UIF-AT01) đi hết đường vàng qua cổng thật + ca âm');
runDbSuite('UIF-C14.business-template', 'templates/item-business-app/test/golden-path.test.mjs', 8, 'template item-business-app: sáu hồ sơ vàng + người nhận ghi sổ của app (khuôn nghiệp vụ kế toán / kho / POS trên UIF)');
// [2026-12-06 12:45 PM Johnny Chu - Chu Hoàng Anh] UIF-CANON-1 — UIF-C13: cổng kiem-uif-ung-dung tự thử trên 8 app dựng sẵn (đúng phải qua, mỗi sai bị bắt đúng luật) + khuôn nghiệp vụ qua chính cổng đó (strict).
{
  const st = spawnSync(process.execPath, [path.join(CORE, 'tools/kiem-uif-ung-dung.mjs'), '--self-test'], { encoding: 'utf8' });
  const tp = spawnSync(process.execPath, [path.join(CORE, 'tools/kiem-uif-ung-dung.mjs'), '--app', path.join(CORE, 'templates/item-business-app'), '--strict'], { encoding: 'utf8', env: { ...process.env, BIZCITY_PLATFORM_DIR: '' } });
  const ok = st.status === 0 && tp.status === 0;
  add('UIF-C13.app-gate', ok ? 'PASS' : 'FAIL', ok ? 'cổng canon UIF: self-test 8 app dựng sẵn + khuôn item-business-app qua --strict' : `cổng canon UIF lỗi: self-test thoát ${st.status}, khuôn thoát ${tp.status}`, ok ? [] : [(st.stdout + tp.stdout).split(String.fromCharCode(10)).filter((l) => l.startsWith('✗')).slice(0, 4).join(' | ')]);
}
// [2026-12-06 07:30 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-4g — UIF-C16: UIF-AT14 của LÕI, số đo thật theo tải công bố (30 chuỗi × 7 bước = 210 lần gọi cổng ghi); số tuyệt đối là MỐC của máy chạy, không phải SLA
const at14Out = path.join(tmpdir(), `uif-at14-${process.pid}.json`);
runDbSuite('UIF-C16.perf', 'packages/platform/test/item-perf.test.mjs', 1, 'AT14 gọn CSDL + hiệu năng của cổng ghi: không N+1, trễ không xấu đi theo kích thước, chỉ mục dùng được, 0 bảng mới', {
  env: { UIF_AT14_OUT: at14Out }, timeout: 480000,
  after: () => { try { const m = JSON.parse(readFileSync(at14Out, 'utf8')); return ` [tải ${m.load.calls} lần gọi; ${m.queries.batch1} truy vấn/bước lẻ, lô 7 bước ${m.queries.batch7}; p50 ${m.latency_ms.p50} ms, p95 ${m.latency_ms.p95} ms (đầu ${m.latency_ms.first100_p95} → cuối ${m.latency_ms.last100_p95}); bảng ${m.tables.before}→${m.tables.after}]`; } catch { return ''; } },
});
runDbSuite('UIF-C9.journey', 'packages/platform/test/item-journey.test.mjs', 7, 'hành trình theo mặt hàng: docs-only trung thực, khuôn không tiền, thứ tự, phân trang, cô lập, branchScope');

/* UIF-C6 */
{
  const f = [];
  const walk = (d) => readdirSync(d).flatMap((n) => { const p = path.join(d, n); if (n === 'node_modules' || n === 'dist') return []; return statSync(p).isDirectory() ? walk(p) : [p]; });
  const sqls = ['packages/platform/db/migrations', 'packages/catalog/migrations'].filter((d) => existsSync(path.join(CORE, d))).flatMap((d) => walk(path.join(CORE, d)).filter((p) => p.endsWith('.sql')));
  const tables = new Set();
  for (const p of sqls) for (const m of readFileSync(p, 'utf8').matchAll(/CREATE TABLE(?: IF NOT EXISTS)?\s+(?:public\.)?([a-z_0-9]+)/gi)) tables.add(m[1].toLowerCase());
  // bảng danh mục mặt hàng hợp lệ của Common Catalog; bất kỳ bảng *_items / *_item_types khác theo loại ⇒ vi phạm R-STD-UIF-4
  const ok = new Set(['cc_items', 'cc_item_codes', 'cc_item_units']);
  for (const t of tables) if (/(^|_)item_types?$|(^|_)items$/.test(t) && !ok.has(t)) f.push(`bảng ${t} trông như danh mục theo loại`);
  if ([...tables].some((t) => /^cc_item_types?$/.test(t))) f.push('có bảng cc_item_type(s): kho loại thứ ba (chủ chốt 2026-12-05: không bảng mới)');
  const m0912 = path.join(CORE, 'packages/catalog/migrations/item/0912_cc_item_type_ref.sql');
  if (!existsSync(m0912)) f.push('thiếu migration 0912 (con trỏ loại)');
  else { const s = readFileSync(m0912, 'utf8').replace(/--[^\n]*/g, ''); if (/CREATE\s+TABLE/i.test(s)) f.push('0912 tạo bảng — chỉ được ALTER cc_items'); if (!/ALTER TABLE cc_items ADD COLUMN IF NOT EXISTS type_key/i.test(s)) f.push('0912 không thêm cột type_key'); }
  add('UIF-C6.no-type-table', f.length ? 'FAIL' : 'PASS', f.length ? `${f.length} vi phạm` : `${tables.size} bảng ở ${sqls.length} migration: không bảng danh mục theo loại; 0912 chỉ ALTER cc_items`, f);
}

/* UIF-C15 [UIF-OS-4f] — bảng phủ AT01…AT16: mỗi bài thử của chuẩn do kiểm tra nào của LÕI chứng minh, bài nào thuộc app, bài nào CHƯA ai chứng minh (không giả vờ). */
{
  // [2026-12-06 05:00 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-4f — lane T: lõi nói thật phần mình phủ tới đâu; AT09 (tiền) và AT13/AT14 thuộc app / vận hành, chưa có bằng chứng
  const COVER = {
    'UIF-AT01': ['UIF-C2.six', 'UIF-C12.template'], 'UIF-AT02': ['UIF-C7.step'], 'UIF-AT03': ['UIF-C3.negatives'], 'UIF-AT04': ['UIF-C8.record'],
    'UIF-AT05': ['UIF-C8.record'], 'UIF-AT06': ['UIF-C8.record', 'UIF-C10.guide'], 'UIF-AT07': ['UIF-C8.record'], 'UIF-AT08': ['UIF-C8.record'],
    'UIF-AT10': ['UIF-C5.version', 'UIF-C8.record'], 'UIF-AT11': ['UIF-C4.guard', 'UIF-C8.record'], 'UIF-AT12': ['UIF-C8.record'],
    'UIF-AT15': ['UIF-C8.record', 'UIF-C9.journey'], 'UIF-AT14': ['UIF-C16.perf'], 'UIF-AT16': ['UIF-C13.app-gate'],
  };
  const APP = { 'UIF-AT09': 'giá vốn là tiền ⇒ ở app (UIF-R07); lõi không giữ tiền, app tự chứng minh', 'UIF-AT13': 'nâng cấp / khôi phục trên app có loại tuỳ biến — chưa có app đạt UIF-L1 để thử' };
  const f = []; const byId = Object.fromEntries(results.map((r) => [r.id, r.status]));
  const proven = []; const notRun = [];
  for (const [at, ids] of Object.entries(COVER)) {
    const st = ids.map((i) => byId[i]);
    if (st.some((x) => x === undefined)) f.push(at + ': kiểm tra ' + ids.filter((i) => byId[i] === undefined).join(', ') + ' không còn trong kiem-uif');
    else if (st.some((x) => x === 'FAIL')) f.push(at + ': kiểm tra chứng minh nó đang đỏ');
    else if (st.some((x) => x === 'SKIP')) notRun.push(at); else proven.push(at);
  }
  const open = Object.keys(APP);
  const detail = proven.length + ' bài thử do lõi chứng minh' + (notRun.length ? ', ' + notRun.length + ' chưa chạy (SKIP: ' + notRun.join(' ') + ')' : '') + '; ngoài lõi / chưa có bằng chứng: ' + open.join(' ') + ' (' + Object.values(APP).length + ' mục, xem APP trong mã)';
  add('UIF-C15.coverage', f.length ? 'FAIL' : notRun.length ? 'SKIP' : 'PASS', f.length ? f.length + ' lỗi' : detail, f);
}

const fails = results.filter((r) => r.status === 'FAIL').length;
const skips = results.filter((r) => r.status === 'SKIP').length;
const report = { schema: 'bizcity_conformance_report@1', tool: 'kiem-uif', tool_version: '0.1.0', standard: 'bizcity_item_lifecycle@1', ran_at: new Date().toISOString(), lane: 'HOUSE', scope: 'open-core', golden_version: C.GOLDEN_PROFILES.version, checks: results.map((r) => ({ id: r.id, status: r.status })), findings: results.flatMap((r) => r.findings.map((m) => ({ id: r.id, level: 'fail', msg: m }))), verdict: fails ? 'KHÔNG ĐẠT' : 'ĐẠT', skipped: skips };
if (asJson) console.log(JSON.stringify(report, null, 2));
else {
  for (const r of results) console.log(`${r.status === 'PASS' ? '✔' : r.status === 'SKIP' ? '·' : '✗'} ${r.id} — ${r.summary}`);
  for (const r of results) for (const m of r.findings) console.log(`    ✗ ${r.id}: ${m}`);
  console.log(`kiem-uif: ${results.length - fails - skips} PASS · ${fails} FAIL · ${skips} SKIP — ${report.verdict}${skips ? ' (SKIP không phải PASS)' : ''}`);
}
process.exit(fails ? 1 : 0);
