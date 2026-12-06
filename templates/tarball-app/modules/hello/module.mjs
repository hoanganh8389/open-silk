// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 11:50 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-01 — a module imports only the public SDK (@bizcity/module-sdk), never @bizcity/platform.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineModule, defineAction, z } from '@bizcity/module-sdk';

const manifest = JSON.parse(readFileSync(new URL('./bizcity.module.json', import.meta.url), 'utf8'));
const ping = defineAction({
  id: 'hello.ping.get', title: 'Ping', permission: 'public', effect: 'read', idempotency: 'natural',
  input: z.object({}), output: z.object({ ok: z.boolean(), module: z.string() }),
  expose: { http: { method: 'GET', path: '/api/v1/hello/ping' } },
  async handler() { return { ok: true, module: manifest.key }; },
});
// `dir` = the folder whose code hash is recorded at install and checked at start
export default { ...defineModule({ manifest, actions: [ping] }), dir: fileURLToPath(new URL('.', import.meta.url)) };
