---- MODULE Stage ----
EXTENDS Naturals
CONSTANTS WaitForLoad, Mask, Cancel
VARIABLES live, frame, pending, loaded, blank, settled
v == <<live,frame,pending,loaded,blank,settled>>
Init == live=1 /\ frame=0 /\ pending=0 /\ loaded=FALSE /\ blank=FALSE /\ settled=FALSE
Command == /\ ~settled /\ live'=3-live /\ blank' \in BOOLEAN
           /\ pending'=(IF Cancel THEN 0 ELSE pending)
           /\ UNCHANGED <<frame,loaded,settled>>
Freeze == ~settled /\ settled'=TRUE /\ blank'=FALSE /\ UNCHANGED <<live,frame,pending,loaded>>
Prepare == /\ pending=0 /\ frame#live /\ pending'=live
           /\ UNCHANGED <<live,frame,loaded,blank,settled>>
Reveal == /\ pending#0 /\ frame'=pending /\ loaded'=FALSE /\ pending'=0
          /\ UNCHANGED <<live,blank,settled>>
Load == frame#0 /\ ~loaded /\ loaded'=TRUE /\ UNCHANGED <<live,frame,pending,blank,settled>>
Next == Command \/ Freeze \/ Prepare \/ Reveal \/ Load \/ UNCHANGED v
Spec == Init /\ [][Next]_v /\ WF_v(Prepare) /\ WF_v(Reveal) /\ WF_v(Load)
Showing == IF (Mask /\ blank) \/ (WaitForLoad /\ ~loaded) \/ frame#live THEN 0 ELSE frame
Truth == (Showing#0 => (loaded /\ ~blank /\ frame=live)) /\ (pending=0 \/ pending=live)
Progress == settled ~> (Showing=live)
Witness == ~(settled /\ Showing=live)
====
