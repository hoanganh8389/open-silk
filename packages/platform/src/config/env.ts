// @bizcity-layer P bizcity.config
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-10-29 10:24 PM Johnny Chu - Chu Hoàng Anh] INIT — khởi tạo Bizcity Core Framework: sổ cái chỉ thêm, cửa nạp sự việc, CANON, hợp đồng, bộ kiểm chuẩn.
// [2026-10-30 09:58 AM Johnny Chu - Chu Hoàng Anh] PHASE-002 — nhãn lớp @bizcity-layer, đồ thị phụ thuộc mốc, bản nháp API module-sdk.
// [2026-10-30 12:10 PM Johnny Chu - Chu Hoàng Anh] ADR-0007 — chuẩn hoá mã lỗi, quan sát, bộ giám sát, cài nhanh, kiến trúc, đóng góp.
// [2026-10-30 09:23 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 — cô lập đơn vị bằng RLS.
// [2026-11-01 04:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-010 — dời từ apps/api/src/config/env.ts sang packages/platform (@bizcity/platform, D010-7 chặng 2); import tương đối viết lại theo chỗ mới
/**
 * Cấu hình đọc từ biến môi trường, kiểm tra một lần lúc khởi động.
 * Thiếu biến bắt buộc → dừng ngay với thông báo rõ, thay vì lỗi mơ hồ lúc chạy.
 */
import { z } from 'zod';

// [2026-11-25 08:55 PM Võ Hoàng] FLOW — platform.secrets: khoá gốc BIZCITY_SECRETS_KEY (BIZCITY-SECRETS-v1 §4) — hex hoặc base64, giải ra ≥ 32 byte (đóng góp)
/**
 * Giải khoá gốc của bí mật (BIZCITY_SECRETS_KEY): hex (chỉ 0-9a-f, độ dài chẵn) hoặc base64 / base64url. Trả null khi sai khuôn
 * hoặc ngắn hơn 32 byte. Không bao giờ đưa giá trị khoá vào thông báo lỗi.
 * @bizcity-role FND GRD
 */
export function decodeSecretsKey(raw: string): Buffer | null {
  const s = raw.trim();
  if (/^[0-9a-fA-F]+$/.test(s) && s.length % 2 === 0 && s.length >= 64) return Buffer.from(s, 'hex');
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(s)) return null;
  const buf = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  return buf.length >= 32 ? buf : null;
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4100),
  /**
   * Tự áp migration khi API khởi động. Mặc định bật (chạy dev trên máy cho tiện); Docker đặt 0 — job db-migrate lo,
   * API chỉ kiểm: còn migration chưa áp thì không khởi động.
   */
  AUTO_MIGRATE: z.enum(['0', '1']).default('1'),
  /** Phân hệ chạy trong tiến trình này (src/phan-he.ts): '*' = tất cả; vd 'mua-hang,kho'. Lõi luôn bật. */
  ENABLED_MODULES: z.string().default('*'),
  // [2026-11-02 04:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-011 — 3.13: BIZCITY_DEV_MODULES — máy dev bỏ kiểm hash module (cấm ở bản thật)
  /**
   * Máy dev: nạp module dù hash thư mục lệch registry (sửa mã khi dev). Bản thật (NODE_ENV=production) cấm — dừng khởi động.
   * Ngoài bản thật, hash lệch vốn chỉ cảnh báo; biến này chủ yếu để chạy bản dựng production trên máy dev.
   */
  BIZCITY_DEV_MODULES: z.enum(['true', 'false', '']).default('').transform((v) => v === 'true'),
  // [2026-11-02 09:33 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W1: thư mục module SDK (mặc định <gốc repo>/modules)
  /** Thư mục chứa module viết bằng @bizcity/module-sdk (mỗi module một thư mục <key>/ có bizcity.module.json). Mặc định <gốc repo>/modules. */
  BIZCITY_MODULES_DIR: z.string().optional(),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().url().default('postgres://ketoan:ketoan@localhost:5434/ketoan'),
  /** Chuyển sang vai trò này sau khi kết nối (SET ROLE) — chạy test / CI dưới vai trò không superuser để RLS có hiệu lực (PHASE-007). Bản thật: kết nối thẳng bằng DB_APP_USER. */
  DB_SET_ROLE: z.string().regex(/^[a-z_][a-z0-9_]*$/, 'Tên vai trò CSDL không hợp lệ').optional(),
  /** Khoá ký phiên đăng nhập. Bắt buộc đổi ở môi trường thật. */
  JWT_SECRET: z.string().min(16).default('dev-secret-change-me-please-32chars'),
  JWT_TTL_HOURS: z.coerce.number().int().positive().default(12),
  /** Danh sách nguồn được gọi API từ trình duyệt, phân cách bằng dấu phẩy. */
  CORS_ORIGINS: z.string().default('http://localhost:4180'),
  /** Danh sách add-in bật, phân cách bằng dấu phẩy. "*" = tất cả add-in có sẵn. */
  ADDINS: z.string().default('*'),
  // [2026-11-29 01:29 AM Johnny Chu - Chu Hoàng Anh] S004-W2-4c (B-9, R-CORE-8): BOOK_MODE (sổ nội bộ / sổ thuế) là cấu hình của open-ketoan — app khai bằng extendEnv(), không ở lược đồ lõi.
  /** Nhãn môi trường hiện thành dải trên đầu giao diện (vd. "BẢN TEST") để không nhầm với bản thật. Trống = không hiện. */
  ENV_LABEL: z.string().default(''),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  // [2026-11-21 03:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-038 — B1 (S038-2): thư mục nhật ký lỗi cố định + mức ghi tệp (core/logger.ts đọc thẳng process.env — khai ở đây để kiểm và để tài liệu hoá)
  /** Thư mục nhật ký lỗi (Docker: /app/logs, gắn ra <thư mục cài>/logs). Trống = không ghi tệp (dev, test) — PHASE-038. */
  LOG_DIR: z.string().default(''),
  /** Mức thấp nhất chép vào logs/api-loi.log (D038-3: warn). stdout vẫn theo LOG_LEVEL. */
  LOG_FILE_LEVEL: z.enum(['fatal', 'error', 'warn', 'info']).default('warn'),
  /** GET /metrics (Prometheus, docs/ops/OBSERVABILITY.md §3): đặt thì phải gửi Authorization: Bearer <token>. Trống = mở trong mạng nội bộ (nginx không chuyển /metrics ra ngoài). */
  METRICS_TOKEN: z.string().default(''),
  // [2026-11-01 04:13 PM Johnny Chu - Chu Hoàng Anh] ADR-0010 — OpenTelemetry từ lõi (PHASE-018 W5): span ở khớp nối Platform + cổng Kernel, lọc thuộc tính, traceparent qua outbox
  /**
   * Trace OpenTelemetry (ADR-0010, core/tracing.ts). Trống = vẫn sinh traceId cho log / phản hồi lỗi / bằng chứng, KHÔNG gửi đi đâu.
   * Đặt (vd http://otel-collector:4318) = gửi OTLP/HTTP tới Collector (đường /v1/traces tự thêm). Tên biến theo chuẩn OpenTelemetry.
   */
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().default(''),
  /** 'true' = tắt hẳn SDK (API no-op): không traceId, không span. */
  OTEL_SDK_DISABLED: z.enum(['true', 'false', '']).default(''),
  OTEL_SERVICE_NAME: z.string().default('bizcity-core-api'),
  // [2026-11-29 02:49 PM Johnny Chu - Chu Hoàng Anh] S006-I1-1 — Bàn soi (ADR-0006): mặc định tắt; 'dev' bị cấm ở bản thật
  /**
   * Bàn soi (PHASE-006): soi yêu cầu trong tiến trình — cây span + câu SQL theo nơi gọi. 'off' = tắt. Trống / không đặt = tự: 'dev' khi NODE_ENV=development, tắt khi test / production.
   * 'dev' = thu mọi yêu cầu, giữ câu SQL đã chuẩn hoá (không giá trị) + nơi gọi, chỉ trong bộ nhớ. Cấm khi NODE_ENV=production.
   * 'sampled' = cho bản thật: không thu gì cho tới khi người vận hành đặt cờ có hạn giờ (core.inspect.sample); khi có cờ thì thu
   * theo tỷ lệ, KHÔNG giữ câu, KHÔNG lấy nơi gọi (chỉ dấu vân + loại + bảng + thời gian).
   */
  // [2026-11-29 09:30 PM Johnny Chu - Chu Hoàng Anh] S006-I6-1 — thêm 'sampled' (ADR-0006 sửa đổi 1)
  // [2026-12-08 11:47 PM Johnny Chu - Chu Hoàng Anh] S006-I5-4 — chủ chốt: Bàn soi BẬT MẶC ĐỊNH cho mọi app trên máy phát triển. Trống / không đặt = tự:
  //   NODE_ENV=development ⇒ 'dev'; test / production ⇒ tắt. Muốn tắt trên máy dev: INSPECTOR=off. Giải ở resolveInspectorMode (loadEnv).
  INSPECTOR: z.enum(['', 'off', 'dev', 'sampled']).default(''),
  // [2026-12-01 08:50 PM Johnny Chu - Chu Hoàng Anh] S006-I5 Q-I5-3 — ngưỡng tô "câu trùng" của Bàn soi: cùng dấu câu từ bấy nhiêu lần trong một lượt (chủ chốt 2026-11-30: mặc định 3, chỉnh được)
  /** Bàn soi: số lần cùng một câu (cùng dấu vân) trong một lượt thì tô "trùng". 2…50, mặc định 3. */
  INSPECTOR_DUP_MIN: z.coerce.number().int().min(2).max(50).default(3),
  // [2026-11-29 04:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 — công tắc lớp cache chung (bizcity_cache@1 R-STD-CACHE-4, SC-CACHE-P2): 'off' ⇒ mọi lần đọc đi thẳng nguồn; bộ test phải xanh khi tắt
  /** Lớp cache chung (`defineCache`). Trống / 'on' = bật. 'off' = không đọc, không ghi đệm — hệ chậm đi, không sai đi (bizcity_cache@1 §0). */
  CACHE: z.enum(['', 'on', 'off']).default(''),
  // [2026-11-01 10:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-019 — W2: nguồn của Bàn điều tra (API trung gian chỉ đọc) + chế độ Vận hành + trang báo lỗi
  /**
   * Bàn điều tra cho nhà phát triển (PHASE-019, modules/system/devtools/). Địa chỉ NỘI BỘ mà API gọi tới — trình duyệt không bao giờ
   * gọi thẳng (N1). Trống = nguồn đó "chưa bật": màn cần nó báo chưa bật, phần đọc CSDL vẫn chạy. Bộ giám sát đặt sẵn tên dịch vụ.
   */
  DEVTOOLS_TEMPO_URL: z.string().default(''),
  DEVTOOLS_LOKI_URL: z.string().default(''),
  /** Chỉ chế độ Vận hành (W5). */
  DEVTOOLS_PROMETHEUS_URL: z.string().default(''),
  DEVTOOLS_ALERTMANAGER_URL: z.string().default(''),
  /** Địa chỉ Grafana người vận hành mở được (vd http://127.0.0.1:3000) — chỉ để dựng link sâu ở chế độ Vận hành; API không gọi Grafana. */
  DEVTOOLS_GRAFANA_URL: z.string().default(''),
  /**
   * Chế độ Vận hành của Bàn điều tra (Q019-2): 'true' + người dùng là chủ đơn vị + bản cài có ĐÚNG MỘT đơn vị. Bản cài nhiều đơn vị
   * thì bỏ qua (kể cả môi trường thử) — chờ vai trò vận hành liên đơn vị (Q018-6).
   */
  DEVTOOLS_OPS: z.enum(['true', 'false', '']).default(''),
  /** Trang báo lỗi của bản cài (vd https://github.com/<tổ chức>/<repo>/issues/new?template=bao-loi.yml). Có thì khay Mã tra cứu thêm nút mở (Q019-5). */
  BUG_REPORT_URL: z.string().default(''),
  /**
   * Đăng nhập bằng tài khoản hệ thống quản trị (WordPress multisite): khoá chung ký vé đăng nhập (giống hệt bên hệ thống
   * quản trị). Trống = tắt. WP_SSO_TENANT: mã đơn vị nhận người dùng (trống + chỉ có một đơn vị thì dùng đơn vị đó).
   */
  WP_SSO_SECRET: z.string().default(''),
  WP_SSO_TENANT: z.string().default(''),
  /**
   * Địa chỉ cấp vé của hệ thống quản trị (…/wp-admin/admin-post.php?action=tgs_acc_sso_go). Có thì mở thẳng phần mềm
   * kế toán mà chưa đăng nhập sẽ tự chuyển sang đó (đang đăng nhập bên quản trị là vào luôn). Trống = không tự chuyển.
   */
  WP_SSO_LOGIN_URL: z.string().default(''),
  /**
   * [2026-11-24 10:10 PM Johnny Chu - Chu Hoàng Anh] SPINE-5 — bizcity_identity@1 (chủ duyệt 2026-11-24). WP_SSO_AUD: tên app trong vé (`aud`), mặc định open-ketoan; vé có `aud`
   * khác bị từ chối. WP_SSO_REQUIRE_SUB: 1 = vé thiếu `sub` bị từ chối; mặc định 0 trong giai đoạn chuyển (90 ngày sau khi
   * plugin phát vé của WordPress cập nhật), rồi bật.
   */
  WP_SSO_AUD: z.string().trim().default('open-ketoan'),
  WP_SSO_REQUIRE_SUB: z.enum(['0', '1']).default('0'),
  /**
   * KHÔNG DÙNG NỮA (23/10/2026: phần mềm kế toán chạy độc lập, không nhúng vào trang quản trị). Giữ khai báo để .env cũ
   * còn dòng này không lỗi.
   */
  WP_EMBED_URL: z.string().default(''),
  /**
   * Địa chỉ trang quản trị bán hàng (…/wp-admin/). Dùng mở PHIẾU GỐC ở tab mới (vd phiếu nhập kho từ sổ / báo cáo).
   * Trống = suy từ WP_SSO_LOGIN_URL (bỏ đoạn admin-post.php…).
   */
  WP_ADMIN_URL: z.string().default(''),
  /**
   * Tra cứu doanh nghiệp theo mã số thuế (nút "Lấy thông tin" ở form nhà cung cấp / khách hàng): khoá API doanhnghiep.vn
   * (xin cấp qua email / Zalo nhà cung cấp dịch vụ; gói miễn phí 1.000 lượt / tháng). Trống = dùng nguồn công khai VietQR (dữ liệu
   * Cục Thuế: tên, địa chỉ, trạng thái). TAX_LOOKUP=off: tắt hẳn tra cứu (không gửi MST ra ngoài).
   */
  DOANHNGHIEP_API_KEY: z.string().default(''),
  TAX_LOOKUP: z.enum(['on', 'off']).default('on'),
  // [2026-11-22 12:37 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B2a (ADR-0036, D039-3): chế độ site và database điều khiển của Site Registry
  /**
   * single (mặc định): bản cài một công ty — một site ngầm định là DATABASE_URL, hành vi như trước PHASE-039.
   * multi: nhiều site, mỗi site một database; site nhận theo tên miền của yêu cầu qua Site Registry (CONTROL_DATABASE_URL);
   * thiếu site thì không truy vấn nào chạy (R-SITE-3). Chưa dùng cho bản cài thật tới khi xong PHASE-039 B2c (việc nền theo site).
   */
  SITE_MODE: z.enum(['single', 'multi']).default('single'),
  /** Database điều khiển giữ Site Registry (bảng sites, site_domains). Bắt buộc khi SITE_MODE=multi. */
  CONTROL_DATABASE_URL: z.string().url().optional(),
  // [2026-11-22 10:26 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B4a (D039-9, D039-19): biến của Site Provisioner
  /** Database mẫu (đã chạy đủ migration) để tạo database site bằng CREATE DATABASE … TEMPLATE. Không ai được kết nối vào nó lúc tạo site. */
  SITE_TEMPLATE_DB: z.string().regex(/^[a-z_][a-z0-9_]{0,62}$/, 'Tên database mẫu không hợp lệ').default('kt_template'),
  /** Khoá mã hoá mật khẩu vai trò của từng site trong Site Registry (≥ 32 ký tự). Không có thì không tạo site được. */
  SITE_SECRET_KEY: z.string().min(32, 'SITE_SECRET_KEY phải dài ít nhất 32 ký tự').optional(),
  /** Kết nối có quyền CREATEDB + CREATEROLE để tạo database / vai trò của site. Trống = DATABASE_URL. */
  PROVISION_DATABASE_URL: z.string().url().optional(),
  /** Vai trò cha của vai trò ứng dụng từng site: site thừa hưởng quyền trên bảng mà migration cấp cho vai trò này. */
  SITE_APP_PARENT_ROLE: z.string().regex(/^[a-z_][a-z0-9_]{0,62}$/, 'Tên vai trò không hợp lệ').default('ketoan_app'),
  // [2026-11-22 10:48 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B5a (D039-14): tên miền điều hành của Provisioning API
  /** Tên miền duy nhất Provisioning API /_sites/v1 trả lời (chế độ multi). Trống = tắt Provisioning API. */
  SITE_ADMIN_HOST: z.string().regex(/^[a-z0-9.-]{3,253}$/, 'Tên miền điều hành không hợp lệ').optional(),
  // [2026-11-22 01:29 PM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B5b: thư mục sao lưu của lệnh sao lưu gọi qua Provisioning API (tiến trình API)
  /** Thư mục gốc chứa bản sao lưu từng site (`<thư mục>/<slug>/…dump`) khi sao lưu qua Provisioning API. Trống = backups/sites. Phải gắn ra ngoài container. */
  SITE_BACKUP_DIR: z.string().min(1).optional(),
  // [2026-11-25 08:55 PM Võ Hoàng] FLOW — platform.secrets: khoá gốc mã hoá phong bì cho tenant_secrets (đóng góp)
  /**
   * Khoá gốc của bí mật mã hoá theo đơn vị (platform.secrets, BIZCITY-SECRETS-v1 §4): hex hoặc base64, giải ra ≥ 32 byte
   * (tạo: `openssl rand -base64 32`). Không lưu trong CSDL. Trống = chưa bật: ctx.secrets / action đọc bí mật báo NOT_READY
   * (SECRETS_KEY_MISSING), phần còn lại của ứng dụng chạy bình thường. Đổi khoá: lệnh mã lại khoá dữ liệu (rotateSecretsMasterKey).
   */
  BIZCITY_SECRETS_KEY: z.string().optional()
    .transform((v) => (v?.trim() ? v.trim() : undefined))
    .refine((v) => v === undefined || decodeSecretsKey(v) !== null, 'BIZCITY_SECRETS_KEY phải là hex hoặc base64 giải ra ít nhất 32 byte'),
  // [2026-11-30 08:36 PM Johnny Chu - Chu Hoàng Anh] S002-0 — mã bản cài ổn định (NC-009 #1 Node Identity): một giá trị cho source.instance,
  //   registerPeer.from, data_authority.owner_instance. Do open-setup cấp khi có C7; tới lúc đó đặt tay. Trống = bản cài chưa nối node nào.
  /** Mã bản cài (`[a-z0-9][a-z0-9-]{1,62}`), ổn định suốt đời bản cài, duy nhất trong Workspace. Chỉ dùng ở chế độ một site. */
  BIZCITY_INSTANCE: z.string().optional()
    .transform((v) => (v?.trim() ? v.trim() : undefined))
    .refine((v) => v === undefined || /^[a-z0-9][a-z0-9-]{1,62}$/.test(v), 'BIZCITY_INSTANCE phải dạng [a-z0-9][a-z0-9-]{1,62}'),
});

/**
 * Type of the validated core environment configuration, inferred from the platform's zod env schema.
 * @bizcity-role CTR RNT
 */
export type Env = z.infer<typeof envSchema>;

// [2026-11-21 03:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-038 — B1 (S038-4): cấu hình sai → ném EnvError thay vì process.exit, để điểm vào (main.ts, db/setup.ts) ghi dòng fatal reason ENV_INVALID vào logs/ trước khi thoát
/**
 * Cấu hình môi trường sai: điểm vào bắt và ghi nhật ký lỗi (PHASE-038); tên biến hỏng ở `fields`, KHÔNG có giá trị biến.
 * @bizcity-role GRD TRS
 */
export class EnvError extends Error {
  override name = 'EnvError';
  constructor(message: string, readonly fields?: Record<string, string[] | undefined>) {
    super(message);
  }
}

// [2026-11-22 01:57 PM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B7a: docker compose chuyển biến nhiều site dạng ${VAR:-} → chuỗi rỗng; rỗng = chưa đặt (không thì .url() / .min(32) / enum làm hỏng bản cài một công ty)
const SITE_VARS = ['SITE_MODE', 'CONTROL_DATABASE_URL', 'SITE_TEMPLATE_DB', 'SITE_SECRET_KEY', 'PROVISION_DATABASE_URL', 'SITE_APP_PARENT_ROLE', 'SITE_ADMIN_HOST', 'SITE_BACKUP_DIR'] as const;

/**
 * Bản sao của nguồn biến môi trường, bỏ các biến nhiều site có giá trị rỗng (coi như chưa đặt → giá trị mặc định).
 * @bizcity-role FND
 */
export function envInput(source: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = { ...source };
  for (const k of SITE_VARS) if (out[k] !== undefined && out[k]!.trim() === '') delete out[k];
  return out;
}

/**
 * Kiểm một nguồn biến môi trường bằng lược đồ của bản cài (ca kiểm dùng; ứng dụng đọc `env`).
 * @bizcity-role GRD
 */
export const checkEnv = (source: NodeJS.ProcessEnv) => envSchema.safeParse(envInput(source));

// [2026-12-08 11:47 PM Johnny Chu - Chu Hoàng Anh] S006-I5-4 — Bàn soi mặc định bật trên máy phát triển (hàm thuần, có test)
/**
 * Chế độ Bàn soi thật sự dùng. Đặt rõ ('off' / 'dev' / 'sampled') ⇒ giữ nguyên. Trống / không đặt ⇒ 'dev' khi NODE_ENV=development
 * (open-silk phục vụ dev viết code: Bàn soi là tính năng mặc định), còn test / production ⇒ '' (tắt; bản thật bật bằng 'sampled').
 * @bizcity-role TRS
 */
export function resolveInspectorMode(mode: '' | 'off' | 'dev' | 'sampled', nodeEnv: string): '' | 'off' | 'dev' | 'sampled' {
  if (mode !== '') return mode;
  return nodeEnv === 'development' ? 'dev' : '';
}

// [2026-12-11 05:44 PM Johnny Chu - Chu Hoàng Anh] T09-NO — loadEnv tách hai nhóm luật (độ phức tạp 13 > 10 ở 0.8.0-beta.19); cùng câu báo, cùng thứ tự kiểm
/** SITE_MODE=multi: DATABASE_URL không trỏ vào database mẫu; phải có CONTROL_DATABASE_URL. */
function assertSiteMode(data: Env): void {
  if (data.SITE_MODE !== 'multi') return;
  if (new URL(data.DATABASE_URL).pathname.slice(1) === data.SITE_TEMPLATE_DB) {
    throw new EnvError('Cấu hình môi trường không hợp lệ: SITE_MODE=multi — DATABASE_URL không được trỏ vào database mẫu SITE_TEMPLATE_DB (kết nối giữ ở mẫu làm hỏng việc tạo site).', { DATABASE_URL: ['trùng SITE_TEMPLATE_DB'] });
  }
  if (!data.CONTROL_DATABASE_URL) {
    throw new EnvError('Cấu hình môi trường không hợp lệ: SITE_MODE=multi cần CONTROL_DATABASE_URL (database điều khiển giữ Site Registry).', { CONTROL_DATABASE_URL: ['bắt buộc khi SITE_MODE=multi'] });
  }
}

/** Bản thật (NODE_ENV=production) không dùng khoá JWT mặc định. */
function assertProductionSecret(data: Env): void {
  if (data.NODE_ENV === 'production' && data.JWT_SECRET.startsWith('dev-secret')) {
    throw new EnvError('Cấu hình môi trường không hợp lệ: JWT_SECRET đang dùng giá trị mặc định. Hãy đặt khoá riêng ở môi trường thật.');
  }
}

/** Bản thật (NODE_ENV=production): cấm Bàn soi chế độ dev và nạp module chưa khoá. */
function assertProductionRuntime(data: Env): void {
  if (data.NODE_ENV !== 'production') return;
  if (data.INSPECTOR === 'dev') {
    throw new EnvError('Cấu hình môi trường không hợp lệ: INSPECTOR=dev bị cấm ở bản thật (giữ câu SQL và nơi gọi trong bộ nhớ). Dùng INSPECTOR=sampled (lấy mẫu, không câu, không nơi gọi) hoặc bỏ biến này.');
  }
  if (data.BIZCITY_DEV_MODULES) {
    throw new EnvError('Cấu hình môi trường không hợp lệ: BIZCITY_DEV_MODULES=true bị cấm ở bản thật: API phải chỉ nạp module đúng hash trong registry (ADR-0011 D2).');
  }
}

function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(envInput(source));
  if (!parsed.success) {
    const fields = parsed.error.flatten().fieldErrors;
    // [2026-12-10 09:08 PM Johnny Chu - Chu Hoàng Anh] L-182 — không in ra stderr ở đây: EnvError mang đủ tên biến + fields; điểm vào (server ⇒ UAR_CONFIG_MISSING) in một lần
    throw new EnvError(`Cấu hình môi trường không hợp lệ: ${Object.keys(fields).join(', ')}`, fields);
  }
  assertProductionSecret(parsed.data);
  // [2026-11-22 12:37 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B2a: SITE_MODE=multi cần CONTROL_DATABASE_URL
  // [2026-11-22 11:04 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B2c: DATABASE_URL trùng database mẫu thì kiểm sống / việc nền giữ kết nối vào mẫu → CREATE DATABASE … TEMPLATE hỏng
  assertSiteMode(parsed.data);
  // [2026-11-29 02:49 PM Johnny Chu - Chu Hoàng Anh] S006-I1-1 — Bàn soi: chế độ dev giữ câu SQL + nơi gọi ⇒ không bao giờ chạy ở bản thật (Q-P6-4)
  // [2026-11-29 09:30 PM Johnny Chu - Chu Hoàng Anh] S006-I6-1 — câu báo chỉ sang INSPECTOR=sampled (đã có)
  parsed.data.INSPECTOR = resolveInspectorMode(parsed.data.INSPECTOR, parsed.data.NODE_ENV);
  assertProductionRuntime(parsed.data);
  return parsed.data;
}

/**
 * Empty interface that apps augment via `declare module` to add typed environment variables, whose values are registered with `extendEnv`.
 * [2026-11-29 01:29 AM Johnny Chu - Chu Hoàng Anh] S004-W2-4c — biến môi trường của APP (vd open-ketoan: BOOK_MODE). Kiểu: gộp khai báo
 *   `declare module '@bizcity/platform/config/env' { interface AppEnv { BOOK_MODE: 'internal' | 'tax' } }`; giá trị: `extendEnv({ BOOK_MODE: z.enum([...]).default(...) })` lúc khởi động.
 * @bizcity-role CTR RNT
 */
// eslint-disable-next-line @typescript-eslint/no-empty-interface
export interface AppEnv {}

// [2026-12-10 09:08 PM Johnny Chu - Chu Hoàng Anh] L-182 — nạp LƯỜI: import lõi (module-sdk ⇒ platform) không còn đọc / kiểm env; lần đọc đầu mới kiểm và nhớ kết quả (cả lỗi).
//   Điểm vào gọi assertEnv() trước khi dùng lõi (@bizcity/server: createServer / migrate / installModules ⇒ lỗi thành UAR_CONFIG_MISSING một dòng).
// [2026-12-10 09:56 PM Johnny Chu - Chu Hoàng Anh] L-182 — giá trị vẫn CHỤP lúc nạp module (như trước: test / app đặt process.env rồi mới import lõi); chỉ việc NÉM lỗi được hoãn tới lần đọc đầu
const snapshot: NodeJS.ProcessEnv = { ...process.env };
let loaded: (Env & AppEnv) | undefined;
try { loaded = loadEnv(snapshot) as Env & AppEnv; } catch (e) { if (!(e instanceof EnvError)) throw e; }
function current(): Env & AppEnv {
  if (loaded) return loaded;
  return loadEnv(snapshot) as Env & AppEnv; // cấu hình lúc nạp sai ⇒ ném EnvError MỚI mỗi lần đọc (vết ngăn xếp đúng chỗ đọc)
}
/**
 * Kiểm cấu hình môi trường của lõi ngay (đọc lần đầu). Sai ⇒ ném EnvError nêu tên biến.
 * @bizcity-role GRD RNT
 */
export function assertEnv(): void { current(); }
/**
 * Lazily validated proxy over the process environment (core `Env` plus app `AppEnv`); the first property access validates the snapshot and throws `EnvError` if invalid.
 * @bizcity-role RNT
 */
export const env: Env & AppEnv = new Proxy({} as Env & AppEnv, {
  get: (_t, k) => Reflect.get(current(), k),
  set: (_t, k, v) => Reflect.set(current(), k, v),
  has: (_t, k) => Reflect.has(current(), k),
  ownKeys: () => Reflect.ownKeys(current()),
  getOwnPropertyDescriptor: (_t, k) => { const d = Reflect.getOwnPropertyDescriptor(current(), k); return d ? { ...d, configurable: true } : undefined; },
});

/**
 * App thêm biến môi trường vào `env` (kiểm bằng zod như lõi; sai ⇒ EnvError nêu tên biến). Không được trùng biến của lõi.
 * @bizcity-role RNT GRD
 */
export function extendEnv(shape: z.ZodRawShape): void {
  const clash = Object.keys(shape).filter((k) => k in envSchema.shape);
  if (clash.length) throw new Error(`extendEnv: ${clash.join(', ')} trùng biến của lõi`);
  const parsed = z.object(shape).safeParse(envInput(process.env));
  if (!parsed.success) {
    const fields = parsed.error.flatten().fieldErrors;
    throw new EnvError(`Cấu hình môi trường không hợp lệ: ${Object.keys(fields).join(', ')}`, fields);
  }
  Object.assign(env, parsed.data);
}
