# ATR-05 — open-ketoan chạy bằng `bizcity-test`

<!-- [2026-12-20 03:11 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 — ATR-05: bằng chứng ca ATR-AT-16 -->

open-ketoan PR #2196 (merge `7671fb429`), dùng `@bizcity/testing` 0.9.7 đã phát hành. Biên bản đầy đủ: `docs/audits/ATR-05-BIZCITY-TEST.md` ở repo open-ketoan. Đo tại commit `24b7dc5b7`, Linux, Node 22.23.5, PostgreSQL 16, 613 tệp, 4.439 ca.

| Lượt | Đạt | Đỏ | Bỏ qua | todo | Ca khác lệnh gốc | run_id |
|---|---|---|---|---|---|---|
| `vitest run` | 4.396 | 26 | 15 | 2 | — | — |
| 1 luồng | 4.396 | 26 | 15 | 2 | **0** | `20261220T045713584Z-1b423f1460e88c66` |
| 2 luồng | 4.394 | 28 | 15 | 2 | **2** | `20261220T071421361Z-b33159102c3ead2f` |

- **ATR-AT-16 đạt ở một luồng** (mặc định): cùng kết quả từng ca. "Cùng kết quả" không phải "xanh": lượt đủ bộ vẫn FAIL vì open-ketoan có 26 ca đỏ sẵn, và bộ chạy báo đúng như vậy.
- **Hai luồng chưa đạt.** Hai ca lệch ở `entry-edits.test.ts` do test lấy dòng không có `ORDER BY`; ép thứ tự ngược thì tái hiện đúng hai ca. Cần sửa test ở open-ketoan rồi đo lại.
- Không có kết luận về tốc độ: các lượt không chạy cùng điều kiện.
- Pilot ATM-7c cần thêm bản phát hành có `--select` (0.9.7 chưa có).
