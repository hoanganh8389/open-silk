// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 06:16 PM Võ Hoàng] VFER-024 (ADR-0025 D5) — phép kiểm chủ thành phần web-shell: bắt tệp chưa có chủ, dòng trỏ tệp mất, CODEOWNERS lệch bảng; repo thật ĐẠT (đóng góp)
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dongCodeowners, ghi, kiem } from '../../../tools/kiem-chu-thanh-phan.mjs';

const goc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function repoGia(chu, tsx = ['a.tsx', 'b.tsx']) {
  const r = mkdtempSync(path.join(tmpdir(), 'ctp-'));
  mkdirSync(path.join(r, 'packages/web-shell/src'), { recursive: true });
  mkdirSync(path.join(r, 'docs/ui'), { recursive: true });
  mkdirSync(path.join(r, '.github'), { recursive: true });
  for (const f of tsx) writeFileSync(path.join(r, 'packages/web-shell/src', f), '');
  writeFileSync(path.join(r, 'docs/ui/CHU-THANH-PHAN.json'), JSON.stringify({ chu }));
  return r;
}
const dong = (f, github) => ({ tep: `packages/web-shell/src/${f}`, lane: github ? 'R' : 'I', nguoi: null, github: github ?? null });

// repo thật: chỉ chạy được, KHÔNG đòi 0 cảnh báo — phép kiểm còn ở mức cảnh báo (ADR-0025 D5, Q-0025-2); bật chặn là quyết định riêng
test('repo thật: phép kiểm chạy trên bảng và CODEOWNERS thật, trả danh sách cảnh báo', () => {
  const loi = kiem(goc);
  assert.ok(Array.isArray(loi));
  for (const x of loi) assert.match(x.ma, /^CTP-[1-5]$/);
});

test('thành phần chưa có chủ ⇒ CTP-1; dòng trỏ tệp không còn ⇒ CTP-2; dòng trùng ⇒ CTP-3', () => {
  const r = repoGia([dong('a.tsx'), dong('a.tsx'), dong('mat.tsx')]);
  try {
    ghi(r);
    const ma = kiem(r).map((x) => `${x.ma} ${path.basename(x.tep)}`).sort();
    assert.deepEqual(ma, ['CTP-1 b.tsx', 'CTP-2 mat.tsx', 'CTP-3 a.tsx']);
  } finally { rmSync(r, { recursive: true, force: true }); }
});

test('CODEOWNERS: thiếu khối / sửa tay lệch bảng ⇒ CTP-4; --write sinh lại thì hết, giữ phần ngoài khối', () => {
  const r = repoGia([dong('a.tsx', 'chu-a'), dong('b.tsx')]);
  try {
    assert.ok(kiem(r).some((x) => x.ma === 'CTP-4'), 'chưa có khối');
    writeFileSync(path.join(r, '.github/CODEOWNERS'), '/docs/ @ai-do\n');
    ghi(r);
    assert.deepEqual(kiem(r), []);
    const co = readFileSync(path.join(r, '.github/CODEOWNERS'), 'utf8');
    assert.ok(co.startsWith('/docs/ @ai-do\n'), 'giữ dòng ngoài khối');
    assert.deepEqual(dongCodeowners({ chu: [dong('a.tsx', 'chu-a'), dong('b.tsx')] }), ['/packages/web-shell/src/a.tsx @chu-a'], 'dòng không tài khoản không vào CODEOWNERS');
    writeFileSync(path.join(r, '.github/CODEOWNERS'), co.replace('@chu-a', '@nguoi-khac'));
    assert.deepEqual(kiem(r).map((x) => x.ma), ['CTP-4', 'CTP-4']);
  } finally { rmSync(r, { recursive: true, force: true }); }
});
