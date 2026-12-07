# PHASE-004 — checklist

<!-- [2026-11-28 09:21 PM Johnny Chu - Chu Hoàng Anh] PHASE-004 — nguồn trạng thái từng việc của phase. -->

> **Lane** <!-- [2026-11-29 12:29 AM Johnny Chu - Chu Hoàng Anh] LANES -->: nhóm W1–W3 + S004-W2-9 = lane **R**; nhóm W4–W5 + `S004-DM / CT / DB` = lane **T** ([LANES.md](../LANES.md)).
>
> Ký hiệu: ☐ chưa làm · ◐ đang / có một phần · ☑ xong (có bằng chứng ở README) · ⛔ bị chặn.

| Mã | Việc | Repo | Trạng thái |
|---|---|---|---|
| **W1** | **open-ketoan lên Core release** | | |
| S004-W1-1 | bản đồ tương thích ([10](10-BAN-DO-TUONG-THICH-OPEN-KETOAN.md)) — đo 65 / 74 tệp, gói, API, migration, cấu hình | open-core | ☑ |
| S004-W1-2 | kịch bản diễn tập trên bản sao CSDL ([20](20-DIEN-TAP-NANG-CAP.md)) — bất biến L / D / H, 11 bước, quay lui | open-core | ☑ |
| S004-W1-3 | bộ đo bất biến `tools/dien-tap/do-bat-bien.mjs` (chỉ đọc, JSON, `--so`, `--chi-tiet`) | open-core | ☑ 8 ca tự kiểm |
| S004-W1-3b | bộ đo bản 2: nội dung từng dòng (ô + `--dong`), nhóm M (MD-1…MD-4), R (báo cáo), S (lược đồ), mục bắt buộc theo hồ sơ, `--chat` | open-core | ☑ 11 ca |
| S004-W1-3c | `do-api.mjs`: báo cáo + ma trận quyền qua API, bản A ↔ B | open-core | ☑ 2 ca |
| S004-W1-5a | `dien-tap.mjs`: nâng cấp · chạy lại · quay lui · nâng cấp lại trên bản chép | open-core | ☑ 3 ca (`template`; `pg_dump` chưa chạy thử) |
| S004-W1-4 | `0187_truc_chung_tu.sql` ở open-ketoan + `coveredBy` lõi 0005 | open-ketoan (R-FLOW) + open-core | ☐ |
| S004-W1-5 | `scripts/dien-tap-nang-cap.sh` | open-ketoan | ☐ |
| S004-W1-6 | diễn tập: bản sao CSDL dev → bản sao CSDL chạy thật; biên bản | open-ketoan | ◐ <!-- [2026-11-30 12:31 PM Johnny Chu - Chu Hoàng Anh] S004-W1-6 --> **CSDL dev: ĐẠT** · **bản cài dev trên máy (0100 → A → B): ĐẠT** <!-- [2026-11-30 08:56 PM Johnny Chu - Chu Hoàng Anh] S004-W1-6 --> (bản B = đổi nguồn thật với Release 0.7.1; nâng cấp · chạy lại · quay lui · nâng cấp lại; lệch 0) — [20 §5b](20-DIEN-TAP-NANG-CAP.md). Còn: bản sao CSDL chạy thật · <!-- [2026-12-02 02:16 PM Johnny Chu - Chu Hoàng Anh] S004-DG K-6 --> **0.7.7 (2026-12-01): ĐẠT** B1–B4 trên dữ liệu sinh bằng test (53 đơn vị, 994 bút toán), 78 / 80 mục giống hệt ([70](70-BANG-KIEM-DANH-GIA-DOI-NGUON.md)); còn **bản sao CSDL thật** (cổng ③) |
| S004-W1-7 | B2–B4 của PHASE-001 (sửa E-1…E-7 + R-1, đổi nguồn gói, đóng băng, xoá nền riêng) | open-ketoan | ◐ <!-- [2026-12-02 02:16 PM Johnny Chu - Chu Hoàng Anh] S004-DG K-6 --> **dev xong**: open-ketoan #831 (4b169ff) — bỏ nền riêng, chạy trên 0.7.7; dev sạch npm ci + build + typecheck đạt; test bằng nền riêng (16 tệp hỏng có sẵn). Còn: `dev` → `main` sau cổng ③ |
| S004-W1-7a | phía lõi của E-1…E-7 + R-1: `pendingMigrations(q?)`; codemod đổi nguồn thêm E-5…E-7; `installKetoanLegacy()` gọi `ketoanAuthzPreset()` | open-core | ☑ ma trận open-ketoan `--strict` ĐẠT (MỚI 0; còn 3 lỗi có sẵn của chính open-ketoan, cùng có trên nền riêng) |
| S004-W1-8 | migration mặc định của app (`registerMigrationDefaults`) — G-1 ([40](40-KHOANG-TRONG-DOI-NGUON.md)) <!-- [2026-11-29 03:49 PM Johnny Chu - Chu Hoàng Anh] S004-W1-8…11 --> | open-core | ☑ <!-- [2026-11-29 04:05 PM Johnny Chu - Chu Hoàng Anh] S004-W1-8/9 --> `registerMigrationDefaults` / `resetMigrationDefaults`; hook mới `deferred` (hoãn: không chạy, không ghi sổ); `installKetoanLegacy()` đăng ký nguồn lõi + app + `ketoanLegacyHooks`; mục "chờ" của `CORE_COVERED_BY_KETOAN` là hoãn. Test: CSDL kế toán cũ + lời gọi không tham số |
| S004-W1-9 | codemod: tệp nạp ở 7 điểm vào + 19 `package.json` — G-2, G-7 | open-core | ☑ <!-- [2026-11-29 04:05 PM Johnny Chu - Chu Hoàng Anh] S004-W1-8/9 --> `DIEM_VAO` (7 tệp), `--ban 0.7.0` sửa 16 `package.json` (3 còn lại là nền riêng sắp bỏ). Đo trên `origin/main`: 7 / 7 điểm vào có tệp nạp; test `doi-nguon.test.mjs` |
| S004-W1-10 | ma trận mặc định `origin/main` + làn chạy thật open-ketoan — G-4, G-5 | open-core | ☑ <!-- [2026-11-29 07:12 PM Johnny Chu - Chu Hoàng Anh] S004-W1-10 --> mặc định `origin/main`; `--chay-that` chạy vitest `apps/api` trên nền riêng (mốc, dùng lại bản ghi) và trên lõi; đo: 3122 → 3110 qua, **9 tệp hỏng MỚI** (7 do rò giữa tệp, 2 do quyền) ⇒ G-10, G-11 ([40 §4](40-KHOANG-TRONG-DOI-NGUON.md)) |
| S004-W1-11 | bản đồ tương thích: 77 tệp tham chiếu nền riêng + tài liệu quy trình — G-6, G-9 | open-core | ☑ <!-- [2026-11-29 04:40 PM Johnny Chu - Chu Hoàng Anh] S004-W1-11 --> [10 §8](10-BAN-DO-TUONG-THICH-OPEN-KETOAN.md): đo lại = **53 tệp mã / cấu hình** (198 dòng) + 21 tài liệu quy trình; việc sửa thuộc open-ketoan (R-FLOW) khi xoá nền riêng |
| S004-W1-12 | làn chạy thật open-ketoan: tệp hỏng MỚI = 0 — G-10 (rò giữa tệp test), G-11 (quyền kế toán ngoài `PERMISSIONS` tĩnh, phạm vi vé iframe) <!-- [2026-11-29 07:12 PM Johnny Chu - Chu Hoàng Anh] S004-W1-10 --> | open-core | ☑ <!-- [2026-11-29 08:14 PM Johnny Chu - Chu Hoàng Anh] S004-W1-12 --> nguyên nhân đã đo: G-10 = `DATA_DIR` của ma trận còn từ lần trước (sửa); G-11 = `PERMISSIONS` 0.1 ⇒ `KETOAN_PERMISSIONS` + codemod (sửa). <!-- [2026-11-29 09:27 PM Johnny Chu - Chu Hoàng Anh] S004-W1-12 --> Đo lại: lõi 3113 qua / 22 hỏng (nền riêng 3122 / 21); tệp hỏng MỚI = 1 (`phan-quyen-tgs` khớp nguồn — G-6); 4 tệp worker chết vì tải, chạy riêng 32 / 32 qua |
| S004-W1-13 | bắt trôi nền riêng open-ketoan (G-12): `bat-troi.mjs` + ma trận báo trôi <!-- [2026-11-30 05:24 PM Johnny Chu - Chu Hoàng Anh] S004-W1-13 --> | open-core | ☑ <!-- [2026-12-02 02:16 PM Johnny Chu - Chu Hoàng Anh] S004-DG K-6 --> bắt trôi tới **ba9b560** (`tax_code`, 0.7.5); `troi-ketoan.json` = ba9b560; `bat-troi` chạy được trên Windows (K-4) |
| S004-W2-9 | cổng `MASTERDATA` (`orgScopes`) + `authz/scope.ts` / `store.ts` qua cổng (B-15 phần phân quyền); thiếu nhà cấp ⇒ đóng; nhà cấp open-ketoan trong `installKetoanLegacy()` | open-core | ☑ 2 ca (so đúng câu SQL cũ); ma trận `--strict` hai app ĐẠT |
| S004-W2-10 | B-15 phần SQL còn lại: `registerSettingImpactSource` (kỳ khoá, bể chờ), bậc `branch` qua `MASTERDATA`, `registerBackupRequiredTables`; bộ kiểm đo thêm 4 bảng | open-core | ☑ 4 ca; sổ 96 → 95 |
| S004-W1-7a | phía lõi của E-1…E-7 + R-1: `pendingMigrations(q?)`; codemod đổi nguồn thêm E-5…E-7; `installKetoanLegacy()` gọi `ketoanAuthzPreset()` | open-core | ☑ ma trận open-ketoan `--strict` ĐẠT (MỚI 0; còn 3 lỗi có sẵn của chính open-ketoan, cùng có trên nền riêng) |
| **W2** | **Ranh giới Core** ([30](30-RANH-GIOI-CORE.md)) | | |
| S004-W2-1 | `tools/kiem-ranh-gioi.mjs` + `ranh-gioi.json` — đo; `--check` chặn tăng (trong `pnpm test`) | open-core | ☑ 158 vi phạm / 22 tệp |
| S004-W2-8 | tách `@bizcity/accounting-contracts` (B-12, Q-P4-6 — **chốt: tách**, 2026-11-29) | open-core + open-ketoan | ◐ **phần 1 xong** <!-- [2026-11-29 02:14 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 -->: gói `@bizcity/accounting-contracts` + sổ đăng ký; trùng mốc 109 / 65 / 56 / 109; **phần 2a xong** <!-- [2026-11-29 10:44 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 phần 2a -->: `ROLES` / `Role` / `ROLE_LABELS` rời `@bizcity/contracts` sang gói kế toán (lõi dùng `core/roles.ts`); nhãn vai ghi thẳng ở `authz-ketoan-legacy`; `SYSTEM_ROLES` liệt kê tại chỗ; ranh giới 78 → 75. **2b-1 xong** <!-- [2026-11-29 11:01 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 phần 2b-1 -->: `RemedyRole` mở, `registerErrorRemedies` — 4 phương án sổ kế toán + `SCREENS` (23 màn open-ketoan) + nhãn vai kế toán sang gói kế toán, đăng ký lúc nạp; bước dừng ghi sổ: lõi `owner`, kế toán đặt lại `chief_accountant`; ranh giới 75 → 69. Còn 2b-2 (0.8): `IngestResult` / `LedgerQuery` cùng bí danh `ctx.ledger` |
| S004-W2-2 | dời ≈ 50 kiểu bảng kế toán sang `AppDatabase` của open-ketoan (cơ chế đã có) + xuất kiểu trợ giúp + mở rộng bài kiểm kiểu (B-1) | open-core + open-ketoan | ☑ lõi: `CoreDatabase` + khu cách ly `ketoan-legacy` + `tsconfig.core-only` + codemod `tools/doi-nguon/ketoan-0.7.mjs`; ma trận kế toán sau đổi nguồn: 0 lỗi mới; 76 / 76 |
| S004-W2-3a | lõi: `definePort` / `providePort` / `ctx.port` + bí danh `ctx.ledger` → cổng `ledger` (B-2) | open-core | ☑ 62 / 62 |
| S004-W2-3b | open-ketoan: gói `@bizcity/ledger-port` (kiểu + khoá `LEDGER`) + `providePort(LEDGER, …)` mang luật `ownDocument` / effect; codemod 49 chỗ; xuất lại kiểu từ contracts | open-ketoan (R-FLOW) | ☐ |
| S004-W2-4a | lõi: `registerSettingScopes` + **migration 0006**; `registerDbErrorClassifier` (B-6, B-8) | open-core | ☑ 66 / 66 |
| S004-W2-4b | `documents/signature.routes.ts` (ký phiếu kế toán: vai `cashier`, `chief_accountant`, quyền `periods:lock`…) **dời nguyên tệp** sang open-ketoan (B-7) — không cần móc `registerSignRoles`: lõi đã có `documents.sign` chung theo `SIGN_ROLE_RE` | open-core + open-ketoan | ◐ đã vào khu cách ly (W2-2) |
| S004-W2-4c | `BOOK_MODE` (B-9): cần cơ chế app mở rộng `env` của lõi (`extendEnv`) — làm cùng S004-W2-6 | open-core | ☑ <!-- [2026-11-29 10:02 AM Johnny Chu - Chu Hoàng Anh] S004-W2-6 --> `extendEnv` / `AppEnv`; `BOOK_MODE` vào khu cách ly; kèm `registerAppScopes`, remedy EVENT_DEAD vai chung, `alias` bậc cài đặt |
| — | chẩn đoán (B-11): **đã có** `registerDiagnostics` — không cần móc mới | — | ☑ |
| S004-W2-5 | `masterdata/*` sang Kernel kế toán (B-3…B-5) | open-core + open-ketoan | ◐ đã vào khu cách ly (W2-2); kế toán mang về Kernel ở 0.8 |
| S004-W0 | phát hành **0.6.0** (tìm chứng từ, danh sách + xuất) | open-core | ☑ v0.6.0; open-cake 199 / 199 |
| S004-W2-6 | kiểm ranh giới chuyển sang chặn; phát hành **0.7.0** | open-core | ☑ <!-- [2026-12-02 02:16 PM Johnny Chu - Chu Hoàng Anh] S004-DG K-6 --> `--strict` bật; phát hành **0.7.0 → 0.7.4** (main) và **0.7.5 → 0.7.7** (dòng bảo trì `release/0.7`, zod 3); open-ketoan dev dùng 0.7.7 |
| S004-W2-7 | xoá `*-ketoan-legacy` khỏi lõi (sau B4) — kế hoạch [50](50-KE-HOACH-0-8.md) <!-- [2026-11-30 05:54 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 --> | open-core | ☐ <!-- [2026-12-02 02:16 PM Johnny Chu - Chu Hoàng Anh] S004-DG K-6 --> **hết chờ** — open-ketoan dev đã đổi nguồn; làm theo [50](50-KE-HOACH-0-8.md) đợt A → B → C ở 0.8 (zod 4 trên `main`) |
| **W3** | **Server / Module SDK** | | |
| S004-W3-1 | `@bizcity/server` — `createServer` (lỗi, CORS, Swagger, auth, health / ready, mount action, nạp module, event runtime) | open-core | ☐ |
| S004-W3-2 | `@bizcity/module-sdk` dời từ open-ketoan, bỏ `@ketoan/contracts` | open-core | ☐ |
| S004-W3-3 | open-cake khởi động qua `createServer` | open-cake | ☐ |
| S004-W3-4 | open-ketoan khởi động qua `createServer` | open-ketoan | ☐ |
| **W4** | **Document Kernel** | | |
| S004-W4-1 | lõi: trục chứng từ, hai cách ghi, vòng đời 6 nhóm, tìm / xuất chứng từ | open-core | ☑ 0.5.0 + #20, #21 |
| S004-W4-2 | open-cake: `cake.order_request` phản chiếu | open-cake | ☑ `cbe14a0` |
| S004-W4-3 | open-ketoan: khai `defineDocumentType` (phản chiếu) cho các loại trigger 0156; trigger ghi `document_activities` | open-ketoan | ☐ |
| S004-W4-4 | `core.trace.lookup` (= S002-5) qua `document_links` hai app | open-core | ◐ <!-- [2026-12-04 06:50 PM Johnny Chu - Chu Hoàng Anh] S004-W4-4 --> lõi xong (PR `feat/trace-lookup`, `trace-lookup.test.mjs` 7 / 7): tra trong MỘT CSDL + gợi ý bản cài kế; đi qua hai app = bàn điều tra web-shell gọi lần lượt (lane I, S006-I4-2); chưa chạy trên chứng từ thật của open-ketoan (chờ S004-W4-3) |
| **W5** | **Event / Sync** (nối PHASE-002) | | |
| S004-W5-1 | envelope `bizcity_event@1` có phiên bản + đăng ký loại sự kiện | open-core | ☐ |
| S004-W5-2 | hộp vào chung `event_inbox` (idempotency phía nhận) | open-core | ☐ |
| S004-W5-3 | đẩy (webhook ký HMAC) + kéo (`registerSyncFeed` = S002-3) | open-core | ☐ |
| S004-W5-4 | `defineReconciler` trên việc nền (S003-11) | open-core | ☐ |
| S004-W5-5 | cake ↔ POS / kế toán chuyển sang đường chung, bỏ mã riêng (= S002-7) | open-cake | ☐ |
| **DM** | **Danh mục ở lõi** (lane T) — cơ chế, không bảng danh mục ([NC-008](https://github.com/hoanganh8389/bizcity-platform/tree/main/docs/research/NC-008-BA-TRU-COT-DU-LIEU) W2, chủ chốt ① 2026-11-28) <!-- [2026-11-29 12:16 AM Johnny Chu - Chu Hoàng Anh] S004-DM — nhận việc theo R-FLOW: NC-008 W2 (ADR-P2 / P3 / P6) --> | | |
| S004-DM-1 | `newId(kind)` + `ulidFrom` (vector) ở `@bizcity/contracts`; bản PHP cùng vector ở W1 | open-core | ◐ TS + test; PHP chờ W1 |
| S004-DM-2 | `entity_links` (lõi 0007, chỉ thêm, có hiệu lực, RLS) + `entityLinks.*` | open-core | ◐ mã + test PG; chưa app nào dùng |
| S004-DM-3 | `data_authority` (lõi 0007, chỉ `local`) + cổng `assertWritable`; chuyển chủ ở S004-DB-4 | open-core | ◐ mã + test PG; chưa app nào dùng |
| S004-DM-4 | `defineAxis` + bảng bản sao sinh theo khuôn spine §3; rút lớp mềm 0103 của Cake (S003-2) | open-core + open-cake | ☐ |
| S004-DM-5 | `defineValidator` (cây kho / tổ chức không vòng, lỗi có trường + trace — MD-04) | open-core | ☐ |
| S004-DB-1…4 | `sync_changes` + con trỏ snapshot · `registerSyncFeed` (rút từ kế toán) · `event_inbox` · giao thức chuyển `local → ketoan` (NC-008 W4) | open-core | ☐ |
| S004-DB-4 | giao thức chuyển chủ `local → transferring → replica` (đóng băng → xả outbox → ánh xạ → epoch + 1 → chặn chủ cũ) <!-- [2026-11-30 09:34 PM Johnny Chu - Chu Hoàng Anh] S007-T-11 — chuyển chủ dữ liệu (S004-DB-4) --> | open-core | ◐ lõi + vector + action `core.authority.*` + test PG <!-- [2026-11-30 10:59 PM Johnny Chu - Chu Hoàng Anh] S007-T-11 — action chuyển chủ + chốt trợ lý ở runAction -->; còn màn duyệt ánh xạ (lane I) |
