---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [DI-01]
id: trust.data-durability
title: Commit đã xác nhận không mất
intent: durable commit còn tồn tại trong failure model đã khai
keywords: [DI-01, bền vững, mất dữ liệu, commit, sập, durability, crash, ack]
version: 0.1.0
language: vi
repo: hoanganh8389/open-silk
commit: b67bffcfa8e6902c6a6d43ea06373f45a3b1e689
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
  concepts: [durability, commit-ack, crash-recovery, data-loss]
  aliases: [mất dữ liệu sau khi sập, đã báo lưu mà mất]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (DI-01, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Commit đã xác nhận không mất

## Ý định

durable commit còn tồn tại trong failure model đã khai. Trust Silk gốc cho thuộc tính DI-01 (nhóm DI Data Integrity, Trust T02). Chủ sở hữu kỹ thuật: packages/platform (event engine). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Giao dịch đã commit và được xác nhận bền vững còn tồn tại trong phạm vi failure model cam kết (DI-01, revision 1) | invariant | `docs/trust/stability-properties.json#DI-01` · `packages/platform/test/stab-crash-durability.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: phát sự kiện trong giao dịch của tiến trình bị giết thật (SIGKILL), một Postgres; failure model: sập tiến trình ứng dụng, không sập CSDL / đĩa
- Oracle độc lập: nhật ký ACK đọc từ stdout của tiến trình con (độc lập với CSDL): mọi sự kiện đã ACK phải có đúng một dòng event_outbox
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Thời điểm giết là thời gian thực: seed cố định lịch, không cố định điểm cắt
- Không kiểm sập Postgres / mất đĩa (cần môi trường riêng; RC-01 lo sao lưu)
- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-211` (KG · P2, đã sửa)
- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-212` (KG · P2, đã sửa)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-crash-durability.test.mjs` (ca có tiền tố "STAB DI-01")
- Test nền liên quan: `packages/platform/test/event-engine-spec.test.mjs`
- Test nền liên quan: `packages/server/test/at25-outbox.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.data-durability` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
