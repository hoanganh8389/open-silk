---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [PS-03]
id: trust.queue-stability
title: Hàng đợi trong giới hạn
intent: hàng đợi, thử lại và tài nguyên trong giới hạn; tồn đọng xả trong hạn
keywords: [PS-03, hàng đợi, tồn đọng, thử lại, backlog, queue depth]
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
  concepts: [queue-stability, backlog-drain, retry-rate]
  aliases: [hàng đợi ứ không xả]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (PS-03, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Hàng đợi trong giới hạn

## Ý định

hàng đợi, thử lại và tài nguyên trong giới hạn; tồn đọng xả trong hạn. Trust Silk gốc cho thuộc tính PS-03 (nhóm PS Performance Stability, Trust T02, T07). Chủ sở hữu kỹ thuật: packages/platform (event engine, inspect). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Độ sâu hàng đợi, tỉ lệ thử lại, tài nguyên trong ngân sách; tồn đọng xả trong hạn sau phục hồi (PS-03, revision 1) | invariant | `docs/trust/stability-properties.json#PS-03` · `packages/platform/test/stab-ps03-queue-drain.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: event outbox thật (emitEvent / dispatchOnce, subscriber thử lại tối đa 3) trên Postgres thật: phát 1 000 sự kiện, dispatcher A (tiến trình con) làm một phần rồi bị SIGKILL, 10 s không có dispatcher, dispatcher B khởi động lại; systematic 3 thời điểm giết sinh từ seed (5–60 % việc); chỉ tính trên máy linux-ref
- Oracle độc lập: hợp đồng viết tay từ approved_budget (Q-STAB-3 A): hạn xả từ khi B sẵn sàng tới khi mọi sự kiện done ≤ 60 s; tỉ lệ sự kiện thử lại (attempts > 1) ≤ 1 %; độ sâu hàng đợi lớn nhất (mẫu 200 ms) ≤ số sự kiện đã phát; mỗi sự kiện đúng một hiệu ứng + done
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Một subscriber, một đơn vị; tải nhiều đơn vị / nhiều consumer chưa phủ
- Ngắt là SIGKILL tiến trình, chưa phủ mất kết nối CSDL
- Máy linux-ref là container trên máy dev (cgroup cố định), chưa phải máy đo riêng
- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-231` (TG · P2, đã sửa)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-ps03-queue-drain.test.mjs` (ca có tiền tố "STAB PS-03")

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.queue-stability` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
