// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 11:50 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-01 — the whole bootstrap of an app on the released core. No copy of the core, no Fastify setup.
import { createServer } from '@bizcity/server';
import { fileURLToPath } from 'node:url';
import { modules, migrations } from './modules.mjs';

// [2026-12-10 09:17 PM Johnny Chu - Chu Hoàng Anh] L-182 — a UAR error (wrong configuration, module plan…) prints one line + the fix, no stack trace
const uarExit = (e) => { if (e?.name !== 'UarError') throw e; console.error(e.message + (e.remedy ? `\n  ${e.remedy}` : '')); process.exit(1); };
const server = await createServer({
  modules,
  migrations,
  root: fileURLToPath(new URL('.', import.meta.url)), // module code must live inside this folder (UAR-AT-05)
  service: 'tarball-app',
}).catch(uarExit);
await server.start({ port: Number(process.env.PORT ?? 4100), host: '127.0.0.1' }).catch(uarExit);
console.log(`READY ${server.status().state}`);
const stop = async () => { await server.close(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
