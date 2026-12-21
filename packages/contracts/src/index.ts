// [2026-10-29 10:24 PM Johnny Chu - Chu Hoàng Anh] INIT — khởi tạo Bizcity Core Framework: sổ cái chỉ thêm, cửa nạp sự việc, CANON, hợp đồng, bộ kiểm chuẩn.
// [2026-10-30 12:10 PM Johnny Chu - Chu Hoàng Anh] ADR-0007 — chuẩn hoá mã lỗi, quan sát, bộ giám sát, cài nhanh, kiến trúc, đóng góp.
// [2026-11-02 10:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-023 — xuất bizcity_catalog_hint@1 (khung Vì sao form danh mục)
// [2026-11-02 11:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-024 — xuất bizcity_findings@1 (thư viện phát hiện hai cổng)
/**
 * @ketoan/contracts — điểm vào duy nhất.
 *
 * Mọi thứ hai phía (API, giao diện, hệ thống gửi chứng từ) phải hiểu giống nhau
 * thì khai báo ở đây: hằng số nghiệp vụ, khuôn chứng từ, khuôn phản hồi API.
 */
export * from './enums.js';
export * from './api.js';
export * from './errors.js';
// [2026-11-02 07:05 PM Johnny Chu - Chu Hoàng Anh] PHASE-021 — W1: danh mục phát hiện tiền kiểm IN-*
export * from './documents.js';
export * from './money.js';
export * from './decimal.js'; // [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] R-MONEY — kiểm số thập phân vào / ra
// [2026-10-31 08:13 PM Johnny Chu - Chu Hoàng Anh] PHASE-012 — ledger.query (PHASES 3.7, S012-2): xuất kiểu câu hỏi đọc sổ.
// [2026-12-06 01:28 AM Johnny Chu - Chu Hoàng Anh] S004-W2-8 — 0.8.0-beta.5: kiểu LedgerQuery / LedgerQueryRow / ledgerQuerySchema đã xoá khỏi gói chung — app kế toán giữ riêng (open-ketoan: @ketoan/ledger-port).
// [2026-11-01 12:16 AM Johnny Chu - Chu Hoàng Anh] PHASE-010 — documents.* (PHASES 2.7): docRef, liên kết, phiên bản, đính kèm.
export * from './doc-refs.js';
export * from './spine.js'; // [2026-11-28 05:22 PM Johnny Chu - Chu Hoàng Anh] PHASE-002 S002-2 — định danh chung trên dây (spine 1.2)
export * from './connections.js';
// [2026-11-02 07:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-022 — phương án khắc phục có cấu trúc (bizcity_remedy@1)
export * from './remedy.js';
export * from './module.js';
export * from './dvt.js';
// [2026-11-01 09:28 PM Johnny Chu - Chu Hoàng Anh] PHASE-019 — W1: mã tra cứu: đọc requestId / traceId, nội dung Chép / Báo lỗi chỉ gồm mã.
export * from './ma-tra-cuu.js';
export * from './ket-noi.js'; // [2026-11-22 02:10 PM Johnny Chu - Chu Hoàng Anh] PHASE-038 — B4: nhận ra mất kết nối máy chủ, lịch thử lại
export * from './loi-trinh-duyet.js'; // [2026-11-22 04:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-038 — B4b: khuôn lỗi giao diện gửi về máy chủ
// [2026-11-02 10:42 AM Johnny Chu - Chu Hoàng Anh] PHASE-019 — W4: màn Bàn điều tra, bộ lọc trên địa chỉ, Kịch bản → màn.
export * from './ban-dieu-tra.js';
export * from './catalog-hint.js';
export * from './findings.js';
export * from './legal-basis.js';
export * from './lineage.js';
export * from './item-master.js'; // [2026-11-03 10:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-024 — B2a: bizcity_item_master@1 (định danh, mã có phiên bản, kết quả tra mã) // [2026-11-03 09:00 PM Johnny Chu - Chu Hoàng Anh] PHASE-025 — W1: bizcity_lineage@1 // [2026-11-03 02:00 PM Johnny Chu - Chu Hoàng Anh] PHASE-024 — ADR-0020: căn cứ của mã (R-GATE-11)
export * from './entity-codes.js'; // [2026-11-08 01:49 PM Johnny Chu - Chu Hoàng Anh] PHASE-026 — S026-4: entity_codes / resolveEntity (đối tượng, chi nhánh, kho)
export * from './library-bindings.js'; // [2026-11-09 08:00 PM Johnny Chu - Chu Hoàng Anh] PHASE-030 — S030-51b: bảng gắn trường ↔ thư viện + khuôn libraryFindings[]
export * from './master-data-core.js'; // [2026-11-28 11:47 PM Johnny Chu - Chu Hoàng Anh] S004-DM-1…3 — cơ chế danh mục ở lõi (NC-008): newId, entity_links, data_authority
// [2026-11-29 02:00 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 — vouchers, invoices, costing-formula, intake-findings, print-profile, print-templates, quy-tac/*, nội dung luật nhắc + căn cứ VN ⇒ @bizcity/accounting-contracts (gói đó xuất lại toàn bộ gói này).
export * from './identity-authority.js'; // [2026-11-30 05:56 PM Johnny Chu - Chu Hoàng Anh] S007-T-6 — định danh + chủ dữ liệu (hàm thuần + vector)
export * from './sync.js'; // [2026-11-30 07:18 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 phần 1 — hợp đồng phía nhận bizcity_sync@1
export * from './handover-offer.js'; // [2026-12-01 05:52 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2 — mã ghép 4 số + bắt tay chuyển chủ
// [2026-12-05 07:30 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-2 — Universal Item Framework: loại vật phẩm, sổ năng lực, sáu hồ sơ vòng đời vàng (bizcity_item_lifecycle@1)
export * from './item-lifecycle.js';
export * from './item-lifecycle-golden.js';
// [2026-12-05 10:50 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-4a — một bước vòng đời vật phẩm: kiểu, số thập phân chính xác, lô sự kiện (PHASE-005 · 32)
export * from './item-step.js';
// [2026-12-10 12:12 AM Johnny Chu - Chu Hoàng Anh] DU-I5 — Item Serial: định danh từng đơn vị vật lý (seri_item_id), chính sách theo dõi, kiểm đủ mã (ADR-0017)
export * from './item-serial.js';
export * from './workspace.js'; // [2026-12-21 07:24 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — opensilk_workspace@1
export * from './workspace-fixtures.js'; // [2026-12-21 07:24 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — shared fixtures of the contract
