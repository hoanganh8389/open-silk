// @bizcity-layer P contracts
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-10-30 12:10 PM Johnny Chu - Chu Hoàng Anh] ADR-0007 — chuẩn hoá mã lỗi, quan sát, bộ giám sát, cài nhanh, kiến trúc, đóng góp.
/**
 * Danh mục mã lỗi (bizcity_errors@1) — NGUỒN DUY NHẤT cho: HTTP status, có thử lại được không, thông báo mặc định, gợi ý.
 * API (core/errors.ts) lấy thông báo mặc định, MCP lấy hint, giao diện lấy cách xử lý. Bảng người đọc:
 * docs/contracts/BIZCITY-ERRORS-v1.md §3 — check SC-ERR-1 so hai nơi. Mỗi mã một dòng (bộ kiểm đọc tệp này bằng regex).
 */
import type { ErrorCode } from './api.js';
import { registerRemedyData, type Remedy } from './remedy.js';

/**
 * Category of an error code: input, auth, state, ledger, platform or server.
 * @bizcity-role CTR TRS
 */
export type ErrorCategory = 'input' | 'auth' | 'state' | 'ledger' | 'platform' | 'server';

/**
 * How an error code behaves: HTTP status, category, whether it can be retried, owning layer, default user message and hint.
 * @bizcity-role CTR TRS
 */
export interface ErrorSpec {
  http: number;
  category: ErrorCategory;
  retryable: boolean;
  owner: 'core' | 'kernel' | 'platform';
  /** Thông báo mặc định cho người dùng cuối (tiếng Việt, R-ERR-3). */
  message: string;
  /** Làm gì tiếp — Cell / MCP đọc cho người dùng, tài liệu tích hợp. */
  hint: string;
  // [2026-12-19 01:39 AM Võ Hoàng] PHASE-008 VFER-018 — bản tiếng Anh theo mã (R-ERR-10: tuỳ chọn; thiếu thì lùi về tiếng Việt) (đóng góp)
  /** English default message (R-ERR-10, optional); `errorText` falls back to `message` when absent. */
  message_en?: string;
  /** English hint (R-ERR-10, optional); `errorText` falls back to `hint` when absent. */
  hint_en?: string;
}

// prettier-ignore
/**
 * Specification of every error code: HTTP status, category, retryable flag, owner, user message and hint.
 * @bizcity-role CTR TRS
 */
export const ERROR_CATALOG: Record<ErrorCode, ErrorSpec> = {
  VALIDATION_ERROR: { http: 400, category: 'input', retryable: false, owner: 'core', message: 'Dữ liệu gửi lên không hợp lệ', hint: 'Sửa các trường nêu trong error.details rồi gửi lại; gửi y nguyên sẽ bị từ chối tiếp.', message_en: 'The submitted data is not valid', hint_en: 'Fix the fields listed in error.details and send again; sending the same data will be rejected again.' },
  UNAUTHORIZED: { http: 401, category: 'auth', retryable: false, owner: 'core', message: 'Chưa đăng nhập hoặc phiên đã hết hạn', hint: 'Đăng nhập lại, hoặc kiểm khoá API còn hiệu lực.', message_en: 'You are not signed in or your session has expired', hint_en: 'Sign in again, or check that the API key is still valid.' },
  FORBIDDEN: { http: 403, category: 'auth', retryable: false, owner: 'core', message: 'Bạn không có quyền truy cập chức năng này', hint: 'Nhờ chủ đơn vị cấp quyền, hoặc dùng khoá API có phạm vi phù hợp.', message_en: 'You do not have permission to use this function', hint_en: 'Ask the organization owner for access, or use an API key with the right scope.' },
  NOT_FOUND: { http: 404, category: 'input', retryable: false, owner: 'core', message: 'Không tìm thấy dữ liệu', hint: 'Kiểm lại mã hoặc đường dẫn; dữ liệu có thể đã bị huỷ.', message_en: 'The data was not found', hint_en: 'Check the code or path; the data may have been cancelled.' },
  CONFLICT: { http: 409, category: 'state', retryable: false, owner: 'core', message: 'Thao tác xung đột với trạng thái hiện tại của dữ liệu', hint: 'Đọc lại dữ liệu mới nhất rồi làm lại; gửi chứng từ thì tăng version.', message_en: 'The action conflicts with the current state of the data', hint_en: 'Reload the latest data and try again; when resending a document, increase its version.' },
  PERIOD_LOCKED: { http: 409, category: 'ledger', retryable: false, owner: 'kernel', message: 'Kỳ kế toán đã khoá', hint: 'Nhờ kế toán trưởng mở kỳ, hoặc chọn ngày thuộc kỳ còn mở.', message_en: 'The accounting period is locked', hint_en: 'Ask the chief accountant to reopen the period, or choose a date in an open period.' },
  POSTING_FAILED: { http: 422, category: 'ledger', retryable: false, owner: 'kernel', message: 'Chưa định khoản được chứng từ', hint: 'Kế toán bổ sung cấu hình định khoản ở ACC14 rồi định khoản lại; bên gửi không cần gửi lại.', message_en: 'The document could not be posted', hint_en: 'The accountant completes the posting setup in ACC14 and posts again; the sender does not need to resend.' },
  UNBALANCED_ENTRY: { http: 422, category: 'ledger', retryable: false, owner: 'kernel', message: 'Bút toán không cân Nợ = Có', hint: 'Lỗi luật định khoản: báo nhóm Lõi kèm requestId; không tự sửa sổ.', message_en: 'The journal entry does not balance (debit ≠ credit)', hint_en: 'This is a posting-rule fault: report it to the Core team with the requestId; do not edit the ledger yourself.' },
  IDEMPOTENCY_CONFLICT: { http: 409, category: 'input', retryable: false, owner: 'platform', message: 'Idempotency-Key đã dùng cho yêu cầu có nội dung khác', hint: 'Sinh khoá mới cho thao tác mới; gửi lại thì giữ nguyên cả khoá lẫn nội dung.', message_en: 'This Idempotency-Key was already used for a request with different content', hint_en: 'Generate a new key for a new action; when retrying, keep both the key and the content unchanged.' },
  CAPABILITY_MISSING: { http: 501, category: 'platform', retryable: false, owner: 'platform', message: 'Core chưa có năng lực mà module cần', hint: 'Nâng cấp Core lên bản có năng lực này, hoặc tắt module (xem /system/capabilities).', message_en: 'Core does not yet have a capability this module needs', hint_en: 'Upgrade Core to a version with this capability, or turn the module off (see /system/capabilities).' },
  MODULE_DISABLED: { http: 403, category: 'platform', retryable: false, owner: 'platform', message: 'Phân hệ chưa bật cho đơn vị', hint: 'Chủ đơn vị bật phân hệ trong cấu hình.', message_en: 'This module is not enabled for the organization', hint_en: 'The organization owner enables the module in settings.' },
  RATE_LIMITED: { http: 429, category: 'platform', retryable: true, owner: 'platform', message: 'Gọi quá nhiều lần', hint: 'Chờ theo header Retry-After rồi gửi lại, giãn nhịp gọi.', message_en: 'Too many requests', hint_en: 'Wait as long as the Retry-After header says, then retry at a slower pace.' },
  NOT_READY: { http: 503, category: 'platform', retryable: true, owner: 'platform', message: 'Hệ thống chưa sẵn sàng', hint: 'Chờ vận hành áp migration hoặc khôi phục CSDL rồi thử lại.', message_en: 'The system is not ready yet', hint_en: 'Wait for operations to apply migrations or restore the database, then try again.' },
  // [2026-11-22 11:20 AM Johnny Chu - Chu Hoàng Anh] PHASE-038 — B2 (S038-6): nginx trả mã này (docker/nginx.conf, error_page 502 503; không 504 — báo cáo chạy lâu) — thân JSON thay trang HTML
  GATEWAY_UNAVAILABLE: { http: 503, category: 'platform', retryable: true, owner: 'platform', message: 'Không kết nối được máy chủ phần mềm', hint: 'Thử lại sau ít phút. Lặp lại thì báo quản trị chạy ./scripts/lay-log.sh và gửi gói log (logs/goi-bao-loi-*.tar.gz).', message_en: 'Cannot reach the application server', hint_en: 'Try again in a few minutes. If it keeps happening, ask the administrator to run ./scripts/lay-log.sh and send the log bundle (logs/goi-bao-loi-*.tar.gz).' },
  INTERNAL_ERROR: { http: 500, category: 'server', retryable: true, owner: 'core', message: 'Lỗi hệ thống', hint: 'Thử lại sau ít phút; lặp lại thì gửi requestId cho bộ phận hỗ trợ.', message_en: 'System error', hint_en: 'Try again in a few minutes; if it keeps happening, send the requestId to support.' },
};

/**
 * Mã của giao thức MCP (trong kết quả công cụ, không phải HTTP) — bizcity_mcp@1 STD-MCP-4.
 * @bizcity-role CTR TRS
 */
// prettier-ignore
export const MCP_ERROR_CATALOG = {
  MCP_CONFIRM_INVALID: { retryable: false, message: 'Token xác nhận sai, hết hạn, đã dùng, hoặc không thuộc công cụ / người gọi này', hint: 'Gọi lại không kèm confirm_token để xem trước và xin xác nhận lại.' },
  MCP_CONFIRM_ARGS_CHANGED: { retryable: false, message: 'Tham số khác bản đã xem trước', hint: 'Gọi lại không kèm confirm_token để xem trước bản mới.' },
} as const;
/**
 * Error code returned over MCP; a key of `MCP_ERROR_CATALOG`.
 * @bizcity-role CTR TRS
 */
export type McpErrorCode = keyof typeof MCP_ERROR_CATALOG;

// [2026-12-19 01:39 AM Võ Hoàng] PHASE-008 VFER-018 — bản tiếng Anh của mã MCP để riêng: MCP_ERROR_CATALOG là `as const`, thêm trường vào đó là đổi kiểu công khai (đóng góp)
// prettier-ignore
const MCP_ERROR_EN: Record<McpErrorCode, { message_en: string; hint_en: string }> = {
  MCP_CONFIRM_INVALID: { message_en: 'The confirmation token is wrong, expired, already used, or does not belong to this tool / caller', hint_en: 'Call again without confirm_token to preview and ask for confirmation again.' },
  MCP_CONFIRM_ARGS_CHANGED: { message_en: 'The arguments differ from the previewed version', hint_en: 'Call again without confirm_token to preview the new version.' },
};

// [2026-12-19 01:39 AM Võ Hoàng] PHASE-008 VFER-018 — câu lỗi theo mã và ngôn ngữ: một chỗ cho web, MCP, tài liệu; tiếng Anh thiếu thì lùi về tiếng Việt (đóng góp)
/**
 * Default message and hint of an error code in a language: `en…` picks `message_en` / `hint_en`, falling back to Vietnamese
 * when absent (R-ERR-10); any other language gets Vietnamese. Covers `ERROR_CATALOG` and `MCP_ERROR_CATALOG`.
 * Pure lookup, no side effects. Returns `undefined` for a code in neither catalog, so the caller keeps the server's message.
 * Only for the catalog default: a custom `error.message` from the server stays as sent.
 * @bizcity-role CTR TRS
 */
export function errorText(code: string, lang?: string): { message: string; hint: string } | undefined {
  const spec = (ERROR_CATALOG as Record<string, ErrorTextSpec | undefined>)[code] ?? mcpSpec(code);
  if (!spec) return undefined;
  const en = /^en(?:-|$)/i.test(lang ?? '');
  return { message: (en && spec.message_en) || spec.message, hint: (en && spec.hint_en) || spec.hint };
}
type ErrorTextSpec = { message: string; hint: string; message_en?: string; hint_en?: string };
const mcpSpec = (code: string): ErrorTextSpec | undefined => {
  const base = (MCP_ERROR_CATALOG as Record<string, ErrorTextSpec | undefined>)[code];
  return base && { ...base, ...MCP_ERROR_EN[code as McpErrorCode] };
};

/**
 * Mã chi tiết `details.reason` của Core (BIZCITY-ERRORS-v1 §4); module khai thêm với tiền tố key module.
 * @bizcity-role CTR TRS
 */
export const ERROR_REASONS = {
  LEDGER_DIAGNOSTICS_FAILED: 'Khoá kỳ bị chặn vì tự chẩn đoán L3 có lỗi trong kỳ (R-DIAG-4)',
  LEDGER_APPEND_ONLY: 'Trigger chặn sửa / xoá sổ cái hoặc bằng chứng',
  DB_UNIQUE_VIOLATION: 'Trùng mã / khoá duy nhất',
  DB_IN_USE: 'Xoá một mã còn dữ liệu khác trỏ tới',
  DB_REFERENCE_MISSING: 'Tham chiếu tới mã chưa khai báo',
  // [2026-11-09 10:44 PM Johnny Chu - Chu Hoàng Anh] PHASE-022 — S022-21 (BIZCITY-ERRORS 1.6.0 §4c, chủ dự án duyệt): mã chi tiết theo vùng; nối chỗ ném ở PR của chủ tệp
  // Chứng từ, phiên bản
  VERSION_STALE: 'Đã có phiên bản mới hơn bản gửi lên',
  VERSION_CONTENT_MISMATCH: 'Cùng docKey và version nhưng nội dung khác bản đã ghi sổ / chờ ghi (DOCUMENT §7.3)',
  DOC_NOT_DRAFT: 'Thao tác chỉ cho phiếu nháp; phiếu đã ghi sổ hoặc đang chờ huỷ',
  // [2026-11-14 05:53 PM Johnny Chu - Chu Hoàng Anh] PHASE-036 — S036-4 (BIZCITY-ERRORS §4c): thiết lập nhanh — nạp gói mẫu
  SETUP_NOT_EMPTY: 'Đơn vị đã có dữ liệu nghiệp vụ: chỉ nạp gói mẫu vào đơn vị trắng (hoặc đã từng chạy cùng gói)',
  SETUP_RUNNING: 'Đang chạy một gói mẫu cho đơn vị này: chờ xong rồi chạy lại',
  // [2026-11-17 11:21 AM Johnny Chu - Chu Hoàng Anh] PHASE-036 — S036-7: đơn vị mẫu không gửi ra ngoài (T036-4)
  SAMPLE_TENANT: 'Công ty Mẫu (dữ liệu hư cấu) không gửi dữ liệu ra ngoài, không kết nối ứng dụng ngoài: đăng nhập đơn vị của bạn',
  // [2026-11-17 09:15 PM Johnny Chu - Chu Hoàng Anh] PHASE-036 — S036-7 B5b: bản cài đã có Công ty Mẫu
  SAMPLE_EXISTS: 'Bản cài đã có Công ty Mẫu — mở ở Thiết lập nhanh (TI15), không tạo thêm',
  DOC_CANCELLED: 'Phiếu đã huỷ',
  DOC_SOURCE_READONLY: 'Chứng từ nhận từ hệ thống khác: sửa ở nguồn rồi gửi lại',
  // [2026-11-28 11:47 PM Johnny Chu - Chu Hoàng Anh] S004-DM-3 — chủ dữ liệu theo trục (NC-008 ADR-P3): ghi vào trục không thuộc mình; đưa vào BIZCITY-ERRORS §4 ở đợt W1
  AXIS_READ_ONLY: 'Trục danh mục này là bản sao (chủ ở app khác): gửi đề xuất cho chủ, không ghi thẳng; kèm axis, owner',
  AXIS_TRANSFERRING: 'Trục danh mục đang chuyển chủ (đóng băng ghi): chờ chuyển xong hoặc huỷ chuyển; kèm axis',
  DOC_ALREADY_CONFIRMED: 'Đã xác nhận nhận tiền trước đó',
  INTAKE_ITEM_CLOSED: 'Mục bể chờ đã đóng, không sửa được',
  // Sổ cái
  LEDGER_ALREADY_REVERSED: 'Bút toán đã đảo trước đó',
  LEDGER_NO_SOURCE_EVENT: 'Bút toán không gắn sự việc gốc',
  LEDGER_HEADER_EDIT_FROM_APP: 'Lần sửa đầu bút toán đã đi qua ứng dụng, không cần xác nhận',
  // Định khoản
  POSTING_RULE_MISSING: 'Chưa có luật định khoản cho loại chứng từ',
  POSTING_CONFIG_MISSING: 'Thiếu lý do / tài khoản / nhóm hạch toán mặc định',
  POSTING_REASON_KIND: 'Lý do sai loại cho chứng từ',
  // Phân quyền (1 : 1 với mã quyết định AUTHZ-*, đổi - thành _)
  AUTHZ_PERM_UNKNOWN: 'Quyền không có trong sổ quyền',
  AUTHZ_PERM_REMOVED: 'Quyền đã bỏ',
  AUTHZ_PERM_NOT_GRANTED_YET: 'Quyền chưa được duyệt cấp',
  AUTHZ_HIGH_RISK_DELEGATION: 'Quyền rủi ro cao: khoá API / trợ lý không làm thay được',
  AUTHZ_SEPARATION: 'Người lập không tự duyệt chứng từ của mình',
  AUTHZ_DENIED_BY_RULE: 'Luật quyền cấm thao tác này',
  AUTHZ_CONDITION: 'Điều kiện của luật quyền không đạt',
  AUTHZ_NO_ALLOW: 'Không luật nào cho phép',
  AUTHZ_NO_ASSIGNMENT: 'Chưa được gán vai trò',
  AUTHZ_SCOPE_NO_LOCATION: 'Tài nguyên không có vị trí (chi nhánh / kho) để xét phạm vi',
  AUTHZ_SCOPE_NOT_USER: 'Phạm vi chỉ áp cho người dùng đăng nhập',
  AUTHZ_SCOPE_TENANT: 'Tài nguyên thuộc đơn vị khác',
  AUTHZ_USER_ONLY: 'Thao tác chỉ cho người đăng nhập, không qua khoá API',
  AUTHZ_OWN_DOCUMENT_ONLY: 'Chỉ thao tác trên phiếu do mình lập',
  AUTHZ_SELF_ASSIGN: 'Không tự gán / thu hồi vai trò của chính mình',
  AUTHZ_ROLE_EXCEEDS_GRANTOR: 'Vai trò có quyền người gán không có',
  AUTHZ_LAST_OWNER: 'Phải còn ít nhất một chủ sở hữu đang hoạt động',
  // [2026-12-05 12:22 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — Đăng nhập / phiên / người dùng (BIZCITY-ERRORS 1.3.0 §4d, bizcity_users@1 1.2.0). Cửa công khai không lộ tài khoản có hay không.
  AUTH_INVALID_CREDENTIALS: 'Email / mật khẩu sai, đơn vị không có, chưa đặt mật khẩu — một câu cho mọi trường hợp',
  AUTH_ACCOUNT_DISABLED: 'Đúng mật khẩu nhưng tài khoản đã khoá hoặc đang chờ duyệt',
  AUTH_TEMPORARILY_LOCKED: 'Tạm khoá do sai mật khẩu liên tiếp; kèm retryAfter (giây) + header Retry-After',
  AUTH_THROTTLED: 'Vượt bộ hãm theo IP / theo email; kèm retryAfter + header Retry-After',
  AUTH_SESSION_REVOKED: 'Phiên / vé làm mới không có, hết hạn hoặc đã thu hồi',
  AUTH_REFRESH_REUSED: 'Vé làm mới đã xoay bị dùng lại ⇒ cả họ phiên đã bị thu hồi',
  AUTH_TOKEN_INVALID: 'Mã mời / đặt lại / xác nhận sai, hết hạn, đã dùng, bị huỷ hoặc sai loại',
  AUTH_PASSWORD_WEAK: 'Mật khẩu mới không đạt chính sách; kèm rule',
  AUTH_PASSWORD_CHANGE_REQUIRED: 'Đang dùng mật khẩu tạm: chỉ được gọi me, đổi mật khẩu, đăng xuất',
  AUTH_STEP_UP_REQUIRED: 'Cần nhập lại mật khẩu (trong 10 phút) trước việc rủi ro cao',
  AUTH_SIGNUP_DISABLED: 'Đơn vị tắt tự đăng ký',
  USER_EMAIL_TAKEN: 'Email đã có trong đơn vị; kèm status của dòng cũ',
  EMAIL_CHANNEL_MISSING: 'Đơn vị chưa cấu hình bộ gửi email',
  // Thư viện
  LIBRARY_BLOCKED: 'Mục thư viện chặn giá trị (details.code = LIB-…)',
  LIBRARY_DISABLED: 'Đơn vị đã tắt thư viện',
  LIBRARY_PROPOSAL_STATE: 'Phiếu đề xuất thư viện không chuyển được từ trạng thái hiện tại',
  // Chính sách
  POLICY_VERSION_GAP: 'Bản chính sách không nối tiếp bản trước',
  POLICY_VERSION_CLOSED: 'Bản chính sách trước đã đóng hiệu lực',
  POLICY_RETIRED: 'Chính sách đã ngừng, dùng mã mới',
  POLICY_BACKDATED: 'Ngày áp sớm hơn bản trước (không viết lại quá khứ)',
  POLICY_REVIEW_NOT_OPEN: 'Sự việc không có phát hiện chính sách cần xem',
  // [2026-11-10 04:10 PM Võ Hoàng] POS-W1 — module pos: họ mã POS_* của module pos (R-ERR-6, R-ERR-11; BIZCITY-ERRORS 1.7.0-draft §4c, đề xuất P-MP-5, đóng góp)
  // Máy bán POS (modules/pos)
  POS_NOT_SUPPORTED_YET: 'Máy chủ POS chưa nhận loại đơn / dòng / thanh toán này ở đợt hiện tại (khuyến mại, quà, QR, ghi nợ, bill Z); kèm field, billZ',
  POS_UNKNOWN_SKU: 'Mã hàng không có (hoặc ngừng bán) trong danh mục kế toán; items: [{ sku }]',
  POS_TAX_NOT_DECLARED: 'Mặt hàng chưa khai mã thuế đầu ra; items: [{ sku }]',
  POS_PRICE_CHANGED: 'Giá / tổng máy bán tính khác máy chủ (hàng Nội bộ phải 0đ); kèm clientTotal, total hoặc items',
  POS_DISCOUNT_TOO_LARGE: 'Tiền giảm tay lớn hơn thành tiền dòng',
  POS_CASH_INSUFFICIENT: 'Tiền khách đưa ít hơn số phải thu',
  POS_NO_CASH_METHOD: 'Danh mục hình thức thanh toán chưa có tiền mặt',
  POS_UNKNOWN_METHOD: 'Hình thức thanh toán không có trong danh mục',
  POS_DUPLICATE_METHOD: 'Một hình thức thanh toán lặp lại trong chia tiền',
  POS_SPLIT_MISMATCH: 'Các phần chia tiền cộng không bằng tổng đơn',
  POS_UNKNOWN_CUSTOMER: 'Mã khách không có trong danh mục',
  POS_BAD_PHONE: 'SĐT khách mới sai khuôn',
  POS_MISSING_NAME: 'Khách mới thiếu tên',
  POS_UNKNOWN_BRANCH: 'Chi nhánh máy gửi không có trong danh mục / đơn vị chưa khai chi nhánh',
  POS_BRANCH_REQUIRED: 'Đơn vị nhiều chi nhánh mà máy không gửi branchCode / mã phiếu có ở nhiều chi nhánh',
  POS_ORDER_ID_REUSED: 'Cùng id đơn đã nhận với nội dung khác (máy phải tạo đơn mới)',
  POS_CODE_TAKEN: 'Mã phiếu / id đơn vừa được máy khác dùng đồng thời (gửi lại)',
  // [2026-11-11 03:30 PM Võ Hoàng] POS-W2 — họ mã POS_* đợt W2 — hoàn / đổi / huỷ (BIZCITY-ERRORS 1.8.0-draft §4c, phiếu NT-BH-005, đóng góp)
  POS_RETURN_QTY: 'Trả quá số còn trả được của dòng, hoặc dòng không có trong đơn gốc',
  // [2026-11-18 10:00 PM Võ Hoàng] NGHIEM-THU — NT-BH-030: quá hạn cần yêu cầu trả quá hạn đã duyệt (approvalId); khác cửa hàng chỉ chặn khi khác / chưa khai MST chi nhánh (BIZCITY-ERRORS 1.19.0-draft, đóng góp)
  POS_RETURN_EXPIRED: 'Quá hạn trả (hạn của cửa hàng nhận, mặc định 3 ngày theo ngày bán) mà không kèm yêu cầu trả quá hạn đã duyệt (approvalId); kèm deadline',
  POS_RETURN_OTHER_SHOP: 'Đơn gốc của cửa hàng khác mà hai cửa hàng khác MST chi nhánh hoặc chưa khai MST; kèm orderBranch, cause (TAX_CODE_DIFFERENT / TAX_CODE_MISSING)',
  POS_ORDER_NOT_RETURNABLE: 'Đơn gốc chưa hoàn tất / đã huỷ: không trả hàng',
  POS_RETURN_REASON: 'Thiếu lý do trả hàng',
  POS_REFUND_METHOD: 'Hình thức trả tiền khách không phải tiền mặt / chuyển khoản (đối trừ chỉ trong đổi hàng)',
  POS_GIFT_REQUIRED: 'Trả hàng chính mà không trả kèm phần quà vượt suất; kèm gifts',
  POS_EXCHANGE_LOWER: 'Đổi hàng: đơn mới thấp hơn giá trị hàng trả; kèm credit, total',
  POS_EXCHANGE_CUSTOMER: 'Đổi hàng: khách của đơn mới khác khách của đơn gốc',
  POS_CANCEL_COMPLETED: 'Đơn đã thu tiền xong không huỷ được — lập phiếu trả hàng',
  POS_RETURN_ID_REUSED: 'Cùng id phiếu trả đã nhận với nội dung khác (máy phải lập phiếu mới)',
  // [2026-11-12 04:00 PM Võ Hoàng] POS-W3 — họ mã ca bán của module pos (BIZCITY-ERRORS 1.9.0-draft §4c, phiếu NT-BH-007, đóng góp)
  POS_SHIFT_ALREADY_OPEN: 'Chi nhánh đang có ca mở — không mở ca thứ hai',
  POS_SHIFT_CLOSED: 'Ca đã chốt — không chốt lại',
  POS_SHIFT_BLOCKED: 'Còn việc dở (đơn chờ trả tiền…) — chốt bất chấp phải ghi lý do',
  // [2026-11-12 08:20 PM Võ Hoàng] POS-QR — họ mã QR / ca bắt buộc của module pos (BIZCITY-ERRORS 1.10.0-draft §4c, phiếu NT-BH-009, NT-BH-011, đóng góp)
  POS_QR_EXPIRED: 'Sau ngày bán của đơn — không gia hạn mã QR, không xác nhận tay',
  POS_PAYMENT_MISMATCH: 'Số tiền báo về khác phần QR của đơn',
  POS_ORDER_CANCELLED: 'Đơn đã huỷ — không nhận tiền về / không lập hoá đơn',
  POS_SHIFT_REQUIRED: 'Chưa mở ca — Cài đặt bán hàng bắt buộc mở ca trước khi bán',
  // [2026-11-12 09:55 PM Võ Hoàng] POS-KM — mã khuyến mại của module pos (BIZCITY-ERRORS 1.11.0-draft §4c, phiếu NT-BH-003, đóng góp)
  POS_GIFT_WITHOUT_POLICY: 'Dòng quà / dòng giảm theo chương trình không nêu chương trình (policyRef); items: [{ lineId, sku }]',
  // [2026-11-16 06:00 PM Võ Hoàng] NGHIEM-THU — NT-BH-021 chặn bán quá tồn (BIZCITY-ERRORS 1.12.0-draft §4c, đóng góp)
  POS_STOCK_SHORT: 'Bán quá tồn của cửa hàng (máy bán chặn cứng, cộng theo mã, ĐVT nhỏ nhất); items: [{ sku, need, have }]',
  // [2026-11-17 Võ Hoàng] NGHIEM-THU — NT-BH-022 máy bán bán đúng bảng giá (BIZCITY-ERRORS 1.13.0-draft §4c, đóng góp)
  POS_MANUAL_DISCOUNT: 'Thu ngân không giảm tay (chỉ giảm theo chương trình khuyến mại); items: [{ lineId, sku }]',
  POS_NO_PRICE: 'Mã × ĐVT chưa có giá ở bảng giá cửa hàng — báo kế toán khai giá; items: [{ sku, unit }]',
  PHIEU_BAN_STOCK_SHORT: 'Phiếu bán nhập tay xuất quá tồn của kho trên phiếu khi bật công tắc chặn (BH17); items: [{ sku, need, have }]',
  // [2026-11-27 kiennt] NGHIEM-THU — NT-KHO-003 chặn xuất âm ở phiếu chuyển kho KHO01 (BIZCITY-ERRORS 1.12.0-draft bổ sung §4c, đóng góp)
  KHO_STOCK_SHORT: 'Phiếu chuyển kho (KHO01) xuất quá tồn kho xuất tại ngày phiếu khi bizcity.kho.negative_stock = block; items: [{ sku, need, have }]',
  // [2026-11-17 01:10 PM Võ Hoàng] NGHIEM-THU — NT-BH-023 đơn đặt hàng (BIZCITY-ERRORS 1.14.0-draft §4c, đóng góp)
  PHIEU_BAN_ORDER_EXPIRED: 'Đơn đặt hàng nháp (báo giá) đã hết hạn hiệu lực — gia hạn hoặc lập đơn mới; kèm validUntil',
  PHIEU_BAN_NO_HOLD_WAREHOUSE: 'Cửa hàng chưa có kho KCB (hàng chờ bán) để giữ hàng cho đơn đặt hàng; kèm branchCode',
  PHIEU_BAN_OVER_REMAINING: 'Giao đơn đặt hàng vượt số còn lại của dòng; items: [{ lineKey, sku, qty, remaining }]',
  PHIEU_BAN_ORDER_STATE: 'Trạng thái đơn đặt hàng không cho thao tác này (vd huỷ đơn đã giao một phần, giao đơn chưa gửi); kèm status',
  // [2026-11-18 10:00 AM Võ Hoàng] NGHIEM-THU — NT-BH-024 trả lại hàng bán đợt 2 (BIZCITY-ERRORS 1.15.0-draft §4c, đóng góp)
  POS_RETURN_TAX_INVOICE: 'Đơn có người mua hoá đơn kèm MST (coi là đã xuất hoá đơn): máy bán không trả / đổi — kế toán lập phiếu trả BH11 kèm hoá đơn điều chỉnh; kèm taxCode',
  POS_RETURN_LOYALTY_GIFT: 'Dòng quà đổi bằng điểm (giftKey lp:…) không trả được; kèm lineId, sku',
  POS_RETURN_NO_BAD_WAREHOUSE: 'Trả hàng lỗi / hết hạn mà cửa hàng chưa khai kho KTL (hàng trả lại) ở BH17 hoặc kho đã khai không dùng được; kèm branchCode',
  POS_RETURN_CONDITION: 'Cùng một dòng đơn gửi hai tình trạng (nguyên vẹn / lỗi) trên một phiếu trả — phần lỗi lập phiếu riêng; kèm lineId',
  // [2026-11-18 03:00 PM Võ Hoàng] NGHIEM-THU — NT-BH-025 CTKM duyệt, hạn mức lượt (BIZCITY-ERRORS 1.16.0-draft §4c, đóng góp)
  POS_PROMO_QUOTA: 'Chương trình khuyến mại hết lượt (số đơn) ở cửa hàng — không nhận đơn còn áp chương trình đó; items: [{ key, quota, used }]',
  PHIEU_BAN_PROMO_QUOTA: 'Phiếu bán nhập tay áp chương trình khuyến mại đã hết lượt ở cửa hàng (đếm chung với máy bán); items: [{ key, quota, used }]',
  POS_PROMO_DRAFT_STATE: 'Trạng thái bản nháp khuyến mại không cho thao tác này (sửa nháp đã duyệt / đã phát hành, mã đã có nháp đang mở); kèm status',
  // [2026-11-18 03:00 PM Võ Hoàng] NGHIEM-THU — NT-BH-026 voucher 3 loại (BIZCITY-ERRORS 1.17.0-draft §4c, đóng góp)
  VOUCHER_NOT_FOUND: 'Không có mã voucher (module voucher); kèm items: [{ code, reason, message }]',
  VOUCHER_NOT_OWNER: 'Mã voucher không thuộc khách của đơn / phiếu (voucher gắn SĐT khách, chỉ khách đó dùng); kèm items',
  VOUCHER_USED: 'Mã voucher đã dùng ở đơn / phiếu khác (dùng một lần); kèm items: [{ code, usedIn: { source, refCode, branch, date } }]',
  VOUCHER_REVOKED: 'Mã voucher đã thu hồi (trả hàng đơn gốc, thu hồi tay) hoặc đợt phát đã ngừng; kèm items',
  VOUCHER_EXPIRED: 'Mã voucher ngoài thời hạn dùng (chưa tới ngày / đã hết hạn); kèm items',
  VOUCHER_MIN_ORDER: 'Đơn chưa đủ đơn tối thiểu của voucher (tổng sau khuyến mại, trước voucher); kèm items',
  VOUCHER_NOT_APPLICABLE: 'Voucher lần mua sau sản phẩm / nhãn mà giỏ không có sản phẩm / nhãn áp dụng; kèm items',
  VOUCHER_NO_ROOM: 'Đơn / phiếu không còn tiền phải trả để voucher trừ (tổng trừ không vượt số phải trả) — bỏ bớt voucher; kèm code',
  VOUCHER_NEED_CUSTOMER: 'Đơn / phiếu dùng voucher mà chưa chọn khách (voucher luôn gắn khách)',
  VOUCHER_UNAVAILABLE: 'Đơn / phiếu có mã voucher mà module voucher chưa bật hoặc người bán thiếu quyền voucher:use',
  VOUCHER_PAYMENT_METHOD: 'Voucher hãng: hình thức thanh toán của đợt phát không có / ngừng dùng (kế toán khai tài khoản phải thu hãng ở hình thức); kèm method',
  VOUCHER_CAMPAIGN_STATE: 'Thao tác sai trạng thái đợt phát / mã voucher (mã đợt đã có, đổi điều kiện đợt đã phát mã, phát mã đợt đã ngừng / hết hạn, thu hồi mã đã dùng); kèm status',
  // [2026-11-18 10:00 AM Võ Hoàng] NGHIEM-THU — NT-BH-028 quà trừ kho khuyến mại (BIZCITY-ERRORS 1.18.0-draft §4c, đóng góp)
  POS_GIFT_WAREHOUSE: 'Đơn / phiếu bán có dòng quà mà kho quà khai cho cửa hàng (bizcity.pos.gift_warehouses, BH17) không dùng được: không thuộc cửa hàng, ngừng dùng, không phải kho khuyến mại KKM, trùng kho bán; kèm branchCode',
  POS_GIFT_STOCK_SHORT: 'Máy bán: hết quà ở kho quà (KKM) của cửa hàng — hết quà thì không tặng; hàng bán vẫn kiểm riêng ở kho bán; items: [{ sku, need, have, warehouse, gift }]',
  // [2026-11-18 10:00 PM Võ Hoàng] NGHIEM-THU — NT-BH-030 trả hàng đợt 3: yêu cầu trả quá hạn (BIZCITY-ERRORS 1.19.0-draft §4c, đóng góp)
  POS_RETURN_APPROVAL_STATE: 'Yêu cầu trả quá hạn không ở trạng thái cho thao tác này: chưa duyệt, bị từ chối (kèm rejectReason), đã dùng, đơn còn trong hạn, đã có yêu cầu đang mở; kèm status, approvalId',
  POS_RETURN_APPROVAL_MISMATCH: 'Phiếu trả quá hạn khác nội dung yêu cầu đã duyệt (khác đơn, cửa hàng nhận, dòng, số lượng, tình trạng); kèm approvalId, approved',
  // [2026-11-18 11:00 PM Võ Hoàng] NGHIEM-THU — NT-BH-031 kênh bán hàng (BIZCITY-ERRORS 1.20.0-draft §4c, đóng góp)
  POS_SALE_SOURCE: 'Đơn máy bán / phiếu bán BH10 mang mã kênh bán không có trong danh mục Kênh bán hàng hoặc kênh đã ngừng dùng; kèm saleSource, cause (unknown / inactive)',
  POS_SALE_SOURCE_EXISTS: 'Thêm / sửa kênh bán hàng trùng mã hoặc tên kênh đã có (kênh đã ngừng thì dùng lại, không thêm mới); kèm field',
  // [2026-11-18 11:30 PM Võ Hoàng] NGHIEM-THU — NT-BH-032 giao hàng đơn đặt hàng + copy đơn (BIZCITY-ERRORS 1.21.0-draft §4c, đóng góp)
  PHIEU_BAN_NO_SHIP_WAREHOUSE: 'Cửa hàng chưa khai kho KHG (hàng gửi bán) nhận hàng đang giao của đơn đặt hàng (bizcity.phieu_ban.ship_warehouses, BH17) hoặc kho khai không dùng được; kèm branchCode',
  PHIEU_BAN_NO_SHIP_FEE_ITEM: 'Chuyến giao có phí ship mà chưa khai mã dịch vụ phí ship (bizcity.phieu_ban.ship_fee_sku, BH17) hoặc mã không có / ngừng / không bán; kèm fee hoặc sku',
  PHIEU_BAN_NO_COD_METHOD: 'Chuyến giao có tiền COD mà hãng chưa có hình thức thanh toán "COD — <hãng>" (bizcity.phieu_ban.cod_methods, BH17); kèm carrier',
  PHIEU_BAN_SHIPMENT_STATE: 'Trạng thái chuyến giao không cho thao tác (sai bước Chờ lấy → Đang giao → Đã giao | Hoàn; sửa số lượng phiếu bán của chuyến); kèm status',
  PHIEU_BAN_COPY_SOURCE: 'Copy đơn: không có đơn / phiếu / đơn máy bán gốc, phiếu BH10 chưa duyệt, đơn máy bán chưa hoàn tất, không có dòng hàng; kèm status khi có',
  // [2026-11-19 03:30 PM Võ Hoàng] NGHIEM-THU — NT-BH-034 người mua hoá đơn tại quầy (BIZCITY-ERRORS 1.22.0-draft §4c, đóng góp)
  POS_INVOICE_BUYER: 'Người mua hoá đơn điện tử của đơn máy bán thiếu / sai (luật như POS cũ): có MST thì tên người mua không phải "Khách lẻ" và phải có địa chỉ; CCCD 12 số phải có email; email phải đúng định dạng; kèm field (name / address / email / taxCode)',
  // [2026-11-23 10:30 AM Johnny Chu - Chu Hoàng Anh] OKT-SET-1 — ADR-0037 khoá cài đặt open-pos (BIZCITY-ERRORS 1.23.0-draft §4c)
  BLOG_UNKNOWN: 'Khoá cài đặt open-pos mang X-OKT-Blog của blog chưa đăng ký với khoá (ADR-0037); kèm blogId',
  BLOG_NOT_LINKED: 'Blog đã đăng ký nhưng chưa được nối vào sổ nào (chờ mã nối) hoặc đã thu hồi (ADR-0037) — bridge xếp hàng, không mất đơn; kèm blogId, status',
  BLOG_REQUIRED: 'Khoá cài đặt open-pos không mang X-OKT-Blog chỉ gọi được route của bản cài (ADR-0037 §4)',
  POS_LINK_CODE_INVALID: 'Mã nối cửa hàng open-pos sai khuôn, không có, đã dùng, đã hết hạn hoặc khoá cài đặt đã thu hồi (ADR-0037)',
  TENANT_ALREADY_LINKED: 'Sổ đang đứng đã nối một cửa hàng open-pos khác — mỗi cửa hàng một sổ (ADR-0037, luật tối thượng P-0)',
  // [2026-11-25 11:32 PM Võ Hoàng] FLOW — platform.secrets (BIZCITY-SECRETS-v1 §6): mã chi tiết của bí mật mã hoá theo đơn vị; dòng bảng BIZCITY-ERRORS §4c nhờ người giữ tệp thêm (đóng góp)
  SECRETS_KEY_MISSING: 'Bản cài chưa đặt khoá gốc BIZCITY_SECRETS_KEY: chưa lưu / đọc được bí mật (phần còn lại chạy bình thường)',
  SECRETS_KEY_INVALID: 'Khoá gốc bí mật sai khuôn: cần hex hoặc base64 giải ra ít nhất 32 byte',
  SECRETS_KEY_MISMATCH: 'Khoá gốc BIZCITY_SECRETS_KEY khác khoá đã mã bí mật của đơn vị (đổi khoá mà chưa chạy scripts/doi-khoa-bi-mat.mjs)',
  SECRETS_KEY_CREATE: 'Không tạo được khoá dữ liệu bí mật của đơn vị (ghi đồng thời) — thử lại',
  SECRETS_CORRUPT: 'Bản mã bí mật bị sửa hoặc chép từ dòng khác nên không giải được — nhập lại bí mật',
  // [2026-11-30 08:58 PM Johnny Chu - Chu Hoàng Anh] S002-4c — lý do của điểm nhận giữa các bản cài (bizcity_sync@1 0.1 §6), tiền tố SYNC_ (R-ERR-6)
  SYNC_ENVELOPE_INVALID: 'Phong bì gửi sang không đúng bizcity_sync@1 (thiếu / sai trường) — sửa ở bản cài gửi; kèm field',
  SYNC_SCHEMA_UNSUPPORTED: 'Bản cài nhận chưa hiểu loại sự kiện / phiên bản này — nâng bản cài nhận hoặc gửi phiên bản cũ',
  SYNC_TOO_LARGE: 'Gói gửi sang vượt trần kích thước của điểm nhận — chia nhỏ hoặc gửi tham chiếu chứng từ',
  SYNC_SIGNATURE_INVALID: 'Chữ ký giữa hai bản cài không khớp (sai khoá hoặc nội dung bị sửa trên đường) — kiểm khoá ghép cặp',
  SYNC_SIGNATURE_EXPIRED: 'Chữ ký quá cửa sổ thời gian (lệch đồng hồ hoặc gửi lại gói cũ) — chỉnh giờ máy gửi',
  SYNC_KEY_REVOKED: 'Khoá ghép cặp đã bị thu hồi — cấp khoá mới cho cặp bản cài',
  SYNC_PEER_NOT_ALLOWED: 'Bản cài gửi chưa được phép gửi loại sự kiện này tới bản cài nhận — ghép cặp / cấp quyền trước',
  SYNC_TARGET_UNKNOWN: 'Bản cài hoặc đơn vị đích không có ở điểm nhận này — kiểm danh bạ kết nối',
  SYNC_CONTENT_MISMATCH: 'Cùng mã gói nhưng nội dung khác bản đã nhận — gói mới đã vào cách ly, bản cũ giữ nguyên; bên gửi phải gửi mã mới',
  SYNC_BUSY: 'Điểm nhận đang quá tải — chờ theo Retry-After rồi gửi lại',
  // [2026-11-30 10:05 PM Johnny Chu - Chu Hoàng Anh] S002-4e phần 2 — hộp thư kết nối
  SYNC_NOT_RETRYABLE: 'Gói không ở trạng thái thử lại được: gói đến phải đang lỗi xử lý; gói đi phải hết lượt vì lỗi tạm — lỗi vĩnh viễn sửa ở nguồn',
  SYNC_NOT_QUARANTINED: 'Gói không ở cách ly nên không mở lại được',
} as const;
/**
 * Machine-readable reason attached to an error; a key of `ERROR_REASONS`.
 * @bizcity-role CTR TRS
 */
export type ErrorReason = keyof typeof ERROR_REASONS;

// [2026-11-10 10:30 AM Johnny Chu - Chu Hoàng Anh] PHASE-022 — S022-17 (RV-R1-06, chữ chốt BIZCITY-ERRORS-v1 §4b, 1.4.0-draft): ngữ cảnh chuẩn + phương án khắc phục của lỗi Kernel
/**
 * Bước của đường ghi sổ nơi lỗi xảy ra (`details.context.step`).
 * @bizcity-role CTR TRS
 */
export const ERROR_STEPS = ['intake', 'posting-rules', 'ledger-validate', 'ledger-insert', 'period-check', 'db-trigger'] as const;
/**
 * Step of the posting path where an error happened; one of `ERROR_STEPS`.
 * @bizcity-role CTR TRS
 */
export type ErrorStep = (typeof ERROR_STEPS)[number];

/**
 * Khoá được phép của `details.context` (mọi khoá tuỳ chọn; không SQL, tên bảng, đường dẫn, dữ liệu cá nhân — R-ERR-3).
 * @bizcity-role CTR TRS
 */
export const ERROR_CONTEXT_KEYS = ['docKey', 'docType', 'docNo', 'eventId', 'version', 'entryNo', 'period', 'branchCode', 'postingDate', 'step'] as const;
/**
 * Allowed key of `details.context` in an error; one of `ERROR_CONTEXT_KEYS`.
 * @bizcity-role CTR TRS
 */
export type ErrorContextKey = (typeof ERROR_CONTEXT_KEYS)[number];
/**
 * Standard context of an error (document key, type and number, event, version, entry, period, branch, posting date, step), with no SQL or personal data.
 * @bizcity-role CTR TRS
 */
export interface ErrorContext {
  docKey?: string;
  docType?: string;
  docNo?: string;
  eventId?: string;
  version?: number;
  entryNo?: string;
  /** Kỳ kế toán dạng `YYYY-MM`. */
  period?: string;
  branchCode?: string;
  postingDate?: string;
  step?: ErrorStep;
}

/**
 * Khoá bị khoá của `PERIOD_LOCKED.details.scope`.
 * @bizcity-role CTR TRS
 */
export type PeriodLockScope = 'period' | 'branch' | 'doc-type';

/**
 * Phương án khắc phục theo `reason` (thắng) hoặc `code` — một nguồn cho mọi nơi trả lỗi (§4b mục 2). Màn dẫn tới là SCREENS (SC-FIX-1).
 * Không chứa lệnh sửa dữ liệu (R-FIX-2).
 * @bizcity-role CTR TRS
 */
// [2026-11-29 10:55 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 phần 2b-1 — mục của sổ kế toán (UNBALANCED_ENTRY, PERIOD_LOCKED, POSTING_FAILED, LEDGER_APPEND_ONLY) do gói kế toán đăng ký (registerErrorRemedies).
export const ERROR_REMEDY: Partial<Record<ErrorCode | ErrorReason, Remedy>> = {};
/**
 * Gói nội dung đăng ký phương án khắc phục + nhãn vai + vai bước dừng ghi sổ vào lõi (một lần lúc nạp).
 * @bizcity-role TRS
 */
export const registerErrorRemedies = (d: { roles?: Record<string, string>; remedies?: Partial<Record<ErrorCode | ErrorReason, Remedy>>; stopTheLineRole?: string }): void =>
  registerRemedyData({ ...d, remedies: d.remedies as Record<string, Remedy> | undefined }, ERROR_REMEDY as Record<string, Remedy>);
