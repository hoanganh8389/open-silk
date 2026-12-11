// @bizcity-layer P bizcity.config
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-07 10:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-030 — S030-45 (ADR-0032, docs/contracts/BIZCITY-LIBRARY-v1.md): kiểu của thư viện dùng chung bizcity_library@1 — phong bì, mục, giá trị theo ngày, luật khai báo, kết quả kiểm có gợi ý
/**
 * THƯ VIỆN DÙNG CHUNG (bizcity_library@1). Dữ liệu tham chiếu chung mọi đơn vị, phát hành theo repo (`libraries/<id>/library.json`),
 * đơn vị chỉ đọc. Không sinh bút toán, không tạo danh mục, không cấp quyền (D-LIB-8).
 * @bizcity-role CTR
 */

export type LibraryKind = 'param' | 'calendar' | 'code-list' | 'permission-template' | 'business-map' | 'rule-set' | 'report-list' | 'import-template' | 'master-sample';
/**
 * Lifecycle status of a library item: `active`, `deprecated` or `removed`.
 * @bizcity-role CTR
 */
export type ItemStatus = 'active' | 'deprecated' | 'removed';
/**
 * Severity of a library finding: `block`, `warn` or `info`.
 * @bizcity-role CTR
 */
export type FindingLevel = 'block' | 'warn' | 'info';

/**
 * Legal or documentary basis for a library value: reference, optional key and article (article, clause, point) and whether it was verified.
 * @bizcity-role CTR
 */
export interface Basis { ref: string; key?: string; article?: { dieu: string; khoan?: string; diem?: string }; verified: boolean }
/**
 * Guidance attached to a library item or rule: kind (how, why, example, warning), text and optional link.
 * @bizcity-role CTR UIX
 */
export interface Hint { kind: 'how' | 'why' | 'example' | 'warning'; text: string; link?: string }
/**
 * Value of a library item valid over a date range (`from`, `to` or open-ended), with optional basis and note.
 * @bizcity-role CTR
 */
export interface Effective { from: string; to: string | null; value: unknown; basis?: Basis[]; note?: string }

/**
 * One entry of a shared library: code, name, aliases, group, status, validity dates, effective values, basis and hints.
 * @bizcity-role CTR
 */
export interface LibraryItem {
  code: string;
  name: string;
  aliases?: string[];
  group?: string;
  status: ItemStatus;
  since: string;
  replacedBy?: string;
  verified: boolean;
  confidence?: 'cao' | 'vua' | 'thap';
  effective?: Effective[];
  payload?: Record<string, unknown>;
  hints?: Hint[];
  basis?: Basis[];
}

/**
 * Declarative rule condition: `all` / `any` / `not` combinators or a field comparison (eq, ne, in, gt, exists, matches, …).
 * @bizcity-role CTR POL
 */
export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | { field: string; op: 'eq' | 'ne' | 'in' | 'nin' | 'gt' | 'gte' | 'lt' | 'lte' | 'exists' | 'missing' | 'matches'; value?: unknown };

/**
 * Declarative library rule: code, level, title, rationale, optional fix and the `Condition` under which it fires.
 * @bizcity-role CTR POL
 */
export interface LibraryRule {
  code: string;
  level: FindingLevel;
  title: string;
  why: string;
  fix?: string;
  when: Condition;
  suggest?: { value: unknown } | { field: string } | { fromLibrary: string; filter?: Record<string, unknown> };
  basis?: Basis[];
}

/**
 * Selector (picker) configuration for a library: value and label fields, searchable fields, grouping, filters and sort order.
 * @bizcity-role CTR UIX
 */
export interface Selector {
  value: string;
  label: string;
  search: string[];
  group?: string;
  filters?: { field: string; label: string }[];
  sort?: string[];
  showValueAt?: boolean;
}

/**
 * Shared library definition (`bizcity_library@1`): id, kind, title, version and hash, items, declarative rules, optional item schema and selector config.
 * @bizcity-role CTR
 */
export interface Library {
  contract: 'bizcity_library@1';
  id: string;
  kind: LibraryKind;
  title: string;
  description: string;
  version: string;
  released: string;
  contentHash: string;
  owner: string;
  sources: { title: string; kind: 'law' | 'internal' | 'reference' | 'generated'; date?: string; license?: string; note?: string }[];
  generatedBy?: string;
  /** Thư viện tuỳ chọn: đơn vị tắt được (S030-49b, hợp đồng 1.4.0). */
  optional?: boolean;
  codePrefix?: string;
  itemSchema: JsonSchema;
  selector: Selector;
  rules?: LibraryRule[];
  changelog: { version: string; date: string; hash: string; notes: string }[];
  items: LibraryItem[];
}

/**
 * Tập con JSON Schema (hợp đồng §4.2).
 * @bizcity-role CTR
 */
export interface JsonSchema {
  type?: string | string[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean | JsonSchema;
  enum?: unknown[];
  const?: unknown;
  items?: JsonSchema;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  format?: string;
  description?: string;
  title?: string;
}

/**
 * Suggested replacement value for a finding, with label, reason and confidence (high, medium, low).
 * @bizcity-role CTR
 */
export interface Suggestion { value: unknown; label: string; why: string; confidence: 'cao' | 'vua' | 'thap' }

/**
 * Một phát hiện cụ thể (khuôn của bizcity_findings@1 + gợi ý).
 * @bizcity-role CTR
 */
export interface LibraryFinding {
  code: string;
  level: FindingLevel;
  path: string;
  message: string;
  got?: unknown;
  expected?: unknown;
  suggestions: Suggestion[];
}

/**
 * Ô nhập: một mã, hoặc { code?, value?, fields?, … } — các trường khác đi vào `input.*` cho luật khai báo.
 * @bizcity-role CTR
 */
export type LibraryInput = string | ({ code?: string; value?: unknown; fields?: Record<string, unknown> } & Record<string, unknown>);

/**
 * Result of validating an input against a library: ok flag, library id/version/hash, evaluation date, resolved code, effective value and findings.
 * @bizcity-role CTR GRD
 */
export interface ValidateResult {
  ok: boolean;
  library: { id: string; version: string; hash: string };
  at: string;
  /** Mã chuẩn khi nhập bằng bí danh. */
  resolved?: string;
  /** Giá trị thư viện tại ngày (mục có effective[]). */
  value?: unknown;
  /** Nguồn của `value`: thư viện, hay giá trị đơn vị ghi đè (S030-49b, D-LIB-8). */
  valueSource?: 'library' | 'tenant';
  findings: LibraryFinding[];
}

/**
 * Một dòng ô chọn (hợp đồng §9 / §10).
 * @bizcity-role CTR UIX
 */
export interface SelectorRow {
  value: unknown;
  label: string;
  group?: string;
  hint?: string;
  deprecated: boolean;
  verified: boolean;
  valueAt?: unknown;
  /** valueAt là giá trị đơn vị ghi đè (S030-49b). */
  overridden?: boolean;
  item: LibraryItem;
}
