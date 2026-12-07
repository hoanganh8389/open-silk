# UAR · 10 — Kiến trúc: repo lõi, repo nghiệp vụ, repo khách theo chuẩn Universal App Runner

<!-- [2026-12-05 02:35 PM Johnny Chu - Chu Hoàng Anh] UAR-00 — cụ thể hoá repo lõi (open-silk) và repo nghiệp vụ (open-cake, open-ketoan làm mẫu) theo UAR; quyết định ở ADR-0012 (đề xuất) -->

> **One Core. One Runner. Infinite Applications.** Lõi chạy, app chỉ viết nghiệp vụ.
>
> Tài liệu này là **TO-BE đề xuất**. Mỗi mục ghi rõ: *đã có* (dẫn file), *sửa*, *xây mới*, *hoãn*. Quyết định cần chủ chốt nằm ở [ADR-0012](../adr/ADR-0012-universal-app-runner.md). Hiện trạng có bằng chứng ở [00-AUDIT-GAP](00-AUDIT-GAP.md).

## 1. Ba lớp, ba loại repo

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ Lớp 3 — Repo khách (Customer Extension)                                    │
│   vd. computer-shop-extension: bizcity.app.json + 1–3 module + test        │
│   KHÔNG chứa: lõi, catalog, server, kernel kế toán                         │
├────────────────────────────────────────────────────────────────────────────┤
│ Lớp 2 — Repo nghiệp vụ (Business Distribution)                             │
│   open-cake (Care Kernel, CRM, kênh, đơn) · open-ketoan (sổ cái, thuế,     │
│   giá vốn, kho, công nợ) · open-pos (sau)                                  │
│   = bizcity.app.json + modules/ + kernel thuần + migration lịch sử         │
├────────────────────────────────────────────────────────────────────────────┤
│ Lớp 1 — Repo lõi (open-silk)                                               │
│   @bizcity/contracts · platform · module-sdk · catalog · web-shell ·       │
│   accounting-contracts · server (MỚI) · cli (MỚI) · testing (MỚI, dev)     │
└────────────────────────────────────────────────────────────────────────────┘
        ▲ phụ thuộc qua tarball GitHub Release có integrity (không vendor, không symlink)
```

Luật chiều phụ thuộc (kiểm bằng `tools/kiem-ranh-gioi.mjs` + `kiem-khung.mjs` đã có, mở rộng):

| Từ → Tới | Cho phép | Ghi chú |
|---|---|---|
| server → platform, module-sdk, contracts | ✅ | lớp lắp ráp |
| cli → server, platform | ✅ | CLI gọi **cùng** API của server, không chép logic |
| testing → server, platform | ✅ | chỉ `devDependencies` của app |
| platform → server / cli / testing | ❌ | tránh vòng |
| lõi → bất kỳ gói nghiệp vụ | ❌ | R-PLAT-1 (đã chặn) |
| module của app → `@bizcity/platform/<đường sâu>` | ⚠ tạm cho phép, đếm ở scoreboard | đích: chỉ `@bizcity/module-sdk` (+ `/web`) |
| app A → CSDL app B | ❌ | REST + outbox / inbox (ADR-0003) |

## 2. Repo lõi `open-silk` — TO-BE

```text
open-silk/
├── packages/
│   ├── contracts/              # đã có — kiểu, schema, vector dùng chung
│   ├── accounting-contracts/   # đã có — hợp đồng kế toán, không ledger
│   ├── platform/               # đã có — engine: actions, auth, events, jobs, entity, db, migrate, diagnostics
│   │   └── src/
│   │       ├── config/schema.ts        # SỬA: tách schema env thuần (không side effect) khỏi env.ts
│   │       ├── core/module-lifecycle.ts # SỬA: 3 lỗi vòng đời (30 §3)
│   │       ├── core/registry-index.ts   # MỚI: facade chỉ đọc + snapshot + freeze (20 §6)
│   │       └── system/health.ts         # MỚI: route health / ready dùng L1 có sẵn
│   ├── module-sdk/             # đã có — mặt tiền cho module; thêm defineScreen/defineEntity/definePort vào facade
│   ├── catalog/                # đã có — danh mục tuỳ chọn (ADR-0002)
│   ├── web-shell/              # đã có — UI runtime
│   ├── server/                 # MỚI (S004-W3-1)
│   │   └── src/
│   │       ├── index.ts        # createServer, ServerHandle
│   │       ├── compose.ts      # đọc manifest + lockfile, planModules, decideLoad
│   │       ├── lock.ts         # sinh / kiểm bizcity.lock.json
│   │       ├── bootstrap.ts    # bước 1–10, dọn dẹp khi lỗi
│   │       ├── fastify.ts      # zod compiler, context, auth, error, CORS, swagger, observability
│   │       ├── workers.ts      # jobs + outbox theo lease
│   │       └── state.ts        # decideInstance (hàm thuần + vector)
│   ├── cli/                    # MỚI (S005-ML-3) — bin `bizcity`, alias `opensilk`
│   └── testing/                # MỚI (S005-ML-4) — freshDb, buildTestServer, fixture; chỉ dev
├── templates/minimal-app/      # đã có (MAIN_ONLY) — SỬA: dùng tarball + createServer thay core.mjs dò checkout
├── examples/                   # đã có — chuyển dần sang createServer; không chứa bản sao lõi
├── tools/dong-goi.mjs          # SỬA: thêm server, cli, testing; xuất SHA256SUMS + release-manifest.json
└── docs/uar/                   # bộ tài liệu này
```

**Không xây:** `@bizcity/runner` riêng, registry engine thứ hai, bảng registry trung tâm, package manager riêng, npm registry riêng (giữ GitHub Release `.tgz`).

### 2.1. Mảnh nào đi vào `@bizcity/server` — rút từ đâu

| Mảnh | Nguồn rút lên (R-CORE-10, đường A) | Lý do |
|---|---|---|
| Lắp Fastify: zod compiler, request-context, error, auth, CORS, swagger | open-ketoan `apps/api/src/app.ts` L142-200 + template `minimal-app/app.mjs` | hai app + template đang viết giống nhau |
| Observability (log request-done, metric http, span) | open-cake `observability.ts` (114) + open-ketoan `core/observability.ts` (81) | hai bản trùng |
| Nạp module có kiểm băm, `moduleGate`, ghi nhận lần nạp | open-ketoan `module-manifest.ts`, `sdk-modules.ts`, `app.ts` (`decideLoad`, `recordLoad`) | open-ketoan đã chạy production |
| Health / ready | open-ketoan `modules/system/system.routes.ts:116/127` | đã dùng L1 diagnostics |
| Event runtime + shutdown | open-ketoan `main.ts` (`startEventRuntime`, thứ tự đóng) | có SKIP LOCKED |
| Vòng nền (`loops`) + lease | thay ba `setInterval` của open-cake | hai trong ba chưa khoá (`retryQueuedOrders`, `reconcileSentOrders`); `retryChannelCommands` đã `SKIP LOCKED` |
| `freshDb` cho test | open-cake `apps/api/test/fresh-db.ts` | vào `@bizcity/testing` |

### 2.2. Lối mở rộng cho Distribution — `onRegister`

open-ketoan cần nối tay ≈15 `register*` / `provide*` (Kernel, cổng, diagnostics) **trước** khi mount route, và cần nạp `ketoan-legacy-nap` trước khi lõi đọc env. Runner cho **một** điểm tường minh thay cho thứ tự import ngầm:

```ts
// modules.mjs của Distribution — ĐỀ XUẤT
export const distribution = {
  env: { BOOK_MODE: z.enum(['single', 'multi']).default('single') },  // → extendEnv TRƯỚC bước 2
  migrations: { hooks: ketoanMigrationHooks },                        // hooks về lại app (bỏ khỏi lõi)
  async onRegister(r) {                                               // bước 7, trước mountActions
    r.providePort(LEDGER, ledgerPort);
    r.registerDiagnostics(KERNEL_DIAGNOSTICS);
    r.registerSubscribers(KETOAN_SUBSCRIBERS);
  },
};
export default [thietLap, phieuBan, pos /* … module SDK */];
```

`onRegister` **không** được mở DB ghi, không chạy migration, không gọi mạng; chạy lại mỗi lần start (idempotent). Đây là chỗ thay cho side-effect import, không phải lối thoát chung.

## 3. Repo nghiệp vụ mẫu 1 — `open-cake` TO-BE

Mục tiêu UAR-05A = tiêu chí xong của PHASE-019 open-cake (đã có, không mở phase mới): *"khởi động từ `@bizcity/server` với module `cake.crm`; tắt module ⇒ menu / action / subscriber biến mất"*.

```text
open-cake/
├── bizcity.app.json            # SỬA: thêm khối runner (sau PR chuẩn bizcity-platform)
├── bizcity.lock.json           # MỚI: sinh bởi `opensilk plan`
├── bizcity.authz.json          # đã có — vẫn sinh từ mã
├── modules.mjs                 # MỚI: export default [crm, catalog]
├── modules/
│   ├── cake.crm/               # MỚI — gom care/, orders/, contacts từ apps/api/src
│   │   ├── index.ts            # defineModule({ key:'cake.crm', requires:{core:'^0.9'}, actions, screens, permissions, lifecycle })
│   │   ├── actions/            # handler hiện có, viết lại chữ ký theo ActionContext của lõi
│   │   └── loops.ts            # loops của createServer: retryChannelCommands (đã SKIP LOCKED); retryQueuedOrders + reconcileSentOrders bọc leased(...) (thay setInterval)
│   └── cake.catalog/           # MỚI — catalog.ts, records.ts
├── packages/
│   ├── care-kernel/            # GIỮ — kernel thuần (≈640 LOC), không phụ thuộc lõi
│   ├── contracts/              # GIỮ — ActionSpecs, CAKE_REASONS
│   ├── action-client/          # xem lại: lõi có web-shell/action-client ⇒ xoá nếu trùng
│   └── ui-kit/                 # xem lại: lõi có ui-kit ⇒ xoá nếu trùng
├── db/migrations/0101…0109     # GIỮ nguyên — khai `runner.migrations: [{name:'cake', legacy:true}]`
├── apps/
│   ├── api/src/main.ts         # ≤ 20 dòng: createServer({ root, extend: ingressRoutes }).start()
│   ├── api/src/ingress/        # GIỮ — HMAC touch, pos-events (route ngoài action qua `extend`)
│   └── web/                    # GIỮ — dùng @bizcity/web-shell
└── (XOÁ sau khi đạt parity) runtime.ts, core-bridge.ts, core-reads.ts, observability.ts, migrate.ts
```

| Tệp hôm nay | Đích | Điều kiện xoá |
|---|---|---|
| `server.ts` (103) | `main.ts` + `createServer` | UAR-AT-26 xanh |
| `runtime.ts` (169) | `mountActions` của lõi | lõi sửa evidence: không ghi `after={input}` thô; `redactSecrets` giữ `{keyId,prefix}` |
| `core-bridge.ts` (156) | bỏ | cùng điều kiện trên |
| `core-reads.ts` (33) | `core.meta.*` do server tự mount | server có zod compiler |
| `observability.ts` (114) | server | — |
| `migrate.ts` (54) | `opensilk migrate apply`; `syncRecordTypes` → records registry lõi; `ensureAppRole` → bước provisioning | lõi có records registry (S019-4) |
| `stream.ts`, `client-errors.ts`, `storage/`, `0103_flex.sql` | đường A — ứng viên lõi | ≥ 2 app cần (R-PLAT-3) |
| Gọi open-ketoan bằng `x-api-key` | Silk Thread (REST + outbox / inbox, ADR-0003) | đã ghi nợ trong mã |

**Không làm:** đổi định danh contact / touch, sửa migration 01xx đã áp, đổi endpoint đang có consumer (Hub, POS).

## 4. Repo nghiệp vụ mẫu 2 — `open-ketoan` TO-BE

open-ketoan là Distribution **chủ sổ cái** và **chủ danh mục** (R-CORE-9). Runner chỉ thay phần lắp ráp; Kernel, sổ cái, migration lịch sử, quy tắc ghi sổ giữ nguyên.

```text
open-ketoan/
├── bizcity.app.json            # SỬA: thêm runner { core, modules, migrations:[{name:'app', legacy:true}] }
├── bizcity.lock.json           # MỚI
├── modules.mjs                 # MỚI: distribution { env, migrations.hooks, onRegister } + 11 module SDK + phân hệ
├── packages/
│   ├── kernel/                 # GIỮ — Accounting Kernel (ledger, posting, periods, inventory…); ĐỔI TÊN gói khỏi @bizcity/*
│   ├── accounting-contracts/   # GIỮ (@ketoan/contracts); khai @bizcity/contracts tường minh
│   ├── vn-rulepacks/           # GIỮ; ĐỔI TÊN khỏi @bizcity/*
│   ├── cli/                    # ĐỔI TÊN (vd. @ketoan/cli) — tránh đụng @bizcity/cli của lõi
│   ├── ui-kit/                 # xem lại so với web-shell ui-kit
│   └── ketoan-legacy/          # GIỮ tới khi lõi xoá bản trùng (PHASE-004 · 50 đợt A/B/C); nhận lại migrate-ketoan-legacy
├── modules/*                   # GIỮ — 11 module SDK đã theo defineModule
├── libraries/, presets/        # GIỮ
├── db/migrations/0001…0208     # GIỮ nguyên, không đổi số, không sửa tệp đã áp
├── apps/api/src/main.ts        # ≤ 30 dòng: createServer({ root, extend: phanHeRoutes }).start()
└── (XOÁ sau parity) app.ts phần lắp Fastify, core/observability.ts, module-lifecycle.ts riêng,
                     sdk-modules.ts, module-manifest.ts, ~25 tệp re-export 4 dòng
```

| Thứ tự | Việc ở open-ketoan (theo R-FLOW của repo đó) | Phụ thuộc lõi |
|---|---|---|
| K0 | xong LOI-0.8 (zod 4, kysely 0.28) — đang làm | `v0.8.0-beta.2` |
| K1 | đổi tên `@bizcity/{kernel,cli,ui-kit,vn-rulepacks}` cục bộ | không |
| K2 | khai `@bizcity/contracts` tường minh | không |
| K3 | `ketoanLegacyHooks` về lại app; khai qua `distribution.migrations.hooks` | lõi xuất API hooks (đã có `registerMigrationDefaults`) |
| K4 | `ketoan-legacy-nap` → `distribution.env` + `onRegister` | `@bizcity/server` R1 |
| K5 | `main.ts` qua `createServer`, giữ phân hệ / add-in qua `extend` | R1 |
| K6 | lên checksum migration lần đầu trên bản sao DB; đo bất biến trước / sau | `runMigrations` 0.8 |
| K7 | xoá bản trùng sau parity + phát hành | R3 |

**Bất biến không được đổi** (CANON §1 open-ketoan): không chứng từ không bút toán; sổ cái chỉ ghi thêm; một cửa nhập (event → version → posting → ledger); kế toán làm chủ danh mục, nguồn gửi mã không gửi tài khoản. Runner **không** được: tự migrate ở production, chạy `onInstall` khi restart, SelfFix số dư / bút toán / kỳ khoá, đọc bảng `ledger_*` từ lõi.

## 5. Repo khách mẫu — `computer-shop-extension` (UAR-05C)

```text
computer-shop-extension/
├── bizcity.app.json        # runner.distribution = { id:'open-ketoan', range:'^1.x' }, runner.core = '^0.9'
├── bizcity.lock.json
├── modules.mjs             # export default [computerSpecs]
├── modules/computer-specs/
│   ├── index.ts            # defineModule: extendEntity('item', { cpu, ram, ssd, serial_tracking }), 2 action, 1 screen
│   └── migrations/0001_specs.sql   # schema mod_computer_specs, RLS
├── test/                   # @bizcity/testing: freshDb + kịch bản 20 máy (item_id chung, serial riêng)
└── package.json            # deps: @bizcity/server, @bizcity/module-sdk (tarball); open-ketoan (artifact Distribution)
```

Không có: bảng `items`, ĐVT, danh mục, server, kernel, sync. Kiểm bằng UAR-AT-30: repo không chứa tệp nào trùng băm với lõi / Distribution.

**Điều kiện tiên quyết chưa có:** open-ketoan chưa phát hành dưới dạng Distribution (gói / artifact có phiên bản). Việc này nằm sau UAR-05B; trước đó, vertical slice chạy với **app độc lập** dùng `@bizcity/catalog` (ADR-0002) — đã có `item.ts`, `uom.ts`.

## 6. Composer · Runner · Open-Setup — ai làm gì

| | Composer (lúc build) | Runner (lúc chạy) | Open-Setup (điều phối) |
|---|---|---|---|
| Ở đâu | `@bizcity/server/compose` + `opensilk plan/build` | `@bizcity/server` `createServer` | repo bizcity-open-setup |
| Đầu vào | manifest, package lock, mã module | artifact + lockfile + env | artifact digest, instance desired state |
| Đầu ra | `bizcity.lock.json`, snapshot registry, artifact | instance READY / DEGRADED, health, status | deploy, backup, staging, rollback |
| Không làm | tải mã từ mạng, eval | migrate, cài module mới, đổi quyền, seed demo | là nguồn sự thật của action / entity |

## 7. Ngoài repo — điều học và quyết định

| Mẫu | Nguồn | Hợp OpenSilk | Quyết định |
|---|---|---|---|
| Core + addons, build theo nhánh, staging trung hoà | Odoo.sh | có — Open-Setup | **adapt**: trung hoà secret / egress ở staging (UAR-AT-21) |
| Release group, bench, site lifecycle | Frappe Press / Bench | một phần | **adapt** khái niệm release group = (core, distribution, modules) khoá trong lockfile; **reject** bench CLI quản lý nhiều app trong một thư mục |
| Bề mặt mở rộng ổn định, hook | WordPress Plugin Handbook | có | **adapt**: danh mục API có `stability`, chu kỳ deprecate |
| `exports`, lockfile, integrity | Node packages, pnpm | có | **reuse** — không viết package manager |
| Advisory lock, RLS, vai | PostgreSQL | đã dùng | **reuse** |

(Danh mục để nghiên cứu sâu ở đợt sau; đợt này chưa đọc mã các nền tảng trên.)
