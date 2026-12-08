<!-- [2026-11-30 11:18 PM Johnny Chu - Chu Hoàng Anh] TAM-NHIN — README khởi tạo lại theo bản chủ gửi: One Business Document. One App.; ảnh tổng quan nền trắng đỏ-đen; thêm mục "kế toán từ một tài liệu, dữ liệu vẫn xuyên suốt". Câu văn viết "Open Silk" theo docs/BRAND.md §1. -->
<!-- [2026-12-02 11:53 PM Johnny Chu - Chu Hoàng Anh] TAM-NHIN — viết lại README theo bản chủ gửi: Vibe Anything. Build with Trust.; bảng 14 nỗi đau khi vibe code → giá trị; 7 nhóm giá trị cốt lõi; giữ bản hiện tại, mẫu code đã đo, cách cài, khối footer sinh tự động. -->
<!-- [2026-12-02 11:57 PM Johnny Chu - Chu Hoàng Anh] TAM-NHIN — chủ chốt: open-silk chuẩn tiếng Anh hướng quốc tế (open-ketoan giữ tiếng Việt, bản địa); README.md viết bằng tiếng Anh, bản tiếng Việt ở README.vi.md; tiêu đề "Open Silk — Start with 90% done". -->
<!-- [2026-12-06 03:43 PM Johnny Chu - Chu Hoàng Anh] POSITIONING — README theo bản chủ gửi 2026-12-06: thêm bảng thời gian ra ứng dụng theo loại phần mềm (mục tiêu, chưa đo), dự án xây trên Open Silk, skill soạn sẵn, từ khoá SEO; tầm nhìn "Anyone can build and own trustworthy software with AI."; định hướng: marketing ở opensilk-growth, kỹ thuật ở bizcity-platform, bằng chứng ở opensilk-benchmarks. -->
<p align="center"><b>English</b> · <a href="README.vi.md">Tiếng Việt</a></p>

<!-- [2026-12-06 03:49 PM Johnny Chu - Chu Hoàng Anh] POSITIONING — chủ yêu cầu giữ ảnh tổng quan docs/brand/opensilk-tong-quan.svg -->
<p align="center"><img src="docs/brand/opensilk-tong-quan.svg" alt="Open Silk — One Business Document. One App. A business document goes through AI + Open Silk and becomes a business application; CRM, POS, Inventory, Accounting and AI Agents are joined by one red thread: one identity for every customer, item and document. Vibe Fast · Build Trust · Connected by Design." width="820"></p>

# Open Silk — Start with 90% done

**One business document. One business application.**

<!-- [2026-12-07 11:39 AM Johnny Chu - Chu Hoàng Anh] TRUST-FIRST — chủ chốt 2026-12-07: "The Trust-First AI-Native Business Application Framework. Start with 90% done. Build with Dual Trust."; không giới hạn ở ERP; khối capabilities (20 năng lực + Dual Trust, trạng thái thật) sinh từ opensilk-growth -->
**The Trust-First AI-Native Business Application Framework.**

**Start with 90% done. Build with Dual Trust.**

<!-- [2026-12-07 11:59 PM Johnny Chu - Chu Hoàng Anh] README-STANDARD — section 1: opening talks to developers (control, time, tokens, ship fast) -->
You can already get an AI agent to write a sales app, an inventory tool or a CRM in an afternoon. The hard part shows up once it runs: who may see and change what, whether stock and revenue add up, and whether next month's upgrade loses data. Open Silk has most of that foundation built, with tests, so your agent spends its time and tokens on your business logic instead of rebuilding sign-in, permissions and master data. You package and ship a working app fast, and the code and the data stay yours.

<!-- [2026-12-07 04:25 PM Johnny Chu - Chu Hoàng Anh] README-PITCH — chủ 2026-12-07: ngắn, ít kỹ thuật, không chỉ ERP; sau tuyên ngôn đi theo nỗi lo → giải pháp → số đo → link skill và dự án; khối pitch sinh từ opensilk-growth brand/messaging.json › pitch -->
<!-- opensilk:pitch:start -->
Open Silk is an open source business application framework for people and AI. Any business software (accounting, stores, inventory, CRM, HR, services, internal tools), not only ERP.

### The questions every business app runs into

- **How do I run it, fix it and update it later?** Health checks are built in, every error is recorded so it is not repeated, and upgrades are rehearsed before they run.
- **Who can sign in, and who can see and change what?** Sign-in, roles and per-company data separation are ready. You only decide who does what.
- **How do I add features later without breaking it?** Add modules and plugins with one standard kit. The core stays the same.
- **Will the data get scattered and bloated as the app grows?** One shared list of customers, items and documents for every app, every change is recorded, and the database is checked for size and integrity.
- **Can I trust the stock, revenue and profit figures?** Business documents post to a real double-entry ledger in Open-Kế Toán.
- **Will my apps talk to each other, and do I own them?** Apps exchange data through APIs, MCP and events without sharing databases. Open source and self-hosted: the code and the data are yours.

**Open Silk answers these once, in a shared foundation, so neither you nor your AI starts from zero.**

### In numbers

- **13 of 20** foundation capabilities are ready (6 partial, 1 in its own repo). [See the list](#the-foundation-is-already-built-ai-does-not-rebuild-it).
- **97 / 100** on the core trust check: 26 of 27 checks pass. [Trust Scoreboard](https://github.com/hoanganh8389/open-silk/blob/main/docs/trust/TRUST-SCOREBOARD.md).
- **256** automated test files.
- **10 minutes** from one business document to a simple app with [Clone Everything](https://github.com/hoanganh8389/clone-everything).

<sub>Measured on 2026-12-07. 90% is our design target for the reusable foundation.</sub>

### Start from what you have

- A business document → [Clone Everything](https://github.com/hoanganh8389/clone-everything)
- An Excel file → [Excel to Anything](https://github.com/hoanganh8389/excel-to-anything)
- A screenshot of software → [Screenshot to Anything](https://github.com/hoanganh8389/screenshot-to-anything)
- [All skills](https://github.com/hoanganh8389/opensilk-skills) · Related projects: [open-ketoan](https://github.com/hoanganh8389/open-ketoan) (accounting) · [open-cake](https://github.com/hoanganh8389/open-cake) (CRM) · [open-kiot](https://github.com/hoanganh8389/open-kiot) (POS) · [opensilk-benchmarks](https://github.com/hoanganh8389/opensilk-benchmarks) (proof)
<!-- opensilk:pitch:end -->

[Start building](#start-building) · [How long does it take?](#how-long-does-it-take-to-build-business-software) · [Ready-made skills](#ready-made-skills-for-ai-agents) · [Related repositories](#related-repositories) · [For AI agents](#for-ai-agents) · [Releases](https://github.com/hoanganh8389/open-silk/releases)

<!-- [2026-12-07 11:59 PM Johnny Chu - Chu Hoàng Anh] README-STANDARD — section 2: the pain and why Dual Trust, with the real status -->
## The pain, and why Dual Trust

AI makes an app run. It does not make the figures right. A sales app that runs can still get stock, debt, cost of goods and profit wrong, let the wrong person change a document, or break on the next upgrade. Usually you find out when your accountant or your customer does.

Dual Trust checks both sides. The **technical standard** comes from OpenSilk Core: security, data integrity, permissions, transaction safety, upgrades, recovery, SelfCheck & SelfFix. The **business standard** comes from Business Specs + [Open-Kế Toán](https://github.com/hoanganh8389/open-ketoan): business rules, correct stock, revenue and expenses, document traceability, ledger reconciliation, accounting controls. The two-axis table closes the foundation list just below: [Dual Trust — the biggest difference](#dual-trust--the-biggest-difference).

<!-- [2026-12-08 12:27 AM Johnny Chu - Chu Hoàng Anh] README-STANDARD — bỏ ghi chú nội bộ khỏi README (chủ 2026-12-08) -->
Every check runs in the open on the [Trust Scoreboard](docs/trust/TRUST-SCOREBOARD.md), so you see exactly what each one tests.

<!-- opensilk:capabilities:start -->
## The foundation is already built: AI does not rebuild it

- AI does not need to rebuild the foundation.
- People do not need to become technical experts.
- Both focus on the business, using ready-made skills: Clone Everything, Excel to Anything, Screenshot to Anything.

| # | What AI usually rebuilds | OpenSilk capability | Status |
| ---: | --- | --- | --- |
| 1 | Bootstrapping the application | [Universal App Runner](https://github.com/hoanganh8389/open-silk/blob/main/packages/server/src/index.ts) | 🟡 Partial — runner and CLI exist; validate / plan / build / start still to come |
| 2 | Database | [PostgreSQL Foundation](https://github.com/hoanganh8389/open-silk/blob/main/packages/platform/src/db/client.ts) | ✅ Available |
| 3 | Database change management | [Safe Migration](https://github.com/hoanganh8389/open-silk/blob/main/packages/platform/src/db/migrate.ts) | ✅ Available |
| 4 | Sign-in and identity | [Identity Framework](https://github.com/hoanganh8389/open-silk/blob/main/packages/platform/src/core/auth.ts) | ✅ Available |
| 5 | Permissions | [Permission Framework](https://github.com/hoanganh8389/open-silk/blob/main/packages/platform/src/core/roles.ts) | 🟡 Partial — roles and row-level security enforced; new policy engine runs in shadow mode |
| 6 | Multiple units and branches | [Multi-tenant / Multi-site](https://github.com/hoanganh8389/open-silk/blob/main/packages/platform/src/db/site-provisioner.ts) | 🟡 Partial — isolation and backup / restore tested; multi-site migration not yet tested |
| 7 | Partner master data | [Contact Master](https://github.com/hoanganh8389/open-silk/blob/main/packages/catalog/src/partner.ts) | ✅ Available |
| 8 | Item and asset master data | [Universal Item Framework](https://github.com/hoanganh8389/open-silk/blob/main/packages/platform/src/core/item-record.ts) | ✅ Available |
| 9 | Business documents | [Universal Document Framework](https://github.com/hoanganh8389/open-silk/blob/main/packages/platform/src/core/document-spine.ts) | ✅ Available |
| 10 | Approval workflows | [Workflow Framework](https://github.com/hoanganh8389/open-silk/blob/main/packages/platform/src/core/workflow.ts) | ✅ Available |
| 11 | CRUD screens | [View Framework](https://github.com/hoanganh8389/open-silk/blob/main/packages/web-shell/src) | ✅ Available |
| 12 | Dashboards and lookup | [Reporting & Search](https://github.com/hoanganh8389/open-silk/blob/main/packages/platform/src/core/report.ts) | 🟡 Partial — reports, search and dashboard exist; quick search (Ctrl K) and background reports still to come |
| 13 | Modules and plugins | [Module SDK](https://github.com/hoanganh8389/open-silk/blob/main/packages/module-sdk/src) | ✅ Available |
| 14 | Application integration | [API / MCP Contracts](https://github.com/hoanganh8389/open-silk/blob/main/packages/contracts/src) | ✅ Available |
| 15 | Data sync | [Outbox / Inbox](https://github.com/hoanganh8389/open-silk/blob/main/packages/platform/src/core/sync-inbox.ts) | ✅ Available |
| 16 | Change history | [Audit & Traceability](https://github.com/hoanganh8389/open-silk/blob/main/packages/platform/src/core/audit.ts) | ✅ Available |
| 17 | Accounting entries | [Open-Kế Toán](https://github.com/hoanganh8389/open-silk/blob/main/packages/contracts/src/documents.ts) | 🔗 Separate repo — double-entry ledger lives in open-ketoan; OpenSilk holds the posting contract |
| 18 | System health checks | [SelfCheck / DB Doctor](https://github.com/hoanganh8389/open-silk/blob/main/packages/cli/src/doctor.mjs) | ✅ Available |
| 19 | Fixing errors and preventing repeats | [SelfFix / Failure Ledger](https://github.com/hoanganh8389/open-silk/blob/main/tools/kiem-loi-da-gap.mjs) | 🟡 Partial — failure ledger shipped; automatic repair has one recipe so far |
| 20 | Upgrades without data loss | [Compatibility & Data Continuity](https://github.com/hoanganh8389/open-silk/blob/main/tools/kiem-ban-phat-hanh.mjs) | 🟡 Partial — release checks and upgrade drills exist; the cross-app release matrix still has failures and skips |

<sub>13 available with code + tests · 6 partial · 1 in a separate repo. Checked on open-silk `3c79fa6`, 2026-12-07; click a capability to see the code.</sub>

### Dual Trust — the biggest difference

AI can build a sales app very fast. But an app that runs is not necessarily correct about stock, debt, cost of goods and profit.

| Technical Trust · OpenSilk Core | Business Trust · Business Specs + Open-Kế Toán |
| --- | --- |
| Security | Business standards |
| Data integrity | Correct stock figures |
| Permissions | Correct revenue and expenses |
| Transaction safety | Document traceability |
| Upgradability | Ledger reconciliation |
| System recovery | Accounting controls |
| SelfCheck & SelfFix | Basis for tax reports |

<sub>Every check runs in the open: see each one on the [Trust Scoreboard](https://github.com/hoanganh8389/open-silk/blob/main/docs/trust/TRUST-SCOREBOARD.md).</sub>
<!-- opensilk:capabilities:end -->

<!-- [2026-12-07 04:25 PM Johnny Chu - Chu Hoàng Anh] README-PITCH — giữ từ khoá SEO chính, dời xuống dưới khối năng lực -->
Use it to **build ERP with AI**, as a **master data framework for TypeScript**, as a **multi-tenant ERP starter kit**, or to run **self-hosted AI-generated business apps** whose code and data you own. It works with **Claude Code, Cursor, Codex, Gemini CLI** and other coding agents.

## How long does it take to build business software?

> Targets for the first working version of the main workflow. Reproducible runs: [opensilk-benchmarks](https://github.com/hoanganh8389/opensilk-benchmarks) · quoting rules: [POSITIONING](https://github.com/hoanganh8389/opensilk-growth/blob/main/docs/POSITIONING.md#numbers-we-may-say-and-how).

Counted from a finished business document to the **first working version of the main workflow**: real persistence, acceptance tests passing. Three ways of working:

- **From scratch:** the AI builds everything with no foundation.
- **Open Silk, no skill:** the AI uses the Open Silk core with free-form prompts.
- **Open Silk + skill:** the AI uses the core and the [ready-made skill](#ready-made-skills-for-ai-agents) for that kind of software.

| Software | From scratch (estimate) | Open Silk, no skill (target) | Open Silk + skill (target) |
| --- | --- | --- | --- |
| **Business accounting** (double-entry, documents, basic reports) | 4–8 weeks | 1–2 weeks | 1–3 days |
| **Inventory management** (receipts, issues, stocktake, balances) | 2–4 weeks | 3–5 days | 4–8 hours |
| **Pawn shop** (contracts, interest, renewals, liquidation) | 3–5 weeks | about 1 week | 1–2 days |
| **Fashion and clothing store** (POS, size/colour, per-store stock) | 3–6 weeks | about 1 week | 1–2 days |
| **CRM and customer care** (contacts, deals, history) | 2–4 weeks | 3–5 days | 4–8 hours |
| **One Excel file** into a data-entry and reporting app | 1–2 weeks | 1–2 days | 1–2 hours |
| **One business document** into a simple app (first workflow) | 1–2 weeks | about 1 day | **10 minutes** ([Clone Everything](https://github.com/hoanganh8389/clone-everything)) |

**How to read it:** the two right-hand columns use the same foundation; the only difference is whether the AI is guided by a skill for that domain. A skill spares the AI from guessing data structures, posting order and acceptance tests, so it needs fewer correction rounds and fewer tokens. The real difference will be published by the benchmark, not by this table.

**Not included in these numbers:** staff training, initial data entry, bank/tax/shipping integrations, review by an accountant, server deployment and the safety controls required before real operations. See [Dual Trust](#dual-trust--the-foundation-of-confidence).

<!-- [2026-12-07 11:59 PM Johnny Chu - Chu Hoàng Anh] README-STANDARD — section 3: point to the measured numbers with date and source -->
**Measured so far:** the numbers in [In numbers](#in-numbers) above (capabilities, trust check, test files) carry their date and source.

<!-- [2026-12-07 11:59 PM Johnny Chu - Chu Hoàng Anh] README-STANDARD — section 4: setup in three commands, prerequisites, planned parts marked -->
## Start building

You need Git, Node.js 22.12+, pnpm 9.15.9 and PostgreSQL 15+. Three commands give you your own app folder next to the core:

```bash
git clone https://github.com/hoanganh8389/open-silk.git && cd open-silk
pnpm install && pnpm run build
node tools/opensilk-template.mjs create my-business --template minimal-app --to ../my-business
```

Then in `../my-business`: copy `.env.example` to `.env`, set `OPENSILK_CORE` and `DATABASE_URL`, run `node run.mjs dev --create-db` and open the URL it prints (default `http://127.0.0.1:8150/`). Step by step, with tests: [Run a real local app, step by step](#run-a-real-local-app-step-by-step). This is the checkout-based development template; a one-command runner from a release (UAR `validate / plan / build / start`) is planned.

### For people — give AI your business document

You do not need to start by learning a framework. Describe the work you want to manage: the people, data, daily workflows, approvals, reports and outcomes. Tell your coding agent:

> Build my application on https://github.com/hoanganh8389/open-silk. Read the README, AGENTS.md and the available templates. Create a separate repository that I own, reuse the core and follow the Universal App Runner direction. Start with one useful end-to-end workflow that runs on real storage. Verify the relevant technical and business rules, show me the running app, and tell me what has not yet been verified. Do not rebuild the core or claim that a demo is production-ready.

Attach your business document. [Clone Everything](https://github.com/hoanganh8389/clone-everything) is the companion initiative for turning business knowledge into applications.

<!-- [2026-12-07 11:59 PM Johnny Chu - Chu Hoàng Anh] README-STANDARD — section 6: each skill with use-it-when and a sample prompt or command -->
## Ready-made skills for AI agents

Don't make developers learn Open Silk first. Make their AI agents know how to use it.

| Skill | Use it when | Try |
| --- | --- | --- |
| [**opensilk-start**](https://github.com/hoanganh8389/opensilk-skills) | You are starting out and want the agent to pick the right foundation | `npx skills add hoanganh8389/opensilk-skills --skill opensilk-start`, then: *"Build a small inventory app on OpenSilk. Reuse the core, don't rebuild it."* |
| [**clone-everything**](https://github.com/hoanganh8389/clone-everything) | You have a business document and want an app | `node clone-everything/cli.ts new my-app/business-doc.md`, fill it in, then `node clone-everything/cli.ts check my-app/business-doc.md` |
| [**excel-to-anything**](https://github.com/hoanganh8389/excel-to-anything) | You have an Excel file and want a working app | `npx skills add hoanganh8389/excel-to-anything`, then: *"Turn sales.xlsx into a data-entry and reporting app."* |
| [**screenshot-to-anything**](https://github.com/hoanganh8389/screenshot-to-anything) | You have a screenshot of software and want to rebuild and own it | `npx skills add hoanganh8389/screenshot-to-anything`, then: *"Rebuild the app in this screenshot so I own the code and the data."* |
| [**opensilk-init**](https://github.com/hoanganh8389/opensilk-agent-kit) | You want an app or module on the core: POS, inventory, internal tools | *"Use opensilk-init to start a POS module on OpenSilk."* |
| [**opensilk-accounting**](https://github.com/hoanganh8389/opensilk-accounting-kit) | You need accounting, or want a POS / shop / CRM to post to a ledger | *"Use opensilk-accounting to post this shop's sales to the Open-Kế Toán ledger."* |
| [**opensilk-crm**](https://github.com/hoanganh8389/opensilk-crm-kit) | You want a CRM, customer database or shared inbox | *"Use opensilk-crm to build a customer database with a shared inbox."* |
| [**opensilk-erp**](https://github.com/hoanganh8389/opensilk-erp-kit) | You want sales, purchasing, inventory, accounting and customers together, multi-tenant | *"Use opensilk-erp to set up sales, purchasing and inventory for two companies."* |

In Claude Code, `/plugin marketplace add hoanganh8389/opensilk-skills` then `/plugin install opensilk-skills@opensilk-skills` installs the set. Kit skills need their kit; `opensilk-start` fetches it with your approval.

<!-- [2026-12-07 11:59 PM Johnny Chu - Chu Hoàng Anh] README-STANDARD — section 7: related repositories in one table (merged "Projects built on Open Silk" and "One foundation. Many applications.") -->
## Related repositories

**One foundation. Many applications.** Open Silk is a small core. Each domain is its own repository, connected through contracts and ports rather than reading each other's databases.

| Repository | What it does | Status |
| --- | --- | --- |
| [**open-ketoan**](https://github.com/hoanganh8389/open-ketoan) | Vietnamese accounting engine (TT99), double-entry: sales, purchases and stock moves post to a real ledger | Accounting source of truth |
| [**open-cake**](https://github.com/hoanganh8389/open-cake) | Web CRM; `contact_id` is the axis across every customer channel | In development |
| [**open-kiot**](https://github.com/hoanganh8389/open-kiot) | Retail POS for store chains; the till keeps selling when accounting is offline | API skeleton and pricing engine built; checkout planned |
| [**clone-everything**](https://github.com/hoanganh8389/clone-everything) · [**excel-to-anything**](https://github.com/hoanganh8389/excel-to-anything) · [**screenshot-to-anything**](https://github.com/hoanganh8389/screenshot-to-anything) | A business document, an Excel file or a screenshot into an app you own | Kits and skills |
| [**vibe-to-production**](https://github.com/hoanganh8389/vibe-to-production) | Take an app you already built with AI to production: read-only audit, acceptance gates, release passport | `0.1.0-alpha.0`, not released |
| [**opensilk-skills**](https://github.com/hoanganh8389/opensilk-skills) · [**agent-kit**](https://github.com/hoanganh8389/opensilk-agent-kit) · [**erp-kit**](https://github.com/hoanganh8389/opensilk-erp-kit) · [**accounting-kit**](https://github.com/hoanganh8389/opensilk-accounting-kit) · [**crm-kit**](https://github.com/hoanganh8389/opensilk-crm-kit) | Agent Skills catalog and domain starter kits for coding agents | Kits and skills |
| [**opensilk-benchmarks**](https://github.com/hoanganh8389/opensilk-benchmarks) | Reproducible benchmark behind any time or token number | Open method, tasks and run harness |
| [**opensilk-growth**](https://github.com/hoanganh8389/opensilk-growth) · [**bizcity-platform**](https://github.com/hoanganh8389/bizcity-platform) · [**bizcity-open-setup**](https://github.com/hoanganh8389/bizcity-open-setup) | Positioning and wording · standards and conformance · provisioning and operations | Docs and tools |

**Upcoming business-spec repositories** (pawn shop, fashion, inventory, restaurant and more) are registered centrally in [registry/repositories.json](https://github.com/hoanganh8389/opensilk-growth/blob/main/registry/repositories.json) of [opensilk-growth](https://github.com/hoanganh8389/opensilk-growth) and added to this table once public. Real integration maturity: [ECOSYSTEM](docs/ECOSYSTEM.md).

<!-- [2026-12-07 11:59 PM Johnny Chu - Chu Hoàng Anh] README-STANDARD — deep technical material starts here (after section 7) -->
---

## Why Open Silk exists

AI has made writing software accessible to almost everyone. But an application that looks good and runs is not necessarily safe, correct or ready to run a business.

Can you trust the inventory? The revenue? The profit? Can your staff use it every day? Can you explain a number to your accountant, protect your data and upgrade the app without losing its history?

People should not have to become database engineers, security experts or accountants before they can build useful software. AI should not have to solve the same foundational problems from scratch for every customer.

**Our vision:** Anyone can build and own trustworthy software with AI.

**Our mission:** Democratize ownership of technology, data and business operations, so people and AI can build, use, replace and upgrade applications independently as one continuous, trusted, self-owned system.

<sub>Vision, mission, values and the numbers we publish are maintained in [opensilk-growth › POSITIONING](https://github.com/hoanganh8389/opensilk-growth/blob/main/docs/POSITIONING.md); technical rules in [bizcity-platform](https://github.com/hoanganh8389/bizcity-platform).</sub>

## Dual Trust — the foundation of confidence

| Technical Trust | Business & Accounting Trust |
| --- | --- |
| Secure access and data isolation | Consistent master data and business documents |
| Reliable transactions and safe retries | Traceable inventory, revenue, cost and debt |
| Permissions, audit trails and diagnostics | Business rules and accounting controls |
| Tested changes, migrations and upgrades | Reconciled figures and evidence behind reports |
| Operability, recovery and data continuity | A foundation for management reporting, accounting and tax compliance |

**Running is not the same as being correct. A technically correct app is not necessarily a business-correct app.**

Open Silk provides common contracts, runtime, controls and verification mechanisms. [Open-Kế Toán](https://github.com/hoanganh8389/open-ketoan) owns accounting semantics, posting, ledger, costing and applicable Vietnamese accounting/tax rules. Business apps integrate through the defined contracts and ports; they must not create competing ledgers or bypass accounting controls.

Not every app needs accounting. A personal notebook or task manager may need only Technical Trust. A retail or manufacturing app needs the business controls and accounting capabilities relevant to its scope. Declare applicability and load only what is needed.


See the [Lean Dual Trust canon](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/canon/LEAN-DUAL-TRUST-CANON.md) and [Dual Trust UI](docs/ui/DUAL-TRUST.md).

## What you get

| You and AI focus on | The reusable foundation provides or is being developed to provide |
| --- | --- |
| Your fields and business rules | Entity, master data and capability registries |
| Your processes and approvals | Document lifecycle, versioning and workflow |
| Your staff and their responsibilities | Identity, authorization and workspace isolation |
| Your screens and useful reports | Declarative screens, search, import/export and reporting |
| Your application and integrations | Universal App Runner, REST/MCP, events and sync |
| Your acceptance criteria | Trust checks, audit evidence, tests and diagnostics |

Applications own their business code, deployment and data. Common capabilities belong to the shared core; business-specific behavior belongs to modules, policies, specs and skills. A new app must not rebuild an existing core capability.

```text
Your business document
        ↓
AI + reusable business knowledge
        ↓
Your independent application repository
        ↓
Open Silk Foundation + Universal App Runner
        ↓
Technical Trust + applicable Business & Accounting Trust
        ↓
A running, usable, verifiable application you own
```

**Small Core. Unlimited Business.** Standalone by default. Connected by design. Independent applications can exchange data through stable identities, documents, APIs and events without sharing each other's databases.

## Run a real local app, step by step

This is the current checkout-based development template, not the finished released UAR generator. It gives you a separate app folder with a real PostgreSQL-backed list, form, detail, activity and module mechanism.

Prerequisites: Git, Node.js 22.12+, pnpm 9.15.9, PostgreSQL 15+ and a database account allowed to create a development database. Run in a POSIX shell (adapt environment commands for PowerShell).

```bash
git clone https://github.com/hoanganh8389/open-silk.git
cd open-silk
pnpm install
pnpm run build
# Record the exact source revision used for this development app.
git rev-parse HEAD
node tools/opensilk-template.mjs list
node tools/opensilk-template.mjs create my-business --template minimal-app --to ../my-business
cd ../my-business
cp .env.example .env
```

Edit `.env`: point `OPENSILK_CORE` to the absolute path of the built core checkout and `DATABASE_URL` to your own local development PostgreSQL database (name includes `_dev`, `_demo` or `_test`). Then:

```bash
node run.mjs dev --create-db
```

Open the URL printed by the runner (default `http://127.0.0.1:8150/`). Create a record, search it, edit it and reload the page. Adapt the entity in `module.mjs`, add new migrations and test the workflow.

```bash
# Replace this example URL with your disposable test database credentials.
TEST_DATABASE_URL=postgres://postgres:dev@127.0.0.1:5432/postgres \
  node --test --test-concurrency=1 "test/*.test.mjs"
```

The sample uses a local development key, not production authentication. Do not expose it publicly or use a production database. A skipped database test is not a pass. Initialize Git in the new app folder, ignore `.env`, secrets and local data, and commit only app-owned source and configuration. The customer owns the new repository; the shared core stays outside it.

Read the [minimal app guide](templates/minimal-app/README.md) for exact setup. For item/inventory/POS/accounting extensions, see [item-business-app](templates/item-business-app/README.md), a lifecycle starter rather than a full runnable business app.

## For AI agents

**Your goal is an accepted working application, not generated code.**

### 1. Discover, reuse, build, verify

1. Read [AGENTS.md](AGENTS.md), the applicable [standard](https://github.com/hoanganh8389/bizcity-platform), [UAR documentation](docs/uar/README.md), and [current server API](packages/server/README.md). Check actual releases, templates, compatibility and available capabilities before generating anything.
2. Convert the user's document into a versioned business spec: roles, entities, lifecycle, business invariants, reports, accounting applicability and acceptance examples. Ask only questions that materially block a correct first workflow; record assumptions.
3. Create a **new customer-owned repository**. Choose a compatible template or existing module first. Use core dependencies, not copied core source. Pin compatible versions together. Never silently fall back to a different core or invent an API.
4. Build the smallest complete workflow with real persistence and a usable screen. Prefer declarative entities, screens, actions, documents and lifecycle policies. For item flows use the applicable Universal Item Framework contracts and write gates. For financial posting use the accounting owner's verified interface; do not write directly into ledger tables.
5. Run the app and acceptance tests. Verify authorization, tenant isolation, validation, duplicate submissions, transactions, data persistence and the applicable business/financial invariants. Record failures, add regression tests, and contribute reusable fixes upstream through the Failure Ledger process.
6. Deliver the repository, running URL, quickstart, test evidence, version pins, known gaps and next steps. Never mark skipped, stale or missing checks as verified. Obtain human acceptance before treating the app as ready for real operations.

### 2. Universal App Runner (UAR) — the independent-app path

**One Core. One Runner. Infinite Applications.**

UAR lives in `@bizcity/server`. The app supplies its modules, migrations and business logic; the runner assembles the shared runtime. Use compatible release artifacts, verify their checksums when provided, and pin them together. See the [server README](packages/server/README.md) for the current API and the [acceptance matrix](docs/uar/50-NGHIEM-THU.md) for actual coverage.

The following is an API wiring example, not a complete app or a one-command installer. It assumes a real `modules.mjs`, installed dependencies, correct environment and a separately prepared database with migrations and modules already applied/installed.

```js
import { createServer } from '@bizcity/server';
import modules from './modules.mjs';

const server = await createServer({
  modules,
  migrations: [{ name: 'my-business', dir: './db/migrations' }],
});
await server.start({ port: 4100 });
process.on('SIGTERM', () => server.close());
```

UAR handles runtime composition, module planning, configuration, health/readiness and shutdown; its current experimental API also supports lock generation, observability and optional event loops. Production start must not migrate or install modules implicitly. Use the documented separate preparation operations. Check the actual release's API before use.

Target shape for a customer repo (illustrative, not a claim that every file is generated today):

```text
my-business/
  README.md                # How to run and verify
  AGENTS.md                # Agent rules and domain boundaries
  business/                # Specs, rules, acceptance examples
  bizcity.app.json         # App manifest, per current schema
  bizcity.lock.json        # Generated lock, where supported
  package.json             # Pinned Open Silk dependencies
  modules.mjs              # App module registration
  modules/                 # Business-specific declarations and logic
  db/migrations/           # App-owned migrations only
  main.mjs                 # Thin UAR entry point
  test/                    # Technical and business acceptance
```

Do not assume the template generator already creates this full UAR layout. The checkout template and experimental package path are distinct today. Use the checkout quickstart for a first local demo; adopt the released UAR path when its relevant acceptance gates pass. Do not create a private bootstrap framework to bridge the gap.

### 3. Definition of a useful first result

- A separate repository with reproducible setup and a running app on real storage.
- One meaningful user workflow completed through the real application, not a mock screen.
- A clear accounting scope: required, conditional, not applicable or undetermined.
- Evidence of relevant technical and business tests, including failures and skipped checks.
- A clear distinction between local demo, verified application scope and production readiness; real deployment additionally requires security, recovery, operational and applicable compliance checks.

## Principles and project status

**Where direction lives.** Marketing and communication direction (vision, mission, values, value statement, publishable numbers): [opensilk-growth](https://github.com/hoanganh8389/opensilk-growth/blob/main/docs/POSITIONING.md). Technical direction (standards, contract schemas, conformance checks): [bizcity-platform](https://github.com/hoanganh8389/bizcity-platform). Proof behind any measured number: [opensilk-benchmarks](https://github.com/hoanganh8389/opensilk-benchmarks).

**Lean Dual Trust:** Zero Core Duplication · Minimal Kernel · Business as Extension · API/MCP First · Pay for What You Use · Stable Contracts · Trust Without Bloat.

Releases: [0.7.8](https://github.com/hoanganh8389/open-silk/releases/tag/v0.7.8) is the latest stable release; [0.8.0-beta.5](https://github.com/hoanganh8389/open-silk/releases/tag/v0.8.0-beta.5) is the beta that ships the UAR packages, so expect breaking changes between betas. For the newest version, see [releases](https://github.com/hoanganh8389/open-silk/releases) and the [CHANGELOG](CHANGELOG.md).

| Reference | Purpose |
| --- | --- |
| [Foundation](docs/FOUNDATION.md) · [Architecture](docs/ARCHITECTURE.md) · [Kernel](docs/KERNEL.md) | Core design and boundaries |
| [AGENTS.md](AGENTS.md) · [UAR](docs/uar/README.md) | Agent instructions and runtime roadmap |
| [Progress](docs/PROGRESS.md) · [Roadmap](docs/ROADMAP.md) · [Scoreboard](docs/scoreboard/SCOREBOARD.md) | Evidence and maturity |
| [Trust Scoreboard](docs/trust/TRUST-SCOREBOARD.md) · [Known failures](docs/LOI-DA-GAP.md) | Trust and learning from failures |

<!-- opensilk:faq:start -->
## Frequently asked questions

### What is OpenSilk?

OpenSilk is the Trust-First AI-Native Business Application Framework: an open source TypeScript foundation on which people and AI agents build business software, with technical and accounting trust built in. It is not limited to ERP.

### What can I build with it?

Any business software: accounting, stores and POS, inventory, CRM, HR, services and internal tools. Sign-in, roles, per-company data separation, master data, documents and sync are already there, so your agent writes only your business logic.

### How is it different from Odoo or ERPNext?

Odoo and ERPNext are complete ERP products written in Python: you install them, then configure and extend them inside their own platform. OpenSilk is a TypeScript foundation you build your own app on, together with an AI agent; you own the code of the app you ship. Accounting lives in a separate engine, Open-Kế Toán, that your app posts to.

### Why not just let an AI agent write the whole app from scratch?

An agent can write a sales or inventory app in an afternoon. The hard part comes after it runs: who may see and change what, whether stock, debt, cost of goods and profit add up, and whether the next upgrade breaks it. OpenSilk ships those foundations ready (Dual Trust: Technical Trust plus Business & Accounting Trust), so the agent spends its tokens on what is unique to your business.

### Does it handle Vietnamese accounting?

Yes, through Open-Kế Toán, an open source Vietnamese accounting engine (TT99): every sale, purchase and stock move posts to a double-entry ledger.

### Which AI coding agents work with it?

Claude Code, Cursor, Codex and Gemini CLI, through the OpenSilk Agent Skills. Clone Everything turns one business document into a working app; Excel to Anything and Screenshot to Anything start from a spreadsheet or from screenshots.

### What does it cost, and what is the license?

The software is free and open source under GPL-2.0-or-later. You can self-host it on your own server or run it on the Bizcity cloud.
<!-- opensilk:faq:end -->

<!-- opensilk:scoreboard:start -->
## Vision and scoreboard for AI-built business applications

**Vision:** Anyone can build and own trustworthy software with AI.

**Mission:** Democratize ownership of technology, data and business operations, so people and AI can build, use, replace and upgrade applications independently as one continuous, trusted, self-owned system.

**North Star:** Time and cost to turn a business intent into a correct, safe, verifiable and maintainable result, not lines of code generated.

| North Star metric | D90 target | D365 target |
| --- | ---: | ---: |
| PE03 · Cost per accepted app reduction | ≥ 40 % | ≥ 60 % |
| PE04 · Time to trusted app reduction | ≥ 50 % | ≥ 70 % |
| AD11 · Organic agent selection rate | ≥ 15 % | ≥ 35 % |
| BR03 · Business reuse rate | ≥ 40 % | ≥ 65 % |
| FW01 · Verified learning conversion | ≥ 75 % | ≥ 95 % |
| FW03 · Known error recurrence | ≤ 15 / 1000 runs | ≤ 4 / 1000 runs |
| TR08 · Context continuity task success | ≥ 90 % | ≥ 98 % |
| AP01 · Repeat adoption | ≥ 35 % | ≥ 60 % |
| AP03 · Verified cross-app agent task rate | ≥ 90 % | ≥ 98 % |

<sub>D90 and D365 targets. Live status, evidence and all 59 metrics: [OpenSilk Agent Adoption Scoreboard](https://github.com/hoanganh8389/opensilk-growth/blob/main/reports/scoreboard.md) · strategy: [Bizcity Agent-Centric](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/strategy/BIZCITY-AGENT-CENTRIC-STRATEGY.md).</sub>
<!-- opensilk:scoreboard:end -->

## License and community

<!-- [2026-12-08 07:59 PM Johnny Chu - Chu Hoàng Anh] GEO-2 — LICENSE holds only the GPL-2.0 text so GitHub detects it; scope, authorship and trademark notes moved to NOTICE -->
[GPL-2.0-or-later](LICENSE) · [Notice](NOTICE). Open Silk is a BizCity product. [Trademarks](TRADEMARK.md) · [Brand](docs/BRAND.md). Open source does not mean zero hosting, AI, implementation or operating cost. Review licensing obligations when distributing software.

**Own your code. Own your data. Own your future.**

<!-- opensilk:footer:start -->
---

## [Clone Everything](https://github.com/hoanganh8389/clone-everything)

**Start with 90% done.**

One Business Document. One App. 10 Minutes.

- 90% of the foundation is ready.
- Focus on your unique business logic.
- Build with trust.
- Connect applications by design.
- Own your code. Own your data.

**[Powered by OpenSilk](https://github.com/hoanganh8389/open-silk).**

⭐ [Star OpenSilk on GitHub](https://github.com/hoanganh8389/open-silk) · [Report an issue](https://github.com/hoanganh8389/open-silk/issues) — Built in the open by the OpenSilk maintainers.

<sub>90% is our design target for the reusable foundation.</sub>
<!-- opensilk:footer:end -->

<!-- opensilk:contact:start -->
**Contact:** Johnny Chu (Chu Hoàng Anh)

📞 0931576886 · ✉️ [hoanganh.itm@gmail.com](mailto:hoanganh.itm@gmail.com) · [x.com/hlvchu](https://x.com/hlvchu) · [x.com/johnnychubiz](https://x.com/johnnychubiz) · [bizcity.vn](https://bizcity.vn)
<!-- opensilk:contact:end -->
