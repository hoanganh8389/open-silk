// @bizcity-layer P testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:07 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P1 (ADR-0016) — bộ kiểm bizcity_verification_run@1 của open-silk: cùng tập từ khoá JSON Schema với
//   bizcity-platform tools/lib/json-schema.mjs + luật R-VR-6…11 ngoài schema. Đúng nghĩa = cho cùng kết quả trên BỘ VECTOR GHIM (test el-chuan).
//   Chỉ node:crypto — không nạp pg / platform / server (subpath @bizcity/testing/evidence dùng được ở app mà không kéo lõi).
import { createHash } from 'node:crypto';

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Schema = any;

/**
 * Một lỗi kiểm: `rule` = 'schema' | 'R-VR-n'.
 * @bizcity-role TST CTR
 */
export interface RunError { rule: string; message: string }

/**
 * JSON chuẩn hoá (khoá sắp xếp, không khoảng trắng) ⇒ sha256 — cùng cách băm của tools/el-sync-chuan.mjs.
 * @bizcity-role TST
 */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v);
}
/**
 * SHA-256 of a value's canonical JSON, prefixed `sha256:`.
 * @bizcity-role TST
 */
export const canonicalSha = (v: unknown): string => `sha256:${createHash('sha256').update(canonicalJson(v)).digest('hex')}`;

function typeOf(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (Number.isInteger(v)) return 'integer';
  return typeof v;
}
function deref(root: Schema, ref: string): Schema {
  if (!ref.startsWith('#/')) throw new Error(`chỉ hỗ trợ $ref nội bộ: ${ref}`);
  return ref.slice(2).split('/').reduce((o: Schema, k) => o[k], root);
}

/** Tập từ khoá giống bizcity-platform tools/lib/json-schema.mjs (không thêm, không bớt). Trả mảng lỗi; rỗng = hợp lệ. */
export function validateSchema(root: Schema, schema: Schema, value: unknown, path = '$', errs: string[] = []): string[] {
  if (schema.$ref) return validateSchema(root, deref(root, schema.$ref), value, path, errs);
  const t = typeOf(value);
  if (schema.type) {
    const ok = ([] as string[]).concat(schema.type).some((x) => x === t || (x === 'number' && t === 'integer'));
    if (!ok) { errs.push(`${path}: kiểu ${t}, cần ${schema.type}`); return errs; }
  }
  if (schema.const !== undefined && value !== schema.const) errs.push(`${path}: phải là ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) errs.push(`${path}: không trong ${JSON.stringify(schema.enum)}`);
  if (t === 'string') {
    const s = value as string;
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(s)) errs.push(`${path}: "${s}" không khớp ${schema.pattern}`);
    if (schema.minLength !== undefined && s.length < schema.minLength) errs.push(`${path}: ngắn hơn ${schema.minLength}`);
    if (schema.maxLength !== undefined && s.length > schema.maxLength) errs.push(`${path}: dài hơn ${schema.maxLength}`);
  }
  if (t === 'integer' || t === 'number') {
    const n = value as number;
    if (schema.minimum !== undefined && n < schema.minimum) errs.push(`${path}: nhỏ hơn ${schema.minimum}`);
    if (schema.maximum !== undefined && n > schema.maximum) errs.push(`${path}: lớn hơn ${schema.maximum}`);
  }
  if (t === 'array') {
    const a = value as unknown[];
    if (schema.minItems !== undefined && a.length < schema.minItems) errs.push(`${path}: ít hơn ${schema.minItems} phần tử`);
    if (schema.maxItems !== undefined && a.length > schema.maxItems) errs.push(`${path}: nhiều hơn ${schema.maxItems} phần tử`);
    if (schema.uniqueItems && new Set(a.map((x) => JSON.stringify(x))).size !== a.length) errs.push(`${path}: có phần tử trùng`);
    if (schema.items) a.forEach((v, i) => validateSchema(root, schema.items, v, `${path}[${i}]`, errs));
  }
  if (t === 'object') {
    const o = value as Record<string, unknown>;
    for (const k of schema.required ?? []) if (!(k in o)) errs.push(`${path}: thiếu "${k}"`);
    for (const [k, deps] of Object.entries(schema.dependentRequired ?? {}) as [string, string[]][]) if (k in o) for (const dk of deps) if (!(dk in o)) errs.push(`${path}: có "${k}" thì phải có "${dk}"`);
    for (const [k, sub] of Object.entries(schema.properties ?? {})) if (k in o) validateSchema(root, sub, o[k], `${path}.${k}`, errs);
    if (schema.additionalProperties === false) { for (const k of Object.keys(o)) if (!(schema.properties && k in schema.properties)) errs.push(`${path}: thuộc tính lạ "${k}"`); }
  }
  if (schema.allOf) for (const s of schema.allOf) validateSchema(root, s, value, path, errs);
  if (schema.anyOf && !schema.anyOf.some((s: Schema) => validateSchema(root, s, value, path, []).length === 0)) errs.push(`${path}: không thoả anyOf`);
  if (schema.oneOf && schema.oneOf.filter((s: Schema) => validateSchema(root, s, value, path, []).length === 0).length !== 1) errs.push(`${path}: oneOf phải đúng một`);
  if (schema.not && validateSchema(root, schema.not, value, path, []).length === 0) errs.push(`${path}: vi phạm "not"`);
  return errs;
}

/**
 * R-VR-9: dấu hiệu bí mật / đường dẫn máy (cùng danh sách với bizcity-platform tools/verification-run-check.mjs).
 * @bizcity-role TST CTR
 */
export const LEAKS: [RegExp, string][] = [
  [/[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/i, 'DSN / URL có mật khẩu'],
  [/\b[A-Z0-9_]*(TOKEN|SECRET|PASSWORD|PASSWD|API_KEY|PRIVATE_KEY|ACCESS_KEY)[A-Z0-9_]*=\S/i, 'gán bí mật'],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\./, 'JWT'],
  [/(^|[\s"'=(])[A-Za-z]:[\\/]/, 'đường dẫn máy Windows'],
  [/(^|[\s"'=(])\/(home|Users|root|var\/folders|tmp)\//, 'đường dẫn máy POSIX'],
];

/** Chuỗi có thể công bố của một lượt (R-VR-9). */
export function publishedStrings(run: Record<string, Schema>): [string, string][] {
  const out: [string, string][] = [];
  for (const s of run.recipe?.command ?? []) out.push(['recipe.command', s]);
  if (run.reason?.message) out.push(['reason.message', run.reason.message]);
  if (run.scope?.filter) out.push(['scope.filter', run.scope.filter]);
  if (run.scope?.name) out.push(['scope.name', run.scope.name]);
  for (const [k, v] of Object.entries(run.environment ?? {})) if (typeof v === 'string') out.push([`environment.${k}`, v]);
  return out;
}

/**
 * Dấu giờ của run_id theo started_at: yyyymmddThhmmssmmmZ.
 * @bizcity-role TST
 */
export function runStamp(iso: string): string {
  const ms = (/\.(\d{1,3})Z$/.exec(iso)?.[1] ?? '').padEnd(3, '0');
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}${ms}Z`;
}

/** Luật R-VR-6…11 (ngoài schema). Chỉ gọi khi bản ghi đã đúng hình. */
export function semanticErrors(run: Record<string, Schema>): RunError[] {
  const errs: RunError[] = [];
  const add = (rule: string, message: string) => errs.push({ rule, message });
  if (run.started_at && run.finished_at && Date.parse(run.finished_at) < Date.parse(run.started_at)) add('R-VR-6', 'finished_at trước started_at');
  const c = run.counts;
  if (c) {
    const sum = c.passed + c.failed + c.skipped + (c.todo ?? 0) + (c.cancelled ?? 0);
    if (sum !== c.total) add('R-VR-7', `passed + failed + skipped + todo + cancelled = ${sum} ≠ total ${c.total}`);
  }
  if (run.started_at && !String(run.run_id).startsWith(runStamp(run.started_at))) add('R-VR-8', `run_id không bắt đầu bằng giờ started_at (${runStamp(run.started_at)})`);
  for (const [where, s] of publishedStrings(run)) for (const [re, what] of LEAKS) if (re.test(s)) add('R-VR-9', `${where}: ${what}`);
  for (const k of ['parent_run_id', 'retry_of', 'comparison_run_id', 'supersedes']) if (run.relations?.[k] && run.relations[k] === run.run_id) add('R-VR-10', `relations.${k} trỏ chính lượt này`);
  const paths = (run.artifacts ?? []).map((a: { path: string }) => a.path);
  if (new Set(paths).size !== paths.length) add('R-VR-11', 'hai artifact trùng đường dẫn');
  return errs;
}

/** Kiểm một manifest theo schema `schema` (bản ghim) + luật ngữ nghĩa. Rỗng = hợp lệ. */
export function checkRunWith(schema: Schema, run: unknown): RunError[] {
  const errs: RunError[] = [];
  if (validateSchema(schema, schema, run).length) {
    const shape = validateSchema(schema, { ...schema.$defs.run, allOf: [] }, run);
    for (const m of shape) errs.push({ rule: 'schema', message: m });
    if (validateSchema(schema, schema.$defs.passNeedsProof, run).length) errs.push({ rule: 'R-VR-3', message: 'PASS thiếu bằng chứng: cần provenance machine, commit, finished_at, duration_ms, exit_code 0, counts.failed 0' });
    if (validateSchema(schema, schema.$defs.failNeedsReason, run).length) errs.push({ rule: 'R-VR-4', message: 'trạng thái không PASS phải có reason { code }' });
    if (shape.length) return errs;
  }
  return [...errs, ...semanticErrors(run as Record<string, Schema>)];
}

/**
 * JSON Merge Patch (RFC 7386) — để dựng ca vector từ bản ghi gốc.
 * @bizcity-role TST
 */
export function mergePatch(target: unknown, patch: Json): Json {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return structuredClone(patch);
  const out: Record<string, Json> = target && typeof target === 'object' && !Array.isArray(target) ? structuredClone(target as Record<string, Json>) : {};
  for (const [k, v] of Object.entries(patch)) { if (v === null) delete out[k]; else out[k] = mergePatch(out[k], v); }
  return out;
}

/**
 * Chạy bộ vector với một hàm kiểm: trả các ca sai (sai kết quả hoặc sai luật).
 * @bizcity-role TST
 */
export function runVectors(check: (run: unknown) => RunError[], vectors: Schema): string[] {
  const bad: string[] = [];
  for (const v of vectors.cases) {
    const errs = check(mergePatch(vectors.bases[v.base], v.patch));
    if (v.valid && errs.length) bad.push(`${v.name}: phải hợp lệ, bị báo ${errs.map((e) => `${e.rule} ${e.message}`).join('; ')}`);
    else if (!v.valid && !errs.length) bad.push(`${v.name}: phải bị chặn (${v.rule}), lại hợp lệ`);
    else if (!v.valid && !errs.some((e) => e.rule === v.rule)) bad.push(`${v.name}: bị chặn nhưng sai luật — cần ${v.rule}, có ${[...new Set(errs.map((e) => e.rule))].join(', ')}`);
  }
  return bad;
}
