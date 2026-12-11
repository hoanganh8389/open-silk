// @bizcity-layer P platform
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 11:40 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-4b — CỔNG GHI bước vòng đời vật phẩm (PHASE-005 · 32 §4–§5, chủ chốt Q-UIF-9…13): chạy TRONG giao dịch của action của app.
//   Cổng chạy TRƯỚC, app ghi bản ghi của mình SAU (Q-UIF-13): ITEM_STATE phải đọc trước khi app trừ số lượng, nếu không đếm hai lần.
//   Không bảng mới, không cột mới: dấu vết là `document_links` + `document_versions` + `event_outbox` (đều có sẵn). Trạng thái / số lượng / giá trị ở lại bảng của app.
//   Q-UIF-9: ITEM_STATE TUỲ CHỌN — độ chặt do lớp nghiệp vụ quyết (`requireState`); lõi chỉ cung cấp cơ chế + cờ `stateVerified`.
//   Q-UIF-11: MỘT sự kiện / chứng từ / chuyển (`<module>.item.stepped`), `items[]` ≤ 200, vượt ⇒ tách lô; `dedupeKey` có số lô.
//   Toàn bộ kiểm hợp lệ chạy HẾT trước khi ghi gì (không ghi nửa chừng); lỗi ném ⇒ giao dịch của action huỷ cả.
import {
  docRefModule, itemStepDedupeKey, qtyAdd, qtyCmp, splitItemStepBatches,
  type DocLinkRole, type ItemStepInput,
} from '@bizcity/contracts';
import type { ActionContext } from './actions.js';
import { Errors } from './errors.js';
import { definePort, hasPort } from './ports.js';
import { validateItemStep, type ItemStepCheck } from './item-step.js';

/**
 * Một ô số lượng cần đối chiếu: số `item_id` đang ở `state` (và, nếu có, theo vị trí / lô / serial / người giữ).
 * @bizcity-role CTR DOC
 */
export interface ItemStateQuery { item_id: string; state: string; location?: string; lot?: string; serial?: string; holder?: string }
/**
 * Cổng ITEM_STATE — TUỲ CHỌN, do app cấp (`providePort`). `qtyIn` trả chuỗi thập phân (đơn vị nhỏ nhất), hoặc **`null` = app KHÔNG theo dõi ô này**
 * (ví dụ trạng thái chứng từ như `ordered`): bước vẫn chạy, `stateVerified:false`, không chặn. Chọn ô nào kiểm = quyết định của lớp nghiệp vụ (Q-UIF-9).
 * @bizcity-role CTR DOC
 */
export interface ItemStatePort { qtyIn(q: ItemStateQuery): Promise<string | null>; qtyInMany?(qs: ItemStateQuery[]): Promise<(string | null)[]> }
/**
 * Port token `item.state` for the optional app-provided `ItemStatePort` used to verify item quantities in a state before recording a step.
 * @bizcity-role CTR DOC
 */
export const ITEM_STATE = definePort<ItemStatePort>('item.state');

/**
 * Result of recording one item step: transition, target state, whether it was linked and state-verified, the outbox event id (or `null`) and the saved document version.
 * @bizcity-role CTR DOC
 */
export interface ItemStepResult {
  transition: string; to: string;
  /** Có nối `document_links` tới chứng từ bước trước. */
  linked: boolean;
  /** Đã đối chiếu `fromState` với ITEM_STATE (false = chưa kiểm được, KHÔNG phải "đúng"). */
  stateVerified: boolean;
  /** id sự kiện outbox; null khi đã phát trước đó (dedupe) hoặc dry-run không có. */
  eventId: string | null;
  /** Phiên bản chứng từ vừa chụp (chứa loại + phiên bản + khoá của bước). */
  version: number;
}

const bucketKey = (k: ItemStateQuery) => JSON.stringify([k.item_id, k.state, k.location ?? '', k.lot ?? '', k.serial ?? '', k.holder ?? '']);

/** Chứng từ `ref` có trong đơn vị: có đầu phiếu, hoặc đã có phiên bản / liên kết. */
async function docKnown(ctx: ActionContext, ref: string): Promise<boolean> {
  try { await ctx.documents.get(ref); return true; } catch (e) { if ((e as { code?: string }).code !== 'NOT_FOUND') throw e; }
  if ((await ctx.documents.versions(ref)).length) return true;
  return (await ctx.documents.links(ref)).length > 0;
}

/**
 * Ghi MỘT nhóm bước (thường là các dòng của một chứng từ). Thứ tự: (1) kiểm thuần TẤT CẢ bước, (2) `prev` có trong đơn vị,
 * (3) đối chiếu ITEM_STATE theo TỪNG Ô (cộng dồn các dòng cùng ô trong lần gọi), (4) nối `document_links`, (5) chụp phiên bản mỗi chứng từ,
 * (6) phát sự kiện (một / chứng từ / chuyển). Bước nào sai ⇒ ném lỗi, chưa ghi gì.
 * `ctx.documents` chỉ ghi chứng từ của module của action (`doc` thuộc module khác ⇒ VALIDATION của runtime); loại sự kiện lấy theo module của `doc`.
 * @bizcity-role DOC EVT
 */
export async function recordItemSteps(ctx: ActionContext, steps: readonly unknown[]): Promise<ItemStepResult[]> {
  if (!Array.isArray(steps) || !steps.length) throw Errors.validation('Cần ít nhất một bước', { reason: 'STEP_INVALID' });
  // 1. kiểm thuần — hết rồi mới ghi
  const checks: ItemStepCheck[] = steps.map((raw, i) => {
    const c = validateItemStep(raw);
    if (!c.ok) {
      const first = c.issues[0]!;
      const e = first.code === 'NOT_FOUND' ? Errors.notFound(first.message) : first.code === 'FORBIDDEN' ? Errors.forbidden(first.message)
        : first.code === 'CONFLICT' ? Errors.conflict(first.message, { reason: first.reason, field: first.field, index: i, issues: c.issues })
        : Errors.validation(first.message, { reason: first.reason, field: first.field, index: i, issues: c.issues });
      throw e;
    }
    return c;
  });
  const items = checks.map((c) => c.input as ItemStepInput);

  // 2. chứng từ bước trước phải có trong đơn vị
  for (const prev of new Set(items.flatMap((s) => (s.prev ? [s.prev] : [])))) {
    if (!(await docKnown(ctx, prev))) throw Errors.notFound(`chứng từ bước trước ${prev} (PREV_UNKNOWN: app chỉ giữ chứng từ ở bảng riêng phải mirror() đầu phiếu trước)`);
  }

  // 3. ITEM_STATE (tuỳ chọn): cộng dồn theo ô, so một lần
  const port = hasPort(ITEM_STATE) ? ctx.port(ITEM_STATE) : null;
  const verified: boolean[] = items.map(() => false);
  const wantState = items.some((_, i) => !checks[i]!.fromInitial);
  if (!port && items.some((s, i) => s.requireState && !checks[i]!.fromInitial)) {
    throw Errors.conflict('Bước yêu cầu đối chiếu trạng thái (requireState) nhưng app chưa cấp cổng ITEM_STATE', { reason: 'STATE_PORT_MISSING' });
  }
  if (port && wantState) {
    const need = new Map<string, { q: ItemStateQuery; qty: string; idx: number[] }>();
    items.forEach((s, i) => {
      if (checks[i]!.fromInitial) return;
      const q: ItemStateQuery = { item_id: s.keys.item_id, state: s.fromState, ...(s.keys.location ? { location: s.keys.location } : {}), ...(s.keys.lot ? { lot: s.keys.lot } : {}), ...(s.keys.serial ? { serial: s.keys.serial } : {}), ...(s.keys.holder ? { holder: s.keys.holder } : {}) };
      const k = bucketKey(q); const cur = need.get(k);
      if (cur) { cur.qty = qtyAdd(cur.qty, s.keys.qty); cur.idx.push(i); } else need.set(k, { q, qty: s.keys.qty, idx: [i] });
    });
    const list = [...need.values()];
    const have = port.qtyInMany ? await port.qtyInMany(list.map((x) => x.q)) : await Promise.all(list.map((x) => port.qtyIn(x.q)));
    if (have.length !== list.length) throw Errors.validation('ITEM_STATE.qtyInMany trả sai số phần tử', { reason: 'STATE_PORT_BAD' });
    list.forEach((x, n) => {
      if (have[n] === null) return; // app không theo dõi ô này: không chặn, không đánh dấu đã kiểm
      if (qtyCmp(have[n]!, x.qty) < 0) throw Errors.conflict(`Không đủ ${x.q.item_id} ở trạng thái ${x.q.state}: có ${have[n]}, cần ${x.qty}`, { reason: 'STATE_INSUFFICIENT', have: have[n], need: x.qty, item_id: x.q.item_id, state: x.q.state });
      for (const i of x.idx) verified[i] = true;
    });
  }

  // 4. liên kết (ON CONFLICT DO NOTHING ở documents.link ⇒ chạy lại không nhân đôi)
  const linkSeen = new Set<string>();
  for (const [i, s] of items.entries()) {
    const role = checks[i]!.link as DocLinkRole | undefined;
    if (!role || !s.prev) continue;
    const key = `${s.doc}|${s.prev}|${role}`;
    if (linkSeen.has(key)) continue;
    linkSeen.add(key);
    await ctx.documents.link(s.doc, s.prev, role);
  }

  // 5. chụp phiên bản mỗi chứng từ: loại + phiên bản + khoá của mọi bước của chứng từ đó (bằng chứng bất biến, R-STD-UIF-8)
  const byDoc = new Map<string, number[]>();
  items.forEach((s, i) => byDoc.set(s.doc, [...(byDoc.get(s.doc) ?? []), i]));
  const versionOf = new Map<string, number>();
  for (const [doc, idx] of byDoc) {
    const app = idx.map((i) => items[i]!.snapshot).filter((x) => x !== undefined);
    const version = await ctx.documents.saveVersion(doc, {
      steps: idx.map((i) => ({ typeKey: items[i]!.typeKey, typeVersion: items[i]!.typeVersion, transition: items[i]!.transition, from: items[i]!.fromState, to: checks[i]!.to, keys: items[i]!.keys })),
      ...(app.length ? { app } : {}),
    });
    versionOf.set(doc, version);
  }

  // 6. sự kiện: một / (chứng từ, chuyển, từ, tới), tách lô ≤ 200
  const groups = new Map<string, number[]>();
  items.forEach((s, i) => { const k = `${s.doc}|${s.transition}|${s.fromState}|${checks[i]!.to}`; groups.set(k, [...(groups.get(k) ?? []), i]); });
  const eventOf: (string | null)[] = items.map(() => null);
  for (const idx of groups.values()) {
    const first = items[idx[0]!]!; const to = checks[idx[0]!]!.to!;
    const mod = docRefModule(first.doc);
    for (const [b, batch] of splitItemStepBatches(idx).entries()) {
      const id = await ctx.events.emit(`${mod}.item.stepped`, {
        transition: first.transition, from: first.fromState, to, stateVerified: batch.every((i) => verified[i]),
        items: batch.map((i) => ({ item_id: items[i]!.keys.item_id, qty: items[i]!.keys.qty, uom: items[i]!.keys.uom, purpose: items[i]!.keys.purpose, typeKey: items[i]!.typeKey, typeVersion: items[i]!.typeVersion })),
      }, { subject: first.doc, dedupeKey: itemStepDedupeKey(first.doc, first.transition, b) });
      for (const i of batch) eventOf[i] = id;
    }
  }

  return items.map((s, i) => ({ transition: s.transition, to: checks[i]!.to!, linked: Boolean(checks[i]!.link && s.prev), stateVerified: verified[i]!, eventId: eventOf[i] ?? null, version: versionOf.get(s.doc)! }));
}

/**
 * Ghi MỘT bước — là `recordItemSteps` với một phần tử.
 * @bizcity-role DOC EVT
 */
export async function recordItemStep(ctx: ActionContext, step: unknown): Promise<ItemStepResult> {
  return (await recordItemSteps(ctx, [step]))[0]!;
}
