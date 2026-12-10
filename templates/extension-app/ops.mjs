// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 09:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-30 — deploy-time steps of the extension (the runner never does these at start).
//   node ops.mjs migrate   → core migrations, then this repository's own (schema mod_computer_specs)
//   node ops.mjs install   → record the extension's modules in module_registry
import { migrate, installModules } from '@bizcity/server';
import { modules, migrations } from './modules.mjs';

const op = process.argv[2];
// [2026-12-10 09:17 PM Johnny Chu - Chu Hoàng Anh] L-182 — a UAR error (wrong configuration, module plan…) prints one line + the fix, no stack trace
const uarExit = (e) => { if (e?.name !== 'UarError') throw e; console.error(e.message + (e.remedy ? `\n  ${e.remedy}` : '')); process.exit(1); };
try {
  if (op === 'migrate') console.log(`APPLIED ${(await migrate({ migrations, log: () => {} })).length}`);
  else if (op === 'install') {
    const r = await installModules(modules, { by: process.env.INSTALLED_BY ?? 'deploy', policy: 'production' });
    if (r.errors.length) { console.error(r.errors.join('\n')); process.exit(1); }
    console.log(`INSTALLED ${JSON.stringify({ installed: r.installed, unchanged: r.unchanged })}`);
  } else { console.error('usage: node ops.mjs migrate|install'); process.exit(2); }
} catch (e) { uarExit(e); }
process.exit(0);
