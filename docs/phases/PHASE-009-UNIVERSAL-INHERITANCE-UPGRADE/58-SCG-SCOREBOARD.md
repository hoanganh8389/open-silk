# 58 — Bảng chỉ số Silk Completion Gate (SCG-8)

<!-- [2026-12-19 04:15 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-8 — lượt đo đầu, open-ketoan, sinh từ biên nhận tool run -->

Bảng này do máy sinh từ hai biên nhận `bizcity tool run --receipt`, công cụ Platform ở commit ghim `d4570b76`:

- **`silk.shadow`:** cổng Silk chạy bóng trên mọi PR đã merge của open-ketoan từ 16/12 tới 19/12 (main + dev).
  - 160 PR, bỏ 13 PR nâng nhánh, còn 147 PR.
  - Đường nghiệp vụ là API (`apps/api/src/phan-he/**`, Q-SCG-1), cộng vùng mặc định của cổng.
- **`silk.kpi`:** đếm Silk ở main `c769fd9a`.

Lệnh sinh lại:

```
bizcity tool run silk.shadow <prs.json> --business-path "apps/api/src/phan-he/**" --json --receipt ../shadow.json
bizcity tool run silk.kpi --json --receipt ../kpi.json
bizcity phase scoreboard … --tool-receipt ../shadow.json --tool-receipt ../kpi.json
```

`<prs.json>` lấy bằng `gh pr list --state merged --search "merged:>=2026-12-16" --json number,title,body,author,headRefName,baseRefName,baseRefOid,headRefOid,mergeCommit`.

Bảng chỉ để xem, không chặn gì (Q-SCG-2). Thiếu nguồn thì ghi UNKNOWN, không bao giờ coi là đạt.

## Kết quả 19/12

| Hàng (doc 56 §5) | Giá trị | Ghi chú |
|---|---|---|
| Business Task Coverage | 10 / 37 (27 %) | PR nghiệp vụ có quyết định Silk hợp lệ **lúc merge** |
| Missing Silk Decision Rate | 20 / 37 (54,1 %) | PR nghiệp vụ không có quyết định Silk; 7 PR còn lại là INVALID |
| Native Capture Rate | 2 / 22 (9,1 %) | Silk native / tổng Silk có `origin` |
| Reuse / Evolve / Create / NO-OP | 0 / 8 / 2 / 17 | Đếm trên 37 PR nghiệp vụ; một PR có thể khai nhiều quyết định |
| Version Integrity | VERSION_NOT_BUMPED 7 · EVOLVE_WITHOUT_CHANGE 2 | Đích là 0 |
| Cross-repo Reuse | UNKNOWN | Cần thư viện (`--library`) để giải; mới có 1 lần dùng lại tự khai |
| Rediscovery Avoided | UNKNOWN | Chưa có biên nhận intake (`find` / `dupes` trước khi viết mã) |
| Chi phí quy trình | 4,4 giây / PR; token UNKNOWN | Thời gian chạy gate; token chờ opensilk-benchmarks đo |

## Đọc thế nào

- **Bảng chấm theo lúc merge.**
  - 18 PR được hồi cứu ở SCG-7 (#2024, #2027, #2047, #2048) vẫn tính MISSING. Silk hồi cứu giữ lại tri thức nhưng không sửa được việc PR gốc đã bỏ qua.
  - Native Capture thấp (2 / 22) vì 20 Silk là hồi cứu. Silk hồi cứu không bao giờ tính vào UIU-05b.
- **Hai PR thiếu Silk chưa xử lý ở SCG-7:** #1901 và #1893 (NT-DM-028 giá bán theo chi nhánh, H-Joyy). Đây là việc tiếp theo của SCG-7.
- **7 PR VERSION_NOT_BUMPED** là các PR PHASE-044 nhân sự (`hr.payroll`) đổi Silk mà không tăng `version`. Phần này của khanhtd (Q-SCG-4); lane R không sửa.
- **4 PR có dòng `review`** là PR tài liệu / CLAIMS mà cổng nghi. Kết luận đã ghi ở doc 57: #1899 còn bàn được, các PR khác không phải báo nhầm.
- **So với lượt đo 18/12 (doc 57 §5b, 122 PR):** 28 PR bị gắn cờ trước, nay 31 trên 147 PR. Các PR mới sau 18/12 (#2024–#2048) đều COVERED, vì từ #2004 cổng đã chạy ở hook (chỉ nhắc).

## Còn mở

- Đo lại sau khi contributor làm việc mới có hook nhắc. Đó mới là số của UIU-05b, không phải số hồi cứu.
- Cross-repo Reuse và Rediscovery Avoided cần nguồn mới (thư viện đã ký, biên nhận intake); không ước lượng.
- Bật chặn vẫn là quyết định của chủ dự án (doc 57 §6).
