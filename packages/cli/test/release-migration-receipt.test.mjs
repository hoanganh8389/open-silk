// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 09:50 PM Johnny Chu - Chu Hoàng Anh] BIEN-NHAN-MIG (L-236, lặp L-203) — kiem-ban-phat-hanh đòi biên nhận migration app khi bộ có migration lõi mới.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { checkRelease, RELEASE_PACKAGES, sha256 } from '../src/release-check.mjs';
import { coreCommitOf, makeReceipt, newCoreMigrations, readReceipt, RECEIPT, RECEIPT_SCHEMA, receiptProblem, tgzHashes } from '../src/release-migration-receipt.mjs';
import { makeReleaseIn } from './_release-fixture.mjs';

/** tgz tối thiểu nhiều tệp: { 'package/x': chuỗi }. */
function tgzOf(files) {
  const parts = [];
  for (const [name, text] of Object.entries(files)) {
    const body = Buffer.from(text); const h = Buffer.alloc(512);
    h.write(name, 0); h.write('0000644\0', 100); h.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124); h.write('0', 156); h.write('ustar\0', 257);
    parts.push(h, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  return gzipSync(Buffer.concat([...parts, Buffer.alloc(1024)]));
}
const meta = (rows) => JSON.stringify({ files: rows });

function bundle(version, coreRows, controlRows = []) {
  const d = mkdtempSync(path.join(tmpdir(), 'bnm-'));
  const files = { 'package/package.json': '{}', 'package/db/migrations/migrations.meta.json': meta(coreRows) };
  if (controlRows.length) files['package/db/control-migrations/migrations.meta.json'] = meta(controlRows);
  const buf = tgzOf(files);
  const file = `bizcity-platform-${version}.tgz`;
  writeFileSync(path.join(d, file), buf);
  const other = tgzOf({ 'package/package.json': '{}' });
  writeFileSync(path.join(d, `bizcity-cli-${version}.tgz`), other);
  const manifest = { version, packages: [{ name: '@bizcity/platform', file, sha256: sha256(buf) }, { name: '@bizcity/cli', file: `bizcity-cli-${version}.tgz`, sha256: sha256(other) }] };
  return { d, manifest };
}

test('newCoreMigrations: chỉ tệp có since = bản này, cả lõi lẫn control', () => {
  const { d, manifest } = bundle('0.9.10', [{ file: '0033_a.sql', since: '0.9.9' }, { file: '0034_b.sql', since: '0.9.10' }], [{ file: '0002_c.sql', since: '0.9.10' }]);
  try { assert.deepEqual(newCoreMigrations(d, manifest), ['0034_b.sql', 'control/0002_c.sql']); } finally { rmSync(d, { recursive: true, force: true }); }
});

test('tgz platform hỏng ⇒ không ném, trả rỗng (checkRelease báo lỗi tgz)', () => {
  const { d, manifest } = bundle('0.9.10', [{ file: '0034_b.sql', since: '0.9.10' }]);
  try {
    writeFileSync(path.join(d, manifest.packages[0].file), Buffer.from('không phải gzip'));
    assert.deepEqual(newCoreMigrations(d, manifest), []);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('không có migration lõi mới ⇒ không đòi biên nhận', () => {
  const { d, manifest } = bundle('0.9.11', [{ file: '0034_b.sql', since: '0.9.10' }]);
  try {
    const fresh = newCoreMigrations(d, manifest);
    assert.deepEqual(fresh, []);
    assert.equal(receiptProblem(manifest, fresh, null), null);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('có migration mới: thiếu / sai schema / không ĐẠT / lệch sha256 đều là lỗi; biên nhận đúng bộ thì đạt', () => {
  const { d, manifest } = bundle('0.9.10', [{ file: '0034_b.sql', since: '0.9.10' }]);
  try {
    const fresh = newCoreMigrations(d, manifest);
    assert.match(receiptProblem(manifest, fresh, null), /0034_b\.sql.*thiếu biên nhận.*migration-app-tren-ung-vien/);
    const ok = makeReceipt({ app: 'open-ketoan', ref: 'origin/dev', appCommit: 'a'.repeat(40), coreCommit: 'c', result: 'ĐẠT', applied: 270, tgz: tgzHashes(d) });
    assert.equal(ok.schema, RECEIPT_SCHEMA);
    assert.equal(receiptProblem(manifest, fresh, ok), null);
    assert.match(receiptProblem(manifest, fresh, { ...ok, schema: 'x' }), /sai schema/);
    assert.match(receiptProblem(manifest, fresh, { ...ok, result: 'KHÔNG ĐẠT — hỏng MỚI do lõi ứng viên' }), /hỏng MỚI.*cần ĐẠT/);
    const lech = { ...ok, tgz: { ...ok.tgz, [manifest.packages[0].file]: '0'.repeat(64) } };
    assert.match(receiptProblem(manifest, fresh, lech), /không phải của bộ này.*khác sha256/);
    const thieu = { ...ok, tgz: { [manifest.packages[0].file]: ok.tgz[manifest.packages[0].file] } };
    assert.match(receiptProblem(manifest, fresh, thieu), /bizcity-cli-0\.9\.10\.tgz không có/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('readReceipt: mặc định trong thư mục bộ; JSON hỏng thành lỗi', () => {
  const d = mkdtempSync(path.join(tmpdir(), 'bnm-'));
  try {
    assert.equal(readReceipt(d).receipt, null);
    writeFileSync(path.join(d, RECEIPT), '{ hỏng');
    assert.match(readReceipt(d).error, /không đọc được/);
    writeFileSync(path.join(d, RECEIPT), JSON.stringify({ result: 'ĐẠT' }));
    assert.equal(readReceipt(d).receipt.result, 'ĐẠT');
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('biên nhận nằm trong thư mục bộ không làm checkRelease báo lỗi (không thuộc SHA256SUMS)', () => {
  const d = makeReleaseIn(mkdtempSync(path.join(tmpdir(), 'bnm-')), '0.9.10');
  try {
    writeFileSync(path.join(d, RECEIPT), JSON.stringify({ schema: RECEIPT_SCHEMA, result: 'ĐẠT', tgz: tgzHashes(d) }));
    assert.deepEqual(checkRelease(d, { expect: RELEASE_PACKAGES }), []);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

// [2026-12-24 10:28 AM Johnny Chu - Chu Hoàng Anh] RECEIPT-CORE (L-238) — biên nhận ghi commit lõi của BỘ (manifest.source.commit), không phải checkout của công cụ.
test('coreCommitOf: có release-manifest.json ⇒ lấy source.commit của bộ; không có ⇒ checkout', () => {
  const d = makeReleaseIn(mkdtempSync(path.join(tmpdir(), 'bnm-')), '0.9.12', { commit: 'b'.repeat(40) });
  const trong = mkdtempSync(path.join(tmpdir(), 'bnm-'));
  try {
    assert.deepEqual(coreCommitOf(d, 'c1c1c1c'), { coreCommit: 'b'.repeat(40), coreCommitFrom: 'ban-ke' });
    assert.deepEqual(coreCommitOf(trong, 'c1c1c1c'), { coreCommit: 'c1c1c1c', coreCommitFrom: 'checkout' });
    writeFileSync(path.join(trong, 'release-manifest.json'), '{ hỏng');
    assert.deepEqual(coreCommitOf(trong, 'c1c1c1c'), { coreCommit: 'c1c1c1c', coreCommitFrom: 'checkout' });
  } finally { rmSync(d, { recursive: true, force: true }); rmSync(trong, { recursive: true, force: true }); }
});

test('receiptProblem: biên nhận ghi commit lõi khác manifest.source.commit là lỗi; biên nhận cũ (không coreCommitFrom) vẫn đạt nhờ sha256', () => {
  const { d, manifest } = bundle('0.9.12', [{ file: '0035_c.sql', since: '0.9.12' }]);
  try {
    manifest.source = { commit: 'b'.repeat(40) };
    const fresh = newCoreMigrations(d, manifest);
    const base = { app: 'open-ketoan', ref: 'origin/dev', appCommit: 'a'.repeat(40), result: 'ĐẠT', applied: 270, tgz: tgzHashes(d) };
    assert.equal(receiptProblem(manifest, fresh, makeReceipt({ ...base, coreCommit: 'b'.repeat(40), coreCommitFrom: 'ban-ke' })), null);
    assert.equal(receiptProblem(manifest, fresh, makeReceipt({ ...base, coreCommit: 'bbbbbbbb', coreCommitFrom: 'ban-ke' })), null);
    assert.match(receiptProblem(manifest, fresh, makeReceipt({ ...base, coreCommit: 'c1c1c1c', coreCommitFrom: 'checkout' })), /commit lõi c1c1c1c.*bbbbbbbbbb/);
    const cu = makeReceipt({ ...base, coreCommit: 'c1c1c1c' }); delete cu.coreCommitFrom;
    assert.equal(receiptProblem(manifest, fresh, cu), null);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
