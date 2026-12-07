---------------------------- MODULE ChuDuLieu ----------------------------
\* [2026-11-30 11:25 PM Johnny Chu - Chu Hoàng Anh] R-PLAT-6 — đặc tả trục chủ dữ liệu qua hai bản cài (S004-DB-4, bizcity_sync@1).
\* Cùng ngữ nghĩa với docs/models/chu-du-lieu.model.mjs (bộ duyệt tools/kiem-mo-hinh.mjs chạy trong pnpm test, gọi hàm luật thật).
\* Chạy TLC:  java -cp tla2tools.jar tlc2.TLC -config ChuDuLieu.cfg ChuDuLieu.tla
\* OldProtocol = TRUE tái hiện lỗi L-96 (bên giao tự đặt epoch + 1, chủ mới không nhận) ⇒ TLC phải báo vi phạm ReplicaAcceptsOwner.
\* [2026-12-02 10:56 AM Johnny Chu - Chu Hoàng Anh] L-98 — thêm bản cài thứ ba R (bản chiếu của A từ đầu, KHÔNG tham gia chuyển chủ) và bước Follow
\*   (decideTransition op follow: chỉ bản chiếu, chủ mới ≠ chính mình, epoch phải lớn hơn). FollowStep = FALSE tái hiện L-98 ⇒ TLC phải báo vi phạm
\*   ThirdReplicaNeverStuck. R chỉ đổi được bằng Follow: accept / activate / freeze / cancel đều bị luật chặn với bản chiếu (REPLICA_FINAL).
EXTENDS Naturals, FiniteSets

CONSTANTS MaxVer, MaxEpoch, OldProtocol, FollowStep
A == "cake"
K == "ketoan"
R == "kiot"

VARIABLES a, k, r, target, sent, applied, kVer
vars == << a, k, r, target, sent, applied, kVer >>

Rec(o, e, s) == [owner |-> o, epoch |-> e, state |-> s]

Init == /\ a = Rec(A, 1, "local")
        /\ k = Rec(K, 1, "local")
        /\ r = Rec(A, 1, "replica")
        /\ target = "none"
        /\ sent = {}
        /\ applied = 0
        /\ kVer = 0

\* decideLocalWrite
CanWrite(x, inst) == x.state = "local" /\ x.owner = inst
\* decideIncomingChange
Accepts(x, from, e) == x.state = "replica" /\ x.owner = from /\ e = x.epoch

Freeze == /\ a.state = "local" /\ a.owner = A
          /\ a' = [a EXCEPT !.state = "transferring"] /\ target' = K
          /\ UNCHANGED << r, k, sent, applied, kVer >>

Cancel == /\ a.state = "transferring" /\ a.owner = A
          /\ a' = [a EXCEPT !.state = "local"] /\ target' = "none"
          /\ UNCHANGED << r, k, sent, applied, kVer >>

\* Chủ mới nhận chủ: epoch = max(epoch mình, epoch bên giao) + 1
Accept == /\ ~OldProtocol
          /\ a.state = "transferring" /\ target = K /\ k.state = "local" /\ k.epoch <= a.epoch
          /\ a.epoch + 1 <= MaxEpoch
          /\ k' = [k EXCEPT !.epoch = (IF k.epoch > a.epoch THEN k.epoch ELSE a.epoch) + 1]
          /\ UNCHANGED << r, a, target, sent, applied, kVer >>

\* Bên giao kích hoạt với epoch chủ mới công bố (phải lớn hơn epoch mình)
Activate == /\ ~OldProtocol
            /\ a.state = "transferring" /\ target = K /\ k.epoch > a.epoch
            /\ a' = Rec(K, k.epoch, "replica")
            /\ UNCHANGED << r, k, target, sent, applied, kVer >>

\* Giao thức cũ (lỗi L-96): bên giao tự cộng 1, không hỏi chủ mới
ActivateOld == /\ OldProtocol
               /\ a.state = "transferring" /\ target = K /\ a.epoch + 1 <= MaxEpoch
               /\ a' = Rec(K, a.epoch + 1, "replica")
               /\ UNCHANGED << r, k, target, sent, applied, kVer >>

Publish == /\ k.state = "local" /\ kVer < MaxVer
           /\ kVer' = kVer + 1 /\ sent' = sent \cup {<< k.epoch, kVer + 1 >>}
           /\ UNCHANGED << r, a, k, target, applied >>

\* Kênh không thứ tự, có lặp: nhận bất kỳ thông điệp đã phát
Receive == \E m \in sent : /\ Accepts(a, K, m[1]) /\ m[2] > applied
                          /\ applied' = m[2]
                          /\ UNCHANGED << r, a, k, target, sent, kVer >>

\* decideTransition op follow — bản chiếu đi theo chủ mới mà A đã công bố khi kích hoạt (người quản trị R đọc core.authority.get của A)
CanFollow(rr, to, e) == rr.state = "replica" /\ to # R /\ e > rr.epoch
Follow == /\ FollowStep /\ a.state = "replica" /\ CanFollow(r, a.owner, a.epoch)
          /\ r' = Rec(a.owner, a.epoch, "replica")
          /\ UNCHANGED << a, k, target, sent, applied, kVer >>

Next == Freeze \/ Cancel \/ Accept \/ Activate \/ ActivateOld \/ Publish \/ Receive \/ Follow
Spec == Init /\ [][Next]_vars

\* ---- Bất biến (cùng tên với bộ duyệt JS) ----
ReplicaNoWrite       == a.state = "replica" => ~CanWrite(a, A)
ReplicaFollowsTarget == a.state = "replica" => a.owner = target
ReplicaAcceptsOwner  == a.state = "replica" => Accepts(a, K, k.epoch)
EpochBounded         == a.epoch \in 1..MaxEpoch /\ k.epoch \in 1..MaxEpoch /\ r.epoch \in 1..MaxEpoch
\* L-98: sau khi A giao chủ, R hoặc đã nhận được thay đổi của chủ mới, hoặc còn MỘT bước Follow đưa R tới chỗ nhận được (bước thủ công ⇒ có khoảng chờ;
\*   điều cấm là không còn đường nào). Cùng ý nghĩa với "bản chiếu thứ ba không bao giờ kẹt" của bộ duyệt JS.
ThirdReplicaNeverStuck == a.state = "replica" =>
    \/ Accepts(r, K, k.epoch)
    \/ (FollowStep /\ CanFollow(r, a.owner, a.epoch) /\ Accepts(Rec(a.owner, a.epoch, "replica"), K, k.epoch))
\* R không bao giờ ghi được (bản chiếu từ đầu tới cuối)
ThirdReplicaNoWrite == ~CanWrite(r, R)
=============================================================================
