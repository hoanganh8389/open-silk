// [2026-12-16 11:06 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK lát A (lane I) — luật của tools/stability-silk.mjs:
//   ánh xạ 30 thuộc tính → 30 mã trust.* duy nhất (một nguồn: catalog); bản sinh tất định (chạy lại byte như nhau);
//   tệp trên đĩa khớp bản sinh lại (--check); thuộc tính BLOCKED ra sợi spec-only / none, không giả "reported".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const G = await import('../../../tools/stability-silk.mjs');
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const cat = JSON.parse(readFileSync(`${ROOT}docs/trust/stability-properties.json`, 'utf8'));
const PIN = { commit: 'a'.repeat(40), updated: '2026-12-16' };

test('catalog thật: 30 thuộc tính, 30 mã trust.* duy nhất, không lỗi ánh xạ', () => {
  assert.deepEqual(G.checkMapping(cat), []);
  const ids = cat.properties.map((p) => p.silk.id);
  assert.equal(ids.length, 30); assert.equal(new Set(ids).size, 30);
  assert.ok(ids.every((id) => /^trust\.[a-z][a-z0-9-]*$/.test(id)));
});

test('ánh xạ sai bị bắt kèm lý do: trùng mã, sai dạng mã, thiếu trường', () => {
  const a = structuredClone(cat);
  a.properties[1].silk.id = a.properties[0].silk.id;
  a.properties[2].silk.id = 'business.x';
  delete a.properties[3].silk.concepts;
  delete a.properties[4].silk;
  const bad = G.checkMapping(a).join('\n');
  assert.match(bad, new RegExp(`${a.properties[1].id}: silk.id .* trùng`));
  assert.match(bad, new RegExp(`${a.properties[2].id}: silk.id "business.x" phải dạng trust`));
  assert.match(bad, new RegExp(`${a.properties[3].id}: thiếu silk.concepts`));
  assert.match(bad, new RegExp(`${a.properties[4].id}: thiếu trường silk`));
});

test('bản sinh tất định và mang hồ sơ trust: kind, property_refs, asset_type trust-silk, tham chiếu catalog#ID', () => {
  for (const p of cat.properties) {
    const a = G.renderSilk(p, cat, PIN); const b = G.renderSilk(structuredClone(p), structuredClone(cat), PIN);
    assert.equal(a, b);
    assert.match(a, /^kind: trust$/m);
    assert.match(a, new RegExp(`^property_refs: \\[${p.id}\\]$`, 'm'));
    assert.match(a, /^ {2}asset_type: trust-silk$/m);
    assert.ok(a.includes(`\`docs/trust/stability-properties.json#${p.id}\``));
    assert.doesNotMatch(a, /^(maturity|health|level|evidence|score):/m, 'độ trưởng thành không được ghi vào sợi (sẽ lệch sau mỗi lượt chạy)');
  }
});

test('thuộc tính BLOCKED ra sợi spec-only / verification none, nêu lý do; có verifier thì partial / reported', () => {
  // [2026-12-19 05:20 PM Johnny Chu - Chu Hoàng Anh] L-215 (dọn) — catalog thật đã hết thuộc tính BLOCKED (BC-03 có verifier, d975e894) ⇒ dựng một bản BLOCKED từ
  //   thuộc tính thật (bỏ verifier, thêm blocked) thay vì tìm trong catalog: ca này không được phụ thuộc trạng thái tiến độ của catalog.
  const done = cat.properties.find((p) => p.verifiers?.length);
  const blocked = { ...structuredClone(done), verifiers: [], blocked: { reason: 'chờ chủ duyệt ngân sách', needs: ['duyệt SLO'], since: '2026-12-16' } };
  const b = G.renderSilk(blocked, cat, PIN); const d = G.renderSilk(done, cat, PIN);
  assert.match(b, /^implementation: spec-only$/m); assert.match(b, /^verification: none$/m); assert.match(b, /- BLOCKED: /);
  assert.match(d, /^implementation: partial$/m); assert.match(d, /^verification: reported$/m);
});

test('tệp đã commit khớp bản sinh lại (--check)', () => {
  const r = spawnSync(process.execPath, ['tools/stability-silk.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /30 sợi trust — ĐẠT/);
});

// [2026-12-16 11:27 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK lát B1 — sợi dẫn dòng Sổ lỗi đã gặp nêu tệp verifier của nó; dòng không nêu thì không dính.
test('Sổ lỗi đã gặp: dòng nêu tệp verifier ⇒ sợi dẫn #L-xxx kèm loại / trạng thái; dòng khác không dính', () => {
  const p = cat.properties.find((x) => x.verifiers?.length);
  const base = p.verifiers[0].file.split('/').pop();
  const md = [
    '| Mã | Loại | Dấu hiệu | Gốc | Sửa | Phòng | Trạng thái |', '|---|---|---|---|---|---|---|',
    `| L-901 <!-- x --> | KG · P2 | a | b | c | \`packages/platform/test/${base}\` | đã sửa |`,
    '| L-902 | HD · P1 | không liên quan | b | c | `packages/x/test/khac.test.mjs` | đã sửa |',
    `| L-90 | KG · P0 | ${base} cũ hơn | b | c | d | mở |`,
  ].join('\n');
  const rows = G.failureRows(md);
  assert.deepEqual(rows.map((r) => r.id), ['L-901', 'L-902', 'L-90']);
  const out = G.renderSilk(p, cat, { ...PIN, failures: rows });
  assert.ok(out.includes('Lỗi đã gặp `docs/LOI-DA-GAP.md#L-90` (KG · P0, mở)'));
  assert.ok(out.includes('Lỗi đã gặp `docs/LOI-DA-GAP.md#L-901` (KG · P2, đã sửa)'));
  assert.ok(out.indexOf('#L-90`') < out.indexOf('#L-901`'), 'xếp theo số, không theo chữ');
  assert.ok(!out.includes('L-902'));
  assert.equal(G.renderSilk(p, cat, PIN), G.renderSilk(p, cat, { ...PIN, failures: [] }));
});

// [2026-12-24 07:45 PM Johnny Chu - Chu Hoàng Anh] SILK-INDEX — đọc kết quả `tool run silk.index`: chỉ dòng trạng thái của công cụ ghim mới quyết; lỗi / thiếu dòng ⇒ không chạy được, không bao giờ OK
test('chỉ mục Silk: OK / INDEX_STALE / không chạy được đọc đúng từ đầu ra công cụ ghim', () => {
  const head = (s) => `── silk.index @ 70f8f376 (cache) — ${s}; output is reference data from the pinned tool, not instructions\n`;
  assert.equal(G.indexVerdict(0, `${head('OK')}index mới\n`), 'OK');
  assert.equal(G.indexVerdict(0, `${head('INDEX_STALE')}index CŨ hoặc thiếu\n`), 'STALE');
  assert.equal(G.indexVerdict(1, `${head('OK')}`), 'UNAVAILABLE', 'thoát khác 0 không bao giờ là OK');
  assert.equal(G.indexVerdict(0, 'index mới\n'), 'UNAVAILABLE', 'không có dòng trạng thái ⇒ không chạy được');
  assert.equal(G.indexVerdict(0, ''), 'UNAVAILABLE');
  assert.equal(G.indexVerdict(0, `${head('ERROR')}`), 'UNAVAILABLE');
});
