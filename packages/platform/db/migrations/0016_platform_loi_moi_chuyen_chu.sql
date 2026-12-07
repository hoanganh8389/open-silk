-- [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — chuyển chủ như ghép đôi hai thiết bị: lời đề nghị hiện hành của trục (giữ số ở CLAIMS, #170).
-- =============================================================================
-- 0016 chỉ THÊM một cột (cho phép rỗng), không đổi dòng nào:
--   data_authority.offer   lời đề nghị chuyển chủ hiện hành của trục, MỘT bản ghi mỗi trục (vai bên giao HOẶC bên nhận):
--     bên giao: { role: 'giver', id, seq, to, fromEpoch, status, code { expiresAt, attempts }, peerEpoch, declineReason, salt, pin, at }
--     bên nhận: { role: 'receiver', id, seq, axis, from, fromEpoch, status, salt, attemptsLeft, note, at }
--   Luật trạng thái: decideGiverOffer / decideReceiverOffer (@bizcity/contracts, vector chung, mô hình docs/models/bat-tay-chuyen-chu).
--   `pin` (mã ghép 4 số) chỉ nằm ở bản cài GIAO để người có quyền xem lại trong 10 phút; KHÔNG vào history, sự kiện, sổ nhận, nhật ký.
--   Qua kết nối chỉ có proof = sha256(offerId|salt|mã). Lịch sử bước đi vẫn ghi ở `history` (không có mã).
-- Trigger data_authority_guard (0007) không đổi: cập nhật `offer` không đổi chủ / trạng thái / epoch. Chạy lại vô hại.
-- =============================================================================

ALTER TABLE data_authority ADD COLUMN IF NOT EXISTS offer jsonb;
