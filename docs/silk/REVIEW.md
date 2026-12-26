# Silk review — người rà phạm vi (M1)

<!-- [2026-12-26 03:50 PM Johnny Chu - Chu Hoàng Anh] Q-GN-4 — bản rà M1 cho 14 Trust Silk của 11 bài học dừng ở vòng học LL4/LL5; dòng silk-review chỉ có hiệu lực khi CHỦ merge PR (merge = chữ ký người rà) -->

Mỗi dòng `silk-review: <id>@<version> gh:<người rà> <ngày>` nói rằng **một người** đã đọc phạm vi, oracle và verifier của đúng phiên bản Silk đó và chấp nhận chúng làm ranh giới của lời hứa. Máy đọc dòng này ở cổng M1 (bizcity-platform `tools/lib/silk-maturity.mjs` · `reviewOf`). Đổi `version` của Silk ⇒ dòng cũ hết tác dụng, phải rà lại.

Dòng do người soạn PR viết sẵn theo lời chủ dự án (Q-GN-4, 26/12); **chữ ký là việc chủ merge PR**. Người soạn không tự merge.

## Bản rà — 14 Trust Silk (open-silk `main` 34c56756)

Nội dung trích nguyên văn từ tệp Silk (máy sinh từ `docs/trust/stability-properties.json`). Người rà xem từng dòng: phạm vi có đúng điều được kiểm không, oracle có độc lập với mã được kiểm không, verifier có chọn ca theo tên không.

| Silk | Thuộc tính | Phạm vi đã kiểm | Oracle độc lập | Verifier | Bài học |
|---|---|---|---|---|---|
| `trust.artifact-integrity@0.1.0` | RL-01 — Phát hành đúng artifact đã kiểm | bộ phát hành dựng tạm (_release-fixture) ≥ 0.9.1, ký bằng khoá ssh-keygen TẠM; cổng nhận = checkRelease (SC-UC-1/2) + verifyReleaseSignature | nhận ⇔ bộ không bị sửa và chữ ký của người ký trong tệp signers khớp manifest | `packages/cli/test/stab-rl01-rl02-release.test.mjs` (ca có tiền tố "STAB RL-01") | L-213 |
| `trust.authorization@0.1.0` | SI-02 — Trái quyền không có hiệu ứng | runAction golden: lập, ghi chú, gửi, huỷ, duyệt, trả lại; đường REST và MCP; tập quyền con của documents:read / documents:write / payments:approve | bảng chính sách viết tay từ hợp đồng (quyền khai của action + quyền chuyển của workflow), không gọi mã phân quyền: thiếu quyền ⇒ FORBIDDEN + ảnh chụp CSDL không đổi | `packages/platform/test/stab-si02-authorization.test.mjs` (ca có tiền tố "STAB SI-02") | L-211 |
| `trust.concurrent-safety@0.1.0` | TS-02 — Đồng thời không phá bất biến | chuyển trạng thái phiếu golden, 2…4 lệnh song song mỗi vòng trên một phiếu, nhiều vòng | bảng chuyển viết tay (hợp đồng workflow golden) + lịch sử document_activities: đường đi hợp lệ nối liền, trạng thái cuối khớp, số lệnh thành công = số hoạt động mới | `packages/platform/test/stab-ts02-concurrent-transition.test.mjs` (ca có tiền tố "STAB TS-02") | L-212 |
| `trust.data-durability@0.1.0` | DI-01 — Commit đã xác nhận không mất | phát sự kiện trong giao dịch của tiến trình bị giết thật (SIGKILL), một Postgres; failure model: sập tiến trình ứng dụng, không sập CSDL / đĩa | nhật ký ACK đọc từ stdout của tiến trình con (độc lập với CSDL): mọi sự kiện đã ACK phải có đúng một dòng event_outbox | `packages/platform/test/stab-crash-durability.test.mjs` (ca có tiền tố "STAB DI-01") | L-211, L-212 |
| `trust.data-invariants@0.1.0` | DI-03 — Dữ liệu thoả ràng buộc | documentSpine.create có dòng tiền (VND, 0 chữ số lẻ), một đơn vị | BigInt trên chuỗi: nhận ⇔ mọi dòng là số nguyên có dấu và Σ dòng = tổng; nhận ⇒ tổng CSDL đúng bằng đầu vào; cả bảng: tiền tệ ISO, tỷ giá > 0, dãy số chứng từ liền | `packages/platform/test/stab-di03-data-invariants.test.mjs` (ca có tiền tố "STAB DI-03") | L-212, L-228, L-229, L-232 |
| `trust.idempotency@0.1.0` | TS-03 — Thử lại không nhân đôi | subscriber nội bộ của Event Engine, thử lại tới maxAttempts; không phủ bộ giao tới app khác (S002-4b) | mỗi sự kiện đúng một hiệu ứng + một sự kiện con + việc giao done (đếm CSDL) | `packages/platform/test/stab-ts-transaction.test.mjs` (ca có tiền tố "STAB TS-03") | L-233 |
| `trust.migration-idempotency@0.1.0` | SM-02 — Chạy lại migration an toàn | runMigrations (một nguồn thử) trên CSDL trống; tệp có hiệu ứng không lặp lại được (dòng log) | mỗi tệp đúng một dòng log + một dòng sổ; checksum dòng sổ không đổi qua các lần chạy lại; sửa tệp đã áp ⇒ MIGRATION_CHECKSUM_MISMATCH | `packages/platform/test/stab-sm02-sm03-migration-runner.test.mjs` (ca có tiền tố "STAB SM-02") | L-211 |
| `trust.migration-recovery@0.1.0` | SM-03 — Migration lỗi dừng an toàn | runMigrations: tệp lỗi ở vị trí và điểm lỗi sinh từ seed; tiến tiếp bằng sửa tệp rồi chạy lại | tệp trước áp đủ, tệp lỗi và tệp sau không để lại gì; sau khi sửa, trạng thái trùng CSDL mới chạy cùng bộ tệp | `packages/platform/test/stab-sm02-sm03-migration-runner.test.mjs` (ca có tiền tố "STAB SM-03") | L-211 |
| `trust.query-efficiency@0.1.0` | PS-02 — Số câu truy vấn trong ngân sách | Bàn soi (inspect/collector) trên action thật dùng documentSpine: tạo chứng từ N dòng, đọc N hoạt động, đọc chứng từ khi đơn vị có K chứng từ; lực lượng 1–60 sinh từ seed | hợp đồng viết tay: ba thao tác O(1) câu theo lực lượng ⇒ số câu bằng nhau ở mọi lực lượng (độ dốc 0) và 0 nhóm n1 | `packages/platform/test/stab-ps02-query-budget.test.mjs` (ca có tiền tố "STAB PS-02") | L-230 |
| `trust.queue-stability@0.1.0` | PS-03 — Hàng đợi trong giới hạn | event outbox thật (emitEvent / dispatchOnce, subscriber thử lại tối đa 3) trên Postgres thật: phát 1 000 sự kiện, dispatcher A (tiến trình con) làm một phần rồi bị SIGKILL, 10 s không có dispatcher, dispatcher B khởi động lại; systematic 3 thời điểm giết sinh từ seed (5–60 % việc); chỉ tính trên máy linux-ref | hợp đồng viết tay từ approved_budget (Q-STAB-3 A): hạn xả từ khi B sẵn sàng tới khi mọi sự kiện done ≤ 60 s; tỉ lệ sự kiện thử lại (attempts > 1) ≤ 1 %; độ sâu hàng đợi lớn nhất (mẫu 200 ms) ≤ số sự kiện đã phát; mỗi sự kiện đúng một hiệu ứng + done | `packages/platform/test/stab-ps03-queue-drain.test.mjs` (ca có tiền tố "STAB PS-03") | L-231 |
| `trust.regression-protection@0.1.0` | RL-03 — Hồi quy đã biết không quay lại | compareRuns trên lượt THẬT của sổ bằng chứng (recordCommand chạy một bộ node:test 6 ca sinh từ seed vào sổ tạm) | ngữ nghĩa tập: mới = C\B, còn = C∩B, đã sửa = B\C; REGRESSION ⇔ C\B khác rỗng | `packages/testing/test/stab-rl03-regression-gate.test.mjs` (ca có tiền tố "STAB RL-03") | L-242 |
| `trust.restart-continuity@0.1.0` | RC-02 — Khởi động lại không mất việc | dispatcher Event Engine ở tiến trình con bị giết lặp lại (SIGKILL), bản mới lên; một Postgres | mỗi sự kiện đã commit đúng một dòng hiệu ứng và việc giao 'done' trong hạn chót 60 s | `packages/platform/test/stab-crash-durability.test.mjs` (ca có tiền tố "STAB RC-02") | L-211, L-212 |
| `trust.verification-completeness@0.1.0` | RL-02 — Không bỏ qua phép kiểm bắt buộc | judgeRuns trên biên nhận sinh từ seed (PASS / FAIL / SKIPPED / UNKNOWN / ERROR / TIMEOUT / không biên nhận, ca bỏ qua / todo) + releaseCheck đầu-cuối (bản lõi git tạm, bộ phát hành tạm, CSDL thử cục bộ / từ xa / không có, app, commit lượt chạy) | bước pass ⇔ có lượt, mọi lượt PASS, Σ bỏ qua + todo = 0; ĐẠT ⇔ mọi bước pass + bộ phát hành khớp commit + CSDL thử cục bộ + có app + lượt trên đúng commit | `packages/cli/test/stab-rl01-rl02-release.test.mjs` (ca có tiền tố "STAB RL-02") | L-213, L-234 |
| `trust.worker-isolation@0.1.0` | RS-03 — Worker sập được cô lập | hai dispatcher con thật (fixtures/stab-crash-worker.mjs chế độ dispatch-rs03) trên outbox thật; chỉ A bị SIGKILL lặp ở thời điểm sinh từ seed; B không bị giết; cha thăm dò đường API mỗi 50 ms | chính sách subscriber viết tay (≤ 3 lần rồi 'dead'): sự kiện thường đúng một hiệu ứng + 'done', sự kiện độc 0 hiệu ứng + 'dead'; API mọi lần thành công ≤ 2 s; hồi phục ≤ 20 s; A thật sự đã làm việc | `packages/platform/test/stab-rs03-worker-isolation.test.mjs` (ca có tiền tố "STAB RS-03") | L-212 |

Ngoài bản rà: 16 Trust Silk còn lại chưa gắn bài học nào trong vòng học, chưa rà ở PR này. Sau khi rà, cổng M1 đạt, nhưng vòng học vẫn dừng ở LL4 cho tới khi có biên nhận chạy (dòng EXP-LOOP LL4 của lane T trong [CLAIMS](../phases/CLAIMS.md)).

## Dòng rà

silk-review: trust.artifact-integrity@0.1.0 gh:hoanganh8389 2026-12-26
silk-review: trust.authorization@0.1.0 gh:hoanganh8389 2026-12-26
silk-review: trust.concurrent-safety@0.1.0 gh:hoanganh8389 2026-12-26
silk-review: trust.data-durability@0.1.0 gh:hoanganh8389 2026-12-26
silk-review: trust.data-invariants@0.1.0 gh:hoanganh8389 2026-12-26
silk-review: trust.idempotency@0.1.0 gh:hoanganh8389 2026-12-26
silk-review: trust.migration-idempotency@0.1.0 gh:hoanganh8389 2026-12-26
silk-review: trust.migration-recovery@0.1.0 gh:hoanganh8389 2026-12-26
silk-review: trust.query-efficiency@0.1.0 gh:hoanganh8389 2026-12-26
silk-review: trust.queue-stability@0.1.0 gh:hoanganh8389 2026-12-26
silk-review: trust.regression-protection@0.1.0 gh:hoanganh8389 2026-12-26
silk-review: trust.restart-continuity@0.1.0 gh:hoanganh8389 2026-12-26
silk-review: trust.verification-completeness@0.1.0 gh:hoanganh8389 2026-12-26
silk-review: trust.worker-isolation@0.1.0 gh:hoanganh8389 2026-12-26
