# Scoreboard của phase — chuẩn chung

<!-- [2026-12-18 11:12 PM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD — chủ 2026-12-18: "đây là chuẩn chung cho mỗi phase việc đều phải có scoreboard để cập nhật tiến độ" -->

**Luật (chủ 2026-12-18):** mọi phase trong `docs/phases/` có một **scoreboard** chấm điểm và theo dõi tiến độ. Áp cho phase mới từ PR đầu; phase đang mở bổ sung ở PR kế tiếp của phase; phase đã xong không phải viết lại.

Khác với [`docs/scoreboard/`](../scoreboard/SCOREBOARD.md): bảng đó chấm **mã đáp ứng tài liệu theo trụ (ERP-12 × app)** cho cả repo, do lane R giữ (LANES §4). Scoreboard phase chấm **một phase đi tới đâu**, nằm trong thư mục phase. Hai bảng không thay nhau.

## 1. Scoreboard phải có gì

| Phần | Nội dung |
|---|---|
| Tổng quan | điểm phase, số ca đạt / đỏ / chưa chạy, lỗi đã chứng minh mà chưa sửa, ca nền có hồi quy không |
| Tiến độ | mỗi lát của `CHECKLIST.md`: trạng thái, bằng chứng, **việc tiếp** (lát đầu chưa ☑ hoặc ca đầu chưa đạt) |
| Ca nghiệm thu | mỗi ca: kết quả **gần nhất có thật**, bằng chứng (run_id Evidence Ledger, báo cáo test), **giờ chạy** |
| Phương án | chỉ khi phase có lựa chọn: điểm 1–5 theo tiêu chí, tổng có trọng số, đổi trọng số theo quy mô, số ca đạt được khi làm xong từng phương án. Không chỉnh trọng số để có phương án thắng |
| Lịch sử | mỗi lần số đổi một dòng: lúc, giờ chạy test, điểm, đạt / đỏ / chưa; không ghi khi số không đổi |

## 2. Chấm điểm

- **Lát:** ký hiệu **đầu tiên** trong cột "Trạng thái" / "Status" của `CHECKLIST.md`: ☑ = 1 · ◐ = 0,5 · ☐ / ⊘ = 0 · ⏸ không tính. Bộ ký hiệu của open-ketoan (✅ 🟡 ☐ ⛔ ⏸) đọc được như nhau. <!-- [2026-12-20 09:17 AM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD Q-ATM-2 -->
- **Ca nghiệm thu:** `ĐẠT` · `ĐỎ` · `CHƯA CHẠY`. `CHƯA CHẠY`, `SKIP`, "đã build", "đọc mã thấy đúng" **không bao giờ** là đạt (cùng ý `MISSING` / `UNKNOWN` của Silk Completion Gate).
- **Điểm phase** = 40% lát + 60% ca nghiệm thu, thang 0–100. Phase xong chỉ khi mọi lát ☑ **và** mọi ca `ĐẠT`.

## 3. Nguồn và cách sinh

1. `scoreboard.json` trong thư mục phase **chỉ giữ ánh xạ** (`contract: "bizcity_phase_scoreboard@1"`): ca nghiệm thu → test (tệp, tên) hoặc tệp bằng chứng, nhóm ca, lát chứa ca; và nếu có, tiêu chí phương án. **Không** giữ trạng thái: trạng thái lát ở `CHECKLIST.md`, kết quả ca ở báo cáo test / Evidence Ledger (`npx bizcity-evidence run --kind acceptance`, ADR-0016).
2. `SCOREBOARD.md` của phase **sinh bằng lệnh**, không sửa tay; lịch sử ở `scoreboard-lich-su.jsonl`.
3. PR đổi `CHECKLIST.md` hoặc chạy lại ca nghiệm thu thì sinh lại scoreboard trong **cùng PR**.
4. **Lệnh lõi** (chủ 2026-12-20: làm ở lõi) <!-- [2026-12-20 09:17 AM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD Q-ATM-2 -->:

   ```bash
   bizcity phase scoreboard PHASE-007                                   # chỉ in tóm tắt
   bizcity phase scoreboard PHASE-007 --evidence <sổ bizcity-test> --write
   bizcity phase scoreboard PHASE-007 --report <vitest json> --write
   bizcity phase scoreboard PHASE-007 --check                           # thoát 1 khi bảng cũ hơn dữ liệu
   ```

   Từ sổ bằng chứng chỉ nhận lượt `bizcity-test` ở commit sạch, bằng chứng còn nguyên; ca có `test.ten` phải thấy đúng tên ca trong log. Phase có `40-MASTER-CHECKLIST.md` thì ghi `50-SCOREBOARD.md`. Chưa đọc lượt `bizcity-evidence run --kind acceptance`: ca loại đó khai `bang_chung: { tep, luc }`. Không có `--cohort` thì là bảng này; có `--cohort` là bảng chỉ số PHASE-009.

   Bộ dựng bảng lấy từ open-ketoan (S014-17 / S014-18); chạy trên PHASE-028 thật cho cùng điểm, lát và kết quả ca. Bản mẫu trước đó: đã chạy ngoài repo trên đợt khảo sát phân quyền chuỗi của open-ketoan (18/12/2026). Kết quả: 6 ca đạt, 5 ca đỏ, 17 chưa chạy; bảng đổi đúng khi log test đổi, và `--check` thoát 1 khi bảng cũ hơn dữ liệu.

## 4. Kiểm

- Duyệt PR: người duyệt hỏi "scoreboard của phase đã sinh lại chưa, ca nào còn đỏ?".
- `packages/cli/test/phase-board.test.mjs` chạy `--check` cho mọi phase trong repo này có `scoreboard.json`: bảng cũ hơn dữ liệu ⇒ test đỏ. <!-- [2026-12-20 09:17 AM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD Q-ATM-2 -->
