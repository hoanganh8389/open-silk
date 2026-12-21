# Workspace: give each role its own desk

<!-- [2026-12-21 08:35 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) -->

You declare the business: which desk a role gets, where its figures come from, which duties are due and how each is checked. The core supplies the seat, the scope, the queue, the handover, the signature with its evidence, and the coverage report.

**Availability:** not in v0.9.8. It ships with the next core release. Until then use the locally packed files described in [Try it before the release](#try-it-before-the-release).

A complete app to copy from: [`templates/workspace-app`](../../templates/workspace-app/README.md). Why it works this way: [ADR-0024](../adr/ADR-0024-workspace-framework.md).

## 1. Turn it on

```js
import { createServer } from '@bizcity/server';
const server = await createServer({ modules, migrations, workspace: true });
```

The app must also supply two things only it knows, in a file of its own (see `wiring.mjs` in the sample):

- **the unit tree**, through the `MASTERDATA` port. A read error must reach the core as an error. Returning an empty tree instead turns "cannot tell" into "nothing here".
- **the staff list**, through `WORKSPACE_ROSTER`, if you want coverage. Without it, coverage says "not measured".

## 2. Declare a desk, its data and a duty

A module imports only `@bizcity/module-sdk`:

```js
import { defineDesk, defineDuty, defineWorkspaceSource, sql } from '@bizcity/module-sdk';

defineWorkspaceSource({
  key: 'store.day-sales',
  async load(c) {
    const { rows: [r] } = await sql`SELECT count(*)::int AS n, coalesce(sum(amount), 0)::text AS total FROM store_orders
      WHERE tenant_id = ${c.tenantId} AND business_date = ${c.businessDate} AND ${c.where({ branch: 'branch_id', warehouse: 'warehouse_id' })}`.execute(c.tx);
    return {
      figures: [{ key: 'total', labelKey: 'store:figure.total', value: r.total, unit: 'money' }],
      sources: [{ key: 'orders', state: 'unknown', asOf: c.now.toISOString(), expected: null, actual: r.n }],
    };
  },
});

defineDesk({
  key: 'store.lead', version: 1, titleKey: 'store:desk.lead', roles: ['lead'], places: ['branch'],
  blocks: [
    { key: 'queue', kind: 'queue', titleKey: 'store:block.queue', permission: 'store:read' },
    { key: 'sales', kind: 'figures', titleKey: 'store:block.sales', permission: 'store:read', source: 'store.day-sales' },
    { key: 'closing', kind: 'closing', titleKey: 'store:block.closing', permission: 'store:read', duty: 'store.close-day' },
  ],
});

defineDuty({
  type: 'store.close-day', ruleVersion: 1, titleKey: 'store:duty.day', seatRole: 'lead', permission: 'store:read', signPermission: 'store:sign',
  expected: async (c) => [{ place: { type: 'branch', id: '7' }, step: 'close' }],
  check: async (c, duty) => ({ result: 'pending', sources: [], madeBy: ['system'] }),
});
```

What each answer means:

| You return | The core does |
|---|---|
| `expected: null` in a source | shows "cannot tell whether sources are complete"; signing stays closed |
| `actual` below `expected` | "sources missing", whatever `state` you claim |
| `figures[].value: null` | "not known", never 0 |
| `expected()` of a duty returns `null` | coverage says "not measured" for that duty type |
| `madeBy: ['user:12']` | that person cannot sign, if the permission declares `separation: 'not_creator'` |
| `madeBy: []` with separation | nobody can sign: the maker is unknown. Return `['system']` when no person made it |

### When a day closes with something left

<!-- [2026-12-21 10:12 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024) -->

List the codes that may be carried in `carryForward`, and say who hears about delays in `escalateRole`:

```js
defineDuty({ /* … */ seatRole: 'lead', escalateRole: 'region', carryForward: ['SMALL-CASH-DIFF'] });
```

1. The signer calls `core.duty.carry` with the revision, a reason and a new due time. `to` names another receiving seat; without it, the duty's own seat receives.
2. Someone holding that seat takes the task with `core.duty.claim`.
3. The signer signs with `carryForward` and a reason. Without step 2, or after new figures, the answer is `WS-CARRY-NOT-ACCEPTED`.
4. The task stays open. Whoever took it closes it with `core.duty.settle`, which runs your `check` again. **Your check must stop reporting the code once the matter is resolved**, for example when the shortage has been booked.

Run three operations on a schedule: `core.duty.sync` (create the duties of the day), `core.duty.reevaluate` (late data) and `core.task.escalate` (delays). The workspace mounts all three. Overdue duties and remainders then move to the nearest unit above where someone holds `escalateRole`. Coverage lists `NO_ESCALATION` where nobody does.

Always filter with `c.where(...)` before you add up. Filtering the rows after a total has been computed leaks the total.

## 3. Limit your own lists, files and writes

A right held at one store does not open an action until the action says it understands seats:

```js
defineAction({ id: 'store.order.list', permission: 'store:read', seat: 'optional', /* … */
  async handler(ctx, input) {
    const { where } = await workspaceWhere(ctx, 'store:read', { branch: 'branch_id', warehouse: 'warehouse_id' });
    // use the same `where` for the total, the rows, the search and the file
  } });

defineAction({ id: 'store.order.create', permission: 'store:order-create', seat: 'required', /* … */
  async handler(ctx, input) {
    // take the place from the stored record, never from the request
    await ctx.seat.require('store:order-create', { type: 'store_order', branchId, warehouseId });
  } });
```

- `optional`: without the header, the read covers all live seats of the person, each row once. With it, only that seat.
- `required`: exactly one seat, in the header `x-bizcity-seat`.
- A declared handler that calls neither `ctx.seat.require` nor `workspaceWhere` fails and is rolled back.

## 4. Put it on screen

```tsx
import { ClosingCard, createWorkspaceSession, I18nProvider, WorkspaceDesk, workspaceLabels, WorkspaceStyles, workspaceTransport } from '@bizcity/web-shell';

const transport = workspaceTransport({}, { headers: () => ({ authorization: `Bearer ${token()}` }) });
const session = createWorkspaceSession(transport);
session.onWipe(() => myQueryCache.clear());   // your own cached business data
await session.setUser(userId);                // and session.setUser(null) at sign-out

<I18nProvider call={workspaceLabels(transport)}>
  <WorkspaceStyles />
  <WorkspaceDesk session={session} machine="till-1" onOpenDuty={openDuty} render={(block) => (block.key === 'orders' ? <OrdersView /> : undefined)} />
</I18nProvider>
```

When the seat, the person or the validity changes, the session clears the screen first, ends open requests, and drops any answer that still arrives. A card opened under the old seat closes and cannot send. Drafts kept on the server (`core.draft.*`) are not touched.

Read through `session.read(...)` and write through `session.handle().run(...)`. A request sent around the session is not protected.

## 5. Check your work

```bash
npx bizcity-workspace check modules.mjs wiring.mjs   # every desk, source and duty is usable; add --json for a machine
node --test                                          # your own tests, on a test database
```

`@bizcity/testing/workspace` exports `checkContract`, `checkWorkspace`, `addSeatRole`, `giveSeat` and `revokeSeat` for your tests. The fixtures are `WORKSPACE_FIXTURES`, from `@bizcity/module-sdk`. They cover complete, no right, empty scope, missing source and expired seat.

## Try it before the release

```bash
# in a checkout of open-silk on the branch that has this guide
pnpm install --frozen-lockfile && pnpm run build
node tools/dong-goi.mjs 0.9.8 /abs/path/tgz --goc file:/abs/path/tgz/

# in a copy of your app: point every @bizcity/* dependency at file:/abs/path/tgz/bizcity-<name>-0.9.8.tgz
pnpm install
```

The files still carry the number 0.9.8, because the number changes only in the release. Never put them in a lockfile you merge.

## Upgrade from 0.9.8

| | 0.9.8 | next release |
|---|---|---|
| Core migrations | up to 0027 | adds 0028 … 0034 |
| Existing actions and routes | — | unchanged; `core.task.*` may return `assignee: null` (ADR-0022) |
| Workspace routes | none | only with `workspace: true` |
| Roles and rights of a tenant | — | unchanged |

1. **Back up the database.** Rehearse on a copy first: `CREATE DATABASE app_copy TEMPLATE app` (nobody connected), or a restored dump.
2. Move all `@bizcity/*` packages to the same version, then `pnpm install`.
3. Run the app's migrate operation, then install modules.
4. Leave `workspace` off and compare the figures you already show. Then turn it on.
5. Run the checks in section 5.

**Going back**, from the lightest to the heaviest:

1. Turn `workspace` off. Data stays.
2. Return to the 0.9.8 packages on the upgraded database: the new tables and columns are additions, and the old server starts on them.
3. Undo migration 0034, then 0033, with the files of the same name in `packages/platform/db/migrations/down/`, and delete their rows from `schema_migrations`. **This deletes every duty, check run and signature.** Evidence in `audit_logs` stays.
4. Restore the backup.

`packages/server/test/wsf-1-workspace-app.test.mjs` runs all of this on databases made by the published 0.9.8 files.

## Connecting an app that already has desks and queues (L1-17)

For Open Kế toán. None of this is done by the core, and an app counts as connected only when its own team has checked it.

| Where in the app | What to do |
|---|---|
| Server start | mount the workspace actions; connect the `MASTERDATA` tree with regions, stores and warehouses, letting errors through |
| DM16 (organization) | stays the owner of the tree. Give each store its unit `path`, or a region cannot contain it |
| HT12 (roles by place) | stays the place to assign. Show coverage reasons there (`NO_SEAT`, `DESK_MISSING`, `NO_HOLDER`) and a desk preview (`DeskPreview`) |
| W01 (desk) | register one template per role; keep figures in the app as sources |
| `GET /api/v1/queue/mine` | keep it while people move over. Turn items that belong to a post into duties one group at a time, and do not show the same work in both lists |
| Branch limits (`branch_scope`) | compare results with the setting on and off before replacing a filter by `workspaceWhere`. A tenant with it off sees more today; do not change that silently |
| BL-14 (control figures) | declare each figure's source with its expected count, so "missing" and "0" differ |
| BL-25 (desks by role) | desk templates replace the list of cards per role |
| BL-30 (store day) | one duty per store and business date; the store calendar and the checks stay in the app, a region uses `dutyAsSource` |
| M09 (goods on the way) | two ends, two seats. The receiver's seat does not open the sender's side |
| Caches | key by `workspaceCacheKey(...)` from `@bizcity/platform/core/workspace/seats`, or clear them in `session.onWipe` |
