# {{appName}}

<!-- [2026-12-04 06:40 PM Johnny Chu - Chu Hoàng Anh] TPL-0.1 — README of the minimal-app template; the app-name placeholder is replaced when an app is created from it. -->

A small OpenSilk app created from the `minimal-app` template (`bizcity_template@1`). It has one entity (`minimal.item`: name + note) with list, form, detail and activity screens. Data is stored in a real PostgreSQL database, isolated per workspace by row-level security.

`bizcity.template.lock.json` records which template and version this app came from.

## Run it

You need Node 22.12+, PostgreSQL 15+, and a built open-silk checkout (`pnpm install && pnpm run build` in that folder).

1. If this folder is not inside the open-silk checkout, tell the app where the core is: `OPENSILK_CORE=<folder of your open-silk clone>`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`. The database name must contain `_dev`, `_demo` or `_test`.
3. Start the app:

   ```bash
   node run.mjs dev --create-db
   ```

   Open the URL it prints (default `http://127.0.0.1:8150/`).

## Check it

```bash
TEST_DATABASE_URL=postgres://<user>:<password>@127.0.0.1:<port>/postgres node --test --test-concurrency=1 "test/*.test.mjs"
```

The acceptance tests create their own throw-away database. They check readiness, RLS, create / search / update / archive, idempotency and the screens.

## Make it yours

- **Fields:** change `module.mjs`, then **add** a migration (`migrations/9202_….sql`). Never edit a migration that already ran.
- **Menu and screens:** these come from `defineScreen` in `module.mjs`. The page (`web/main.mjs`) draws whatever the core's metadata says.
- **Development only.** The dev key in the page is not a login, and this runner refuses production databases.
