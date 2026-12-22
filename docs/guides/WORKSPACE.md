# Workspace: give each role its own desk

<!-- [2026-12-21 08:35 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) -->

You declare the business: which desk a role gets, where its figures come from, which duties are due and how each is checked. The core supplies the seat, the scope, the queue, the handover, the signature with its evidence, and the coverage report.

<!-- [2026-12-21 09:31 PM Johnny Chu - Chu Hoàng Anh] WSF-1 — released in 0.9.9 -->
**Availability:** core 0.9.9 and later.

A complete app to copy from: [`templates/workspace-app`](../../templates/workspace-app/README.md). Why it works this way: [ADR-0024](../adr/ADR-0024-workspace-framework.md).

## 1. Turn it on

```js
import { createServer } from '@bizcity/server';
const server = await createServer({ modules, migrations, workspace: true });
```

The app must also supply what only it knows, in a file of its own (see `wiring.mjs` in the sample):

- **the unit tree**, through the `MASTERDATA` port. A read error must reach the core as an error. Returning an empty tree instead turns "cannot tell" into "nothing here".
- **the staff list**, through `WORKSPACE_ROSTER`, if you want coverage. Without it, coverage says "not measured".
- **the store calendar**, through `WORKSPACE_CALENDAR`, if any store closes its day after midnight or sits in another time zone (see below).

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

### How many places closed today

<!-- [2026-12-22 08:04 PM Johnny Chu - Chu Hoàng Anh] BA-C6 (ADR-0024) -->

Needs the release after 0.9.9. One read per duty type, with the seat of the person asking:

```
GET /api/v1/workspace/day?type=store.close-day&seat=<seat>&businessDate=2026-12-21
```

| Field | Meaning |
|---|---|
| `expected` | places in your `expected` for that day that this seat can see |
| `counts` | `clean`, `carried` (signed, somebody took the rest), `blocked`, `waiting` (ready to sign), `recheck`, `unknown` (never created) |
| `followUp` / `notEffective` | expected − clean / expected − clean − carried |
| `excluded` | places your schedule marked `off`, with the reason |
| `unexpected` | duties of that day that your schedule no longer lists |
| `measured: false` + `why` | no count: show the reason, never 0 |

To leave a place out for a day, return it from `expected` with a reason: `{ place, step: 'close', off: 'closed for Tết' }`. Leaving it out silently makes it disappear from the count.

### The confirmation code of a closing

<!-- [2026-12-22 08:42 PM Johnny Chu - Chu Hoàng Anh] BA-C7 (ADR-0024) -->

Needs the release after 0.9.9. Every signature and every reopening has a confirmation code: the evidence receipt of that write. The signer gets it in `meta.receipt`; `core.duty.get` shows it on each decision as `receipt: {evidenceId, hash, at}`. The closing card shows "Mã xác nhận #<evidence>·<first 12 characters of the hash>", with the full hash on hover.

To check a code, read the evidence: `GET /api/v1/evidence/<evidenceId>`. The `hash` must equal the code, and `verify.hashValid` must be true. Its notes say what was confirmed: decision, revision, `inputHash` of the check, seat and person.

A decision the system marked ("data changed after signing") has no code. The code is a hash in the evidence chain; do not call it a digital signature.

### One account, one person

<!-- [2026-12-22 01:21 PM Johnny Chu - Chu Hoàng Anh] BA-C5 (ADR-0024) -->

Needs the release after 0.9.9. Your staff list (`WORKSPACE_ROSTER`) is also how the core knows who signs. Keep each account on one person at a time:

- Two people with the same `userId` cannot sign, reopen, hand on a remainder or close it (`WS-PERSON-AMBIGUOUS`). Coverage shows both as `PERSON_AMBIGUOUS`. Fix the link in your list; nothing else needs to change.
- These steps write `notes.person` into their evidence: `{ state: 'one', ref }`, or `none` / `unknown` / `not_connected` with `ref: null`.
- Return only the links in force now. An ended link left in the list counts.

### When a store's day does not end at midnight

<!-- [2026-12-21 11:27 PM Johnny Chu - Chu Hoàng Anh] BA-C4 (ADR-0024) -->

Needs the release after 0.9.9. Give each place its time zone and cut-off:

```js
import { WORKSPACE_CALENDAR } from '@bizcity/platform/core/workspace/calendar';
providePort(WORKSPACE_CALENDAR, ({ tx, tenantId }) => ({
  // same order as asked; `at` = the moment in question; null = cannot tell
  rules: async (places, at) => places.map((p) => settingsInForce(p, at)),   // { timeZone: 'Asia/Ho_Chi_Minh', cutoff: '04:00', version: '3' }
}));
```

With a cut-off of 04:00, a sale at 02:00 on the 22nd belongs to the 21st.

| | With the port | Without it |
|---|---|---|
| Day of a desk or block when none is asked for | the day of the chosen seat's place | Vietnam, from 00:00 |
| Due time of a duty without `dueAt` | the end of that day at its place | the date only |
| The port fails or returns `null` | blocks say `WS-CALENDAR-UNAVAILABLE`; `core.duty.sync` counts `withoutCalendar` | — |

- Stamp your own records with the same rule: `await placeDay(ctx.data.tx, ctx.tenant.id, { type: 'branch', id }, happenedAt)`. Pass the time of the event, not the time it arrived.
- Keep the history of the setting, and answer for `at`. Let a new cut-off begin with a new business day, otherwise two days overlap.
- A changed cut-off never moves a due time already given or a day already signed.
- Answer for `tenant` and `org_unit` too: people with those seats open a desk as well.
- On your schedule, name the day: `core.duty.sync` ahead for the coming day, `core.duty.reevaluate` for the day before as well as the current one.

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

Everything in this section needs the release after 0.9.9: 0.9.9 signs with `carryForward` without a taker and has no `escalateRole`.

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

## Upgrade from 0.9.8

| | 0.9.8 | 0.9.9 |
|---|---|---|
| Core migrations | up to 0027 | adds 0028 … 0033 (0034 comes with the release after 0.9.9) |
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
3. Undo migration 0034 (if applied), then 0033, with the files of the same name in `packages/platform/db/migrations/down/`, and delete their rows from `schema_migrations`. **This deletes every duty, check run and signature.** Evidence in `audit_logs` stays.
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
| BL-30 (store day) | one duty per store and business date; the cut-off setting and the checks stay in the app and reach the core through `WORKSPACE_CALENDAR` and `check`, a region uses `dutyAsSource` |
| M09 (goods on the way) | two ends, two seats. The receiver's seat does not open the sender's side |
| Caches | key by `workspaceCacheKey(...)` from `@bizcity/platform/core/workspace/seats`, or clear them in `session.onWipe` |
