// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 09:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-30 — a customer extension starts the released runner with its own modules. Nothing of the core is copied here.
import { createServer } from '@bizcity/server';
import { fileURLToPath } from 'node:url';
import { modules, migrations } from './modules.mjs';

const server = await createServer({ modules, migrations, root: fileURLToPath(new URL('.', import.meta.url)), service: 'computer-shop-extension' });
await server.start({ port: Number(process.env.PORT ?? 4110), host: '127.0.0.1' });
console.log(`READY ${server.status().state}`);
const stop = async () => { await server.close(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
