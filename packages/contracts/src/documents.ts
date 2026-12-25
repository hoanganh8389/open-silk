// @bizcity-layer P contracts
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-10-29 10:24 PM Johnny Chu - Chu Hoàng Anh] INIT — khởi tạo Bizcity Core Framework: sổ cái chỉ thêm, cửa nạp sự việc, CANON, hợp đồng, bộ kiểm chuẩn.
/**
 * Khuôn chứng từ gửi vào phần mềm kế toán (API: POST /api/v1/documents).
 *
 * Nguyên tắc:
 * - Mỗi chứng từ có `docKey` duy nhất trong một đơn vị và `version` tăng dần.
 *   Gửi lại cùng version → bỏ qua (không ghi trùng). Version mới → chờ định khoản lại
 *   ở trạm ACC14 (bút toán cũ giữ tới khi định khoản lại, đảo bằng ghi số âm).
 * - Số tiền là số đã chốt ở hệ thống nguồn (đúng như trên hoá đơn đã phát hành).
 *   Phần mềm kế toán không tính lại thuế, chỉ kiểm tra tổng và định khoản.
 * - Mọi mã (chi nhánh, lý do, loại thuế, hình thức thanh toán) là mã đã khai báo
 *   ở phần Danh mục của phần mềm kế toán.
 */
import { z } from 'zod';
import { ULID_RE } from './item-master.js'; // [2026-11-29 04:08 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 — khuôn ULID chung

const money = z.number().finite();
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}([T ][0-9:.]+(Z|[+-]\d{2}:?\d{2})?)?$/, 'Ngày phải theo dạng YYYY-MM-DD hoặc ISO 8601');

/**
 * Đối tượng (khách hàng, nhà cung cấp).
 * @bizcity-role CTR DOC
 */
export const partnerInputSchema = z.object({
  code: z.string().trim().min(1).max(64).describe('Mã đối tượng ổn định ở hệ thống nguồn (ví dụ số điện thoại khách)'),
  name: z.string().trim().max(255).default(''),
  taxCode: z.string().trim().max(32).optional(),
  address: z.string().trim().max(500).optional(),
  email: z.string().trim().max(255).optional(),
  phone: z.string().trim().max(32).optional(),
});
/**
 * A partner (customer or supplier) sent with a document, as parsed by `partnerInputSchema`.
 * @bizcity-role CTR DOC
 */
export type PartnerInput = z.infer<typeof partnerInputSchema>;

/**
 * Thông tin hoá đơn đã phát hành (nếu có): ghi vào sổ hoá đơn, bảng kê bán ra / mua vào.
 * @bizcity-role CTR DOC
 */
export const invoiceInputSchema = z.object({
  no: z.string().trim().min(1).max(32),
  serial: z.string().trim().max(32).default(''),
  form: z.string().trim().max(32).default(''),
  date: isoDate,
  status: z.enum(['valid', 'replaced', 'adjusted', 'cancelled']).default('valid'),
  provider: z.string().trim().max(32).optional(),
  lookupCode: z.string().trim().max(128).optional(),
  /** Số hoá đơn bị thay thế / bị điều chỉnh bởi hoá đơn này. */
  relatedInvoiceNo: z.string().trim().max(32).optional(),
  relation: z.enum(['replaces', 'adjusts']).optional(),
  buyerName: z.string().trim().max(255).optional(),
  buyerLegalName: z.string().trim().max(255).optional(),
  buyerTaxCode: z.string().trim().max(32).optional(),
  buyerAddress: z.string().trim().max(500).optional(),
});
/**
 * Invoice details sent with a document, as parsed by `invoiceInputSchema`.
 * @bizcity-role CTR DOC
 */
export type InvoiceInput = z.infer<typeof invoiceInputSchema>;

/** Một dòng hàng. */
/** Mã chính sách ở sổ đăng ký (policy_registry.policy_key). */
const policyKey = z.string().trim().min(1).max(128);
/**
 * Tham chiếu một bản chính sách đã phát hành (bizcity_ledger_intake@1 §3.1, ADR-0031 D-POL-5). `hash` = contentHash của bản.
 * @bizcity-role CTR DOC
 */
export const policyRefSchema = z.object({
  key: policyKey,
  version: z.number().int().min(1),
  hash: z.string().trim().regex(/^[0-9a-f]{64}$/, 'hash không đúng khuôn (64 ký tự hex)'),
  policyId: z.string().trim().max(200).optional(),
});
/**
 * A reference to the policy version a document applied, as parsed by `policyRefSchema`.
 * @bizcity-role CTR DOC
 */
export type PolicyRef = z.infer<typeof policyRefSchema>;

/**
 * Schema of one goods or service line of a document: source line key, item code or item id, name, unit, quantity, price, discount and tax.
 * @bizcity-role CTR DOC
 */
// [2026-12-20 09:21 PM Johnny Chu - Chu Hoàng Anh] L1-12 (#815) — dòng gốc mà một dòng trả / điều chỉnh đảo lại; việc khoá / dòng đó có thật do cửa nạp của app kiểm.
const originalLineRefSchema = z.object({ docKey: z.string().trim().min(1).max(160), lineKey: z.string().trim().min(1).max(64) });

export const documentLineSchema = z.object({
  lineKey: z.string().trim().min(1).max(64).describe('Khoá dòng ở hệ thống nguồn'),
  sku: z.string().trim().max(64).default(''),
  // [2026-11-05 02:05 PM Nguyễn Văn Thủy] PHASE-026 — S026-22: hệ ngoài gửi định danh thay cho mã, đổi mã không làm đứt tích hợp (đóng góp)
  itemId: z.string().trim().regex(ULID_RE, 'itemId không đúng khuôn').optional().describe('Định danh mặt hàng. Gửi kèm hoặc thay cho sku; sku trống thì lấy mã có hiệu lực tại ngày chứng từ'),
  name: z.string().trim().max(500).default(''),
  unit: z.string().trim().max(32).default(''),
  /** Số lượng quy về đơn vị nhỏ nhất (đơn vị tính tồn kho). */
  qty: z.number().finite().default(0),
  /** Số lượng theo đơn vị bán trên phiếu (lốc, thùng…) và tỉ lệ quy đổi ra đơn vị nhỏ nhất (thông tin, để hiện đúng ĐVT). */
  unitQty: z.number().finite().optional(),
  unitRatio: z.number().positive().optional(),
  /** Đơn giá trước thuế (sau chiết khấu nếu nguồn đã trừ). Chỉ để tham khảo, sổ dùng amountBeforeTax. */
  unitPrice: money.default(0),
  /** Tiền hàng trước thuế, ĐÃ trừ chiết khấu, đã làm tròn như trên hoá đơn. */
  amountBeforeTax: money,
  /** Chiết khấu của dòng (thông tin, đã trừ trong amountBeforeTax). */
  discount: money.default(0),
  /** Mã loại thuế đã khai báo (ví dụ R08, R05, KCT). */
  taxCode: z.string().trim().min(1).max(16),
  taxAmount: money.default(0),
  warehouseCode: z.string().trim().max(64).optional(),
  /** Hàng tặng, khuyến mãi (tiền 0). */
  isGift: z.boolean().default(false),
  /** Không tính vào đơn giá bình quân tháng (quà KM người tiêu dùng nhận kèm phiếu mua — không chia vào giá vốn). Vẫn vào tồn. */
  excludeFromCost: z.boolean().optional(),
  lotNo: z.string().trim().max(64).optional(),
  /** Hạn dùng của lô (thông tin). */
  expDate: isoDate.optional(),
  /** Ghi chú của dòng hàng (thông tin). */
  note: z.string().trim().max(500).optional(),
  // [2026-11-07 11:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-031 — W2a (S031-8, bizcity_ledger_intake@1 1.6.0 §3.1): dòng này sinh ra từ chính sách nào (vd dòng quà tặng); key có trong policyRefs của phiếu — Kernel kiểm ở L4 (IN-POL-001), không kiểm ở zod vì union phân biệt cần ZodObject
  policyRef: z.object({ key: policyKey, version: z.number().int().min(1), line: z.string().trim().max(32).optional() }).optional(),
  /** Line of an earlier document that this line returns or adjusts. Optional: without it nothing changes. */
  originalLineRef: originalLineRefSchema.optional(),
  /** Giá vốn của dòng nếu nguồn đã có. Để trống thì ghi giá vốn sau. */
  cost: money.optional(),
});
/**
 * A document line, as parsed by `documentLineSchema`.
 * @bizcity-role CTR DOC
 */
export type DocumentLine = z.infer<typeof documentLineSchema>;

// [2026-12-20 11:26 PM Johnny Chu - Chu Hoàng Anh] BL-03 (open-ketoan) — mã lần thu do bên nhận tiền cấp; lõi chỉ kiểm khuôn, luật một-lần là của app
const collectionIdSchema = z.string().trim().min(1).max(64).optional();

/**
 * Một khoản thanh toán đi kèm chứng từ.
 * @bizcity-role CTR DOC
 */
export const documentPaymentSchema = z.object({
  methodCode: z.string().trim().min(1).max(32).describe('Mã hình thức thanh toán đã khai báo'),
  amount: money,
  reference: z.string().trim().max(255).optional(),
  paidAt: isoDate.optional(),
  /** Identifies this one receipt (or refund) of money, issued by whoever takes it. A later document reporting the same money repeats the code. The core does not check uniqueness. */
  collectionId: collectionIdSchema,
});
/**
 * A payment recorded on a document, as parsed by `documentPaymentSchema`.
 * @bizcity-role CTR DOC
 */
export type DocumentPayment = z.infer<typeof documentPaymentSchema>;

/**
 * Schema of document totals: amount before tax, tax and total.
 * @bizcity-role CTR DOC
 */
export const documentTotalsSchema = z.object({
  beforeTax: money,
  tax: money,
  total: money,
});

/** Phần chung của mọi chứng từ. */
const baseDocument = {
  docKey: z.string().trim().min(3).max(160),
  version: z.number().int().min(1).default(1),
  branchCode: z.string().trim().min(1).max(32),
  docNo: z.string().trim().min(1).max(64),
  docDate: isoDate,
  reasonCode: z.string().trim().max(32).optional(),
  description: z.string().trim().max(1000).default(''),
  /**
   * Phiếu nội bộ (ví dụ bill tách hàng không xuất hoá đơn): không ghi sổ hoá đơn, không chuyển sang hệ thống
   * thuế (cơ sở dữ liệu thuế riêng) dù có số hoá đơn.
   */
  internalOnly: z.boolean().default(false),
  partner: partnerInputSchema.optional(),
  /**
   * Nhân viên phụ trách chứng từ (người bán, người thu tiền). Ghi vào mọi dòng sổ của chứng từ
   * để xem công nợ, doanh thu theo nhân viên. Mã chưa có thì tự thêm vào danh mục Nhân viên.
   */
  employee: z.object({ code: z.string().trim().min(1).max(64), name: z.string().trim().max(255).default('') }).optional(),
  // [2026-11-18 Nguyễn Văn Thủy] chứng từ theo hợp đồng (0163) (đóng góp)
  /** Mã hợp đồng (Danh mục hợp đồng): ghi vào mọi dòng sổ của chứng từ (dims.contract) để xem công nợ theo hợp đồng. */
  contract: z.string().trim().max(64).optional(),
  invoice: invoiceInputSchema.optional(),
  /** Hạn thanh toán của khoản công nợ chứng từ sinh ra (bán nợ, mua nợ); trống = ngày chứng từ + hạn thanh toán của đối tượng. */
  dueDate: isoDate.optional(),
  sourceSystem: z.string().trim().max(32).default('external'),
  /**
   * Phiếu gốc ở hệ thống nguồn: loại phiếu (ví dụ "sale_order", "customer_return", "transfer_export"), mã phiếu và
   * đường dẫn mở phiếu (nếu có). Chỉ để tra cứu và lọc ở trạm ACC14, không dùng để định khoản.
   */
  sourceRef: z.object({ type: z.string().trim().max(64), id: z.string().trim().max(64), label: z.string().trim().max(120).optional(), url: z.string().trim().max(500).optional(),
    // [2026-12-19 11:05 PM Johnny Chu - Chu Hoàng Anh] open-ketoan PHASE-048 S048-8 (#843) — phiên bản phiếu gốc lúc nộp sự việc, chỉ để truy vết; trống = không biết, không suy ngược
    version: z.number().int().min(1).optional(),
  }).optional(),
  /** Dữ liệu thêm của hệ thống nguồn, lưu nguyên để tra cứu, không dùng để định khoản. */
  extra: z.record(z.string(), z.unknown()).optional(),
  // [2026-11-07 11:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-031 — W2a (S031-8): chính sách nghiệp vụ nguồn đã dùng để lập chứng từ; tuỳ chọn, nguồn cũ không đổi
  policyRefs: z.array(policyRefSchema).max(50).optional(),
};

/**
 * Schema of a sale document (`docType: 'sale'`): lines, payments and returned goods offset against the sale.
 * @bizcity-role CTR DOC
 */
export const saleDocumentSchema = z.object({
  ...baseDocument,
  docType: z.literal('sale'),
  lines: z.array(documentLineSchema).min(0).max(2000),
  payments: z.array(documentPaymentSchema).default([]),
  /**
   * Đối trừ (đổi trả): khách trả hàng rồi mua đơn này, tiền hàng trả lại được trừ vào đơn — KHÔNG phải tiền thật.
   * Mỗi dòng: docKey của phiếu hoàn được đối trừ, số tiền. Không sinh bút toán tiền; công nợ của khách giữa phiếu hoàn
   * và đơn này được đối trừ với nhau (khách chỉ trả thêm phần chênh bằng phiếu thu thật).
   */
  offsets: z.array(z.object({ docKey: z.string().trim().min(3).max(160), amount: money.positive() })).default([]),
  totals: documentTotalsSchema,
});

/**
 * Schema of a sales return (`docType: 'sale_return'`): the original sale, the returned lines and any money paid back.
 * @bizcity-role CTR DOC
 */
export const saleReturnDocumentSchema = z.object({
  ...baseDocument,
  docType: z.literal('sale_return'),
  /** docKey của hoá đơn bán gốc. */
  originalDocKey: z.string().trim().max(160).optional(),
  lines: z.array(documentLineSchema).min(1).max(2000),
  /** Tiền trả lại khách (nếu có). */
  payments: z.array(documentPaymentSchema).default([]),
  totals: documentTotalsSchema,
});

/**
 * Nhập mua hàng. `partner` là nhà cung cấp; `invoice` là hoá đơn đầu vào (có thì ghi sổ hoá đơn và
 * bảng kê mua vào). Dòng hàng dùng loại thuế đầu vào (V05, V08, V10…). `payments`: tiền trả ngay.
 * @bizcity-role CTR DOC
 */
export const purchaseDocumentSchema = z.object({
  ...baseDocument,
  docType: z.literal('purchase'),
  lines: z.array(documentLineSchema).min(1).max(2000),
  payments: z.array(documentPaymentSchema).default([]),
  totals: documentTotalsSchema,
});

/**
 * Trả hàng cho nhà cung cấp. Số tiền là số DƯƠNG (số hàng trả).
 * @bizcity-role CTR DOC
 */
export const purchaseReturnDocumentSchema = z.object({
  ...baseDocument,
  docType: z.literal('purchase_return'),
  /** docKey của phiếu nhập mua gốc. */
  originalDocKey: z.string().trim().max(160).optional(),
  lines: z.array(documentLineSchema).min(1).max(2000),
  /** Tiền nhà cung cấp trả lại (nếu có). */
  payments: z.array(documentPaymentSchema).default([]),
  totals: documentTotalsSchema,
});

/**
 * Một dòng hàng của phiếu kho (chuyển kho, điều chỉnh kho): chỉ có số lượng và giá trị.
 * @bizcity-role CTR DOC
 */
export const stockLineSchema = z.object({
  lineKey: z.string().trim().min(1).max(64),
  sku: z.string().trim().min(1).max(64),
  name: z.string().trim().max(500).default(''),
  unit: z.string().trim().max(32).default(''),
  qty: z.number().finite(),
  /**
   * Giá trị của dòng theo giá vốn (số dương). Để 0 khi hệ thống nguồn chưa có giá vốn:
   * phần mềm định giá khi tính giá vốn bình quân của tháng.
   */
  amount: money.default(0),
  /** Kho của dòng (chuyển kho: kho XUẤT của chi nhánh xuất). Trống = kho mặc định của chi nhánh. */
  warehouseCode: z.string().trim().max(64).optional(),
  /** Chuyển kho (một chứng từ cho cả cặp): kho NHẬN của chi nhánh nhận. Trống = kho mặc định của chi nhánh nhận.
   *  Chuyển giữa hai kho trong CÙNG chi nhánh (toBranchCode = branchCode): bắt buộc warehouseCode và toWarehouseCode khác nhau. */
  toWarehouseCode: z.string().trim().max(64).optional(),
  // [2026-11-10 06:30 PM Nguyễn Văn Thủy] PHASE-026 — lô của dòng phiếu kho (0098): trống thì phần mềm tự chọn lô hạn sớm trước (đóng góp)
  /** Số lô NCC của hàng chuyển / điều chỉnh. Trống: hàng ra tự chọn lô hạn dùng sớm trước; hàng vào vào lô không số. */
  lotNo: z.string().trim().max(64).optional(),
  /** Hạn dùng của lô (cùng số lô xác định lô). */
  expDate: isoDate.optional(),
  /** Line of an earlier document that this line sends back or adjusts (for example a returned shortage of a transfer). */
  originalLineRef: originalLineRefSchema.optional(),
});
/**
 * A stock movement line, as parsed by `stockLineSchema`.
 * @bizcity-role CTR DOC
 */
export type StockLine = z.infer<typeof stockLineSchema>;

const stockTotalsSchema = z.object({ total: money });

/**
 * Chuyển kho giữa hai chi nhánh. Hai cách gửi:
 *   - Một chứng từ cho cả cặp (không có `leg`): `branchCode` là chi nhánh XUẤT, `toBranchCode` (bắt buộc) là chi nhánh
 *     NHẬN. Phía xuất ghi sổ ngay; phía nhận ghi khi `status = 'received'` (gửi lại `version` mới khi đã nhận).
 *   - Mỗi đầu một chứng từ (`leg`), như phiếu xuất nội bộ / phiếu nhận nội bộ của từng cửa hàng: `branchCode` luôn là
 *     chi nhánh của CHÍNH phiếu; `leg = 'out'` (xuất đi, `toBranchCode` = nơi nhận nếu biết) chỉ ghi bút toán và thẻ kho
 *     xuất của chi nhánh đó; `leg = 'in'` (nhận về, `fromBranchCode` = nơi gửi nếu biết) chỉ ghi phần nhập. Nơi đến /
 *     nơi gửi chỉ để mô tả và đặt đối tượng trên tài khoản hàng đang chuyển; không biết thì để trống.
 * @bizcity-role CTR DOC
 */
export const transferDocumentSchema = z.object({
  ...baseDocument,
  docType: z.literal('transfer'),
  leg: z.enum(['out', 'in']).optional(),
  toBranchCode: z.string().trim().min(1).max(32).optional(),
  fromBranchCode: z.string().trim().min(1).max(32).optional(),
  status: z.enum(['shipped', 'received']).default('received'),
  lines: z.array(stockLineSchema).min(1).max(2000),
  totals: stockTotalsSchema,
});

/**
 * Điều chỉnh kho: tăng (kiểm kê thừa…), giảm (kiểm kê thiếu, hàng hỏng, xuất dùng…), hoặc `mixed` — mỗi dòng mang
 * số lượng CÓ DẤU (dương = tăng, âm = giảm), như phiếu điều chỉnh tồn ghi chênh lệch +/− từng mặt hàng.
 * @bizcity-role CTR DOC
 */
export const stockAdjustmentDocumentSchema = z.object({
  ...baseDocument,
  docType: z.literal('stock_adjustment'),
  direction: z.enum(['increase', 'decrease', 'mixed']),
  // [2026-11-15 Nguyễn Văn Thủy] Mục đích xuất (hủy hàng hỏng, dùng cho bộ phận, tặng khách…) quyết TK đối ứng; trống = thừa / thiếu chờ xử lý (đóng góp)
  purposeCode: z.string().trim().max(32).optional(),
  lines: z.array(stockLineSchema).min(1).max(2000),
  totals: stockTotalsSchema,
});

/**
 * Chuyển tiền giữa hai chi nhánh (`branchCode` = nơi chuyển, `toBranchCode` = nơi nhận), hoặc trong một
 * chi nhánh giữa quỹ và ngân hàng (`toBranchCode` = `branchCode`, hai hình thức khác nhau).
 * Hình thức thanh toán quyết định tài khoản tiền mỗi phía (TM → 1111, CK → 112…); có mã tài khoản ngân hàng
 * (`fromBankCode` / `toBankCode`, danh mục Tài khoản ngân hàng) thì tài khoản tiền là tài khoản kế toán của ngân hàng đó.
 * Phía chuyển ghi sổ ngay; phía nhận ghi khi `status = 'received'`.
 * `reasonCode` là lý do chi (phía chuyển), `toReasonCode` là lý do thu (phía nhận).
 * @bizcity-role CTR DOC
 */
export const cashTransferDocumentSchema = z.object({
  ...baseDocument,
  docType: z.literal('cash_transfer'),
  toBranchCode: z.string().trim().min(1).max(32),
  fromMethodCode: z.string().trim().min(1).max(32).default('TM'),
  toMethodCode: z.string().trim().min(1).max(32).default('TM'),
  /** Tài khoản ngân hàng rút tiền (phía chuyển); trống = theo hình thức (tiền mặt). */
  fromBankCode: z.string().trim().max(32).optional(),
  /** Tài khoản ngân hàng nộp tiền (phía nhận); trống = theo hình thức (tiền mặt). */
  toBankCode: z.string().trim().max(32).optional(),
  /** Lý do thu phía nhận; trống hoặc lý do không ghi sổ = lý do mặc định của chuyển tiền. */
  toReasonCode: z.string().trim().max(32).optional(),
  status: z.enum(['sent', 'received']).default('received'),
  // [2026-12-20 08:25 PM Johnny Chu - Chu Hoàng Anh] L1-11 (#849) — nghiệp vụ nội bộ: cấp vốn hay trả nợ; không tự điền mặc định
  /** Giữa hai đơn vị hạch toán khác nhau: `funding` = cấp tiền (mở công nợ nội bộ), `settlement` = trả nợ nội bộ đang có. Bỏ trống = `funding`. Chỉ nói sự việc; tài khoản do quy tắc định khoản. */
  internalPurpose: z.enum(['funding', 'settlement']).optional(),
  // [2026-12-20 09:42 PM Johnny Chu - Chu Hoàng Anh] L1-13 — mã ca bán do app bán hàng (open-pos) gửi; lõi chỉ giữ, việc đối chiếu ca là của app
  /** Sales shift this money was handed over from, as the sending POS names it. Omit when there is no shift. The core stores it and does not check it. */
  shiftCode: z.string().trim().min(1).max(64).optional(),
  // [2026-12-25 10:37 AM Johnny Chu - Chu Hoàng Anh] L1-13 — phí ngân hàng giữ lại khi tiền về (BL-18 / UAT43); lõi chỉ nói sự việc, tài khoản chi phí do quy tắc định khoản của app
  /**
   * Bank fee withheld from this transfer. `totals.total` is the amount that arrives; the sending side gives up
   * `totals.total + fee`. Omit when there is no fee. Only states the fact: the expense account comes from the posting rule.
   */
  fee: money.positive().optional(),
  totals: z.object({ total: money.positive() }),
});

// [2026-12-20 09:47 PM Johnny Chu - Chu Hoàng Anh] L1-13 — một dòng sao kê (nhập bằng tệp, Q-05); ghép bill là việc của app (BL-18 / S048-23)
/**
 * One line of a bank statement, as imported from a file. A line is identified by `bankCode` + `txnRef`: the importing app refuses the same pair twice.
 * @bizcity-role CTR DOC
 */
export const bankStatementLineSchema = z.strictObject({
  /** The company's bank account the statement belongs to. */
  bankCode: z.string().trim().min(1).max(32),
  /** The bank's own transaction code. */
  txnRef: z.string().trim().min(1).max(64),
  bookedOn: isoDate,
  direction: z.enum(['in', 'out']),
  /** Always positive; `direction` carries the sign. */
  amount: money.positive(),
  description: z.string().trim().max(1000).optional(),
  counterpartyName: z.string().trim().max(200).optional(),
  counterpartyAccount: z.string().trim().max(64).optional(),
});
/**
 * A parsed `bankStatementLineSchema`.
 * @bizcity-role CTR DOC
 */
export type BankStatementLine = z.infer<typeof bankStatementLineSchema>;

/**
 * Một khoản phân bổ của phiếu thu / trả tiền: trả cho công nợ nào, của chi nhánh nào.
 * @bizcity-role CTR DOC
 */
export const paymentAllocationSchema = z.object({
  lineKey: z.string().trim().min(1).max(64),
  amount: money.positive(),
  /** Chi nhánh đang giữ công nợ (hoá đơn). Bỏ trống = chi nhánh lập phiếu. Khác chi nhánh lập phiếu = thu hộ / trả hộ. */
  branchCode: z.string().trim().max(32).optional(),
  /** docKey của hoá đơn được trả (để tra cứu). */
  invoiceDocKey: z.string().trim().max(160).optional(),
  description: z.string().trim().max(500).optional(),
});
/**
 * How a payment is allocated to invoices, as parsed by `paymentAllocationSchema`.
 * @bizcity-role CTR DOC
 */
export type PaymentAllocation = z.infer<typeof paymentAllocationSchema>;

const paymentDocument = {
  ...baseDocument,
  /** Hình thức thanh toán: quyết định tài khoản tiền (TM → 1111, CK → 112…). */
  methodCode: z.string().trim().min(1).max(32),
  /**
   * Chiều tiền: in = thu vào quỹ / tài khoản, out = chi ra. Bỏ trống: thanh toán khách hàng = in, thanh toán nhà cung cấp
   * = out. Chi trả tiền khách (hàng bán trả lại, trả tiền thừa) = customer_payment + out; nhà cung cấp trả lại tiền =
   * supplier_payment + in.
   */
  direction: z.enum(['in', 'out']).optional(),
  /** Các khoản phân bổ. Tổng phân bổ ≤ tổng phiếu; phần còn lại ghi vào công nợ tại chi nhánh lập phiếu. */
  lines: z.array(paymentAllocationSchema).max(2000).default([]),
  totals: z.object({ total: money.positive() }),
};

/**
 * Thanh toán khách hàng (phiếu thu tiền khách, hoặc phiếu chi trả tiền khách khi `direction = out`). `partner` là khách;
 * `branchCode` là nơi thu / chi tiền. Phiếu thu của đơn bán: mỗi phiếu một chứng từ, ngày = ngày thu, `lines[].invoiceDocKey`
 * = docKey của phiếu bán (phiếu chi trả khách: docKey phiếu hoàn) — công nợ tự đối trừ đúng hoá đơn đó.
 * @bizcity-role CTR DOC
 */
export const customerPaymentDocumentSchema = z.object({
  ...paymentDocument,
  docType: z.literal('customer_payment'),
  /** Identifies the money this document records, the same code as `payments[].collectionId` on the sale it belongs to. The core does not check uniqueness. */
  collectionId: collectionIdSchema,
});
/**
 * Trả tiền nhà cung cấp. `partner` là nhà cung cấp; `branchCode` là nơi chi tiền.
 * @bizcity-role CTR DOC
 */
export const supplierPaymentDocumentSchema = z.object({ ...paymentDocument, docType: z.literal('supplier_payment') });

// [2026-11-02 08:45 PM Johnny Chu - Chu Hoàng Anh] PHASE-011 — 3.15 (ADR-0015 Q1, K2): docType manual_journal — dòng theo lý do journal, không số tài khoản, không thuế
/**
 * Một dòng phiếu kế toán của module: lý do loại `journal` quyết cặp tài khoản (Nợ / Có do kế toán khai ở lý do), dòng chỉ mang
 * số tiền. Khuôn đóng (`strict`): dòng có trường lạ — số tài khoản (`account`, `debitAccount`…), thuế (`taxCode`…) — bị từ chối.
 * `partnerCode`: đối tượng có sẵn trong danh mục, bắt buộc khi tài khoản của lý do theo dõi đối tượng (131, 331, 141…).
 * @bizcity-role CTR DOC
 */
export const manualJournalLineSchema = z.object({
  lineKey: z.string().trim().min(1).max(64),
  reasonCode: z.string().trim().min(1).max(32),
  amount: money.positive(),
  partnerCode: z.string().trim().min(1).max(64).optional(),
  description: z.string().trim().max(500).default(''),
}).strict();
/**
 * A line of a manual journal entry, as parsed by `manualJournalLineSchema`.
 * @bizcity-role CTR DOC
 */
export type ManualJournalLine = z.infer<typeof manualJournalLineSchema>;

/**
 * Phiếu kế toán module lập (`ctx.ledger.submit`, ADR-0015 Q1): phân bổ chi phí trả trước, trích trước, kết chuyển doanh thu
 * chưa thực hiện… Đi bể sự kiện như mọi chứng từ: `accounting_events` → luật định khoản `manual_journal` → sổ. Không hoá đơn,
 * không thuế GTGT (thuế đi chứng từ mua / bán) — khuôn đóng, gửi `invoice` hay trường lạ là lỗi khuôn. Lõi `ke-toan` tự chọn
 * tài khoản bằng phiếu kế toán của mình (`/api/v1/vouchers`), không qua loại này.
 * @bizcity-role CTR DOC
 */
export const manualJournalDocumentSchema = z.object({
  ...baseDocument,
  docType: z.literal('manual_journal'),
  invoice: z.undefined().optional(), // [2026-12-04 05:48 PM Johnny Chu - Chu Hoàng Anh] ZOD4-BETA2 — zod 4: z.undefined() không kèm .optional() là trường BẮT BUỘC ⇒ mọi manual_journal bị từ chối "invoice: thiếu"
  lines: z.array(manualJournalLineSchema).min(1).max(500),
  totals: z.object({ total: money.positive() }),
}).strict();

// [2026-12-09 01:10 PM Johnny Chu - Chu Hoàng Anh] PHASE-044 (open-ketoan, K-030-3) — docType payroll: khuôn đóng theo open-ketoan PHASE-044 · 00 §4.1; kiểm phép cộng ở Kernel (§4.3)
const payrollMoney = money.nonnegative();
/**
 * One payroll line: one employee. `employeeCode` must already exist in the unit's employee list; the intake does not create it.
 * `costGroup` picks the expense account through a posting-pack key. A line carries no account number and no personal data
 * (ID card number, tax code, bank account). The schema is strict: unknown fields are rejected.
 * @bizcity-role CTR DOC
 */
export const payrollLineSchema = z.object({
  lineKey: z.string().trim().min(1).max(64),
  employeeCode: z.string().trim().min(1).max(64),
  costGroup: z.enum(['production', 'production_overhead', 'selling', 'admin']),
  orgUnitCode: z.string().trim().min(1).max(32).optional(),
  gross: payrollMoney,
  employeeContrib: z.object({ bhxh: payrollMoney, bhyt: payrollMoney, bhtn: payrollMoney }).strict(),
  employerContrib: z.object({ bhxh: payrollMoney, bhyt: payrollMoney, bhtn: payrollMoney, kpcd: payrollMoney }).strict(),
  pit: payrollMoney,
  advance: payrollMoney.default(0),
  // [2026-12-09 06:10 PM Johnny Chu - Chu Hoàng Anh] PHASE-044 — K-030-3 B3 (Q044-9): đối tượng của tạm ứng trừ lương (mã ở danh mục đối tượng, thường nhóm nhân viên) khi tài khoản tạm ứng bắt buộc đối tượng
  advancePartnerCode: z.string().trim().min(1).max(64).optional(),
  // [2026-12-11 11:30 AM khanhtd] PHASE-044 B4 (open-ketoan) — khoản trừ khác mang đối tượng của dòng Có (công đoàn nhận đoàn phí, nhân viên ở danh mục đối tượng với thu hồi) khi tài khoản Có của lý do bắt buộc đối tượng (đóng góp)
  otherDeductions: z.array(z.object({ reasonCode: z.string().trim().min(1).max(32), amount: money.positive(), partnerCode: z.string().trim().min(1).max(64).optional() }).strict()).max(20).default([]),
  net: payrollMoney,
}).strict();
/**
 * One payroll line, as parsed by `payrollLineSchema`.
 * @bizcity-role CTR DOC
 */
export type PayrollLine = z.infer<typeof payrollLineSchema>;

/**
 * The payroll of one branch for one period (`period` is `YYYY-MM`). No invoice, no payment and no header partner: the
 * employee of each line is the counterparty. The Kernel does not compute pay; it checks each line's `net`, the totals, and posts.
 * This schema only checks the `period` format; that `period` is the month of `docDate` is left to the Kernel.
 * Correcting a payroll means sending a new `version`: the ledger reverses the old one and posts again.
 * @bizcity-role CTR DOC
 */
export const payrollDocumentSchema = z.object({
  docKey: baseDocument.docKey,
  version: baseDocument.version,
  branchCode: baseDocument.branchCode,
  docNo: baseDocument.docNo,
  docDate: baseDocument.docDate,
  reasonCode: baseDocument.reasonCode,
  description: baseDocument.description,
  sourceSystem: baseDocument.sourceSystem,
  sourceRef: baseDocument.sourceRef,
  extra: baseDocument.extra,
  policyRefs: baseDocument.policyRefs,
  docType: z.literal('payroll'),
  // Trường dùng chung của chứng từ mà bảng lương không có: khai "không được có" để Kernel đọc chung trên union, gửi giá trị là lỗi khuôn.
  internalOnly: z.literal(false).default(false),
  partner: z.undefined().optional(),
  employee: z.undefined().optional(),
  contract: z.undefined().optional(),
  invoice: z.undefined().optional(),
  dueDate: z.undefined().optional(),
  period: z.string().trim().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Kỳ lương phải theo dạng YYYY-MM'),
  // [2026-12-09 06:10 PM Johnny Chu - Chu Hoàng Anh] PHASE-044 — K-030-3 B3 (Q044-9): đối tượng nhận khoản phải nộp (cơ quan BHXH, công đoàn, cơ quan thuế) — mã ở danh mục đối tượng; Kernel gắn vào dòng Có 338x / 3335
  remitTo: z.object({ insurance: z.string().trim().min(1).max(64).optional(), union: z.string().trim().min(1).max(64).optional(), tax: z.string().trim().min(1).max(64).optional() }).strict().optional(),
  lines: z.array(payrollLineSchema).min(1).max(2000),
  totals: z.object({ gross: payrollMoney, employerContrib: payrollMoney, net: payrollMoney, total: payrollMoney }).strict(),
}).strict();
/**
 * A payroll document, as parsed by `payrollDocumentSchema`.
 * @bizcity-role CTR DOC
 */
export type PayrollDocument = z.infer<typeof payrollDocumentSchema>;

/**
 * Schema of any document sent to the accounting intake, chosen by `docType` (sale, returns, purchase, transfer, stock adjustment, cash, payments, manual journal, payroll).
 * @bizcity-role CTR DOC
 */
export const ingestDocumentSchema = z.discriminatedUnion('docType', [
  saleDocumentSchema,
  saleReturnDocumentSchema,
  purchaseDocumentSchema,
  purchaseReturnDocumentSchema,
  transferDocumentSchema,
  stockAdjustmentDocumentSchema,
  cashTransferDocumentSchema,
  customerPaymentDocumentSchema,
  supplierPaymentDocumentSchema,
  manualJournalDocumentSchema,
  payrollDocumentSchema,
]);
/**
 * Any document accepted by the accounting intake, as parsed by `ingestDocumentSchema`.
 * @bizcity-role CTR DOC
 */
export type IngestDocument = z.infer<typeof ingestDocumentSchema>;
/**
 * A sale document, as parsed by `saleDocumentSchema`.
 * @bizcity-role CTR DOC
 */
export type SaleDocument = z.infer<typeof saleDocumentSchema>;
/**
 * A sales return document, as parsed by `saleReturnDocumentSchema`.
 * @bizcity-role CTR DOC
 */
export type SaleReturnDocument = z.infer<typeof saleReturnDocumentSchema>;
/**
 * A purchase document, as parsed by `purchaseDocumentSchema`.
 * @bizcity-role CTR DOC
 */
export type PurchaseDocument = z.infer<typeof purchaseDocumentSchema>;
/**
 * A purchase return document, as parsed by `purchaseReturnDocumentSchema`.
 * @bizcity-role CTR DOC
 */
export type PurchaseReturnDocument = z.infer<typeof purchaseReturnDocumentSchema>;
/**
 * A stock transfer document, as parsed by `transferDocumentSchema`.
 * @bizcity-role CTR DOC
 */
export type TransferDocument = z.infer<typeof transferDocumentSchema>;
/**
 * A stock adjustment document, as parsed by `stockAdjustmentDocumentSchema`.
 * @bizcity-role CTR DOC
 */
export type StockAdjustmentDocument = z.infer<typeof stockAdjustmentDocumentSchema>;
/**
 * A cash transfer document, as parsed by `cashTransferDocumentSchema`.
 * @bizcity-role CTR DOC
 */
export type CashTransferDocument = z.infer<typeof cashTransferDocumentSchema>;
/**
 * A customer payment document, as parsed by `customerPaymentDocumentSchema`.
 * @bizcity-role CTR DOC
 */
export type CustomerPaymentDocument = z.infer<typeof customerPaymentDocumentSchema>;
/**
 * A supplier payment document, as parsed by `supplierPaymentDocumentSchema`.
 * @bizcity-role CTR DOC
 */
export type SupplierPaymentDocument = z.infer<typeof supplierPaymentDocumentSchema>;
/**
 * A manual journal document, as parsed by `manualJournalDocumentSchema`.
 * @bizcity-role CTR DOC
 */
export type ManualJournalDocument = z.infer<typeof manualJournalDocumentSchema>;

/**
 * Chứng từ mua bán: có tiền hàng, thuế, hoá đơn, thanh toán.
 * @bizcity-role CTR DOC
 */
export type TradeDocument = SaleDocument | SaleReturnDocument | PurchaseDocument | PurchaseReturnDocument;
/**
 * Phiếu kho: chỉ có số lượng và giá trị hàng.
 * @bizcity-role CTR DOC
 */
export type StockDocument = TransferDocument | StockAdjustmentDocument;
/**
 * Phiếu tiền: chuyển tiền, thu tiền khách, trả tiền nhà cung cấp.
 * @bizcity-role CTR DOC
 */
export type CashDocument = CashTransferDocument | CustomerPaymentDocument | SupplierPaymentDocument;

/**
 * True when the document only moves stock (transfer or stock adjustment).
 * @bizcity-role DOC
 */
export function isStockDocumentType(doc: IngestDocument): doc is StockDocument {
  return doc.docType === 'transfer' || doc.docType === 'stock_adjustment';
}

/**
 * True when the document only moves money (cash transfer, customer payment or supplier payment).
 * @bizcity-role DOC
 */
export function isCashDocument(doc: IngestDocument): doc is CashDocument {
  return doc.docType === 'cash_transfer' || doc.docType === 'customer_payment' || doc.docType === 'supplier_payment';
}

/**
 * Mã hàng xuất hiện trên chứng từ (phiếu tiền, phiếu kế toán không có).
 * @bizcity-role DOC
 */
export function skusOf(doc: IngestDocument): string[] {
  if (isCashDocument(doc) || doc.docType === 'manual_journal' || doc.docType === 'payroll') return []; // [2026-12-09 01:10 PM Johnny Chu - Chu Hoàng Anh] PHASE-044 (open-ketoan, K-030-3) — bảng lương không có mã hàng
  return [...new Set((doc.lines as { sku: string }[]).map((l) => l.sku).filter(Boolean))];
}

/**
 * True when the document is a sale, sales return, purchase or purchase return.
 * @bizcity-role DOC
 */
export function isTradeDocument(doc: IngestDocument): doc is TradeDocument {
  return doc.docType === 'sale' || doc.docType === 'sale_return' || doc.docType === 'purchase' || doc.docType === 'purchase_return';
}

/**
 * Chiều của chứng từ mua bán đối với sổ hoá đơn: bán ra (output) hay mua vào (input).
 * @bizcity-role DOC
 */
export function invoiceDirection(doc: TradeDocument): 'output' | 'input' {
  return doc.docType === 'purchase' || doc.docType === 'purchase_return' ? 'input' : 'output';
}

/**
 * Gửi nhiều chứng từ một lần (tối đa 200).
 * @bizcity-role CTR DOC
 */
export const ingestBatchSchema = z.object({
  documents: z.array(z.unknown()).min(1).max(200),
});

// [2026-12-06 01:28 AM Johnny Chu - Chu Hoàng Anh] S004-W2-8 — 0.8.0-beta.5: IngestResult (kiểu kết quả nộp sổ) đã chuyển cho app kế toán — open-ketoan: @ketoan/ledger-port.

/**
 * Chế độ định khoản theo loại chứng từ (cài ở trạm Định khoản tự động — ACC14):
 *   approve : (mặc định) chứng từ tới chỉ được lưu, hiện ở trạm ACC14 thẻ "Chờ định khoản"; chưa vào sổ, kho, bán hàng,
 *             sổ hoá đơn cho tới khi kế toán định khoản (chọn nhiều, định khoản theo lô);
 *   auto    : định khoản ngay khi chứng từ tới.
 * Áp dụng cho chứng từ đẩy vào cổng chờ (POST /api/v1/documents). Chứng từ kéo về từ hệ thống kết nối luôn chờ định
 * khoản. Phiếu thu chi, phiếu kế toán do kế toán tự lập thì ghi ngay ở chính phiếu. Phiếu kế toán module lập (`manual_journal`)
 * mặc định chờ duyệt như mọi loại (đặc tả 3.15 K3): kế toán xem trước khi vào sổ.
 * @bizcity-role CTR DOC
 */
export const APPROVABLE_DOC_TYPES = ['sale', 'sale_return', 'purchase', 'purchase_return', 'transfer', 'stock_adjustment', 'cash_transfer', 'customer_payment', 'supplier_payment', 'manual_journal', 'payroll'] as const; // [2026-12-09 01:10 PM Johnny Chu - Chu Hoàng Anh] PHASE-044 (open-ketoan, K-030-3) — payroll mặc định chờ duyệt (D044-7)
/**
 * A document type whose posting mode can be set; one of `APPROVABLE_DOC_TYPES`.
 * @bizcity-role CTR DOC
 */
export type ApprovableDocType = (typeof APPROVABLE_DOC_TYPES)[number];
// [2026-12-01 02:28 PM Johnny Chu - Chu Hoàng Anh] SEC-1 — zod 4: ZodEnum nhận bản đồ giá trị thay cho bộ chuỗi; khuôn dữ liệu không đổi
const postingModeSchema = z.enum(['auto', 'approve']).default('approve');
/**
 * Schema of the posting mode chosen for each approvable document type.
 * @bizcity-role CTR DOC
 */
export const postingModesSchema = z.object(Object.fromEntries(APPROVABLE_DOC_TYPES.map((t) => [t, postingModeSchema])) as Record<ApprovableDocType, typeof postingModeSchema>);
/**
 * Posting mode per approvable document type, as parsed by `postingModesSchema`.
 * @bizcity-role CTR DOC
 */
export type PostingModes = z.infer<typeof postingModesSchema>;
// [2026-11-03 12:40 AM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W5 (SC-LAYER-2): hàm thuần đọc chế độ ghi sổ từ tenants.settings — ở contracts để Platform (route cấu hình) và Kernel cùng dùng
/**
 * Chế độ ghi sổ của đơn vị từ tenants.settings (thiếu / sai khuôn → mặc định).
 * @bizcity-role DOC
 */
export function readPostingModes(settings: unknown): PostingModes {
  const raw = (settings as { postingModes?: unknown } | null)?.postingModes;
  const parsed = postingModesSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : postingModesSchema.parse({});
}
