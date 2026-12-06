// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-06 01:44 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-6 — nạp khai báo loại vật phẩm từ bizcity.item-lifecycle.json lúc khởi động. KHÔNG SQL, KHÔNG bảng: loại là cấu hình (UIF-AT01).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { core } from './core.mjs';
const { defineItemType, clearItemTypes } = await import(core('platform/dist/core/item-types.js'));
const { registerItemStepEvent } = await import(core('platform/dist/core/item-events.js'));

export const DECLARATION = path.join(path.dirname(fileURLToPath(import.meta.url)), 'bizcity.item-lifecycle.json');

/**
 * Đọc tệp khai báo và đăng ký MỌI loại (cha trước con), rồi khai loại sự kiện `<module>.item.stepped` của app.
 * Chỉ các khoá của `itemTypeDefSchema` được chuyển đi; `tests` / `label` của tệp khai chỉ để người đọc.
 * `module` = tiền tố module của action ghi (phải trùng với tiền tố `doc` của chứng từ app, ví dụ `mine`).
 */
export function loadItemTypes({ file = DECLARATION, module = 'mine' } = {}) {
  const decl = JSON.parse(readFileSync(file, 'utf8'));
  const done = [];
  const pending = [...decl.types];
  while (pending.length) {
    const before = pending.length;
    for (let i = 0; i < pending.length; i++) {
      const t = pending[i];
      const parentIsType = t.extends.includes('.');
      if (parentIsType && !done.includes(t.extends)) continue;          // cha chưa đăng ký ⇒ để vòng sau
      const { key, label, extends: ext, capabilities, transitions, extra_transitions, keys, fields, version } = t;
      defineItemType({ key, ...(label ? { label } : {}), extends: ext, capabilities, transitions, ...(extra_transitions ? { extra_transitions } : {}), ...(keys ? { keys } : {}), ...(fields ? { fields } : {}), ...(version ? { version } : {}) });
      done.push(key); pending.splice(i--, 1);
    }
    if (pending.length === before) throw new Error(`Loại kế thừa vòng hoặc thiếu cha: ${pending.map((t) => t.key).join(', ')}`);
  }
  registerItemStepEvent(module);
  return done;
}
export { clearItemTypes };
