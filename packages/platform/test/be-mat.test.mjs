// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// TE-1 đợt 10 (T01): so bề mặt công khai — MẤT / ĐỔI / CHƯA KHAI / app dùng tên lõi không còn; bộ quét import chung.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { compare, fp, usage } from '../../../tools/be-mat.mjs';
import { scanImports } from '../../../tools/lib/import-scan.mjs';

const snap = { entries: [{ key: 'platform/a#f', sig: '(x: number) => void', fp: fp('(x: number) => void') }, { key: 'platform/a#g', sig: 'string', fp: fp('string') }] };
const used = (keys) => new Map(keys.map((k) => [k, { usedBy: new Set(['examples']) }]));

test('be-mat: không đổi gì ⇒ sạch', () => {
  const now = new Map([['platform/a#f', '(x: number) => void'], ['platform/a#g', 'string']]);
  const r = compare(snap, now, used(['platform/a#f']));
  assert.deepEqual([r.lost, r.changed, r.undeclared, r.appMissing], [[], [], [], []]);
});
test('be-mat: tên mất ⇒ MẤT; chữ ký khác ⇒ ĐỔI', () => {
  const now = new Map([['platform/a#f', '(x: string) => void']]);
  const r = compare(snap, now, used([]));
  assert.deepEqual(r.lost, ['platform/a#g']);
  assert.equal(r.changed.length, 1);
  assert.equal(r.changed[0].key, 'platform/a#f');
});
test('be-mat: app dùng tên còn mà chưa khai ⇒ CHƯA KHAI; tên lõi không còn và chưa từng khai ⇒ báo riêng (appMissing)', () => {
  const now = new Map([['platform/a#f', '(x: number) => void'], ['platform/a#g', 'string'], ['platform/b#h', 'number']]);
  const r = compare(snap, now, used(['platform/b#h', 'platform/c#gone']));
  assert.deepEqual(r.undeclared, ['platform/b#h']);
  assert.deepEqual(r.appMissing, ['platform/c#gone']);
});
test('import-scan: bắt import thường và dạng core(\'<gói>/dist/<đường>.js\'', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'bm-'));
  mkdirSync(path.join(root, 'apps'));
  writeFileSync(path.join(root, 'apps/x.mjs'), "import { a, type B as C } from '@bizcity/platform/core/actions';\nconst { d, e: f } = await import(core('platform/dist/db/migrate.js'));\n");
  const got = scanImports(root, ['apps']);
  assert.deepEqual(got.map((x) => [x.pkg, x.sub, x.names.join(',')]), [['platform', 'core/actions', 'a,B'], ['platform', 'db/migrate', 'd,e']]);
  assert.equal(usage([{ app: 'x', root, dirs: ['apps'] }]).size, 4);
});
// [2026-12-10 09:16 PM Johnny Chu - Chu Hoàng Anh] L-167 — chặn tái phát: `@ketoan/contracts` là gói của app, không phải gói lõi
test('import-scan: @ketoan/contracts (gói của app) không bị coi là gói lõi', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'bm-'));
  mkdirSync(path.join(root, 'apps'));
  writeFileSync(path.join(root, 'apps/x.mjs'), "import { returnsAtOpening } from '@ketoan/contracts';\nimport { a } from '@bizcity/contracts';\n");
  const got = scanImports(root, ['apps']);
  assert.deepEqual(got.map((x) => x.spec), ['@bizcity/contracts']); // chỉ gói lõi; @ketoan/contracts bị bỏ qua
});
