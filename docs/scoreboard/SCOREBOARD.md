# Scoreboard — mã đáp ứng tài liệu tới đâu (ERP-12 × app)

<!-- sinh bởi tools/scoreboard.mjs từ scoreboard.json — đừng sửa tay tệp này -->

> **Đo lúc:** 2026-12-02 · **open-core:** 0.7.4 · **Nguồn:** [`scoreboard.json`](scoreboard.json) · **Màn trong app:** Cài đặt hệ thống › Tình trạng nền tảng ([mockup](../ui/mockup-shots/f5-tinh-trang-nen-tang.png))
> **Thang:** 0 chưa có · 1 mới tài liệu · 2 có một phần · 3 có mã + test ở app · 4 ở open-core, có test, app dùng

| App | Mức trung bình |
|---|---|
| open-core | **73 %** |
| open-cake | **51 %** |
| open-ketoan | **65 %** |

| # | Thứ dùng chung | open-core | open-cake | open-ketoan | Còn thiếu chính |
|---|---|---|---|---|---|
| P1 | Người dùng · danh tính (sub = wp:<id>, SSO, external_sub) | **2** | **3** | **3** | SSO (wp-sso) vẫn ở app, chưa lên lõi; vé phiên của lõi đã có test (session-tokens, 2026-12-02); open-cake ghép theo external_sub |
| P2 | Vai · quyền · phạm vi · màn × thao tác | **3** | **3** | **3** | màn × thao tác lên lõi (S003-3, chờ NT-HT-003) |
| P3 | Cài đặt + thang phạm vi | **3** | **1** | **3** | defineSetting một tên; app dùng bản lõi (mức 4) |
| P4 | user_meta + lớp mềm (entity_meta, record_types, records) | **3** | **3** | **2** | app dùng bản lõi (mức 4) |
| P5 | Chứng từ: 4 bảng, đánh số, phiên bản, liên kết, workflow YAML | **4** | **3** | **3** | open-ketoan lên 0005 qua R-FLOW; màn tìm chứng từ (core.document.list) |
| P6 | Danh sách · lọc · con trỏ · xuất (bizcity_list@1) | **3** | **2** | **3** | xlsx + xuất nền > 10 000 dòng |
| P7 | Nhập chung (ghép cột + chạy thử) | **3** | **0** | **3** | xlsx; nhập chung ngoài entity |
| P8 | Hoạt động (chatter) trên doc_ref | **3** | **0** | **1** | bảng activities + khối Hoạt động (S003-9) |
| P9 | Tệp / Storage (đường dẫn ký) | **3** | **3** | **2** | tải lên qua đường dẫn ký; S3 / R2 |
| P10 | Việc nền + định kỳ | **3** | **2** | **3** | runAt; app bỏ setInterval riêng |
| P11 | Đệm (Redis tuỳ chọn) | **3** | **2** | **2** | app dùng bản lõi (mức 4) |
| P12 | Bí mật (platform.secrets) | **3** | **0** | **3** | khoá Hub lưu bằng secrets |
| P13 | Sự kiện / outbox / gửi xuyên app / changefeed | **3** | **2** | **3** | feed / digest phía chủ (S002-4) |
| P14 | Bằng chứng · audit chuỗi băm · trace | **4** | **3** | **3** | core.trace.lookup xuyên app (S002-5) |
| P15 | Menu · màn · khung app (web-shell) | **3** | **2** | **3** | Ctrl K, màn báo cáo (lane I) |
| P16 | Hook danh sách đóng + registry module, bật theo tenant | **3** | **2** | **3** | hook chung mới |
| P17 | Nhiều site: registry, /_sites/v1, migration theo nguồn | **3** | **2** | **3** | /_sites/v1 khung vào @bizcity/server (NC-003 C7) |
| P18 | API: defineAction → REST + MCP, Idempotency-Key, danh mục lỗi | **3** | **3** | **3** | test lõi; open-cake chuyển sang defineAction của lõi (C5) |
| P19 | Bốn bước kết nối open-hub (bizcity_hub_setup@1) | **1** | **2** | **1** | /api/v1/setup/* + SetupScreen |
| P20 | Hệ thiết kế giao diện: token, ui-kit, bốn trạng thái, i18n | **2** | **3** | **2** | chuyển chuỗi viết thẳng sang khoá dịch; web-shell nạp catalog |

## Bằng chứng

### P1 Người dùng · danh tính (sub = wp:<id>, SSO, external_sub)
- **open-core** (2): packages/platform/src/core/auth.ts, security/tokens.ts, db/migrations/0003_platform_external_sub.sql — open-cake đang dùng; chưa test SSO ở lõi
- **open-cake** (3): apps/api/src/auth/routes.ts (/api/v1/auth/wp-sso), test/auth.http.test.ts — chưa dùng external_sub
- **open-ketoan** (3): apps/api/src/modules/auth/wp-sso.ts, 0183_nguoi_dung_external_sub.sql, test/wp-sso-sub-aud.test.ts

### P2 Vai · quyền · phạm vi · màn × thao tác
- **open-core** (3): core/authz/*, roles.ts, 0002_platform_vai_theo_app.sql, test/roles.test.mjs, open-cake dùng (vai: mức 4) — màn × thao tác chưa có ở lõi (mức 1, S003-3 ⛔)
- **open-cake** (3): apps/api/src/auth/authz.ts, staff.ts, care/scope.ts, test/scope.http.test.ts
- **open-ketoan** (3): modules/access/man-hinh.ts, man-hinh-module.ts, test/phan-quyen-man-hinh.test.ts

### P3 Cài đặt + thang phạm vi
- **open-core** (3): core/settings.ts + settings-actions.ts (#241, #247): values / get / history / set / overview theo bizcity_settings@1 §2.4, registerSettingScopes, khoá bí mật không lộ — test settings-actions 8/8, hooks-w24
- **open-cake** (1): db/migrations/0103_flex.sql (chỉ ghi chú dùng setting_values)
- **open-ketoan** (3): 0074_gia_tri_cau_hinh.sql, test/cau-hinh-gia-tri.test.ts

### P4 user_meta + lớp mềm (entity_meta, record_types, records)
- **open-core** (3): core/user-meta.ts + 0017 user_meta_values, ctx.userMeta, core.me.meta.*; lớp mềm entity_field_values 0008 + extendEntity — test user-meta, entity-extend
- **open-cake** (3): 0103_flex.sql, apps/api/src/records.ts, test/records.http.test.ts
- **open-ketoan** (2): entity_attributes theo ngày (0087, 0168), chưa có lớp mềm

### P5 Chứng từ: 4 bảng, đánh số, phiên bản, liên kết, workflow YAML
- **open-core** (4): core/documents.ts, document-spine.ts (defineDocumentType, tạo / sửa nháp / chuyển / lưu trữ, tiền tệ + tỷ giá), workflow.ts, 0005 — test/document-spine.test.mjs, test/workflow.test.mjs, test/documents-events.test.mjs (cấp số, phiên bản, DocLink, RLS) chạy thật trên Postgres; open-cake chưa dùng
- **open-cake** (3): apps/api/src/orders/document.ts — yêu cầu đặt hàng phản chiếu lên trục chứng từ (đầu phiếu + hoạt động), test/orders.http.test.ts; chưa dùng cấp số / workflow của lõi (trạng thái do cửa hàng gửi về)
- **open-ketoan** (3): test/documents-common.test.ts, workflow.test.ts, dinh-kem-chung-tu.test.ts

### P6 Danh sách · lọc · con trỏ · xuất (bizcity_list@1)
- **open-core** (3): core/list.ts defineListAction + core/search.ts core.search.query trên cùng danh sách (#251) — test list-action, search 3/3; bộ lọc theo người + dùng chung theo đơn vị (#241, #254)
- **open-cake** (2): con trỏ ở care/inbox.ts, screens/Contacts.tsx — chưa xuất
- **open-ketoan** (3): apps/web/src/components/DataGrid.tsx (xuất xlsx), test/excel-export-all.test.ts — khuôn riêng, chưa theo bizcity_list@1

### P7 Nhập chung (ghép cột + chạy thử)
- **open-core** (3): entity <key>.import (ghép cột theo nhãn + aliases, chạy thử, lỗi theo dòng) — test screen, golden
- **open-cake** (0): —
- **open-ketoan** (3): modules/catalog/catalog-import.ts (dryRun), NhapExcelWizard.tsx, test/catalog-import.test.ts — riêng danh mục

### P8 Hoạt động (chatter) trên doc_ref
- **open-core** (3): document_activities (0005, chỉ thêm) + documentSpine.note / activities, ctx.documents — test/document-spine.test.mjs; chưa màn web-shell
- **open-cake** (0): —
- **open-ketoan** (1): chỉ notifications + document_attachments, chưa ghi chú / việc

### P9 Tệp / Storage (đường dẫn ký)
- **open-core** (3): core/file-links.ts (#253): core.files.link + GET /api/v1/files/dl vé HMAC có hạn, tệp gỡ ⇒ 404, header an toàn — test file-links 5/5
- **open-cake** (3): apps/api/src/storage/{local,s3,routes,sniff}.ts, 0109_files.sql, test/storage.test.ts, files.http.test.ts
- **open-ketoan** (2): đính kèm có test, chưa lớp storage / đường dẫn ký

### P10 Việc nền + định kỳ
- **open-core** (3): core/jobs.ts (#250): defineSchedule (hourly / daily / dailyAt / weekly / monthly, giờ VN) + defineJob().enqueue trên outbox + đồng hồ, core.jobs.list / .run — test jobs 6/6; registerEventLoop có test (#249)
- **open-cake** (2): 3 vòng setInterval ở apps/api/src/server.ts:87-91 (trái luật 'chỉ một đồng hồ')
- **open-ketoan** (3): test/events.test.ts, modules/system/loi-he-thong.ts

### P11 Đệm (Redis tuỳ chọn)
- **open-core** (3): cache/cache.ts defineCache: khoá theo đơn vị / site, huỷ sau commit, Redis tuỳ chọn — 6 tệp test cache
- **open-cake** (2): đệm lẻ ở orders/link.ts, partner.ts
- **open-ketoan** (2): đệm lẻ, test/site-cache.test.ts

### P12 Bí mật (platform.secrets)
- **open-core** (3): core/secrets.ts + 0004: ctx.secrets, registerModuleSecrets, defineSecretsReadAction (chỉ khoá API) — test khoi-mong-test (#249), nen-tang
- **open-cake** (0): —
- **open-ketoan** (3): 0184_tenant_secrets.sql, test/secrets.test.ts

### P13 Sự kiện / outbox / gửi xuyên app / changefeed
- **open-core** (3): outbox + giao tới bản cài khác (ký HMAC, thử lại, ngắt mạch, tạm dừng, thử kết nối) + sổ nhận + đối chiếu digest (#217–#234) — test sync-peers*, sync-reconcile, ba-ban-cai
- **open-cake** (2): outbox riêng channel_commands (0106), chưa /api/v1/sync
- **open-ketoan** (3): modules/sync/sync.routes.ts, test/spine-changefeed.test.ts

### P14 Bằng chứng · audit chuỗi băm · trace
- **open-core** (4): chuỗi băm ở 0001, test/nen-tang.test.mjs; core/tracing.ts, audit.ts — open-cake dùng tracing
- **open-cake** (3): apps/api/src/runtime.ts ghi audit_logs, test/evidence.http.test.ts
- **open-ketoan** (3): test/evidence.test.ts, evidence-seal.test.ts, truy-vet.test.ts

### P15 Menu · màn · khung app (web-shell)
- **open-core** (3): @bizcity/web-shell: ScreenRenderer, List / Form / Detail, khe, dashboard, Kết nối, Chủ dữ liệu — test web-shell
- **open-cake** (2): apps/web/src/app/Shell.tsx, route.ts, permissions.tsx
- **open-ketoan** (3): apps/web/src/layout/menu.ts, SideNav.tsx, API man-hinh có test — khuôn riêng

### P16 Hook danh sách đóng + registry module, bật theo tenant
- **open-core** (3): module-lifecycle, module-registry, hooks (referenceChecks có test #249), defineWebModule (#249)
- **open-cake** (2): bizcity.app.json, bizcity.authz.json, test/authz-manifest.test.ts — chưa hook / bật module
- **open-ketoan** (3): test/module-lifecycle.test.ts, sdk-module-host.test.ts, packages/module-sdk

### P17 Nhiều site: registry, /_sites/v1, migration theo nguồn
- **open-core** (3): db/migrate.ts (source, coveredBy), test/migrate.test.mjs 8 ca, open-cake dùng (migration: mức 4) — route /_sites/v1 còn ở app (mức 2)
- **open-cake** (2): dùng migrate / site của lõi, chưa cấp site
- **open-ketoan** (3): modules/sites/provisioning.routes.ts, test/site-provisioner.test.ts, site-migrate.test.ts

### P18 API: defineAction → REST + MCP, Idempotency-Key, danh mục lỗi
- **open-core** (3): core/actions.ts, errors.ts, http.ts — test/actions-runtime.test.mjs chạy thật (quyền, khuôn input, Idempotency-Key, bằng chứng, huỷ giao dịch, chạy thử); open-cake chỉ dùng errors / http
- **open-cake** (3): runtime.ts riêng (spec → REST, action_requests), packages/action-client test — chưa MCP
- **open-ketoan** (3): test/actions.test.ts, action-meta.test.ts, mcp.test.ts

### P19 Bốn bước kết nối open-hub (bizcity_hub_setup@1)
- **open-core** (1): chuẩn HUB-SETUP 0.1; chưa @bizcity/server, chưa /api/v1/setup/*
- **open-cake** (2): apps/web/src/screens/channel-setup/SetupSteps.tsx (4 bước Zalo) — chưa API chuẩn
- **open-ketoan** (1): chỉ thiết kế (CELL-CONNECT)

### P20 Hệ thiết kế giao diện: token, ui-kit, bốn trạng thái, i18n
- **open-core** (2): ui-kit-tokens + test ui-kit; nền đa ngôn ngữ core/i18n.ts (#255): defineMessages / t / resolveLocale / formatDecimal / core.i18n.catalog — test i18n 5/5
- **open-cake** (3): packages/ui-kit/src/tokens.css, i18n/vi/*, test/i18n.test.ts, sc-cake-web.test.ts
- **open-ketoan** (2): packages/ui-kit/src/{grid,steps,doc-sheet}.tsx — chưa i18n

## Mười khoảng trống lớn nhất (theo tác động ERP)

1. App thật chưa dùng bản lõi (open-ketoan chưa đổi nguồn, open-cake chưa dùng defineAction của lõi) ⇒ chỉ P5, P14 đạt mức 4
2. CI trên GitHub không chạy (tài khoản bị khoá thanh toán) ⇒ chỉ có kiểm tại máy; main còn 10 lỗi dien-tap (bảng mẫu, lane R)
3. Feed / digest phía chủ (S002-4) chưa có ⇒ hai bản cài open-silk chưa đối chiếu được với nhau
4. Báo cáo chưa có PDF / Excel theo mẫu in, chạy nền; màn báo cáo ở web-shell
5. i18n mới có nền: chuỗi đang viết thẳng chưa chuyển sang khoá; nối open-hub (P19) chưa có
