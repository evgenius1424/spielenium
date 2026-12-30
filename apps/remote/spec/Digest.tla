---- MODULE Digest ----
EXTENDS Naturals
CONSTANTS Content, Selective, Retry
VARIABLES a, b, step, source, advertised, snapshot, noisy
vars == <<a,b,step,source,advertised,snapshot,noisy>>
\* The same winning clock can hide two different joined sets of additions.
Init == /\ a={1,3} /\ b={2,3} /\ step=0 /\ source=1
        /\ advertised={} /\ snapshot={} /\ noisy=FALSE
Value(i) == IF i=1 THEN a ELSE b
Other(i) == 3-i
Token(s) == IF Content THEN s ELSE {3}
\* One successful exchange at a time. A lost send may stutter through retries,
\* or enter a permanent gap if retries are disabled.
Tick == /\ step=0 /\ step'=1 /\ source' \in 1..2
        /\ advertised'=Token(Value(source'))
        /\ UNCHANGED <<a,b,snapshot,noisy>>
Compare == /\ step=1
           /\ step'=(IF Selective /\ advertised=Token(Value(Other(source))) THEN 0 ELSE 2)
           /\ UNCHANGED <<a,b,source,advertised,snapshot,noisy>>
Pull == /\ step=2 /\ step'=3 /\ snapshot'=Value(source)
        /\ noisy'=(noisy \/ (a=b))
        /\ UNCHANGED <<a,b,source,advertised>>
Deliver == /\ step=3 /\ step'=0
           /\ a'=(IF source=2 THEN a \cup snapshot ELSE a)
           /\ b'=(IF source=1 THEN b \cup snapshot ELSE b)
           /\ UNCHANGED <<source,advertised,snapshot,noisy>>
Lost == /\ step \in 1..3 /\ step'=(IF Retry THEN step ELSE 4)
        /\ UNCHANGED <<a,b,source,advertised,snapshot,noisy>>
Next == Tick \/ Compare \/ Pull \/ Deliver \/ Lost \/ UNCHANGED vars
FromA == Tick /\ source'=1
FromB == Tick /\ source'=2
Spec == Init /\ [][Next]_vars /\ SF_vars(FromA) /\ SF_vars(FromB)
        /\ WF_vars(Compare) /\ WF_vars(Pull) /\ WF_vars(Deliver)
Quiet == ~noisy
Agree == <>[](a=b)
Witness == ~(a=b /\ step=1)
====
