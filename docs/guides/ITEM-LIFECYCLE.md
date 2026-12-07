# Viết nghiệp vụ vật phẩm trên khung UIF — hướng dẫn cho dev app

<!-- [2026-12-06 01:22 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4d — hướng dẫn dev app; ba mẫu chạy được ở packages/platform/test/item-guide.test.mjs (UIF-C10) -->

**Người đọc:** dev app (open-ketoan, open-cake, open-kiot…) cần ghi bước vòng đời của mặt hàng. Lõi lo khuôn và cổng; **bạn lo nghiệp vụ** (bảng của app, định khoản, giá). Chuẩn: `bizcity_item_lifecycle@1` (bizcity-platform `docs/standard/BIZCITY-ITEM-LIFECYCLE-v1.md`). Thiết kế: [PHASE-005 · 32](../phases/PHASE-005-KHUNG-UNG-DUNG-KHAI-BAO/32-UIF-LIFECYCLE-RUNTIME.md).

## 1. Bốn việc, theo thứ tự
1. **Chọn hồ sơ vàng** (`goods`, `service`, `consumable`, `raw_material`, `tool`, `fixed_asset`) và khai loại của app bằng cấu hình — không viết engine, không bảng danh mục theo loại.
2. **Đăng ký loại** ở khởi động: `defineItemType({ key, extends, capabilities, transitions, keys })`.
3. **Khai loại sự kiện của app** ở khởi động: `registerItemStepEvent('<module>')` ⇒ người nhận chung (đối soát, Trust) đăng ký `on: listItemStepEventTypes()`.
4. **Ghi bước bằng `recordItemSteps(ctx, steps)` TRONG action ghi của app, cổng TRƯỚC, bảng của app SAU**, cùng một giao dịch. Cổng lỗi ⇒ cả giao dịch huỷ, bảng của app không bị ghi dở.

## 2. Khuôn một action ghi
```js
defineAction({ id: 'myapp.item.step', permission: 'documents:write', effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  async handler(ctx, { steps }) {
    const res = await recordItemSteps(ctx, steps);   // kiểm khuôn · loại + phiên bản ghim · năng lực · chuyển · định danh · liên kết chứng từ trước · sự kiện
    // … ghi DÒNG của app ở đây (bảng riêng), SAU cổng …
    return { to: res.map((r) => r.to) };
  } });
```
Một bước = `{ typeKey, typeVersion, transition, fromState, doc, prev?, keys: { item_id, qty, uom, purpose, location?, lot?, serial?, holder?, asset_id?, production_order? }, tracking?, requireState? }`. **Không có trường tiền / giá / tài khoản** — định khoản là của app (UIF-R07). `qty` là chuỗi thập phân dương (`"3"`, `"0.5"`); đảo bằng bước có `link = reverses`, không dùng số âm.

## 3. Bốn mẫu (chạy được: `UIF-C10`)
| Mẫu | Điều cần học | Mã |
|---|---|---|
| 1 — hàng hoá: mua → nhập kho → tồn → bán → **khách trả** | bước sau nối chứng từ bước trước bằng `prev`; khách trả **đảo** bước bán (`reverses`); thiếu `prev` ⇒ bị chặn | `item-guide.test.mjs` › Mẫu 1 |
| 2 — CCDC: cấp phát → bàn giao, có `serial`, `holder` | `tracking: ['serial']` thì mọi bước phải có `serial`; khoá không thuộc loại (ví dụ `production_order`) bị chặn | Mẫu 2 |
| 3 — một dòng mua 3 cái tách ba thẻ serial | `assertQtyConserved(total, parts)` — tổng các phần phải bằng đúng tổng; lệch thì **app dừng trước khi ghi** | Mẫu 3 |
| 4 — chia **giá trị** của dòng cho từng thẻ | lõi không giữ tiền (UIF-R07): app dùng `allocate` của `@bizcity/contracts` (R-MONEY-3, **một hàm**, dư lớn nhất, phần dư vào thẻ đứng trước) rồi ghi vào bảng của mình; **không** tự viết "thẻ cuối nhận phần dư". Khoá duy nhất theo `(dòng nguồn, số thứ tự đơn vị)` ở bảng của app chặn ghi trùng khi gửi lại / đồng thời | Mẫu 4 |

## 4. Lỗi hay gặp và cách sửa
| Mã `reason` | Nghĩa | Sửa |
|---|---|---|
| `TYPE_UNKNOWN` / `TYPE_VERSION_UNKNOWN` | loại hoặc phiên bản chưa đăng ký | `defineItemType` ở khởi động; bước phải mang đúng `typeVersion` đã ghim |
| `CAPABILITY_OFF` | loại chưa bật năng lực của chuyển | thêm năng lực vào loại (cấu hình) |
| `BAD_TRANSITION` | chuyển lạ, chưa hiện thực, hoặc `fromState` sai | đối chiếu hồ sơ vàng; chuyển riêng khai ở `extra_transitions` |
| `KEYS_MISSING` / `KEYS_UNEXPECTED` | thiếu định danh hoặc khoá lạ | bổ sung / bỏ khoá; khoá phải thuộc `keys` của loại |
| `PREV_UNKNOWN` | chứng từ bước trước chưa có trong đơn vị | bảng riêng của app phải `mirror()` đầu phiếu trước |
| `STATE_INSUFFICIENT` / `STATE_PORT_MISSING` | chỉ khi bật `requireState` | cấp cổng `ITEM_STATE` hoặc đừng bật chặt |

## 5. Tuỳ chọn (lớp nghiệp vụ quyết định độ chặt)
- **`ITEM_STATE`** (Q-UIF-9): app cấp thì bước được đối chiếu số lượng ở trạng thái đi; không cấp ⇒ bước vẫn chạy với `stateVerified:false` (trung thực, không chặn), trừ khi bước đặt `requireState: true`.
- **`ITEM_JOURNEY`** (Q-UIF-12): app cấp cổng đọc dòng của mình theo mặt hàng ⇒ `core.item.journey` trả `coverage: 'by-item'`; không cấp ⇒ `docs-only` kèm ghi chú. Khai `journey` trong `bizcity.item-lifecycle.json` (`provides`, `fields`, `tests`).
- **Sự kiện:** một sự kiện / chứng từ / bước (`<module>.item.stepped`, tối đa 200 mục, vượt thì tách lô có `dedupeKey`). Sự kiện giữ 90 ngày — **hành trình dài hạn dựa vào bảng của app + `document_links`**, không dựa vào sự kiện.

## 6. Tự kiểm
`node tools/kiem-uif.mjs` (cần `TEST_DATABASE_URL` cho C8–C10 và `BIZCITY_PLATFORM_DIR` cho C1; thiếu ⇒ **SKIP**, không phải PASS). Tệp khai app kiểm bằng `node <bizcity-platform>/tools/item-lifecycle-check.mjs --app bizcity.item-lifecycle.json --strict`.
