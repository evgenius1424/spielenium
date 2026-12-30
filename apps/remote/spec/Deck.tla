---- MODULE Deck ----
EXTENDS Naturals, Sequences
CONSTANTS Sort, Filter, RemoveWins
VARIABLES order, removed, live, tomb
vars == <<order,removed,live,tomb>>
Init == order = <<>> /\ removed=FALSE /\ tomb=FALSE /\ live=0
Has(i) == \E k \in 1..Len(order) : order[k]=i
\* Three singleton concurrent appends with equal position, delivered in any order.
Add == \E i \in 1..3 :
 /\ ~Has(i)
 /\ order'=(IF ~Sort \/ Len(order)=0 THEN Append(order,i)
            ELSE IF i<order[1] THEN <<i>> \o order
            ELSE IF Len(order)=1 THEN Append(order,i)
            ELSE IF i<order[2] THEN <<order[1],i,order[2]>>
            ELSE Append(order,i))
 /\ removed'=(IF RemoveWins \/ i#1 THEN removed ELSE FALSE)
 /\ UNCHANGED <<live,tomb>>
Remove == removed'=TRUE /\ tomb'=TRUE /\ UNCHANGED <<order,live>>
Show == live'=1 /\ UNCHANGED <<order,removed,tomb>>
Next == Add \/ Remove \/ Show
Visible == IF Filter /\ (removed \/ ~Has(1)) THEN 0 ELSE live
Canonical == Len(order)=3 => order = <<1,2,3>>
Valid == (tomb => removed) /\ (Visible=0 \/ (Has(1) /\ ~removed))
Witness == ~(Len(order)=3 /\ removed /\ live=1)
====
