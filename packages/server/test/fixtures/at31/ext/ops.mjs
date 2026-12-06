// [2026-12-08 02:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-31 — deploy-time steps: migrate, install, lock (= opensilk plan: pins core, Distribution and module versions in bizcity.lock.json).
import { readFileSync, writeFileSync } from 'node:fs';
import { migrate, installModules, computeLock } from '@bizcity/server';
import { modules, migrations, distribution } from './modules.mjs';

const op = process.argv[2];
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
if (op === 'migrate') console.log(`APPLIED ${(await migrate({ migrations, log: () => {} })).length}`);
else if (op === 'install') {
  const r = await installModules(modules, { by: 'deploy', policy: 'production' });
  if (r.errors.length) { console.error(r.errors.join('\n')); process.exit(1); }
  console.log(`INSTALLED ${JSON.stringify({ installed: r.installed, upgraded: r.upgraded, unchanged: r.unchanged })}`);
} else if (op === 'lock') {
  const lock = await computeLock({ app: { id: pkg.name, version: pkg.version }, modules, migrations, distribution });
  writeFileSync(new URL('./bizcity.lock.json', import.meta.url), JSON.stringify(lock, null, 2) + '\n');
  console.log(`LOCKED ${lock.digest}`);
} else { console.error('usage: node ops.mjs migrate|install|lock'); process.exit(2); }
process.exit(0);
