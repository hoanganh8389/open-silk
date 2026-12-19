---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [TS-02]
id: trust.concurrent-safety
title: Đồng thời không phá bất biến
intent: thao tác đồng thời giữ bất biến và chuyển trạng thái hợp lệ
keywords: [TS-02, đồng thời, tranh chấp, khoá dòng, chuyển trạng thái, concurrency, race condition, locking]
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
  concepts: [concurrency, race-condition, state-transition, row-lock]
  aliases: [hai người duyệt cùng lúc, chuyển trạng thái chồng nhau]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (TS-02, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Đồng thời không phá bất biến

## Ý định

thao tác đồng thời giữ bất biến và chuyển trạng thái hợp lệ. Trust Silk gốc cho thuộc tính TS-02 (nhóm TS Transaction Safety, Trust T02, T06). Chủ sở hữu kỹ thuật: packages/platform (actions, workflow). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Thao tác đồng thời không phá bất biến / chuyển trạng thái được bảo vệ (TS-02, revision 1) | invariant | `docs/trust/stability-properties.json#TS-02` · `packages/platform/test/stab-ts02-concurrent-transition.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: chuyển trạng thái phiếu golden, 2…4 lệnh song song mỗi vòng trên một phiếu, nhiều vòng
- Oracle độc lập: bảng chuyển viết tay (hợp đồng workflow golden) + lịch sử document_activities: đường đi hợp lệ nối liền, trạng thái cuối khớp, số lệnh thành công = số hoạt động mới
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-212` (KG · P2, đã sửa)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-ts02-concurrent-transition.test.mjs` (ca có tiền tố "STAB TS-02")
- Test nền liên quan: `packages/platform/test/action-negative.test.mjs`
- Test nền liên quan: `packages/server/test/at25-outbox.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.concurrent-safety` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
