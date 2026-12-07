// [2026-12-08 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 — fixture module: one public read action; imports only the public SDK.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineModule, defineAction, z } from '@bizcity/module-sdk';

const manifest = JSON.parse(readFileSync(new URL('./bizcity.module.json', import.meta.url), 'utf8'));
const ping = defineAction({
  id: 'greet.ping.get', title: 'Ping', permission: 'public', effect: 'read', idempotency: 'natural',
  input: z.object({}), output: z.object({ ok: z.boolean(), module: z.string() }),
  expose: { http: { method: 'GET', path: '/api/v1/greet/ping' } },
  async handler() { return { ok: true, module: manifest.key }; },
});
export default { ...defineModule({ manifest, requires: { modules: { hello: '^1.0.0' } }, actions: [ping] }), dir: fileURLToPath(new URL('.', import.meta.url)) };
