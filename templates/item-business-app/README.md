# {{appName}}

<!-- [2026-12-06 12:35 PM Johnny Chu - Chu Hoàng Anh] UIF-CANON-2 — README của template item-business-app (khuôn cho nghiệp vụ kế toán / kho / POS viết thêm trên UIF). -->

The mold for **business code written on the Universal Item Framework** (`bizcity_item_lifecycle@1`) — accounting first, any other business (stock, POS, assets) the same way. It is `item-lifecycle-app` (six golden lifecycles as data, the write gate) **plus** what a business app needs on top:

| File | What it is |
|---|---|
| `AGENTS.md` | the seven rules for people and AI agents writing here (R-STD-UIF-17…22) |
| `posting.mjs` | where **you post to your own book** after each step: a subscriber of `<module>.item.stepped`; the core carries no money, you take amounts from your source document; idempotent by event id |
| `step.mjs` | the one write door: core gate first, your table after, one transaction |
| `bizcity.item-lifecycle.json` | the six types (`mine.*`); rename, add `fields`, add `extra_transitions` |
| `bizcity.uif-no.json` | the debt ledger of the gate: `{}` for a new app; an existing app records its current violations and the count may only go down |
| `test/golden-path.test.mjs` | six golden paths through the real gate on PostgreSQL (a skipped test is not a pass) |
| `ci/uif-gate.yml` | copy to `.github/workflows/` — runs the gate in CI |
| `test/gate.test.mjs` | runs `kiem-uif-ung-dung --strict` on this app; no database needed |

## Use it
1. `OPENSILK_CORE=<your open-silk clone, built>` if the app is outside the repo.
2. Rename `mine` (types, module prefix, subscriber id); put your tables + migrations where `step.mjs` and `posting.mjs` say.
3. Check: `node --test --test-concurrency=1 "test/*.test.mjs"` (database tests need `TEST_DATABASE_URL`), and in CI `node <open-silk>/tools/kiem-uif-ung-dung.mjs --app . --strict`.

**An app that already exists** (written before the rule): copy `tools/kiem-uif-ung-dung.mjs` usage — run it without `--strict`, `--ghi` once to write `bizcity.uif-no.json`, then `--check` style runs fail only when a count goes **up** or a **new** file breaks a rule. Code you write from now on has no debt.
