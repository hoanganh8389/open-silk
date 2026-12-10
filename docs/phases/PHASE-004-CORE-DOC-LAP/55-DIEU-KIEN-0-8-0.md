# PHASE-004 · 55 — Điều kiện chốt 0.8.0 (bản chính thức, hết beta)

<!-- [2026-12-10 08:02 PM Johnny Chu - Chu Hoàng Anh] DK-080 — chủ chỉ đạo 2026-12-10: "lập danh sách điều kiện để sau tự chủ động" -->

> **Mục đích:** 0.8.0 không chờ ai nhớ. Bảng dưới là điều kiện đo được; khi đủ ĐẠT, **lane R tự mở phát hành 0.8.0** theo quy trình phát hành thường lệ, không hỏi lại chủ.
> Chỉ hỏi chủ khi muốn **đổi, miễn hoặc hoãn** một điều kiện (ghi quyết định vào §4).
> Nguồn: kế hoạch 0.8 ([50 §3](50-KE-HOACH-0-8.md)), Trust ([TE-0 §13](../../trust/TE-0-KIEM-KE.md)), UAR ([50-NGHIEM-THU](../../uar/50-NGHIEM-THU.md)), [LOI-DA-GAP](../../LOI-DA-GAP.md).

## 1. Khi nào đo

- **Sau mỗi bản beta** (bước cuối của PR phát hành): lane R chạy các lệnh ở cột "Đo bằng", sửa cột "Hôm nay" và ngày đo ở §2.
- Bất kỳ phiên nào thấy một điều kiện vừa đạt (vd PR đóng L-xxx) cũng được sửa ô đó, kèm PR / bằng chứng.
- Ô chỉ ghi **ĐẠT** khi có lệnh chạy thật hoặc PR đã merge làm bằng chứng. Bỏ qua, chưa chạy, "chắc là xong" ⇒ **CHƯA**.

## 2. Bảng điều kiện

Đo lần đầu: 2026-12-10, open-silk `main` `a62d9339` (0.8.0-beta.17).

| # | Điều kiện | Đo bằng | Hôm nay | Ai làm |
|---|---|---|---|---|
| D1 | Ranh giới lõi bằng 0, không ngoại lệ (mục tiêu gốc của 0.8) | `node tools/kiem-ranh-gioi.mjs --strict` | **ĐẠT** — 0 vi phạm, sổ nợ 0 | — |
| D2 | Không còn phần chuyển tiếp kế toán trong lõi: gói `accounting-contracts`, khu `ketoan-legacy`, `authz-ketoan-legacy`, `migrate-ketoan-legacy` | `git ls-files \| grep -iE "ketoan-legacy\|accounting-contracts\|authz-ketoan\|migrate-ketoan"` ra rỗng | **ĐẠT** — rỗng | — |
| D3 | Lỗ hổng phụ thuộc đã nâng: `kysely` ≥ 0.28.17, `zod` 4 | `packages/platform/package.json` | **ĐẠT** — kysely 0.28.20, zod 4.6.7 | — |
| D4 | `fastify`, `kysely`, `zod`, `pg` là **peerDependencies** của `@bizcity/platform` (app cấp một bản, hết lỗi hai bản) — phá vỡ đóng gói, chỉ làm ở 0.8.0 ([50 §4b](50-KE-HOACH-0-8.md)) | `node -e "console.log(require('./packages/platform/package.json').peerDependencies)"` có đủ 4 tên | **ĐẠT** <!-- [2026-12-10 08:24 PM Johnny Chu - Chu Hoàng Anh] DK-080 D4 --> trên `main` sau PR `feat/d4-peer-deps`: platform (4), server (fastify, kysely), catalog + module-sdk (kysely, zod), contracts (zod) là peer, tgz không còn trong `dependencies`; open-ketoan `dev` cài từ bộ đó: mỗi thư viện một bản, migrate ĐẠT 229 tệp; hai khuôn app khai bốn thư viện | lane R (kèm ghi chú nâng cấp D10; open-ketoan + open-cake khai 4 gói) |
| D5 | Trust lõi: blocker 0, độ phủ 100 %, cổng ĐẠT | `node tools/trust-scoreboard.mjs --run` rồi `--gate` | **CHƯA** — 97.0 · phủ 100 % · **blocker 1** `T01.public-api`: open-ketoan dùng tên lõi chưa khai trong bề mặt (`secretDeclErrors`, `ruleFinding`, `ruleError`…) — L-167 | lane T quyết khai hay thay; lane R đo lại |
| D6 | UAR R1 + R2 đều VERIFIED (R3 / R4 không chặn 0.8.0 — xem §3) | bảng §1 của `docs/uar/50-NGHIEM-THU.md` | **ĐẠT** — R1 7 / 7, R2 18 / 18 | — |
| D7 | Bề mặt API không phá vỡ ngoài danh sách đã ghi ở D10 | `node tools/api-surface.mjs --check` (chụp lại với open-ketoan `origin/dev`, open-cake `origin/main`) | **CHƯA** cho bản 0.8.0; đo 2026-12-10 (`main` + D4): `api-surface --check` phá vỡ 0, thêm 7. Công cụ không đọc `package.json` ⇒ phá vỡ đóng gói (D4) chỉ ở D10. L-183 còn mở <!-- [2026-12-10 08:24 PM Johnny Chu - Chu Hoàng Anh] DK-080 D7 --> | lane R |
| D8 | **open-ketoan** đạt trên bộ tgz ứng viên: build, typecheck, toàn bộ vitest, migration trên CSDL mới | `pnpm run kiem-migration-app -- --tgz dist-release` + nâng ghim ở nhánh tạm của open-ketoan, chạy `npm run build && npm run typecheck && npm test` | **CHƯA** — open-ketoan ghim beta.16; migration trên bộ beta.17 ĐẠT 229 tệp (2026-12-10) | lane R đo; open-ketoan nâng ghim sau khi phát hành |
| D9 | **open-cake** đạt trên bộ tgz ứng viên | `node tools/ma-tran-app.mjs --chay-that` (cần `CAKE_TEST_DATABASE_URL`) | **CHƯA** — open-cake ghim **beta.10**; L-158 (nâng kysely) mở | open-cake nâng ghim; lane R đo |
| D10 | Ghi chú nâng cấp 0.7 → 0.8 liệt kê **mọi** phá vỡ (D4, đường import đã xoá, tên đổi trong api-surface) kèm cách sửa | tệp `docs/UPGRADING-0.8.md` có, CHANGELOG 0.8.0 trỏ tới; mỗi phá vỡ của `api-surface --check` có một dòng | **ĐẠT** <!-- [2026-12-10 08:24 PM Johnny Chu - Chu Hoàng Anh] DK-080 D10 --> [docs/UPGRADING-0.8.md](../../UPGRADING-0.8.md): peer deps, zod 4 / kysely 0.28, phần kế toán đã xoá (beta.3–7), đổi hành vi, migration 0016–0025, app phủ migration lõi. Viết lại khi có phá vỡ mới | lane R |
| D11 | Lỗi P0 chặn lõi đã đóng (hoặc chủ hoãn ở §4): L-120, L-135, L-158, L-166, L-167, L-182, L-183, L-204 | trạng thái từng dòng ở `docs/LOI-DA-GAP.md` / CLAIMS | **ĐẠT** <!-- [2026-12-10 09:19 PM Johnny Chu - Chu Hoàng Anh] DK-080 D11 — đóng 8 / 8 --> <!-- [2026-12-10 09:00 PM Johnny Chu - Chu Hoàng Anh] DK-080 D11 --> — 8 / 8 đóng: L-204 (#617), L-135, L-183, L-167, L-158, L-166 (#622); L-120 (`byHost` miễn — chủ quyết, §4), L-182 (env nạp lười, PR L-182) | lane R / T theo cột chủ của từng dòng |
| D12 | Cổng phát hành chạy đủ trên chính bộ 0.8.0: chuỗi `pnpm test` (chỉ còn ca chập chờn đã biết, chạy lại riêng qua), `kiem-ban-phat-hanh`, `kiem-migration-app`, A04 `app-tren-ban-phat-hanh` | quy trình phát hành thường lệ (bằng chứng Evidence Ledger) | đo lúc phát hành | lane R |
| D13 | Ít nhất **một bản beta cuối** (ứng viên) không có thay đổi phá vỡ nào sau nó, cả hai app đã chạy trên bản đó | so `api-surface` giữa beta cuối và 0.8.0; D8 + D9 đo trên beta cuối | **CHƯA** | lane R |

Không chặn nhưng ghi lại: CI GitHub đang khoá do thanh toán (L-67 — merge chưa có kiểm độc lập). Phát hành tại máy bằng Evidence Ledger vẫn hợp lệ; khi CI mở lại, bản 0.8.0 nên đi qua `release.yml`.

## 3. Không thuộc 0.8.0

- UAR R3 / R4 chưa xong: AT-26 (open-cake qua Runner, PARTIAL), AT-27 (open-ketoan qua Runner), AT-29 (Item Master, thiếu tài liệu gốc), AT-32 (Open-Setup) — đích 0.9.
- Lỗi P0 của app mẫu / giao diện (L-29, L-33, L-36, L-125, L-160) và quy trình (L-65, L-68, L-74, L-92, L-129): theo dõi riêng, không chặn bản lõi.
- Danh sách ở [50 §5](50-KE-HOACH-0-8.md).

## 4. Quyết định của chủ (đổi / miễn / hoãn điều kiện)

| Ngày | Điều kiện | Quyết định |
|---|---|---|
| 2026-12-10 | D11 · L-120 | `byHost` (`db/site-registry.ts`) **miễn** `kiem-dem` có lý do: tra site theo tên máy, chạy trước hệ đệm `defineCache` của lõi (chủ: "byhost miễn") <!-- [2026-12-10 09:19 PM Johnny Chu - Chu Hoàng Anh] DK-080 D11 --> |
| 2026-12-10 | D11 · L-182 | Làm trước 0.8.0, không hoãn (chủ: "tiếp") <!-- [2026-12-10 09:19 PM Johnny Chu - Chu Hoàng Anh] DK-080 D11 --> |

## 5. Thứ tự gợi ý

1. D11 + D5 (lỗi P0, blocker Trust) — không phá vỡ, làm ở các beta kế tiếp.
2. D4 + D10 cùng một beta (beta cuối, ứng viên): peer dependencies là phá vỡ, ghi chú nâng cấp viết cùng lúc.
3. open-ketoan + open-cake nâng lên beta ứng viên (D8, D9, D13).
4. D7 + D12 trên bộ 0.8.0 ⇒ lane R phát hành 0.8.0, rồi sửa §2 thành "đã phát hành".
