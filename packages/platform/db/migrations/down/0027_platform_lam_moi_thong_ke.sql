-- [2026-12-19 03:20 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01-R (ADR-0020) — đảo 0027: bỏ hàm; lõi gặp "hàm không tồn tại" thì chỉ cảnh báo, lần nhập không hỏng.
DROP FUNCTION IF EXISTS bizcity_refresh_stats(regclass);
