# PHASE-005 · 32 — Universal Item Framework: runtime vòng đời (UIF-OS-4) — thiết kế

<!-- [2026-12-05 10:20 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-4 — tài liệu thiết kế (chủ yêu cầu 2026-12-05: "việc tiếp theo cần làm tài liệu, thiết kế kỹ"). Chưa có dòng mã nào của tài liệu này. -->

> **Trạng thái: ĐÃ CHỐT Q-UIF-9…13 (chủ, 2026-12-05) — §15.** Tên, chữ ký, mã lỗi dưới đây vẫn là thiết kế (chưa mã trừ lát 4a); chỗ ghi "đã có" là đã đọc trong mã `main` (open-core `175ef67` + #344). <!-- [2026-12-05 10:35 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-4 — chủ chốt Q-UIF-9…13 --> **Đã làm:** lát 4a (open-silk#355), 4b (cổng ghi `recordItemStep(s)`, #357) và 4c (`core.item.journey`) <!-- [2026-12-06 12:20 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4b — cập nhật theo kết quả chạy thật -->; chưa: 4d.
> **Chuẩn gốc:** open-platform [`bizcity_item_lifecycle@1`](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/standard/BIZCITY-ITEM-LIFECYCLE-v1.md) 1.0.0 (§2b bốn nguyên tắc master, R-STD-UIF-6, 8, 12, 13…16) · **Việc trước:** [31 · audit](31-UNIVERSAL-ITEM-FRAMEWORK.md) · **Lane:** T (catalog / registry) — hai chỗ chạm lane R ghi ở §12.
> **Phân vai (chủ chốt 2026-12-05):** open-ketoan = nghiệp vụ kế toán · **OpenSilk = khung vận hành (tài liệu này)** · Trust Engine = kiểm chứng · Open-Setup = triển khai.

## 0. Phạm vi

**Làm:** thiết kế *cổng ghi một bước vòng đời vật phẩm* ở lõi — kiểm bước hợp lệ, kiểm định danh bản ghi, nối chứng từ bước trước, phát sự kiện, chống lặp — để mọi app (open-ketoan, open-kiot, open-cake, app Business Spec) ghi vòng đời **cùng một cách** và Trust Engine kiểm được.
**Không làm:** lưu trạng thái / số lượng / giá trị của vật phẩm (thuộc app); định khoản (open-ketoan, UIF-R07); bảng mới (chủ chốt 2026-12-05); workflow engine thứ hai; màn hình (bước sau, mockup trước theo R-SETTINGS-4L-8).

## 1. Vấn đề

Đã có (mã): loại + năng lực + hồ sơ vàng, `assertItemCapability`, `itemTransition` (kiểm *một* chuyển hợp lệ), con trỏ `cc_items.type_key / type_version`. **Chưa có:** thứ gì buộc một bước *thật* của app (xuất kho, cấp phát, ghi tăng…) đi qua các kiểm đó và để lại **dấu vết chuẩn**. Hôm nay app có thể `UPDATE` trạng thái trực tiếp, quên `type_version`, không nối chứng từ — đúng điều R-STD-UIF-6 / 13…16 cấm nhưng chưa có cổng chặn.

## 2. Nguyên tắc thiết kế

1. **Lõi là cổng, app là nguồn sự thật.** Lõi không giữ trạng thái vật phẩm. Trạng thái / số lượng nằm ở bảng của app (kho, thẻ tài sản…); lõi *hỏi* app qua cổng có kiểu (`ctx.port`) khi cần đối chiếu.
2. **Không bảng mới, không cột mới ở lõi** cho phần này. Dấu vết dùng: `document_links`, `document_versions` (ảnh chụp), `event_outbox`, `audit_logs` — đều **có sẵn**.
3. **Một đường ghi.** Hàm cổng chạy *trong giao dịch của action* của app (R-STD-UIF-12): UI, API, MCP, import, POS, agent cùng đi qua action.
4. **Lõi cung cấp cơ chế, lớp nghiệp vụ quyết định độ chặt** (Q-UIF-9). `fromState` do app khai; nếu app cắm cổng `ITEM_STATE` thì lõi đối chiếu, không thì ghi cờ `stateVerified: false` (không im lặng coi là đúng). Lõi **không** ép cổng: app muốn chặt thì đặt `requireState: true` ở bước (thiếu cổng ⇒ `CONFLICT` `STATE_PORT_MISSING`), hoặc gọi mà không đặt.
5. **Chỉ thêm, đảo bằng bước mới.** Bước sai không sửa / xoá; đảo bằng bước có `link = reverses | adjusts` (UIF-R06).

## 3. Đã có — dùng lại (đã đọc trong mã)

| Cơ chế | Chỗ | Dùng cho |
|---|---|---|
| `documents.link(tx, tenant, from, to, role, actor)` — `INSERT … ON CONFLICT DO NOTHING` trên `(tenant, from, to, role)`; chín vai `DOC_LINK_ROLES`; không tự nối | `core/documents.ts` | nối chứng từ bước sau → bước trước; lặp lại không nhân đôi |
| `documents.saveVersion` — ảnh chụp chỉ thêm, nội dung trùng thì không thêm | `core/documents.ts` | bằng chứng `type_version` + `keys` tại lúc xác nhận (R-STD-UIF-8) |
| `ctx.documents.*` — **chỉ ghi trên `docRef` của chính module** | `core/actions.ts:179` | ranh giới tự nhiên: app chỉ nối / ghi chứng từ của mình; đọc được mọi `docRef` của đơn vị |
| `ctx.events.emit(type, data, { subject, dedupeKey })` — loại bắt buộc mang tiền tố module của action (STD-EVT-3); `dedupeKey` ⇒ không phát trùng; huỷ / dry-run ⇒ không phát | `core/actions.ts:134`, `core/events.ts:159` | sự kiện bước, chống phát lặp |
| `idempotency: 'required'` + `Idempotency-Key` (`action_requests`, khác nội dung ⇒ `IDEMPOTENCY_CONFLICT`) | `core/actions.ts:522` | gửi lại cả action không ghi lần hai |
| `ctx.port(KEY)` / `definePort` / `providePort` — cổng có kiểu, app cấp | `core/ports.ts` | cổng đọc trạng thái / hành trình do app cấp |
| `core.trace.lookup` — duyệt `document_links` **hai chiều**, phạm vi vai, tầng + trần nút | `core/trace-lookup.ts` | truy ngược thanh lý → mua (UIF-AT15) **không cần mã mới** nếu mỗi bước có liên kết |
| `qtySchema` (chuỗi thập phân ≤ 4 chữ số lẻ, đơn vị nhỏ nhất) / `ulidSchema` / `SPINE_DOC_REF_RE` | `contracts/spine.ts` | kiểm kiểu của khoá |
| `ctx.afterCommit`, `ctx.dryRun`, `evidence.note` | `core/actions.ts` | hiệu ứng ngoài sau commit; chạy thử không ghi |

## 4. Hợp đồng đề xuất

Đặt ở `@bizcity/platform/core/item-lifecycle.ts` (mới). Kiểu trong `@bizcity/contracts` cạnh `item-lifecycle.ts`.

```ts
/** Một bước của MỘT mặt hàng (hoặc một nhóm đơn vị cùng trạng thái). */
interface ItemStepInput {
  typeKey: string; typeVersion: number;          // lấy từ cc_items.type_key / type_version của mặt hàng (đã ghim)
  transition: string;                             // id chuyển trong hồ sơ / extra_transitions
  fromState: string;                              // trạng thái vật lý / custody TRƯỚC bước (app suy từ bản ghi của mình)
  doc: DocRef;                                    // chứng từ của BƯỚC NÀY (phải thuộc module của action)
  prev?: DocRef;                                  // chứng từ bước trước; BẮT BUỘC khi chuyển có `link`
  keys: {                                         // định danh bản ghi (chuẩn §2b); giá trị = những gì app SẼ ghi
    item_id: string; qty: string; uom: string; purpose: string;
    location?: string; acceptance_ref?: string; lot?: string; serial?: string; holder?: string; asset_id?: string; production_order?: string;
  };
  tracking?: Array<'lot' | 'serial' | 'asset'>;   // mặt hàng này theo dõi gì (app lấy từ master) ⇒ khoá tương ứng bắt buộc có giá trị
  requireState?: boolean;                         // Q-UIF-9: lớp nghiệp vụ quyết định; true ⇒ thiếu cổng ITEM_STATE là lỗi, false/vắng ⇒ stateVerified:false
  snapshot?: unknown;                             // Q-UIF-13: nội dung app SẮP ghi (dòng…), để chụp phiên bản — lõi không đọc bảng của app
}
interface ItemStepResult { transition: UifTransition; to: string; linked: boolean; stateVerified: boolean; eventId: string | null }

recordItemStep(ctx: ActionCtx, step: ItemStepInput): Promise<ItemStepResult>
recordItemSteps(ctx: ActionCtx, steps: ItemStepInput[]): Promise<ItemStepResult[]>   // dòng chứng từ nhiều mặt hàng; ≤ 200 dòng / lần

/** Cổng app cấp — TUỲ CHỌN (Q-UIF-9); `qtyInMany` để kiểm cả chứng từ nhiều dòng một lượt (tránh mỗi dòng một truy vấn). */
const ITEM_STATE = definePort<{ qtyIn(q: { item_id: string; state: string; location?: string; lot?: string; serial?: string; holder?: string }): Promise<string | null> }>('item.state');
```

**`qtyIn` trả `null` = app KHÔNG theo dõi ô này** (ví dụ trạng thái chứng từ như `ordered`): bước vẫn chạy, `stateVerified:false`, không chặn — chọn ô nào kiểm là quyết định của lớp nghiệp vụ (Q-UIF-9). *Phát hiện khi chạy thật 4b:* nếu cổng bắt buộc trả số cho mọi trạng thái thì app cắm cổng sẽ bị chặn oan ở các ô nó không theo dõi. <!-- [2026-12-06 12:20 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4b — cập nhật theo kết quả chạy thật -->

`ctx` là `ActionContext` của action app gọi; hàm không tự mở giao dịch và không tự ghi bảng của app — **app ghi bản ghi của mình sau khi cổng cho qua** (thứ tự §5 bước 7).

## 5. Thuật toán một bước

1. **Kiểu:** `ItemStepInput` qua zod (`.strict()`): `item_id` ULID, `qty` chuỗi thập phân > 0 (đảo dùng `link`, không dùng số âm), `doc` / `prev` khớp `SPINE_DOC_REF_RE`. Sai ⇒ `VALIDATION_ERROR`.
2. **Loại + phiên bản:** `getItemType(typeKey, typeVersion)` — không có ⇒ `NOT_FOUND`. Dùng **đúng phiên bản đã ghim**, không dùng bản mới nhất (R-STD-UIF-8).
3. **Năng lực + chuyển:** `itemTransition(typeKey, fromState, transition, typeVersion)` (đã có) ⇒ `CONFLICT` nếu không hợp lệ từ `fromState`; `assertItemCapability` ngầm trong đó.
4. **Định danh (R-STD-UIF-13/15):** luôn có `tenant` (ngầm), `type_version` (= bước 2), `doc_ref` (= `doc`) và trong `keys` bốn khoá nền `item_id`, `qty`, `uom`, `purpose`; khoá theo dõi (`lot` / `serial` / `asset_id`) **phải có** khi `tracking` nêu, các khoá còn lại (`location`, `acceptance_ref`, `holder`, `production_order`) tuỳ chọn nhưng **nếu có phải thuộc `type.keys`** và đúng bản chất (dịch vụ không có `location`; vật lý không có `acceptance_ref`). Thiếu ⇒ `VALIDATION_ERROR` `KEYS_MISSING`; thừa / lạc loại ⇒ `KEYS_UNEXPECTED`. *Vì sao không đòi mọi khoá của loại ở mọi bước:* một đơn mua (`mua`) chưa có `holder` hay `serial`; hồ sơ vàng hôm nay khai `keys` cho cả hồ sơ, chưa theo từng chuyển (xem §15 "Còn mở").
5. **Liên kết (R-STD-UIF-14/16):** chuyển có `link` ⇒ `prev` bắt buộc; `prev` phải *tồn tại trong đơn vị* — có đầu phiếu `business_documents`, hoặc đã xuất hiện ở `document_links` / `document_versions` của đơn vị (chứng từ chỉ do app giữ mà lõi chưa biết thì app phải `mirror()` đầu phiếu trước; **đã xác nhận ở 4b:** kiểm theo thứ tự `ctx.documents.get` → `versions` → `links`; chứng từ của đơn vị khác không thấy được) ⇒ không thì `NOT_FOUND`; `ctx.documents.link(doc, prev, link)`. Chuyển bước đầu (`from = initial`) ⇒ **không** có `prev` (có ⇒ `VALIDATION_ERROR`).
6. **Đối chiếu trạng thái (tuỳ chọn, Q-UIF-9):** có cổng `ITEM_STATE` ⇒ `qtyIn({ item_id, state: fromState, … }) ≥ qty` (so thập phân chính xác, không `Number`); thiếu ⇒ `CONFLICT` mã `STATE_INSUFFICIENT` nêu số hiện có / số yêu cầu. Không có cổng ⇒ `stateVerified: false`, trừ khi bước đặt `requireState: true` ⇒ `CONFLICT` `STATE_PORT_MISSING`. Các dòng cùng ô (cùng `item_id`, trạng thái, vị trí, lô, serial, người giữ) trong một lần gọi được **cộng dồn** rồi so một lần (60 + 60 > 100 bị chặn, 60 + 40 vừa đủ); `qtyInMany` gọi đúng một lần cho cả lô. Bước đầu (`from` = trạng thái đầu của hồ sơ) không đối chiếu. `qtyIn` = `null` ⇒ bỏ qua ô đó. <!-- [2026-12-06 12:20 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4b — cập nhật theo kết quả chạy thật -->
7. **Ảnh chụp + sự kiện:** `ctx.documents.saveVersion(doc, snapshot)` với `snapshot` có `{ steps: [{ typeKey, typeVersion, transition, keys }] }` (app gộp thêm dòng của nó) — *chỉ khi* app chưa lưu bản này; phát `ctx.events.emit('<module>.item.stepped', data, { subject: doc, dedupeKey })` (§8). **Sau đó** app ghi bản ghi của mình trong cùng giao dịch (kho, thẻ, người giữ…).
8. **Trả** `ItemStepResult`. Dry-run: chạy hết nhưng huỷ giao dịch ⇒ không liên kết, không sự kiện (hành vi sẵn có của runtime).

Mọi lỗi đều đi qua `Errors.*` (có `code`, `details.reason` ổn định để app / UI hiện hướng sửa, như `TYPE_UNKNOWN`, `TYPE_LOCKED` ở #343).

| Tình huống | Mã | `details.reason` đề xuất |
|---|---|---|
| loại / phiên bản không có | `NOT_FOUND` | — |
| chuyển không hợp lệ từ `fromState` | `CONFLICT` | `BAD_TRANSITION` |
| năng lực loại không bật | `FORBIDDEN` | `CAPABILITY_OFF` |
| thiếu / thừa khoá định danh | `VALIDATION_ERROR` | `KEYS_MISSING` / `KEYS_UNEXPECTED` |
| thiếu `prev` khi chuyển có `link` | `VALIDATION_ERROR` | `LINK_REQUIRED` |
| `prev` không có trong đơn vị | `NOT_FOUND` | `PREV_UNKNOWN` |
| số lượng vượt số đang ở `fromState` | `CONFLICT` | `STATE_INSUFFICIENT` |
| `doc` không thuộc module của action | `VALIDATION_ERROR` | **đã xác nhận bằng chạy thật:** `ctx.documents` ném `Errors.validation` ("chỉ ghi chứng từ của module …"); không ghi gì |

## 6. Nơi lưu từng thứ (không bảng mới)

| Dữ liệu | Lưu ở | Vì sao |
|---|---|---|
| `item_id`, `qty`, `uom`, `lot`, `serial`, `holder`, `location`, `asset_id` | **bảng dòng / kho / thẻ của app** (cột có kiểu) | tiền, số lượng, người giữ là trục cứng (R-STD-UIF-9); app là chủ |
| `type_key` + `type_version` của bước | cột của app **và** ảnh chụp `document_versions` | cột để truy vấn; ảnh chụp là bằng chứng bất biến, đọc lại đúng loại cũ |
| quan hệ bước ↔ bước | `document_links` (lõi) | trace được, hai chiều, `core.trace.lookup` đọc sẵn |
| "đã xảy ra bước" | `event_outbox` (lõi) | **không bền:** `EVENT_RETENTION_DAYS = 90` — chỉ để liên thông / đối soát, **không** phải sổ hành trình |
| ai, lúc nào, kết quả | `audit_logs` (receipt của action) | bằng chứng sẵn |
| trạng thái hiện tại | **suy ra** từ bản ghi app (qua `ITEM_STATE`) | không có cột `status` chung để sửa tay (đề xuất UIF §7) |

Chứng từ nhiều mặt hàng có mặt hàng thuộc *nhiều loại / nhiều phiên bản* ⇒ `type_version` ở **từng dòng**, không ở đầu phiếu.

## 7. Idempotency, đồng thời, đảo

Ba lớp, mỗi lớp đã có sẵn:
1. **Action:** `idempotency: 'required'` — cùng khoá + cùng nội dung ⇒ phản hồi cũ; khác nội dung ⇒ `IDEMPOTENCY_CONFLICT`.
2. **Liên kết:** `ON CONFLICT DO NOTHING` — chạy lại không thêm dòng.
3. **Sự kiện:** `dedupeKey = item-step:<doc>:<transition>:<item_id>[:<instance>]` — chạy lại không phát trùng.

Cái lõi **không** bảo đảm được và app **phải** giữ ở bảng của mình: *một dòng nguồn, nhiều đơn vị, không ghi tăng trùng* (UIF-AT06) — **chỉ mục duy nhất trên `(doc nguồn, số dòng, số thứ tự đơn vị)`**, và khoá hàng (`FOR UPDATE`) khi đọc `ITEM_STATE` → ghi. Hôm nay khoá duy nhất 0205 của open-ketoan là `(source_event_id, source_line_no)` — một dòng một thẻ — cần thêm `instance_no` (việc UIF-KT-4, lane open-ketoan). Lõi cung cấp hàm thuần `assertQtyConserved(total, parts[])` (so thập phân chính xác) để app kiểm Σ đơn vị = số dòng trước khi ghi.

**Đảo:** bước mới `link = reverses` (hoặc `adjusts`), `prev` = chứng từ bị đảo; bước cũ nguyên vẹn. Giá vốn đổi sau ghi tăng ⇒ `adjusts` + chứng từ điều chỉnh (Q-UIF-5); lõi không sửa giá trị.

## 8. Sự kiện

- **Loại (Q-UIF-10 = C):** `<module>.item.stepped` (module = module của action gọi; STD-EVT-3 bắt buộc tiền tố này — lõi *không* phát `bizcity.item.*` thay app vì `bizcity.*` chỉ Core phát và bước là việc của app). Vì người nhận chỉ đăng ký theo **đúng chuỗi loại** (`on: string[]`, không ký tự đại diện), mỗi app dùng UIF **đăng ký loại sự kiện của mình** vào sổ chung (registry `item-type`, lát 4d); người nhận chung (đối soát, hành trình, Trust) đọc danh sách đó lúc khởi động.
- **`subject`:** `doc` của bước. **`dedupeKey`:** như §7. **`data` (chỉ mã và số, không PII, không tài khoản):** `{ transition, typeKey, typeVersion, from, to, stateVerified, items: [{ item_id, qty, uom, purpose }] }` — **một sự kiện / chứng từ / bước** (Q-UIF-11 = B); `items` ≤ 200 dòng, vượt ⇒ tách nhiều sự kiện cùng `subject` và `dedupeKey` có số lô. **Đã đo ở 4b (PostgreSQL thật):** một sự kiện 200 mục = **29 098 byte** (≈ 28,4 KiB, ≈ 145 byte / mục, mỗi mục gồm `item_id`, `qty`, `uom`, `purpose`, `typeKey`, `typeVersion`) ⇒ con số 200 **giữ nguyên**; 450 dòng ⇒ 3 sự kiện 200 / 200 / 50, `dedupeKey` `item-step:<doc>:<chuyển>:<lô>`.
- **Người nhận:** mặc định **không ai** — app hoặc đối soát tự đăng ký (`defineSubscriber`, đã có) khi cần (lean); gửi sang bản cài khác dùng đường SYNC sẵn có, không đường riêng.
- **Hành trình dài hạn không dựa vào sự kiện** (hết hạn 90 ngày) mà dựa vào bản ghi app + `document_links`.

## 9. Hành trình Item (đọc) — **đã làm ở 4c** <!-- [2026-12-06 01:30 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4c — cập nhật theo bản đã làm -->

Action `core.item.journey` (`GET /api/v1/item-journey`, quyền `documents:read`, **chỉ đọc**, MCP + trợ lý `read`; app gắn bằng `mountActions(app, ITEM_JOURNEY_ACTIONS)`). Lõi **không giữ bản sao** hành trình (không bảng mới; sự kiện chỉ 90 ngày): nguồn bền là **dòng của app**, đọc qua cổng **tuỳ chọn** `ITEM_JOURNEY` (`byItem({ item_id, cursor?, limit, branchScope }) → { entries, nextCursor }`).

- **Công bố trung thực (Q-UIF-12 = C):** trả `coverage` THẬT — `by-item` khi app có cổng; **`docs-only`** + `note` ("chỉ tra được theo chứng từ…") khi không có, `entries` rỗng. Không giả vờ đầy đủ. Trust Engine không ghi "đạt" phần theo-mặt-hàng khi `docs-only` (SKIP ≠ PASS).
- **Khuôn mục `.strict()`:** `doc_ref`, `transition`, `qty`, `uom`, `at`, và tuỳ chọn `from`/`to`/`purpose`/`typeKey`/`typeVersion`/`location`/`lot`/`serial`/`holder`/`asset_id`. **Khoá lạ (giá, tài khoản…) ⇒ cổng bị coi là hỏng** (lỗi của app, không lọt ra người gọi; UIF-R07).
- **`known`:** `true` nếu `transition` thuộc loại + phiên bản đã ghim; `false` nếu không (hoặc loại chưa đăng ký); `null` nếu mục không nêu loại.
- **Thứ tự do lõi bảo đảm:** cũ → mới theo `at` (so theo **thời điểm thật**, không so chuỗi — lệch múi giờ không làm sai), hoà thì theo `doc_ref`. Phân trang: mặc định 50, trần 200, `cursor` chuyển nguyên; cổng trả vượt `limit` ⇒ lỗi.
- **Phạm vi:** `branchScope` của người gọi được **chuyển** cho cổng, app phải lọc theo nó (như `core.document.list`); đơn vị khác không thấy (cổng nhận `tenantId` qua `PortCall`).
- **Khác thiết kế ban đầu (nói rõ):** lõi **không** gộp sẵn `core.trace.lookup` cho từng mục (nhân N truy vấn) — mỗi mục có `doc_ref`, người dùng / UI gọi `core.trace.lookup` khi cần (test đầu-cuối xác nhận chuỗi tới chứng từ mua). Mặt hàng thuộc app khác ⇒ `external` + `nextApp` **chưa làm**.
- **Chưa làm:** khai `journey: "by-item" | "docs-only"` trong tệp khai app (cần PR mở rộng chuẩn ở bizcity-platform trước — R-PLAT-6); màn hình "Hành trình Item" (mockup trước).

## 10. Quyền và cô lập

- Quyền của *action* do app đặt (`catalog:write`-kiểu hoặc quyền module); lõi chỉ thêm **cổng năng lực theo loại** (`CAPABILITY_OFF`). Đề xuất bảng gợi ý `capability → tên quyền` để app ánh xạ (UIF-AT11), không ép.
- Tenant: mọi truy vấn dùng `tenantId` của `ctx` (RLS đã có); `prev` / `doc` ngoài đơn vị ⇒ không thấy (`PREV_UNKNOWN`).
- Phạm vi chi nhánh: `core.trace.lookup` đã áp `ctx.branchScope`; cổng `ITEM_JOURNEY` phải nhận cùng phạm vi.
- Bước R3-kiểu (ghi giảm, thanh lý, ghi tăng tài sản) nên đòi vai cao / step-up: **thuộc app**, lõi chỉ cho `capability.group = 'ket_thuc' | 'tai_chinh'` làm gợi ý (`core/step-up.ts` sẵn có).

## 11. Kiểm chứng (cho Trust Engine) và kế hoạch thử

**Bằng chứng đề xuất — mở rộng `tools/kiem-uif.mjs`:** `UIF-C7.step` (chạy được bước hợp lệ + 8 ca âm bảng §5, không cần CSDL: hàm thuần `validateItemStep`), `UIF-C8.chain` (có CSDL: chuỗi `fixed_asset` bảy bước trên module giả, `core.trace.lookup` truy ngược thanh lý → mua; thiếu CSDL ⇒ **SKIP**, không PASS).

| UIF-AT | Ca thử (PostgreSQL thật, module giả `uifdemo`) | Mong đợi |
|---|---|---|
| AT04 | bảy bước `fixed_asset` + sáu bước còn lại mỗi hồ sơ một chuỗi ngắn | mỗi bước có `link` đúng vai; sai thứ tự ⇒ `BAD_TRANSITION` |
| AT05 | cùng `item_id`, hai `purpose`, hai chuỗi | không nhân đôi số lượng (qua `ITEM_STATE` giả) |
| AT06 | một chứng từ 3 đơn vị, 3 bước song song cùng khoá / `retry` | một liên kết, ≤ 1 sự kiện mỗi `dedupeKey`; Σ đơn vị bảo toàn |
| AT07 | `service`: chuỗi mua → nghiệm thu → sử dụng | không có khoá `location`; chuyển vật lý bị chặn |
| AT08 | `tool`: cấp phát khi đã có người giữ | `STATE_INSUFFICIENT` (qty trong `in_stock` = 0) |
| AT10 | nâng phiên bản loại giữa chuỗi | bước cũ vẫn kiểm theo phiên bản ghim; bước mới theo bản mới |
| AT11 | loại không bật `recall`; `prev` đơn vị khác | `CAPABILITY_OFF`; `PREV_UNKNOWN` |
| AT12 | gửi lặp cả action cùng khoá | phản hồi cũ, 1 liên kết, 1 sự kiện |
| AT15 | `core.trace.lookup(thanh_ly)` | trả đủ chuỗi tới chứng từ mua, `depth` đủ |
| (dry-run) | `?dryRun=1` | không liên kết, không sự kiện, không ảnh chụp |

**Thử ngược (mutation) bắt buộc trước khi mở PR:** bỏ kiểm `prev` / bỏ kiểm khoá / bỏ `ON CONFLICT` / bỏ `dedupeKey` ⇒ mỗi cái phải làm một ca đỏ.

## 12. Phương án đã cân nhắc và loại

| Phương án | Vì sao loại |
|---|---|
| Bảng `item_lifecycle_events` ở lõi (sổ bước) | bảng mới, kho thứ hai song song bản ghi app + `document_links` (R-STD-UIF-5, chủ chốt "không bảng mới"); lệch dữ liệu |
| Lõi giữ cột `status` của vật phẩm | trạng thái là chiều *vật lý của từng lượng*, không phải thuộc tính mặt hàng; sửa tay được ⇒ trái UIF-R06 |
| Tự dựng workflow engine cho vật phẩm | đã có `workflow.ts` cho *chứng từ*; trạng thái vật lý đi theo hồ sơ vàng, không phải duyệt chứng từ — dùng lại `itemTransition`, không engine thứ hai (UIF-R11) |
| Lõi phát `bizcity.item.*` | trái STD-EVT-3 (`bizcity.*` chỉ Core) và bước là việc của app |
| Sự kiện làm sổ hành trình | hết hạn 90 ngày; chỉ để liên thông |
| Tin hẳn `fromState` người gọi, không dấu vết | im lặng coi là đúng là điều tệ nhất; thay bằng cổng **tuỳ chọn** `ITEM_STATE` + cờ `stateVerified` + `requireState` cho lớp nghiệp vụ chọn chặt (Q-UIF-9) |
| Lõi ép `ITEM_STATE` bắt buộc ở L2 (đề xuất đầu) | chủ chốt: độ chặt là phạm trù nghiệp vụ; lõi chỉ cung cấp cơ chế |

**Chạm lane R:** (a) thêm `'item-type'` vào `REGISTRY_KINDS` của `registry-index.ts` (UAR-02b) — *yêu cầu*, không tự sửa; (b) nếu muốn module khai `ITEM_STATE` / `ITEM_JOURNEY` trong manifest app — hợp đồng UAR · 20.

## 13. Kế hoạch lát cắt và câu hỏi chờ chủ

Bốn lát, mỗi lát một PR, mỗi lát tự kiểm:

| Lát | Nội dung | Điều kiện đạt |
|---|---|---|
| 4a | `validateItemStep` thuần + kiểu (contracts) + `assertQtyConserved` + `UIF-C7` | **xong** (open-silk#355): unit không CSDL, mutation đỏ |
| 4b | `recordItemStep(s)` trên `ActionContext` + module giả `uifdemo` + test PostgreSQL (AT04, 05, 06, 07, 08, 10, 11, 12, 15, dry-run, huỷ giao dịch, tách lô) + `UIF-C8` | **xong:** 12/12 test PostgreSQL thật; 6 lần phá mã đều đỏ; `UIF-C8` trong `kiem-uif` (SKIP nếu không có CSDL) |
| 4c | `ITEM_JOURNEY` + `core.item.journey` (`UIF-C9`) | **xong:** 7/7 test PostgreSQL thật đầu-cuối với cổng ghi 4b; 7 lần phá mã đều đỏ (một lần lộ lỗ hổng test về thứ tự — đã bổ sung ca cổng trả lộn xộn) |
| 4d | tài liệu cho dev app (khuôn ghi một bước, 3 ví dụ), đăng loại sự kiện bước | **xong:** [`docs/guides/ITEM-LIFECYCLE.md`](../../guides/ITEM-LIFECYCLE.md), 3 ví dụ chạy thật (`UIF-C10`), `registerItemStepEvent` / `listItemStepEventTypes` (`core/item-events`, 3 test); `kiem-lien-ket` đạt. Còn: đăng ký loại vào registry chung do lane R duyệt (đề xuất kèm khi lane R mở registry) <!-- [2026-12-06 01:24 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4d --> |

**Câu hỏi chờ chủ:** đã chốt hết ở §15.

## 14. Phụ lục — ví dụ `fixed_asset` bảy bước (open-ketoan sẽ có dạng tương tự)

| # | `transition` | `fromState` → `to` | `doc` (chứng từ bước) | `prev` / `link` | `keys` đặc thù |
|---|---|---|---|---|---|
| 1 | `mua` | `new` → `ordered` | `ketoan.po:…` | — | `purpose`, `qty` |
| 2 | `nghiem_thu` | `ordered` → `accepted` | `ketoan.receipt:…` | PO · `source` | `location` |
| 3 | `ghi_tang` | `accepted` → `recognized` | `ketoan.asset_add:…` | receipt · `ledger`* | `asset_id`, `serial` |
| 4 | `su_dung` | `recognized` → `in_use` | `ketoan.asset_use:…` | ghi tăng · `source` | `holder`, `location` |
| 5 | `dieu_chuyen` | `in_use` → `in_use` | `ketoan.asset_move:…` | su_dung · `source` | `location` mới |
| 6 | `thu_hoi` | `in_use` → `recalled` | `ketoan.asset_recall:…` | điều chuyển · `source` | `holder` cũ |
| 7 | `thanh_ly` | `recalled` → `disposed` | `ketoan.asset_dispose:…` | thu hồi · `source` | — |

\* vai theo `golden-profiles.json` (`ghi_tang` mang `ledger`); tên loại chứng từ `ketoan.*` là **minh hoạ**, do open-ketoan đặt. Khấu hao / bút toán là của open-ketoan qua cổng sổ (`ctx.port(LEDGER)`), **không** nằm trong luồng này (UIF-R07).

## 15. Quyết định của chủ (2026-12-05)
<!-- [2026-12-05 10:35 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-4 — chủ chốt Q-UIF-9…13 -->

| Mã | Quyết định | Hệ quả cho thiết kế |
|---|---|---|
| Q-UIF-9 | `ITEM_STATE` **tuỳ chọn** (phương án B). *"Việc chặt hay không do lớp nghiệp vụ quyết định. Đây là phạm trù core."* | lõi chỉ có cơ chế: cổng tuỳ chọn, cờ `stateVerified`, `requireState` (app tự bật chặt); **bỏ** "bắt buộc ở UIF-L2" và "14 chuyển bắt buộc" của gợi ý trước; mức L2 của chuẩn **không** đòi cổng này |
| Q-UIF-10 | Phương án **C**: tiền tố app + đăng ký loại sự kiện vào sổ chung | lát 4d: mỗi app UIF đăng ký loại `<module>.item.stepped`; người nhận chung đọc danh sách; không đổi STD-EVT-3, không cần lane R cho phần này |
| Q-UIF-11 | Phương án **B**: một sự kiện / chứng từ | `items[]` ≤ 200, tách lô; `dedupeKey` có số lô; con số 200 đo ở 4b |
| Q-UIF-12 | **C**: tuỳ chọn, công bố trung thực | khai `journey` trong tệp khai (cần PR chuẩn trước); Trust không ghi đạt khi thiếu cổng; **không** quy định bắt buộc riêng cho app nào |
| Q-UIF-13 | **Cổng trước**, rồi app ghi | cổng nhận `snapshot` do app dựng sẵn (chi tiết kèm theo kỹ thuật, chưa hỏi riêng): `ITEM_STATE` phải đọc *trước* khi app trừ số lượng, nếu không đếm hai lần |

**Còn mở (không thuộc 5 câu):** yêu cầu khoá *theo từng chuyển* (ví dụ `holder` chỉ bắt buộc ở cấp phát) — hôm nay hồ sơ vàng chỉ khai `keys` cho cả hồ sơ, nên lát 4a chỉ đòi bốn khoá nền (`item_id`, `qty`, `uom`, `purpose`) + khoá theo `tracking`; các khoá còn lại tuỳ chọn nhưng nếu có phải thuộc `type.keys`. Muốn chặt hơn phải sửa chuẩn ở bizcity-platform (R-PLAT-6) — chưa đề xuất.
