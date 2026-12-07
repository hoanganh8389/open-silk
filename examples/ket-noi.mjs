// [2026-12-02 08:07 PM Johnny Chu - Chu Hoàng Anh] S007-④ K5 — tên hiển thị của bản cài THỬ và trục mẫu: dùng chung máy chủ (ket-noi-mau/module.mjs) và trang (web/app.mjs).
//   Lõi chỉ biết mã bản cài; tên người đọc là việc của app (LinkedAppsScreen `labels`). Thuần, không nạp gì — trang tải trực tiếp.
export const KET_NOI = {
  self: 'vi-du-mau',
  axis: 'tai_san',
  peers: [
    { instance: 'ke-toan-mau', label: 'Kế toán mẫu (thử)' },
    { instance: 'pos-mau', label: 'Bán hàng mẫu (thử)' },
  ],
  axes: [{ axis: 'tai_san', label: 'Tài sản' }],
  // [2026-12-02 11:44 PM Johnny Chu - Chu Hoàng Anh] S007-④ K2 Đối soát — trục THỬ có nguồn đối soát: "Bán hàng mẫu" làm chủ "Khách hàng", bản này giữ bản chiếu
  doiSoat: { peer: 'pos-mau', axis: 'khach', label: 'Khách hàng' },
};
