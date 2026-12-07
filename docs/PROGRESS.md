# Tiến độ kỹ thuật Open Silk

<!-- [2026-11-29 04:41 PM Johnny Chu - Chu Hoàng Anh] TAM-NHIN — bảng tiến độ kỹ thuật theo lớp L1–L5 + sợi chỉ xuyên suốt, theo phase, theo lane; mọi dòng có bằng chứng (tệp / test / PR) hoặc ghi "chưa đo". Viết tay, cập nhật mỗi khi lane bàn giao; số máy sinh nằm ở hai scoreboard. -->

> **Đo lúc:** 2026-11-29 04:41 PM · `main` @ `a1c5db5` · bản phát hành mới nhất **0.7.0**.
> **Số máy sinh (nguồn sự thật cho điểm):** [Scoreboard ERP-12](scoreboard/SCOREBOARD.md) (đo 2026-11-28) · [Scoreboard DX](scoreboard/DX.md) (đo 2026-11-29).
> **Ký hiệu:** ☑ có mã + test chạy thật trên `main` · ◐ có một phần · ☐ chưa có · ⛔ bị chặn. Tài liệu không tính là "có".
> **Đọc kèm:** [ROADMAP](ROADMAP.md) (cột mốc) · [KERNEL](KERNEL.md) (phương án kỹ thuật) · [LANES](phases/LANES.md) (ai làm gì).

## 1. Một cái nhìn

| Thước đo | Giá trị | Nguồn |
|---|---|---|
| Bản phát hành | 0.7.0 (2026-11-29), năm gói | GitHub Release `v0.7.0` |
| Test trên Postgres thật | 192 / 192 đạt, 0 bỏ qua | `pnpm test` trên `main` + #69, 2026-11-29 |
| Mức đáp ứng ERP-12 của lõi <!-- [2026-12-02 11:02 PM Johnny Chu - Chu Hoàng Anh] KHUNG-TIEN-DO --> | **73 %** (55 % đo 2026-11-28) | Scoreboard ERP — cột open-core đo lại 2026-12-02 sau đợt khung #249–#255 |
| Điểm DX của lõi (developer còn phải tự viết bao nhiêu) | 70 % | Scoreboard DX |
| Module mẫu: dòng viết tay phần máy chủ | 177 ⇒ 78 | Scoreboard DX |
| App đang chạy trên bản phát hành của lõi | 1 (open-cake @ 0.7.0) | `package.json` của app |
| Ứng dụng nối nhau qua đường chung của lõi | 0 | PHASE-002 chưa xong |
| CI trên GitHub | **không chạy** (tài khoản bị khoá thanh toán) — bằng chứng là kiểm tại máy | LANES §8 |

### Đợt khung 2026-12-02 (lane T) <!-- [2026-12-02 11:02 PM Johnny Chu - Chu Hoàng Anh] KHUNG-TIEN-DO -->

Đánh giá độ trưởng thành theo khối framework ⇒ chủ duyệt "làm hoàn thiện". Mọi khối có test trên Postgres thật + kiểm đột biến; bốn khối không cần bảng mới.

| Khối | PR | Trạng thái | Bằng chứng |
|---|---|---|---|
| Test trực tiếp sáu khối mỏng (hook, bí mật module, site pool, defineWebModule, registerModuleSettings, vòng sự kiện) | #249 | ☑ | `khoi-mong-test` 11/11 |
| Việc nền + việc định kỳ (`defineJob`, `defineSchedule`, `core.jobs.*`) — trên outbox + đồng hồ | #250 | ☑ | `jobs` 6/6 |
| Tìm đa thực thể (`core.search.query`) — trên danh sách bizcity_list@1 | #251 | ◐ thiếu Ctrl K (lane I) | `search` 3/3 |
| Khung báo cáo (`defineReport`) — tổng BigInt, drill-down, CSV, vết | #252 · #265 <!-- [2026-12-04 06:43 PM Johnny Chu - Chu Hoàng Anh] KHUNG-TIEN-DO 2026-12-04 --> | ◐ xuất xlsx (ô số thật) + trang in A4 ☑; PDF máy chủ: chủ chốt giữ trang in (#294); còn chạy nền, màn | `report` 6/6, `xlsx` 3/3 |
| Đường dẫn ký tải tệp (`core.files.link`) | #253 | ◐ thiếu tải lên, S3 / R2 | `file-links` 5/5 |
| Bộ lọc dùng chung theo đơn vị / chi nhánh (`core.views.shared.*`) | #254 | ☑ | `shared-views` 4/4 |
| Nền đa ngôn ngữ (`defineMessages`, `t`, `core.i18n.catalog`) | #255 · #267 · #273 <!-- [2026-12-04 06:43 PM Johnny Chu - Chu Hoàng Anh] KHUNG-TIEN-DO 2026-12-04 --> | ☑ chuỗi khung web-shell + màn Cài đặt + bộ lọc dùng chung (342 khoá vi / en); màn lane I còn chuỗi riêng | `i18n` 5/5, `i18n-shell` |
| Màn Cài đặt (`core.settings.*` 5 đường chuẩn) · Kết nối (`core.sync.peers.*`, đối chiếu) | #217–#247 | ☑ phần lõi | `settings-actions` 8/8, `sync-peers*`, `sync-reconcile` |
| Kéo từ chủ giữa các bản cài (digest + feed có ký, nhật ký thay đổi có xid, con trỏ theo vị trí giao dịch, hạn giữ, kéo ngay) <!-- [2026-12-04 06:43 PM Johnny Chu - Chu Hoàng Anh] KHUNG-TIEN-DO 2026-12-04 --> | #264 · #271 · #281 | ☑ | `sync-pull` 13/13; chuẩn `bizcity_sync@1` 0.2 (bizcity-platform #56) |
| Đối chiếu theo vùng (mã băm từng vùng, chỉ kéo vùng lệch) | #290 | ☑ | `sync-buckets` 7/7, vector chung (bizcity-platform #57) |
| Nhập từ tệp Excel / CSV (ghép cột, xem trước, tệp mẫu) + nhập nền tới 200 000 dòng (`import_jobs`, 0020) | #278 · #286 | ◐ lõi ☑; màn n1…n7 giao lane I (#288) | `entity-import-file` 5/5, `import-nen` 10/10 |
| Danh sách xuất xlsx | #276 | ☑ | `list-action` |

## 2. Theo lớp

### Sợi chỉ xuyên suốt — Định danh · API · Sự kiện · Hợp đồng · Chủ dữ liệu · Đồng bộ

| Hạng mục | Trạng thái | Bằng chứng | Lane | Còn thiếu |
|---|---|---|---|---|
| Định danh bất biến `newId(kind)` (ULID) | ☑ | `contracts/src/master-data-core.ts`, `master-data.test.mjs` | T | vector PHP qua chuẩn |
| Ánh xạ ID xuyên bản cài (`entity_links`) | ☑ | migration 0007, `master-data.test.mjs` | T | — |
| Chủ dữ liệu theo trục (`data_authority`) | ◐ | migration 0007, chỉ chế độ `local` | T | chuyển chủ có epoch (S004-DB-4) |
| Phong bì sự kiện + outbox cùng giao dịch | ☑ | `core/events.ts`, `documents-events.test.mjs` | T | phong bì 1.4 (S004-W5-1) |
| Sổ nhận chống trùng (`event_inbox`) | ☑ <!-- [2026-12-04 06:43 PM Johnny Chu - Chu Hoàng Anh] KHUNG-TIEN-DO 2026-12-04 --> | migration 0013 / 0015, `sync-inbound`, `sync-inbox` | T | — |
| Feed + con trỏ + snapshot | ☑ | `core/sync/pull.ts` (#264 · #271 · #281), migration 0018 / 0019; `bizcity_sync@1` 0.2 | T | — |
| Đối soát có băm | ☑ | đối chiếu cả trục (`reconcile`) + theo vùng (#290, `bizcity_sync@1` 0.3) | T | — |
| Gửi / nhận chứng từ xuyên app | ◐ | giao + nhận + sổ nhận + hộp thư (S002-4a…4e) ☑; truy nguồn `core.trace.lookup` đang làm | T | S002-5 |
| Truy nguồn xuyên app (`core.trace.lookup`) | ☐ | — | T | S004-W4-4 |
| Hợp đồng do bên giữ chuẩn phát, lõi phải qua bộ kiểm | ☑ | `standard-check` 0 chặn | R | — |

### L1 — Open Silk Kernel

| Hạng mục | Trạng thái | Bằng chứng | Lane | Còn thiếu |
|---|---|---|---|---|
| CSDL: Postgres + Kysely, RLS theo đơn vị | ☑ | `db/client.ts`, `nen-tang.test.mjs` | R | — |
| Nhiều site, mỗi site một CSDL | ☑ | `db/site*.ts` | R | `/_sites/v1` vào `@bizcity/server` |
| Migration theo nguồn, không tự đổi CSDL app | ☑ | `db/migrate.ts`, `migrate.test.mjs`, #67 | R | migration theo phiên bản module (S005-UC-2) |
| Giao dịch + chống gửi trùng + bằng chứng chuỗi băm | ☑ | `core/actions.ts`, `core/audit.ts`, `actions-runtime.test.mjs` | R | — |
| Danh tính, phiên, vé | ◐ | `core/auth.ts`, `session-state.test.mjs` | R | test SSO ở lõi |
| Bí mật mã hoá theo đơn vị | ◐ | `core/secrets.ts` | R | test ở lõi |
| Tệp / Storage | ◐ | scoreboard P9 mức 2 | R | Storage của open-cake lên lõi |
| Việc nền + định kỳ | ☑ | `defineJob` (hẹn giờ, huỷ) + `defineSchedule` (#250 · #258); nhập nền dùng chung | T | — |
| Đệm có phạm vi (`defineCache`) | ◐ | `cache/cache.ts`, `cache.test.mjs` 15 / 15; khớp chuẩn `bizcity_cache@1` trừ adapter redis và xoá sau commit; `CACHE=off pnpm test` xanh; 2 / 7 bộ đệm cũ đã dời <!-- [2026-11-29 05:07 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 --> | I | xoá sau commit (S006-C1-4, cần lane R); dời 5 bộ đệm còn lại |
| Truy vết OpenTelemetry + danh sách thuộc tính được phép | ☑ | `core/tracing.ts` | R | span HTTP ở máy chủ lõi |
| Nhân sạch nghiệp vụ kế toán | ◐ | `kiem-ranh-gioi --strict` đạt với danh sách chuyển tiếp; gói `@bizcity/accounting-contracts` | R | bỏ khu cách ly `ketoan-legacy` (0.8) |

### L2 — Business Application Engine

| Hạng mục | Trạng thái | Bằng chứng | Lane | Còn thiếu |
|---|---|---|---|---|
| `defineAction` ⇒ REST + MCP | ☑ | `core/actions.ts`, `authz-manifest.test.mjs` | R | máy chủ lõi gắn sẵn |
| Quyền + phạm vi + vai của đơn vị | ☑ | `core/authz/*`, `roles.test.mjs`, `role-cache-site.test.mjs` | R | màn × thao tác lên lõi |
| `defineEntity` (sáu lớp thực thể) | ☑ | `entity/entity.ts`, `entity.test.mjs` | T | trường `ref`, `decimal`, `qty`, `datetime`, `file` |
| `extendEntity` + giá trị trường mở rộng | ☑ | migration 0008, `entity-extend.test.mjs`, `entity-values.test.mjs` | T | open-cake dời `entity_meta` |
| Workflow YAML + nút chuyển trạng thái | ☑ | `core/workflow.ts`, `workflow.test.mjs` | T | — |
| Cổng giữa các miền (`definePort`, `MASTERDATA`) | ☑ | `core/ports.ts`, `ports.test.mjs`, `masterdata-port.test.mjs` | R | `resolveItem` / `resolveEntity` |
| Module: manifest, phụ thuộc | ◐ | `packages/module-sdk` (#50) | R | hook vòng đời + màn Phân hệ (S005-ML-2) |
| Cài đặt theo bậc | ◐ | `core/settings.ts`, migration 0006 | T | `defineSetting` + màn sinh từ registry (S005-F6) |

### L3 — Business Continuity Framework

| Hạng mục | Trạng thái | Bằng chứng | Lane | Còn thiếu |
|---|---|---|---|---|
| Trục chứng từ: đầu phiếu, đánh số, phiên bản, liên kết | ☑ | `core/document-spine.ts`, `document-spine.test.mjs` | T | S004-CT-1…5 (UNIQUE số, liên kết `pending`) |
| Tìm + xuất chứng từ | ☑ | `core/document-search.ts`, `document-search.test.mjs` | T | — |
| Hoạt động / ghi chú / @nhắc / việc có hạn | ☑ | migration 0009, 0010; #52, #54 | T | quy tắc thông báo + kênh (F7-3) |
| Danh mục chung tuỳ chọn (`@bizcity/catalog`) | ◐ | PR #63 đang mở (đơn vị, kho, đối tác) | T | hàng, ĐVT, nhóm; chế độ bản chiếu (CC-4) |
| Đồng bộ nhiều app | ☐ | xem "Sợi chỉ" | T | PHASE-002 |

### L4 — Application Framework

| Hạng mục | Trạng thái | Bằng chứng | Lane | Còn thiếu |
|---|---|---|---|---|
| Danh sách / lọc / con trỏ / xuất (`bizcity_list@1`) | ☑ | `core/list*.ts`, `list-action.test.mjs`; xuất xlsx (#276) | T | xuất nền > 10 000 dòng |
| Màn sinh từ khai báo: List · Form · Detail | ☑ | `entity/screen.ts`, `packages/web-shell` (#47) | T | `ui-kit`, `action-client`, ảnh so mockup |
| Màn chứng từ | ☑ | `entity/document-screen.ts` (#51) | T | — |
| Chân trang "Open Silk phiên bản x" (R-UX-13) | ☑ | `core.meta.about` (chưa đăng nhập chỉ trả phiên bản Open Silk), `OpenSilkFooter`; `about.test.mjs`, `footer.test.mjs` <!-- [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] lane I — cập nhật sau reflect (sổ sách trễ) --> | I | app chưa gắn (open-cake: đợt 4) |
| Liên kết ứng dụng + Lần theo sợi chỉ (R-UX-15) | ☐ | mockup d5 / d6 chủ duyệt | I (màn), T (API đọc đồng bộ S004-W5 / DB) | chờ API đọc của lane T |
| Nhập có chạy thử từng dòng | ◐ | lõi ☑: tệp Excel / CSV, ghép cột, xem trước, tệp mẫu, nhập nền (#278 · #286) | T → I | màn n1…n7 (lane I, #288) |
| Tìm đa thực thể, saved views | ◐ | `core.search.query` (#251), bộ lọc riêng + dùng chung (#254, #269) | T · I | Ctrl K, thao tác hàng loạt (S005-F8-2) |
| Báo cáo, dashboard | ◐ | `DashboardScreen` (`@bizcity/web-shell/dashboard`, R-UX-14, mockup d1 / d3 chủ duyệt), `dashboard.test.mjs` 3 / 3 <!-- [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] lane I — cập nhật sau reflect (sổ sách trễ) --> | I (màn), T (báo cáo S005-F9) | CSS `bz-*`, chạy trong trình duyệt, app chưa gắn |

### L5 — Developer & AI Experience

| Hạng mục | Trạng thái | Bằng chứng | Lane | Còn thiếu |
|---|---|---|---|---|
| Bộ test chạy trên Postgres thật | ☑ | 251 ca; CSDL thử tách theo worktree (#69) <!-- [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] lane I — cập nhật sau reflect (sổ sách trễ) --> | chung | **CI GitHub không chạy** (tài khoản khoá thanh toán) — main chưa được kiểm độc lập |
| Ma trận tương thích với app thật | ☑ | `tools/ma-tran-app.mjs` | R | `release-report.json` |
| Diễn tập nâng cấp trên bản sao CSDL | ☑ | `tools/dien-tap/*` | R | — |
| Scoreboard ERP + DX, có bánh cóc | ☑ | `tools/scoreboard*.mjs` | R, T | đo lại ERP (§5) |
| Bàn soi: SQL theo nơi gọi, lỗi, quyền, đệm, sự kiện + bằng chứng, gói truy vết, khối action, chế độ lấy mẫu | ◐ | `inspect/*`, 7 tệp test; REST + MCP; `core.inspect.{traces,trace,caches,links,pack,sample}`; ADR-0006 §5 <!-- [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] lane I — cập nhật sau reflect (sổ sách trễ) --> | I | thanh giao diện (chờ khe web-shell, lane T), mốc chi phí S006-I1-4, ngưỡng I6-2 |
| CLI + scaffold | ☐ | — | R | S005-ML-3 |
| `@bizcity/server` (một lệnh là chạy) | ☐ | — | R | S004-W3-1 |
| `@bizcity/testing` | ☐ | — | R | S005-ML-4 |
| Luật cho AI agent | ◐ | `AGENTS.md`, R-CORE-10 | R | ánh xạ FND-01…14, `core-capabilities.json` |

## 3. Theo phase

Đếm dòng trạng thái trong checklist từng phase, 2026-11-29 04:41 PM. PHASE-006 đếm lại 2026-11-29 09:48 PM.

| Phase | Mục tiêu | ☑ | ◐ | ☐ | ⛔ |
|---|---|---|---|---|---|
| [001](phases/PHASE-001-OPEN-KETOAN-TREN-OPEN-CORE/README.md) | open-ketoan chạy trên open-core | 5 | 0 | 3 | 1 |
| [002](phases/PHASE-002-DONG-DU-LIEU-XUYEN-APP/README.md) | dòng dữ liệu xuyên app | 2 | 0 | 5 | 0 |
| [003](phases/PHASE-003-KHUNG-QUAN-TRI-CHUNG/README.md) | khung quản trị chung | 0 | 8 | 11 | 1 |
| [004](phases/PHASE-004-CORE-DOC-LAP/README.md) | lõi độc lập, ranh giới sạch | 21 | 7 | 21 | 1 |
| [005](phases/PHASE-005-KHUNG-UNG-DUNG-KHAI-BAO/README.md) | khung ứng dụng khai báo | 4 | 13 | 20 | 1 |
| [006](phases/PHASE-006-BAN-SOI/README.md) | Bàn soi + lớp cache chung | 21 | 2 | 3 | 5 |

Một số checklist ghi trạng thái chậm hơn mã (vd PHASE-005 có nhiều việc đã merge còn để ◐). Chủ từng phase cập nhật; bảng này chỉ đếm, không sửa hộ.

## 4. Theo lane

| Lane | Phạm vi | Vừa xong (2026-11-29) | Đang / kế tiếp |
|---|---|---|---|
| **R** — ranh giới + phát hành | PHASE-004 W1–W3, PHASE-001, Module Lifecycle, phát hành | 0.7.0; `@bizcity/accounting-contracts`; `@bizcity/module-sdk`; migration mặc định của app | S005-ML-2; open-cake và open-ketoan lên 0.7.0; bỏ khu cách ly (0.8) |
| **T** — ba trụ cột + khung khai báo | PHASE-002, PHASE-004 W4–W5, PHASE-005 F0–F9, Common Catalog | web-shell, màn chứng từ, hoạt động, việc có hạn | Common Catalog (#63); thông báo F7-3; sau đó đồng bộ |
| **I** — Bàn soi + cache | PHASE-006 | bộ thu + SQL theo nơi gọi, `core.inspect.*`, `defineCache`, hai bộ đệm bảo mật đã dời, sửa lỗi đệm vai trò giữa hai site, CSDL thử tách theo worktree | khớp chuẩn `bizcity_cache@1` (S006-C1-3); mockup thanh Bàn soi; gói truy vết |

## 5. Chỗ số đo đang lệch — cần đo lại

Scoreboard ERP đo ngày 2026-11-28, trước nhiều thay đổi đã merge. Ba dòng thấy rõ là thấp hơn hiện trạng:

| Dòng scoreboard | Ghi | Hiện trạng `main` |
|---|---|---|
| P7 Nhập chung | mức 0 | `defineEntity` có nhập chạy thử từng dòng, module mẫu chạy |
| P11 Đệm | mức 1 | `defineCache` có mã + test |
| P15 Menu · màn · khung app | mức 1 | `@bizcity/web-shell` đã phát hành trong 0.7.0 |

Scoreboard do lane R sinh từ `scoreboard.json`; yêu cầu đo lại ghi ở LANES §9.4. Bảng §2 ở trên không thay scoreboard — nó chỉ ra bằng chứng để người đo kiểm.

## 6. Rủi ro kỹ thuật đang mở

| Rủi ro | Vì sao đáng lo | Ai giữ |
|---|---|---|
| Tiền và số lượng dùng số thực JS trong `defineEntity` | sai số làm lệch chứng từ / sổ | T (Q-FND-2: `decimal` / `qty` trước `field.ref`) |
| Sợi chỉ xuyên app chưa chạy thật | điểm khác biệt chính của Open Silk mới chứng minh được trong một app | T (PHASE-002) |
| `defineCache` còn thiếu xoá sau commit (R-CACHE-5) | `forget` chạy ngay chỗ gọi, có thể trước khi giao dịch commit | I (S006-C1-4), R duyệt móc `afterCommit` <!-- [2026-11-29 05:07 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 --> |
| CI GitHub tắt | "đạt" đang dựa vào kiểm tại máy từng lane | chủ dự án |
| open-ketoan chưa lên bản phát hành của lõi | app lớn nhất chưa chứng minh đường nâng cấp | R (PHASE-001) |
| Việc của lane I chưa phát hành, chưa app nào dùng (0 tệp ở open-cake / open-ketoan) | giá trị chưa tới người dùng <!-- [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] lane I — cập nhật sau reflect (sổ sách trễ) --> | R (phát hành 0.8.0), I (gắn vào open-cake) |
| `BUILD_VERSION.kernel` báo phiên bản app khi lõi nằm trong app | số phiên bản sai ở log, trace, health | R (I mở PR nhỏ để R duyệt) |
| Repo đổi tên `open-silk`; đường cũ chỉ sống nhờ chuyển hướng | tạo lại repo `open-core` ⇒ đường cài của mọi app gãy | chủ dự án (không tạo lại tên cũ), R (`package.json`, `tools/`) |
