// @bizcity-layer P observability
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 02:49 PM Johnny Chu - Chu Hoàng Anh] S006-I1-2 — Bàn soi (ADR-0006): chuẩn hoá câu SQL (bỏ mọi giá trị), dấu vân, nơi gọi
/**
 * Câu SQL cho Bàn soi (PHASE-006 · 10 §3) — phần thuần, không CSDL, không OpenTelemetry.
 *
 *   normalizeSql(text)    bỏ mọi giá trị: chuỗi / chuỗi $$ / số ⇒ ?, bỏ chú thích, gộp danh sách IN (…) và VALUES (…), (…),
 *                         gộp khoảng trắng, cắt SQL_TEXT_MAX. Định danh trong nháy kép giữ nguyên. Tham số $n giữ nguyên (không phải giá trị).
 *   fingerprintSql(norm)  12 ký tự hex đầu của SHA-256 trên câu đã chuẩn hoá — cùng câu khác giá trị ⇒ cùng dấu vân.
 *   callerOf()            khung stack đầu tiên ngoài thư viện / lớp CSDL / Bàn soi: "đường/tương/đối.ts:dòng". Chỉ dùng ở chế độ dev.
 *
 * Không bao giờ giữ tham số của câu (Kysely gửi riêng, Bàn soi không đọc). Giới hạn đã biết: chuỗi kiểu E'…\'…' (thoát bằng gạch
 * chéo) có thể bị tách sai — Kysely không sinh dạng này; vector ở test/inspect/sql-vectors.json.
 */
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Maximum length (2,000 characters) of normalized SQL text kept by the SQL inspector; longer text is truncated with an ellipsis.
 * @bizcity-role TRS
 */
export const SQL_TEXT_MAX = 2_000;

/** Câu điều khiển giao dịch / phiên — không phải truy vấn của nghiệp vụ, Bàn soi bỏ qua (như traceDbQuery). */
const CONTROL_SQL = /^\s*(begin|commit|rollback|savepoint|release|start\s+transaction|set\s|reset\s|select\s+set_config\s*\()/i;

/**
 * Check whether SQL text is a transaction/session control statement (BEGIN, COMMIT, SAVEPOINT, SET, `set_config`...) that the inspector ignores.
 * @bizcity-role TRS
 */
export function isControlSql(text: string): boolean {
  return CONTROL_SQL.test(text);
}

// một lượt quét: chuỗi '…' · chuỗi $tag$…$tag$ · chú thích -- · chú thích /* */ · định danh "…" · số đứng riêng
const TOKENS = /'(?:[^']|'')*'|\$([A-Za-z_]*)\$[\s\S]*?\$\1\$|--[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"]|"")*"|(?<![\w$.])\d+(?:\.\d+)?(?:[eE][+-]?\d+)?(?![\w.])/g;
const LIST = /\(\s*(?:\?|\$\d+)(?:\s*,\s*(?:\?|\$\d+))+\s*\)/g;
const ROWS = /\(…\)(?:\s*,\s*\(…\))+/g;

/**
 * Normalize SQL for grouping: replace literals and parameters with `?`, drop comments, collapse value lists and whitespace, and cap the length at `SQL_TEXT_MAX`.
 * @bizcity-role TRS
 */
export function normalizeSql(text: string): string {
  const s = text
    .replace(TOKENS, (m) => {
      if (m.startsWith('"')) return m;
      if (m.startsWith('--') || m.startsWith('/*')) return ' ';
      return '?';
    })
    .replace(LIST, '(…)')
    .replace(ROWS, '(…)')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > SQL_TEXT_MAX ? `${s.slice(0, SQL_TEXT_MAX)}…` : s;
}

/**
 * Return a 12-hex-character SHA-256 fingerprint of normalized SQL text.
 * @bizcity-role TRS
 */
export function fingerprintSql(normalized: string): string {
  return createHash('sha256').update(normalized).digest('hex').slice(0, 12);
}

/** Khung bỏ qua khi tìm nơi gọi: thư viện, nội bộ Node, lớp CSDL của lõi, khung action, chính Bàn soi và tracing. */
const SKIP_FRAME = [
  /node_modules/,
  /^node:/,
  /[\\/]inspect[\\/][^\\/]+\.[jt]s$/,
  /[\\/]db[\\/](client|site|module-db)\.[jt]s$/,
  /[\\/]core[\\/](tracing|actions|audit|request-context)\.[jt]s$/,
];
const FRAME = /\(?((?:file:\/\/)?[^()\s]+?):(\d+):\d+\)?$/;

function shortPath(file: string): string {
  const abs = file.startsWith('file://') ? fileURLToPath(file) : file;
  const rel = path.relative(process.cwd(), abs);
  const parts = (rel.startsWith('..') || path.isAbsolute(rel) ? abs.split(/[\\/]/).slice(-3) : rel.split(/[\\/]/));
  return parts.join('/');
}

/**
 * Nơi gọi câu SQL đang chạy: "tệp:dòng" tương đối (không đường dẫn tuyệt đối của máy). Không tìm được ⇒ undefined.
 * @bizcity-role TRS
 */
export function callerOf(stack?: string): string | undefined {
  let s = stack;
  if (s === undefined) {
    const lim = Error.stackTraceLimit;
    Error.stackTraceLimit = 40;
    s = new Error().stack ?? '';
    Error.stackTraceLimit = lim;
  }
  for (const line of s.split('\n').slice(1)) {
    const m = FRAME.exec(line.trim());
    if (!m) continue;
    const file = m[1]!;
    if (SKIP_FRAME.some((re) => re.test(file))) continue;
    return `${shortPath(file)}:${m[2]}`;
  }
  return undefined;
}
