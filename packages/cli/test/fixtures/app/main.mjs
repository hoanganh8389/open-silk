// [2026-12-08 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 — fixture app process (production profile): the server the CLI talks to over HTTP.
import { createServer } from '@bizcity/server';
import { fileURLToPath } from 'node:url';
import { modules, migrations } from './modules.mjs';

// [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-AT-23 — test only: an F2 recipe for the same check, to prove high-risk fixes are plan-only (ADR-0015 D2)
if (process.env.CLI_FIXTURE_F2_RECIPE) {
  const { defineRepairRecipe } = await import('@bizcity/platform/inspect/repair');
  defineRepairRecipe({ id: 'fixture.modules.rewrite-settings', version: 1, owner: 'fixture', risk: 'F2', title: 'Rewrite module settings (fixture, high risk)',
    matchChecks: ['MODULES_CACHE_FRESH'], layer: 'L1', mutates: ['settings:tenant_modules'], permission: 'conformance:run',
    async apply() { throw new Error('an F2 recipe must never be applied by the runner'); } });
}
const server = await createServer({ modules, migrations, root: fileURLToPath(new URL('.', import.meta.url)), service: 'cli-fixture' });
await server.start({ port: Number(process.env.PORT), host: '127.0.0.1' });
console.log(`READY ${server.status().state}`);
const stop = async () => { await server.close(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
