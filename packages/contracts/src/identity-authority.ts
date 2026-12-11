// @bizcity-layer P contracts
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-11-30 05:56 PM Johnny Chu - Chu Hoàng Anh] S007-T-6 — hợp đồng định danh + chủ dữ liệu dưới dạng hàm thuần, chạy bằng vector chung
// (vectors/identity-authority.vectors.json) TRƯỚC khi viết sổ nhận / feed / chuyển chủ (T-10, T-11). Một bản luật, mọi hiện thực (TS, PHP, SQL) chạy cùng vector.
//   resolveCodeAt        ADR-0008 D5: (mã, ngày) ⇒ đúng một khoảng hiệu lực — current · superseded · not_yet · not_found · conflict (vi phạm D4)
//   decideLocalWrite     ADR-0002 §2: ai được ghi một trục ở bản cài này (local + đúng instance)
//   decideIncomingChange ADR-0002 §5 + ADR-0008 D5.5: bản chiếu nhận thay đổi từ chủ — đúng chủ, đúng epoch; sai ⇒ lý do để cách ly, không ghi đè

/**
 * Một khoảng hiệu lực của mã: `ref` là bản ghi mà mã trỏ tới; ngày dạng `YYYY-MM-DD`, `validTo` không gồm (null = đang dùng).
 * @bizcity-role CTR EVT
 */
export interface CodeRange<R = string> { ref: R; validFrom: string; validTo: string | null }
/**
 * What a code means on a given date: current, superseded, not yet valid, not found, or conflicting ranges.
 * @bizcity-role CTR EVT
 */
export type CodeAtStatus = 'current' | 'superseded' | 'not_yet' | 'not_found' | 'conflict';
/**
 * Result of resolving a code on a date: status, the validity range found, and the conflicting references when there is a conflict.
 * @bizcity-role CTR EVT
 */
export interface CodeAt<R = string> { status: CodeAtStatus; range: CodeRange<R> | null; refs?: R[] }

const covers = (r: CodeRange<unknown>, day: string) => r.validFrom <= day && (r.validTo === null || r.validTo > day);

/**
 * Tra mã tại ngày `day`:
 * - có khoảng phủ `day` ⇒ `current` (hai khoảng phủ cùng ngày mà khác bản ghi ⇒ `conflict`, kèm `refs` — mã bị cấp lại, trái D4);
 * - mọi khoảng bắt đầu sau `day` ⇒ `not_yet`, trả khoảng bắt đầu sớm nhất;
 * - còn lại ⇒ `superseded`, trả khoảng đã bắt đầu GẦN `day` nhất (không lấy khoảng tương lai, kể cả khi mã tạm ngừng rồi dùng lại).
 * @bizcity-role GRD EVT
 */
export function resolveCodeAt<R>(ranges: readonly CodeRange<R>[], day: string): CodeAt<R> {
  if (!ranges.length) return { status: 'not_found', range: null };
  const hits = ranges.filter((r) => covers(r, day));
  if (hits.length) {
    const refs = [...new Set(hits.map((h) => JSON.stringify(h.ref)))];
    const latest = hits.reduce((a, b) => (b.validFrom > a.validFrom ? b : a));
    return refs.length > 1 ? { status: 'conflict', range: latest, refs: hits.map((h) => h.ref) } : { status: 'current', range: latest };
  }
  const started = ranges.filter((r) => r.validFrom <= day);
  if (!started.length) return { status: 'not_yet', range: ranges.reduce((a, b) => (b.validFrom < a.validFrom ? b : a)) };
  return { status: 'superseded', range: started.reduce((a, b) => (b.validFrom > a.validFrom ? b : a)) };
}

/**
 * Chủ một trục như bản cài này thấy (khớp `DataAuthority` của master-data-core).
 * @bizcity-role CTR EVT
 */
export interface AuthorityView { ownerInstance: string; epoch: number; state: 'local' | 'transferring' | 'replica' }
/**
 * Why this installation may not write an identity axis now: it is being transferred, or this installation only holds a read-only copy.
 * @bizcity-role CTR EVT
 */
export type LocalWriteReason = 'AXIS_TRANSFERRING' | 'AXIS_READ_ONLY';

/**
 * Bản cài `instance` có được ghi trục này không. Chưa có dòng chủ ⇒ được (app đứng riêng, ensureLocal tạo sau).
 * @bizcity-role GRD EVT
 */
export function decideLocalWrite(a: AuthorityView | undefined, instance: string): { ok: true } | { ok: false; reason: LocalWriteReason } {
  if (!a) return { ok: true };
  if (a.state === 'transferring') return { ok: false, reason: 'AXIS_TRANSFERRING' };
  if (a.state === 'replica' || a.ownerInstance !== instance) return { ok: false, reason: 'AXIS_READ_ONLY' };
  return { ok: true };
}

/**
 * Why an incoming change from the owner is quarantined: not a replica, not from the owner, stale epoch, or epoch ahead.
 * @bizcity-role CTR EVT
 */
export type IncomingReason = 'NOT_REPLICA' | 'NOT_OWNER' | 'STALE_EPOCH' | 'EPOCH_AHEAD';

/**
 * Bản chiếu nhận một thay đổi danh mục `{fromInstance, epoch}` (D5.5: mọi thay đổi mang version + epoch).
 * Chỉ nhận khi: trục đang là bản chiếu, người gửi đúng là chủ, epoch bằng epoch đang biết.
 * - `NOT_REPLICA`: mình là chủ (hoặc đang chuyển) ⇒ thay đổi từ ngoài là đề xuất, không phải lệnh ghi;
 * - `NOT_OWNER`: người gửi không phải chủ ⇒ đẩy trái phép;
 * - `STALE_EPOCH`: epoch cũ ⇒ chủ cũ sau khi chuyển, bỏ (ghi bằng chứng);
 * - `EPOCH_AHEAD`: epoch mới hơn mình biết ⇒ chưa nhận bản ghi chuyển chủ, cách ly chờ đối soát — không tự nâng epoch.
 * @bizcity-role GRD EVT
 */
export function decideIncomingChange(a: AuthorityView | undefined, change: { fromInstance: string; epoch: number }): { accept: true } | { accept: false; reason: IncomingReason } {
  if (!a || a.state !== 'replica') return { accept: false, reason: 'NOT_REPLICA' };
  if (change.fromInstance !== a.ownerInstance) return { accept: false, reason: 'NOT_OWNER' };
  if (change.epoch < a.epoch) return { accept: false, reason: 'STALE_EPOCH' };
  if (change.epoch > a.epoch) return { accept: false, reason: 'EPOCH_AHEAD' };
  return { accept: true };
}

// [2026-11-30 09:30 PM Johnny Chu - Chu Hoàng Anh] S007-T-11 — chuyển chủ dữ liệu (S004-DB-4, NC-008 ADR-P3 §3, PHASE-005 · 35 §2, 36 §5.2) thành hàm thuần + vector:
//   decideTransition  ba bước hợp lệ: freeze (local ⇒ transferring, chỉ chủ hiện tại), cancel (transferring ⇒ local), activate (transferring ⇒ replica,
//                     đổi chủ, epoch + 1); không quay ngược replica ⇒ local (ADR-P3 §5). Khớp trigger bizcity_data_authority_guard (0007) — trigger là lưới cuối.
//   proposeMapping    đề xuất ánh xạ local ⇒ canonical CHỈ theo (kind, code) khớp chính xác (ADR-P2 §8: không ghép theo tên / mã số thuế / barcode);
//                     trùng mã ở một phía ⇒ mơ hồ, người duyệt quyết; thiếu ⇒ danh sách riêng.
// [2026-11-30 11:25 PM Johnny Chu - Chu Hoàng Anh] L-96 — mô hình chu-du-lieu (tools/kiem-mo-hinh.mjs) tìm ra: kích hoạt TỰ đặt epoch = epoch A + 1 trong khi chủ mới vẫn phát epoch của nó ⇒ bản chiếu cách ly
//   MỌI thay đổi của chủ mới (STALE_EPOCH) vĩnh viễn. Sửa: chủ mới NHẬN trước (accept: epoch = max(epoch mình, epoch bên giao) + 1, công bố epoch đó),
//   bản chiếu kích hoạt với ĐÚNG epoch chủ mới công bố (phải lớn hơn epoch của mình).
/**
 * An ownership transition of an identity axis: freeze, cancel, activate, accept, or follow the new owner (replicas).
 * @bizcity-role CTR EVT
 */
export type TransitionOp =
  | { op: 'freeze'; instance: string; to: string }
  | { op: 'cancel'; instance: string }
  | { op: 'activate'; instance: string; to: string; epoch: number }
  | { op: 'accept'; instance: string; fromEpoch: number }
  // [2026-12-01 02:05 PM Johnny Chu - Chu Hoàng Anh] L-98 — bản chiếu KHÔNG tham gia chuyển chủ theo chủ mới (chủ duyệt 2026-12-01: bước thủ công)
  | { op: 'follow'; instance: string; to: string; epoch: number };
/**
 * Why an ownership transition was refused (no authority, not owner, not local, not transferring, same owner, wrong target, final replica, epoch not ahead…).
 * @bizcity-role CTR EVT
 */
export type TransitionReason = 'NO_AUTHORITY' | 'NOT_OWNER' | 'NOT_LOCAL' | 'NOT_TRANSFERRING' | 'SAME_OWNER' | 'TARGET_MISMATCH' | 'REPLICA_FINAL' | 'EPOCH_NOT_AHEAD' | 'NOT_REPLICA';
/**
 * Decide an ownership transition of an identity axis and return the next authority view, or the reason it is refused. Epochs only move forward. Pure function.
 * @bizcity-role GRD EVT
 */
export function decideTransition(a: AuthorityView | undefined, x: TransitionOp, target?: string | null):
  { ok: true; next: AuthorityView } | { ok: false; reason: TransitionReason } {
  if (!a) return { ok: false, reason: 'NO_AUTHORITY' };
  // [2026-12-01 02:05 PM Johnny Chu - Chu Hoàng Anh] L-98 — follow: chỉ bản chiếu; vẫn là bản chiếu (không bao giờ thành chủ — ADR-P3 §5); chủ mới ≠ chính mình;
  //   epoch lấy từ chủ mới công bố và phải LỚN HƠN epoch đang biết (chặn quay về chủ cũ / epoch cũ). Cùng chủ + epoch lớn hơn cũng hợp lệ (chủ đã nhận lại).
  if (x.op === 'follow') {
    if (a.state !== 'replica') return { ok: false, reason: 'NOT_REPLICA' };
    if (x.to === x.instance) return { ok: false, reason: 'SAME_OWNER' };
    if (!Number.isInteger(x.epoch) || x.epoch <= a.epoch) return { ok: false, reason: 'EPOCH_NOT_AHEAD' };
    return { ok: true, next: { ownerInstance: x.to, epoch: x.epoch, state: 'replica' } };
  }
  if (a.state === 'replica') return { ok: false, reason: 'REPLICA_FINAL' };
  if (a.ownerInstance !== x.instance) return { ok: false, reason: 'NOT_OWNER' };
  // [2026-11-30 11:25 PM Johnny Chu - Chu Hoàng Anh] L-96 — phía CHỦ MỚI nhận chủ: còn là chủ local của mình, nâng epoch vượt epoch bên giao (để thay đổi của mình được bản chiếu nhận)
  if (x.op === 'accept') {
    if (a.state !== 'local') return { ok: false, reason: 'NOT_LOCAL' };
    return { ok: true, next: { ...a, epoch: Math.max(a.epoch, x.fromEpoch) + 1 } };
  }
  if (x.op === 'freeze') {
    if (a.state !== 'local') return { ok: false, reason: 'NOT_LOCAL' };
    if (x.to === a.ownerInstance) return { ok: false, reason: 'SAME_OWNER' };
    return { ok: true, next: { ...a, state: 'transferring' } };
  }
  if (a.state !== 'transferring') return { ok: false, reason: 'NOT_TRANSFERRING' };
  if (x.op === 'cancel') return { ok: true, next: { ...a, state: 'local' } };
  if (target && x.to !== target) return { ok: false, reason: 'TARGET_MISMATCH' };
  // [2026-11-30 11:25 PM Johnny Chu - Chu Hoàng Anh] L-96 — epoch lấy từ chủ mới, không tự cộng
  if (!Number.isInteger(x.epoch) || x.epoch <= a.epoch) return { ok: false, reason: 'EPOCH_NOT_AHEAD' };
  return { ok: true, next: { ownerInstance: x.to, epoch: x.epoch, state: 'replica' } };
}

/**
 * A record to map between two installations: id, code and optional kind.
 * @bizcity-role CTR EVT
 */
export interface MappingRecord { id: string; code: string; kind?: string }
/**
 * Proposed mapping of local records to the new owner's records, by exact (kind, code) match only: exact pairs, ambiguous codes for a person to choose, and records found on one side only.
 * @bizcity-role CTR EVT
 */
export interface MappingProposal {
  /** cặp khớp đúng một-một theo (kind, code) */
  exact: { localId: string; remoteId: string; code: string; kind: string }[];
  /** (kind, code) có nhiều bản ghi ở một phía ⇒ người duyệt chọn */
  ambiguous: { code: string; kind: string; localIds: string[]; remoteIds: string[] }[];
  /** local không có ở chủ mới ⇒ đề xuất tạo ở chủ mới / người duyệt */
  localOnly: string[];
  /** chủ mới có mà local không có ⇒ chỉ là dữ liệu mới, nhận qua feed */
  remoteOnly: string[];
}
/**
 * Đề xuất ánh xạ theo (kind, code) khớp CHÍNH XÁC (phân biệt hoa thường, ADR-0008 Q-ID-1). Kết quả sắp theo id để chạy lại ra giống nhau.
 * @bizcity-role GRD EVT
 */
export function proposeMapping(local: readonly MappingRecord[], remote: readonly MappingRecord[]): MappingProposal {
  const key = (r: MappingRecord) => `${r.kind ?? ''}\u0000${r.code}`;
  const group = (rs: readonly MappingRecord[]) => { const m = new Map<string, MappingRecord[]>(); for (const r of rs) { const k = key(r); (m.get(k) ?? m.set(k, []).get(k)!).push(r); } return m; };
  const L = group(local), R = group(remote);
  const out: MappingProposal = { exact: [], ambiguous: [], localOnly: [], remoteOnly: [] };
  const ids = (rs: MappingRecord[] | undefined) => (rs ?? []).map((r) => r.id).sort();
  for (const k of [...new Set([...L.keys(), ...R.keys()])].sort()) {
    const l = L.get(k), r = R.get(k);
    const [kind, code] = k.split('\u0000') as [string, string];
    if (l && r && l.length === 1 && r.length === 1) out.exact.push({ localId: l[0]!.id, remoteId: r[0]!.id, code, kind });
    else if (l && r) out.ambiguous.push({ code, kind, localIds: ids(l), remoteIds: ids(r) });
    else if (l) { if (l.length > 1) out.ambiguous.push({ code, kind, localIds: ids(l), remoteIds: [] }); else out.localOnly.push(l[0]!.id); }
    else out.remoteOnly.push(...ids(r));
  }
  out.exact.sort((a, b) => a.localId.localeCompare(b.localId));
  out.localOnly.sort(); out.remoteOnly.sort();
  return out;
}
