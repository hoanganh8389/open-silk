// @bizcity-layer P contracts
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-10-29 10:24 PM Johnny Chu - Chu Hoàng Anh] INIT — khởi tạo Bizcity Core Framework: sổ cái chỉ thêm, cửa nạp sự việc, CANON, hợp đồng, bộ kiểm chuẩn.
// [2026-11-02 08:45 PM Johnny Chu - Chu Hoàng Anh] PHASE-011 — 3.15: loại chứng từ manual_journal (phiếu kế toán module lập)
/**
 * Hằng số nghiệp vụ dùng chung.
 * Khai báo dạng `as const` để vừa dùng làm giá trị lúc chạy, vừa sinh kiểu TypeScript.
 */

/**
 * Loại chứng từ gốc nhận từ hệ thống nghiệp vụ hoặc nhập tay.
 * @bizcity-role CTR
 */
export const DOC_TYPES = {
  SALE: 'sale',
  SALE_RETURN: 'sale_return',
  RECEIPT: 'receipt',
  PAYMENT: 'payment',
  /** Báo có: tiền về tài khoản ngân hàng. */
  BANK_RECEIPT: 'bank_receipt',
  /** Báo nợ: tiền ra khỏi tài khoản ngân hàng. */
  BANK_PAYMENT: 'bank_payment',
  MANUAL: 'manual',
  /** Số dư tài khoản đầu kỳ (nhập một lần khi bắt đầu dùng phần mềm). */
  OPENING: 'opening',
  CLOSING: 'closing',
  /** Nhập mua hàng từ nhà cung cấp (kèm hoá đơn đầu vào). */
  PURCHASE: 'purchase',
  /** Trả hàng cho nhà cung cấp. */
  PURCHASE_RETURN: 'purchase_return',
  /** Chuyển kho giữa hai chi nhánh / cửa hàng (phiếu xuất kho kiêm vận chuyển nội bộ). */
  TRANSFER: 'transfer',
  /** Điều chỉnh kho: kiểm kê thừa / thiếu, hàng hỏng, xuất dùng nội bộ. */
  STOCK_ADJUSTMENT: 'stock_adjustment',
  /** Giá vốn hàng xuất trong tháng (phần mềm tự sinh khi tính giá vốn bình quân). */
  COGS: 'cogs',
  /** Chuyển tiền giữa hai chi nhánh, hoặc giữa quỹ và ngân hàng trong một chi nhánh. */
  CASH_TRANSFER: 'cash_transfer',
  /** Thu tiền khách hàng trả nợ (kể cả thu hộ công nợ của chi nhánh khác). */
  CUSTOMER_PAYMENT: 'customer_payment',
  /** Trả tiền nhà cung cấp (kể cả trả hộ công nợ của chi nhánh khác). */
  SUPPLIER_PAYMENT: 'supplier_payment',
  /** Khấu hao tài sản cố định, phân bổ công cụ dụng cụ / chi phí trả trước trong tháng (phần mềm tự sinh). */
  DEPRECIATION: 'depreciation',
  /** Phiếu kế toán module lập qua cửa nạp (ADR-0015 Q1): dòng theo lý do journal, không số tài khoản. Khác `manual` (kế toán tự lập). */
  MANUAL_JOURNAL: 'manual_journal',
} as const;
/**
 * Accounting document type; one of `DOC_TYPES` (sale, receipt, payment, purchase…).
 * @bizcity-role CTR
 */
export type DocType = (typeof DOC_TYPES)[keyof typeof DOC_TYPES];

/**
 * Vietnamese display label of each document type.
 * @bizcity-role CTR
 */
export const DOC_TYPE_LABELS: Record<DocType, string> = {
  sale: 'Hoá đơn bán hàng',
  sale_return: 'Hàng bán trả lại',
  receipt: 'Phiếu thu',
  payment: 'Phiếu chi',
  bank_receipt: 'Thu tiền gửi',
  bank_payment: 'Chi tiền gửi',
  manual: 'Chứng từ nghiệp vụ khác',
  opening: 'Số dư đầu kỳ',
  closing: 'Kết chuyển',
  purchase: 'Nhập mua hàng',
  purchase_return: 'Trả hàng nhà cung cấp',
  transfer: 'Chuyển kho',
  stock_adjustment: 'Điều chỉnh kho',
  cogs: 'Giá vốn hàng xuất',
  cash_transfer: 'Chuyển tiền nội bộ',
  customer_payment: 'Thanh toán khách hàng',
  supplier_payment: 'Thanh toán nhà cung cấp',
  depreciation: 'Khấu hao, phân bổ',
  manual_journal: 'Chứng từ nghiệp vụ khác (module)',
};

/**
 * Nhóm loại chứng từ ở màn đóng / mở kỳ (ACC2): mỗi nhóm một dải cột trên lưới khoá.
 * @bizcity-role CTR
 */
export const DOC_TYPE_GROUPS: { label: string; types: DocType[] }[] = [
  { label: 'Bán hàng', types: ['sale', 'sale_return', 'customer_payment'] },
  { label: 'Mua hàng, kho', types: ['purchase', 'purchase_return', 'supplier_payment', 'transfer', 'stock_adjustment', 'cogs'] },
  { label: 'Tiền', types: ['receipt', 'payment', 'bank_receipt', 'bank_payment', 'cash_transfer'] },
  { label: 'Kế toán', types: ['manual', 'manual_journal', 'depreciation', 'closing', 'opening'] },
];

/**
 * Thứ tự loại chứng từ dùng cho bộ lọc ở các sổ.
 * @bizcity-role CTR
 */
export const DOC_TYPE_LIST = Object.keys(DOC_TYPE_LABELS) as DocType[];

/**
 * Trạng thái xử lý của chứng từ gốc.
 * @bizcity-role CTR
 */
export const SOURCE_DOC_STATUS = {
  PENDING: 'pending',
  POSTED: 'posted',
  ERROR: 'error',
  CANCELLED: 'cancelled',
} as const;
/**
 * Status of a source document; one of `SOURCE_DOC_STATUS`.
 * @bizcity-role CTR
 */
export type SourceDocStatus = (typeof SOURCE_DOC_STATUS)[keyof typeof SOURCE_DOC_STATUS];

/**
 * Trạng thái bút toán trên sổ cái.
 * @bizcity-role CTR
 */
export const ENTRY_STATUS = {
  POSTED: 'posted',
  REVERSED: 'reversed',
} as const;
/**
 * Status of a journal entry; one of `ENTRY_STATUS`.
 * @bizcity-role CTR
 */
export type EntryStatus = (typeof ENTRY_STATUS)[keyof typeof ENTRY_STATUS];

/**
 * Phần của chứng từ mà một dòng sổ cái thuộc về.
 * Giúp đối chiếu riêng tiền hàng, thuế, giá vốn, thanh toán với chứng từ gốc.
 * @bizcity-role CTR
 */
export const LINE_PARTS = {
  GOODS: 'goods',
  TAX: 'tax',
  COGS: 'cogs',
  DISCOUNT: 'discount',
  PAYMENT: 'payment',
  OTHER: 'other',
} as const;
/**
 * Part of a document line that an entry line comes from; one of `LINE_PARTS`.
 * @bizcity-role CTR
 */
export type LinePart = (typeof LINE_PARTS)[keyof typeof LINE_PARTS];

/**
 * Chiều thuế.
 * @bizcity-role CTR
 */
export const TAX_DIRECTION = { OUTPUT: 'output', INPUT: 'input' } as const;
/**
 * Direction of a tax line (input or output); one of `TAX_DIRECTION`.
 * @bizcity-role CTR
 */
export type TaxDirection = (typeof TAX_DIRECTION)[keyof typeof TAX_DIRECTION];

/**
 * Bên số dư thông thường của tài khoản.
 * @bizcity-role CTR
 */
export const NORMAL_SIDE = { DEBIT: 'debit', CREDIT: 'credit', BOTH: 'both' } as const;
/**
 * Normal balance side of an account (debit or credit); one of `NORMAL_SIDE`.
 * @bizcity-role CTR
 */
export type NormalSide = (typeof NORMAL_SIDE)[keyof typeof NORMAL_SIDE];

// [2026-11-29 10:37 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 phần 2a — ROLES / Role / ROLE_LABELS (vai của open-ketoan: kế toán trưởng, kế toán, …) dời sang @bizcity/accounting-contracts (vai-ke-toan.ts).
//   Lõi dùng vai theo sổ đăng ký lúc chạy (core/roles.ts, Role = string; R-VAI). open-ketoan import từ @ketoan/contracts — không đổi dòng nào.
