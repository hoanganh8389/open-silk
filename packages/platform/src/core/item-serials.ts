// @bizcity-layer P platform
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-10 12:12 AM Johnny Chu - Chu Hoàng Anh] DU-I5 — Item Serial Framework (ADR-0017): cấp / tra định danh từng đơn vị vật lý (`seri_item_id`)
//   và ghi bước vòng đời theo TỪNG đơn vị gắn dòng chứng từ. Bảng `item_serials` + `item_serial_lines` (lõi 0025).
//   Chạy trong giao dịch của action (ctx.data.tx; RLS theo đơn vị). Lõi không giữ tiền / tài khoản / khấu hao — đó là hồ sơ của app.
//   `recordSerialSteps` = `recordItemSteps` (liên kết, phiên bản, sự kiện — không lặp lại) + khoá từng đơn vị + chặn trạng thái + dòng truy vết.
import {
  newId, normalizeSerialNo, ULID_RE, registerSerialInputSchema, lineKeySchema,
  type ItemSerial, type ItemSerialLine, type RegisterSerialInput, type SerialSource,
} from '@bizcity/contracts';
import { sql, type Transaction } from 'kysely';
import type { ActionContext } from './actions.js';
import type { Database } from '../db/types.js';
import { Errors } from './errors.js';
import { definePort, hasPort } from './ports.js';
import { recordItemSteps, type ItemStepResult } from './item-record.js';
import { validateItemStep } from './item-step.js';

/**
 * Cổng ITEM_MASTER — TUỲ CHỌN, app cấp: trả các `item_id` CÓ trong bảng chủ của app. Có cổng ⇒ đăng ký serial cho mặt hàng lạ bị chặn;
 * không có ⇒ vẫn đăng ký, kết quả mang `itemVerified:false` (không im lặng coi là đúng). App giữ bảng chủ thì nên thêm khoá ngoài ở migration của mình.
 * @bizcity-role CTR INT
 */
export interface ItemMasterPort { existing(itemIds: readonly string[]): Promise<readonly string[]> }
/**
 * Optional port `item.master` through which an app confirms which item ids exist in its item master.
 * @bizcity-role INT
 */
export const ITEM_MASTER = definePort<ItemMasterPort>('item.master');

type Tx = Transaction<Database>;
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));
const COLS = ['seri_item_id', 'item_id', 'serial_no', 'serial_ns', 'code', 'source_doc_ref', 'source_line_key', 'source_ordinal', 'created_by', 'created_at'] as const;
type Row = { seri_item_id: string; item_id: string | null; serial_no: string | null; serial_ns: string; code: string | null; source_doc_ref: string | null; source_line_key: string | null; source_ordinal: number | null; created_by: string; created_at: unknown };
const toSerial = (r: Row): ItemSerial => ({
  seriItemId: r.seri_item_id, itemId: r.item_id, serialNo: r.serial_no, serialNs: r.serial_ns, code: r.code,
  source: r.source_doc_ref ? { doc_ref: r.source_doc_ref, line_key: r.source_line_key!, ordinal: Number(r.source_ordinal) } : null,
  createdBy: r.created_by, createdAt: iso(r.created_at),
});
const LINE_COLS = ['seri_item_id', 'item_id', 'doc_ref', 'line_key', 'transition', 'from_state', 'to_state', 'type_key', 'type_version', 'created_by', 'created_at'] as const;
type LineRow = { seri_item_id: string; item_id: string; doc_ref: string; line_key: string; transition: string; from_state: string; to_state: string; type_key: string; type_version: number; created_by: string; created_at: unknown };
const toLine = (r: LineRow): ItemSerialLine => ({
  seriItemId: r.seri_item_id, itemId: r.item_id, docRef: r.doc_ref, lineKey: r.line_key, transition: r.transition, fromState: r.from_state, toState: r.to_state,
  typeKey: r.type_key, typeVersion: Number(r.type_version), createdBy: r.created_by, createdAt: iso(r.created_at),
});
const srcKey = (s: SerialSource) => `${s.doc_ref}|${s.line_key}|${s.ordinal}`;
const MAX_BATCH = 1000;

/**
 * Options for `registerSerialsTx` migrations: `adoptExisting` keeps app-issued serial ids, `allowMissingItem` permits legacy units without an item.
 * @bizcity-role CTR DAT
 */
export interface RegisterOptions {
  /** Chuyển dữ liệu cũ: cho phép `seri_item_id` do app cấp trước đây (giữ ID, không cấp lại). Đường thường để lõi cấp. */
  adoptExisting?: boolean;
  /** Dữ liệu cũ chưa gắn mặt hàng (cách ly): cho phép bỏ `item_id`. Chỉ đi cùng `adoptExisting`. */
  allowMissingItem?: boolean;
}
/**
 * Registered serial unit plus whether it was newly `created` (false on idempotent resend) and whether its item was verified against the item master.
 * @bizcity-role CTR DAT
 */
export type RegisteredSerial = ItemSerial & { created: boolean; itemVerified: boolean };

/**
 * Đăng ký nhiều đơn vị trong giao dịch `tx` của đơn vị `tenantId` — dùng ở action (qua `itemSerials.register`) hoặc việc chuyển dữ liệu của app.
 * Kiểm HẾT trước khi ghi; cùng nguồn (chứng từ, dòng, thứ tự) gửi lại ⇒ trả serial cũ (`created:false`); trùng số hãng trong vùng, trùng mã tem ⇒ CONFLICT.
 * @bizcity-role DAT GRD
 */
export async function registerSerialsTx(tx: Tx, tenantId: string, actor: string, raw: readonly unknown[], opts: RegisterOptions = {}, master?: ItemMasterPort | null): Promise<RegisteredSerial[]> {
  if (!Array.isArray(raw) || !raw.length) throw Errors.validation('Cần ít nhất một đơn vị', { reason: 'SERIAL_INPUT_EMPTY' });
  if (raw.length > MAX_BATCH) throw Errors.validation(`Tối đa ${MAX_BATCH} đơn vị một lần — tách lô`, { reason: 'SERIAL_BATCH_TOO_LARGE' });
  // 1. kiểu
  const inputs: (RegisterSerialInput & { item_id?: string })[] = raw.map((r, i) => {
    const legacy = opts.adoptExisting && opts.allowMissingItem && r && typeof r === 'object' && !('item_id' in r);
    const p = (legacy ? registerSerialInputSchema.omit({ item_id: true }) : registerSerialInputSchema).safeParse(r);
    if (!p.success) throw Errors.validation(`Đơn vị #${i + 1}: ${p.error.issues.map((x) => `${x.path.join('.') || '(gốc)'}: ${x.message}`).join('; ')}`, { reason: 'SERIAL_INPUT_INVALID', index: i });
    if (p.data.seri_item_id && !opts.adoptExisting) throw Errors.validation(`Đơn vị #${i + 1}: seri_item_id do lõi cấp — chỉ việc chuyển dữ liệu cũ (adoptExisting) được giữ ID có sẵn`, { reason: 'SERIAL_ID_NOT_ALLOWED', index: i });
    return p.data as RegisterSerialInput;
  });
  // 2. trùng trong lô
  const seen = new Map<string, number>();
  inputs.forEach((x, i) => {
    const norm = normalizeSerialNo(x.serial_no);
    const keys = [
      x.source ? `src|${srcKey(x.source)}` : null,
      x.code ? `code|${x.code}` : null,
      norm ? ((x.serial_ns ?? '') === '' ? `no|${x.item_id}|${norm}` : `ns|${x.serial_ns}|${norm}`) : null,
      x.seri_item_id ? `id|${x.seri_item_id}` : null,
    ].filter(Boolean) as string[];
    for (const k of keys) {
      const j = seen.get(k);
      if (j !== undefined) throw Errors.validation(`Đơn vị #${i + 1} trùng đơn vị #${j + 1} trong cùng lần đăng ký (${k.split('|')[0]})`, { reason: 'SERIAL_DUPLICATE_IN_BATCH', index: i, other: j });
      seen.set(k, i);
    }
  });
  // 3. mặt hàng có trong bảng chủ (khi app cấp cổng)
  const itemIds = [...new Set(inputs.flatMap((x) => (x.item_id ? [x.item_id] : [])))];
  let itemVerified = false;
  if (master && itemIds.length) {
    const ok = new Set(await master.existing(itemIds));
    const miss = itemIds.filter((id) => !ok.has(id));
    if (miss.length) throw Errors.notFound(`mặt hàng ${miss.slice(0, 5).join(', ')}${miss.length > 5 ? '…' : ''} (ITEM_UNKNOWN: serial chỉ cấp cho mặt hàng có trong Item Master)`);
    itemVerified = true;
  }
  // 4. nguồn đã có ⇒ trả lại (gửi lại / chạy lại)
  const withSrc = inputs.filter((x) => x.source);
  const existingBySrc = new Map<string, Row>();
  if (withSrc.length) {
    const rows = await tx.selectFrom('item_serials').select(COLS).where('tenant_id', '=', tenantId)
      .where('source_doc_ref', 'in', [...new Set(withSrc.map((x) => x.source!.doc_ref))]).execute();
    for (const r of rows as Row[]) existingBySrc.set(`${r.source_doc_ref}|${r.source_line_key}|${r.source_ordinal}`, r);
  }
  for (const [i, x] of inputs.entries()) {
    const old = x.source ? existingBySrc.get(srcKey(x.source)) : undefined;
    if (old && old.item_id !== (x.item_id ?? null)) throw Errors.conflict(`Đơn vị #${i + 1}: nguồn ${srcKey(x.source!)} đã cấp serial ${old.seri_item_id} cho mặt hàng khác`, { reason: 'SERIAL_SOURCE_TAKEN', index: i, seriItemId: old.seri_item_id });
  }
  // 5. trùng số hãng / mã tem với dữ liệu đã có (báo rõ trước khi ghi; đồng thời ⇒ chỉ mục duy nhất chặn ở bước 6)
  const fresh = inputs.map((x, i) => ({ x, i })).filter(({ x }) => !(x.source && existingBySrc.has(srcKey(x.source))));
  const codes = fresh.flatMap(({ x }) => (x.code ? [x.code] : []));
  if (codes.length) {
    const hit = await tx.selectFrom('item_serials').select(['code', 'seri_item_id']).where('tenant_id', '=', tenantId).where('code', 'in', codes).executeTakeFirst();
    if (hit) throw Errors.conflict(`Mã tem ${hit.code} đã thuộc đơn vị ${hit.seri_item_id}`, { reason: 'SERIAL_CODE_TAKEN', code: hit.code });
  }
  for (const { x, i } of fresh) {
    const norm = normalizeSerialNo(x.serial_no);
    if (!norm) continue;
    const ns = x.serial_ns ?? '';
    let q = tx.selectFrom('item_serials').select(['seri_item_id']).where('tenant_id', '=', tenantId).where('serial_norm', '=', norm).where('serial_ns', '=', ns);
    if (ns === '') q = x.item_id ? q.where('item_id', '=', x.item_id) : q.where('item_id', 'is', null);
    const hit = await q.executeTakeFirst();
    if (hit) throw Errors.conflict(`Đơn vị #${i + 1}: số serial ${x.serial_no} đã có ở đơn vị ${hit.seri_item_id} (vùng ${ns || 'theo mặt hàng'})`, { reason: 'SERIAL_NO_TAKEN', index: i, seriItemId: hit.seri_item_id });
  }
  // 6. ghi
  const out: RegisteredSerial[] = new Array(inputs.length);
  for (const [i, x] of inputs.entries()) {
    const old = x.source ? existingBySrc.get(srcKey(x.source)) : undefined;
    if (old) { out[i] = { ...toSerial(old), created: false, itemVerified }; continue; }
    const norm = normalizeSerialNo(x.serial_no);
    let row: Row | undefined;
    try {
      const ins = tx.insertInto('item_serials').values({
        seri_item_id: x.seri_item_id ?? newId('item'), tenant_id: tenantId, item_id: x.item_id ?? null,
        serial_no: norm ? x.serial_no!.trim() : null, serial_norm: norm, serial_ns: x.serial_ns ?? '', code: x.code ?? null,
        source_doc_ref: x.source?.doc_ref ?? null, source_line_key: x.source?.line_key ?? null, source_ordinal: x.source?.ordinal ?? null, created_by: actor,
      });
      row = (x.source
        ? await ins.onConflict((oc) => oc.columns(['tenant_id', 'source_doc_ref', 'source_line_key', 'source_ordinal']).where('source_doc_ref', 'is not', null).doNothing()).returning(COLS).executeTakeFirst()
        : await ins.returning(COLS).executeTakeFirst()) as Row | undefined;
    } catch (e) {
      const c = (e as { code?: string; constraint?: string });
      if (c.code === '23505') throw Errors.conflict(`Đơn vị #${i + 1} vừa trùng với đơn vị do yêu cầu khác ghi (${c.constraint ?? 'duy nhất'}) — tải lại rồi thử lại`, { reason: 'SERIAL_CONCURRENT', index: i, constraint: c.constraint });
      throw e;
    }
    if (!row) { // phiên khác vừa cấp cùng nguồn (ON CONFLICT DO NOTHING đã chờ nó chốt) ⇒ đọc lại
      row = await tx.selectFrom('item_serials').select(COLS).where('tenant_id', '=', tenantId).where('source_doc_ref', '=', x.source!.doc_ref)
        .where('source_line_key', '=', x.source!.line_key).where('source_ordinal', '=', x.source!.ordinal).executeTakeFirstOrThrow() as Row;
      if (row.item_id !== (x.item_id ?? null)) throw Errors.conflict(`Đơn vị #${i + 1}: nguồn đã cấp cho mặt hàng khác`, { reason: 'SERIAL_SOURCE_TAKEN', index: i });
      out[i] = { ...toSerial(row), created: false, itemVerified }; continue;
    }
    out[i] = { ...toSerial(row), created: true, itemVerified };
  }
  return out;
}

// [2026-12-10 03:48 PM Johnny Chu - Chu Hoàng Anh] DU-I5b — gắn / đổi / bỏ mặt hàng của một đơn vị đã đăng ký (ADR-0017 D4, §3 K2–K3 bản sửa):
//   app có hồ sơ riêng trỏ cùng seri_item_id (vd thẻ tài sản của open-ketoan sửa được mặt hàng) giữ item_serials khớp qua đây, không UPDATE thẳng bảng lõi.
/**
 * Options for `assignSerialItemTx`; `reassign` must be true to change or clear an item already assigned, otherwise CONFLICT `SERIAL_ITEM_REASSIGN_REQUIRED`.
 * @bizcity-role CTR DAT
 */
export interface AssignItemOptions {
  /** Đơn vị ĐÃ gắn mặt hàng khác (hoặc bỏ mặt hàng): phải nói rõ là điều chỉnh (D4). Không có ⇒ CONFLICT SERIAL_ITEM_REASSIGN_REQUIRED. */
  reassign?: boolean;
}
/**
 * Result of assigning an item to a serial unit: the updated serial, whether it changed and the previous item id.
 * @bizcity-role CTR DAT
 */
export interface AssignedSerial { serial: ItemSerial; changed: boolean; previousItemId: string | null }

/**
 * Tra nhiều đơn vị theo ID; thiếu thì KHÔNG báo lỗi (khác `get`) — để app hỏi "đã đăng ký chưa" trước khi đăng ký với ID có sẵn.
 * @bizcity-role DAT
 */
export async function serialsByIdTx(tx: Tx, tenantId: string, ids: readonly string[]): Promise<Map<string, ItemSerial>> {
  const out = new Map<string, ItemSerial>();
  if (!ids.length) return out;
  const rows = await tx.selectFrom('item_serials').select(COLS).where('tenant_id', '=', tenantId).where('seri_item_id', 'in', [...new Set(ids)]).execute() as Row[];
  for (const r of rows) out.set(r.seri_item_id, toSerial(r));
  return out;
}

/**
 * Đặt mặt hàng của đơn vị `seriItemId` thành `itemId` (null = bỏ mặt hàng, đơn vị về cách ly). Cùng mặt hàng ⇒ không ghi (`changed:false`).
 * Chưa gắn ⇒ gắn. Đã gắn mặt hàng khác / bỏ ⇒ cần `reassign:true` (đặt `bizcity.serial_reassign` trong giao dịch, trigger của 0025 cho qua).
 * Có cổng ITEM_MASTER ⇒ mặt hàng lạ bị chặn. Khoá dòng (FOR UPDATE) trước khi đọc để hai phiên không đè nhau.
 * @bizcity-role DAT GRD
 */
export async function assignSerialItemTx(tx: Tx, tenantId: string, actor: string, seriItemId: string, itemId: string | null, opts: AssignItemOptions = {}, master?: ItemMasterPort | null): Promise<AssignedSerial> {
  const id = String(seriItemId ?? '');
  if (!ULID_RE.test(id)) throw Errors.validation('seri_item_id không đúng khuôn ULID', { reason: 'SERIAL_ID_INVALID' });
  if (itemId !== null && !ULID_RE.test(String(itemId))) throw Errors.validation('item_id không đúng khuôn ULID', { reason: 'SERIAL_ITEM_INVALID' });
  if (!actor) throw Errors.validation('Thiếu người thao tác', { reason: 'SERIAL_ACTOR_MISSING' });
  const cur = await tx.selectFrom('item_serials').select(COLS).where('tenant_id', '=', tenantId).where('seri_item_id', '=', id).forUpdate().executeTakeFirst() as Row | undefined;
  if (!cur) throw Errors.notFound(`đơn vị ${id} (SERIAL_UNKNOWN)`);
  if (cur.item_id === itemId) return { serial: toSerial(cur), changed: false, previousItemId: cur.item_id };
  if (cur.item_id !== null && !opts.reassign) {
    throw Errors.conflict(`Đơn vị ${id} đang thuộc mặt hàng ${cur.item_id} — đổi${itemId ? ` sang ${itemId}` : ' (bỏ mặt hàng)'} là điều chỉnh, phải gọi với reassign`, { reason: 'SERIAL_ITEM_REASSIGN_REQUIRED', seriItemId: id, itemId: cur.item_id });
  }
  if (itemId !== null && master) {
    const ok = new Set(await master.existing([itemId]));
    if (!ok.has(itemId)) throw Errors.notFound(`mặt hàng ${itemId} (ITEM_UNKNOWN: serial chỉ gắn mặt hàng có trong Item Master)`);
  }
  if (cur.item_id !== null) await sql`SELECT set_config('bizcity.serial_reassign', 'on', true)`.execute(tx);
  try {
    const row = await tx.updateTable('item_serials').set({ item_id: itemId }).where('tenant_id', '=', tenantId).where('seri_item_id', '=', id).returning(COLS).executeTakeFirstOrThrow() as Row;
    // cờ chỉ cho đúng lệnh này: tắt ngay (hỏng thì giao dịch đã huỷ — quay về savepoint cũng hoàn tác set_config cục bộ)
    if (cur.item_id !== null) await sql`SELECT set_config('bizcity.serial_reassign', 'off', true)`.execute(tx);
    return { serial: toSerial(row), changed: true, previousItemId: cur.item_id };
  } catch (e) {
    const c = (e as { code?: string; constraint?: string });
    if (c.code === '23505') throw Errors.conflict(`Đơn vị ${id}: số serial đã có ở mặt hàng ${itemId} (${c.constraint ?? 'duy nhất'})`, { reason: 'SERIAL_NO_TAKEN', seriItemId: id });
    throw e;
  }
}

async function getMany(tx: Tx, tenantId: string, ids: readonly string[]): Promise<ItemSerial[]> {
  if (!ids.length) return [];
  const rows = await tx.selectFrom('item_serials').select(COLS).where('tenant_id', '=', tenantId).where('seri_item_id', 'in', [...new Set(ids)]).execute() as Row[];
  const by = new Map(rows.map((r) => [r.seri_item_id, r]));
  const miss = ids.filter((id) => !by.has(id));
  if (miss.length) throw Errors.notFound(`đơn vị ${miss.slice(0, 5).join(', ')}${miss.length > 5 ? '…' : ''} (SERIAL_UNKNOWN)`);
  return ids.map((id) => toSerial(by.get(id)!));
}

/** Trạng thái hiện tại của từng đơn vị = to_state dòng truy vết mới nhất; chưa có dòng ⇒ null (chưa biết). Một câu cho cả lô. */
async function currentStates(tx: Tx, tenantId: string, ids: readonly string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>(ids.map((id) => [id, null]));
  if (!ids.length) return out;
  const rows = await sql<{ seri_item_id: string; to_state: string }>`
    SELECT DISTINCT ON (seri_item_id) seri_item_id, to_state FROM item_serial_lines
     WHERE tenant_id = ${tenantId} AND seri_item_id = ANY(${[...new Set(ids)]}::text[]) ORDER BY seri_item_id, id DESC`.execute(tx);
  for (const r of rows.rows) out.set(r.seri_item_id, r.to_state);
  return out;
}

/**
 * Một bước theo từng đơn vị: `step` là bước vòng đời chuẩn (ItemStepInput) với `keys.serial` = `seri_item_id`, `keys.qty` = '1'.
 * @bizcity-role CTR DOC
 */
export interface SerialStepEntry { lineKey: string; step: unknown }
/**
 * Result of recording a lifecycle step for one serial unit: the item step result plus serial id, line key, `replay` flag and whether the prior state was known.
 * @bizcity-role CTR DOC
 */
export interface SerialStepResult extends ItemStepResult { seriItemId: string; lineKey: string; replay: boolean; serialStateKnown: boolean }

/**
 * Ghi bước vòng đời cho TỪNG đơn vị, gắn dòng chứng từ (ADR-0017 D6). Thứ tự: (1) kiểm thuần mọi bước + đơn vị, (2) khoá các dòng `item_serials`
 * (FOR UPDATE, thứ tự cố định — hai phiên đồng thời xếp hàng, không bán hai lần), (3) đối chiếu trạng thái hiện tại của từng đơn vị với `fromState`,
 * (4) `recordItemSteps` (liên kết, phiên bản, sự kiện), (5) thêm dòng truy vết. Gửi lại đúng (đơn vị, chứng từ, dòng, chuyển) ⇒ `replay:true`, không ghi đôi.
 * @bizcity-role DOC DAT
 */
export async function recordSerialSteps(ctx: ActionContext, entries: readonly SerialStepEntry[]): Promise<SerialStepResult[]> {
  if (!Array.isArray(entries) || !entries.length) throw Errors.validation('Cần ít nhất một bước', { reason: 'STEP_INVALID' });
  const tx = ctx.data.tx; const tenantId = ctx.tenant.id;
  // 1. kiểm thuần
  const parsed = entries.map((e, i) => {
    const lk = lineKeySchema.safeParse(e?.lineKey);
    if (!lk.success) throw Errors.validation(`Bước #${i + 1}: khoá dòng chứng từ sai — ${lk.error.issues[0]?.message}`, { reason: 'LINE_KEY_INVALID', index: i });
    const c = validateItemStep(e.step);
    if (!c.ok) throw Errors.validation(`Bước #${i + 1}: ${c.issues[0]!.message}`, { reason: c.issues[0]!.reason, index: i, issues: c.issues });
    const s = c.input!;
    if (!s.keys.serial) throw Errors.validation(`Bước #${i + 1}: thiếu keys.serial (= seri_item_id của đơn vị)`, { reason: 'SERIAL_KEY_MISSING', index: i });
    if (!/^1(\.0{1,4})?$/.test(s.keys.qty)) throw Errors.validation(`Bước #${i + 1}: bước theo từng đơn vị có số lượng 1, nhận ${s.keys.qty}`, { reason: 'UNIT_QTY_NOT_ONE', index: i });
    return { lineKey: lk.data, s, to: c.to!, fromInitial: Boolean(c.fromInitial) };
  });
  const pairSeen = new Set<string>();
  for (const [i, p] of parsed.entries()) {
    const k = `${p.s.keys.serial}|${p.s.transition}`;
    if (pairSeen.has(k)) throw Errors.validation(`Bước #${i + 1}: đơn vị ${p.s.keys.serial} có hai bước ${p.s.transition} trong cùng lần ghi`, { reason: 'SERIAL_DUPLICATE_IN_BATCH', index: i });
    pairSeen.add(k);
  }
  // 2. đơn vị có trong đơn vị (tenant), đúng mặt hàng; khoá theo thứ tự cố định
  const ids = [...new Set(parsed.map((p) => p.s.keys.serial!))].sort();
  const locked = (await sql<{ seri_item_id: string; item_id: string | null }>`
    SELECT seri_item_id, item_id FROM item_serials WHERE tenant_id = ${tenantId} AND seri_item_id = ANY(${ids}::text[]) ORDER BY seri_item_id FOR UPDATE`.execute(tx)).rows;
  const by = new Map(locked.map((r) => [r.seri_item_id, r]));
  for (const [i, p] of parsed.entries()) {
    const r = by.get(p.s.keys.serial!);
    if (!r) throw Errors.notFound(`đơn vị ${p.s.keys.serial} (SERIAL_UNKNOWN, bước #${i + 1})`);
    if (r.item_id === null) throw Errors.conflict(`Đơn vị ${r.seri_item_id} chưa gắn mặt hàng (dữ liệu cũ cách ly) — gắn trước khi ghi bước`, { reason: 'SERIAL_ITEM_MISSING', index: i });
    if (r.item_id !== p.s.keys.item_id) throw Errors.conflict(`Bước #${i + 1}: đơn vị ${r.seri_item_id} thuộc mặt hàng ${r.item_id}, không phải ${p.s.keys.item_id}`, { reason: 'SERIAL_ITEM_MISMATCH', index: i });
  }
  // 3. gửi lại? + trạng thái hiện tại
  const docs = [...new Set(parsed.map((p) => p.s.doc))];
  const prior = await tx.selectFrom('item_serial_lines').select(['seri_item_id', 'doc_ref', 'line_key', 'transition']).where('tenant_id', '=', tenantId)
    .where('seri_item_id', 'in', ids).where('doc_ref', 'in', docs).execute();
  const done = new Set(prior.map((r) => `${r.seri_item_id}|${r.doc_ref}|${r.line_key}|${r.transition}`));
  const replay = parsed.map((p) => done.has(`${p.s.keys.serial}|${p.s.doc}|${p.lineKey}|${p.s.transition}`));
  const state = await currentStates(tx, tenantId, ids);
  for (const [i, p] of parsed.entries()) {
    if (replay[i]) continue;
    const cur = state.get(p.s.keys.serial!) ?? null;
    if (cur !== null && cur !== p.s.fromState) {
      throw Errors.conflict(`Đơn vị ${p.s.keys.serial} đang ở trạng thái ${cur}, không đi ${p.s.transition} từ ${p.s.fromState} được (bán / cấp hai lần?)`, { reason: 'SERIAL_STATE_MISMATCH', index: i, current: cur, fromState: p.s.fromState });
    }
  }
  // 4. cổng vòng đời chung (liên kết, phiên bản, sự kiện) — chỉ các bước mới; bước gửi lại đã ghi lần trước
  const fresh = parsed.map((p, i) => ({ p, i })).filter(({ i }) => !replay[i]);
  const res = fresh.length ? await recordItemSteps(ctx, fresh.map(({ p }) => p.s)) : [];
  const resOf = new Map<number, ItemStepResult>(fresh.map(({ i }, n) => [i, res[n]!]));
  // 5. dòng truy vết
  if (fresh.length) {
    await tx.insertInto('item_serial_lines').values(fresh.map(({ p }) => ({
      tenant_id: tenantId, seri_item_id: p.s.keys.serial!, item_id: p.s.keys.item_id, doc_ref: p.s.doc, line_key: p.lineKey, transition: p.s.transition,
      from_state: p.s.fromState, to_state: p.to, type_key: p.s.typeKey, type_version: p.s.typeVersion, created_by: ctx.actor.id,
    }))).onConflict((oc) => oc.columns(['tenant_id', 'seri_item_id', 'doc_ref', 'line_key', 'transition']).doNothing()).execute();
  }
  return parsed.map((p, i) => ({
    ...(resOf.get(i) ?? { transition: p.s.transition, to: p.to, linked: false, stateVerified: false, eventId: null, version: 0 }),
    seriItemId: p.s.keys.serial!, lineKey: p.lineKey, replay: replay[i]!, serialStateKnown: replay[i]! || state.get(p.s.keys.serial!) !== null,
  }));
}

/**
 * API đơn vị cho action của app (tenant + giao dịch lấy từ ctx). Đọc nhiều đơn vị bằng một câu (không N+1).
 * @bizcity-role DAT
 */
export const itemSerials = {
  register(ctx: ActionContext, inputs: readonly unknown[], opts: RegisterOptions = {}): Promise<RegisteredSerial[]> {
    return registerSerialsTx(ctx.data.tx, ctx.tenant.id, ctx.actor.id, inputs, opts, hasPort(ITEM_MASTER) ? ctx.port(ITEM_MASTER) : null);
  },
  get(ctx: ActionContext, ids: readonly string[]): Promise<ItemSerial[]> { return getMany(ctx.data.tx, ctx.tenant.id, ids); },
  /** [2026-12-10 03:48 PM Johnny Chu - Chu Hoàng Anh] DU-I5b — tra theo ID, thiếu thì không báo lỗi. */
  byIds(ctx: ActionContext, ids: readonly string[]): Promise<Map<string, ItemSerial>> { return serialsByIdTx(ctx.data.tx, ctx.tenant.id, ids); },
  /** [2026-12-10 03:48 PM Johnny Chu - Chu Hoàng Anh] DU-I5b — gắn / đổi / bỏ mặt hàng của đơn vị (đổi, bỏ ⇒ reassign). */
  assign(ctx: ActionContext, seriItemId: string, itemId: string | null, opts: AssignItemOptions = {}): Promise<AssignedSerial> {
    return assignSerialItemTx(ctx.data.tx, ctx.tenant.id, ctx.actor.id, seriItemId, itemId, opts, hasPort(ITEM_MASTER) ? ctx.port(ITEM_MASTER) : null);
  },
  /** Tìm theo mã tem, hoặc theo số hãng trong vùng (`serial_ns` rỗng ⇒ cần `item_id`). Không thấy ⇒ null. */
  async find(ctx: ActionContext, q: { code: string } | { serial_no: string; serial_ns?: string; item_id?: string }): Promise<ItemSerial | null> {
    let s = ctx.data.tx.selectFrom('item_serials').select(COLS).where('tenant_id', '=', ctx.tenant.id);
    if ('code' in q) s = s.where('code', '=', q.code);
    else {
      const norm = normalizeSerialNo(q.serial_no); const ns = q.serial_ns ?? '';
      if (!norm) return null;
      if (ns === '' && !q.item_id) throw Errors.validation('Tìm theo số serial trong vùng mặt hàng cần item_id', { reason: 'SERIAL_SCOPE_MISSING' });
      s = s.where('serial_norm', '=', norm).where('serial_ns', '=', ns);
      if (ns === '') s = s.where('item_id', '=', q.item_id!);
    }
    const r = await s.executeTakeFirst() as Row | undefined;
    return r ? toSerial(r) : null;
  },
  /** Các đơn vị của một mặt hàng, theo thứ tự cấp; trang theo `after` (seri_item_id cuối trang trước). */
  async ofItem(ctx: ActionContext, itemId: string, page: { limit?: number; after?: string } = {}): Promise<ItemSerial[]> {
    const limit = Math.min(Math.max(page.limit ?? 100, 1), 1000);
    let s = ctx.data.tx.selectFrom('item_serials').select(COLS).where('tenant_id', '=', ctx.tenant.id).where('item_id', '=', itemId);
    if (page.after) s = s.where('seri_item_id', '>', page.after);
    return (await s.orderBy('seri_item_id').limit(limit).execute() as Row[]).map(toSerial);
  },
  /** Hành trình một đơn vị: mọi dòng chứng từ nó đi qua, cũ → mới. */
  async history(ctx: ActionContext, seriItemId: string): Promise<ItemSerialLine[]> {
    return (await ctx.data.tx.selectFrom('item_serial_lines').select(LINE_COLS).where('tenant_id', '=', ctx.tenant.id).where('seri_item_id', '=', seriItemId).orderBy('id').execute() as LineRow[]).map(toLine);
  },
  /** Chiều ngược: các đơn vị trên một chứng từ (hoặc một dòng của nó). */
  async ofDocument(ctx: ActionContext, docRef: string, lineKey?: string): Promise<ItemSerialLine[]> {
    let s = ctx.data.tx.selectFrom('item_serial_lines').select(LINE_COLS).where('tenant_id', '=', ctx.tenant.id).where('doc_ref', '=', docRef);
    if (lineKey) s = s.where('line_key', '=', lineKey);
    return (await s.orderBy('id').execute() as LineRow[]).map(toLine);
  },
  /** Trạng thái hiện tại của nhiều đơn vị (null = chưa có bước nào). */
  states(ctx: ActionContext, ids: readonly string[]): Promise<Map<string, string | null>> { return currentStates(ctx.data.tx, ctx.tenant.id, ids); },
};
