# ADR-0015 — SelfFix của Runner: sửa rủi ro thấp qua action lõi, rủi ro cao chỉ lập kế hoạch

<!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] ADR-0015 (UAR-AT-23) — chủ chốt 2026-12-07: chọn đủ bốn phương án đề xuất (action lõi + CLI · F2/F3 chỉ lập kế hoạch · nhật ký kiểm toán + khoá CSDL · lane R làm trọn) -->

**Trạng thái:** Chấp nhận — chủ chốt 2026-12-07 (bốn câu hỏi, chọn cả bốn phương án đề xuất).
**Liên quan:** UAR AT-23 (`docs/uar/50-NGHIEM-THU.md`) · Trust Engine §9 SelfFix / Repair Registry · TE-1 đợt 2 (`packages/platform/src/inspect/repair.ts`, `repair-recipes.ts`; `docs/trust/TE-0-KIEM-KE.md` §4) · ADR-0012 (Runner) · ADR-0014 (CLI: CLI / API / MCP chung một bộ thao tác) · `core/audit.ts` (nhật ký có chuỗi băm).

## 1. Bối cảnh

- **AT-23** đòi: SelfFix rủi ro thấp có chạy thử (dry-run) + kiểm lại; rủi ro cao bị từ chối. Bảng nghiệm thu còn ghi "SelfFix ABSENT (TE-0)" — **đã cũ**.
- Lõi **đã có máy sửa** từ TE-1 đợt 2 (lane I, nhãn EXPERIMENTAL tới khi có ADR):
  - **phát hiện** (phép kiểm của sổ chẩn đoán) → **kế hoạch** cố định (băm, hạn 15 phút) → lúc áp kiểm lại băm, hạn, phiên bản recipe, quyền, và lỗi còn y như lúc lập (chống TOCTOU) → **áp một lần** → **kiểm lại độc lập** bằng chính phép kiểm ⇒ `VERIFIED` / `FAILED`;
  - mức rủi ro F0…F4: F1 chỉ đổi dữ liệu sinh ra (`cache:*`, `derived:*`); F2 / F3 chỉ lập kế hoạch (áp ⇒ `BLOCKED`); F4 không khai được.
- Còn thiếu (TE-0 §4 ghi rõ):
  - không có action REST / MCP, không có lệnh CLI ⇒ Runner và người vận hành không dùng được;
  - kế hoạch và kết quả **chỉ trả về**, không lưu ⇒ không có dấu vết ai sửa gì;
  - khoá chống áp chồng **chỉ trong một tiến trình** ⇒ hai bản app chạy song song có thể áp cùng lúc;
  - băm của kế hoạch là sha256 **không có khoá bí mật**. Qua HTTP, người gọi có thể sửa kế hoạch (vd kéo dài hạn) rồi tính lại băm cho khớp.

## 2. Quyết định

**D1 — Action lõi + CLI, một bộ thao tác** (cùng đường với `core.module.enable / disable`, ADR-0014):

| Action | Hiệu ứng | Việc |
|---|---|---|
| `core.repair.list` | đọc | recipe đang khai (mã, phiên bản, mức rủi ro, phép kiểm khớp, thứ bị đổi, quyền cần) |
| `core.repair.plan` | đọc dữ liệu nghiệp vụ, ghi nhật ký | **chạy thử:** chạy phép kiểm, lập kế hoạch; KHÔNG đổi gì. Trả đối tượng, thứ sẽ bị đổi (`mutates`), phép kiểm dùng để kiểm lại, hạn |
| `core.repair.apply` | ghi | áp một kế hoạch đã ký, rồi kiểm lại độc lập |

- Mở REST + MCP (`expose`).
- CLI: `bizcity repair list | plan <mã phép kiểm> [--recipe <mã>] | apply <tệp kế hoạch | ->`. CLI gọi đúng ba action này qua HTTP. Không có đường thứ hai chạy thẳng vào CSDL.
- **Đơn vị lấy từ phiên** của người gọi, không lấy từ thân yêu cầu. Kế hoạch lập cho đơn vị khác ⇒ áp bị từ chối.
- **Kế hoạch được máy chủ ký** (HMAC bằng khoá bí mật của lõi), thay cho sha256 trần. Sửa bất kỳ trường nào (hạn, đơn vị, recipe, mẫu lỗi) ⇒ `BLOCKED`.
- **Quyền:** gọi action cần `conformance:run`. Áp còn cần thêm quyền riêng của recipe (`recipe.permission`), như máy sửa đang kiểm.

**D2 — Rủi ro cao: chỉ lập kế hoạch, áp bị từ chối.**
- Giữ luật hiện có: F2 / F3 lập được kế hoạch (để chủ thấy sẽ đổi gì), áp ⇒ `BLOCKED` kèm lý do "cần duyệt riêng"; F4 không khai được recipe.
- Luồng duyệt F2 / F3 (người thứ hai duyệt, sao lưu, diễn tập) là ADR sau. AT-23 không cần.

**D3 — Dấu vết và khoá CSDL.**
- Mỗi lần **lập kế hoạch** và mỗi **kết quả áp** (kể cả `BLOCKED` / `STALE` / `FAILED`) ghi một dòng vào nhật ký kiểm toán có chuỗi băm sẵn có (`core/audit.ts`). Không thêm bảng, không thêm migration.
- `core.repair.apply` giữ khoá tư vấn Postgres (`pg_advisory_xact_lock`) theo (phép kiểm, đơn vị) trong lúc áp ⇒ hai bản app cùng áp một chỗ thì một bản bị từ chối. Khoá trong tiến trình hiện có vẫn giữ.
- Lưu ý recipe đệm (`core.modules.refresh-disabled-cache`): đệm và phép kiểm đều nằm trong từng tiến trình. Áp qua HTTP chỉ sửa bản app nhận yêu cầu, và kiểm lại cũng trên chính bản đó. Kết quả ghi rõ bản nào (instance id).

**D4 — Lane R làm trọn.**
- Lane R: viết ADR này, bỏ nhãn EXPERIMENTAL của máy sửa, thêm action / CLI / ký kế hoạch / nhật ký / khoá, và test AT-23.
- **Danh mục recipe** (có những cách sửa nào) vẫn thuộc lane I (recipe của lõi) và chủ app (recipe của app, `defineRepairRecipe`).

## 3. Không làm trong ADR này

- Luồng duyệt F2 / F3.
- Recipe ghi CSDL mới.
- Tự sửa theo lịch (không có vòng tự sửa: áp hỏng / kiểm lại hỏng ⇒ dừng, như máy sửa đang làm).
- Màn giao diện.

## 4. Nghiệm thu (AT-23 ⇒ VERIFIED)

Test tiến trình thật, app chạy production, Postgres thật — ĐẠT <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-AT-23 -->: `packages/cli/test/at23-repair.test.mjs` (+ `packages/platform/test/inspect-repair.test.mjs` cho hạn và F4), 11 / 11 đột biến bị bắt.

- [x] `plan` không đổi gì (đệm / CSDL y nguyên), trả đủ: đối tượng, thứ sẽ đổi, phép kiểm kiểm lại, hạn; có dòng nhật ký;
- [x] F1 `apply` ⇒ kiểm lại độc lập ⇒ `VERIFIED`, có dòng nhật ký; áp lại cùng kế hoạch ⇒ `STALE` (lỗi không còn);
- [x] kế hoạch bị sửa (hạn, đơn vị, recipe) ⇒ `BLOCKED`; kế hoạch hết hạn ⇒ `STALE`; kế hoạch của đơn vị khác ⇒ bị từ chối;
- [x] F2 / F3: `plan` được, `apply` ⇒ `BLOCKED`; khai recipe F4 ⇒ lỗi lúc khai;
- [x] thiếu quyền ⇒ bị từ chối; hai lần áp đồng thời cùng (phép kiểm, đơn vị) ⇒ một lần `BLOCKED`;
- [x] CLI `bizcity repair …` cho cùng kết quả và cùng mã lỗi với REST.
