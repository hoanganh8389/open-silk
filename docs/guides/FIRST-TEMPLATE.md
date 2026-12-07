<!-- [2026-12-04 06:40 PM Johnny Chu - Chu Hoàng Anh] TPL-0.1 — guide: start an app from a local template (bizcity_template@1 0.1.0-draft; DX/AX spec §5.4 item 1). -->
# First template: start an app from a local template

A template is a folder with a `bizcity.template.json` manifest. It holds the code, business spec, acceptance tests and synthetic sample data of a small app. Creating an app from a template copies exactly the files the manifest lists into a **new** folder. Nothing from the template runs while it is listed, checked or copied.

The contract is `bizcity_template@1` 0.1.0-draft in bizcity-platform (`docs/standard/BIZCITY-TEMPLATE-v1.md`). The commands below use the temporary tool `tools/opensilk-template.mjs`; the shared `@bizcity/cli` will take it over.

## 1. See what is available

```bash
node tools/opensilk-template.mjs list
```

```text
✓ minimal-app        0.1.0    lõi >=0.8.0-beta.0 <0.9.0 — KHỚP lõi 0.8.0-beta.1  (templates\minimal-app)
✓ personal-assets    0.1.0    lõi >=0.8.0-beta.0 <0.9.0 — KHỚP lõi 0.8.0-beta.1  (examples\personal-assets)
```

The local registry is `templates/` and `examples/` of this checkout. To add more folders, set `OPENSILK_TEMPLATES=<dir>` (separate several with `;` on Windows, `:` elsewhere). A template whose manifest is wrong is listed with its error code and the fix, and the command exits with code 1.

## 2. Create an app

```bash
node tools/opensilk-template.mjs create my-notes --template minimal-app --dry-run   # the file plan, nothing written
node tools/opensilk-template.mjs create my-notes --template minimal-app --by "Your Name"
```

Before copying, the tool checks the template:

| Check | What is checked |
|---|---|
| TPL-1 | The manifest is valid. It may not carry commands (`scripts`, `hooks`, `postinstall`…). |
| TPL-2 | No path leaves the template folder: no `..`, no absolute path, no symlink pointing outside. |
| TPL-3 | The template supports the core version you have. |
| TPL-4 | The digest matches, so the files have not changed since the manifest was written. |
| TPL-5 | The template's code does not reach outside its folder (for example `../../packages/…`). |
| TPL-6 | The target folder is new or empty. Nothing is overwritten. |
| TPL-7 | The app name and other parameters match their patterns. |

The new app gets a `bizcity.template.lock.json` file. It records the template, version, digest, source, parameters, core version, time and who ran the command.

## 3. Run it and prove it

The app finds the core through its own `core.mjs`:

- inside this checkout, the core is found automatically;
- anywhere else, set `OPENSILK_CORE=<folder of your open-silk clone>`.

```bash
cd my-notes
cp .env.example .env            # set DATABASE_URL; the database name must contain _dev, _demo or _test
node run.mjs dev --create-db
TEST_DATABASE_URL=postgres://<user>:<password>@127.0.0.1:<port>/postgres node --test --test-concurrency=1 "test/*.test.mjs"
```

An app is not "done" until its acceptance tests pass on real PostgreSQL. A skipped test is not a pass.

A `personal-assets` app starts **without** the original approval and **without** installed modules. Look at the mockup and approve it yourself (`run.mjs preview`, then `run.mjs approve --by "<name>"`). Install the sample module only if you want it.

## 4. Make your own template

1. Put the app in a folder. Reach the core only through a `core.mjs` like the one in `templates/minimal-app`. Never use `../../packages`.
2. Write `bizcity.template.json`:
   - list every file to copy in `files`;
   - list the tests in `acceptance`;
   - list files that use the app name (`{{appName}}`) in `render`.
3. Run `node tools/opensilk-template.mjs digest <folder> --write`, then `check <folder>`.
4. After **any** change to the template's files, write the digest again. Otherwise `list` and the repo test (`packages/platform/test/khuon-mau.test.mjs`) report TPL-4.

<!-- [2026-12-05 05:16 PM Johnny Chu - Chu Hoàng Anh] DX-SLO -->
To measure how long this path takes (cold and warm, many runs, p50 / p95), see [Measure the first-app SLO](MEASURE-SLO.md).
