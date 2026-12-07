// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-04 06:40 PM Johnny Chu - Chu Hoàng Anh] TPL-0.1 — ONE place that finds the OpenSilk core (bizcity_template@1 TPL-5): no file of this app
//   climbs out of its own folder with "../../packages/…" any more, so the folder can be copied anywhere as a template and still run.
/**
 * Where the core is (first match wins):
 *   1. OPENSILK_CORE=<folder of an open-silk checkout>   (an app created outside the repo)
 *   2. the nearest parent folder holding packages/platform/package.json   (an app inside the repo, e.g. examples/<name>)
 * Not found ⇒ a clear error with the remedy, before anything else loads.
 *
 *   import { core, fromCore, coreRoot } from './core.mjs';
 *   const { runAction } = await import(core('platform/dist/core/actions.js'));   // a built core package file
 *   const pg = (await fromCore('pg')).default;                                    // a dependency, resolved exactly as the core resolves it
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const marker = (dir) => existsSync(path.join(dir, 'packages', 'platform', 'package.json'));
function findCore() {
  const env = process.env.OPENSILK_CORE?.trim();
  if (env) {
    const dir = path.resolve(env);
    if (!marker(dir)) throw new Error(`OPENSILK_CORE=${env} is not an open-silk checkout (no packages/platform/package.json). Point it at the folder you cloned open-silk into.`);
    return dir;
  }
  for (let dir = path.dirname(fileURLToPath(import.meta.url)); ; dir = path.dirname(dir)) {
    if (marker(dir)) return dir;
    if (path.dirname(dir) === dir) break;
  }
  throw new Error('OpenSilk core not found: this app is not inside an open-silk checkout. Set OPENSILK_CORE=<folder of your open-silk clone> (built with pnpm install && pnpm run build).');
}

/** Folder of the open-silk checkout this app runs on. Not found ⇒ one line with the remedy (no stack trace), exit code 2. */
export const coreRoot = (() => {
  try { return findCore(); } catch (e) { process.stderr.write(`✗ ${e.message}\n`); process.exit(2); }
})();
/** file: URL of a file under packages/ of the core, e.g. core('platform/dist/core/actions.js'). */
export const core = (rel) => pathToFileURL(path.join(coreRoot, 'packages', rel)).href;
/** Import a dependency (pg, zod, kysely, fastify…) exactly as @bizcity/platform resolves it, so the app and the core share one copy. */
const req = createRequire(path.join(coreRoot, 'packages', 'platform', 'package.json'));
export const fromCore = (name) => import(pathToFileURL(req.resolve(name)).href);
