---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [SI-01]
id: trust.tenant-isolation
title: Cô lập đơn vị
intent: không truy cập chéo đơn vị trái quyền
keywords: [SI-01, đơn vị, tenant, cô lập, rls, truy cập chéo, multi tenant, isolation]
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
  concepts: [tenant-isolation, row-level-security, cross-tenant]
  aliases: [xem được dữ liệu công ty khác, lộ dữ liệu đơn vị khác]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (SI-01, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Cô lập đơn vị

## Ý định

không truy cập chéo đơn vị trái quyền. Trust Silk gốc cho thuộc tính SI-01 (nhóm SI Security & Isolation, Trust T03). Chủ sở hữu kỹ thuật: packages/platform (actions, RLS). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Đơn vị không đọc / ghi được đối tượng của đơn vị khác ngoài quyền chia sẻ tường minh (SI-01, revision 1) | invariant | `docs/trust/stability-properties.json#SI-01` · `packages/platform/test/stab-si01-tenant-isolation.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: đường YÊU CẦU (HTTP / MCP qua máy chủ: ngữ cảnh yêu cầu mang tenantId), vai oc_app; chứng từ golden
- Oracle độc lập: ảnh chụp (tenant_id, doc_ref) bằng kết nối quản trị: trạng thái, số hoạt động; đơn vị của phiếu lén
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- runAction ngoài ngữ cảnh yêu cầu (việc nền, CLI) không gắn bizcity.tenant_id từ auth ⇒ RLS mở; cô lập chỉ còn ở repo (ca known-gap khoá hiện trạng; yêu cầu LANES §9.4)
- action-negative.test.mjs chạy bằng superuser (không DB_SET_ROLE) ⇒ ca "vượt đơn vị" ở đó chỉ chứng minh lớp repo, không chứng minh RLS
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-si01-tenant-isolation.test.mjs` (ca có tiền tố "STAB SI-01")
- Test nền liên quan: `packages/platform/test/action-negative.test.mjs`
- Test nền liên quan: `packages/server/test/at17-db-roles.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.tenant-isolation` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
