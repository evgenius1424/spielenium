---- MODULE Connection ----
EXTENDS Naturals
CONSTANTS Retry, Watch, Generation
VARIABLES phase, closed, stale
v == <<phase,closed,stale>>
\* half open, ping timeout, cooldown expired, leave awaited, no room, connected
Init == phase=0 /\ closed=FALSE /\ stale=FALSE
Probe == ~closed /\ phase=0 /\ Watch /\ phase'=1 /\ UNCHANGED <<closed,stale>>
Timeout == ~closed /\ phase=1 /\ phase'=2 /\ UNCHANGED <<closed,stale>>
Leave == ~closed /\ phase=2 /\ phase'=3 /\ UNCHANGED <<closed,stale>>
Join == ~closed /\ phase \in {3,4} /\ (phase=3 \/ Retry) /\ phase'=5 /\ UNCHANGED <<closed,stale>>
Throw == ~closed /\ phase=3 /\ phase'=4 /\ UNCHANGED <<closed,stale>>
Late == ~closed /\ phase=5 /\ ~Generation /\ stale'=TRUE /\ phase'=0 /\ UNCHANGED closed
Close == closed'=TRUE /\ UNCHANGED <<phase,stale>>
Next == Probe \/ Timeout \/ Leave \/ Join \/ Throw \/ Late \/ Close \/ UNCHANGED v
Spec == Init /\ [][Next]_v /\ WF_v(Probe) /\ WF_v(Timeout) /\ WF_v(Leave) /\ WF_v(Join)
Safe == ~stale
Recovery == <> (closed \/ phase=5)
Witness == phase#5
====
