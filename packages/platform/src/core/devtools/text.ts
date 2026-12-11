// @bizcity-layer P observability
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 10:00 PM Johnny Chu - Chu Hoàng Anh] S046-15 — lượt D1 app mỏng: câu chữ của Bàn điều tra là chỗ app khai — mã tình huống trong sổ tay của app,
//   tên tầng K, nơi khai địa chỉ nguồn, mục runbook. Lõi giữ câu trung tính; open-ketoan truyền đúng câu cũ (Sổ tay TH-xx, HT13, "sổ không đổi") nên hành vi không đổi.
/**
 * Mọi câu người đọc thấy mà phụ thuộc app. Đặt một lần lúc gắn (devtoolsActions / mountDevtoolsRoutes → setDevtoolsText); mỗi khoá thiếu
 * thì dùng mặc định. Hàm thuần — test so được câu.
 * @bizcity-role CTR TRS
 */
export interface PlaybookFacts {
  /** Kết quả của trace (span gốc). */
  outcome: 'ok' | 'rejected' | 'error';
  errorCode: string | null;
  /** Module của span dừng; null nếu không có. */
  stoppedModule: string | null;
  /** Span dừng khác span gốc. */
  stoppedBelowRoot: boolean;
  /** Có span công cụ MCP không ok. */
  mcpFailed: boolean;
  /** Có span giao sự kiện (`event deliver …`) không ok. */
  deliveryFailed: boolean;
  /** Có span client ra ngoài (`server.address`) lỗi. */
  egressFailed: boolean;
  totalMs: number;
}

/**
 * App-overridable message set of the developer investigation desk: source/rate-limit errors, Kernel-layer sentences, playbook hints and module error hints.
 * @bizcity-role CTR TRS UIX
 */
export interface DevtoolsText {
  sourceOff(backend: string, example: string): string;
  sourceDown(backend: string): string;
  sourceBad(backend: string): string;
  rateLimited(perMinute: number): string;
  /** Câu về tầng K (`bizcity.layer = 'K'`) trong tóm tắt trace. */
  layerK: { notCalled: string; ok(ops: string): string; rejected(ops: string): string; error(ops: string): string };
  /** Mã tình huống gợi ý cho một trace (vd "TH-02"); null = không gợi ý. Mặc định: không gợi ý. */
  playbook(f: PlaybookFacts): string | null;
  playbookLine(code: string): string;
  /** Câu cuối của màn Lỗi theo module. null = không thêm. */
  moduleHint(o: { outcome: 'error' | 'rejected'; kind: 'step' | 'kernel' | 'action' | 'request'; module: string | null }): string | null;
  summary: {
    /** Tự chẩn đoán gần nhất có lỗi. */
    diagnostics(n: number): string;
    deadEvents(n: number, consumers: string): string;
    slow(n: number): string;
    /** Hậu tố sau câu "N lần từ chối đúng luật …". */
    rejectedTail: string;
  };
  ops: { bad(label: string, alert: string): string; warn(label: string, alert: string): string; allOk: string; noData(labels: string): string; runbook(alert: string): string };
  opsBlocked: { notOwner: string; multiTenant: string; off: string };
}

/**
 * Default Vietnamese messages for the developer investigation desk (source errors, rate limit, Kernel layer summary, playbook hints).
 * @bizcity-role TRS UIX
 */
export const DEFAULT_DEVTOOLS_TEXT: DevtoolsText = {
  sourceOff: (b, ex) => `Chưa khai địa chỉ ${b} cho Bàn điều tra — đặt biến môi trường DEVTOOLS_${b.toUpperCase()}_URL (vd ${ex})`,
  sourceDown: (b) => `${b} không trả lời`,
  sourceBad: (b) => `${b} trả lời không đúng khuôn`,
  rateLimited: (n) => `Bàn điều tra: quá ${n} truy vấn / phút — chờ một lát rồi thử lại`,
  layerK: {
    notCalled: 'Kernel không được gọi.',
    ok: (ops) => `Kernel ${ops} đã chạy, ok.`,
    rejected: (ops) => `Kernel ${ops} từ chối.`,
    error: (ops) => `Kernel ${ops} lỗi kỹ thuật — xem span lỗi bên dưới.`,
  },
  playbook: () => null,
  playbookLine: (code) => `Giống ${code} trong sổ tay điều tra lỗi.`,
  moduleHint: (o) => o.outcome === 'rejected' ? 'Từ chối đúng luật — không phải sự cố. Việc của dev là tìm vì sao dữ liệu sai tới được đây.'
    : o.kind === 'step' || (o.kind === 'action' && o.module && o.module !== 'core') ? `Lỗi trong mã của module ${o.module} — sửa trong thư mục của module.`
      : null,
  summary: {
    diagnostics: (n) => `Tự chẩn đoán gần nhất có ${n} lỗi — xem ngay.`,
    deadEvents: (n, c) => `${n} việc giao sự kiện đã hết lượt thử (nơi nhận ${c}).`,
    slow: (n) => `${n} yêu cầu chậm hơn 1 giây.`,
    rejectedTail: ' — không phải sự cố.',
  },
  ops: {
    bad: (label, alert) => `${label}: vượt ngưỡng cảnh báo ${alert}.`,
    warn: (label, alert) => `${label}: cần xem (${alert}).`,
    allOk: 'Toàn hệ ổn — không số đo nào vượt ngưỡng cảnh báo.',
    noData: (labels) => `Chưa có dữ liệu: ${labels} — "không có dữ liệu" khác 0.`,
    runbook: (alert) => `runbook § ${alert}`,
  },
  opsBlocked: {
    notOwner: 'Chế độ Vận hành chỉ dành cho chủ đơn vị',
    multiTenant: 'Bản cài có nhiều đơn vị — chế độ Vận hành chưa mở',
    off: 'Chế độ Vận hành chưa bật (DEVTOOLS_OPS=true, bản cài một đơn vị, chủ đơn vị)',
  },
};

/**
 * Partial `DevtoolsText` an app supplies; nested groups (`layerK`, `summary`, `ops`, `opsBlocked`) may also be partial.
 * @bizcity-role CTR TRS
 */
export type DevtoolsTextInput = Partial<Omit<DevtoolsText, 'layerK' | 'summary' | 'ops' | 'opsBlocked'>> & {
  layerK?: Partial<DevtoolsText['layerK']>;
  summary?: Partial<DevtoolsText['summary']>;
  ops?: Partial<DevtoolsText['ops']>;
  opsBlocked?: Partial<DevtoolsText['opsBlocked']>;
};

/**
 * Gộp câu app khai với mặc định (hàm thuần).
 * @bizcity-role TRS
 */
export function resolveDevtoolsText(t: DevtoolsTextInput = {}): DevtoolsText {
  const d = DEFAULT_DEVTOOLS_TEXT;
  return {
    ...d, ...t,
    layerK: { ...d.layerK, ...t.layerK },
    summary: { ...d.summary, ...t.summary },
    ops: { ...d.ops, ...t.ops },
    opsBlocked: { ...d.opsBlocked, ...t.opsBlocked },
  } as DevtoolsText;
}

/**
 * Câu của tầng nguồn (nguồn chưa bật / không trả lời, quá giới hạn) — dùng sâu trong sources.ts nên là trạng thái của tiến trình,
 * đặt MỘT lần khi gắn plugin (devtoolsPlugin). Câu của action (tóm tắt, Vận hành) đi theo closure của devtoolsActions(o), không qua đây:
 * liệt kê action (sổ năng lực, chụp bề mặt API) không được làm đổi câu app đã gắn.
 */
let current: DevtoolsText = DEFAULT_DEVTOOLS_TEXT;

/**
 * Set the active developer investigation desk messages by merging the app's overrides with the defaults.
 * @bizcity-role TRS
 */
export function setDevtoolsText(t: DevtoolsTextInput = {}): void {
  current = resolveDevtoolsText(t);
}

/**
 * Return the currently active developer investigation desk messages.
 * @bizcity-role TRS
 */
export function devtoolsText(): DevtoolsText {
  return current;
}
