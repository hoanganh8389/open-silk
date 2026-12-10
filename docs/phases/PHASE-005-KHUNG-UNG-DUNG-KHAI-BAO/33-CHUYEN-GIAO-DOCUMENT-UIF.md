# PHASE-005 · 33 — Chuyển giao Document Framework và UIF về OpenSilk: đối chiếu, hiện trạng đo thật, lộ trình sáu bước

<!-- [2026-12-10 12:12 AM Johnny Chu - Chu Hoàng Anh] DU-00 — tài liệu kế tiếp của đặc tả BIZCITY-DOCUMENT-UIF-CORE-TRANSFER v1.1 (chủ giao 2026-12-09): đối chiếu đặc tả với mã thật, ma trận sở hữu, sáu bước + cổng + bằng chứng -->

> **Trạng thái:** bản 1 · 2026-12-10. Không mở phase mới (đặc tả §8, §11): việc mang mã `DU-*` của đặc tả, gắn vào PHASE-004 (W4 chứng từ), PHASE-005 (31 / 32 UIF) của open-silk và PHASE-040, PHASE-045, PHASE-046, UIF-KT của open-ketoan.
> **Nguồn:** đặc tả v1.1 (09/12/2026) · [ADR-0017 Item Serial](../../adr/ADR-0017-item-serial.md) · [31 UIF audit](31-UNIVERSAL-ITEM-FRAMEWORK.md) · [32 runtime](32-UIF-LIFECYCLE-RUNTIME.md).
> **Đọc mã ở:** open-silk `main` `2c47aa8a` · open-ketoan `dev` `396d04ab` · bizcity-platform `main` `9fed92c` (đều sau `git fetch` ngày 2026-12-10).
> **Luật đo:** số dưới đây là số đo bằng lệnh ghi kèm, chạy lại được. Chưa chạy = **UNKNOWN**, không phải đạt. Merge mã hay viết xong tài liệu **không** phải đạt.

## 1. Đối chiếu đặc tả với mã — chỗ đặc tả cần chỉnh

| # | Đặc tả v1.1 viết | Đo được | Chỉnh |
|---|---|---|---|
| R1 | "OpenSilk sở hữu phần generic của bốn bảng chứng từ" là đích | **Đã đúng về lược đồ:** `business_documents`, `document_versions`, `document_links`, `document_attachments` (+ `document_sequences`, `document_signatures`) tạo ở lõi `0001_platform_nen_tang.sql`; open-ketoan đánh dấu "đã có" (`CORE_COVERED_BY_KETOAN`). | Phần **chưa** chuyển là **hàm ghi**: `bizcity_doc_put` / `bizcity_doc_link` định nghĩa ở migration của open-ketoan (0158, 0164, 0167, 0212) — xem R3. |
| R2 | "Registry loại chứng từ… khai qua manifest" | Lõi **không có** sổ loại chứng từ: `documents.ts` chỉ có cấp số, phiên bản, liên kết, đính kèm, chữ ký; loại nằm rải ở CHECK `doc_type` + hàm SQL theo loại của app. | DU-D1 là việc **mới thật**, cần ADR-0018 (giữ số) trước mã. |
| R3 | "trigger legacy chỉ là bridge do framework quản lý" | open-ketoan: 11 migration định nghĩa / gọi lại hàm ghi chung; 4 hàm chiếu theo loại (`bizcity_doc_put_asset`, `_count`, `_ledger`, `_stock`); 17 trigger tên có `doc`. Đường TS ghi thẳng bảng chứng từ: 2 tệp (`apps/api/src/modules/products/product.routes.ts`, `apps/api/src/phan-he/mua-hang/store.ts`). `ctx.documents.*`: 6 lời gọi ở 5 tệp. | Hai **người viết** cùng luật (SQL của app + TS của lõi) là sự thật hôm nay. DU-D2: lõi nhận `bizcity_doc_put` / `bizcity_doc_link` (MOVE, nguyên thân hàm), app giữ hàm chiếu theo loại (KEEP). |
| R4 | "Dùng `loadItemTypes`… theo API đã phát hành" | `@bizcity/module-sdk` **không xuất** hàm UIF nào (`defineItemType`, `recordItemSteps`, `registerItemStepEvent`…) ⇒ module phải import `@bizcity/platform/core/*`, trái R-CORE "chỉ import SDK". | **Đã sửa** ở DU-I5 (PR này): SDK xuất đủ hàm UIF + Item Serial. |
| R5 | "Registry boot phải xác định bản version cũ sau restart" | Sổ loại vật phẩm ở trong tiến trình (`Map` ở `item-types.ts`); khai lại lúc khởi động theo mã. Phiên bản cũ đọc được nếu mã còn khai mọi phiên bản; không có lưu bền. | DU-I1: khai báo theo tệp (`bizcity.item-lifecycle.json`) nạp lúc boot là nguồn bền; lưu loại do người dùng tạo qua UI cần Q-UIF-1 (Common Catalog) — vẫn BLOCKED. |
| R6 | "`seri_item_id` theo tài liệu 48; migration 0223 báo local" | 0223 và 0225 **đã ở `dev`** (`dc930ea4`): `assets.seri_item_id DEFAULT bizcity_ulid()`. | Định danh vật lý đang ở bảng nghiệp vụ tài sản ⇒ ADR-0017: lõi là nơi cấp duy nhất, chuyển theo K1…K5. |
| R7 | "Open-Kế toán dùng bản phát hành của OpenSilk" | open-ketoan ghim `0.8.0-beta.13`; lõi đã phát hành `0.8.0-beta.14`; dòng CLAIMS `NANG-LOI-BETA14` (phiên lane R khác) đang giữ `package.json` / `package-lock.json`. | Nâng ghim cho DU-I5 phải chờ dòng đó trả chỗ (R-FLOW-3). |
| R8 | Ma trận Phase 040 là mẫu số | `10-MA-TRAN-CHUNG-TU.md`: 61 dòng DOC — ✅ 22 · ♻ 10 · 📄 12 · ☐ 17; bản đối chiếu ở W0 (2026-11-22, migration tới 0179), **chưa đo lại** sau 0212…0227. | Mẫu số G-DOC1 chốt lại ở DU-00 lượt 2 (đo lại ma trận trên `dev`). |

## 2. Ma trận sở hữu — mốc 2026-12-10

Phân loại: **KEEP** (nghiệp vụ, ở app) · **MOVE** (chung, về lõi) · **REUSE** (lõi đã có) · **ADAPTER** (tạm, có hạn) · **REMOVE** (trùng) · **BLOCKED** (thiếu quyết định).

### 2.1 Document Framework

| Năng lực | Lược đồ | Mã ghi | Phân loại | Việc |
|---|---|---|---|---|
| Bốn bảng chứng từ + dãy số + chữ ký | lõi 0001 | lõi `documents.ts` (TS) + hàm SQL của app | REUSE (bảng) | — |
| `bizcity_doc_put`, `bizcity_doc_link` (hàm ghi chung) | app 0158 / 0164 / 0167 / 0212 | trigger của app | **MOVE** | DU-D2 + ADR-0018 |
| `bizcity_doc_put_{asset,count,ledger,stock}` + 17 trigger chiếu | app | app | KEEP (chiếu nghiệp vụ) → ADAPTER khi có `ctx.documents.put` | DU-D4 từng lượt |
| Ghi TS thẳng `business_documents` / `document_*` | — | 2 tệp app | REMOVE (đổi sang `ctx.documents`) | DU-D2 |
| Sổ loại chứng từ | — | — | **BLOCKED** (chưa có; ADR-0018) | DU-D1 |
| Sáu nhóm trạng thái, workflow YAML | lõi `workflow.ts`, `STATUS_GROUPS` | lõi | REUSE | — |
| Chín vai liên kết | lõi `DOC_LINK_ROLES` | lõi | REUSE | — |
| Cổng ghi sổ | lõi `definePort` / `ctx.port(LEDGER)` | app Accounting Kernel | REUSE (cổng) + KEEP (định khoản) | — |

### 2.2 Universal Item Framework

| Năng lực | Lõi | open-ketoan | Phân loại | Việc |
|---|---|---|---|---|
| Item Master `item_id` | catalog `cc_items` (app khác) | `items` (0065) — chủ dữ liệu R-CHAIN-0 | KEEP (chủ dữ liệu ở kế toán) | — |
| Sổ loại / năng lực / chuyển | `item-types.ts` | `bizcity.item-lifecycle.json` (7 loại DM20) — **chưa nạp lúc boot** | REUSE (lõi) · adopt (app) | DU-I1 / UIF-KT-2 |
| Cổng ghi bước | `recordItemSteps` | **0** lời gọi | REUSE · adopt | DU-A1 |
| Sự kiện bước | `registerItemStepEvent` | **0** lời gọi | REUSE · adopt | UIF-KT AC-6 |
| Định danh từng đơn vị | **`item_serials` (0025, PR này)** | `assets.seri_item_id` (0223) | MOVE (ID) · KEEP (hồ sơ tài sản) | DU-I5, ADR-0017 K1…K5 |
| Truy vết đơn vị ↔ dòng | **`item_serial_lines` (0025)** | `asset_events` (tài sản), `inventory_lot_moves` (lô) | REUSE (lõi) · KEEP (payload app) | DU-I5 |
| Khấu hao, nguyên giá, phân bổ, giá vốn | — (UIF-R07) | Accounting Kernel | KEEP | — |

## 3. Số đo mốc (mẫu số đóng băng ở đây; đổi phải ghi lý do)

| Cổng | Lệnh | Mốc 2026-12-10 |
|---|---|---|
| G-UIF1 (action vật phẩm qua SDK) | `git grep -nE "recordItemSteps\|recordSerialSteps" -- '*.ts'` ở open-ketoan | **0** lời gọi |
| G-UIF3 (vi phạm AC) | `BIZCITY_PLATFORM_DIR=<bp> node tools/kiem-uif-ung-dung.mjs --app <open-ketoan>` | AC-3: **9** vi phạm; **tăng** ở `apps/api/src/phan-he/mua-hang/ghep-ma.ts`: 4 (sổ nợ 3); chặn: AC-1.strict (thiếu `raw_material`), AC-5 (chưa test đường vàng), AC-6 (chưa khai sự kiện bước) — **KHÔNG ĐẠT** |
| G-UIF2 (hồ sơ vàng chạy thật) | `node tools/kiem-uif.mjs` (lõi) | lõi: hồ sơ vàng có test chạy thật ở `item-record.test.mjs`; open-ketoan: **0 / 6** (chưa test đường vàng) |
| G-SERIAL1 (ID cạnh tranh) | cột `seri_item_id` có `DEFAULT` sinh ID ngoài `item_serials` | open-ketoan: **1** (`assets.seri_item_id DEFAULT bizcity_ulid()`, 0223) — hết sau K3 |
| G-SERIAL2 (trace từng chiếc) | `node --test packages/platform/test/item-serials.test.mjs` | lõi: **7 / 7** ca qua trên PostgreSQL 16; ca đột biến (bỏ chặn trạng thái) **bị bắt**. App: UNKNOWN (chưa dùng) |
| G-DOC3 (đường ghi vòng) | đếm ghi TS thẳng bảng chứng từ ngoài lõi | **2** tệp; hàm ghi chung ở app: **2** hàm / **4** migration |
| G-CORE (import riêng trái chuẩn) | module import `@bizcity/platform/core/item-*` | trước PR này: bắt buộc (SDK không xuất); sau: 0 cần thiết |
| G-X2, G-TRUST, tải 100.000 đơn / ngày | — | **UNKNOWN** (chưa chạy) |

## 4. Lộ trình sáu bước (theo chỉ đạo của chủ 2026-12-10) — cổng và bằng chứng

Mỗi bước: một hay nhiều PR nhỏ, có dòng CLAIMS trước; bằng chứng (lệnh, SHA, số pass / fail / skip) ghi vào mục "Bằng chứng" của PR và vào §6 dưới đây. Lõi phát hành trước, app ghim một bản rồi mới dùng.

| Bước | Nội dung | Mã đặc tả | Cổng đạt | Trạng thái 2026-12-10 |
|---|---|---|---|---|
| 1 | **Audit sở hữu mã, bảng, migration, đường ghi** — ma trận §2, số đo §3; lượt 2: đo lại ma trận Phase 040 trên `dev`, liệt kê từng trigger / hàm / tệp ghi; công cụ đo lặp lại được (`tools/kiem-chu-so-huu.mjs`) | DU-00 | ma trận đủ, mẫu số chốt, công cụ chạy lại ra cùng số | lượt 1 **xong** (tài liệu này); lượt 2 chưa |
| 2 | **Hoàn thiện Document Framework ở OpenSilk** — ADR-0018: sổ loại chứng từ (`defineDocumentType`: khoá, phiên bản, lược đồ đầu / dòng, workflow, cấp số, vai liên kết cho phép, cổng nghiệp vụ); hàm ghi SQL chung về lõi (migration lõi, nguyên thân hàm của open-ketoan 0167 / 0212; app khai "đã có"); `ctx.documents.put` + kiểm phiên bản mong đợi | DU-D1, D2, D3 | ADR chấp nhận; test âm / đồng thời / huỷ; loại mới không sửa lõi (G-NEW) | chưa — cần chủ duyệt ADR-0018 |
| 3 | **Hoàn thiện UIF Runtime ở OpenSilk** — Item Serial (bảng, SDK, chặn trạng thái, truy hai chiều); SDK xuất đủ hàm UIF; nạp `bizcity.item-lifecycle.json` lúc boot (`loadItemTypes` từ tệp); kiểm `kiem-uif` thêm ca serial | DU-I5, I1, I2 | lõi 6 / 6 hồ sơ vàng + 7 / 7 ca serial; ca đột biến bị bắt | **I5 lõi xong** (PR này, chờ phát hành); I1 nạp tệp chưa |
| 4 | **Phát hành lõi, open-ketoan chuyển sang dùng** — phát hành `0.8.0-beta.15` (lane R); open-ketoan nâng ghim (sau dòng NANG-LOI-BETA14), K1…K3 của ADR-0017, khai loại lúc boot + sự kiện bước (AC-6), test đường vàng (AC-5) | DU-R, DU-A1, A2 | full suite open-ketoan không hồi quy mới; selfcheck strict = mốc; AC-5 / AC-6 đạt | chưa |
| 5 | **Kiểm chứng xuyên suốt Document × UIF × Accounting** — kịch bản 100 laptop (60 bán, 20 cấp phát, 10 trưng bày, 10 ghi tăng), nhận từng phần, điều chuyển hai shop, trả một phần, thu hồi, thanh lý; chạy lại, hai người cùng lúc, lỗi trước / sau commit, khoá kỳ, sai đơn vị | DU-X1 | trace hai chiều 100 % mẫu; 0 ghi sổ đôi; 0 lệch lượng / giá trị | chưa |
| 6 | **Đối soát dữ liệu, UAR parity, xoá mã trùng** — digest CSDL trước / sau (B4 parity), K5 đối soát tài sản, gỡ `DEFAULT` sinh ID (K3), đổi 2 tệp ghi TS thẳng, gỡ hàm ghi chung khỏi app khi không còn người gọi | DU-X2, DU-R | G-X2 0 lệch; G-DOC3 = 0; G-SERIAL1 = 0 | chưa |

## 5. Câu hỏi cho chủ

| Mã | Câu hỏi | Đề xuất |
|---|---|---|
| Q-DU-1 | Duyệt hướng ADR-0018 (sổ loại chứng từ ở lõi + chuyển `bizcity_doc_put` / `bizcity_doc_link` về migration lõi, app khai "đã có")? | Duyệt; viết ADR rồi mới mã. |
| Q-DU-2 | Phát hành `0.8.0-beta.15` mang Item Serial ngay khi PR lõi merge, hay gom với DU-D? | Phát hành ngay — open-ketoan cần bảng trước khi làm "phiếu mua sinh đối tượng từng chiếc" (tài liệu 48 §6 việc tiếp). |
| Q-DU-3 | `raw_material`: open-ketoan chưa có sản xuất — ghi BLOCKED / N/A có căn cứ cho AC-1.strict, hay khai loại nguyên vật liệu chỉ tới bước xuất dùng? | Khai loại tới `xuat_san_xuat` (đã có nghiệp vụ xuất NVL), bước sản xuất ghi N/A có căn cứ. |
| Q-SER-1…3 | xem [ADR-0017 §6](../../adr/ADR-0017-item-serial.md) | — |

## 6. Bằng chứng (Evidence Ledger) — mỗi PR thêm một dòng

| Ngày | PR / SHA | Lệnh | Kết quả |
|---|---|---|---|
| 2026-12-10 | DU-I5 lõi (`feat/du-i5-item-serials`, `0e9314d6`) | `TEST_DATABASE_URL=… node tools/ghi-bang-chung.mjs --kind test --name du-i5-item-serials -- node --test packages/platform/test/item-serials.test.mjs` | EL `20261209T172749161Z-e7a296fd72c47a84` **PASS** · 7 / 7 · 0 bỏ qua (PostgreSQL 16, `oc-test-pg`) |
| 2026-12-10 | như trên | `node --test packages/platform/test/{api-surface,at33-release-check}.test.mjs` (sau commit, sau `api-surface --write` cùng ref consumer) | 7 / 7 |
| 2026-12-10 | như trên | đột biến: bỏ chặn `SERIAL_STATE_MISMATCH` trong `dist/core/item-serials.js` | ca I5.5-6 **trượt** (đúng: test bắt được) — đã hoàn nguyên |
| 2026-12-10 | như trên | `pnpm run test:chuoi` (container riêng `du-test-pg`, shm 1g) | 1 653 ca: 1 643 đạt · 4 hỏng · 6 bỏ qua (bỏ qua có lý do: symlink Windows, thiếu `BIZCITY_PLATFORM_DIR`, bench tắt). 3 hỏng AT-20 / AT-28 / TE0-5 do máy thử: `pg_dump` chạy trong container mặc định `oc-test-pg` chứ không phải `du-test-pg` (thiếu `TEST_PG_CONTAINER`); 1 hỏng `entity-ref` mức tệp ("test failed", không ca con nào hỏng), chạy riêng 5 lần đều 5 / 5. Chạy lại đúng cấu hình: EL `20261209T180823293Z-8cc43831f0704170` **PASS** · 16 / 16 (AT-20, AT-28, TE0-5, entity-ref, item-serials) |
| 2026-12-10 | audit | `kiem-uif-ung-dung.mjs --app open-ketoan@396d04ab` | 9 vi phạm · mới 1 · 3 chặn — KHÔNG ĐẠT (mốc) |
| 2026-12-10 | DU-I1 (#582) + sửa digest (#583) | `node --test` bộ nạp, item-types, item-serials, test hai khuôn; sau sửa: `khuon-mau` + test hai khuôn | EL `20261209T181429825Z-f130dc7a6f71b9ef` PASS 39 / 40; #582 thiếu digest khuôn ⇒ chuỗi phát hành bắt (L-201); sau #583 EL `20261209T190049649Z-0da34aafec007447` PASS 23 / 24 |
| 2026-12-10 | Phát hành lõi `v0.8.0-beta.15` (#584, `b8caff10`) | `pnpm run test:chuoi` trên nhánh phát hành; `dong-goi` + `kiem-ban-phat-hanh`; tải lại Release; `app-tren-ban-phat-hanh` | EL `20261209T190127637Z-b43d593a6ee31984` **PASS** 1 659 / 1 665 (0 hỏng, 6 bỏ qua có lý do); bộ phát hành tự kiểm ĐẠT; SHA256 10 / 10; A04 27 / 27 trên thẻ. Bước 4 mới xong **nửa lõi**: open-ketoan chưa ghim beta.15 (K1–K5 ADR-0017) ⇒ bước 4 chưa đạt |
| 2026-12-10 | open-ketoan ghim lõi beta.15 (open-ketoan #1239 vào `dev`, `bad43eef`; ADR-0017 K1) | build, typecheck, `kiem-chuan`, `kiem-ghim-loi`; cả bộ vitest trên `ok-dt-pg`; `b4-parity --files` 10 tệp | Lượt đầu: lõi 0025 hỏng trên CSDL kế toán (hàm RLS do migration app 0041 tạo) ⇒ sửa phía app: 0025 "chạy" (runLast), L-203. Sau sửa: 3 642 ca, 3 597 đạt, 2 hỏng chập chờn (EL `20261210T034531899Z-ad6c42b20d694aeb`, FAIL vì mã thoát 1); B4a PASS 33 / 33 – 33 / 33. Sau gộp `dev` mới: các ca hỏng còn lại đo y hệt trên `dev` beta.14 ⇒ có sẵn, không do lõi. **Bước 4 đạt phần ghim** (open-ketoan `dev` chạy beta.15); `assets.seri_item_id` chưa chuyển (K2–K5), chưa lên `main` của open-ketoan |
