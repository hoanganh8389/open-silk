# ADR-0025 — Checking `@bizcity/web-shell` in a real browser, with owners per component

<!-- [2026-12-22 03:18 PM Võ Hoàng] VFER-024 — ADR đề xuất: kiểm web-shell trên trình duyệt thật, so ảnh, chủ thành phần, bề mặt công khai; axe-core chờ chủ duyệt (đóng góp) -->

**Status:** Proposed (2026-12-22). D1–D5 add no dependency and are carried out under this proposal; **D6 (`axe-core`) waits for the owner's decision** and nothing is installed before it.
**Origin:** open-ketoan PHASE-047 VFER-024 (`docs/phases/PHASE-047-VIEW-FRAMEWORK/50-VFER.md`, DoD §16.2 "every component"). Work given to Võ Hoàng (VFER, 2026-12-18).
**Related:** [ADR-0005](ADR-0005-web-shell-react.md) (React peer, no bundler) · [ADR-0016](ADR-0016-so-bang-chung-kiem-chung.md) (Evidence Ledger) · R-PLAT-3 (only what has a caller) · R-PLAT-5 (a new dependency needs an ADR) · Core Admission (bizcity-platform `docs/canon/LEAN-DUAL-TRUST-CANON.md` §3.1).

## Context

Measured on `main` `9e1b9b61`:

1. **Tests only draw static HTML.** 84 test files in `packages/web-shell/test` use `renderToStaticMarkup` under `node --test`, without jsdom. Focus, keys, clicks and resizing are not tested there. `DialogHost`, `SplitPane`, `DocumentHeader` and `AttachmentPanel` have no test at all.
2. **Two hand-made browser scripts exist** (`test/chup/thu-vfer.mjs`, `thu-luoi-dong.mjs`): an HTTP server, an import map, React UMD and Edge `--dump-dom`. Their events are synthetic (`dispatchEvent`, `el.click()`), so a handler that only works for trusted events, or a focus bug the browser would show, passes. They are not in `pnpm test` and write no run to the Evidence Ledger.
3. **No accessibility check.** Known gaps: VFER-022 (labels of `DateRange`, `Field`).
4. **No visual comparison.** `test/chup/chup-ui-kit.mjs` takes screenshots; there is no baseline and no diff.
5. **No owner per component.** Only the `@bizcity-role` tag. No `CODEOWNERS`. 55 `.tsx` files. Precedent: `bizcity.module.json` `owners` is matched against CODEOWNERS (BIZCITY-MODULE).
6. **Public surface.** `docs/scoreboard/api-surface.json` already lists 20 web-shell subpaths. `docs/trust/be-mat-cong-khai.json` (`tools/be-mat.mjs`, scanned by `tools/lib/import-scan.mjs`) has no web-shell name, because the scanner only follows `@bizcity/platform` and `@bizcity/contracts`.

## Decision

**D1 — A small browser driver, no dependency.** `packages/web-shell/test/trinh-duyet/` holds a driver that starts the Edge or Chrome already on the machine (`--headless=new`, `--remote-debugging-port=0`, a temporary profile) and talks to it over the Chrome DevTools Protocol with the WebSocket built into Node ≥ 22. It sends trusted input (`Input.dispatchKeyEvent`, `Input.dispatchMouseEvent`, `Input.insertText`), sets the viewport (`Emulation.setDeviceMetricsOverride`), takes screenshots (`Page.captureScreenshot`) and reads the accessibility tree (`Accessibility.getFullAXTree`). It is not a general automation library: only the calls the tests use (R-PLAT-3). It stops only the browser process it started.

**D2 — No browser means SKIP, never PASS.** When no browser is found (`BIZCITY_BROWSER` or the usual install paths), the browser test files register no case and print `SKIP`; the Evidence Ledger then records `SKIPPED` (`NO_TESTS`), not `PASS`.

**D3 — Every run is recorded.** The entry command runs the browser tests through `bizcity-evidence run --kind test --name web-shell-browser` (`@bizcity/testing`, ADR-0016) with a JUnit report, so the record counts cases. Runs are `LOCAL_ONLY` (GitHub Actions does not run today, PHASE-008 · 20 §5).

**D4 — Visual comparison against baselines, warning only at first.** Baselines are PNG files per operating system (`test/anh-moc/<os>/<name>.png`). The comparison runs inside the same browser on a canvas (count of pixels whose channel difference exceeds a tolerance), so no image library is added. Limits: at most 200 KB per baseline and 1 MB in total; a flag rewrites the baselines on purpose. A difference above the threshold is printed as a warning and does not fail the run until the owner turns it into a blocking check (a new blocking check needs its own decision, RULE-FLOW).

**D5 — An owner for every component.** `docs/ui/CHU-THANH-PHAN.json` maps each web-shell source file to an owner (lane, and person / GitHub account when known). `.github/CODEOWNERS` holds the lines whose GitHub account is known; it is derived from the table, not edited separately. `tools/kiem-chu-thanh-phan.mjs` warns when a `.tsx` file has no owner or when CODEOWNERS and the table disagree. It is a warning, not a blocking check.

**D5b — Web-shell in the public-surface snapshot.** `tools/lib/import-scan.mjs` and `tools/be-mat.mjs` also follow `@bizcity/web-shell` imports, and `docs/trust/be-mat-cong-khai.json` is regenerated with a test. The surface list is reviewed by lane T before it is merged.

**D6 — Automatic accessibility check with `axe-core` (devDependency only) — awaiting the owner.** Proposal: add `axe-core` as a devDependency of `@bizcity/web-shell`, injected into the test page by the driver; serious and critical findings fail the browser run, others warn. Until the owner decides, the driver reads the accessibility tree through CDP for the cases written by hand (name, role, focus order), which covers VFER-022's label checks without a dependency.

**D7 — Not in `pnpm test`, not in the release gate yet.** The browser run is a separate command (`node packages/web-shell/test/trinh-duyet/chay.mjs`). Adding it to `pnpm test` or the release gate touches root `package.json` (lane R) and is a later decision.

## Core Admission (§3.1)

1. **Trust and owner:** Technical Trust; test tooling of `@bizcity/web-shell`. Owner: the web-shell owners in D5. No runtime code changes.
2. **Exists already?** No. `@bizcity/testing` records runs but drives no browser; `test/chup/*` drive Edge with synthetic events. D1 replaces their event layer and keeps their page setup.
3. **Why not an extension?** These are tests of the core's own components; an app cannot test them for the core.
4. **Invariant / enforcement?** It enforces DoD §16.2 (keyboard, focus, accessible names) for every component, which static HTML cannot see.
5. **Cost:** D1–D5: no dependency, no schema, no runtime API; one test folder, one tool, one table, small baselines (≤ 1 MB). D6: one devDependency (`axe-core`, MPL-2.0, no runtime dependency), not shipped in the package's `dist`.
6. **Test cases and simpler options:** the four untested components and the two existing scripts are the cases. Options weighed: see below.
7. **Approval and compatibility:** the owner approves this ADR (D6 in particular). No public API changes; apps are not affected.

## Alternatives considered

| Option | Why not (now) |
|---|---|
| Playwright / Puppeteer | Large dependency and browser download; R-PLAT-5. CDP over the built-in WebSocket covers what the tests use. |
| jsdom + Testing Library | Two dependencies; no layout, no real focus, no screenshots. |
| Keep `dispatchEvent` scripts | Synthetic events miss bugs real input shows (L1-15: Enter in a danger prompt). |
| Image library for diffs (pixelmatch, pngjs) | A dependency; the canvas in the same browser is enough for a count with a tolerance. |
| Hand-written accessibility rules | Re-implements part of axe-core; kept only as the interim in D6. |

## Consequences

- New: `packages/web-shell/test/trinh-duyet/**`, `packages/web-shell/test/anh-moc/**`, `docs/ui/CHU-THANH-PHAN.json`, `.github/CODEOWNERS`, `tools/kiem-chu-thanh-phan.mjs`; changed: `test/chup/thu-vfer.mjs`, `thu-luoi-dong.mjs` (trusted input), `tools/lib/import-scan.mjs`, `tools/be-mat.mjs`, `docs/trust/be-mat-cong-khai.json`.
- CODEOWNERS requests a review from the listed account on PRs that touch its files; `main` has no rule requiring code-owner approval, so nothing is blocked.
- Open for the owner: **Q-0025-1** accept `axe-core` as a devDependency (D6)? **Q-0025-2** when to turn the visual comparison and the owner check into blocking checks, and whether the browser run joins `pnpm test`?
