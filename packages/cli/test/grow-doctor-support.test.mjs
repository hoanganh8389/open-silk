// [2026-12-26 12:16 PM Johnny Chu - Chu Hoàng Anh] GROW-DOCTOR — dòng lời mời ủng hộ của `bizcity doctor` (opensilk-growth ADR-001 bước 3): hàm thuần + nhớ "đã hiện".
//   Nối vào CLI và chạy với doctor thật (Postgres): packages/cli/test/doctor.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SUPPORT_KEY, SUPPORT_LINES, SUPPORT_REPO, shouldShowSupport, supportSeenFile, supportText } from '../src/support.mjs';

const CLEAN = { ok: true, summary: { pass: 10, warn: 0, fail: 0, skip: 0 } };
const NOW = Date.UTC(2026, 11, 26);

test('GROW-DOCTOR-1 shouldShowSupport: chỉ khi doctor đạt sạch ở terminal; im khi warn / fail / --json / không TTY / CI / OPENSILK_NO_SUPPORT / đã hiện', () => {
  const base = { rep: CLEAN, json: false, isTTY: true, env: {} };
  assert.equal(shouldShowSupport(base), true);
  for (const o of [{ rep: { ok: true, summary: { pass: 9, warn: 1, fail: 0, skip: 0 } } }, { rep: { ok: false, summary: { pass: 9, warn: 0, fail: 1, skip: 0 } } },
    { rep: undefined }, { rep: { ok: true } }, { json: true }, { isTTY: false }, { seen: true },
    { env: { CI: 'true' } }, { env: { CI: '1' } }, { env: { OPENSILK_NO_SUPPORT: '1' } }, { env: { OPENSILK_NO_SUPPORT: 'yes' } }]) {
    assert.equal(shouldShowSupport({ ...base, ...o }), false, JSON.stringify(o));
  }
  assert.equal(shouldShowSupport({ ...base, env: { CI: 'false', OPENSILK_NO_SUPPORT: '0' } }), true);
});

test('GROW-DOCTOR-2 supportText: một lần, nhớ ở thư mục cấu hình người dùng, chung tệp với sản phẩm khác; lỗi đọc / ghi không ném', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'grow-doctor-'));
  try {
    const file = path.join(dir, 'opensilk', 'support-seen.json');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ 'hoanganh8389/bizcity-open-setup': '2026-12-07T00:00:00.000Z' })); // preflight của open-setup đã hiện: không chặn CLI
    const args = { rep: CLEAN, json: false, isTTY: true, env: {}, file, now: NOW };
    const out = supportText(args);
    assert.equal(out, `\n  ${SUPPORT_LINES[0]}\n  ${SUPPORT_LINES[1]}\n`);
    assert.match(out, /https:\/\/github\.com\/hoanganh8389\/open-silk\n/); assert.match(out, /OPENSILK_NO_SUPPORT=1/);
    const m = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(m[SUPPORT_KEY], new Date(NOW).toISOString()); assert.ok(m['hoanganh8389/bizcity-open-setup'], 'giữ dấu của sản phẩm khác');
    assert.equal(supportText(args), '', 'lần hai không in');
    const broken = { readFileSync: () => { throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); }, writeFileSync: () => { throw new Error('x'); }, mkdirSync: () => {} };
    assert.equal(supportText({ ...args, fs: broken }), '', 'không đọc được dấu ⇒ không làm phiền, không ném');
    const noWrite = { readFileSync: () => { throw Object.assign(new Error('nope'), { code: 'ENOENT' }); }, writeFileSync: () => { throw new Error('EROFS'); }, mkdirSync: () => {} };
    assert.notEqual(supportText({ ...args, fs: noWrite }), '', 'chưa có dấu và không ghi được ⇒ vẫn in, không ném');
    assert.equal(supportSeenFile({ XDG_CONFIG_HOME: dir }), path.join(dir, 'opensilk', 'support-seen.json'));
    assert.equal(supportSeenFile({ APPDATA: dir }), path.join(dir, 'opensilk', 'support-seen.json'));
    assert.equal(supportSeenFile({}, dir), path.join(dir, '.config', 'opensilk', 'support-seen.json'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GROW-DOCTOR-3 chữ: link thường tới open-silk, không số Star, không lợi ích / bắt buộc, không gọi mạng', () => {
  assert.equal(SUPPORT_REPO, 'hoanganh8389/open-silk');
  for (const l of SUPPORT_LINES) assert.doesNotMatch(l, /\d+\s*(stars?|sao)\b|90\s?%|required|must|unlock|bắt buộc|mở khoá/i, l);
  const src = readFileSync(new URL('../src/support.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /fetch\(|https?\.request|api\.github\.com|node:(https?|net)\b/, 'không mạng');
});
