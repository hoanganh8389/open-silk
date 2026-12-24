// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 03:54 PM Võ Hoàng] VFER-024 (ADR-0025 D5b) — web-shell vào ảnh bề mặt công khai: bộ quét bắt import @bizcity/web-shell, tìm được tệp .tsx, ảnh bề mặt có tên web-shell kèm chữ ký (đóng góp)
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { signatures } from '../../../tools/be-mat.mjs';
import { corePkgOf, resolveTs, scanImports } from '../../../tools/lib/import-scan.mjs';

const goc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

test('bộ quét: import @bizcity/web-shell/<đường> (có hoặc không đuôi .js) ⇒ gói web-shell, đúng tên', () => {
  const r = mkdtempSync(path.join(tmpdir(), 'bm-ws-'));
  try {
    mkdirSync(path.join(r, 'src'));
    writeFileSync(path.join(r, 'src/a.tsx'), "import { DialogHost, type DialogRequest } from '@bizcity/web-shell/dialog-host';\nimport { createHttpCall } from '@bizcity/web-shell/action-client.js';\nimport { x } from '@bizcity/platform/core/actions';\n");
    const k = scanImports(r, ['src']).map((x) => `${x.pkg}/${x.sub}#${x.names.join(',')}`).sort();
    assert.deepEqual(k, ['platform/core/actions#x', 'web-shell/action-client#createHttpCall', 'web-shell/dialog-host#DialogHost,DialogRequest']);
    assert.equal(corePkgOf('@bizcity/contracts'), 'contracts', 'gói cũ giữ nguyên');
  } finally { rmSync(r, { recursive: true, force: true }); }
});

test('resolveTs tìm được tệp .tsx của web-shell', () => {
  assert.ok(resolveTs(path.join(goc, 'packages/web-shell/src/dialog-host'))?.endsWith('dialog-host.tsx'));
  assert.ok(resolveTs(path.join(goc, 'packages/platform/src/core/actions'))?.endsWith('actions.ts'));
});

test('ảnh bề mặt có tên web-shell; chữ ký đọc được từ dist khi đã build', (t) => {
  const snap = JSON.parse(readFileSync(path.join(goc, 'docs/trust/be-mat-cong-khai.json'), 'utf8'));
  const ws = snap.entries.filter((e) => e.key.startsWith('web-shell/'));
  assert.ok(ws.length > 0, 'chưa có tên web-shell nào');
  assert.ok(ws.some((e) => e.key === 'web-shell/dialog-host#confirmDialog'));
  if (!existsSync(path.join(goc, 'packages/web-shell/dist/dialog-host.d.ts'))) { t.skip('chưa build web-shell'); return; }
  const sig = signatures([{ pkg: 'web-shell', sub: 'dialog-host', name: 'confirmDialog' }]).get('web-shell/dialog-host#confirmDialog');
  assert.match(sig, /\(o: ConfirmOptions\): Promise<boolean>/);
});
