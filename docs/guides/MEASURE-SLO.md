<!-- [2026-12-05 05:16 PM Johnny Chu - Chu Hoàng Anh] DX-SLO — guide: measure "clean clone → running app" the way the DX/AX spec §11 and the Agent Adoption Scoreboard (ZF03, ZF04) require. -->
# Measure the first-app SLO

`tools/do-slo-dx.mjs` repeats one thing: a clean clone becomes a running app that accepts one write. It times every step and writes numbers the [Agent Adoption Scoreboard](https://github.com/hoanganh8389/opensilk-growth/blob/main/reports/scoreboard.md) can use for **ZF03** (time to the first sample app) and **ZF04** (first-run success). It does not call any AI API, so it costs no tokens.

## One run

1. `git clone` of this checkout at a fixed commit.
2. `pnpm install --frozen-lockfile`
3. `pnpm run build`
4. `tools/opensilk-template.mjs create slo-app --template minimal-app` into a folder **outside** the clone.
5. `run.mjs dev --create-db` on a throw-away database `slo_<id>_dev`, until `/api/v1/system/health/ready` answers 200.
6. Smoke test: write one record through the API and read it back.

A step that fails stops the run and is recorded. The work folder and the database are removed afterwards (`--keep` keeps the folder).

## Run it

```bash
node tools/do-slo-dx.mjs run --n 10 --profile windows-dev --cache warm \
  --db postgres://<user>:<password>@127.0.0.1:<port>/postgres --out ../oslo-do-slo
node tools/do-slo-dx.mjs report --out ../oslo-do-slo \
  --actuals ../oslo-do-slo/actuals.json --catalog <bizcity-platform>/docs/standard/metrics/opensilk-agent-adoption.json
```

- `--db` must point at a **throw-away** PostgreSQL server (for example the test server of this repo); the tool creates and drops only databases named `slo_<id>_dev`.
- `--profile` must match the machine: `windows-dev` runs on Windows, `linux-ref` on Linux (the reference profile is Docker `node:24.15.0-bookworm`). A wrong label is refused, because it would contaminate the scoreboard.
- `--cache cold` uses a brand-new pnpm store, so dependency download time (and network) is counted; `--cache warm` uses the store of the machine. Cold and warm are always reported separately.
- `--dry-run` prints the plan (profile, commit, steps) and starts nothing.

## How the numbers are made

| Rule | Why |
| --- | --- |
| Failed runs stay in the denominator of the success rate | no flattering the rate by dropping bad runs |
| A Windows native crash (exit `3221226505`, open-silk L-160) is `invalid` with its reason and left out | it is a Node problem on Windows, not the code under test; the number of such runs is reported |
| The median is nearest-rank (a value that was actually measured); p95 is published only from 20 runs | no invented precision |
| Status stays `unknown` below **10** valid runs per profile × cache mode, or when no catalog is given | R-SB-1: a metric is `pass` only with a value, a sample size and evidence |

The actuals file passes `tools/scoreboard-check.mjs` of bizcity-platform. To publish, put the rows into `registry/scoreboard-actuals.json` of opensilk-growth with a PR.

## What a single run tells you

One run is not a baseline. On 2026-12-05 two runs on `windows-dev` with a warm pnpm store took 90.4 s and 75.8 s, with the build the longest step (65.5 s and 53.7 s). That spread is itself the reason to repeat.
