// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-02 09:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 / k3 — Liên kết ứng dụng (mockup chủ duyệt 2026-11-30): phần THUẦN trên khuôn
//   core.sync.peers.list mà lane T chốt 2026-12-02 (GET /api/v1/sync/peers, sync:manage, chỉ đọc; chưa vào main — màn dựng trên khuôn, nối thật khi có).
//   "Đang nối" tính theo BIÊN NHẬN KHỚP cuối (ADR-0003), không phải "gọi được". Tạm dừng / Thử kết nối / Đối soát / Lưu thông số: chờ lõi (LANES 2026-12-02).
//   [2026-12-02 10:56 PM Johnny Chu - Chu Hoàng Anh] S007-④ K2 — Tạm dừng / Chạy lại (#218) + Thử kết nối (#229) đã có ở lõi; Đối soát (#234) làm ở PR sau; Lưu thông số: bỏ (Q-K-3).
import type { UiError } from './ui-kit.js';
import type { Tone } from './sync-mailbox-model.js';

/**
 * Pairing key of a sync peer: key id, direction (`gui` send / `nhan` receive) and fingerprint.
 * @bizcity-role CTR EVT GRD
 */
export interface PeerKey { keyId: string; direction: 'gui' | 'nhan'; fingerprint: string }
/**
 * Delivery lane settings of a sync peer: retry delays, timeout, max attempts and circuit-breaker thresholds, plus any extra numeric keys.
 * @bizcity-role CTR EVT
 */
export interface PeerLane { baseDelayMs?: number; maxDelayMs?: number; timeoutMs?: number; maxAttempts?: number; breakerAfter?: number; breakerBaseMs?: number; breakerMaxMs?: number; [k: string]: number | undefined }
/**
 * Một dòng của core.sync.peers.list.
 * @bizcity-role CTR EVT
 */
export interface PeerInfo {
  instance: string; url: string | null; sends: string[]; receives: string[]; keys: PeerKey[];
  // [2026-12-02 01:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 — khớp #217: kho bí mật lỗi ⇒ keys rỗng + một câu; bản cài chỉ nhận ⇒ lane null
  keysError?: string | null;
  circuit: { state: 'closed' | 'open' | 'half_open'; fails: number; openUntil: string | null } | null;
  deliveries: { pending: number; retry: number; dead: number; oldestPendingAt: string | null };
  lastReceiptAt: string | null; lastSentAt: string | null;
  paused: { by: string; at: string; reason: string | null } | null;
  lane: PeerLane | null;
}
/**
 * Result of `core.sync.peers.list`: the list of `PeerInfo` rows.
 * @bizcity-role CTR EVT
 */
export interface PeerList { peers: PeerInfo[] }

const t = (s: string | null | undefined) => (s ? Date.parse(s) : NaN);
const hm = (iso: string) => { const d = new Date(iso); const p = (x: number) => String(x).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())}`; };

/**
 * Trạng thái một kết nối (k1). Thứ tự: tạm dừng › chưa có khoá › lỗi (mạch mở / gói hỏng hẳn) › đang nối (biên nhận khớp mới nhất) › đang thử lại › chưa khớp › chưa gửi.
 * @bizcity-role EVT UIX
 */
export function peerStatus(p: PeerInfo): { key: string; label: string; tone: Tone; detail: string | null } {
  if (p.paused) return { key: 'paused', label: 'Tạm dừng', tone: 'warning', detail: `bởi ${p.paused.by}, ${hm(p.paused.at)}${p.paused.reason ? ` — "${p.paused.reason}"` : ''}` };
  // [2026-12-02 01:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 — kho bí mật lỗi KHÔNG phải "chưa ghép cặp"
  if (p.keysError) return { key: 'error', label: 'Lỗi', tone: 'danger', detail: p.keysError };
  if (p.keys.length === 0) return { key: 'unpaired', label: 'Chờ ghép cặp', tone: undefined, detail: 'chưa dán khoá kết nối' };
  if (p.circuit?.state === 'open') return { key: 'error', label: 'Lỗi', tone: 'danger', detail: `ngắt mạch sau ${p.circuit.fails} lần lỗi${p.circuit.openUntil ? ` · thử lại lúc ${hm(p.circuit.openUntil)}` : ''}` };
  if (p.deliveries.dead > 0) return { key: 'error', label: 'Lỗi', tone: 'danger', detail: `${p.deliveries.dead} gói gửi không được` };
  const r = t(p.lastReceiptAt); const s = t(p.lastSentAt);
  if (!Number.isNaN(r) && (Number.isNaN(s) || r >= s)) return { key: 'ok', label: 'Đang nối', tone: 'success', detail: 'biên nhận khớp' };
  if (p.deliveries.retry > 0 || p.circuit?.state === 'half_open') return { key: 'retry', label: 'Đang thử lại', tone: 'warning', detail: `${p.deliveries.retry} gói chờ lần thử tới` };
  if (!Number.isNaN(s)) return { key: 'unconfirmed', label: 'Chưa có biên nhận khớp', tone: 'warning', detail: 'đã gửi, bên kia chưa trả biên nhận khớp' };
  if (p.sends.length === 0) return { key: 'receive', label: 'Chỉ nhận', tone: 'info', detail: 'bản cài này không gửi gì tới đây' };
  return { key: 'idle', label: 'Chưa gửi gói nào', tone: undefined, detail: null };
}

/**
 * Năm ô số đầu trang (k1). "Cần người xem" = gói gửi không được (cách ly nằm ở hộp thư, truyền `quarantined` nếu có).
 * @bizcity-role EVT UIX
 */
export function peerKpis(peers: PeerInfo[], quarantined = 0, now = Date.now()) {
  const st = peers.map(peerStatus);
  const pending = peers.reduce((a, p) => a + p.deliveries.pending, 0);
  const retry = peers.reduce((a, p) => a + p.deliveries.retry, 0);
  const dead = peers.reduce((a, p) => a + p.deliveries.dead, 0);
  const oldest = peers.map((p) => t(p.deliveries.oldestPendingAt)).filter((x) => !Number.isNaN(x)).sort((a, b) => a - b)[0];
  return {
    connected: st.filter((s) => s.key === 'ok').length, total: peers.length,
    paused: st.filter((s) => s.key === 'paused').length, unpaired: st.filter((s) => s.key === 'unpaired').length,
    pending, oldestMin: oldest === undefined ? null : Math.max(0, Math.round((now - oldest) / 60000)),
    retry, attention: dead + quarantined, dead, quarantined,
  };
}

/**
 * Ghép trục chủ dữ liệu (core.authority.list) vào từng kết nối: trục bên kia làm chủ ⇒ "bản chiếu" ở đây.
 * @bizcity-role EVT UIX
 */
export function peerAxes(instance: string, items: { axis: string; ownerInstance: string | null }[] | undefined, labels: Record<string, string> = {}): string[] {
  return (items ?? []).filter((i) => i.ownerInstance === instance).map((i) => labels[i.axis] ?? i.axis);
}

const LANE: [string, string, (v: number) => string][] = [
  ['timeoutMs', 'Chờ trả lời tối đa', (v) => sec(v)],
  ['maxAttempts', 'Số lần thử tối đa', (v) => `${v} lần — hết lượt thì gói vào "Lỗi"`],
  ['baseDelayMs', 'Chờ trước lần thử lại đầu', (v) => `${sec(v)}, gấp đôi mỗi lần`],
  ['maxDelayMs', 'Chờ tối đa giữa hai lần thử', (v) => sec(v)],
  ['breakerAfter', 'Ngắt mạch sau', (v) => `${v} lần lỗi liên tiếp`],
  ['breakerBaseMs', 'Mạch mở lần đầu', (v) => sec(v)],
  ['breakerMaxMs', 'Mạch mở lâu nhất', (v) => sec(v)],
];
function sec(ms: number): string { if (ms < 1000) return `${ms} ms`; const s = ms / 1000; if (s < 120) return `${+s.toFixed(1)} giây`; const m = s / 60; return m < 120 ? `${+m.toFixed(1)} phút` : `${+(m / 60).toFixed(1)} giờ`; }
/**
 * Thông số Lane (k3, chỉ đọc) ⇒ dòng có nhãn; khoá lạ vẫn hiện (không giấu).
 * @bizcity-role EVT UIX
 */
export function laneRows(lane: PeerLane | null | undefined): { key: string; label: string; value: string }[] {
  if (!lane) return []; // [2026-12-02 01:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 — bản cài chỉ nhận: không có kênh gửi
  const known = LANE.filter(([k]) => typeof lane[k] === 'number').map(([k, label, f]) => ({ key: k, label, value: f(lane[k] as number) }));
  const extra = Object.entries(lane).filter(([k, v]) => typeof v === 'number' && !LANE.some(([x]) => x === k)).map(([k, v]) => ({ key: k, label: k, value: String(v) }));
  return [...known, ...extra];
}

// [2026-12-02 10:56 PM Johnny Chu - Chu Hoàng Anh] S007-④ K2 — #218 / #229 đã vào main: nút theo dòng (mockup k1: "Thử kết nối · Tạm dừng" hoặc "Chạy lại"),
//   kết quả thử kết nối (200 + ok / stage, KHÔNG phải lỗi HTTP) ⇒ câu theo chặng hỏng, lý do tạm dừng (lõi đòi ≥ 3 ký tự).
/**
 * Nút của một dòng: chỉ bản cài BẢN NÀY GỬI TỚI (lane khác null) mới thử / tạm dừng được; đang tạm dừng ⇒ chỉ "Chạy lại".
 * @bizcity-role EVT UIX
 */
export function peerRowActions(p: PeerInfo): { test: boolean; pause: boolean; resume: boolean } {
  const sends = p.lane !== null;
  if (!sends) return { test: false, pause: false, resume: false };
  return p.paused ? { test: false, pause: false, resume: true } : { test: true, pause: true, resume: false };
}

/**
 * Lý do tạm dừng: lõi đòi 3…500 ký tự sau khi bỏ khoảng trắng. Trả câu lỗi hoặc null.
 * @bizcity-role GRD EVT
 */
export function pauseReasonError(s: string): string | null {
  const n = s.trim().length;
  if (n < 3) return 'Ghi lý do tạm dừng (ít nhất 3 ký tự) — người khác đọc được trong nhật ký.';
  if (n > 500) return 'Lý do dài quá 500 ký tự.';
  return null;
}

/**
 * Result of a connection test to a peer: ok flag, failing stage (key, network, http, receipt), test event id, HTTP status, reason, message, latency and receipt time.
 * @bizcity-role CTR EVT TRS
 */
export interface PingResult { peer: string; ok: boolean; stage: 'ok' | 'key' | 'network' | 'http' | 'receipt'; eventId: string; httpStatus: number | null; reason: string | null; message: string; latencyMs: number; receivedAt: string | null }
const STAGE: Record<PingResult['stage'], { title: string; hint: string }> = {
  ok: { title: 'Kết nối được', hint: '' },
  key: { title: 'Không đọc được khoá kết nối', hint: 'Kiểm tra kho bí mật của bản cài này (khoá ghép cặp còn không, đã bị thu hồi chưa).' },
  network: { title: 'Không tới được điểm nhận', hint: 'Kiểm tra địa chỉ điểm nhận, mạng, tường lửa của bên kia.' },
  http: { title: 'Bên kia trả lỗi', hint: 'Xem nhật ký của bản cài bên kia với mã gói thử bên dưới.' },
  receipt: { title: 'Biên nhận không khớp', hint: 'Bên kia trả lời nhưng biên nhận sai chữ ký / sai gói — kiểm tra khoá hai bên có cùng cặp không.' },
};
/**
 * Kết quả "Thử kết nối" ⇒ câu cho người dùng. Lỗi kết nối là KẾT QUẢ (ok = false), không phải lỗi gọi.
 * @bizcity-role EVT UIX TRS
 */
export function pingLine(r: PingResult): { tone: Tone; title: string; detail: string; hint: string } {
  const s = STAGE[r.stage];
  const bits = [r.stage === 'http' && r.httpStatus ? `HTTP ${r.httpStatus}` : null, `${r.latencyMs} ms`, r.reason].filter(Boolean).join(' · ');
  return { tone: r.ok ? 'success' : 'danger', title: r.stage === 'http' && r.httpStatus ? `${s.title} ${r.httpStatus}` : s.title, detail: `${r.message}${bits ? ` (${bits})` : ''}`, hint: r.ok ? '' : s.hint };
}

// [2026-12-02 11:44 PM Johnny Chu - Chu Hoàng Anh] S007-④ K2 Đối soát — #234 (core.sync.reconcile.list / .run): mockup k1 có ô số "Đối soát gần nhất",
//   nút "⟳ Đối soát tất cả" ở đầu và "Đối soát ngay" theo dòng. Chỉ cặp (bản cài chủ, trục) app đã khai nguồn digest mới đối soát được.
/**
 * Row counts of a reconciliation between two instances: local, remote, missing, extra, stale, ahead and delete mismatches.
 * @bizcity-role CTR EVT TRS
 */
export interface ReconcileCounts { local: number; remote: number; missing: number; extra: number; stale: number; ahead: number; deletedMismatch: number }
/**
 * Outcome of the latest reconciliation: `match` / `mismatch` / `error` status, stage, reason, message, counts, time and who ran it.
 * @bizcity-role CTR EVT TRS
 */
export interface ReconcileLast { status: 'match' | 'mismatch' | 'error'; stage: string; reason: string | null; message: string; counts: ReconcileCounts; at: string; by?: string }
/**
 * Reconcilable pair from `core.sync.reconcile.list`: peer, axis, check id and its last result (or `null` if never run).
 * @bizcity-role CTR EVT TRS
 */
export interface ReconcileItem { peer: string; axis: string; check: string; last: ReconcileLast | null }
/**
 * Result of `core.sync.reconcile.run` for one peer and axis: the `ReconcileLast` fields plus open quarantine count, unverified owner count and duration.
 * @bizcity-role CTR EVT TRS
 */
export interface ReconcileResult extends ReconcileLast { peer: string; axis: string; check: string; quarantinedOpen: number; ownerUnverified: number; durationMs: number }

/**
 * Số dòng lệch của một lần đối soát.
 * @bizcity-role EVT TRS
 */
export const diffRows = (c: ReconcileCounts) => c.missing + c.extra + c.stale + c.ahead + c.deletedMismatch;

/**
 * Ô số "Đối soát gần nhất" (mockup: "khớp 5 / 6 trục · lệch: Khách (2 dòng)"). Chưa đối soát lần nào ⇒ ran = 0.
 * @bizcity-role EVT UIX
 */
export function reconcileSummary(items: ReconcileItem[], axisLabels: Record<string, string> = {}) {
  const ran = items.filter((i) => i.last);
  const bad = ran.filter((i) => i.last!.status !== 'match');
  return {
    total: items.length, ran: ran.length, match: ran.length - bad.length,
    mismatched: bad.map((i) => ({ peer: i.peer, axis: i.axis, label: axisLabels[i.axis] ?? i.axis, rows: i.last!.status === 'mismatch' ? diffRows(i.last!.counts) : null, error: i.last!.status === 'error' })),
  };
}

/**
 * Một kết quả đối soát ⇒ câu (câu chi tiết lấy nguyên của lõi — lõi đã nói cách sửa).
 * @bizcity-role EVT UIX
 */
export function reconcileLine(r: ReconcileLast, axisLabel: string): { tone: Tone; title: string; detail: string } {
  if (r.status === 'match') return { tone: 'success', title: `${axisLabel}: khớp`, detail: `${r.counts.local} / ${r.counts.remote} dòng` };
  if (r.status === 'mismatch') return { tone: 'warning', title: `${axisLabel}: lệch ${diffRows(r.counts)} dòng`, detail: r.message };
  const STAGE: Record<string, string> = { fetch: 'không lấy được dữ liệu của chủ', shape: 'dữ liệu của chủ sai khuôn', too_large: 'trục quá lớn để đối soát một lần' };
  return { tone: 'danger', title: `${axisLabel}: ${STAGE[r.stage] ?? 'lỗi đối soát'}`, detail: r.message };
}

/**
 * Lỗi đọc danh sách ⇒ câu + gợi ý.
 * @bizcity-role UIX TRS
 */
export function peersError(e: unknown): UiError {
  const x = (e ?? {}) as { code?: string; message?: string; requestId?: string };
  if (x.code === 'FORBIDDEN') return { message: 'Bạn không có quyền xem liên kết ứng dụng', hint: 'Nhờ chủ đơn vị cấp quyền sync:manage.', code: 'FORBIDDEN', ...(x.requestId ? { requestId: x.requestId } : {}) };
  if (x.code === 'NOT_FOUND' || x.code === 'UNKNOWN_ACTION') return { message: 'Bản lõi này chưa có danh sách liên kết', hint: 'Nâng lõi lên bản có core.sync.peers.list.', code: x.code };
  return { message: x.message ?? 'Không đọc được danh sách liên kết', code: x.code ?? 'INTERNAL_ERROR', ...(x.requestId ? { requestId: x.requestId } : {}) };
}
