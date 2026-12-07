# ADR-0014 — CLI của lõi rút phần chung từ CLI của open-ketoan

<!-- [2026-12-06 09:20 PM Johnny Chu - Chu Hoàng Anh] ADR-0014 — chủ duyệt 2026-12-06 ca cll:0002 (CAP-3, đường B → rút lên): lane R nhận S005-ML-3 bằng cách rút phần chung của packages/cli open-ketoan lên open-silk; lệnh kế toán ở lại open-ketoan, cắm vào CLI lõi. -->

**Trạng thái:** Chấp nhận về hướng — chủ duyệt 2026-12-06 (ca CLL [`cll:0002`](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/learning/cases/cll-0002.json), CAP-3, đường B → rút lên). Chi tiết từng lệnh chốt trong PR của S005-ML-3.
**Liên quan:** PHASE-005 · 95 §2 ③ và §5 (`packages/cli` ⇒ S005-ML-3) · S005-ML-3, S005-BX-2 (`bizcity doctor --tim`, `bizcity dev link-core`) · `tools/tim-loi.mjs` (open-silk #428) · `examples/personal-assets/doctor.mjs` (hợp đồng check của doctor) · LANES §6 (FL-03b: doctor nhấc check `ledger`) · R-PLAT-1, R-PLAT-5, R-CORE-10.

## 1. Bối cảnh

- Lõi **chưa có** gói CLI. S005-ML-3 "`@bizcity/cli`: scaffold, module install / enable, doctor, scoreboard dx" vẫn ☐, chưa ai nhận. CLL-05 phải dừng ở `tools/tim-loi.mjs`, chưa thành `bizcity doctor --tim`.
- open-ketoan **đã có** gói tên `@bizcity/cli` (`packages/cli`, lệnh `bizcity`). Trong đó có hai loại lệnh:
  - **chung:** `module new / check / list`, `migrate`, `doctor`, khung điều phối, mã thoát `0` PASS · `1` FAIL · `2` SKIP;
  - **kế toán:** `event check`, `flow check`, `explain`, `ledger verify`, `module accounting-check`, `library …`, `skills install`, `site …`, `evidence verify`.
- **Trùng tên gói** `@bizcity/cli`: lõi làm gói cùng tên thì hai bản đè nhau trong một cây phụ thuộc.

## 2. Quyết định

**D1 — Lõi có gói `@bizcity/cli`** (`packages/cli` ở open-silk) với các lệnh chung:

- `bizcity doctor` (theo hợp đồng check `{ id, title, run(ctx) → { status, message, remedy } }` của `examples/personal-assets/doctor.mjs`, có check `ledger` theo LANES §6 FL-03b);
- `bizcity doctor --tim <từ khoá>` (gọi `search()` của `tools/tim-loi.mjs`, không viết lại);
- `bizcity dev link-core <thư mục open-silk>` (PHASE-005 · 95 §2 ③ — chỉ máy dev, CI và bản phát hành vẫn dùng tgz ghim);
- `bizcity module new / check / list`;
- `bizcity migrate` (gọi `migrate()` của `@bizcity/server`, gồm vai chạy của ADR-0013).

**D2 — Rút, không viết lại từ đầu.** Khung điều phối, `module new / check / list`, `doctor` lấy từ `open-ketoan/packages/cli` (ghi SHA nguồn). Mã rút phải:

- bỏ chuỗi nghiệp vụ cứng (R-PLAT-1);
- có test chạy thật;
- được ghi app nguồn ở CHANGELOG mục "Đến từ app".

**D3 — Lệnh của app cắm vào CLI lõi.** CLI lõi đọc lệnh mở rộng mà app khai. Cách khai cụ thể chốt trong PR S005-ML-3, ví dụ trường `cli` trong `bizcity.app.json`, hoặc tệp `bizcity.cli.mjs` ở gốc repo app.

Lệnh kế toán **ở lại** open-ketoan. Lõi không chứa nghiệp vụ (R-CORE-8).

**D4 — Hết trùng tên.** Khi lõi phát hành `@bizcity/cli`:

- gói ở open-ketoan đổi tên (gợi ý `@open-ketoan/cli`), chỉ còn lệnh kế toán, cắm vào CLI lõi theo D3;
- `npx bizcity …` ở open-ketoan vẫn chạy như cũ: CLI lõi gọi tiếp lệnh của app;
- việc đổi tên làm ở open-ketoan theo R-FLOW của repo đó.

**D5 — Không thêm phụ thuộc** ngoài thứ lõi đã có (R-PLAT-5). `pg` đã có ở `@bizcity/platform`.

## 3. Ai làm

| Việc | Ở đâu | Ai |
|---|---|---|
| S005-ML-3 (D1, D2, D3) | open-silk | lane R (nhận 2026-12-06) |
| S005-BX-2 phần lệnh (`doctor --tim`, `dev link-core`) | open-silk | lane R, cùng ML-3 |
| D4: đổi tên gói, cắm lệnh kế toán | open-ketoan | theo CLAIMS của open-ketoan, sau khi lõi phát hành |

## 4. Nghiệm thu (bậc của ca `cll:0002`)

**`verified`** — `@bizcity/cli` ở open-silk có test chạy thật cho:

- [x] `doctor` (đủ check, mã thoát 0 / 1 / 2) — `packages/cli/test/doctor.test.mjs`: cùng hợp đồng check với doctor personal-assets, có check `ledger` (FL-03b), check của app qua `package.json` `bizcity.doctor`; không ghi gì. <!-- [2026-12-08 11:30 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 2 -->
- [x] `doctor --tim` cho cùng kết quả như `tools/tim-loi.mjs` — cùng test: JSON trùng khớp `tools/tim-loi.mjs --json` với ba truy vấn. <!-- [2026-12-08 11:30 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 2 -->
- [x] `dev link-core` chỉ đổi máy dev — `packages/cli/test/link-core.test.mjs`: app import chạy mã của bản open-silk cạnh bên; `git status` sạch (package.json, lockfile không đổi); chạy lại được; `--undo` trả đúng bản ghim (kể cả khi `pnpm install` chen giữa); `CI` / `NODE_ENV=production` ⇒ từ chối. Thử thêm trên open-cake thật: nối ⇒ `@bizcity/platform` chạy mã beta.9 tại chỗ, gỡ ⇒ về beta.8 ghim, git sạch. <!-- [2026-12-07 10:11 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 3 -->
- [x] `module new` — `packages/cli/test/module-new.test.mjs`: module sinh ra qua `inspectModuleDir`, nạp bằng SDK thả vào (action manifest = action thực thể), migration chạy thật bằng `runModuleMigrations` và bảng đạt luật D4 (tenant_id, RLS, FORCE, chính sách); không ghi ngoài thư mục mới, không ghi đè; khuôn không mang chuỗi nghiệp vụ cứng (R-PLAT-1). Rút từ open-ketoan `moduleNew` @ d2311968. Khoá có `-` bị từ chối tạm: lõi chưa cho thực thể trong module có `-` (`entity.ts` KEY_RE) — báo chủ. <!-- [2026-12-07 10:11 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 3 --> **Đã gỡ (2026-12-07):** KEY_RE của `entity.ts` / `screen.ts` cho `-` ở đoạn module (cùng khuôn id action, sự kiện, quyền); `module new stock-count` sinh `stock-count.item`, schema `mod_stock_count`, test chạy migration thật. <!-- [2026-12-07 06:51 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 -->
- [x] `module check` (D1: `module new / check / list`) — `packages/cli/test/module-check.test.mjs`: không CSDL; module thả vào do `module new` sinh và module tĩnh của app đều ĐẠT; bắt action khai mà không định nghĩa, khoá lệch, sai tiền tố, trùng action với module khác, JSON hỏng, nạp lỗi. Luật manifest = `inspectModuleDir` của module-sdk (không viết luật thứ hai). <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] S005-ML-3 module check -->
- [x] `template list / check / digest / create` — `packages/cli/test/template.test.mjs`: gọi hàm xuất của `tools/opensilk-template.mjs` (lane I, không sửa) từ bản open-silk như `doctor --tim`; `list` / `check` / kế hoạch `create` trùng kết quả hàm của công cụ; `create` chép đúng tệp, thay tham số, ghi lock, không ghi đè (TPL-6); khuôn bị sửa ⇒ TPL-4, `digest --write` chỉ đổi trường digest, lõi không khớp ⇒ TPL-3; lỗi TPL-* thoát 1, dùng sai / không có bản open-silk thoát 2. <!-- [2026-12-07 10:46 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 4 -->
- [x] một lệnh mở rộng giả của app chạy qua D3 — `packages/cli/test/at35-cli.test.mjs` ③: khai ở `package.json` `"bizcity": { "cli": "./bizcity.cli.mjs" }`, lệnh app trùng lệnh lõi bị từ chối. <!-- [2026-12-08 10:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 -->

Đợt 1 (AT-35) còn có, ngoài danh sách trên: `status`, `module list / enable / disable` (từ xa, cùng action REST / MCP), `migrate plan / apply`, `module install / uninstall` (`--dry-run`). Rút từ open-ketoan `packages/cli` @ `d2311968`: khuôn cờ, mã thoát, `BIZCITY_SERVER` / `BIZCITY_API_KEY`. Phần còn lại của bản gốc gắn với repo open-ketoan (selfcheck, vitest, starter-module) nên chưa rút.

**`published`** — có trong bản phát hành lõi.

**`reused`** — một app **khác** open-ketoan (open-cake hoặc open-kiot) dùng `bizcity` từ lõi; open-ketoan đổi tên gói và cắm lệnh kế toán (D4).
