---- MODULE Registers ----
EXTENDS Naturals
CONSTANTS Periodic, Monotone
VARIABLES a, b, nostr, mqtt, online, done
v == <<a,b,nostr,mqtt,online,done>>
\* Each value is the rank of one immutable write. 0 absent, 1 < 2 equal n by writer,
\* 3 later offline action. Fields: present/show, deck name, item label, tombstone.
A == <<1,2,1,0>>
B == <<2,1,2,1>>
Zero == <<0,0,0,0>>
Max(x,y) == IF x>y THEN x ELSE y
Merge(x,y) == <<Max(x[1],y[1]),Max(x[2],y[2]),Max(x[3],y[3]),Max(x[4],y[4])>>
Init == a=A /\ b=B /\ nostr=Zero /\ mqtt=Zero /\ online=FALSE /\ done=FALSE
Join == ~online /\ online'=TRUE /\ UNCHANGED <<a,b,nostr,mqtt,done>>
Leave == ~done /\ online /\ online'=FALSE /\ UNCHANGED <<a,b,nostr,mqtt,done>>
Edit == ~done /\ ~online /\ a'= <<3,2,1,0>> /\ UNCHANGED <<b,nostr,mqtt,online,done>>
Freeze == ~done /\ online /\ done'=TRUE /\ UNCHANGED <<a,b,nostr,mqtt,online>>
\* Each slot holds a snapshot captured before or after partition. Either direction
\* can use either transport. Re-reading a slot duplicates; overwrite loses it.
Capture == /\ online /\ (~done \/ Periodic)
           /\ nostr' \in {a,b,nostr,Zero} /\ mqtt' \in {a,b,mqtt,Zero}
           /\ UNCHANGED <<a,b,online,done>>
Apply == /\ online
         /\ \E m \in {nostr,mqtt} :
            /\ m#Zero
            /\ a' \in {a,Merge(a,m)}
            /\ b' \in {b,Merge(b,m)}
         /\ UNCHANGED <<nostr,mqtt,online,done>>
\* Fair successful round after quiescence. Equivalent to both captures followed
\* by delivery with no intervening edit.
Round == /\ done /\ Periodic /\ a#b
         /\ a'=Merge(a,b) /\ b'=Merge(b,a)
         /\ UNCHANGED <<online,done,nostr,mqtt>>
Rollback == ~Monotone /\ online /\ a'=B /\ UNCHANGED <<b,online,done,nostr,mqtt>>
Next == Join \/ Leave \/ Edit \/ Freeze \/ Capture \/ Apply \/ Round \/ Rollback \/ UNCHANGED v
Spec == Init /\ [][Next]_v /\ WF_v(Round)
Keeps == a[2]=2 /\ b[3]=2 /\ b[4]=1
Agree == done ~> (a=b)
Witness == ~(done /\ a=b /\ a[1]=3 /\ nostr=A /\ mqtt=B)
====
