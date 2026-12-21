// L1-09 (lane 1) — hồ sơ ngoại lệ (BL-05) dùng workflow lõi; lõi chỉ thiếu ba điều kiện: bằng chứng bắt buộc, người khác kiểm lại, điều kiện đóng.
// L1-C09: hồ sơ thiếu bằng chứng hoặc chưa được người khác kiểm lại thì không đóng được. Không cần CSDL.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ??= 'postgres://x@localhost/x';
const { parseWorkflow } = await import('../dist/core/workflow.js');

const actor = (id, ...perms) => ({ id, can: (p) => perms.includes(p) });
const err = (fn) => { try { fn(); return null; } catch (e) { return e; } };

const YAML = `
type: tra-cuu.ho-so-ngoai-le
label: Hồ sơ ngoại lệ
states:
  draft:     { group: draft, label: Nháp }
  open:      { group: pending, label: Mới mở }
  explained: { group: in_progress, label: Đã giải trình }
  checked:   { group: in_progress, label: Đã kiểm lại }
  closed:    { group: done, label: Đã đóng }
transitions:
  explain: { title: Giải trình, from: [open], to: explained, permission: documents:write, requires: [reason, evidence] }
  recheck: { title: Kiểm lại, from: [explained], to: checked, permission: documents:write, other_than: [explain] }
  close:   { title: Đóng, from: [checked], to: closed, permission: documents:write, requires: [evidence, no_open_items], other_than: [explain] }
  reopen:  { title: Mở lại, from: [closed], to: open, permission: documents:write, requires: [reason] }
`;
const wf = parseWorkflow(YAML, 'ho-so.yaml');
const me = actor('user:2', 'documents:write');
const other = actor('user:3', 'documents:write');
const doc = (extra = {}) => ({ id: 'HS-1', status: 'checked', createdBy: 'user:1', performedBy: { explain: ['user:2'] }, openItems: 0, ...extra });

test('L1-C09 chỉ bình luận rồi bấm Đóng: bị từ chối, nêu đủ điều còn thiếu', () => {
  const e = err(() => wf.plan('close', doc({ openItems: 2 }), other, { reason: 'đã xong' }));
  assert.equal(e.code, 'VALIDATION_ERROR');
  assert.deepEqual(e.details.missing.map((m) => m.need), ['evidence', 'no_open_items']);
  assert.match(e.message, /bằng chứng/);
  assert.match(e.message, /2 mục/);
});

test('L1-C09 còn mục chưa xử lý thì không đóng được dù đã có bằng chứng', () => {
  const e = err(() => wf.plan('close', doc({ openItems: 2 }), other, { evidence: ['file:HD-9'] }));
  assert.equal(e.code, 'VALIDATION_ERROR');
  assert.deepEqual(e.details.missing.map((m) => m.need), ['no_open_items']);
  assert.equal(e.details.missing[0].open, 2);
});

test('L1-C09 người giải trình tự kiểm lại / tự đóng thì bị từ chối', () => {
  for (const verb of ['recheck', 'close']) {
    const d = verb === 'recheck' ? doc({ status: 'explained' }) : doc();
    const e = err(() => wf.plan(verb, d, me, { evidence: ['file:HD-9'] }));
    assert.equal(e?.code, 'FORBIDDEN', verb);
    assert.match(e.message, /giải trình/i);
  }
});

test('L1-C09 đủ bằng chứng, người khác kiểm lại, hết mục tồn ⇒ đóng được', () => {
  const step = wf.plan('close', doc(), other, { evidence: ['file:HD-9'] });
  assert.equal(step.to, 'closed');
  assert.equal(wf.plan('recheck', doc({ status: 'explained' }), other).to, 'checked');
});

test('giải trình bắt buộc có bằng chứng; bằng chứng rỗng không tính', () => {
  const d = doc({ status: 'open', performedBy: {} });
  assert.deepEqual(err(() => wf.plan('explain', d, me, { reason: 'mất 2 hộp' })).details.missing.map((m) => m.need), ['evidence']);
  assert.deepEqual(err(() => wf.plan('explain', d, me, { reason: 'mất 2 hộp', evidence: ['', '  '] })).details.missing.map((m) => m.need), ['evidence']);
  assert.deepEqual(err(() => wf.plan('explain', d, me, { evidence: ['file:1'] })).details.missing.map((m) => m.need), ['reason']);
  assert.equal(wf.plan('explain', d, me, { reason: 'mất 2 hộp', evidence: ['file:1'] }).to, 'explained');
});

test('chỉ thiếu lý do: giữ nguyên thông báo cũ của lõi', () => {
  const e = err(() => wf.plan('reopen', doc({ status: 'closed' }), me, {}));
  assert.equal(e.code, 'VALIDATION_ERROR');
  assert.equal(e.message, 'Cần ghi lý do khi mở lại');
});

test('không có lịch sử người làm thì đóng lại (không chứng minh được "người khác")', () => {
  const e = err(() => wf.plan('close', { id: 'HS-1', status: 'checked', createdBy: 'user:1', openItems: 0 }, other, { evidence: ['file:1'] }));
  assert.equal(e.code, 'FORBIDDEN');
  const nobody = wf.plan('close', doc({ performedBy: {} }), me, { evidence: ['file:1'] });
  assert.equal(nobody.to, 'closed', 'bước chưa ai làm thì không có ai để khác');
});

test('thiếu số mục còn tồn khi chuyển cần điều kiện đóng ⇒ đóng lại', () => {
  const e = err(() => wf.plan('close', { ...doc(), openItems: undefined }, other, { evidence: ['file:1'] }));
  assert.equal(e.code, 'VALIDATION_ERROR');
  assert.equal(e.details.missing[0].need, 'no_open_items');
});

test('allowed(): nút hiện khi đầu vào còn nhập được, ẩn khi người làm trùng người giải trình', () => {
  assert.deepEqual(wf.allowed(doc(), other), ['close']);
  assert.deepEqual(wf.allowed(doc(), me), []);
  assert.deepEqual(wf.allowed(doc({ status: 'open', performedBy: {} }), me), ['explain']);
});

test('khai sai: other_than phải chỉ tới chuyển có thật', () => {
  const bad = YAML.replace('other_than: [explain] }\n  close', 'other_than: [khong-co] }\n  close');
  assert.match(err(() => parseWorkflow(bad, 'x')).message, /khong-co/);
  assert.match(err(() => parseWorkflow(YAML.replace('requires: [reason]', 'requires: [anh]'), 'x')).message, /requires|anh/);
});
