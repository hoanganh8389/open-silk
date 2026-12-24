---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [SI-02]
id: trust.authorization
title: Trái quyền không có hiệu ứng
intent: action trái quyền bị từ chối và không có hiệu ứng
keywords: [SI-02, phân quyền, quyền, từ chối, authorization, permission]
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
  concepts: [authorization, permission-check, access-denied]
  aliases: [người không có quyền vẫn duyệt được]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (SI-02, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Trái quyền không có hiệu ứng

## Ý định

action trái quyền bị từ chối và không có hiệu ứng. Trust Silk gốc cho thuộc tính SI-02 (nhóm SI Security & Isolation, Trust T03). Chủ sở hữu kỹ thuật: packages/platform (authz). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Action không được cấp quyền bị từ chối và không có hiệu ứng (SI-02, revision 1) | invariant | `docs/trust/stability-properties.json#SI-02` · `packages/platform/test/stab-si02-authorization.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: runAction golden: lập, ghi chú, gửi, huỷ, duyệt, trả lại; đường REST và MCP; tập quyền con của documents:read / documents:write / payments:approve
- Oracle độc lập: bảng chính sách viết tay từ hợp đồng (quyền khai của action + quyền chuyển của workflow), không gọi mã phân quyền: thiếu quyền ⇒ FORBIDDEN + ảnh chụp CSDL không đổi
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-211` (KG · P2, đã sửa)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-si02-authorization.test.mjs` (ca có tiền tố "STAB SI-02")
- Test nền liên quan: `packages/platform/test/action-negative.test.mjs`
- Test nền liên quan: `packages/platform/test/l1-14-quyen-nem-dung-buoc.test.mjs`
- Test nền liên quan: `packages/platform/test/l1-02-uy-quyen-theo-gio.test.mjs`
- Test nền liên quan: `packages/platform/test/l1-05-bang-chung-tham-quyen.test.mjs`
- Test nền liên quan: `packages/platform/test/wsf-1-cua-ghe.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.authorization` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
