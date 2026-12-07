# Đồng bộ — phía nhận (`bizcity_sync@1`)

<!-- [2026-11-30 07:18 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 phần 1 — hợp đồng phía nhận viết thành hàm thuần + vector chung, trước sổ nhận / con trỏ / đối soát -->

Một app giữ **bản chiếu** của một trục danh mục (mặt hàng, đối tác, chi nhánh…) kéo phần đã đổi từ app chủ theo con trỏ, rồi so digest để tìm lệch.
- **Hợp đồng phía phát:** bizcity-platform `BIZCITY-MASTER-DATA-v1` §3.1. open-ketoan phát qua `GET /api/v1/sync/:axis` và `/digest`.
- **Tài liệu này:** chỉ ghi luật **phía nhận** của lõi. Ma trận ai là chủ của trục nào nằm ở [DINH-DANH-CHU-DU-LIEU.md](DINH-DANH-CHU-DU-LIEU.md).

## 1. Bốn luật, bốn hàm thuần (`@bizcity/contracts`, `sync.ts`)

| Hàm | Luật |
|---|---|
| `changePageSchema` | Khuôn một trang: `data: ChangeRow[]` (`id`, `version` = epoch ms của `updated_at` bên phát, `updated_at` có múi giờ, `deleted`, `data`) + `meta { cursor (bắt buộc, không rỗng), as_of, has_more }`. Trường lạ bị chặn. |
| `decideApply(authority, owner, local, row)` | **Cổng chủ trước, phiên bản sau.** Sai chủ / sai epoch ⇒ `quarantine` + lý do (`NOT_REPLICA`, `NOT_OWNER`, `STALE_EPOCH`, `EPOCH_AHEAD`). Chưa có ⇒ `insert` (dòng xoá ⇒ `tombstone`). Cũ hơn ⇒ `skip STALE`. Bằng ⇒ `skip DUPLICATE`. Mới hơn ⇒ `update` hoặc `tombstone`. |
| `nextCursor(prev, page)` | Trang có dòng ⇒ dùng con trỏ của trang. Trang rỗng ⇒ **giữ con trỏ cũ**, không nhảy cóc. Hết khi `has_more = false`. |
| `diffDigest(local, remote)` | Năm loại lệch, sắp theo id:<br>• `missing`: kéo lại;<br>• `extra`: bên phát đã xoá vật lý ⇒ người duyệt;<br>• `stale`: kéo lại;<br>• `ahead`: bản chiếu mới hơn chủ ⇒ bất thường, cách ly;<br>• `deletedMismatch`. |

**Hệ quả cần nhớ**
- **Gửi lặp không áp hai lần.** `version` bằng nhau ⇒ bỏ qua.
- **Dòng cũ đến muộn không hồi sinh bản ghi đã xoá.** Bên nhận giữ bia mộ có `version`.
- **Không hứa "đúng một lần".** Lặp và sai thứ tự được hấp thụ nhờ `version` đơn điệu theo từng dòng.
- **Không tự sửa bất thường.** `ahead`, `EPOCH_AHEAD`, `deletedMismatch` vào khu cách ly chờ đối soát.
- **Con trỏ dừng trước dòng cách ly** (ADR-0003 §2.6) <!-- [2026-11-30 09:17 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 — chủ chốt: theo ADR-0003, feed + đối soát gom về S002-4; phía nhận dừng trước dòng cách ly -->: `syncReceiver.applyPage` áp các dòng trước nó, ghi dòng cách ly, rồi dừng trang — con trỏ giữ nguyên, `blockedAt` nêu id; lượt sau kéo lại trang (dòng đã áp ⇒ `DUPLICATE`) cho tới khi dòng được xử lý.

## 2. Vector chung

- **Tệp:** [`packages/contracts/vectors/sync.vectors.json`](../packages/contracts/vectors/sync.vectors.json) (`bizcity_sync_vectors@1`).
- **Bốn phần:**
  - `page`: 9 ca;
  - `apply`: 14 ca;
  - `cursor`: 4 ca;
  - `digest`: 3 ca.
- **Chạy ở lõi:** `packages/platform/test/sync-vectors.test.mjs`.
- **Bên nhận viết bằng PHP / SQL:** chạy cùng tệp.

## 3. Hai trường thêm vào hợp đồng chung — **đã chốt** <!-- [2026-11-30 07:28 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 — chủ duyệt meta.owner + ChangeRow.ref vào bizcity_master_data@1 1.2.0 (bizcity-platform #49) -->

Chủ duyệt 2026-11-30: `bizcity_master_data@1` **1.2.0** (bizcity-platform PR #49). Bên phát (open-ketoan `modules/sync`) chưa phát — tới khi phát, cột "Khi chưa có" vẫn áp dụng.

| Trường | Vì sao | Khi chưa có |
|---|---|---|
| `meta.owner { instance, epoch }` | để bên nhận áp `decideIncomingChange`: đúng chủ, đúng epoch (ADR-0002 §5, ADR-0008 D5.5) | `decideApply` chỉ nhận khi trục là bản chiếu và gắn `ownerUnverified` lên từng quyết định; đối soát phải soát lại |
| `ChangeRow.ref { code, as_of }` | trục khoá bằng mã đi trên dây bằng mã (ADR-0008 D2); hôm nay feed gửi `id` bigint cho đối tác / chi nhánh | bên nhận lưu `id` của bên phát như khoá ngoài, không dùng làm định danh xuyên app |

Cả hai đều chỉ thêm trường, không phá bên đang đọc.

## 4. Phần còn lại của S007-T-10

| Phần | Việc | Migration |
|---|---|---|
| 2 | **có** <!-- [2026-11-30 07:30 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 phần 2 — sổ nhận đồng bộ: migration 0014 + syncReceiver -->: `syncReceiver.applyPage` (`core/sync/receiver.ts`) áp một trang trong giao dịch của người gọi — khoá dòng bản chiếu, `decideApply` từng dòng, con trỏ tiến cùng giao dịch, `onApply` cho app chiếu vào bảng của mình; `cursor()`, `quarantine()` | **0014**: `sync_cursors`, `sync_inbox` (bia mộ có version), `sync_quarantine` (một lần / dòng · version · lý do) |
| 3 | <!-- [2026-12-03 12:18 AM Johnny Chu - Chu Hoàng Anh] SYNC-PULL --> **có (phía chủ):** `core/sync/pull.ts` + migration 0018 `sync_changelog`.<br>Nhật ký thay đổi ghi bằng trigger cùng giao dịch, có `xid`. Feed chụp toàn trục rồi theo **vị trí (xid, id)** của nhật ký, chỉ phát dòng có `xid < xmin`; con trỏ không phải mốc thời gian hay id tự tăng (sửa ở SYNC-PULL-2, L-137). <!-- [2026-12-03 08:04 PM Johnny Chu - Chu Hoàng Anh] SYNC-PULL-2 --><br>Digest có ký; chỉ chủ hiện hành phục vụ (`SYNC_NOT_OWNER`). Bản chiếu kéo bằng `pullAxis` / `peerDigestSource`.<br>Có hạn giữ nhật ký (mốc đã dọn ⇒ `SYNC_CURSOR_EXPIRED`) và action `core.sync.pull.run`. Có chỉ mục (tenant, trục, xid, id) (migration 0019). <!-- [2026-12-03 10:36 PM Johnny Chu - Chu Hoàng Anh] SYNC-PULL-3 --> Có đối chiếu theo vùng (phần 4). <!-- [2026-12-04 10:39 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS --><br>*Lịch sử:* feed + digest bên phát — **giao S002-4** theo [ADR-0003](adr/ADR-0003-dong-bo-giao-nhan.md) §2.6 (nhật ký thay đổi có `xid`, con trỏ snapshot giao dịch, không mốc thời gian) <!-- [2026-11-30 09:17 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 — chủ chốt: theo ADR-0003, feed + đối soát gom về S002-4; phía nhận dừng trước dòng cách ly -->. PR #129 (con trỏ theo `updated_at`) đã đóng | của S002-4 |
| 4 | đối soát (băm theo vùng) — **giao S002-4** theo ADR-0003 §2.6; `diffDigest` (#124) dùng lại được. <!-- [2026-12-02 07:42 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 Đối chiếu ngay --> **Bước đầu có:** đối chiếu digest **cả trục** từng dòng (chưa theo vùng): `core/sync/reconcile.ts` — app khai `registerDigestSource({ peer, axis, digest })` (hàm gọi sẵn `httpDigest` cho chủ mở `GET …/sync/:axis/digest`), lõi so với bản chiếu `sync_inbox` ⇒ thiếu · thừa · cũ hơn · mới hơn · lệch bia mộ, mã `RC-SPINE-<trục>`, không ghi đè bên nào; action `core.sync.reconcile.run` / `.list`, kết quả là bằng chứng (không bảng mới). Trần 50 000 dòng; lớn hơn ⇒ `too_large` (chờ đối chiếu theo vùng).<br><!-- [2026-12-04 10:39 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS --> **Có đối chiếu theo vùng** (bizcity_sync@1 0.3.0-draft §5c): vùng = `bits/4` ký tự hex đầu của sha256(UTF-8(id)), mã băm vùng trên các dòng `id \t version \t 0\|1` xếp theo byte UTF-8 (`core/sync/buckets.ts`, vector `packages/contracts/vectors/buckets.vectors.json`).<br>Chủ: `GET …/digest/buckets?bits=4\|8\|12` + `GET …/digest?bucket=<hex>`, `tableAxisServe` tính trong SQL (`COLLATE "C"`). Bản chiếu: `reconcileAxis` so mã băm vùng (8 bit; vùng > 50 000 dòng ⇒ 12 bit; vẫn quá ⇒ `too_large`), chỉ kéo digest của vùng lệch; kết quả có `buckets { bits, total, mismatched, fetched }`. Chủ chưa mở đường vùng (404) ⇒ lùi về cả trục.<br>Còn của S002-4: mốc chung con trỏ + digest. | không |
