# ADR-0021 — Chain authorization: delegation by the hour, separation of duty, approval limits, evidence of authority

<!-- [2026-12-20 07:58 PM Johnny Chu - Chu Hoàng Anh] ADR-0021 (lane 1, L1-01) — Δ1, Δ2, Δ3 đối chiếu mã tại cefe4c4f; đề xuất, chờ chủ duyệt -->

**Status:** Accepted. The owner agreed to Q-21-1 and Q-21-2 and asked for the merge on 2026-12-20. <!-- [2026-12-20 07:59 PM Johnny Chu - Chu Hoàng Anh] ADR-0021 — chủ đồng ý Q-21-1, Q-21-2 -->
**Lane:** lane 1 (shared foundation). The work was assigned to lane R in [LANES §6](../phases/LANES.md) on 2026-12-19 and moved to lane 1 by open-ketoan's lane split of 2026-12-20 (L1-01).
**Related:** ADR-0027 (authorization engine, open-ketoan), open-ketoan `docs/phases/PHASE-028-CORE-AUTHORIZATION-PLUGIN-ROLE-EDITOR/82-B-LITE-CHUOI-PHAN-QUYEN.md` (B-lite, approved 2026-12-18), business requirements FR28, FR29, FR31, FR32 and cases L1-C01…C04. Δ4 (`entity_tasks` assigned to a seat) is not part of this ADR.

## 1. Context

Checked on `main` at `cefe4c4f`. The draft in LANES §8 is correct in direction but misses four facts that change the design.

1. **There are two permission paths.** `auth.permissions` is a flat, tenant-wide union with no conditions. The engine (`core/authz/engine.ts`) evaluates conditions. The action gate (`core/actions.ts`) uses only `auth.permissions.has`. `authorizeScoped` returns *allowed* as soon as `auth.permissions` has the permission. So a condition added to the engine never runs for anyone who holds the permission tenant-wide, including the owner.
2. **Day granularity is in more places than `store.ts`.** `valid_from` / `valid_to` are compared as Vietnam dates in `core/authz/store.ts`, `core/authz/scope.ts` (`lanGanTheoChiNhanh`), `core/security/role-assignments.ts` (`loadExtraAuthz`, which feeds `auth.permissions`), `core/role-actions.ts` and `core/users-admin-actions.ts`.
3. **The permission cache would outlive an hourly limit.** The `loadExtraAuthz` cache is keyed by `authz_version` and date, with a 5-minute lifetime. Nothing changes either key when 17:00 passes.
4. **An expired row blocks a new grant.** `user_role_assignments_open_uq` allows one unrevoked row per user, role, scope and purpose, and `core.roles.assign` returns that row with `created: false` even when it has expired. This already happens with dates; with hours it becomes routine.

## 2. Decisions

### D1 — Time-bound assignments (Δ1)

- A core migration adds `valid_from_at timestamptz` and `valid_until timestamptz` (both nullable) to `user_role_assignments`. The number is reserved in CLAIMS when the code starts.
- The date columns stay and remain required. They are the outer window: when a timestamp is given, the matching date is derived from it in Vietnam time. Old rows keep their meaning.
- A row is live when the date window holds **and** `valid_from_at` is null or `<= now()` **and** `valid_until` is null or `> now()`. The interval is half-open: a grant until 17:00 is refused at 17:00.
- One shared SQL fragment implements this rule and every reader in §1.2 uses it. `roleAssignmentToAuthz` passes the timestamps to the engine, which already compares instants.
- The cached `ExtraAuthz` value carries the next instant at which the answer changes. A read at or after that instant drops the entry and reloads.
- `core.roles.assign` accepts optional `validFromAt` and `validUntil` (ISO 8601 with offset). When the matching unrevoked row has expired, it is revoked with the reason "expired, granted again" and a new row is written.

### D2 — Separation of duty is a property of the permission, not of a rule (Δ2)

- `AuthzPermissionDef` (core and module declarations) gets `separation?: 'not_creator'`.
- After a rule allows, the engine checks separation when a resource is given: `resource.createdBy` must be present and differ from the caller (`user:<id>`), and the caller must not appear in the new optional list `resource.alsoMadeBy` (for example the last editor). Otherwise the decision is refused with the new reason `AUTHZ-SEPARATION`. A missing maker is a refusal.
- API keys are refused on a permission that declares separation: a key cannot be the second person.
- No rule, role or assignment can override it.

This replaces the draft's `creator: 'not_self'`. Rule conditions override a permission's defaults (`{ ...defaults, ...rule.conditions }`), so any rule with `creator: 'all'` would silently switch that separation off.

`separation` is not part of `meaningHash`, so declaring it does not turn a permission into an unreviewed one.

### D3 — Approval limit per assignment (L1-04, Q-02)

- The same migration adds `amount_max numeric` (nullable) to `user_role_assignments`; `core.roles.assign` accepts `amountMax`.
- It applies only to permissions whose `operation` is `approve`. It does not cap creating or editing documents.
- For each allowing rule the effective limit is the smaller of the rule's `amount_max` and the assignment's. Any live assignment that passes still allows. A resource without an amount is refused when a limit applies.
- A refusal reports the largest limit the caller holds, so the screen can name it.

### D4 — A document check that always runs the engine

- New function `authorizeDocument(auth, permission, resource, purpose)` and, for action handlers, `ctx.authz.require(permission, resource, purpose)`. Both load the snapshot and run the engine even when `auth.permissions` already has the permission. A refusal raises `FORBIDDEN` with the reason code and the failed condition.
- Signing and approving commands use it. `authorizeScoped`, `requireScope` and the action gate keep their behaviour.
- The server resolves the resource from the stored record, never from the request body (AUTHZ-11).

Without D4, D2 and D3 have no effect for tenant-wide holders (§1.1).

### D5 — Evidence of authority (Δ3)

- Every decision taken through D4 is recorded in the action scope. The runtime writes it to `audit_logs.after_data.authz` for write actions, on success and on refusal. Routes that are not actions write the same block through `writeEvidence` with a shared builder.
- The block is a snapshot: `decisionId`, `authzVersion`, permission, purpose, time, outcome, reason code, the assignment used (id, role code, scope, validity window, limit) and the engine's step trace. It holds no personal data beyond principal identifiers. Reading it later does not depend on the assignment still existing.
- `explainDocument` returns the same decision and trace without writing anything. The app exposes it behind a route that loads the record itself (FR28). Explaining another person needs `users:write`.

## 3. Alternatives considered

- **Evaluate conditions inside the action gate.** The gate runs before the handler and has no resource. It would need a resource loader declared on every action.
- **Remove the tenant-wide shortcut from `authorizeScoped`.** It changes existing routes at once, including the hot intake route, without a shadow period.
- **Separation as a rule condition (`creator: 'not_self'`).** Rejected in D2.
- **Write every `AuthzDecision` automatically.** Actions that pass the gate take no engine decision, so there is nothing to write for them.

## 4. Consequences

- All additions are optional (K1): two assignment timestamps, one limit column, one permission property, one reason code, two functions. An app that uses none of them behaves as before, except that expired rows are no longer reused (D1).
- Separation and limits protect only commands that call D4. Each app must move its signing commands and pass the makers and the amount. open-ketoan does this in PHASE-028 P4 (KHO01) after a 7-day shadow run.
- The primary role (`users.role`) is a tenant-wide grant with no limit. A person can be capped only if the primary role does not grant the approval permission (Q-21-2).
- Actions stay gated by `auth.permissions`: a person who holds a permission only at a branch reaches documents through routes with `requireScope`, as today.

## 5. Delivery and acceptance

| Step | Task | Content | Case |
|---|---|---|---|
| 1 | L1-02 | D1 | L1-C01: delegated until 17:00, approves at 16:59, refused at 17:00, also when calling the API directly and with a warm cache |
| 2 | L1-03 | D2, D4 | L1-C02: a maker with the approval permission, tenant-wide, cannot approve their own document; a document without a maker is refused |
| 3 | L1-04 | D3 | L1-C03: limit 50 million approves 50 million, refuses 60 million and names the limit |
| 4 | L1-05 | D5 | L1-C04: a signed document still shows the assignment and steps used after the signer moves job |

## 6. Owner decisions (both agreed 2026-12-20) <!-- [2026-12-20 07:59 PM Johnny Chu - Chu Hoàng Anh] ADR-0021 — chủ đồng ý Q-21-1, Q-21-2 -->

| ID | Question | Decision |
|---|---|---|
| Q-21-1 | Declare separation on the permission (D2) instead of the draft's rule condition? | Yes: a role editor cannot switch it off by accident |
| Q-21-2 | May a person whose primary role grants approval stay without a limit? | Yes. To cap someone, give the approval through an assignment, not the primary role |
