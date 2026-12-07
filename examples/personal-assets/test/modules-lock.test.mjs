// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] L-194 — the committed modules.lock.json must match the committed module code. The loader re-checks the hash
//   before import and SKIPS a module whose code changed (by design: DX-LOADER). So editing a module in git without re-locking silently drops it from the
//   running app: L-188 edited modules/insurance/module.mjs, the module stopped loading, and DT-UI-2 (`module.insurance` in core.trust.summary) failed on main.
//   No database: this is a file check, it runs everywhere and fails fast with the command that fixes it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { core } from '../core.mjs'; // TPL-5: the core is located by core.mjs
const { hashModuleDir } = await import(core('platform/dist/core/module-registry.js'));

const app = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('L-194 every module in the committed modules.lock.json has the code hash of the committed module folder', () => {
  const lock = JSON.parse(readFileSync(path.join(app, 'modules.lock.json'), 'utf8'));
  assert.ok(lock.modules.length > 0, 'the example ships at least one locked module');
  const stale = lock.modules
    .map((e) => ({ key: e.key, locked: e.hash, now: hashModuleDir(path.join(app, 'modules', e.dir)) }))
    .filter((m) => m.now !== m.locked);
  assert.deepEqual(stale, [], stale.map((m) => `module ${m.key}: code ${m.now.slice(7, 19)} ≠ lock ${m.locked.slice(7, 19)} — review the change, then run: node examples/personal-assets/run.mjs modules install ${m.key} --by "<name>"`).join('\n'));
});
