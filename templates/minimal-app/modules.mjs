// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-04 08:18 PM Johnny Chu - Chu Hoàng Anh] DX-LOADER — drop-in modules of this app, through the ONE shared dev loader (@bizcity/module-sdk/dev-loader,
//   PHASE-005 · 50 §7): this file only picks the drop folder and the lock file. Lifecycle (spec §5.1: drop-in is a developer experience, not permission for
//   unknown code to run): drop a folder into modules/<key>/ → run.mjs modules discover (files only) → run.mjs modules install <key> --by "<name>" (one lock
//   entry: version + code hash) → restart: hash re-checked BEFORE import, mismatch ⇒ that module skipped, the app runs. Refused when NODE_ENV=production.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { core } from './core.mjs';
const { createDropInLoader } = await import(core('module-sdk/dist/dev-loader.js'));

const here = path.dirname(fileURLToPath(import.meta.url));
// tests: a temporary drop folder + lock (MN_MODULES_DIR / MN_MODULES_LOCK); the committed files stay untouched
export const loader = createDropInLoader({
  dir: process.env.MN_MODULES_DIR ?? path.join(here, 'modules'),
  lockFile: process.env.MN_MODULES_LOCK ?? path.join(here, 'modules.lock.json'),
});
export const loadLockedModules = (opts) => loader.load(opts);
