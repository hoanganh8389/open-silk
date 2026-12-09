// [2026-12-09 11:38 PM Johnny Chu - Chu Hoàng Anh] S003-13 — màn "Tình trạng nền tảng" (mockup web-shell f5): đọc scoreboard thật của repo, kiểm hình dạng (chỉ đúng chỗ sai),
//   tính % theo app, vẽ thẻ + bảng mức 0–4 + chú giải + chỗ trống lớn nhất; bốn trạng thái.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const M = await import('../dist/scoreboard-model.js');
const W = await import('../dist/index.js');
const { PlatformStatus, PLATFORM_STATUS_CSS } = await import('../dist/platform-status.js');
const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
const REAL = JSON.parse(readFileSync(new URL('../../../docs/scoreboard/scoreboard.json', import.meta.url), 'utf8'));
const strip = (s) => s.replace(/<!-- -->/g, '');
const mini = { version: '1.0', measuredAt: '2026-12-09', apps: ['core', 'cake'], topGaps: ['Thiếu A', ''],
  primitives: [{ id: 'P1', name: 'Người dùng', levels: { core: 4, cake: 2 }, evidence: { core: 'auth.ts', cake: '' }, gap: 'SSO' }, { id: 'P2', name: 'Danh sách', levels: { core: 0, cake: 3 } }] };

test('đọc scoreboard: tệp thật của repo hợp lệ; sai hình dạng ⇒ lý do chỉ đúng mục / app; bỏ trường rỗng', () => {
  const r = M.parseScoreboard(REAL);
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.board.primitives.length, REAL.primitives.length);
  assert.deepEqual(r.board.apps, REAL.apps);
  const bad = (v) => M.parseScoreboard(v).reason;
  assert.equal(bad(null), 'tệp không phải đối tượng JSON');
  assert.equal(bad([]), 'tệp không phải đối tượng JSON');
  assert.match(bad({ apps: [], primitives: [] }), /"apps"/);
  assert.match(bad({ apps: ['a', ''], primitives: [] }), /"apps"/);
  assert.equal(bad({ apps: ['a', 'a'], primitives: [] }), '"apps" có tên trùng');
  assert.match(bad({ apps: ['a'] }), /"primitives"/);
  assert.equal(bad({ apps: ['a'], primitives: [{ id: 'P1' }] }), 'mục thứ 1 thiếu "id" hoặc "name"');
  assert.equal(bad({ apps: ['a'], primitives: [{ id: 'P1', name: 'x' }] }), 'P1: thiếu "levels"');
  for (const lv of [5, -1, 1.5, '3', undefined]) assert.equal(bad({ apps: ['a', 'b'], primitives: [{ id: 'P9', name: 'x', levels: { a: 1, b: lv } }] }), 'P9: mức của b phải là số nguyên 0–4', String(lv));
  const ok = M.parseScoreboard(mini).board;
  assert.deepEqual(ok.topGaps, ['Thiếu A'], 'bỏ dòng rỗng');
  assert.deepEqual(ok.primitives[0].evidence, { core: 'auth.ts' }, 'bỏ bằng chứng rỗng');
  assert.equal('erp' in ok.primitives[0], false);
  assert.deepEqual(M.parseScoreboard({ apps: ['a'], primitives: [] }).board, { apps: ['a'], primitives: [], topGaps: [] }, 'thiếu version / measuredAt / topGaps ⇒ không bịa');
});

test('% theo app = tổng mức / (số mục × 4), làm tròn; không mục ⇒ 0; khớp tệp thật', () => {
  const b = M.parseScoreboard(mini).board;
  assert.equal(M.appPercent(b, 'core'), 50);
  assert.equal(M.appPercent(b, 'cake'), 63, '5/8 = 62.5 ⇒ 63');
  assert.equal(M.appPercent({ apps: ['a'], primitives: [], topGaps: [] }, 'a'), 0);
  const real = M.parseScoreboard(REAL).board;
  for (const a of real.apps) assert.equal(M.appPercent(real, a), Math.round(real.primitives.reduce((s, p) => s + p.levels[a], 0) / (real.primitives.length * 4) * 100));
  assert.deepEqual([...M.SCORE_LEVELS], [0, 1, 2, 3, 4]);
});

const view = (p) => strip(renderToStaticMarkup(h(PlatformStatus, p)));

test('vẽ: thẻ % mỗi app + phiên bản; bảng mục × app với mức (data-lv) và bằng chứng khi trỏ; chú giải 5 mức; chỗ trống lớn nhất; liên kết đầu màn', () => {
  const html = view({ board: mini, links: [{ label: '📘 README', href: '/readme' }] });
  assert.match(html, /^<section class="bz-ps" aria-label="Tình trạng nền tảng"><header class="bz-ps-head"><h1>Tình trạng nền tảng<\/h1><nav class="bz-ps-links"><a href="\/readme">📘 README<\/a><\/nav><\/header>/);
  assert.match(html, /<div class="bz-ps-stat" data-app="core"><b>50%<\/b><span>core — mức trung bình \/ 4<\/span><\/div><div class="bz-ps-stat" data-app="cake"><b>63%<\/b>/);
  assert.match(html, /<div class="bz-ps-stat bz-ps-ver"><b>1.0<\/b><span>open-core · đo lúc 2026-12-09<\/span><\/div>/);
  assert.match(html, /<tr data-id="P1"><td><b>P1<\/b> Người dùng<\/td><td class="bz-ps-lvcol"><span class="bz-ps-lv" data-lv="4" title="auth.ts" aria-label="core: mức 4 — ở open-core, có test, app đang dùng">4<\/span><\/td><td class="bz-ps-lvcol"><span class="bz-ps-lv" data-lv="2" title="Chưa ghi bằng chứng"/);
  assert.match(html, /<td class="bz-ps-gap">SSO<\/td>/);
  assert.equal((html.match(/<span class="bz-ps-key">/g) || []).length, 5);
  assert.match(html, /<div class="bz-ps-card bz-ps-gaps"><h2>Chỗ trống lớn nhất<\/h2><ol><li>Thiếu A<\/li><\/ol><\/div><\/section>$/);
  const real = view({ board: REAL });
  assert.equal((real.match(/<tr data-id=/g) || []).length, REAL.primitives.length, 'tệp thật: đủ mục');
  assert.doesNotMatch(view({ board: { ...mini, topGaps: [] } }), /bz-ps-gaps/);
  assert.doesNotMatch(view({ board: { ...mini, version: undefined, measuredAt: undefined } }), /bz-ps-ver/);
});

test('bốn trạng thái: chưa có dữ liệu ⇒ đang tải; tệp sai ⇒ lỗi chỉ đúng chỗ + cách sửa; trống ⇒ câu trống; không đổi khi có board', () => {
  assert.match(view({ load: () => new Promise(() => {}) }), /<div class="bz-state" role="status" aria-busy="true">/);
  const bad = view({ board: { apps: ['a'], primitives: [{ id: 'P3', name: 'x', levels: { a: 9 } }] } });
  assert.match(bad, /role="alert"><h4>Tệp scoreboard sai: P3: mức của a phải là số nguyên 0–4<\/h4>/);
  assert.match(bad, /Sửa docs\/scoreboard\/scoreboard.json rồi chạy node tools\/scoreboard.mjs/);
  assert.match(bad, /<code>VALIDATION_ERROR<\/code>/);
  assert.match(view({ board: { apps: ['a'], primitives: [] } }), /bz-state-empty"><h4>Scoreboard chưa có mục nào<\/h4>/);
});

test('chữ đủ hai ngôn ngữ; xuất ở gói; CSS chỉ dùng token (không mã màu)', () => {
  const vi = Object.keys(SHELL_MESSAGES.vi).filter((k) => k.startsWith('ps.')).sort();
  assert.ok(vi.length >= 18);
  assert.deepEqual(Object.keys(SHELL_MESSAGES.en).filter((k) => k.startsWith('ps.')).sort(), vi);
  for (const n of ['PlatformStatus', 'PlatformStatusStyles', 'parseScoreboard', 'appPercent']) assert.ok(n in W, n);
  assert.doesNotMatch(PLATFORM_STATUS_CSS, /#[0-9a-f]{3,6}\b/i);
});
