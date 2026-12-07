# PHASE-006 · 20 — Lớp cache chung của lõi (FND-11)

<!-- [2026-11-29 03:45 PM Johnny Chu - Chu Hoàng Anh] S006-C0-1 — chủ chốt Q-FND-1 (FND-11 ⇒ lane I): khảo sát bảy bộ đệm rời rạc, một lỗi khoá thiếu site (PR #59), thiết kế `defineCache` tự ghép site + đơn vị vào khoá. Chỉ tài liệu; tên hàm là đề xuất. -->

> **Trạng thái:** ◐ `defineCache` có mã (S006-C1-1); Q-C-1, Q-C-2, Q-C-4 đã chốt; **Q-C-3 (huỷ sau commit, chạm `core/actions.ts`) chờ lane R** (§6). <!-- [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-1 -->
> **Chuẩn phải khớp:** [`bizcity_cache@1`](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/standard/BIZCITY-CACHE-v1.md) (chủ duyệt 2026-11-25). <!-- [2026-11-29 04:45 PM Johnny Chu - Chu Hoàng Anh] TAM-NHIN --> Bản thiết kế này và ADR-0007 **viết mà chưa đối chiếu chuẩn đó** — bảng lệch ở §7, sửa ở S006-C1-3.
> **Nguồn:** [FOUNDATION](../../FOUNDATION.md) §3 "Cache framework", FND-11; chủ chốt Q-FND-1 (2026-11-29): FND-11 ⇒ lane I, ADR trước khi code.
> **Không làm ở đây:** L2 Redis (cần ADR riêng theo R-PLAT-5), cache số dư sổ cái, cache quyết định quyền ngoài những gì đang có.

## 1. Khảo sát: bộ đệm đang có trong lõi (`origin/main` @ `bb8507b`)

Mỗi bộ đệm tự làm một kiểu: `Map` riêng, hạn riêng, khoá riêng, hàm xoá riêng, không số đo.

| Bộ đệm | Tệp | Khoá | Hạn / hợp lệ khi | Xoá | Khoá có site? |
|---|---|---|---|---|---|
| bật bóng quyền | `core/authz/shadow.ts` | `siteScopedKey(tenantId)` | 15 s | `forgetShadowEnabled` | ✅ |
| phân hệ tắt theo đơn vị | `core/module-registry.ts` | `siteScopedKey(tenantId)` | 30 s | `forgetTenantModules` | ✅ |
| trạng thái phiên | `core/security/session-state.ts` | `siteScopedKey(userId)` | 15 s / `session_version` | `forgetSession` | ✅ |
| **vai trò bổ sung** | `core/security/role-assignments.ts` | **`userId`** | 15 s, hoặc **cả ngày** khi cùng `authz_version` | `forgetRoles`, `forgetAllRoles` | ❌ **lỗi** — đã sửa, PR #59 merge @ `06d5698` <!-- [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C0-2 — chủ: "merge luôn 59, 61 và tiếp" --> |
| site theo tên miền | `db/site-registry.ts` | tên máy | 30 s | `invalidateSiteCache` | không cần (bảng điều khiển chung) |
| khai báo thư viện của module | `core/libraries/context.ts` | thư mục + mã module | cả tiến trình | `resetModuleLibraryDecls` | không cần (đọc tệp) |
| workflow YAML | `core/workflow.ts` | URL tệp | cả tiến trình | không có | không cần (đọc tệp) |

**Bài học:** người viết phải *nhớ* gọi `siteScopedKey`. Ba chỗ nhớ, một chỗ quên ⇒ leo quyền giữa hai site ở `SITE_MODE=multi` (tái hiện được, test ở PR #59). Lỗi này không do thiếu kỹ năng mà do API cho phép quên.

## 2. Mục tiêu

1. **Không thể quên phạm vi:** khoá luôn do lõi ghép `site ⨯ đơn vị ⨯ vùng tên ⨯ khoá`; người gọi chỉ đưa phần khoá của mình.
2. **Một cách nói về độ tươi:** hạn (TTL) và / hoặc phiên bản (vd `authz_version`, `session_version`) khai một lần ở định nghĩa.
3. **Có trần:** số mục tối đa mỗi vùng tên, bỏ mục cũ nhất (LRU), không phình bộ nhớ.
4. **Đo được:** trúng / trượt / bỏ / huỷ và thời gian nạp, theo vùng tên — không có khoá, không có giá trị trong số đo.
5. **Huỷ sau commit:** huỷ vì ghi dữ liệu chạy **sau khi** giao dịch commit; giao dịch huỷ thì không huỷ đệm.
6. **Không làm nguồn sự thật:** đệm không bao giờ là căn cứ để cho ghi; ghi luôn đọc CSDL.

## 3. Thiết kế (đề xuất)

```ts
// @bizcity/platform/cache — ĐỀ XUẤT
const roles = defineCache<ExtraAuthz>({
  name: 'core.authz.extra-roles',        // vùng tên: chữ thường, chấm, gạch ngang — nhãn số đo
  scope: 'site',                         // 'site' (mặc định) | 'tenant' (thêm đơn vị từ ngữ cảnh) | 'global' (chỉ dữ liệu đọc từ tệp)
  ttlMs: 15_000,                         // tuỳ chọn
  max: 5_000,                            // trần mục; LRU
});

await roles.get(userId, { version: authzVersion }, () => loadFromDb());  // trúng ⇒ trả; trượt / khác version / hết hạn ⇒ nạp (một lần cho nhiều lời gọi đồng thời)
roles.forget(userId);                    // trong site / đơn vị đang chạy
roles.forgetAll();                       // mọi mục của vùng tên, mọi site
afterCommit(tx, () => roles.forget(id)); // huỷ sau commit (giao dịch huỷ ⇒ không chạy)
```

- **Khoá:** `site ⨯ [đơn vị] ⨯ name ⨯ key`, ghép trong lõi bằng `currentRequest()`. `scope: 'tenant'` mà ngữ cảnh không có đơn vị ⇒ **ném lỗi** (không lặng lẽ dùng khoá chung). `scope: 'global'` chỉ dùng cho dữ liệu không thuộc site nào (tệp manifest, workflow) — kiểm bằng ca test.
- **Chống dồn nạp:** nhiều lời gọi trượt cùng khoá trong lúc đang nạp ⇒ chờ chung một lần nạp (thay cho mỗi lời gọi một truy vấn).
- **Số đo:** `bizcity_cache_requests_total{cache,result}` (`hit` / `miss` / `stale`) và `bizcity_cache_evictions_total{cache,reason}` qua `core/metrics.ts` (nhãn tập nhỏ, R-OBS-4: không đơn vị, không khoá). Bàn soi (I-7) đọc thêm theo yêu cầu: vùng tên, kết quả, thời gian nạp, lý do huỷ — khoá **đã băm**, không giá trị.
- **Huỷ sau commit:** cần một móc `afterCommit` trên giao dịch của action. Lõi hiện chưa có móc này ⇒ C1 dựng nó ở phạm vi nhỏ nhất (danh sách hàm chạy sau `commit` của `runAction`), hoặc dùng sự kiện outbox nếu lane T đã có đường subscriber phù hợp (Q-C-3).
- **Nhiều tiến trình:** L1 chỉ trong tiến trình. Đồng bộ giữa tiến trình dựa vào hạn + phiên bản như hôm nay. L2 Redis để sau, ADR riêng.

## 4. Đường dời (mỗi bộ đệm một PR, chủ tệp duyệt)

| Thứ tự | Bộ đệm | Chủ tệp | Lý do thứ tự |
|---|---|---|---|
| 1 | vai trò bổ sung (`role-assignments.ts`) | lõi bảo mật (lane R duyệt) | vừa có lỗi; sau PR #59 chuyển sang `defineCache` để không tái phát — **làm ở S006-C2-1** <!-- [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C2-1 --> |
| 2 | trạng thái phiên (`session-state.ts`) | lõi bảo mật (R) | cùng khuôn với 1 — **làm ở S006-C2-2** <!-- [2026-11-29 04:22 PM Johnny Chu - Chu Hoàng Anh] S006-C2-2 / S006-I7-1 --> |
| 3 | bóng quyền, phân hệ tắt | lane R | đã có site trong khoá; được thêm số đo |
| 4 | khai báo thư viện, workflow | lõi | `scope: 'global'`, chỉ thêm trần + số đo |

Lane I viết `defineCache` và PR dời; tệp thuộc lane khác thì lane đó duyệt và merge. Không dời nhiều bộ đệm trong một PR.

**Ghi chú S006-C2-1** <!-- [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C2-1 -->: chế độ cũ "không version ⇒ dùng lại bất kỳ mục nào dưới 15 s" và "có version ⇒ cùng version + cùng ngày" tách thành hai vùng tên. Khác biệt duy nhất: đường không version không dùng lại mục do đường có version nạp (tối đa thêm một lần đọc, không bao giờ cũ hơn). Chống dồn nạp dùng chung một lần đọc cho các lời gọi đồng thời cùng người dùng, kể cả khi truyền kết nối khác — chỉ là đọc, kết quả như nhau.

**Ghi chú S006-C1-2** <!-- [2026-11-29 04:22 PM Johnny Chu - Chu Hoàng Anh] S006-C2-2 / S006-I7-1 -->: action gọi qua `runAction` không đặt đơn vị vào ngữ cảnh yêu cầu (đơn vị nằm ở `ctx.tenant.id` và `set_config` của giao dịch). Vì không sửa `core/actions.ts` (tệp lane R), `scope: 'tenant'` nhận `{ tenantId }` tường minh; ngữ cảnh có đơn vị khác ⇒ ném. Đưa đơn vị của action vào ngữ cảnh bất đồng bộ là việc có thể làm cùng Q-C-3.

## 5. Không làm

- Không cache số dư, bút toán, tồn kho (dữ liệu của sổ: đọc CSDL).
- Không cache quyết định quyền đã ghép (`authorize(...)`), chỉ cache dữ liệu đầu vào như hôm nay.
- Không Redis, không phụ thuộc mới ở C0–C3.
- Không bảng mới, không migration.

## 6. Câu chờ chủ

| Mã | Câu hỏi | Đề xuất |
|---|---|---|
| Q-C-1 | Merge PR #59 (sửa khoá đệm vai trò) ngay, trước 0.7.0? | **chốt: có** — đã merge @ `06d5698` (2026-11-29 03:50 PM) |
| Q-C-2 | Đặt `defineCache` ở `@bizcity/platform/cache` (đường con mới của platform), không gói mới? | **chốt: có** (chủ "tiếp", 2026-11-29 03:50 PM) <!-- [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-1 --> |
| Q-C-3 | Huỷ sau commit: dựng móc `afterCommit` nhỏ trong `runAction` (chạm `core/actions.ts` — tệp chung, xin lane R) hay đợi đường sự kiện của lane T? | móc `afterCommit` nhỏ, chỉ thêm, lane R duyệt |
| Q-C-4 | Thứ tự dời §4: bắt đầu từ vai trò bổ sung? | **chốt: có** (chủ "tiếp") |

## 7. Đối chiếu với chuẩn `bizcity_cache@1` <!-- [2026-11-29 04:45 PM Johnny Chu - Chu Hoàng Anh] TAM-NHIN -->

| Luật | Nội dung | `defineCache` trên `main` | Việc |
|---|---|---|---|
| R-CACHE-1 | không đệm số dư, sổ, công nợ, tồn kho, báo cáo, trạng thái chứng từ | ✅ không có bộ đệm nào như vậy; chưa có bộ kiểm chặn | S006-C1-3 (ghi vào tài liệu dùng) |
| R-CACHE-3 | chỉ danh mục chậm đổi + tra cứu ngoài; TTL ≤ 5 phút | ✅ hạn mặc định 5 phút, khai quá 5 phút ⇒ ném lúc khai; `core.authz.extra-roles` nay cũng hết hạn sau 5 phút (trước: cả ngày theo `authz_version`) <!-- [2026-11-29 05:07 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 --> | xong S006-C1-3 |
| R-CACHE-4 · R-SITE-6 | khoá có site + tenant + config_version | ✅ site / đơn vị do lõi ghép; phiên bản truyền khi đọc | — |
| R-CACHE-5 | xoá sau commit, qua sự kiện | ✅ <!-- [2026-12-02 08:52 PM Johnny Chu - Chu Hoàng Anh] S006-C2-3 --> ba đệm xoá **sau commit** qua `ctx.afterCommit`: vai trò bổ sung, trạng thái phiên (#202, `cache-sau-commit.test.mjs`) và phân hệ tắt (S006-C2-3: `setModuleEnabled` nhận `ctx`, `cache-phan-he-sau-commit.test.mjs` tái hiện lỗi khi không truyền) | — |
| R-CACHE-6 | mặc định trong tiến trình; test không Redis | ✅ | — |
| R-STD-CACHE-1 | một giao diện `get / set / del / wrap`, adapter `memory` + `redis`; không `new Map()` làm đệm | ✅ <!-- [2026-12-02 08:52 PM Johnny Chu - Chu Hoàng Anh] S006-C2-3 --> `get / set / del / wrap` + `wrapSync`; adapter chỉ `memory` (Q-C-5: không Redis cho 1.0). Mọi đệm dữ liệu đã qua `defineCache`: vai trò bổ sung, trạng thái phiên, `core.libraries.module-decls`, `core.workflow.files`, `core.modules.disabled`, `core.authz.shadow-enabled`. **Miễn (ghi lý do):** `authz/engine.ts` `patternCache` và `authz/shadow.ts` `catalogCache` — chỉ nhớ kết quả TÍNH từ mẫu / danh sách quyền khai trong mã, không đọc dữ liệu, không thuộc site / đơn vị | S006-C2-3 (shadow, module-registry: lane R duyệt) · S006-C2-4 (libraries, workflow) · <!-- [2026-12-02 09:52 PM Johnny Chu - Chu Hoàng Anh] S006-C2 bước 4 --> máy kiểm `node tools/kiem-dem.mjs --check` (sổ nợ `tools/kiem-dem.no.json`: 2 mục — `patternCache`, `site-registry` `byHost`; `enabledCache` + `module-registry` đã trả ở S006-C2-3 #242) <!-- [2026-12-02 10:07 PM Johnny Chu - Chu Hoàng Anh] L-123 — sửa số mục lệch sổ nợ --> |
| R-STD-CACHE-4 · SC-CACHE-P2 | mỗi chỗ đệm khai khoá, TTL, sự kiện làm mất hiệu lực; test xanh khi `CACHE=off` | ✅ `invalidatedBy` bắt buộc, hiện ở `listCaches`; `CACHE=off` ⇒ đi thẳng nguồn; `CACHE=off pnpm test` 184 đạt + 15 bỏ qua, 0 hỏng | xong S006-C1-3; đưa `CACHE=off` vào `pnpm test` / CI = yêu cầu lane R |

## 8. Đối chiếu OM13 — cache / cài đặt / tệp (S007-I-2) <!-- [2026-12-02 08:23 PM Johnny Chu - Chu Hoàng Anh] S007-⑤ C1 / C4 -->

Yêu cầu tóm tắt (bảng khoảng cách nội bộ của PHASE-007, diễn đạt lại): đơn vị nằm trong khoá do **ngữ cảnh chạy** ghép, không do người gọi tự ghép; xoá sau commit; backend đệm hỏng thì **báo**, không âm thầm rơi về bộ nhớ; không bắt buộc Redis khi chạy một bản; khoá có bản cài / đơn vị / phiên bản quyền. Không học: cấp tổ chức chỉ là metadata của khoá.

| Yêu cầu | Trên `main` | Bằng chứng | Còn |
|---|---|---|---|
| Đơn vị vào khoá từ ngữ cảnh chạy | ☑ `prefix()` lấy site từ `currentSiteId()` và đơn vị từ ngữ cảnh yêu cầu; truyền đơn vị khác ngữ cảnh ⇒ ném `CacheScopeError`; thiếu đơn vị ở phạm vi `tenant` ⇒ ném, không đọc / ghi | `cache.test.mjs` (phạm vi tenant; đơn vị tường minh khác ngữ cảnh ⇒ ném) | — |
| Khoá có bản cài / đơn vị / phiên bản quyền | ☑ site + đơn vị do lõi ghép; phiên bản (vd `tenants.authz_version`) truyền khi đọc, khác phiên bản ⇒ nạp lại. Bản cài: đệm sống trong tiến trình, không dùng chung giữa bản cài nên không cần tiền tố bản cài | `cache.test.mjs` (phiên bản), `role-cache-site.test.mjs`, `inspect-co-lap.test.mjs` (phép thử 6) | Thêm tiền tố bản cài khi có adapter dùng chung (Redis) — chưa có |
| Xoá sau commit | ☑ <!-- [2026-12-02 08:52 PM Johnny Chu - Chu Hoàng Anh] S006-C2-3 --> vai trò bổ sung, trạng thái phiên, phân hệ tắt | `cache-sau-commit.test.mjs`, `cache-phan-he-sau-commit.test.mjs` | — |
| Backend hỏng thì báo, không rơi im lặng | ☑ chỉ có bộ nhớ, không có tầng rơi; hàm nạp lỗi ⇒ ném nguyên lỗi, **không** ghi đệm, đếm `loadErrors`, Bàn soi ghi `error` | `cache.test.mjs` (lỗi nạp) | Khi có adapter Redis: lỗi kết nối phải ném / đếm, không đổi sang bộ nhớ (ghi vào ADR adapter) |
| Không bắt buộc Redis khi chạy một bản | ☑ mặc định bộ nhớ; `CACHE=off` ⇒ đi thẳng nguồn, kết quả không đổi | `cache.test.mjs` (SC-CACHE-P2) | — |
| Cài đặt hai tầng có đệm cả kết quả âm | ◐ `setting_values` của lõi (lane T); không thuộc `defineCache` hôm nay | — | ngoài lane I |
| Tệp đính kèm theo phạm vi đơn vị | ngoài cache — lane T | — | — |

**Kết luận:** những gì OM13 đòi ở lớp đệm đã có, trừ một chỗ xoá trước commit (phân hệ tắt) — sửa trong lượt dời S006-C2-3. Không có việc mới cho Redis (Q-C-5).
