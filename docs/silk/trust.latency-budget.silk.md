---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [PS-01]
id: trust.latency-budget
title: Độ trễ trong SLO
intent: độ trễ và tỉ lệ lỗi trong SLO cho tải và cỡ dữ liệu đã khai
keywords: [PS-01, độ trễ, slo, chậm, p95, latency, performance]
version: 0.1.0
language: vi
repo: hoanganh8389/open-silk
commit: 21926d2552c4fb64603dbd3a63625f19f6416079
updated: 2026-12-19
origin: retrospective
spec: proposed
implementation: partial
verification: reported
acceptance: not-recorded
sharing: repo
contributors: [Johnny Chu - Chu Hoàng Anh]
neuralese:
  schema: open_neuralese@1
  asset_type: trust-silk
  concepts: [latency-budget, slo, p95]
  aliases: [hệ thống chậm khi đông người]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (PS-01, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Độ trễ trong SLO

## Ý định

độ trễ và tỉ lệ lỗi trong SLO cho tải và cỡ dữ liệu đã khai. Trust Silk gốc cho thuộc tính PS-01 (nhóm PS Performance Stability, Trust T02, T07). Chủ sở hữu kỹ thuật: packages/server. Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Độ trễ / tỉ lệ lỗi trong SLO cho tải, máy và cỡ dữ liệu đã khai (PS-01, revision 1) | invariant | `docs/trust/stability-properties.json#PS-01` · `packages/platform/test/stab-ps01-latency-slo.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: module golden qua runAction thật trên Postgres thật, đơn vị có sẵn 10 000 dòng; hồ sơ đã duyệt 1 000 lượt × 4 luồng; systematic 3 biến thể từ seed (song song 1–4, tỉ lệ đọc lại / danh sách), ≥ 300 lượt; chỉ tính trên máy linux-ref
- Oracle độc lập: hợp đồng viết tay từ approved_budget (Q-STAB-2 A): p95 ≤ 50 ms khi ≥ 20 mẫu (thiếu mẫu ⇒ không PASS), p99 ≤ 100 ms khi ≥ 100 mẫu, tỉ lệ lỗi = 0 với lượt hỏng trong mẫu số; phân vị hạng gần nhất
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Độ trễ đo ở runAction trong tiến trình, chưa qua HTTP
- Postgres cùng container với ứng dụng trên linux-ref; mạng thật chưa phủ
- Máy linux-ref là container trên máy dev (cgroup cố định), chưa phải máy đo riêng
- Lượt linux-ref 2026-12-18 vượt SLO (p95 65,3 ms ở ca dương) — chủ giữ SLO, việc tối ưu hiệu năng PERF-PS01 mở ở CLAIMS
- Lượt linux-ref 2026-12-19 sau ADR-0020 (lõi làm mới thống kê sau lần nhập, 'fb777c88'): ca dương p95 42,9–57,8 ms, 3 / 5 seed đạt; systematic 15 / 15 biến thể đạt (trước: một biến thể 51,7 ms). Phần còn vượt là CPU bão hoà 4 luồng / 2 CPU ở bước tạo — vẫn FAIL, PERF-PS01 còn mở
- Lượt DEEP linux-ref 2026-12-19 chiều (2c0334c0): ca dương p95 37,4–81,0 ms, vẫn FAIL; cùng mã lặp 5 lần p95 27,7–30,6 ms, tắt synchronous_commit không bớt nhiễu — máy đo dùng chung bị bớt CPU, cần máy đo riêng hoặc hiệu chuẩn trong lượt (Q-STAB-6: chủ chọn giữ nguyên 2026-12-19)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-ps01-latency-slo.test.mjs` (ca có tiền tố "STAB PS-01")

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.latency-budget` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
