# Contributing to Open Silk

<!-- [2026-12-08 06:03 PM Johnny Chu - Chu Hoàng Anh] README-STANDARD — CONTRIBUTING.md for contributors (audit file-recommended) -->

Thanks for helping. Open Silk is the shared foundation that business apps build on: identity, permissions, documents, money, audit and upgrades. Changes here reach every app downstream, so the bar is clear and the checks are automatic. Follow the steps below and your PR moves fast.

## Run it locally

Node.js 22.12+ with `corepack`, then:

```bash
pnpm install
pnpm run build
pnpm test
```

## Before you open a PR

- `pnpm run typecheck` and `pnpm test` are green. `pnpm test` runs the whole chain of framework checks (money rules, boundaries, security, scoreboard) plus the unit tests.
- Bug fix: add a test that reproduces it first. Known failures and their tests live in [docs/LOI-DA-GAP.md](docs/LOI-DA-GAP.md).
- Read [AGENTS.md](AGENTS.md) first: architecture rules, which lane owns what, and how releases are cut. Releases and version changes are done by the maintainers.
- One PR, one change. Say what changed, why, and which commands you ran.
- No customer data, API keys or passwords in the repository.

## Where to start

- Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/KERNEL.md](docs/KERNEL.md).
- Money rules: [docs/R-MONEY.md](docs/R-MONEY.md).
- Roadmap: [docs/ROADMAP.md](docs/ROADMAP.md).

## License

Contributions are released under **GPL-2.0-or-later**, like the rest of the repository ([LICENSE](LICENSE)); names and logos follow [TRADEMARK.md](TRADEMARK.md). Opening a PR means you agree and have the right to contribute the content. If DCO is required, sign commits with `git commit -s`.

## Questions

Open an [issue](https://github.com/hoanganh8389/open-silk/issues). If Open Silk helps you, ⭐ star it.
