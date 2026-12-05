// [2026-12-06 12:15 AM Johnny Chu - Chu Hoàng Anh] DT-UI-5 — biên nhận thiết lập (core.setup.receipt): hàm chuẩn hoá thuần, không cần CSDL.
//   Không bao giờ trả nội dung đặc tả (`spec`), đường dẫn tuyệt đối, giá trị tham số khuôn; không có tệp duyệt ⇒ "none" (không tự sinh); nguồn ném lỗi / sai khuôn ⇒ "unavailable", lỗi không chép ra.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const S = await import('../dist/core/setup-receipt.js');

const APPROVAL = { approvals: [
  { revision: 1, specHash: 'aaa', approvedBy: 'A', approvedAt: '2026-12-01T00:00:00.000Z', spec: { secret: 'NỘI DUNG ĐẶC TẢ' } },
  { revision: 2, specHash: 'bbb', approvedBy: 'Johnny', approvedAt: '2026-12-03T12:56:26.197Z', note: 'xem tại http://127.0.0.1:8140/ và C:\\Users\\x\\app', spec: { secret: 'NỘI DUNG ĐẶC TẢ' }, changes: ['x'] },
] };
const MODULES = { modules: [{ key: 'insurance', id: 'personal.insurance', version: '1.0.1', hash: 'sha256:abc', installedBy: 'Johnny', installedAt: '2026-12-04T03:27:48.667Z', dir: 'C:\\secret\\insurance', previous: { version: '1.0.0' } }, { noKey: 1 }] };
const LOCK = { template: 'minimal-app', version: '0.2.0', digest: 'sha256:d', source: 'hoanganh8389/open-silk', core: '^0.8.0', params: { name: 'GIÁ TRỊ THAM SỐ' }, createdAt: '2026-12-04T00:00:00.000Z', createdBy: 'Johnny' };

test('lần duyệt gần nhất, thành phần, khuôn: chỉ trường an toàn; không spec, không đường dẫn, không tham số', async () => {
  const r = await S.buildSetupReceipt({ approval: () => APPROVAL, modules: () => MODULES, template: () => LOCK });
  assert.equal(r.approval.state, 'recorded'); assert.equal(r.approval.count, 2); assert.equal(r.approval.revision, 2); assert.equal(r.approval.approvedBy, 'Johnny');
  assert.deepEqual(r.modules.items.map((m) => m.key), ['insurance'], 'mục thiếu key bị bỏ');
  assert.equal(r.template.template, 'minimal-app');
  const text = JSON.stringify(r);
  for (const leak of ['NỘI DUNG ĐẶC TẢ', 'GIÁ TRỊ THAM SỐ', 'C:\\\\secret', 'C:\\\\Users', '127.0.0.1', 'previous']) assert.ok(!text.includes(leak), `lộ: ${leak}`);
  S.setupReceiptAction.output.parse(r);
});

test('không có tệp ⇒ none (không tự sinh lần duyệt); nguồn ném lỗi / sai khuôn ⇒ unavailable, không chép lỗi', async () => {
  const none = await S.buildSetupReceipt({});
  assert.deepEqual([none.approval.state, none.modules.state, none.template.state], ['none', 'none', 'none']);
  const nulls = await S.buildSetupReceipt({ approval: () => null, modules: async () => null, template: () => null });
  assert.equal(nulls.approval.state, 'none');
  const boom = await S.buildSetupReceipt({ approval: () => { throw new Error('ENOENT C:\\x\\approval.json'); }, modules: () => ({ modules: 'x' }), template: () => ({ foo: 1 }) });
  assert.deepEqual([boom.approval.state, boom.modules.state, boom.template.state], ['unavailable', 'unavailable', 'unavailable']);
  assert.ok(!JSON.stringify(boom).includes('ENOENT'));
  assert.equal((await S.buildSetupReceipt({ approval: () => ({ approvals: [] }) })).approval.state, 'none');
});

test('registerSetupSources thay cả bộ; reset trả về rỗng; thời điểm sai khuôn bị bỏ', async () => {
  S.registerSetupSources({ approval: () => ({ approvals: [{ revision: 1, approvedAt: 'không phải ngày', approvedBy: 'A' }] }) });
  const r = await S.buildSetupReceipt();
  assert.equal(r.approval.approvedAt, undefined);
  S.resetSetupSources();
  assert.equal((await S.buildSetupReceipt()).approval.state, 'none');
});
