// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-06 01:44 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-6 — nạp khai báo loại vật phẩm từ bizcity.item-lifecycle.json lúc khởi động. KHÔNG SQL, KHÔNG bảng: loại là cấu hình (UIF-AT01).
// [2026-12-10 12:28 AM Johnny Chu - Chu Hoàng Anh] DU-I1 — bộ nạp đã về lõi (`loadItemTypesFile`, qua @bizcity/module-sdk cho module): tệp này chỉ còn chỗ đặt tệp khai + tên module.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { core } from './core.mjs';
const { loadItemTypesFile, clearItemTypes } = await import(core('platform/dist/core/item-types.js'));

export const DECLARATION = path.join(path.dirname(fileURLToPath(import.meta.url)), 'bizcity.item-lifecycle.json');

/** Đăng ký MỌI loại của tệp khai (cha trước con) + loại sự kiện `<module>.item.stepped`. `module` = tiền tố `doc` của chứng từ app (ví dụ `mine`). */
export function loadItemTypes({ file = DECLARATION, module = 'mine' } = {}) {
  return loadItemTypesFile(file, { module });
}
export { clearItemTypes };
