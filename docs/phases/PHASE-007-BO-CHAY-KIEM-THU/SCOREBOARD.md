# PHASE-007 — Scoreboard

<!-- Tệp SINH TỰ ĐỘNG: bizcity phase scoreboard PHASE-007 --write (docs/phases/SCOREBOARD-PHASE.md). Không sửa tay: sửa scoreboard.json / checklist rồi chạy lại. -->

Điểm = 40% lát (xong = 1 · đang làm = 0,5 · chưa / bị chặn = 0 · hoãn không tính) + 60% ca nghiệm thu (CHƯA CHẠY tính 0).

## Tổng quan

| Chỉ số | Giá trị |
|---|---|
| Điểm | **82 / 100** |
| Lát | 16 xong · 3 đang làm · 3 chưa / 22 |
| Ca nghiệm thu | 25 đạt · 1 đỏ · 4 chưa chạy / 30 |
| Lỗi đã chứng minh, chưa sửa | AT-7b-1 |
| Ca nền hồi quy | không |
| Việc tiếp | ATR-08 Bộ lập mẻ theo lịch sử, `auto` (tuỳ kết quả) |

## Lát (theo checklist)

| Mã | Nội dung | Trạng thái |
|---|---|---|
| ATR-00 | Chủ duyệt phase và phạm vi | ☑ |
| ATR-01 | Planner + dry-run | ☑ |
| ATR-02 | Bể tiến trình, cách ly | ☑ |
| ATR-03 | #692, [bizcity-platform#186](https://github.com/hoanganh8389/bizcity-platform/pull/186) | ☑ |
| ATR-04 | Pilot trên opensilk-pilot | ☑ |
| ATR-05 | open-ketoan #2196: 1 luồng cùng kết quả 4.439 / 4.439 ca; 2 luồng lệch 2 ca do test của open-ketoan — [biên… | ☑ |
| ATR-06 | Đo native / 1 / 2 / 4 worker | ☑ |
| ATR-07 | [hướng dẫn](../../guides/ADAPTIVE-TEST-RUNNER.md) | ☑ |
| ATR-08 | Bộ lập mẻ theo lịch sử, `auto` (tuỳ kết quả) | ☐ |
| ATM-4a | bằng chứng từng lát ATM: [roadmap §7](ATM-4-7-TANG-TOC-AN-TOAN.md) | ☑ |
| ATM-4b | Gộp cạnh Trust Silk, có chuỗi lý do | ☑ |
| ATM-4c | Thu hẹp theo symbol | ☐ |
| ATM-5a | Đệm cạnh (đã đổi cách làm) | ☑ |
| ATM-5b | `analysis_ms` đã đo | ◐ |
| ATM-6a | Vân tay đầu vào theo mẻ | ☑ |
| ATM-6b | `run --reuse` | ☑ |
| ATM-6c | Số đo dùng lại, `--reuse-check` | ☑ |
| ATM-7a | `bizcity-test shadow` | ☑ |
| ATM-7b | lỗi cũ đã đo (#848); chuỗi thay đổi thật: 1 / 20 | ◐ |
| ATM-7c | mã xong (#846); pilot chờ bản phát hành có `--select` (ATR-05 đã xong) | ◐ |
| ATM-7d | chủ 2026-12-20: **chưa duyệt**, đợi đủ 20 thay đổi thật | ☐ |
| ATM-SB | chủ 2026-12-20: làm ở lõi; `bizcity phase scoreboard` | ☑ |

## Ca nghiệm thu

| Ca | Nội dung | Nhóm | Lát | Kết quả | Bằng chứng | Lúc chạy |
|---|---|---|---|---|---|---|
| ATR-AT-01 | Kế hoạch: mỗi tệp đúng một lần, tất định | nen | ATR-01 | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 3 test | 2026-12-20 09:17 AM |
| ATR-AT-02 | Chạy gốc = 1 worker = 4 worker | nen | ATR-02 | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 1 test | 2026-12-20 09:17 AM |
| ATR-AT-03 | 1 / 2 / 4 worker trên PostgreSQL thật cùng kết quả | nen | ATR-02 | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 1 test | 2026-12-20 09:17 AM |
| ATR-AT-04 | Hai lượt đồng thời không đụng CSDL của nhau | an-toan | ATR-02 | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 1 test | 2026-12-20 09:17 AM |
| ATR-AT-05 | Chỉ dùng CSDL test đã khai, chỉ dọn của mình | an-toan | ATR-02 | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 2 test | 2026-12-20 09:17 AM |
| ATR-AT-06 | Tiến trình con không thấy DATABASE_URL của máy | an-toan | ATR-02 | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 1 test | 2026-12-20 09:17 AM |
| ATR-AT-07 | Quá giờ ⇒ TIMEOUT, không còn tiến trình cháu | an-toan | ATR-02 | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 1 test | 2026-12-20 09:17 AM |
| ATR-AT-08 | Hơn 500 tệp: bằng chứng vẫn hợp lệ | nghiep-vu | ATR-03 | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 1 test | 2026-12-20 09:17 AM |
| ATR-AT-09 | Mọi đột biến của phán quyết không được là PASS | an-toan | ATR-03 | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 1 test | 2026-12-20 09:17 AM |
| ATR-AT-10 | Chạy lại là lượt mới, không xoá lượt đỏ | an-toan | ATR-03 | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 1 test | 2026-12-20 09:17 AM |
| ATR-AT-11 | Bằng chứng không chứa mật khẩu | an-toan | ATR-03 | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 1 test | 2026-12-20 09:17 AM |
| ATR-AT-12 | Chuỗi pnpm test đầy đủ của bản hiện tại xanh trên CI | nen | ATR-03 | CHƯA CHẠY | — | — |
| ATR-AT-13 | Pilot: chạy gốc = 1 = 2 worker, inspect --require-full đạt | nghiep-vu | ATR-04 | ĐẠT | docs/phases/PHASE-007-BO-CHAY-KIEM-THU/README.md | 2026-12-13 10:04 PM |
| ATR-AT-14 | Đo tốc độ có protocol, số mẫu, lượt đỏ | nghiep-vu | ATR-06 | ĐẠT | docs/phases/PHASE-007-BO-CHAY-KIEM-THU/README.md | 2026-12-13 10:04 PM |
| ATR-AT-15 | Người ngoài dùng được theo hướng dẫn | nghiep-vu | ATR-07 | CHƯA CHẠY | — | — |
| ATR-AT-16 | open-ketoan chạy được bằng bizcity-test, cùng kết quả với lệnh gốc | nghiep-vu | ATR-05 | ĐẠT | docs/phases/PHASE-007-BO-CHAY-KIEM-THU/ATR-05-OPEN-KETOAN.md | 2026-12-20 03:11 PM |
| AT-4a-2 | Tệp toàn cục đổi ⇒ chạy đủ | an-toan | ATM-4a | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 1 test | 2026-12-20 09:17 AM |
| AT-4a-3 | Test không biết hết vùng ⇒ luôn chạy | an-toan | ATM-4a | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 1 test | 2026-12-20 09:17 AM |
| AT-4b | Mọi tệp đề xuất có lý do | nghiep-vu | ATM-4b | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 1 test | 2026-12-20 09:17 AM |
| AT-5a-1 | Cây git và đĩa cho cùng vùng ảnh hưởng | nghiep-vu | ATM-5a | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 1 test | 2026-12-20 09:17 AM |
| AT-6a | Cùng đầu vào cùng vân tay, đổi là khác | an-toan | ATM-6a | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 6 test | 2026-12-20 09:17 AM |
| AT-6b-1 | Không dùng lại từ lượt đỏ, skip, cây bẩn, thiếu bằng chứng | an-toan | ATM-6b | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 5 test | 2026-12-20 09:17 AM |
| AT-6b-2 | Có tệp dùng lại ⇒ không phải PASS (full) | an-toan | ATM-6b | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 1 test | 2026-12-20 09:17 AM |
| AT-6b-3 | Sửa tệp nguồn trong vùng ⇒ chạy lại | an-toan | ATM-6b | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 1 test | 2026-12-20 09:17 AM |
| AT-6c | Đo tỉ lệ dùng lại; trúng sai thì tắt dùng lại | an-toan | ATM-6c | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 7 test | 2026-12-20 09:17 AM |
| AT-7a | Tổng hợp chọn bóng; không tệp đỏ ⇒ tỉ lệ sót là UNKNOWN | an-toan | ATM-7a | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 3 test | 2026-12-20 09:17 AM |
| AT-7b-1 | Sót = 0 trên toàn bộ lỗi cũ cài lại | an-toan | ATM-7b | **ĐỎ** | docs/phases/PHASE-007-BO-CHAY-KIEM-THU/ATM-4-7-TANG-TOC-AN-TOAN.md | 2026-12-20 12:56 AM |
| AT-7b-2 | Sót = 0 trên ≥ 20 thay đổi thật liên tiếp | an-toan | ATM-7b | CHƯA CHẠY | — | — |
| AT-7c-1 | --select không bao giờ là PASS; không chắc thì chạy đủ | an-toan | ATM-7c | ĐẠT | 20261220T021724438Z-5054f3053f09d7cc @ 3085a550: 4 test | 2026-12-20 09:17 AM |
| AT-7c-2 | Pilot một tuần, mỗi lượt chọn có lượt đủ đối chứng, không lọt hồi quy | an-toan | ATM-7c | CHƯA CHẠY | — | — |

## Lịch sử

| Lúc sinh | Test chạy lúc | Điểm | Ca đạt / đỏ / chưa |
|---|---|---|---|
| 2026-12-20 09:25 AM | 2026-12-20 09:17 AM | 78 | 24 / 1 / 5 |
| 2026-12-20 03:11 PM | 2026-12-20 09:17 AM | 82 | 25 / 1 / 4 |
