# ADR-0012 — Universal App Runner: `@bizcity/server` lắp từ mảnh có sẵn, lockfile, facade registry chỉ đọc

<!-- [2026-12-05 03:25 PM Johnny Chu - Chu Hoàng Anh] ADR-0012 — UAR-00: app nghiệp vụ chạy trên lõi đã phát hành, không chép lõi, không tự viết bootstrap. ĐỀ XUẤT -->

**Trạng thái:** Đề xuất. Q-UAR-1, Q-UAR-2…6 và Q-UAR-7 (§6, 2026-12-07) **đã chốt** (Q-UAR-2…6: chủ duyệt theo gợi ý 2026-12-05, xem §5.0). Phần còn lại của ADR vẫn là đề xuất cho tới khi có mã và nghiệm thu từng bước. <!-- [2026-12-05 07:16 PM Johnny Chu - Chu Hoàng Anh] UAR-Q -->
**Chuẩn phải khớp:** `bizcity_app@1` (bizcity-platform `schema/spine/app-manifest.schema.json`, `additionalProperties: false`). Muốn thêm khối `runner` thì phải có PR chuẩn ở bizcity-platform **trước**.
**Liên quan:** [docs/uar/](../uar/README.md) · PHASE-004 W3-1…4 · PHASE-005 · 50 (ML-1…4), · 90 (UC) · open-cake PHASE-019 · TE-0 (TE0-6, TE0-7) · R-CORE-2, R-CORE-10, R-PLAT-3, R-PLAT-5, R-PLAT-6.

## 1. Bối cảnh

- Lõi chưa có lối vào chạy app. open-cake (≈1.120 LOC) và open-ketoan (≈1.100 LOC) mỗi app tự lắp Fastify, health, worker, shutdown, nạp module; template lõi tự lắp ≈306 LOC và dò checkout lõi thay vì cài gói ([00](../uar/00-AUDIT-GAP.md)).
- Các mảnh cần cho việc lắp phần lớn đã RELEASED: `runMigrations` (lock + checksum), `planModules`, `installModules`, `assertModuleEnabled`, `decideLoad`, `moduleGate`, `core.meta.*`, L1 diagnostics.
- `installModules` có ba lỗi: ghi sổ trước hook, không chặn module phụ thuộc khi module gốc lỗi, tự rehash ([30 §3](../uar/30-TUONG-THICH-CHUYEN-DOI.md#3-lỗ-hổng-vòng-đời-module-đã-tái-hiện-từ-mã)).
- `config/env.ts` và `db/client.ts` tạo env / pool ngay lúc import, nên app phải đặt `process.env` trước mọi import (open-ketoan dựa vào thứ tự import `ketoan-legacy-nap`).

## 2. Quyết định (đề xuất)

1. **D1 — Không có gói `runner`.** Runner = `@bizcity/server` (S004-W3-1), là lớp lắp ráp phụ thuộc `platform` + `module-sdk`. CLI (`@bizcity/cli`, bin `bizcity`, alias `opensilk`) gọi cùng API. `@bizcity/testing` chỉ dành cho dev. Không thêm gói nào khác.
2. **D2 — Lắp, không viết lại.** Server dùng lại các mảnh RELEASED và **rút lên** từ app (R-CORE-10 đường A) những gì app đã chạy tốt: nạp module có kiểm băm, health, event runtime, thứ tự shutdown (open-ketoan); observability (cả hai app); `freshDb` (open-cake).
3. **D3 — Manifest một nguồn.** Mở rộng `bizcity_app@1` bằng khối tuỳ chọn `runner` (`core`, `distribution`, `modules`, `migrations`, `capabilities`, `profile`). Không có manifest thứ hai.
4. **D4 — Lockfile sinh ra.** `bizcity.lock.json` (`bizcity_app_lock@1`): lõi + integrity, module + `hashModuleDir`, checksum migration, toolchain, băm schema config, băm snapshot registry, digest canonical. Ở production, lệch bất kỳ mục nào thì không ready.
5. **D5 — Start không migrate, không cài.** Migration và cài module là thao tác riêng (`opensilk migrate apply`, `opensilk module install`) chạy bằng vai migration. Start chỉ kiểm (`pendingMigrations`, checksum, `decideLoad`).
6. **D6 — Config trước import.** Tách schema env thuần sang `config/schema.ts`; server kiểm env rồi mới `import()` các phần có side effect. `env` / `pool` cũ giữ nguyên (R-CORE-2).
7. **D7 — Điểm đăng ký Distribution tường minh.** `distribution = { env, migrations.hooks, onRegister }` trong `modules.mjs` thay cho import có side effect. `onRegister` không ghi DB, không gọi mạng, chạy lại được.
8. **D8 — Framework Registry là facade chỉ đọc.** Đặt ở `platform/src/core/registry-index.ts`: adapter đọc các registry sẵn có, snapshot + digest, `freezeRegistry` sau bước đăng ký, `assertNoCollision`, action `core.meta.registry` theo quyền. Không thêm bảng DB, không có registry engine thứ hai.
9. **D9 — Vòng đời module tường minh.** <!-- [2026-12-05 07:10 PM Johnny Chu - Chu Hoàng Anh] UAR-Q — D9 theo #317 --> Luật chọn bước là hàm thuần `decideInstall` có vector (#317, đã có). Cột trạng thái trên `module_registry` **hoãn** (xem Q-UAR-2 §5); số 0021 nay thuộc USERS-CORE — lấy số trống kế tiếp khi cần. Bản cũ: (giữ số 0021). Module phụ thuộc vào module lỗi sẽ thành `blocked`. Ở production, cùng phiên bản mà khác băm thì bị từ chối.
10. **D10 — API công khai: đo trước, siết sau 1.0.** Giữ `"./*"` (R-CORE-2). `api-surface.json` sinh từ import thật của hai app; chụp `.d.ts` nhóm `stable` + `sdk`, diff ở cổng phát hành.

## 3. Hệ quả

- App Distribution còn `main.ts` ≤ 30 dòng cộng mã nghiệp vụ. Route ngoài action (HMAC ingress, octet-stream, phân hệ cũ) đi qua `createServer({ extend })`, vẫn qua context, error và `moduleGate`.
- open-ketoan phải đổi tên các gói cục bộ đang dùng scope `@bizcity/` (`cli`, `kernel`, `ui-kit`, `vn-rulepacks`) trước khi lõi phát hành `@bizcity/cli`.
- `ketoanLegacyHooks` về lại open-ketoan, khai qua `distribution.migrations.hooks`.
- Kế hoạch 0.8.0 chuyển `fastify` / `kysely` / `zod` / `pg` thành peerDependencies (PHASE-004 · 50 §4). Việc này **cùng chiều** với UAR: lockfile ghi bản do app cấp, và server kiểm một bản duy nhất trong tiến trình.
- Không phụ thuộc mới ngoài những thứ lõi đã có (fastify, pg, zod, kysely, OpenTelemetry). Nếu cần `@fastify/cors` / swagger trong server thì ghi lý do ở đây trước (R-PLAT-5). open-ketoan đang dùng cả hai.

## 4. Câu hỏi cho chủ

| Mã | Câu hỏi | Đề xuất |
|---|---|---|
| Q-UAR-1 | Tài liệu UAR viết tiếng Việt hay tiếng Anh? | **Chủ chốt 2026-12-05** <!-- [2026-12-05 03:50 PM Johnny Chu - Chu Hoàng Anh] Q-UAR-1 — chủ chốt --> : tài liệu (audit, kế hoạch, hợp đồng, ADR) **tiếng Việt**; chữ phát hành (CHANGELOG, release note, README gói, hướng dẫn công khai, thông báo lỗi người dùng) **tiếng Anh** theo chuẩn i18n đã có |

## 5. Q-UAR-2…6 — gợi ý và vấn đề cụ thể để chủ duyệt

### 5.0. Quyết định của chủ (2026-12-05)

<!-- [2026-12-05 07:16 PM Johnny Chu - Chu Hoàng Anh] UAR-Q — chủ duyệt: "ok 5 câu hỏi Q-UAR theo gợi ý" (2026-12-05). -->

Chủ duyệt **cả năm câu theo gợi ý** bên dưới:

| Câu | Chốt | Việc kéo theo | Nơi làm |
|---|---|---|---|
| Q-UAR-2 | Hoãn cột trạng thái trên `module_registry` tới UAR-04 | `@bizcity/testing` có `assertHookIdempotent` (AT-15); không migration lõi ở R1 / R2 | open-silk, lane R |
| Q-UAR-3 | Khối `runner` tuỳ chọn trong `bizcity_app@1`; lockfile là chuẩn riêng `bizcity_app_lock@1` | PR chuẩn **bizcity-platform #69** (schema, vector, tài liệu chuẩn), làm trước khi dùng `runner` trong manifest. Mã lockfile đã merge (#329) | bizcity-platform |
| Q-UAR-4 | `@bizcity/server` phát hành trong bản 0.8 beta kế tiếp, nhãn *experimental*; không mở dãy 0.9 song song | lane R chọn số bản; cập nhật bảng phát hành ở `docs/uar/40` §4 | open-silk, lane R |
| Q-UAR-5 | Gói `@bizcity/cli`, lệnh `bizcity`, alias `opensilk` (một tệp bin) | khung CLI ở UAR-03 | open-silk, lane R |
| Q-UAR-6 | Rút mảnh open-ketoan lên lõi theo đợt: R1b (chạy sự kiện, thứ tự đóng, observability), R2 (health có bất biến của app, nạp module SDK, `module-lifecycle` riêng); add-in và phân hệ kế toán **không** rút | bàn giao ghi chú cho open-ketoan theo LANES §5; open-silk không sửa repo app | open-silk + ghi chú bàn giao |

Phần gợi ý và vấn đề cụ thể giữ nguyên bên dưới làm lý do.

<!-- [2026-12-05 07:10 PM Johnny Chu - Chu Hoàng Anh] UAR-Q — chủ yêu cầu 2026-12-05: đưa gợi ý + vấn đề cụ thể cho Q-UAR-2…6 -->

Mỗi câu: **gợi ý** (một phương án, có lý do) · **vấn đề cụ thể** (sự thật trong mã / repo khiến phải quyết) · **nếu duyệt thì làm gì** · **nếu không**.

### Q-UAR-2 — Cột trạng thái trên `module_registry`?

- **Gợi ý: HOÃN cột tới UAR-04** (nhật ký thao tác cho Open-Setup); R1 / R2 không thêm migration lõi.
- **Vấn đề cụ thể:**
  1. L-UAR-1 đã sửa ở #317 **không cần cột**: hook chạy trước, ghi sổ sau. Ca còn hở: tiến trình chết *giữa* lúc hook xong và lúc ghi sổ ⇒ lần sau hook chạy lại. Chấp nhận được **chỉ khi mọi hook idempotent** — PHASE-005 · 50 đã yêu cầu nhưng **chưa có máy kiểm**.
  2. Số migration 0021 mà tài liệu UAR định giữ đã thuộc USERS-CORE (main, 2026-12-05).
  3. Cột chỉ thật sự cần khi có người đọc trạng thái trung gian (`installing`, `failed`, `recovery_required`): màn Phân hệ, Open-Setup. Hôm nay chưa ai đọc.
- **Nếu duyệt:** `@bizcity/testing` (UAR-03) có `assertHookIdempotent(module)`: chạy `onInstall` hai lần trên CSDL thử, so trạng thái; thêm vào ma trận nghiệm thu AT-15. Cột + số migration khi UAR-04 bắt đầu.
- **Nếu không (thêm cột ngay):** giữ số migration trống kế tiếp, thêm `status`, `target_version`, `last_error`; `decideModuleOp` thay `decideInstall`; chi phí ≈ 1 ngày lane R + ma trận app (open-ketoan có bảng `module_registry` riêng?) phải đo.

### Q-UAR-3 — Khối `runner` ở `bizcity_app@1` hay chuẩn mới?

- **Gợi ý: thêm thuộc tính TUỲ CHỌN `runner` vào `bizcity_app@1` (bản nhỏ)** + một chuẩn mới riêng cho lockfile `bizcity_app_lock@1` (tệp sinh ra, khác vai).
- **Vấn đề cụ thể:**
  1. `bizcity-platform/schema/spine/app-manifest.schema.json:8` đặt `additionalProperties: false` ⇒ hôm nay open-cake / open-ketoan **không thể** khai `runner` mà vẫn qua `standard-check`.
  2. Chuẩn mới `bizcity_runner@1` = tệp thứ hai cùng nói "app này là gì" ⇒ trái nguyên tắc một nguồn (đặc tả §4.1).
  3. `version` đã có trong `bizcity_app@1`; `runner.core` là khoảng semver lõi — không trùng nghĩa.
- **Nếu duyệt:** PR ở bizcity-platform (schema + vector good / bad + `standard-check`), rồi open-silk khai mẫu ở `templates/minimal-app`. Không đụng manifest của app tới khi app chuyển (R-FLOW).
- **Nếu không:** chuẩn riêng `bizcity_runner@1` + tệp `bizcity.runner.json`; Composer đọc hai tệp, kiểm `id` khớp nhau.

### Q-UAR-4 — `@bizcity/server` phát hành ở dãy nào?

- **Gợi ý (đổi so với đề xuất cũ): phát hành trong bản 0.8 beta kế tiếp, gắn nhãn *experimental*** — không mở dãy 0.9 song song.
- **Vấn đề cụ thể:**
  1. **R-CORE-1 (một số phiên bản cho mọi gói)**: #319 đã phải đặt `@bizcity/server` = `0.8.0-beta.2` để qua `kiem-khung`. Dãy 0.9 alpha song song = hai nhánh phát hành, cherry-pick mỗi bản vá ⇒ đúng thứ lane R đang tránh.
  2. PHASE-004 · 50 §5 ghi W3 *"không thuộc 0.8 (tách xong không cần)"* — nghĩa là **không chặn** 0.8, không cấm có mặt.
  3. Server chỉ **thêm** gói, không đổi API gói khác ⇒ không phá app đang ghim 0.7.x / 0.8.
- **Nếu duyệt:** lane R đưa `@bizcity/server` vào `v0.8.0-beta.3` (cùng đợt xoá legacy đã định) với README "experimental, API may change before 0.9.0"; API ổn định + CLI ở 0.9.0. Sửa docs/uar/40 §4.
- **Nếu không:** nhánh `release/0.9` từ main, 0.8 lên nhánh bảo trì; lane R gánh cherry-pick.

### Q-UAR-5 — Tên lệnh CLI?

- **Gợi ý: gói `@bizcity/cli`, lệnh chính `bizcity`, alias `opensilk`** (cùng một tệp bin).
- **Vấn đề cụ thể:**
  1. **open-ketoan đã có gói cục bộ `@bizcity/cli` với bin `bizcity`** (`packages/cli/package.json`). Lõi phát hành `@bizcity/cli` ⇒ trùng tên gói **và** trùng lệnh trong cùng app ⇒ npm workspace của open-ketoan chọn bản cục bộ, lệnh lõi không chạy được.
  2. Tài liệu lõi (PHASE-005 · 50 §5, AGENTS R-CORE-10 `bizcity doctor --tim`, `bizcity dev link-core`) đã viết `bizcity`.
  3. Thương hiệu công khai là Open Silk ⇒ `opensilk` dễ nhận cho dev mới.
- **Nếu duyệt:** bàn giao open-ketoan (R-FLOW): đổi gói cục bộ thành `@ketoan/cli`, lệnh `ketoan` (hoặc giữ lệnh làm subcommand `bizcity ketoan …` sau này). Lõi chỉ phát hành CLI **sau** khi open-ketoan đổi xong.
- **Nếu không (`opensilk` chính):** sửa các tài liệu trên; tránh được va chạm lệnh nhưng **vẫn** trùng tên gói ⇒ open-ketoan vẫn phải đổi.

### Q-UAR-6 — Mảnh nào của open-ketoan rút lên lõi, khi nào?

- **Gợi ý (theo đợt, R-CORE-10 đường A):**

| Mảnh | Ở open-ketoan | Lõi đã có | Đợt | Lý do |
|---|---|---|---|---|
| Chạy sự kiện (outbox dispatcher, clock, SKIP LOCKED) | `main.ts` gọi `startEventRuntime` | **có** `core/events.ts:453 startEventRuntime` | **R1b ngay** | server chỉ cần gọi ở bước Activate + dừng ở close — không rút mã |
| Thứ tự đóng (stopEvents → close → tracing → closeDb) | `main.ts` L46-55 | rời rạc | R1b | gộp vào `close()` của server |
| Observability (log request-done, metric, span) | `core/observability.ts` (81) | primitive có, plugin không | R1b | open-cake có bản trùng (114) — hai app ⇒ đủ R-PLAT-3 |
| Health L1 có bất biến của app | `system.routes.ts` :116/:127 | server có route; app cần **khai check riêng** | R2 | thêm `registerReadinessCheck` để open-ketoan gắn "trigger sổ có mặt" |
| Nạp module SDK ở `/api/v1/m/<key>` | `sdk-modules.ts`, `module-manifest.ts` | `mountActions` + `decideLoad` | R2 | cần chốt đường route chung trước (đổi đường = phá client) |
| Add-in `/api/v1/addins/<id>`, phân hệ `CORE_ROUTES` | `addins.ts`, `phan-he/index.ts` | — | **không rút** (đường C) | mô hình riêng của kế toán; đi qua `extend` |
| `module-lifecycle.ts` riêng (129) | app | lõi đã sửa (#317) | R2 | đối chiếu hành vi, open-ketoan xoá bản riêng khi lên lõi có #317 |

- **Vấn đề cụ thể:** open-ketoan đang ở lõi **0.7.8 + zod 3** (LOI-0.8 đang làm) ⇒ chưa dùng được `@bizcity/server` (zod 4). Mọi mảnh rút lên chỉ có ích cho open-ketoan **sau** LOI-0.8.
- **Nếu duyệt:** R1b (đợt kế) = worker + close + observability vào server; bàn giao cho open-ketoan danh sách tệp xoá được sau LOI-0.8.
- **Nếu không:** server chỉ lắp HTTP; app tự bật worker như hôm nay.

## 6. Q-UAR-7 — Gỡ module (uninstall) cho UAR-AT-15 — **đã duyệt (2026-12-07)**

<!-- [2026-12-07 02:40 AM Johnny Chu - Chu Hoàng Anh] UAR-Q7 — chủ duyệt: "duyệt Q-UAR-7" (2026-12-07). -->

**Chủ duyệt theo gợi ý** (gỡ mềm, không migration lõi; câu phụ theo gợi ý: gỡ **không** đòi mọi đơn vị tắt trước — kết quả nêu số đơn vị đang bật). Việc kéo theo: một PR lane R (`uninstallModules`, `onUninstall`, bước `reinstall`, sửa lỗ hổng `dir`) + test `module-ops-retry` ⇒ AT-15.

<!-- [2026-12-07 02:10 AM Johnny Chu - Chu Hoàng Anh] UAR-Q7 — chủ chọn 2026-12-07: "làm AT-09 trước, viết đề xuất gỡ module cho AT-15 để duyệt trước khi viết mã". -->

AT-15 ([50](../uar/50-NGHIEM-THU.md)) đòi "enable / disable / uninstall thử lại an toàn; purge cấm". Lõi hôm nay **không có** thao tác gỡ; bộ lệnh CLI ([20 §9](../uar/20-HOP-DONG.md#9-lệnh-cli-s005-ml-3--một-bộ-thao-tác-cho-cli--api--mcp)) cũng không có `uninstall`.

- **Gợi ý: GỠ MỀM, không migration lõi.** `uninstallModules(keys, { by })` — thao tác riêng như `installModules` (chạy bằng vai migration, không chạy lúc start):
  1. **Chặn** nếu module đang cài khác `requires` nó ⇒ `UAR_MODULE_BLOCKED`, nêu tên (cùng luật `setModuleEnabled` khi tắt).
  2. Gọi hook mới `onUninstall(ctx)` (tuỳ chọn, phải idempotent — kiểm bằng `assertHookIdempotent`) **trước** khi ghi sổ (cùng thứ tự L-UAR-1): hook ném ⇒ sổ giữ nguyên, lần sau chạy lại.
  3. Ghi sổ: `module_registry.status = 'disabled'` + mục `history` `{ action: 'uninstall' }`. Không xoá dòng (giữ lịch sử), **không DROP** schema `mod_<khoá>`, bảng, dữ liệu, vai.
  4. Lần start sau: server không nạp module (`decideLoad` đã bỏ qua `status ≠ 'active'`) ⇒ L-179 (AT-09) làm mọi mặt ẩn nó. Gỡ lần hai ⇒ không làm gì (`unchanged`).
  5. Cài lại = `installModules` như cũ: dòng có sẵn với `status = 'disabled'` ⇒ bước mới `reinstall` (về `active`, chạy `onInstall` lại — vì vậy hook phải idempotent). Dữ liệu cũ còn nguyên.
  6. **`purge` không có** ở lõi, CLI, API, MCP (đúng 20 §9). AT-15 kiểm "purge cấm" bằng: không có thao tác / action / lệnh nào xoá schema module; gỡ xong dữ liệu còn đếm được.
- **Vấn đề cụ thể (sự thật trong mã):**
  1. Cột `module_registry.status` **đã có** từ migration nền (`0001_platform_nen_tang.sql`, CHECK `installed | active | disabled`, mặc định `active`) và `decideLoad` đã bỏ qua module không `active`. Q-UAR-2 (hoãn cột) viết khi chưa đối chiếu điều này — gỡ mềm dùng được ngay, không cần số migration.
  2. **Lỗ hổng sẵn có:** `@bizcity/server` chỉ gọi `decideLoad` khi module khai `dir`; module không khai `dir` được nạp dù `status = 'disabled'`. Phải sửa cùng lúc (sẽ là một dòng LOI-DA-GAP).
  3. `installModules` hôm nay coi dòng có sẵn là `unchanged` / `upgrade` / `rehash` theo phiên bản + băm, không nhìn `status` ⇒ cần bước `reinstall` trong `decideInstall` (hàm thuần, thêm vector).
  4. Màn Phân hệ (`core.module.list`) đã trả `registryStatus` ⇒ giao diện thấy "đã gỡ" mà không đổi hợp đồng.
- **Nếu duyệt:** một PR lane R: `uninstallModules` + `onUninstall` + bước `reinstall` + sửa lỗ hổng `dir`; CLI ghi thêm `module uninstall` vào 20 §9 (CLI chưa có mã — chỉ hợp đồng); test `module-ops-retry` (gỡ hai lần, hook ném rồi chạy lại, cài lại thấy dữ liệu cũ, bị chặn khi có module cần nó, không đường purge) ⇒ AT-15 VERIFIED (điểm 45,7 → 48,2 nếu AT-09 đã merge).
- **Nếu không:** viết lại AT-15 chỉ còn install / enable / disable thử lại an toàn + không có purge; gỡ chuyển sang UAR-04.
- **Câu hỏi phụ cho chủ:** gỡ có cần **mọi đơn vị đã tắt** module trước không? Gợi ý: **không** (mặc định cho phép, báo khi sai — R-GATE-9): báo trong kết quả số đơn vị đang bật; gỡ là quyết định của bản cài.
