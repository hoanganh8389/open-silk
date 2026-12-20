# ADR-0022 — A task can be given to a seat (role at a scope)

<!-- [2026-12-20 11:31 PM Johnny Chu - Chu Hoàng Anh] L1-07 (lane 1, B-lite Δ4) -->

**Status:** Proposed. It implements the B-lite design the owner approved on 2026-12-18; the two reading rules marked *(owner to confirm)* are new.
**Lane:** lane 1 (L1-07). The request is in [LANES §6](../phases/LANES.md), 2026-12-19.

## Context

`entity_tasks` named one person. Store work is addressed to a post ("the storekeeper of branch 7"), and the person behind the post changes by shift, leave or delegation. B-lite rules out a position table for now.

## Decision

1. A task has **either** a person (`assignee`) **or** a seat (`seat = { role, scope }`), never both. `role` is a registered system role or `tenant:<id>`; `scope` is `tenant`, `branch`, `warehouse` or `org_unit`. Core migration 0030; `dueAt` adds an hourly due time.
2. Who holds a seat is **computed when read** from role assignments: active role, inside its time window, not revoked, purpose `operate` or `approve`, and a scope that contains the seat. Nothing is copied onto the task, so a change of holder moves the open and past tasks with it.
3. A holder of the same role at a **wider** scope (branch for a warehouse, org unit, whole tenant) also holds the seat, as the authorization engine already reads scopes. *(owner to confirm)*
4. A seat at scope `tenant` is held only by tenant-wide assignments. *(owner to confirm)*
5. A seat the app's master data cannot locate is held by nobody.
6. Holders at creation time are notified (at most 50). A later holder sees the task in "My tasks" but gets no notification.

## Consequences

- `core.task.*` output: `assignee` can be `null`; new `seat` and `dueAt`. Screens that print `assignee` must handle it.
- "My tasks" reads up to 1,000 open seat tasks of the tenant and filters them per request. A larger backlog needs a stored index of seats; measure first.
- A positions table is reopened only if the P5 pilot shows more than 20% of tasks landing on seats held by two or more people at once.
- Escalation of overdue tasks up the unit tree is L1-08.
- Rolling back migration 0030 deletes tasks given to seats.
