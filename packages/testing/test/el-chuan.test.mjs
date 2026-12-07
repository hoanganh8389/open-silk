// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P1 · EL-AT-01 (ADR-0016) — khuôn bizcity_verification_run@1 trong @bizcity/testing/evidence:
//   ① mọi vector GHIM cho đúng kết quả VÀ đúng luật; ② mỗi đột biến tắt một luật bị vector bắt; ③ bản ghim nguyên vẹn (băm) và khớp nguồn chuẩn
//   bizcity-platform khi máy có repo đó (không có ⇒ BỎ QUA có lý do, không phải đạt); ④ subpath chỉ import node:* (không kéo pg / lõi — EL-AT-21).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VR_SCHEMA, VR_SCHEMA_SHA256, VR_VECTORS, VR_VECTORS_SHA256, VR_STANDARD, checkRun, canonicalSha, canonicalJson, mergePatch, runVectors } from '../dist/evidence/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');

test('EL-AT-01 ① mọi vector ghim: hợp lệ thì không lỗi; không hợp lệ thì bị chặn ĐÚNG luật đã nêu', () => {
  assert.equal(VR_STANDARD.id, 'bizcity_verification_run@1');
  const valid = VR_VECTORS.cases.filter((c) => c.valid).length; const invalid = VR_VECTORS.cases.length - valid;
  assert.ok(valid >= 8 && invalid >= 24, `bộ vector quá mỏng: ${valid} / ${invalid}`);
  assert.deepEqual(runVectors(checkRun, VR_VECTORS), []);
  // mọi luật R-VR có ít nhất một ca không hợp lệ (không luật nào không được kiểm)
  const rules = new Set(VR_VECTORS.cases.filter((c) => !c.valid).map((c) => c.rule));
  for (const r of ['schema', 'R-VR-3', 'R-VR-4', 'R-VR-6', 'R-VR-7', 'R-VR-8', 'R-VR-9', 'R-VR-10', 'R-VR-11']) assert.ok(rules.has(r), `không có vector cho ${r}`);
});

test('EL-AT-01 ② đột biến: tắt từng luật của bộ kiểm ⇒ vector phát hiện', () => {
  const only = (keep) => (r) => checkRun(r).filter(keep);
  const mutants = {
    'bỏ R-VR-3 (PASS giả)': only((e) => e.rule !== 'R-VR-3'),
    'bỏ R-VR-4': only((e) => e.rule !== 'R-VR-4'),
    'bỏ R-VR-6': only((e) => e.rule !== 'R-VR-6'),
    'bỏ R-VR-7': only((e) => e.rule !== 'R-VR-7'),
    'bỏ R-VR-8': only((e) => e.rule !== 'R-VR-8'),
    'bỏ lọc bí mật R-VR-9': only((e) => e.rule !== 'R-VR-9'),
    'bỏ R-VR-10': only((e) => e.rule !== 'R-VR-10'),
    'bỏ R-VR-11': only((e) => e.rule !== 'R-VR-11'),
    'chỉ kiểm schema': only((e) => e.rule === 'schema'),
    'chấp nhận mọi thứ': () => [],
  };
  const survived = Object.entries(mutants).filter(([, m]) => runVectors(m, VR_VECTORS).length === 0).map(([k]) => k);
  assert.deepEqual(survived, [], `đột biến sống sót: ${survived.join(', ')}`);
});

test('EL-AT-01 ③a bản ghim nguyên vẹn (băm khớp nội dung)', () => {
  assert.equal(canonicalSha(VR_SCHEMA), VR_SCHEMA_SHA256, 'schema ghim bị sửa tay sau khi sinh');
  assert.equal(canonicalSha(VR_VECTORS), VR_VECTORS_SHA256, 'vector ghim bị sửa tay sau khi sinh');
  // băm của bộ kiểm = băm của tools/el-sync-chuan.mjs (hai bản canonical phải trùng)
  assert.equal(canonicalJson({ b: [1, { d: null, c: 'x' }], a: true }), '{"a":true,"b":[1,{"c":"x","d":null}]}');
});

test('EL-AT-01 ③b bản ghim khớp nguồn chuẩn bizcity-platform (khi máy có repo đó)', (t) => {
  const platform = process.env.BIZCITY_PLATFORM_DIR ?? path.resolve(REPO, '..', 'bizcity-platform');
  const src = path.join(platform, 'schema/verification-run/verification-run.schema.json');
  if (!existsSync(src)) { t.skip(`không có chuẩn ở ${path.basename(platform)} (đặt BIZCITY_PLATFORM_DIR) — chưa đối chiếu nguồn, không phải đạt`); return; }
  const strip = (o) => { const { $comment: _c, ...r } = o; return r; };
  assert.equal(canonicalSha(strip(JSON.parse(readFileSync(src, 'utf8')))), VR_SCHEMA_SHA256, 'bản ghim lệch chuẩn — chạy node tools/el-sync-chuan.mjs');
  const vsrc = path.join(platform, 'schema/verification-run/vectors/verification-run.vectors.json');
  assert.equal(canonicalSha(strip(JSON.parse(readFileSync(vsrc, 'utf8')))), VR_VECTORS_SHA256, 'vector ghim lệch chuẩn — chạy node tools/el-sync-chuan.mjs');
});

test('EL-AT-01 ④ merge patch theo RFC 7386 (null = bỏ khoá; mảng thay nguyên)', () => {
  assert.deepEqual(mergePatch({ a: 1, b: { c: 2, d: 3 }, e: [1, 2] }, { b: { c: null, x: 1 }, e: [9], f: 'n' }), { a: 1, b: { d: 3, x: 1 }, e: [9], f: 'n' });
});

test('EL-AT-21 subpath @bizcity/testing/evidence chỉ import node:* và tệp của chính nó (không pg, không lõi)', () => {
  const dir = path.join(HERE, '..', 'dist', 'evidence');
  const specs = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    for (const m of readFileSync(path.join(dir, f), 'utf8').matchAll(/\bfrom\s+['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) specs.push(`${f}: ${m[1] ?? m[2]}`);
  }
  const bad = specs.filter((s) => { const spec = s.split(': ')[1]; return !spec.startsWith('node:') && !spec.startsWith('./'); });
  assert.deepEqual(bad, []);
  assert.ok(specs.length > 0);
  const pkg = JSON.parse(readFileSync(path.join(HERE, '..', 'package.json'), 'utf8'));
  assert.equal(pkg.exports['./evidence'].import, './dist/evidence/index.js');
  assert.ok(createHash, 'node:crypto có sẵn');
});
