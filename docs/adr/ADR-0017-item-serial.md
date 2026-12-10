# ADR-0017 — Item Serial: định danh từng đơn vị vật lý thuộc lõi (`item_serials`, `seri_item_id`)

<!-- [2026-12-10 12:12 AM Johnny Chu - Chu Hoàng Anh] DU-I5 — ADR-0017, theo đặc tả chuyển giao Document × UIF v1.1 §I5 (chủ giao 2026-12-09, "UIF bắt buộc có item_serials do OpenSilk sở hữu") -->

**Trạng thái:** Chấp nhận về hướng (chủ chỉ đạo 2026-12-09 ở đặc tả v1.1 §I5 và §11: "UIF bắt buộc có `item_serials` do OpenSilk sở hữu, bảng con của Item Master; dùng `seri_item_id` xuyên suốt"). Các câu hỏi Q-SER-1…3 ở §6 chờ chủ chốt; mã lõi theo phương án đề xuất.
**Lane:** R (lõi; phát hành). **Chuẩn:** bizcity-platform `bizcity_item_lifecycle@1` §2d (bản 1.4.0, cùng đợt). **Kế hoạch:** [PHASE-005 · 33](../phases/PHASE-005-KHUNG-UNG-DUNG-KHAI-BAO/33-CHUYEN-GIAO-DOCUMENT-UIF.md).
**Người đọc:** chủ, lane R / T, maintainer open-ketoan (nhóm tài sản / CCDC — tài liệu 48, 50).

## 1. Bối cảnh — đọc mã thật ngày 2026-12-10

| Nơi | Hiện trạng | Hệ quả |
|---|---|---|
| open-silk `main` `2c47aa8a` | UIF có sổ loại (`item-types.ts`, trong tiến trình), cổng ghi bước `recordItemSteps` (khoá `serial` là chuỗi tự do), hành trình theo mặt hàng. **Không** có bảng hay API định danh từng đơn vị. | App muốn quản lý từng chiếc phải tự dựng định danh. |
| open-ketoan `dev` `396d04ab`, migration 0223 / 0225 | `assets.seri_item_id` (ULID, `DEFAULT bizcity_ulid()`, duy nhất), `track_mode unit / quantity`; ba bảng con mang thêm `seri_item_id` qua trigger; phiếu tài sản ở sổ chứng từ chung ghi `lines[].seri`. Tài liệu 48 định nâng `assets` thành `item_serials`. | Định danh từng chiếc đang ở **bảng nghiệp vụ tài sản có cột kế toán** (nguyên giá, TK, khấu hao): app khác không dùng lại được, và nếu lõi thêm bảng thì có hai nơi cấp cùng một loại ID. |
| bizcity-platform `bizcity_item_lifecycle@1` 1.3.0 | Năng lực `serial_tracking`, khoá `serial`; Q-UIF-4 (2026-12-05): "dùng lô / serial có sẵn; instance chỉ thêm khi UIF-00 chứng minh thiếu". | Tài liệu 48 + 0223 là bằng chứng thiếu; chủ đã chỉ đạo bổ sung (v1.1 §I5). |

## 2. Quyết định

**D1. Một định danh vật lý, do lõi cấp.** `seri_item_id` (ULID 26 ký tự) là định danh duy nhất của một đơn vị vật lý cần quản lý riêng. Lõi cấp (`newId`), không đổi khi đổi mục đích, loại, kho, người giữ, mã thẻ, sửa chữa, bán / trả. `asset_id` / `assets.id` của app là **khoá bản ghi nghiệp vụ** trỏ về `seri_item_id`, không phải định danh vật lý thứ hai. Không thêm `serial_id`.

**D2. Bảng lõi `item_serials` (migration lõi 0025), bảng con của Item Master.** Chỉ giữ định danh + thuộc tính chung: `item_id`, `serial_no` (số hãng nguyên bản) + `serial_norm` (chuẩn hoá để so trùng), `serial_ns` (vùng duy nhất), `code` (mã tem / QR nội bộ, cố định), nguồn phát sinh (`source_doc_ref`, `source_line_key`, `source_ordinal`), người / lúc tạo. **Không** tiền, TK 211 / 242, nguyên giá, khấu hao, phân bổ, thuế (UIF-R07). Lõi không biết bảng mặt hàng của app (`items` của open-ketoan, `cc_items` của catalog) ⇒ **không khoá ngoài `item_id` ở lõi**; app giữ bảng chủ thêm khoá ngoài ở migration của mình, và / hoặc cấp cổng `ITEM_MASTER` để lõi kiểm khi đăng ký (không cấp ⇒ kết quả mang `itemVerified:false`, không im lặng coi là đúng).

**D3. Duy nhất và chống sinh đôi.** `(tenant, source_doc_ref, source_line_key, source_ordinal)` duy nhất: gửi lại / hai phiên cùng nhập không sinh đôi. Số hãng duy nhất theo vùng: `serial_ns = ''` ⇒ trong một `item_id`; `serial_ns` khác rỗng (vd `imei`, `vin`) ⇒ trong cả đơn vị — không mặc định số hãng duy nhất toàn cầu. `code` duy nhất trong đơn vị. Nguồn phát sinh không đổi sau khi ghi.

**D4. Đổi mặt hàng chỉ qua điều chỉnh có duyệt.** `item_id` đã gắn không đổi bằng UPDATE thường (trigger chặn); action điều chỉnh của app đặt `bizcity.serial_reassign = on` trong giao dịch, có quyền + nhật ký. Dữ liệu cũ chưa gắn mặt hàng được `item_id NULL` (cách ly), chỉ qua `adoptExisting + allowMissingItem`; không ghép theo tên.

**D5. Không xoá.** `item_serials` không xoá (trừ `bizcity.purge = on` của lõi). Đơn vị thanh lý vẫn giữ dòng — lịch sử truy được.

**D6. Truy vết đơn vị ↔ dòng chứng từ: `item_serial_lines` (cùng 0025).** Kiểm kê trước khi thêm (đặc tả §I5.3 "chỉ thêm bảng nối khi audit chứng minh thiếu"): `document_links` là chứng từ ↔ chứng từ, không có dòng; `document_versions` là ảnh chụp JSON, không có chỉ mục theo serial; `asset_events` của open-ketoan chỉ cho tài sản, mang payload nghiệp vụ; `inventory_lot_moves` cho lô. **Không bảng nào của lõi** cho tra hai chiều đơn vị ↔ dòng chứng từ, xuyên app. Vì vậy thêm một bảng chỉ-thêm, **chỉ do lõi ghi** qua `recordSerialSteps`, một dòng / (đơn vị, chứng từ, dòng, chuyển). Không thay `document_links`, không thay nhật ký nghiệp vụ của app (`asset_events` giữ payload tài sản, KEEP). Trạng thái hiện tại của đơn vị = `to_state` của dòng mới nhất — **suy ra**, không lưu độc lập.

**D7. Cổng ghi theo từng đơn vị.** `recordSerialSteps(ctx, [{ lineKey, step }])` chạy trong giao dịch của action: kiểm thuần mọi bước (`keys.serial` = `seri_item_id`, `qty = 1`, khoá dòng hợp lệ) → khoá các dòng `item_serials` (`FOR UPDATE`, thứ tự cố định) → đơn vị có trong đơn vị, đúng mặt hàng, đã gắn mặt hàng → trạng thái hiện tại = `fromState` (chặn bán / cấp hai lần, kể cả hai phiên đồng thời) → `recordItemSteps` (liên kết, phiên bản, sự kiện — **dùng lại, không chép**) → thêm dòng truy vết. Gửi lại đúng (đơn vị, chứng từ, dòng, chuyển) ⇒ `replay:true`, không ghi đôi. Lỗi bất kỳ ⇒ cả giao dịch huỷ.

**D8. Chính sách theo dõi ở app, kiểm ở lõi.** `none | lot | unit | lot_unit` khai ở mặt hàng / loại của app (open-ketoan: `products.track_mode`, tài liệu 48 §3.3). Lõi cấp hàm thuần `validateUnitTracking(mode, qty, serials)`: `unit` ⇒ số lượng nguyên, đủ đúng `qty` mã riêng, không lặp; `none` / `lot` ⇒ không kèm mã từng chiếc (không sinh serial giả cho hàng theo số lượng, dịch vụ, chi phí trả trước, CCDC gộp).

**D9. Đi qua mặt tiền SDK.** Module import từ `@bizcity/module-sdk`: `itemSerials` (register / get / find / ofItem / history / ofDocument / states), `recordSerialSteps`, `registerSerialsTx` (việc chuyển dữ liệu), `ITEM_MASTER`, `validateUnitTracking`, cùng các hàm UIF đã có (`defineItemType`, `recordItemSteps`, `registerItemStepEvent`…) — trước ADR này module-sdk **chưa** xuất hàm UIF nào.

## 3. Chuyển dữ liệu open-ketoan (không làm trong PR lõi; mỗi bước một PR của open-ketoan theo R-FLOW)

| Bước | Việc | Đổi số liệu kế toán? |
|---|---|---|
| K1 | Nâng ghim lõi lên bản có 0025. Trên CSDL open-ketoan 0025 **chạy** (bảng mới, chỉ thêm) — không đưa vào `CORE_COVERED_BY_KETOAN`. | Không <!-- [2026-12-10 03:48 PM Johnny Chu - Chu Hoàng Anh] DU-I5b — K1 đo thật: 0025 dùng bizcity_tenant_visible(bigint) mà CSDL kế toán tạo ở migration app 0041 ⇒ phải khai "chạy" (runLast), open-ketoan #1239, L-203 -->
| K2 | Migration của app: chép `assets.seri_item_id` → `item_serials` (giữ ID, `adoptExisting`; `item_id` của thẻ nếu có, không thì NULL cách ly; `code` = mã thẻ; `track_mode = quantity` **không** chép — không sinh serial giả). Thêm khoá ngoài `assets (tenant_id, seri_item_id) → item_serials` và `item_serials (tenant_id, item_id) → items` (NOT VALID với dữ liệu cũ, VALIDATE sau đối soát). | Không |
| K3 | Bỏ `DEFAULT bizcity_ulid()` của `assets.seri_item_id`: thẻ mới lấy ID từ `itemSerials.register` (một nơi cấp). | Không |
| K4 | Phiếu tài sản / mua / kho ghi bước qua `recordSerialSteps`; `asset_events` giữ payload tài sản. | Không |
| K5 | Đối soát trước / sau: số thẻ, tổng nguyên giá, khấu hao từng kỳ, phân bổ, phiếu `tai-san.*` ở HT18 — **khớp tuyệt đối**; 0 thẻ `unit` thiếu dòng `item_serials`. | — |

**Bản sửa K2 + K3 sau khi đọc mã open-ketoan `dev` `30398462` (2026-12-10)** <!-- [2026-12-10 03:48 PM Johnny Chu - Chu Hoàng Anh] DU-I5b — sửa K2 / K3 theo mã thật -->

Đo được ba điều làm K2 / K3 như bảng trên không chạy được:

1. Thẻ được **sửa** mặt hàng sau khi lập (`assetService.updateIn`: đổi / bỏ mặt hàng, DM10) và chuyển `unit` ↔ `quantity` theo số lượng; thẻ còn **xoá** được (huỷ ghi tăng). Bảng lõi phải theo kịp mà app không UPDATE thẳng ⇒ lõi thêm `assignSerialItemTx` / `itemSerials.assign` (gắn, đổi, bỏ mặt hàng; đổi / bỏ cần `reassign`, D4) và `serialsByIdTx` / `itemSerials.byIds` (tra không báo thiếu).
2. Thẻ **lập tay** không có mặt hàng; `item_serials` là bảng con của Item Master (lõi đòi `item_id` khi đăng ký mới). Khoá ngoài `assets → item_serials` cho mọi thẻ thì thẻ `quantity` và thẻ không mặt hàng không chèn được ⇒ khoá ngoài đặt trên **cột sinh** của `assets`: `seri_item_id` khi thẻ `unit` **và** có mặt hàng, ngoài ra NULL (khoá ngoài không xét NULL); `DEFERRABLE INITIALLY DEFERRED` để lõi và app ghi trong cùng giao dịch theo thứ tự nào cũng được.
3. Mã thẻ (`assets.code`) là nhãn của app, sửa được, có thể ngoài khuôn `code` của lõi ⇒ **không** chép sang `item_serials.code` (tránh lệch hai nơi). Tra theo mã thẻ vẫn qua `assets`.

| Bước | Việc (bản sửa) |
|---|---|
| K2 | <!-- [2026-12-10 04:54 PM Johnny Chu - Chu Hoàng Anh] DU-I5b — K2 chép mọi thẻ unit theo Q-70-9 (open-ketoan PHASE-045 · 70 §10.4: 784 thẻ chạy thử, 0 thẻ gắn mặt hàng) --> Migration app: chép **mọi** thẻ `unit` → `item_serials` (một thẻ unit = một chiếc; không hai bảng cùng định danh một chiếc máy — Q-70-9). Thẻ chưa gắn mặt hàng ⇒ `item_id` NULL cách ly, như mặt hàng đã mất. Cột sinh = `seri_item_id` khi thẻ `unit` (bỏ điều kiện "có mặt hàng"). Áp sau lõi 0025 (runLast phía app). Bản cũ: chép thẻ `unit` có mặt hàng → `item_serials` (giữ ID; mặt hàng không còn trong `items` ⇒ `item_id` NULL cách ly); cột sinh + khoá ngoài như trên, VALIDATE ngay (chép đủ); khoá ngoài `item_serials (tenant_id, item_id) → items`. Không xoá, không sửa dòng kế toán nào. |
| K3 | Bản làm (open-ketoan): **giữ** `DEFAULT bizcity_ulid()` cho thẻ `quantity` và thẻ `unit` chưa gắn mặt hàng (lõi chỉ đăng ký không mặt hàng ở đường `adoptExisting`) — khoá ngoài cột sinh bảo đảm thẻ unit nào cũng có dòng lõi; thẻ unit có mặt hàng ⇒ lõi cấp ID; sửa / nhập thẻ ⇒ đồng bộ (đăng ký giữ ID, hoặc `assignSerialItemTx` reassign khi đổi / bỏ mặt hàng — bỏ ⇒ cách ly). Bản cũ: Bỏ `DEFAULT bizcity_ulid()`. Lập thẻ `unit` có mặt hàng ⇒ ID do `registerSerialsTx`; thẻ khác ⇒ `newId('item')` của lõi (cùng một bộ sinh). Sửa thẻ ⇒ có dòng thì `assignSerialItemTx` (reassign khi đổi / bỏ), chưa có mà cần ⇒ đăng ký giữ ID thẻ (`adoptExisting`). |
| K5 | Đối soát: 0 thẻ `unit` thiếu dòng `item_serials`; `item_id` của dòng = của thẻ khi mặt hàng còn trong `items`, ngoài ra NULL. |

Tài liệu 48 §6 có quyết định "xoá dữ liệu tài sản cũ" trong bối cảnh riêng. **ADR này không cấp phép xoá dữ liệu thật hay lịch sử kế toán nào**; migration mặc định bảo toàn dữ liệu.

## 4. Hệ quả

- App mới (ngoài kế toán) có định danh từng chiếc, chống trùng, truy vết, chặn bán hai lần bằng bản phát hành lõi — không dựng lại.
- open-ketoan có hai nơi cấp ID **chỉ** trong khoảng K1 → K3; sau K3 còn một. Bộ kiểm cạnh tranh định danh (đo ở PHASE-005 · 33 §3) đếm cột `seri_item_id` có `DEFAULT` sinh ID ngoài `item_serials`.
- `CoreDatabase` thêm hai bảng: `tools/api-surface.mjs --check` báo "thành viên mới bắt buộc" (consumer chỉ đọc kiểu, không cài interface — không phá vỡ thật); chụp lại khi phát hành.

## 5. Phương án đã loại

| Phương án | Vì sao loại |
|---|---|
| Đổi tên `assets` thành `item_serials` (tài liệu 48 §5 bước 6) | bảng mang cột kế toán vào lõi; app khác không dùng được; đặc tả v1.1 §I5.4 cấm "bê toàn bộ `assets` sang core bằng đổi tên cơ học". |
| Mảng serial trong JSON dòng phiếu | không có chỉ mục hai chiều, không chống trùng, không khoá được — đặc tả §I5.3 cấm làm nguồn có thẩm quyền. |
| Lưu trạng thái hiện tại thành cột của `item_serials` | ghi độc lập với bước ⇒ lệch; suy ra từ dòng truy vết dưới khoá dòng là đủ và không lệch. |
| Khoá ngoài `item_id` ở lõi | lõi không có bảng mặt hàng chung cho mọi app (ADR-0001 D2); để app khai. |

## 6. Câu hỏi cho chủ

| Mã | Câu hỏi | Đề xuất |
|---|---|---|
| Q-SER-1 | Thời điểm cấp `seri_item_id` cho hàng mua theo dõi từng chiếc: lúc **nhập kho / nghiệm thu** (tài liệu 48 §6) hay lúc ghi sổ phiếu mua? | Lúc nhập kho / nghiệm thu, qua `source` = (phiếu nhập, dòng, thứ tự) — lõi không ép, app chọn. |
| Q-SER-2 | `serial_ns` mặc định cho điện thoại / xe: `imei` / `vin` (duy nhất cả đơn vị) hay theo mặt hàng? | Theo loại vật phẩm khai ở app; mặc định theo mặt hàng (`''`). |
| Q-SER-3 | Thứ tự K1…K5 ở open-ketoan bắt đầu khi nào (sau phiên nâng beta.14 đang giữ `package.json`)? | Ngay sau khi dòng NANG-LOI-BETA14 trả chỗ; K2 chỉ thêm, chạy thử trên bản sao CSDL trước. |
