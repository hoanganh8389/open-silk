// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-06 12:20 PM Johnny Chu - Chu Hoàng Anh] UIF-CANON-2 — CHỖ app nghiệp vụ (kế toán, kho, POS…) ghi SỔ CỦA MÌNH sau mỗi bước vòng đời (R-STD-UIF-18).
//   Lõi chỉ phát `<module>.item.stepped` (định danh + chứng từ + phiên bản loại, KHÔNG tiền). Tiền, bút toán, giá vốn thuộc app: bạn tính ở đây, từ chứng từ nguồn của bạn.
//   Người nhận chạy trong outbox có sẵn: thử lại, dead-letter, replay. Nên handler PHẢI idempotent theo `event.id` / (subject, transition, lô) — lõi giao ít-nhất-một-lần.
import { core } from './core.mjs';
const { defineSubscriber } = await import(core('platform/dist/core/events.js'));

/**
 * Rút từ sự kiện ra "yêu cầu ghi sổ" thuần dữ liệu — chỗ duy nhất đọc hình sự kiện, để test được không cần CSDL.
 * Từ chối mọi khoá tiền lọt vào sự kiện (lõi không phát; nếu có là lỗi của nơi phát — dừng, đừng đoán).
 */
export function toPostingRequest(event) {
  const d = event?.data ?? {};
  for (const k of Object.keys(d)) if (/^(?:price|cost|amount|debit|credit|account|gia|tien)$/i.test(k)) throw new Error(`sự kiện bước mang khoá tiền "${k}" — lõi không phát tiền (R-STD-UIF-7)`);
  if (!Array.isArray(d.items) || !d.items.length) throw new Error('sự kiện bước không có items');
  return { doc: event.subject, transition: d.transition, from: d.from, to: d.to, stateVerified: d.stateVerified === true, eventId: event.id, items: d.items.map((i) => ({ itemId: i.item_id, qty: i.qty, uom: i.uom, purpose: i.purpose, typeKey: i.typeKey, typeVersion: i.typeVersion })) };
}

/** Đổi `mine` thành tiền tố module của bạn. Thân `handle` là chỗ của bạn. */
export const postingSubscriber = defineSubscriber({
  id: 'mine.item.posting', module: 'mine', on: ['mine.item.stepped'],
  async handle(_ctx, event) {
    const req = toPostingRequest(event);
    // … ghi sổ CỦA BẠN ở đây (bảng + migration của bạn), idempotent theo req.eventId, dùng req.doc làm chứng từ nguồn;
    //   số tiền lấy từ chứng từ nguồn của app, KHÔNG từ lõi. Không UPDATE trạng thái vật phẩm tại đây — mọi bước đi qua recordItemSteps. …
    void req;
  },
});
