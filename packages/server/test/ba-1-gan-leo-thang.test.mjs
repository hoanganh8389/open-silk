// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// BA-1 (ADR-0024 amendment 1, L-229) — `workspace: true` mounts the escalation run; an app that already mounted it keeps its own and still starts.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

await csdlMoi('oc_t_ba1srv');
process.env.LOG_LEVEL = 'error';
const S = await import('../dist/index.js');
const { taskEscalateAction } = await import('@bizcity/platform/entity/collab');
const open = [];
after(async () => { for (const s of open) await s.close().catch(() => {}); });
const mounted = async (opts) => { const s = await S.createServer({ profile: 'dev', logger: false, tracing: false, ...opts }); open.push(s); return s.app.hasRoute({ method: 'POST', url: '/api/v1/tasks/escalate' }); };

test('escalation is reachable with the workspace, once, and absent without it', { skip }, async () => {
  assert.equal(await mounted({ workspace: true }), true);
  assert.equal(await mounted({ workspace: true, actions: [taskEscalateAction] }), true, 'the app mounted it too: no duplicate route');
  assert.equal(await mounted({}), false);
});
