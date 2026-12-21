---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [SI-03]
id: trust.permission-revocation
title: Thu quyền có hiệu lực
intent: quyền bị thu hồi không dùng được sau hạn đã duyệt
keywords: [SI-03, thu hồi quyền, gỡ vai, revocation, permission revoke, cache quyền]
version: 0.1.0
language: vi
repo: hoanganh8389/open-silk
commit: 5afdc91bf18627049e86864e3925bb8bff62d499
updated: 2026-12-21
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
  concepts: [permission-revocation, authz-cache, role-removal]
  aliases: [đã gỡ quyền mà vẫn thao tác được]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (SI-03, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Thu quyền có hiệu lực

## Ý định

quyền bị thu hồi không dùng được sau hạn đã duyệt. Trust Silk gốc cho thuộc tính SI-03 (nhóm SI Security & Isolation, Trust T03). Chủ sở hữu kỹ thuật: packages/platform (role cache). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Quyền bị thu hồi không dùng được sau hạn thu hồi đã duyệt (SI-03, revision 1) | invariant | `docs/trust/stability-properties.json#SI-03` · `packages/platform/test/stab-si03-revocation.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: đường yêu cầu core/auth.ts: checkSession (không đệm) ⇒ authzVersion ⇒ extraAuthz đệm theo phiên bản; gán / thu hồi vai bổ sung
- Oracle độc lập: SQL đọc dòng user_role_assignments còn hiệu lực trực tiếp; hạn thu hồi của đường có phiên bản = yêu cầu kế tiếp
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Đường không phiên bản (extraAuthz không truyền version) giữ vai cũ tới 15 giây — hạn chưa được chủ duyệt (ca known-limit)
- Chưa kiểm phiên SSO mang perms trong vé (thu hồi có hiệu lực khi vé hết hạn)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-si03-revocation.test.mjs` (ca có tiền tố "STAB SI-03")
- Test nền liên quan: `packages/platform/test/role-cache-site.test.mjs`
- Test nền liên quan: `packages/platform/test/action-negative.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.permission-revocation` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
