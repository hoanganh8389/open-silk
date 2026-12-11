// @bizcity-layer P events
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-30 08:36 PM Johnny Chu - Chu Hoàng Anh] S002-0 — Node Identity (bizcity-platform NC-009 #1, Q-SP-5): một hàm trả mã bản cài này.
/**
 * MÃ BẢN CÀI — "tôi là ai" của một OpenSilk Node. Một giá trị dùng chung cho:
 *   - `event.source.instance` khi gửi sang bản cài khác (bizcity_sync@1 §3) và header `Bizcity-Source-Instance`;
 *   - `registerPeer({ from })` khi không truyền `from`;
 *   - chủ dữ liệu `data_authority.owner_instance` (app / `@bizcity/catalog` khi không truyền `instance`).
 *
 * Nguồn, theo thứ tự: `configureInstance()` (app / open-setup đặt lúc khởi động) → biến `BIZCITY_INSTANCE` (chế độ một site).
 * Chế độ nhiều site: mỗi site là một bản cài, mã do open-setup cấp theo site (C7 — chưa có) ⇒ báo lỗi rõ, KHÔNG tự ghép tên từ slug
 * (ghép tạm rồi đổi sau = đổi định danh của mọi dòng đã ghi).
 */
import { env } from '../config/env.js';
import { siteMode } from '../db/site.js';

/**
 * Pattern for an install (instance) id: lowercase letters, digits and hyphens, 2-63 characters, starting with a letter or digit.
 * @bizcity-role GRD
 */
export const INSTANCE_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;

let configured: string | undefined;

/**
 * Đặt mã bản cài lúc khởi động (trước khi gửi / nhận). Đặt lại giá trị khác ⇒ lỗi: mã bản cài không được đổi khi đang chạy.
 * @bizcity-role RNT
 */
export function configureInstance(id: string): void {
  if (!INSTANCE_RE.test(id)) throw new Error(`Mã bản cài "${id}" phải dạng [a-z0-9][a-z0-9-]{1,62}`);
  if (configured !== undefined && configured !== id) throw new Error(`Mã bản cài đã đặt là "${configured}", không đổi sang "${id}" khi đang chạy`);
  configured = id;
}

/**
 * Mã bản cài nếu đã có, không thì undefined (dùng cho chỗ chỉ hiển thị).
 * @bizcity-role RNT
 */
export function instanceOrUndefined(): string | undefined {
  if (configured) return configured;
  if (siteMode() === 'multi') return undefined;
  return env.BIZCITY_INSTANCE;
}

/**
 * Mã bản cài này. Chưa đặt ⇒ lỗi nêu cách đặt (bản cài chưa đặt mã thì chưa nối được node nào).
 * @bizcity-role RNT
 */
export function selfInstance(): string {
  const id = instanceOrUndefined();
  if (id) return id;
  if (siteMode() === 'multi') {
    throw new Error('Chế độ nhiều site: mã bản cài cấp theo từng site bởi open-setup (C7, chưa có) — gọi configureInstance() khi biết mã, hoặc chưa nối node');
  }
  throw new Error('Chưa đặt mã bản cài: đặt biến BIZCITY_INSTANCE (vd kt-cong-ty-a) hoặc gọi configureInstance() lúc khởi động');
}

/**
 * Chỉ cho test.
 * @bizcity-role TST
 */
export function resetInstanceForTest(): void { configured = undefined; }
