// [2026-12-25 10:40 PM Johnny Chu - Chu Hoàng Anh] I723 — module khai thực thể / màn / loại chứng từ chỉ cần import @bizcity/module-sdk (#723, open-kiot P1-11, SC-STD-7).
// Hai phép kiểm: (1) SDK xuất ĐÚNG hàm của Platform (cùng tham chiếu, chỉ re-export); (2) một module mẫu chỉ import SDK qua được tsc --strict.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SDK = await import('../../module-sdk/dist/index.js');
const Entity = await import('../dist/entity/entity.js');
const Screen = await import('../dist/entity/screen.js');
const Spine = await import('../dist/core/document-spine.js');
const Auth = await import('../dist/core/auth.js');

test('SDK xuất defineEntity, field, defineScreen, defineDocumentType, registerDocumentType — đúng hàm của Platform', () => {
  assert.equal(SDK.defineEntity, Entity.defineEntity);
  assert.equal(SDK.field, Entity.field);
  assert.equal(SDK.defineScreen, Screen.defineScreen);
  assert.equal(SDK.defineDocumentType, Spine.defineDocumentType);
  assert.equal(SDK.registerDocumentType, Auth.registerDocumentType);
});

test('module mẫu chỉ import @bizcity/module-sdk: khai thực thể, màn, loại chứng từ qua tsc --strict', () => {
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  const dir = mkdtempSync(path.join(here, '.tmp-i723-'));
  try {
    const sdk = path.relative(dir, path.join(here, '../../module-sdk/dist/index.js')).split(path.sep).join('/');
    writeFileSync(path.join(dir, 'module.ts'), `
import { defineEntity, field, defineScreen, defineDocumentType, registerDocumentType, type EntityDef, type ScreenDef, type DocumentTypeDef, type DocumentOp } from '${sdk}';
export const quay: EntityDef = defineEntity({
  key: 'quay.quay', label: 'Quầy', class: 'config', storage: { table: 'quay' },
  permissions: { read: 'documents:read', write: 'documents:write' },
  fields: { code: field.code('Mã', { upper: true, unique: true }), name: field.text('Tên') },
});
export const manQuay: ScreenDef = defineScreen({ entity: 'quay.quay', views: ['list', 'form'] });
export const loaiDon: DocumentTypeDef = defineDocumentType({ type: 'ban-hang.don', label: 'Đơn bán', mirror: { statuses: { moi: 'draft', xong: 'done' } } });
const ops: Partial<Record<DocumentOp, string>> = { read: 'documents:read', create: 'documents:write' };
registerDocumentType('ban-hang.don', ops);
// @ts-expect-error — field.code đòi nhãn là chuỗi: kiểu đi qua SDK chứ không phải any
field.code(1);
`);
    writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true, noEmit: true, module: 'NodeNext', moduleResolution: 'NodeNext', target: 'ES2022', skipLibCheck: true }, files: ['module.ts'] }));
    const r = spawnSync(process.execPath, [tsc, '-p', path.join(dir, 'tsconfig.json')], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
