# 59 — Silk Lifecycle Maturity M1–M5 (UIU-10): tiến độ xây dựng

<!-- [2026-12-20 09:13 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-10 — chủ giao 2026-12-20 -->

Mục tiêu: đo mỗi Silk trưởng thành tới đâu thay vì đếm số Silk. Có hai bảng, không gộp vào nhau:

1. **Tài liệu này:** công cụ và quy trình M1–M5 xây tới đâu.
2. **[60](60-SILK-MATURITY-SCOREBOARD.md):** mức trưởng thành thật của từng Silk, do máy sinh.

Định nghĩa từng mức, mục `## Kiểm chứng` và dòng người rà: chuẩn `bizcity_silk_thread@1` §7d ở bizcity-platform (#302). Mức là kết quả tính từ bằng chứng, không có trường tự khai. Thang này khác Stability Maturity của Trust (`docs/trust`). Không có cơ sở dữ liệu, sổ hay chỉ mục mới.

## 1. Tiến độ xây dựng

| Mức | Công cụ | Đã chứng minh trên Silk thật | Còn thiếu |
|---|---|---|---|
| M1 Mapped | xong | 41/55 Silk sạch phần máy kiểm | Người rà phạm vi: 0/55 |
| M2 Verified | xong | 27 Trust Silk có ca dương, ca âm đạt trong sổ bằng chứng | Business Silk chưa nối ca test trên `main` |
| M3 Observable | xong | Chỉ một quy tắc trong bản thử cục bộ (công nợ R06) | Trust Silk cần chỗ khai phép kiểm trong catalog (lane I) |
| M4 Transferable | xong, mới thử bằng dữ liệu giả lập | Chưa có | Việc thật có biên nhận `intake.start` trước khi viết mã |
| M5 Adaptive | xong, mới thử bằng dữ liệu giả lập | Chưa có | Hai vòng việc thật và ít nhất 3 ngày theo dõi (Q009-19) <!-- [2026-12-20 09:27 AM Johnny Chu - Chu Hoàng Anh] Q009-19 --> |

## 2. Trước và sau (cùng công cụ, cùng bốn repo)

| Chỉ số | Trước (`main` open-silk 06357c43) | Sau (nhánh này) |
|---|---|---|
| Silk đạt M1 trở lên | 0/55 | 0/55 |
| M1 phần máy kiểm | 11/55 | 41/55 |
| Cổng M2 đạt | 0/55 | 27/55 |
| Quy tắc đã kiểm chứng | 0/203 | 27/203 (13,3 %) |
| Quy tắc quan sát được | 0/203 | 0/203 |
| Bằng chứng còn mới | chưa có dữ liệu | 86/86 |
| Dùng lại đã kiểm chứng | 0 | 0 |
| Vòng học đã khép | chưa có dữ liệu | chưa có dữ liệu |

- Đo lại cùng ngày <!-- [2026-12-20 09:27 AM Johnny Chu - Chu Hoàng Anh] Q009-19 -->: open-ketoan thêm 2 Silk nên mẫu số thành 57 Silk và 227 quy tắc; số đạt không đổi (27 quy tắc, 11,9 %). Bảng 60 theo lần đo này.
- Phần máy kiểm M1 tăng 30 vì `docs/silk/index.json` của open-silk đã cũ, nay sinh lại.
- Mức vẫn là 0 vì mức cộng dồn từ M1, và M1 cần người rà. Agent không tự ghi phần rà này.
- Ba Trust Silk chưa có M2: `trust.latency-budget`, `trust.memory-stability`, `trust.queue-stability`. Chúng cần máy chuẩn linux nên không chạy ở lượt này.

## 3. Sáu Silk thí điểm

| Silk | M1 | M2 | M3 | Việc kế tiếp |
|---|---|---|---|---|
| `trust.authorization` | chờ người rà | đạt | chưa có | Chủ điền `review` của SI-02; lane I khai phép kiểm |
| `trust.idempotency` | chờ người rà | đạt | chưa có | Như trên, TS-03 |
| `trust.evidence-integrity` | chờ người rà | đạt | chưa có | Như trên, FP-02 |
| `accounting.debt-reconciliation` | chờ người rà | chưa có; bản thử đạt 1/6 quy tắc | chưa có; bản thử đạt 1/6 | Xem §4 |
| `accounting.posting-traceability` | mâu thuẫn chưa giải | chưa có | chưa có | Sửa README PHASE-025 và đường dẫn trong RULE-LEDGER, rồi nối ca |
| `accounting.document-adjustment` | mâu thuẫn chưa giải | chưa có | chưa có | Sửa ba tài liệu mua hàng còn tả Bỏ ghi sổ, rồi nối ca |

Lượt chạy làm bằng chứng cho ba Silk Trust thí điểm, trên commit `8f25e364`, cây sạch: `20261220T020302624Z-5d60aa63ee4703f5` (SI-02), `20261220T020302636Z-078941340b972d7c` (TS-03), `20261220T020302683Z-6aec67fc8c95e363` (FP-02). Sổ nằm trên máy chạy, không đưa lên Git.

## 4. Thí điểm công nợ tìm ra gì

Chạy thử trên nhánh cục bộ của open-ketoan, không đẩy lên, vì một phiên khác đang sửa cùng tệp Silk.

- **Test `apps/api/test/debt-items.test.ts` đang đỏ 5/7 ca trên `main`.** Commit `9cac856b3` (2026-12-15) cho phép trả vượt, phần dư thành trả trước, nhưng ca thứ ba vẫn chờ hệ thống từ chối; bốn ca sau hỏng theo. CI đang khoá nên không ai thấy. R02 và R03 vì vậy chưa kiểm chứng được.
- **R04 (tự đối trừ khoản đến hạn cũ trước) chưa có ca nào chứng minh.** Ca hiện có chỉ có một khoản mở lúc đối trừ, nên không kiểm được thứ tự.
- R01 thiếu ca dương, R05 thiếu ca âm.
- R06 đạt cả M2 và M3: ca `DEBT_MATCH_LEDGER` làm lệch một khoản nợ và phép kiểm báo đúng khoản đó.

## 5. Điều kiện nghiệm thu

| Ca | Nội dung | Trạng thái |
|---|---|---|
| SM-AT-1 | Bảng sinh từ công cụ, có đủ mọi Silk, mở được tới quy tắc và lượt chạy | đạt |
| SM-AT-2 | Bằng chứng giả, cũ, bỏ qua, cây bẩn, sai repo, sửa tay đều không được tính | đạt: 44 ca, 10 lỗi cấy đều bị bắt |
| SM-AT-3 | Cùng đầu vào cho cùng kết quả | đạt |
| SM-AT-4 | Chạy qua `bizcity tool run` và hiện trong phase scoreboard | đạt |
| SM-AT-5 | Sáu Silk thí điểm đạt M2 | 3/6 |
| SM-AT-6 | Sáu Silk thí điểm đạt M3 | 0/6 |
| SM-AT-7 | Có Silk được dùng lại ở việc khác, có biên nhận | chưa có |
| SM-AT-8 | Có hai vòng học đã khép cho một Silk | chưa có |

## 6. Sinh lại bảng

Chạy trong open-silk, thư mục các app là bản checkout sạch của `origin/main`:

```
bizcity tool run silk.maturity.report --app . --evidence .bizcity/evidence --with hoanganh8389/open-ketoan=<dir> --with hoanganh8389/open-cake=<dir> --with hoanganh8389/open-kiot=<dir>
bizcity tool run silk.maturity --app . … --json --receipt ../maturity.json
bizcity phase scoreboard PHASE-009 --cohort <cohort.json> --evidence .bizcity/evidence --tool-receipt ../maturity.json
```

Muốn một ca được tính, lượt chạy phải kèm báo cáo JUnit (`bizcity-evidence run --report-file <junit.xml>`). Không có báo cáo, sổ chỉ giữ tổng số.

Phase này chưa đóng, và không có cổng chặn nào được bật.
