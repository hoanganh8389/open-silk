# PHASE-008 · SUC-06b — Shell seams for the tab workspace and the window dock

<!-- [2026-12-26 03:30 PM Johnny Chu - Chu Hoàng Anh] SUC-06b — spec (Q-GN-3, owner delegated to lane 1 on 2026-12-26); input: open-ketoan GO-NGHEN-ERP10K §A.7 gap matrix -->

**Status:** proposed. Documents only. No Silk code is written for this slice until the owner approves §6. Reviewer: Võ Hoàng (S047-50, PHASE-047 owner).
**Part of:** SUC-06 (S047-50) in [README §3](README.md#3-work-items). SUC-06a is the `PageHeader` / nav part. SUC-06b is the tab workspace and window dock part.
**Why now:** open-ketoan S047-50 round 2 (six layout files) cannot start without it. Today nobody can say what "done" means, so nobody can measure it.

## 1. What is measured today

Commits: open-silk `34c56756`, open-ketoan `307ce1cf`.

- The app imports only the **pure functions** of `@bizcity/web-shell/dock-kit` (`closeTabs`, `dropParams`, `moveTab`, `tabLabel`) in `apps/web/src/layout/TabWorkspace.tsx` (419 lines). It does **not** render Silk's `TabWorkspace` component. It also runs its own `WindowDock.tsx` with its own `useDockWindow(onClose, dirty, key, giu)`.
- Silk already ships the parts the app would plug into: `TabWorkspace` (`remote`, `confirmFull`, `metaOf`, `status`, `renderBlocked`, `onClosed`, `onTabsChange`, `store` / `storeKey`, `dropOnRestore`), `DraftKeeper` + `useKeptDraft` (synchronous), `createDockStore` / `WindowDock`, and `WorkspaceSession` / `SeatHandle` / `SeatSwitcher`.
- So the duplicate is not a missing component. The app copy holds on because a few **seams** are missing. The app's business rules (seat checks, alias table, its route table) have no place to plug in.

## 2. Seams

Every seam is an **optional** prop or a new export. When it is not passed, the current Silk behaviour stays exactly as it is. No business term enters Silk: seats, branches and screens reach Silk only as opaque `meta` and callbacks.

| # | Behaviour the app has today | Silk today | Seam proposed | Acceptance (Silk test + app UAT that must stay green) |
|---|---|---|---|---|
| T1 | Restore drops dead routes, maps old paths to new ones (`ALIASES`), drops "open document" parameters, drops duplicates (`docThe`) | `parseTabs(raw, drop)` drops parameters only | `TabWorkspaceProps.resolve?: (at: Address & { meta?: unknown }) => (Address & { meta?: unknown }) \| null`. Applied to local and remote restore. `null` ⇒ the tab is dropped. Duplicates are dropped after `resolve` | unit vectors: alias, unknown path, duplicate after alias, remote + local merge · app: TAI-LAI (reload does not jump to Overview) |
| T2 | Same rule on navigation: an aliased path redirects with `replace`; an unknown path goes home and opens no tab | none | the same `resolve` is used on `current`. A different pathname ⇒ `onNavigate(resolved, { replace: true })`. `null` ⇒ `onNavigate(home, { replace: true })` | unit: no tab opened for an unknown path · app: old links in PHASE-047 still open the merged screen |
| T3 | Tab memory belongs to one person. Signed out ⇒ nothing is restored and nothing is written. A different person on the same machine ⇒ the previous list is gone (`khoaTheoNguoi`, BL-20) | `storeKey` is a fixed string | `storeKey: string \| null`. `null` ⇒ no read and no write. A change of `storeKey` ⇒ reload from the new key and drop the in-memory list | unit: key A → null → key B never shows A's tabs · app: UAT81 |
| T4 | A tab opened before the seat list loaded gets the seat stamped once it loads (`choGhe`) | `metaOf` runs only when a tab opens | `TabWorkspaceProps.metaKey?: string`. When it changes, `metaOf` runs again for every tab whose `meta` is `undefined` | unit: tab opened with `metaOf` → undefined, then key change ⇒ meta set once, never overwritten · app: BL-26 |
| T5 | A tab that becomes blocked (seat change) is reported like a closed tab, so its dialogs leave the screen but are kept in the dock (`baoDongThe(moiKhoa)`) | `status(tab).blocked` hides the body; `onClosed` fires only on close | `onBlocked?: (pathnames: string[]) => void`, called once per tab when `status(tab).blocked` turns true | unit: called once, not on every render · app: UAT67 |
| T6 | Relink: the same screen with the same parameters, reached by a link (not a tab switch, not a `replace`), mounts again so the link's command runs again | to verify: `openTab` has `fromTab` / `replace`, remount rule not documented | write the rule into `openTab` docs and add vectors. Change code only if a vector fails | vectors: tab switch keeps the body; link with the same search remounts; `replace` with another search keeps the body |
| T7 | Dialog drafts are kept on the **server** for documents (`phieu-do-may-chu.ts`, `core.draft.*`) and locally for the rest | `DraftKeeper` is synchronous; only `localDraftKeeper` | `AsyncDraftKeeper { read(key): Promise<unknown>; write(key, v): Promise<void>; remove(key): Promise<void> }` accepted by `DockProvider.drafts` and `useKeptDraft` (`restored` becomes available after the first read). Add `coreDraftKeeper(transport)` over `core.draft.save / get / discard / mine`. The app keeps the decision about **which** dialogs go to the server | unit: write coalescing, `pagehide` flush, read failure ⇒ undefined (no crash) · app: UAT68, UAT70, UAT71 |
| T8 | A dock window carries a draft kind and a draft getter (`useDockWindow(onClose, dirty, key, giu)`) | `useDockWindow(onClose, { dirty, key, label })` | add `kept?: { kind: string; draft: () => unknown }` to the options. The dock passes it to the keeper on close of the tab and on sign-out | unit: closing a tab keeps a dirty window's draft · app: the dock still shows the kept window after the tab closes |
| T9 | The seat strip reads the app's own seat list (`lib/ghe`, REST `ghe-cua-toi`) | `SeatSwitcher` reads a `WorkspaceSession` | **owner question Q06b-1** | — |
| T10 | Tab bodies stay mounted while hidden (each tab renders its own `Routes` with its own location) | `render(tab, active)` | none expected. Add a browser check (`test/chup`) that a hidden tab keeps its form state | chup: type in tab A, switch to B and back, the text is still there |

Out of scope for SUC-06b: the handover dialog (`BanGiaoPhieuDo.tsx`, BL-24, lane 2), the app's seat rules (`xetTheTheoGhe`), the alias table, the menu and screen titles. They stay in the app and plug into the seams above.

## 3. Slices

Each slice: Silk PR with tests → release → app consumer PR reviewed by the PHASE-047 owner → delete the app copy only after the app UAT passes ([README §2](README.md#2-split-with-open-ketoan-phase-047), hand-off rule).

| Slice | Seams | Done when |
|---|---|---|
| 06b-1 | T1, T2, T3, T6 | released; the app passes `resolve` and the person key and deletes `docThe`, `loadTabs`, `luuThe` |
| 06b-2 | T4, T5 | released; the app passes `metaKey`, `onBlocked` and its seat rules through `status`; renders Silk `TabWorkspace` |
| 06b-3 | T7, T8 | released; `WindowDock.tsx` in the app becomes Silk `WindowDock` + `coreDraftKeeper`; `phieu-do-may-chu.ts` shrinks to the app's choice of kinds |
| 06b-4 | T9, T10 | after Q06b-1; seat strip on the chosen source; the chup check is green |

## 4. Files

Silk: `packages/web-shell/src/dock-kit.tsx`, `packages/web-shell/test/dock-kit*.test.*`, `packages/web-shell/test/chup/*`, `CHANGELOG.md`, `docs/scoreboard/api-surface.json`.
App (consumer PRs, PHASE-047): `apps/web/src/layout/TabWorkspace.tsx`, `WindowDock.tsx`, `DaiGhe.tsx` and three more layout files. `lib/ghe.ts` and `lib/phieu-do-may-chu.ts` are held by the KHUNG-ERP row of open-ketoan CLAIMS: the consumer PR for 06b-2 / 06b-3 coordinates with that holder first.

## 5. Measuring "done"

- `TabWorkspace.tsx` in the app renders `@bizcity/web-shell/dock-kit` `TabWorkspace`, and has no local copy of restore, persist, open or close logic.
- The app's `WindowDock.tsx` is gone or is a re-export with app options.
- The SUC-08 drift guard reports no app file that copies `dock-kit`.
- App UAT67, UAT68, UAT70, UAT71, UAT72, UAT81, UAT82 pass on the commit that removes the copy.

## 6. Owner questions

| ID | Question | Proposal | Decided |
|---|---|---|---|
| Q06b-1 | Where does the seat strip read seats from? | The app moves to `WorkspaceSession` (the core already serves seats and the desk). This removes `lib/ghe`'s REST read instead of building a bridge | |
| Q06b-2 | Server drafts in Silk (`coreDraftKeeper` over `core.draft.*`)? | Yes. `core.draft.*` is core since 0.9.9, so every app gets server drafts without writing a keeper | |
| Q06b-3 | Handover dialog in Silk? | Not in SUC-06b. Revisit after one more app needs it (`core.draft.handover / accept / candidates` are already core) | |
