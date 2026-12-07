# PHASE-004 · 10 — Bản đồ tương thích: open-ketoan (nền riêng 0.1) → open-core release
<!-- [2026-11-28 09:21 PM Johnny Chu - Chu Hoàng Anh] PHASE-004 W1-a — chủ: "Tài liệu làm trước compatibility mapping và diễn tập nâng cấp trên bản sao CSDL để bảo toàn sổ cái, chứng từ và lịch sử kế toán." Số liệu đo 2026-11-28: open-core main (sau #21) × open-ketoan dev 0237a4d. -->

> Mục đích: liệt kê **mọi chỗ** open-ketoan đổi khi bỏ `packages/platform` 0.1 riêng để cài `@bizcity/platform` / `@bizcity/contracts` từ release open-core — gói, tệp, API, CSDL, cấu hình, bộ kiểm — mỗi dòng có **cách xử lý** và **cách kiểm**. Đi cùng [20 — diễn tập](20-DIEN-TAP-NANG-CAP.md). Bước làm (B2–B4) giữ ở [PHASE-001 §3](../PHASE-001-OPEN-KETOAN-TREN-OPEN-CORE/README.md#3-phương-án).

## 1. Gói

| Hiện tại (open-ketoan) | Sau khi chuyển | Ghi chú |
|---|---|---|
| `packages/platform` 0.1.0 (workspace) | `@bizcity/platform` từ release open-core (URL tgz, cùng cách open-cake) | đóng băng ngay lúc đổi nguồn; xoá ở B4 |
| `packages/contracts` 0.1.0 = `@ketoan/contracts` | `@bizcity/contracts` từ release + **alias `@ketoan/contracts` → `@bizcity/accounting-contracts`** <!-- [2026-11-29 02:14 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 --> (gói kế toán xuất lại toàn bộ gói chung + phần riêng kế toán ⇒ không đổi dòng import nào; `package.json`: `"@ketoan/contracts": "<URL bizcity-accounting-contracts-<bản>.tgz>"` — `dong-goi.mjs` in sẵn) | phần riêng kế toán của contracts (danh mục hàng VN, thuế…) ở lại gói của kế toán — xem §5 |
| `packages/kernel` 0.1.0 (Accounting Kernel) | **ở lại** open-ketoan | phụ thuộc `@bizcity/platform` release |
| `packages/module-sdk` 1.0.0 | **đã rút lên open-core** <!-- [2026-11-29 02:28 PM Johnny Chu - Chu Hoàng Anh] S005-ML-1 — @bizcity/module-sdk --> `@bizcity/module-sdk` (cùng tên gói, phát hành lockstep với lõi 0.7): giữ mọi tên xuất của bản 1.0.0 **trừ** `IngestResult` / `LedgerQuery` / `LedgerQueryRow` (đo @ 0237a4d: không module nào lấy từ module-sdk); `defineModule` nhận thêm khai báo vòng đời (tuỳ chọn). Đổi nguồn: `"@bizcity/module-sdk": "<URL tgz lõi>"`, xoá `packages/module-sdk` của app | phần kiểu sổ tách sang cổng sổ của kế toán ([30 §3](30-RANH-GIOI-CORE.md#3-cổng-port-thay-cho-ctxledger)) |
| `packages/cli`, `ui-kit`, `vn-rulepacks` | ở lại (W3 xét phần chung của `cli`, `ui-kit` theo `bizcity_ux@1`) | `vn-rulepacks` là nghiệp vụ VN — luôn ở kế toán |

## 2. Tệp nền (65 → 74)

| Nhóm | Tệp | Lệch | Xử lý phía open-ketoan |
|---|---|---|---|
| **Giống hệt** | 38 tệp | 0 | không làm gì |
| **Chỉ đổi đường import** | `errors.ts`, `http.ts`, `catalog-warn.ts`, `evidence-export.ts`, `quy-tac.ts`, `authz/{index,scope,shadow,store}.ts`, `security/role-assignments.ts`, `libraries/settings.ts`, `masterdata/partner.repository.ts` | 1–2 dòng (`@ketoan/contracts` → `@bizcity/contracts`; `Role` → `../roles.js`) | không làm gì — alias R-6 lo |
| **Gốc thư mục app** (S001-2) | `settings.ts`, `version.ts`, `libraries/{context,index}.ts`, `db/paths.ts`, `db/site-registry.ts` | 2–5 dòng: `appRoot()` thay tính lùi `../../../..` | đặt `bizcity.app.json` ở gốc repo hoặc `BIZCITY_APP_ROOT`; `CONTROL_MIGRATIONS_DIR` ghi đè được (R-2, R-3) |
| **Migration nhiều nguồn** (P2b-1, S001-3, S001-4) | `db/migrate.ts` (+101 −130), `db/module-db.ts` (+5 −1) | đổi chữ ký: `runMigrations(log, { sources, hooks })`, `pendingMigrations(q, opts)`; cột `source` / `module` | tệp chuyển tiếp `apps/api/src/db/migrate.ts` buộc `sources = [lõi, app]` + `ketoanLegacyHooks` (E-1…E-4) |
| **Vai do app đăng ký** (P2b-3) | `auth.ts` (+23 −35), `authz/catalog.ts` (+2 −7), `authz/legacy.ts`, `roles.ts` (mới) | `Role = string`; 6 quyền kế toán (`catalog:*`, `ledger:read`…) rời lõi; `SYSTEM_ROLES` → `systemRoleKeys()` | gọi `ketoanAuthzPreset()` **trước** `buildApp` (R-1 — thiếu là 403 khắp nơi); sửa E-5…E-7 |
| **Trục chứng từ** (0.5) | `documents.ts` (+15 −2: bộ đếm mặc định), `actions.ts` (+24 −1: `ctx.documents.create / transition / …`), `db/types.ts` (+32 −2: cột 0005, `document_activities`), `document-spine.ts`, `document-search.ts`, `list.ts`, `list-query.ts` (mới) | thêm, không đổi hành vi cũ; kế toán vẫn `registerDocumentNumberer` của Kernel (cùng bảng, cùng khoá) | chỉ dùng được sau migration ≥ 0187 (§4) |
| **Chẩn đoán** | `system/diagnostics.ts` (±4) | import + dùng `pool` | không làm gì |
| **Chuyển tiếp — sẽ sang open-ketoan ở B4** | `authz-ketoan-legacy.ts`, `migrate-ketoan-legacy.ts` | chỉ lõi có | kế toán import từ lõi trong thời gian chuyển; B4 dời về `apps/api` và lõi xoá |

## 3. API / hành vi lúc chạy

| Mã | Thay đổi | Ảnh hưởng nếu bỏ sót | Kiểm |
|---|---|---|---|
| E-1…E-4 | `pendingMigrations()` / `runMigrations()` cần `sources` | khởi động / test lỗi kiểu | `ma-tran` 0 lỗi kiểu mới |
| E-5…E-7, R-1 | vai do app đăng ký | **mọi người dùng 403** | test `phan-quyen-*`, `authz-shadow` đạt; diễn tập bước 6 đăng nhập 3 vai |
| R-2, R-3 | `appRoot()` | không thấy migration / seeds / presets / control-migrations | `/ready` báo đủ; `db:migrate --dry` liệt kê đúng |
| R-6 | hai tên một gói contracts | `instanceof AppError` sai, `ErrorCode` lệch | grep `@ketoan/contracts` chỉ còn ở alias |
| R-7 | điều kiện `development` → `src/*.ts` | tsx / vitest biên dịch sai đường | `npm test` + `npm run dev` |
| R-8, R-9 | 33 tệp bộ kiểm / script + Dockerfile trỏ `packages/platform` | selfcheck đỏ, ảnh dựng lỗi | `kiem-chuan.sh` đạt; `docker build` đạt |
| N-1 (mới, 0.5) | `ctx.documents` thêm `create / update / transition / note / archive / restore / activities` | không ảnh hưởng (thêm) | — |
| N-2 (mới, 0.5) | ràng buộc `business_documents.doc_type` nới (cho gạch nối) | không ảnh hưởng (nới) | — |
| N-3 (mới, sau #21) | `core.document.list` hàng theo **tên cột**, có `core.document.export` | kế toán chưa dùng | — |

## 4. CSDL — migration

| Lõi | Bản tương đương ở open-ketoan | Trên CSDL kế toán | Trạng thái |
|---|---|---|---|
| `0001_platform_nen_tang` | `0001_goc_*` … `0067` (26 bảng nền) | ghi nhận, **không chạy** (`coveredBy`) | ✔ |
| `0002_platform_vai_theo_app` | ràng buộc vai của kế toán (`ketoanAuthzPreset`) | ghi nhận | ✔ |
| `0003_platform_external_sub` | `0183_nguoi_dung_external_sub` | ghi nhận | ✔ |
| `0004_platform_secrets` | `0184_tenant_secrets` | ghi nhận | ✔ |
| **`0005_platform_truc_chung_tu`** | **chưa có — kế toán viết `0187_truc_chung_tu.sql`** (nội dung như lõi 0005, chạy sau 0156 nơi `business_documents` sinh ra) | lõi 0005 ghi nhận theo `coveredBy` (giá trị đổi từ "chờ" sang `0187_truc_chung_tu.sql`) | ☐ W1-b |
| `schema_migrations` | thêm cột `source` (mặc định `app`), `module` | nâng tự động, dòng cũ = `app` | ✔ (S001-4) |

Luật: mỗi migration lõi mới phải có quyết định cho CSDL kế toán trong `CORE_COVERED_BY_KETOAN` — test `migrate.test.mjs` chặn nếu thiếu (PHASE-001 R-4).

## 5. Phần kế toán đang nằm trong lõi (W2 dọn trước khi chuyển)

Tóm tắt — đủ ở [30](30-RANH-GIOI-CORE.md): kiểu ≈ 50 bảng kế toán trong `db/types.ts`; `ctx.ledger` + `registerLedgerReader / Submitter / CancelGate`; `masterdata/{default-warehouse,partner.repository,catalog-ensure}.ts`; `classifyLedgerTriggerError`; vai ký `cashier / chief_accountant / director`; thang cài đặt `accounting_unit`; `BOOK_MODE`. **Nguyên tắc:** mã ra khỏi lõi đi thẳng vào open-ketoan (cùng nội dung), nên phía kế toán chỉ đổi đường import — hành vi sổ không đổi.

### 5.1 Đổi nguồn sang lõi 0.7 — codemod <!-- [2026-11-29 12:10 AM Johnny Chu - Chu Hoàng Anh] S004-W2-2 -->

Lõi 0.7 không còn kiểu bảng kế toán trong `Database`; phần chỉ kế toán dùng nằm ở **khu cách ly** `@bizcity/platform/ketoan-legacy/*` (còn phát hành ở 0.7, xoá ở 0.8). Kế toán chạy **một lần** lúc đổi nguồn:

```bash
node <open-core>/tools/doi-nguon/ketoan-0.7.mjs <open-ketoan> --thu   # xem trước: 13 tệp sửa · 3 tệp thêm (đo trên dev 0237a4d)
node <open-core>/tools/doi-nguon/ketoan-0.7.mjs <open-ketoan>
```

| Việc | Ở đâu |
|---|---|
| `import type { Account, LedgerEntriesTable, … } from '@bizcity/platform/db/types'` → tên thuộc khu cách ly đổi sang `@bizcity/platform/ketoan-legacy/db-types` | 11 tệp `packages/kernel` |
| tệp chuyển tiếp `apps/api/src/db/types.ts` thêm `export * from '@bizcity/platform/ketoan-legacy/db-types'` | 1 tệp |
| `src/ketoan-legacy-nap.ts` (nạp kiểu bảng vào `AppDatabase`) ở `apps/api`, `packages/kernel`, `packages/module-sdk`; bản `apps/api` gọi `installKetoanLegacy()` (móc khoá `okti_`) và `main.ts` import ở dòng đầu | 3 tệp mới + `main.ts` |
| (E-5, E-6) `...extra.roles]` → `...(extra.roles as Role[])]` ở tệp dùng `Role` của `@ketoan/contracts` + `extraAuthz` · (E-7) `SYSTEM_ROLES` lấy từ `@bizcity/platform/ketoan-legacy/index` <!-- [2026-11-29 12:45 AM Johnny Chu - Chu Hoàng Anh] S004-W1-7a --> | `access.service.ts`, `role-assignment.service.ts`, `authz-shadow.test.ts` |
| tệp nạp `apps/api` import `@ketoan/contracts` ở dòng đầu (S004-W2-8: nội dung VN đăng ký vào lõi trước mọi mã khác) <!-- [2026-11-29 02:14 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 --> | tệp nạp `apps/api` |
| `installKetoanLegacy()` = `ketoanAuthzPreset()` (R-1) + móc khoá `okti_` + `BOOK_MODE` (`extendEnv`) + quyền khoá app `catalog:read` / `ledger:read` + bậc cài đặt `accounting_unit` (alias `accountingUnitId`) <!-- [2026-11-29 10:02 AM Johnny Chu - Chu Hoàng Anh] S004-W2-6 --> + kỳ khoá / bể chờ cho cài đặt + bảng bắt buộc `ledger_entries` của bản sao lưu <!-- [2026-11-29 01:09 AM Johnny Chu - Chu Hoàng Anh] S004-W2-10 --> + nhà cấp cổng `MASTERDATA` <!-- [2026-11-29 12:55 AM Johnny Chu - Chu Hoàng Anh] S004-W2-9 --> (thiếu ⇒ vai theo chi nhánh / kho / nút không có phạm vi) | tệp nạp `apps/api` |
| bộ kiểm SC-FIND-* / `scripts/sinh-ma-loi.mjs` của open-ketoan đọc `packages/contracts/src/{legal-basis,catalog-hint,intake-findings}.ts` theo đường dẫn <!-- [2026-11-29 02:14 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 --> ⇒ trỏ sang `can-cu-vn.ts`, `goi-y-danh-muc.ts`, `intake-findings.ts` của gói kế toán (bỏ nền riêng xong mới đổi; trước đó nền riêng vẫn có tệp cũ) | `tests/conformance/checks` (open-ketoan, R-FLOW) |
| `@bizcity/platform/masterdata/*`, `documents/signature.routes`, `core/catalog-warn` | **không sửa** — đường cũ là tệp trỏ tới khu cách ly ở 0.7 |

Ma trận app chạy codemod trên bản tạm trước khi đo (trả tệp gốc sau): open-ketoan sau đổi nguồn = **khớp tên 647 import, thiếu 0; lỗi kiểu MỚI = đúng 7 lỗi cũ E-1…E-7**, không thêm lỗi nào do tách. **Sau S004-W1-7a** <!-- [2026-11-29 12:45 AM Johnny Chu - Chu Hoàng Anh] S004-W1-7a -->: codemod sửa 16 tệp · thêm 3; `ma-tran --only ketoan --strict` **ĐẠT — lỗi MỚI = 0** (còn 3 lỗi có sẵn của chính open-ketoan, trên nền riêng cũng có) ⇒ điều kiện 1 của §7 đạt về kiểu. 0.8: kế toán mang `ketoan-legacy/` về Kernel (đổi import từ `@bizcity/platform/ketoan-legacy/*` sang đường của mình), lõi xoá khu + tệp trỏ (S004-W2-7).

## 6. Cấu hình / triển khai

| Thứ | Đổi |
|---|---|
| `bizcity.app.json` (gốc repo kế toán) | thêm (S001-2) — `appRoot()` tìm thấy khi gói nằm trong `node_modules` |
| `api.Dockerfile` | bỏ chép `packages/{contracts,platform}`; `npm ci` lấy release |
| `.env` | không thêm biến bắt buộc; `CONTROL_MIGRATIONS_DIR`, `BIZCITY_APP_ROOT` tuỳ chọn |
| CI | bước `ma-tran` của open-core chạy lane open-ketoan (`--ketoan`) mỗi PR lõi |

## 7. Kiểm "tương thích" trước khi đổi nguồn (cổng vào W1-b)

1. `node tools/ma-tran-app.mjs --chay-that --ketoan <repo>`: khớp tên 0 thiếu, lỗi kiểu MỚI = 0 (sau B2), làn chạy thật của kế toán đạt.
2. `npm test` của open-ketoan trên gói release đạt đủ (không ít hơn số test trên nền riêng).
3. [20 — diễn tập](20-DIEN-TAP-NANG-CAP.md) đạt trên bản sao CSDL thật: bất biến lệch = 0. <!-- [2026-11-30 12:31 PM Johnny Chu - Chu Hoàng Anh] S004-W1-6 --> CSDL dev: **đạt** (20 §5b); bản sao CSDL thật: chưa.
4. Claim R-FLOW trên tệp nền đã nhả (NT-HT-003, NT-MH-011, HT20). <!-- [2026-12-01 07:02 PM Johnny Chu - Chu Hoàng Anh] S004-W1-7 — cổng ④ --> **Đạt 2026-12-01**: open-ketoan `docs/phases/CLAIMS.md` nhả cả ba dòng (R-FLOW-6, 05:22 PM).

**Lõi đích của lần đổi nguồn:** **0.7.x** (0.7.4 hoặc bản vá trên `release/0.7`), **không** phải `main` — chủ chốt 2026-12-01, xem [50 §4a](50-KE-HOACH-0-8.md).

**Đo cổng ②** <!-- [2026-11-29 09:50 PM Johnny Chu - Chu Hoàng Anh] S004 cổng ② -->: `KETOAN_TEST_DATABASE_URL=… node tools/ma-tran-app.mjs --ketoan <repo> --only tgz --tgz --chay-that` — bản tạm riêng, bỏ ba gói nền khỏi workspace, cài lõi từ tgz (đóng từ mã lõi đang sửa, `dong-goi --goc file:…`), `tsc` + vitest `apps/api`, so với mốc nền riêng. Kết quả: **đạt** <!-- [2026-11-29 11:35 PM Johnny Chu - Chu Hoàng Anh] S004 cổng ② --> — 3116 / 22 trên tgz (nền riêng 3122 / 21), tệp hỏng MỚI chỉ `phan-quyen-tgs` (G-6); chi tiết PHASE-004 · 40 §4. Cần **0.7.1** (0.7.0 mang điều kiện `development` trong exports).

### 7.1 Các bước đổi nguồn thật ở open-ketoan (R-FLOW) — đúng thứ tự

0. <!-- [2026-11-30 05:24 PM Johnny Chu - Chu Hoàng Anh] S004-W1-13 --> **Bắt trôi** tới đúng commit sẽ đổi nguồn: `node tools/doi-nguon/bat-troi.mjs <open-ketoan> --do <troi-ketoan.json da_bat_toi> <commit>` = 0 tệp (nếu không: `--kieu-bang … --ghi` + chép tay phần còn lại, phát hành bản lõi mới). Ma trận `--strict` phải không báo trôi.
1. `node <open-core>/tools/doi-nguon/ketoan-0.7.mjs . --ban <x.y.z>`: tệp nạp ở 7 điểm vào, kiểu bảng sang khu cách ly, `SYSTEM_ROLES` / `PERMISSIONS` sang khu cách ly, 16 `package.json` trỏ tgz của Release.
2. Bỏ `packages/platform`, `packages/contracts`, `packages/module-sdk` khỏi repo (workspace `packages/*` tự hết).
3. **Bỏ mọi mục của gói lõi trong `package-lock.json`** (`packages/{platform, contracts, module-sdk}`, `node_modules/@bizcity/{platform, contracts, module-sdk}`, `node_modules/@ketoan/contracts` và mọi bản lồng `…/node_modules/<gói>`), xoá các thư mục đó trong `node_modules` của gốc và từng workspace, rồi `npm install`. **Không làm bước này** ⇒ npm giữ cấu trúc khoá cũ, chép **một bản lõi vào mỗi workspace** (đo: 10+ bản `@bizcity/platform`) — sổ đăng ký trong bộ nhớ tách rời (Kernel đăng ký vào bản của nó, API đọc bản khác), lỗi lúc chạy khó lần. Kiểm sau cài: mỗi gói lõi **đúng 1** mục trong khoá.
4. `npm run build`, `npm test` (cổng ②), diễn tập (cổng ③).
5. Sửa 53 tệp + 21 tài liệu ở §8 (G-6, G-9) trong cùng PR hoặc PR kế tiếp — trước khi xoá nền riêng thì chúng còn đúng, sau thì hỏng.

## 8. Tệp của open-ketoan trỏ thẳng nền riêng (S004-W1-11 · G-6, G-9)
<!-- [2026-11-29 04:40 PM Johnny Chu - Chu Hoàng Anh] S004-W1-11 — đo trên open-ketoan origin/main 25149f9 -->

**Cách đo:** `git grep` chuỗi `packages/{platform, contracts, module-sdk}` và `-w @bizcity/platform` / `-w @ketoan/contracts` ở `origin/main`, trừ chính ba gói nền, `package-lock.json`, `docs/**` (hồ sơ lịch sử, không chạy) và dòng chú thích. Lệnh đo lại ở cuối mục.

**Kết quả:** **53 tệp mã / cấu hình** (198 dòng) + **21 tài liệu quy trình**. Con số 77 ở [40](40-KHOANG-TRONG-DOI-NGUON.md) là ước lượng trước khi bỏ dòng chú thích.

Việc sửa thuộc **open-ketoan** (R-FLOW), làm cùng lúc **xoá nền riêng** — không làm trước: khi nền riêng còn, các tệp này vẫn đúng.

### 8.1 Mã / cấu hình (hỏng khi xoá nền riêng)

| Nhóm | Tệp (số dòng) | Đổi thành |
|---|---|---|
| dựng / CI / triển khai | `.github/workflows/ci.yml` (4), `.github/workflows/conformance.yml`, `docker/api.Dockerfile` (14), `docker/web.Dockerfile` (6), `package.json` | bỏ `COPY packages/{contracts, platform, module-sdk}`; `npm ci` lấy tgz Release; bỏ `npm run build -w @bizcity/platform` / `-w @ketoan/contracts` |
| mã app / module / migration | `apps/api/src/modules/system/gates.routes.ts` (4), `apps/api/test/mat-khau-mac-dinh.test.ts`, `apps/api/test/phan-quyen-tgs.test.ts`, `apps/web/src/features/system/ArchitecturePage.tsx`, `db/migrations/0184_tenant_secrets.sql`, `modules/mua-hang/domain/package.json` | xem từng dòng: đường hiển thị (màn Kiến trúc, cổng) hoặc tham chiếu tệp nguồn |
| thư viện nội dung | `libraries/vn.can-cu-phap-ly/build.mjs` (2), `libraries/vn.can-cu-phap-ly/library.json` | trỏ `@ketoan/contracts` (gói kế toán của lõi) |
| `packages/cli` | `packages/cli/bin/bizcity.mjs`, `packages/cli/lib/library.mjs` (2), `packages/cli/lib/module-accounting.mjs`, `packages/cli/lib/sources.mjs` (2), `packages/cli/test/accounting-cli.test.mjs` (2), `packages/cli/test/library-cli.test.mjs` (2) | đọc nguồn qua gói (`require.resolve`) |
| script | `scripts/do-bang-chung-core.mjs` (3), `scripts/kiem-chuan.sh`, `scripts/kiem-nang-cap.sh`, `scripts/moi-truong-dev.mjs`, `scripts/phan-quyen/tgs-anh-xa.mjs`, `scripts/ra-soat-dong-gop.mjs` (2), `scripts/sinh-ma-loi.mjs` (2) | trỏ `node_modules/@bizcity/*/dist` hoặc bỏ phần đo lõi |
| bộ kiểm chuẩn `tests/conformance` | `tests/conformance/baseline.json` (88), `tests/conformance/checks/action/action.check.mjs` (5), `tests/conformance/checks/action/ledger-side-effects.check.mjs`, `tests/conformance/checks/audit/audit.check.mjs`, `tests/conformance/checks/authz/authz.check.mjs` (2), `tests/conformance/checks/contract/contract.check.mjs` (4), `tests/conformance/checks/contract/errors-reason.check.mjs` (2), `tests/conformance/checks/contract/errors.check.mjs` (2), `tests/conformance/checks/contract/findings-notify.check.mjs` (2), `tests/conformance/checks/contract/findings.check.mjs` (5), `tests/conformance/checks/contract/intake.check.mjs`, `tests/conformance/checks/data/types-sync.check.mjs`, `tests/conformance/checks/docs/doc-drift.check.mjs` (2), `tests/conformance/checks/document/document.check.mjs`, `tests/conformance/checks/flow/flow.lib.mjs`, `tests/conformance/checks/flow/flow.test.mjs` (2), `tests/conformance/checks/gates/gates.lib.mjs` (2), `tests/conformance/checks/kernel/kernel.check.mjs`, `tests/conformance/checks/library/library.check.mjs` (2), `tests/conformance/checks/release/nhat-ky-loi.check.mjs` (2), `tests/conformance/checks/release/truy-vet.check.mjs` (2), `tests/conformance/checks/remedy/remedy.check.mjs` (2), `tests/conformance/checks/ui/failure-map.check.mjs` (3), `tests/conformance/fixtures/expect.json`, `tests/conformance/lib/depgraph.mjs`, `tests/conformance/lib/framework-files.mjs`, `tests/conformance/lib/layers.mjs` (2) | đọc mã lõi trong `node_modules/@bizcity/*` (hoặc bỏ check thuộc lõi — lõi đã có `kiem-khung` / `kiem-ranh-gioi`); `baseline.json` sinh lại |

### 8.2 Tài liệu quy trình (chỉ người / agent đọc — sai hướng dẫn, không hỏng chạy)

`.github/PULL_REQUEST_TEMPLATE.md`, `.github/copilot-instructions.md`, `AGENTS.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `README.md`, `apps/api/README.md`, `db/seeds/README.md`, `modules/hoa-don-dien-tu/AGENTS.md`, `modules/loyalty/AGENTS.md`, `modules/phan-quyen/AGENTS.md`, `modules/phieu-ban/AGENTS.md`, `modules/thiet-lap/AGENTS.md`, `modules/thu-vien/AGENTS.md`, `modules/tra-cuu/AGENTS.md`, `modules/voucher/AGENTS.md`, `modules/xuat-dieu-chinh/AGENTS.md`, `packages/module-sdk/API.md`, `skills/build-pos-with-open-ketoan/SKILL.md`, `skills/contribute-production-module/SKILL.md`, `templates/starter-module/AGENTS.md`.

Đổi: chỉ vào gói lõi (`@bizcity/platform`, `@bizcity/contracts`, `@ketoan/contracts` = gói kế toán của lõi) và tài liệu open-core thay cho đường `packages/…` trong repo.

### 8.3 Đo lại

```sh
git grep -n -E "packages/(platform|contracts|module-sdk)(/|\b)|-w @bizcity/platform|-w @ketoan/contracts" origin/main -- . \
  ':!packages/platform' ':!packages/contracts' ':!packages/module-sdk' ':!package-lock.json' ':!docs' ':!*.md' \
  | grep -v -E "^[^:]+:[^:]+:[0-9]+:\s*(//|\*|/\*|#|--)"
```
