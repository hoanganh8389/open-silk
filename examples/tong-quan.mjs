// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-02 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-③ — thẻ màn Tổng quan của app mẫu (DashboardScreen, mockup d1 / d3 chủ duyệt 2026-11-29).
//   Tệp thuần (không React): trang web và test dùng chung. Mỗi thẻ gọi MỘT action có sẵn của app mẫu — thẻ số đếm bằng `count=exact` của action
//   danh sách (meta.total), không tự cộng ở trình duyệt. Không thêm action báo cáo riêng cho app mẫu.
export const TONG_QUAN = 'tong-quan';
const LOAI_NGHI = { 'phep-nam': 'Phép năm', om: 'Ốm', 'viec-rieng': 'Việc riêng', 'khong-luong': 'Không lương' };
const ngay = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : '');
const dem = (d, m) => String(m?.total ?? (Array.isArray(d) ? d.length : 0));

export const CARDS = [
  { key: 'tai-san-dung', kind: 'kpi', title: 'Tài sản đang dùng', action: 'vidu.tai-san.list', input: { 'f.trang_thai.eq': 'dang-dung', count: 'exact', limit: '1' }, value: dem },
  { key: 'don-cho', kind: 'kpi', title: 'Đơn nghỉ chờ duyệt', action: 'vidu.don-nghi.list', input: { 'f.trang_thai.eq': 'cho-duyet', count: 'exact', limit: '1' }, value: dem },
  { key: 'nhan-vien', kind: 'kpi', title: 'Nhân viên', action: 'vidu.nhan-vien.list', input: { count: 'exact', limit: '1' }, value: dem },
  { key: 'don-moi', kind: 'list', title: 'Đơn nghỉ chờ duyệt', note: 'tối đa 5 đơn', action: 'vidu.don-nghi.list', input: { 'f.trang_thai.eq': 'cho-duyet', limit: '5' },
    rows: (d) => (Array.isArray(d) ? d : []).map((r) => ({ label: `${r.code} · ${r.nhan_vien}`, tag: LOAI_NGHI[r.loai] ?? r.loai, tone: 'warn', meta: `${r.so_ngay} ngày từ ${ngay(r.tu_ngay)}`, href: `#/vidu.don-nghi/detail/${encodeURIComponent(r.id)}` })),
    empty: 'Không có đơn nào chờ duyệt' },
];
