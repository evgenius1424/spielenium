---- MODULE Gossip ----
EXTENDS Naturals, FiniteSets
CONSTANTS N, Mesh, Repair, Relay, Unique, UnionMarks
VARIABLES seen, joined
vars == <<seen,joined>>
D == 1..N
\* Two offline shows, equal counter 1. IDs order writers. Each carries its own mark.
Init == /\ seen = [i \in D |-> IF i <= 2 THEN {i} ELSE {}]
        /\ joined = FALSE
Edge(i,j) == i # j /\ (Mesh \/ i+1=j \/ j+1=i)
Send(i,j) ==
 /\ joined /\ Edge(i,j)
 /\ Repair
 /\ LET data == IF Relay THEN seen[i] ELSE seen[i] \cap {i}
        both == seen[j] \cup data
        tie == ~Unique /\ seen[j] # {} /\ data # {}
        result == IF tie THEN seen[j] ELSE IF UnionMarks \/ both # {1,2} THEN both ELSE {2}
    IN seen' = [seen EXCEPT ![j] = result]
 /\ UNCHANGED joined
Deliver == \E i,j \in D : Send(i,j) /\ seen' # seen
Connect == ~joined /\ joined' = TRUE /\ UNCHANGED seen
\* Lost sends and duplicates stutter. A later successful tick transmits a superset.
Next == Connect \/ Deliver \/ UNCHANGED vars
Spec == Init /\ [][Next]_vars /\ WF_vars(Connect) /\ WF_vars(Deliver)
All == \A i \in D : seen[i] = {1,2}
Converge == <>[]All
Witness == ~All
====
