# 60 — Đánh giá tiến độ tách open-ketoan ⇄ open-silk

<!-- [2026-12-01 06:42 PM Johnny Chu - Chu Hoàng Anh] S004-DG — đánh giá tiến độ tách để open-ketoan chính thức dùng lõi open-silk độc lập, bản mới nhất (chủ giao 2026-12-01) -->

> **Đo ngày 2026-12-01** trên open-ketoan `dev` ba9b560 và open-silk `main` 6b378a9. Mọi số dưới đây là số đo lại hôm đó, không chép từ tài liệu cũ.
> **Mục tiêu:** open-ketoan bỏ nền riêng (`packages/{platform, contracts, module-sdk}`) và chạy trên **bản phát hành mới nhất** của open-silk, cài từ Release — không còn chép mã lõi.
> Đọc cùng: [10 — bản đồ tương thích](10-BAN-DO-TUONG-THICH-OPEN-KETOAN.md) (§7 cổng, §7.1 các bước) · [20 — diễn tập](20-DIEN-TAP-NANG-CAP.md) · [50 — kế hoạch 0.8](50-KE-HOACH-0-8.md) · [CHECKLIST](CHECKLIST.md).

## 1. Kết luận

1. **Chưa đổi nguồn.** open-ketoan vẫn chạy trên nền riêng `@bizcity/platform` **0.1.0** — kể cả bản Docker trên máy (cổng 8088). Vì vậy giao diện chưa thể ghi "Open Silk phiên bản x": lõi đang chạy không phải open-silk.
2. **Về kỹ thuật, dòng 0.7 đã sẵn sàng.** Khớp tên 656 / 656 import; ma trận `--strict`, làn tgz và làn chạy thật đạt trên 0.7.3; diễn tập nâng cấp CSDL dev đạt. Còn **một** chỗ trôi (cột `supplier_products.tax_code`) phải chép sang lõi trước.
3. **"Bản mới nhất" đang dịch chuyển.** `main` của open-silk vừa lên **zod 4.6.7 · kysely 0.28.20 · fastify-type-provider-zod 7.0.0** (dfb754f, SEC-1, chủ duyệt 2026-12-01). Với `main`, open-ketoan có **52 lỗi kiểu mới**: 51 do zod 3 → 4, 1 do trôi `tax_code`. Kế hoạch [50 §4b](50-KE-HOACH-0-8.md) xếp việc nâng này vào 0.8; nay nó đã nằm trên `main` trước khi open-ketoan đổi nguồn.
4. **Đề xuất — hai bước, không gộp:** **(a)** đổi nguồn trên **dòng 0.7** (đã phát hành tới **0.7.7**) (dòng 0.7, zod 3; nhánh phát hành cắt từ thẻ `v0.7.4`, chỉ thêm phần bắt trôi). **(b)** Lên 0.8 (zod 4) bằng một PR riêng của open-ketoan, sau khi chạy ổn trên 0.7.5. Gộp hai việc thì khi test hỏng sẽ không biết do đổi nguồn hay do zod 4.

## 2. Phiên bản

| Bản | Ngày | open-ketoan dùng được? | Ghi chú |
|---|---|---|---|
| 0.7.0 | 2026-11-29 | ✗ | `exports` của gói phát hành còn điều kiện `development` (trỏ `./src/*.ts`) |
| 0.7.1 | 2026-11-29 | ✓ | bản đầu tiên đổi nguồn được |
| 0.7.2 | 2026-11-30 | ✓ | sửa tranh chấp tạo vai module, bắt trôi, migration 0012 |
| 0.7.3 | 2026-11-30 | ✓ | bảo mật: fastify 5.12.8 (app phải ghim cùng bản), 0013–0015 |
| 0.7.4 | 2026-12-01 | ✓ (thiếu `tax_code`) | LOI-DA-GAP L-01, L-02, L-11, L-12 |
| 0.7.5 | 2026-12-01 | ⚠️ việc nền lỗi mỗi giây (K-12) | <!-- [2026-12-01 08:51 PM Johnny Chu - Chu Hoàng Anh] S004-DG — 0.7.5…0.7.7 dòng bảo trì release/0.7 --> nhánh bảo trì `release/0.7` (từ `v0.7.4`, zod 3); bắt trôi `tax_code`; công cụ K-4 / K-5 |
| 0.7.6 | 2026-12-01 | ✗ cài **mới** dừng ở 0012 (K-12b) | sửa K-12 (0012 "chạy") — CSDL cũ đạt, CSDL mới hỏng |
| **0.7.7** | 2026-12-01 | ✓ | **bản để đổi nguồn**: `runLast` — 0012 áp sau migration app; chạy thật trên CSDL mới đạt trước khi phát hành |
| `main` (chưa phát hành) | — | ✗ — 51 lỗi kiểu mới | zod 4, kysely 0.28, fastify-type-provider-zod 7 (có sẵn K-12, K-12b) |

## 3. Tiến độ theo hạng mục

**CHECKLIST PHASE-004:** 25 ☑ · 9 ◐ · 18 ☐ · 1 ⛔ (53 mục). Phần phục vụ đổi nguồn (W1, W2) gần xong; W3–W5 (máy chủ chung, sự kiện, đồng bộ) là việc của lõi, **không chặn** đổi nguồn.

| Nhóm | Trạng thái | Còn lại |
|---|---|---|
| **W1 — tương thích, diễn tập** | ☑ phần lớn | W1-4 (`0187` + `coveredBy`) và W1-5 (`scripts/dien-tap-nang-cap.sh`) ở phía open-ketoan; W1-6: diễn tập trên **bản sao CSDL thật** |
| **W2 — ranh giới lõi** | ☑ / ◐ | khu cách ly `ketoan-legacy` đã có; **xoá khu cách ly** (W2-7) chỉ sau khi đổi nguồn — kế hoạch 50, đợt A → B → C |
| **Sổ nợ ranh giới** (`kiem-ranh-gioi`) | 158 → **69** | 26 khu cách ly · 19 cổng sổ cứng · 22 vai / quyền kế toán · 2 tệp chuyển tiếp — tất cả trả ở 0.8 |
| **Công cụ đổi nguồn** | ☑ | codemod `ketoan-0.7.mjs` (7 điểm vào, `--ban`, `sharedVersions`), `dong-goi`, ma trận, `bat-troi`, bộ đo bất biến |

## 4. Cổng đổi nguồn ([10 §7](10-BAN-DO-TUONG-THICH-OPEN-KETOAN.md))

| Cổng | Đo gần nhất | Trạng thái |
|---|---|---|
| ① Ma trận: khớp tên, lỗi kiểu MỚI = 0, làn chạy thật | 2026-12-01 · dev ba9b560 × `main`: tên **656 / 0 thiếu**; kiểu **52 MỚI** (zod 4 + `tax_code`) · 2026-11-30 · 6acfd6f × 0.7.3: **đạt** | ✅ trên 0.7.x · ❌ trên `main` |
| ② `npm test` của open-ketoan trên gói Release ≥ trên nền riêng | 2026-11-30 · làn tgz 0.7.3: đạt (open-ketoan dev chạy đủ trên lõi: 3240 qua / 23 hỏng = như nền riêng, hỏng duy nhất do lõi là G-6 đường dẫn) | ✅ — đo lại trên 0.7.5 |
| ③ Diễn tập nâng cấp, bất biến lệch = 0 | CSDL dev + bản cài trên máy: **đạt** · bản sao **CSDL thật**: chưa | ◐ — cần `pg_dump` + `DATA_DIR` thật (chủ cung cấp) |
| ④ Không chồng dòng CLAIMS | sau open-ketoan #827: còn **NT-MH-032** (`packages/platform/src/db/types.ts`) — mã đã merge (#813, #814), dòng chờ **dấu duyệt migration 0195** của chủ | ◐ — chủ đóng dấu |

**Phía open-ketoan** (phát hành 0.2.0 trên nền riêng trước, rồi mới đổi nguồn — `docs/ops/PHAT-HANH-0.2.0.md`):
- Đợt 1 đã vào `dev` (#825): typecheck đạt mọi workspace; `npm audit` mức cao 9 → 5; DG-DB-2 hết báo nhầm.
- `npm test` trên `dev` (PostgreSQL riêng, sạch): 22 ca hỏng / 17 tệp, **như nhau trước và sau đợt 1** — hỏng có sẵn, giao đợt 2 (#804).
- Đợt 2 (#804) và đợt 3 (#807 nhóm an toàn, #808 CHANGELOG) chưa làm.

## 5. Khoảng trống và xung đột

| Mã | Khoảng trống / xung đột | Ảnh hưởng | Ai xử lý |
|---|---|---|---|
| **K-1** | `main` đã lên zod 4 / kysely 0.28 trước khi open-ketoan đổi nguồn — trái thứ tự ở [50 §4b](50-KE-HOACH-0-8.md) | đổi nguồn thẳng lên `main` ⇒ 51 lỗi kiểu + đổi hành vi zod 4 | lane R: nhánh phát hành 0.7.5 từ `v0.7.4`; ghi lại thứ tự ở 50 |
| **K-2** | Trôi: `supplier_products.tax_code` (open-ketoan 0195, NT-MH-032) chưa có ở `ketoan-legacy/db-types.ts` | 1 lỗi kiểu (`gia-mua.ts`) | lane R: `bat-troi --kieu-bang`, phát hành 0.7.5, cập nhật `troi-ketoan.json` |
| **K-3** | Dòng NT-MH-032 còn mở (chờ dấu duyệt 0195) | chặn cổng ④ | **chủ** |
| **K-4** | `tools/doi-nguon/bat-troi.mjs --do` hỏng trên Windows: `git log --format=%h\ %s` qua `cmd` ⇒ `bad revision '%s'` | bước 0 của §7.1 không chạy được trên máy này | lane R |
| **K-5** | Ma trận dựng lõi bằng `node_modules` cũ khi `pnpm-lock.yaml` đã đổi ⇒ lỗi giả (`ZodObject requires 1–5 type arguments`) | đo sai, mất thời gian | lane R: ma trận chạy `pnpm install --frozen-lockfile` trước khi dựng |
| **K-6** | CHECKLIST lệch thực tế: W1-7 còn ⛔ (claim đã nhả ở #827), W2-6 ghi "PR 0.7.0 mở" (đã phát hành tới 0.7.4), W1-13 ghi bắt trôi tới c60e027 (`troi-ketoan.json` ghi 6acfd6f) | đọc sai tiến độ (L-68) | lane R: sửa cùng PR bắt trôi |
| **K-7** | CI GitHub của cả hai repo đang bị khoá (thanh toán) | mọi PR chỉ kiểm trên máy cục bộ (L-67) | **chủ** |
| **K-8** | open-silk #168 (`examples` vào workspace) ghim zod 3 / kysely 0.27 — lệch `main` | `examples` dùng hai bản zod | lane R: cập nhật #168 |
| **K-9** | open-ketoan còn **53 tệp mã + 21 tài liệu** trỏ thẳng nền riêng ([10 §8](10-BAN-DO-TUONG-THICH-OPEN-KETOAN.md)) | hỏng ngay khi xoá nền riêng | PR đổi nguồn (bước 5 của §7.1) |
| **K-10** | Web của open-ketoan không dùng `@bizcity/web-shell` ⇒ không có chân trang "Open Silk phiên bản x" | người dùng không biết lõi nào đang chạy | open-ketoan (dòng CLAIMS riêng): chân trang đọc `core.meta.about` **sau** khi đổi nguồn |
| **K-11** | 0.7.4 được phát hành từ một phiên khác, trong khi LANES ghi lane R là người phát hành duy nhất — **đã rõ**: lane I phát hành 0.7.4 theo chỉ đạo của chủ (ghi đầu mục 0.7.4 của CHANGELOG) | hai nơi phát hành ⇒ lệch số / ghi chú | **chủ** xác nhận có giữ luật "chỉ lane R" |
| **K-12** | <!-- [2026-12-01 08:51 PM Johnny Chu - Chu Hoàng Anh] S004-DG K-12 --> Migration lõi 0012 bị **hoãn** cho CSDL open-ketoan nhưng `core/peer-delivery.ts` đọc cột của nó cho mọi kênh (webhook module `tgs-wp`) ⇒ việc nền lỗi mỗi giây sau đổi nguồn. Ma trận / typecheck / vitest không thấy — chỉ ảnh Docker chạy thật mới thấy | **đã sửa 0.7.6** (#181, #182): loại quyết định thứ ba "chạy" | lane R |
| **K-12b** | 0.7.6 cho 0012 "chạy" nhưng bộ chạy xếp theo số ⇒ CSDL **mới** áp 0012 trước migration app tạo `event_deliveries` ⇒ cài mới dừng | **đã sửa 0.7.7** (#184, #185): `MigrationHooks.runLast`; ghi chú v0.7.6 có cảnh báo | lane R |
| **K-13** | Hành vi lõi 0.7 khác nền riêng mà app nhìn thấy: (a) `dispatchOnce` **bỏ qua** consumer external — webhook app giao bằng `dispatchPeersOnce` (job `peer-delivery`), mỗi lượt một mẻ nhỏ; (b) lỗi giao ghi `<kênh>: http:500` (cũ `HTTP 500`); (c) `/system/health` `kernel` = phiên bản lõi open-silk (cũ = phiên bản app); (d) quyền kế toán (`catalog:*`, `ledger:read`, `payments:approve*`, `periods:lock`) nằm ở `core/authz-ketoan-legacy.ts`, không còn trong `core/authz/catalog.ts` | 3 tệp test open-ketoan hỏng **chỉ** khi lên lõi (`apps`, `self-service`, `phan-quyen-tgs`) — đã sửa trong bản đổi nguồn (chưa commit), thư viện TGS sinh lại **không đổi** | PR đổi nguồn ở open-ketoan; ghi vào [10 §3](10-BAN-DO-TUONG-THICH-OPEN-KETOAN.md) |

## 6. Lộ trình đề xuất

| Bước | Việc | Ai | Điều kiện xong |
|---|---|---|---|
| 1 | Chủ đóng dấu migration 0195; đóng dòng NT-MH-032 | chủ · kiennt | CLAIMS không còn dòng chồng phạm vi đổi nguồn |
| 2 | Sửa K-4, K-5; bắt trôi `tax_code`; sửa CHECKLIST (K-6) | lane R | `bat-troi --do <da_bat_toi> origin/dev` = 0 tệp |
| 3 | ✅ Phát hành **0.7.7** từ nhánh `release/0.7` (0.7.5 bắt trôi → 0.7.6 K-12 → 0.7.7 K-12b) | lane R | ma trận `--strict` + làn tgz + làn chạy thật đạt trên dev mới nhất |
| 4 | Diễn tập trên bản sao CSDL thật | lane R + chủ cấp bản sao | bất biến lệch = 0 (cổng ③) |
| 5 | open-ketoan phát hành **0.2.0** trên nền riêng (đợt 2, 3 của PHAT-HANH-0.2.0) | người giữ mã · chủ | cổng RELEASE.md xanh, tag `v0.2.0` |
| 6 | **PR đổi nguồn** ở open-ketoan theo §7.1 với `--ban 0.7.7` + sửa 53 tệp / 21 tài liệu (K-9) + chân trang (K-10) | lane R (dòng CLAIMS) | build, `npm test` không kém nền riêng, diễn tập đạt; giao diện ghi "Open Silk phiên bản 0.7.5" |
| 7 | Lên **0.8** (zod 4, kysely 0.28) — PR riêng; rồi ba đợt A → B → C của kế hoạch 50, lõi xoá khu cách ly | lane R + open-ketoan | sổ nợ ranh giới về 0 |

Bước 5 và bước 2–4 chạy song song. Nếu chủ muốn đổi nguồn **trước** 0.2.0, đổi thứ tự 5 ↔ 6 — đánh đổi: không còn mốc "0.2.0 nền riêng" để so khi diễn tập.

## 7. Thế nào là "chính thức dùng open-silk độc lập"

- [ ] `packages/{platform, contracts, module-sdk}` không còn trong repo open-ketoan; `package-lock.json` không còn mục của các gói đó.
- [ ] Mọi `@bizcity/*`, `@ketoan/contracts` cài từ URL tgz của **một** Release open-silk (cùng một số phiên bản).
- [ ] `fastify`, `zod`, `kysely`, `fastify-type-provider-zod`, `pg` của app cùng bản với lõi (codemod `sharedVersions`).
- [ ] `npm run build`, typecheck, `npm test` của open-ketoan không kém nền riêng; diễn tập trên bản sao CSDL thật đạt.
- [ ] Giao diện và `core.meta.about` ghi đúng "Open Silk phiên bản x.y.z" của lõi đang chạy.
- [ ] Ma trận của open-silk chạy open-ketoan ở mọi PR lõi (đã có), làn tgz bật mặc định.

## 8. Chủ cần quyết định

| # | Câu hỏi | Đề xuất |
|---|---|---|
| Q-DG-1 | Đổi nguồn lên dòng **0.7 (zod 3)** trước, hay chờ lên thẳng **0.8 (zod 4)**? | **chủ chốt 2026-12-01: dòng 0.7 trước** — bản dùng: 0.7.7 |
| Q-DG-2 | Đóng dấu migration 0195 (NT-MH-032)? | đóng — mã đã merge |
| Q-DG-3 | Cấp bản sao CSDL thật (ẩn danh) cho cổng ③? | cần trước bước 6 |
| Q-DG-4 | 0.2.0 trên nền riêng **trước** hay **sau** đổi nguồn? | trước (PHAT-HANH-0.2.0 §3) |
| Q-DG-5 | Ai được phát hành open-silk (K-11)? | chỉ lane R, như LANES |
