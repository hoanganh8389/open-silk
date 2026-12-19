---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [BC-02]
id: trust.event-compatibility
title: Sự kiện theo phiên bản
intent: event phiên bản hỗ trợ xử lý đúng, phiên bản không hỗ trợ bị từ chối rõ
keywords: [BC-02, sự kiện, phiên bản sự kiện, đồng bộ, event version, schema version, sync]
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
  concepts: [event-compatibility, event-version, sync-contract]
  aliases: [gói đồng bộ phiên bản mới bị xử lý sai]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (BC-02, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Sự kiện theo phiên bản

## Ý định

event phiên bản hỗ trợ xử lý đúng, phiên bản không hỗ trợ bị từ chối rõ. Trust Silk gốc cho thuộc tính BC-02 (nhóm BC Backward Compatibility, Trust T01, T04). Chủ sở hữu kỹ thuật: packages/platform (sync). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Payload sự kiện phiên bản được hỗ trợ cho kết quả đúng; phiên bản không hỗ trợ bị từ chối rõ (BC-02, revision 1) | invariant | `docs/trust/stability-properties.json#BC-02` · `packages/platform/test/stab-sync-recovery-contract.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: điểm nhận bizcity_sync@1 + sổ nhận: vector hợp lệ, trường lạ ở phong bì, loại sai khuôn, thiếu data, loại không hỗ trợ, gửi lại
- Oracle độc lập: bảng hợp đồng viết tay: hợp lệ ⇒ 202 + hiệu ứng đúng dữ liệu; sai khuôn ⇒ 4xx, không vào sổ; loại không handler ⇒ cách ly SYNC_SCHEMA_UNSUPPORTED; gửi lại ⇒ 200
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Sổ nhận chọn handler theo type, KHÔNG theo version: gói version 2 của loại đã biết vào handler version 1 (ca known-gap; yêu cầu LANES §9.4)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-sync-recovery-contract.test.mjs` (ca có tiền tố "STAB BC-02")
- Test nền liên quan: `packages/platform/test/sync-inbox.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.event-compatibility` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
