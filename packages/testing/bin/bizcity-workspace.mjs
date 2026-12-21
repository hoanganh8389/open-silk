#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 07:48 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — contract check in one command, no database:
//   bizcity-workspace check <file importing the app's modules> [more files] [--json]     exit 0 ok · 1 errors · 2 usage
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkWorkspace } from '../dist/workspace/index.js';

const args = process.argv.slice(2), json = args.includes('--json'), [cmd, ...files] = args.filter((a) => a !== '--json');
if (cmd !== 'check' || !files.length) { console.error('usage: bizcity-workspace check <file importing the modules of the app> [--json]'); process.exit(2); }
const permissions = [];
for (const f of files) {
  const m = await import(pathToFileURL(path.resolve(f)).href);
  for (const x of [m.modules, m.default].flat()) for (const p of x?.manifest?.permissions ?? []) permissions.push(p.key);
}
const r = await checkWorkspace({ permissions });
if (json) console.log(JSON.stringify(r, null, 2));
else {
  for (const f of [...r.errors, ...r.notes]) console.log(`${f.level.toUpperCase()} ${f.code} ${f.where}: ${f.message}`);
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  contract vectors ${r.checked.vectors}, desks ${r.checked.desks}, sources ${r.checked.sources}, duties ${r.checked.duties}, errors ${r.errors.length}, notes ${r.notes.length}`);
}
process.exit(r.ok ? 0 : 1);
