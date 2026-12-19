---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [RC-02]
id: trust.restart-continuity
title: Khởi động lại không mất việc
intent: khởi động lại không mất việc bền vững trong failure model đã khai
keywords: [RC-02, khởi động lại, mất việc, outbox, restart, durable job]
version: 0.1.0
language: vi
repo: hoanganh8389/open-silk
commit: d49bb29277662b1026c1c7616a96e45811219783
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
  concepts: [restart-continuity, durable-work, outbox-delivery]
  aliases: [khởi động lại mất sự kiện]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (RC-02, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Khởi động lại không mất việc

## Ý định

khởi động lại không mất việc bền vững trong failure model đã khai. Trust Silk gốc cho thuộc tính RC-02 (nhóm RC Recovery, Trust T05, T06). Chủ sở hữu kỹ thuật: packages/platform (event engine). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Khởi động lại không mất việc bền vững trong failure model đã khai (RC-02, revision 1) | invariant | `docs/trust/stability-properties.json#RC-02` · `packages/platform/test/stab-crash-durability.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: dispatcher Event Engine ở tiến trình con bị giết lặp lại (SIGKILL), bản mới lên; một Postgres
- Oracle độc lập: mỗi sự kiện đã commit đúng một dòng hiệu ứng và việc giao 'done' trong hạn chót 60 s
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Hiệu ứng ngoài CSDL (HTTP, tin nhắn) vẫn là ít nhất một lần — ngoài phạm vi (docs/uar/50)
- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-211` (KG · P2, đã sửa)
- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-212` (KG · P2, đã sửa)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-crash-durability.test.mjs` (ca có tiền tố "STAB RC-02")
- Test nền liên quan: `packages/platform/test/event-engine-spec.test.mjs`
- Test nền liên quan: `packages/server/test/at25-outbox.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.restart-continuity` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
