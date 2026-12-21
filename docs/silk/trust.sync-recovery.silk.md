---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [RC-03]
id: trust.sync-recovery
title: Đồng bộ hội tụ sau phục hồi
intent: phục hồi đồng bộ hội tụ đúng hợp đồng, không nhân đôi
keywords: [RC-03, đồng bộ, hội tụ, gửi trùng, inbox, sync recovery, convergence]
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
  concepts: [sync-recovery, convergence, duplicate-delivery]
  aliases: [đồng bộ trùng sau khi mạng chập chờn]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (RC-03, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Đồng bộ hội tụ sau phục hồi

## Ý định

phục hồi đồng bộ hội tụ đúng hợp đồng, không nhân đôi. Trust Silk gốc cho thuộc tính RC-03 (nhóm RC Recovery, Trust T05, T06). Chủ sở hữu kỹ thuật: packages/platform (sync). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Đồng bộ sau phục hồi hội tụ đúng hợp đồng, không nhân đôi hiệu ứng (RC-03, revision 1) | invariant | `docs/trust/stability-properties.json#RC-03` · `packages/platform/test/stab-sync-recovery-contract.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: sổ nhận bizcity_sync@1: receiveDelivery (đã ký) + processInboxOnce; gửi trùng, đảo thứ tự, xử lý dở, handler hỏng lần đầu
- Oracle độc lập: mỗi sự kiện một hiệu ứng, 'processed', một biên nhận nghiệp vụ; trong subject hiệu ứng theo thứ tự nhận lần đầu
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Chưa có chủ dữ liệu / epoch trong lịch sinh (đã có ở sync-inbox T12)
- Chưa phía GỬI bị ngắt (peer-delivery) — chỉ phía nhận
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-sync-recovery-contract.test.mjs` (ca có tiền tố "STAB RC-03")
- Test nền liên quan: `packages/platform/test/sync-inbox.test.mjs`
- Test nền liên quan: `packages/platform/test/sync-reconcile.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.sync-recovery` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
