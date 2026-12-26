# Lane làm việc trên open-core — giao việc, ranh giới tệp, bàn giao

<!-- [2026-11-29 12:29 AM Johnny Chu - Chu Hoàng Anh] LANES — chủ (2026-11-29): "phiên kia tách rõ ranh giới open-core trong open-ketoan, sắp xếp lại để bảo đảm tương thích open-core trên repo mới; phiên này chuẩn hoá 3 trụ cột tại open-core — phân định bằng tài liệu giao việc, chia lane, handoff để không giẫm chân". -->

> **Đọc trước khi nhận việc ở open-core.** Mỗi việc thuộc đúng **một lane**. Việc của lane kia ⇒ không làm; cần thì ghi **yêu cầu** ở §6.
> Nguồn trạng thái từng việc vẫn là checklist của phase. Tệp này chỉ trả lời: *ai làm*, *được sửa tệp nào*, *bàn giao thế nào*.
> Giữ chỗ (R-FLOW): [CLAIMS.md](CLAIMS.md).

## 1. Hai lane

| | **Lane R — Ranh giới & tương thích open-ketoan** | **Lane T — Ba trụ cột dữ liệu** |
|---|---|---|
| Mục tiêu | lõi sạch nghiệp vụ kế toán (R-CORE-8); open-ketoan lên được Core release mà không đổi lịch sử sổ | chuẩn hoá ba trụ ở lõi: **Danh mục** (cơ chế định danh, ánh xạ, chủ dữ liệu) · **Chứng từ** (trục chứng từ chung) · **Đồng bộ** (sự kiện, feed, sổ nhận, đối soát) |
| Tài liệu gốc | [PHASE-004](PHASE-004-CORE-DOC-LAP/README.md) W1–W3 · [PHASE-001](PHASE-001-OPEN-KETOAN-TREN-OPEN-CORE/README.md) · [ADR-0001](../adr/ADR-0001-ranh-gioi-master-data.md) | [NC-008](https://github.com/hoanganh8389/bizcity-platform/tree/main/docs/research/NC-008-BA-TRU-COT-DU-LIEU) (chủ chốt ① 2026-11-28) · [PHASE-002](PHASE-002-DONG-DU-LIEU-XUYEN-APP/README.md) · PHASE-004 W4–W5 |
| Repo được đụng | open-core; open-ketoan theo R-FLOW của open-ketoan | open-core; bizcity-platform (chuẩn, vector); **không** đụng open-ketoan |
| Thư mục làm việc | `D:/projects/open-core` (và worktree riêng nếu cần) | **chỉ worktree** `D:/projects/oc-*`; không checkout / đổi nhánh trong thư mục của lane R |
| Phát hành | **lane R là người phát hành duy nhất** (bump phiên bản, `dist-release`, tag): 0.7.0 (W2-6), 0.8 (xoá khu cách ly) | không bump phiên bản; thay đổi đi theo bản phát hành kế tiếp của lane R |

## 2. Việc theo lane

### Lane R

| Việc | Mã |
|---|---|
| open-ketoan lên Core release: bản đồ tương thích, diễn tập trên bản sao CSDL, bộ đo bất biến L / D / H + nhóm M | S004-W1-1…7 |
| ranh giới Core: kiểm ranh giới + sổ nợ, kiểu bảng kế toán ra khu cách ly, `definePort`, móc khai báo, `masterdata/*` về Kernel, `@bizcity/accounting-contracts`, kiểm ranh giới chặn | S004-W2-1…8 |
| **cổng `MASTERDATA`** (ADR-0001 D5: `resolveItem`, `resolveEntity`, `orgSubtree`, `warehouseBranch`) + phạm vi vai đi qua cổng (B-15) | S004-W2-9 |
| Server / Module SDK | S004-W3-1…4 |
| PHASE-001 (open-ketoan bỏ nền riêng) | S001-* |
| ADR-0001 và mọi sửa đổi của nó | — |

### Lane T

Mã việc của lane T dùng tiền tố theo trụ: **`S004-DM-*`** (Danh mục) · **`S004-CT-*`** (Chứng từ) · **`S004-DB-*`** (Đồng bộ).

| Trụ | Việc | Mã | Gắn với |
|---|---|---|---|
| Danh mục | `newId(kind)` + vector ULID (TS; PHP qua chuẩn) | S004-DM-1 | NC-008 ADR-P2 · PR #29 |
| Danh mục | `entity_links` (lõi 0007) + `entityLinks.*` | S004-DM-2 | ADR-P6 · PR #29 |
| Danh mục | `data_authority` (lõi 0007, chỉ `local`) + `assertWritable` | S004-DM-3 | ADR-P3 · PR #29 |
| Danh mục | `defineAxis` + bảng bản sao theo khuôn spine §3; rút lớp mềm 0103 của open-cake | S004-DM-4 | ADR-P2 · S003-2 |
| Danh mục | `defineValidator` (cây không vòng, lỗi có trường + trace) | S004-DM-5 | ADR-0001 D3 MD-4 |
| Chứng từ | spine gọi `saveVersion` + tăng `version`; UNIQUE `doc_no`; liên kết `pending`; kiểu `LineSnapshot`; loại `catalog.proposal` (quản) | S004-CT-1…5 | NC-008 ADR-P4 · W4 của PHASE-004 |
| Chứng từ | `core.trace.lookup` qua `document_links` hai app | S004-W4-4 (= S002-5) | PHASE-002 |
| Đồng bộ | phong bì `bizcity_event@1` 1.4 + đăng ký loại sự kiện | S004-W5-1 | ADR-P5 |
| Đồng bộ | `event_inbox` | S004-W5-2 | ADR-P5 |
| Đồng bộ | `sync_changes` + con trỏ snapshot; `registerSyncFeed` (= S002-3); snapshot; `sync_cursors` | S004-W5-3 · S004-DB-1…3 | ADR-P5, Q-NC8-3/4 |
| Đồng bộ | `defineReconciler` (digest có băm, theo vùng) | S004-W5-4 | ADR-P5 |
| Đồng bộ | giao thức chuyển chủ `local → ketoan` (epoch, chặn chủ cũ) | S004-DB-4 | ADR-P3 §3 |
| Đồng bộ | gửi / nhận chứng từ xuyên app | S002-4 | PHASE-002 |
| Chuẩn | SPINE 1.3, MASTER-DATA 1.2, EVENT 1.4, DOCUMENT 1.6, ERRORS (lý do `AXIS_*`), **`bizcity_sync@1`** 0.1 + vector TS / PHP | NC8-STD-1…5 | bizcity-platform PHASE-001 |

**PHASE-003 và PHASE-005** <!-- [2026-11-29 12:53 AM Johnny Chu - Chu Hoàng Anh] PHASE-005 -->:
- lane **T** làm khung khai báo: Entity Registry, API đọc sinh tự động, View Framework / web-shell / ui-kit / action-client, Scoreboard DX. Gồm S003-2, 3, 4, 6, 9, 10, 11, 12, 15 và S005-F0…F3, F5-1.
- lane **R** làm Module Lifecycle (S005-ML-1…4) cùng với W3 (server, module-sdk, cli, testing), theo đặc tả [PHASE-005 · 50](PHASE-005-KHUNG-UNG-DUNG-KHAI-BAO/50-MODULE-LIFECYCLE.md).

**Không phải việc của open-core (cả hai lane):** open-ketoan khai loại chứng từ phản chiếu (S004-W4-3), open-cake chuyển sang đường chung (S004-W5-5 = S002-7) — làm ở repo app, theo CLAIMS của repo đó. Lane T chỉ ghi **bàn giao** (§5) cho repo đó.

## 3. Chỗ giáp ranh — đã chốt

| Chỗ | Quyết | Vì sao |
|---|---|---|
| Cổng `MASTERDATA` vs `entity_links` | **Hai thứ khác nhau, không thay nhau.** `MASTERDATA` (lane R) = tra danh mục **của chủ trong cùng tiến trình** (mặt hàng, đối tượng, cây đơn vị). `entity_links` (lane T) = **ánh xạ ID xuyên instance** (ID của app này ↔ ID / mã ở app kia). Lane T không thêm hàm tra danh mục thứ hai; lane R không lưu ánh xạ xuyên instance trong cổng. | ADR-0001 D5 · NC-008 ADR-P6 |
| "Lõi không tạo bảng danh mục" (ADR-0001 D2) | `entity_links`, `data_authority`, `event_inbox`, `sync_changes`, `sync_cursors` là **bảng cơ chế**, không phải bảng danh mục ⇒ đúng D2. Lane T không bao giờ tạo bảng hàng / ĐVT / đối tác / kho ở lõi. | ADR-0001 D2 · NC-008 Q-NC8-2 |
| ADR-0001 D4 "app làm chủ tạm, khi nối kế toán thì đối chiếu, kế toán thắng" | **Lane T hiện thực giao thức** (S004-DB-4: epoch, đóng băng, đề xuất ánh xạ, chặn chủ cũ). Lane R giữ **quyết định** ở ADR-0001; đổi D4 ⇒ hỏi lane T trước. | NC-008 ADR-P3 §3 |
| Giao thức đồng bộ ("W5" ở ADR-0001 D1) | thuộc **lane T**; số đợt theo PHASE-004 (W5), không theo NC-008 (W4). | — |
| Bất biến MD-1…MD-5 (ADR-0001 D3) | lane R **đo** (bộ đo bất biến nhóm M); lane T **bảo đảm bằng mã** (`newId`, `defineValidator`, không xoá). | — |
| ADR mới | lane R: ADR-0001. **Lane T giữ số ADR-0002** (ánh xạ + chủ dữ liệu theo trục), **ADR-0003** (đồng bộ: feed, con trỏ, sổ nhận, đối soát), **ADR-0004** (chứng từ quản / phản chiếu). Số kế tiếp: giữ chỗ ở CLAIMS trước khi viết. | tránh trùng số |

## 4. Tệp dùng chung — luật sửa

Lane nào sửa tệp chung cũng theo đúng luật dưới. Xung đột merge ở các tệp này ⇒ **giữ cả hai phần**, không chọn một bên.

| Tệp | Chủ | Lane kia được làm |
|---|---|---|
| `packages/platform/db/migrations/NNNN_*.sql` (một dãy số cho cả lõi) | ai giữ số ở CLAIMS | **giữ số trước ở CLAIMS rồi mới viết**; không dùng số chưa giữ; số đã giữ mà PR đóng thì nhả ở CLAIMS. Đang giữ: 0007 (lane T, PR #29) |
| `packages/platform/src/db/migrate-ketoan-legacy.ts` (`CORE_COVERED_BY_KETOAN`) | R | T **chỉ thêm một dòng** cho migration mới của mình, giá trị mặc định "chờ open-ketoan lên lõi"; đổi giá trị dòng đã có = việc của R |
| `packages/platform/src/db/types.ts` | R (khu cách ly `ketoan-legacy`) | T **chỉ thêm** kiểu bảng cơ chế của mình, khối có dấu `S004-DM/CT/DB`; không dời, không xoá kiểu khác |
| `packages/contracts/src/errors.ts` (`ERROR_REASONS`, `ERROR_CATALOG`) | chung | **chỉ thêm** mã; không đổi / xoá mã đã có; mã mới phải lên BIZCITY-ERRORS ở chuẩn |
| `packages/contracts/src/index.ts` | chung | chỉ thêm một dòng `export *` |
| `packages/platform/src/core/ports.ts` | R | T dùng `definePort` như người dùng thường; không sửa |
| `packages/platform/src/core/document-spine.ts`, `documents.ts`, `events.ts` | **T** | R chỉ sửa khi dời mã kế toán ra (B-*), báo trước ở §6 |
| `packages/platform/test/nen-tang.test.mjs` (danh sách bảng, migration) | chung | chỉ thêm tên |
| `tools/kiem-ranh-gioi.mjs`, `docs/scoreboard/ranh-gioi.json` | R | T chạy `--check`; **không được làm tăng** số vi phạm; không sửa sổ nợ |
| `tools/scoreboard.mjs`, `docs/scoreboard/*` (bảng điểm) | R | T chạy `--check`; sinh lại bảng điểm chỉ khi lane R chưa có PR đang mở chạm tệp đó |
| `AGENTS.md`, `docs/ARCHITECTURE.md` | chung | thêm luật mới (R-CORE-n) = một dòng, có dấu R-SIG; số R-CORE kế tiếp giữ ở CLAIMS |
| `CHANGELOG.md` | chung | mỗi lane một khối `### Thêm (<mã việc> — …)` riêng dưới `[Chưa phát hành]`; không sửa khối của lane kia |
| `docs/phases/PHASE-004-CORE-DOC-LAP/CHECKLIST.md` | chung | mỗi lane chỉ sửa dòng của mình (§2); nhóm W1–W3 = R, nhóm W4–W5 + DM / CT / DB = T |
| `package.json`, `packages/*/package.json`, `pnpm-lock.yaml`, `dist-release/` | **R** (phát hành) | T không đổi phiên bản; thêm phụ thuộc cần ADR (R-PLAT-5) và báo R ở §6 |

## 5. Bàn giao (handoff)

**Khi nào:** cuối mỗi phiên, và mỗi khi merge một PR làm thay đổi một tệp chung ở §4.

**Ở đâu:** thêm một khối vào §8 tệp này (mới nhất ở trên), trong cùng PR với việc đó hoặc một PR chỉ-tài-liệu.

**Khuôn:**

```text
### <YYYY-MM-DD HH:MM AM/PM> · lane <R|T> · <mã việc>
- PR: #…  (trạng thái: mở / đã merge @ <sha>)
- Tệp chung đã chạm: <tệp> — <thêm gì>
- Số đã giữ / nhả: migration 00NN · ADR-NNNN · R-CORE-n
- Kiểm: <lệnh> → <ĐẠT / KHÔNG ĐẠT / BỎ QUA + số>
- Lane kia cần biết / cần làm: <…>   (không có ⇒ "không")
- Việc kế tiếp của lane: <…>
```

**Bàn giao sang repo app** (open-cake, open-ketoan, open-kiot): không sửa repo đó; ghi khối bàn giao ở đây với dòng `Repo nhận: <repo> · việc đề xuất: <…>`, và báo chủ để mở claim ở repo đó.

## 6. Yêu cầu giữa hai lane

| Ngày | Từ → tới | Yêu cầu | Trạng thái |
|---|---|---|---|
| 2026-11-29 | T → R | ADR-0001 D1 "Khung sở hữu — Cơ chế": thêm `entity_links` + `data_authority` (bảng cơ chế, ADR-0002 của lane T) để ADR không ngầm hiểu "lõi không có bảng nào cho danh mục". Không chặn PR #30 — sửa sau cũng được. | **xong** (R, #30: D1 ghi hai bảng cơ chế; D5 ghi `MASTERDATA` ≠ `entity_links`) |
| 2026-11-29 | T → R | Tên mã: ADR-0001 dùng **MD-1…MD-5** cho **bất biến**. Lane T đã đổi mã việc từ `S004-MD-*` sang **`S004-DM-*`**; mã nghiệm thu của NC-008 viết hai chữ số (**MD-01…07**) là **ca kiểm**. Đề nghị giữ ba nghĩa này, không dùng lại. | **xong** (R, #30: ghi ở đầu D3; bộ đo nhóm M dùng mã mục `M-n`, ghi bất biến `MD-n`) |
| 2026-11-29 | T → R | Khi lane R mở 0.7.0: kèm migration 0007 và `core/master-data.ts` nếu PR #29 đã merge; ghi `0007` vào ghi chú phát hành và vào bộ đo bất biến nếu đo bảng mới. | **bộ đo xong** (R, #32: W-4 `entity_links` rỗng, W-5 `data_authority` rỗng sau nâng cấp) · ghi chú 0.7.0: khi phát hành |
| 2026-11-29 | T → R | <!-- [2026-11-29 01:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-005 — YC-P5-10…15 --> PHASE-005 · 90 (Upgrade & Conformance: `bizcity release check` 7 bước, migration theo phiên bản module) và · 95 (`bizcity dev link-core`, `doctor --tim`) đề xuất giao lane R — S005-UC-1, UC-2, BX-2 (Q-P5-6). Lane R nhận hoặc ghi chỗ cần đổi. | mở |
| 2026-11-29 | T → R | PHASE-005 · 50 (Module Lifecycle): đặc tả `defineModule` mở rộng (entities, screens, settings, permissions, lifecycle, requires) để lane R làm cùng S004-W3. Lane R duyệt đặc tả hoặc ghi chỗ cần đổi; S003-3 (`registerScreens`) đề xuất lõi làm mới theo `defineScreen`, không chờ claim NT-HT-003 (Q-P5-7). | mở |
| 2026-11-29 | R → T | **S005-BX-3 chuyển sang lane R** theo yêu cầu trực tiếp của chủ (01:19 AM: "bổ sung luật vào AGENTS.md của mọi repo Bizcity và đưa vào bộ kiểm chuẩn cấp hệ"): R-CORE-10, `bizcity_core_first@1` + SC-STD-4 (bizcity-platform #45), khối AGENTS + mẫu PR. Lane T giữ S005-BX-1 (`ung-vien-loi.mjs`, bảng "Ứng viên lõi", mục "Đóng góp lõi"). <!-- [2026-11-29 01:19 AM Johnny Chu - Chu Hoàng Anh] S005-BX-3 --> | báo T |

### Yêu cầu bổ sung 2026-11-29 (ADR-0002)

| Ngày | Từ → tới | Yêu cầu | Trạng thái |
|---|---|---|---|
| 2026-11-29 | T → R | <!-- [2026-11-29 01:27 AM Johnny Chu - Chu Hoàng Anh] YC-P5-16 — ba lớp danh mục, ADR-0002 --> ADR-0002 (chủ chốt) **bổ sung** ADR-0001 D2: migration bắt buộc của Platform vẫn không có bảng danh mục; open-core thêm gói tuỳ chọn `@bizcity/catalog` (7 module, nguồn migration riêng) cho app đứng riêng; nối kế toán thì Kế toán là nguồn sự thật. Đề nghị lane R thêm một dòng "xem ADR-0002" vào D2 của ADR-0001 (lane T không sửa ADR-0001); và `defineModule` mở rộng (S005-ML-1) cần nhận `requires.modules` để `catalog.item` khai phụ thuộc `catalog.uom`. | **một phần xong** (R [2026-11-29 01:57 PM Johnny Chu - Chu Hoàng Anh] S004-W2-6b: ADR-0001 có khối "Bổ sung D2 — xem ADR-0002"; `kiem-ranh-gioi` cho `packages/catalog/src` giữ bảng danh mục trung lập, bảng kế toán vẫn chặn). **requires.modules xong** (R [2026-11-29 02:28 PM Johnny Chu - Chu Hoàng Anh] S005-ML-1 — `defineModule({ requires: { core, modules } })` + `planModules`, `dependentsOf`) |

### Yêu cầu bổ sung 2026-11-29 (định danh — PHASE-005 · 36)

| Ngày | Từ → tới | Yêu cầu | Trạng thái |
|---|---|---|---|
| 2026-11-29 | T → R | <!-- [2026-11-29 04:03 PM Johnny Chu - Chu Hoàng Anh] PHASE-005 · 36 — phân tích định danh ổn định qua nhiều nền tảng --> G1: `db/site-provisioner.ts` `newSiteId` gọi `ulidFrom` của `@bizcity/contracts` (tệp của lane R). | **xong** (R <!-- [2026-12-26 06:19 PM Johnny Chu - Chu Hoàng Anh] LANES 132 -->: `newSiteId` gọi `ulidFrom` của `@bizcity/contracts` (PR này)) |
| 2026-11-29 | T → R | G4 + Q-ID-3 (bàn giao open-ketoan theo R-FLOW): `bizcity_ulid()` lấy byte từ `gen_random_bytes` thay `random()`; nếu chủ giữ MD-2 "không cấp lại mã", siết bất biến `item_codes` 0065 từ "không chồng khoảng" thành "một mã chỉ một mặt hàng trong cùng `kind`". | chờ chủ chốt Q-ID-3 |
| 2026-11-29 | T → R | <!-- [2026-11-29 04:08 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 — chủ chốt định danh ổn định --> ADR-0008 chốt: (1) `db/site-provisioner.ts` dùng `ULID_RE` của `@bizcity/contracts` thay regex riêng; (2) open-platform `refs.schema.json` siết `item_id` thành `^[0-7][0-9A-HJKMNP-TV-Z]{25}$` và chép `ulid.vectors.json` (nguồn ở open-core); (3) feed / xuất của kế toán cho trục khoá bằng mã chỉ mang `{code, as_of}`. | **xong** (R <!-- [2026-12-26 06:19 PM Johnny Chu - Chu Hoàng Anh] LANES 134 -->: (1) `createSite` kiểm mã cấp trước bằng `ULID_RE` của contracts (PR này). Còn lại không thuộc lane R: (2) bizcity-platform `schema/spine/refs.schema.json` `$defs.ulid` vẫn `^[0-9A-HJKMNP-TV-Z]{26}| 2026-11-29 | T → R | <!-- [2026-11-29 04:08 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 — chủ chốt định danh ổn định --> ADR-0008 chốt: (1) `db/site-provisioner.ts` dùng `ULID_RE` của `@bizcity/contracts` thay regex riêng; (2) open-platform `refs.schema.json` siết `item_id` thành `^[0-7][0-9A-HJKMNP-TV-Z]{25}$` và chép `ulid.vectors.json` (nguồn ở open-core); (3) feed / xuất của kế toán cho trục khoá bằng mã chỉ mang `{code, as_of}`. , chưa có `ulid.vectors.json` — việc của repo bizcity-platform; (3) feed / xuất của open-ketoan) |
| 2026-11-29 | T → R | G3 (bàn giao open-kiot): `BizCity_Kiot_Ulid` ghép bit đúng đặc tả + hàm thuần `from($ms, $bytes)` chạy vector chung. | chờ S005-ID-1 |

### Yêu cầu bổ sung 2026-11-29 (S005-CC-1)

| Ngày | Từ → tới | Yêu cầu | Trạng thái |
|---|---|---|---|
| 2026-11-29 | T → R | <!-- [2026-11-29 03:35 PM Johnny Chu - Chu Hoàng Anh] S005-CC-1 — gói @bizcity/catalog + khung module con + module con Phân loại --> `tools/kiem-ranh-gioi.mjs` R-VAI: miễn `'catalog:read'` / `'catalog:write'` cho `packages/catalog/src/` như R-BANG đã miễn bảng trung lập (hiện hai dòng dùng `ranh-gioi: bỏ qua R-VAI`). | **xong** (R <!-- [2026-12-26 09:07 PM Johnny Chu - Chu Hoàng Anh] LANES 141 -->: R-VAI miễn `catalog:read` / `catalog:write` trong `packages/catalog/src/`; hai dòng bỏ qua trong `khung.ts` đã gỡ (PR này)) |
| 2026-11-29 | T → R | `module-sdk` ModuleDef.migrations nhận **nhiều nguồn** (`MigrationSource[]`): gói catalog có một nguồn mỗi module con; nay app tự nối `catalog.sources`. Cần khi làm ML-2 (runtime cài). | **xong** (R <!-- [2026-12-26 10:40 PM Johnny Chu - Chu Hoàng Anh] LANES 142 -->: `migrations` nhận một hay nhiều thư mục, gộp thành một dãy theo tên tệp, trùng tên ⇒ `MODULE_MIGRATION_DUPLICATE` (PR này). Gói catalog có thể khai `migrations: [...]` thay cho app tự nối `catalog.sources` khi tên tệp các phần không trùng) |

### Yêu cầu bổ sung 2026-11-29 (S005-CC-3)

| Ngày | Từ → tới | Yêu cầu | Trạng thái |
|---|---|---|---|
| 2026-11-29 | T → R | <!-- [2026-11-29 03:53 PM Johnny Chu - Chu Hoàng Anh] S005-CC-3 — cây đơn vị, kho, đối tác (khoá uid + mã có phiên bản, MD-4, ADR-P2 §8) --> NC-008 ADR-P2 §1 ghi trục đối tác / chi nhánh / kho / nút tổ chức khoá bằng "`code` có phiên bản + `uid` ổn định" nhưng không nêu định dạng `uid`. Gói catalog dùng ULID (`ulidFrom`, không qua `newId` vì `newId` cố ý từ chối các trục này). Lane R xác nhận định dạng trước CC-4, để feed kế toán mang cùng `uid`. | chờ R |
| 2026-11-29 | T → R | CC-4 cần mẫu feed thật (đã ẩn dữ liệu) của `product_units`, `org_units`, `warehouses`, `partners` để viết vector hợp đồng chung. | chờ R |
| 2026-11-30 | T → R | <!-- [2026-11-30 06:14 PM Johnny Chu - Chu Hoàng Anh] S007 — chủ chốt: chưa mở lane V / A, việc giao cho R · I · T; viết liền "OpenSilk" --> **Chủ chốt:** chưa mở hai lane mới (giao diện, agent / tài liệu). Lane R nhận phần agent + tài liệu, theo thứ tự: **S007-A-2** thương hiệu (viết liền **OpenSilk** trong câu văn — chủ chốt; không đổi tên gói / repo / ID trên dây) → **A-3** AGENTS gốc gọn + AGENTS theo thư mục → **A-4** ba skill đầu (tra lõi trước, tạo module, kiểm conformance) → **A-8** đo có / không skill trên bài "đơn xin nghỉ" → **A-6** một trang đánh giá điều phối agent → **A-9** tài liệu developer + demo. | báo R |
| 2026-11-30 | T → I | Lane I nhận phần giao diện, theo thứ tự: **S007-V-6** khe mở rộng công khai ở web-shell (gồm khe cho Bàn soi — S006-I5-2) + **V-4** lớp phủ / chèn khối (cùng chủ đề) → **V-2** đường vàng: `action-client`, renderer, sổ kiểu trường, ô chọn tham chiếu có phân trang theo quyền; **hai app mẫu = sổ tài sản + đơn xin nghỉ ở `examples/`** (chủ chốt) → **V-1** đối chiếu form / kiểu trường với API web-shell đã phát hành → **V-3** view đã lưu + thao tác hàng loạt qua action + màn Cài đặt từ registry. Quyền theo trường + truy vấn có kiểu lấy từ lõi (lane T), giao diện không tự viết phép kiểm quyền. | báo I |
| 2026-11-30 | T → I | <!-- [2026-11-30 06:26 PM Johnny Chu - Chu Hoàng Anh] S007 — chuyển chủ packages/web-shell sang lane I (chủ chốt Q-P7-1: việc giao diện ⇒ lane I) --> Chuyển chủ `packages/web-shell/**` sang lane I (gồm `index.ts`, `components.tsx`, `model.ts` lane T viết — V-2 cần sửa chính renderer); lane I gỡ `packages/web-shell/**` khỏi danh sách "không chạm" (§9). `package.json` của gói vẫn là tệp chung. Lane T không sửa `packages/web-shell` nữa; cần đổi gì ở đó thì gửi yêu cầu cho lane I. | báo I |
| 2026-11-30 | T (ghi) | Lane T giữ: S007-T-*, cùng **A-5** (link chết + bộ kiểm liên kết vào `pnpm test` — chạm `package.json` gốc, báo R) và hai việc nghiên cứu nội bộ. | — |
| 2026-11-30 | T (S007-T-10) → T (S002-4) | <!-- [2026-11-30 09:17 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 — chủ chốt: theo ADR-0003, feed + đối soát gom về S002-4; phía nhận dừng trước dòng cách ly --> Chủ chốt: theo ADR-0003, **feed bên phát + đối soát là việc của S002-4** (#129 đã đóng). Lane T (S007) đã có và S002-4 dùng lại, không viết bản thứ hai: (1) `@bizcity/contracts` `sync.ts` — `decideApply` (gọi `decideIncomingChange`), `nextCursor`, `diffDigest`, `changePageSchema` + vector `sync.vectors.json` (#124, đã merge); (2) `identity-authority.ts` + vector (#116); (3) phía nhận FEED `syncReceiver` + migration **0014** `sync_cursors` / `sync_inbox` / `sync_quarantine` (#126) — con trỏ dừng trước dòng cách ly theo §2.6; đây là bản chiếu dữ liệu feed, KHÔNG phải sổ nhận sự kiện của §2.4 (0013). Nếu S002-4 muốn gộp khu cách ly feed vào sổ nhận 0013 thì báo trước khi #126 merge. Ý có thể dùng lại cho feed theo §2.6 (nhánh `feat/s007-t10-3-feed-catalog`): trigger "updated_at luôn tăng ≥ 1 ms", bảng con chạm bản ghi cha, action `catalog.sync.page` / `digest` có `meta.owner` + `ref`, test vòng kín feed ⇒ syncReceiver. | báo S002-4 |
| 2026-11-30 | T → mọi lane | <!-- [2026-11-30 10:36 PM Johnny Chu - Chu Hoàng Anh] chủ chốt 2026-11-30 — phân việc M5 / M3 / M2 sau đánh giá độ hoàn thiện core --> **Chủ chốt sau đánh giá độ hoàn thiện core (~55 % tới 1.0):** **M5** — S002-4 làm feed bên phát + sổ nhận (ADR-0003); lane T (S007) làm E2E ba CSDL dạng fixture (S007-T-7) + action chuyển chủ (S007-T-11 phần còn lại). **M3** — lane R làm `create-app` (S004-W3-1, S005-ML-2…4) để có người ngoài dùng thử. **M2** — lane I làm `ui-kit`; lane T làm L-36 (nhãn ref trong danh sách). | báo R · I · S002-4 |
| 2026-12-06 | I → R | <!-- [2026-12-06 07:40 PM Johnny Chu - Chu Hoàng Anh] FL-03b --> Failure Ledger gắn vào UAR (Canon FL §8): khi làm `bizcity doctor` / `opensilk doctor` chung (S005-BX-2, `packages/cli`), **nhấc nguyên check `ledger`** của doctor mẫu (`examples/personal-assets/doctor.mjs`, hợp đồng `{ id, title, run(ctx) → { status, message, remedy } }`) và bản đồ `docs/trust/fl-nang-luc.json`. Ràng buộc: chỉ đọc, chỉ đọc sổ cục bộ, **không gọi mạng, không đụng `server.start()` / `/ready`** (ADR-0012: không lấy sổ từ xa mỗi lần khởi động); sổ không đọc được = `unavailable` (warn / fail theo rủi ro), không pass. Lane I không sửa `packages/cli`. | **xong** (R, S005-ML-3 đợt 2, 2026-12-08: check `ledger` trong `packages/cli/src/doctor.mjs`; ghi trạng thái <!-- [2026-12-26 12:30 PM Johnny Chu - Chu Hoàng Anh] GROW-DOCTOR -->) |
| 2026-12-06 | T · R → mọi lane | <!-- [2026-12-06 08:32 PM Johnny Chu - Chu Hoàng Anh] S005-BX-1 / CLL-05a --> Có công cụ cho bước ① và ② của Lõi trước: `node tools/tim-loi.mjs <từ khoá>` (tra lõi trước khi viết — action, export, đường import; gõ tiếng Việt được) và `node tools/ung-vien-loi.mjs --apps …` (bảng `docs/scoreboard/UNG-VIEN-LOI.md`). Lane R: khi làm S005-ML-3, `bizcity doctor --tim` gọi `search()` của `tim-loi.mjs`, không viết lại; `docs/scoreboard/UNG-VIEN-LOI.md` / `ung-vien-loi.json` là tệp sinh mới trong `docs/scoreboard/` (chủ R) — sinh lại bằng `--write`, không sửa tay. | báo |
| 2026-12-06 | chủ → R | <!-- [2026-12-06 09:20 PM Johnny Chu - Chu Hoàng Anh] CLL-06 --> Chủ duyệt hai ca học năng lực đầu tiên (CLL-06): **cll:0001** — `migrate({ runtimeRole })` cấp vai chạy cho app ([ADR-0013](../adr/ADR-0013-vai-chay-cua-app.md)); **cll:0002** — lane R nhận S005-ML-3, rút CLI chung từ open-ketoan ([ADR-0014](../adr/ADR-0014-cli-loi.md)). Dòng FL-03b (I → R, nhấc check `ledger` vào doctor) gộp vào ML-3. | nhận |
| 2026-12-07 | growth → I | <!-- [2026-12-07 11:24 AM Johnny Chu - Chu Hoàng Anh] GROW-ADR-001 bước 3 — lời mời ủng hộ chỉ ở màn dev / IT --> [opensilk-growth ADR-001](https://github.com/hoanganh8389/opensilk-growth/pull/16) bước 3, **Bàn soi + self-check**: (1) chân trang Bàn soi — một dòng chữ xám "Star / Báo lỗi" có nút ✕, nhớ ở `localStorage`; (2) phần "chi tiết kỹ thuật" thu gọn của lỗi trong web-shell (đã mở ra mới thấy); (3) self-check `docs/tools/*.selfcheck.js` — một dòng `console.info` SAU `console.table`, không thêm hàng vào bảng PASS / FAIL / SKIP. Luật chung (ADR): chỉ hiện sau một thành công kỹ thuật; một lần, tắt được, nhớ cục bộ; **tắt hẳn bằng `OPENSILK_NO_SUPPORT=1`**; chỉ là link thường tới repo gốc (Star / báo lỗi), không đăng nhập, không kiểm Star, không gọi `api.github.com`, không đo đếm; không đổi kết quả / mã thoát / JSON; không bao giờ ở màn người dùng cuối, ở `message` / `hint` của lỗi, ở tệp giao ra; không vào `server.start()` / `/ready`. Chữ: opensilk-growth `brand/messaging.json › support`. Mẫu đã chạy: bizcity-open-setup #82 (`ops/preflight`). Lane growth không sửa `packages/web-shell` / Bàn soi. | đề xuất, chờ lane I |
| 2026-12-07 | growth → R | <!-- [2026-12-07 11:24 AM Johnny Chu - Chu Hoàng Anh] GROW-ADR-001 bước 3 — lời mời ủng hộ chỉ ở màn dev / IT --> [opensilk-growth ADR-001](https://github.com/hoanganh8389/opensilk-growth/pull/16) bước 3, **`bizcity doctor`** (`packages/cli/src/doctor.mjs` `printDoctor`): khi `rep.ok` và không `warn`, đầu ra cho người ở TTY, in một lần dòng lời mời; im khi `--json`, `CI`, không TTY. Luật chung (ADR): chỉ hiện sau một thành công kỹ thuật; một lần, tắt được, nhớ cục bộ; **tắt hẳn bằng `OPENSILK_NO_SUPPORT=1`**; chỉ là link thường tới repo gốc (Star / báo lỗi), không đăng nhập, không kiểm Star, không gọi `api.github.com`, không đo đếm; không đổi kết quả / mã thoát / JSON; không bao giờ ở màn người dùng cuối, ở `message` / `hint` của lỗi, ở tệp giao ra; không vào `server.start()` / `/ready`. Chữ: opensilk-growth `brand/messaging.json › support`. Mẫu đã chạy: bizcity-open-setup #82 (`ops/preflight`). Lane growth không sửa `packages/cli`. | **xong** (R, GROW-DOCTOR <!-- [2026-12-26 12:30 PM Johnny Chu - Chu Hoàng Anh] GROW-DOCTOR -->: `packages/cli/src/support.mjs`; chữ theo `support.en.short` + `hide`; dấu "đã hiện" dùng chung `opensilk/support-seen.json` với preflight, khoá `hoanganh8389/open-silk#cli`) |
| 2026-12-07 | chủ → R · T | <!-- [2026-12-07 07:27 PM Johnny Chu - Chu Hoàng Anh] VTP — tài liệu cho app ngoài dùng Runner --> Tài liệu cho app ngoài hệ chạy trên Runner (Vibe to Production, dựng một app tự viết trên tarball `beta.10`, đo lại trên `main` `e44ee79`); **chỉ sửa tài liệu, không đổi mã**. (R) `templates/tarball-app/package.json` còn ghim `v0.8.0-beta.6` ⇒ thêm bước nâng ghim template vào danh sách phát hành; template README cảnh báo `pnpm install --ignore-workspace` bỏ qua `blockExoticSubdeps: false` nên cài tarball thất bại (pnpm 11.17); README `@bizcity/server` ghi `DATA_DIR` (mặc định `./data/nhat-ky`, `core/run-log.ts:28`) và gợi ý `data/` vào `.gitignore` của template; `docs/uar/20-HOP-DONG.md` nói app mới chọn schema `mod_<key>` (`ctx.data.module`) hay `runner.migrations[].legacy`. (T) `packages/module-sdk/API.md` nêu quy tắc action ghi phải khai `sideEffects` (hiện chỉ lộ khi khởi động báo lỗi). Không gửi: body JSON rỗng, phục vụ tệp tĩnh, Idempotency-Key (app tự xử lý trong `extend`); facade đăng nhập / vai trò và tạo tenant đầu tiên là ứng viên lõi ⇒ đi CLL, chưa lập ca. | **phần R xong** <!-- [2026-12-26 02:00 PM Johnny Chu - Chu Hoàng Anh] VTP — tài liệu cho app ngoài (LANES §6 chủ → R · T, 2026-12-07) -->: ghim mẫu đã có công cụ `tools/kiem-mau-ghim.mjs` (BAS-08, chạy trong `pnpm test`); README mẫu tarball-app: cảnh báo `--ignore-workspace` + `DATA_DIR` / `.gitignore`; README `@bizcity/server` mục "Files on disk (`DATA_DIR`)"; `docs/uar/20-HOP-DONG.md` đã nêu `mod_<key>` vs `legacy`. Phần T (`module-sdk/API.md` `sideEffects`): chờ T |
| 2026-12-07 | chủ → I | <!-- [2026-12-07 10:10 PM Johnny Chu - Chu Hoàng Anh] VTP — đăng nhập / đăng xuất mặc định ở lõi --> **Màn đăng nhập, đăng xuất mặc định nằm ở lõi, không để mỗi app tự vẽ** (chủ 2026-12-07: "UI UX signin, signout mặc định ở lõi open-silk"). Phía máy chủ đã có (lane T, USERS-CORE lát 1–3b: `core.auth.login` / `logout` / `me` / `change-password` / `password.*` / `invite.accept`); thiếu màn trong `@bizcity/web-shell`. Xin lane I: (1) màn **u1** ① đăng nhập (Mã đơn vị · Email · Mật khẩu, ẩn Mã đơn vị khi tên miền đã xác định đơn vị — Q-U-2), ② quên mật khẩu, ③ tạm khoá — theo [mockup u1](../ui/mockup-src/nguoi-dung-vai.html#u1); (2) **nút Đăng xuất** trong khung app gọi `core.auth.logout`, rồi về màn đăng nhập; (3) **u9** bắt đổi mật khẩu tạm lần đầu (`must_change_password`). Màn quản lý người dùng u2…u8 theo sau. Kiểu: token `bizcity_ux@1`, không hex. Chủ đưa ảnh trang đăng nhập ERP của open-ketoan (`/dang-nhap`: nền tối, thẻ trắng có biểu tượng, nút chính full-width) làm hướng giao diện; mockup u1–u9 vẫn ghi "chờ chủ duyệt" (S003-21) ⇒ chủ chốt u1 trước khi làm mã. Nghiệm thu đề xuất (đã chạy ở Vibe to Production, gate `AT-16…18`, đỏ trước rồi xanh trên `v0.8.0-beta.10` qua lớp chuyển của app): sau đăng xuất, gửi lại vé cũ ⇒ 401 (lõi đã thu hồi thật); sai mật khẩu và email không có ⇒ cùng một câu; màn có form đăng nhập và nút đăng xuất. Cho tới khi có màn ở web-shell, app mẫu của Vibe to Production giữ màn tạm của mình và sẽ thay bằng màn lõi. | <!-- [2026-12-07 10:13 PM Johnny Chu - Chu Hoàng Anh] S003-21 --> chủ đã duyệt u1, u9 (2026-12-07) ⇒ <!-- [2026-12-07 10:37 PM Johnny Chu - Chu Hoàng Anh] S003-21 --> **lane I làm** (`feat/u1-dang-nhap`, 2026-12-07); <!-- [2026-12-07 10:54 PM Johnny Chu - Chu Hoàng Anh] S003-21 --> u1 · u9 ④ đã merge (#485); chủ duyệt u2…u8 (2026-12-07) ⇒ lane I làm tiếp u2…u8 và u9 ①②③ |
| 2026-12-07 | chủ → I · T | <!-- [2026-12-07 11:41 PM Johnny Chu - Chu Hoàng Anh] PHASE-045 Q-60-5 · S046-9 --> **Màn danh mục tách khỏi kho `cc_*`** (open-ketoan PHASE-045 tài liệu 60, Q-60-5, chủ đồng ý 2026-12-07): `OrgUnitScreen`, `CategoryScreen` (và màn ĐVT) đang nằm trong `@bizcity/catalog` và ghi vào bảng `cc_*`, mà `@bizcity/catalog` ghi "Kế toán không cài gói này" (ADR-0002) ⇒ kế toán không dùng chung được giao diện. Xin: màn nhận action do app cung cấp (cùng màn, kho của app), để open-ketoan thay màn "Cơ cấu tổ chức", "Nhóm hàng", "Đơn vị tính" mà không sinh bảng danh mục thứ hai. Lane I: phần màn; lane T: hợp đồng action. | đề xuất |
| 2026-12-07 | chủ → I | <!-- [2026-12-07 11:41 PM Johnny Chu - Chu Hoàng Anh] PHASE-045 Q-60-5 · S046-9 --> **Chuẩn hoá giao diện open-ketoan về web-shell** (chủ 2026-12-07: "nếu giao diện open-ketoan khá chuẩn thì cũng chuẩn hoá nó về view framework đi, đỡ phát triển song song"). Đánh giá và kế hoạch: [docs/ui/CHUAN-HOA-GIAO-DIEN-OPEN-KETOAN.md](../ui/CHUAN-HOA-GIAO-DIEN-OPEN-KETOAN.md): chuyển hành vi `DataGrid`, khung app, phần thiếu của `ui.tsx` lên web-shell theo luật lõi; open-ketoan xoá bản riêng sau mỗi lần lõi phát hành. | Q-UI-1…5 chốt (Q-UI-1, 2, 3, 5 chủ đồng ý 2026-12-08): theo mức open-ketoan đang dùng; lát 1 (trạng thái màn) lane I làm ở #490 |
| 2026-12-08 | I → T | <!-- [2026-12-08 05:51 PM Johnny Chu - Chu Hoàng Anh] S003-21 u2 --> **Màn u2 (Người dùng) cần thêm ba trường ở `core.users.list`** để hiện đúng mockup: hạn lời mời còn sống (`invite_expires_at`, từ `user_tokens` kind invite chưa dùng), giờ hết tạm khoá (`locked_until` khi còn hiệu lực), lý do + người khoá gần nhất (từ bằng chứng của `core.users.lock` / `invite.revoke`) — gợi ý thêm vào `decorate` theo lô như `assignments`, không N+1. Màn đọc thêm nếu có, thiếu thì không hiện; không phải sửa lại màn. | mở |
| 2026-12-08 | I → T | <!-- [2026-12-08 06:07 PM Johnny Chu - Chu Hoàng Anh] S003-21 u3 --> **Sheet u3 (Mời / tạo) — `core.users.invite` / `core.users.create` chưa nhận `reason`.** Mockup u3 ghi lý do vào bằng chứng (người mời, vai, lý do); hiện sheet chỉ hỏi lý do khi gán thêm vai theo đơn vị (gửi `core.roles.assign`). Đề xuất: thêm `reason` tuỳ chọn (3–200 ký tự) vào hai action, ghi vào bằng chứng; sheet sẽ hỏi lý do luôn. Thêm: app mẫu chỉ khai vai `owner` ⇒ sheet không có vai chính để chọn khi chạy thử app mẫu. | mở |
| 2026-12-08 | I → T | <!-- [2026-12-08 06:48 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4c --> **Màn u4 (Chi tiết người dùng) — `core.users.get` chưa trả người gán và lý do của lần gán.** Mockup u4 có cột "Người gán · lý do" ở bảng Vai theo đơn vị (bảng `user_role_assignments` đã có `granted_by`, `reason`). Đề xuất: thêm `grantedBy` (tên hiển thị hoặc id) và `reason` vào `AssignmentView`; màn sẽ hiện cột này. | mở |
| 2026-12-08 | I → T | <!-- [2026-12-08 07:45 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6a --> <!-- [2026-12-08 08:10 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6b — thu nhỏ sau #513 --> **Màn u6 (Lịch sử vai) — sheet "Bằng chứng" cần mã bản ghi bằng chứng.** `core.evidence.get` (GET /api/v1/evidence/:id) đã có ở lõi (#513) nhưng đọc theo **id** của `audit_logs`; `core.roles.history` chỉ trả `receipt` = chuỗi băm (hoặc `evidence-<id>`). Đề xuất: `RoleHistoryItem` trả thêm `evidenceId` (id dòng `audit_logs` mà biên nhận trỏ tới). Lưu ý quyền: `core.evidence.get` cần `documents:read`, màn lịch sử cần `users:write`. Tới lúc đó màn hiện biên nhận rút gọn, bản đủ khi rê chuột và trong CSV. | mở |
| 2026-12-08 | I → T | <!-- [2026-12-08 09:57 PM Johnny Chu - Chu Hoàng Anh] S003-15a --> **Lưu trữ / khôi phục (S003-15a) — hai việc của lõi.** (1) `<key>.archive` / `<key>.get` với `id` không đúng kiểu cột (vd chữ, hoặc UUID cho bảng id số) trả **500 INTERNAL_ERROR "Lỗi hệ thống"** thay vì 404 `NOT_FOUND` (hoặc 400 `VALIDATION_ERROR`); đo trên app mẫu `vidu.nhan-vien` 2026-12-08: `'zz'` ⇒ 500, `'999999999'` ⇒ 404. Đề xuất: `findById` kiểm kiểu id trước khi truy vấn. (2) Chưa có action **xoá hẳn (purge)** cho thực thể lưu trữ (NC-007 §4) — màn chỉ làm lưu trữ / khôi phục; khi lõi có `<key>.purge` (đề xuất: chỉ bản đã lưu trữ, cần xác thực lại, chặn khi còn tham chiếu, trả `blockedBy`), lane I thêm nút ở phạm vi Đã lưu trữ. | mở |
| 2026-12-09 | I → T | <!-- [2026-12-09 08:06 PM Johnny Chu - Chu Hoàng Anh] S003-15b --> **Thanh công cụ f15 / màn f17 (chủ duyệt 2026-11-28) — ba nút còn thiếu action lõi.** Màn đã sắp nút theo f15 (#540: Thêm \| Nạp · Xuất ▾ · Nhập \| khe app; lưu trữ hàng loạt theo phạm vi). Còn thiếu ở lõi cho thực thể: (1) **Nhân bản** — `<key>.duplicate` { id } ⇒ bản ghi mới (mã mới theo quy tắc đánh số, trường duy nhất xoá trắng) hoặc trả bản nháp cho form; (2) **In** — mẫu in theo thực thể (đã có `core.print-profile.*` ở #S046-14 cho chứng từ; cần cách gắn cho danh mục); (3) **Thùng rác** (f17) — trạng thái "trong thùng rác" + xoá vĩnh viễn chỉ mục chưa từng dùng ở chứng từ, quyền riêng, có bằng chứng (gộp với yêu cầu purge ở dòng trên). Lane I thêm nút khi lõi có action; không có thì nút không hiện. | mở |
| 2026-12-09 | I → T | <!-- [2026-12-09 10:51 PM Johnny Chu - Chu Hoàng Anh] DX-UI xuất theo cột — đề xuất 43 --> **Xuất theo cột đang hiện (doc 42 dòng 6, Q-DT-6 "áp cho cả xuất").** Đề xuất ở [PHASE-005 · 43](PHASE-005-KHUNG-UNG-DUNG-KHAI-BAO/43-DE-XUAT-XUAT-THEO-COT.md). Sau khi chủ duyệt Q-XC-1…3: lõi xuất nhận `columns=<cột>,…` (đồng bộ + nền), tệp chỉ có các cột đó theo thứ tự gửi; cột lạ / trùng / rỗng ⇒ `VALIDATION_ERROR` `field: columns`; cột che vẫn che; kết quả action xuất có `columns` (A9) **và khai trong schema `output`** (hôm nay `z.object` lọc mất trường không khai); audit thêm danh sách cột. Không có `columns` ⇒ như hôm nay. <!-- [2026-12-09 11:00 PM Johnny Chu - Chu Hoàng Anh] DX-UI xuất theo cột — chủ duyệt Q-XC-1…3, phần web-shell --> **Chủ đã duyệt (2026-12-09).** Web-shell đã gửi `columns` khi người dùng ẩn cột; lõi hôm nay từ chối (`VALIDATION_ERROR` `field: columns`) ⇒ web-shell thử lại đủ cột + báo. Sửa: bản đầu của dòng này ghi `parseListQuery` "bỏ qua im lặng" khoá lạ — sai, nó từ chối. | đã duyệt — chờ lane T + người giữ chuẩn |
| 2026-12-19 | I → R | <!-- [2026-12-19 05:28 PM Johnny Chu - Chu Hoàng Anh] B-LITE — chủ giao lane R viết ADR-0021 (Δ1, Δ2, Δ3) --> **ADR-0021 phân quyền chuỗi B-lite — chủ giao lane R (2026-12-19).** Chủ duyệt B-lite ngày 18/12 (chữ chốt: open-ketoan `docs/phases/PHASE-028-CORE-AUTHORIZATION-PLUGIN-ROLE-EDITOR/82-B-LITE-CHUOI-PHAN-QUYEN.md`); P0 + P1 đã vào open-ketoan (#2046, #2051). ADR-0021 gồm ba thay đổi lõi: **Δ1** uỷ quyền theo giờ phút, **Δ2** tách nhiệm (SoD) người duyệt ≠ người lập, **Δ3** bằng chứng thẩm quyền ở `audit_logs.after.authz`. Bản nháp và hai phát hiện thu nhỏ Δ1 / Δ2 ở khối §8 cùng ngày. Lane R giữ số ADR-0021 ở CLAIMS trước khi viết. | mở, chờ lane R |
| 2026-12-19 | I → T | <!-- [2026-12-19 05:28 PM Johnny Chu - Chu Hoàng Anh] B-LITE — Δ4 entity_tasks giao tới chỗ ngồi --> **Δ4 (B-lite P5): `entity_tasks` giao tới chỗ ngồi + `due_at`.** Việc giao cho "vai trò @ phạm vi" (ví dụ thủ kho @ CH Sơn Dương), không thêm bảng vị trí; ai đang giữ vai ở phạm vi đó (gồm người được uỷ quyền theo giờ, Δ1) thấy việc ở "Việc của tôi"; có hạn `due_at` để leo thang theo cây đơn vị. Chi tiết ở khối §8 cùng ngày. Lane T quyết hình dạng (cột mới trên `entity_tasks` hay khoá assignee dạng `role@scope`) và giữ số migration. | mở, chờ lane T |
| 2026-12-20 | I → R | <!-- [2026-12-20 09:18 AM Johnny Chu - Chu Hoàng Anh] SSO-HAN — open-ketoan S028-17 cần hạn phiên theo nguồn đăng nhập --> **`issueExternalSession` nhận hạn phiên do app đặt (open-ketoan PHASE-028 · S028-17).** Phiên mở từ hệ thống ngoài mang quyền do hệ thống đó cấp, nên app cần đặt hạn ngắn hơn phiên mật khẩu (open-ketoan dự kiến 2 giờ). Đề xuất: tham số tuỳ chọn `maxLifetimeSeconds`; lưu theo họ phiên để `core.auth.refresh` không vượt qua; chỉ rút ngắn được, không kéo dài quá `AUTH_POLICY`; bỏ trống thì như hiện nay. Nghiệm thu: làm mới trước hạn được và giữ nguyên mốc hết hạn, làm mới sau hạn trả `AUTH_SESSION_REVOKED`. Lane R chốt hình dạng và số migration nếu cần. | xong <!-- [2026-12-25 10:50 PM Johnny Chu - Chu Hoàng Anh] SSO-HAN — `issueExternalSession({ maxLifetimeSeconds })`, migration 0036 `user_sessions.family_expires_at`; vào bản lõi sau 0.9.15 --> |

### Thứ tự ưu tiên các yêu cầu I → T đang mở (2026-12-09) <!-- [2026-12-09 08:56 PM Johnny Chu - Chu Hoàng Anh] SO-SACH-I — xếp ưu tiên 16 yêu cầu còn mở cho lane T -->

Lane I xếp theo: lỗi đúng / sai trước, rồi việc mở khoá màn chủ đã duyệt (nhiều màn trước), rồi chữ hiển thị, cuối cùng là việc cần quyết. Mỗi dòng trỏ về yêu cầu gốc trong bảng trên (theo ngày + từ khoá). Lane T đổi thứ tự được — ghi lý do ở cột cuối.

| Ưu tiên | Nhóm | Yêu cầu gốc | Mở khoá gì | Ghi chú lane T |
|---|---|---|---|---|
| 1 | lỗi | 2026-12-08 · "Lưu trữ / khôi phục (S003-15a)" — id sai kiểu cột ⇒ 500 thay vì 404 / 400 | mọi `<key>.get` / `.archive` của thực thể có id số; câu lỗi đúng trên màn chi tiết | |
| 2 | lỗi | 2026-12-03 · "Loại HD (hợp đồng lệch)" — `kiem-hop-dong` lúc nạp `defineScreen` | loại lỗi đông nhất sổ (23 dòng) bắt được trước khi lên màn | |
| 3 | A · màn đã duyệt | 2026-12-08 · u2, u3, u4, u6 — trường / `reason` / `grantedBy` / mã bằng chứng ở `core.users.*`, `core.roles.*` | 4 màn người dùng (S003-21) hiện đủ như mockup | gom một PR lõi được |
| 4 | A · màn đã duyệt | 2026-12-09 · "Thanh công cụ f15 / màn f17" — Nhân bản, In, Thùng rác + purge (gộp phần (2) của dòng 2026-12-08 Lưu trữ) | 3 nút của f15, màn Lưu trữ & thùng rác f17 | purge cần quyền riêng + bằng chứng |
| 5 | A · màn đã duyệt | 2026-12-02 · "Thông tin thêm (V2-5)" danh sách tổ chức / chi nhánh + 2026-12-03 · Cài đặt chung (G5) phần (2) | "Áp cho" của Thông tin thêm, bậc Chi nhánh của Cài đặt, nền cho cây đơn vị f16 (S003-18) | một action đọc dùng chung cho cả ba |
| 6 | A · màn đã duyệt | 2026-12-02 · Kết nối k1 · k3 + 2026-11-29 · Liên kết ứng dụng d5 — API đọc của khung đồng bộ | màn Kết nối / Liên kết đủ trường | |
| 7 | B · chữ hiển thị | 2026-12-02 · `paused.byName` + 2026-12-03 · `core.settings.history` `byName` | "bởi Lan" thay "user:1" ở hai màn | cùng một hàm tra tên |
| 8 | B · chữ hiển thị | 2026-12-03 · G5 phần (1) — nhãn của khoá lõi `bizcity.sync.peers_paused` | màn Cài đặt không lộ tên khoá | một dòng `label` |
| 9 | C · cần quyết | 2026-12-02 · L-125 — thực thể có phát sự kiện mặc định không | bản cài liên kết nhận được thay đổi danh mục | cần chủ / lane T chốt trước khi làm |
| 10 | C · cần quyết | 2026-11-29 · Tuyên ngôn §3, §11.2 `decimal` / `qty` + FND-05 thang lưu trữ (Q-FND-1, Q-FND-2 đã chốt) | số tiền / số lượng không đi qua số thực JS | đã chốt hướng, chưa có lịch |
| 11 | A · màn đã duyệt | 2026-12-09 · "Xuất theo cột đang hiện" — tham số `columns` cho xuất (doc 43, chủ duyệt 2026-12-09) | tệp xuất đúng cột đang hiện (web-shell đã gửi; hôm nay lõi từ chối ⇒ xuất đủ cột + báo) | sửa chuẩn ở repo `bizcity-platform` cùng lúc; nhớ khai `columns` trong schema output |

Đã đóng lần rà này (lõi đã đáp ứng, lane I kiểm trên mã 2026-12-09): khe chân web-shell, `trace_parent` ở `event_inbox`, nhãn giá trị enum.


## 7. Đường bắt kịp của open-ketoan — tách khỏi kế toán mà không vấp mã mới của lõi

<!-- [2026-11-29 12:38 AM Johnny Chu - Chu Hoàng Anh] LANES §7 — chủ: "bảo đảm phiên kia cứ tách ra khỏi open-ketoan và bắt kịp đà nâng cấp tiếp theo của open-core mà không bị conflict, phương án cụ thể". -->

**Ý chính:** open-ketoan **không đuổi theo `main`** của open-core. Nó chỉ nhận lõi qua **bản phát hành** (tgz ghim số) do lane R cắt. Lane T làm trên `main` nhưng phải giữ hai cam kết:
- mọi thay đổi **chỉ thêm**;
- mọi migration mới **không chạy trên CSDL kế toán** khi chưa được nhận.

Nhờ vậy, mỗi lần lane R nâng open-ketoan chỉ phải xử lý **một khoảng chênh đã biết**, không phải một `main` đang chạy.

### 7.1 Bốn cam kết của lane T (mỗi PR)

| # | Cam kết | Cách kiểm (bắt buộc trước khi merge) |
|---|---|---|
| T-1 | **Chỉ thêm ở API công khai** | chạy `pnpm run ma-tran -- --ketoan <bản open-ketoan> --only ketoan` trên nhánh **và** trên worktree `origin/main`; lọc dòng `✗`, sắp, `diff`. Đạt khi: **khớp tên thiếu 0** và **danh sách ✗ giống hệt `origin/main`** (không thêm lỗi nào). Đo 2026-11-29 trên `main` @ `9fcd67d`: khớp tên 647 import · thiếu 0; khớp kiểu "MỚI 7" — 7 lỗi có sẵn của lane R (authz legacy, chữ ký `migrate`), **không do lane T**. Khi lane R đưa "MỚI" về 0 (PHASE-001 B2), cổng đổi thành `--strict` phải ĐẠT. |
| | — mã mới vào đường con mới (`core/master-data`, `core/sync/*`…); | |
| | — không đổi chữ ký / không xoá export mà open-ketoan hoặc open-cake đang import; | |
| | — bắt buộc đổi ⇒ tệp chuyển tiếp một bản phát hành (R-CORE-2) + một dòng ở §6 gửi lane R. | |
| T-2 | **Migration lõi mới = "chờ" trên CSDL kế toán**: thêm dòng `CORE_COVERED_BY_KETOAN` với giá trị "chờ open-ketoan lên lõi" | test `migrate.test.mjs` (đã có, chặn nếu thiếu quyết định). |
| | — kế toán nhận bảng khi nào là việc của lane R / open-ketoan, qua R-FLOW; | |
| | — lõi nâng phiên bản **không bao giờ** tự đổi CSDL kế toán. | |
| T-3 | **Không chạm khu cách ly**: không import, không thêm, không sửa `packages/platform/src/ketoan-legacy/**` và các tệp trỏ `masterdata/*`. Đó là vùng lane R đang dời về Kernel kế toán. | `git diff --name-only origin/main` không có đường đó; `kiem-ranh-gioi --check` không tăng. |
| T-4 | **Dây tương thích ngược với feed kế toán đang chạy** | vector SC-SPINE-5 của bizcity-platform vẫn ĐẠT với feed hiện tại của open-ketoan. |
| | — `registerSyncFeed`, con trỏ, phong bì 1.4 phải đọc được feed `/api/v1/sync/:axis` hiện tại của open-ketoan (con trỏ cũ `<updated_at>\|<id>` nhận trong thời gian chuyển, NC-008 Q-NC8-4); | |
| | — kế toán không phải đổi feed để lõi mới chạy. | |

### 7.2 Nhịp phát hành và nâng cấp (lane R chủ trì)

Mỗi bản phát hành lõi đi bốn bước:

1. **Đóng gói.**
   - Lane R gom `main` (gồm cả việc lane T đã merge), chạy `pnpm test` có CSDL, `ma-tran --chay-that`, rồi đóng tgz.
   - <!-- [2026-12-26 11:56 PM Johnny Chu - Chu Hoàng Anh] LANES 971 --> Đo chi phí Bàn soi: `TEST_DATABASE_URL=… node packages/platform/test/inspect/do-moc.mjs` (5 chế độ, không phải test — số đo thời gian không chạy trong `pnpm test`), dán bảng Markdown vào ghi chú phát hành; lệch lớn so với mốc S006-I1-4 (PHASE-006 CHECKLIST) ⇒ báo lane I trước khi phát hành.
   - Chạy `pnpm test:cache-off` (kết quả không phụ thuộc lớp đệm, LANES 964).
   - Ghi chú phát hành có mục **"Nâng cấp open-ketoan"**:
     - migration mới và quyết định `coveredBy`;
     - API thêm / deprecated;
     - codemod (`tools/doi-nguon/ketoan-<bản>.mjs`) nếu có đổi đường nhập.
2. **Diễn tập.**
   - Trên bản sao CSDL kế toán: `tools/dien-tap/do-bat-bien` đo trước → nâng → đo sau.
   - Lệch ngoài danh sách trắng ⇒ không lên.
   - Bảng cơ chế của lane T là "bảng mới rỗng" — đã nằm trong danh sách trắng.
3. **Đổi số ghim ở open-ketoan** (một PR theo R-FLOW của open-ketoan): tgz mới + codemod + test của kế toán.
4. **Ghi nhận:** một khối bàn giao ở §8, kèm số bản lõi mà open-ketoan đang ghim.

Lane T **không** phát hành và không đổi số ghim của app.

Lane T muốn một việc vào bản kế tiếp ⇒ merge trước khi lane R đóng gói và ghi ở §6.

### 7.3 Cửa sổ đóng băng

Lane R báo đóng băng ở §6 (ngày giờ bắt đầu, dự kiến kết thúc, tệp chung bị khoá) khi đang:
- đổi nguồn gói open-ketoan sang lõi (PHASE-001 B3 / B4);
- cắt bản phát hành;
- xoá khu cách ly.

Trong cửa sổ đó, lane T **không merge** PR chạm tệp chung ở §4. Lane T vẫn mở PR, vẫn làm trong tệp riêng của trụ.

### 7.4 Nhịp gộp hằng ngày (cả hai lane)

- **Trước khi mở PR:**
  - `git merge origin/main` vào nhánh của mình;
  - chạy `pnpm test` có `TEST_DATABASE_URL`, 0 bỏ qua;
  - chạy `ma-tran` (T-1).
- PR nhỏ, merge sớm; không để nhánh sống quá một ngày khi có chạm tệp chung.
- Xung đột ở tệp chung ⇒ giữ cả hai phần (§4); chạy lại test sau khi gỡ.
- **Mỗi lane chỉ làm trong thư mục làm việc của mình** (§1). Cần xem `main` thì dùng worktree riêng, không `checkout` trong thư mục của lane kia.

### 7.5 Khi nào trụ cột vào open-ketoan

- **Trước khi open-ketoan lên lõi** (claim B1 chưa trả):
  - kế toán giữ `sync.service.ts` và ánh xạ riêng;
  - lõi chỉ cam kết T-4 (dây tương thích);
  - phần Cake / Kiot dùng **kế toán giả** đúng hợp đồng.
- **Sau khi open-ketoan ghim bản lõi có trụ cột:** lane R (hoặc phiên của open-ketoan) mở việc ở open-ketoan theo NC-008 W5:
  - feed qua `registerSyncFeed`;
  - sửa ID trên dây (Q-NC8-7);
  - đổi `coveredBy` của 0007 / bảng đồng bộ thành tên migration tương đương của kế toán.
  - Lane T chỉ bàn giao (§5), không sửa open-ketoan.

## 8. Nhật ký bàn giao

### 2026-12-19 05:28 PM · lane I · B-lite — bản nháp ADR-0021 (Δ1–Δ3) cho lane R, Δ4 cho lane T <!-- [2026-12-19 05:28 PM Johnny Chu - Chu Hoàng Anh] B-LITE — bàn giao bản nháp ADR-0021 -->
- PR: chỉ tài liệu (tệp này). Chủ duyệt B-lite 2026-12-18; chủ giao lane R viết ADR-0021 (2026-12-19). Chữ chốt bên app: open-ketoan `docs/phases/PHASE-028-CORE-AUTHORIZATION-PLUGIN-ROLE-EDITOR/82-B-LITE-CHUOI-PHAN-QUYEN.md`.
- Tệp chung đã chạm: không (chỉ LANES.md).
- Số đã giữ / nhả: không. ADR-0021 do lane R giữ ở CLAIMS.
- Vì sao: KHO01 của open-ketoan đi đường phạm vi riêng; P1 (#2051) vá lỗ vượt phạm vi theo phía của phiếu. Ca còn đỏ là **H4 người lập tự duyệt xuất** — cần SoD ở lõi (P4). Kế đó là việc tới chỗ ngồi (P5) và nút "Vì sao" ở sổ (P7).
- **Bản nháp cho lane R (đọc trên `origin/main` ngày 2026-12-19):**
  - **Δ1 · uỷ quyền theo giờ phút — phần lớn đã có.** `AuthzAssignment.validFrom / validTo` và `assignmentLive()` ở `core/authz/engine.ts` đã so theo `Date`. Chỗ làm tròn về ngày: cột `user_role_assignments.valid_from / valid_to` là `date` (migration 0001) và `store.ts` đọc bằng `vnDayStart()` (hết hiệu lực 00:00 ngày kế). Đề xuất: thêm cột `valid_until timestamptz` (ưu tiên khi có, `valid_to` giữ nguyên cho dữ liệu cũ), `store.ts` đọc cột mới, `core.user.role-assign` nhận `validUntil`. Cần một số migration lõi.
  - **Δ2 · SoD — không cần mở danh sách điều kiện.** `AUTHZ_CONDITION_KEYS` đã có `creator: self | branch | all` và `checkConditions()` so `resource.createdBy`. SoD "người duyệt khác người lập" = thêm giá trị `creator: 'not_self'` (đóng an toàn khi thiếu `createdBy`: từ chối, `failed.condition = creator`). App phải đưa mã người ổn định vào `AuthzResourceContext.createdBy` — open-ketoan làm ở Δ5 (cột `*_actor` trên `stock_transfer_docs`), không phải việc lõi.
  - **Δ3 · bằng chứng thẩm quyền.** Action runtime ghi `{ decisionId, authzVersion, matched, scope, purpose }` từ `AuthzDecision` vào `audit_logs.after.authz` của action có `effect: write`; không ghi PII ngoài mã người. Dùng cho nút "Vì sao" (`explain()`) ở P7.
  - **Ngoài ADR-0021:** Δ4 (`entity_tasks` chỗ ngồi + `due_at`) đã gửi lane T ở §6; chưa có bảng vị trí (chỉ mở lại khi pilot P5 đo > 20 % việc rơi vào chỗ ngồi ≥ 2 người cùng ca).
- Kiểm: `node tools/kiem-lien-ket.mjs` → ĐẠT (204 tệp, 0 link chết) · `node tools/kiem-khung.mjs` → ĐẠT (0 chặn, 8 cảnh báo có sẵn).
- Lane kia cần biết / cần làm: lane R — giữ số ADR-0021, viết ADR từ bản nháp này, rồi P4 ở lõi; lane T — trả lời dòng §6 về Δ4.
- Việc kế tiếp của lane I: không có mã lõi; khi Δ2 vào lõi, open-ketoan chuyển H4 từ `it.fails` sang `it` (P4).

### 2026-12-10 07:04 PM · lane R · lõi vai + cài đặt #577 #580 cho open-ketoan S046-5c / S046-5d-2c <!-- [2026-12-10 07:04 PM Johnny Chu - Chu Hoàng Anh] S046-5 — bàn giao core.roles.matrix/restore, core.settings.impact/scope/nhóm -->
- PR: #608 (đã merge); giữ chỗ #605. Chủ dự án 2026-12-10 "đẩy các issues".
- **Mọi lane cần biết:** `ROLE_ACTIONS` có thêm `core.roles.matrix` (`GET /api/v1/roles/matrix`) và `core.roles.restore` (`POST /api/v1/roles/:key/restore`); `SETTINGS_ACTIONS` có thêm `core.settings.impact` (`GET /api/v1/settings/values/:key/impact`); `core.settings.get` / `values` nhận `scope` + `scopeId`; `registerSettingsGroups(fn)`, `settingGroupOf`, `settingScopeKeys` ở `core/settings`. Lane I: Role Editor của web-shell đọc được ma trận từ lõi.
- Tệp chung đã chạm: `CHANGELOG.md` (mục "Chưa phát hành"); không `package.json`; `api-surface.json` không ghi lại (`--check` 0 phá, 7 thêm — chụp lại lúc phát hành).
- open-ketoan cần bản phát hành (beta.18) để bỏ route `/roles/matrix` và hai tệp route cài đặt.

### 2026-12-10 06:46 PM · lane R (thay lane I) · web-shell #594 #593 #597 cho open-ketoan S046-9 <!-- [2026-12-10 06:46 PM Johnny Chu - Chu Hoàng Anh] S046-9 — bàn giao web-shell cho lane I -->
- PR: #603 (đã merge); giữ chỗ #601, mở phạm vi #602. Chủ dự án 2026-12-10 "đẩy các issues"; lane I không giữ chỗ tệp nào trong phạm vi.
- **Lane I cần biết:** `DataGrid` có thêm `defaultGroups`, `slim`, `hideCount`, `columnsRef` (nút ngoài bảng gắn `data-bz-grid-columns`); `PageHeader` có lớp `bz-page-refresh` / `-print` / `-help`, vỏ `bz-page-extra`, `className`; thành phần mới `kpi-strip.tsx` (`KpiStrip`, CSS trong `ScreenStyles`). Mặc định không đổi. `Modal` `wide` / `small` đã có từ lát 4 — #594 ghi thiếu, đã đính chính.
- Tệp chung đã chạm: `CHANGELOG.md` (mục "Chưa phát hành"); không `package.json`, không `api-surface.json` (đường con mới đi qua `./*`; `--check` 0 phá).
- Số đã giữ / nhả: không
- Kiểm: web-shell 443 đạt / 0 hỏng; `pnpm test` còn 3 hỏng có sẵn trên `main` (AT-10, S046-4 bí danh, `s046-luot-d2`) — chạy lại trên `main` không có thay đổi này vẫn hỏng y vậy; ma trận app ĐẠT.

### 2026-12-06 06:32 PM · lane R · 0.8.0-beta.7 — xoá ba hàm no-op registerLedger* (S004-W2-7) <!-- [2026-12-06 06:32 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 — bàn giao beta.7 -->
- PR: `feat/0-8-beta-7-bo-register-ledger` (trạng thái: mở)
- Tệp chung đã chạm: `package.json` + `packages/*/package.json` (0.8.0-beta.7); `CHANGELOG.md` (gom các mục "Chưa phát hành" của lane T / I vào beta.7); `docs/scoreboard/ranh-gioi.json` (3 → 0); `docs/scoreboard/api-surface.json` (chụp lại, 3 phá có chủ đích)
- Số đã giữ / nhả: không
- Kiểm: xem PR
- Lane kia cần biết / cần làm: `@bizcity/platform/core/actions` không còn `registerLedger*`. Sổ nợ ranh giới bằng 0 — mọi vi phạm mới làm `kiem-ranh-gioi --check` đỏ.
- Việc kế tiếp của lane: open-ketoan lên beta.7 (bỏ lời gọi ở `app.ts`) → 0.8.0.

### 2026-12-06 03:27 PM · lane R · 0.8.0-beta.6 — đợt C: hai tệp *-ketoan-legacy rời lõi (S004-W2-7) <!-- [2026-12-06 03:27 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 — bàn giao beta.6 -->
- PR: `feat/0-8-beta-6-dot-c` (trạng thái: mở)
- Tệp chung đã chạm: `package.json` + `packages/*/package.json` (0.8.0-beta.6); `CHANGELOG.md` (gom các mục "Chưa phát hành" của lane T / I vào beta.6); `docs/scoreboard/ranh-gioi.json` (27 → 3; lane T chạy `--check`, không sửa); `packages/platform/test/{migrate,roles}.test.mjs`; `tools/kiem-luoc-do.mjs`
- Số đã giữ / nhả: không
- Kiểm: xem PR
- Lane kia cần biết / cần làm: không còn `core/authz-ketoan-legacy`, `db/migrate-ketoan-legacy` trong `@bizcity/platform`. Lane I: chạy `kiem-luoc-do --hooks ketoan` cần cây open-ketoan đã build (hoặc `--hooks-module`). Lõi không còn ép "mọi migration lõi mới phải có quyết định cho open-ketoan" — open-ketoan tự bắt khi nâng lõi (test `ketoan-legacy-ban-sao`).
- Việc kế tiếp của lane: 0.8.0-beta.7 xoá ba hàm no-op `registerLedger*` (R-SO 3 → 0) khi open-ketoan bỏ lời gọi ở `app.ts` → 0.8.0.

### 2026-12-06 01:30 AM · lane R · 0.8.0-beta.5 — xoá đợt B (S004-W2-8) <!-- [2026-12-06 01:30 AM Johnny Chu - Chu Hoàng Anh] S004-W2-8 — bàn giao beta.5 -->
- PR: `feat/0-8-beta-4-xoa-ctx-ledger` (trạng thái: mở)
- Tệp chung đã chạm: `package.json` + `packages/*/package.json` (0.8.0-beta.5); `CHANGELOG.md`; `docs/scoreboard/ranh-gioi.json` (R-SO 19 → 3; lane T chạy `--check`, không sửa); `packages/contracts/src/{documents,index}.ts` (bỏ `IngestResult`, `ledger-query`)
- Số đã giữ / nhả: không
- Kiểm: xem PR
- Lane kia cần biết / cần làm: `ctx.ledger` không còn; kiểu `LedgerQuery`, `IngestResult` không còn ở `@bizcity/contracts`. App cần sổ thì tự cấp cổng (`providePort`) và gọi `ctx.port(KHOÁ)`. `registerLedger*` còn như no-op tới beta.6.
- Việc kế tiếp của lane: open-ketoan bước 3b (bỏ ba lời gọi `registerLedger*` ở `app.ts` — chờ dòng PHASE-045 B3a) → beta.6 xoá no-op → đợt C (vai / quyền kế toán + migration 0012; diễn tập CSDL thật).

### 2026-12-06 01:08 AM · lane T · UIF — màn Hành trình mặt hàng: mockup chủ ĐÃ DUYỆT, lane I làm giao diện <!-- [2026-12-06 01:08 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4c-UI — bàn giao màn Hành trình mặt hàng cho lane I -->
- Tài liệu + mockup (chủ duyệt 2026-12-06, kèm Q-UIF-14…17): `docs/ui/HANH-TRINH-ITEM.md`, `docs/ui/mockup-src/hanh-trinh-item.html` (`#j0`…`#j11`), ảnh `docs/ui/mockup-shots/ij*.png`. Checklist A (11 mục giao diện) và B (giải pháp mã) nằm trong tài liệu — **lane I làm A, lane T hỗ trợ B khi cần**. Chưa có dòng mã giao diện nào; chưa giữ chỗ ở CLAIMS (lane I giữ khi bắt đầu).
- **Lõi đã xong, đã merge (lane I chỉ gọi):** `GET /api/v1/item-journey?item_id&cursor&limit` (action `core.item.journey`, quyền `documents:read`, chỉ đọc, MCP + trợ lý chỉ đọc; mặc định 50, tối đa 200).
  - Trả `{item_id, coverage, entries[], nextCursor, partial?, note?}`. `coverage` = `by-item` | `docs-only`: `docs-only` ⇒ entries rỗng + `note` — **vẽ khung j5, không vẽ dòng thời gian**.
  - Mỗi entry: `doc_ref, transition, from?, to?, qty, uom, at, purpose?, actor?, stateVerified?, typeKey?, typeVersion?, location? lot? serial? holder? asset_id?, known` (`known` true | false | null: false ⇒ "bước lạ", null ⇒ không nêu loại). **Không có tiền / giá / tài khoản** — đừng vẽ cột này.
  - `partial` chỉ có khi app báo đã lọc theo chi nhánh; vắng = app không nói ⇒ **đừng suy** thành "đủ" hay "thiếu" (j9: chỉ nói điều nhìn thấy).
  - Entries đã sắp cũ → mới theo thời điểm thật; `doc_ref` dẫn sang `core.trace.lookup` cho ngăn kéo chuỗi chứng từ (j3): nút ngoài phạm vi chỉ hiện "Không xem được".
- **Nhãn trạng thái:** dùng `state_labels` (vi/en) của hồ sơ vàng 1.1.0 (`@bizcity/contracts` `item-lifecycle-golden`), không tự đặt nhãn. Vai liên kết (lập từ / đảo / điều chỉnh / ghi sổ) suy từ `link` của chuyển trong hồ sơ vàng.
- **Lane T còn nợ (không chặn màn):** khai `journey` trong `bizcity.app.json` đã có ở chuẩn 1.1.0 (bizcity-platform #72); app mẫu cấp cổng ITEM_JOURNEY để màn có dữ liệu thử — nếu lane I cần để chạy thử, báo T.
- Báo: I.

### 2026-12-06 02:10 AM · lane R · UAR — bàn giao sang open-ketoan <!-- [2026-12-06 02:10 AM Johnny Chu - Chu Hoàng Anh] UAR — bàn giao open-ketoan -->
- Repo nhận: **open-ketoan** · việc đề xuất: mở claim R-FLOW ở repo đó theo thứ tự K0…K7 của [docs/uar/10 §4](../uar/10-KIEN-TRUC.md). open-silk **không** sửa repo này.
- Đã có ở lõi (main): `@bizcity/server` `createServer` (#319, #340, R1b: observability + sự kiện + thứ tự đóng (#347 `6257b75`, đã merge)), lockfile (#329), facade registry (#326), `@bizcity/testing` (#337, #341), vòng đời module sửa (#317). **Nhãn experimental**, đi trong dãy 0.8 beta (ADR-0012 Q-UAR-4).
- Làm trước, không cần chờ lõi: **K0** LOI-0.8 (zod 4.6.7, fastify-type-provider-zod 7, kysely 0.28.20) — hiện app ở 0.7.8 + zod 3.25.76, chưa dùng được `@bizcity/server`. **K1** đổi tên gói cục bộ `@bizcity/cli` (lệnh `bizcity`), `@bizcity/kernel`, `@bizcity/ui-kit`, `@bizcity/vn-rulepacks` sang scope `@ketoan/*`: lõi sẽ phát hành `@bizcity/cli` (Q-UAR-5), trùng tên **và** trùng lệnh thì lệnh lõi không chạy được. **K2** khai `@bizcity/contracts` tường minh trong `packages/accounting-contracts` (đang đi gián tiếp).
- Sau LOI-0.8: **K4** thứ tự import `ketoan-legacy-nap` → `distribution.env` + `onRegister` (hợp đồng ở [docs/uar/20 §5](../uar/20-HOP-DONG.md)); **K5** `main.ts` qua `createServer`, phân hệ / add-in qua `extend` (đường C — không rút lên lõi). Bản riêng có thể xoá khi `@bizcity/server` thay: `core/observability.ts`, phần `metrics.routes.ts` (token, pool), `module-lifecycle.ts` riêng (129 dòng — đối chiếu với lõi sau #317 trước khi xoá), ≈25 tệp trỏ 4 dòng.
- **Không đổi:** Kernel, sổ cái, `accounting_events`, 205 migration, bất biến CANON §1. Lên checksum migration 0.8 lần đầu ghi dấu vân (dòng cũ chưa có dấu vân thì ghi, không chặn) — làm trên bản sao CSDL trước (UAR-AT-28).
- Kiểm tham chiếu: bảng [docs/uar/00 §4](../uar/00-AUDIT-GAP.md) (ref `010ad613`, 2026-12-05). Chưa xác minh lại sau ngày đó.

### 2026-12-06 02:10 AM · lane R · UAR — bàn giao sang open-cake <!-- [2026-12-06 02:10 AM Johnny Chu - Chu Hoàng Anh] UAR — bàn giao open-cake -->
- Repo nhận: **open-cake** · việc đề xuất: mở claim ở repo đó cho UAR-05A (trùng tiêu chí xong của PHASE-019 S019-2 / 5 / 6). open-silk **không** sửa repo này.
- Làm trước: nâng lõi **v0.7.4 → 0.8** (zod 4, kysely 0.28; trust scoreboard đã đo 42 lỗi kiểu mới ở `apps/api/src/{auth,care,records,orders,seed-dev}`, L-158) và sửa lệch lockfile ↔ node_modules (đã cài 0.7.3).
- Chặn ở lõi, **đang chờ lane R / T**: `core-bridge.ts` (156 dòng) chỉ tồn tại vì lõi ghi `after={input}` vào bằng chứng (STD-EVD-5, L-03 `def.evidenceInput` — PR `#167`) và `redactSecrets` làm hỏng `{keyId,prefix}`. Chưa xoá `runtime.ts` / `core-bridge.ts` / `core-reads.ts` trước khi hai việc đó xong.
- Có thể xoá ngay khi lên `@bizcity/server`: `observability.ts` (114 dòng, đã rút lên lõi), `server.ts` lắp Fastify, ba `setInterval` (chuyển sang `loops` của `createServer`: `retryChannelCommands` đã `SKIP LOCKED` nên không cần lease; `retryQueuedOrders` và `reconcileSentOrders` chưa khoá ⇒ bọc `leased(...)` — UAR-01c, đã có trong gói) <!-- [2026-12-06 04:10 AM Johnny Chu - Chu Hoàng Anh] UAR-01c — đính chính: đọc lại mã open-cake -->, phần `migrate.ts` bọc `runMigrations` (dùng `migrate()` của server). `ensureAppRole` và `syncRecordTypes` còn ở app tới khi lõi có bước cấp vai / records registry (S019-4).
- Cần `createServer({ extend })` cho: ingress HMAC (`/ingress/v1/touch`, `/pos-events`, parser JSON thô), `/files` (octet-stream), SSE `/stream`. Đã có điểm `extend`; chưa có ví dụ chạy thật với parser riêng — open-cake là ca thử đầu tiên, báo lại nếu thiếu.
- Kiểm tham chiếu: [docs/uar/00 §3](../uar/00-AUDIT-GAP.md) (ref `89cf459`, 2026-12-05).

### 2026-12-05 05:42 PM · lane T · USERS-CORE lát 3b — `core.users.*` quản trị + xác thực lại ở lõi; lane I làm màn quản lý người dùng (u1–u9), lane R giữ quyền nền <!-- [2026-12-05 05:42 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B — bàn giao cho lane I và lane R -->
- PR: `feat/users-admin-3b` (chưa mở). Tệp chung đã chạm: `CHANGELOG.md` (khối riêng), `core/hooks.ts` (thêm hook `user.beforeDeactivate`; `HookDef` thành hợp kiểu), `core/auth-token-actions.ts` (chỉ thêm `export` + khoá `bizcity.auth.lockout_threshold`), `core/auth-actions.ts` (gộp action, `LoginFacts.threshold`), `core/security/auth-policy.ts` (`threshold` tuỳ chọn). Số đã giữ / nhả: không (không migration mới).
- **Lane R cần biết:** mọi action gác `users:write` (§16.5 thời kỳ chuyển). Khi `KETOAN_PERMISSIONS` có `users:read` / `roles:read` / `roles:write` thì lõi đổi gác ở một PR nhỏ (list / get / effective-permissions → `users:read`). Hook `user.beforeDeactivate` là chỗ open-ketoan / open-cake chặn khoá khi còn ca bán mở (`defineHook({ hook: 'user.beforeDeactivate', handle(ctx, { userId, role, reason }) ⇒ câu chặn | null })`); sự kiện `core.user.locked` / `unlocked` / `role-changed` / `activated` để nghe.
- **Lane I cần biết** (mọi action `mcp: false`, `ai: 'deny'`; ghi cần `Idempotency-Key` ở `create`, `update`, `reset-password`):
  - `GET /api/v1/users` (bizcity_list@1: `q`, `f.status.eq`, `f.role.in`, `sort`, `cursor`; cột `id, full_name, email, role, status, last_login_at, created_at, sessions` + `assignments[]`) · `GET …/export?format=csv|json` · `POST …/export-jobs`. `status` ∈ `pending_approval · locked · invited · temporarily_locked · must_change_password · active` (u1 danh sách, bộ lọc trạng thái, nhãn).
  - `GET /api/v1/users/:id` ⇒ `{user, assignments[], sessions[SessionInfo]}` · `GET …/:id/effective-permissions` ⇒ `{permissions[{permission, granted, sources[{kind, via}], deniedBy?}]}`.
  - `POST /api/v1/users` (201) `{email, fullName, role, confirmPassword?}` ⇒ `{user, temporaryPassword}` — mật khẩu hiện **một lần** (hộp "Sao chép"), không lấy lại được. `PATCH …/:id {fullName?, role?}`. `POST …/:id/lock {reason (≥ 3 ký tự), confirmPassword?}` · `unlock {reason}` (mở khoá người chờ duyệt = duyệt) · `clear-lockout {}` · `reset-password {mode: 'email'|'temporary', confirmPassword?}` ⇒ `temporary` có `temporaryPassword` · `invite/resend {}` ⇒ `{user, inviteExpiresAt}` · `invite/revoke {}` · `sessions/revoke {sessionId?}` ⇒ `{revoked}`.
  - **Xác thực lại:** việc rủi ro cao (`lock`, `reset-password`, `create`) trả 403 `AUTH_STEP_UP_REQUIRED` khi phiên chưa nhập lại mật khẩu trong 10 phút ⇒ hộp "Nhập lại mật khẩu" gọi `POST /api/v1/auth/step-up {password}` (⇒ `{ok, expiresAt}`) rồi gửi lại cùng `Idempotency-Key`; hoặc gửi kèm `confirmPassword`. Sai mật khẩu ⇒ 403 cùng mã (không đăng xuất); sai tới ngưỡng ⇒ 429 `AUTH_TEMPORARILY_LOCKED` + `retryAfter`.
  - Lỗi để màn vẽ: `AUTHZ_SELF_ASSIGN` (403 — ẩn nút trên dòng của mình), `AUTHZ_ROLE_EXCEEDS_GRANTOR` (403, `details.permissions`), `AUTHZ_LAST_OWNER` (409), `USER_EMAIL_TAKEN` (409, `details.status`), `EMAIL_CHANNEL_MISSING` (400 — gợi ý "mật khẩu tạm"), khoá bị hook chặn (409, `details.blockedBy[]`), trạng thái không hợp lệ (409, `details.status`).
- Việc kế tiếp của lane T: B9 (user meta `adminVisible`), gộp `core.roles.*` (3a), rồi bàn giao bản phát hành cho lane R (B12).

### 2026-12-05 05:09 PM · lane T · vai theo đơn vị `core.roles.*` (USERS-CORE lát 3a, PHASE-003 · 50 B8) — lõi xong, lane I làm màn u5 · u6, lane R thêm quyền nền <!-- [2026-12-05 05:09 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3 — bàn giao core.roles.* -->
- PR: `feat/users-roles-3` (chưa mở). Không bảng mới, không migration. Tệp chung đã chạm: `CHANGELOG.md` (khối riêng); `core/security/role-assignments.ts` (xuất `loadExtraAuthz`). Tệp mới: `core/role-actions.ts`, `test/role-actions.test.mjs`.
- **Lane I — màn u5 (Vai & quyền) · u6 (Lịch sử vai) · phần vai của u4** (mọi action `mcp: false`, `ai: 'deny'`, gác `users:write` trong thời kỳ chuyển):
  - `GET /api/v1/roles` ⇒ `{ roles[{ key, label, type: system | tenant, kind: system | job | privilege | restriction, app?, admin, baseRole, isActive, version, holders, assignments }] }`. `GET /api/v1/roles/:key` thêm `rules[{ id, permission, effect, note, createdBy, createdAt }]` + ma trận `permissions[{ key, label, module, risk, granted, from: role | base | allow | null, deniedBy }]`. `GET /api/v1/roles/permissions` = sổ quyền.
  - `POST /api/v1/roles` (Idempotency-Key) `{ code: r-<slug>, label, kind, baseRole?, rules?[{ permission, effect, note? }], reason? }` · `PATCH /api/v1/roles/:key` (Idempotency-Key) `{ version?, label?, addRules?, removeRules?[{ ruleId, reason }], reason? }` · `POST /api/v1/roles/:key/archive` `{ reason }`. Vai hệ thống ⇒ `CONFLICT` `details.system = true` (tắt nút, nói "đổi bằng bản phát hành").
  - `POST /api/v1/users/:id/roles` (Idempotency-Key) `{ role, scope?{ type, id? }, purpose?, validFrom?, validTo?, reason, confirmPassword? }` ⇒ `created: true | false`. `FORBIDDEN` `AUTH_STEP_UP_REQUIRED` ⇒ sheet hỏi lại mật khẩu rồi gửi lại cùng thân + `confirmPassword` (khoá idempotency MỚI). `POST /api/v1/users/:id/roles/:assignmentId/revoke` `{ reason ≥ 3 }`. Lý do lỗi: `AUTHZ_ROLE_EXCEEDS_GRANTOR` (`details.missing[]`), `AUTHZ_SELF_ASSIGN`, `AUTHZ_LAST_OWNER` (409), `VERSION_STALE` (409, tải lại).
  - `GET /api/v1/roles/history?userId&role&scopeType&scopeId&kind&from&to&cursor&limit` ⇒ `{ data: RoleHistoryItem[], meta: { nextCursor } }` (mới nhất trước; `receipt` mở sheet bằng chứng). Xuất CSV chưa có (lát 3b).
- **Lane R:** chuẩn §16.5 thêm quyền nền `users:read`, `roles:read`, `roles:write`. Lõi chưa thêm vào `PERMISSIONS` vì `doi-nguon.test.mjs` đòi mọi quyền nền có trong `KETOAN_PERMISSIONS` (`src/ketoan-legacy/index.ts`, tệp của lane R). Đề nghị: lane R thêm ba quyền vào `KETOAN_PERMISSIONS` cùng PR lõi thêm vào `PERMISSIONS` + `CORE_PERMISSION_META` (lát 3b), rồi đổi quyền gác của `core.roles.*` sang đúng quyền.
- Việc kế tiếp của lane T: lát 3b (`core.users.*` list / lock / unlock / reset-password quản trị, action xác thực lại, ba quyền nền, xuất CSV lịch sử).

### 2026-12-05 05:19 PM · lane R · 0.8.0-beta.3 — xoá đợt A (S004-W2-7) <!-- [2026-12-05 05:19 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 — bàn giao beta.3 -->
- PR: `feat/0-8-beta-3-xoa-dot-a` (trạng thái: mở)
- Tệp chung đã chạm: `package.json` + `packages/*/package.json` (0.8.0-beta.3); `CHANGELOG.md`; `docs/scoreboard/ranh-gioi.json` (sổ nợ R-CACH-LY 26 → 0; lane T chạy `--check`, không sửa); `tools/dong-goi.mjs` (5 gói); `tools/ma-tran-app.mjs` (chỉ còn open-cake)
- Số đã giữ / nhả: không
- Kiểm: xem PR
- Lane kia cần biết / cần làm: không còn `@bizcity/platform/ketoan-legacy/*`, `@bizcity/accounting-contracts`, `masterdata/*`, `documents/signature.routes`, `core/catalog-warn` — app nào còn import thì chuyển sang bản riêng. Lane I / T: test nào dựng nhà cấp kiểu kế toán thì dùng nhà cấp mẫu ngay trong test (xem `masterdata-port.test.mjs`).
- Việc kế tiếp của lane: đợt B (xoá `ctx.ledger` + kiểu sổ khỏi `@bizcity/contracts`) khi open-ketoan xong bước 2 (đổi `ctx.ledger` → `ctx.port(LEDGER)` trong module).

### 2026-12-05 03:23 PM · lane T · USERS-CORE lát 2 — mã một lần (quên / đặt lại, mời + nhận lời mời, tự đăng ký) ở lõi; lane I làm màn u3 / u9 <!-- [2026-12-05 03:23 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 — bàn giao cho lane I -->
- PR: `feat/users-auth-2` (chưa mở). Tệp chung đã chạm: `CHANGELOG.md` (khối riêng), `core/notify-rules.ts` (chỉ thêm `notificationChannelSender`), `core/auth-actions.ts` (lane T; xuất lại tên cũ). Số đã giữ / nhả: không (không migration mới).
- **Lane I cần biết** (màn u1 "Quên mật khẩu", u3 mời, u9 nhận lời mời / đặt lại — mockup đã duyệt): app gắn `mountActions(app, [...AUTH_ACTIONS, ...USER_ACTIONS])`, `registerMailer(...)` (máy dev: `createRecordingMailer()` từ `core/mailer`), `registerAuthLinkBase(tenantId ⇒ gốc web)` (không đăng ký ⇒ mục đầu `CORS_ORIGINS`).
  - Liên kết trong thư: `#/dang-nhap/moi?token=…` (nhận lời mời), `#/dang-nhap/dat-lai?token=…` (đặt lại), `#/dang-nhap/xac-nhan?token=…` (xác nhận đăng ký). Mã nằm sau `#` — màn đọc mã từ hash, gửi vào thân / query, không ghi lại.
  - `POST /api/v1/auth/password/forgot {tenantCode?, email}` ⇒ luôn `{accepted: true}` (màn hiện một câu "nếu email có trong đơn vị, thư đã gửi"); 429 `AUTH_THROTTLED` + `Retry-After`.
  - `POST /api/v1/auth/password/reset {token, newPassword}` ⇒ `{ok: true}` rồi về màn đăng nhập (không tự đăng nhập). `GET /api/v1/auth/invite?token=` ⇒ `{tenantName, email, invitedBy, role}` (vẽ u9 ①). `POST /api/v1/auth/invite/accept {token, fullName?, newPassword}` ⇒ `LoginResult` (như đăng nhập). `POST /api/v1/auth/signup/verify {token}` ⇒ `{ok: true}`.
  - Lỗi: `AUTH_TOKEN_INVALID` (401, một câu cho sai / hết hạn / đã dùng — màn mời xin liên kết mới), `AUTH_PASSWORD_WEAK` (400, `details.rule`, `details.minLength`), `AUTH_SIGNUP_DISABLED` (404 — ẩn nút "Đăng ký").
  - `POST /api/v1/users/invite {email, fullName, role}` + header `Idempotency-Key` ⇒ 201 `{user: {id, email, fullName, role, status: 'invited'}, inviteExpiresAt}`; lỗi `USER_EMAIL_TAKEN` (409, `details.status`), `AUTHZ_ROLE_EXCEEDS_GRANTOR` (403, `details.permissions`), `EMAIL_CHANNEL_MISSING` (400 — u3 gợi ý "mật khẩu tạm", có ở lát 3).
- Việc kế tiếp của lane T: lát 3 — `core.users.*` còn lại, `core.roles.*`, xác thực lại.

### 2026-12-05 02:12 PM · lane T · xuất danh sách lớn ở nền (R-STD-LIST-8, S005-F2-3 / F8-3) — lõi xong, lane I làm màn <!-- [2026-12-05 02:12 PM Johnny Chu - Chu Hoàng Anh] LIST-EXPORT-NEN — bàn giao xuất nền cho lane I -->
- PR: `feat/list-export-nen` (chưa mở). Không bảng mới, không migration. Tệp chung đã chạm: `CHANGELOG.md` (khối riêng); `core/list.ts` (thêm `exportFile`, `exportStart`, trần nền; `export` giữ dạng trả về); `core/file-links.ts` (`mintFileLink`, chặn tệp xuất của người khác); `core/documents.ts` (loại tệp tạm `list-export`); `core/xlsx.ts` (bỏ `Math.max(...mảng)` — vỡ ở ~150 000 dòng); `entity/entity.ts` (`actions.exportStart`).
- **Lane I cần biết** (mọi action dưới đây `mcp: false`, `ai: 'deny'`):
  - Nút **Xuất** khi danh sách > 10 000 dòng: `GET <path>/export` trả `NOT_READY` `details.reason = 'EXPORT_TOO_LARGE'`, **`details.background = true`**, `details.action = '<module>.<thực thể>.export-start'` ⇒ màn đề nghị "Xuất ở nền" (có thể đề nghị luôn khi `meta.total` > 10 000).
  - `POST <path>/export-jobs`, header **`Idempotency-Key` bắt buộc**, thân `{ format: csv | json | ndjson | xlsx, …bộ lọc như export (q, f.<cột>.<phép>, sort) }` ⇒ `{ jobEventId, format, estimatedRows }`. Quyền = quyền xuất của danh sách. Trần 200 000 dòng (xlsx 100 000), tệp ≤ 64 MB: vượt ⇒ `VALIDATION_ERROR` `details.reason = 'EXPORT_TOO_LARGE'`, `details.max`, `details.rows`, `fix: 'filter'` (xlsx: câu gợi ý chọn csv). Chưa `registerJobs(EXPORT_JOBS)` ⇒ `NOT_READY`.
  - Xong ⇒ chuông `title: "Đã xuất N dòng <danh sách> (<dạng>) — bấm để tải"`, **`link: /exports/<attachmentId>`** ⇒ màn gọi `POST /api/v1/exports/link { attachmentId }` ⇒ `{ url, expiresAt, fileName }` rồi mở `url` (vé ký 5 phút, tải không cần phiên). Lỗi ⇒ chuông "Xuất … không xong: <lý do>", `link: /exports`.
  - `GET /api/v1/exports[?list=<id danh sách>]` ⇒ `{ items[{ attachmentId, fileName, contentType, sizeBytes, list, format, rows, filterHash, masked?, createdAt, expiresAt }], pending[{ jobEventId, list, format, status: queued | retrying | dead, queuedAt }] }` — chỉ của chính người gọi; tệp giữ 7 ngày. Mỗi người một việc chạy, việc sau `queued`.
  - App gắn: `registerJobs(EXPORT_JOBS)` + `mountActions(app, EXPORT_ACTIONS)` (`@bizcity/platform/core/list-export`); `<…>.export-start` đi cùng `Object.values(entity.actions)` (`actions.exportStart`) hoặc `defineListAction(...).exportStart`. App mẫu chưa gắn — lane I gắn cùng lúc làm màn.
- Việc kế tiếp của lane T: chờ chủ chọn.

### 2026-12-04 07:30 PM · lane T · thao tác hàng loạt ở máy chủ (S005-F8-2) — lõi xong, lane I chuyển màn <!-- [2026-12-04 07:30 PM Johnny Chu - Chu Hoàng Anh] S005-F8-2 — bàn giao core.bulk.run cho lane I -->
- PR: `feat/bulk-run` (chưa mở). Tệp chung đã chạm: `CHANGELOG.md` (khối riêng), `core/actions.ts` (chỉ thêm `ActionContext.idempotencyKey`), `entity/screen.ts` (thêm `getScreen`, `screenBulkAction`; metadata không đổi).
- **Lane I cần biết** (thay `runBulk` trong `packages/web-shell/src/model.ts` — hiện gọi action từng ID từ trình duyệt):
  - App gắn `mountActions(app, BULK_ACTIONS)` (`@bizcity/platform/entity/bulk`); app mẫu chưa gắn — lane I gắn cùng lúc đổi màn.
  - `POST /api/v1/bulk`, header **`Idempotency-Key` bắt buộc** (một khoá cho một lần bấm; gửi lại dùng đúng khoá), thân `{ screen: <khoá màn>, action: <id trong meta.bulk[].id>, ids: string[1..500, không trùng], input?: {…} }` (input chung, không có `id`). `mcp: false`, `ai: 'deny'`.
  - Trả `{ action, total, done, failed, results[{ id, ok, code?, message?, remedy?, data? }] }`, giữ thứ tự `ids` ⇒ `bulkSummary` dùng thẳng `results` (đã cùng khuôn `BulkResult` + thêm `remedy`, `data`).
  - Cả lượt bị từ chối (không dòng nào chạy): `NOT_FOUND` (màn lạ / không đọc được) · `VALIDATION_ERROR` (action chưa khai ở `bulk` — `details.declared`; action đọc; ID trùng — `details.duplicates`; > 500 ID) · `FORBIDDEN` (không thấy nút trong metadata) · `MODULE_DISABLED` · **`RATE_LIMITED`** (đã 2 lượt chạy cùng lúc ở tiến trình — chờ vài giây, gửi lại **cùng khoá**). Lỗi có `details.remedy` (`{ steps[{ text }] }`).
  - Hơn 500 ID đã chọn: chia lượt ở màn (mỗi lượt một khoá).
- Việc kế tiếp của lane T: saved views (phần còn lại của S005-F8-2) khi chủ chọn.

### 2026-12-04 05:50 PM · lane R · 0.8.0-beta.2 (ZOD4-BETA2) <!-- [2026-12-04 05:50 PM Johnny Chu - Chu Hoàng Anh] ZOD4-BETA2 — bàn giao -->
- PR: `fix/zod4-beta2` (trạng thái: mở)
- Tệp chung đã chạm: `package.json`, `packages/*/package.json` (0.8.0-beta.2); `CHANGELOG.md` (khối mới); `packages/platform/src/entity/{entity,replica}.ts` (khuôn sửa — lane T / I dùng `defineEntity`: PATCH không còn đặt lại trường có mặc định)
- Số đã giữ / nhả: không
- Kiểm: xem PR
- Lane kia cần biết / cần làm: viết khuôn zod 4 — tránh `.partial()` trên khuôn có `.default()` cho PATCH; input action không kèm `superRefine` ở gốc. Xoá đợt A dời sang beta.3.
- Việc kế tiếp của lane: open-ketoan zod 4 trên beta.2 → beta.3 xoá đợt A.

### 2026-12-04 10:21 AM · lane R · phát hành 0.8.0-beta.1 (S004-W2-7 đợt A bước 2) <!-- [2026-12-04 10:21 AM Johnny Chu - Chu Hoàng Anh] S004-W2-7 — bàn giao beta.1 -->
- PR: `feat/0-8-beta-1` (trạng thái: mở)
- Tệp chung đã chạm: `package.json`, `packages/*/package.json` — phiên bản 0.8.0-beta.1; `CHANGELOG.md` — tách `[Chưa phát hành]` thành `[0.8.0-beta.1]` (giữ nguyên khối của từng lane) + khối lane R "Ngừng dùng"
- Số đã giữ / nhả: không
- Kiểm: xem PR
- Lane kia cần biết / cần làm: khối CHANGELOG mới ghi dưới `[Chưa phát hành]` (đã để trống). Không dùng thêm `ketoan-legacy`, 5 tệp trỏ, `@bizcity/accounting-contracts` — xoá ở beta.2.
- Việc kế tiếp của lane: open-ketoan nâng `zod` 4 trên beta.1 (≈ 51 lỗi kiểu, R-FLOW bên open-ketoan) → beta.2 xoá đợt A → đợt B (`ledger-port`).

### 2026-12-03 10:47 PM · lane I · DX-P1B doctor + hướng dẫn <!-- [2026-12-03 10:47 PM Johnny Chu - Chu Hoàng Anh] DX-P1B -->
- **Lane R cần biết (S005-BX-2 `bizcity doctor`, S005-ML-3 CLI):** `examples/personal-assets/doctor.mjs` có `CHECKS` (đối tượng thuần `{ id, title, run(ctx) → { status, message, remedy } }`), `explainDbError`, `runDoctor` (exit 0 / 1 / 2, `--json`). Rút lên CLI được nguyên tệp. Hai bài học cho CLI: L-147 (không `process.exit` ngay sau khi đóng socket trên Windows), và biến môi trường rỗng không được che `.env`.
- **Mọi lane:** `.vscode/tasks.json` / `launch.json` ở gốc repo (mới) — thêm task của mình ở đó, không đổi task của người khác.


### 2026-12-03 08:38 PM · lane I · DX-P1 module drop-in — sửa tệp của lane R / T <!-- [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — chủ chốt 2026-12-03: giữ cổng runAction, sửa lõi cho bảng module -->
- **Lane R cần biết:** `core/actions.ts` gọi `assertModuleEnabled` sau kiểm quyền (chỉ module đã `registerModules`; dùng đệm `core.modules.disabled`); `module-lifecycle.ts` `registerModules` gọi `gateModule`, `resetModules` xoá cả danh sách gác; `db/module-db.ts` cấp `mod_<khoá>_rw` cho `SITE_APP_PARENT_ROLE` + `DB_SET_ROLE` thay chuỗi `ketoan_app`; `module-sdk` thêm `inspectModuleDir` (chỉ thêm xuất). `@bizcity/cli` (S005-ML-3) nên dùng lại `inspectModuleDir` + sổ cài kiểu `modules.lock.json` của app mẫu.
- **Lane T cần biết:** `entity.ts` có `storage.module` + `tableOf` / `onTable` (mọi chỗ đọc / ghi bảng thực thể đi qua đây); `list.ts` có `ListDef.runAs`; `screen.ts` lọc màn / menu của module đã tắt. Thực thể của module chưa nhận `field.ref` (nhãn ref đọc bảng app khác).
- **Câu hỏi mở cho chuẩn (bizcity-platform):** `bizcity_module@1` không có khoảng bản lõi trong manifest ⇒ bước khám không kiểm được tương thích lõi trước khi nạp mã; open-silk chưa có bảng năng lực để kiểm `requires.capabilities`.

### 2026-12-04 06:50 PM · lane T · `core.trace.lookup` (S002-5 = S004-W4-4) — lõi xong, lane I đặt link từ Bàn soi <!-- [2026-12-04 06:50 PM Johnny Chu - Chu Hoàng Anh] S002-5 — lane T bàn giao core.trace.lookup cho Bàn soi (S006-I4-2) -->
- PR: `feat/trace-lookup` (chưa mở). Tệp chung đã chạm: CHANGELOG (khối riêng), hai dòng checklist PHASE-002 / PHASE-004.
- **Lane I cần biết** (S006-I4-2 hết ⛔ khi PR vào `main`):
  - Action `core.trace.lookup`, quyền `documents:read`, đọc, `GET /api/v1/trace`, MCP + trợ lý chỉ đọc. App gắn `mountActions(app, TRACE_ACTIONS)` (`@bizcity/platform/core/trace-lookup`).
  - Input (query): **đúng một** trong `docRef` · `traceId` (32 hex) · `requestId`; tuỳ chọn `depth` (0–10, mặc định 5), `maxNodes` (1–500, mặc định 100). Không có / hai cái ⇒ `VALIDATION_ERROR`; CSDL không có dấu vết nào ⇒ `NOT_FOUND`.
  - Output: `{ query: { by, value }, start: key[], nodes[], edges[{ from, to, role, createdAt }], truncated, truncatedBy: 'depth' | 'nodes' | null, limits }`. Cạnh trỏ theo `key` của nút.
  - Nút: `{ key, docRef, depth, visibility }` + theo `visibility`:
    - `visible`: `type, docNo, date, title, status, statusGroup, orgUnitCode, archived, hasHeader, latestVersion, versions, attachments, deliveries[{ instance, eventId, type, status, attempts, at, business }], receipts[{ instance, eventId, type, state, reason, at, business }]`.
    - `hidden`: `key: 'hidden-<n>'`, `docRef: null`, `label: 'Không xem được'` — không dữ liệu, không duyệt tiếp (Q-DD-4).
    - `external` (CSDL này không giữ): `nextApp { known, instances[{ instance, via: 'inbox' | 'delivery' }], askAny[], note }` ⇒ Bàn soi gọi tiếp `GET /api/v1/trace?docRef=<ref>` ở bản cài `instances[0]` (hoặc lần lượt `askAny` khi `known: false`) bằng vé SSO của người dùng.
  - Link từ Bàn soi: `doc_ref` ⇒ `/api/v1/trace?docRef=…`; trace / request trong nhật ký ⇒ `?traceId=…` / `?requestId=…`.
- Việc kế tiếp của lane T: chờ chủ chọn.

### 2026-12-04 09:48 AM · lane T · màn "Nhập từ tệp" (S005-F8-3) — lõi xong, lane I làm màn <!-- [2026-12-04 09:48 AM Johnny Chu - Chu Hoàng Anh] S005-F8-3 — lane T bàn giao màn Nhập từ tệp cho lane I (web-shell thuộc lane I, Q-P7-1) -->
- PR lõi (đã merge): #278 (nhập từ tệp, ghép cột, xem trước, tệp mẫu) · #276 (danh sách xuất xlsx) · #286 (nhập nền, `import_jobs`, migration 0020). Mockup **chủ duyệt 2026-12-03**: [`docs/ui/NHAP-TU-TEP.md`](../ui/NHAP-TU-TEP.md) (n1…n7, Q-N-1…5 đã chốt, Checklist A là việc của lane I).
- Tệp chung đã chạm: không (bàn giao chỉ ghi ở đây).
- **Lane I cần biết** (mọi action dưới đây `mcp: false`, `ai: 'deny'`; quyền = quyền ghi của thực thể, trừ `core.imports.*` chỉ thấy việc của chính mình):
  - Nút **"Nhập…"** chỉ hiện khi thực thể có `<entity>.import` (metadata màn `import: true`).
  - n1 tệp mẫu: `GET <path>/import-template` ⇒ `{ filename, contentType, content (base64), encoding: 'base64', columns[{ field, label, required }] }`; cột bắt buộc có `*` trong tệp, điền xong nhập lại tự khớp.
  - n1 → n4, tệp ≤ 5 000 dòng: `POST <path>/import` `{ file: { format: 'csv' | 'xlsx', content }, mapping?: { trường: tiêu đề | '' }, dryRun }` (xlsx = base64, csv = chữ UTF-8). Kết quả `{ ok, errors[{ row, field, message }], written, columns[{ field, label, header, source: mapping | auto | none, required }], unmatched[], preview[≤ 20] }`. Có lỗi ⇒ `written: false`, không ghi dòng nào. Gọi chạy thử (`dryRun: true`) ở bước ③, ghi (`dryRun: false`) ở bước ④.
  - n2: thiếu cột bắt buộc / ghép sai ⇒ `VALIDATION_ERROR` có `details.missing` và **`details.headers`** (dòng tiêu đề của tệp) ⇒ đổ vào ô chọn cột, không cần đọc tệp ở trình duyệt.
  - n2 Q-N-1: cách ghép cột đã nhớ ở user meta `bizcity.import.mappings` (json `{ <entityKey>: mapping }`, đọc qua `core.me.meta.*`); lõi tự ghi khi nhập ghi xong hoặc bắt đầu nhập nền.
  - n5 tệp hỏng: `VALIDATION_ERROR` `details.reason` ∈ `not_zip` · `encrypted` · `too_large` · `too_many_rows` · `too_many_cols` (câu đã có cách sửa).
  - n7 tệp **trên 5 000 dòng**: `<path>/import` trả `VALIDATION_ERROR` với `details.background = true` + tên action nhập nền ⇒ màn chuyển sang n7. `POST <path>/import-jobs` `{ file, fileName?, mapping?, autoWrite = true }` ⇒ việc `{ id, status, total, checked, written, error_count, … }`. Trần 200 000 dòng · 50 MB · 200 cột (vượt ⇒ `fix: 'split'`).
  - n7 theo dõi: `GET /api/v1/imports` (của tôi) · `GET /api/v1/imports/:id` (+ 100 lỗi đầu) · `GET /api/v1/imports/:id/errors` (.csv) · `POST …/:id/cancel` · `POST …/:id/write` (khi `autoWrite: false`, chạy thử xong không lỗi). Trạng thái: `queued` · `checking` · `checked` · `writing` · `done` · `failed` · `cancelled`. Mỗi người một việc chạy, việc sau `queued`.
  - Chuông: lõi gửi thông báo trong ứng dụng với `link: /imports/<id>` — **lane I gắn đường này** vào màn (mở lại sheet n7 của việc đó).
  - Danh sách xuất xlsx: `<entity>.export` có `format: 'xlsx'` ⇒ `content` base64 + `encoding: 'base64'` (các dạng khác `utf8`) — nút tải phải giải base64.
- Việc kế tiếp của lane T: chờ chủ chọn (đối chiếu theo vùng · PDF dựng ở máy chủ khi chủ chọn phông · các yêu cầu lõi lane I gửi khi làm màn).

### 2026-12-02 07:12 PM · lane T · màn Kết nối (k1 · k3) + Chủ dữ liệu (c3) — phần lõi <!-- [2026-12-02 07:12 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k1 · k2 · c3 — lane T bàn giao màn Kết nối + Chủ dữ liệu -->
- PR: #214 (`delivery` ở `core.authority.get` / `list`, đã merge) · #217 (`core.sync.peers.list`) · #218 (`core.sync.peers.pause` / `resume`) · #229 (`core.sync.peers.test`) · bizcity-platform #54 (`bizcity_sync@1` 0.1.1-draft, gói thử, đã merge). #217 → #218 → #229 merge theo thứ tự, mỗi PR một lượt `pnpm test` đầy đủ.
- Tệp chung đã chạm: CHANGELOG (khối riêng của #229), `docs/ui/KHUNG-DASHBOARD-CHAN-TRANG.md` (một ô: tên action Thử kết nối), `docs/ui/CHU-DU-LIEU.md` §4 (dòng c3).
- **Lane I cần biết** (mở khoá nút Tạm dừng / Thử kết nối khi #218 / #229 vào `main`):
  - `GET /api/v1/sync/peers` (`sync:manage`): mỗi bản cài một dòng — `instance`, `url` (chỉ tên máy), `sends` / `receives`, `keys[{ keyId, direction, fingerprint }]` + `keysError`, `circuit { state: closed | open | half_open, fails, openUntil }`, `deliveries { pending, retry, dead, oldestPendingAt }`, `lastReceiptAt`, `lastSentAt`, `paused { by, at, reason } | null`, `lane` (7 số đã gộp mặc định).
  - `POST /api/v1/sync/peers/:peer/pause` `{ reason ≥ 3 }` · `…/resume` `{ reason? }`: ghi, cần `Idempotency-Key`, trả `{ peer, paused, changed }`; gọi lại khi đã ở trạng thái đó ⇒ `changed: false`. Bản cài chỉ nhận (không có kênh gửi) ⇒ `NOT_FOUND`.
  - `POST /api/v1/sync/peers/:peer/test`: lỗi kết nối **không** phải lỗi action — luôn 200 `{ ok, stage: ok | key | network | http | receipt, reason, message, httpStatus, latencyMs, receivedAt, eventId }`. Hiện `message` cho người dùng; tô chỗ hỏng theo `stage`. Bên kia đời cũ ⇒ `reason` `SYNC_PEER_NOT_ALLOWED` / `SYNC_SCHEMA_UNSUPPORTED` hoặc `stage: receipt` ⇒ câu "có thể chưa hỗ trợ gói thử". Thử được cả khi đang tạm dừng.
  - **Mọi action hộp thư / kết nối (`core.sync.mailbox.*`, `core.sync.peers.*`) là `mcp: false`, `ai: 'deny'`** — `sync:manage` là quyền rủi ro cao, trợ lý không gọi được (kể cả đọc).
  - `core.authority.get` / `list`: `delivery { kind, eventId, at, state: no_route | sending | retrying | delivered | failed, attempts, lastError, nextAt, deliveredAt }` của thông điệp mới nhất của mình trong lời mời hiện hành.
- **Khác đề xuất Q-K-1 / Q-K-2 (chủ chốt giữ cách đã làm, 2026-12-02):** tạm dừng lưu ở **một** khoá `bizcity.sync.peers_paused` (mảng bản cài, `setting_values` phạm vi đơn vị), ai / lúc nào / lý do lấy từ lịch sử phiên bản; vòng gửi đọc thẳng trong câu nhận việc (không đệm ⇒ mọi tiến trình thấy ngay). Gói thử là phong bì thường với `event.type = "bizcity.sync.ping.sent"`, biên nhận `PingReceipt` `kind: "ping"` (không có `inbox`). Màn không đổi gì vì khuôn trả về giống đề xuất.
- Việc kế tiếp của lane T: chờ chủ chọn (Đối chiếu ngay ở sheet liên kết · S005-F3 `defineScreen` · S005-CC).

### 2026-12-01 12:37 AM · lane I · phát hành 0.7.4 (chủ chỉ đạo)
- PR: nhánh `release/0.7.4` <!-- [2026-12-01 12:37 AM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.7.4 -->.
- Tệp chung đã chạm (của lane R, theo chỉ đạo của chủ): `package.json` (gốc + 6 gói) 0.7.3 → 0.7.4, `bizcity.app.json`, `scoreboard.json` (chỉ số phiên bản), README, `doi-nguon.test.mjs` không đổi.
- Gồm: #150 (state machine tường minh, L-96), #152 (ui-kit), #153 (máy kiểm bảo mật), #149 (test 55006), #156 (L-01 · L-02 · L-11 · L-12).
- **Lane kia cần biết:** không migration mới; hợp đồng chuyển chủ đổi (accept + ownerEpoch); app có thể bỏ đường vòng L-01.
- Việc kế tiếp: open-cake lên 0.7.4 và bỏ `core-reads.ts` phần about / inspect nếu chuyển sang `mountActions` (còn chặn bởi L-05).

### 2026-11-30 11:13 PM · lane R · phát hành 0.7.3 (bảo mật)
- PR: (mở) nhánh `release/0.7.3` <!-- [2026-11-30 11:13 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.7.3 — bàn giao -->.
- Tệp chung đã chạm: `package.json` (gốc + 6 gói) 0.7.2 → 0.7.3, `bizcity.app.json`, `scoreboard.json`, README, `tools/ma-tran-app.mjs` (mốc kiểu làn tgz).
- **Lane kia cần biết:** `@bizcity/platform` ghim `fastify` **5.12.8** (#145) — gói / app nào khai `fastify` riêng phải cùng bản; `kysely` / `zod` giữ nguyên tới 0.8 (PHASE-004 · 50 §4b).
- Việc kế tiếp của lane: tag v0.7.3 + Release; open-cake lên 0.7.3 + `fastify` 5.12.8.

### 2026-11-30 08:26 PM · lane R · phát hành 0.7.2
- PR: (mở) nhánh `release/0.7.2` <!-- [2026-11-30 08:26 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.7.2 — bàn giao -->.
- Tệp chung đã chạm: `package.json` (gốc + 6 gói) 0.7.1 → 0.7.2, `bizcity.app.json`, `scoreboard.json`, README, `docs/scoreboard/troi-ketoan.json` (đã bắt trôi tới open-ketoan `dev` 6acfd6f).
- **Lane kia cần biết:** (1) trình chạy migration nay **chặn trùng số trong một nguồn** (#132) — #126 (lane T) đang dùng 0012 trùng #128 đã merge ⇒ đổi sang 0013; (2) migration lõi mới phải sạch luật **R-SQL** (không vai / quyền kế toán); (3) lane I/T: test catalog không còn "hỏng lúc nạp" do đua vai module (#132).
- Việc kế tiếp của lane: tag v0.7.2 + Release; open-cake lên 0.7.2; đổi nguồn open-ketoan chờ hai dòng CLAIMS (HD, NT-BH-061).

### 2026-11-29 11:39 PM · lane R · phát hành 0.7.1
- PR: (mở) nhánh `release/0.7.1` <!-- [2026-11-29 11:39 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.7.1 — bàn giao -->.
- Tệp chung đã chạm: `package.json` (gốc + 6 gói) 0.7.0 → 0.7.1, `bizcity.app.json`, `scoreboard.json`, README (trạng thái + ví dụ cài), `tools/dong-goi.mjs` (thêm `catalog`).
- **Lane kia cần biết:** (1) lane T: `@bizcity/catalog` nay có trong Release; (2) lane I: `inspect-pack.test.mjs` (#107) tự đăng ký phương án `PERIOD_LOCKED` qua `registerErrorRemedies` — lõi riêng không còn phương án sổ kế toán; test mới cần phương án thì đăng ký như vậy.
- Việc kế tiếp của lane: tag v0.7.1 + Release 6 tgz; open-cake lên 0.7.1; cổng ② nhắc lại trên tgz Release thật; đổi nguồn open-ketoan chờ claim (NT-HT-003, NT-MH-011).

### 2026-11-29 08:28 PM · lane R · S004-W1-12 (nguyên nhân 9 tệp hỏng mới)
- PR: cùng nhánh `feat/s004-w1-10-lan-chay-ketoan` (#77) <!-- [2026-11-29 08:28 PM Johnny Chu - Chu Hoàng Anh] S004-W1-12 — bàn giao -->.
- Tệp chung đã chạm: `ketoan-legacy/index.ts` (thêm `KETOAN_PERMISSIONS`), `tools/doi-nguon/ketoan-0.7.mjs` (đổi import `PERMISSIONS`), `tools/ma-tran-app.mjs` (`DATA_DIR` riêng).
- Số đã giữ / nhả: không.
- **Lane kia cần biết / cần làm:** G-10 **không phải lỗi lõi** (nhật ký JSONL của lần chạy trước + id đơn vị lặp lại khi dựng lại CSDL). G-11: thêm / bớt quyền nền ở `PERMISSIONS` của lõi ⇒ `KETOAN_PERMISSIONS` giữ danh sách 0.1 cho kế toán — không sửa danh sách đó (test chặn quyền nền thiếu).
- Việc kế tiếp của lane: số của lần chạy đủ; #57, #77 chờ merge.

### 2026-11-29 07:12 PM · lane R · S004-W1-10/11 (làn chạy thật open-ketoan + danh sách tệp trỏ nền riêng)
- PR: (mở) nhánh `feat/s004-w1-10-lan-chay-ketoan` <!-- [2026-11-29 07:12 PM Johnny Chu - Chu Hoàng Anh] S004-W1-10 — bàn giao -->.
- Tệp chung đã chạm: `tools/ma-tran-app.mjs` (làn chạy thật open-ketoan), PHASE-004 · 10 §8, · 40 §4.
- Số đã giữ / nhả: không.
- **Lane kia cần biết / cần làm:** chạy thật open-ketoan trên lõi lần đầu: **9 tệp hỏng mới** (40 §4). Ai đổi sổ đăng ký trong bộ nhớ của lõi (G-10) hoặc quyền / phạm vi app (G-11) — báo lane R. Chạy làn: `KETOAN_TEST_DATABASE_URL=postgres://…/ketoan_test node tools/ma-tran-app.mjs --ketoan <repo> --only ketoan --chay-that` (~40 phút; mốc dùng lại).
- Việc kế tiếp của lane: S004-W1-12 (G-10, G-11); #57 chờ merge.

### 2026-12-01 12:07 AM · lane T · SEC-1 máy kiểm bảo mật tĩnh <!-- [2026-12-01 12:07 AM Johnny Chu - Chu Hoàng Anh] SEC-1 — máy kiểm bảo mật tĩnh + chính sách quét -->
- PR: `feat/kiem-bao-mat` (mở). Tệp chung: `package.json` gốc (thêm **một bước** `node tools/kiem-bao-mat.mjs --check` vào `test`), `docs/scoreboard/bao-mat.json` (mới), CHANGELOG khối riêng.
- **Mọi lane cần biết:** `pnpm test` nay đỏ khi có `sql.raw` / HTML thô / action ghi mở MCP chưa khai `ai` MỚI, và luôn đỏ với `eval`, `.query()` ghép chuỗi, chuỗi giống bí mật. Action ghi mới mở MCP: khai `ai: 'propose'` hoặc `ai: 'deny'`.
- **Lane R cần làm (phát hành):** thêm `node tools/kiem-bao-mat.mjs --check --phu-thuoc` vào `release.yml` / `dong-goi`; cân nhắc SBOM + kiểm giấy phép (docs/BAO-MAT.md §2).

### 2026-11-30 11:25 PM · lane T · R-PLAT-6 state machine tường minh + mô hình; sửa L-96 <!-- [2026-11-30 11:25 PM Johnny Chu - Chu Hoàng Anh] R-PLAT-6 — mô hình trạng thái + L-96 (epoch chuyển chủ) -->
- PR: `feat/state-machine-tuong-minh` (mở). Không migration.
- Tệp chung đã chạm: `AGENTS.md` (luật R-PLAT-6), `docs/LOI-DA-GAP.md` (17 dòng lane T + mục kiểm 8–9), `package.json` gốc (thêm **một bước** `node tools/kiem-mo-hinh.mjs` vào `test` — báo lane R), CHANGELOG khối riêng.
- **S002-4 cần biết (L-96):** feed bên phát lấy `meta.owner.epoch` từ `data_authority` của chủ — sau `acceptOwnership` epoch đã được nâng; đừng tự đặt epoch khác. Mô hình giao nhận / sổ nhận của S002-4 nên thêm vào `docs/models/` (ứng viên ở README đó).
- **Lane I cần biết:** màn chuyển chủ có thêm bước ở bản cài chủ mới (`core.authority.accept`) và `activate` cần `ownerEpoch`.

### 2026-11-30 10:59 PM · lane T · S007-T-11 action chuyển chủ + chốt trợ lý ở runAction <!-- [2026-11-30 10:59 PM Johnny Chu - Chu Hoàng Anh] S007-T-11 — action chuyển chủ + chốt trợ lý ở runAction -->
- PR: `feat/s007-t11-action-chuyen-chu` (mở). Không migration. Tệp: `entity/authority.ts` (mới), `core/actions.ts` (một điều kiện), test.
- **Mọi lane cần biết:** từ nay `runAction` từ chối lời gọi có `via` (trợ lý) tới action không khai `expose.mcp: true` hoặc khai `ai: 'deny'`. Action nào muốn trợ lý gọi được phải khai `mcp: true`.
- **Lane I cần biết:** màn chuyển chủ: `core.authority.get` để hiện trạng thái + lịch sử; danh sách ánh xạ tính bằng `proposeMapping` (thuần, `@bizcity/contracts`); gửi cặp đã duyệt vào `core.authority.activate`.

### 2026-11-30 10:36 PM · lane T · L-36 nhãn ref trong danh sách <!-- [2026-11-30 10:36 PM Johnny Chu - Chu Hoàng Anh] L-36 — nhãn cột tham chiếu trong dòng danh sách -->
- PR: `feat/l36-nhan-ref-danh-sach` (mở). Không migration. Tệp: `core/list.ts` (móc `decorate`), `entity/entity.ts`, `entity/screen.ts`, test.
- **Lane I cần biết:** vẽ cột ref bằng `row[col.ref.field]`; `null` ⇒ hiện id hoặc để trống (không gọi `.get` từng dòng).

### 2026-11-30 09:34 PM · lane T · S007-T-11 chuyển chủ dữ liệu <!-- [2026-11-30 09:34 PM Johnny Chu - Chu Hoàng Anh] S007-T-11 — chuyển chủ dữ liệu (S004-DB-4) -->
- PR: `feat/s007-t11-chuyen-chu` (mở). Không migration.
- Tệp chung đã chạm: `packages/platform/src/core/master-data.ts` (thêm `freeze / cancel / activate`), `packages/contracts/src/identity-authority.ts`, vector, CHANGELOG khối riêng.
- **S002-4 cần biết:** bên nhận feed / sổ nhận dùng `decideIncomingChange` sẵn — sau khi kích hoạt, thay đổi mang epoch cũ ⇒ `STALE_EPOCH`. Kích hoạt đòi outbox của trục giao hết (`eventPrefix`).
- **Lane I cần biết:** màn chuyển chủ (đóng băng → bảng ánh xạ từ `proposeMapping` → duyệt → kích hoạt) chưa có action công khai; lane T thêm action khi có màn.

### 2026-11-30 07:30 PM · lane T · S007-T-10 phần 2 sổ nhận đồng bộ (migration 0014) <!-- [2026-11-30 07:30 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 phần 2 — sổ nhận đồng bộ: migration 0014 + syncReceiver -->
- PR: `feat/s007-t10-2-so-nhan` (mở, xếp trên #124). **Migration 0012** (số kế tiếp trống: 0015).
- Tệp chung đã chạm: `packages/platform/db/migrations/0012_*` (mới), `src/db/migrate-ketoan-legacy.ts` (0014 hoãn cho kế toán), `test/nen-tang.test.mjs` (thêm 3 bảng), `docs/phases/CLAIMS.md`, CHANGELOG khối riêng. Không đổi `db/types.ts`.
- **Lane R cần biết:** bản phát hành kế tiếp mang 0014 — ghi vào lưu ý nâng cấp; bộ đo bất biến có thể thêm mục "con trỏ không tiến khi trang lỗi".
- **Lane I cần biết (S007-I-5):** khối Đồng bộ đọc được `sync_cursors` (đã tới đâu, bao nhiêu trang), `sync_inbox.owner_unverified`, `sync_quarantine` (lý do, chưa xử lý) qua `syncReceiver.cursor()` / `.quarantine()`; action đọc công khai sẽ có ở phần 4.

### 2026-11-30 07:59 PM · lane T · HOTFIX-LIST-ID dòng danh sách có id <!-- [2026-11-30 07:59 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-LIST-ID — dòng danh sách có id -->
- PR: `fix/list-tra-id` (mở). Không migration. Tệp: `packages/platform/src/core/list.ts`, test mới.
- **Lane I cần biết:** lỗ hổng 1 ở §9.4 (dòng danh sách thiếu `id`) đã sửa — bỏ skip ca "LỖ HỔNG (lane T)" ở `web-shell/test/app-mau.test.mjs` sau khi PR merge. Lỗ hổng 2 (tiền là số JSON ở list): không phải lỗi — `.get` và `.list` cùng trả số JSON (`decimalFromDb`); đổi sang chuỗi chờ ADR-0009.

### 2026-11-30 07:18 PM · lane T · S007-T-10 phần 1 hợp đồng phía nhận <!-- [2026-11-30 07:18 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 phần 1 — hợp đồng phía nhận bizcity_sync@1 + vector -->
- PR: `feat/s007-t10-1-hop-dong-nhan` (mở). Không migration.
- Tệp chung đã chạm: `packages/contracts/src/index.ts` (xuất `sync`), `docs/phases/CLAIMS.md` (dòng T-10), CHANGELOG khối riêng.
- **Lane I cần biết (S007-I-5):** khối Đồng bộ trên Bàn soi đọc được các quyết định `insert · update · tombstone · skip · quarantine` + lý do, và năm loại lệch của `diffDigest` — sổ nhận (phần 2) sẽ lưu đúng các giá trị này.
- <!-- [2026-11-30 07:28 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 — chủ duyệt meta.owner + ChangeRow.ref vào bizcity_master_data@1 1.2.0 (bizcity-platform #49) --> **bizcity-platform** #49: hợp đồng 1.2.0 đã thêm hai trường (chủ duyệt). Repo nhận: **open-ketoan** · phát `meta.owner` (từ `data_authority`) + `ref {code, as_of}` cho `partners` / `branches` ở `modules/sync`.

### 2026-11-30 08:08 PM · lane T · S005-F1-2c nhãn giá trị enum <!-- [2026-11-30 08:08 PM Johnny Chu - Chu Hoàng Anh] S005-F1-2c — nhãn giá trị enum -->
- PR: `feat/enum-nhan` (mở, xếp trên #122). Không migration.
- **Lane I cần biết (§9.4):** `valueLabels` có ở `form.fields[]`, `list.columns[]`, `list.filters[]` của `core.meta.screens` (PHASE-005 · 40 §2b). Thiếu nhãn ⇒ hiện mã. Gửi lên vẫn là mã.

### 2026-11-30 07:00 PM · lane T · S005-F1-2 field.ref + cờ theo người xem <!-- [2026-11-30 07:00 PM Johnny Chu - Chu Hoàng Anh] S005-F1-2 — field.ref + cờ theo người xem trong metadata màn -->
- PR: `feat/s005-f1-2-ref-co-truong` (mở). Không migration (ref là cột của bảng app).
- Tệp chung đã chạm: CHANGELOG khối riêng. Không chạm `packages/web-shell` (của lane I).
- **Lane I cần biết (S007-V-2):** `form.fields[]` có thêm `kind: 'ref'` + `ref {entity, list, get, value, display}`, `scale`, `masked`, `readOnly` — hợp đồng PHASE-005 · 40 §2b. Bộ vẽ hiện tại gặp `kind: 'ref'` lạ thì cần nhánh mới (ô chọn gọi `ref.list`).

### 2026-11-30 06:53 PM · lane T · BRAND sơ đồ ba trụ cột trên README <!-- [2026-11-30 06:53 PM Johnny Chu - Chu Hoàng Anh] BRAND — sơ đồ ba trụ cột → OpenSilk vào README -->
- PR: `docs/readme-so-do-ba-tru` (chủ yêu cầu trực tiếp). Không đổi mã.
- Tệp chung đã chạm: `README.md` (thêm một khối ảnh dưới khẩu hiệu), CHANGELOG khối riêng. Tệp mới: `docs/brand/opensilk-ba-tru-cot.svg`.
- **Lane R cần biết (S007-A-2):** sơ đồ đã viết liền **OpenSilk**; khi đổi chữ "Open Silk" ⇒ "OpenSilk" ở README / BRAND thì giữ nguyên khối ảnh này, và thêm sơ đồ vào BRAND.md như tài sản thương hiệu.

### 2026-11-30 06:02 PM · lane T · S007-T-6 định danh + chủ dữ liệu <!-- [2026-11-30 06:02 PM Johnny Chu - Chu Hoàng Anh] S007-T-6 — ma trận định danh + chủ dữ liệu, vector chung -->
- PR: `feat/s007-t6-dinh-danh-chu` (mở). Không migration.
- Tệp chung đã chạm: `packages/contracts/src/index.ts` (xuất `identity-authority`), `packages/platform/src/core/master-data.ts` (`assertWritable` dùng `decideLocalWrite`), CHANGELOG khối riêng.
- **Mọi lane cần biết:** luật "ai được ghi / bản chiếu nhận gì / mã + ngày ra bản ghi nào" nay ở **một** chỗ (`@bizcity/contracts`) + vector chung. Sổ nhận, feed, chuyển chủ (T-10, T-11) và app không viết luật thứ hai.
- Repo nhận: **open-ketoan, open-cake, open-kiot** · việc: chạy `identity-authority.vectors.json` trên hiện thực PHP / SQL khi nối đồng bộ (như `ulid.vectors.json`).

### 2026-11-30 06:16 PM · lane T · S007-A-5 máy kiểm liên kết <!-- [2026-11-30 06:16 PM Johnny Chu - Chu Hoàng Anh] S007-A-5 — máy kiểm liên kết trong pnpm test -->
- PR: `feat/s007-a5-kiem-lien-ket` (mở). Không migration.
- Tệp chung đã chạm: `package.json` gốc (thêm **một bước** `node tools/kiem-lien-ket.mjs` vào `test` — không đổi phiên bản; báo lane R), README của `contracts` và `platform`, CHANGELOG khối riêng.
- **Mọi lane cần biết:** `pnpm test` nay đỏ khi tài liệu có link tương đối gãy. Đích ở repo khác ⇒ ghi tên repo + mục, không link tương đối.

### 2026-11-30 12:33 PM · lane T · S007-T-8 bộ test âm một đường action <!-- [2026-11-30 12:33 PM Johnny Chu - Chu Hoàng Anh] S007-T-8 — bộ test âm một đường action -->
- PR: `test/s007-t8-action-am` (#111, mở). Test + một dòng mã chạy ở `core/actions.ts` (so người gọi khi phát lại). Không migration.
- **Mọi lane cần biết** <!-- [2026-11-30 05:12 PM Johnny Chu - Chu Hoàng Anh] S007-T-8 — khác người gọi ⇒ IDEMPOTENCY_CONFLICT -->: gửi lặp `Idempotency-Key` mà khác người gọi lần đầu ⇒ `409 IDEMPOTENCY_CONFLICT` (chủ chốt 2026-11-30). Phạm vi khoá vẫn (đơn vị, action, khoá).
- Repo nhận: **bizcity-platform** · việc: `BIZCITY-ACTION-v1.md` §5 / §8 ghi thêm "gửi lặp khác người gọi lần đầu ⇒ `IDEMPOTENCY_CONFLICT`" (phạm vi khoá không đổi). PR: `test/s007-t8-action-am` (mở).

### 2026-11-29 11:37 PM · lane T · R-MONEY-11 đối soát chứng từ đã ghi <!-- [2026-11-29 11:37 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-11 §3b luật 3 — đối soát chứng từ đã ghi ⇒ việc cần sửa + dòng Hoạt động -->
- PR: `feat/r-money-11c-doi-soat` (mở, xếp trên #104). Không migration, không bảng mới.
- Tệp chung đã chạm: `packages/module-sdk/src/index.ts` (thêm `registerDocumentLines`, `DocumentLinesProvider`), CHANGELOG khối riêng.
- **App cần biết:** muốn lõi đối soát được loại chứng từ của mình, gọi `registerDocumentLines('<module>.<loại>', (tx, tenantId, docRefs) => Map<docRef, MoneyLine[]>)` lúc nạp module.

### 2026-11-29 06:36 PM · lane T · S005-F7-3 quy tắc thông báo + kênh + chuông <!-- [2026-11-29 06:36 PM Johnny Chu - Chu Hoàng Anh] S005-F7-3 — defineNotificationRule + kênh ngoài + chuông, migration 0011 -->
- PR: `feat/s005-f7-3-quy-tac-thong-bao` (mở), tạo từ `origin/main` sau #71.
- Tệp chung đã chạm:
  - migration **0011** (giữ ở CLAIMS);
  - `migrate-ketoan-legacy.ts` thêm dòng `0011` = "chờ" (T-2);
  - `nen-tang.test.mjs` thêm 0011 + hai bảng;
  - `module-sdk/src/index.ts` thêm xuất `defineNotificationRule`, `registerNotificationChannel`;
  - `docs/scoreboard/dx.json` TP-27 D1 ⇒ D2 (DX.md sinh lại);
  - CHANGELOG khối riêng.
- Số đã giữ: migration 0011. Trống kế tiếp: 0012.
- Kiểm: `pnpm test` có CSDL (số ở PR).
- Lane kia cần biết:
  - bốn action mới `core.notify.mine / read / prefs / prefs-set` (REST `/api/v1/notifications…`, MCP) cần đưa vào `mountActions` của app;
  - quy tắc đăng ký như subscriber: `subscribers: [...defineNotificationRule({…})]`;
  - kênh ngoài cần app cấp bộ gửi (`registerNotificationChannel({ channel, configured, send })`), bộ gửi phải chống trùng theo `idempotencyKey`. Không có bộ gửi ⇒ ghi `skipped`, không lỗi.
- Việc kế tiếp của lane T: S005-CC-4 (vector hợp đồng với feed kế toán — cần mẫu từ lane R), che trường nhạy cảm (TP-17), hoặc F8 / F9.

### 2026-11-29 10:04 PM · lane T · R-MONEY-7…13 bảo toàn số <!-- [2026-11-29 10:04 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-7…13 — bảy nguyên tắc bảo toàn số (chủ chốt) -->
- PR: `docs/r-money-bao-toan-so` (mở). Chỉ tài liệu.
- **Mọi lane cần biết:** luật mới áp cho mọi mã tính tiền / số lượng ở lõi và app: không `Math.round` / `toFixed` / `parseFloat` / `::float8` trên tiền; làm tròn bằng `roundMoney`; chia bằng `allocate`; đọc numeric bằng `decimalFromDb`. Máy kiểm tĩnh sẽ vào `pnpm test` (việc 2 của docs/R-MONEY.md §4).
- Repo nhận: open-ketoan · việc: bảng tóm tắt + phần việc riêng của kế toán ở PHASE-030 · 18 (PR tài liệu riêng ở repo đó).

### 2026-11-29 09:54 PM · lane T · R-MONEY kiểm số thập phân + ADR-0009 <!-- [2026-11-29 09:54 PM Johnny Chu - Chu Hoàng Anh] R-MONEY — kiểm số thập phân vào / ra; ADR-0009 đề xuất -->
- PR: `feat/tien-chuoi-thap-phan` (mở). Không migration.
- Tệp chung đã chạm: `packages/contracts/src/index.ts` (một dòng `export *`), `entity.ts` (thêm `FieldDef.scale`), ADR README, CHANGELOG khối riêng.
- Số đã giữ: ADR-0009.
- **Lane kia cần biết:** đầu vào số / tiền sai trước đây bị nhận âm thầm, nay bị từ chối có tên trường. App nào gửi ô trống cho số bắt buộc sẽ nhận lỗi thay vì 0. Hàm `checkDecimal` / `decimalFromDb` dùng chung được cho action viết tay.
- Việc kế tiếp của lane T: sổ kiểu trường + khe chèn, interceptor lệnh (sau Task Router của lane A / R).

### 2026-11-29 09:38 PM · lane T · BRAND đổi tên repo open-core → open-silk <!-- [2026-11-29 09:38 PM Johnny Chu - Chu Hoàng Anh] BRAND — chủ duyệt đổi tên repo -->
- PR: `chore/doi-ten-repo-open-silk` (mở). Repo GitHub đã đổi tên (chủ duyệt); tên cũ tự chuyển hướng, link tải bản phát hành cũ 301 tới tên mới.
- Tệp chung đã chạm: `repository.url` trong sáu `packages/*/package.json` + mô tả `package.json` gốc (của lane R — **không đổi phiên bản**), `tools/dong-goi.mjs`, `tools/doi-nguon/ketoan-0.7.mjs` + test, `.github/workflows/release.yml` (chỉ tiêu đề bản phát hành), `bizcity.app.json` (`repo` + tên hiển thị; **`id` giữ `open-core`**), README, AGENTS, BRAND, ECOSYSTEM, FOUNDATION, mục lục phase.
- **Mọi lane cần làm:** trỏ remote sang tên mới trong thư mục của mình: `git remote set-url origin https://github.com/hoanganh8389/open-silk.git` (tên cũ vẫn chạy nhờ chuyển hướng, đổi để tránh nhầm). Không cần đổi tên thư mục cục bộ.
- **Repo app** (open-cake, open-ketoan): link `.tgz` cũ vẫn chạy; đổi sang `open-silk` khi nâng bản lõi kế tiếp. Repo nhận: open-cake, open-ketoan · việc đề xuất: đổi URL cài lõi.
- Mã định danh app `open-core` (bảng điểm, `requires`) **không đổi** — là hợp đồng.

### 2026-11-29 10:50 PM · lane T · R-MONEY-11 bất biến tiền truy được <!-- [2026-11-29 10:50 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-11 — bất biến tiền truy được; trục chứng từ chặn ghi khi Σ dòng ≠ tổng -->
- PR: `feat/r-money-11-bat-bien-chung-tu` (mở). Không migration.
- Tệp chung đã chạm: `document-spine.ts` (thêm tuỳ chọn `lines`, không đổi hành vi khi không truyền), `module-sdk/src/index.ts` (thêm xuất), `contracts/src/decimal.ts` (đếm số lẻ như người gõ), CHANGELOG khối riêng.
- **Mọi lane / app cần biết:** action ghi chứng từ có dòng tiền nên truyền `lines` cho `ctx.documents.create / update` (hoặc gọi `assertLinesTotal` / `assertBalanced` từ module-sdk) để lỗi lệch tổng chặn ngay và chỉ đúng chứng từ + dòng. Đầu vào `"1.000"` / `"12.500"` cho tiền nay bị từ chối có gợi ý.
- Repo nhận: open-ketoan · việc: dùng `assertBalanced` cho kiểm Nợ = Có ở cửa ghi sổ khi lên lõi (R-FLOW).

### 2026-11-29 11:17 PM · lane T · R-MONEY-8 máy kiểm tĩnh tiền <!-- [2026-11-29 11:17 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-8 — máy kiểm tĩnh tools/kiem-tien.mjs (cùng heuristic SC-STD-5 của open-ketoan) -->
- PR: `feat/r-money-8-kiem-tien` (mở). Không migration.
- Tệp chung đã chạm: `package.json` gốc (thêm **một bước** `node tools/kiem-tien.mjs --check` vào `test` — không đổi phiên bản), `docs/scoreboard/tien.json` (mới), CHANGELOG khối riêng.
- **Mọi lane cần biết:** `pnpm test` nay đỏ khi có chỗ MỚI làm tròn / chia / đọc / ép tiền bằng số thực. Sửa theo câu gợi ý của máy kiểm; chỉ bỏ qua bằng chú thích có lý do.
- Repo nhận: **open-cake** · việc: 3 chỗ đo được (`apps/api/src/orders/service.ts:67` thành tiền dòng, `:205` tổng đơn, `packages/contracts/src/catalog/standard.ts:36` kiểm số lẻ) ⇒ `roundMoney` / cộng bằng số nguyên / `checkDecimal`.
- Repo nhận: **open-ketoan** · việc: SC-STD-5 (`tests/conformance/checks/module/money.check.mjs`) khớp nhầm "TICKET" vì `ck[A-Z_]` — đề xuất `\bck[A-Z_]`; cân nhắc thêm hai mẫu R-MONEY-8 (`parseFloat`, ép SQL số thực).

### 2026-11-29 08:44 PM · lane T · BRAND token màu <!-- [2026-11-29 08:44 PM Johnny Chu - Chu Hoàng Anh] BRAND — thêm --brand / --brand-ink, giữ --primary xanh -->
- PR: `feat/brand-token-mau` (mở). Chỉ `docs/ui/mockup-src/tokens.css` + tài liệu.
- **Lane kia / open-cake cần làm:** thêm `--brand: #E6040E`, `--brand-ink: #13171A` vào token gốc `packages/ui-kit` của open-cake khi lên bản lõi kế tiếp; **không** đổi `--primary` (vẫn xanh). Luật dùng: docs/BRAND.md §2.

### 2026-11-29 08:14 PM · lane T · BRAND tên sản phẩm Open Silk <!-- [2026-11-29 08:14 PM Johnny Chu - Chu Hoàng Anh] BRAND — Open Silk: sợi chỉ đỏ của dữ liệu doanh nghiệp (docs/BRAND.md) -->
- PR: `docs/brand-open-silk` (mở). Chỉ tài liệu + mô tả gói; không đổi mã, không đổi tên repo / gói.
- **Lane kia cần biết:** trong câu văn gọi sản phẩm là **Open Silk** (không "Open-Core", "Bizcity Core"); tên repo `open-core`, gói `@bizcity/*`, khoá app `open-core` giữ nguyên. Nhật ký cũ không sửa. Chuẩn: [docs/BRAND.md](../BRAND.md).

### 2026-11-29 08:01 PM · lane T · S005-F4-2 che trường nhạy cảm của phần mở rộng <!-- [2026-11-29 08:01 PM Johnny Chu - Chu Hoàng Anh] S005-F4-2 — che trường sensitive của phần mở rộng (TP-17) -->
- PR: `feat/s005-f4-2-che-mo-rong` (mở), tạo từ `origin/main` sau #75. Tệp chung: `entity.ts`, CHANGELOG. Không có migration.
- Lane kia cần biết: trường mở rộng có `sensitive` thì `<app>.<thực-thể>-ext.get` trả giá trị che cho người thiếu quyền; `.set` trường đó ⇒ `FORBIDDEN`.
- Việc kế tiếp của lane T: CC-4 (cần mẫu feed kế toán từ lane R), F8 / F9.

### 2026-11-29 06:54 PM · lane T · S005-F4-1 che trường nhạy cảm <!-- [2026-11-29 06:54 PM Johnny Chu - Chu Hoàng Anh] S005-F4-1 — che trường sensitive (TP-17) -->
- PR: `feat/s005-f4-che-nhay-cam` (mở), tạo từ `origin/main` sau #74.
- Tệp chung đã chạm: `entity.ts` (thêm `FieldDef.sensitive`); `docs/scoreboard/dx.json` TP-17 D1 ⇒ D2; CHANGELOG khối riêng. Không có migration.
- Lane kia cần biết: thực thể khai `sensitive` sẽ trả giá trị che cho người thiếu quyền ở `get` / `list` / `export`; giao diện đừng cho sửa ô đã che (ghi sẽ bị `FORBIDDEN`).
- Việc kế tiếp của lane T: che cho trường mở rộng + chứng từ, CC-4 (cần mẫu từ lane R), F8 / F9.

### 2026-11-29 04:05 PM · lane R · S004-W1-8/9 (migration mặc định + codemod đủ điểm vào)
- PR: (mở) nhánh `feat/s004-w1-8-migration-mac-dinh` <!-- [2026-11-29 04:05 PM Johnny Chu - Chu Hoàng Anh] S004-W1-8/9 — bàn giao -->.
- Tệp chung đã chạm: `platform/src/db/migrate.ts` (thêm `registerMigrationDefaults`, `resetMigrationDefaults`, hook `deferred` — không đổi chữ ký cũ), `db/migrate-ketoan-legacy.ts`, `ketoan-legacy/index.ts`, `tools/doi-nguon/ketoan-0.7.mjs`.
- Số đã giữ / nhả: không (không migration mới).
- **Lane kia cần biết / cần làm:** migration lõi mới của lane T vẫn phải có mục trong `CORE_COVERED_BY_KETOAN` (test chặn). Viết "chờ …" ⇒ **hoãn** (không ghi sổ, chạy được sau); viết lý do khác ⇒ **ghi sổ vĩnh viễn, không chạy**. Mặc định nên là "chờ".
- Việc kế tiếp của lane: gắn tag v0.7.0 + Release 5 tgz → sửa #57 (G-3) → W1-10.
### 2026-11-29 03:53 PM · lane T · S005-CC-3 cây đơn vị, kho, đối tác
- PR: `feat/s005-cc-3-don-vi-kho-doi-tac` (mở), **chồng trên #60** (CC-2, chồng #58) — merge #58 → #60 → PR này.
- Tệp chung đã chạm: CHANGELOG khối riêng. Không có migration lõi, không đổi `package.json`.
- Số đã giữ: migration gói 0900 (nguồn nền `catalog-core`), 0931, 0941, 0951. Migration lõi trống kế tiếp vẫn là 0011.
- Kiểm: `pnpm test` có CSDL (số ở PR).
- **Lane kia cần biết:** `catalogMigrationSources` / `catalogModule().sources` nay luôn có nguồn `catalog-core` đứng đầu. Trục khoá bằng mã dùng `uid` ULID (xem câu hỏi ở §6).
- Việc kế tiếp của lane T: S005-CC-4 (vector hợp đồng với feed kế toán — cần mẫu từ lane R) hoặc S005-F7-3.

### 2026-11-29 03:44 PM · lane T · S005-CC-2 mặt hàng + ĐVT quy đổi
- PR: `feat/s005-cc-2-mat-hang-dvt` (mở), **chồng trên #58** (CC-1) — merge #58 trước.
- Tệp chung đã chạm: CHANGELOG khối riêng; `pnpm-lock.yaml` (gói catalog thêm `@bizcity/contracts`). Không có migration lõi.
- Số đã giữ: migration gói 0911, 0921 (dải 09xx đã giữ ở CC-1). Migration lõi trống kế tiếp vẫn là 0011.
- Kiểm: `pnpm test` có CSDL (số ở PR).
- **Lane kia cần biết:** đổi phụ thuộc so với 35 §4 bản đầu — `uom` cần `item` (ĐVT đi theo mặt hàng như `product_units` của kế toán). Trục chủ dữ liệu của ĐVT là `item`. Vector hợp đồng với feed kế toán (CC-4) sẽ cần mẫu `product_units` thật từ lane R.
- Việc kế tiếp của lane T: S005-CC-3 (cây đơn vị, kho, đối tác) hoặc S005-F7-3.

### 2026-11-29 03:35 PM · lane T · S005-CC-1 gói `@bizcity/catalog`
- PR: `feat/s005-cc-1-khung-danh-muc` (mở), từ `origin/main` sau #54.
- Tệp chung đã chạm: `package.json` gốc (build thêm `@bizcity/catalog` sau `module-sdk`; test thêm `packages/catalog/test/*.test.mjs`), `pnpm-lock.yaml`, CHANGELOG khối riêng. Không có migration lõi.
- Số đã giữ: dải migration **09xx** của gói catalog (ở CLAIMS). Migration lõi trống kế tiếp vẫn là 0011.
- Kiểm: `pnpm test` có CSDL (số ở PR).
- **Lane kia cần biết:** khác gợi ý ở mục ML-1 (`modules: { 'catalog-uom': '^1' }`), gói là **một module `catalog`** gồm module con, vì khoá thực thể phải dạng `catalog.<tên>` (CSDL lõi 0008 / 0009) mà `module-sdk` buộc tiền tố khoá module. App phụ thuộc thì khai `requires.modules: { catalog: '~0.6' }`; chọn module con bằng `catalogModule({ instance, parts })`. Lý do đầy đủ ở PHASE-005 · 35 §4.
- Quyền `catalog:read` / `catalog:write` trong gói có dòng `ranh-gioi: bỏ qua R-VAI — …` (quyền danh mục trung lập, không phải vai kế toán). Yêu cầu ở §6.
- Việc kế tiếp của lane T: S005-CC-2 (`uom` theo khuôn `product_units` của kế toán + `item`) hoặc S005-F7-3.

### 2026-11-29 03:28 PM · lane R · S005-ML-2 (chạy vòng đời module)
- PR: (mở) nhánh `feat/s005-ml-2-vong-doi` <!-- [2026-11-29 03:28 PM Johnny Chu - Chu Hoàng Anh] S005-ML-2 — bàn giao -->.
- Tệp chung đã chạm: mới `platform/src/core/module-plan.ts` (semver, `planModules`, `dependentsOf`, kiểu vòng đời — **dời từ module-sdk**, module-sdk xuất lại, tên không đổi) và `platform/src/core/module-lifecycle.ts`; không sửa `module-registry.ts`.
- Số đã giữ / nhả: không (không migration mới — dùng `module_registry`, `tenant_modules`, `schema_migrations` có sẵn).
- Kiểm: `pnpm test` có CSDL 149 / 149 · `--strict` ĐẠT.
- **Lane kia cần biết / cần làm:** gói `@bizcity/catalog` (S005-CC-1): app gọi `registerModules([...])` lúc khởi động, cài bằng `installModules(mods, { by, ... })` — mỗi module **phải** khai `dir` (thư mục mã, để băm khớp `decideLoad`) hoặc app truyền `hashOf`; migration của module chạy trong schema `mod_<khoá>` (bảng phải có `tenant_id` + RLS + FORCE + chính sách — thiếu ⇒ không cài) <!-- [2026-11-29 04:22 PM Johnny Chu - Chu Hoàng Anh] S005-ML-2 (G-3) -->. Màn Phân hệ: web-shell vẽ từ `GET /api/v1/modules` (`core.module.list`), nút bật / tắt gọi `core.module.enable / disable` (quyền `settings:write`, có lý do).
- Việc kế tiếp của lane: ML-3 (`@bizcity/cli`: `module install / enable / list`, `doctor`) — sau khi phát hành 0.7.0 (#55).

### 2026-11-29 03:15 PM · lane R · phát hành 0.7.0
- PR: (mở) nhánh `release/0.7.0` <!-- [2026-11-29 03:15 PM Johnny Chu - Chu Hoàng Anh] S004-W2-6 — phát hành 0.7.0 -->.
- Tệp chung đã chạm: `package.json` (gốc + 5 gói) **0.6.0 → 0.7.0**, `bizcity.app.json`, `docs/scoreboard/scoreboard.json` (+ SCOREBOARD.md sinh lại), README dòng trạng thái, CHANGELOG mục `[0.7.0]` + lưu ý nâng cấp.
- Gồm: migration 0006…0009 (0007–0009 của lane T, ghi trong lưu ý nâng cấp), `@bizcity/web-shell` (lane T) đóng gói cùng; bộ đo bất biến thêm **W-6** (`entity_field_values` rỗng) và **W-7** (`entity_activities` rỗng) sau nâng cấp open-ketoan.
- Kiểm: `pnpm test` có CSDL 143 / 143 (một lần chạy có một tệp hỏng lúc nạp — `entity-extend`, chạy lại đạt; cùng kiểu với `actions-runtime` lần trước — đang theo dõi, xem PR) · `dong-goi 0.7.0` ra đủ 5 tgz, phụ thuộc `@bizcity/*` trỏ URL cùng bản, `package.json` trả nguyên.
- **Lane kia cần biết / cần làm:** sau tag v0.7.0, gói lõi các app cài là bản này; thay đổi mới của lane T đi theo bản phát hành kế tiếp (0.8). Migration mới từ giờ ghi "chờ" như cũ (T-2).
- Việc kế tiếp của lane: tag + Release + open-cake lên 0.7.0; S005-ML-2 (chạy hook vòng đời khi cài / bật + màn Phân hệ); S004-W2-8 phần 2 ở 0.8.

### 2026-11-29 03:13 PM · lane T · S005-F7-2 việc có hạn + @nhắc + Việc của tôi
- PR: `feat/s005-f7-2-viec-thong-bao` (mở), tạo từ `origin/main` sau #52.
- Tệp chung đã chạm:
  - migration **0010** (giữ ở CLAIMS);
  - `migrate-ketoan-legacy.ts` thêm dòng `0010` = "chờ" (T-2);
  - `nen-tang.test.mjs` thêm 0010 + `entity_tasks`;
  - `entity.ts` + `document-screen.ts`: ghi chú gọi `notifyMentions`;
  - CHANGELOG khối riêng.
- Số đã giữ: migration 0010. Trống kế tiếp: 0011.
- Kiểm: `pnpm test` có CSDL (số ở PR).
- Lane kia cần biết: bốn action mới `core.task.create / complete / mine / of` (REST `/api/v1/tasks…`, MCP) cần đưa vào `mountActions` của app; người được giao / người được @nhắc phải là `users` đang hoạt động của cùng đơn vị. Cú pháp nhắc: `@user:<id>`.
- Việc kế tiếp của lane T: S005-F7-3 (quy tắc thông báo + kênh) hoặc S005-CC (Common Catalog, khi #50 merge).

### 2026-11-29 02:48 PM · lane T · S005-F7-1 hoạt động trên mọi thực thể
- PR: `feat/s005-f7-1-hoat-dong` (mở), **chồng trên #51** (F3-3, cùng sửa màn chi tiết) — merge #51 trước.
- Tệp chung đã chạm:
  - migration **0009** (giữ ở CLAIMS);
  - `migrate-ketoan-legacy.ts` thêm dòng `0009` = "chờ" (T-2);
  - `nen-tang.test.mjs` thêm 0009 + `entity_activities`;
  - CHANGELOG khối riêng.
- Số đã giữ: migration 0009. Trống kế tiếp: 0010.
- Kiểm: `pnpm test` có CSDL (số ở PR).
- Lane kia cần biết: mọi `defineEntity` nay có thêm hai action `<key>.activities` / `<key>.note` (kể cả lớp `master`, vì ghi chú không đổi dữ liệu thực thể). App đưa vào `mountActions` như các action sinh khác.
- Việc kế tiếp của lane T: S005-F7-2 (quy tắc thông báo + kênh) hoặc S005-CC (Common Catalog, dựa trên `@bizcity/module-sdk` của #50 khi merge).

### 2026-11-29 02:43 PM · lane T · S005-F3-3 màn chứng từ
- PR: `feat/s005-f3-3-man-chung-tu` (mở). #47 (web-shell) đã merge @ `408b5a0`.
- Tệp chung đã chạm: không. Ba action mới `core.document.detail` / `.transition` / `.note` ở `src/entity/document-screen.ts`. App tự đưa vào `mountActions`; lõi không tự gắn route.
- **Lane kia cần biết:**
  - `core.document.transition` chuyển trạng thái **mọi** loại quản lý qua `workflow.plan` (quyền từng bước + tách nhiệm + lý do), không giới hạn theo module như `ctx.documents.transition`.
  - Quyền vẫn do workflow quyết; RLS giữ đơn vị.
  - Nếu lane R muốn giới hạn theo module, báo ở §6.
- Việc kế tiếp của lane T: S005-F7-1 (hoạt động cho mọi thực thể) hoặc S005-CC (Common Catalog).

### 2026-11-29 02:28 PM · lane R · S005-ML-1 (@bizcity/module-sdk + defineModule mở rộng)
- PR: (mở) nhánh `feat/s005-ml-1-module-sdk` (từ `main`).
- Tệp chung đã chạm: gói mới `packages/module-sdk` (rút từ open-ketoan @ 0237a4d — đường A, R-CORE-10); `package.json` build thêm gói; không sửa `platform` / `contracts`.
- Số đã giữ / nhả: không.
- Kiểm: `pnpm test` có CSDL 132 / 132 · `kiem-ranh-gioi --strict` ĐẠT (`--strict` bắt `LedgerQuery` xuất lại ⇒ bỏ khỏi mặt tiền; đo: không module open-ketoan nào lấy từ module-sdk) · `kiem-khung` 4 gói ĐẠT.
- **Lane kia cần biết / cần làm:** S005-CC-1 dùng được `defineModule({ manifest, requires: { core: '^0.7', modules: { 'catalog-uom': '^1' } }, entities, screens, settings, permissions, migrations, lifecycle })` và `planModules(mods)` để có thứ tự cài; chạy hook vòng đời ở runtime là ML-2 (lane R).
- Việc kế tiếp của lane: phát hành 0.7.0 khi #45 / #48 / PR này vào main; ML-2 (runtime cài / bật + màn Phân hệ).

### 2026-11-29 02:14 PM · lane R · S004-W2-8 phần 1 (@bizcity/accounting-contracts)
- PR: (mở) nhánh `feat/s004-w2-8-accounting-contracts`, chồng S004-W2-6b (#45).
- **Tệp chung đã chạm (contracts — lane T cần biết):** `catalog-hint.ts` — `CATALOG_HINTS` / `CATALOG_HINT_EXAMPLES` **rỗng khi chỉ có lõi**, đầy khi gói kế toán được nạp (cùng đối tượng); `legal-basis.ts` — còn kiểu `LegalBasis` + sổ, `basisOf` trả `key: string`; `LEGAL_BASES` / `FINDING_BASIS` / `BasisKey` chỉ còn ở gói kế toán; `findings.ts` — `FINDINGS_LIBRARY` dựng lại khi `registerFindingsData(...)`; `index.ts` — bỏ `export *` 6 tệp đã dời. Gói mới `packages/accounting-contracts`; `package.json` build thêm gói này.
- Số đã giữ / nhả: không.
- Kiểm: mốc trước tách 109 / 65 / 56 / 109 trùng đúng sau khi nạp gói kế toán · `pnpm test` có CSDL 113 / 113 · `kiem-ranh-gioi --strict` 78 (9 mục chuyển tiếp) · `dong-goi` ra thêm `bizcity-accounting-contracts-<bản>.tgz` · ma trận: xem PR.
- **Lane kia cần biết / cần làm:** mã lane T **không** dựa vào luật nhắc / mã đầu vào / căn cứ kế toán có sẵn trong contracts — app cần thì nạp gói nội dung của nó; lõi muốn thêm nhóm phát hiện dùng `registerFindingsData`. Lõi import `@bizcity/accounting-contracts` ⇒ `--strict` chặn (R-IMPORT).
- Việc kế tiếp của lane: phát hành 0.7.0 (lõi + `@bizcity/accounting-contracts`), rồi S005-ML-1 (`defineModule` + `requires.modules`).

### 2026-11-29 02:12 PM · lane T · S005-F3-2 @bizcity/web-shell
- PR: `feat/s005-f3-2-web-shell` (mở). #46 (F3-1) đã merge @ `2e49b2b`.
- **Tệp chung đã chạm — lane R cần biết:**
  - `package.json` gốc: `build` thêm `pnpm --filter @bizcity/web-shell run build`; `test` thêm glob `packages/web-shell/test/*.test.mjs`. Không đổi phiên bản.
  - **Gói mới `packages/web-shell` phiên bản 0.6.0** (R-CORE-1) — lane R đưa vào `dong-goi` / bản phát hành kế tiếp.
  - `pnpm-lock.yaml` thêm react / react-dom / @types (dev, cài offline từ kho có sẵn).
  - Phụ thuộc mới có **ADR-0005** (R-PLAT-5).
- Số đã giữ: ADR-0005.
- Kiểm: `pnpm test` có CSDL (số ở PR).
- Việc kế tiếp của lane T: S005-F3-3 (khối Hoạt động + chuỗi chứng từ + nút workflow) hoặc màn cho thực thể lớp `document`.

### 2026-11-29 02:01 PM · lane T · S005-F3-1 defineScreen phía máy chủ
- PR: `feat/s005-f3-1-define-screen` (mở). #44 (F1-3, migration 0008) đã merge @ `c808112`.
- Tệp chung đã chạm: không (`src/entity/screen.ts` mới, test, tài liệu lane T, CHANGELOG khối riêng).
- Kiểm: `pnpm test` có CSDL (số ở PR).
- Lane kia cần biết: `registerScreens` của lõi giờ là bí danh của `defineScreen` (Q-P5-7). Khi claim NT-HT-003 trả, open-ketoan chuyển màn sang khai báo này thay vì dời `registerScreens` cũ lên lõi.
- Việc kế tiếp của lane T: S005-F3-2 — `@bizcity/web-shell` vẽ từ metadata. Gói mới: cần thống nhất với lane R về `package.json` / phiên bản (R-CORE-1) trước khi tạo.

### 2026-11-29 10:14 AM · lane T · S005-F1-3 giá trị trường mở rộng
- PR: `feat/s005-f1-3-gia-tri-mo-rong` (mở). #41 (ADR-0002) và #42 (F1-2) đã merge.
- Tệp chung đã chạm:
  - migration **0008** (giữ ở CLAIMS);
  - `migrate-ketoan-legacy.ts` thêm dòng `0008` = "chờ" (T-2);
  - `nen-tang.test.mjs` thêm 0008 + `entity_field_values`;
  - CHANGELOG khối riêng.
- Số đã giữ: migration 0008. Số trống kế tiếp: 0009.
- Kiểm: `pnpm test` có CSDL (số ở PR).
- **Repo nhận: open-cake · việc đề xuất:**
  - dời `entity_meta` (0103) sang `entity_field_values` của lõi theo expand → backfill → so khớp → chuyển → bỏ (NC-008 ADR-P7);
  - khoá `cake.item.*` / `cake.contact.*` thành trường đăng ký bằng `extendEntity`;
  - **không** đổi `0103_flex.sql` đã phát hành.
  - Cần chủ mở claim ở open-cake.
- Lane kia cần biết: không có gì chặn. Khi cắt 0.7.0, ghi chú nâng cấp có thêm 0008 = bảng mới rỗng (bộ đo bất biến coi là danh sách trắng).
- Việc kế tiếp của lane T: S005-F3 (`defineScreen` + metadata màn) hoặc S005-CC (Common Catalog) — chờ chủ chọn thứ tự.

### 2026-11-29 10:00 AM · lane T · S005-F1-2 mở rộng thực thể
- PR: `feat/s005-f1-2-extend` (mở). #40 (F1) đã merge @ `80c0345`. #41 (ADR-0002, tài liệu) đang mở.
- Tệp chung đã chạm: không (chỉ `src/entity/`, test, tài liệu lane T, CHANGELOG khối riêng).
- Sửa lỗi của #40: câu báo "đã lưu trữ" ở `<key>.update` in `undefined` (tham số handler đè tên biến khai báo); có test bắt câu báo.
- Lane kia cần biết:
  - PR #39 (`docs/s005-bx3-loi-truoc`) nhận S005-BX-3, vốn giao lane T ở LANES / CLAIMS. Lane T **không** làm trùng; khi #39 merge, ghi lại CLAIMS cho đúng người làm.
  - PR #36 (cổng `MASTERDATA`) và `entity_links` / `extendEntity` vẫn là hai thứ khác nhau (LANES §3).
- Việc kế tiếp của lane T: S005-F1-3 — `entity_meta` ở lõi để lưu / đọc giá trị trường mở rộng.
  - Cần migration (giữ số 0008 ở CLAIMS trước khi viết).
  - Phải tương thích bảng `entity_meta` đã có ở open-cake 0103: bàn giao cho open-cake.

### 2026-11-29 01:17 AM · lane T · S005-F1 Entity Registry bản đầu
- PR: `feat/s005-f1-entity` (mở). #37 (F0) đã merge @ `30a1039`.
- Tệp chung đã chạm: không. Đường con mới `packages/platform/src/entity/` (lane T); CHANGELOG khối riêng; CLAIMS; `docs/scoreboard/dx.json` / `DX.md` (của lane T).
- Số đã giữ: không (không có migration).
- Kiểm: `pnpm test` có CSDL **98 / 98 ĐẠT, 0 bỏ qua**; golden **177 ⇒ 78 dòng**, bánh cóc hạ mốc; điểm DX lõi **31 % ⇒ 48 %**.
- Lane kia cần biết:
  - `defineEntity` đặt `sideEffects: ['documents']` cho ghi sinh ra (chưa có giá trị `masterdata` riêng cho lớp config / record). Nếu lane R đổi danh sách `ActionSideEffect` thì báo.
  - `standard-check` ở máy hiện thêm SC-STD-4 vì thư mục bizcity-platform đang ở nhánh `std/core-first` (PR #45 của bizcity-platform, chưa merge). Khi #45 merge, open-core chép khối "Lõi trước" vào AGENTS.md + mẫu PR. Đó là việc S005-BX-3 của lane T.
- Việc kế tiếp của lane T: S005-F1-2 (`extendEntity` / `registerField` / `registerRelation` / `registerValidator` + SC-ENT-3) rồi F1-3 (`entity_meta` ở lõi — sẽ giữ số migration 0008 ở CLAIMS).

### 2026-11-29 01:14 AM · lane T · S005-F0 mốc đo Scoreboard DX
- PR: `feat/s005-f0-moc-do` (mở).
- Tệp chung đã chạm: `package.json` — **chỉ thêm** bước `node tools/scoreboard-dx.mjs --check` vào script `test`, không đổi phiên bản / phụ thuộc. Lane R lưu ý khi gộp. CHANGELOG khối riêng; CLAIMS.
- Không đụng `docs/scoreboard/scoreboard.json` / `SCOREBOARD.md` (của lane R): Scoreboard DX ở tệp riêng `dx.json` / `DX.md`.
- Kiểm: `pnpm test` có CSDL (số ở PR); `golden.test.mjs` 3 / 3; bánh cóc thử đỏ đúng (178 > 177).
- Lane kia cần biết: nợ viết tay của open-ketoan đo trên **bản làm việc `open-ketoan-main` @ af5305ec** — thư mục đó đang dở merge README, lane T chỉ đọc. Khi lane R chạy `--check --app open-ketoan=…` nên trỏ một bản sạch `origin/dev`; mốc 211 / 108 có thể lệch nhẹ.
- Việc kế tiếp của lane T: S005-F1-1 (Entity Registry) — sẽ viết lại module golden bằng `defineEntity` để đo số dòng giảm.

### 2026-11-29 12:53 AM · lane T · PHASE-005 (thiết kế)
- PR: chỉ tài liệu (mở) — `docs/phases/PHASE-005-KHUNG-UNG-DUNG-KHAI-BAO/`: README, 10 gói, 20 Entity Registry, 30 Item Master mở rộng, 40 View Framework, 50 Module Lifecycle, 60 Scoreboard DX, CHECKLIST.
- Tệp chung đã chạm: `docs/phases/README.md` (một dòng), LANES (giao PHASE-003 / 005 + một yêu cầu §6), CLAIMS, CHANGELOG.
- Số đã giữ: không (chưa có migration). Đề xuất đường con `@bizcity/platform/{entity, master-data, documents, sync}` — dời `core/master-data` làm cùng lane R lúc cắt 0.7.0.
- Kiểm: chỉ tài liệu; `standard-check` + `kiem-khung` chạy lại trước PR.
- Lane kia cần biết / cần làm: duyệt PHASE-005 · 50 (S005-ML-1…4 là của lane R).
- Việc kế tiếp của lane T: chờ chủ chốt Q-P5-1…8, rồi S005-F0 (đo mốc thật).

### 2026-11-29 12:38 AM · lane T · merge #29 #31 + phương án bắt kịp (§7)
- PR: #31 (LANES) đã merge @ `fb0e3c8`; #29 (S004-DM-1…3) đã merge @ `9fcd67d`; bizcity-platform #44 (NC-008) đã merge.
- **CI GitHub không chạy** ở cả ba PR và ở mọi lần merge `main` gần đây: *"The job was not started because your account is locked due to a billing issue"*.
  - Bằng chứng là kiểm tại máy: `pnpm test` 82 / 82 ĐẠT, 0 bỏ qua; `standard-check` 0 chặn.
- **Sự cố:** lane T đã lỡ `git checkout --detach origin/main` trong `D:/projects/open-core` (thư mục lane R) khoảng một phút.
  - Đã trả lại `feat/s004-w1-3b-do-bat-bien-v2` @ `e352d30`. Thư mục không có thay đổi chưa commit, không mất gì.
  - Nếu lane R thấy gì lạ trong khoảng 12:36–12:38 AM thì do việc này. Luật §7.4 dòng cuối viết ra từ sự cố này.
- Lane kia cần biết / cần làm:
  - đọc §7; xác nhận T-1…T-4 và quy trình 7.2;
  - khi cắt 0.7.0, thêm mục "Nâng cấp open-ketoan" (0007 = chờ, `core/master-data` thêm mới);
  - `ma-tran --only ketoan --strict` trên `main` @ `9fcd67d` đang **KHÔNG ĐẠT** vì 7 lỗi kiểu có sẵn (khớp tên 647 · thiếu 0). Đưa 7 lỗi này về 0 là việc của lane R (PHASE-001 B2); tới lúc đó T-1 dùng so danh sách với `origin/main`.
- Việc kế tiếp của lane T: S004-DM-4 (`defineAxis`) — giữ số migration ở CLAIMS khi cần.

### 2026-11-29 10:02 AM · lane R · S004-W2-4c + S004-W2-6 (kiểm ranh giới chặn)
- PR: (mở) nhánh `feat/s004-w2-6-chan`, chồng S004-W2-10.
- Tệp chung đã chạm: `config/env.ts` — `extendEnv`, `AppEnv`, bỏ `BOOK_MODE` · `core/apps.ts` — `APP_SCOPES` chỉ còn phạm vi chung + `registerAppScopes` / `appScopes()` · `core/settings.ts` — `SettingScopeDef.alias` · `system/diagnostics.ts` — remedy EVENT_DEAD vai `owner` / `operator` · `tools/kiem-ranh-gioi.mjs` — `--strict` theo danh sách chuyển tiếp + bỏ qua theo dòng có lý do · `package.json` — `pnpm test` chạy `--strict`.
- Số đã giữ / nhả: không.
- Kiểm: `pnpm test` có CSDL 99 / 99 · `kiem-ranh-gioi --strict` ĐẠT (88, 0 ngoài danh sách) · ma trận chạy lại sau khi phiên trước dừng (xem PR).
- **Lane kia cần biết / cần làm:** `pnpm test` giờ **chặn mọi vi phạm ranh giới ngoài danh sách chuyển tiếp**, kể cả khi tổng không tăng — mã lane T không được nhắc bảng / vai / quyền kế toán; báo nhầm thì ghi `// ranh-gioi: bỏ qua R-XXX — <lý do>` trên dòng đó. App cần biến môi trường riêng ⇒ `extendEnv`, không thêm vào lược đồ lõi.
- Việc kế tiếp của lane: S004-W2-8 (`@bizcity/accounting-contracts`) để co danh sách chuyển tiếp; phát hành 0.7.0.

### 2026-11-29 01:09 AM · lane R · S004-W2-10 (B-15 phần SQL còn lại)
- PR: (mở) nhánh `feat/s004-b15-sql-tho`, chồng S004-W2-9.
- Tệp chung đã chạm: `core/settings.ts` — `registerSettingImpactSource`, bậc `branch` qua `MASTERDATA` · `db/site-backup.ts` — `registerBackupRequiredTables`, `inspectBackup` thêm `missing` · `tools/kiem-ranh-gioi.mjs` — TABLES thêm `fiscal_periods`, `intake_inbox`, `posting_log`, `branches` · `test/hooks-w24.test.mjs` — nhà cấp `MASTERDATA` giả cho bậc branch.
- Số đã giữ / nhả: không.
- Kiểm: `pnpm test` có CSDL 96 / 96 · `ma-tran --strict` hai app ĐẠT · sổ ranh giới 96 → 95.
- Lane kia cần biết / cần làm: bộ kiểm ranh giới **giờ bắt** `branches`, `fiscal_periods`, `intake_inbox`, `posting_log` trong mã lõi — mã của lane T cần cây đơn vị thì gọi `MASTERDATA` (ghi yêu cầu §6 nếu thiếu hàm). Bậc cài đặt `branch` cần nhà cấp `MASTERDATA`.
- Việc kế tiếp của lane: S004-W2-6 (kiểm ranh giới chặn: trả nốt R-SO / R-VAI hoặc khoanh vào khu cách ly) → phát hành 0.7.0.

### 2026-11-29 12:55 AM · lane R · S004-W2-9 (cổng MASTERDATA)
- PR: (mở) nhánh `feat/s004-w2-9-cong-masterdata`, chồng lên S004-W1-7a.
- Tệp chung đã chạm: `core/masterdata-port.ts` (mới, R) · `core/authz/scope.ts`, `store.ts` (chỉ phần đọc cây đơn vị / kho) · `ketoan-legacy/index.ts` (`installKetoanLegacy()` dời vào, thêm nhà cấp) · ADR-0001 D5 theo chữ ký thật · CHANGELOG khối riêng.
- Số đã giữ / nhả: không.
- Kiểm: `pnpm test` có CSDL 92 / 92 · `ma-tran --strict` hai app ĐẠT (ketoan MỚI 0) · sổ ranh giới 97 → 96.
- Lane kia cần biết / cần làm: `MASTERDATA` chỉ có `orgScopes`; lane T **không** thêm hàm tra danh mục vào chỗ khác — cần `resolveItem` / `resolveEntity` thì ghi yêu cầu §6, R thêm vào cổng này. Phạm vi vai theo chi nhánh / kho / nút giờ cần nhà cấp: app khác (cake, POS) không có ⇒ đóng.
- Việc kế tiếp của lane: B-15 phần còn lại (`settings.ts`, `metrics.ts`, `site-backup.ts`) rồi S004-W2-6 (kiểm ranh giới chặn) → phát hành 0.7.0.

### 2026-11-29 12:45 AM · lane R · S004-W1-7a (E-1…E-7 → 0)
- PR: (mở) nhánh `feat/s004-w1-2b-loi-kieu-ketoan`. #30, #32 đã merge.
- Tệp chung đã chạm: `db/migrate.ts` — `pendingMigrations(q?)` tuỳ chọn kết nối (chỉ thêm) · `ketoan-legacy/index.ts` — `SYSTEM_ROLES` · `ketoan-legacy/pos-installation-auth.ts` — `installKetoanLegacy()` gọi `ketoanAuthzPreset()` · `tools/doi-nguon/ketoan-0.7.mjs` — luật E-5…E-7 · CHANGELOG khối riêng.
- Số đã giữ / nhả: không.
- Kiểm: `pnpm test` có CSDL 90 / 90 · `ma-tran --only ketoan --strict` ĐẠT (MỚI 0) · `ma-tran --only cake --strict` ĐẠT · `kiem-ranh-gioi --check` ĐẠT (97, không tăng).
- Lane kia cần biết / cần làm: **T-1 (PR #33) giờ so được với 0** — `ma-tran --only ketoan --strict` phải ĐẠT (MỚI 0) thay vì "giống danh sách lỗi của origin/main". Codemod là bước bắt buộc của ma trận; PR của lane T mà làm codemod cần thêm luật ⇒ báo R.
- Việc kế tiếp của lane: S004-W2-9 cổng `MASTERDATA` + phạm vi vai qua cổng (B-15).

### 2026-11-29 12:39 AM · lane R · ADR-0001 + S004-W1-3b / 3c / 5a
- PR: [#30](https://github.com/hoanganh8389/open-core/pull/30) (mở) — ADR-0001 + R-CORE-9, đã gộp main (LANES, #29) và làm hai yêu cầu §6; [#32](https://github.com/hoanganh8389/open-core/pull/32) (mở, chồng #30) — bộ đo bản 2, `do-api.mjs`, `dien-tap.mjs`.
- Tệp chung đã chạm: `AGENTS.md` — thêm R-CORE-9 (#30) · `CHANGELOG.md` — khối riêng S004-W1-3b (#32) · CHECKLIST PHASE-004 — dòng W1-3b / 3c / 5a (nhóm W1, của R).
- Số đã giữ / nhả: ADR-0001 · R-CORE-9 (đã ghi ở CLAIMS); không giữ migration.
- Kiểm: `pnpm test` có CSDL → ĐẠT (84 / 84 trước khi gộp main; chạy lại sau gộp ở PR).
- Lane kia cần biết / cần làm: bộ đo có W-4 / W-5 (hai bảng 0007 phải rỗng sau nâng cấp open-ketoan) — nếu lane T đổi 0007 để đổ dữ liệu sẵn thì báo R sửa hai mục này.
- Việc kế tiếp của lane: S004-W2-9 cổng `MASTERDATA` + phạm vi vai qua cổng (B-15) — chỉ dùng `definePort`, không đụng `entity_links`.

### 2026-11-29 12:29 AM · lane T · LANES + S004-DM-1…3
- PR: [#29](https://github.com/hoanganh8389/open-core/pull/29) (mở) — `newId`, `entity_links`, `data_authority`; PR tài liệu này (mở).
- Tệp chung đã chạm (PR #29): migration **0007** · `migrate-ketoan-legacy.ts` thêm dòng `0007` = "chờ" · `types.ts` thêm `EntityLinksTable`, `DataAuthorityTable` · `ERROR_REASONS` thêm `AXIS_READ_ONLY`, `AXIS_TRANSFERRING` · `nen-tang.test.mjs` thêm 2 bảng + 0007 · CHANGELOG khối riêng · CHECKLIST PHASE-004 nhóm DM / DB.
- Số đã giữ: migration 0007 · ADR-0002, 0003, 0004.
- Kiểm (PR #29): `pnpm test` 72 / 72 ĐẠT, 0 bỏ qua (Postgres 16 thật) · `standard-check` ĐẠT 0 chặn · `ma-tran`: open-cake 0 lỗi kiểu mới; open-ketoan 7 lỗi kiểu = y hệt `origin/main`.
- Lane kia cần biết / cần làm: ba yêu cầu ở §6. PR #29 sửa `migrate-ketoan-legacy.ts` và `types.ts` — lane R đang có thay đổi lớn ở hai tệp này (W2-2) ⇒ ai merge sau thì gộp cả hai phần.
- Việc kế tiếp của lane T: S004-DM-4 (`defineAxis`) sau khi #29 merge; song song NC8-STD (chuẩn `bizcity_sync@1`) ở bizcity-platform.

## 9. Lane I — Bàn soi (Inspector)

<!-- [2026-11-29 02:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-006 — chủ chốt Q-P6-1 (2026-11-29 02:40 PM): "commit và mở lane 3" -->
> **Lane I đã mở** (Q-P6-1); thiết kế đã chốt Q-P6-2…5 ([PHASE-006 §7](PHASE-006-BAN-SOI/README.md)).

<!-- [2026-11-29 02:21 PM Johnny Chu - Chu Hoàng Anh] PHASE-006 — lane thứ ba: Bàn soi; viết ở cuối tệp để không trùng dòng với khối bàn giao lane R / lane T đang mở. ĐỀ XUẤT, chờ chủ chốt Q-P6-1. -->

> Các mục §1–§8 viết cho hai lane vẫn giữ nguyên. Mục này thêm lane thứ ba; chỗ nào §1–§8 nói "lane kia" thì với lane I là **cả hai lane R và T**.
> Lane I theo đủ luật §4 (tệp chung), §5 (bàn giao), §7.1 T-1…T-4, §7.3 (cửa sổ đóng băng), §7.4 (nhịp gộp).

### 9.1 Lane I là gì

| | **Lane I — Bàn soi** |
|---|---|
| Mục tiêu | soi một yêu cầu ngay trong tiến trình: action, bước, câu SQL theo nơi gọi, câu trùng / nghi N+1, lỗi, sự kiện — không cần bộ giám sát ngoài |
| Tài liệu gốc | [PHASE-006](PHASE-006-BAN-SOI/README.md) · [ADR-0006](../adr/ADR-0006-ban-soi.md) |
| Repo được đụng | open-core; bizcity-platform (chuẩn `bizcity_trace_pack@1`, lý do lỗi); **không** đụng open-ketoan, open-cake, open-kiot |
| Thư mục làm việc | **chỉ** `D:/projects/oc-ins` (worktree); không checkout / đổi nhánh trong `D:/projects/open-core` (R) hay `D:/projects/oc-lane`, `D:/projects/oc-md` (T) |
| Phát hành | không bump phiên bản; đi theo bản phát hành của lane R |
| Mã việc | `S006-I<đợt>-<n>` |

### 9.2 Tệp của lane I

| Tệp | Quyền |
|---|---|
| `packages/platform/src/inspect/**` (mới) | lane I là chủ |
| `packages/platform/src/cache/**` (mới, FND-11, ADR-0007) <!-- [2026-11-29 03:45 PM Johnny Chu - Chu Hoàng Anh] S006-C0-1 --> | lane I là chủ |
| `packages/platform/test/inspect*.test.mjs`, `packages/platform/test/inspect/**` (mới) | lane I là chủ |
| `docs/phases/PHASE-006-BAN-SOI/**`, `docs/adr/ADR-0006-*` | lane I là chủ |
| `core/tracing.ts` | **chỉ thêm** `LocalSpan`, `addLocalSpanSink` và bộ xử lý rẽ nhánh trong `initTracing`; không đổi `TRACE_ATTRIBUTES`, không đổi hàm đã có |
| `db/client.ts` | **chỉ thêm** một lời gọi trong `log` của Kysely |
| `config/env.ts` | **chỉ thêm** khoá `INSPECTOR` |
| `contracts/src/errors.ts` | chỉ thêm lý do (`INSPECTOR_OFF`), theo §4 |
| `CHANGELOG.md` | khối riêng `### Thêm (S006-… , lane I)` đặt **cuối** phần `[Chưa phát hành]` |

**Lane I không chạm:** `package.json`, `packages/*/package.json`, `pnpm-lock.yaml`, `dist-release/`, `contracts/src/index.ts`, `db/types.ts`, `migrations/`, `migrate-ketoan-legacy.ts`, `core/actions.ts`, `core/ports.ts`, `core/document-spine.ts`, `core/documents.ts`, `core/events.ts`, `ketoan-legacy/**`, `masterdata/**`, `src/entity/**`, `packages/accounting-contracts/**`, `tools/**`, `docs/scoreboard/**`, `AGENTS.md`, `docs/ARCHITECTURE.md`. Cần đổi một trong các tệp này ⇒ ghi yêu cầu ở §9.4, lane chủ làm.

Lane I **không giữ số migration** (không có bảng). Số ADR đã giữ: **0006**.

### 9.3 Chỗ giáp ranh — đề xuất

| Chỗ | Quyết | Vì sao |
|---|---|---|
| Bàn soi vs Bàn điều tra | hai thứ khác nhau: Bàn điều tra đọc lịch sử từ Tempo / Loki; Bàn soi đọc bộ đệm trong tiến trình. Hợp đồng `contracts/ban-dieu-tra.ts` lane I **không sửa** | PHASE-006 §3 |
| Bàn soi vs `registerDiagnostics` | `registerDiagnostics` là sổ phép kiểm toàn vẹn; lane I không dùng làm đường ống, không sửa `system/diagnostics.ts` | PHASE-006 §2 |
| Bàn soi vs `core.trace.lookup` (S004-W4-4, lane T) | tra chuỗi chứng từ xuyên app là của lane T; Bàn soi chỉ đặt link | PHASE-002 G-4 |
| Sổ nhận, feed, đối soát | lane T dựng bảng và API; lane I chỉ **đọc** sau khi có, không viết bản tạm | S004-W5, S004-DB |
| Khối giao diện trong web-shell | <!-- [2026-11-30 06:26 PM Johnny Chu - Chu Hoàng Anh] S007 — chuyển chủ packages/web-shell sang lane I (chủ chốt Q-P7-1: việc giao diện ⇒ lane I) --> **Từ 2026-11-30 lane I là chủ `packages/web-shell/**`** (trừ `packages/web-shell/package.json` — tệp chung, theo §4). Lane T giữ phía máy chủ mà web-shell đọc: `defineScreen` / metadata màn, action, quyền theo trường, truy vấn có kiểu; đổi hợp đồng đó ⇒ báo lane I. Giao diện không tự viết phép kiểm quyền. | S005-F3-2 · S007-V-* |
| Span yêu cầu HTTP | máy chủ lõi là của lane R (S004-W3-1); lane I không dựng máy chủ thử riêng trong `src/` | PHASE-004 W3 |
| `bizcity doctor`, `bizcity_app_build@1`, màn "Tình trạng nền tảng" | thuộc lane R (S005-UC, S005-BX-2, S005-ML-3); lane I không làm | bản thiết kế 2026-11-29 §8 |

### 9.4 Yêu cầu của lane I gửi hai lane

| Ngày | Từ → tới | Yêu cầu | Trạng thái |
|---|---|---|---|
| 2026-11-29 | I → R | Ghi chủ cho `core/tracing.ts`, `db/client.ts`, `config/env.ts` ở §4 (hiện chưa có dòng). Lane I xin quyền "chỉ thêm" như §9.2. | **xong** (R <!-- [2026-12-26 11:56 PM Johnny Chu - Chu Hoàng Anh] LANES 950 -->: §9 đã có dòng chủ cho ba tệp, lane I "chỉ thêm"; rà lại 2026-12-26) |
| 2026-11-29 | I → R | Báo trước cửa sổ đóng băng 0.7.0: lane I giữ PR có mã (S006-I1) ngoài cửa sổ đó. `AGENTS.md` dòng "Lane" đang ghi hai lane — Q-P6-1 đã chốt, lane R (hoặc ai sửa AGENTS kế tiếp) thêm lane I vào dòng đó. | **xong** (R <!-- [2026-12-26 11:56 PM Johnny Chu - Chu Hoàng Anh] LANES 951 -->: dòng "Lane" của `AGENTS.md` nay ghi ba lane R · T · I (PR này); cửa sổ 0.7.0 đã qua) |
| 2026-11-29 | I → R | Khi làm `@bizcity/server` (S004-W3-1): gọi `startServerSpan` / `endServerSpan` ở máy chủ lõi để Bàn soi có span gốc của yêu cầu HTTP (hiện app tự gọi). | **xong** (đã có: `@bizcity/server` `observability.ts` gọi `startServerSpan`; ghi trạng thái <!-- [2026-12-26 03:12 PM Johnny Chu - Chu Hoàng Anh] SI-01-GAP -->) |
| 2026-11-29 | I → R | `contracts/ban-dieu-tra.ts` có màn `/dev/ghi-so` (nghĩa kế toán) nằm trong hợp đồng chung. Lane I chỉ báo; xử lý theo sổ nợ ranh giới là việc của lane R. | mở |
| 2026-11-29 | I → T | S005-F3-2 đã merge (#47), bản đó chưa có khe: xin một **khe gắn khối** ở chân web-shell (khối nạp chậm, nhận `call`), để Bàn soi không sửa mã web-shell. Trước đó lane I chỉ làm phần máy chủ. | xong — khe `shell:footer:before` có trong `packages/web-shell/src/slots.tsx` (`SHELL_SLOTS`) <!-- [2026-12-09 08:56 PM Johnny Chu - Chu Hoàng Anh] SO-SACH-I — đóng yêu cầu đã đáp ứng --> |
| 2026-11-29 | I → T | Khi dựng `event_inbox`, `sync_changes`, `sync_cursors`: giữ cột `trace_parent` (hoặc `trace_id`) như `event_outbox` đang có, để Bàn soi nối được lần nhận với lần phát. | xong — `event_inbox.trace_parent` có ở migration 0013; `sync_cursors` (0014) là con trỏ, không cần vết <!-- [2026-12-09 08:56 PM Johnny Chu - Chu Hoàng Anh] SO-SACH-I — đóng yêu cầu đã đáp ứng --> |
| 2026-11-29 | I → R | <!-- [2026-11-29 03:11 PM Johnny Chu - Chu Hoàng Anh] FOUNDATION --> Tuyên ngôn (`docs/FOUNDATION.md` §9, §11.3): ánh xạ FND-01…14 vào luật có sẵn ở `AGENTS.md` (không tự đánh số canon) + mẫu README app, kiểm manifest / phiên bản lõi thật, mẫu PR có "lý do bảng mới", authority, bằng chứng (S005-UC, S005-BX-3). Bảng giao FND ở FOUNDATION §11.2. | mở |
| 2026-11-29 | I → T | Tuyên ngôn §3, §11.2: nối ref select, `decimal` / `qty` (hiện `money` / `number` dùng `z.coerce.number()` — số thực JS), thang lưu trữ (FND-05) và kịch bản dọc (§8) vào checklist PHASE-005 + Scoreboard DX. Q-FND-2 đề xuất `decimal` / `qty` trước `field.ref`. | mở |
| 2026-11-29 | I → chủ | Q-FND-1: FND-05 (thang lưu trữ) và FND-11 (lớp cache chung) chưa lane nào giữ. Đề xuất FND-05 ⇒ T, FND-11 ⇒ I (ADR riêng trước khi code). | **chốt 03:26 PM: đồng ý** — FND-05 ⇒ T, FND-11 ⇒ I; Q-FND-2 (`decimal` / `qty` trước `field.ref`) cũng đồng ý |
| 2026-11-29 | I → R | <!-- [2026-11-29 03:45 PM Johnny Chu - Chu Hoàng Anh] S006-C0-1 --> **Khẩn — PR #59:** `core/security/role-assignments.ts` đặt khoá đệm vai trò chỉ bằng `userId` ⇒ ở `SITE_MODE=multi`, cùng `user_id` ở hai site và cùng `authz_version` thì site B nhận vai trò / luật Cho / Cấm của site A (dùng lại cả ngày). PR sửa 3 chỗ khoá qua `siteScopedKey`, test hỏng-trước-đạt-sau. Lane I không tự merge tệp này. | **xong** — chủ duyệt, merge @ `06d5698` <!-- [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C0-2 — chủ: "merge luôn 59, 61 và tiếp" --> |
| 2026-11-29 | I → R | Bản phát hành #55 đang xung đột với `main` ở hai khối đầu `CHANGELOG.md` và đầu LANES §8 — **do #54 (lane T) merge**, có ngay sau `7624069`, trước ba PR của lane I (khối của lane I tự gộp sạch). Gỡ theo luật "giữ cả hai". `main` nay có thêm `@bizcity/platform/inspect/*` (#53, #56): gộp `main` vào `release/0.7.0` thì 0.7.0 có Bàn soi, không thì để 0.7.1. | **xong** (R <!-- [2026-12-26 11:56 PM Johnny Chu - Chu Hoàng Anh] LANES 960 -->: lỗi thời: 0.7.0 đã phát hành (Bàn soi đi theo 0.7.x), nay 0.9.15; rà lại 2026-12-26) |
| 2026-11-29 | I → R | <!-- [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-1 --> Q-C-3 (ADR-0007): huỷ đệm **sau commit** cần một móc nhỏ `afterCommit(fn)` trong `runAction` (`core/actions.ts` — tệp chung, chỉ thêm: danh sách hàm chạy sau `commit`, bỏ khi huỷ). Lane R nhận làm, hoặc đồng ý để lane I mở PR cho lane R duyệt. | **xong** (đã có trong lõi: `ctx.afterCommit` ở `core/actions.ts`, dùng bởi `auth-token-actions.ts`; ghi trạng thái <!-- [2026-12-26 03:12 PM Johnny Chu - Chu Hoàng Anh] SI-01-GAP -->) |
| 2026-11-29 | I → R | <!-- [2026-11-29 04:45 PM Johnny Chu - Chu Hoàng Anh] TAM-NHIN --> Scoreboard ERP (đo 2026-11-28) thấp hơn hiện trạng ở ít nhất ba dòng: P7 nhập (ghi 0, `defineEntity` đã có nhập), P11 đệm (ghi 1, đã có `defineCache`), P15 khung app (ghi 1, `@bizcity/web-shell` đã phát hành). Đề nghị đo lại `scoreboard.json`; bằng chứng từng dòng ở `docs/PROGRESS.md` §2, §5. | **xong** (R <!-- [2026-12-26 11:56 PM Johnny Chu - Chu Hoàng Anh] LANES 962 -->: `scoreboard.json` đo lại 2026-12-02: P7, P11, P15 của open-core đều mức 3; rà lại 2026-12-26) |
| 2026-11-29 | I → R, T | Tài liệu mới theo chỉ đạo của chủ: `docs/ROADMAP.md` (bảy cột mốc M1…M7 — **đề xuất thứ tự**, không đổi mã việc), `docs/PROGRESS.md` (bảng theo lớp / phase / lane), `docs/KERNEL.md`, `docs/ECOSYSTEM.md`; README viết lại phần đầu (dòng trạng thái của lane R giữ nguyên; ví dụ "Cài" đổi sang 0.7.0). Lane nào thấy dòng của mình ở PROGRESS / ROADMAP sai thì sửa thẳng dòng đó. | mở |
| 2026-11-29 | I → R | <!-- [2026-11-29 05:07 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 --> (1) Thêm `CACHE=off` vào `pnpm test` hoặc CI (SC-CACHE-P2): `CACHE=off pnpm test` đang xanh (184 đạt + 15 bỏ qua có lý do). (2) `tools/ma-tran-app.mjs` dùng thư mục tạm cố định `%TEMP%/open-core-ma-tran`: lane I chạy ma trận lúc lane R đang chạy `--chay-that` ⇒ `EPERM` (17:04). Đề nghị mặc định `--work` theo worktree như CSDL thử (#69); lane I tạm dùng `--work` riêng. | **xong** (R <!-- [2026-12-26 09:10 PM Johnny Chu - Chu Hoàng Anh] LANES 964 -->: (1) `pnpm test:cache-off` (`tools/test-cache-off.mjs`), chạy trước phát hành — không gộp vào `pnpm test` vì gấp đôi thời gian; (2) `ma-tran-app` mặc định `open-core-ma-tran-<băm đường dẫn lõi>` theo worktree (PR này)) |
| 2026-11-29 | I → T | <!-- [2026-11-29 08:29 PM Johnny Chu - Chu Hoàng Anh] BRAND --> Logo Open Silk chủ gửi đã lưu ở `docs/brand/opensilk-logo.png`, màu đo từ ảnh ở `docs/brand/LOGO.md` (đỏ `#EB0710`, chữ `#14171A`). Nhờ lane T trỏ từ `BRAND.md` §5 (PR #81) và quyết việc đưa màu vào token ui-kit; lane I không sửa `BRAND.md` để tránh xung đột #81. | **đóng** <!-- [2026-11-29 08:35 PM Johnny Chu - Chu Hoàng Anh] BRAND --> — #81 đã có logo + màu ở `BRAND.md` §2; `docs/brand/LOGO.md` của lane I đã bỏ (xem §9.5) |
| 2026-11-29 | I → R | <!-- [2026-11-29 08:38 PM Johnny Chu - Chu Hoàng Anh] S006-I2-3 --> Span `action <id>` chưa có quyền action đòi (vd `documents:write`): xin gắn thêm `bizcity.action.permission` (= `def.permission`) trong `runAction` và thêm khoá đó vào danh sách cho phép ở `core/tracing.ts`. Không phải dữ liệu khách; Bàn soi hiện khối "cần quyền gì / có không" thay vì chỉ "bị từ chối". | **xong** (R <!-- [2026-12-26 02:05 PM Johnny Chu - Chu Hoàng Anh] S006-I2-3 -->: `runAction` gắn thuộc tính, `core/tracing.ts` cho phép; test `s006-i2-3-quyen-span.test.mjs`. Hiện ở khối action của Bàn soi (`inspect/collector.ts`) là việc của lane I) |
| 2026-11-29 | I → T | <!-- [2026-11-29 08:48 PM Johnny Chu - Chu Hoàng Anh] FOOTER-1 --> Chủ yêu cầu mọi app dùng Open Silk có **chân trang phiên bản** và **dashboard chuẩn**. Lane I đã có `core.meta.about` (lõi) + mockup `docs/ui/mockup-src/dashboard.html` #d1…#d5 + đề xuất R-UX-5 / R-UX-6 ở `docs/ui/KHUNG-DASHBOARD-CHAN-TRANG.md`. Xin lane T làm `DashboardScreen` trong `@bizcity/web-shell` sau khi chủ duyệt mockup d1 / d3; khe Bàn soi (I5-2) đặt ngay trên chân trang. <!-- [2026-11-29 08:58 PM Johnny Chu - Chu Hoàng Anh] FOOTER-1 --> Chân trang chủ đã chốt gọn ("Open Silk phiên bản x", nhỏ, góc dưới phải) và lane I đã làm `OpenSilkFooter` ở tệp mới `web-shell/src/footer.tsx` — lane T không cần làm phần này. | **đóng** <!-- [2026-11-29 09:14 PM Johnny Chu - Chu Hoàng Anh] R-UX-14 --> — chủ duyệt mockup; lane I đã làm `DashboardScreen` ở tệp mới `web-shell/src/dashboard.tsx` (lane T không cần làm). Muốn đưa vào `index.ts`: `export * from './dashboard.js'`. |
| 2026-11-29 | I → T | <!-- [2026-11-29 09:21 PM Johnny Chu - Chu Hoàng Anh] R-UX-15 — bỏ ý core.links.* của lane I: trùng core/sync/* lane T đã giữ chỗ (CLAIMS, LANES §9 "lane I chỉ đọc sau khi có, không viết bản tạm") --> Chủ duyệt mockup **Liên kết ứng dụng** (d5, `docs/ui/mockup-src/dashboard.html`). Lane I không dựng sổ riêng; xin API đọc của khung đồng bộ (S004-W5 / S004-DB) trả đủ trường ở `docs/ui/KHUNG-DASHBOARD-CHAN-TRANG.md` §5 (vai theo trục × app, lần đồng bộ cuối, số chờ gửi sau, kết quả đối chiếu `RC-SPINE-*`, trạng thái nối) + hai action "Thử kết nối" / "Đối chiếu ngay". Lane I dựng màn khi có. | mở |
| 2026-11-29 | I → R | <!-- [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] lane I — đợt 1 gỡ rủi ro (chủ đồng ý các đề xuất 2026-11-29) --> Chủ chấp nhận tên repo **`open-silk`** ("Giữ tên open-silk"). Lane I đã sửa BRAND, README, ECOSYSTEM, FOUNDATION, trường `repo` của `bizcity.app.json`. Xin lane R đổi URL ở `packages/*/package.json`, `tools/dong-goi.mjs`, `tools/doi-nguon/ketoan-0.7.mjs` và `test/doi-nguon.test.mjs`; mã máy `open-core` (manifest `id`, `requires`, bảng điểm) **giữ nguyên** theo BRAND §1. | **xong** (R <!-- [2026-12-26 05:31 PM Johnny Chu - Chu Hoàng Anh] LANES 969 -->: URL ở 8 `packages/*/package.json` đã là `hoanganh8389/open-silk`; rà lại 2026-12-26) |
| 2026-11-29 | I → R | <!-- [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] lane I — đợt 1 gỡ rủi ro (chủ đồng ý các đề xuất 2026-11-29) --> (1) Thêm quyền `devtools:write` (rủi ro cao) vào `core/authz/catalog.ts` để `core.inspect.sample` (action ghi) thôi dùng `devtools:read`. (2) `BUILD_VERSION.kernel` đọc `package.json` gốc app ⇒ sai khi lõi nằm trong app; lane I mở PR nhỏ (đọc qua `PACKAGE_DIR`) nếu lane R đồng ý. (3) Phát hành **0.8.0** để chân trang, dashboard, Bàn soi, cache tới được app. Luật chủ đồng ý: yêu cầu quá 24 giờ chưa trả lời ⇒ lane I làm ở **tệp mới**, không sửa tệp có chủ. | **xong** (R <!-- [2026-12-26 05:31 PM Johnny Chu - Chu Hoàng Anh] LANES 970 -->: (1) thêm quyền `devtools:write` rủi ro cao, `core.inspect.sample` dùng quyền này (PR này); (2) `core.meta.about` đọc phiên bản lõi qua gói, không qua `BUILD_VERSION.kernel` (`core/about.ts`); (3) đã phát hành từ 0.8.0, nay 0.9.15) |
| 2026-11-29 | I → R | <!-- [2026-11-29 10:28 PM Johnny Chu - Chu Hoàng Anh] R-UX-14 — đợt 3 --> S006-I6-2 (chủ chốt): thêm bước "chạy `node packages/platform/test/inspect/do-moc.mjs` (cần `TEST_DATABASE_URL`), dán bảng vào ghi chú phát hành" vào quy trình phát hành. | **xong** (R <!-- [2026-12-26 11:56 PM Johnny Chu - Chu Hoàng Anh] LANES 971 -->: thêm bước đo `do-moc.mjs` + dán bảng vào ghi chú phát hành ở §7.2 bước 1 và bảng lệnh `ARCHITECTURE.md` §5 (PR này)) |
| 2026-11-29 | I → R | <!-- [2026-11-29 11:18 PM Johnny Chu - Chu Hoàng Anh] PHASE-019 S019-3 B1 (open-cake) --> **Bằng chứng lưu toàn bộ đầu vào (STD-EVD-5).** `runActionUntraced` (`core/actions.ts`) ghi `after = { input }` vào `audit_logs.after_data` của MỌI bằng chứng thành công (chỉ che mật khẩu, rút gọn khi lớn). `bizcity_evidence@1` STD-EVD-5: "chỉ trường thay đổi; trường pii ghi băm" — chuẩn tự ghi "chưa có" ở lõi. Chặn open-cake chạy action ghi qua lõi (open-cake PR #12: so sánh 202 / 203, khác biệt duy nhất là điểm này; cake không lưu nội dung vì PII). Xin một trong hai: (a) `def.evidence.input: 'none' | 'hash' | 'full'` (mặc định giữ như cũ để không phá app khác), hoặc (b) mặc định theo STD-EVD-5. | **xong** <!-- [2026-12-01 05:47 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-03 --> (R): phương án (a) — `def.evidence.input`, mặc định `'full'` |
| 2026-11-29 | I → T | FND-05 (thang quyết định lưu trữ) giao **lane T** (Q-FND-1 chốt); Q-FND-2 chốt: `decimal` / `qty` trước `field.ref`. | mở |
| 2026-11-30 | I → R | <!-- [2026-11-30 05:56 PM Johnny Chu - Chu Hoàng Anh] S019-3 B3 (open-cake) --> **Route public không đọc phiên.** `authPlugin` (`core/auth.ts`) bỏ qua xác thực khi route khai `config.public` ⇒ `req.auth` luôn trống ⇒ `core.meta.about` qua HTTP **luôn** trả phần công khai, kể cả người đã đăng nhập (không có app / chuẩn / commit). Đo ở open-cake PR #15. Xin: trên route public, nếu có `Authorization` hợp lệ thì gắn `req.auth` (không bắt buộc, sai thì bỏ qua — không trả 401). Chân trang không bị ảnh hưởng (chỉ cần số phiên bản). | **xong** (R <!-- [2026-12-26 05:31 PM Johnny Chu - Chu Hoàng Anh] LANES 974 -->: route công khai đọc phiên tuỳ chọn trong `authPlugin` (L-01, `core/auth.ts`); khoá sai thì bỏ qua, không 401; rà lại 2026-12-26) |
| 2026-11-30 | I → R | <!-- [2026-11-30 06:10 PM Johnny Chu - Chu Hoàng Anh] S019-3 B2 (open-cake) --> **Lỗi `redactSecrets` (`core/actions.ts`): gửi lặp hỏng khi đầu ra có trường `key` là object.** `SECRET_KEY = /(^key$|…)/i` khớp tên `key` bất kể kiểu ⇒ phản hồi lưu ở `action_requests` có `key: '***'` thay cho object không bí mật (`{ keyId, prefix }` của khoá API cake) ⇒ lần gửi lặp kiểm đầu ra hỏng ⇒ `VALIDATION_ERROR "key: sai kiểu (cần object)"` thay vì trả lại kết quả cũ. Tái hiện: open-cake `CAKE_CORE_RUNTIME=all`, test `staff.http` NT-NV-005 (PR #16: 206 / 207, đây là ca duy nhất còn lại). Đề xuất: chỉ che khi giá trị là **chuỗi / số** (object, mảng thì đi tiếp vào trong). Bằng chứng lưu nguyên đầu vào (STD-EVD-5, dòng trên) open-cake đã tự gỡ ở bộ chuyển đổi (chỉ đưa lõi băm đầu vào) — yêu cầu đó vẫn đúng cho app khác. | **xong** (R <!-- [2026-12-26 05:31 PM Johnny Chu - Chu Hoàng Anh] LANES 975 -->: `redactSecrets` chỉ che giá trị chuỗi / số, object `key` giữ nguyên (L-02, `core/actions.ts`); rà lại 2026-12-26) |
| 2026-11-30 | I → T | <!-- [2026-11-30 07:44 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 (app mẫu) --> **Dòng danh sách của `defineEntity` không có `id`.** `core/list.ts` chọn `(id)::text AS __id` để làm con trỏ rồi bỏ khỏi dòng trả ra ⇒ web-shell `ListScreen` (dùng `r.id`) không mở được chi tiết khi bấm dòng — với MỌI thực thể. Đo ở `packages/web-shell/test/app-mau.test.mjs` (ca "LỖ HỔNG (lane T)" đang skip có lý do). Đề nghị: trả `id` (chuỗi) trong mỗi dòng. <!-- [2026-11-30 07:50 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — rút ý tiền: lane T đính chính, tiền HIỆN là số JSON ở cả .get và .list (khớp nhau); đổi sang chuỗi là ADR-0009 chưa chốt --> | mở — lane T nhận, PR riêng |
| 2026-11-30 | I → R | <!-- [2026-11-30 07:44 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 (app mẫu) --> Thêm `examples/*` vào `pnpm-workspace.yaml` (tệp chung) để app mẫu import `@bizcity/platform/…` như app thật; lúc đó lane I xoá `examples/_deps.mjs` và đường dẫn `../../packages/…/dist`. | **xong** (R <!-- [2026-12-26 11:51 PM Johnny Chu - Chu Hoàng Anh] LANES 977 -->: `pnpm-workspace.yaml` thêm `'examples/*'` (PR này); đã thử một app mẫu tạm có `package.json` phụ thuộc `@bizcity/platform: workspace:*` + `zod` ⇒ nạp được lõi qua workspace. Việc của lane I: thêm `package.json` cho từng app mẫu, xoá `examples/_deps.mjs` và đường dẫn `../../packages/…/dist`) |
| 2026-11-30 | I → R | <!-- [2026-11-30 08:02 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 (app mẫu chạy thật) --> **Nâng mức yêu cầu "route public không đọc phiên" (dòng 2026-11-30 05:56 PM).** Không chỉ `core.meta.about`: `core.meta.menu` và `core.meta.screens` cũng khai `public` ⇒ `mountActions` gắn route công khai ⇒ qua HTTP LUÔN chạy như người lạ ⇒ menu rỗng, màn `[]` dù gửi khoá đúng ⇒ **web-shell không chạy được qua HTTP với route lõi tự gắn**. Đo thật ở `examples/server.mjs` (đường vòng: gắn hai action trên route có xác thực). Đề nghị: `authPlugin` đọc phiên TUỲ CHỌN trên route công khai (có header hợp lệ ⇒ gắn `req.auth`; sai ⇒ bỏ qua, không 401). | **xong** (R <!-- [2026-12-26 05:31 PM Johnny Chu - Chu Hoàng Anh] LANES 978 -->: cùng sửa L-01 với dòng 2026-11-30 05:56 PM: `core.meta.menu` / `screens` đọc phiên tuỳ chọn; rà lại 2026-12-26) |
| 2026-11-30 | I → T | <!-- [2026-11-30 08:02 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 --> Metadata màn: thêm **nhãn cho từng giá trị `enum`** (vd `values: [{ value: 'may-tinh', label: 'Máy tính' }]` hoặc `valueLabels`) — hiện web-shell chỉ có mã thô (`cho-duyet`). Lane I sẽ vẽ nhãn khi metadata có. | xong — metadata màn có `valueLabels` (cột, bộ lọc, trường), web-shell vẽ nhãn <!-- [2026-12-09 08:56 PM Johnny Chu - Chu Hoàng Anh] SO-SACH-I — đóng yêu cầu đã đáp ứng --> |
| 2026-12-01 | I → R | <!-- [2026-12-01 12:04 AM Johnny Chu - Chu Hoàng Anh] M2 S003-12 --> **M2 ui-kit:** mã đã có ở `packages/web-shell/src/ui-kit*.ts(x)` (đường `@bizcity/web-shell/ui-kit`, khớp `exports "./*"` sẵn có — lane I không sửa `package.json`). Nhờ lane R: (1) tạo gói `@bizcity/ui-kit` theo PHASE-005 10-GOI (G-1/G-2: app dùng ui-kit mà không cần shell), mã dời sang đó, đường cũ thành tệp chuyển tiếp (R-CORE-2) — hoặc giữ đường con nếu R thấy chưa đủ điều kiện tách; (2) đưa vào build / test / `dong-goi` của bản kế tiếp. | mở |
| 2026-12-01 | I → R | <!-- [2026-12-01 12:22 AM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP — bốn lỗi lõi mở, sửa cho 0.7.4 (chủ chỉ đạo 2026-12-01: hoàn thiện core để phát hành) --> **Chủ chỉ đạo lane I sửa bốn lỗi lõi mở để phát hành hôm nay** — lane I đã chạm tệp của lane R: `core/auth.ts` (L-01, một khối trong `authPlugin`), `core/actions.ts` (L-02 một dòng `redactSecrets`; L-11 thêm `ctx.afterCommit`), `core/version.ts` (L-12). Chỉ thêm, không đổi hành vi route cần quyền. Nhờ lane R soát lại khi gộp việc của mình. | báo |
| 2026-12-01 | I → R · T | <!-- [2026-12-01 02:08 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-97 — công cụ dọn CSDL thử mồ côi --> Tệp mới trong `tools/` (vùng lane R): `tools/don-csdl-thu.mjs` — việc L-97 đã giao lane I; không nằm trong `pnpm test` ngoài tệp test của nó. Hai lane dùng máy thử riêng có thể chạy `node tools/don-csdl-thu.mjs` để xem dung lượng theo worktree. | báo |
| 2026-12-01 | I → T | <!-- [2026-12-01 05:18 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — mockup Chủ dữ liệu chủ duyệt --> **Màn Chủ dữ liệu (docs/ui/CHU-DU-LIEU.md, chủ duyệt 2026-12-01) cần:** ① action mới `core.authority.decline` (§3 — chủ quyết "thêm action riêng"; hợp đồng đề xuất, lane T chốt cách báo bên giao) · ② `core.sync.quarantine` (đọc) · ③ đọc mọi trục (`core.authority.list` hoặc `get` nhiều trục) · ④ epoch / từ chối mới nhất của bên nhận · ⑤ danh sách bản ghi bên kia cho `proposeMapping` · ⑥ số gói của trục chờ gửi. Bảng chi tiết: CHU-DU-LIEU.md §4. | chờ lane T |
| 2026-12-01 | I → R · T | <!-- [2026-12-01 07:02 PM Johnny Chu - Chu Hoàng Anh] S004-W1-7 — chủ chốt: "đổi rồi rồi nâng zod sau" --> **Chủ chốt: open-ketoan đổi nguồn trên lõi 0.7.x, nâng `zod` 4 sau** (PHASE-004 · 50 §4a). Lane R: nhánh bảo trì `release/0.7` từ `v0.7.4` khi có bản vá đầu tiên; bắt trôi 2 tệp (`tax_code`) vào cả hai nhánh. Lane T: thay đổi lõi cần cho đổi nguồn phải vá được trên 0.7.x (không phụ thuộc `zod` 4). Người làm đổi nguồn ở open-ketoan: **chưa giao**. | báo |
| 2026-12-01 | I → R | <!-- [2026-12-01 07:48 PM Johnny Chu - Chu Hoàng Anh] S004-W1-7 — chủ: "bàn giao Lane R, m là lane khác" --> **Bàn giao đổi nguồn open-ketoan cho lane R.** Lane I đã mở rồi đóng open-ketoan #828 (PHASE-043, chưa merge); quyết định của chủ ghi trong lời bình đóng PR: lõi dòng 0.7, PR đổi nguồn merge sau `v0.2.0`, `types.ts` đi theo đổi nguồn (bỏ khỏi NT-MH-032). Nhánh nháp `docs/phase-043-doi-nguon-open-silk` còn trên open-ketoan. Lane I không làm việc đổi nguồn / phát hành. | bàn giao |
| 2026-12-02 | I → T | <!-- [2026-12-02 09:17 AM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 / k3 — k4 / k5 đã xong (#204); k1 / k3 thiếu API đọc + điều khiển ở lõi --> **Màn Liên kết ứng dụng (k1) và Thông số kết nối (k3)**, mockup chủ duyệt 2026-11-30 (`docs/ui/mockup-src/ket-noi.html`). Lõi hiện chỉ có `core.sync.mailbox.*`, `pair-code` / `pair-check`, `quarantine`; peer khai trong mã (`registerPeer` / `registerPeerSource`), ngắt mạch chỉ đọc được bằng hàm `peerCircuits()`. Nhờ lane T (`core/sync`): **(1)** `core.sync.peers.list` (`sync:manage`, đọc) — mỗi bản cài đã khai: `instance`, máy chủ của điểm nhận (không cả URL nếu không muốn lộ), loại sự kiện gửi đi (`on`) / nhận về, mã khoá + vân tay (không bí mật), trạng thái ngắt mạch, số gói chờ / đang thử lại / dead, gói chờ cũ nhất, lần **biên nhận khớp** cuối (k1 tính "Đang nối" theo cái này, ADR-0003), trạng thái tạm dừng (ai, lúc nào, lý do), thông số `Lane` đang dùng; **(2)** `core.sync.peers.pause` / `resume` `{peer, reason}` (`sync:manage`, ghi, bằng chứng) — gói xếp hàng, không mất; **(3)** `core.sync.peers.test` `{peer}` — gửi một gói thử có chữ ký, trả biên nhận; **(4)** k3 có nút **Lưu** thông số `Lane` + điểm nhận ⇒ cần chỗ lưu (bảng / tuỳ chọn) và luật ưu tiên với giá trị khai trong mã — lane T quyết thiết kế; tới lúc đó lane I vẽ k3 **chỉ đọc**. "Đối soát ngay" chờ S004-W5-4. Lane I không viết bản tạm; có (1) là dựng k1. | mở |
| 2026-12-02 | I → T | <!-- [2026-12-02 02:16 PM Johnny Chu - Chu Hoàng Anh] LANE-I-HT — chủ chốt: đồng ý theo đề xuất --> **Chủ chốt ba câu k1 / k3** ([40 · Hoàn thiện lane I §0](PHASE-006-BAN-SOI/40-HOAN-THIEN-LANE-I.md)): **Q-K-1 = A** — `core.sync.peers.pause` / `resume { peer, reason }` (`sync:manage`, ghi, bằng chứng), lưu `setting_values` phạm vi **đơn vị**, khoá `bizcity.sync.peer.<instance>.paused` = `{ by, at, reason }`; bộ gửi không nhận việc của (peer, đơn vị) đang dừng — gói giữ `pending`, không tính lần thử; đọc qua `defineCache` huỷ sau commit; `core.sync.peers.list` trả `paused` thật. **Q-K-2 = A** — phong bì thử `kind: 'ping'` trong `bizcity_sync@1` 1.x (chỉ thêm; sửa chuẩn ở bizcity-platform): bên nhận kiểm chữ ký + `target`, trả biên nhận `inbox: 'ping'`, không cất gì; bên nhận cũ trả 4xx ⇒ màn báo chưa hỗ trợ; action `core.sync.peers.test { peer }`. **Q-K-3 = A** — không sửa thông số kết nối từ màn tới 1.0: k3 chỉ đọc, lane I bỏ nút Lưu; **không** cần ADR. Lane I mở khoá Tạm dừng / Thử kết nối khi action vào `main`. | lane T đã làm: #217 · #218 · #229 (xem §8 2026-12-02 07:12 PM) |
| 2026-12-02 | I → T | <!-- [2026-12-02 06:47 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 --> **Bộ lọc đã lưu / màn Cài đặt (S007-V-3, mockup f1 / f16 / f9 đã duyệt):** lane I đã làm "★ Bộ lọc của tôi" theo **người** trên `core.me.meta` (app tự khai khoá json, truyền `viewsKey`). Nhờ lane T: **(1)** lõi khai sẵn một khoá tuỳ chọn cá nhân cho bộ lọc đã lưu (đề xuất `bizcity.list.saved_views`, kiểu `json`) để mọi app có ngay, không phải tự khai; **(2)** bộ lọc dùng chung theo **đơn vị / tổ chức** (G4): chỗ lưu + quyền ai được tạo / sửa; **(3)** action công khai liệt kê khoá cài đặt (`settings.ts`: khoá, kiểu, nhãn, giá trị hiện hành theo bậc) để vẽ màn Cài đặt từ registry (G5, mockup f9). Lane I không viết bản tạm. | <!-- [2026-12-02 08:52 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 màn Cài đặt --> lane T: **(1)** khoá lõi `bizcity.list.saved_views` (`SAVED_VIEWS_KEY`, json, mọi app có ngay) · **(3)** `core.settings.values` / `.get` / `.history` / `.set` theo bizcity_settings@1 §2.4 — PR feat/settings-actions. **(2)** bộ lọc dùng chung theo đơn vị / chi nhánh: `core.views.shared.list` / `.save` / `.delete` (khoá `bizcity.list.shared_views`, ghi cần `settings:write`) <!-- [2026-12-02 10:52 PM Johnny Chu - Chu Hoàng Anh] KHUNG-VIEWS-1 --> |
| 2026-12-02 | I → T | <!-- [2026-12-02 07:54 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 --> "Thông tin thêm" (V2-5): sheet "Áp cho" cần **danh sách tổ chức / chi nhánh** người dùng được ghi (đọc qua action nào của lõi?) và `.get` cần biết tổ chức / chi nhánh đang xem. Lane I đang để hai bậc này khoá kèm lý do. | mở |
| 2026-12-02 | I → R | <!-- [2026-12-02 09:52 PM Johnny Chu - Chu Hoàng Anh] S006-C2 bước 4 --> (1) Gắn `node tools/kiem-dem.mjs --check` vào `pnpm test` (`package.json` của lane R) — máy kiểm "không dùng new Map() làm đệm ngoài defineCache" (R-STD-CACHE-1), sổ nợ `tools/kiem-dem.no.json`. (2) Quyết hai chỗ trong tệp của lane R: `authz/engine.ts` `patternCache` (đề xuất miễn: chỉ nhớ biểu thức dịch từ mẫu quyền khai trong mã — thêm chú thích `kiem-dem: miễn — <lý do>`); `db/site-registry.ts` `byHost` (đệm máy chủ → site **đọc từ CSDL điều khiển, chạy TRƯỚC khi có site** — `defineCache` phạm vi `site` không dùng được, `global` cấm dữ liệu CSDL: cần lane R chọn — miễn có lý do, hay thêm phạm vi "điều khiển" vào `defineCache`). (3) Duyệt #242 (C2). | **xong** (R <!-- [2026-12-26 05:31 PM Johnny Chu - Chu Hoàng Anh] LANES 990 -->: (1) `kiem-dem --check` có trong `pnpm test:chuoi`; (2) `patternCache` và `byHost` miễn có lý do (chú thích `kiem-dem: miễn`); (3) #242 đã merge; rà lại 2026-12-26) |
| 2026-12-02 | I → R | <!-- [2026-12-02 10:14 PM Johnny Chu - Chu Hoàng Anh] kiểm toàn diện 2026-12-02 --> **L-117:** `pnpm test` trên `main` sạch đỏ 10 ca, cả 10 ở `dien-tap.test.mjs`: mục bắt buộc `M-2.tai` (commit `3af7ac8`, ADR-0001 SD-1) cần cột `items.merged_into_item_id` mà CSDL thử của diễn tập không có. Xin cập nhật CSDL thử / hồ sơ đo. | <!-- [2026-12-02 10:15 PM Johnny Chu - Chu Hoàng Anh] L-117 — chủ chỉ đạo tự seed dữ liệu thử --> **lane I đã làm theo lệnh chủ** (#248: seed cột + chuỗi gộp, ca mới M-2.tai) — lane R xem lại khi rảnh |
| 2026-12-02 | I → T | <!-- [2026-12-02 10:14 PM Johnny Chu - Chu Hoàng Anh] kiểm toàn diện 2026-12-02 --> **L-125:** thêm / sửa qua `defineEntity` không phát sự kiện nghiệp vụ ⇒ bản cài liên kết không nhận gì trừ khi app tự `emitEvent`. Xin quyết: thực thể có phát sự kiện mặc định không, và ghi vào tài liệu `defineEntity` / Kết nối. | mở |
| 2026-12-02 | I → T | <!-- [2026-12-02 11:02 PM Johnny Chu - Chu Hoàng Anh] S007-④ K2 --> Màn Kết nối hiện "Tạm dừng bởi **user:1**": `core.sync.peers.list` trả `paused.by` là mã người làm (actor id), mockup ghi tên ("bởi Lan"). Xin trả thêm tên hiển thị (`paused.byName`) — màn sẽ dùng khi có, chưa có thì giữ mã. | mở |
| 2026-12-03 | I → T | <!-- [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G5 --> Màn Cài đặt chung (G5): (1) khoá lõi `bizcity.sync.peers_paused` khai bằng `registerCoreSetting` **không có `label`** ⇒ màn hiện chính khoá — xin thêm nhãn (vd "Bản cài đang tạm dừng gửi"). (2) Bậc **Chi nhánh** cần danh sách chi nhánh người xem được chọn (cùng nguồn với "Áp cho" của V2-5). (3) f9 vẽ bậc "Bản cài" / "Chuỗi (site)" — sổ cài đặt của lõi chưa có hai bậc này; màn không hiện. | mở |
| 2026-12-03 | I → T | <!-- [2026-12-03 12:29 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 --> Lịch sử cài đặt (`core.settings.history`) trả `by` là mã người làm ("user:1") — cùng chỗ hổng với `paused.by` của Kết nối. Xin trả kèm tên hiển thị (`byName`) ở cả hai; màn dùng khi có. | mở |
| 2026-12-03 | I → R · T | <!-- [2026-12-03 08:11 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP phân loại — chủ giao: đánh giá sổ lỗi, xây phân loại, "xử lý theo đề xuất" --> **Báo — hai tệp mới trong `tools/` (vùng lane R), chủ giao trực tiếp:** `tools/kiem-loi-da-gap.mjs` (phân loại sổ lỗi: cột Loại `<GỐC> · P<n>`, mức M1–M5, sổ nợ `tools/kiem-loi-da-gap.no.json`) và `tools/kiem-css.mjs` (máy kiểm CSS của web-shell, sổ nợ `tools/kiem-css.no.json`). Cả hai chạy trong `pnpm test` qua tệp test (`platform/test/kiem-loi-da-gap.test.mjs`, `web-shell/test/kiem-css.test.mjs`) — **không sửa `package.json`**. Lane R soát, nhận làm chủ nếu muốn. Mọi lane thêm dòng sổ lỗi thì ghi cột Loại (`docs/LOI-DA-GAP.md` § Phân loại). <!-- [2026-12-03 08:40 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP M4 — loại KG --> Thêm tệp thứ ba `tools/kiem-man.mjs` (loại KG: mỗi màn `*Screen` của web-shell có test vẽ qua HTTP; khuôn `docs/tools/*.selfcheck.js`), chạy qua `web-shell/test/kiem-man.test.mjs`. **Lane T lưu ý:** thêm màn `*Screen` mới vào web-shell ⇒ kèm ca VẼ màn qua HTTP thật, không thì `pnpm test` đỏ. | báo |
| 2026-12-03 | I → R · T | <!-- [2026-12-03 09:09 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 1 — chủ chốt: "Lane I builds TE-1 end-to-end", báo từng tệp của lane R / T --> **Báo — Trust Engine TE-1 đợt 1, lane I chạm tệp của lane R / T theo lệnh chủ:** `db/migrate.ts` (cột `schema_migrations.checksum`, `migrationChecksum`, `checkMigrationChecksums`, hook `acceptChecksumChange`; tệp đã áp bị sửa ⇒ `MIGRATION_CHECKSUM_MISMATCH`, dòng cũ ghi dấu vân lần đầu — **không chặn bản cài đang chạy**), `system/diagnostics.ts` (phép kiểm L1 `MIGRATION_CHECKSUM`), `test/migrate.test.mjs` (+2 ca). **App lưu ý (open-ketoan, open-cake):** sau lần nâng này, sửa một tệp migration đã áp sẽ làm `runMigrations` dừng — thay đổi lược đồ thì thêm tệp mới. Kiểm kê + phát hiện cần giao (TE0-1…7): `docs/trust/TE-0-KIEM-KE.md`. | báo |
| 2026-12-03 | I → R · T | <!-- [2026-12-03 10:35 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 2 --> **Báo — TE-1 đợt 2 chạm tệp chung:** `system/diagnostics.ts` (kết quả có `ran` / `status` / `reason`, báo cáo có `notRun` — **chỉ thêm, `level` và `summary` giữ nguyên**; `registerDiagnostics` ghi lại ghi đè phép kiểm KHÁC cùng mã + cảnh báo, khai `replaces` để nêu lý do; phép kiểm L1 `DIAGNOSTIC_OVERRIDES`, `MODULES_CACHE_FRESH`), `core/module-registry.ts` (thêm `peekDisabledModules`, chỉ đọc đệm). Tệp mới của lane I: `inspect/repair.ts`, `inspect/repair-recipes.ts` (sổ recipe sửa, EXPERIMENTAL — **xin lane R cấp số ADR** cho Repair Registry). **App lưu ý:** app cố ý thay phép kiểm lõi cùng mã ⇒ khai `replaces: '<lý do>'`, không thì `DIAGNOSTIC_OVERRIDES` cảnh báo. | báo |
| 2026-12-03 | I → R | <!-- [2026-12-03 10:54 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 3 --> **Báo — TE-1 đợt 3 chạm tệp của lane R:** `tools/kiem-luoc-do.mjs` (viết lại trên ảnh chụp lược đồ; DA_BIET thêm `setting_values_scope_type_check#4c85b963323f`, khoá có thể kèm dấu vân), mới `packages/platform/src/db/schema-snapshot.ts` + test `schema-snapshot.test.mjs`, `kiem-luoc-do.test.mjs`. Không đổi package.json. Nhờ lane R: (1) trước khi cắt bản, chạy `kiem-luoc-do` trên open-ketoan — nay so cả mặc định / chỉ mục / chính sách nên có thể báo khác mới; (2) khi open-ketoan lên 0006 (R-FLOW), xoá dòng DA_BIET đó (công cụ in "DA_BIET thừa"). |
| 2026-12-04 | I → R | <!-- [2026-12-04 09:34 AM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 4 --> **Báo — TE-1 đợt 4 (chỉ thêm test):** `packages/platform/test/dien-tap-khoi-phuc.test.mjs` + `test/fixtures/control-migrations/0001_toi_thieu.sql` (lược đồ điều khiển tối thiểu trích từ open-ketoan). Không đổi mã chạy, không đổi package.json. **Nhờ lane R (L-154):** lõi mang `db/control-migrations` của mình (PHASE-001 R-3) — xong thì test trỏ sang thư mục thật và xoá tệp tối thiểu. |
| 2026-12-04 | I → R · T | <!-- [2026-12-04 06:52 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 5 --> **Báo — TE-1 đợt 5 (chỉ thêm):** `tools/trust-scoreboard.mjs`, `docs/trust/trust-rubric.json`, `docs/trust/TRUST-SCOREBOARD.md`, `docs/trust/trust-evidence.json`, test `trust-scoreboard.test.mjs`. Không đụng `tools/scoreboard*.mjs` / `docs/scoreboard/` của lane R, không đổi package.json. **Nhờ lane R:** (1) cấp số ADR cho trọng số Trust-100; (2) quyết có đưa `node tools/trust-scoreboard.mjs --check` vào lệnh phát hành không (nó đòi đo lại khi tệp bằng chứng đổi). **Nhờ lane T:** TE0-6 (danh sách bề mặt công khai) là blocker `T01.public-api` của lõi. |
| 2026-12-04 | I → R · app | <!-- [2026-12-04 09:14 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 6 --> **Báo — TE-1 đợt 6:** ma trận `tools/ma-tran-app.mjs` (lane R) nay chạy trong lượt đo Trust (`T04.matrix`, chỉ GỌI công cụ, không sửa nó). Kết quả lần đầu (**L-158**): **open-cake** `89cf459` — 42 lỗi kiểu mới trên lõi 0.8 (app còn ghim `@bizcity/platform` 0.7.4 + kysely 0.27.4; lõi kysely 0.28.20) ⇒ nhờ chủ open-cake nâng kysely khi lên lõi 0.8; **open-ketoan** `b55d0be` — không đo được vì nền riêng trôi 112 tệp sau `ba9b560` ⇒ nhờ chạy `tools/doi-nguon/bat-troi.mjs`. Lane R: máy phát hành muốn đo đủ thì đặt `OPENSILK_KETOAN_DIR`, `OPENSILK_CAKE_DIR`. |
| 2026-12-05 | I → T · R | <!-- [2026-12-05 02:37 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 8 --> **Báo — TE-1 đợt 8:** tệp mới `packages/platform/src/db/lean-check.ts` (chỉ đọc catalog), `tools/kiem-lean.mjs` + `tools/kiem-lean.no.json`; sửa `tools/kiem-loi-da-gap.mjs` (`--app`), `tools/trust-scoreboard.mjs`. Không đổi package.json, không đổi migration. **Nhờ lane T (L-164):** một migration lõi thêm chỉ mục cho 12 khoá ngoại (`notifications.recipient_user_id` — chuông lọc theo cột này; `notification_reads`, `user_meta_values`, `user_role_assignments`, `tenant_role_rules`, `api_keys`, `mcp_confirm_tokens`, `event_inbox.conflict_of`; <!-- [2026-12-05 03:12 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 9 --> **thêm 4 từ USERS-CORE 0021:** `user_sessions` (tenant_id, user_id), `user_tokens` (tenant_id, user_id) — 16 tổng) — xong thì chạy `node tools/kiem-lean.mjs --ghi` để giảm sổ nợ. **Lane R:** `tools/kiem-lean.mjs --check` (chặn phát hiện MỚI) có thể vào lệnh phát hành; quyết của lane R. |
| 2026-12-05 | I → R · DX | <!-- [2026-12-05 03:13 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 9 --> **Báo — TE-1 đợt 9:** tệp mới `tools/app-tren-ban-phat-hanh.mjs` + test; sửa `tools/kiem-lean.mjs` (`--no`). Không đổi package.json, không đổi app mẫu. **L-166:** khuôn personal-assets chạy trên `v0.8.0-beta.2` trượt 10 / 16 ca vì `@bizcity/module-sdk/dev-loader` (#309) có sau thẻ ⇒ **nhờ lane R** cân nhắc phát hành bản kế; **nhờ lane DX** cho khuôn chặn sớm khi lõi thiếu `dev-loader` (câu + cách sửa) thay vì `ERR_MODULE_NOT_FOUND`. |
| 2026-12-05 | I → R | <!-- [2026-12-05 05:13 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 10 --> **Báo — chạm tệp của lane R theo chỉ đạo của chủ (2026-12-05):** `.github/workflows/release.yml` (thêm MỘT bước `node tools/trust-scoreboard.mjs --gate` sau `pnpm test`), `package.json` gốc (thêm script `trust`; không đổi phiên bản, không thêm phụ thuộc). **Cổng này chặn bản phát hành khi:** bằng chứng lệch thước đo · mã (packages / tools / examples / package.json) đổi sau lần đo · thoái lui so với `docs/trust/trust-baseline.json` · nợ nâng cấp quá hạn. **Không** đòi hết blocker. **Việc thêm cho lane R:** trước mỗi thẻ chạy `--run` (cần Postgres thử + `OPENSILK_KETOAN_DIR`, `OPENSILK_CAKE_DIR`) → `--ratchet` → commit `docs/trust` (quy trình: `docs/trust/TE-0-KIEM-KE.md` §13). Cần ADR cho trọng số: chủ đã duyệt, số ADR do lane R cấp. |
| 2026-12-05 | I → T | <!-- [2026-12-05 05:59 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 10 --> **Báo — TE-1 đợt 10:** tệp mới `tools/be-mat.mjs`, `tools/lib/import-scan.mjs`, `docs/trust/be-mat-cong-khai.json` + test; không đổi mã lõi, không đổi package.json. **Nhờ lane T:** (1) duyệt danh sách bề mặt (393 mục — hạt giống từ import thật; quyết định phần nào là công khai có chủ ý ngoài import hiện có); (2) **L-167:** open-ketoan import 9 tên lõi không còn (`platform/db/types` · `accounting-contracts`) — khôi phục hay công bố thay thế. |
| 2026-12-05 | I → R · T | <!-- [2026-12-05 07:12 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 11 --> **Báo — TE-1 đợt 11 (chủ chỉ đạo "code lane T"):** tệp mới `tools/ma-tran-ban-phat-hanh.mjs`, `docs/trust/ma-tran-ung-dung.json` + test; sửa `tools/be-mat.mjs`, chụp lại `docs/trust/be-mat-cong-khai.json` (28 khoá; lý do trong changelog của tệp — `HookDef` thành union hai hook từ USERS-CORE 3b, thêm loại hook, tương thích). Không đổi mã lõi, không đổi package.json. **Nhờ lane T xác nhận** việc duyệt thay đổi `HookDef`. **Nhờ lane R:** open-ketoan chưa theo chuẩn UAR (chưa có `bizcity.app.json` / lockfile / `createServer`; lõi nhúng trong repo, `packages/platform` 0.1.0) — ô open-ketoan / open-cake của ma trận là SKIPPED tới UAR-05B / 05A. |
| 2026-12-05 | I → T · R | <!-- [2026-12-05 07:40 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 12 --> **Báo — chạm tệp của lane T theo chỉ đạo của chủ ("code lane T"):** migration lõi **0023** (giữ chỗ ở CLAIMS) `packages/platform/db/migrations/0023_platform_chi_muc_khoa_ngoai.sql` — chỉ thêm 14 chỉ mục cho 16 khoá ngoại (L-164); `migrate-ketoan-legacy.ts` (+1 dòng "chờ open-ketoan"); `tools/kiem-lean.no.json` về trống; test `nen-tang.test.mjs` (+0023) và `chi-muc-khoa-ngoai.test.mjs` (mới). Không đổi cột / ràng buộc / dữ liệu. **Nhờ lane T xác nhận.** |
| 2026-12-03 | I → R | <!-- [2026-12-03 08:11 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP M4 — lộ trình lên M4 / M5 --> Sổ lỗi ở **M3**; ba loại (GD, QB, SO) đã có máy kiểm. Để lên M4 / M5, xin lane R: **(1)** `kiem-dau` — dấu sửa (R-STAMP) không được muộn hơn đồng hồ / giờ commit, đúng khuôn; luật chữ L-60 đã lặp ở L-95 và L-134 (ba lần trong một phiên 2026-12-03). **(2)** `kiem-tien` thêm mẫu `Number(<tên tiền>)` / `+x` (**L-135**: `Number(row.so_tien)` lọt, đúng dạng L-20). **(3)** Gắn `kiem-dem --check` vào `pnpm test` (dòng 2026-12-02 09:52 PM, L-120) — loại CU lên P3. **(4)** Máy kiểm cho loại QT còn lại (vá tài liệu chỉ qua script ném lỗi khi không khớp — L-123). | **xong (1)–(3)**, (4) còn mở (R <!-- [2026-12-26 11:59 PM Johnny Chu - Chu Hoàng Anh] LANES 1009 -->: (1) `tools/kiem-dau.mjs` trong `pnpm test` (PR này) — trên 150 commit gần nhất của main bắt 72 dấu giờ tương lai, gồm hai dấu 03:30 / 03:50 PM của #997 / #998, không báo nhầm khuôn; (2) `kiem-tien` đã có `Number(<tiền>)` / `+x` (L-135, 2026-12-10); (3) `kiem-dem --check` đã trong `pnpm test:chuoi`. (4) máy kiểm "vá tài liệu chỉ qua script ném lỗi khi không khớp" (L-123) chưa làm. Lane I cập nhật sổ lỗi: loại TG có máy kiểm) |
| 2026-12-03 | I → T | <!-- [2026-12-03 08:11 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP M4 — loại HD --> Loại **HD (hợp đồng lệch)** là loại đông nhất sổ lỗi (23 dòng, 61% ở P ≤ 1). Xin `kiem-hop-dong` (hoặc phép kiểm lúc khởi động trong `defineScreen`): nút / hàng loạt trên màn trỏ action không có `expose.http` ⇒ báo (L-35); `field.enum` hiện cho người dùng mà thiếu `valueLabels` ⇒ báo (L-13). Có máy kiểm thì loại HD lên P3. | mở |
| 2026-12-04 | I → T | <!-- [2026-12-04 10:38 AM Johnny Chu - Chu Hoàng Anh] S005-F8-3 màn nhập (lane I) --> **Màn "Nhập từ tệp" xong phần chính** (bàn giao #288). Nhờ lane T ba việc lõi nhỏ: (1) lỗi thiếu cột / ghép sai gửi kèm `columns` như kết quả chạy thử (màn đang đoán cột tự khớp theo luật tên, không biết bí danh trường); (2) `core.meta.screens` gửi `import` kèm `allowed: false` + quyền cần khi người xem thiếu quyền ghi (n5 "nút khoá + quyền cần" — hiện lõi bỏ hẳn `import`); (3) bộ lọc danh sách "tạo từ <thời điểm> · bởi tôi" để màn lọc các dòng vừa nhập (Q-N-4). Tệp chung lane I đã chạm: `examples/app.mjs` (gắn `IMPORT_ACTIONS`, `registerJobs(IMPORT_JOBS)`), `examples/so-tai-san/module.mjs` (`import: true`). |
| 2026-12-04 | I → T | <!-- [2026-12-04 07:23 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 đợt 2 (chuông, lane I) --> **Chuông `/imports/<id>` xong** (bàn giao #288, mục cuối của Checklist A): `NotificationBell` + `ImportJobView` ở web-shell, app mẫu gắn `core.notify.mine` / `.read`. Tệp chung lane I đã chạm: `examples/app.mjs` (gắn hai action thông báo), `examples/web/app.mjs` (🔔 + đường `#/imports/<id>`). Ba việc lõi nhờ lane T ở dòng trước vẫn mở. |
| 2026-12-05 | R → I | <!-- [2026-12-05 10:40 PM Johnny Chu - Chu Hoàng Anh] UAR-05B (open-ketoan PHASE-045) — trả lời dòng TE-1 đợt 11 --> **Trả lời dòng TE-1 đợt 11 (2026-12-05, I → R · T), phần open-ketoan:** đọc lại trên open-ketoan `main` / `dev` thì open-ketoan **đã có** `bizcity.app.json` (`bizcity_app@1`) và **không còn** lõi nhúng: `@bizcity/platform` / `module-sdk` cài từ release (`main` 0.7.8, `dev` 0.8.0-beta.2). Còn thiếu đúng hai thứ của UAR: khối `runner` trong manifest và `bizcity.lock.json`, cùng entrypoint `createServer`. Ô open-ketoan của ma trận để SKIPPED tới UAR-05B là đúng; lý do nên ghi là "chưa chạy qua Runner", không phải "lõi nhúng". UAR-05B nay là PHASE-045 của open-ketoan (lane R, đo nền B0 xong: open-ketoan #926, #929). | xong |
| 2026-12-16 | I → R · T | <!-- [2026-12-16 09:27 PM Johnny Chu - Chu Hoàng Anh] STAB-P1 SI-01 --> **runAction ngoài ngữ cảnh yêu cầu không gắn đơn vị cho RLS** (phát hiện của pilot SI-01, `packages/platform/test/stab-si01-tenant-isolation.test.mjs` ca `known-gap`): pool chỉ đặt `bizcity.tenant_id` từ `currentRequest()`; gọi `runAction(def, input, { auth })` ở việc nền / CLI thì `bizcity_tenant_visible()` trả true cho mọi đơn vị ⇒ RLS không đứng chặn, cô lập chỉ còn ở repo / handler. Đo 2026-12-16: action đọc `business_documents` không lọc đơn vị, vai `oc_app`, ngoài yêu cầu ⇒ thấy chứng từ của đơn vị khác; cùng action qua ngữ cảnh yêu cầu ⇒ 0 dòng. Đề xuất: `runAction` tự mở ngữ cảnh với `auth.tenantId` khi chưa có (hoặc `set_config` trong giao dịch action). Khi sửa, ca `known-gap` đổi thành 0 dòng và catalog SI-01 bỏ `known_gaps`. Chủ `core/actions.ts` / `db/client.ts` quyết. | **xong** (R <!-- [2026-12-26 03:12 PM Johnny Chu - Chu Hoàng Anh] SI-01-GAP -->: `runAction` tự mở ngữ cảnh mang `auth.tenantId` khi chưa có; ca known-gap thành ca `limit` 0 dòng; catalog SI-01 bỏ known_gap; bằng chứng SI-01 cần chạy lại `stability-maturity --run` — UNKNOWN tới lúc đó) |
| 2026-12-16 | I → T | <!-- [2026-12-16 09:27 PM Johnny Chu - Chu Hoàng Anh] STAB-P1 SI-01 --> `packages/platform/test/action-negative.test.mjs` chạy bằng superuser (không `DB_SET_ROLE = 'oc_app'`, không ngữ cảnh yêu cầu) ⇒ ca "vượt đơn vị qua input" chỉ chứng minh lớp repo, RLS không được kiểm. Đề xuất thêm `DB_SET_ROLE` + `withRequestContext` như pilot SI-01 (lưu ý: `doc_ref` đánh số theo đơn vị, ca chéo phải chọn `doc_ref` không có ở đơn vị người gọi). | mở |
| 2026-12-16 | I → R | <!-- [2026-12-16 10:17 PM Johnny Chu - Chu Hoàng Anh] STAB-P2 BC-02 --> **Sổ nhận đồng bộ chọn handler theo `type`, không theo `version`** (phát hiện của verifier BC-02, `packages/platform/test/stab-sync-recovery-contract.test.mjs` ca `known-gap`): `registerInboxHandler` khoá theo loại; gói `version: 2` của loại đã có handler vào handler viết cho version 1, không bị cách ly `SYNC_SCHEMA_UNSUPPORTED`. Đề nghị: khai phiên bản hỗ trợ trên handler (vd `versions: [1]`) và cách ly gói ngoài danh sách, hoặc ghi rõ trong bizcity_sync@1 rằng handler phải tự kiểm `event.version`. Lane I chỉ khoá hiện trạng bằng test, không sửa lõi. | **xong** (R <!-- [2026-12-26 03:27 PM Johnny Chu - Chu Hoàng Anh] BC-02-GAP -->: `InboxHandlerDef.versions` (mặc định [1]); phiên bản ngoài danh sách ⇒ cách ly SYNC_SCHEMA_UNSUPPORTED; ca known-gap thành ca `limit`; bằng chứng BC-02 / RC-03 cần `stability-maturity --run` — UNKNOWN tới lúc đó) |
| 2026-12-16 | I → R | <!-- [2026-12-16 10:31 PM Johnny Chu - Chu Hoàng Anh] STAB-P2 FP-03 --> **Kế hoạch SelfFix không dùng-một-lần** (phát hiện của verifier FP-03, `packages/platform/test/stab-fp03-selffix-scope.test.mjs` ca `known-gap`): `applyRepair` không ghi kế hoạch đã áp; nếu đúng chỗ lệch cũ quay lại trong hạn 15 phút, áp lại cùng kế hoạch chạy recipe lần hai (băm, hạn, chạy lại phép kiểm đều qua). F1 chỉ làm mới dữ liệu sinh ra và có kiểm lại nên hậu quả thấp, nhưng trái câu "kế hoạch cũ không gây hiệu ứng". Đề nghị: ghi `planId` đã áp (bộ nhớ + khoá CSDL như D3) và trả STALE khi áp lại. Lane I chỉ khoá hiện trạng bằng test. | **xong** (R <!-- [2026-12-26 03:20 PM Johnny Chu - Chu Hoàng Anh] FP-03-GAP -->: `applyRepair` nhớ planId đã áp tới hết hạn + `usedBefore` — action tra sổ bằng chứng, kiểm dưới khoá D3; áp lại ⇒ STALE; ca known-gap thành ca `limit`; AT-23 ③ qua khởi động lại; bằng chứng FP-03 cần `stability-maturity --run` — UNKNOWN tới lúc đó) |

### 9.5 Nhật ký bàn giao của lane I

### 2026-11-30 08:43 PM · lane I · xử lý mục mở trong LOI-DA-GAP
- Đã sửa: L-27, L-28, L-30, L-31 (ngày), L-34, L-35 (app mẫu), L-62 (test HTTP), L-68 (README web-shell). Ảnh chạy thật mới: `examples/anh/vd-ct-don-da-duyet.png`, `vd-hep-504.png`.
- Còn mở của lane I: L-29 (action-client hết giờ / huỷ / gửi lại cùng khoá), L-31 tên người trong hoạt động, L-33 (ô tham chiếu chạy thật — chờ #122), L-13 vẽ nhãn enum (chờ #133), test BẤM thật trên trình duyệt.
- Đề xuất lane T (L-35): `defineScreen` từ chối hoặc cảnh báo action không có `expose.http`.

### 2026-11-30 08:23 PM · lane I · sổ lỗi đã gặp (LOI-DA-GAP)
- `docs/LOI-DA-GAP.md`: mọi lỗi / lỗ hổng lane I đã gặp (PHASE-006, PHASE-007, open-cake PHASE-019), mỗi mục có cách phòng và lane chủ. Các lane thêm dòng của mình vào đúng nhóm (A lõi · B web-shell · C app · D quy trình).
- Đề nghị lane R: trỏ tới tệp này từ `AGENTS.md` (tệp của lane R) để agent đọc trước khi làm.

### 2026-11-30 08:02 PM · lane I · S007-V-2 — action-client + app mẫu chạy trên trình duyệt
- `web-shell/src/action-client.ts` (`createHttpCall`) 3 / 3; `examples/server.mjs` (chỉ dev: khoá dùng thử, 127.0.0.1, tệp tĩnh theo danh sách) + `examples/web/` (React UMD + import map). Ảnh chạy thật ở `examples/anh/`.
- Chạy thật lộ 3 lỗi: (1) lõi — route công khai không đọc phiên làm menu / màn rỗng qua HTTP (nâng mức yêu cầu lane R); (2) app mẫu của lane I — quyền `payments:approve` không có trong lõi (sửa: quyền module `vidu:duyet-nghi`; test cũ tự đặt tập quyền nên không bắt được, đã thêm ca dùng quyền thật của vai owner); (3) migration của app phải đánh số sau lõi (sửa: 9001 / 9002).
- Yêu cầu mới: lane T — nhãn cho giá trị `enum` trong metadata màn.

### 2026-11-30 07:44 PM · lane I · S007-V-2 — hai app mẫu
- `examples/so-tai-san` (23 dòng mã + migration 20 dòng), `examples/don-xin-nghi` (44 dòng + migration 23 dòng, action Duyệt quyền riêng); `examples/README.md`.
- Test `packages/web-shell/test/app-mau.test.mjs`: 4 qua + 1 skip có lý do (dòng danh sách thiếu `id` — yêu cầu lane T §9.4). Quy ước `Call` của web-shell: trả ĐẦU RA của action (list ⇒ `{ data, meta }`), không phải phong bì HTTP.
- Yêu cầu mới ở §9.4: lane T (id trong dòng danh sách; ý "tiền dạng chuỗi" đã rút — lane T đính chính: tiền hiện là số JSON ở cả get và list, ADR-0009 chưa chốt), lane R (`examples/*` vào workspace).
- Kế tiếp: máy chủ chạy thử + trang web cho app mẫu.

### 2026-11-30 07:17 PM · lane I · S007-V-2 bước 2 — ô tham chiếu + che / chỉ xem
- Hợp đồng: lane T PR #122 (PHASE-005 · 40 §2b). Giao diện chạy được cả khi máy chủ chưa gửi các khoá mới (thiếu `ref` / cờ ⇒ như cũ).
- `RefPicker` / `RefLabel` (prop `target` — `ref` là prop dành riêng của React, test bắt được), `formInput` bỏ ô chỉ đọc / bị che khi lưu. Test `ref-field.test.mjs` 5 / 5; web-shell 41 / 41; `pnpm test` 314 / 314.
- Chưa có: CSS cho `bz-ref*` (app tự định kiểu theo tiền tố `bz-` như các thành phần khác); ref trong `extension.fields` (lõi chưa có). Kế tiếp: app mẫu sổ tài sản + đơn xin nghỉ ở `examples/`.

### 2026-11-30 07:05 PM · lane I · S007-V-2 bước 1 — sổ kiểu trường
- Theo hợp đồng lane T gửi (7 kiểu trường + metadata màn hiện có; `masked` / `readOnly` / `scale` và `ref` lane T làm sau).
- `web-shell/src/field-kinds.ts`: hiện / nhập / kiểm theo kiểu; số và tiền là chuỗi thập phân (sửa lỗi `Number(v)` cũ). `validateForm` và renderer đi qua sổ. Test `field-kinds.test.mjs` 5 / 5 (so khớp `checkDecimal` của lõi); `pnpm test` 309 / 309.
- Kế tiếp: ô `masked` / `readOnly` khi lane T thêm cờ; kiểu `ref` (ô chọn tham chiếu gọi `<to>.list` với `q` + `cursor`) khi có S005-F1-2; app mẫu sổ tài sản + đơn xin nghỉ ở `examples/`.

### 2026-11-30 06:56 PM · lane I · S007-V-6 + V-4 khe mở rộng công khai
- Chủ xác nhận trong phiên lane I: lane I nhận giao diện PHASE-007 và làm chủ `packages/web-shell/**` (trừ `package.json` của gói — tệp chung).
- `web-shell/src/slots.tsx`: `SHELL_SLOTS`, `SCREEN_SLOT_POSITIONS`, `SlotRegistry` (`register`, `disable`, `widgetsFor`, `check`), `<Slot>`; `slots.lock.json` ghi khe đã công bố. Màn danh sách / form / chi tiết đã đặt khe. Thanh Bàn soi: `registerInspectorBar()` ⇒ khe `shell:footer:before`.
- Test `slots.test.mjs` 7 / 7 (khoá khe, thứ tự, xung đột, guard, HTML thô, khe trên màn, Bàn soi); `pnpm test` 304 / 304.
- Tệp chung đã chạm: không. Lane T: khi thêm loại màn / vị trí mới, khe mới thêm vào `SCREEN_SLOT_POSITIONS` + `slots.lock.json` (chỉ thêm).
- Việc kế tiếp của lane I: S007-V-2 đường vàng (action-client, renderer, sổ kiểu trường, ô chọn tham chiếu) + hai app mẫu sổ tài sản, đơn xin nghỉ ở `examples/`.

### 2026-11-30 05:56 PM · lane I · open-cake B2 tệp + B3 chân trang + S006-I5-3 thanh Bàn soi
- open-cake: #13 (đọc qua lõi), #14 (tải tệp nhị phân qua lõi), #15 (`GET /api/v1/meta/about` + chân trang "Open Silk phiên bản 0.7.1") **đã merge**; cả bộ 207 / 207 (cờ tắt và `reads`), ảnh chạy thật API + web.
- S006-I5-3: Q-C-3 và khe web-shell (I5-2) quá 24 giờ chưa trả lời ⇒ theo luật chủ chốt, lane I làm ở **tệp mới** `web-shell/src/inspector-model.ts`, `inspector-bar.tsx`, `inspector-css.tsx` (không sửa `index.ts` / `components.tsx`). App gắn `<InspectorStyles /><InspectorBar call={call} />` ngay trên chân trang; Bàn soi tắt ⇒ không vẽ gì. Test 6 / 6, `pnpm test` 294 / 294; ảnh `that-i1/i2/i4/i5`.
- Tệp chung đã chạm: không. Lane T: khi mở khe I5-2, thanh cắm vào khe không đổi mã. Lane R: yêu cầu mới ở §9.4 (route public không đọc phiên); S006-C1-4 vẫn chờ Q-C-3 (`afterCommit` cần sửa `core/actions.ts`, không làm được ở tệp mới).

### 2026-11-29 11:18 PM · lane I · open-cake B1 (bộ chuyển đổi) + yêu cầu lõi
- open-cake: #10 (kế hoạch) + #11 (đổi 26 mã action _ → -) **đã merge**; #12 bộ chuyển đổi ActionSpec → `defineAction` / `runAction`, cờ `CAKE_CORE_RUNTIME` mặc định tắt. So sánh cả bộ test: đường cũ 203 / 203, qua lõi (`cake.catalog`) 202 / 203.
- Khác biệt duy nhất = lõi lưu toàn bộ đầu vào vào bằng chứng, trái STD-EVD-5 ⇒ yêu cầu lane R ở §9.4. Hai phiên tên "Open-cake trong projects/ của crm (fork)" đều nhận lane T; lane I nhắn bằng [ref].
- Việc kế tiếp của lane I: bật cờ cho action ĐỌC của cake (không có bằng chứng) nếu chủ đồng ý; action ghi chờ lõi.

### 2026-11-29 10:28 PM · lane I · merge #100 + I6-2 chốt + đợt 3 (CSS + chụp mã thật)
- PR: #100 **đã merge**; chủ đồng ý cách I6-2 (không ngưỡng thời gian, chạy `do-moc.mjs` mỗi lần phát hành). PR mới: `feat/dot3-css-chup`.
- Đã làm: `DASHBOARD_CSS` + `<DashboardStyles />` (chỉ token; test chặn hex) · trang thử `test/chup/chup-dashboard.mjs` chụp mã thật ⇒ `docs/ui/mockup-shots/that-d1 / d3 / d4`. Ảnh lộ một lỗi test HTML không bắt: nhãn biểu đồ cột tràn đáy thẻ ⇒ đã sửa (`bz-bar-fill`, thẻ cột chiếm 2 cột lưới ≥ 1100 px).
- Tệp chung đã chạm: không (tệp mới trong `web-shell/src` + `dashboard.tsx` của lane I).
- Lane kia cần biết / cần làm: lane R — thêm bước "chạy `do-moc.mjs`, dán bảng" vào quy trình phát hành (I6-2). Lane T — CSS ở dạng chuỗi vì `exports` chỉ ánh xạ `./* → dist/*.js`; nếu muốn tệp `.css` riêng thì cần thêm mục `exports` (`package.json`, lane R).
- Việc kế tiếp của lane I: đợt 4 — gắn `core.meta.about` + `OpenSilkFooter` vào open-cake (chủ đã cho phép); chờ 0.8.0 hoặc dùng bản dựng cục bộ.

### 2026-11-29 10:19 PM · lane I · merge #96 + S006-I1-4 (mốc chi phí trên golden)
- PR: #96 **đã merge**. PR mới: `feat/s006-i1-4-moc` (script đo + tài liệu, không đổi mã chạy).
- Kết quả: nhiễu ≈ 2 ms giữa hai vòng cùng chế độ; `dev` +2,5–4 ms P50 / lượt; `off` / `sampled` (chưa cờ, cờ 20 %) trong nhiễu; bộ nhớ không tăng, trace đúng trần 50. Bảng ở CHECKLIST "Mốc chi phí — golden".
- Đề xuất cho S006-I6-2 (chờ chủ): không đặt ngưỡng thời gian trong `pnpm test` (sẽ chập chờn); giữ phần chặn xác định đã có + chạy `do-moc.mjs` mỗi lần phát hành.
- Tệp chung đã chạm: không. Script ở `packages/platform/test/inspect/do-moc.mjs` — không đuôi `.test.mjs` nên `pnpm test` không chạy.
- Lane kia cần biết / cần làm: lane R — nếu đồng ý thì thêm một bước "chạy `do-moc.mjs`, dán bảng" vào quy trình phát hành.
- Việc kế tiếp của lane I: đợt 3 — CSS `bz-*` + trang thử chụp so mockup.

### 2026-11-29 09:48 PM · lane I · merge #94 + đợt 1 gỡ rủi ro + tên `open-silk`
- PR: #94 **đã merge**. Chủ: "Giữ tên open-silk", "đồng ý các đề xuất, chấp nhận tên mới, sửa brand". PR mới: `feat/dot1-rui-ro`.
- Đã làm: `core.meta.about` chưa đăng nhập chỉ trả phiên bản Open Silk · TP-7 chỉ quét giá trị chữ · ADR-0006 §5.7 (không đặt cờ trên bản thật trước mốc I1-4; cờ theo từng tiến trình) · BRAND §1 tách "tên repo `open-silk`" với "mã máy `open-core`" + luật không tạo lại repo tên cũ · README / ECOSYSTEM / FOUNDATION / `bizcity.app.json` đổi link · PROGRESS cập nhật (dòng mới, rủi ro mới, PHASE-006 đếm lại).
- Tệp chung đã chạm: `docs/BRAND.md` (lane T — chủ giao trực tiếp), `bizcity.app.json` (trường `repo`), README.
- Lane kia cần biết / cần làm: lane R — ba yêu cầu mới ở §9.4 (URL `open-silk` trong `package.json` / `tools`; `devtools:write`; `kernel`; phát hành 0.8.0). Lane T — BRAND đã đổi theo chủ, xem §1.
- Việc kế tiếp của lane I: đợt 2 S006-I1-4 (mốc chi phí) → I6-2; đợt 3 CSS `bz-*` + trang thử chụp so mockup; đợt 4 gắn chân trang vào open-cake (chủ đã cho phép).

### 2026-11-29 09:34 PM · lane I · merge #92 + S006-I6-1 (Bàn soi chế độ lấy mẫu)
- PR: #92 **đã merge**. PR mới: `feat/s006-i6-1-sampled`.
- Tệp chung đã chạm: `config/env.ts` (`INSPECTOR` thêm `'sampled'`; câu báo của chặn `dev` ở bản thật chỉ sang `sampled`). Còn lại là tệp lane I (`inspect/collector.ts`, `inspect/actions.ts`, test, ADR-0006 §5).
- Lane kia cần biết / cần làm: `INSPECTOR_ACTIONS` có thêm `core.inspect.sample` — action **ghi** (`sideEffects: ['settings']`, cần `Idempotency-Key`), không MCP; dùng cổng `DEVTOOLS_OPS` như Bàn điều tra. App muốn mở đường thì `mountActions` như các action Bàn soi khác.
- Việc kế tiếp của lane I: S006-I1-4 (mốc chi phí trên module `golden`) ⇒ rồi S006-I6-2 (ngưỡng chặn).

### 2026-11-29 09:21 PM · lane I · merge #91 + bỏ ý `core.links.*`
- PR: #91 **đã merge** (`DashboardScreen`). PR mới: `docs/links-hop-dong` (chỉ tài liệu).
- Quyết định của lane I: **không** viết hợp đồng `core.links.*` đã đề xuất ở #91 — trùng `core/sync/*` lane T giữ chỗ (CLAIMS) và trái LANES §9 ("lane I chỉ đọc sau khi có"). Thay bằng danh sách trường màn d5 cần đọc, gửi lane T (§9.4).
- Việc kế tiếp của lane I: chờ API đọc đồng bộ của lane T; trong lúc chờ — S006-I6-1 (Bàn soi chế độ `sampled`) hoặc S006-I1-4 (mốc trên `golden`).

### 2026-11-29 09:14 PM · lane I · merge #90 + bizcity-platform #47 + `DashboardScreen`
- PR: #90 (open-core) và #47 (bizcity-platform, `bizcity_ux@1` 0.2.0-draft) **đã merge**; chủ **duyệt mockup dashboard** (d1, d3, d5, d6). PR mới: `feat/dashboard-screen`.
- Tệp chung đã chạm: không (`web-shell/src/dashboard.tsx` + `test/dashboard.test.mjs` mới, không sửa `index.ts` / `components.tsx` / `model.ts` — chỉ import `viewState`).
- Lane kia cần biết / cần làm: lane T — `DashboardScreen` đã có ở `@bizcity/web-shell/dashboard`; yêu cầu FOOTER-1 §9.4 đóng. Lane R — kế hoạch `core.links.*` cho màn Liên kết ứng dụng (d5) ở `docs/ui/KHUNG-DASHBOARD-CHAN-TRANG.md` §5, cần duyệt hợp đồng `bizcity_sync@1`.
- Việc kế tiếp của lane I: §5 bước 1 (hợp đồng `core.links.*`) nếu chủ đồng ý.

### 2026-11-29 08:58 PM · lane I · merge #86 + chân trang gọn `OpenSilkFooter`
- PR: #86 **đã merge**. Chủ chốt: "chỉ cần ghi Open Silk phiên bản x, dưới cùng bên phải, nhỏ là ok". PR mới: `feat/footer-open-silk-gon`.
- Lane I tự viết `OpenSilkFooter` ở **tệp mới** `packages/web-shell/src/footer.tsx` (gói xuất `./*` nên dùng được `@bizcity/web-shell/footer` mà không sửa `index.ts` của lane T) + `footer.test.mjs`. Mockup bỏ khung d2, chân trang một dòng nhỏ.
- Lane kia cần biết / cần làm: lane T — chỉ còn `DashboardScreen` (chờ duyệt); nếu muốn đưa `OpenSilkFooter` vào `index.ts` thì một dòng `export * from './footer.js'`. App — gắn `core.meta.about` + `<OpenSilkFooter call={call} />`.
- Việc kế tiếp của lane I: đưa R-UX-5 vào `bizcity_ux@1` ở bizcity-platform; gắn chân trang vào open-cake / open-ketoan cần lệnh của chủ (repo khác).

### 2026-11-29 08:48 PM · lane I · merge #84 + FOOTER-1 (chân trang phiên bản + dashboard chuẩn)
- PR: #84 **đã merge** (chủ: "merge và tiếp, … thông tin phiên bản ở footer và có mockup shots chuẩn hoá dashboard view framework"). PR mới: `feat/footer-phien-ban`.
- Tệp chung đã chạm: không (`core/about.ts` mới, `about.test.mjs` mới, mockup + ảnh + tài liệu mới ở `docs/ui/`). Không sửa `core/version.ts`: phiên bản Open Silk đọc thẳng từ `PACKAGE_DIR/package.json`.
- Phát hiện: `BUILD_VERSION.kernel` đọc `package.json` ở gốc app ⇒ trong open-cake ra phiên bản open-cake. `core.meta.about` báo đúng; `kernel` để lane R quyết có sửa không.
- Lane kia cần biết / cần làm: lane T — `<ShellFooter>` + `DashboardScreen` (§9.4); app — gắn `core.meta.about` bằng `mountActions`.
- Việc kế tiếp của lane I: chờ chủ duyệt mockup dashboard; rồi đề xuất R-UX-5 / R-UX-6 vào `bizcity_ux@1` ở bizcity-platform.

### 2026-11-29 08:38 PM · lane I · merge #83 + S006-I2-3 (khối action / quyền)
- PR: #83 **đã merge** (chủ: "merge và tiếp"). PR mới: `feat/s006-i2-3-khoi-action`. Đã nhắn hai phiên (`bizcity-twin-ai-7b`, `open-ketoan-main-f7`) xin khe web-shell (I5-2) và móc `afterCommit` (Q-C-3); chưa có trả lời.
- Tệp chung đã chạm: không (`inspect/collector.ts` + test của lane I; chỉ đọc thuộc tính span đã có).
- Lane kia cần biết / cần làm: `core.inspect.trace` có thêm trường `actions`. Yêu cầu mới cho lane R ở §9.4: gắn `bizcity.action.permission` lên span action.
- Việc kế tiếp của lane I: S006-I6-1 (chế độ `sampled`) hoặc S006-I1-4 (đo mốc trên module `golden`).

### 2026-11-29 08:35 PM · lane I · merge #81 + #82, gộp màu thương hiệu về một nguồn
- PR: #81 (lane T) và #82 (lane I) **đã merge** theo thứ tự đó (chủ: "merge và tiếp, đồng ý đề xuất"). PR mới: `docs/brand-mau-mot-nguon`.
- Sau khi merge thấy **hai nguồn màu**: `BRAND.md` §2 (lane T) ghi đỏ `#E6040E` / mực `#13171A`, `docs/brand/LOGO.md` (lane I) ghi `#EB0710` / `#14171A`. Đo lại tâm chấm bằng ô 13 × 13 như lane T: ra đúng `#E6040E` (màu tô đặc). Số của lane I lệch vì lấy trung bình mọi điểm đỏ, gồm cả đường chỉ mảnh và mép khử răng cưa. ⇒ bỏ `LOGO.md`; `BRAND.md` là nguồn duy nhất.
- Tệp chung đã chạm: không. Ảnh `docs/brand/opensilk-logo.png` giữ (cùng một tệp ở cả hai PR).
- Bài học: trước khi thêm tài liệu cho một chủ đề lane khác đang làm, đọc PR đang mở của lane đó tới commit mới nhất.
- Việc kế tiếp của lane I: S006-I5-3 chờ khe web-shell (lane T); S006-C1-4 chờ Q-C-3 (lane R).

### 2026-11-29 08:29 PM · lane I · merge #80 + logo Open Silk
- PR: #80 @ `f20e587` **đã merge** (chủ: "tiếp tục, merge và tuân thủ brandname mới"). PR mới: `feat/brand-ban-soi-open-silk` (chỉ tài liệu + ảnh).
- Đổi tên thương hiệu do lane T làm ở PR #81 (`docs/BRAND.md`); lane I không làm trùng. Rà tệp đang sống của lane I (`inspect/*`, `cache/*`, mockup Bàn soi, ADR-0006/0007): không có chỗ nào ghi tên sản phẩm. Tài liệu PHASE-006 đã ghi giữ nguyên theo BRAND §5 (lịch sử).
- Tệp chung đã chạm: không (thư mục mới `docs/brand/`). `LOGO.md` trỏ tới `../BRAND.md` — có sau khi #81 merge.
- Kiểm: màu đo bằng giải nén PNG, trung bình điểm theo nhóm (đỏ 14 884 điểm, chữ 236 247 điểm).
- Việc kế tiếp của lane I: S006-I5-3 chờ khe web-shell (lane T); S006-C1-4 chờ Q-C-3 (lane R).

### 2026-11-29 08:09 PM · lane I · merge #78 + bizcity-platform #46 + S006-I3-2 (`core.inspect.pack`)
- PR: #78 @ open-core và #46 @ bizcity-platform **đã merge** (chủ: "merge và đồng ý hướng đi", "merge và tiếp"). bizcity-platform làm ở worktree riêng `bp-ins`, không đụng nhánh `std/core-first` đang mở ở checkout chính. PR mới: `feat/s006-i3-2-inspect-pack`.
- Tệp chung đã chạm: không (`inspect/pack.ts` mới, `inspect/actions.ts` + test của lane I; đọc `module_registry`, `schema_migrations`; ghi một dòng `audit_logs` mỗi lần xuất gói).
- Số đã giữ / nhả: không.
- Kiểm: `inspect-pack` 6 / 6 · `inspect-actions` 11 / 11 · toàn bộ `pnpm test` xem PR.
- Lane kia cần biết / cần làm: `INSPECTOR_ACTIONS` có năm action (thêm `core.inspect.pack`).
- Việc kế tiếp của lane I: S006-I5-3 chờ khe web-shell (lane T); S006-C1-4 chờ Q-C-3 (lane R); vector JSON của trace pack khi chủ chấp nhận chuẩn.

### 2026-11-29 06:57 PM · lane I · merge #72 + #73 + S006-I4-1 (`core.inspect.links`)
- PR: #72 @ `4420980` và #73 @ `6f0cb18` **đã merge** (chủ: "merge và tiếp, đồng ý đề xuất" — Q-I5-1…4 chấp nhận theo đề xuất). PR mới: `feat/s006-i4-1-trace-outbox-audit`.
- Tệp chung đã chạm: không (chỉ `inspect/actions.ts` + test của lane I; đọc `event_outbox`, `event_deliveries`, `audit_logs` — không thêm bảng, không đổi cột).
- Số đã giữ / nhả: không.
- Kiểm: `inspect-actions.test.mjs` 9 / 9; toàn bộ `pnpm test` xem dòng kết quả ở PR.
- Lane kia cần biết / cần làm: `INSPECTOR_ACTIONS` có thêm `core.inspect.links` (app gắn `mountActions` nhận thêm một đường). Worktree mới sau #74 cần `pnpm install` (gói `catalog` mới).
- Việc kế tiếp của lane I: S006-I3 (gói truy vết — chuẩn ở bizcity-platform trước); S006-I5-3 chờ khe web-shell (lane T); S006-C1-4 chờ Q-C-3 (lane R).

### 2026-11-29 06:37 PM · lane I · S006-I5-1 mockup thanh Bàn soi
- PR mới: `feat/s006-i5-1-mockup-ban-soi` (chỉ tài liệu + ảnh). #72 đã merge @ `4420980` (chủ: "merge và tiếp, đồng ý đề xuất"); Q-I5-1…4 chủ chấp nhận theo đề xuất.
- Tệp chung đã chạm: không (tệp mới `docs/ui/mockup-src/ban-soi.html` dùng `tokens.css` chỉ đọc; lớp CSS riêng tiền tố `bs` để không đụng `.bar` / `.sheet` / `.app` của token).
- Số đã giữ / nhả: không.
- Kiểm: ảnh chụp bằng Edge headless, khung 1800 × 1100; dữ liệu có nhãn minh hoạ, không có PII.
- Lane kia cần biết / cần làm: lane T — thanh cần khe gắn khối ở chân web-shell (S006-I5-2), cao 40 px máy bàn / 44 px điện thoại, bảng mở đè lên màn.
- Việc kế tiếp của lane I: chờ chủ duyệt mockup + Q-I5-1…4; S006-C1-4 khi lane R trả lời Q-C-3.

### 2026-11-29 05:07 PM · lane I · merge #70 + S006-C1-3 (khớp chuẩn `bizcity_cache@1`)
- PR: #70 @ `9c78368` **đã merge** (chủ: "đồng ý, merge và tiếp"). PR mới: `feat/s006-c1-3-chuan-cache`.
- Tệp chung đã chạm: `config/env.ts` (thêm khoá `CACHE`) · `core/security/role-assignments.ts`, `session-state.ts` (khai `invalidatedBy`; vùng theo version của vai trò nay hết hạn sau 5 phút) · `cache/cache.ts` + test của lane I · tài liệu lane I · CHANGELOG khối riêng.
- Số đã giữ / nhả: không.
- Kiểm: `pnpm test` bật đệm **199 / 199** · `CACHE=off pnpm test` **184 đạt + 15 bỏ qua, 0 hỏng** · `standard-check` 0 chặn · ma trận: open-cake MỚI 0; open-ketoan MỚI 0 (chạy bằng `--work` riêng vì thư mục tạm mặc định đang bị lane R dùng).
- Lane kia cần biết / cần làm: bộ đệm mới **bắt buộc** khai `invalidatedBy`, hạn tối đa 5 phút (đúng chuẩn đệm đã duyệt). Hai yêu cầu mới ở §9.4.
- Việc kế tiếp của lane I: S006-I5-1 mockup thanh Bàn soi; S006-C1-4 khi lane R trả lời Q-C-3.

### 2026-11-29 04:45 PM · lane I · merge #69 + TAM-NHIN (README, ROADMAP, PROGRESS, KERNEL, ECOSYSTEM)
- PR: #69 @ `a1c5db5` **đã merge**. PR mới: `docs/tam-nhin-lo-trinh` (chỉ tài liệu).
- Chủ giao: README thể hiện sứ mệnh / tầm nhìn / điểm khác biệt (dữ liệu doanh nghiệp chạy xuyên suốt) bằng giọng dễ hiểu; lộ trình, cột mốc, bảng tiến độ kỹ thuật, phương án kỹ thuật của nhân, danh sách repo đang dùng open-core.
- Tệp chung đã chạm: `README.md` (phần đầu viết lại; dòng trạng thái giữ nguyên; khối "Cài" sang 0.7.0) · `docs/ARCHITECTURE.md` §6 · `docs/phases/README.md` (một dòng chỉ đường + trạng thái PHASE-006) · CLAIMS · CHANGELOG khối riêng. Tệp mới: `docs/{ROADMAP,PROGRESS,KERNEL,ECOSYSTEM}.md`.
- **Lỗi lane I tự phát hiện:** (1) ADR-0007 / `defineCache` viết mà chưa đối chiếu chuẩn `bizcity_cache@1` đã duyệt — bảng lệch ở PHASE-006 · 20 §7, sửa ở S006-C1-3; (2) CHECKLIST PHASE-006 có hai dòng cùng mã S006-C1-2 — dòng "huỷ sau commit" đổi thành S006-C1-4.
- Kiểm: chỉ tài liệu — `kiem-khung`, `standard-check` (số ở PR).
- Lane kia cần biết / cần làm: hai yêu cầu mới ở §9.4 (đo lại scoreboard ERP; soát dòng của mình ở PROGRESS / ROADMAP).
- Việc kế tiếp của lane I: **S006-C1-3** khớp chuẩn đệm (trước mọi việc dời đệm khác), rồi S006-I5-1 mockup thanh Bàn soi.

### 2026-11-29 04:34 PM · lane I · merge #68 + HOTFIX-TEST (CSDL thử theo worktree)
- PR: #68 @ `f9a93f3` **đã merge** (trước merge: `main` + #68 lần 1 187 / 188 — `entity.test.mjs` hỏng ở mức tệp; lần 2 192 / 192). PR mới: `fix/test-db-ten-rieng`.
- **Nguyên nhân lỗi chập chờn** (ba lần: `dien-tap-buoc` 15:15, `entity-extend` theo bàn giao 0.7.0 của lane R, `entity` 16:28): ba lane dùng chung `oc-test-pg` với tên CSDL cố định; lần hỏng 16:26–16:29 trùng lúc lane R dựng lại `dist` (chạy `pnpm test`) ở `D:/projects/open-core`. Tái hiện: hai bản `entity.test.mjs` song song cùng tên ⇒ một bản hỏng 3 / 3; khác tên ⇒ đạt 3 / 3.
- Tệp chung đã chạm: `packages/platform/test/_csdl.mjs` (hậu tố theo worktree), `packages/platform/test/dien-tap-buoc.test.mjs` (tệp lane R — chỉ đổi tên CSDL nguồn + nhãn cho khớp), CHANGELOG.
- Kiểm: `pnpm test` có CSDL 192 / 192.
- **Lane kia cần biết / cần làm:** sau khi merge, gộp `main` là tự có tên riêng; không cần đặt biến. CSDL thử tên cũ (không hậu tố) còn nằm trên `oc-test-pg`, xoá được khi mọi lane đã gộp. Test mới **phải** gọi `csdlMoi(...)` hoặc `tenCsdl(...)`, không viết tên CSDL thử cố định.
- Việc kế tiếp của lane I: S006-C2-3 (bóng quyền + phân hệ tắt — tệp lane R) hoặc S006-I5-1 mockup.

### 2026-11-29 04:22 PM · lane I · merge #64 #65 + S006-C2-2 + S006-C1-2 + S006-I7-1
- PR: #64 @ `b7f4757`, #65 @ `79d0c03` **đã merge** (chủ: "merge nhé và tiếp"; trước merge: 0.7.0 + hai nhánh **179 / 179**). PR mới: `feat/s006-c2-2-i7-1`.
- Tệp chung đã chạm: `core/security/session-state.ts` (bộ đệm sang `defineCache`, API ngoài giữ nguyên) · `cache/cache.ts`, `inspect/*` (của lane I) · test mới / sửa của lane I · CHANGELOG khối riêng.
- Số đã giữ / nhả: không.
- Kiểm: `pnpm test` có CSDL **188 / 188** · `standard-check` 0 chặn · `ma-tran --strict` MỚI 0 cả hai app.
- Lane kia cần biết / cần làm: `bumpSession` / `forgetSession` (open-ketoan gọi) giữ nguyên chữ ký. `INSPECTOR_ACTIONS` có thêm `core.inspect.caches`. `runAction` không đặt đơn vị vào ngữ cảnh yêu cầu — bộ đệm theo đơn vị phải truyền `ctx.tenant.id` (ghi ở 20 §4); có thể sửa cùng Q-C-3.
- Việc kế tiếp của lane I: S006-C2-3 (bóng quyền + phân hệ tắt — tệp lane R, chờ duyệt) hoặc S006-I5-1 mockup thanh Bàn soi.

### 2026-11-29 03:50 PM · lane I · merge #59 #61 + S006-C1-1 `defineCache` + S006-C2-1
- PR: #59 @ `06d5698` và #61 @ `ba1c5b0` **đã merge** (chủ: "merge luôn 59, 61 và tiếp"; gỡ xung đột `CHANGELOG.md` của #61 sau #59, giữ cả hai khối). PR mới: `feat/s006-c1-define-cache` (C1) ← `feat/s006-c2-1-role-cache` (C2-1).
- Tệp chung đã chạm: C1 không (chỉ `src/cache/**` mới, test mới, tài liệu lane I, CHANGELOG khối riêng). C2-1: `core/security/role-assignments.ts` (bộ đệm sang `defineCache`, API ngoài giữ nguyên) + một ca test.
- Số đã giữ / nhả: không.
- Kiểm: `pnpm test` có CSDL **178 / 178** (trên C2-1, gồm C1) · `standard-check` 0 chặn · `ma-tran --strict` MỚI 0 cả hai app.
- Lane kia cần biết / cần làm: bộ đệm mới của lõi dùng `defineCache` (ADR-0007), không viết `Map` + `siteScopedKey` tay nữa. Q-C-3 (móc `afterCommit` ở `runAction`) chờ lane R — §9.4.
- Việc kế tiếp của lane I: dời `session-state.ts` (C2-2), rồi khối Cache trên Bàn soi (S006-I7-1, đọc `listCaches()`).

### 2026-11-29 03:45 PM · lane I · merge #49 #53 #56 + S006-C0 (lớp cache chung) + HOTFIX #59
- PR: #49 @ `d365537`, #53 @ `4d4b1d0`, #56 @ `bb8507b` **đã merge** (chủ: "đồng ý và làm tiếp, merge nhé"). Trước merge: `pnpm test` có CSDL trên kết quả gộp `main` + cả ba nhánh **162 / 162**, `ma-tran --strict` MỚI 0.
- PR mới: #59 HOTFIX (mở, **chờ R / chủ duyệt**) · nhánh `docs/s006-c0-cache` (ADR-0007 + PHASE-006 · 20).
- Tệp chung đã chạm: #59 sửa `core/security/role-assignments.ts` (3 chỗ khoá) + CHANGELOG khối "Sửa" · PR tài liệu: FOUNDATION §11.2 / §11.5, LANES §9, CLAIMS, mục lục ADR, CHANGELOG khối riêng.
- Số đã giữ: **ADR-0007**. Không migration.
- Lane kia cần biết / cần làm: ba yêu cầu mới ở §9.4 (#59 khẩn; xung đột của #55 do #54; FND-05 ⇒ T).
- Việc kế tiếp của lane I: chờ Q-C-1…4 ⇒ S006-C1-1 `defineCache`; song song S006-I5-1 mockup thanh Bàn soi.

### 2026-11-29 03:21 PM · lane I · S006-I2 (đọc ra qua action)
- PR: nhánh `feat/s006-i2-doc-ra` (mở, chồng #53 ← #49).
- Tệp chung đã chạm: không có tệp mã chung mới (chỉ `src/inspect/actions.ts`, test mới, tài liệu lane I, CHANGELOG khối riêng). **Không** chạm `errors.ts` (bỏ mã `INSPECTOR_OFF`, dùng `NOT_READY`).
- Số đã giữ / nhả: không.
- Kiểm: `pnpm test` có CSDL lần 2 **155 / 155**; lần 1 hỏng ở mức tệp `dien-tap-buoc.test.mjs`, chạy riêng 5 / 5 — **chập chờn, lane R xem giúp** · `standard-check` 0 chặn · `ma-tran --strict` MỚI 0 cả hai app.
- Lane kia cần biết / cần làm: app muốn có đường Bàn soi thì `mountActions(app, [...INSPECTOR_ACTIONS])`; khi lane R dựng `@bizcity/server` (W3-1) có thể gắn sẵn khi `INSPECTOR=dev`.
- Việc kế tiếp của lane I: S006-I3 (gói truy vết `bizcity_trace_pack@1` — chuẩn ở bizcity-platform trước) và S006-I5-1 (mockup HTML thanh Bàn soi để chủ duyệt).

### 2026-11-29 03:11 PM · lane I · FOUNDATION (tuyên ngôn vào repo)
- PR: #49 (thêm commit). Chủ giao: "thêm tài liệu này vào quá trình phân tích, lộ trình và tiếp".
- Tệp chung đã chạm: `README.md` — **chỉ** đoạn định vị (dòng "open-core là WordPress core…"), không đụng dòng trạng thái / phiên bản · `docs/ARCHITECTURE.md` — thêm §6 cuối tệp · `docs/FOUNDATION.md` mới · CLAIMS một dòng · CHANGELOG khối riêng.
- Số đã giữ / nhả: không.
- Kiểm: chỉ tài liệu — `kiem-khung` (số ở PR).
- Lane kia cần biết / cần làm: ba yêu cầu mới ở §9.4 (R: AGENTS + mẫu; T: decimal / ref / thang lưu trữ; chủ: Q-FND-1). Bảng giao FND-01…14 ở FOUNDATION §11.2 — lane nào thấy sai chỗ giao thì sửa dòng đó của mình.
- Việc kế tiếp của lane I: S006-I2 (`core.inspect.*`).

### 2026-11-29 03:06 PM · lane I · S006-I0-3 + S006-I1 (bộ thu + câu SQL)
- PR: nhánh `feat/s006-i1-bo-thu` (mở, chồng #49). Chủ chốt Q-P6-2…5 lúc 02:47 PM ("chốt và tiếp").
- **Tệp chung đã chạm — lane R cần biết:** `core/tracing.ts` (chỉ thêm `LocalSpan`, `addLocalSpanSink`, `localSpanSinkErrors`, `currentSpanId`, một bộ xử lý trong `initTracing`) · `db/client.ts` (một import + một dòng trong `log`) · `config/env.ts` (khoá `INSPECTOR` + một kiểm ở `loadEnv`) · CHANGELOG khối riêng. **Không** chạm `package.json`, lock, `errors.ts`, `types.ts`, migration.
- Số đã giữ / nhả: không.
- Kiểm: `pnpm test` có CSDL **139 / 139, 0 bỏ qua** (gồm `kiem-ranh-gioi --strict`) · `standard-check` 0 chặn · `ma-tran --strict` open-ketoan MỚI 0, open-cake MỚI 0.
- Lane kia cần biết / cần làm: đường con mới `@bizcity/platform/inspect/*` — lane R đưa vào ghi chú phát hành 0.7.0 ("thêm mới, mặc định tắt"). Mọi bản dựng chạy `initTracing` nay có thêm một bộ xử lý span rỗng (đo ở CHECKLIST PHASE-006).
- Việc kế tiếp của lane I: S006-I2 — `core.inspect.traces` / `core.inspect.trace` (REST + MCP, quyền `devtools:read`), lý do lỗi `INSPECTOR_OFF`.

### 2026-11-29 02:29 PM · lane I · S006-I0-1 (khảo sát + thiết kế + mở lane)
- PR: nhánh `docs/lane-i-inspector` (mở). Chỉ tài liệu. Chủ chốt Q-P6-1 (mở lane I) lúc 02:40 PM.
- Tệp chung đã chạm: `LANES.md` (thêm §9 ở cuối) · `CLAIMS.md` (một dòng việc ở đầu bảng, một dòng ADR-0006 ở cuối) · `docs/phases/README.md` (một dòng) · `CHANGELOG.md` (khối riêng ở cuối phần chưa phát hành) · `docs/adr/README.md` (một dòng ADR-0006 ở cuối, ghi "Đề xuất").
- Số đã giữ: ADR-0006. Không migration, không R-CORE.
- Kiểm: chỉ tài liệu — `kiem-khung` ĐẠT (0 chặn, 17 cảnh báo có sẵn); **chưa chạy** `pnpm test` có CSDL, `standard-check`, `ma-tran`.
- Đã bắt kịp `main` @ `408b5a0` (#47 merge trong lúc viết). PR #45, #48 của lane R không chạm tệp nào của lane I; chúng đang xung đột với `main` ở đầu `CHANGELOG.md` (và #48 ở đầu LANES §8, `package.json`) do #47 — có từ trước lane I.
- Lane kia cần biết / cần làm: sáu yêu cầu ở §9.4. Không có gì chặn việc đang làm của lane R (S004-W2-8, S005-ML-1) và lane T (S005-F3-3).
- Việc kế tiếp của lane I: (chủ chốt Q-P6-2…5 lúc 02:47 PM) ⇒ S006-I0-2, I0-3 ⇒ S006-I1 (mã, merge ngoài cửa sổ đóng băng 0.7.0).

### 2026-12-06 11:02 AM · lane T · UIF-OS-7 — làm hộ mã giao diện màn Hành trình + màn danh sách trường tuỳ biến, và thêm hai loại vào registry <!-- [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 -->
- **Chủ giao trực tiếp lane T làm** (2026-12-06: "hoàn thiện Màn Hành trình và màn danh sách, registry cho loại sự kiện"); không phải lane T tự lấn. Lane I không cần làm lại: đọc `docs/ui/HANH-TRINH-ITEM.md` §6–7 (mục [~] = còn thiếu gì).
- **Lane I — tệp mới trong `packages/web-shell/src`:** `journey-model.ts`, `journey.tsx`, `journey-css.tsx`, `item-fields-model.ts`, `item-fields.tsx` (+ 3 dòng `export *` cuối `index.ts`); test `hanh-trinh*.test.mjs`, `truong-tuy-bien.test.mjs`. Màn vẽ tiếng Việt thẳng như màn lane I khác (không thêm khoá vào `shell-messages`). **Chưa làm / việc của lane I:** chụp ảnh màn thật trên trình duyệt, gắn vào một app mẫu + menu, phím tắt (j11), mũi tên theo vai liên kết (j3), sơ đồ nhánh vòng đời (j8), ô nhập người giữ / nơi.
- **Lane R — một tệp chạm:** `packages/platform/src/core/registry-index.ts`: thêm hai loại vào `REGISTRY_KINDS` (`item-type`, `item-event`) + hai dòng adapter, đọc `listItemTypes()` / `listItemStepEventTypes()`; một test mới trong `registry-index.test.mjs`. Thứ tự loại trong snapshot: hai loại mới đứng CUỐI nên digest của các loại cũ không đổi, nhưng **digest toàn snapshot đổi** khi app có đăng loại vật phẩm / sự kiện bước. Lane R rà nếu đang ghim digest registry ở đâu đó.
- Báo: I · R.
