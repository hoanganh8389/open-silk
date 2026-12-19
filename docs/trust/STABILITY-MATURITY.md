# OpenSilk Stability Maturity — bản máy sinh

<!-- SINH TỰ ĐỘNG bởi tools/stability-maturity.mjs — không sửa tay; sửa catalog ở docs/trust/stability-properties.json rồi chạy lại -->

Catalog **0.10-draft** · thước đo **M0-M5 0.1-draft** (**chưa duyệt**) · cổng **NOT_CONFIGURED**.
Đích: `main@c6e58984ec` · node v24.15.0 · CSDL thử có · đo lúc 2026-12-18T13:07:15.213Z. Bản phát hành: **chưa đo** (chưa có lượt nào trên artifact phát hành) ⇒ UNKNOWN.
Mức bằng chứng: **LOCAL_REPORTED** — run_id trỏ sổ bằng chứng cục bộ của máy đo (`.bizcity/evidence`, không công khai); CI GitHub không chạy. Không phải CI_VERIFIED.
Ngân sách lượt đo: **deep** (seed: mặc định, 7, 99, 3, 20270101) · chữ ký ảnh chụp: **UNSIGNED** (`docs/trust/stability-evidence-latest.json.sig`, người ký `docs/trust/stability-signers`).

Lượt bổ sung (`--only`): **RS-01, PS-01, PS-03** · deep · linux / linux-ref · node v22.23.5 · `8fb2d5d12e` · 2026-12-18T14:27Z.
Lượt bổ sung (`--only`): **BC-03** · deep · win32 · node v24.15.0 · `6f3ca2dbb7` · 2026-12-18T15:17Z.
Lượt bổ sung (`--only`): **PS-01** · deep · linux / linux-ref · node v22.23.5 · `fb777c88a2` · 2026-12-19T08:33Z.
Lượt bổ sung (`--only`): **PS-01** · deep · linux / linux-ref · node v22.23.5 · `2c0334c062` · 2026-12-19T10:18Z.
Stability Maturity KHÔNG phải Trust Score và không đổi trọng số T01–T09. Mức phản ánh độ kiểm chứng, không phải xác suất không có lỗi.

**Maturity 0.0 / 100 · Ready 0.0 / 100 · có kết quả hợp lệ 30 / 30 · cổng NOT_CONFIGURED**

Health: PASS 29 · FAIL 1 · UNKNOWN 0 · BLOCKED 0 · N/A 0 · mức bằng chứng chờ duyệt: DI-01 (M3), DI-02 (M3), DI-03 (M3), TS-01 (M3), TS-02 (M3), TS-03 (M3), RS-01 (M3), RS-02 (M3), RS-03 (M3), BC-01 (M3), BC-02 (M3), BC-03 (M3), SM-01 (M3), SM-02 (M3), SM-03 (M3), RC-01 (M3), RC-02 (M3), RC-03 (M3), SI-01 (M3), SI-02 (M3), SI-03 (M3), PS-02 (M3), PS-03 (M3), RL-01 (M3), RL-02 (M3), RL-03 (M3), FP-01 (M3), FP-02 (M3), FP-03 (M3)

## 10 nhóm

| Nhóm | Trust | Maturity | Ready | Có kết quả | Thuộc tính |
|---|---|---:|---:|---:|---|
| DI Data Integrity | T02 | 0.0 | 0.0 | 3 / 3 | DI-01 M0 PASS · DI-02 M0 PASS · DI-03 M0 PASS |
| TS Transaction Safety | T02, T06 | 0.0 | 0.0 | 3 / 3 | TS-01 M0 PASS · TS-02 M0 PASS · TS-03 M0 PASS |
| RS Runtime Stability | T07 | 0.0 | 0.0 | 3 / 3 | RS-01 M0 PASS · RS-02 M0 PASS · RS-03 M0 PASS |
| BC Backward Compatibility | T01, T04 | 0.0 | 0.0 | 3 / 3 | BC-01 M0 PASS · BC-02 M0 PASS · BC-03 M0 PASS |
| SM Safe Migration | T05 | 0.0 | 0.0 | 3 / 3 | SM-01 M0 PASS · SM-02 M0 PASS · SM-03 M0 PASS |
| RC Recovery | T05, T06 | 0.0 | 0.0 | 3 / 3 | RC-01 M0 PASS · RC-02 M0 PASS · RC-03 M0 PASS |
| SI Security & Isolation | T03 | 0.0 | 0.0 | 3 / 3 | SI-01 M0 PASS · SI-02 M0 PASS · SI-03 M0 PASS |
| PS Performance Stability | T02, T07 | 0.0 | 0.0 | 3 / 3 | PS-01 M0 FAIL · PS-02 M0 PASS · PS-03 M0 PASS |
| RL Release Stability | T04, T09 | 0.0 | 0.0 | 3 / 3 | RL-01 M0 PASS · RL-02 M0 PASS · RL-03 M0 PASS |
| FP Failure Prevention | T07, T08, T09 | 0.0 | 0.0 | 3 / 3 | FP-01 M0 PASS · FP-02 M0 PASS · FP-03 M0 PASS |

## 30 thuộc tính

| ID | Mức | Bằng chứng | Health | Bắt buộc | Reuse | Delta | Thiếu để lên mức |
|---|---:|---:|---|---|---|---|---|
| `DI-01` Giao dịch đã commit và được xác nhận bền vững còn tồn tại trong phạm vi failure model cam kết | M0 | M3 | PASS | chưa | EXTEND | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `DI-02` Một thao tác nghiệp vụ không tạo hơn một hiệu ứng đã commit trong phạm vi định danh | M0 | M3 | PASS | chưa | REUSE | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `DI-03` Dữ liệu được nhận thoả ràng buộc, quan hệ và bất biến đã khai | M0 | M3 | PASS | chưa | EXTEND | 0/BLOCKED → 0/PASS | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `TS-01` Giao dịch bị huỷ không để lại hiệu ứng nào thuộc giao dịch đó | M0 | M3 | PASS | chưa | REUSE | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `TS-02` Thao tác đồng thời không phá bất biến / chuyển trạng thái được bảo vệ | M0 | M3 | PASS | chưa | EXTEND | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `TS-03` Thử lại sau lỗi / hết giờ / sập không nhân đôi hiệu ứng nghiệp vụ | M0 | M3 | PASS | chưa | REUSE | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `RS-01` Heap / RSS không tăng ngoài ngân sách đã duyệt trong tải và thời lượng xác định | M0 | M3 | PASS | chưa | NEW | 0/BLOCKED → 0/PASS | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `RS-02` Kết nối / cursor / handle trở về mức đã định sau khi lặng; không cạn pool | M0 | M3 | PASS | chưa | NEW | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `RS-03` Worker sập được cô lập; việc bền vững xử lý theo chính sách sau khởi động lại | M0 | M3 | PASS | chưa | EXTEND | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `BC-01` Hành vi API công khai tương thích với cặp phiên bản đã tuyên bố, trừ thay đổi đã duyệt | M0 | M3 | PASS | chưa | EXTEND | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `BC-02` Payload sự kiện phiên bản được hỗ trợ cho kết quả đúng; phiên bản không hỗ trợ bị từ chối rõ | M0 | M3 | PASS | chưa | EXTEND | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `BC-03` App đã chứng nhận qua smoke runtime / nghiệp vụ khi dùng artifact lõi tương thích | M0 | M3 | PASS | chưa | EXTEND | 0/BLOCKED → 0/PASS | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `SM-01` Migration chỉ đổi phần được duyệt, giữ nguyên dữ liệu cần bảo toàn | M0 | M3 | PASS | chưa | REUSE | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `SM-02` Chạy lại migration đã áp không lặp hiệu ứng và không đổi checksum trái phép | M0 | M3 | PASS | chưa | REUSE | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `SM-03` Migration lỗi dừng an toàn và có đường khôi phục / tiến tiếp đã kiểm chứng | M0 | M3 | PASS | chưa | EXTEND | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `RC-01` Khôi phục giữ bất biến tại điểm khôi phục | M0 | M3 | PASS | chưa | REUSE | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `RC-02` Khởi động lại không mất việc bền vững trong failure model đã khai | M0 | M3 | PASS | chưa | REUSE | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `RC-03` Đồng bộ sau phục hồi hội tụ đúng hợp đồng, không nhân đôi hiệu ứng | M0 | M3 | PASS | chưa | EXTEND | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `SI-01` Đơn vị không đọc / ghi được đối tượng của đơn vị khác ngoài quyền chia sẻ tường minh | M0 | M3 | PASS | chưa | REUSE | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `SI-02` Action không được cấp quyền bị từ chối và không có hiệu ứng | M0 | M3 | PASS | chưa | REUSE | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `SI-03` Quyền bị thu hồi không dùng được sau hạn thu hồi đã duyệt | M0 | M3 | PASS | chưa | EXTEND | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `PS-01` Độ trễ / tỉ lệ lỗi trong SLO cho tải, máy và cỡ dữ liệu đã khai | M0 | M0 | FAIL | chưa | NEW | 0/BLOCKED → 0/FAIL | verifier positive chưa PASS trên đích |
| `PS-02` Số câu / chi phí truy vấn tăng theo ngân sách đã duyệt, không N+1 ngoài dự kiến | M0 | M3 | PASS | chưa | EXTEND | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `PS-03` Độ sâu hàng đợi, tỉ lệ thử lại, tài nguyên trong ngân sách; tồn đọng xả trong hạn sau phục hồi | M0 | M3 | PASS | chưa | EXTEND | 0/BLOCKED → 0/PASS | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `RL-01` Artifact phát hành trùng digest với artifact đã chạy kiểm bắt buộc, chữ ký hợp lệ | M0 | M3 | PASS | chưa | EXTEND | 0/UNKNOWN → 0/PASS | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `RL-02` Mọi phép kiểm bắt buộc được chạy và có bằng chứng hợp lệ; bỏ qua / một phần / rỗng không thành PASS đủ | M0 | M3 | PASS | chưa | REUSE | 0/UNKNOWN → 0/PASS | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `RL-03` Hồi quy nghiêm trọng đã biết không tái xuất hiện trong ứng viên thuộc phạm vi chứng nhận | M0 | M3 | PASS | chưa | REUSE | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `FP-01` Lỗi nghiêm trọng đã đóng có nguyên nhân gốc, test hồi quy và bằng chứng phân biệt trước / sau sửa | M0 | M3 | PASS | chưa | EXTEND | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `FP-02` Bằng chứng thiếu / hỏng / bị sửa không được nhận là PASS | M0 | M3 | PASS | chưa | REUSE | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |
| `FP-03` SelfFix chỉ sửa phạm vi được phép, kiểm lại độc lập; kế hoạch cũ / trái phép không gây hiệu ứng | M0 | M3 | PASS | chưa | REUSE | = | đủ bằng chứng M3, chờ chủ duyệt phạm vi / oracle (review) |

## Verifier đã chạy

| Thuộc tính | Vai | Trạng thái | Ghi chú |
|---|---|---|---|
| DI-01 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| DI-01 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| DI-01 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| DI-02 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| DI-02 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| DI-02 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| DI-03 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| DI-03 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| DI-03 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| TS-01 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| TS-01 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| TS-01 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| TS-02 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| TS-02 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| TS-02 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| TS-03 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| TS-03 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| TS-03 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RS-01 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RS-01 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RS-01 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RS-02 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RS-02 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RS-02 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RS-03 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RS-03 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RS-03 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| BC-01 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| BC-01 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| BC-01 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| BC-02 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| BC-02 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| BC-02 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| BC-02 | limit | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| BC-03 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| BC-03 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| BC-03 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SM-01 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SM-01 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SM-01 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SM-02 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SM-02 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SM-02 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SM-03 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SM-03 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SM-03 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RC-01 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RC-01 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RC-01 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RC-02 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RC-02 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RC-02 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RC-03 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RC-03 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RC-03 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SI-01 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SI-01 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SI-01 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SI-01 | limit | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SI-02 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SI-02 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SI-02 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SI-03 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SI-03 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SI-03 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| SI-03 | limit | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| PS-01 | positive | FAIL | 1 ca: 0 qua · 1 trượt · 0 bỏ qua |
| PS-01 | systematic | FAIL | 1 ca: 0 qua · 1 trượt · 0 bỏ qua |
| PS-01 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| PS-02 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| PS-02 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| PS-02 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| PS-03 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| PS-03 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| PS-03 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RL-01 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RL-01 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RL-01 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RL-02 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RL-02 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RL-02 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RL-03 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RL-03 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| RL-03 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| FP-01 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| FP-01 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| FP-01 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| FP-02 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| FP-02 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| FP-02 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| FP-02 | limit | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| FP-03 | positive | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| FP-03 | systematic | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| FP-03 | negative | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| FP-03 | limit | PASS | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |

## Lượt trong sổ bằng chứng

| Tệp | run_id | Trạng thái lượt | Ca qua / tổng | sha256 tệp |
|---|---|---|---:|---|
| `packages/cli/test/stab-rl01-rl02-release.test.mjs` | `20261218T130715270Z-8a90cb5b07db8276` | PASS | 6 / 6 | `fed359d28107` |
| `packages/platform/test/stab-bc01-public-surface.test.mjs` | `20261218T130809457Z-52d05531022e65a1` | PASS | 3 / 3 | `255e32af4bf8` |
| `packages/platform/test/stab-crash-durability.test.mjs` | `20261218T130838294Z-00445cab3a1c91b1` | PASS | 6 / 6 | `0aaf9308b78e` |
| `packages/platform/test/stab-di02-idempotency.test.mjs` | `20261218T131134876Z-6a50292ff9d2f421` | PASS | 3 / 3 | `bfb8cc4ff3be` |
| `packages/platform/test/stab-di03-data-invariants.test.mjs` | `20261218T131157705Z-b585bba524187670` | PASS | 3 / 3 | `15c03eaf1152` |
| `packages/platform/test/stab-fp01-failure-ledger.test.mjs` | `20261218T131217316Z-2d54357eeb99d830` | PASS | 3 / 3 | `d628947b3af3` |
| `packages/platform/test/stab-fp03-selffix-scope.test.mjs` | `20261218T131219922Z-7f8531ae6649a63d` | PASS | 4 / 4 | `8d4c420af412` |
| `packages/platform/test/stab-ps02-query-budget.test.mjs` | `20261218T131236005Z-8bcf6fcdc706a28e` | PASS | 3 / 3 | `1bcfb8dc43ad` |
| `packages/platform/test/stab-rc01-restore.test.mjs` | `20261218T131302197Z-bef6fc781d716c73` | PASS | 3 / 3 | `0e83b448ed34` |
| `packages/platform/test/stab-rs02-connection-hygiene.test.mjs` | `20261218T131530353Z-446c6b839723c7b1` | PASS | 3 / 3 | `97220e0c9ebf` |
| `packages/platform/test/stab-rs03-worker-isolation.test.mjs` | `20261218T131616938Z-5135dc64085d973e` | PASS | 3 / 3 | `492841ff4a01` |
| `packages/platform/test/stab-si01-tenant-isolation.test.mjs` | `20261218T132155592Z-98f970304cbe5f3d` | PASS | 4 / 4 | `0d557ae38a61` |
| `packages/platform/test/stab-si02-authorization.test.mjs` | `20261218T132225807Z-322adf68f14de23e` | PASS | 3 / 3 | `9e831b921f0c` |
| `packages/platform/test/stab-si03-revocation.test.mjs` | `20261218T132251256Z-a5e8908464415a83` | PASS | 4 / 4 | `de9412a9febc` |
| `packages/platform/test/stab-sm01-migration-integrity.test.mjs` | `20261218T132306325Z-9fc9404aed71585e` | PASS | 3 / 3 | `3a0fadb92a14` |
| `packages/platform/test/stab-sm02-sm03-migration-runner.test.mjs` | `20261218T132325395Z-f7a8b1d3ed245b15` | PASS | 6 / 6 | `031147d15a68` |
| `packages/platform/test/stab-sync-recovery-contract.test.mjs` | `20261218T132424148Z-682bb2bf72abfcf1` | PASS | 7 / 7 | `148f49bbfe3d` |
| `packages/platform/test/stab-ts-transaction.test.mjs` | `20261218T132445475Z-bc6b0302b1741434` | PASS | 6 / 6 | `f26f43f29da9` |
| `packages/platform/test/stab-ts02-concurrent-transition.test.mjs` | `20261218T132503522Z-b1a90f8b7c4a1235` | PASS | 3 / 3 | `de674143cf1d` |
| `packages/testing/test/stab-fp02-evidence-integrity.test.mjs` | `20261218T132517865Z-fbb3823858be3c44` | PASS | 4 / 4 | `436e65b3af59` |
| `packages/testing/test/stab-rl03-regression-gate.test.mjs` | `20261218T132527716Z-f15f0bf7c2932850` | PASS | 3 / 3 | `10f6d46aeb53` |
| `packages/platform/test/stab-ps01-latency-slo.test.mjs` | `20261219T101926194Z-6e81c21c23a2afae` | FAIL | 1 / 3 | `a3b65d61e948` |
| `packages/platform/test/stab-ps03-queue-drain.test.mjs` | `20261218T142947467Z-5e7a5ef5698462fa` | PASS | 3 / 3 | `86c2246c5bc1` |
| `packages/platform/test/stab-rs01-memory-budget.test.mjs` | `20261218T145033852Z-f54045f3e1b5e55d` | PASS | 3 / 3 | `659b04894892` |
| `packages/platform/test/stab-bc03-app-smoke.test.mjs` | `20261218T151713137Z-13c444f2271107a5` | PASS | 3 / 3 | `7a3e97759897` |

## Giới hạn đã biết (không tính PASS cho phần này)

- `DI-01` Thời điểm giết là thời gian thực: seed cố định lịch, không cố định điểm cắt
- `DI-01` Không kiểm sập Postgres / mất đĩa (cần môi trường riêng; RC-01 lo sao lưu)
- `DI-03` Chỉ tiền 0 chữ số lẻ, số tới 10^12; chưa sinh tiền nhiều chữ số lẻ / ngoại tệ
- `DI-03` Dòng âm hợp lệ theo R-MONEY-11 (giảm giá); oracle ban đầu sai ở điểm này và đã sửa theo hợp đồng
- `RS-01` Bộ nhớ ngoài heap V8 (Buffer / ArrayBuffer) chỉ được RSS (64 MB) chặn, không có ngân sách riêng
- `RS-01` Chỉ một module golden; tải của app thật và HTTP chưa phủ
- `RS-01` Máy linux-ref là container trên máy dev (cgroup cố định), chưa phải máy đo riêng
- `RS-02` Chưa huỷ yêu cầu từ phía khách (đóng socket HTTP giữa chừng) — chỉ lỗi và hết giờ phía CSDL
- `RS-02` Chưa đo cursor / handle tệp — chỉ kết nối CSDL
- `RS-03` Tiến trình API là tiến trình cha cùng máy, không phải máy chủ HTTP thật dưới tải
- `RS-03` Chưa giết B / cả hai cùng lúc (đã có ở RC-02: một dispatcher bị giết lặp)
- `BC-01` Chỉ mức CHỮ KÝ; hành vi khác nhau giữa hai bản cùng chữ ký cần chạy song song hai bản (tools/dien-tap/do-api.mjs) — chưa chạy
- `BC-02` Sổ nhận chọn handler theo type, KHÔNG theo version: gói version 2 của loại đã biết vào handler version 1 (ca known-gap; yêu cầu LANES §9.4)
- `BC-03` Chỉ personal-assets; open-cake chờ UAR-05A, open-ketoan chờ UAR-05B
- `BC-03` Không phụ thuộc seed: 5 seed DEEP lặp cùng một phép thử
- `BC-03` Smoke chạy qua app.inject, chưa qua HTTP thật; app trong repo, chưa phải repo ngoài
- `SM-03` Chỉ đường tiến tiếp (sửa tệp); khôi phục bằng sao lưu thuộc RC-01
- `SM-03` Chưa ngắt tiến trình giữa hai tệp (sập thật) — mỗi tệp một giao dịch nên trùng với ca lỗi giữa lô
- `RC-01` Không có container có pg_dump ⇒ ca bị bỏ qua ⇒ BLOCKED, không PASS
- `RC-01` Chưa đo RPO / RTO theo ngân sách đã duyệt (chưa có ngân sách)
- `RC-02` Hiệu ứng ngoài CSDL (HTTP, tin nhắn) vẫn là ít nhất một lần — ngoài phạm vi (docs/uar/50)
- `RC-03` Chưa có chủ dữ liệu / epoch trong lịch sinh (đã có ở sync-inbox T12)
- `RC-03` Chưa phía GỬI bị ngắt (peer-delivery) — chỉ phía nhận
- `SI-01` runAction ngoài ngữ cảnh yêu cầu (việc nền, CLI) không gắn bizcity.tenant_id từ auth ⇒ RLS mở; cô lập chỉ còn ở repo (ca known-gap khoá hiện trạng; yêu cầu LANES §9.4)
- `SI-01` action-negative.test.mjs chạy bằng superuser (không DB_SET_ROLE) ⇒ ca "vượt đơn vị" ở đó chỉ chứng minh lớp repo, không chứng minh RLS
- `SI-03` Đường không phiên bản (extraAuthz không truyền version) giữ vai cũ tới 15 giây — hạn chưa được chủ duyệt (ca known-limit)
- `SI-03` Chưa kiểm phiên SSO mang perms trong vé (thu hồi có hiệu lực khi vé hết hạn)
- `PS-01` Độ trễ đo ở runAction trong tiến trình, chưa qua HTTP
- `PS-01` Postgres cùng container với ứng dụng trên linux-ref; mạng thật chưa phủ
- `PS-01` Máy linux-ref là container trên máy dev (cgroup cố định), chưa phải máy đo riêng
- `PS-01` Lượt linux-ref 2026-12-18 vượt SLO (p95 65,3 ms ở ca dương) — chủ giữ SLO, việc tối ưu hiệu năng PERF-PS01 mở ở CLAIMS
- `PS-01` Lượt linux-ref 2026-12-19 sau ADR-0020 (lõi làm mới thống kê sau lần nhập, `fb777c88`): ca dương p95 42,9–57,8 ms, 3 / 5 seed đạt; systematic 15 / 15 biến thể đạt (trước: một biến thể 51,7 ms). Phần còn vượt là CPU bão hoà 4 luồng / 2 CPU ở bước tạo — vẫn FAIL, PERF-PS01 còn mở
- `PS-01` Lượt DEEP linux-ref 2026-12-19 chiều (2c0334c0): ca dương p95 37,4–81,0 ms, vẫn FAIL; cùng mã lặp 5 lần p95 27,7–30,6 ms, tắt synchronous_commit không bớt nhiễu — máy đo dùng chung bị bớt CPU, cần máy đo riêng hoặc hiệu chuẩn trong lượt (Q-STAB-6: chủ chọn giữ nguyên 2026-12-19)
- `PS-02` Trần tuyệt đối số câu / action chưa được chủ duyệt — chỉ khẳng định độ dốc
- `PS-02` Chưa phủ các danh sách của app (chỉ sổ chứng từ lõi)
- `PS-03` Một subscriber, một đơn vị; tải nhiều đơn vị / nhiều consumer chưa phủ
- `PS-03` Ngắt là SIGKILL tiến trình, chưa phủ mất kết nối CSDL
- `PS-03` Máy linux-ref là container trên máy dev (cgroup cố định), chưa phải máy đo riêng
- `RL-01` Khoá ký tạm của test, không phải khoá phát hành thật
- `RL-01` Chưa cài gói tgz đã nhận rồi so hành vi (chỉ băm + chữ ký)
- `RL-02` exec giả lập biên nhận — không chạy lệnh thật của từng bước (đã có ở release-gate.test)
- `RL-03` Chưa so lượt trên hai commit khác nhau (cùng cây tạm)
- `FP-01` Chưa chạy đối chứng đỏ/xanh (đưa lỗi trở lại) cho dòng sổ — dùng fl-doi-chung.json đã có
- `FP-01` Nguyên nhân gốc xác nhận bởi người duyệt, không kiểm được bằng máy
- `FP-02` Sổ cục bộ không ký: sửa manifest rồi ghi lại băm ở history.jsonl không bị phát hiện (ca known-limit). Ảnh chụp công khai cần chữ ký / CI độc lập trước khi tính mức evidence cao hơn LOCAL_REPORTED
- `FP-03` Kế hoạch không dùng-một-lần: chỗ lệch giống hệt quay lại trong hạn ⇒ áp lại được (known-gap, bàn giao lõi)
- `FP-03` Chưa có recipe F1 thật thứ hai; recipe thử thay recipe lõi

## Thay đổi catalog

- 0.1-draft (2026-12-16): Bản đầu: 30 ID, 5 pilot P1 (TS-01, TS-03, SI-01, SM-01, FP-02) có verifier ba vai; 25 thuộc tính còn lại chỉ có test nền (related).
- 0.2-draft (2026-12-16): P2 lát 1: verifier ba vai cho DI-01, DI-02, DI-03, TS-02, SI-02, SI-03 (+ known-limit), RC-02 — sập thật (SIGKILL) cho DI-01 / RC-02.
- 0.3-draft (2026-12-16): P2 lát 2: verifier SM-02, SM-03, RC-01, RC-03, BC-01, BC-02 (+ known-gap version); BC-03 BLOCKED có lý do; công cụ nhận khai blocked { reason, needs[], since }.
- 0.4-draft (2026-12-16): P2 lát 3: verifier RL-01 (chữ ký + băm, khoá tạm), RL-02 (judgeRuns + releaseCheck đầu-cuối), RL-03 (compareRuns trên lượt thật), FP-01 (sổ lỗi + trạng thái học), FP-03 (SelfFix thật + known-gap kế hoạch không dùng-một-lần).
- 0.5-draft (2026-12-16): P2 lát 4: verifier RS-02 (pool + pg_stat_activity), RS-03 (hai dispatcher con, chỉ một bị SIGKILL, thăm dò API), PS-02 (Bàn soi, độ dốc số câu); RS-01, PS-01, PS-03 BLOCKED có lý do (chưa có ngân sách / SLO đã duyệt). Công cụ: ngân sách --budget=quick|pr|deep, kiểm chữ ký ảnh chụp (namespace opensilk-stability). Hết P2: 30/30 có verifier hoặc BLOCKED có lý do.
- 0.6-draft (2026-12-16): ONE-SILK lát A: mỗi thuộc tính có trường silk (mã Trust Silk trust.*, phiên bản tri thức, tiêu đề, ý định ngắn, từ khoá vi/en, concepts / aliases Neuralese) — nguồn ánh xạ duy nhất; tệp docs/silk/trust.*.silk.md SINH từ đây (tools/stability-silk.mjs), không sửa tay. Mã thuộc tính giữ nguyên.
- 0.7-draft (2026-12-18): Chủ duyệt phương án A cho Q-STAB-1…4 (RS-01, PS-01, PS-03, BC-03): ngân sách / SLO / danh sách app ghi ở trường approved_budget { by, date, decision, source, … }. Bốn thuộc tính vẫn BLOCKED, lý do chuyển sang việc còn lại (verifier, máy linux-ref, lượt đo PS-03 trước khi chốt). approved_budget KHÔNG phải review mức bằng chứng M0–M5.
- 0.8-draft (2026-12-18): RS-01, PS-01 hết khai blocked: verifier stab-rs01-memory-budget / stab-ps01-latency-slo đọc approved_budget (Q-STAB-1/2 A), positive / systematic chỉ tính trên máy linux-ref (container cgroup 2 CPU + 4 GiB, STAB_MACHINE=linux-ref), negative là đột biến chạy mọi máy. Công cụ: --only=ID chạy riêng vài thuộc tính và gộp vào bằng chứng, ghi máy + commit của lượt bổ sung.
- 0.9-draft (2026-12-18): PS-03 hết khai blocked: verifier stab-ps03-queue-drain đọc approved_budget (Q-STAB-3 A, thêm outage_s = 10 cùng số đã duyệt), positive / systematic chỉ tính trên linux-ref; lượt linux-ref đầu là lượt đo trước khi chốt. Sửa L-214: skip: null làm ca đã chạy bị báo SKIP — mọi verifier tải đi qua boQua().
- 0.10-draft (2026-12-18): BC-03 hết khai blocked: verifier stab-bc03-app-smoke (Q-STAB-4 A) chứng nhận personal-assets trên hai thẻ phát hành mới nhất bằng tools/app-tren-ban-phat-hanh.mjs + smoke sao lưu / khôi phục cách ly (examples/personal-assets/test/smoke/restore.smoke.mjs). Hết BLOCKED trong catalog: 30/30 có verifier.
