---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [RS-03]
id: trust.worker-isolation
title: Worker sập được cô lập
intent: worker sập được cô lập và việc bền vững tiếp tục theo chính sách
keywords: [RS-03, worker, sập worker, cô lập, outbox, dispatcher, worker crash, isolation]
version: 0.1.0
language: vi
repo: hoanganh8389/open-silk
commit: 2d2c2ecdc9963ba485c47e00d1d22a41ee14cace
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
  concepts: [worker-isolation, worker-crash, poison-message, outbox]
  aliases: [một worker chết làm treo hàng đợi, sự kiện độc]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (RS-03, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Worker sập được cô lập

## Ý định

worker sập được cô lập và việc bền vững tiếp tục theo chính sách. Trust Silk gốc cho thuộc tính RS-03 (nhóm RS Runtime Stability, Trust T07). Chủ sở hữu kỹ thuật: packages/server (outbox). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Worker sập được cô lập; việc bền vững xử lý theo chính sách sau khởi động lại (RS-03, revision 1) | invariant | `docs/trust/stability-properties.json#RS-03` · `packages/platform/test/stab-rs03-worker-isolation.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: hai dispatcher con thật (fixtures/stab-crash-worker.mjs chế độ dispatch-rs03) trên outbox thật; chỉ A bị SIGKILL lặp ở thời điểm sinh từ seed; B không bị giết; cha thăm dò đường API mỗi 50 ms
- Oracle độc lập: chính sách subscriber viết tay (≤ 3 lần rồi 'dead'): sự kiện thường đúng một hiệu ứng + 'done', sự kiện độc 0 hiệu ứng + 'dead'; API mọi lần thành công ≤ 2 s; hồi phục ≤ 20 s; A thật sự đã làm việc
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Tiến trình API là tiến trình cha cùng máy, không phải máy chủ HTTP thật dưới tải
- Chưa giết B / cả hai cùng lúc (đã có ở RC-02: một dispatcher bị giết lặp)
- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-212` (KG · P2, đã sửa)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-rs03-worker-isolation.test.mjs` (ca có tiền tố "STAB RS-03")
- Test nền liên quan: `packages/server/test/at25-outbox.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.worker-isolation` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
