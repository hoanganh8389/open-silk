// @bizcity-layer P documents
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-04 06:45 PM Johnny Chu - Chu Hoàng Anh] S002-5 — core.trace.lookup (PHASE-002 G-4, Q-DD-4; PHASE-004 S004-W4-4): truy nguồn chứng từ TRONG MỘT CSDL,
//   chỉ đọc, giao phạm vi vai; gợi ý app kế cho doc_ref không có ở đây để bàn điều tra (web-shell, S006-I4-2) hỏi tiếp bản cài đó.
/**
 * TRUY NGUỒN CHỨNG TỪ — `core.trace.lookup` (quyền `documents:read`, GET /api/v1/trace, MCP chỉ đọc, trợ lý `read`).
 * App gắn: `mountActions(app, TRACE_ACTIONS)` — lõi không tự mở đường.
 *
 * Input: ĐÚNG MỘT trong `docRef` · `traceId` (32 hex) · `requestId`; tuỳ chọn `depth` (0–10, mặc định 5), `maxNodes` (1–500, mặc định 100).
 *   Kiểm "đúng một" ở handler (VALIDATION_ERROR), không `.refine()` trên input — mountActions gọi `input.omit` (LOI-DA-GAP L-138).
 * Điểm bắt đầu:
 *   docRef     chính nó. Không có dấu vết nào trong CSDL (đầu phiếu, phiên bản, đính kèm, liên kết, gói gửi / nhận) ⇒ NOT_FOUND.
 *   traceId    audit_logs.trace_id + event_outbox / event_inbox có traceparent mang trace đó.
 *   requestId  audit_logs.request_id + event_outbox.correlation_id + event_inbox correlationId của gói.
 *              Từ audit: object_id và mọi chuỗi dạng doc_ref trong after_data, giữ những ref CSDL này biết; từ gói: subject / docRef / data.docRef.
 *              Không chạm chứng từ nào ⇒ NOT_FOUND.
 * Duyệt: theo document_links CẢ HAI chiều từ các điểm bắt đầu, theo tầng (depth 0 = điểm bắt đầu), trần độ sâu + trần số nút ⇒ `truncated`
 *   (`truncatedBy`: 'depth' | 'nodes'). Nút "không xem được" không duyệt tiếp (không lộ chuỗi phía sau nó).
 * Nút (`visibility`):
 *   visible   chứng từ của CSDL này trong phạm vi vai: loại, số, ngày, tiêu đề, trạng thái (+ nhóm), đơn vị, lưu trữ, phiên bản mới nhất + số phiên bản,
 *             số tệp đính kèm, lần gửi tới bản cài khác (`deliveries`: bản cài, trạng thái, biên nhận nghiệp vụ) và gói nhận từ bản cài khác (`receipts`).
 *   hidden    có ở CSDL này nhưng ngoài phạm vi chi nhánh của vai (ctx.branchScope, như core.document.list; chứng từ không có đầu phiếu thì chỉ người
 *             không bị giới hạn mới xem): chỉ `key` dạng `hidden-<n>` + nhãn "Không xem được" — không doc_ref, không dữ liệu (Q-DD-4).
 *   external  CSDL này không giữ (chỉ thấy qua liên kết / gói): `nextApp` = gợi ý bản cài nên hỏi tiếp:
 *               via 'inbox'    bản cài đã GỬI gói gắn ref này tới đây (nó giữ bản gốc)
 *               via 'delivery' bản cài đã NHẬN gói gắn ref này từ đây
 *             không có gì gắn ⇒ `known: false` + `askAny` = các bản cài CSDL này từng gửi / nhận (+ bản cài khai trong tiến trình) — nói rõ là chưa biết.
 * Gói "gắn" chứng từ: subject = doc_ref, hoặc `docRef` của phong bì (gói đến), hoặc `data.docRef`.
 * Cạnh: `{ from, to, role, createdAt }` theo `key` của nút (doc_ref, hoặc hidden-<n>).
 */
import { z } from 'zod';
import { sql } from 'kysely';
import { DOC_REF_RE } from '@bizcity/contracts';
import { defineAction, type AnyActionDef } from './actions.js';
import { Errors } from './errors.js';
import { listPeers } from './peer-delivery.js';
import type { Db } from '../db/client.js';

/**
 * Trần mặc định / tối đa của một lần tra.
 * @bizcity-role TRS GRD
 */
export const TRACE_LIMITS = { depth: 5, maxDepth: 10, maxNodes: 100, maxNodesCap: 500, perNodeEvents: 20 } as const;

/**
 * Visibility of a trace node: `visible`, `hidden` (outside the caller's scope) or `external` (held by another installation).
 * @bizcity-role CTR TRS
 */
export type TraceVisibility = 'visible' | 'hidden' | 'external';
/**
 * Outgoing sync delivery attached to a traced document: peer installation, event id and type, status, attempts, time and business outcome.
 * @bizcity-role CTR TRS
 */
export interface TraceDelivery { instance: string; eventId: string; type: string; status: string; attempts: number; at: string; business: string | null }
/**
 * Incoming sync receipt attached to a traced document: source installation, event id and type, inbox state, reason, time and business outcome.
 * @bizcity-role CTR TRS
 */
export interface TraceReceipt { instance: string; eventId: string; type: string; state: string; reason: string | null; at: string; business: string | null }
/**
 * Hint for a referenced document not held here: whether it is known, which installations exchanged it (inbox or delivery), whom to ask and a note.
 * @bizcity-role CTR TRS
 */
export interface TraceHint { known: boolean; instances: { instance: string; via: 'inbox' | 'delivery' }[]; askAny: string[]; note: string }
/**
 * One document in a trace graph: key, doc ref, depth, visibility and, when visible, header fields, version / attachment counts, deliveries, receipts and next-app hint.
 * @bizcity-role CTR TRS
 */
export interface TraceNode {
  key: string; docRef: string | null; depth: number; visibility: TraceVisibility; label?: string;
  type?: string; docNo?: string | null; date?: string | null; title?: string | null; status?: string | null; statusGroup?: string | null; orgUnitCode?: string | null;
  archived?: boolean; hasHeader?: boolean; latestVersion?: number | null; versions?: number; attachments?: number;
  deliveries?: TraceDelivery[]; receipts?: TraceReceipt[]; nextApp?: TraceHint;
}
/**
 * Link between two traced documents with its role and creation time.
 * @bizcity-role CTR TRS
 */
export interface TraceEdge { from: string; to: string; role: string; createdAt: string }
/**
 * Result of a document trace: the query, start nodes, nodes and edges, and whether it was truncated by depth or node limit.
 * @bizcity-role CTR TRS
 */
export interface TraceResult {
  query: { by: 'docRef' | 'traceId' | 'requestId'; value: string };
  start: string[]; nodes: TraceNode[]; edges: TraceEdge[];
  truncated: boolean; truncatedBy: 'depth' | 'nodes' | null; limits: { depth: number; maxNodes: number };
}

const iso = (d: unknown) => new Date(d as string).toISOString();
const isRef = (s: unknown): s is string => typeof s === 'string' && DOC_REF_RE.test(s);
const typeOf = (ref: string) => ref.slice(0, ref.indexOf(':'));

/** Mọi chuỗi dạng doc_ref trong một giá trị JSON (giới hạn độ sâu và số lượng). */
function refsIn(v: unknown, out: Set<string>, depth = 0): void {
  if (depth > 8 || out.size >= 200) return;
  if (isRef(v)) { out.add(v); return; }
  if (Array.isArray(v)) { for (const x of v) refsIn(x, out, depth + 1); return; }
  if (v && typeof v === 'object') for (const x of Object.values(v as Record<string, unknown>)) refsIn(x, out, depth + 1);
}

/** Ref nào CSDL này biết (đầu phiếu, phiên bản, đính kèm, liên kết, gói gửi / nhận gắn ref). */
async function knownRefs(tx: Db, t: string, refs: string[]): Promise<Set<string>> {
  if (!refs.length) return new Set();
  const r = await sql<{ ref: string }>`
    SELECT doc_ref AS ref FROM business_documents WHERE tenant_id = ${t} AND doc_ref = ANY(${refs}::text[])
    UNION SELECT doc_ref FROM document_versions WHERE tenant_id = ${t} AND doc_ref = ANY(${refs}::text[])
    UNION SELECT doc_ref FROM document_attachments WHERE tenant_id = ${t} AND doc_ref = ANY(${refs}::text[])
    UNION SELECT from_ref FROM document_links WHERE tenant_id = ${t} AND from_ref = ANY(${refs}::text[])
    UNION SELECT to_ref FROM document_links WHERE tenant_id = ${t} AND to_ref = ANY(${refs}::text[])
    UNION SELECT x FROM (SELECT unnest(ARRAY[subject, data->>'docRef']) x FROM event_outbox WHERE tenant_id = ${t}
                          AND (subject = ANY(${refs}::text[]) OR data->>'docRef' = ANY(${refs}::text[]))) o WHERE x = ANY(${refs}::text[])
    UNION SELECT x FROM (SELECT unnest(ARRAY[subject, event->>'docRef', event->'data'->>'docRef']) x FROM event_inbox WHERE tenant_id = ${t}
                          AND (subject = ANY(${refs}::text[]) OR event->>'docRef' = ANY(${refs}::text[]) OR event->'data'->>'docRef' = ANY(${refs}::text[]))) i WHERE x = ANY(${refs}::text[])`.execute(tx);
  return new Set(r.rows.map((x) => x.ref));
}

/** Chứng từ chạm bởi một trace / một yêu cầu (audit + gói gửi / nhận). */
async function startFromTrace(tx: Db, t: string, by: 'traceId' | 'requestId', v: string): Promise<string[]> {
  const audit = await sql<{ object_id: string | null; after_data: unknown }>`
    SELECT object_id, after_data FROM audit_logs WHERE tenant_id = ${t} AND ${by === 'traceId' ? sql`trace_id = ${v}` : sql`request_id = ${v}`}
     ORDER BY id LIMIT 200`.execute(tx);
  const fromAudit = new Set<string>();
  for (const a of audit.rows) { if (isRef(a.object_id)) fromAudit.add(a.object_id); refsIn(a.after_data, fromAudit); }
  const known = await knownRefs(tx, t, [...fromAudit]);
  const tp = `00-${v}-%`;
  const ev = await sql<{ a: string | null; b: string | null; c: string | null }>`
    SELECT subject AS a, data->>'docRef' AS b, NULL::text AS c FROM event_outbox
     WHERE tenant_id = ${t} AND ${by === 'traceId' ? sql`trace_parent LIKE ${tp}` : sql`correlation_id = ${v}`}
    UNION ALL
    SELECT subject, event->>'docRef', event->'data'->>'docRef' FROM event_inbox
     WHERE tenant_id = ${t} AND conflict_of IS NULL AND ${by === 'traceId' ? sql`trace_parent LIKE ${tp}` : sql`event->>'correlationId' = ${v}`}
    LIMIT 500`.execute(tx);
  const out = [...fromAudit].filter((r) => known.has(r));
  for (const e of ev.rows) for (const x of [e.a, e.b, e.c]) if (isRef(x) && !out.includes(x)) out.push(x);
  return out;
}

type Info = { visibility: TraceVisibility; head?: Record<string, unknown>; versions: number; latest: number | null; attachments: number };

/** Phân loại một lô ref: có ở đây trong phạm vi / ngoài phạm vi / không ở đây. */
async function classify(tx: Db, t: string, refs: string[], scope: readonly string[] | null): Promise<Map<string, Info>> {
  const out = new Map<string, Info>();
  if (!refs.length) return out;
  const heads = await sql<Record<string, unknown> & { doc_ref: string }>`
    SELECT doc_ref, doc_type, doc_no, doc_date::text AS doc_date, title, status_raw, status, org_unit_code, archived_at IS NOT NULL AS archived
      FROM business_documents WHERE tenant_id = ${t} AND doc_ref = ANY(${refs}::text[])`.execute(tx);
  const vers = await sql<{ doc_ref: string; n: number; latest: number }>`
    SELECT doc_ref, count(*)::int AS n, max(version)::int AS latest FROM document_versions WHERE tenant_id = ${t} AND doc_ref = ANY(${refs}::text[]) GROUP BY doc_ref`.execute(tx);
  const atts = await sql<{ doc_ref: string; n: number }>`
    SELECT doc_ref, count(*)::int AS n FROM document_attachments WHERE tenant_id = ${t} AND doc_ref = ANY(${refs}::text[]) AND archived_at IS NULL GROUP BY doc_ref`.execute(tx);
  const hm = new Map(heads.rows.map((h) => [h.doc_ref, h]));
  const vm = new Map(vers.rows.map((x) => [x.doc_ref, x]));
  const am = new Map(atts.rows.map((x) => [x.doc_ref, x.n]));
  for (const ref of refs) {
    const head = hm.get(ref);
    const v = vm.get(ref);
    const a = am.get(ref) ?? 0;
    let visibility: TraceVisibility;
    if (head) visibility = scope === null || scope.includes(String(head.org_unit_code)) ? 'visible' : 'hidden';
    else if (v || a) visibility = scope === null ? 'visible' : 'hidden'; // không đầu phiếu ⇒ không biết đơn vị ⇒ chỉ người không bị giới hạn
    else visibility = 'external';
    out.set(ref, { visibility, ...(head ? { head } : {}), versions: v?.n ?? 0, latest: v?.latest ?? null, attachments: a });
  }
  return out;
}

/** Gói gửi tới bản cài khác + gói nhận từ bản cài khác, gắn với các ref. */
async function ties(tx: Db, t: string, refs: string[]): Promise<{ out: Map<string, TraceDelivery[]>; inn: Map<string, TraceReceipt[]> }> {
  const out = new Map<string, TraceDelivery[]>();
  const inn = new Map<string, TraceReceipt[]>();
  if (!refs.length) return { out, inn };
  const want = new Set(refs);
  const d = await sql<{ subject: string; data_ref: string | null; consumer: string; event_id: string; type: string; status: string; attempts: number; occurred_at: Date; outcome: string | null }>`
    SELECT o.subject, o.data->>'docRef' AS data_ref, d.consumer, d.event_id::text, o.type, d.status, d.attempts, o.occurred_at, d.business_receipt->>'outcome' AS outcome
      FROM event_outbox o JOIN event_deliveries d ON d.event_id = o.id AND d.tenant_id = o.tenant_id
     WHERE o.tenant_id = ${t} AND d.consumer LIKE 'peer.%' AND (o.subject = ANY(${refs}::text[]) OR o.data->>'docRef' = ANY(${refs}::text[]))
     ORDER BY o.seq DESC LIMIT 1000`.execute(tx);
  for (const x of d.rows) {
    for (const ref of new Set([x.subject, x.data_ref])) {
      if (!ref || !want.has(ref)) continue;
      const l = out.get(ref) ?? []; if (l.length >= TRACE_LIMITS.perNodeEvents) continue;
      l.push({ instance: x.consumer.slice(5), eventId: x.event_id, type: x.type, status: x.status, attempts: x.attempts, at: iso(x.occurred_at), business: x.outcome });
      out.set(ref, l);
    }
  }
  const r = await sql<{ subject: string; ev_ref: string | null; data_ref: string | null; source_instance: string; event_id: string; type: string; state: string; reason: string | null; received_at: Date; outcome: string | null }>`
    SELECT subject, event->>'docRef' AS ev_ref, event->'data'->>'docRef' AS data_ref, source_instance, event_id::text, type, state, reason, received_at,
           business_receipt->>'outcome' AS outcome
      FROM event_inbox
     WHERE tenant_id = ${t} AND conflict_of IS NULL
       AND (subject = ANY(${refs}::text[]) OR event->>'docRef' = ANY(${refs}::text[]) OR event->'data'->>'docRef' = ANY(${refs}::text[]))
     ORDER BY id DESC LIMIT 1000`.execute(tx);
  for (const x of r.rows) {
    for (const ref of new Set([x.subject, x.ev_ref, x.data_ref])) {
      if (!ref || !want.has(ref)) continue;
      const l = inn.get(ref) ?? []; if (l.length >= TRACE_LIMITS.perNodeEvents) continue;
      l.push({ instance: x.source_instance, eventId: x.event_id, type: x.type, state: x.state, reason: x.reason, at: iso(x.received_at), business: x.outcome });
      inn.set(ref, l);
    }
  }
  return { out, inn };
}

/** Các bản cài CSDL này từng gửi tới / nhận từ, cộng bản cài khai trong tiến trình (registerPeer). */
async function knownInstances(tx: Db, t: string): Promise<string[]> {
  const r = await sql<{ i: string }>`
    SELECT DISTINCT substr(consumer, 6) AS i FROM event_deliveries WHERE tenant_id = ${t} AND consumer LIKE 'peer.%'
    UNION SELECT DISTINCT source_instance FROM event_inbox WHERE tenant_id = ${t}`.execute(tx);
  return [...new Set([...r.rows.map((x) => x.i), ...listPeers().map((p) => p.instance)])].sort();
}

/**
 * Gợi ý app kế cho một ref không có ở đây (hàm thuần trên các gói gắn ref).
 * @bizcity-role TRS
 */
export function nextAppHint(deliveries: readonly TraceDelivery[], receipts: readonly TraceReceipt[], installs: readonly string[]): TraceHint {
  const instances: TraceHint['instances'] = [];
  const add = (instance: string, via: 'inbox' | 'delivery') => { if (!instances.some((x) => x.instance === instance)) instances.push({ instance, via }); };
  for (const r of receipts) add(r.instance, 'inbox');
  for (const d of deliveries) add(d.instance, 'delivery');
  if (instances.length) {
    return { known: true, instances, askAny: [], note: instances[0]!.via === 'inbox' ? `Bản cài ${instances[0]!.instance} đã gửi chứng từ này tới đây — hỏi bản cài đó tiếp` : `Đã gửi chứng từ này tới bản cài ${instances[0]!.instance} — hỏi bản cài đó tiếp` };
  }
  return { known: false, instances: [], askAny: [...installs], note: installs.length ? 'Chưa biết bản cài nào giữ chứng từ này — không có gói gửi / nhận nào gắn với nó; hỏi lần lượt các bản cài đã nối' : 'Chưa biết bản cài nào giữ chứng từ này — CSDL này chưa nối với bản cài nào' };
}

/**
 * Tra chuỗi chứng từ trong CSDL này (dùng trong action; `scope` = ctx.branchScope).
 * @bizcity-role TRS DAT
 */
export async function traceLookup(tx: Db, tenantId: string, q: { docRef?: string; traceId?: string; requestId?: string; depth?: number; maxNodes?: number }, scope: readonly string[] | null): Promise<TraceResult> {
  const given = (['docRef', 'traceId', 'requestId'] as const).filter((k) => q[k] !== undefined && q[k] !== '');
  if (given.length !== 1) throw Errors.validation(`Truyền đúng một trong docRef, traceId, requestId (đang có: ${given.join(', ') || 'không có'})`, { field: given[1] ?? 'docRef' });
  const by = given[0]!;
  const value = q[by]!;
  const depth = q.depth ?? TRACE_LIMITS.depth;
  const maxNodes = q.maxNodes ?? TRACE_LIMITS.maxNodes;
  let start: string[];
  if (by === 'docRef') {
    if (!isRef(value)) throw Errors.validation('docRef dạng <module>.<loại>:<id>', { field: 'docRef' });
    if (!(await knownRefs(tx, tenantId, [value])).has(value)) throw Errors.notFound(`chứng từ ${value} trong CSDL này`);
    start = [value];
  } else {
    start = await startFromTrace(tx, tenantId, by, value);
    if (!start.length) throw Errors.notFound(`chứng từ nào gắn với ${by} ${value} trong CSDL này`);
  }

  const info = new Map<string, Info & { depth: number }>();
  let truncatedBy: TraceResult['truncatedBy'] = null;
  const admit = async (refs: string[], d: number): Promise<string[]> => {
    const room = maxNodes - info.size;
    if (refs.length > room) truncatedBy ??= 'nodes';
    const take = refs.slice(0, Math.max(0, room));
    const c = await classify(tx, tenantId, take, scope);
    for (const r of take) info.set(r, { ...c.get(r)!, depth: d });
    return take.filter((r) => info.get(r)!.visibility !== 'hidden'); // nút không xem được: không duyệt tiếp
  };
  let frontier = await admit(start, 0);
  const edges = new Map<string, { from: string; to: string; role: string; createdAt: string }>();
  for (let d = 0; frontier.length; d += 1) {
    const links = await sql<{ from_ref: string; to_ref: string; role: string; created_at: Date }>`
      SELECT from_ref, to_ref, role, created_at FROM document_links
       WHERE tenant_id = ${tenantId} AND (from_ref = ANY(${frontier}::text[]) OR to_ref = ANY(${frontier}::text[])) ORDER BY id`.execute(tx);
    const fresh: string[] = [];
    for (const l of links.rows) for (const r of [l.from_ref, l.to_ref]) if (!info.has(r) && !fresh.includes(r)) fresh.push(r);
    if (fresh.length && d >= depth) truncatedBy ??= 'depth';
    const next = fresh.length && d < depth ? await admit(fresh, d + 1) : [];
    for (const l of links.rows) {
      if (!info.has(l.from_ref) || !info.has(l.to_ref)) continue; // đầu kia vượt trần
      edges.set(`${l.from_ref}\u0000${l.to_ref}\u0000${l.role}`, { from: l.from_ref, to: l.to_ref, role: l.role, createdAt: iso(l.created_at) });
    }
    frontier = next;
  }

  const shown = [...info.entries()].filter(([, i]) => i.visibility !== 'hidden').map(([r]) => r);
  const { out, inn } = await ties(tx, tenantId, shown);
  const installs = [...info.values()].some((i) => i.visibility === 'external') ? await knownInstances(tx, tenantId) : [];
  const keyOf = new Map<string, string>();
  let h = 0;
  const nodes: TraceNode[] = [];
  for (const [ref, i] of info) {
    if (i.visibility === 'hidden') {
      const key = `hidden-${++h}`; keyOf.set(ref, key);
      nodes.push({ key, docRef: null, depth: i.depth, visibility: 'hidden', label: 'Không xem được' });
      continue;
    }
    keyOf.set(ref, ref);
    if (i.visibility === 'external') {
      nodes.push({ key: ref, docRef: ref, depth: i.depth, visibility: 'external', type: typeOf(ref), nextApp: nextAppHint(out.get(ref) ?? [], inn.get(ref) ?? [], installs) });
      continue;
    }
    const hd = i.head;
    nodes.push({
      key: ref, docRef: ref, depth: i.depth, visibility: 'visible', type: hd ? String(hd.doc_type) : typeOf(ref), hasHeader: !!hd,
      docNo: hd ? String(hd.doc_no) : null, date: hd?.doc_date ? String(hd.doc_date).slice(0, 10) : null, title: hd ? String(hd.title) : null,
      status: hd ? String(hd.status_raw) : null, statusGroup: hd ? String(hd.status) : null, orgUnitCode: hd ? String(hd.org_unit_code) : null, archived: hd ? hd.archived === true : false,
      latestVersion: i.latest, versions: i.versions, attachments: i.attachments, deliveries: out.get(ref) ?? [], receipts: inn.get(ref) ?? [],
    });
  }
  return {
    query: { by, value }, start: start.filter((r) => info.has(r)).map((r) => keyOf.get(r)!), nodes,
    edges: [...edges.values()].map((e) => ({ ...e, from: keyOf.get(e.from)!, to: keyOf.get(e.to)! })),
    truncated: truncatedBy !== null, truncatedBy, limits: { depth, maxNodes },
  };
}

const record = z.record(z.string(), z.unknown());
const OUTPUT = z.object({
  query: z.object({ by: z.enum(['docRef', 'traceId', 'requestId']), value: z.string() }), start: z.array(z.string()),
  nodes: z.array(record), edges: z.array(z.object({ from: z.string(), to: z.string(), role: z.string(), createdAt: z.string() })),
  truncated: z.boolean(), truncatedBy: z.enum(['depth', 'nodes']).nullable(), limits: z.object({ depth: z.number(), maxNodes: z.number() }),
});
/**
 * `core.trace.lookup` — chuỗi chứng từ + phiên bản + lần gửi / nhận trong CSDL này, gợi ý app kế; chỉ đọc.
 * @bizcity-role TRS
 */
export const traceLookupAction = defineAction({
  id: 'core.trace.lookup', title: 'Truy nguồn chứng từ', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  description: 'Từ một docRef / traceId / requestId: chuỗi document_links hai chiều (có trần), phiên bản, lần gửi / nhận giữa các bản cài, gợi ý bản cài nên hỏi tiếp. Chỉ CSDL này; ngoài phạm vi vai ⇒ "Không xem được".',
  // Không .refine ở cấp object (L-138): "đúng một trong ba" kiểm ở traceLookup.
  input: z.object({
    docRef: z.string().max(260).optional(),
    traceId: z.string().regex(/^[0-9a-f]{32}$/, 'traceId là 32 ký tự hex').optional(),
    requestId: z.string().trim().min(1).max(128).optional(),
    depth: z.coerce.number().int().min(0).max(TRACE_LIMITS.maxDepth).optional(),
    maxNodes: z.coerce.number().int().min(1).max(TRACE_LIMITS.maxNodesCap).optional(),
  }),
  output: OUTPUT,
  expose: { http: { method: 'GET', path: '/api/v1/trace' }, mcp: true, ai: 'read' },
  async handler(ctx, input) {
    return await traceLookup(ctx.data.tx, ctx.tenant.id, input, ctx.branchScope) as unknown as z.infer<typeof OUTPUT>;
  },
});

/**
 * Action truy nguồn — app gắn bằng `mountActions(app, TRACE_ACTIONS)`.
 * @bizcity-role TRS
 */
export const TRACE_ACTIONS: AnyActionDef[] = [traceLookupAction] as AnyActionDef[];
