// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-02 07:40 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — "app kế toán mẫu" (vdkt) MỞ RỘNG Tài sản của app mẫu bằng extendEntity (mockup e1…e4):
//   ba trường lưu kiểu 'meta' (entity_field_values của lõi — không bảng mới, có bậc đơn vị / tổ chức / chi nhánh), một trường nhạy cảm (bị che với người không có quyền ghi).
//   Màn riêng `vidu.tai-san-kt` khai `app: 'vdkt'` ⇒ core.meta.screens gửi form.extension; đọc / ghi qua vdkt.tai-san-ext.get / .set.
import { extendEntity, extensionActions, field } from '../../packages/platform/dist/entity/entity.js';
import { defineScreen } from '../../packages/platform/dist/entity/screen.js';

export const KT_APP = 'vdkt';
extendEntity('vidu.tai-san', { app: KT_APP, fields: {
  'vdkt.tk_khau_hao': { ...field.text('Tài khoản khấu hao', { max: 20, optional: true }), storage: 'meta' },
  'vdkt.so_thang_kh': { ...field.number('Số tháng khấu hao', { min: 1, max: 600, optional: true }), storage: 'meta' },
  'vdkt.mst_nguoi_ban': { ...field.text('Mã số thuế người bán', { max: 20, optional: true, sensitive: true }), storage: 'meta' },
} });
export const KT_ACTIONS = Object.values(extensionActions('vidu.tai-san', KT_APP, { read: 'documents:read', write: 'documents:write' }));

export const ManTaiSanKeToan = defineScreen({
  key: 'vidu.tai-san-kt', entity: 'vidu.tai-san', app: KT_APP, label: 'Tài sản (kèm kế toán)', views: ['list', 'form', 'detail'],
  searchable: ['code', 'name'], filters: ['loai', 'trang_thai'], actions: ['create', 'update', 'archive'],
  menu: { group: 'vidu', label: 'Tài sản (kèm kế toán)', order: 11 },
});
