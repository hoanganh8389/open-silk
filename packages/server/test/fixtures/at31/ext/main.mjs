// [2026-12-08 02:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-31 — start with the lock: any drift (core, Distribution, module) ⇒ production refuses, with the reason.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from '@bizcity/server';
import { modules, migrations, distribution } from './modules.mjs';

const lock = JSON.parse(readFileSync(new URL('./bizcity.lock.json', import.meta.url), 'utf8'));
let server;
try {
  server = await createServer({ modules, migrations, distribution, lock, root: fileURLToPath(new URL('.', import.meta.url)), service: 'demo-shop-ext' });
} catch (e) {
  console.log(`REFUSED ${JSON.stringify({ code: e.code ?? null, details: e.details ?? [String(e.message)] })}`);
  process.exit(1);
}
await server.start({ port: Number(process.env.PORT ?? 4120), host: '127.0.0.1' });
console.log(`READY ${server.status().state}`);
const stop = async () => { await server.close(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
