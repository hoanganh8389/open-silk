# UAR · 50 — Ma trận nghiệm thu và scoreboard

<!-- [2026-12-05 03:15 PM Johnny Chu - Chu Hoàng Anh] UAR-00 — UAR-AT-01…35 gắn mã có sẵn, lệnh dự kiến, trạng thái thật (chưa ca nào chạy) -->

> **Luật:** không ô nào ghi "đạt" khi chưa chạy. Mỗi lượt chạy ghi thêm một dòng ở §3 (ngày, ref SHA, lệnh, kết quả, log). Trạng thái: `NOT_STARTED` · `UNKNOWN` · `PARTIAL` (có mã / test giới hạn) · `VERIFIED` (test đúng phạm vi đã chạy) · `RELEASED` (artifact + consumer ngoài monorepo) · `OPERATED`.
>
> Lệnh dưới đây là **dự kiến**, tên tệp test chốt khi viết.

## 1. Ma trận

| ID | Gate | Kịch bản rút gọn | Mã liên quan hôm nay | Lệnh dự kiến | Trạng thái |
|---|---|---|---|---|---|
| AT-01 | R1 | repo ngoài monorepo, chỉ manifest + module, cài từ tgz, không vendor lõi | `templates/minimal-app` (đang dò checkout qua `core.mjs`) | `node --test templates/minimal-app/test/tarball.test.mjs` | PARTIAL — phép thử cục bộ đạt (app ngoài monorepo, lõi từ tarball, `main.mjs` 9 dòng); chưa RELEASED, chưa chạy tự động |
| AT-02 | R1 | một lệnh start; shutdown giải phóng pool / worker | — | `opensilk start` + test `server-lifecycle` | PARTIAL — start / close / STOPPED (#319); close() dừng runtime sự kiện rồi đóng HTTP / pool (R1b); chưa có worker job có lease |
| AT-03 | R1 | thiếu dep / sai bản / vòng / trùng khoá ⇒ lỗi có mã | `planModules().errors` | test `compose-errors` | VERIFIED — `UAR_MODULE_PLAN` (#319, `packages/server/test/server.test.mjs`) |
| AT-04 | R1 | cùng đầu vào ⇒ cùng digest; sửa lock ⇒ chặn | — | test `lock-digest` | VERIFIED — lock tất định, đảo thứ tự module không đổi digest, sửa lock / mã / migration ⇒ lệch (#329, `lock.test.mjs`) |
| AT-05 | R1 | không nạp mã ngoài artifact; symlink / path traversal bị chặn | dev-loader từ chối production | test `load-policy` | PARTIAL |
| AT-06 | R1 | thiếu `DATABASE_URL` / cờ dev ở prod ⇒ không ready, không mở DB mặc định | `loadEnv` ném `EnvError` lúc import | test `config-preflight` | VERIFIED — `UAR_CONFIG_MISSING`, không rơi về CSDL mặc định (#319) |
| AT-07 | R1 | lỗi ở mỗi bước ⇒ dọn dẹp; restart không chạy lại hook / migration | — | test `bootstrap-fault-injection` | VERIFIED — tiến trình thật (`at07-boot.test.mjs`): lỗi ở config / kế hoạch / chưa cài / lệch lock / lệch registry / lắp ráp / extend ⇒ đúng mã, tiến trình tự thoát, pool về 0; listen lỗi ⇒ START_FAILED, close() ⇒ STOPPED; khởi động lại hai lần ⇒ hook cài đặt không chạy lại, sổ migration không thêm dòng. Đột biến bỏ closeDb() khi extend lỗi ⇒ đỏ (bắt bằng CONN = 0) |
| AT-08 | R2 | trùng action / menu / port / check bị phát hiện | registry ném khi khác đối tượng cùng khoá (action, hook, subscriber / job, màn + menu, thực thể, cache, trục, loại chứng từ, module, vai, tiền tố khoá API; quyền theo namespace module); cổng + phép kiểm bị thay không khai `replaces` ⇒ `checkRegistry()` báo `UAR_REGISTRY_COLLISION`, server bước 7: production dừng, dev cảnh báo (L-176); trùng đường HTTP ⇒ dừng | test `registry-collision` | VERIFIED — `packages/server/test/at08-collision.test.mjs`: ma trận 13 registry (khác đối tượng ⇒ ném nêu khoá, nạp lại cùng đối tượng ⇒ được) + tiến trình thật cho cổng / phép kiểm / đường HTTP (production dừng, kết nối về 0; dev cảnh báo; `replaces` / nạp lại ⇒ sạch; server sạch không phát hiện). Gỡ bản sửa ⇒ 2 ca đỏ <!-- [2026-12-06 08:55 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-08 L-176 --> |
| AT-09 | R2 | khai một lần ⇒ meta / API / UI / MCP / docs nhất quán | `core.meta.*`, `defineScreen`; snapshot (`core.meta.registry`) + meta thực thể / màn / menu + `core.search` chỉ nêu module đang chạy (L-179: module có mã mà Runner không nạp ⇒ coi như tắt ở mọi đơn vị) | test `registry-snapshot` | VERIFIED — server thật, tiến trình con (`packages/server/test/at09-registry-snapshot.test.mjs`): một module nạp + một module chưa cài ⇒ snapshot = meta thực thể = màn = menu = nguồn tìm = route = cờ MCP; đảo thứ tự khai không đổi digest; tắt theo đơn vị ẩn mọi mặt, snapshot bản cài giữ nguyên; bốn đột biến đỏ <!-- [2026-12-07 01:40 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-09 L-179 --> |
| AT-10 | R2 | snapshot / diff API nhận ra breaking change | — | `opensilk release check --api` | NOT_STARTED |
| AT-11 | R2 | hook lỗi sau DDL / sổ ⇒ resume đúng, không "installed giả" | **L-UAR-1** | test `module-lifecycle-hook-failure` | VERIFIED — hook ném ⇒ không ghi sổ, lần sau chạy lại (#317, L-161) |
| AT-12 | R2 | migration A lỗi ⇒ B (requires A) bị chặn, báo `blocked` | **L-UAR-2** | test `module-lifecycle-blocked` | VERIFIED — module gốc lỗi ⇒ module cần nó `blocked` (#317, L-162) |
| AT-13 | R2 | cùng bản khác băm ⇒ chặn ở production | **L-UAR-3**; open-ketoan `decideLoad` chặn lúc nạp | test `module-immutable` | VERIFIED — production từ chối `MODULE_IMMUTABLE` (#317, L-163) |
| AT-14 | R2 | tắt module ⇒ HTTP / MCP / hook / event / job / workflow / port / import-export / search bị chặn; dữ liệu còn | `assertModuleEnabled` (runAction: REST / MCP / trong tiến trình), hook, giao sự kiện (gồm job / lịch), app, nhập / xuất hàng loạt, menu / màn; thêm (L-177): cổng `<module>.…` (`ctx.port`), tìm đa nguồn (`core.search`), danh sách / xuất chứng từ chung (list engine lọc `scope.modules`), `core.document.detail / transition / note` theo module của docRef | test `module-disable-matrix` | VERIFIED — `packages/platform/test/module-disable-matrix.test.mjs` (đường mới) + `module-gate.test.mjs` (action / MCP / menu / màn): tắt ⇒ chặn, module khác không ảnh hưởng, bật lại thấy đủ dữ liệu. Bốn đột biến (cổng, list engine, tìm, chứng từ), mỗi cái đỏ. Ngoài phạm vi: route thô (module qua `@bizcity/server` chỉ góp action; route của app tự gắn `moduleGate`), mã module gọi thẳng `documentSpine.transition` trong tiến trình <!-- [2026-12-06 10:55 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-14 L-177 --> |
| AT-15 | R2 | enable / disable / uninstall thử lại an toàn; purge cấm | `setModuleEnabled` kiểm dependency; `uninstallModules` gỡ mềm (Q-UAR-7, ADR-0012 §6): chặn khi module đang cài khác cần, `onUninstall` trước rồi mới ghi `status = 'disabled'`, không DROP; `installModules` bước `reinstall`; server không nạp module đã gỡ (L-180); không có purge | test `module-ops-retry` | VERIFIED — `packages/platform/test/module-ops-retry.test.mjs` (bật / tắt lặp, gỡ bị chặn, hook gỡ ném rồi chạy lại, gỡ lại = unchanged, dữ liệu + schema còn, cài lại thấy dữ liệu cũ, không hàm / action purge) + `packages/server/test/at15-uninstalled.test.mjs` (server production thật, tiến trình con: gỡ ⇒ khởi động, không nạp; cài lại ⇒ nạp); năm đột biến đỏ <!-- [2026-12-07 04:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-15 Q-UAR-7 L-180 --> |
| AT-16 | R2 | hai site / tenant song song không lẫn | pool đặt `bizcity.tenant_id` mỗi lần mượn kết nối theo ngữ cảnh yêu cầu (`db/client.ts`), RLS `FORCE`; `poolOf(site)` theo tên miền (Site Registry); giao sự kiện trong ngữ cảnh đơn vị của sự kiện | test `context-isolation` | VERIFIED — `packages/server/test/at16-isolation.test.mjs`, server thật + HTTP thật + vai không đặc quyền: (1) hai đơn vị, 400 yêu cầu, 40 cùng lúc trên pool 10, route KHÔNG lọc `tenant_id` ⇒ 0 phản hồi lẫn, ghi chéo đơn vị bị RLS từ chối (đối chứng: ghi đơn vị mình được); (2) hai site, cùng mã đơn vị, pool site 4 ⇒ 0 lẫn, tên miền lạ 404; (3) 60 sự kiện xen kẽ, subscriber đọc không lọc ⇒ 0 lẫn. Ba đột biến trên lõi, mỗi cái làm đỏ đúng ca của nó. Chưa phủ: chưa gắn đơn vị = ngữ cảnh hệ thống, thấy hết (đúng thiết kế, cho việc nền / migration) <!-- [2026-12-06 07:20 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-16 --> |
| AT-17 | R2 | vai runtime không DDL / BYPASSRLS / CREATEROLE | `/ready` kiểm `checks.role`: superuser / BYPASSRLS / CREATEROLE ⇒ `fail` ở production (`warn` ở dev); quyền DDL (chủ bảng, CREATE trên schema, CREATEDB) ⇒ `warn: UAR_ROLE_DDL`; vai đăng nhập đặc quyền + `DB_SET_ROLE` ⇒ `warn` ở production (L-175) | test `db-roles` | VERIFIED — `packages/server/test/at17-db-roles.test.mjs`, tiến trình thật, Postgres thật: mỗi kết luận của `/ready` có đối chứng bằng thao tác thật trên kết nối runtime (vai sạch: tạo / xoá / sửa bảng ⇒ 42501, không thấy dòng của đơn vị khác, `RESET ROLE` không thoát; vai có quyền: làm được thật). Mức DDL chỉ `warn` (mặc định cho phép, báo khi sai) — nâng lên `fail` là việc của chủ dự án <!-- [2026-12-06 05:50 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-17 --> |
| AT-18 | R2 | start không migrate; checksum lệch / còn chờ ⇒ không ready | `pendingMigrations`, `MIGRATION_CHECKSUM_MISMATCH`; open-cake `/ready` | test `schema-gate` | VERIFIED — start không migrate; migration chờ ⇒ readiness 503 `UAR_SCHEMA_PENDING` (#319) |
| AT-19 | R2 | hai thao tác nâng cấp cùng DB bị tuần tự hoá | `pg_advisory_lock(727001)` | test `upgrade-concurrency` | VERIFIED — thao tác migrate, tiến trình thật (`at19-migrate.test.mjs`): 3 job cùng lúc trên CSDL có lõi và trên CSDL TRỐNG ⇒ mỗi tệp áp một lần; SIGKILL giữa tệp ⇒ chưa ghi sổ, job chạy lại chờ rồi áp một lần. Sửa kèm L-172 (khoá trước DDL sổ migration). Chưa kiểm: cài module đồng thời (`installModules`) |
| AT-20 | R2 | backup → restore DB cô lập → đối soát; đo RPO / RTO | `db/site-backup.ts` | runbook + `tools/dien-tap` | UNKNOWN |
| AT-21 | R2 | staging không gửi hoá đơn / thanh toán / tin thật | — | runbook trung hoà | NOT_STARTED |
| AT-22 | R2 | check bắt buộc FAIL / BLOCKED / UNKNOWN / SKIPPED ⇒ không deploy | TE-1 trust scoreboard | `node tools/trust-scoreboard.mjs --gate` | PARTIAL |
| AT-23 | R2 | SelfFix low-risk dry-run + recheck; high-risk từ chối | SelfFix ABSENT (TE-0) | — | NOT_STARTED |
| AT-24 | R2 | liveness ≠ readiness; optional ⇒ DEGRADED | template app (tự viết) | test `health-contract` | VERIFIED — liveness không chạm CSDL; readiness theo trạng thái (#319) |
| AT-25 | R2 | drain: thôi nhận việc, outbox / inbox không mất / trùng | open-ketoan `startEventRuntime` + thứ tự đóng | test `graceful-drain` | VERIFIED — tiến trình con thật, hiệu ứng trong CSDL qua `ctx.tx`. **Outbox** (`at25-outbox.test.mjs`, #358): hai tiến trình 30 sự kiện ⇒ mỗi sự kiện đúng một lần; SIGKILL giữa handler ⇒ huỷ, còn chờ, giao lại đúng một lần; close() chờ việc đang chạy. **Sổ nhận** (`at25-inbox.test.mjs`): hai tiến trình 30 gói ⇒ mỗi gói đúng một lần; SIGKILL ⇒ huỷ, gói còn chờ, xử lý lại đúng một lần. Giới hạn: đóng êm chỉ đo ở outbox (vòng sổ nhận dừng bằng cùng cơ chế `startEventRuntime`, không test riêng); thứ tự bên trong close() chưa chứng minh riêng; hiệu ứng NGOÀI CSDL vẫn "ít nhất một lần" |
| AT-26 | R3 | open-cake qua Runner, parity API / action / quyền / inbox / order | open-cake 209 test (ghi cũ) | `pnpm test` ở open-cake trên tarball | NOT_STARTED |
| AT-27 | R3 | open-ketoan qua Runner, hồi quy + bất biến sổ / kỳ / chứng từ / kho / giá vốn | ≈449 tệp test, `assertLedgerInvariants`, selfcheck ≈101 SC | `npm test` + `selfcheck.mjs` ở open-ketoan | NOT_STARTED |
| AT-28 | R3 | nâng lõi / Distribution trên bản sao; không restore đè giao dịch mới | `tools/dien-tap/*` | runbook diễn tập | PARTIAL |
| AT-29 | R4 / domain | Item Master T01–T14 theo phạm vi đã chốt | open-ketoan `items` / `entity_codes` / `item_lots`; lõi `@bizcity/catalog` | — | UNKNOWN (thiếu tài liệu gốc) |
| AT-30 | R4 | repo khách chỉ thêm thuộc tính / action, không trùng lõi | — | test băm tệp | NOT_STARTED |
| AT-31 | R4 | ba phiên bản độc lập, ghim trong lock; nâng lõi tương thích không sửa extension | — | test ma trận | NOT_STARTED |
| AT-32 | R4 | cùng artifact self-host + Open-Setup test env; export / restore | — | runbook | NOT_STARTED |
| AT-33 | R4 | cài mới + nâng cấp từ tarball, CI độc lập, SBOM / checksum | `release.yml` (bị khoá), `dong-goi.mjs` không checksum | `opensilk release check` | NOT_STARTED |
| AT-34 | R4 | không suy giảm bootstrap / latency / memory vượt ngân sách | — | đo baseline trước R1 | NOT_STARTED |
| AT-35 | R4 | CLI / API / MCP chung thao tác, JSON lỗi, không cần SSH / root | — | test CLI `--json` | NOT_STARTED |

## 2. Scoreboard UAR (view thêm, không thay Trust / DX scoreboard)

Trọng số theo đặc tả §18. Điểm chỉ tính ca `VERIFIED` trở lên; `PARTIAL` = 0 điểm, ghi riêng.

| Nhóm | Tối đa | Ca | VERIFIED | Điểm hôm nay |
|---|---:|---|---:|---:|
| Runtime / Composer / Dependency | 25 | AT-01…07 | 4 | 14,3 |
| API / Registry / Module lifecycle | 20 | AT-08…15 | 7 | 17,5 |
| Trust / Data / Upgrade | 30 | AT-16…25, 28 | 6 | 16,4 |
| Distribution / Cross-app | 15 | AT-26, 27, 29…31 | 0 | 0 |
| Portability / Release / Agent | 10 | AT-32…35 | 0 | 0 |
| **Tổng** | **100** | | **17** | **48,2** (điểm nhóm = tối đa × ca VERIFIED / số ca) <!-- [2026-12-07 04:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-15 Q-UAR-7 L-180 --> |

Chỉ số DX để đo trước / sau (baseline 2026-12-05, đếm từ mã):

| Chỉ số | open-cake | open-ketoan | template lõi | Đích R1 |
|---|---:|---|---:|---|
| LOC bootstrap / hạ tầng do app viết | ≈1.120 | ≈1.100 | ≈306 | ≤ 30 (`main.ts`) + mã nghiệp vụ |
| Số đường con `@bizcity/platform` import | ≈20 | 62 | ≈12 (qua checkout) | giảm dần; module chỉ `module-sdk` |
| Bản lõi | 0.7.4 | 0.7.8 | checkout | tarball có lock |
| Thời gian repo → ready | chưa đo | chưa đo | ≈10 phút (FIRST-APP, EVIDENCE.md) | đo ở R1 |

"90%" là **mục tiêu thiết kế**, chưa phải số đo.

## 3. Nhật ký lượt chạy

| Ngày | Ref | Ca | Lệnh | Kết quả | Log |
|---|---|---|---|---|---|
| 2026-12-05 <!-- [2026-12-05 06:30 PM Johnny Chu - Chu Hoàng Anh] UAR-03 / UAR-01 — lượt chạy đầu --> | `635fb84` (#317) | AT-11, 12, 13 | `node --test packages/platform/test/module-lifecycle-uar.test.mjs` (Postgres 16 `oc-test-pg`) | 5/5; trước sửa 4 đỏ | cục bộ, không CI |
| 2026-12-05 | `635fb84` (#317) | toàn bộ | `pnpm test` | 845/850 — 4 đỏ đã xử lý (2 khuôn sổ, 1 chập chờn, 1 sai container), 1 skip | cục bộ |
| 2026-12-05 | `e3b1500` (#319) | AT-03, 06, 18, 24, (02) | `node --test packages/server/test/*.test.mjs` | 7/7 | cục bộ |
| 2026-12-05 | #319 trước `migrate()` | toàn bộ | `pnpm test` | 855/856, 0 đỏ, 1 skip | cục bộ |
| 2026-12-05 | `e3b1500` (#319) | AT-01 (thử) | `dong-goi --goc file:` → app ngoài (package.json + main.mjs 9 dòng) | ready 503 → `migrate()` 20 tệp → ready 200; thiếu DATABASE_URL ⇒ UAR_CONFIG_MISSING | cục bộ, thư mục tạm |
| 2026-12-06 <!-- [2026-12-06 01:50 AM Johnny Chu - Chu Hoàng Anh] UAR-01b --> | nhánh `feat/uar-01b-runtime` | AT-02, AT-25 (một phần) | `node --test packages/server/test/*.test.mjs packages/testing/test/*.test.mjs` (Postgres 16 `oc-test-pg`) | 28/28; ca sự kiện phân biệt được (tắt `events` trong bản dựng ⇒ ca đỏ) | cục bộ, không CI |
| 2026-12-06 <!-- [2026-12-06 04:20 AM Johnny Chu - Chu Hoàng Anh] UAR-01c --> | nhánh `feat/uar-01c-jobs` | AT-25 (một phần) | `node --test packages/server/test/*.test.mjs packages/testing/test/*.test.mjs` (Postgres 16 `oc-test-pg`) | 33/33; ép lease luôn thành công ⇒ 3/5 ca của `server-loops` đỏ | cục bộ, không CI |
| 2026-12-06 <!-- [2026-12-06 06:50 AM Johnny Chu - Chu Hoàng Anh] UAR AT-25 --> | nhánh `feat/uar-at25-outbox` | AT-25 | `node --test packages/server/test/at25-outbox.test.mjs` (tiến trình con thật, Postgres 16 `oc-test-pg`) | 5/5; tranh chấp thật 16 / 14 sự kiện giữa hai tiến trình; đột biến: bỏ SKIP LOCKED ⇒ đỏ, ghi ngoài `ctx.tx` ⇒ đỏ, close() không chờ runtime ⇒ **vẫn xanh** (tương đương, `pool.end()` tự chờ) | cục bộ, không CI |
| 2026-12-06 <!-- [2026-12-06 09:10 AM Johnny Chu - Chu Hoàng Anh] UAR AT-25 sổ nhận --> | nhánh `feat/uar-at25-inbox` | AT-25 (sổ nhận) | `node --test packages/server/test/at25-inbox.test.mjs` (tiến trình con thật) | 4/4; tranh chấp thật 15 / 15 gói; đột biến: bỏ SKIP LOCKED ở sync-inbox ⇒ đỏ, ghi ngoài `ctx.tx` ⇒ đỏ | cục bộ, không CI |
| 2026-12-06 <!-- [2026-12-06 12:40 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-19 L-172 --> | nhánh `feat/uar-at19-migrate` | AT-19 | `node --test packages/server/test/at19-migrate.test.mjs` (3 tiến trình migrate thật) | 3/3; trước khi sửa L-172 ca 2 đỏ 3/3 lần; bỏ khoá ⇒ ca 1 đỏ | cục bộ, không CI |
| 2026-12-06 <!-- [2026-12-06 04:10 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-07 --> | nhánh `feat/uar-at07-boot` | AT-07 | `node --test packages/server/test/at07-boot.test.mjs` (mỗi kịch bản một tiến trình con, không process.exit) | 10/10; bỏ closeDb() khi extend lỗi ⇒ đỏ | cục bộ, không CI |
| 2026-12-06 <!-- [2026-12-06 05:50 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-17 --> | nhánh `feat/uar-at17-db-roles` | AT-17 | `node --test packages/server/test/at17-db-roles.test.mjs` (mỗi cấu hình vai một tiến trình con; vai riêng theo worktree) | 8/8; gỡ phần kiểm mới khỏi lõi ⇒ 4 ca đỏ (chủ bảng, CREATE schema, CREATEDB, vai đăng nhập) | cục bộ, không CI |
| 2026-12-06 <!-- [2026-12-06 08:55 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-08 L-176 --> | nhánh `feat/uar-at08-collision` | AT-08 | `node --test packages/server/test/at08-collision.test.mjs` (ma trận trong tiến trình + mỗi kịch bản cổng / phép kiểm / đường HTTP một tiến trình con) | 6/6; gỡ bản sửa L-176 ⇒ 2 ca đỏ (cổng, phép kiểm) | cục bộ, không CI |
| 2026-12-06 <!-- [2026-12-06 07:20 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-16 --> | nhánh `feat/uar-at16-isolation` | AT-16 | `node --test packages/server/test/at16-isolation.test.mjs` (server con, HTTP keep-alive, vai không đặc quyền riêng theo worktree) | 3/3; đột biến: không đặt lại đơn vị ⇒ 318/400 lẫn; site B dùng pool site A ⇒ 150/300 lẫn; bỏ đơn vị khi giao sự kiện ⇒ đỏ | cục bộ, không CI |
| 2026-12-06 <!-- [2026-12-06 10:55 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-14 L-177 --> | nhánh `feat/uar-at14-disable` | AT-14 | `node --test packages/platform/test/module-disable-matrix.test.mjs` (vai app không đặc quyền, module có schema riêng) | 1/1; bốn đột biến đỏ; trước bản sửa L-178 cả lượt tìm lỗi 42501 | cục bộ, không CI |
| 2026-12-07 <!-- [2026-12-07 01:40 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-09 L-179 --> | nhánh `feat/uar-at09-snapshot` | AT-09 | `node --test packages/server/test/at09-registry-snapshot.test.mjs` (mỗi kịch bản một tiến trình con, `createServer` dev, vai app không đặc quyền) | 2/2; bốn đột biến đỏ; trước bản sửa L-179: snapshot / meta / menu nêu module chưa cài, `core.search` 500 cho mọi người | cục bộ, không CI |
| 2026-12-07 <!-- [2026-12-07 04:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-15 Q-UAR-7 L-180 --> | nhánh `feat/uar-at15-uninstall` | AT-15 | `node --test packages/platform/test/module-ops-retry.test.mjs` + `node --test packages/server/test/at15-uninstalled.test.mjs` (mỗi bước server một tiến trình con, production) | 2/2 + 1/1; năm đột biến đỏ; trước bản sửa L-180 module không `dir` đã gỡ vẫn được nạp | cục bộ, không CI |
