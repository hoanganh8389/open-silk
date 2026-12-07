# UAR · 00 — Kiểm kê hiện trạng và khoảng trống (AS-IS)

<!-- [2026-12-05 02:20 PM Johnny Chu - Chu Hoàng Anh] UAR-00 — audit đọc mã ba repo: open-silk (lõi), open-cake, open-ketoan; chưa chạy test -->

> **Phạm vi bằng chứng.** Đọc mã nguồn, manifest, lockfile, tài liệu phase. **Chưa chạy test, chưa dựng DB.** Mọi trạng thái "VERIFIED" phải đợi lượt chạy ghi ở [50-NGHIEM-THU](50-NGHIEM-THU.md). Không lấy dấu tick cũ thay kết quả.
>
> Mốc đọc (2026-12-05):
>
> | Repo | Ref | Ghi chú |
> |---|---|---|
> | open-silk | `origin/main` `8d1d198` | bản phát hành mới nhất `v0.8.0-beta.2` (2026-12-04); `v0.7.8` ở nhánh bảo trì |
> | open-cake | `main` `89cf459` | |
> | open-ketoan | `origin/main` `010ad613` | |
>
> Nhãn trạng thái: **RELEASED** (có trong tag `v0.8.0-beta.2`) · **MAIN_ONLY** · **PARTIAL** · **PLANNED** (chỉ có trong tài liệu) · **ABSENT** · **UNKNOWN**.

## 1. Kết luận ngắn

1. **Chưa có Runner.** Lõi không có `createServer`, `@bizcity/server`, `@bizcity/cli` hay `@bizcity/testing`. Ba thứ này chỉ có trong tài liệu (PHASE-004 W3-1, PHASE-005 ML-3/4). Vì vậy mỗi app tự viết khoảng 1.100 dòng bootstrap / hạ tầng: open-cake ≈ 1.120 LOC, open-ketoan ≈ 1.100 LOC, còn template mẫu của lõi ≈ 306 LOC.
2. **Phần lắp ráp thì lõi đã có gần đủ.** Migration nhiều nguồn có advisory lock và checksum, `planModules`, `installModules`, cổng module ở actions / subscribers / hooks / screens, đã có registry cho từng loại, L1 diagnostics và `core.meta.*`. Khoảng trống chủ yếu là **gom lại thành một lối vào** cộng với **sửa vài lỗi vòng đời**, chứ không phải viết engine mới.
3. **Hai app dùng hai bản lõi khác nhau, và cả hai đều cũ hơn bản mới nhất.** open-cake ghim `v0.7.4` (node_modules thực tế đang ở 0.7.3), open-ketoan ghim `v0.7.8`. Muốn lên 0.8 thì phải qua zod 3 → 4, kysely 0.27 → 0.28 (open-ketoan đang làm, dòng CLAIMS LOI-0.8).
4. **Không app nào sao chép mã lõi.** Cả hai lấy lõi bằng tarball của GitHub Release. Ngoại lệ: `packages/ketoan-legacy` của open-ketoan trùng gần như từng tệp với `packages/platform/src/ketoan-legacy` của lõi; lõi đã đánh dấu ngừng dùng và sẽ xoá dần (PHASE-004 · 50).
5. **API công khai không có ranh giới.** `@bizcity/platform` xuất `"./*"`. open-cake dùng khoảng 20 đường con, open-ketoan dùng 62 đường con (790 dòng import). Nếu siết `exports` ngay thì cả hai app vỡ.
6. **CI của lõi không chạy được** (tài khoản GitHub bị khoá vì lỗi thanh toán, LANES:669, PROGRESS:21). Bằng chứng hiện chỉ là các lượt chạy cục bộ.

## 2. Lõi open-silk — ma trận năng lực

| Năng lực | Tệp : symbol | Trạng thái | Đích UAR | Hành động | Lane |
|---|---|---|---|---|---|
| Server factory | — (chỉ trong tài liệu) | PLANNED (S004-W3-1 ☐) | `createServer` | **xây** ở `packages/server` — lắp từ mảnh sẵn có | R |
| Đóng gói phát hành | `tools/dong-goi.mjs` (6 gói, theo thứ tự phụ thuộc, `npm pack`) | RELEASED | thêm `server`, `cli`; xuất checksum | **sửa**: thêm sha256 + manifest bản phát hành | R |
| Env | `config/env.ts:246` `export const env = loadEnv()` chạy lúc import; `extendEnv` :249 | RELEASED | kiểm config trước khi import phần có side effect | **sửa thứ tự**: tách schema thuần; giữ `env` cho tương thích (R-CORE-2) | R |
| DB pool | `db/client.ts:35` `pool` tạo ở cấp module; `db` (Kysely trên `tenantPool`) :73 | RELEASED | server mở pool ở bước 4 | **giữ**; server nạp động sau bước config | R |
| Migration | `db/migrate.ts` `runMigrations`: nhiều nguồn, `pg_advisory_lock(727001)` :159, checksum `MIGRATION_CHECKSUM_MISMATCH` :174, mỗi tệp một giao dịch, hooks `coveredBy / deferred / runLast / beforeApply / afterApply` | RELEASED (checksum có từ 0.8; **v0.7.8 chưa có**) | `opensilk migrate apply`; start chỉ kiểm | **giữ** | R |
| Migration module | `db/module-db.ts` `runModuleMigrations` (schema `mod_<key>`, RLS + FORCE bắt buộc) | RELEASED | module mới | **giữ** | R |
| Kế hoạch module | `core/module-plan.ts` `planModules / satisfies / dependentsOf` | RELEASED | resolver của Composer | **giữ**, thêm tie-break ổn định nếu thiếu | R |
| `defineModule` | `module-sdk/src/index.ts:114` — kiểm `bizcity_module@1`, `requires.core`, lifecycle; trả `Object.freeze`; **không** ghi Map toàn cục (chỉ `registerModuleSecrets`) | RELEASED (ML-1 ◐) | | **giữ** | R |
| `define*` khác | ghi Map toàn cục lúc gọi: `entity.ts:139/648`, `screen.ts:61`, `events.ts:121`, `hooks.ts:35`, `axes.ts:46`, `ports.ts:57`, `jobs.ts:62` | RELEASED | đóng băng sau bước 7 | **thêm** `freezeRegistry` + kiểm trùng | T (registry) / R |
| Vòng đời module | `core/module-lifecycle.ts` `registerModules`, `installModules`, `setModuleEnabled`, `moduleHealth` (3 s) | RELEASED · PARTIAL — 3 lỗi ở [30 §3](30-TUONG-THICH-CHUYEN-DOI.md#3-lỗ-hổng-vòng-đời-module-đã-tái-hiện-từ-mã) | operation có trạng thái | **sửa** | R |
| Cổng module đang bật | `actions.ts:468` `assertModuleEnabled`; `events.ts:264`; `hooks.ts:55`; `apps.ts:179`; `screen.ts:218/231`; `bulk.ts:90` (MAIN_ONLY) | RELEASED | ma trận cưỡng chế đủ mọi lối vào | **giữ** + nối `moduleGate` cho route ngoài action | R |
| `moduleGate` / `decideLoad` | `module-registry.ts:157` / có | RELEASED, **lõi không dùng**; open-ketoan có dùng | bước 6 của server | **dùng lại** | R |
| Bộ nạp dev | `module-sdk/src/dev-loader.ts` (từ chối khi `NODE_ENV=production`) | MAIN_ONLY | chỉ dev | **giữ**; production đi lockfile | I |
| Template app | `templates/minimal-app/**`, `tools/opensilk-template.mjs` (tự ghi là tạm, chờ CLI) | MAIN_ONLY | `opensilk template` | **hợp nhất** vào CLI | I → R |
| Health | chỉ có trong `request-context.ts:22` `SITELESS_PATHS` và chú thích; TE0-7 | ABSENT | route lõi | **xây** (nhỏ) | R |
| L1 diagnostics | `system/diagnostics.ts:389-470` | RELEASED | readiness | **dùng lại** | I |
| Metadata | `core.meta.about / entities / screens / menu` | RELEASED | `core.meta.registry` | **thêm** một action | T |
| Facade registry / snapshot | — | ABSENT | [20 §6](20-HOP-DONG.md#6-framework-registry--facade-chỉ-đọc-không-bảng-mới) | **xây** (adapter đọc) | T |
| MCP server | chỉ có cờ `expose.mcp` | ABSENT ở lõi | MCP từ registry | hoãn (sau R2) | — |
| Worker / outbox / job | `core/jobs.ts`, outbox / inbox (ADR-0003) | RELEASED | bật ở bước 10 kèm lease | **dùng lại**, thêm lease | T |
| `exports` | platform `"./*"` (`development → src`), web-shell `"./*"`; module-sdk `.`, `./web`, `./dev-loader` | RELEASED | mặt tiền công khai có danh mục | **lộ trình** [30 §1](30-TUONG-THICH-CHUYEN-DOI.md#1-bề-mặt-api-công-khai--danh-mục-từ-hai-consumer-thật) | R |
| CLI | — | PLANNED (ML-3 ☐) | `bizcity` / `opensilk` | **xây** | R |
| Gói testing | — | PLANNED (ML-4 ☐) | `@bizcity/testing` (chỉ dev) | **xây** (rút `fresh-db` của open-cake) | R |
| Release check | PHASE-005 · 90 | PLANNED (UC-1/2 ☐) | cổng phát hành | **xây** sau R1 | R + I |
| Trust | TE-0: SelfCheck, DB Doctor, Compatibility RELEASED·PARTIAL; SelfFix ABSENT; Engineering Memory MAIN_ONLY | xem TE-0 | cổng xuyên vòng đời | **phối hợp** lane I | I |
| Item Master | `packages/catalog/src/{item,uom,category,organization,warehouse,partner}.ts` | RELEASED (từ 0.7.1) | catalog tuỳ chọn cho app độc lập | **giữ** (ADR-0001/0002) | T |
| `bizcity.app.json` của lõi | `version: "0.7.4"` | lệch (gói đang ở 0.8.0-beta.2) | | **sửa** ở lần phát hành kế | R |
| Đặc tả DX/AX | được nhắc ở CLAIMS, PHASE-005 · 50 §7, TE-0 | **tệp không có trong repo** | | đưa vào repo hoặc dẫn link | I |

## 3. open-cake — consumer thứ nhất (Distribution nhỏ)

| Mục | Hiện trạng (file) | Khoảng trống so với UAR |
|---|---|---|
| Lõi | `apps/api/package.json`: `@bizcity/platform`, `@bizcity/contracts` tarball **v0.7.4**; `apps/web`: `@bizcity/web-shell` v0.7.4. node_modules thật: platform 0.7.3 | lệch lockfile ↔ đã cài; chưa lên 0.8 |
| Bootstrap | `apps/api/src/server.ts` 103 LOC `buildApp()`: Fastify + logger riêng, `registerRequestContext`, `registerErrorHandler`, authz, 13 bảng handler qua **runtime riêng** `runtime.ts` (169), `core-reads.ts` (33) gắn tay `core.meta.about` + inspector vì "Fastify của cake chưa có bộ kiểm zod của lõi (L-05)" | runtime action riêng, trùng `mountActions` |
| Worker | ba `setInterval` (đơn 60 s, lệnh kênh 15 s, đối soát 300 s) <!-- [2026-12-06 04:10 AM Johnny Chu - Chu Hoàng Anh] UAR-01c — đính chính: đọc lại mã open-cake -->. **Đính chính 2026-12-06:** `retryChannelCommands` **đã** claim bằng `FOR UPDATE SKIP LOCKED` (`care/send.ts`); `retryQueuedOrders` và `reconcileSentOrders` **không khoá** — hai bản API cùng giao một yêu cầu (POS chống trùng theo `docRef@version`), và `reconcile` ghi sự kiện `cake.resent` có khoá theo `Date.now()` nên trùng | `loops` + `leased()` của `@bizcity/server` (UAR-01c) cho hai vòng chưa khoá |
| Migration | `migrate.ts` (54): `runMigrations` với nguồn `platform` + `cake`, `syncRecordTypes` (SQL thô), `ensureAppRole` (CREATE ROLE / GRANT). Chạy bằng job compose `db-migrate`; **start không migrate**; `/health/ready` gọi `pendingMigrations` | đúng hướng UAR; cần đưa vào `opensilk migrate apply` |
| Module | **không** dùng `defineModule` / `registerModules`; `bizcity.app.json` không có khối module / entry / core | S019-2, S019-5 ☐ |
| Domain (giữ ở app) | `packages/care-kernel` (≈640 LOC, thuần), `care/`, `orders/`, `storage/`, `catalog.ts`; migration `db/migrations/0101…0109` (dải 01xx, `public`) | giữ nguyên; khai làm nguồn `legacy` |
| Trùng với lõi / ứng viên lõi | `observability.ts` (114), `stream.ts` SSE (58), `client-errors.ts` (31), `storage/` (≈500), `0103_flex.sql` (records / meta) | đường A (vào lõi) theo R-CORE-10 |
| Lối riêng cần Runner hỗ trợ | raw JSON cho HMAC `/ingress/v1/touch`, octet-stream `/files`, SSE | `createServer({ extend })` |
| Import sâu | `db/client` (≈22 tệp), `core/auth` (11), `core/http` (6), `core/request-context` (5), `core/roles`, `core/security/*`, `core/tracing`, `core/actions`, `core/errors`, `core/metrics`, `core/logger`, `db/migrate`, `db/paths`, `db/types`, `db/site`, `config/env`, `core/document-spine`, `core/about`, `inspect/actions` | đưa vào danh mục API công khai |
| Bằng chứng runtime lõi | `core-bridge.ts` (156) giấu input khỏi evidence vì lõi ghi `after={input}` (trái STD-EVD-5); `redactSecrets` làm hỏng `{keyId,prefix}` | **lỗi lõi phải sửa trước** khi chuyển runtime action |
| Kiểm thử | vitest; `fresh-db.ts` tạo DB riêng mỗi tệp + `runMigrations`; `buildApp().inject` (16 tệp); 209/209 lần ghi gần nhất | `fresh-db` là ứng viên cho `@bizcity/testing` |
| CI | không có `.github/workflows` | cần CI hoặc lượt chạy độc lập tương đương |
| Tài liệu | PHASE-019 tiêu chí xong: "open-cake khởi động từ `@bizcity/server` với module `cake.crm`; tắt module ⇒ menu / action / subscriber biến mất" | **trùng đích với UAR-05A** — dùng lại, không mở phase mới |

## 4. open-ketoan — consumer thứ hai (Distribution lớn, chủ sổ cái)

| Mục | Hiện trạng (file) | Khoảng trống so với UAR |
|---|---|---|
| Lõi | tarball **v0.7.8** cho `@bizcity/platform`, `@bizcity/module-sdk`; `@bizcity/contracts` không khai (đi gián tiếp, `@ketoan/contracts` `export *` nó) | lệch phụ thuộc ngầm |
| Thư viện | zod 3.25.76, fastify-type-provider-zod 4.0.2, kysely 0.27.4 | lõi 0.8 cần zod 4.6.7 / ftpz 7 / kysely 0.28.20 — **chặn** lên 0.8 (CLAIMS LOI-0.8 "đang làm") |
| Bootstrap | `apps/api/src/main.ts` (63) + `app.ts` (268), cùng `core/observability.ts` (81), `module-lifecycle.ts` (129, **bản riêng khác lõi**), `sdk-modules.ts` (72), `module-manifest.ts` (73), `addins.ts` (60), `json-schema.ts` (51), `db/setup.ts` (159), `db/site-create.ts` (88) | ≈1,1 k LOC hạ tầng ở app |
| Thứ tự import có side effect | mọi lối vào phải `import './ketoan-legacy-nap.js'` **trước** (đăng ký preset quyền, cổng MASTERDATA, thang cài đặt, `BOOK_MODE`, nguồn + hooks migration) | Runner cần **điểm đăng ký app tường minh** chạy trước khi nạp lõi |
| Migration | `db/migrations` 205 tệp `0001_goc_*…0208`; chạy bằng `runMigrations` của lõi với hai nguồn `platform` + `app` qua `registerMigrationDefaults` (`packages/ketoan-legacy/src/index.ts:79`); hooks `ketoanLegacyHooks` **nằm ở lõi** (`db/migrate-ketoan-legacy.ts`); **chưa có checksum** (0.7.8) | lên 0.8 ⇒ lần đầu ghi checksum (dòng cũ chưa có dấu vân ⇒ ghi, không chặn); hooks phải về lại app |
| Start | `AUTO_MIGRATE=1` (mặc định dev) ⇒ tự migrate; Docker `AUTO_MIGRATE=0` ⇒ `pendingMigrations` còn ⇒ dừng | production đúng UAR; dev cần cờ rõ ở hồ sơ chạy |
| Module | có `readRegistry`, `decideLoad` (chặn sai băm ở production), phân hệ sau `moduleGate`, add-in ở `/api/v1/addins/<id>`, 11 module SDK ở `/api/v1/m/<key>` | **open-ketoan đã có mô hình nạp module mạnh hơn lõi** ⇒ rút lên lõi (đường A), không viết lại |
| Kernel | `packages/kernel` (`@bizcity/kernel`, 114 tệp ≈20 k LOC): ledger, intake, posting, periods, closing, debts, inventory… Nối tay ≈15 lời gọi `register*` / `provide*` trong `app.ts` | **giữ ở app**; cần hook `onRegister` của Distribution |
| Sổ cái | `accounting_events` (`0005_goc_chung_tu.sql:45`), `ledger_entries` (`0006_goc_so_cai.sql:234`), trigger chỉ ghi thêm `forbid_ledger_mutation`, `assert_entry_balanced`… | bất biến **không được** Runner đụng |
| SelfCheck | `tests/conformance/selfcheck.mjs` (408 LOC, ≈101 SC-ID) + `assertLedgerInvariants()` sau mỗi tệp test | nguồn cho Trust Gate cấp app |
| Health | `modules/system/system.routes.ts` :116 `/health` (`select 1`), :127 `/health/ready` (L1: migration đã áp, trigger sổ có mặt) | mẫu tốt cho route lõi |
| Item Master | `items` (`0065_mat_hang_dinh_danh.sql:34`, `item_id` ULID bất biến, `parent_item_id`), `entity_codes` (`0085`), `item_lots` (`0098`); ADR-0017, ADR-0022, ADR-0033, ADR-0035 | open-ketoan là chủ; lõi chỉ hợp đồng (R-CORE-9) |
| Trùng với lõi | `packages/ketoan-legacy/src` (8 tệp ≈2,7 k LOC) ≈ `platform/src/ketoan-legacy` của lõi; lõi vẫn chở `migrate-ketoan-legacy`, `authz-ketoan-legacy`, `masterdata/*` | xoá theo đợt A/B/C của PHASE-004 · 50 |
| Phạm vi `@bizcity` | gói cục bộ `@bizcity/kernel`, `@bizcity/cli`, `@bizcity/ui-kit`, `@bizcity/vn-rulepacks` | **trùng tên** với gói lõi tương lai (`@bizcity/cli`!) — phải đổi tên trước khi lõi phát hành CLI |
| Kiểm thử | vitest, PostgreSQL thật (`ketoan_test`, cổng 5434), `buildApp().inject`; ≈449 tệp test ở `apps/api/test` | bộ hồi quy cho UAR-AT-27 |
| Tài liệu cũ | CANON §0b và một số check conformance vẫn nhắc `packages/platform` (đã không còn) | dọn ở repo app |
| Quy trình | R-FLOW: đổi lõi / bootstrap là việc dùng chung ⇒ dòng CLAIMS + PR tài liệu chốt thiết kế trên main trước khi viết mã | bàn giao theo R-FLOW, không sửa từ open-silk |

## 5. So sánh hai bootstrap với Runner đích

| Bước Runner ([20 §5](20-HOP-DONG.md#5-trình-tự-khởi-động--ánh-xạ-vào-mã-đã-có)) | open-cake hôm nay | open-ketoan hôm nay | Lõi đã có |
|---|---|---|---|
| 1 Discover manifest / lock | — | `module-manifest.ts` | `inspectModuleDir`, `planModules` |
| 2 Config trước import | env do compose cấp; lõi đọc lúc import | `ketoan-legacy-nap` + import động trong `start()` | `extendEnv` |
| 3 Preflight | — | băm module ở production | `satisfies`, `CORE_VERSION` |
| 4 Connect + vai | `DB_SET_ROLE=cake_app` | vai `ketoan_app` | `tenantPool`, `DB_SET_ROLE` |
| 5 Schema verify | `/ready` gọi `pendingMigrations` | throw nếu còn chờ (production) | `pendingMigrations` |
| 6 Load module | — | `decideLoad`, `moduleGate` | có, chưa dùng |
| 7 Register | handler map tay | ≈15 `register*` + subscribers | `mountActions`, `register*` |
| 8 Assemble | Fastify tay, không zod compiler | Fastify tay, CORS, swagger | các plugin rời |
| 9 SelfCheck | — | L1 ở `/ready` | `diagnostics.ts` L1 |
| 10 Activate worker | `setInterval` ×3 | `startEventRuntime` (SKIP LOCKED) | `jobs`, outbox |
| Shutdown | clear interval → close → tracing | stopEvents → close → tracing → closeDb | rời rạc |

**Đọc bảng:** open-ketoan đã làm đúng các bước 1, 3, 5, 6, 9, 10. Runner nên **rút những mẩu đó lên lõi** (R-CORE-10, đường A) thay vì thiết kế lại. open-cake là ca thử "app nhỏ không có gì" — đo được ngay lợi ích Runner.

## 6. Khoảng trống còn UNKNOWN (phải xác minh ở đợt sau)

- Bộ test của lõi trên `8d1d198` có xanh cục bộ không (chưa chạy trong đợt này).
- open-pos: repo / ngôn ngữ / ref thực tế (đặc tả §13 nghi là PHP) — chưa đọc.
- Tài liệu Item Master của Thủy (`opensilk-universal-item-master.md`) — chưa có trong ba repo đã đọc; cần bản gốc.
- Ref đang chạy thật ở VPS / staging của open-cake và open-ketoan (khác `main`?).

**Đã xác minh thêm:** `bizcity-platform` `6df9730` `schema/spine/app-manifest.schema.json:8` đặt `"additionalProperties": false` ⇒ khối `runner` ([20 §1](20-HOP-DONG.md#1-bizcityappjson--mở-rộng-bizcity_app1-minor-tương-thích-ngược)) **bắt buộc** đi PR chuẩn ở bizcity-platform trước (thêm thuộc tính tuỳ chọn = bản nhỏ), rồi mới cho open-silk / app khai.
