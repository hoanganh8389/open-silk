// [2026-12-11 05:49 PM Johnny Chu - Chu Hoàng Anh] T09-NO — khoá hành vi loadEnv sau khi tách hai nhóm luật (bản thật, SITE_MODE=multi): cùng câu báo, cùng thứ tự kiểm.
// Mỗi ca chạy một tiến trình con mới (env nạp một lần mỗi tiến trình) rồi gọi assertEnv().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const ENV_URL = new URL('../dist/config/env.js', import.meta.url).href;
const BASE = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: 'postgres://u:p@localhost:5432/app', NODE_ENV: 'development', JWT_SECRET: 'khoa-rieng-0123456789abcdef-0123456789' };

function chay(extra) {
  const code = `import(${JSON.stringify(ENV_URL)}).then((m) => { m.assertEnv(); console.log('OK'); }).catch((e) => { console.log('LOI ' + e.message); });`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...BASE, ...extra }, encoding: 'utf8' });
  return (r.stdout ?? '').trim();
}

test('máy dev, cấu hình đúng ⇒ qua', () => {
  assert.equal(chay({}), 'OK');
});

test('bản thật với khoá JWT mặc định ⇒ dừng, nêu JWT_SECRET', () => {
  const out = chay({ NODE_ENV: 'production', JWT_SECRET: 'dev-secret-abcdefghijklmnopqrstuvwxyz' });
  assert.match(out, /^LOI .*JWT_SECRET đang dùng giá trị mặc định/);
});

test('khoá JWT mặc định được kiểm TRƯỚC luật SITE_MODE (thứ tự cũ)', () => {
  const out = chay({ NODE_ENV: 'production', JWT_SECRET: 'dev-secret-abcdefghijklmnopqrstuvwxyz', SITE_MODE: 'multi' });
  assert.match(out, /JWT_SECRET/);
});

test('SITE_MODE=multi: DATABASE_URL trỏ vào database mẫu ⇒ dừng', () => {
  const out = chay({ SITE_MODE: 'multi', SITE_TEMPLATE_DB: 'app', CONTROL_DATABASE_URL: 'postgres://u:p@localhost:5432/ctl' });
  assert.match(out, /^LOI .*không được trỏ vào database mẫu SITE_TEMPLATE_DB/);
});

test('SITE_MODE=multi thiếu CONTROL_DATABASE_URL ⇒ dừng', () => {
  const out = chay({ SITE_MODE: 'multi' });
  assert.match(out, /^LOI .*SITE_MODE=multi cần CONTROL_DATABASE_URL/);
});

test('SITE_MODE=multi đủ cấu hình ⇒ qua', () => {
  assert.equal(chay({ SITE_MODE: 'multi', CONTROL_DATABASE_URL: 'postgres://u:p@localhost:5432/ctl' }), 'OK');
});

test('bản thật cấm INSPECTOR=dev', () => {
  const out = chay({ NODE_ENV: 'production', INSPECTOR: 'dev' });
  assert.match(out, /^LOI .*INSPECTOR=dev bị cấm ở bản thật/);
});

test('bản thật cấm BIZCITY_DEV_MODULES', () => {
  const out = chay({ NODE_ENV: 'production', BIZCITY_DEV_MODULES: 'true' });
  assert.match(out, /^LOI .*BIZCITY_DEV_MODULES=true bị cấm ở bản thật/);
});

test('bản thật không đặt INSPECTOR ⇒ tắt, qua', () => {
  assert.equal(chay({ NODE_ENV: 'production' }), 'OK');
});
