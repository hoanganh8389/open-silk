---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [PS-02]
id: trust.query-efficiency
title: Số câu truy vấn trong ngân sách
intent: số câu và chi phí truy vấn theo ngân sách, không N+1
keywords: [PS-02, truy vấn, n+1, số câu sql, query count, query efficiency]
version: 0.1.0
language: vi
repo: hoanganh8389/open-silk
commit: 733a47fc2108976669779555da7121a5461e6ea2
updated: 2026-12-24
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
  concepts: [query-efficiency, n-plus-one, query-budget]
  aliases: [trang danh sách chậm theo số dòng]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (PS-02, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Số câu truy vấn trong ngân sách

## Ý định

số câu và chi phí truy vấn theo ngân sách, không N+1. Trust Silk gốc cho thuộc tính PS-02 (nhóm PS Performance Stability, Trust T02, T07). Chủ sở hữu kỹ thuật: packages/platform (inspect). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Số câu / chi phí truy vấn tăng theo ngân sách đã duyệt, không N+1 ngoài dự kiến (PS-02, revision 1) | invariant | `docs/trust/stability-properties.json#PS-02` · `packages/platform/test/stab-ps02-query-budget.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: Bàn soi (inspect/collector) trên action thật dùng documentSpine: tạo chứng từ N dòng, đọc N hoạt động, đọc chứng từ khi đơn vị có K chứng từ; lực lượng 1–60 sinh từ seed
- Oracle độc lập: hợp đồng viết tay: ba thao tác O(1) câu theo lực lượng ⇒ số câu bằng nhau ở mọi lực lượng (độ dốc 0) và 0 nhóm n1
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Trần tuyệt đối số câu / action chưa được chủ duyệt — chỉ khẳng định độ dốc
- Chưa phủ các danh sách của app (chỉ sổ chứng từ lõi)
- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-230` (DL · P2, đã sửa)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-ps02-query-budget.test.mjs` (ca có tiền tố "STAB PS-02")
- Test nền liên quan: `packages/platform/test/inspect.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.query-efficiency` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
