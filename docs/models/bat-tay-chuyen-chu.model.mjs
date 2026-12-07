// [2026-12-01 05:52 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2 — mô hình bắt tay chuyển chủ "như ghép đôi hai thiết bị" + mã ghép 4 số (R-PLAT-6).
// A = bản cài giao (chủ local), K = bản cài nhận. Kênh hai chiều GIAO LẶP + SAI THỨ TỰ (thông điệp ở lại trong tập); lời đồng ý (consent) có mã lần gửi và bên giao
// khử trùng theo mã đó như sổ nhận thật (event_inbox). Người ở A: đóng băng (mời), cấp mã mới, huỷ, kích hoạt. Người ở K: đồng ý gõ mã ĐÚNG / SAI, từ chối.
// Thời gian: mã còn hạn / đã hết hạn (một bước "qua 10 phút"). Tối đa hai lời đề nghị (huỷ rồi mời lại) để bắt thông điệp cũ lọt vào lời đề nghị mới.
// Mọi bước gọi ĐÚNG hàm luật của @bizcity/contracts: decideGiverOffer / decideReceiverOffer / decidePairingAttempt / decideTransition / decideIncomingChange.
const C = await import('../../packages/contracts/dist/index.js');

const A = 'cake-1', K = 'ketoan-1';
const TTL = C.PAIRING.ttlMs;

// hai biến thể để duyệt HẾT trạng thái trong giới hạn: sai thứ tự / mời lại (hai lời mời) và khoá mã (năm lần sai) — gộp một lúc vượt 200 000 trạng thái
export const variants = { mac_dinh: { offers: 2, consents: 2 }, khoa_ma: { offers: 1, consents: 6, once: true, fifo: true, rights: [false] },
  /** kiểm ngược: bên mời KHÔNG kiểm mã (coi mọi mã là đúng) ⇒ bất biến "xác nhận cần mã đúng" phải bị bắt */
  bo_qua_ma: { offers: 1, consents: 2, ignoreCode: true } };
// khoa_ma: kênh giao MỘT lần, ĐÚNG thứ tự (chỉ giao thông điệp đầu hàng), K chỉ gõ sai — giao lặp, sai thứ tự và mã đúng đã duyệt hết ở mac_dinh;
//   gộp cả hai thì thông điệp chờ trong kênh theo mọi tổ hợp con (2^n) và vượt 2 000 000 trạng thái.

const init = () => [{
  a: { ownerInstance: A, epoch: 1, state: 'local' }, ao: null, offers: 0,
  k: { ownerInstance: K, epoch: 1, state: 'local' }, ko: null, consents: 0,
  toK: [], toA: [], seen: [],   // seen = mã lần đồng ý bên giao đã xử lý (khử trùng)
  late: false,                  // đã qua hạn mã hiện tại
  confirmedIds: [],             // biến ma: lời đề nghị bên giao đã xác nhận mã đúng
  rightSent: [],                // biến ma: lời đề nghị mà K đã thật sự gõ ĐÚNG mã
}];

let FIFO = false; // đặt theo biến thể ở đầu next()
const put = (set, m) => { const s = JSON.stringify(m); return set.includes(s) ? set : FIFO ? [...set, s] : [...set, s].sort(); };
const now = (s) => (s.late ? TTL + 1 : 0);

function next(s, o = variants.mac_dinh) {
  FIFO = !!o.fifo;
  const out = [];
  const go = (action, patch) => out.push({ action, state: { ...s, ...patch } });
  const drop = (set, raw, patchSet) => (o.once ? (patchSet ?? set).filter((x) => x !== raw) : (patchSet ?? set));

  // ── người ở A ──
  const fz = C.decideTransition(s.a, { op: 'freeze', instance: A, to: K });
  if (fz.ok && s.offers < o.offers) {
    const id = `o${s.offers + 1}`;
    go(`A.moi(${id})`, { a: fz.next, offers: s.offers + 1, late: false, ao: C.newGiverOffer({ id, seq: s.offers + 1, to: K, fromEpoch: s.a.epoch, now: 0 }),
      toK: put(s.toK, { kind: 'offered', offerId: id, seq: s.offers + 1, axis: 'item', from: A, fromEpoch: s.a.epoch, reason: null, salt: 's' }) });
  }
  if (s.ao) {
    const re = C.decideGiverOffer(s.ao, { kind: 'reissue', now: now(s), salt: 's' });
    if (re.ok && (s.late || s.ao.status === 'locked')) go('A.capMaMoi', { ao: { ...re.next, code: { ...re.next.code, expiresAt: TTL } }, late: false, toK: put(s.toK, re.reply) });
    const cn = C.decideTransition(s.a, { op: 'cancel', instance: A });
    const wd = C.decideGiverOffer(s.ao, { kind: 'withdraw' });
    if (cn.ok && wd.ok) go('A.huy', { a: cn.next, ao: wd.next, toK: put(s.toK, wd.reply) });
    const ac = C.decideGiverOffer(s.ao, { kind: 'activate' });
    if (ac.ok) {
      const t = C.decideTransition(s.a, { op: 'activate', instance: A, to: K, epoch: s.ao.peerEpoch }, K);
      if (t.ok) go(`A.kichHoat(e${s.ao.peerEpoch})`, { a: t.next, ao: ac.next });
    }
  }
  if (!s.late && s.ao && s.ao.status === 'open') go('qua10phut', { late: true });

  // ── người ở K ──
  if (s.ko && s.consents < o.consents) {
    for (const right of o.rights ?? [true, false]) {
      const d = C.decideReceiverOffer(s.ko, { kind: 'consent' });
      if (d.ok) go(`K.dongY(${right ? 'đúng' : 'sai'})`, { ko: d.next, consents: s.consents + 1, rightSent: right && !s.rightSent.includes(s.ko.id) ? [...s.rightSent, s.ko.id].sort() : s.rightSent, toA: put(s.toA, { ...d.send, from: K, n: s.consents + 1, right }) });
    }
  }
  if (s.ko) {
    const d = C.decideReceiverOffer(s.ko, { kind: 'decline', reason: 'chưa sẵn sàng' });
    if (d.ok) go('K.tuChoi', { ko: d.next, toA: put(s.toA, { ...d.send, from: K }) });
  }

  // ── giao thông điệp tới K (lặp, sai thứ tự) ──
  for (const raw of o.fifo ? s.toK.slice(0, 1) : s.toK) {
    const m = JSON.parse(raw);
    const d = C.decideReceiverOffer(s.ko ?? undefined, m);
    if (!d.ok) { if (o.once) go(`K.boQua(${m.kind},${m.offerId})`, { toK: drop(s.toK, raw) }); continue; }
    let patch = { ko: d.next };
    if (m.kind === 'confirmed' && s.ko?.status === 'consent_sent' && d.next.status === 'accepted') {
      const acc = C.decideTransition(s.k, { op: 'accept', instance: K, fromEpoch: d.next.fromEpoch });
      if (!acc.ok) continue;
      patch = { ...patch, k: acc.next, toA: put(s.toA, { kind: 'accepted', offerId: d.next.id, from: K, epoch: acc.next.epoch }) };
    }
    if (o.once) patch.toK = drop(s.toK, raw);
    if (o.once || JSON.stringify(patch.ko) !== JSON.stringify(s.ko) || patch.k) go(`K.nhan(${m.kind},${m.offerId})`, patch);
  }

  // ── giao thông điệp tới A ──
  for (const raw of o.fifo ? s.toA.slice(0, 1) : s.toA) {
    const m = JSON.parse(raw);
    if (m.kind === 'consent') {
      if (s.seen.includes(m.n)) continue; // sổ nhận khử trùng
      const d = C.decideGiverOffer(s.ao ?? undefined, { kind: 'consent', offerId: m.offerId, from: m.from, matches: o.ignoreCode ? true : m.right, now: now(s) });
      const ao = d.next ?? s.ao;
      go(`A.nhan(consent#${m.n},${m.right ? 'đúng' : 'sai'})`, { ao, seen: o.once ? s.seen : [...s.seen, m.n].sort(), toA: drop(s.toA, raw), toK: d.reply ? put(s.toK, d.reply) : s.toK,
        confirmedIds: d.ok && ao?.status === 'confirmed' && !s.confirmedIds.includes(ao.id) ? [...s.confirmedIds, ao.id].sort() : s.confirmedIds });
      continue;
    }
    const d = C.decideGiverOffer(s.ao ?? undefined, m);
    if (o.once) { go(`A.nhan(${m.kind},${m.offerId})`, { ao: d.ok ? d.next : s.ao, toA: drop(s.toA, raw) }); continue; }
    if (d.ok && JSON.stringify(d.next) !== JSON.stringify(s.ao)) go(`A.nhan(${m.kind},${m.offerId})`, { ao: d.next });
  }
  return out;
}

const invariants = {
  /** "Bên kia đồng ý thì mới gắn": K chỉ nhận chủ (nâng epoch) cho lời đề nghị mà A ĐÃ xác nhận mã đúng. */
  'nhận chủ chỉ sau khi bên mời xác nhận mã': (s) => s.ko?.status !== 'accepted' || s.confirmedIds.includes(s.ko.id) || `K nhận ${s.ko.id} mà A chưa xác nhận mã`,
  /** Bên mời chỉ xác nhận khi người ở K đã gõ ĐÚNG mã (bắt bên mời bỏ qua kiểm mã). */
  'xác nhận cần mã đúng': (s) => s.confirmedIds.every((id) => s.rightSent.includes(id)) || `A xác nhận ${s.confirmedIds} mà K chưa gõ đúng mã`,
  /** A chỉ kích hoạt khi K đã nhận chủ cho ĐÚNG lời đề nghị đó, và với ĐÚNG epoch K công bố. */
  'kích hoạt khớp bên nhận': (s) => s.a.state !== 'replica' || (s.ko?.status === 'accepted' && s.ko.id === s.ao?.id && s.a.epoch === s.k.epoch && s.a.ownerInstance === K)
    || `A replica (epoch ${s.a.epoch}) nhưng K ${s.ko?.status} ${s.ko?.id} epoch ${s.k.epoch}`,
  /** Sau khi kích hoạt, A nhận được thay đổi của K (không lặp lại L-96). */
  'bản chiếu nhận được thay đổi của chủ mới': (s) => s.a.state !== 'replica' || C.decideIncomingChange(s.a, { fromInstance: K, epoch: s.k.epoch }).accept || 'A từ chối thay đổi của K',
  /** Mã sai tối đa năm lần cho một mã. */
  'mã sai không quá năm lần': (s) => !s.ao || s.ao.code.attempts <= C.PAIRING.maxAttempts || `sai ${s.ao.code.attempts} lần`,
  /** Lời đề nghị đã rút không bao giờ dẫn tới kích hoạt. */
  'đã rút thì không kích hoạt': (s) => !(s.ao?.status === 'withdrawn' && s.a.state === 'replica') || 'kích hoạt lời đề nghị đã rút',
  /** K không ở trạng thái "đã nhận" cho một lời đề nghị mà nó chưa từng đồng ý. */
  'nhận chủ cần lời đồng ý': (s) => s.ko?.status !== 'accepted' || s.consents > 0 || 'K nhận chủ khi chưa đồng ý',
};

export default { name: 'bat-tay-chuyen-chu', variants, init, next, invariants };
