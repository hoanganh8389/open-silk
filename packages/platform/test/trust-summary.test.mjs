// [2026-12-05 08:25 PM Johnny Chu - Chu Hoàng Anh] DT-UI-2 — core.trust.summary: hàm thuần (chẩn đoán → phép kiểm, sức khoẻ module, băm, gắn bằng chứng) không cần CSDL;
//   action trên CSDL thật: có quyền mới đọc, lượt được LƯU và đọc lại được bằng runId, tách theo đơn vị (đơn vị khác không đọc được lượt của đơn vị này), dùng lại lượt trong 60 s,
//   lưu lượt lỗi ⇒ KHÔNG mã bằng chứng (không bao giờ thành "Đã kiểm chứng"), phép kiểm không chạy được không bị coi là đạt.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const dataDir = mkdtempSync(path.join(tmpdir(), 'trust-'));
process.env.DATA_DIR = dataDir;
const url = await csdlMoi('oc_t_trust_summary');
const T = await import('../dist/core/trust-summary.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

// runAction trả phong bì { data, meta }; test đọc `data`
const call = async (input, auth, requestId) => (await runAction(T.trustSummaryAction, input, { auth, requestId })).data;
const dr = (o) => ({ code: 'X', level: 'pass', ran: true, status: 'PASS', title: 'Phép kiểm X', fix: 'Sửa X', examined: 3, count: 0, sample: [], ...o });

test('checkFromDiagnostic: đạt chỉ khi chạy được và có gì để xét; lỗi ⇒ fail; rỗng / cảnh báo ⇒ unknown; không chạy được ⇒ unavailable / forbidden (không bao giờ đạt)', () => {
  const lv = () => 'error';
  assert.equal(T.checkFromDiagnostic(dr({}), 'L1', lv).outcome, 'pass');
  const bad = T.checkFromDiagnostic(dr({ level: 'error', status: 'FAIL', count: 2 }), 'L3', lv);
  assert.deepEqual([bad.outcome, bad.reason, bad.nextAction, bad.required, bad.source], ['fail', '2 chỗ sai', 'Sửa X', true, 'diagnostics L3']);
  const empty = T.checkFromDiagnostic(dr({ level: 'empty', status: 'NOT_APPLICABLE', examined: 0 }), 'L1', lv);
  assert.deepEqual([empty.outcome, empty.reason, empty.required], ['unknown', 'Không có gì để xét', false], 'rỗng: chưa kiểm chứng, không bắt buộc, không bao giờ đạt');
  assert.equal(T.checkFromDiagnostic(dr({ level: 'warn', status: 'WARN', count: 1 }), 'L1', () => 'warn').required, false, 'chỉ mức error là cổng bắt buộc');
  assert.equal(T.checkFromDiagnostic(dr({ level: 'warn', status: 'WARN', count: 1 }), 'L1', lv).outcome, 'unknown');
  assert.equal(T.checkFromDiagnostic(dr({ level: 'error', ran: false, status: 'UNKNOWN', reason: 'lỗi SQL' }), 'L1', lv).outcome, 'unavailable');
  assert.equal(T.checkFromDiagnostic(dr({ level: 'error', ran: false, status: 'BLOCKED', reason: 'thiếu quyền' }), 'L1', lv).outcome, 'forbidden');
  for (const o of ['pass', 'fail', 'unknown', 'unavailable', 'forbidden']) assert.ok(['pass', 'fail', 'unknown', 'forbidden', 'unavailable'].includes(o));
});

test('redact: không đường dẫn tuyệt đối (Windows / POSIX), không chuỗi kết nối trong chữ trả ra — kể cả câu lỗi hệ thống của phép kiểm không chạy được', () => {
  const win = String.raw`ENOENT: no such file or directory, scandir 'D:\projects\os-dtui\db\migrations'`;
  for (const raw of [win, 'lỗi /srv/app/data/nhat-ky/x.jsonl', 'postgres://u:p@10.0.0.1:5432/db hỏng', 'C:/Users/Admin/secret.txt']) {
    const out = T.redact(raw);
    assert.ok(!/[A-Za-z]:[\\/]|\/srv\/|postgres:\/\/|Admin/.test(out), out);
    assert.ok(out.includes('<đã che>'), out);
  }
  assert.equal(T.redact('2 chỗ sai'), '2 chỗ sai', 'chữ thường không bị đụng');
  const c = T.checkFromDiagnostic({ code: 'X', level: 'error', ran: false, status: 'UNKNOWN', reason: win, title: 'T', fix: `Kiểm không chạy được: ${win}`, examined: 0, count: 0, sample: [] }, 'L1', () => 'error');
  assert.ok(!JSON.stringify(c).includes('projects'), JSON.stringify(c));
  assert.equal(c.outcome, 'unavailable');
});

test('checksFromModuleHealth: ok ⇒ pass; không khoẻ ⇒ fail kèm lý do; module không khai health ⇒ unknown', () => {
  const mods = [{ manifest: { key: 'a', label: 'Tài sản' } }, { manifest: { key: 'b' } }, { manifest: { key: 'c' } }];
  const r = Object.fromEntries(T.checksFromModuleHealth(mods, { a: { ok: true }, b: { ok: false, detail: 'bảng thiếu' } }).map((c) => [c.id, [c.outcome, c.reason, c.label]]));
  assert.deepEqual(r['module.a'], ['pass', undefined, 'Phân hệ Tài sản']);
  assert.deepEqual(r['module.b'], ['fail', 'bảng thiếu', 'Phân hệ b']);
  assert.equal(r['module.c'][0], 'unknown');
});

test('withEvidence: có lượt đã lưu ⇒ mã trust-run:<id>, thời điểm, hạn; không có lượt ⇒ KHÔNG gắn gì; băm ổn định theo nội dung, không theo thứ tự khoá', () => {
  const checks = [{ id: 'a', layer: 'technical', label: 'A', required: true, outcome: 'pass', source: 's' }];
  const w = T.withEvidence(checks, { id: '1764900000000000012', at: '2026-12-05T12:00:00.000Z' }, 3600000);
  assert.deepEqual([w[0].evidenceRef, w[0].observedAt, w[0].expiresAt], ['trust-run:1764900000000000012', '2026-12-05T12:00:00.000Z', '2026-12-05T13:00:00.000Z']);
  const none = T.withEvidence(checks, null)[0];
  assert.ok(!('evidenceRef' in none) && !('observedAt' in none) && !('expiresAt' in none));
  const c1 = [{ id: 'a', outcome: 'pass', layer: 'technical', label: 'A', required: true, source: 's' }];
  const c2 = [{ source: 's', required: true, label: 'A', layer: 'technical', outcome: 'pass', id: 'a' }];
  assert.equal(T.checksHash(c1), T.checksHash(c2));
  assert.match(T.checksHash(c1), /^sha256:[0-9a-f]{64}$/);
  assert.notEqual(T.checksHash(c1), T.checksHash([{ ...c1[0], outcome: 'fail' }]));
});

let a, b;
before(async () => { if (url) { a = await themDonVi(url, 'trust-a'); b = await themDonVi(url, 'trust-b'); } });
after(async () => { await db.destroy(); });

test('action: cần quyền conformance:read; kết quả có lượt đã lưu, mỗi phép kiểm mang mã bằng chứng + thời điểm + hạn; lớp kỹ thuật', { skip }, async () => {
  await assert.rejects(call({}, nguoi(a, 1), 'q0'), (e) => e.code === 'FORBIDDEN');
  const r = await call({}, nguoi(a, 1, 'conformance:read'), 'q1');
  assert.ok(r.run && /^[0-9]{10,30}$/.test(r.run.id) && r.run.reused === false && /^sha256:[0-9a-f]{64}$/.test(r.run.hash));
  assert.equal(r.freshnessHours, 24);
  assert.ok(r.checks.length > 0);
  for (const c of r.checks) {
    assert.equal(c.layer, 'technical');
    assert.equal(c.evidenceRef, `trust-run:${r.run.id}`);
    assert.equal(c.observedAt, r.run.at);
    assert.equal(Date.parse(c.expiresAt) - Date.parse(c.observedAt), 24 * 3600000);
    assert.ok(['pass', 'fail', 'unknown', 'forbidden', 'unavailable'].includes(c.outcome));
  }
  assert.ok(r.checks.some((c) => c.id === 'diag.MIGRATION_CHECKSUM'), 'có phép kiểm L1 của lõi');
  assert.deepEqual(r.checks.map((c) => c.id), [...r.checks.map((c) => c.id)].sort((x, y) => x.localeCompare(y)), 'thứ tự ổn định (localeCompare như máy chủ)');
  const text = JSON.stringify(r);
  assert.ok(!/postgres:\/\/|password|secret/i.test(text), 'không lộ chuỗi kết nối hay bí mật');
});

test('action: gọi lại trong 60 s dùng lại lượt (reused); runId đọc lại đúng lượt đã lưu; mã lạ ⇒ NOT_FOUND', { skip }, async () => {
  const auth = nguoi(a, 1, 'conformance:read');
  const first = await call({}, auth, 'q2');
  const again = await call({}, auth, 'q3');
  assert.equal(again.run.id, first.run.id); assert.equal(again.run.reused, true);
  const byId = await call({ runId: first.run.id }, auth, 'q4');
  assert.deepEqual(byId.checks, first.checks); assert.equal(byId.run.hash, first.run.hash);
  await assert.rejects(call({ runId: '1764900000000000099' }, auth, 'q5'), (e) => e.code === 'NOT_FOUND');
  await assert.rejects(call({ runId: '../../etc/passwd' }, auth, 'q6'), (e) => Boolean(e.code === 'VALIDATION_ERROR' || e.issues?.length));
});

test('tách đơn vị: lượt của đơn vị A không đọc được bằng runId từ đơn vị B', { skip }, async () => {
  const ra = await call({}, nguoi(a, 1, 'conformance:read'), 'q7');
  await assert.rejects(call({ runId: ra.run.id }, nguoi(b, 2, 'conformance:read'), 'q8'), (e) => e.code === 'NOT_FOUND');
  const rb = await call({}, nguoi(b, 2, 'conformance:read'), 'q9');
  assert.notEqual(rb.run.id, ra.run.id, 'đơn vị B có lượt riêng');
});

test('lưu lượt lỗi ⇒ vẫn trả kết quả nhưng KHÔNG mã bằng chứng (web-shell sẽ không bao giờ hiện Đã kiểm chứng)', { skip }, async () => {
  const keep = process.env.DATA_DIR;
  const file = path.join(tmpdir(), `trust-file-${Date.now()}`); writeFileSync(file, 'x'); // một TỆP đứng ở chỗ cần thư mục ⇒ mkdir / ghi lỗi
  process.env.DATA_DIR = file;
  try {
    const r = await call({}, nguoi(b, 3, 'conformance:read'), 'q10');
    assert.equal(r.run, null);
    assert.ok(r.checks.length > 0);
    for (const c of r.checks) assert.ok(!('evidenceRef' in c) && !('observedAt' in c) && !('expiresAt' in c), c.id);
  } finally { process.env.DATA_DIR = keep; }
});
