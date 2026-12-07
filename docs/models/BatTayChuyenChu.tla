-------------------------- MODULE BatTayChuyenChu --------------------------
\* [2026-12-02 10:56 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 — đặc tả TLA+ của bắt tay chuyển chủ "như ghép đôi hai thiết bị" + mã ghép 4 số (R-PLAT-6).
\* Cùng ngữ nghĩa với docs/models/bat-tay-chuyen-chu.model.mjs (bộ duyệt tools/kiem-mo-hinh.mjs gọi hàm luật thật decideGiverOffer /
\* decideReceiverOffer / decidePairingAttempt / decideTransition). Ở đây các hàm luật được viết lại bằng TLA+ (GiverOn*, ReceiverOn*).
\* A = bản cài giao (chủ local), K = bản cài nhận. Kênh hai chiều GIAO LẶP + SAI THỨ TỰ (thông điệp ở lại trong tập). Lời đồng ý mang số lần gửi n,
\* bên giao khử trùng theo n như sổ nhận thật (event_inbox). Thời gian: một bước "qua hạn mã" (Late).
\* Khác bộ duyệt JS (để không gian nhỏ): mã chỉ là ĐÚNG / SAI (không có giá trị), MaxAttempts là hằng (luật thật: 5) để chạm được trạng thái khoá.
\* Chạy TLC:  java -cp tla2tools.jar tlc2.TLC -config BatTayChuyenChu.cfg BatTayChuyenChu.tla
\* IgnoreCode = TRUE (kiểm ngược: bên mời coi mọi mã là đúng) ⇒ TLC phải báo vi phạm ConfirmNeedsRightCode.
\* LateOfferGuard = FALSE (kiểm ngược: bỏ chốt seq của L-100, lời mời cũ tới trễ ghi đè lời mời mới) ⇒ TLC phải báo vi phạm.
EXTENDS Naturals, FiniteSets

CONSTANTS MaxOffers, MaxConsents, MaxAttempts, MaxEpoch, IgnoreCode, LateOfferGuard
A == "cake"
K == "ketoan"
Rec(o, e, s) == [owner |-> o, epoch |-> e, state |-> s]

VARIABLES a, ao, k, ko, offers, consents, toK, toA, seen, late, confirmedIds, rightSent
vars == << a, ao, k, ko, offers, consents, toK, toA, seen, late, confirmedIds, rightSent >>

\* ao.id = 0 / ko.id = 0 nghĩa là chưa có lời mời; peerEpoch = 0 nghĩa là null
NoGiver    == [id |-> 0, fromEpoch |-> 0, status |-> "none", attempts |-> 0, peerEpoch |-> 0]
NoReceiver == [id |-> 0, fromEpoch |-> 0, status |-> "none", left |-> 0]
MK(kind, oid, ep, left) == [kind |-> kind, oid |-> oid, ep |-> ep, left |-> left]      \* tới K (seq = oid)
MA(kind, oid, n, right, ep) == [kind |-> kind, oid |-> oid, n |-> n, right |-> right, ep |-> ep]  \* tới A
None == MK("none", 0, 0, 0)

Init == /\ a = Rec(A, 1, "local") /\ ao = NoGiver /\ offers = 0
        /\ k = Rec(K, 1, "local") /\ ko = NoReceiver /\ consents = 0
        /\ toK = {} /\ toA = {} /\ seen = {} /\ late = FALSE
        /\ confirmedIds = {} /\ rightSent = {}

Accepts(x, from, e) == x.state = "replica" /\ x.owner = from /\ e = x.epoch
Send(set, m) == IF m.kind = "none" THEN set ELSE set \cup {m}

\* ── decideGiverOffer(consent) + decidePairingAttempt: [next, reply, confirmed] ──
GiverOnConsent(o, m) ==
  IF o.id = 0 \/ m.oid # o.id THEN [next |-> o, reply |-> None, ok |-> FALSE]
  ELSE CASE o.status \in {"confirmed", "activated"} -> [next |-> o, reply |-> MK("confirmed", o.id, 0, 0), ok |-> TRUE]
         [] o.status = "withdrawn" -> [next |-> o, reply |-> MK("withdrawn", o.id, 0, 0), ok |-> FALSE]
         [] o.status = "declined"  -> [next |-> o, reply |-> None, ok |-> FALSE]
         [] o.status = "locked"    -> [next |-> o, reply |-> MK("code_dead", o.id, 0, 0), ok |-> FALSE]
         [] OTHER ->
              IF o.attempts >= MaxAttempts THEN [next |-> o, reply |-> MK("code_dead", o.id, 0, 0), ok |-> FALSE]
              ELSE IF late THEN [next |-> o, reply |-> MK("code_dead", o.id, 0, 0), ok |-> FALSE]
              ELSE IF m.right \/ IgnoreCode THEN [next |-> [o EXCEPT !.status = "confirmed"], reply |-> MK("confirmed", o.id, 0, 0), ok |-> TRUE]
              ELSE LET at == o.attempts + 1 IN
                   [next |-> [o EXCEPT !.attempts = at, !.status = IF at >= MaxAttempts THEN "locked" ELSE o.status],
                    reply |-> IF at >= MaxAttempts THEN MK("code_dead", o.id, 0, 0) ELSE MK("wrong", o.id, 0, MaxAttempts - at), ok |-> FALSE]

\* ── decideGiverOffer(declined / accepted) ──
GiverOn(o, m) ==
  IF o.id = 0 \/ m.oid # o.id THEN o
  ELSE IF m.kind = "declined" THEN (IF o.status \in {"confirmed", "declined", "withdrawn", "activated"} THEN o ELSE [o EXCEPT !.status = "declined"])
  ELSE IF m.kind = "accepted" THEN
         (IF o.status \notin {"confirmed", "activated"} \/ m.ep <= o.fromEpoch \/ o.peerEpoch # 0 THEN o ELSE [o EXCEPT !.peerEpoch = m.ep])
  ELSE o

\* ── decideReceiverOffer(thông điệp từ A) ──
Final(o) == o.status \in {"declined", "withdrawn", "accepted"}
ReceiverOn(o, m) ==
  IF m.kind = "offered" THEN
       IF o.id # 0 /\ o.id = m.oid THEN o
       ELSE IF LateOfferGuard /\ o.id # 0 /\ m.oid <= o.id THEN o                           \* L-100: lời mời cũ tới trễ không ghi đè
       ELSE [id |-> m.oid, fromEpoch |-> m.ep, status |-> "offered", left |-> 0]
  ELSE IF o.id = 0 \/ m.oid # o.id THEN o
  ELSE CASE m.kind = "wrong"     -> IF o.status # "consent_sent" THEN o ELSE [o EXCEPT !.status = "offered", !.left = m.left]
         [] m.kind = "code_dead" -> IF Final(o) THEN o ELSE [o EXCEPT !.status = "code_dead", !.left = 0]
         [] m.kind = "reissued"  -> IF Final(o) THEN o ELSE [o EXCEPT !.status = "offered", !.left = 0]
         [] m.kind = "confirmed" -> IF o.status # "consent_sent" THEN o ELSE [o EXCEPT !.status = "accepted"]
         [] m.kind = "withdrawn" -> IF o.status = "declined" THEN o ELSE [o EXCEPT !.status = "withdrawn"]
         [] OTHER -> o

\* ───────── người ở A ─────────
\* decideTransition freeze + newGiverOffer: mời, mã mới còn hạn
Offer == /\ a.state = "local" /\ a.owner = A /\ offers < MaxOffers
         /\ LET id == offers + 1 IN
              /\ a' = [a EXCEPT !.state = "transferring"] /\ offers' = id /\ late' = FALSE
              /\ ao' = [id |-> id, fromEpoch |-> a.epoch, status |-> "open", attempts |-> 0, peerEpoch |-> 0]
              /\ toK' = toK \cup {MK("offered", id, a.epoch, 0)}
         /\ UNCHANGED << k, ko, consents, toA, seen, confirmedIds, rightSent >>
\* reissue: chỉ khi mã hết hạn hoặc đã khoá
Reissue == /\ ao.status \in {"open", "locked"} /\ (late \/ ao.status = "locked")
           /\ ao' = [ao EXCEPT !.status = "open", !.attempts = 0] /\ late' = FALSE
           /\ toK' = toK \cup {MK("reissued", ao.id, 0, 0)}
           /\ UNCHANGED << a, k, ko, offers, consents, toA, seen, confirmedIds, rightSent >>
\* huỷ chuyển = decideTransition cancel + withdraw
Withdraw == /\ a.state = "transferring" /\ a.owner = A /\ ao.id # 0 /\ ao.status # "activated"
            /\ a' = [a EXCEPT !.state = "local"] /\ ao' = [ao EXCEPT !.status = "withdrawn"]
            /\ toK' = toK \cup {MK("withdrawn", ao.id, 0, 0)}
            /\ UNCHANGED << k, ko, offers, consents, toA, seen, late, confirmedIds, rightSent >>
\* activate: chỉ khi đã xác nhận mã và biết epoch bên nhận công bố; decideTransition activate (epoch phải lớn hơn)
Activate == /\ ao.status = "confirmed" /\ ao.peerEpoch # 0
            /\ a.state = "transferring" /\ a.owner = A /\ ao.peerEpoch > a.epoch
            /\ a' = Rec(K, ao.peerEpoch, "replica") /\ ao' = [ao EXCEPT !.status = "activated"]
            /\ UNCHANGED << k, ko, offers, consents, toK, toA, seen, late, confirmedIds, rightSent >>
Expire == /\ ~late /\ ao.status = "open" /\ late' = TRUE
          /\ UNCHANGED << a, ao, k, ko, offers, consents, toK, toA, seen, confirmedIds, rightSent >>

\* ───────── người ở K ─────────
Consent(right) == /\ ko.status = "offered" /\ consents < MaxConsents
                  /\ ko' = [ko EXCEPT !.status = "consent_sent"] /\ consents' = consents + 1
                  /\ rightSent' = IF right THEN rightSent \cup {ko.id} ELSE rightSent
                  /\ toA' = toA \cup {MA("consent", ko.id, consents + 1, right, 0)}
                  /\ UNCHANGED << a, ao, k, offers, toK, seen, late, confirmedIds >>
Decline == /\ ko.id # 0 /\ ~Final(ko)
           /\ ko' = [ko EXCEPT !.status = "declined"] /\ toA' = toA \cup {MA("declined", ko.id, 0, FALSE, 0)}
           /\ UNCHANGED << a, ao, k, offers, consents, toK, seen, late, confirmedIds, rightSent >>

\* ───────── kênh tới K (lặp, sai thứ tự) ─────────
\* confirmed khi K đang chờ ⇒ K nhận chủ: decideTransition accept (epoch = max(epoch K, epoch bên giao) + 1) và báo accepted kèm epoch
DeliverToK == \E m \in toK :
  LET n == ReceiverOn(ko, m)
      takes == m.kind = "confirmed" /\ ko.status = "consent_sent" /\ n.status = "accepted"
      e == (IF k.epoch > n.fromEpoch THEN k.epoch ELSE n.fromEpoch) + 1 IN
  /\ (n # ko)
  /\ IF takes THEN /\ k.state = "local" /\ e <= MaxEpoch
                   /\ k' = [k EXCEPT !.epoch = e] /\ toA' = toA \cup {MA("accepted", n.id, 0, FALSE, e)}
              ELSE UNCHANGED << k, toA >>
  /\ ko' = n
  /\ UNCHANGED << a, ao, offers, consents, toK, seen, late, confirmedIds, rightSent >>

\* ───────── kênh tới A ─────────
DeliverConsent == \E m \in toA :
  /\ m.kind = "consent" /\ m.n \notin seen
  /\ LET d == GiverOnConsent(ao, m) IN
       /\ ao' = d.next /\ seen' = seen \cup {m.n} /\ toK' = Send(toK, d.reply)
       /\ confirmedIds' = IF d.ok /\ d.next.status = "confirmed" THEN confirmedIds \cup {d.next.id} ELSE confirmedIds
  /\ UNCHANGED << a, k, ko, offers, consents, toA, late, rightSent >>
DeliverToA == \E m \in toA :
  /\ m.kind \in {"declined", "accepted"}
  /\ LET n == GiverOn(ao, m) IN n # ao /\ ao' = n
  /\ UNCHANGED << a, k, ko, offers, consents, toK, toA, seen, late, confirmedIds, rightSent >>

Next == Offer \/ Reissue \/ Withdraw \/ Activate \/ Expire \/ Consent(TRUE) \/ Consent(FALSE) \/ Decline
        \/ DeliverToK \/ DeliverConsent \/ DeliverToA
Spec == Init /\ [][Next]_vars

\* ---- Bất biến (cùng ý nghĩa với bộ duyệt JS) ----
\* "bên kia đồng ý thì mới gắn": K chỉ nhận chủ cho lời mời A ĐÃ xác nhận mã đúng
AcceptOnlyAfterConfirm  == ko.status = "accepted" => ko.id \in confirmedIds
\* bên mời chỉ xác nhận khi người ở K đã gõ ĐÚNG mã
ConfirmNeedsRightCode   == confirmedIds \subseteq rightSent
\* A chỉ kích hoạt khi K đã nhận chủ cho ĐÚNG lời mời đó, với ĐÚNG epoch K công bố
ActivateMatchesReceiver == a.state = "replica" => (ko.status = "accepted" /\ ko.id = ao.id /\ a.epoch = k.epoch /\ a.owner = K)
\* sau khi kích hoạt, A nhận được thay đổi của K (không lặp lại L-96)
ReplicaAcceptsOwner     == a.state = "replica" => Accepts(a, K, k.epoch)
AttemptsBounded         == ao.attempts <= MaxAttempts
WithdrawnNeverActivated == ~(ao.status = "withdrawn" /\ a.state = "replica")
AcceptNeedsConsent      == ko.status = "accepted" => consents > 0
=============================================================================
