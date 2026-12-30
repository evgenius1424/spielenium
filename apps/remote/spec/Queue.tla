---- MODULE Queue ----
EXTENDS Naturals, FiniteSets
CONSTANTS Limit, Preempt
VARIABLES active, urgent
Init == active={} /\ urgent=0
Enqueue == /\ Cardinality(active)<Limit /\ urgent=0
           /\ \E i \in 1..(Limit+1) : active'=active \cup {i}
           /\ UNCHANGED urgent
Select == /\ urgent=0 /\ urgent' \in 1..(Limit+1)
          /\ \E victim \in 1..(Limit+1) :
             /\ (Cardinality(active)=Limit => victim \in active)
             /\ active' = (IF Preempt /\ Cardinality(active)=Limit /\ urgent' \notin active
                          THEN (active \ {victim}) \cup {urgent'} ELSE active \cup {urgent'})
Next == Enqueue \/ Select \/ UNCHANGED <<active,urgent>>
Safe == Cardinality(active)<=Limit /\ (urgent=0 \/ urgent \in active)
Witness == ~(urgent#0 /\ Cardinality(active)=Limit)
====
