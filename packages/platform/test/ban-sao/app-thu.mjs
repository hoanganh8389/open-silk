// [2026-12-01 08:56 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4b — module app thử (fixture): khai MỘT thực thể bản sao của trục item (mặt hàng do kế toán làm chủ).
import { defineEntity, field } from '../../dist/entity/entity.js';

export const matHangKeToan = defineEntity({
  key: 'thu.mat-hang-kt', label: 'Mặt hàng (bản sao kế toán)', class: 'replica', replica: { axis: 'item' },
  storage: { table: 'thu_ban_sao_item' },
  permissions: { read: 'documents:read' },
  fields: {
    code: field.code('Mã'),
    name: field.text('Tên'),
    uom: field.text('ĐVT', { optional: true }),
    price: field.money('Giá bán', { optional: true }),
    active: field.bool('Đang bán', { optional: true }),
    kind: field.enum('Loại', ['hang', 'dich-vu'], { optional: true, valueLabels: { hang: 'Hàng hoá', 'dich-vu': "Dịch vụ (khách's)" } }),
    since: field.date('Bán từ', { optional: true }),
  },
});
