---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [RS-01]
id: trust.memory-stability
title: Bộ nhớ trong ngân sách
intent: heap và RSS không tăng ngoài ngân sách theo tải và thời lượng
keywords: [RS-01, bộ nhớ, rò bộ nhớ, heap, rss, memory leak, memory]
version: 0.1.0
language: vi
repo: hoanganh8389/open-silk
commit: d49bb29277662b1026c1c7616a96e45811219783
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
  concepts: [memory-stability, memory-leak, heap-budget]
  aliases: [rò bộ nhớ, tiến trình phình ra]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (RS-01, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Bộ nhớ trong ngân sách

## Ý định

heap và RSS không tăng ngoài ngân sách theo tải và thời lượng. Trust Silk gốc cho thuộc tính RS-01 (nhóm RS Runtime Stability, Trust T07). Chủ sở hữu kỹ thuật: packages/platform (runtime). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Heap / RSS không tăng ngoài ngân sách đã duyệt trong tải và thời lượng xác định (RS-01, revision 1) | invariant | `docs/trust/stability-properties.json#RS-01` · `packages/platform/test/stab-rs01-memory-budget.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: module golden (Nhóm khách) qua runAction thật trên Postgres thật, tiến trình con riêng --expose-gc: hồ sơ đã duyệt 10 000 lượt tuần tự + 100 lượt khởi động; systematic 3 biến thể từ seed (song song 1–4, tỉ lệ đọc lại / danh sách), 30 % số lượt; chỉ tính trên máy linux-ref (cgroup 2 CPU + 4 GiB)
- Oracle độc lập: hợp đồng viết tay từ approved_budget (Q-STAB-1 A): heapUsed sau ép dọn rác cuối − đầu ≤ 5 MB; độ dốc heap (bình phương tối thiểu, 10 điểm) ≤ 0,5 MB / 1 000 lượt; RSS cuối − đầu ≤ 64 MB
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Bộ nhớ ngoài heap V8 (Buffer / ArrayBuffer) chỉ được RSS (64 MB) chặn, không có ngân sách riêng
- Chỉ một module golden; tải của app thật và HTTP chưa phủ
- Máy linux-ref là container trên máy dev (cgroup cố định), chưa phải máy đo riêng
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-rs01-memory-budget.test.mjs` (ca có tiền tố "STAB RS-01")
- Test nền liên quan: `packages/platform/test/inspect.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.memory-stability` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
