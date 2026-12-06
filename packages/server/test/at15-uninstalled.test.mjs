// [2026-12-07 03:50 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-15 Q-UAR-7 — module ĐÃ GỠ (uninstallModules) còn trong mã: @bizcity/server production vẫn khởi động,
//   không nạp module (status 'uninstalled'), API của nó không gắn, mọi mặt ẩn nó (L-179); cài lại ⇒ nạp lại.
//   Mỗi bước một tiến trình con (fixtures/at15-boot.mjs): server.close() huỷ pool CSDL của tiến trình.
//   Kiểm (2026-12-07), trước bản sửa L-180: module không khai `dir` được nạp dù sổ ghi 'disabled' (server chỉ xét trạng thái qua decideLoad khi có `dir`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_at15_server');
const BOOT = fileURLToPath(new URL('./fixtures/at15-boot.mjs', import.meta.url));
function step(op) {
  const r = spawnSync(process.execPath, [BOOT], { env: { ...process.env, DATABASE_URL: url, AT15_OP: op }, encoding: 'utf8', timeout: 150_000 }); // như AT-09: dưới tải pnpm test một tiến trình có lúc > 60 s
  const line = r.stdout.split('\n').find((l) => l.startsWith('JSON '));
  assert.ok(line && r.stdout.includes('END'), `bước ${op} không xong (mã ${r.status}): ${(r.stdout + r.stderr).slice(-1200)}`);
  return JSON.parse(line.slice(5));
}

test('AT-15 module đã gỡ: production khởi động, không nạp, route không gắn (đường /api/v1 lạ ⇒ 401 trước 404); cài lại ⇒ nạp lại', { skip, timeout: 900_000 }, () => {
  assert.deepEqual(step('install').installed, ['unx']);
  assert.deepEqual(step('boot'), { state: 'loaded', mounted: true, route: 200, modules: 'pass' });
  assert.deepEqual(step('uninstall').uninstalled, ['unx']);
  assert.deepEqual(step('boot'), { state: 'uninstalled', mounted: false, route: 401, modules: 'pass' }, 'gỡ là ý định của bản cài: không phải lỗi, không nạp');
  assert.deepEqual(step('install').reinstalled, ['unx']);
  assert.deepEqual(step('boot'), { state: 'loaded', mounted: true, route: 200, modules: 'pass' });
});
