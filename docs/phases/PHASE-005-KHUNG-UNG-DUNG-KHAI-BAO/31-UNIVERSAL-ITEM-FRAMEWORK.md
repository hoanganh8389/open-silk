# PHASE-005 · 31 — Universal Item Framework: audit hiện trạng và kế hoạch (UIF-OS-1)

<!-- [2026-12-05 07:40 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-1 -->

> **Chuẩn gốc:** open-platform [`bizcity_item_lifecycle@1`](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/standard/BIZCITY-ITEM-LIFECYCLE-v1.md) 1.0.0 (PR #67) · **Giao việc:** [PHASE-002](https://github.com/hoanganh8389/bizcity-platform/tree/main/docs/phases/PHASE-002-UNIVERSAL-ITEM-FRAMEWORK) · **Lane:** T (catalog / registry)
> **Ghim:** open-core `54aeb9b` (main lúc audit, 2026-12-05). Chỉ **đọc mã + chạy test của phần mới**; chưa chạy migration thật hay ca đầu-cuối nào → mọi chỗ "chưa kiểm" ghi rõ, không suy diễn.

## 1. Hiện trạng theo lớp

| Lớp UIF | Đã có ở open-core (đọc mã) | Thiếu | Quyết định |
|---|---|---|---|
| Item Master | `@bizcity/catalog` part `item`: `cc_items` (bảy trường lõi, `status` draft/active/retired), `cc_item_codes` (sku/barcode/alias/external, hiệu lực theo ngày, chỉ thêm), ULID bất biến, biến thể một tầng | **không có cột loại** (`type_key`/phiên bản): mặt hàng chưa biết mình thuộc loại nào | **extend**: cột loại additive (UIF-OS-2b) |
| Phân loại | `category` (`cc_categories`, kind category/brand); `ITEM_KINDS` ở `contracts/item-master.ts` (goods, material, finished, service, tool, asset, gift, packaging, other) | **`item_classes` (DM20) không có ở open-core** — chỉ open-ketoan; `ITEM_KINDS` không có "vật tư tiêu hao" riêng như sáu hồ sơ | **keep** `ITEM_KINDS` làm phân loại hạch toán (khái niệm khác, chuẩn §3); ánh xạ ở open-ketoan (UIF-KT-1) |
| Item Type Registry | **chưa có** | toàn bộ | **mới, nhỏ:** `core/item-types.ts` (trong tiến trình, như `ports.ts`) — **xong ở PR này** |
| Capability Registry | **chưa có** (sổ năng lực nằm ở chuẩn open-platform) | sổ + cổng chặn server | **xong ở PR này:** sổ 30 năng lực vendored (`item-lifecycle-golden.ts`, sha đối chiếu), `assertItemCapability` |
| Lifecycle Policy | `core/documents.ts`, `document-spine.ts`: chứng từ + `document_links` đủ chín vai (`DOC_LINK_ROLES`) — **dùng lại được** cho `link` | guard chuyển có `keys`; ghi `document_links` theo chuyển; outbox / idempotency cho chuyển | **extend** (UIF-OS-4); phần kiểm tra chuyển hợp lệ xong (`itemTransition`) |
| Field Registry | `defineEntity`, `field.*`, `registerField` (trường mở rộng có tiền tố app, `kind:'ref'` chưa hỗ trợ), `validators` | gắn **trường theo loại**; chưa kiểm `storage:'meta'` / form tự sinh cho loại | **extend** (UIF-OS-5), cần đọc `20-ENTITY-REGISTRY.md` + chạy |
| Kho / lô / serial / thẻ tài sản / custody | **không thuộc open-core** (open-ketoan: `inventory_movements`, `assets`, 0205, 0206) | — | giữ ở open-ketoan; open-silk chỉ gọi qua cổng (UIF-R07) |

## 2. Làm trong PR này (UIF-OS-1 + phần lõi UIF-OS-2 / 3 / 4)

1. `@bizcity/contracts`: `item-lifecycle.ts` (kiểu, `itemTypeDefSchema` `.strict()`, `validateItemType`, `uifTraceKeys`) + `item-lifecycle-golden.ts` (**tệp sinh** từ open-platform bằng `tools/uif-sync-golden.mjs`; `--check` báo lệch).
2. `@bizcity/platform`: `core/item-types.ts` — `defineItemType` (kiểm theo hồ sơ vàng, kế thừa loại ≤ 3 tầng không bỏ bớt của cha, tăng `version` mới đăng ký lại, bản cũ vẫn đọc được), `assertItemCapability` (FORBIDDEN), `availableItemTransitions` / `itemTransition` (CONFLICT khi đi tắt).
3. Test `packages/platform/test/item-types.test.mjs` (10 ca): sáu hồ sơ vàng đăng ký được; UIF-AT01 (loại thứ N từ cấu hình, 0 mã, 0 DDL — **mức khai báo**); UIF-AT03; khai báo không chứa SQL / bảng / mã; `link` + `keys`; kế thừa; phiên bản; cổng server; đối chiếu sha với bản chủ (cần `BIZCITY_PLATFORM_DIR`, không có thì SKIP).

## 2b. Quyết định lưu loại (chủ chốt 2026-12-05, UIF-OS-2b) <!-- [2026-12-05 08:15 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-2b -->

Chấm lean (số bảng, một nguồn chủ, LEAN-1…5, lệch dữ liệu) cho "bảng mới `cc_item_types`": **không chọn**. Lý do: open-ketoan đã có kho loại (`item_classes kind=type` + `nature`, 0201; `products.type_code`; mục đích ở `stock_purposes`; thẻ 0205 / 0206 do Nguyễn Văn Thủy) — bảng mới là kho loại thứ ba. Phân vai: open-ketoan = nghiệp vụ kế toán; OpenSilk = khung vận hành; Trust Engine = kiểm chứng; Open-Setup = triển khai. Khung không mang ngữ nghĩa kế toán (`follow_up`, tài khoản, `purchase_purpose` ở lại open-ketoan).

| Bước | Việc | Trạng thái |
|---|---|---|
| 1 | khai báo loại = cấu hình nạp lúc khởi động (`defineItemType`) | xong (#339) |
| 2 | mặt hàng trỏ về loại: 2 cột nullable `cc_items.type_key`, `type_version` (migration `0912`, không bảng, không chỉ mục, không khoá ngoại); loại phải đã đăng ký, phiên bản ghim lúc gán, đổi loại chỉ khi còn nháp | **xong ở PR này** (test PostgreSQL thật) |
| 3 | adapter mỏng `item_classes` → loại UIF (`goods` / `service` / `tool` / `fixed_asset`) | **việc của open-ketoan** (UIF-KT-1) — lane khác, chưa làm |
| 4 | loại do người dùng tạo lúc chạy: `cc_categories` thêm `kind='type'` + cột `definition jsonb` (hình như `item_classes`) | **chỉ khi có app độc lập cần**; chưa làm |
| 5 | bảng riêng | chỉ nếu đo xong bước 4 không đủ |

**Còn mở cho bước 4:** lịch sử phiên bản định nghĩa loại (để chứng từ cũ đọc loại cũ) — chưa xác nhận dùng lại được `document_versions`; cần đọc `20-ENTITY-REGISTRY` và chạy thử trước khi chọn.

## 3. Còn lại (chưa làm, đừng coi là xong)

| Mã | Việc | Điều kiện |
|---|---|---|
| UIF-OS-2b | ~~lưu loại ở CSDL~~ → đã chốt hướng lean (mục 2b): bước 2 xong; bước 4 chờ nhu cầu | — |
| UIF-OS-3b | action `catalog.item-type.*` (draft → duyệt → publish, Q-UIF-6) — chỉ khi làm bước 4 | sau bước 4 |
| UIF-OS-4 | chuyển ghi `document_links` + `keys` lên bản ghi, outbox, idempotency | cổng `ctx.documents.link`; chạy PostgreSQL thật |
| UIF-OS-5 | trường tuỳ biến theo loại, form / danh sách / MCP tự sinh | **xong lõi + bảng, xuất, nhập hàng loạt** <!-- [2026-12-06 01:40 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-5 -->: `fields` trong loại + `catalog.item.fields[.set]` (MCP có), giá trị ở `entity_field_values`, UIF-C11. Chưa: cột danh sách và nhập / xuất từ trường tuỳ biến; chuẩn open-platform thêm `fields` (1.2.0) |
| UIF-OS-6 | template khai sáu hồ sơ; thử UIF-AT01 trên app thật | **xong phần template** <!-- [2026-12-06 01:45 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-6 -->: [`templates/item-lifecycle-app`](../../../templates/item-lifecycle-app/README.md), UIF-C12 (8/8 PostgreSQL thật; tạo ra thư mục ngoài repo vẫn 8/8). Chưa: thử trên app thật (open-ketoan, UIF-KT-1) |
| facade registry | đăng `item-type` vào `registry-index.ts` (`REGISTRY_KINDS`) | **xong** (`item-type`, `item-event` trong `REGISTRY_KINDS`; chủ giao 2026-12-06) <!-- [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 --> |
## 4. Rủi ro / chưa kiểm

- Hồ sơ vàng sống ở open-platform, mã chỉ giữ bản chép: sai lệch bắt bằng sha khi test có `BIZCITY_PLATFORM_DIR`; CI open-core **không** có repo kia ⇒ ca đó SKIP trong CI. Việc chốt: cho CI checkout open-platform hoặc ghim sha trong `tools/uif-sync-golden.mjs --check` (làm khi CI chạy lại được).
- Registry trong tiến trình **mất khi khởi động lại** nếu loại do người dùng tạo; chỉ đúng cho loại khai bằng mã / module. Bước 2b giải quyết.
- Chưa có `type_version` trên chứng từ thật (UIF-R08) — mới có ở kiểu và `keys`.
