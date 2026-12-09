// [2026-12-08 11:48 PM Johnny Chu - Chu Hoàng Anh] S006-I5-4 — Bàn soi bật mặc định trên máy phát triển; test / production giữ tắt; đặt rõ thì giữ nguyên
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ??= 'postgres://x@localhost/x';
process.env.NODE_ENV = 'test';
const { resolveInspectorMode } = await import('../dist/config/env.js');

test('không đặt INSPECTOR: development ⇒ dev; test / production ⇒ tắt', () => {
  assert.equal(resolveInspectorMode('', 'development'), 'dev');
  assert.equal(resolveInspectorMode('', 'test'), '');
  assert.equal(resolveInspectorMode('', 'production'), '');
});

test('đặt rõ thì giữ nguyên: off tắt được trên máy dev; sampled cho bản thật', () => {
  assert.equal(resolveInspectorMode('off', 'development'), 'off');
  assert.equal(resolveInspectorMode('sampled', 'production'), 'sampled');
  assert.equal(resolveInspectorMode('dev', 'development'), 'dev');
});
