# View framework pieces in `@bizcity/web-shell`

<!-- [2026-12-14 06:59 PM Johnny Chu - Chu Hoàng Anh] VFER-001…008 (#699–#706) — how an app uses the new pieces -->

Requested by open-ketoan PHASE-047 (VFER-001…008). Every piece is presentational plus a pure model: the app supplies data and commands, the server decides permissions, and business maths stays in the app.

Mount each piece's styles once (`…Styles`) next to `UiKitStyles`. All labels go through `t()` (Vietnamese and English).

| Need | Import from `@bizcity/web-shell/…` | Use | Issue |
|---|---|---|---|
| Totals with a scope | `data-grid` | `aggregates={[{ key, op, value, scope }]}` | #700 |
| Cell kinds | `data-grid` | `registerCellKind(name, { text, render })`, then `{ kind: name }` on a column | #705 |
| Confirm / alert / prompt | `dialog-host` | mount `<DialogHost />` once, `await confirmDialog({...})` | #701 |
| Editable sheet state | `dialog-host` | `useDialogState()`: dirty, double submit, conflict, discard question | #701 |
| Toolbar, row menu, bulk bar | `list-actions` | declare `ActionDef[]`; `actionFromMeta` builds one from `defineAction` metadata | #702 |
| Preview under a list | `quick-view` | `<SplitPane>[grid, <QuickView id load render />]</SplitPane>` | #703 |
| Document lines | `line-grid` | `<LineGrid lines columns rowKey onChange newLine errors />` | #704 |
| Branch / warehouse scope | `scope-selector` | `<ScopeSelector adapter={{ loadTree, loadWarehouses }} value onChange />` | #699 |
| Document page | `document-kit` | `DocumentHeader`, `FieldGroup`, `DocumentTabs`, `DocumentSummary`, `AttachmentPanel`, `ValidationSummary`, `DocumentActionBar` | #706 |

## Rules the pieces enforce

- A hidden or disabled action is only a hint; the server still checks permission.
- `variant: 'danger'` always asks first. Escape and the backdrop never close a destructive confirm or a dirty form.
- A grid total that covers only the loaded page says so.
- The scope selector commits only on Apply. Searching and expanding never change the selection. A branch is ticked exactly when all its active children are.
- `DocumentActionBar` shows only the commands it is given; it never invents a transition or a delete.

## Rows of `DataGrid`
<!-- [2026-12-14 11:51 PM Johnny Chu - Chu Hoàng Anh] VFER-009…012 (#708…#711) -->

| Need | Give | Notes |
|---|---|---|
| Details under a row | `renderDetail`, optionally `hasDetail`, `expandedKeys` + `onExpandedChange` | Not filtered, totalled or exported. Closed by default. |
| Parent / child rows | `tree={{ parentKey }}` or `tree={{ getChildren }}` | Rows keep their given order inside each level (sort the input). A filter keeps the path to each match and opens it. Grouping is off. `rowKey` must come from the data. |
| One cell over several rows | `mergeSame` on the column (`true`, or your own test) | Follows the current order and filter; the export merges the same ranges. Blank values do not merge. |
| Wider cells in extra footer rows | `bottomRows[].spans` | |
| Keyboard | `onRowActivate`, `activeKey` / `onActiveChange`, or `navRef` | ↑ ↓ Home End PageUp PageDown, Enter; ← → on a tree. An outside search box forwards keys with `onKeyDown={(e) => navRef.current?.(e)}` and keeps the focus (Home and End stay with the text caret). |

Totals add up every row that passes the filter, open or not. If a parent row already carries its children's amounts, give that column its own `footerValue`.

## Languages

<!-- [2026-12-14 08:43 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-4 — i18n rule for new pieces -->

- Text props (`title`, `label`, `emptyText`…) take an already translated string; built-in defaults come from the `shell` catalog. A new piece adds its `vi` and `en` keys there in the same pull request.
- Pieces compare codes, never labels, and must render without a provider (Vietnamese).
- Number inputs stay in Vietnamese format for now. See [Two languages](../guides/I18N.md).

## Limits today

- `ScopeSelector` loads the whole allowed tree in one call and renders only the visible window; there is no per-branch lazy loading.
- `LineGrid` renders every line (no virtualisation).
- `Column.kind` registrations are global: register once at boot.
- Server totals from `bizcity_list@1` are sums only; other operations come from the app.
- A grid with a `mergeSame` column, or with an open detail row, draws every row (no virtual scrolling).
- A tree export lists the rows in tree order without indentation.

## Check

```bash
pnpm --filter @bizcity/web-shell build
node --test "packages/web-shell/test/*.test.mjs"
node packages/web-shell/test/trinh-duyet/chay.mjs   # real input in headless Edge / Chrome (CDP), recorded in the Evidence Ledger; no browser ⇒ SKIPPED
```

<!-- [2026-12-22 03:42 PM Võ Hoàng] VFER-024 (ADR-0025) — kiểm trên trình duyệt thật (đóng góp) -->
Browser checks (ADR-0025, proposed): `packages/web-shell/test/trinh-duyet/` drives the Edge or Chrome already installed over the DevTools Protocol with the WebSocket built into Node, without any dependency. Clicks, keys and typing are trusted input (`Input.dispatchMouseEvent`, `Input.dispatchKeyEvent`, `Input.insertText`), not `dispatchEvent`. `chay.mjs` runs every `*.test.mjs` there and records one `web-shell-browser` run in the Evidence Ledger; runs are `LOCAL_ONLY`. No browser ⇒ the run is `SKIPPED`, never `PASS`. `BIZCITY_BROWSER=<path>` picks the browser (`none` forces the skip). A behaviour found with real input that the component does not do yet is a `todo` case naming who decides; it does not fail the run. `test/chup/thu-vfer.mjs` and `thu-luoi-dong.mjs` now run the same scenarios through the driver.

<!-- [2026-12-22 03:58 PM Võ Hoàng] VFER-024 (ADR-0025 D4) — so ảnh (đóng góp) -->
Visual comparison: `so-anh.test.mjs` compares a few small screenshots (dialog, document header, attachments) with baselines in `packages/web-shell/test/anh-moc/<os>/`, counting differing pixels on a canvas inside the same browser (no image library). Above the threshold (0.5 % of pixels) it prints a warning and does not fail. Limits: 200 KB per baseline, 1 MB in total. `chay.mjs --ghi-anh-moc` rewrites the baselines of this operating system on purpose; review the new images in the PR.

<!-- [2026-12-22 03:46 PM Võ Hoàng] VFER-024 (ADR-0025 D5) — chủ thành phần (đóng góp) -->
Owners: every `.tsx` of the package has an owner in [CHU-THANH-PHAN.json](CHU-THANH-PHAN.json) (lane, and the person and GitHub account when known). The web-shell block of `.github/CODEOWNERS` is generated from that table (`node tools/kiem-chu-thanh-phan.mjs --write`); `node tools/kiem-chu-thanh-phan.mjs` warns about a component without owner, a row for a file that is gone, or CODEOWNERS that disagrees with the table. It is a warning, not a blocking check yet.
