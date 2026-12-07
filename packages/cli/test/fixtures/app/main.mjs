// [2026-12-08 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 — fixture app process (production profile): the server the CLI talks to over HTTP.
import { createServer } from '@bizcity/server';
import { fileURLToPath } from 'node:url';
import { modules, migrations } from './modules.mjs';

const server = await createServer({ modules, migrations, root: fileURLToPath(new URL('.', import.meta.url)), service: 'cli-fixture' });
await server.start({ port: Number(process.env.PORT), host: '127.0.0.1' });
console.log(`READY ${server.status().state}`);
const stop = async () => { await server.close(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
