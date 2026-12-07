<!-- [2026-12-03 09:09 PM Johnny Chu - Chu Hoàng Anh] TE-0 (Trust Engine) — kiểm kê hiện trạng trước khi viết mã (đặc tả Trust Engine §0, §3; DX/AX P0-A). Chủ chốt 2026-12-03: lane I làm TE-1 xuyên suốt, báo ở LANES §9.4. -->
# Trust Engine — TE-0: kiểm kê hiện trạng (2026-12-03)

**Người đọc:** chủ và ba lane (R, T, I) — trước khi giao từng gói việc Trust Engine.

Nguồn yêu cầu: đặc tả *OpenSilk Trust Engine* (Trust Foundation · Compatibility · DB Doctor · Safe Migration · SelfCheck · SelfFix · Engineering Memory) và đặc tả đồng hành *DX/AX Foundation*, cả hai ngày 2026-12-03, do chủ cung cấp (chưa commit vào repo). Mọi tên API, CLI, ngưỡng trong hai đặc tả là **đề xuất**; bảng này ghi cái **đang có thật**.

**Mốc đo:** `main` @ `60c6886`. Bản phát hành mới nhất `v0.7.8` (2026-12-02) nằm trên nhánh bảo trì: `git describe origin/main` = `v0.7.4-335-…` ⇒ "đã phát hành" và "có trên main" là hai trục khác nhau. `package.json` trên main ghi `0.7.4`. CI GitHub **không chạy** (PROGRESS: tài khoản bị khoá thanh toán) ⇒ mọi kiểm ở đây là **kiểm cục bộ**, không phải kiểm độc lập (TE-AT-39).

Trạng thái: `RELEASED` (có trong `v0.7.8`) · `MAIN_ONLY` · `PARTIAL` · `PLANNED` (chỉ có trong tài liệu) · `ABSENT`.

## 1. Bảng năng lực

| Khối Trust Engine | Đang có (đường dẫn) | Trạng thái | Test | Thiếu so với đặc tả | Lane |
|---|---|---|---|---|---|
| **SelfCheck Registry** | `system/diagnostics.ts`: `registerDiagnostics`, `runDiagnostics` (mỗi kiểm một giao dịch READ ONLY), tầng L1 / L3 / L5, `remedy` có cấu trúc (`bizcity_remedy@1`), lưu JSONL `chan-doan`, chạy đêm | RELEASED · PARTIAL | **không có** test cho `runDiagnostics` / `PLATFORM_DIAGNOSTICS` (trước TE-1) | (a) `registerDiagnostics` **thay im lặng** khi trùng mã; (b) lỗi *chạy* phép kiểm bị ghi thành `error` như lỗi dữ liệu (§5.3 đòi tách); (c) không có owner / version / budget / mutability trên phép kiểm; (d) trạng thái chỉ `pass / empty / info / warn / error` — chưa có SKIPPED / UNKNOWN / BLOCKED / N/A; (e) route `/api/v1/system/health*`, `/system/diagnostics` chỉ có trong chú thích | R/T (tệp chung) |
| Phép kiểm repo (gate) | `tools/kiem-khung · kiem-tien · kiem-lien-ket · kiem-bao-mat · kiem-ranh-gioi · kiem-mo-hinh` trong `pnpm test`; `kiem-css · kiem-man · kiem-loi-da-gap` qua tệp test; `kiem-dem` chỉ test trên repo giả | RELEASED / MAIN_ONLY | có | mỗi công cụ một khuôn kết quả riêng — chưa có phong bì kết quả chung (§5.3) | R (tools) · I |
| **DB Doctor** | `tools/kiem-luoc-do.mjs` (so lõi ↔ app: cột, kiểu, NULL, ràng buộc, tên trigger, cờ RLS); `tools/dien-tap/do-bat-bien.mjs` S-1 (dấu vân cột · ràng buộc · chỉ mục · trigger · hàm · view) | RELEASED · PARTIAL | `dien-tap*.test.mjs`; **không** test cho `kiem-luoc-do` | `kiem-luoc-do`: tên CSDL **cố định** + `DROP DATABASE` không chặn tên; không so default / chỉ mục / policy / grant / thân trigger; không trong `pnpm test`. Chưa có DB-03 ownership, DB-06 policy body, DB-08…10 thống kê | R |
| **Safe Migration** | `db/migrate.ts`: nhiều nguồn, chặn trùng số / tên, khoá `pg_advisory_lock`, mỗi tệp một giao dịch, hook `coveredBy · deferred · runLast`; `db/site-migrate.ts` sao lưu từng site trước khi nâng; `tools/dien-tap/dien-tap.mjs` diễn tập B1…B4 (nâng · chạy lại · khôi phục · nâng lại, so dấu vân) | RELEASED · PARTIAL | `migrate.test.mjs` (13), `dien-tap*.test.mjs` | **không có checksum** (sửa tệp đã áp ⇒ bỏ qua im lặng) — **TE-1 đã thêm**; không dry-run; không test khoá đồng thời; không trạng thái máy nâng cấp (DISCOVER…VERIFIED) | R |
| Sao lưu / khôi phục | `db/site-backup.ts`: `backupSite` (`pg_dump -Fc` + `pg_restore --list`), `restoreSite` (khôi phục vào CSDL tạm rồi đổi tên), `deleteSite` đòi bản sao < 24 h | RELEASED | **không có** test cho backup / restore / migrateSites | diễn tập khôi phục có đối soát (DB-12, TE-AT-24) | R |
| **Compatibility Engine** | `tools/ma-tran-app.mjs` (open-ketoan, open-cake: tên import ↔ export, tsc so mốc, `--chay-that` chạy vitest); `tools/dien-tap/do-api.mjs` (so hành vi API hai phiên bản); `tools/doi-nguon/` (codemod + đo trôi) | RELEASED · PARTIAL | `doi-nguon.test.mjs`; **không** test cho `ma-tran-app` | chưa C03…C12 ở dạng ma trận; không CSDL chuẩn (golden DB) đóng băng theo phiên bản; không trong `pnpm test` | R |
| **Stable Extension Surface** | `@bizcity/module-sdk` mặt tiền chọn lọc + `API.md` (§3 "ổn định", ADR-0015); `web-shell/slots.lock.json` (khe chỉ được thêm, có test); các `define* / register*` từ chối trùng (trừ `providePort`, `registerSearchSource`, `registerDiagnostics` — **thay**) | RELEASED · PARTIAL | `slots.test.mjs`, test từng registry | `@bizcity/platform` xuất **mọi tệp** (`"./*"`) — chưa có ranh giới public / internal; không thẻ `@public / @internal / @experimental`; không ảnh chụp API để so khi phát hành (M7 ☐) | T (+R phát hành) |
| Vòng đời module | `core/module-lifecycle.ts`, `module-plan.ts`: cài / nâng (thứ tự phụ thuộc, semver, vòng), bật / tắt (tắt **giữ dữ liệu**, chặn khi còn module phụ thuộc), `decideLoad` theo hash | RELEASED · PARTIAL | `module-lifecycle.test.mjs`, `module-sdk.test.mjs` | gỡ cài / purge chưa có; CLI `bizcity` (ML-3) ☐; `@bizcity/testing` (ML-4) ☐ | R/T |
| **Diagnose (Inspector)** | `inspect/**`: span + SQL chuẩn hoá trong vòng đệm, trùng / N+1 / chậm, gói truy vết có quét PII; thanh Bàn soi ở web-shell | RELEASED | `inspect*.test.mjs` (7), web-shell 3 tệp | chưa nối phát hiện ↔ sổ lỗi / phép kiểm (§9.1) | I |
| **SelfFix / Repair Registry** | không có. Gần nhất: `remedy` (bước chữ cho người) | ABSENT | — | toàn bộ §9: recipe, mức rủi ro F0…F4, kế hoạch bất biến, kiểm lại độc lập | I (TE-1, theo chủ) |
| **Engineering Memory** | `docs/LOI-DA-GAP.md` (113 dòng, cột Loại `<GỐC> · P<n>`), `tools/kiem-loi-da-gap.mjs` (khuôn, mức M1…M5, sổ nợ) | MAIN_ONLY | `kiem-loi-da-gap.test.mjs` | chưa có bản ghi có cấu trúc / tìm kiếm — **TE-1 đã thêm**; chưa có "kiểm lại theo phiên bản" | I |
| **Trust Scoreboard** | `docs/scoreboard/`: ERP (20 khối × 3 app, thang 0…4), DX (30 thao tác, D0…D3); chứng cứ là chuỗi chữ | RELEASED · PARTIAL | `--check` (không kiểm chứng cứ có thật) | Trust-100 chưa có; chưa có độ phủ / blocker / bằng chứng máy sinh | R (scoreboard) · I |
| Lỗi / remedy | `contracts/src/errors.ts`: `ERROR_CATALOG` 15 mã (http, category, retryable, owner, message, hint), ~146 lý do, `registerErrorRemedies` | RELEASED | không test trực tiếp catalog | — (dùng lại, không lập catalog thứ hai) | T |
| CLI | không có (`bizcity site …` chỉ có trong chú thích) | PLANNED | — | toàn bộ §12.2 | R |
| DX P0 (một yêu cầu → app chạy) | PR #275 `examples/personal-assets/` (preview không CSDL, duyệt có băm, dev chặn khi chưa duyệt, migration thêm cột, health/ready) | PR mở | trong PR | — | phiên khác (DX-P0) |

## 2. Phát hiện cần giao việc (chưa sửa trong đợt 1)

| Mã | Điều thấy | Vì sao quan trọng | Đề xuất | Lane |
|---|---|---|---|---|
| TE0-1 | `registerDiagnostics` cùng mã ⇒ **thay** im lặng | app ghi đè phép kiểm lõi mà không ai biết (§2.1 "không override im lặng") | trùng mã khác đối tượng ⇒ ném lỗi, trừ khi khai `replaces` có lý do | R/T — ☑ **đợt 2** <!-- [2026-12-03 10:35 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 2 --> (không ném — `buildApp` nạp lại mỗi test; ghi lại + cảnh báo + `DIAGNOSTIC_OVERRIDES`, L-152) |
| TE0-2 | Phép kiểm không chạy được ⇒ `level: 'error'`, `count: 1` | báo CSDL hỏng khi thật ra mất kết nối / thiếu quyền (TE-AT-14) | thêm trường `ran: false` + mức `unknown` / `blocked`, màn và báo cáo tách riêng | R/T — ☑ **đợt 2** (`ran`, `status`, `reason`, `notRun`; L-139) |
| TE0-3 | `kiem-luoc-do` dùng tên CSDL cố định, `DROP DATABASE` không chặn tên | chạy song song / trỏ nhầm URL là xoá CSDL khác (§6.4) | tên theo worktree như `_csdl.mjs`, chỉ nhận tên có hậu tố thử | R — ☑ **đợt 3** <!-- [2026-12-03 10:54 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 3 --> (tên `oc_luoc_do_*_<worktree>_test`, chặn mọi tên khác) |
| TE0-4 | `ma-tran-app`, `kiem-luoc-do`, `kiem-dem` (repo thật) không trong `pnpm test` | không chặn được hồi quy tương thích / lược đồ | đưa vào `pnpm test` hoặc lệnh phát hành bắt buộc | R — ◐ **đợt 3**: `kiem-luoc-do` có test trong `pnpm test` (app mẫu, `--hooks none`); chạy trên repo app thật vẫn là lệnh tay; ◐ **đợt 6** <!-- [2026-12-04 09:14 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 6 -->: `ma-tran-app` chạy trong lượt đo Trust (`T04.matrix`, L-158); `kiem-dem` chưa |
| TE0-5 | Không test sao lưu / khôi phục / `migrateSites` | khôi phục chưa từng được chứng minh (hard blocker §11.4 ở cổng production) | ca diễn tập trên Postgres thật, đối soát sau khôi phục | R — ☑ **đợt 4** <!-- [2026-12-04 09:34 AM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 4 --> (`dien-tap-khoi-phuc.test.mjs`; `migrateSites` chưa; lược đồ điều khiển vẫn ở app — L-154) |
| TE0-6 | `@bizcity/platform` xuất mọi tệp | không có "bề mặt ổn định" để giữ khi thay ruột lõi (§4) | danh sách public + ảnh chụp chữ ký, so khi phát hành | T |
| TE0-7 | Route health / diagnostics chỉ trong chú thích | không có đường đọc kết quả tự kiểm từ ngoài | gắn route qua `defineAction` (đọc, quyền `conformance:read`) | R |

## 3. Đợt 1 của TE-1 (lane I, chủ chốt 2026-12-03)

| Việc | Mã đặc tả | Kết quả |
|---|---|---|
| Checksum migration: sửa tệp đã áp ⇒ dừng trước khi áp gì; CRLF/LF không tính; lối ra duy nhất là hook `acceptChecksumChange` có lý do; dòng cũ ghi lần đầu | DB-11, TE-AT-23 | `db/migrate.ts` (`migrationChecksum`, `checkMigrationChecksums`), cột `schema_migrations.checksum`; `migrate.test.mjs` 15 / 15 |
| Phép kiểm `MIGRATION_CHECKSUM` (L1, chỉ đọc) trong sổ chẩn đoán sẵn có — không lập registry mới | §5, DB-11 | `system/diagnostics.ts`; test chạy qua `runDiagnostics` thật |
| Engineering Memory có cấu trúc SINH từ sổ: mã có tiền tố phạm vi, vòng đời suy từ bằng chứng (VERIFIED chỉ khi có test / máy kiểm), tìm tất định | §10, TE-AT-29, TE-AT-30 | `tools/kiem-loi-da-gap.mjs --json` / `--tim`; `kiem-loi-da-gap.test.mjs` 7 / 7 |

## 4. Đợt 2 của TE-1 — vòng SelfCheck → kế hoạch → sửa F1 → kiểm lại độc lập <!-- [2026-12-03 10:35 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 2 -->

| Việc | Mã đặc tả | Kết quả |
|---|---|---|
| Trạng thái chung của kết quả kiểm: `ran` + `status` (PASS · FAIL · WARN · NOT_APPLICABLE · UNKNOWN · BLOCKED · SKIPPED), `reason` chỉ ghi mã, báo cáo có `notRun`; `level` giữ nguyên để cổng khoá sổ không đổi hành vi | §5.3, TE-AT-14 | `system/diagnostics.ts` (`CheckStatus`, `checkStatus`); L-139 |
| Ghi đè phép kiểm không còn im lặng: `replaces`, `diagnosticOverrides()`, phép kiểm L1 `DIAGNOSTIC_OVERRIDES` | §2.1 | L-152 |
| Phép kiểm L1 `MODULES_CACHE_FRESH`: đệm "phân hệ tắt" lệch `tenant_modules` (lớp lỗi L-11 / L-119) — chỉ đọc đệm, không nạp | §5, F1 | `core/module-registry.ts` `peekDisabledModules` |
| Sổ recipe sửa (EXPERIMENTAL, chờ ADR): F0 chỉ chẩn đoán · F1 tự động chỉ với dữ liệu sinh ra · F2 / F3 chỉ lập kế hoạch (luồng duyệt chưa có) · F4 không khai được; kế hoạch cố định (băm, hạn 15 phút); lúc áp kiểm lại băm · hạn · phiên bản recipe · quyền · lỗi còn y như lúc lập (chống TOCTOU); áp một lần, không thử lại; kiểm lại ĐỘC LẬP bằng chính phép kiểm ⇒ VERIFIED / FAILED; áp chồng cùng lúc ⇒ BLOCKED | §9, TE-AT-15…19 | `inspect/repair.ts`, `inspect/repair-recipes.ts` (recipe đầu `core.modules.refresh-disabled-cache`, gắn bài học `core.L-11`, `core.L-119`); `inspect-repair.test.mjs` 4 / 4 trên Postgres thật |

Còn thiếu ở đợt 2 (ghi để không báo dư): kế hoạch và kết quả sửa **chưa lưu bền** (chỉ trả về — chưa audit); chưa có action REST / MCP cho `plan` / `apply`; khoá chống áp chồng chỉ trong một tiến trình (đệm cũng chỉ trong một tiến trình, nên đủ cho recipe này, chưa đủ cho recipe ghi CSDL).

## 5. Đợt 3 của TE-1 — DB Doctor: lược đồ theo từng mục <!-- [2026-12-03 10:54 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 3 -->

| Việc | Mã đặc tả | Kết quả |
|---|---|---|
| Ảnh chụp lược đồ theo từng mục (cột kèm kiểu / mặc định, ràng buộc, chỉ mục, trigger, chính sách RLS, cờ RLS / FORCE, view) bằng định nghĩa chuẩn hoá của Postgres; so hai ảnh: chỉ có ở A · chỉ có ở B · cùng tên khác định nghĩa; dấu vân cả ảnh và từng mục | DB-01, DB-02, TE-AT-08 | `db/schema-snapshot.ts`; `schema-snapshot.test.mjs` trên Postgres thật |
| `kiem-luoc-do` dùng ảnh chụp đó: khác có chủ ý khớp theo dấu vân định nghĩa (§6.4), CSDL thứ ba "lõi trừ migration app hoãn" tách việc còn hoãn khỏi lệch thật, `--json`, `--hooks ketoan\|none`, tên CSDL theo worktree (TE0-3) | DB-02, TE0-3, TE0-4 | `tools/kiem-luoc-do.mjs`; `kiem-luoc-do.test.mjs` 2 / 2 |
| Chạy thật trên open-ketoan origin/main: 42 bảng lõi · 665 mục · 9 khác có chủ ý · **0 lạ** · 308 mục / 16 bảng chờ (migration app hoãn). Lần đầu bắt được 1 khác chưa ghi (`setting_values_scope_type_check`, có chủ ý theo PHASE-004 Q-P4-4) — công cụ cũ chưa từng thấy | DB-02 | L-153 |

Còn thiếu ở đợt 3: diễn tập sao lưu / khôi phục (TE0-5) **chưa làm** — chuyển sang đợt 4; ảnh chụp chưa có quyền (grant) và thân hàm; chưa có thống kê dùng chỉ mục (DB-08).

## 6. Đợt 4 của TE-1 — diễn tập sao lưu → khôi phục <!-- [2026-12-04 09:34 AM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 4 -->

| Việc | Mã đặc tả | Kết quả |
|---|---|---|
| Diễn tập trên Postgres thật: `backupSite` (pg_dump thật, tự kiểm) → đổi dữ liệu (xoá / sửa / thêm dòng) và lược đồ (thêm cột, bỏ chỉ mục) → `restoreSite` → đối soát: dữ liệu và ảnh chụp lược đồ (§5) trùng bản trước sao lưu từng mục; database cũ giữ đúng trạng thái đã đổi (lùi được); registry ghi `restored_from` / `previous_db`, site về `active` | TE0-5, §11.4, DB-10 | `dien-tap-khoi-phuc.test.mjs` 1 / 1 (≈ 11 giây) |
| Ca hỏng: tệp sao lưu bị cắt ⇒ từ chối; site giữ nguyên database, dữ liệu và lược đồ đang có; không để lại database tạm | §6.4 | cùng test |
| pg_dump / pg_restore chạy trong container máy thử (`setPgToolsForTest`); không có container ⇒ SKIP (đã kiểm), không phải PASS | — | `TEST_PG_CONTAINER` (mặc định `oc-test-pg-i`) |

Còn thiếu ở đợt 4: lõi chưa có lược đồ điều khiển của mình (test dùng tệp tối thiểu trích từ open-ketoan — **L-154**, lane R); `migrateSites` chưa có test; chưa đo thời gian khôi phục với dữ liệu lớn (RTO); máy chạy lệnh sao lưu thật cần pg_dump cùng bản với máy chủ.

## 7. Đợt 5 của TE-1 — Trust Foundation Scoreboard máy sinh <!-- [2026-12-04 06:52 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 5 -->

| Việc | Mã đặc tả | Kết quả |
|---|---|---|
| Thước đo Trust-100 `docs/trust/trust-rubric.json` (0.1-draft, trọng số chờ ADR): 9 trụ cột T01…T09, mỗi phép kiểm có phạm vi · bắt buộc · trọng số · bằng chứng (tệp test / tên ca / lệnh máy kiểm); trụ cột chưa có bằng chứng khai `missing` kèm lý do | §11.2, §11.3 | 26 phép kiểm lõi + 4 phép kiểm app personal-assets, đều dùng lại test / máy kiểm sẵn có |
| Bộ sinh `tools/trust-scoreboard.mjs`: `--run` CHẠY bằng chứng (TAP từng ca, sha256 từng tệp, commit); điểm bảo thủ, độ phủ, blocker, "tạm"; bằng chứng cũ (tệp đổi sau lần đo) ⇒ UNKNOWN; trụ cột trống ⇒ phép kiểm ảo UNKNOWN; N/A cần lý do; mỗi phạm vi tính riêng; `--check` bắt sửa tay | §11.3, §11.4 | `trust-scoreboard.test.mjs` 5 / 5 |
| Lần đo đầu (Postgres thật): lõi **87,0 / 100 · độ phủ 87 % · 3 blocker · TẠM**; app personal-assets **32,0 / 100 · độ phủ 32 % · 6 blocker · TẠM** | §11.5 | `docs/trust/TRUST-SCOREBOARD.md`, `docs/trust/trust-evidence.json` |

Đọc kết quả: lõi mất điểm đúng ở ba chỗ CHƯA CÓ bằng chứng (bề mặt công khai TE0-6, DB Lean-100, ma trận tương thích với app thật TE0-4) — không phải test trượt. App personal-assets có bằng chứng ở T01 · T05 · T07; sáu trụ cột còn lại chưa có phép kiểm cho phạm vi app nên tính UNKNOWN (không mượn điểm của lõi).

Còn thiếu ở đợt 5: chưa có metric §11.5 dạng chuỗi theo phiên bản (tái phát, thời gian chẩn đoán, RTO); bộ sinh chưa nằm trong `pnpm test` (lane R quyết, `package.json`); chưa có ADR cho trọng số.

## 8. Đợt 6 của TE-1 — ma trận tương thích với app thật vào lượt đo <!-- [2026-12-04 09:14 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 6 -->

| Việc | Mã đặc tả | Kết quả |
|---|---|---|
| Máy kiểm của bảng điểm khai được điều kiện ngoài: `requires.env` (biến trỏ repo app trên máy đo), lệnh dùng `${BIẾN}`; thiếu lúc đo ⇒ **SKIPPED** (không điểm, vẫn blocker); bằng chứng ghi commit của repo app (`refs`), không ghi đường dẫn máy; tóm tắt lỗi lấy dòng tổng kết | §11.3, §11.4 | `tools/trust-scoreboard.mjs`; `trust-scoreboard.test.mjs` 5 / 5 |
| Thước đo `0.2-draft`: `T04.matrix` từ "chưa có bằng chứng" sang `tools/ma-tran-app.mjs` chạy thật (không đổi trọng số, có changelog) | TE0-4, §11.3 | `docs/trust/trust-rubric.json` |
| Lần đo: lõi **87,0 / 100 · độ phủ 95 %** (trước 87 %) · 3 blocker — `T04.matrix` nay là **FAIL thật**: open-cake 42 lỗi kiểu mới (kysely 0.27 ↔ 0.28), open-ketoan không đo được (nền riêng trôi) | §11.4 | L-158; `docs/trust/TRUST-SCOREBOARD.md` |

Đọc kết quả: blocker `T04.matrix` không còn là "không biết" mà là việc cụ thể của hai app (nâng kysely ở open-cake; bắt trôi nền ở open-ketoan). Lõi không sửa gì — kysely 0.28 là thay đổi phá vỡ đã công bố ở 0.8.0-beta.1.

## 9. Đợt 7 của TE-1 — độ phủ của app personal-assets từ test sẵn có <!-- [2026-12-05 12:21 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 7 -->

| Việc | Mã đặc tả | Kết quả |
|---|---|---|
| Thước đo `0.3-draft` (có changelog, không đổi trọng số trụ cột), phạm vi `app:personal-assets` — gán theo THÂN test đã đọc, không theo tên: T02 ← DX-AT-04 (ghi PostgreSQL đọc lại bằng kết nối mới, tổng chính xác bỏ dòng lưu trữ, cùng khoá chống gửi lặp ⇒ một dòng) · T03 ← DX-AT-05 (không gian khác 0 dòng, mã lạ ⇒ 404, người xem ghi ⇒ 403, không khoá ⇒ 401, nút do máy chủ tính) · T07 thêm DX-AT-03 (sẵn sàng nói thật CSDL / lược đồ / RLS) | §11.3 | `docs/trust/trust-rubric.json` |
| T06 · T08 khai **N/A có lý do** (app không đồng bộ với app khác; không khai recipe sửa) — **chủ duyệt lý do 2026-12-05** <!-- [2026-12-05 12:22 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 7 — chủ duyệt N/A --> (§11.3: N/A chỉ bỏ khỏi mẫu số khi lý do được duyệt); 18 điểm trụ cột N/A công bố trên bảng điểm | §11.2, §11.3 | — |
| T04 · T09 khai `missing` kèm lý do (app chưa đo trên bản lõi đã phát hành khác; bài học của app chưa có phép kiểm riêng) | §11.4 | 2 blocker |
| Lần đo (commit sạch `1e6f44f`): app **72,0 / 100 · độ phủ 72 % · 2 blocker · TẠM** (trước 32,0); lõi không đổi 87,0 / 95 % / 3 blocker | §11.5 | `docs/trust/TRUST-SCOREBOARD.md` |

## 10. Đợt 8 của TE-1 — gỡ blocker theo đề xuất chủ duyệt (2026-12-05) <!-- [2026-12-05 02:37 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 8 -->

| Việc | Mã đặc tả | Kết quả |
|---|---|---|
| **Chính sách T04** — thay đổi phá vỡ ĐÃ CÔNG BỐ mà app chưa nâng = nợ nâng cấp có hạn chót: `debt` trên phép kiểm (lý do, `until`, `require` chuỗi phải có, `cap` trần số lỗi); còn hạn + đúng hình ⇒ WARN (không điểm, không blocker, hiện riêng); quá hạn / lỗi khác hình ⇒ FAIL. Ma trận tách `T04.matrix-cake` (nợ kysely 0.27 → 0.28 tới 2027-01-03, chỉ khi thiếu 0 export và ≤ 42 lỗi kiểu mới) + `T04.matrix-ketoan` (không nợ) | §11.3, §11.4 | `tools/trust-scoreboard.mjs`; `trust-scoreboard.test.mjs` ca "nợ nâng cấp" |
| **A09** — `kiem-loi-da-gap --app personal-assets`: mọi bài học "đã sửa" của app phải P ≥ 2 và nêu tệp test CÒN tồn tại | §11.5 (Known bug prevention) | 12 / 12 bài học đạt; `kiem-loi-da-gap.test.mjs` ca A09 |
| **T02 — DB Lean v0** (`db/lean-check.ts`, `tools/kiem-lean.mjs`): chỉ mục trùng / tiền tố thừa, khoá ngoại không chỉ mục, bảng không khoá chính, tenant_id NULL (RLS đã có ở TENANT_ISOLATION — không lặp). Lõi: **12 khoá ngoại không chỉ mục**, còn lại 0 | DB-04, §11.5 (DB lean) | **L-164** (mở, lane T); sổ nợ `tools/kiem-lean.no.json` 12; `lean-check.test.mjs` 2 / 2 |
| **PASS giả bị bắt** — ma trận không `--strict` thoát 0 dù 42 lỗi kiểu ⇒ bảng điểm từng chấm PASS (lõi 91,0 điểm giả). Sửa: ma trận `--strict` + "thoát 0 nhưng công cụ tự báo KHÔNG ĐẠT" ⇒ FAIL | §11.4 (no false PASS) | **L-165** (đã sửa) |
| Thước đo `0.4-draft`; lần đo: lõi **87,0 / 100 · độ phủ 97 % · 3 blocker** (bề mặt công khai · Lean v0 · open-ketoan trôi nền) **· 1 nợ nâng cấp** (open-cake); app **81,7 / 100 · 1 blocker** (A04) | §11.5 | `docs/trust/TRUST-SCOREBOARD.md` |

## 11. Đợt 9 của TE-1 — A04: app chạy trên bản lõi đã phát hành <!-- [2026-12-05 03:13 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 9 -->

| Việc | Mã đặc tả | Kết quả |
|---|---|---|
| `tools/app-tren-ban-phat-hanh.mjs`: worktree open-silk ở thẻ phát hành mới nhất (cài + build, dùng lại nếu đúng commit), chạy test của app HIỆN TẠI với `OPENSILK_CORE` (core.mjs của app — TPL-5 — nạp cả lõi lẫn `_csdl.mjs` từ bản phát hành); ca bỏ qua ⇒ không đạt; dừng sớm có lý do (không core.mjs · thiếu CSDL · thẻ không có) | §11.5 (Golden upgrade coverage), TE-AT-27 | `app-tren-ban-phat-hanh.test.mjs` |
| Thước đo `0.5-draft`: `A04.matrix` từ "chưa có bằng chứng" sang công cụ thật | §11.3 | — |
| Lần chạy đầu: personal-assets trên `v0.8.0-beta.2` **10 / 16 ca trượt** — khuôn import `@bizcity/module-sdk/dev-loader` (có từ #309, sau thẻ) | §11.4 | **L-166** (mở, lane R / DX) |
| Gộp main có USERS-CORE (#315): `kiem-lean --check` bắt ngay **4 khoá ngoại MỚI không chỉ mục** (`user_sessions`, `user_tokens`) — không đưa vào sổ nợ thay lane T; test của `kiem-lean` đổi sang sổ nợ riêng (`--no`) để không đỏ vì việc của lane khác | DB-04 | L-164 (16 tổng) |
| Sửa công cụ trên Windows: `git` không qua shell (cmd.exe ăn dấu `^` của `thẻ^{commit}`) | — | — |

## 12. Đợt 10 của TE-1 — T01: bề mặt công khai của lõi (TE0-6) <!-- [2026-12-05 05:59 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 10 -->

| Việc | Mã đặc tả | Kết quả |
|---|---|---|
| `tools/lib/import-scan.mjs`: MỘT bộ quét import của app vào lõi (cả `@bizcity/*` lẫn `core('<gói>/dist/…')` của khuôn app), dùng chung | TE0-6 | `be-mat.test.mjs` |
| `tools/be-mat.mjs`: bề mặt = (gói, đường, tên) mà app THẬT SỰ import (examples + open-cake + open-ketoan); chữ ký đọc bằng trình biên dịch TypeScript từ `dist/*.d.ts` (cái app nhìn thấy); `--ghi` chụp, `--check` so: **MẤT** · **ĐỔI** chữ ký · **CHƯA KHAI** ⇒ thoát 1 | TE0-6, §11.5 | `docs/trust/be-mat-cong-khai.json` (393 mục) |
| Chữ ký ổn định: thứ tự thành viên union phụ thuộc thứ tự kiểm của trình biên dịch ⇒ khử trùng + sắp khoá + sắp tệp; hai lần `--ghi` giống từng byte | — | kiểm tay (cmp) |
| Thước đo `0.6-draft`: `T01.public-api` từ "chưa có" sang `be-mat.mjs --check` | §11.3 | — |
| 9 tên open-ketoan import mà lõi không còn: báo riêng, KHÔNG làm T01 trượt (là việc tương thích của app — T04) | — | **L-167** (mở, lane T · open-ketoan) |

**Giới hạn đã biết:** bề mặt chỉ gồm những gì app hiện import — tên lõi xuất mà chưa app nào dùng KHÔNG được bảo vệ. Việc phân loại "công khai có chủ ý" (đủ rộng hơn import thực) là quyết định của lane T; đổi chữ ký có chủ ý = `--ghi` lại kèm lý do ở changelog.

## 13. Cổng phát hành Trust — `node tools/trust-scoreboard.mjs --gate` <!-- [2026-12-05 05:13 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 10 -->

Chủ chỉ đạo 2026-12-05: **duyệt trọng số 9 trụ cột** (T01 12 · T02 15 · T03 12 · T04 15 · T05 12 · T06 12 · T07 8 · T08 6 · T09 8; số ADR do lane R cấp — chưa cấp) và đưa bảng điểm Trust vào lệnh phát hành. Trọng số từng phép kiểm trong trụ cột do lane I đặt, chưa duyệt; thước đo vẫn `0.5-draft` (chưa đóng băng — còn thêm phép kiểm T01). Cổng nằm trong `.github/workflows/release.yml` (sau `pnpm test`, trước `dong-goi`); script `pnpm trust` chạy công cụ.

**Cổng chặn** (mỗi vấn đề in kèm cách sửa):
1. bằng chứng đo theo thước đo khác thước đo hiện hành, hoặc baseline đo theo thước đo khác (không so điểm hai thước đo khác nhau — §11.3);
2. **mã đã đổi sau lần đo**: băm `packages` · `tools` · `examples` · `package.json` (tệp git theo dõi, đã LF) khác băm lúc `--run` ⇒ bằng chứng không còn nói về bản sắp phát hành (§11.4). Đổi tài liệu / CHANGELOG **không** làm bằng chứng cũ;
3. **thoái lui** so với `docs/trust/trust-baseline.json`: điểm thấp hơn · độ phủ thấp hơn · blocker MỚI (kể cả nợ nâng cấp hết hạn biến thành FAIL);
4. nợ nâng cấp đã chấp nhận mà **hôm nay** quá hạn, dù lúc đo còn hạn;
5. bản `TRUST-SCOREBOARD.md` khác bản dựng lại từ bằng chứng (sửa tay).

**Cổng KHÔNG đòi hết blocker.** Lõi còn blocker thuộc lane / app khác (chỉ mục khoá ngoại, trôi nền open-ketoan…); cổng đòi hết blocker sẽ chặn mọi bản phát hành mãi mãi. Blocker còn lại luôn được IN ra, đánh dấu "đã có ở baseline" hay "MỚI". Đây là **bậc thang chặn thoái lui**, không phải chứng nhận — điểm vẫn "tạm" tới khi hết blocker.

**Quy trình trước khi gắn thẻ `vX.Y.Z`** (lane R, máy có Postgres thử + hai repo app):
```
pnpm -r build
TEST_DATABASE_URL=… OPENSILK_KETOAN_DIR=… OPENSILK_CAKE_DIR=… node tools/trust-scoreboard.mjs --run   # đo lại, ghi docs/trust/trust-evidence.json + .md
node tools/trust-scoreboard.mjs --ratchet                                                              # chỉ khi điểm không thấp hơn; nâng baseline
node tools/trust-scoreboard.mjs --gate                                                                 # phải ĐẠT
git add docs/trust && git commit                                                                       # rồi gắn thẻ
```

<!-- [2026-12-05 07:32 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 10 --> **Baseline và bằng chứng KHÔNG nằm trong PR đưa cổng vào:** main đổi mã dưới bốn thư mục trên liên tục, nên bằng chứng đo trong một PR luôn cũ trước khi merge (đã thử bốn lần). Lần đầu lane R chạy quy trình trên (đo → `--ratchet` tạo `trust-baseline.json`); tới lúc đó `--gate` báo thiếu baseline và nói cách sửa — đúng ý: không có thẻ nào qua cổng khi chưa có bằng chứng của bản đó. Số đo mới nhất khi dựng cổng: core 94.0 · app personal-assets 81.7 (thước đo 0.6-draft).

**Điều cần biết:** sau mọi thay đổi mã dưới 4 thư mục trên, gắn thẻ đòi đo lại (cổng báo "mã đã đổi sau lần đo"). Đây là ý định (bằng chứng phải đúng bản phát hành) nhưng là việc thêm cho lane R. Thoát hiểm: không có — cổng không có cờ bỏ qua; muốn hạ baseline phải sửa `trust-baseline.json` bằng tay và qua duyệt (git diff thấy).

### 13a. Cổng triển khai theo app — `node tools/trust-scoreboard.mjs --deploy app:<tên> [--json]` <!-- [2026-12-07 01:50 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-22 -->

Chủ duyệt 2026-12-07 (UAR-AT-22): cổng phát hành lõi (§13) **giữ** cách "chỉ chặn thoái lui"; thêm một cổng **chặt** riêng cho từng app, dùng lúc đưa một bản app lên (Open-Setup gọi trước khi deploy).

**Chặn (không deploy):**
- mọi phép kiểm **bắt buộc** của phạm vi đó ở trạng thái FAIL · BLOCKED · UNKNOWN · SKIPPED, hoặc WARN không phải nợ nâng cấp đã chấp nhận — **kể cả blocker đã có ở baseline**;
- nợ nâng cấp của phạm vi quá hạn hôm nay;
- phạm vi chưa có phép kiểm nào trong thước đo;
- chưa đo, đo theo thước đo khác, hoặc mã đổi sau lần đo.

**Không chặn:** phép kiểm không bắt buộc, N/A có lý do, nợ nâng cấp còn hạn.

Mã thoát: 0 được deploy · 1 không deploy · 2 dùng sai lệnh. `--json` cho máy đọc: `{ ok, scope, blockers: [{ id, status, reason }], problems, rubric, commit }`. Hệ quả: app còn blocker (hôm nay: `app:personal-assets`, mà `core` cũng vậy) chưa deploy được qua cổng này cho tới khi sửa. App chưa có phạm vi trong thước đo (open-ketoan, open-cake) cũng bị chặn tới khi khai phép kiểm. Test: `packages/platform/test/at22-deploy-gate.test.mjs`.

### 13b. Diễn tập khôi phục cách ly (RPO / RTO) — `drillRestore` <!-- [2026-12-07 04:10 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-20 -->

**Mục đích:** chứng minh một bản sao lưu khôi phục được và đúng nội dung, mà không chạm site đang chạy. `restoreSite` (§ TE0-5) thì thay database của site; còn `drillRestore` chỉ khôi phục vào một database riêng rồi xoá đi.

1. **Sao lưu có vân.** `backupSite(site)` mở giao dịch REPEATABLE READ, xuất ảnh chụp, rồi chạy `pg_dump --snapshot` trên đúng ảnh đó. Trong cùng ảnh chụp, nó đo vân của mọi bảng (số dòng + tổng băm từng dòng, bộ nhớ hằng) và vân lược đồ, rồi ghi `<tệp>.manifest.json` kèm sha256 của tệp.
   - Site vẫn ghi trong lúc sao lưu: phần ghi sau ảnh chụp không vào tệp, cũng không vào vân.
   - Database rất lớn có thể tắt việc đo vân bằng `fingerprint: false`. Bản đó không diễn tập được.
2. **Diễn tập.** `drillRestore(site, { backupId?, keep? })`:
   - kiểm sha256 tệp;
   - khôi phục vào `<db>_dt_<giờ>`. Database này cách ly: không cấp quyền nối cho PUBLIC, vai cha của các site hay vai app;
   - đo vân bản khôi phục và so với manifest;
   - xoá database cách ly, trừ khi đặt `keep: true`.
3. **Kết quả:** `{ ok, rtoMs, rpoMs, snapshotAt, tables, rows, mismatches[] }`.
   - **RTO** = thời gian khôi phục + đối soát.
   - **RPO** = tuổi của ảnh chụp lúc diễn tập, tức lượng dữ liệu sẽ mất nếu phải khôi phục từ bản này ngay bây giờ.
   - Lệch ⇒ `ok: false`, nêu đúng bảng. Tệp đổi sau khi ghi manifest ⇒ từ chối trước khi khôi phục.
   - Bản sao lưu cũ không có manifest ⇒ `SITE_BACKUP_NOT_FOUND`; cần sao lưu lại.
4. **Nhịp đề xuất:** diễn tập bản mới nhất sau mỗi lần sao lưu định kỳ; ghi `rtoMs` / `rpoMs` vào nhật ký vận hành. Ngưỡng RPO / RTO do chủ đặt theo từng app (chưa chốt).

Test: `packages/platform/test/at20-drill-restore.test.mjs` (pg_dump / pg_restore thật trong container máy thử).

### 13c. Trung hoà staging — không gửi hoá đơn / thanh toán / tin thật <!-- [2026-12-07 06:45 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-21 -->

**Mục đích:** bản staging thường chạy trên dữ liệu thật (khôi phục từ sao lưu, §13b). Nó không được gửi thư, tin Zalo, webhook, hoá đơn điện tử hay lệnh thanh toán tới người / dịch vụ thật. Cách làm theo docs/uar/30 §4: một cổng cho mọi tác động ra ngoài, chặn mặc định.

1. **Bật.** Đặt `OPENSILK_ENV=staging` cho tiến trình (Runner `@bizcity/server`).
   - Không ghi đè được: `OPENSILK_ENV=staging` + `OPENSILK_EGRESS=live` ⇒ không khởi động (`UAR_EGRESS_STAGING_LIVE`).
   - Môi trường khác muốn trung hoà (máy dev chạy bản sao dữ liệu thật): `OPENSILK_EGRESS=neutral`.
2. **Bị chặn khi trung hoà.**
   - Thư giao dịch (mời, đặt lại mật khẩu, xác nhận): không gửi; luồng vẫn chạy như đã gửi.
   - Kênh thông báo ngoài (email, zalo, webhook): không gửi, không ghi dòng "đã gửi".
   - Giao tới bản cài khác (peer): việc giao giữ nguyên ở `pending`, không tính lần thử, hẹn lại sau 10 phút — không tiến tới `dead`.
   - Mã app / module / SDK gọi mạng bằng `fetch` hoặc `http(s).request` (kể cả `import { request } from 'node:https'`): lỗi `UAR_EGRESS_NEUTRALIZED` trước khi mở kết nối. Kéo dữ liệu từ peer (sync pull) cũng bị chặn theo cách này.
   - Gói tự mở socket (`net` / `tls` trực tiếp, SMTP thô): lõi không chặn được — gói đó phải gọi `assertEgress(kind, target)` của `@bizcity/server` trước khi gửi. Kết nối Postgres không bị ảnh hưởng.
3. **Cho phép đích sandbox.** `OPENSILK_EGRESS_ALLOW` — danh sách phân cách dấu phẩy, mỗi mục `<loại>` hoặc `<loại>:<host[:cổng]>`, loại ∈ `mail` · `notify` · `peer` · `http`. Ví dụ: `http:sandbox-hoadon.example.vn,peer:10.0.0.5:8443`. Không có mặc định nào được phép, kể cả 127.0.0.1. Mục sai ⇒ không khởi động (`UAR_EGRESS_INVALID`).
4. **Kiểm.**
   - Readiness có `checks.egress = pass: neutral (staging) — … allowed: …`; `server.status().egress = 'neutral'`.
   - Mỗi (loại, đích) bị chặn ghi một dòng `[egress] neutralized: blocked …` ra stderr (không người nhận, không nội dung); `egressStats()` đếm.
5. **Danh mục tác động ngoài của app.** App khai trong runbook triển khai của mình các đích sandbox cần mở (cổng hoá đơn điện tử, cổng thanh toán, Zalo OA thử); mọi đích còn lại bị chặn.

Test: `packages/server/test/at21-staging-neutral.test.mjs` (tiến trình thật; đối chứng + staging + cấu hình sai).

### 13d. Nâng lõi trên bản sao; khôi phục không đè giao dịch mới <!-- [2026-12-07 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-28 -->

**Nâng lõi trên bản sao (trước mỗi lần nâng thật).**
1. Chép database của site (bản sao lưu gần nhất, hoặc `CREATE DATABASE … TEMPLATE`).
2. Chạy `node tools/dien-tap/dien-tap.mjs --server <url quản trị> --nguon <bản chép> --ho-so core --lenh-migrate "<lệnh migrate của app>"`. Lệnh migrate là thao tác thật của app, vd `node ops.mjs migrate` (gọi `migrate()` của `@bizcity/server` với bản lõi mới).
3. Đạt khi B1–B4 đều đạt:
   - B1: nâng cấp không chạm dữ liệu cũ;
   - B2: chạy lại thì giống hệt;
   - B3: quay lui (khôi phục) thì giống hệt trước nâng cấp;
   - B4: nâng cấp lại tái lập được.
   Database nguồn không bị chạm.
4. Lõi thêm bảng hay cột mới ⇒ người viết migration thêm mục W vào `tools/dien-tap/do-bat-bien.mjs`: bảng mới rỗng, cột mới là mặc định, backfill có chủ đích thì khai ra. Thiếu mục W thì diễn tập báo lệch (L-184).

**Khôi phục không đè giao dịch mới.** `restoreSite(site, bản)` chặn ghi rồi so database đang chạy với manifest của bản sao lưu (§13b).
- Không có gì mới ⇒ khôi phục.
- Có giao dịch ghi sau sao lưu, lược đồ đổi, hoặc bản không có manifest ⇒ từ chối: `SiteRestoreNewerDataError`, mã `SITE_RESTORE_FAILED`, `newerData` nêu bảng. Site mở lại nguyên trạng.
- Muốn lùi thật (vd sau nâng cấp lỗi) ⇒ người vận hành xác nhận `discardNewer: true`. Kết quả có `discarded`; database cũ giữ phần mới ở `previousDb`.
- Cách an toàn hơn: sao lưu lại ngay trước khi khôi phục, rồi khôi phục bản đó.

Test: `packages/platform/test/at28-core-upgrade-drill.test.mjs`, `packages/platform/test/at28-restore-guard.test.mjs`.

### 13e. Bộ phát hành có kiểm: SHA256SUMS, manifest, SBOM <!-- [2026-12-07 11:40 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-33 -->

**Đóng gói.** `node tools/dong-goi.mjs <phiên bản> <thư mục ra>` ghi ra, cạnh các `.tgz`:
- `SHA256SUMS`: cùng khuôn `sha256sum`; gồm các `.tgz`, SBOM và manifest. Trước đây tệp này làm tay lúc đăng Release.
- `release-manifest.json` (`bizcity_release_manifest@1`): phiên bản, commit nguồn (`dirty` nếu cây nguồn có thay đổi chưa commit), từng gói (tệp, byte, sha256, integrity npm, phụ thuộc @bizcity), sổ migration lõi (tên + checksum như `db/migrate.ts`), vân `docs/scoreboard/api-surface.json`.
- `sbom.cdx.json`: CycloneDX 1.5 — gói @bizcity và mọi phụ thuộc chạy thật (đệ quy, đúng phiên bản đang cài, giấy phép, purl) cùng đồ thị phụ thuộc. Peer (vd `react` của web-shell) không tính.

Không ghi giờ, nên cùng nguồn và cùng cây phụ thuộc cho cùng tệp. Đóng gói xong, `dong-goi` tự kiểm và dừng nếu không đạt. Đăng Release thì tải lên đủ cả ba tệp; `dirty: true` thì không đăng.

**Kiểm.** `node tools/kiem-ban-phat-hanh.mjs <thư mục> [--json]` (= `opensilk release check`; thoát 0 / 1 / 2) kiểm:
- manifest đúng khuôn, có commit;
- mỗi tệp có trên đĩa, sha256 và integrity khớp, có trong `SHA256SUMS` (không thừa, không thiếu);
- `package.json` trong tgz: đúng tên và phiên bản, không `workspace:`, không điều kiện `development`, @bizcity/* trỏ tệp của cùng bản;
- SBOM có đủ gói và mọi phụ thuộc chạy thật.

Bản phát hành cũ (trước 0.8.0-beta.8) chỉ có `SHA256SUMS`, nên công cụ báo thiếu manifest.

**Cài mới và nâng cấp app từ tarball.** Đường đã thử: `templates/tarball-app`, cài bằng URL Release → `node ops.mjs migrate` → `node ops.mjs install` → `node main.mjs`. Nâng cấp = đổi URL phụ thuộc sang bản mới → `pnpm install` → `migrate` → `install` (module không đổi thì `unchanged`) → start. Với pnpm 11 cần `blockExoticSubdeps: false` trong `pnpm-workspace.yaml` của app (L-186; template đã có sẵn).

Test: `packages/platform/test/at33-release-check.test.mjs`, `templates/tarball-app/test/upgrade.test.mjs`.

### 13f. Repo khách chỉ thêm, không chép lõi — `kiem-repo-khach` <!-- [2026-12-08 10:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-30 -->

Repo khách (app hay phần mở rộng chạy trên lõi hoặc trên một Distribution) chỉ được thêm thuộc tính, action và bảng của mình. Mẫu: `templates/extension-app` (computer-shop-extension, 10-KIEN-TRUC §5).

**Kiểm.** `node tools/kiem-repo-khach.mjs <repo> --loi <nguồn> [--loi <nguồn>…] [--json]` (= `opensilk check extension`; thoát 0 / 1 / 2). `<nguồn>` là thư mục phát hành (mọi .tgz), một .tgz, hoặc thư mục nguồn. Thêm `--loi` cho gói Distribution. Bộ kiểm báo lỗi khi:
- một tệp của repo trùng băm với một tệp trong gói (so sau khi bỏ BOM, đổi CRLF → LF, bỏ khoảng trắng cuối). Bỏ qua tệp giấy phép và tệp dưới 64 byte;
- SQL của repo ALTER / DROP / TRUNCATE / tạo lại bảng lõi, INSERT / UPDATE / DELETE vào bảng lõi, tạo INDEX / TRIGGER / POLICY / RULE trên bảng lõi, GRANT / REVOKE trên bảng lõi, hoặc thay / xoá hàm lõi. Bảng và hàm lõi lấy từ migration trong gói. Tham chiếu (`REFERENCES`, `SELECT`) được phép;
- tên migration của repo xếp trước migration cuối của lõi. Trình chạy xếp chung mọi nguồn theo tên tệp, nên migration app đánh số từ `0100` (L-187);
- module dùng khoá của lõi (`core`, `catalog`, `system`, `platform`, `server`, `bizcity`), hoặc khai action ngoài tiền tố `<khoá>.`;
- `defineEntity` khai thực thể không thuộc module của repo. Thực thể lõi chỉ được mở rộng.

**Giới hạn.** So băm là so nguyên tệp. Chép rồi sửa vài dòng thì phần ① không bắt; phần SQL và khoá vẫn bắt việc sửa lõi. `extendEntity` chưa có ở `@bizcity/module-sdk`, nên mẫu giữ thuộc tính ở bảng riêng theo mã hàng.

Test: `node --test templates/extension-app/test/extension.test.mjs`. Test so vân lược đồ public của CSDL chỉ có lõi với CSDL có lõi + repo: phải giống hệt.

### 13g. Lõi, Distribution, extension: ba phiên bản độc lập trong lock <!-- [2026-12-08 03:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-31 -->

Một app khách có ba phần, mỗi phần một phiên bản riêng: lõi (`@bizcity/*`), Distribution (vd. open-ketoan), và module của chính app. `bizcity.lock.json` (`computeLock`) ghim cả ba:
- `core.version` và `coreDigest`: vân mã lõi đã cài (dist của platform + server). Cùng số phiên bản mà khác mã thì vẫn lệch.
- `distribution`: `{ id, version, digest }`. Truyền `computeLock({ distribution: { id, version, dir } })` và `createServer({ distribution })`. `null` = app độc lập; lock cũ không có khối này thì không so.
- `modules[]`: phiên bản, băm mã và `requires` của từng module (cả module của Distribution).

Module khai khoảng nó chạy được (`requires.core`, `requires.modules`), không ghim số. Lock ghim số.

**Nâng một phần.** Đổi phụ thuộc → `pnpm install` → start với lock cũ: production từ chối `UAR_LOCK_DRIFT` và nêu đúng phần đã đổi → rà rồi `computeLock` lại (`opensilk plan`) → `migrate` → `installModules` → start. Nâng lõi tương thích không đụng tệp nào của extension. Phần nằm ngoài khoảng module khai thì bị chặn: lõi lệch `requires.core` thì module không nạp; Distribution lệch `requires.modules` thì không cài.

Lưu ý L-188 (đã sửa, #434): prerelease so theo semver §11 và luật node-semver. `"^0.8.0"` KHÔNG nhận `0.8.0-beta.N`; dòng beta khai `">=0.8.0-beta.0 <0.9.0"`. <!-- [2026-12-08 07:00 PM Johnny Chu - Chu Hoàng Anh] L-188 -->

Test: `node --test packages/server/test/at31-version-matrix.test.mjs packages/server/test/lock.test.mjs`.

### 13h. Ngân sách hiệu năng: không suy giảm khởi động / độ trễ / bộ nhớ — `do-hieu-nang` <!-- [2026-12-08 08:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-34 -->

Đo một app ĐÃ CÀI (đã `migrate` + cài module) chạy production, từ bên ngoài, không sửa lõi. Env của app (`DATABASE_URL`, `JWT_SECRET`…) lấy từ môi trường; `/metrics` phải đọc được (đặt `METRICS_TOKEN` thì công cụ gửi kèm).

| Chỉ số | Cách đo | Giới hạn (= mốc × hệ số + sàn) |
|---|---|---|
| `bootstrapMs` | chạy `node <main>` tới dòng READY, trung vị các lần chạy | × 1,5 + 500 ms |
| `p95Ms` (mỗi đường) | sau 30 yêu cầu làm nóng, `--requests` yêu cầu tuần tự; trung vị p95 của từng lần chạy | × 2 + 5 ms |
| `rssMb` | `process_resident_memory_bytes` sau làm nóng, trung vị | × 1,3 + 20 MB |
| `rssGrowthMb` | RSS sau loạt yêu cầu − RSS sau làm nóng, lớn nhất các lần (rò bộ nhớ) | × 2 + 20 MB |

- **Trước khi phát hành:** cài cùng một app trên bản lõi đã phát hành gần nhất (A) và trên bộ mới đóng (B), cùng CSDL, rồi chạy `node tools/do-hieu-nang.mjs --app <B> --so-voi <A>`. Hai app chạy xen kẽ (A B A B …) nên máy bận thì cả hai cùng chịu. Thoát 1 = có chỉ số vượt; dòng lỗi nêu đúng tên chỉ số và mốc so.
- **Ngân sách trong repo:** `docs/scoreboard/perf-budget.json`, kèm máy và bản lõi đã đo (`measuredOn`). Đo lại trên máy khác hoặc khi chủ ý đổi mốc: thêm `--write`, rồi rà diff trong PR. Không có `--so-voi` thì công cụ so với ngân sách này.
- Trên Git Bash đặt `MSYS_NO_PATHCONV=1`, vì Git Bash tự đổi `--paths /api/...` thành đường dẫn Windows.
- Khởi động dao động mạnh trên máy bận: lần đo đầu được 3,0 s, lần sau 4,5 s. Vì vậy ngân sách tuyệt đối chỉ là mốc tham khảo; cổng đáng tin là so xen kẽ với bản trước.

Test: `node --test templates/tarball-app/test/perf.test.mjs`.

### 13i. CLI của lõi — `bizcity` / `opensilk`: cùng thao tác với API và MCP <!-- [2026-12-08 10:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 -->

Gói `@bizcity/cli` (`packages/cli`). Đợt 1 của S005-ML-3 (ADR-0014).

**Từ xa, không SSH, không CSDL.** Máy người vận hành chỉ cần địa chỉ app và khoá / vé:
- `BIZCITY_SERVER` hoặc `--url`;
- `BIZCITY_API_KEY` hoặc `--key`: khoá API, gửi `x-api-key`, đủ để đọc;
- `BIZCITY_TOKEN` hoặc `--token`: vé phiên người vận hành, gửi `Authorization: Bearer`, cần để bật / tắt. Khoá API của lõi chỉ có phạm vi `documents:write` / `reports:read`, không mang được `settings:write`.

| Lệnh | Action lõi | Đường |
|---|---|---|
| `bizcity status` | (readiness) | `GET /api/v1/system/health/ready` |
| `bizcity module list` | `core.module.list` | `GET /api/v1/modules` |
| `bizcity module enable <khoá> --reason "…"` | `core.module.enable` | `POST /api/v1/modules/:key/enable` |
| `bizcity module disable <khoá> --reason "…"` | `core.module.disable` | `POST /api/v1/modules/:key/disable` |

Lỗi do máy chủ trả giữ nguyên mã và trạng thái HTTP của máy chủ, giống hệt gọi REST hay MCP. `--dry-run` in yêu cầu mà không gửi.

**Lúc triển khai, ở thư mục app, bằng vai migration** (`DATABASE_URL` chủ bảng):
- `bizcity migrate plan`;
- `bizcity migrate apply [--dry-run]`: đặt `APP_RUNTIME_ROLE` để tạo vai chạy, ADR-0013;
- `bizcity module install [--dry-run]`;
- `bizcity module uninstall <khoá…> [--dry-run]`.

Module lấy từ `./modules.mjs` hoặc tệp khai ở `package.json` `bizcity.modules` (cùng khuôn `templates/tarball-app`). `--dry-run` của install / uninstall dùng CHÍNH quyết định của lõi, không ghi sổ, không chạy migration / hook.

**Mã thoát và lỗi.** `0` đạt · `1` thao tác lỗi · `2` dùng sai. `--json` in một dòng `{ ok, data }` / `{ ok: false, error: { code, message, remedy?, details? } }`. CLI chỉ thêm mã riêng cho lỗi của chính nó: `CLI_USAGE`, `CLI_SERVER_UNREACHABLE`, `CLI_BAD_RESPONSE`, `CLI_NOT_READY`, `CLI_APP_NOT_FOUND`, `CLI_OPERATION_FAILED`, `CLI_CONFIG_INVALID`.

**Lệnh của app (D3):** `package.json` `"bizcity": { "cli": "./bizcity.cli.mjs" }` xuất `commands`. Lệnh app trùng lệnh lõi thì bị từ chối.

**Kiểm app trước khi chạy — `bizcity doctor`** <!-- [2026-12-08 11:30 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 2 --> (đợt 2). Không đổi gì: không migrate, không ghi sổ; module kiểm bằng `installModules({ dryRun })`. Thoát 0 = không có fail (warn được), 1 = có fail, 2 = dùng sai.

| Check | fail khi | warn khi |
|---|---|---|
| `node` | Node cũ hơn `engines` của `@bizcity/server` | — |
| `core` | app chưa cài `@bizcity/server` | — |
| `env` | thiếu / sai `DATABASE_URL` | — |
| `app` | không nạp được module của app, hoặc cấu hình lõi sai | — |
| `db` | không kết nối được (kèm giải thích + việc cần làm) | PostgreSQL < 16 |
| `role` | vai chạy (`DB_SET_ROLE` / `APP_RUNTIME_ROLE`) chưa có hoặc đặc quyền; không khai vai mà vai đăng nhập vượt RLS | không khai vai chạy |
| `migrations` | tệp đã áp bị sửa | còn migration chưa áp |
| `modules` | module lỗi kế hoạch; production: mã đổi mà không nâng phiên bản | module chưa cài / cần nâng |
| `ledger` | thao tác rủi ro có bài học bằng chứng cũ / thiếu (không miễn được, FL-03b) | sổ lỗi không đọc được, hoặc không có bản mã open-silk (KHÔNG phải pass) |

App góp check qua `package.json` `"bizcity": { "doctor": "./bizcity.doctor.mjs" }` (export `CHECKS`, cùng hợp đồng `{ id, title, run(ctx) }`; id trùng check lõi thì bị từ chối). Check `ledger` và `--tim` cần bản mã open-silk: `--core <thư mục>`, `OPENSILK_CORE_DIR`, hoặc tự tìm khi đi lên từ thư mục app.

**Tra lõi trước khi viết — `bizcity doctor --tim <từ khoá…> [--limit 20]`:** gọi `search()` của `tools/tim-loi.mjs`; `--json` cho đúng kết quả của `node tools/tim-loi.mjs … --json`.

Lưu ý: check `ledger` đọc cùng biên nhận bằng chứng với làn phát hành. Khi một bài học có biên nhận cũ thì check fail ở thao tác liên quan. Ví dụ: L-188 sau #434 làm `module.upgrade` bị chặn, cho tới khi bản 0.8.0-beta.9 (#440) đo lại bằng chứng (`node tools/trust-scoreboard.mjs --run`). Doctor của personal-assets cũng xử như vậy. <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 2 — cập nhật sau khi gộp beta.9 -->

**Viết module — `bizcity module new` / `bizcity module check`** <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 3 --> (đợt 3). Không cần CSDL.
- `module new <khoá> [--label] [--description] [--ns] [--owner] [--dry-run]` sinh `modules/<khoá>/` (`bizcity.module.json` + `module.mjs`, một action đọc `<khoá>.ping.get`), cùng khuôn `templates/tarball-app/modules/hello`; chỉ import `@bizcity/module-sdk`. id = `<ns>.<khoá>`, ns mặc định theo module đã có, rồi theo tên gói app. Khoá sai khuôn, thư mục đã có, khoá / id trùng module khác ⇒ dùng sai (2), không ghi gì. In dòng import cần thêm vào `modules.mjs` (CLI không tự sửa tệp đó).
- `module check <khoá|thư mục>` = `inspectModuleDir` của module-sdk mà app đã cài (cùng luật lúc cài: khuôn manifest, tiền tố action / quyền, trùng với module khác của app, migration, script cài) + nạp `module.mjs` (lõi tự chặn action chưa khai, STD-MOD-2 / STD-ACT-6) + đối chiếu: action khai mà mã không có, khoá trong mã ≠ khoá manifest, thiếu `dir` (cảnh báo). Chưa có trong danh sách module của app ⇒ cảnh báo. Lỗi ⇒ `CLI_OPERATION_FAILED` (1), in đủ mọi lỗi.
- Test: `packages/cli/test/module-new.test.mjs`: module mới ĐẠT check ngay → ghi vào danh sách → `migrate apply` + `module install` thật → action trả lời qua HTTP.

Chưa có trong đợt này: `template`, `validate / plan / build / start`; `@bizcity/cli` chưa vào bộ tgz phát hành (làn phát hành). open-ketoan còn gói cục bộ cùng tên `@bizcity/cli`: không vỡ vì workspace của open-ketoan dùng bản của nó; đổi tên theo ADR-0014 D4 sau khi lõi phát hành.

Test: `node --test packages/cli/test/at35-cli.test.mjs`.

## 14. Đợt 11 của TE-1 — ma trận app × bản lõi đã phát hành; chụp lại bề mặt có lý do <!-- [2026-12-05 07:12 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 11 -->

Chủ chỉ đạo 2026-12-05: "ma trận tương thích phải chạy N app trên các bản core đã phát hành — code lane T". Hàng nghìn repo là đích tương lai; hôm nay chỉ dựng khung và chạy được cho app thật có sẵn.

| Việc | Mã đặc tả | Kết quả |
|---|---|---|
| `tools/ma-tran-ban-phat-hanh.mjs` + `docs/trust/ma-tran-ung-dung.json`: app × N thẻ `v*` mới nhất (+ thẻ khai thêm). Thêm app = thêm MỘT dòng. Ô trượt ở bản MỚI NHẤT ⇒ thoát 1; bản cũ hơn chỉ cảnh báo; ô repo ngoài ⇒ **SKIPPED** (không tính đạt) | T04 + A04, §11.5 | `ma-tran-ban-phat-hanh.test.mjs` |
| `be-mat --ghi` giữ changelog, đòi `--ly-do` khi chữ ký ĐỔI / MẤT, ghi vết (khoá đổi, mất, số thêm) | TE0-6 | kiểm tay |
| Bộ in chữ ký alias: in thành phần thật của union (trước: chỉ "type = HookDef" ⇒ không thấy đổi) | TE0-6 | 28 khoá chụp lại, có lý do |
| Cổng `--gate` bắt thật: `HookDef` từ interface sang union hai hook (USERS-CORE 3b) làm `T01.public-api` trượt trên main; lane T duyệt (thêm loại hook, hook cũ vẫn khớp) và chụp lại | — | changelog trong `be-mat-cong-khai.json` |

**Giới hạn đã biết:** chỉ **personal-assets** có `core.mjs` (TPL-5) nên chạy được trên lõi phát hành. open-cake và open-ketoan là SKIPPED tới khi có UAR-05A / UAR-05B (open-ketoan hiện **nhúng** lõi trong repo: `packages/platform` 0.1.0, chưa có `bizcity.app.json` / lockfile / `createServer`) — việc của lane R.


## 15. Đợt 12 của TE-1 — đóng blocker T02.lean-v0 (L-164) <!-- [2026-12-05 07:40 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 12 -->

| Việc | Mã đặc tả | Kết quả |
|---|---|---|
| Migration lõi **0023**: 14 chỉ mục phủ 16 khoá ngoại thiếu chỉ mục (`api_keys`, `event_inbox`, `mcp_confirm_tokens`, `notification_reads`, `notifications`, `tenant_role_rules`, `user_meta_values`, `user_role_assignments`, `user_sessions`, `user_tokens`); chỉ THÊM chỉ mục, `IF NOT EXISTS` | DB-04, LEAN-3 | `chi-muc-khoa-ngoai.test.mjs` |
| `kiem-lean --strict` từ 16 phát hiện về **0**; sổ nợ `kiem-lean.no.json` về 0 (chỉ được giảm) | T02 | ĐẠT |
| Đăng ký 0023 ở danh sách "chờ open-ketoan lên lõi" (`migrate-ketoan-legacy.ts`) | R-FLOW | `nen-tang.test.mjs` |

**Bẫy đã gặp:** `user_sessions_user_idx` đã có từ 0021 (từng phần: `WHERE revoked_at IS NULL`) — `CREATE INDEX IF NOT EXISTS` cùng tên bị bỏ qua lặng lẽ nên khoá ngoại vẫn trần; chỉ mục mới đổi tên `*_fk_idx`, test kiểm từng tên có thật và không từng phần. **Vận hành:** `CREATE INDEX` trong giao dịch migration giữ khoá ghi bảng tới khi xong — site lớn chạy giờ thấp điểm.

Đợt sau (đề xuất, mỗi đợt ≤ 4 bước, tự chạy được): ~~**đợt 2**~~ (xong, §4) · ~~**đợt 3**~~ (xong phần lược đồ, §5) · ~~**đợt 4**~~ (xong, §6) — phong bì kết quả SelfCheck chung (PASS / FAIL / WARN / SKIPPED / UNKNOWN / BLOCKED / N/A) + sửa TE0-1, TE0-2 + recipe F1 đầu tiên trên đệm (`defineCache`, lane I) với kế hoạch bất biến và kiểm lại độc lập; ~~**đợt 5**~~ (xong, §7); ~~**đợt 6**~~ (xong phần đưa ma trận vào lượt đo, §8); ~~**đợt 7**~~ (xong phần độ phủ app, §9); ~~**đợt 8**~~ (xong, §10); ~~**đợt 9**~~ (xong A04, §11); **đợt 10** — T01 bề mặt công khai (TE0-6, hạt giống: import thật của app qua ma trận, cùng lane T).
