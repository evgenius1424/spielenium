---- MODULE Calibration ----
EXTENDS Naturals
VARIABLE x
Init == x = 0
Advance == x = 0 /\ x' = 1
Next == Advance \/ x' = x
Fair == Init /\ [][Next]_x /\ WF_x(Advance)
Unfair == Init /\ [][Next]_x
Done == <> (x = 1)
Broken == x = 0
Loop == x' = 1-x
Never == <> (x = 2)
====
