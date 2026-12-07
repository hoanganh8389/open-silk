// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-11-30 07:40 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — app mẫu 1/2: SỔ TÀI SẢN viết bằng khung OpenSilk (đường vàng)
/**
 * Toàn bộ phần máy chủ của một app sổ tài sản: MỘT khai báo thực thể + MỘT khai báo màn.
 * Lõi sinh ra: kiểm dữ liệu, thêm / sửa / lưu trữ / đọc / danh sách (lọc, sắp, tìm, con trỏ) / xuất / nhập chạy thử — đều là action có
 * quyền, bằng chứng, chống gửi lặp, sự kiện `vidu.tai-san.changed`. web-shell vẽ danh sách / form / chi tiết từ metadata màn.
 * Bảng: migrations/9001_vidu_tai_san.sql (lõi không tạo bảng — ADR-0001 D2).
 *
 * Tạm import theo đường dẫn: `examples/*` chưa nằm trong workspace pnpm (tệp chung của lane R). Khi có ⇒ đổi sang '@bizcity/platform/…'.
 */
import { defineEntity, field } from '../../packages/platform/dist/entity/entity.js';
import { defineScreen } from '../../packages/platform/dist/entity/screen.js';

export const LOAI = ['may-tinh', 'noi-that', 'xe', 'khac'];
export const TRANG_THAI = ['dang-dung', 'sua-chua', 'thanh-ly'];

export const TaiSan = defineEntity({
  key: 'vidu.tai-san', label: 'Tài sản', class: 'record', storage: { table: 'vd_tai_san' }, lifecycle: 'archive',
  permissions: { read: 'documents:read', write: 'documents:write' }, path: '/api/v1/vidu/tai-san',
  fields: {
    code: field.code('Mã tài sản', { upper: true, unique: true, pattern: /^TS-[0-9]{4,8}$/, patternMessage: 'Mã dạng TS-0001' }),
    name: field.text('Tên tài sản', { max: 200, search: true }),
    // [2026-11-30 09:12 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-13 — nhãn giá trị enum (lõi #133)
    loai: field.enum('Loại', LOAI, { valueLabels: { 'may-tinh': 'Máy tính', 'noi-that': 'Nội thất', xe: 'Xe cộ', khac: 'Khác' } }),
    ngay_mua: field.date('Ngày mua'),
    nguyen_gia: field.money('Nguyên giá', { min: 0, scale: 0 }),
    trang_thai: field.enum('Trạng thái', TRANG_THAI, { default: 'dang-dung', valueLabels: { 'dang-dung': 'Đang dùng', 'sua-chua': 'Sửa chữa', 'thanh-ly': 'Thanh lý' } }),
    vi_tri: field.text('Vị trí', { max: 200, default: '', list: false }),
    // [2026-11-30 10:23 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-33 — tham chiếu nhân viên (field.ref, lõi #122); cột thêm ở migration 9004
    nguoi_giu: field.ref('Người giữ', 'vidu.nhan-vien', { optional: true, display: 'name' }), // hiện họ tên (mặc định lõi lấy trường code)
  },
});

export const ManTaiSan = defineScreen({
  entity: 'vidu.tai-san', views: ['list', 'form', 'detail'],
  searchable: ['code', 'name'], filters: ['loai', 'trang_thai', 'archived_at'],
  actions: ['create', 'update', 'archive'], export: true, activities: true,
  // [2026-12-04 10:25 AM Johnny Chu - Chu Hoàng Anh] S005-F8-3 — bật nút "Nhập…" (sheet Nhập từ tệp, mockup n1…n7) trên app mẫu
  import: true,
  menu: { group: 'vidu', label: 'Sổ tài sản', order: 10 },
});
