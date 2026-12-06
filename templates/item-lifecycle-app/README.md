# {{appName}}

<!-- [2026-12-06 01:44 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-6 — README của template item-lifecycle-app; chỗ tên app được thay khi tạo app. -->

An OpenSilk app skeleton for **item lifecycles** (`bizcity_item_lifecycle@1`). It ships the six golden lifecycles — goods, service, consumable, raw material, tool, fixed asset — as **data only**: `bizcity.item-lifecycle.json` declares one type per golden profile, and `item-types.mjs` loads it. There is no SQL, no table and no engine code for the types themselves (UIF-AT01).

## What you get
| File | What it is |
|---|---|
| `bizcity.item-lifecycle.json` | the six types (`mine.goods` … `mine.fixed_asset`). Rename `mine.*` to your own keys; add `fields` (custom fields) or `extra_transitions` when your business needs them |
| `item-types.mjs` | `loadItemTypes()` — reads the file at start-up, registers every type, declares the `<module>.item.stepped` event |
| `step.mjs` | the template of the write action: the core gate **first**, your own table **after**, in one transaction |
| `test/golden-path.test.mjs` | runs each profile's golden path through the real gate on PostgreSQL, plus the negative cases |

## Use it
1. Set where the core is, if this folder is outside the open-silk checkout: `OPENSILK_CORE=<folder of your open-silk clone>` (built with `pnpm install && pnpm run build`).
2. Rename the `mine.` keys and the `mine` module prefix to yours; add your own table + migration where `step.mjs` says so.
3. Check it:

   ```bash
   TEST_DATABASE_URL=postgres://<user>:<password>@127.0.0.1:<port>/postgres node --test --test-concurrency=1 "test/*.test.mjs"
   ```

   A skipped test is not a pass. Read `docs/guides/ITEM-LIFECYCLE.md` in the open-silk checkout for the write-action rules, the error table and the optional `ITEM_STATE` / `ITEM_JOURNEY` ports.

This skeleton has no server and no screen. The app file is checked by `node <bizcity-platform>/tools/item-lifecycle-check.mjs --app bizcity.item-lifecycle.json --strict`.
