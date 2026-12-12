<!-- bizcity:loi-truoc@1 — mẫu PR chung (bizcity_core_first@1 1.3, bizcity_capability_learning@1); chép vào .github/pull_request_template.md -->
## Thay đổi

<!-- một hai câu: làm gì, vì sao -->

## Lõi hay app?

- [ ] **A — đề xuất vào lõi:** đã / sẽ mở PR ở open-silk: <!-- link; chỉ sửa lõi khi ca CLL đã duyệt -->
- [ ] **B — ứng viên lõi:** viết ở `src/core-candidate/`, có dấu `@bizcity-core-candidate`
- [ ] **C — nghiệp vụ riêng của app** — lý do: <!-- vì sao chỉ app này cần -->
- [ ] Không thêm thứ phổ thông (danh sách, form, nhập / xuất, cài đặt, quyền, chứng từ, sự kiện, đồng bộ, thông báo, báo cáo…)

Đã tra lõi bằng: <!-- `node open-silk/tools/tim-loi.mjs <từ khoá>`, tệp / phiên bản đã đọc, ca CLL, sổ lỗi đã tra -->

<!-- Chọn A / B / C hoặc chạm thư mục lõi ⇒ điền đủ các dòng CLL dưới đây (bizcity_capability_learning@1). PR khác xoá khối này. -->
- Lõi đổi: <!-- yes / no / unknown — không đoán "no" -->
- CLL (quan sát / ca): <!-- mã, vd open-ketoan:obs-0001, cll:0001 — hoặc "không có tín hiệu học" -->
- Failure Ledger: <!-- mã bài học nếu có, hoặc "không" -->
- Admission / ADR: <!-- link khi đổi lõi, hoặc "không áp dụng" -->
- Dùng lại / dọn bản trùng: <!-- tài sản lõi đã dùng (gói + phiên bản), tệp riêng đã xoá -->

<!-- [2026-12-10 10:01 PM Johnny Chu - Chu Hoàng Anh] LCQ-03 — bốn dòng thư viện (bizcity_code_quality@1 §10), đồng bộ bằng bizcity-platform/tools/agents-block.mjs -->
<!-- Thêm / sửa symbol dùng lại được (hàm, kiểu, action, sự kiện, hook, component) ⇒ điền bốn dòng dưới (bizcity_code_quality@1 §10). PR khác ghi "không áp dụng". -->
- Tra thư viện: <!-- dán dòng in ra của `node ../bizcity-platform/tools/library-agent.mjs search "<ý định>" --release <bản ghim> --receipt` (không thấy cũng dán: NOT_FOUND), rồi ghi quyết định dùng lại / mở rộng / mới (A · B · C) -->
- Tài sản đổi: <!-- symbol thêm / sửa / đổi tên / dời / gộp / xoá, vai trò (FND … ADP); ánh xạ cũ → mới -->
- Lý do & tương thích: <!-- vì sao đổi; additive / compatible / breaking / chỉ tài liệu / unknown; ai đang dùng -->
- Ghi công: <!-- người góp nghiệp vụ / test / review có bằng chứng (PR, issue); không ghi tên agent / model -->

## Kiểm

<!-- lệnh đã chạy + kết quả (số pass / fail / skip — SKIP không phải PASS) -->
