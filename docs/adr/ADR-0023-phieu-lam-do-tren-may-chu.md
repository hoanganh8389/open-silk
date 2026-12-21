# ADR-0023 — Unfinished documents are kept on the server, per person

<!-- [2026-12-21 11:52 AM Johnny Chu - Chu Hoàng Anh] L1-12 (lane 1) -->

<!-- [2026-12-21 06:56 PM Johnny Chu - Chu Hoàng Anh] L1-12 — owner confirmed the limits (256 KB, 50 per person, no expiry) -->
**Status:** Accepted (2026-12-21). Implements the workspace requirements FR68–FR72, FR75 and FR82 of open-ketoan `docs/dac-ta-nghiep-vu/khong-gian-lam-viec`. The owner confirmed the limits below on 2026-12-21.
**Lane:** lane 1 (L1-12), case L1-C13.

## Context

A document being typed lives only in the browser tab. It does not follow the person to another machine, it is still on screen for the next person at a shared machine, and nobody can tell that the source document changed in the meantime. `core.me.meta` cannot hold it: 16 KB per key, no version, no place, no handover.

## Decision

1. **A new table `document_drafts`** (core migration 0032), one row per unfinished document. It is not a document: no number, no stock, no ledger entry, no row in `business_documents` (FR75).
2. **Per person.** Only the owner reads, saves, discards or hands over a draft. Another person of the same unit gets `NOT_FOUND` (existence is not revealed); another unit is closed by row-level security.
3. **Versioned.** Updating needs the version last read; an older version is refused with `CONFLICT`, so two machines never overwrite each other silently (FR70).
4. **The place and type are fixed at the first save** (`branchId`, `warehouseId`, `docType`, `docRef`). Changing seat or branch later does not move the draft (FR68).
5. **Source change.** The app stores the source's revision as `baseRev`; `core.draft.get` with `currentRev` reports `sourceChanged` (FR71). The core does not compare contents.
6. **Handover (FR82).** The owner names a person and the permission the next step needs. The core checks that this person holds that permission at the draft's place (the same engine decision as for a signed document) and refuses otherwise. The draft moves only when that person accepts; until then the owner keeps it and the person sees it under `incoming`.
7. **Limits** *(owner confirmed 2026-12-21)*: 256 KB of content per draft, 50 open drafts per person. The 20-tab limit of the screen stays a screen rule; the server never closes a draft on its own.
8. **No automatic expiry** *(owner confirmed 2026-12-21)*. Drafts stay until discarded. Clearing the machine at sign-out (FR81) is the screen's job and does not delete server drafts.
9. **Not stored here:** money totals the app can recompute, permissions, secrets.

## Consequences

- New actions `core.draft.save / mine / get / discard / handover / accept` (exported as `DRAFT_ACTIONS`); apps mount them like `USER_META_ACTIONS`.
- Attaching `core.me.meta` (open tabs, pinned items) and `core.views.shared` (filters shared by role) to the screens is app work and follows in L1-17.
- Orphaned drafts of a deactivated person stay until an administrator tooling is added; this ADR does not add one.
