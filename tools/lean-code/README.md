# Lean Code — complexity, duplication and dependency-cycle debt (pilot, advisory)

<!-- [2026-12-10 10:56 PM Johnny Chu - Chu Hoàng Anh] LCQ-05 — open-silk pilot of bizcity-platform PHASE-005 (owner approved 2026-12-10: "pilot + add to the rubric"). -->

This folder holds **dev/CI-only analyzers** (bizcity-platform [ADR-0002](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/adr/ADR-0002-cong-cu-phan-tich-ma-chi-dev-ci.md)) and the repo's **debt ledger** for the [`bizcity_code_quality@1`](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/standard/BIZCITY-CODE-QUALITY-v1.md) standard. It is outside the pnpm workspace and never ships in a package; the root `package.json` and `pnpm-lock.yaml` are untouched.

| File | What it is |
|---|---|
| [`../../bizcity.code-quality.json`](../../bizcity.code-quality.json) | Policy: scan scope (`packages/*/src`), thresholds, analyzers. Changing a threshold or the scope changes the policy hash, so the gate reports `BLOCKED` until a reviewed ledger is rebuilt. |
| `package.json`, `package-lock.json` | ESLint 9.39.5 + typescript-eslint 8.75.0 + eslint-plugin-sonarjs 3.0.7 (LGPL-3.0-only, dev only) + jscpd 4.3.0 + dependency-cruiser 16.10.4, pinned exactly. |
| [`no.json`](no.json) | Debt ledger: one entry per known finding, matched by fingerprint (not line number). It may only **shrink**. |
| [`../kiem-lean-code.mjs`](../kiem-lean-code.mjs) | Thin wrapper used by trust check `T09.code-quality` (`docs/trust/trust-rubric.json`). |
| [`../kiem-thu-vien.mjs`](../kiem-thu-vien.mjs) | Advisory library check (Bizcity Open Library, <https://bizcity.vn/developers/>): new or re-signed public symbols in library packages that lack a TSDoc summary or a `@bizcity-role` tag. Never blocks. <!-- [2026-12-10 11:55 PM Johnny Chu - Chu Hoàng Anh] LCQ-04 --> |

## Use

Needs a bizcity-platform clone (main) and `BIZCITY_PLATFORM_DIR` pointing at it.

```bash
npm ci --prefix tools/lean-code                              # install the analyzers (once)
BIZCITY_PLATFORM_DIR=../bizcity-platform node tools/kiem-lean-code.mjs                        # full scan + compare with the ledger (about 2 minutes)
BIZCITY_PLATFORM_DIR=../bizcity-platform node tools/kiem-lean-code.mjs --changed origin/main   # changed files only, a few seconds
BIZCITY_PLATFORM_DIR=../bizcity-platform node tools/kiem-thu-vien.mjs                         # library advisory: public symbols missing a summary / role (a few seconds)
```

- **ĐẠT (pass)**: no new debt and no debt got worse. Debt that moved with a renamed or moved file is carried, not counted as paid.
- **KHÔNG ĐẠT (fail)**: new or worse debt — simplify that code. Do **not** edit `no.json` to pass.
- **BỊ CHẶN (blocked)**: an analyzer failed, the scan was incomplete, or the policy changed without a reviewed ledger. Never treated as a pass.
- Paid debt off? `node $BIZCITY_PLATFORM_DIR/tools/code-quality-check.mjs debt --repo . --report tools/lean-code/bao-cao.json --shrink` after a full scan, then commit `no.json` (entries removed only).

Full scans are also recorded in the shared ledger of bizcity-platform (`ledger/code-quality/`, one `bizcity_verification_run@1` per scan) so every Bizcity repo is tracked on one board.
