---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [BC-01]
id: trust.api-compatibility
title: API công khai tương thích
intent: hành vi API công khai tương thích trong phạm vi phiên bản đã cam kết
keywords: [BC-01, tương thích, api công khai, phá vỡ, semver, api compatibility, breaking change]
version: 0.1.0
language: vi
repo: hoanganh8389/open-silk
commit: e4f63a720220305e158e5528f4456696d09bf877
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
  concepts: [api-compatibility, semver, breaking-change]
  aliases: [nâng lõi làm gãy app]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (BC-01, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — API công khai tương thích

## Ý định

hành vi API công khai tương thích trong phạm vi phiên bản đã cam kết. Trust Silk gốc cho thuộc tính BC-01 (nhóm BC Backward Compatibility, Trust T01, T04). Chủ sở hữu kỹ thuật: packages/* (bề mặt công khai). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Hành vi API công khai tương thích với cặp phiên bản đã tuyên bố, trừ thay đổi đã duyệt (BC-01, revision 1) | invariant | `docs/trust/stability-properties.json#BC-01` · `packages/platform/test/stab-bc01-public-surface.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: bề mặt công khai đã duyệt (docs/trust/be-mat-cong-khai.json) so với chữ ký đọc từ dist/*.d.ts; bản kế tiếp giả lập trên chữ ký thật
- Oracle độc lập: hợp đồng semver viết tay: xoá / đổi chữ ký = phá vỡ, báo đúng khoá; thêm tên = không phá
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Chỉ mức CHỮ KÝ; hành vi khác nhau giữa hai bản cùng chữ ký cần chạy song song hai bản (tools/dien-tap/do-api.mjs) — chưa chạy
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-bc01-public-surface.test.mjs` (ca có tiền tố "STAB BC-01")

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.api-compatibility` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
