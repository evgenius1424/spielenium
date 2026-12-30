---- MODULE Transfer ----
EXTENDS Naturals
CONSTANTS Backoff, Match, Verify
VARIABLES request, cool, phase, stored, bad, violation
vars == <<request,cool,phase,stored,bad,violation>>
Init == request=0 /\ cool=FALSE /\ phase=0 /\ stored=FALSE /\ bad=FALSE /\ violation=FALSE
Want == /\ request=0 /\ ~stored /\ phase=0
        /\ request' = (IF cool THEN 2 ELSE 1)
        /\ UNCHANGED <<cool,phase,stored,bad,violation>>
\* Peer one stalls, leaves, sends lack, or returns bad bytes. Two keeps valid bytes.
Fail == /\ request=1 /\ phase=0 /\ request'=0 /\ cool'=TRUE
        /\ UNCHANGED <<phase,stored,bad,violation>>
Foreign == /\ request=2 /\ phase=0 /\ request' = (IF Match THEN request ELSE 0)
           /\ violation' = (violation \/ ~Match)
           /\ UNCHANGED <<cool,phase,stored,bad>>
Receive == /\ request#0 /\ phase=0 /\ phase'=1 /\ bad'=(request=1)
           /\ UNCHANGED <<cool,request,stored,violation>>
Check == /\ phase=1 /\ phase'=(IF Verify /\ bad THEN 0 ELSE 2)
         /\ cool'=(IF bad THEN Backoff ELSE cool)
         /\ violation'=(violation \/ (bad /\ ~Backoff))
         /\ request'=0 /\ UNCHANGED <<stored,bad>>
Put == phase=2 /\ stored'=TRUE /\ phase'=0 /\ UNCHANGED <<request,cool,bad,violation>>
Next == Want \/ Fail \/ Foreign \/ Receive \/ Check \/ Put \/ UNCHANGED vars
Spec == Init /\ [][Next]_vars /\ WF_vars(Want) /\ WF_vars(Receive) /\ WF_vars(Check) /\ WF_vars(Put)
Safe == ~violation /\ (stored => ~bad)
Progress == <>stored
Witness == ~stored
====
