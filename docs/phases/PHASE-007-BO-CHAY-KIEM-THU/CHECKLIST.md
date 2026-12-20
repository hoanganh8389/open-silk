# PHASE-007 — Checklist

<!-- [2026-12-20 09:17 AM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD Q-ATM-2 — nguồn trạng thái DUY NHẤT của phase; bằng chứng chi tiết ở README §4, §8 và roadmap ATM §7 -->

☐ chưa · ◐ đang / một phần · ☑ xong (có mã, test chạy thật, đã merge) · ⊘ bị chặn · ⏸ hoãn

| Mã | Lát | Trạng thái | Ghi chú |
|---|---|---|---|
| ATR-00 | Chủ duyệt phase và phạm vi | ☑ | 2026-12-13 |
| ATR-01 | Planner + dry-run | ☑ | #692 |
| ATR-02 | Bể tiến trình, cách ly | ☑ | #692 |
| ATR-03 | Bằng chứng cha / con (open-silk + luật cross-run ở platform) | ☑ | #692, [bizcity-platform#186](https://github.com/hoanganh8389/bizcity-platform/pull/186) |
| ATR-04 | Pilot trên opensilk-pilot | ☑ | README §8 |
| ATR-05 | Adapter open-ketoan | ☑ | open-ketoan #2196: 1 luồng cùng kết quả 4.439 / 4.439 ca; 2 luồng lệch 2 ca do test của open-ketoan — [biên bản](ATR-05-OPEN-KETOAN.md) <!-- [2026-12-20 03:11 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 — ATR-05 --> |
| ATR-06 | Đo native / 1 / 2 / 4 worker | ☑ | README §8 |
| ATR-07 | Hướng dẫn opt-in | ☑ | [hướng dẫn](../../guides/ADAPTIVE-TEST-RUNNER.md) |
| ATR-08 | Bộ lập mẻ theo lịch sử, `auto` (tuỳ kết quả) | ☐ | |
| ATM-4a | Cạnh ảnh hưởng suy từ mã (`--impact`) | ☑ | bằng chứng từng lát ATM: [roadmap §7](ATM-4-7-TANG-TOC-AN-TOAN.md) |
| ATM-4b | Gộp cạnh Trust Silk, có chuỗi lý do | ☑ | |
| ATM-4c | Thu hẹp theo symbol | ☐ | quyết sau 7b |
| ATM-5a | Đệm cạnh (đã đổi cách làm) | ☑ | |
| ATM-5b | Đo Impact Cache | ◐ | `analysis_ms` đã đo |
| ATM-6a | Vân tay đầu vào theo mẻ | ☑ | |
| ATM-6b | `run --reuse` | ☑ | |
| ATM-6c | Số đo dùng lại, `--reuse-check` | ☑ | |
| ATM-7a | `bizcity-test shadow` | ☑ | #845 |
| ATM-7b | Đo sót trên lỗi cũ và ≥ 20 thay đổi thật | ◐ | lỗi cũ đã đo (#848); chuỗi thay đổi thật: 1 / 20 |
| ATM-7c | `run --select` + pilot | ◐ | mã xong (#846); pilot chờ bản phát hành có `--select` (ATR-05 đã xong) |
| ATM-7d | Cho phép bỏ qua test thật | ☐ | chủ 2026-12-20: **chưa duyệt**, đợi đủ 20 thay đổi thật |
| ATM-SB | Scoreboard phase sinh bằng lệnh lõi | ☑ | chủ 2026-12-20: làm ở lõi; `bizcity phase scoreboard` |
