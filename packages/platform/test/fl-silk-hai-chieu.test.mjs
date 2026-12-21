// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 09:32 PM Johnny Chu - Chu Hoàng Anh] FL-SILK — sổ lỗi ⇄ Trust Silk: một liên kết ghi ở dòng sổ, đọc được cả hai chiều; mã sợi sai thì máy kiểm đỏ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const L = await import('../../../tools/kiem-loi-da-gap.mjs');
const G = await import('../../../tools/stability-silk.mjs');
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const cat = JSON.parse(readFileSync(`${ROOT}docs/trust/stability-properties.json`, 'utf8'));
const md = readFileSync(`${ROOT}docs/LOI-DA-GAP.md`, 'utf8');
const rows = L.parse(md); L.check(rows);
const recs = L.knowledge(rows, { catalog: cat });
const cli = (...a) => spawnSync(process.execPath, ['tools/kiem-loi-da-gap.mjs', ...a], { cwd: ROOT, encoding: 'utf8' });

test('FL-SILK: hai chiều khớp nhau trên sổ thật — sợi nào liệt kê bài học nào thì bài học đó nêu lại đúng sợi', () => {
  const failures = G.failureRows(md);
  let links = 0;
  for (const p of cat.properties) {
    const silk = G.renderSilk(p, cat, { commit: 'a'.repeat(40), updated: '2026-12-21', failures });
    const inSilk = [...silk.matchAll(/LOI-DA-GAP\.md#(L-\d+)/g)].map((m) => m[1]).sort();
    const inLedger = recs.filter((r) => r.silks.includes(p.silk.id)).map((r) => r.legacyId).sort();
    assert.deepEqual(inLedger, inSilk, p.silk.id); links += inSilk.length;
  }
  assert.ok(links > 0, 'không có liên kết nào thì ca này không chứng minh gì');
});

test('FL-SILK: UAT49 và BL-08 tra được từ cả hai đầu', () => {
  for (const [id, silk] of [['L-228', 'trust.idempotency'], ['L-229', 'trust.verification-completeness']]) {
    assert.deepEqual(L.discover(recs, id).matched_cases[0].trust_silks, [silk]);
    const r = cli('--silk', silk); assert.equal(r.status, 0, r.stderr);
    assert.ok(JSON.parse(r.stdout)[0].lessons.some((x) => x.failureId === `open-silk:${id}`));
  }
});

test('FL-SILK: mã sợi không có thật ⇒ báo lỗi, không trả danh sách rỗng', () => {
  const bad = L.badSilkRefs([{ id: 'L-01', text: '| L-01 | Trust Silk: `trust.khong-co` |' }], cat);
  assert.equal(bad.length, 1); assert.match(bad[0], /L-01.*trust\.khong-co/);
  assert.deepEqual(L.badSilkRefs(rows, cat), []);
  assert.equal(cli('--silk', 'trust.khong-co').status, 2);
});
